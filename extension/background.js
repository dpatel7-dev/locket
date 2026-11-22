// locket for Chrome: the part in the middle. Pages (content.js) and the
// button (popup.js) ask it things; it asks locket on this computer, with the
// key it got when you paired. Which website a page is on comes from Chrome
// itself (sender.tab.url), never from the page, so a page can't ask for
// another website's passwords.

const PORTS = [8761, 8771, 8781];
const err = (message, code) => Object.assign(new Error(message), { code });

async function call(what, body = {}, retried = false) {
  const { port, token } = await chrome.storage.local.get(['port', 'token']);
  if (!token) throw err('Connect locket first: click the locket button in the toolbar.', 'PAIR');
  let r;
  try {
    r = await fetch(`http://127.0.0.1:${port}/ext/${what}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-locket-ext': token }, body: JSON.stringify(body) });
  } catch {
    // locket may have started on another of its ports
    if (!retried) for (const p of PORTS.filter((x) => x !== port)) {
      try {
        const t = await fetch(`http://127.0.0.1:${p}/ext/status`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-locket-ext': token }, body: '{}' });
        if (t.ok) { await chrome.storage.local.set({ port: p }); return call(what, body, true); }
      } catch { /* not there */ }
    }
    throw err("locket isn't open on this computer. Open it (type locket in Terminal), then try again.", 'DOWN');
  }
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && /isn't connected/.test(j.error || '')) { await chrome.storage.local.remove(['token']); throw err(j.error, 'PAIR'); }
  if (!r.ok) throw err(j.error || `locket said no (${r.status}).`);
  return j;
}

async function pair(code) {
  const ua = navigator.userAgent;
  const name = `${/Edg\//.test(ua) ? 'Edge' : /Brave/.test(ua) ? 'Brave' : 'Chrome'} on ${/Mac/.test(ua) ? 'this Mac' : /Windows/.test(ua) ? 'Windows' : 'this computer'}`;
  let said = '';
  for (const port of PORTS) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/ext/pair`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, name }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.token) { await chrome.storage.local.set({ port, token: j.token }); return { ok: true }; }
      if (j.error) said = j.error;
    } catch { /* nothing on this port */ }
  }
  return { error: said || "Couldn't find locket on this computer. Is it open?" };
}

const pageOk = (u) => u && (u.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(u.hostname));
const siteOf = (h) => String(h || '').split('.').slice(-2).join('.');
const pendKey = (tabId) => `p${tabId}`;
const inflight = new Map(); // tab → a save check still going (the next page may ask before it's done)

/** After a sign-in or sign-up: is this a new password, a changed one, or one locket already has? */
async function captured(msg, tab, u, host) {
  if (!pageOk(u) || !msg.pass) return {};
  const { never = [] } = await chrome.storage.local.get(['never']);
  if (never.includes(siteOf(host))) return {};
  let user = String(msg.user || '');
  if (!user) { const r = (await chrome.storage.session.get(`u${tab.id}`))[`u${tab.id}`]; if (r && r.site === siteOf(host) && Date.now() - r.at < 10 * 60000) user = r.user; }
  let status;
  try { const r = await call('check', { host, user, pass: msg.pass }); status = r.locked ? 'locked' : r.status; } catch (e) { if (e.code === 'PAIR' || e.code === 'DOWN') return {}; throw e; }
  if (status === 'same') return {};
  const st = (await call('status').catch(() => ({}))) || {};
  const p = { host, origin: u.origin, user, pass: msg.pass, status, touch: !!st.touch, at: Date.now() };
  await chrome.storage.session.set({ [pendKey(tab.id)]: p });
  return { prompt: { status, user, host, touch: p.touch } };
}

async function handle(msg, sender) {
  if (sender.id !== chrome.runtime.id) throw err('not allowed');
  if (msg.do === 'pair') return pair(String(msg.code || ''));
  if (msg.do === 'connected') { const { token } = await chrome.storage.local.get(['token']); return { connected: !!token }; }
  if (msg.do === 'disconnect') { await chrome.storage.local.remove(['token', 'port']); return { ok: true }; }
  // which page is asking: from Chrome (a page's own word isn't trusted)
  const tab = sender.tab || (msg.tabId != null ? await chrome.tabs.get(msg.tabId) : null);
  let u = null;
  try { u = new URL(tab ? tab.url : ''); } catch { /* not a web page */ }
  const host = u ? u.hostname : '';
  switch (msg.do) {
    case 'status': return call('status');
    case 'unlock': return call('unlock');
    case 'open': return call('open');
    case 'generate': return call('generate');
    case 'logins': if (!pageOk(u)) return { insecure: true }; return call('logins', { host });
    case 'fill': if (!pageOk(u)) throw err('locket only fills in passwords on secure (https) pages.'); return call('fill', { host, id: msg.id });
    case 'user': // a username typed on a "username first" page (Google, Microsoft): remembered for the password page after it
      if (tab && msg.user) await chrome.storage.session.set({ [`u${tab.id}`]: { site: siteOf(host), user: String(msg.user).slice(0, 500), at: Date.now() } });
      return {};
    case 'captured': {
      if (!tab) return {};
      const work = captured(msg, tab, u, host);
      inflight.set(tab.id, work);
      try { return await work; } finally { if (inflight.get(tab.id) === work) inflight.delete(tab.id); }
    }
    case 'pending': {
      if (!tab) return {};
      if (inflight.has(tab.id)) { try { await inflight.get(tab.id); } catch { /* fine */ } }
      const p = (await chrome.storage.session.get(pendKey(tab.id)))[pendKey(tab.id)];
      if (!p || Date.now() - p.at > 2 * 60000 || siteOf(p.host) !== siteOf(host)) return {};
      return { prompt: { status: p.status, user: p.user, host: p.host, touch: p.touch } };
    }
    case 'answer': {
      if (!tab) return {};
      const p = (await chrome.storage.session.get(pendKey(tab.id)))[pendKey(tab.id)];
      await chrome.storage.session.remove(pendKey(tab.id));
      if (!p) return {};
      if (msg.choice === 'never') { const { never = [] } = await chrome.storage.local.get(['never']); never.push(siteOf(p.host)); await chrome.storage.local.set({ never: [...new Set(never)].slice(-500) }); return { ok: true }; }
      if (msg.choice !== 'save') return {};
      if (p.status === 'locked') { await call('unlock'); }
      return call('save', { host: p.host, origin: p.origin, user: p.user, pass: p.pass });
    }
    default: throw err(`locket for Chrome doesn't know "${msg.do}".`);
  }
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  handle(msg || {}, sender).then((r) => reply(r || {}), (e) => reply({ error: e.message, code: e.code || '' }));
  return true;
});
chrome.tabs.onRemoved.addListener((id) => { chrome.storage.session.remove([pendKey(id), `u${id}`]); });
