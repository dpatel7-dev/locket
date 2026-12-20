'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'locket-'));
process.env.LOCKET_FAST_KDF = '1';
process.env.LOCKET_NO_CLIP = '1';

test('the vault: locked with the master password, and nothing readable in the file', async () => {
  process.env.LOCKET_HOME = tmp();
  const Vault = require('../src/vault');
  const key = await Vault.create('correct horse battery', { hint: 'a horse' });
  assert.strictEqual(key.length, 32);
  Vault.save(key, { items: [Vault.clean({ url: 'github.com', user: 'me', pass: 'SuperSecret-123!' })] });
  const raw = fs.readFileSync(Vault.file(), 'utf8');
  assert.ok(!raw.includes('SuperSecret') && !raw.includes('github'), 'the file is all locked up');
  if (process.platform !== 'win32') assert.strictEqual(fs.statSync(Vault.file()).mode & 0o077, 0);
  await assert.rejects(Vault.unlock('wrong password'), (e) => e.code === 'WRONG');
  const k2 = await Vault.unlock('correct horse battery');
  assert.deepStrictEqual(k2, key);
  assert.strictEqual(Vault.load(k2).items[0].pass, 'SuperSecret-123!');
  assert.strictEqual(Vault.hint(), 'a horse');
  // tampering is noticed
  const f = JSON.parse(raw);
  const data = Buffer.from(f.vault.data, 'base64'); data[0] ^= 1; f.vault.data = data.toString('base64');
  fs.writeFileSync(Vault.file(), JSON.stringify(f));
  assert.throws(() => Vault.load(key));
  fs.copyFileSync(Vault.file() + '.bak', Vault.file());
  // a new master password keeps the same vault key (so Touch ID keeps working)
  const k3 = await Vault.changeMaster('correct horse battery', 'new longer master pw', 'new hint');
  assert.deepStrictEqual(k3, key);
  await assert.rejects(Vault.unlock('correct horse battery'));
  assert.deepStrictEqual(await Vault.unlock('new longer master pw'), key);
  assert.strictEqual(Vault.check(key), true);
  assert.strictEqual(Vault.check(Buffer.alloc(32)), false);
  // the real setting is strong
  assert.ok(Vault.KDF.N >= 2 ** 17);
});

test('changing a password keeps the old ones in its history', () => {
  const Vault = require('../src/vault');
  const a = Vault.clean({ url: 'example.com', pass: 'one' });
  assert.strictEqual(a.name, 'example.com');
  assert.strictEqual(a.url, 'https://example.com');
  const b = Vault.clean({ ...a, pass: 'two' }, a);
  assert.strictEqual(b.history[0].pass, 'one');
  assert.strictEqual(b.id, a.id);
  const c = Vault.clean({ ...b, notes: 'x' }, b);
  assert.strictEqual(c.history.length, 1, 'no new history when the password stays the same');
});

test('making passwords', () => {
  const Vault = require('../src/vault');
  const Strength = require('../web/strength');
  const seen = new Set();
  for (let i = 0; i < 50; i++) {
    const p = Vault.generate({ length: 16 });
    assert.strictEqual(p.length, 16);
    assert.ok(/[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p) && /[^a-zA-Z0-9]/.test(p));
    seen.add(p);
  }
  assert.strictEqual(seen.size, 50);
  assert.ok(/^[a-zA-Z]+$/.test(Vault.generate({ length: 12, numbers: false, symbols: false })));
  const w = Vault.generate({ kind: 'words', words: 6 });
  assert.strictEqual(w.split('-').length, 7);
  assert.ok(/[A-Z]/.test(w) && /\d/.test(w));
  assert.ok(Strength.score(w).score >= 3, w);
  assert.ok(require('../src/words').length > 900);
});

test('strength: the obvious ones are weak', () => {
  const S = require('../web/strength');
  for (const p of ['password', 'P@ssw0rd', 'qwerty123', 'sunshine1', '12345678', 'aaaaaaaa', 'Summer2024']) assert.ok(S.score(p).score <= 1, p);
  for (const p of ['R7#qv2!LmZp9@xWc4tY8', 'Kettle-Orbit-Velvet-58-Lagoon-Mint']) assert.ok(S.score(p).score >= 3, p);
  assert.ok(S.score('sunshine1').tip);
});

test('2-step codes match the standard (RFC 6238)', () => {
  const Vault = require('../src/vault');
  const uri = 'otpauth://totp/x?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&digits=8';
  assert.strictEqual(Vault.totp(uri, 59000).code, '94287082');
  assert.strictEqual(Vault.totp(uri, 1111111109000).code, '07081804');
  assert.strictEqual(Vault.totp(uri, 2000000000000).code, '69279037');
  const c = Vault.totp('jbsw y3dp ehpk 3pxp', 59000);
  assert.strictEqual(c.code.length, 6);
  assert.strictEqual(c.left, 1);
  assert.throws(() => Vault.totp('not!base32'));
});

test('bringing passwords in from other apps', () => {
  const I = require('../src/importer');
  const chrome = I.parse('name,url,username,password,note\nGitHub,https://github.com/,me,"p,""1",hi\n');
  assert.strictEqual(chrome.from, 'Chrome');
  assert.deepStrictEqual([chrome.items[0].user, chrome.items[0].pass, chrome.items[0].notes], ['me', 'p,"1', 'hi']);
  const bw = I.parse('folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\n,1,login,Site,,,0,https://site.example,u,pw,JBSWY3DPEHPK3PXP\n,,note,Wifi,"line1\nline2",,0,,,,\n');
  assert.strictEqual(bw.from, 'Bitwarden');
  assert.strictEqual(bw.items.length, 2);
  assert.ok(bw.items[0].fav && bw.items[0].totp);
  assert.strictEqual(bw.items[1].type, 'note');
  assert.strictEqual(bw.items[1].notes, 'line1\nline2');
  const ff = I.parse('"url","username","password","httpRealm","formActionOrigin","guid","timeCreated","timeLastUsed","timePasswordChanged"\n"https://a.example","x","y",,"","{1}","1","1","1"\r\n');
  assert.strictEqual(ff.from, 'Firefox');
  assert.strictEqual(ff.items[0].url, 'https://a.example');
  const safari = I.parse('Title,URL,Username,Password,Notes,OTPAuth\nA,https://a.example,u,p,,\n');
  assert.strictEqual(safari.from, 'Safari');
  const json = I.parse(JSON.stringify({ encrypted: false, items: [{ type: 1, name: 'J', login: { username: 'u', password: 'p', uris: [{ uri: 'https://j.example' }] } }] }));
  assert.strictEqual(json.items[0].url, 'https://j.example');
  assert.throws(() => I.parse(JSON.stringify({ encrypted: true, data: 'x' })), /encrypted/);
  assert.throws(() => I.parse('a,b\n1,2\n'), /password column/);
  // and back out again
  const out = I.toCsv([{ type: 'login', name: 'N, "q"', url: 'u', user: 'x', pass: 'p', totp: '', notes: 'a\nb', fav: true }, { deleted: 1, name: 'gone' }]);
  const back = I.parse(out);
  assert.strictEqual(back.items.length, 1);
  assert.strictEqual(back.items[0].name, 'N, "q"');
  assert.strictEqual(back.items[0].notes, 'a\nb');
});

test('the leak check sends only the first 5 characters of the fingerprint', async () => {
  const Vault = require('../src/vault');
  const sha = require('crypto').createHash('sha1').update('hunter2').digest('hex').toUpperCase();
  let asked = '';
  const fetcher = async (url, o) => { asked = url; assert.strictEqual(o.headers['Add-Padding'], 'true'); return { ok: true, text: async () => `00000AAAA:1\r\n${sha.slice(5)}:17043\r\nFFFFF:0` }; };
  assert.strictEqual(await Vault.pwned('hunter2', { fetcher }), 17043);
  assert.strictEqual(asked, `https://api.pwnedpasswords.com/range/${sha.slice(0, 5)}`);
  assert.strictEqual(await Vault.pwned('something else entirely', { fetcher }), 0);
});

test('the server: making, locking, Touch ID, copying, importing', async () => {
  process.env.LOCKET_HOME = tmp();
  process.env.LOCKET_KEYCHAIN_FAKE = path.join(process.env.LOCKET_HOME, 'kc');
  process.env.UNLOCK_FAKE = 'yes';
  const Server = require('../src/server');
  const s = await Server.start({ port: 0, log: () => {} });
  try {
    assert.deepStrictEqual((await s.api('status')).exists, false);
    await assert.rejects(s.api('items'), (e) => e.status === 423);
    await assert.rejects(s.api('create', { master: 'password12', again: 'password12' }), /stronger/);
    await assert.rejects(s.api('create', { master: 'glossy-tapir-orbits-3', again: 'glossy-tapir-orbits-4' }), /match/);
    await s.api('create', { master: 'glossy-tapir-orbits-3', again: 'glossy-tapir-orbits-3', hint: 'tapir' });
    let r = await s.api('save', { item: { url: 'github.com', user: 'me', pass: 'qwerty123', totp: 'JBSWY3DPEHPK3PXP' } });
    const gh = r.id;
    await s.api('save', { item: { url: 'gitlab.com', user: 'me', pass: 'qwerty123' } });
    await assert.rejects(s.api('save', { item: { url: 'x.com', pass: 'p', totp: 'not base32!' } }), /2-step/);
    r = await s.api('items');
    assert.ok(r.items.every((i) => !('pass' in i) && !('totp' in i)), 'the list never carries passwords');
    assert.ok(r.items.every((i) => i.reused && i.score <= 1));
    assert.strictEqual((await s.api('item', { id: gh })).item.pass, 'qwerty123');
    assert.deepStrictEqual(await s.api('copy', { id: gh, what: 'pass' }), { value: 'qwerty123', clears: 30 });
    assert.match((await s.api('copy', { id: gh, what: 'totp' })).value, /^\d{6}$/);
    const h = await s.api('health');
    assert.strictEqual(h.reused[0].length, 2);
    // import, skipping ones already there
    r = await s.api('import', { text: 'name,url,username,password,note\nGitHub,https://github.com,me,qwerty123,\nNew,https://new.example,n,Np-29!xQ-aa-ZZ,\n' });
    assert.deepStrictEqual([r.added, r.skipped, r.from], [1, 1, 'Chrome']);
    // delete, restore, purge
    await s.api('delete', { id: gh });
    assert.ok((await s.api('items')).items.find((i) => i.id === gh).deleted);
    await s.api('restore', { id: gh });
    await s.api('delete', { id: gh });
    await s.api('purge', {});
    assert.ok(!(await s.api('items')).items.find((i) => i.id === gh));
    // export needs the master password again
    await assert.rejects(s.api('export', { master: 'nope' }), /not your master/);
    assert.match((await s.api('export', { master: 'glossy-tapir-orbits-3' })).csv, /gitlab/);
    // Touch ID unlock
    await s.api('touch', { on: true });
    await s.api('lock');
    assert.strictEqual((await s.api('status')).unlocked, false);
    assert.strictEqual((await s.api('status')).hint, 'tapir');
    process.env.UNLOCK_FAKE = 'no';
    await assert.rejects(s.api('unlock-touch'), /Cancelled/);
    process.env.UNLOCK_FAKE = 'yes';
    assert.strictEqual((await s.api('unlock-touch')).unlocked, true);
    await s.api('lock');
    // wrong passwords slow you down
    for (let i = 0; i < 5; i++) await assert.rejects(s.api('unlock', { master: 'nope' + i }));
    await assert.rejects(s.api('unlock', { master: 'glossy-tapir-orbits-3' }), (e) => e.status === 429);
    assert.ok((await s.api('status')).wait > 0);
    // touch off removes the key from the (fake) Keychain
    process.env.UNLOCK_FAKE = 'yes';
    await s.api('unlock-touch');
    await s.api('touch', { on: false });
    assert.strictEqual(require('../src/keychain').get(), null);
    // the page is behind the secret address
    assert.strictEqual((await fetch(`http://127.0.0.1:${s.port}/`)).status, 404);
    assert.match(await fetch(s.url).then((x) => x.text()), /locket/);
  } finally { await s.close(); }
});

test('finding one from the terminal', () => {
  const { find, HELP } = require('../src/cli');
  assert.match(HELP, /locket get/);
  const items = [{ name: 'GitHub', url: 'https://github.com', user: 'a' }, { name: 'GitLab', url: 'https://gitlab.com', user: 'b', used: 5 }, { name: 'Old', url: 'https://github.com', user: 'c', deleted: 1 }];
  assert.strictEqual(find(items, 'github')[0].name, 'GitHub');
  assert.strictEqual(find(items, 'git').length, 2);
  assert.strictEqual(find(items, 'zzz').length, 0);
});

test('which website a login belongs to', () => {
  const S = require('../src/sites');
  assert.strictEqual(S.site('mail.google.com'), 'google.com');
  assert.strictEqual(S.site('www.bbc.co.uk'), 'bbc.co.uk');
  assert.strictEqual(S.site('djp7.pythonanywhere.com'), 'djp7.pythonanywhere.com');
  assert.ok(S.sameSite('https://accounts.google.com', 'mail.google.com'));
  assert.ok(!S.sameSite('https://google.com', 'google.com.evil.example'));
  assert.ok(!S.sameSite('https://alice.github.io', 'bob.github.io'));
  assert.ok(S.sameSite('http://localhost:9301', 'localhost'));
});

test('locket for Chrome: pairing with a code, then only the right website gets a password', async () => {
  process.env.LOCKET_HOME = tmp();
  process.env.LOCKET_KEYCHAIN_FAKE = path.join(process.env.LOCKET_HOME, 'kc');
  process.env.UNLOCK_FAKE = 'yes';
  const Server = require('../src/server');
  const s = await Server.start({ port: 0, log: () => {} });
  const ORIGIN = 'chrome-extension://' + 'a'.repeat(32);
  const ext = (what, body, { token, origin = ORIGIN } = {}) => fetch(`http://127.0.0.1:${s.port}/ext/${what}`, { method: 'POST', headers: { 'content-type': 'application/json', origin, ...(token ? { 'x-locket-ext': token } : {}) }, body: JSON.stringify(body || {}) }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
  try {
    await s.api('create', { master: 'glossy-tapir-orbits-3', again: 'glossy-tapir-orbits-3' });
    await s.api('save', { item: { url: 'https://accounts.example.com', user: 'me@x.com', pass: 'P1-long-enough!' } });
    const other = (await s.api('save', { item: { url: 'https://other.example.org', user: 'me@x.com', pass: 'Other-pass-22' } })).id;
    // a web page can't pretend to be the extension
    assert.strictEqual((await ext('pair', { code: '123456' }, { origin: 'https://evil.example' })).status, 403);
    assert.strictEqual((await ext('pair', { code: '123456' })).status, 400, 'no code showing yet');
    const { code } = await s.api('chrome-code');
    for (let i = 0; i < 5; i++) assert.strictEqual((await ext('pair', { code: '000000' === code ? '111111' : '000000' })).status, 401);
    assert.strictEqual((await ext('pair', { code })).status, 400, 'five wrong codes throw the code away');
    const fresh = (await s.api('chrome-code')).code;
    const { token } = await ext('pair', { code: fresh, name: 'Chrome on this Mac' });
    assert.ok(token && token.length === 64);
    assert.strictEqual((await ext('pair', { code: fresh })).status, 400, 'a code works once');
    assert.strictEqual((await ext('status', {}, { token: 'nope' })).status, 401);
    const l = await ext('logins', { host: 'mail.example.com' }, { token });
    assert.deepStrictEqual(l.logins.map((x) => x.user), ['me@x.com']);
    assert.ok(!('pass' in l.logins[0]), 'the list never carries passwords');
    assert.strictEqual((await ext('fill', { host: 'mail.example.com', id: l.logins[0].id }, { token })).pass, 'P1-long-enough!');
    assert.strictEqual((await ext('fill', { host: 'mail.example.com', id: other }, { token })).status, 404, "another website's password isn't handed out");
    // saving and updating
    assert.strictEqual((await ext('check', { host: 'example.com', user: 'me@x.com', pass: 'P1-long-enough!' }, { token })).status, 'same');
    assert.strictEqual((await ext('check', { host: 'example.com', user: 'ME@x.com', pass: 'changed-9!' }, { token })).status, 'update');
    assert.strictEqual((await ext('save', { host: 'example.com', user: 'me@x.com', pass: 'changed-9!' }, { token })).status, 'updated');
    assert.strictEqual((await ext('save', { host: 'new.site', origin: 'https://new.site', user: 'n', pass: 'np-123456' }, { token })).status, 'saved');
    const items = (await s.api('items')).items;
    assert.ok(items.some((i) => i.host === 'new.site'));
    // locked: nothing comes out
    await s.api('lock');
    assert.deepStrictEqual((await ext('logins', { host: 'example.com' }, { token })).locked, true);
    // disconnecting
    await s.api('unlock', { master: 'glossy-tapir-orbits-3' });
    const id = (await s.api('chrome-list')).browsers[0].id;
    await s.api('chrome-forget', { id });
    assert.strictEqual((await ext('status', {}, { token })).status, 401);
  } finally { await s.close(); }
});

// ── Windows Hello ──

test('Windows Hello: the question goes to Windows safely, whatever it says', () => {
  const U = require('../src/unlock');
  const s = U.helloScript('ask', "locket: unlock Sam's passwords");
  assert.match(s, /RequestVerificationAsync\('locket: unlock Sam''s passwords'\)/);
  assert.match(U.helloScript('check'), /'check' -eq 'check'/);
  assert.strictEqual(typeof U.name(), 'string');
});

test('Windows, for real: Windows Hello answers, the vault key is locked with your sign-in, and a copied password stays out of clipboard history', { skip: process.platform !== 'win32' && 'only on Windows' }, async () => {
  const saved = { home: process.env.LOCKET_HOME, kc: process.env.LOCKET_KEYCHAIN_FAKE, fake: process.env.UNLOCK_FAKE };
  delete process.env.LOCKET_KEYCHAIN_FAKE; delete process.env.UNLOCK_FAKE; delete process.env.LOCKET_NO_CLIP;
  process.env.LOCKET_HOME = tmp();
  try {
    const a = require('../src/unlock').available();
    assert.strictEqual(typeof a.hello, 'boolean', `Windows answered (${a.state || 'no state'})`);
    const K = require('../src/keychain');
    const key = require('crypto').randomBytes(32);
    assert.strictEqual(K.store(key), true, 'locked away');
    const file = path.join(process.env.LOCKET_HOME, 'hello.key');
    assert.ok(!fs.readFileSync(file, 'utf8').includes(key.toString('base64')), 'not kept as it is');
    assert.ok(K.get().equals(key), 'and back');
    K.remove();
    assert.strictEqual(K.get(), null);
    const { execFileSync } = require('child_process');
    const C = require('../src/clip');
    assert.strictEqual(await C.copy('pässwörd-✓', { clearAfter: 0 }), true, `copied ${C.winCopy.problem || ''}`);
    const got = execFileSync('powershell.exe', ['-NoProfile', '-STA', '-Command', "Add-Type -AssemblyName System.Windows.Forms; $d = [System.Windows.Forms.Clipboard]::GetDataObject(); [Console]::OutputEncoding = [Text.Encoding]::UTF8; ($d.GetFormats() -join ',') + '|' + $d.GetData('UnicodeText')"], { encoding: 'utf8' }).trim();
    assert.match(got, /CanIncludeInClipboardHistory/);
    assert.match(got, /\|pässwörd-✓$/, 'every letter');
  } finally {
    for (const [k, v] of [['LOCKET_HOME', saved.home], ['LOCKET_KEYCHAIN_FAKE', saved.kc], ['UNLOCK_FAKE', saved.fake]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});
