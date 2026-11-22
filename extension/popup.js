// The locket button in Chrome's toolbar: connect to locket once, then see and
// fill in the logins for the page you're on, or make a strong password.
const $ = (id) => document.getElementById(id);
const main = $('main');
const ask = (msg) => new Promise((res) => chrome.runtime.sendMessage(msg, (r) => res(chrome.runtime.lastError ? { error: chrome.runtime.lastError.message } : r || {})));
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COLORS = ['#ef6a1f', '#e0a020', '#d9480f', '#3d8bd9', '#2f9e6b', '#8a5cd6', '#d6457a', '#4b9ba8', '#b8791f'];
const colorFor = (s) => { let n = 0; for (const c of String(s)) n = (n * 31 + c.charCodeAt(0)) >>> 0; return COLORS[n % COLORS.length]; };
let tab = null;

function connectScreen(msg) {
  main.innerHTML = `<h2>Connect to locket</h2><ol><li>Open <b>locket</b> on this computer.</li><li>Go to <b>locket in Chrome</b> and click <b>Show a code</b>.</li><li>Type the 6 numbers here.</li></ol>
    <form class="code" id="pair"><input id="code" inputmode="numeric" maxlength="7" placeholder="123456" autocomplete="off" aria-label="The code from locket"><button class="btn go">Connect</button></form><p class="err" id="err">${esc(msg || '')}</p>`;
  $('code').focus();
  $('pair').onsubmit = async (e) => {
    e.preventDefault();
    $('err').textContent = 'Connecting…';
    const r = await ask({ do: 'pair', code: $('code').value });
    if (r.ok) start(); else $('err').textContent = r.error || "That didn't work.";
  };
}

async function start() {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  let host = '';
  try { host = new URL(tab.url).hostname; } catch { /* a Chrome page */ }
  $('where').textContent = host;
  const c = await ask({ do: 'connected' });
  if (!c.connected) return connectScreen();
  const st = await ask({ do: 'status', tabId: tab.id });
  if (st.code === 'PAIR') return connectScreen(st.error);
  if (st.code === 'DOWN') { main.innerHTML = `<p>${esc(st.error)}</p>${foot()}`; wireFoot(); return; }
  if (!st.unlocked) {
    main.innerHTML = `<h2>locket is locked</h2><p class="dim">Unlock it to fill in passwords.</p><div class="row">${st.touch ? '<button class="btn go" id="unlock">Unlock with Touch ID</button>' : ''}<button class="btn" id="open">Open locket</button></div><p class="err" id="err"></p>${foot()}`;
    if ($('unlock')) $('unlock').onclick = async () => { $('err').textContent = 'Look for the box from macOS…'; const r = await ask({ do: 'unlock', tabId: tab.id }); if (r.unlocked) start(); else $('err').textContent = r.error || 'Try again.'; };
    $('open').onclick = () => ask({ do: 'open', tabId: tab.id });
    wireFoot();
    return;
  }
  const r = host ? await ask({ do: 'logins', tabId: tab.id }) : { insecure: true };
  let html = '';
  if (r.insecure) html += `<p class="dim">${host ? 'locket only fills in passwords on secure (https) pages.' : 'Open a website to see its logins here.'}</p>`;
  else if (r.error) html += `<p class="err">${esc(r.error)}</p>`;
  else if (!r.logins.length) html += `<p class="dim">Nothing saved for ${esc(r.site)} yet. Sign in as usual and locket offers to save it.</p>`;
  else html += `<h2>For ${esc(r.site)}</h2><div class="list">${r.logins.map((l) => `<div class="item"><span class="av" style="background:${colorFor(l.host)}">${esc((l.name || '?')[0].toUpperCase())}</span><b>${esc(l.user || l.name)}</b><span class="acts"><button class="mini" data-fill="${esc(l.id)}">Fill in</button></span><small>${esc(l.host)}</small></div>`).join('')}</div>`;
  html += `<h2>A strong password</h2><div class="made" id="made">…</div><div class="row"><button class="btn" id="copyMade">Copy it</button><button class="btn" id="again">Make another</button></div><p class="err" id="err"></p>${foot()}`;
  main.innerHTML = html;
  main.querySelectorAll('[data-fill]').forEach((b) => { b.onclick = () => chrome.tabs.sendMessage(tab.id, { do: 'fillHere', id: b.dataset.fill }, (x) => { if (chrome.runtime.lastError || (x && x.error)) $('err').textContent = (x && x.error) || 'Reload the page, then try again.'; else window.close(); }); });
  const make = async () => { const g = await ask({ do: 'generate', tabId: tab.id }); $('made').textContent = g.pass || g.error || ''; };
  $('again').onclick = make;
  $('copyMade').onclick = async () => { await navigator.clipboard.writeText($('made').textContent); $('copyMade').textContent = 'Copied'; };
  make();
  wireFoot();
}
function foot() { return '<div class="foot"><button class="link" id="openL">Open locket</button><button class="link" id="disc">Disconnect</button></div>'; }
function wireFoot() {
  if ($('openL')) $('openL').onclick = () => ask({ do: 'open', tabId: tab && tab.id });
  if ($('disc')) $('disc').onclick = async () => { await ask({ do: 'disconnect' }); connectScreen('Disconnected.'); };
}
start();
