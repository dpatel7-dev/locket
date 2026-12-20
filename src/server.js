'use strict';
// locket's background part: serves the window and the side panel on this
// computer only (127.0.0.1, behind a secret address), and holds the vault
// key in memory while locket is unlocked. Locking (or 15 quiet minutes, or
// stopping this) wipes it, and then nothing comes out without your master
// password or Touch ID.

const fs = require('fs');
const path = require('path');
const Vault = require('./vault');
const Local = require('./local');
const Unlock = require('./unlock');
const LOCK = Unlock.name(); // Touch ID on a Mac, Windows Hello on Windows
const PC = process.platform === 'win32' ? 'PC' : 'Mac';
const OSN = process.platform === 'win32' ? 'Windows' : 'macOS';
const Keychain = require('./keychain');
const Clip = require('./clip');
const Importer = require('./importer');
const Strength = require('../web/strength');
const Sites = require('./sites');
const crypto = require('crypto');
const pkg = require('../package.json');

const WEB = path.join(__dirname, '..', 'web');
const home = Vault.home;
const secret = () => Local.secretIn(path.join(home(), 'secret'));
const portFile = () => path.join(home(), 'port');
const runningPort = () => { try { return Number(fs.readFileSync(portFile(), 'utf8')) || 0; } catch { return 0; } };
const PREFS = { touch: false, lockAfter: 15, clearAfter: 30 };
const prefsFile = () => path.join(home(), 'prefs.json');
function prefs() { try { return { ...PREFS, ...JSON.parse(fs.readFileSync(prefsFile(), 'utf8')) }; } catch { return { ...PREFS }; } }
function setPrefs(p) { fs.mkdirSync(home(), { recursive: true, mode: 0o700 }); fs.writeFileSync(prefsFile(), JSON.stringify({ ...prefs(), ...p }, null, 1), { mode: 0o600 }); return prefs(); }
const oops = (msg, status = 400) => Object.assign(new Error(msg), { status });

// ── locket in Chrome: browsers that paired with a code, each with its own key ──
const chromeFile = () => path.join(home(), 'chrome.json');
function browsers() { try { const b = JSON.parse(fs.readFileSync(chromeFile(), 'utf8')); return Array.isArray(b) ? b : []; } catch { return []; } }
function setBrowsers(list) { fs.mkdirSync(home(), { recursive: true, mode: 0o700 }); fs.writeFileSync(chromeFile(), JSON.stringify(list, null, 1), { mode: 0o600 }); }
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
/** Where locket for Chrome lives in the app, and where it's put for you to load into Chrome. */
const EXT_SRC = path.join(__dirname, '..', 'extension');
const extHome = () => path.join(require('os').homedir(), 'locket for Chrome');
function copyExtension() {
  fs.rmSync(extHome(), { recursive: true, force: true });
  fs.cpSync(EXT_SRC, extHome(), { recursive: true });
  return extHome();
}

/** What the list shows: no passwords or 2-step keys (those come one at a time, when asked). */
function listView(items) {
  const counts = {};
  for (const i of items) if (!i.deleted && i.pass) counts[i.pass] = (counts[i.pass] || 0) + 1;
  return items.map((i) => ({
    id: i.id, type: i.type, name: i.name, url: i.url, host: Vault.hostOf(i.url), user: i.user, fav: i.fav,
    hasPass: !!i.pass, hasTotp: !!i.totp, made: i.made, changed: i.changed, used: i.used, deleted: i.deleted || 0,
    score: i.pass ? Strength.score(i.pass).score : null, reused: i.pass ? counts[i.pass] > 1 : false,
    peek: i.type === 'note' ? String(i.notes || '').split('\n')[0].slice(0, 80) : '',
  }));
}

async function start({ port, log = (s) => process.stdout.write(`${new Date().toLocaleTimeString()}  ${s}\n`) } = {}) {
  let key = null, data = null, last = 0, fails = 0, waitUntil = 0;
  let leaks = {}; // id → times seen in breaches (from the last check)
  let pairing = null; // { code, until, tries } while the "locket in Chrome" code is showing
  const sec = secret();
  let server;
  for (const p of port != null ? [port] : [8761, 8771, 8781, 0]) {
    try {
      server = await Local.serve({
        port: p, secret: sec, web: WEB, header: 'x-locket',
        config: (req, url) => ({ version: pkg.version, mac: process.platform === 'darwin', hello: process.platform === 'win32', lock: LOCK, panel: url.searchParams.get('panel') === '1' }),
        api: (what, body) => api(what, body || {}),
        outside: (req, res, url, send) => chrome(req, url, send),
      });
      break;
    } catch (e) { if (e.code !== 'EADDRINUSE') throw e; }
  }
  if (!server) throw new Error("locket couldn't find a free port.");
  fs.writeFileSync(portFile(), String(server.port), { mode: 0o600 });
  // keep the copy of locket for Chrome in your home folder up to date (Chrome picks it up when it restarts)
  try { if (fs.existsSync(extHome()) && JSON.parse(fs.readFileSync(path.join(extHome(), 'manifest.json'), 'utf8')).version !== pkg.version) copyExtension(); } catch { /* fine */ }
  try { const P = require('./mac').panel; P.setUrl(`${server.url}?panel=1`); if (P.status().running) P.reload(); } catch (e) { log(`side panel: ${e.message}`); }

  function lock() { if (key) key.fill(0); key = null; data = null; leaks = {}; }
  function opened(k) { key = Buffer.from(k); data = Vault.load(key); last = Date.now(); fails = 0; }
  const saveAll = () => Vault.save(key, data);
  const live = () => data.items;
  const need = (id) => { const i = data.items.find((x) => x.id === id); if (!i) throw oops("That's not in locket any more.", 404); return i; };
  const view = () => ({ items: listView(data.items), leaks, prefs: prefs() });

  // lock after a quiet while
  const timer = setInterval(() => { if (key && Date.now() - last > prefs().lockAfter * 60000) { lock(); log('locked (quiet for a while)'); } }, 15000);
  timer.unref();

  // ── locket for Chrome talks to these (outside the secret address; it brings the key it got when you paired) ──
  async function chrome(req, url, send) {
    if (!url.pathname.startsWith('/ext/')) return false;
    // only a browser extension can send this Origin; websites can't pretend to be one
    if (req.method !== 'POST' || !/^chrome-extension:\/\/[a-p]{32}$/.test(String(req.headers.origin || ''))) { send(403, { error: 'not allowed' }); return true; }
    const chunks = []; let size = 0;
    for await (const c of req) { size += c.length; if (size > 64 * 1024) { send(413, { error: 'too big' }); return true; } chunks.push(c); }
    let b = {};
    try { b = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}; } catch { send(400, { error: 'not JSON' }); return true; }
    const what = url.pathname.slice(5);
    if (what === 'pair') {
      if (!pairing || Date.now() > pairing.until) { send(400, { error: 'Show a new code in locket first: locket in Chrome › Show a code.' }); return true; }
      if (String(b.code || '').replace(/\D/g, '') !== pairing.code) {
        if (++pairing.tries >= 5) pairing = null;
        send(401, { error: pairing ? "That's not the code locket shows." : 'Too many wrong codes. Show a new one in locket.' });
        return true;
      }
      pairing = null;
      const token = crypto.randomBytes(32).toString('hex');
      const list = browsers();
      list.push({ id: crypto.randomBytes(4).toString('hex'), hash: sha(token), name: String(b.name || 'Chrome').slice(0, 60), made: Date.now(), seen: Date.now() });
      setBrowsers(list);
      log(`locket in Chrome: paired (${b.name || 'Chrome'})`);
      send(200, { token, version: pkg.version });
      return true;
    }
    const list = browsers();
    const me = list.find((x) => x.hash === sha(req.headers['x-locket-ext'] || ''));
    if (!me) { send(401, { error: 'This browser isn\'t connected to locket any more. Connect it again from the locket button.' }); return true; }
    if (Date.now() - (me.seen || 0) > 3600000) { me.seen = Date.now(); setBrowsers(list); }
    const p = prefs();
    const host = String(b.host || '').toLowerCase().slice(0, 253);
    const out = (o) => { send(200, o); return true; };
    if (what === 'status') return out({ unlocked: !!key, touch: p.touch, version: pkg.version });
    if (what === 'unlock') {
      if (!p.touch) { send(400, { error: `${LOCK} unlock is off. Open locket and type your master password.` }); return true; }
      try { await api('unlock-touch', {}); return out({ unlocked: true }); } catch (e) { send(e.status || 400, { error: e.message }); return true; }
    }
    if (what === 'open') { require('./open').openWindow(server.url, { width: 1160, height: 780 }); return out({ ok: true }); }
    if (what === 'generate') return out({ pass: Vault.generate({ length: 20 }) });
    if (!key) return out({ locked: true, touch: p.touch });
    last = Date.now();
    const mine = () => data.items.filter((i) => !i.deleted && i.type === 'login' && i.url && Sites.sameSite(i.url, host));
    if (what === 'logins') {
      return out({ site: Sites.site(host), logins: mine().sort((a, x) => (x.used || 0) - (a.used || 0)).map((i) => ({ id: i.id, name: i.name, user: i.user, host: Vault.hostOf(i.url), hasPass: !!i.pass, hasTotp: !!i.totp })) });
    }
    if (what === 'fill') {
      // a password only goes to a page on the website it was saved for
      const i = mine().find((x) => x.id === b.id);
      if (!i) { send(404, { error: 'locket has nothing saved for this website by that name.' }); return true; }
      i.used = Date.now();
      saveAll();
      return out({ user: i.user, pass: i.pass, totp: i.totp ? (Vault.totp(i.totp) || {}).code : '' });
    }
    if (what === 'check' || what === 'save') {
      const user = String(b.user || '').slice(0, 500), pass = String(b.pass || '').slice(0, 1000);
      if (!pass || !host) { send(400, { error: 'Nothing to save.' }); return true; }
      const same = mine().find((i) => i.user.trim().toLowerCase() === user.trim().toLowerCase());
      const status = !same ? 'new' : same.pass === pass ? 'same' : 'update';
      if (what === 'check' || status === 'same') return out({ status, id: same ? same.id : null });
      let item;
      if (same) { item = Vault.clean({ ...same, pass }, same); data.items[data.items.indexOf(same)] = item; delete leaks[item.id]; }
      else { item = Vault.clean({ url: String(b.origin || `https://${host}`).slice(0, 500), name: Sites.nameFor(host), user, pass }); data.items.push(item); }
      saveAll();
      log(`locket in Chrome: ${status === 'new' ? 'saved' : 'updated'} a login for ${Sites.site(host)}`);
      return out({ status: status === 'new' ? 'saved' : 'updated', id: item.id });
    }
    send(404, { error: `locket doesn't know "${what}".` });
    return true;
  }

  async function api(what, b) {
    const p = prefs();
    switch (what) {
      case 'status': return { exists: Vault.exists(), unlocked: !!key, touch: p.touch, hint: key ? '' : Vault.hint(), wait: Math.max(0, Math.ceil((waitUntil - Date.now()) / 1000)), version: pkg.version };
      case 'generate': return { pass: Vault.generate(b) };
      case 'strength': return Strength.score(b.pass);
      case 'panel': {
        const P = require('./mac').panel;
        if (b.do === 'hide') P.hide(); else if (b.do === 'show') await P.show(); else P.toggle();
        return { ok: true };
      }
      case 'window': require('./open').openWindow(server.url, { width: 1160, height: 780 }); return { ok: true };
      case 'create': {
        if (Vault.exists()) throw oops('locket already has a vault. Unlock it instead.', 409);
        if (b.master !== b.again) throw oops("The two passwords don't match.");
        const s = Strength.score(b.master);
        if (String(b.master || '').length < 10 || s.score < 2) throw oops(`Pick a stronger master password: ${s.tip || 'at least 10 characters'}`);
        opened(await Vault.create(b.master, { hint: b.hint }));
        log('made a new vault');
        return { unlocked: true, ...view() };
      }
      case 'unlock': {
        if (key) return { unlocked: true, ...view() };
        if (Date.now() < waitUntil) throw oops(`Too many tries. Wait ${Math.ceil((waitUntil - Date.now()) / 1000)} seconds.`, 429);
        try { opened(await Vault.unlock(String(b.master || ''))); } catch (e) {
          if (e.code !== 'WRONG') throw e;
          fails++;
          if (fails >= 5) waitUntil = Date.now() + Math.min(15 * 60, 30 * 2 ** (fails - 5)) * 1000;
          throw oops(fails >= 5 ? `That's not it, and that was ${fails} tries: wait ${Math.ceil((waitUntil - Date.now()) / 1000)} seconds.` : "That's not your master password.", 401);
        }
        return { unlocked: true, ...view() };
      }
      case 'unlock-touch': {
        if (key) return { unlocked: true, ...view() };
        if (!p.touch) throw oops(`${LOCK} unlock is off. Use your master password.`);
        const r = await Unlock.check('unlock your passwords', { app: 'locket' });
        if (!r.ok) throw oops(r.why === 'cancelled' ? 'Cancelled.' : r.why === 'unavailable' || r.why === 'not a Mac' ? `This ${PC} can't check ${LOCK} here. Use your master password.` : `${OSN} said no (${r.why}).`, 401);
        const k = Keychain.get();
        if (!k || !Vault.check(k)) { setPrefs({ touch: false }); throw oops(`${LOCK} unlock needs turning on again: unlock with your master password, then Settings › ${LOCK}.`, 401); }
        opened(k);
        k.fill(0);
        return { unlocked: true, ...view() };
      }
    }
    if (!key) throw oops('locket is locked.', 423);
    last = Date.now();
    switch (what) {
      case 'lock': lock(); return { unlocked: false };
      case 'items': return view();
      case 'item': { const i = need(b.id); return { item: { ...i, strength: i.pass ? Strength.score(i.pass) : null, leaks: leaks[i.id] || 0 } }; }
      case 'save': {
        const was = b.item && b.item.id ? data.items.find((x) => x.id === b.item.id) : null;
        const item = Vault.clean(b.item, was);
        if (item.totp) { try { Vault.totp(item.totp); } catch (e) { throw oops(`The 2-step key doesn't look right: ${e.message}`); } }
        if (was) data.items[data.items.indexOf(was)] = item; else data.items.push(item);
        if (was && was.pass !== item.pass) delete leaks[item.id];
        saveAll();
        return { id: item.id, ...view() };
      }
      case 'delete': { const i = need(b.id); i.deleted = Date.now(); saveAll(); return view(); }
      case 'restore': { const i = need(b.id); i.deleted = 0; saveAll(); return view(); }
      case 'purge': {
        // gone for good: deleted ones (all of them, or one)
        data.items = data.items.filter((i) => !(i.deleted && (!b.id || i.id === b.id)));
        saveAll();
        return view();
      }
      case 'fav': { const i = need(b.id); i.fav = !!b.on; saveAll(); return view(); }
      case 'copy': {
        const i = need(b.id);
        const value = b.what === 'user' ? i.user : b.what === 'totp' ? (Vault.totp(i.totp) || {}).code : b.what === 'url' ? i.url : b.what === 'notes' ? i.notes : i.pass;
        if (!value) throw oops('There\'s nothing to copy there.');
        i.used = Date.now();
        saveAll();
        const secretOne = b.what === 'pass' || b.what === 'totp';
        if (await Clip.copy(value, { clearAfter: secretOne ? p.clearAfter : 0 })) return { copied: true, clears: secretOne ? p.clearAfter : 0 };
        return { value, clears: secretOne ? p.clearAfter : 0 };
      }
      case 'code': { const i = need(b.id); return { code: i.totp ? Vault.totp(i.totp) : null }; }
      case 'health': return { ...Vault.health(data.items), leaks, checked: Object.keys(leaks).length > 0 };
      case 'pwned': {
        // only the first 5 characters of each password's fingerprint are sent (see vault.js)
        const out = {};
        const seen = {};
        let failed = 0;
        for (const i of data.items.filter((x) => !x.deleted && x.pass)) {
          try { seen[i.pass] = seen[i.pass] != null ? seen[i.pass] : await Vault.pwned(i.pass); out[i.id] = seen[i.pass]; } catch { failed++; }
          if (failed >= 3 && !Object.keys(out).length) throw oops("locket couldn't reach the leak check (Have I Been Pwned). Is the internet on? A school network may block it.");
        }
        leaks = Object.fromEntries(Object.entries(out).filter(([, n]) => n > 0));
        return { leaks, checked: Object.keys(out).length, failed, ...view() };
      }
      case 'import': {
        const r = Importer.parse(b.text);
        const sig = (i) => `${Vault.hostOf(i.url)}\n${i.user}\n${i.pass}\n${i.type === 'note' ? i.notes : ''}`;
        const have = new Set(live().filter((i) => !i.deleted).map(sig));
        let added = 0, skipped = 0;
        for (const x of r.items) {
          const item = Vault.clean(x);
          if (have.has(sig(item))) { skipped++; continue; }
          have.add(sig(item));
          data.items.push(item);
          added++;
        }
        saveAll();
        log(`brought in ${added} from ${r.from}`);
        return { added, skipped, from: r.from, ...view() };
      }
      case 'export': {
        await Vault.unlock(String(b.master || '')).then((k) => k.fill(0)).catch(() => { throw oops("That's not your master password.", 401); });
        return { csv: Importer.toCsv(data.items), name: `locket-passwords-${new Date().toISOString().slice(0, 10)}.csv` };
      }
      case 'chrome-code': {
        pairing = { code: String(crypto.randomInt(0, 1000000)).padStart(6, '0'), until: Date.now() + 5 * 60000, tries: 0 };
        return { code: pairing.code, until: pairing.until, browsers: browsers().map(({ hash, ...x }) => x) };
      }
      case 'chrome-list': return { browsers: browsers().map(({ hash, ...x }) => x), pairing: !!pairing && Date.now() < pairing.until, folder: fs.existsSync(extHome()) ? extHome() : '' };
      case 'chrome-forget': setBrowsers(browsers().filter((x) => x.id !== b.id)); return { browsers: browsers().map(({ hash, ...x }) => x) };
      case 'chrome-folder': {
        const where = copyExtension();
        if (process.platform === 'darwin') require('child_process').spawn('open', ['-R', path.join(where, 'manifest.json')], { stdio: 'ignore', detached: true }).unref();
        return { folder: where };
      }
      case 'prefs': {
        const ch = {};
        if ([1, 5, 15, 30, 60, 240].includes(Number(b.lockAfter))) ch.lockAfter = Number(b.lockAfter);
        if ([10, 30, 60, 0].includes(Number(b.clearAfter))) ch.clearAfter = Number(b.clearAfter);
        return { prefs: setPrefs(ch) };
      }
      case 'touch': {
        if (b.on) {
          const r = await Unlock.check(`turn on ${LOCK} for locket`, { app: 'locket' });
          if (!r.ok) throw oops(r.why === 'cancelled' ? 'Nothing changed (you cancelled).' : r.why === 'unavailable' || r.why === 'not a Mac' ? (process.platform === 'win32' ? "Windows Hello isn't set up on this PC. Set it up in Settings › Accounts › Sign-in options, then try again." : "This Mac can't use Touch ID or its password here.") : `${OSN} said no (${r.why}).`);
          if (!Keychain.store(key)) throw oops(process.platform === 'win32' ? "Windows didn't lock the key away. Windows Hello unlock stays off." : "macOS's Keychain didn't take it. Touch ID unlock stays off.");
          return { prefs: setPrefs({ touch: true }) };
        }
        Keychain.remove();
        return { prefs: setPrefs({ touch: false }) };
      }
      case 'change-master': {
        if (b.next !== b.again) throw oops("The two new passwords don't match.");
        const s = Strength.score(b.next);
        if (String(b.next || '').length < 10 || s.score < 2) throw oops(`Pick a stronger master password: ${s.tip || 'at least 10 characters'}`);
        try { (await Vault.changeMaster(b.old, b.next, b.hint)).fill(0); } catch (e) { if (e.code === 'WRONG') throw oops("Your current master password isn't right.", 401); throw e; }
        return { ok: true };
      }
      default: throw oops(`locket doesn't know "${what}".`, 404);
    }
  }

  log(`locket ${pkg.version} is ready: ${server.url}`);
  return {
    url: server.url, port: server.port, secret: sec, api, lock, unlocked: () => !!key,
    close: async () => { clearInterval(timer); lock(); await server.close(); try { if (runningPort() === server.port) fs.rmSync(portFile()); } catch { /* fine */ } },
  };
}

module.exports = { start, runningPort, secret, prefs, setPrefs, listView, copyExtension, extHome, browsers };
