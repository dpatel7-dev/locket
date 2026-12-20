'use strict';
// For Touch ID unlock: the vault key, kept in your Mac's login Keychain
// (Apple's own locked store, opened when you log in to your Mac). locket only
// takes it out after Touch ID (or your Mac's password) says it's you.
//
// On Windows (for Windows Hello unlock) the same job is done by Windows' Data
// Protection: the key is locked with your Windows sign-in, kept in
// ~/.locket/hello.key, and only you, signed in to this PC, can unlock it.
// locket only takes it out after Windows Hello says it's you.
//
// What that protects against: someone at your Mac who isn't you. What it
// doesn't: a program you run yourself that goes looking in your Keychain.
// If that worries you, leave Touch ID unlock off and type your master password.
//
// The key goes to the `security` tool through its input, never as a command
// argument (which other programs on the Mac could see).

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const WIN = process.platform === 'win32';
const helloFile = () => path.join(process.env.LOCKET_HOME || path.join(os.homedir(), '.locket'), 'hello.key');
// Windows' Data Protection (DPAPI), for this user only. The key comes and goes through the input, never as an argument.
const PROTECT = `Add-Type -AssemblyName System.Security; $b = [Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()); [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect($b, [Text.Encoding]::UTF8.GetBytes('dev.dpatel7.locket'), 'CurrentUser'))`;
const UNPROTECT = `Add-Type -AssemblyName System.Security; $b = [Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()); [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Unprotect($b, [Text.Encoding]::UTF8.GetBytes('dev.dpatel7.locket'), 'CurrentUser'))`;
function dpapi(script, input) {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { input, encoding: 'utf8', timeout: 20000, windowsHide: true });
  return r.status === 0 ? String(r.stdout || '').trim() : '';
}

const SERVICE = 'dev.dpatel7.locket';
const ACCOUNT = 'vault-key';
const FAKE = () => process.env.LOCKET_KEYCHAIN_FAKE; // tests: a folder instead of the Keychain

function store(key) {
  const b = Buffer.from(key).toString('base64');
  if (FAKE()) { fs.mkdirSync(FAKE(), { recursive: true }); fs.writeFileSync(path.join(FAKE(), 'key'), b, { mode: 0o600 }); return true; }
  if (WIN) {
    const locked = dpapi(PROTECT, b);
    if (!locked) return false;
    fs.mkdirSync(path.dirname(helloFile()), { recursive: true });
    fs.writeFileSync(helloFile(), locked + '\n', { mode: 0o600 });
    return true;
  }
  if (process.platform !== 'darwin') return false;
  const r = spawnSync('security', ['-i'], { input: `add-generic-password -U -s ${SERVICE} -a ${ACCOUNT} -l "locket: Touch ID unlock" -j "The vault key for locket. Remove it with: locket touchid off" -w ${b}\n`, encoding: 'utf8', timeout: 15000 });
  return r.status === 0 && !/error|could not/i.test(r.stderr || '');
}
function get() {
  if (FAKE()) { try { return Buffer.from(fs.readFileSync(path.join(FAKE(), 'key'), 'utf8'), 'base64'); } catch { return null; } }
  if (WIN) {
    let locked = '';
    try { locked = fs.readFileSync(helloFile(), 'utf8').trim(); } catch { return null; }
    const k = Buffer.from(dpapi(UNPROTECT, locked), 'base64');
    return k.length === 32 ? k : null;
  }
  if (process.platform !== 'darwin') return null;
  const r = spawnSync('security', ['find-generic-password', '-s', SERVICE, '-a', ACCOUNT, '-w'], { encoding: 'utf8', timeout: 15000 });
  if (r.status !== 0) return null;
  const k = Buffer.from(String(r.stdout).trim(), 'base64');
  return k.length === 32 ? k : null;
}
function remove() {
  if (FAKE()) { fs.rmSync(path.join(FAKE(), 'key'), { force: true }); return true; }
  if (WIN) { fs.rmSync(helloFile(), { force: true }); return true; }
  if (process.platform !== 'darwin') return true;
  spawnSync('security', ['delete-generic-password', '-s', SERVICE, '-a', ACCOUNT], { timeout: 15000 });
  return true;
}

module.exports = { store, get, remove, SERVICE, PROTECT, UNPROTECT };
