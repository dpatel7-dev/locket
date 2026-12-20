'use strict';
// "Is it really you?" the way the computer's own apps ask.
//
//   Mac      Touch ID: the Mac's fingerprint reader, or the Mac's login password
//            on Macs without one (Apple's LocalAuthentication, the same check
//            that unlocks the Mac). It runs as a small JavaScript-for-Automation
//            program.
//   Windows  Windows Hello: your face, fingerprint or PIN (Windows' own
//            UserConsentVerifier, the same check that signs you in to Windows).
//            It runs as a few lines of PowerShell.
//
// Either way a photo, a video or a mask can't fool it, the fingerprint or face
// never leaves the computer's secure chip (no app ever sees it), and there's
// nothing to install, no administrator and no permission to grant.
//
//   const r = await require('./unlock').check('open your passwords')
//   r.ok: it's you.  r.why: why not ('cancelled', 'unavailable', ...).  r.how: 'touch-id' | 'password' | 'hello'
//   require('./unlock').name()   'Touch ID' on a Mac, 'Windows Hello' on Windows

const { spawn, spawnSync } = require('child_process');

const MAC = process.platform === 'darwin';
const WIN = process.platform === 'win32';

const SCRIPT = String.raw`
ObjC.import('Foundation');
ObjC.import('LocalAuthentication');
function run(argv) {
  var reason = argv[0] || 'check it is you';
  var policy = argv[1] === 'bio' ? 1 : 2; // 1: Touch ID only · 2: Touch ID, or the Mac's password
  var ctx = $.LAContext.alloc.init;
  var err = Ref();
  if (!ctx.canEvaluatePolicyError(policy, err)) return JSON.stringify({ ok: false, why: 'unavailable', how: 'none' });
  var bio = ctx.canEvaluatePolicyError(1, Ref());
  var done = false, ok = false, why = '';
  ctx.evaluatePolicyLocalizedReasonReply(policy, $(reason), function (success, error) {
    ok = !!success;
    if (!success) { try { why = ObjC.unwrap(error.localizedDescription) || 'no'; } catch (e) { why = 'no'; } }
    done = true;
  });
  var until = Date.now() + 120000;
  while (!done && Date.now() < until) $.NSRunLoop.currentRunLoop.runModeBeforeDate($.NSDefaultRunLoopMode, $.NSDate.dateWithTimeIntervalSinceNow(0.1));
  if (!done) return JSON.stringify({ ok: false, why: 'timed out', how: bio ? 'touch-id' : 'password' });
  return JSON.stringify({ ok: ok, why: why, how: bio ? 'touch-id' : 'password' });
}
`;

// Windows Hello, from PowerShell 5.1 (it comes with Windows). MODE is 'check'
// (is Hello set up here?) or 'ask'; REASON is shown in Windows' own box.
const HELLO = String.raw`
$ErrorActionPreference = 'Stop'
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -like 'IAsyncOperation?1' } | Select-Object -First 1
  function Wait-Op($op, [Type]$type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); [void]$t.Wait(-1); $t.Result }
  $null = [Windows.Security.Credentials.UI.UserConsentVerifier, Windows.Security.Credentials.UI, ContentType = WindowsRuntime]
  $a = [string](Wait-Op ([Windows.Security.Credentials.UI.UserConsentVerifier]::CheckAvailabilityAsync()) ([Windows.Security.Credentials.UI.UserConsentVerifierAvailability]))
  if ('__MODE__' -eq 'check') { [pscustomobject]@{ available = ($a -eq 'Available'); state = $a } | ConvertTo-Json -Compress; return }
  if ($a -ne 'Available') { [pscustomobject]@{ ok = $false; why = 'unavailable'; state = $a } | ConvertTo-Json -Compress; return }
  $r = [string](Wait-Op ([Windows.Security.Credentials.UI.UserConsentVerifier]::RequestVerificationAsync('__REASON__')) ([Windows.Security.Credentials.UI.UserConsentVerificationResult]))
  [pscustomobject]@{ ok = ($r -eq 'Verified'); why = $r } | ConvertTo-Json -Compress
} catch {
  [pscustomobject]@{ ok = $false; available = $false; why = $_.Exception.Message } | ConvertTo-Json -Compress
}
`;
const helloScript = (mode, reason = '') => HELLO.replace('__MODE__', mode).replace('__REASON__', () => String(reason).slice(0, 120).replace(/'/g, "''"));
const psArgs = (script) => ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')];

function parse(out) {
  try { const o = JSON.parse(String(out).trim().split('\n').pop()); return o && typeof o === 'object' ? o : null; } catch { return null; }
}

/** What the check is called here. */
function name() { return WIN ? 'Windows Hello' : 'Touch ID'; }

/** What this computer can do: { touchId, password, hello } (quick, no prompt). */
function available() {
  if (process.env.UNLOCK_FAKE) return { touchId: process.env.UNLOCK_FAKE === 'yes', password: true, hello: WIN && process.env.UNLOCK_FAKE === 'yes' };
  if (WIN) {
    const r = spawnSync('powershell.exe', psArgs(helloScript('check')), { encoding: 'utf8', timeout: 20000, windowsHide: true });
    const o = parse(r.stdout) || {};
    const yes = !!o.available;
    // (for the callers written for a Mac: Windows Hello counts as both)
    return { touchId: yes, password: yes, hello: yes, state: o.state || '' };
  }
  if (!MAC) return { touchId: false, password: false, hello: false };
  const code = "ObjC.import('LocalAuthentication'); var c = $.LAContext.alloc.init; JSON.stringify({ touchId: !!c.canEvaluatePolicyError(1, Ref()), password: !!c.canEvaluatePolicyError(2, Ref()) })";
  const r = spawnSync('osascript', ['-l', 'JavaScript', '-e', code], { encoding: 'utf8', timeout: 8000 });
  return { hello: false, ...(parse(r.stdout) || { touchId: false, password: false }) };
}

function ask(cmd, args, how, who) {
  return new Promise((resolve) => {
    let out = '', err = '';
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', () => resolve({ ok: false, why: `could not ask ${who}`, how: 'none' }));
    child.on('exit', () => {
      const o = parse(out);
      if (o) return resolve({ ok: !!o.ok, why: o.ok ? '' : /cancel/i.test(o.why) ? 'cancelled' : o.why || 'no', how: o.how || how });
      resolve({ ok: false, why: `${who} didn't answer${err ? ' (' + err.trim().split('\n').pop().slice(0, 120) + ')' : ''}`, how: 'none' });
    });
  });
}

/**
 * Ask. Resolves { ok, why, how }. The reason shows in the computer's own box:
 * "<app> wants to <reason>" (keep it short, starting with a verb).
 */
function check(reason, { biometricOnly = false, app = '' } = {}) {
  if (process.env.UNLOCK_FAKE) return Promise.resolve({ ok: process.env.UNLOCK_FAKE === 'yes', why: process.env.UNLOCK_FAKE === 'yes' ? '' : 'cancelled', how: 'fake' });
  const words = String(reason || 'check it is you').slice(0, 120);
  if (WIN) {
    const said = app ? `${app}: ${words}` : words.replace(/^\w/, (c) => c.toUpperCase());
    return ask('powershell.exe', psArgs(helloScript('ask', said)), 'hello', 'Windows').then((r) => (
      // RequestVerificationAsync says "Canceled" when you close the box
      r.ok ? r : { ...r, why: /cancel/i.test(r.why) ? 'cancelled' : /unavailable|DeviceNotPresent|NotConfigured|Disabled/i.test(r.why) ? 'unavailable' : r.why }));
  }
  if (!MAC) return Promise.resolve({ ok: false, why: 'unavailable', how: 'none' });
  return ask('osascript', ['-l', 'JavaScript', '-e', SCRIPT, words, biometricOnly ? 'bio' : 'any'], 'none', 'macOS');
}

module.exports = { check, available, name, SCRIPT, HELLO, helloScript };
