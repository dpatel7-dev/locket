'use strict';
// Copying a password on a Mac: it's marked "concealed", so clipboard
// managers (magpie included) don't keep it, and it's wiped from the clipboard
// after a while, unless you've copied something else since.
//
// On Windows the same: it's marked to stay out of Windows' clipboard history
// (Windows + V), out of the cloud clipboard and out of clipboard managers
// (magpie included), and wiped after a while.
//
// The password goes to the little helper program through its input, never as
// a command argument (which other programs could see).

const { spawn } = require('child_process');

const SCRIPT = String.raw`
ObjC.import('AppKit');
function run(argv) {
  var secs = Number(argv[0]) || 30;
  var data = $.NSFileHandle.fileHandleWithStandardInput.readDataToEndOfFile;
  var text = $.NSString.alloc.initWithDataEncoding(data, $.NSUTF8StringEncoding);
  var pb = $.NSPasteboard.generalPasteboard;
  pb.clearContents;
  pb.setStringForType(text, 'public.utf8-plain-text');
  pb.setStringForType($(''), 'org.nspasteboard.ConcealedType');
  var mine = pb.changeCount;
  if (secs > 0) {
    delay(secs);
    if (pb.changeCount === mine) pb.clearContents;
  }
  return 'ok';
}
`;

// Windows: PowerShell, on its own clipboard thread (-STA), as Windows requires.
// The password arrives as base64 on the input, so every letter survives.
const WIN_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -Namespace LocketClip -Name Seq -MemberDefinition '[DllImport("user32.dll")] public static extern uint GetClipboardSequenceNumber();'
$secs = __SECS__
$text = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()))
$no = { New-Object IO.MemoryStream (,[byte[]](0, 0, 0, 0)) }
$d = New-Object System.Windows.Forms.DataObject
$d.SetData([System.Windows.Forms.DataFormats]::UnicodeText, $text)
$d.SetData('ExcludeClipboardContentFromMonitorProcessing', (& $no))
$d.SetData('CanIncludeInClipboardHistory', (& $no))
$d.SetData('CanUploadToCloudClipboard', (& $no))
# (another program can have the clipboard open for a moment, clipboard history among them: try again)
for ($i = 1; ; $i++) {
  try { [System.Windows.Forms.Clipboard]::SetDataObject($d, $true, 10, 100); break }
  catch { if ($i -ge 4) { throw }; Start-Sleep -Milliseconds 400 }
}
$mine = [LocketClip.Seq]::GetClipboardSequenceNumber()
'ok'
if ($secs -gt 0) {
  Start-Sleep -Seconds $secs
  if ([LocketClip.Seq]::GetClipboardSequenceNumber() -eq $mine) { [System.Windows.Forms.Clipboard]::Clear() }
}
`;

/** Windows: copy, and try once more if it didn't work (another program can hold the clipboard for a moment). */
async function winCopy(text, clearAfter) {
  if (await winCopyOnce(text, clearAfter)) return true;
  await new Promise((r) => setTimeout(r, 500));
  return winCopyOnce(text, clearAfter);
}

function winCopyOnce(text, clearAfter) {
  return new Promise((resolve) => {
    const script = WIN_SCRIPT.replace('__SECS__', String(Math.max(0, Math.round(Number(clearAfter) || 0))));
    let child;
    try {
      child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
        { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }); // (not detached: PowerShell with no console at all says nothing)
    } catch { resolve(false); return; }
    let done = false;
    let said = '';
    let heard = '';
    const finish = (ok, why = '') => { if (!done) { done = true; winCopy.problem = ok ? '' : [said.trim().slice(0, 600), heard.trim().slice(0, 200), why].filter(Boolean).join(' / '); resolve(ok); } };
    child.stderr.on('data', (d) => { said += d; });
    child.on('error', (e) => finish(false, e.message));
    child.stdout.on('data', (d) => { heard += d; if (/ok/.test(heard)) finish(true); });
    child.on('close', (code) => finish(false, `it stopped (${code})`)); // (close, not exit: 'ok' may still be on its way when it exits)
    child.stdin.end(Buffer.from(String(text), 'utf8').toString('base64'));
    setTimeout(() => finish(false, 'no answer in 15 seconds'), 15000);
    child.unref();
  });
}

/** Copy (Mac and Windows): resolves true once it's on the clipboard. Elsewhere resolves false (the page copies instead). */
function copy(text, { clearAfter = 30 } = {}) {
  if (process.env.LOCKET_NO_CLIP) return Promise.resolve(false);
  if (process.platform === 'win32') return winCopy(text, clearAfter);
  if (process.platform !== 'darwin') return Promise.resolve(false);
  return new Promise((resolve) => {
    const child = spawn('osascript', ['-l', 'JavaScript', '-e', SCRIPT, String(clearAfter)], { stdio: ['pipe', 'ignore', 'ignore'], detached: true });
    child.on('error', () => resolve(false));
    child.stdin.end(String(text), () => setTimeout(() => resolve(true), 250));
    child.unref();
  });
}

module.exports = { copy, WIN_SCRIPT, winCopy };
