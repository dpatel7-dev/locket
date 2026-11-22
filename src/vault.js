'use strict';
// locket's vault: your passwords, locked with your master password.
//
// How the lock works (the same idea as Bitwarden and 1Password):
//   - Your master password goes through scrypt (deliberately slow, and needs
//     lots of memory, so guessing it takes a very long time even with
//     powerful computers) to make a key.
//   - That key locks the vault key: 32 random bytes made when you start.
//   - The vault key locks your passwords with AES-256-GCM, which also notices
//     if anyone changed the file.
//   - Your master password is never saved anywhere. Without it (or Touch ID,
//     if you turned that on), the file is just noise.
//
// The file: ~/.locket/vault.json (readable by your Mac account only), with the
// previous version kept next to it as vault.json.bak.

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const home = () => process.env.LOCKET_HOME || path.join(os.homedir(), '.locket');
const file = () => path.join(home(), 'vault.json');
const KDF = { name: 'scrypt', N: 2 ** 17, r: 8, p: 1 }; // about 128 MB and half a second per try
const TEST_KDF = { name: 'scrypt', N: 2 ** 10, r: 8, p: 1 };
const kdfFor = () => (process.env.LOCKET_FAST_KDF ? TEST_KDF : KDF);
const b64 = (b) => Buffer.from(b).toString('base64');
const unb64 = (s) => Buffer.from(String(s || ''), 'base64');

function wrong() { return Object.assign(new Error("That's not your master password."), { code: 'WRONG', status: 401 }); }

function derive(master, kdf, salt) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(String(master).normalize('NFKC'), salt, 32, { N: kdf.N, r: kdf.r, p: kdf.p, maxmem: 160 * kdf.N * kdf.r + 64 * 1024 * 1024 }, (e, k) => (e ? reject(e) : resolve(k)));
  });
}
function seal(key, data, aad) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(Buffer.from(aad));
  const out = Buffer.concat([c.update(data), c.final()]);
  return { iv: b64(iv), tag: b64(c.getAuthTag()), data: b64(out) };
}
function open(key, box, aad) {
  const d = crypto.createDecipheriv('aes-256-gcm', key, unb64(box.iv));
  d.setAAD(Buffer.from(aad));
  d.setAuthTag(unb64(box.tag));
  return Buffer.concat([d.update(unb64(box.data)), d.final()]);
}

const exists = () => fs.existsSync(file());
function read() {
  const f = JSON.parse(fs.readFileSync(file(), 'utf8'));
  if (f.locket !== 1 || !f.kdf || !f.key || !f.vault) throw new Error("locket's vault file doesn't look right.");
  return f;
}
function write(f) {
  fs.mkdirSync(home(), { recursive: true, mode: 0o700 });
  const tmp = file() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(f, null, 1), { mode: 0o600 });
  if (fs.existsSync(file())) fs.copyFileSync(file(), file() + '.bak');
  try { fs.chmodSync(file() + '.bak', 0o600); } catch { /* fine */ }
  fs.renameSync(tmp, file());
}

/** Start a new vault. Returns the vault key (kept in memory while unlocked). */
async function create(master, { hint = '' } = {}) {
  if (exists()) throw new Error('There is already a vault here.');
  if (String(master).length < 8) throw new Error('Your master password needs at least 8 characters.');
  const kdf = { ...kdfFor(), salt: b64(crypto.randomBytes(16)) };
  const kek = await derive(master, kdf, unb64(kdf.salt));
  const key = crypto.randomBytes(32);
  const f = { locket: 1, kdf, key: seal(kek, key, 'locket key 1'), vault: seal(key, Buffer.from(JSON.stringify({ items: [], settings: {} })), 'locket vault 1'), hint: String(hint).slice(0, 120), saved: Date.now() };
  write(f);
  kek.fill(0);
  return key;
}

/** Your master password → the vault key (or an error that says it's wrong). */
async function unlock(master) {
  const f = read();
  const kek = await derive(master, f.kdf, unb64(f.kdf.salt));
  try { return open(kek, f.key, 'locket key 1'); } catch { throw wrong(); } finally { kek.fill(0); }
}

/** Is this the vault key? (For Touch ID: the key comes from the Keychain.) */
function check(key) {
  try { load(key); return true; } catch { return false; }
}

function load(key) {
  const f = read();
  const d = JSON.parse(open(key, f.vault, 'locket vault 1').toString('utf8'));
  return { items: Array.isArray(d.items) ? d.items : [], settings: d.settings || {} };
}
function save(key, data) {
  const f = read();
  f.vault = seal(key, Buffer.from(JSON.stringify({ items: data.items, settings: data.settings || {} })), 'locket vault 1');
  f.saved = Date.now();
  write(f);
}

/** A new master password: only the vault key's lock changes (Touch ID keeps working). */
async function changeMaster(oldMaster, newMaster, hint) {
  if (String(newMaster).length < 8) throw new Error('Your new master password needs at least 8 characters.');
  const key = await unlock(oldMaster);
  const f = read();
  f.kdf = { ...kdfFor(), salt: b64(crypto.randomBytes(16)) };
  const kek = await derive(newMaster, f.kdf, unb64(f.kdf.salt));
  f.key = seal(kek, key, 'locket key 1');
  kek.fill(0);
  if (hint !== undefined) f.hint = String(hint).slice(0, 120);
  write(f);
  return key;
}
const hint = () => { try { return read().hint || ''; } catch { return ''; } };

// ── things in the vault ──
const id = () => crypto.randomBytes(6).toString('hex');
const str = (v, n) => String(v == null ? '' : v).slice(0, n);
function cleanUrl(u) {
  u = str(u, 1000).trim();
  if (!u) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return u;
  return 'https://' + u;
}
function clean(x = {}, was = null) {
  const now = Date.now();
  const item = {
    id: (was && was.id) || x.id || id(),
    type: x.type === 'note' ? 'note' : 'login',
    name: str(x.name, 200).trim() || hostOf(x.url) || (x.type === 'note' ? 'A note' : 'A login'),
    url: cleanUrl(x.url), user: str(x.user, 500), pass: str(x.pass, 1000), totp: str(x.totp, 1000).trim(), notes: str(x.notes, 20000),
    fav: !!x.fav, made: (was && was.made) || x.made || now, changed: now, used: (was && was.used) || 0,
    history: (was && was.history) || [], deleted: (was && was.deleted) || 0,
  };
  if (was && was.pass && was.pass !== item.pass) item.history = [{ pass: was.pass, until: now }, ...item.history].slice(0, 5);
  if (was && was.pass === item.pass) item.passChanged = was.passChanged || was.made; else item.passChanged = now;
  return item;
}
function hostOf(u) { try { return new URL(cleanUrl(u)).hostname.replace(/^www\./, ''); } catch { return ''; } }

// ── making passwords ──
const SETS = { lower: 'abcdefghijkmnopqrstuvwxyz', upper: 'ABCDEFGHJKLMNPQRSTUVWXYZ', digits: '23456789', symbols: '!@#$%^&*-_=+?' };
function generate({ kind = 'chars', length = 20, numbers = true, symbols = true, words = 6 } = {}) {
  if (kind === 'words') {
    const list = require('./words');
    const n = Math.max(3, Math.min(12, Math.round(words) || 6));
    const w = Array.from({ length: n }, () => list[crypto.randomInt(list.length)]);
    const cap = crypto.randomInt(n);
    w[cap] = w[cap][0].toUpperCase() + w[cap].slice(1);
    if (numbers) w.splice(crypto.randomInt(n + 1), 0, String(crypto.randomInt(10, 100)));
    return w.join('-');
  }
  const len = Math.max(8, Math.min(100, Math.round(length) || 20));
  const groups = [SETS.lower, SETS.upper, numbers && SETS.digits, symbols && SETS.symbols].filter(Boolean);
  const all = groups.join('');
  for (;;) {
    let p = '';
    for (let i = 0; i < len; i++) p += all[crypto.randomInt(all.length)];
    if (groups.every((g) => [...p].some((c) => g.includes(c)))) return p; // at least one of each kind
  }
}

// ── 2-step codes (TOTP, what authenticator apps show) ──
function base32(s) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  s = String(s).toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0, val = 0;
  const out = [];
  for (const c of s) {
    const i = A.indexOf(c);
    if (i < 0) throw new Error("That 2-step key has letters that can't be in one.");
    val = (val << 5) | i; bits += 5;
    if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}
function totpParams(s) {
  s = String(s || '').trim();
  if (!s) return null;
  if (/^otpauth:\/\//i.test(s)) {
    const u = new URL(s);
    return { secret: base32(u.searchParams.get('secret') || ''), digits: Number(u.searchParams.get('digits')) || 6, period: Number(u.searchParams.get('period')) || 30, algo: (u.searchParams.get('algorithm') || 'SHA1').toLowerCase().replace('-', '') };
  }
  return { secret: base32(s), digits: 6, period: 30, algo: 'sha1' };
}
/** The code an authenticator app would show right now, and how many seconds it has left. */
function totp(s, now = Date.now()) {
  const p = totpParams(s);
  if (!p || !p.secret.length) return null;
  const step = Math.floor(now / 1000 / p.period);
  const msg = Buffer.alloc(8);
  msg.writeUInt32BE(Math.floor(step / 2 ** 32), 0);
  msg.writeUInt32BE(step >>> 0, 4);
  const h = crypto.createHmac(['sha1', 'sha256', 'sha512'].includes(p.algo) ? p.algo : 'sha1', p.secret).update(msg).digest();
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return { code: String(n % 10 ** p.digits).padStart(p.digits, '0'), left: p.period - (Math.floor(now / 1000) % p.period), period: p.period };
}

// ── the check-up ──
function health(items) {
  const Strength = require('../web/strength');
  const live = items.filter((i) => !i.deleted && i.type === 'login' && i.pass);
  const byPass = {};
  for (const i of live) (byPass[i.pass] = byPass[i.pass] || []).push(i.id);
  const reused = Object.values(byPass).filter((ids) => ids.length > 1);
  const weak = live.filter((i) => Strength.score(i.pass).score < 2).map((i) => i.id);
  const noTwoStep = live.filter((i) => !i.totp).length;
  return { reused, weak, total: live.length, noTwoStep };
}

/**
 * Has this password shown up in a data breach? Uses Have I Been Pwned's
 * k-anonymity check: only the first 5 characters of the password's SHA-1
 * fingerprint leave this computer, never the password (or its full
 * fingerprint). Resolves the number of times it was seen (0 = never).
 */
async function pwned(pass, { fetcher = fetch } = {}) {
  const h = crypto.createHash('sha1').update(String(pass), 'utf8').digest('hex').toUpperCase();
  const r = await fetcher(`https://api.pwnedpasswords.com/range/${h.slice(0, 5)}`, { headers: { 'Add-Padding': 'true', 'User-Agent': 'locket-password-checkup' }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`The leak check answered ${r.status}.`);
  const text = await r.text();
  for (const line of text.split('\n')) {
    const [suffix, count] = line.trim().split(':');
    if (suffix === h.slice(5)) return Number(count) || 0;
  }
  return 0;
}

module.exports = { home, file, exists, create, unlock, check, load, save, changeMaster, hint, clean, generate, totp, totpParams, base32, health, pwned, hostOf, cleanUrl, KDF };
