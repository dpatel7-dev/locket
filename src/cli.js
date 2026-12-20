'use strict';
// The `locket` command.

const fs = require('fs');
const path = require('path');
const A = require('./ansi');
const Sprite = require('./sprite');
const Bastion = require('./armadillo');
const Vault = require('./vault');
const pkg = require('../package.json');

const out = (s = '') => process.stdout.write(s + '\n');
const orange = (s) => A.paint(s, { fg: '#ef6a1f', bold: true });
const amber = (s) => A.paint(s, { fg: '#f2a93b' });
const ok = (s) => A.paint(s, { fg: '#6fd39a' });
const bad = (s) => A.paint(s, { fg: '#ff7a8a' });
const dim = (s) => A.paint(s, { fg: '#8a8990' });
const bold = (s) => A.paint(s, { bold: true });
const MAC = process.platform === 'darwin';
const WIN = process.platform === 'win32';
const LOCK = WIN ? 'Windows Hello' : 'Touch ID'; // the computer's own "is it you?" check

const HELP = `
  locket: your passwords, locked with one master password.

  locket                  open locket
  locket get <name>       copy a password (it clears itself after 30 seconds)    locket get github
  locket make [length]    make a strong password and copy it     locket make --words   (easy to type)
  locket on               set it up: an armadillo in the menu bar, ⌃⌥L for the side panel, ready at login
  locket panel            the side panel
  locket import <file>    bring passwords in from Chrome, Safari, Firefox, Bitwarden, 1Password, LastPass
  locket lock             lock it now
  locket chrome           put locket for Chrome in your home folder, with the steps to add it
  locket touchid off      stop using Touch ID (Windows Hello on Windows) to unlock
  locket doctor           check every part, if something doesn't work
  locket off · update · uninstall · help · --version
`;

function intro(lines, ball = false) {
  const art = ball ? Sprite.picture(Bastion.BALL, Bastion.BALL, Bastion.INK_NIGHT) : Sprite.picture(Bastion.BIG, Bastion.MINI, Bastion.INK_NIGHT);
  const w = A.vwidth(art[0] || '');
  out('');
  for (let i = 0; i < Math.max(art.length, lines.length); i++) out('  ' + (art[i] || ' '.repeat(w)) + '   ' + (lines[i] || ''));
  out('');
}

async function running() {
  const Server = require('./server');
  const port = Server.runningPort();
  if (port && (await require('./local').alive(port))) return { port, secret: Server.secret() };
  return null;
}
const ask = (r, what, body) => require('./local').ask(r.port, r.secret, what, body, 'x-locket');

/** Type something without it showing (for the master password). */
function hidden(q) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) return reject(new Error('locket needs a Terminal window to ask for your master password.'));
    process.stdout.write(q);
    const stdin = process.stdin;
    stdin.setRawMode(true); stdin.resume(); stdin.setEncoding('utf8');
    let s = '';
    const onData = (ch) => {
      for (const c of ch) {
        if (c === '\r' || c === '\n') { done(); resolve(s); return; }
        if (c === '\u0003') { done(); reject(new Error('Stopped.')); return; }
        if (c === '\u007f' || c === '\b') { if (s) { s = s.slice(0, -1); process.stdout.write('\b \b'); } continue; }
        if (c >= ' ') { s += c; process.stdout.write('•'); }
      }
    };
    const done = () => { stdin.removeListener('data', onData); stdin.setRawMode(false); stdin.pause(); process.stdout.write('\n'); };
    stdin.on('data', onData);
  });
}
function line(q) {
  const rl = require('readline').createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((res) => rl.question(q, (a) => { rl.close(); res(a.trim()); }));
}

/** Open the vault here in Terminal: Touch ID if it's on, otherwise the master password. → the vault key */
async function openHere() {
  if (!Vault.exists()) throw new Error('locket has no vault yet. Open locket to make one: locket');
  const prefs = require('./server').prefs();
  if (prefs.touch && (MAC || WIN)) {
    const r = await require('./unlock').check('unlock your passwords', { app: 'locket' });
    if (r.ok) { const k = require('./keychain').get(); if (k && Vault.check(k)) return k; }
    else if (r.why === 'cancelled') out(dim(`  (${LOCK} cancelled: type your master password instead.)`));
  }
  for (let tries = 0; tries < 3; tries++) {
    const m = await hidden(`  ${orange('Master password')}: `);
    try { return await Vault.unlock(m); } catch (e) { if (e.code !== 'WRONG') throw e; out(`  ${bad("That's not it.")}${Vault.hint() && tries === 1 ? dim('  Your hint: ' + Vault.hint()) : ''}`); }
  }
  throw new Error("That's three wrong tries.");
}

function find(items, words) {
  const w = words.toLowerCase();
  const live = items.filter((i) => !i.deleted);
  const scored = live.map((i) => {
    const name = i.name.toLowerCase(), host = Vault.hostOf(i.url).toLowerCase(), user = i.user.toLowerCase();
    const s = name === w || host === w ? 0 : name.startsWith(w) || host.startsWith(w) ? 1 : name.includes(w) || host.includes(w) ? 2 : user.includes(w) ? 3 : 9;
    return { i, s };
  }).filter((x) => x.s < 9).sort((a, b) => a.s - b.s || (b.i.used || 0) - (a.i.used || 0));
  return scored.map((x) => x.i);
}

async function copyOut(text, label, clears) {
  if (await require('./clip').copy(text, { clearAfter: clears })) { out(`  ${ok('✓')} ${label} copied${clears ? dim(` (the clipboard clears itself in ${clears} seconds)`) : ''}.`); return; }
  out(`  ${label}: ${bold(text)}`);
}

/** After an update: restart the background part with the new code. */
function ensureCurrent() {
  if (!MAC || process.env.LOCKET_NO_SETUP) return;
  const stamp = path.join(Vault.home(), 'set-up-version');
  let was = '';
  try { was = fs.readFileSync(stamp, 'utf8').trim(); } catch { /* never */ }
  if (was === pkg.version) return;
  try {
    const Mac = require('./mac');
    if (!Mac.agentState().installed) return;
    Mac.setUp(pkg.version);
    fs.writeFileSync(stamp, pkg.version);
  } catch { /* next time */ }
}

async function openWindow({ quiet = false } = {}) {
  const r = await running();
  if (r) { require('./open').openWindow(`http://127.0.0.1:${r.port}/${r.secret}/`, { width: 1160, height: 780 }); return null; }
  const s = await require('./server').start({ log: () => {} });
  require('./open').openWindow(s.url, { width: 1160, height: 780 });
  if (!quiet) out(`  ${ok('✓')} locket is open in its own window. ${dim('Keep this Terminal window open while you use it (Ctrl+C closes locket and locks it).')}${MAC ? dim('\n    For the menu bar armadillo and Spotlight instead, run once: locket on') : ''}`);
  return s;
}

async function main(argv) {
  const [cmd, ...rest] = argv;
  if (!['serve', 'uninstall', 'off', '--version', '-v', 'version', 'help', '--help', '-h'].includes(cmd)) ensureCurrent();
  switch (cmd) {
    case undefined: case 'open': {
      intro(['', `${orange('locket')} ${dim('v' + pkg.version)}`, '', 'Your passwords, locked with', 'one master password.', '', dim(Vault.exists() ? 'Bastion keeps them safe.' : "Let's make your vault.")]);
      const s = await openWindow();
      if (s) { process.on('SIGINT', async () => { await s.close(); out(dim('\n  locket is locked and closed.')); process.exit(0); }); await new Promise(() => {}); }
      out(`  ${ok('✓')} locket is open.`);
      return;
    }
    case 'app': case 'window': {
      const s = await openWindow({ quiet: true });
      if (!s) return;
      setInterval(() => { if (!s.unlocked()) s.close().then(() => process.exit(0)); }, 30 * 60 * 1000);
      await new Promise(() => {});
      return;
    }
    case 'panel': case 'side': {
      const r = await running();
      if (MAC && r && (await require('./mac').panel.show())) return;
      if (r) { require('./mac').panel.openSide(`http://127.0.0.1:${r.port}/${r.secret}/?panel=1`); return; }
      const s = await require('./server').start({ log: () => {} });
      require('./mac').panel.openSide(`${s.url}?panel=1`);
      out(`  ${ok('✓')} The panel is open at the side. ${dim('Keep this window open while you use it. For the real side panel: locket on')}`);
      await new Promise(() => {});
      return;
    }
    case 'serve': { await require('./server').start({}); await new Promise(() => {}); return; }
    case 'on': case 'setup': case 'start': {
      intro(['', `${orange('locket')} ${dim('v' + pkg.version)}`, '', 'Setting up…']);
      if (!MAC) { out('  On this computer locket opens in a window: locket'); return; }
      const Mac = require('./mac');
      const r = Mac.setUp(pkg.version);
      if (!r.ok) throw new Error(`macOS didn't start locket (${r.why}). You can still use it: locket`);
      fs.writeFileSync(path.join(Vault.home(), 'set-up-version'), pkg.version);
      let p = Mac.panel.status();
      for (let i = 0; i < 15 && !p.running; i++) { await new Promise((res) => setTimeout(res, 300)); p = Mac.panel.status(); }
      out(`  ${ok('✓')} locket is ready every time you log in.`);
      out(p.running ? `  ${ok('✓')} There's an armadillo in your menu bar (top right): click it for the side panel.` : `  ${dim('·')} The menu bar armadillo is starting. If it doesn't appear: locket doctor`);
      if (p.hotkey === 'carbon') out(`  ${ok('✓')} Or press ${orange('⌃⌥L')} (control + option + L) anywhere.`);
      out(`  ${ok('✓')} The full window: press ${bold('⌘ space')}, type ${bold('locket')}, press Return.\n`);
      return;
    }
    case 'off': case 'stop': { if (MAC) require('./mac').tearDown(); out('  locket is off (your vault stays). locket on starts it again.'); return; }
    case 'get': case 'copy': case 'pw': {
      if (!rest.length) throw new Error('Which one? For example: locket get github');
      const key = await openHere();
      const d = Vault.load(key);
      const hits = find(d.items, rest.join(' '));
      if (!hits.length) throw new Error(`Nothing called "${rest.join(' ')}" in locket.`);
      let it = hits[0];
      if (hits.length > 1 && process.stdin.isTTY) {
        out('');
        hits.slice(0, 9).forEach((h, i) => out(`  ${orange(String(i + 1))}  ${bold(h.name)}  ${dim(h.user)}`));
        const a = await line(`\n  Which one? ${dim('(1-' + Math.min(9, hits.length) + ', Return for 1)')} `);
        it = hits[Math.max(0, Math.min(hits.length - 1, (Number(a) || 1) - 1))];
      }
      out(`\n  ${bold(it.name)}${it.url ? dim('  ' + Vault.hostOf(it.url)) : ''}`);
      if (it.user) out(`  Username: ${it.user}`);
      const clears = require('./server').prefs().clearAfter;
      if (it.pass) await copyOut(it.pass, 'Password', clears);
      else if (it.type === 'note') out('\n' + it.notes.split('\n').map((l) => '  ' + l).join('\n'));
      if (it.totp) { const c = Vault.totp(it.totp); out(`  2-step code: ${orange(c.code.replace(/(\d{3})(\d{3})/, '$1 $2'))} ${dim(`(for ${c.left} more seconds)`)}`); }
      it.used = Date.now();
      Vault.save(key, d);
      key.fill(0);
      out('');
      return;
    }
    case 'make': case 'gen': case 'generate': {
      const words = rest.includes('--words') || rest.includes('words');
      const n = Number(rest.find((x) => /^\d+$/.test(x)));
      const p = Vault.generate(words ? { kind: 'words', words: n || 6 } : { length: n || 20 });
      out(`\n  ${bold(p)}`);
      if (await require('./clip').copy(p, { clearAfter: 0 })) out(`  ${ok('✓')} Copied.`);
      out('');
      return;
    }
    case 'lock': {
      const r = await running();
      if (r) await ask(r, 'lock', {}).catch(() => {});
      out(`  ${ok('✓')} locket is locked.`);
      return;
    }
    case 'import': {
      const f = rest[0];
      if (!f || !fs.existsSync(f)) throw new Error('Which file? For example: locket import ~/Downloads/Chrome\\ Passwords.csv');
      const text = fs.readFileSync(f, 'utf8');
      const r = await running();
      let res;
      const st = r ? await ask(r, 'status', {}) : null;
      if (st && st.unlocked) res = await ask(r, 'import', { text });
      else {
        const key = await openHere();
        const Importer = require('./importer');
        const d = Vault.load(key);
        const p = Importer.parse(text);
        const before = d.items.length;
        const sig = (i) => `${Vault.hostOf(i.url)}\n${i.user}\n${i.pass}`;
        const have = new Set(d.items.filter((i) => !i.deleted).map(sig));
        for (const x of p.items) { const it = Vault.clean(x); if (!have.has(sig(it))) { d.items.push(it); have.add(sig(it)); } }
        Vault.save(key, d);
        key.fill(0);
        res = { added: d.items.length - before, skipped: p.items.length - (d.items.length - before), from: p.from };
      }
      out(`  ${ok('✓')} Brought in ${res.added} from ${res.from}.${res.skipped ? dim(` (${res.skipped} were already here.)`) : ''}`);
      if (process.stdin.isTTY) {
        const a = await line(`  That file has your passwords in plain text. Delete it now? ${dim('(y/N)')} `);
        if (/^y/i.test(a)) { fs.rmSync(f); out(`  ${ok('✓')} Deleted. ${dim('Empty the Bin too, if it went there.')}`); }
      }
      return;
    }
    case 'chrome': case 'extension': {
      const where = require('./server').copyExtension();
      out(`\n  ${ok('✓')} locket for Chrome is in your home folder: ${bold(where)}\n`);
      out('  To add it to Chrome (once):');
      out(`    1. In Chrome's address bar, type ${bold('chrome://extensions')} and press Return.`);
      out(`    2. Turn on ${bold('Developer mode')} (top right).`);
      out(`    3. Click ${bold('Load unpacked')} and pick the ${bold('locket for Chrome')} folder.`);
      out('    4. Click the puzzle piece in the toolbar, then the pin next to locket.');
      out(`    5. In locket, open ${bold('locket in Chrome')} › ${bold('Show a code')}, and type it into the locket button.\n`);
      if (MAC) require('child_process').spawn('open', ['-R', path.join(where, 'manifest.json')], { stdio: 'ignore', detached: true }).unref();
      return;
    }
    case 'touchid': case 'touch': case 'hello': {
      if (rest[0] !== 'off') { out(`  ${LOCK} unlock is ${require('./server').prefs().touch ? ok('on') : dim('off')}. ${dim(`Turn it on in locket › Settings. Turn it off: locket ${WIN ? 'hello' : 'touchid'} off`)}`); return; }
      require('./keychain').remove();
      require('./server').setPrefs({ touch: false });
      out(`  ${ok('✓')} ${LOCK} unlock is off. locket asks for your master password.`);
      return;
    }
    case 'doctor': case 'check': return doctor();
    case '--version': case '-v': case 'version': out(`locket ${pkg.version}`); return;
    case 'help': case '--help': case '-h': out(HELP); return;
    case 'update': return update();
    case 'uninstall': return uninstall();
    default: throw new Error(`"${cmd}" isn't a locket command. Try: locket help`);
  }
}

async function doctor() {
  const yes = (s) => out(`  ${ok('✓')} ${s}`);
  const no = (s, fix) => out(`  ${bad('!')} ${s}${fix ? `\n      ${dim(fix)}` : ''}`);
  out(`\n  ${orange('locket')} ${dim('v' + pkg.version)}: checking every part\n`);
  if (Vault.exists()) {
    try {
      const f = JSON.parse(fs.readFileSync(Vault.file(), 'utf8'));
      yes(`Your vault is there, locked (${f.kdf.name}, ${Math.round(f.kdf.N * f.kdf.r * 128 / 1048576)} MB per guess, AES-256-GCM). Last saved ${new Date(f.saved).toLocaleString()}.`);
      if (process.platform !== 'win32' && (fs.statSync(Vault.file()).mode & 0o077)) no('Other accounts on this Mac could read the vault file.', `Fix: chmod 600 ${Vault.file()}`);
      if (fs.existsSync(Vault.file() + '.bak')) yes('The previous version is kept too (vault.json.bak).');
    } catch (e) { no(`The vault file can't be read: ${e.message}`, `If you have vault.json.bak in ${Vault.home()}, copy it over vault.json.`); }
  } else out(`  ${dim('·')} No vault yet. Open locket to make one: locket`);
  const r = await running();
  if (r) { const st = await ask(r, 'status', {}).catch(() => null); yes(`locket is running (port ${r.port})${st ? `, ${st.unlocked ? 'unlocked' : 'locked'}` : ''}.`); }
  else out(`  ${dim('·')} locket isn't running right now. ${dim("That's fine: it starts when you open it.")}`);
  if (WIN) {
    const prefs = require('./server').prefs();
    const t = require('./unlock').available();
    if (prefs.touch) { if (t.hello) yes('Windows Hello unlock is on.'); else no("Windows Hello unlock is on, but Windows Hello isn't set up on this PC.", 'Set it up in Settings › Accounts › Sign-in options, use your master password, or: locket hello off'); }
    else out(`  ${dim('·')} Windows Hello unlock is off.${t.hello ? dim(' Turn it on in locket › Settings.') : ''}`);
  }
  if (MAC) {
    const prefs = require('./server').prefs();
    const t = require('./unlock').available();
    if (prefs.touch) { if (t.touchId || t.password) yes(`Touch ID unlock is on (${t.touchId ? 'Touch ID' : "your Mac's password"}).`); else no("Touch ID unlock is on, but macOS can't check it here.", 'Use your master password, or: locket touchid off'); }
    else out(`  ${dim('·')} Touch ID unlock is off.${t.touchId ? dim(' Turn it on in locket › Settings.') : ''}`);
    const Mac = require('./mac');
    const p = Mac.panel.status();
    if (Mac.agentState().installed) {
      if (p.running) yes('The menu bar armadillo is there: click it for the side panel.'); else no("The side panel isn't running.", `${p.err ? 'It said: ' + p.err + '. ' : ''}locket on starts it.`);
      if (p.running && p.hotkey === 'carbon') yes('⌃⌥L opens the panel.'); else if (p.running) no(`⌃⌥L isn't locket's${p.hotkeyWhy ? ` (${p.hotkeyWhy})` : ''}.`, 'The menu bar armadillo always works.');
    } else out(`  ${dim('·')} Not set up to start at login. ${dim('For the menu bar armadillo and ⌃⌥L: locket on')}`);
  }
  out('');
}

function installUrl(kind) {
  let hub = '';
  try { hub = fs.readFileSync(path.join(Vault.home(), 'hub'), 'utf8').trim(); } catch { /* from GitHub */ }
  if (/^https?:\/\//.test(hub)) return `${hub.replace(/\/+$/, '')}/install.${kind}`;
  return `https://raw.githubusercontent.com/dpatel7-dev/locket/main/install.${kind}`;
}
function update() {
  const { spawnSync } = require('child_process');
  const win = process.platform === 'win32';
  const url = installUrl(win ? 'ps1' : 'sh');
  out(`  Updating from ${url}`);
  const r = win ? spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', `irm ${url} | iex`], { stdio: 'inherit' }) : spawnSync('sh', ['-c', `curl -fsSL "${url}" | sh`], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error('The update did not finish. Your current version still works.');
}
async function uninstall() {
  if (MAC) require('./mac').tearDown();
  const root = Vault.home();
  let launcher = '';
  try { launcher = fs.readFileSync(path.join(root, 'launcher'), 'utf8').trim(); } catch { /* not from the installer */ }
  gone(path.join(root, 'app'));
  gone(path.join(root, 'node'));
  if (launcher && /locket(\.cmd)?$/.test(launcher)) fs.rmSync(launcher, { force: true });
  out(`  locket is uninstalled. ${dim(`Your vault is still in ${root} (still locked). Keep it if you might come back; delete that folder to remove it for good.`)}`);
}


/** Delete a folder. Windows won't delete a program while it runs (this app's own node.exe, when it has
 *  one): whatever is left goes a moment after it has finished. */
function gone(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true }); return; } catch (e) { if (process.platform !== 'win32') throw e; }
  require('child_process').spawn('cmd', ['/d', '/c', `ping -n 3 127.0.0.1 >nul & rmdir /s /q "${dir}"`], { detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true }).unref();
}
module.exports = { main, HELP, find };
