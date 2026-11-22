// locket for Chrome, on web pages: a list of your saved logins under the
// username and password boxes (like Chrome's own), a strong password when
// you sign up, and "Save this password in locket?" after you sign in or up.
// Everything it draws lives in its own shadow box, so pages can't restyle it.
(() => {
  'use strict';
  if (window.__locket || document.querySelector('meta[name="locket-app"]')) return; // not on locket's own window
  window.__locket = true;

  const ask = (msg) => new Promise((res) => {
    try { chrome.runtime.sendMessage(msg, (r) => res(chrome.runtime.lastError ? { error: chrome.runtime.lastError.message } : r || {})); } catch (e) { res({ error: String(e) }); }
  });

  // ── finding the boxes ──
  const shown = (el) => !!el && el.isConnected && !el.disabled && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const pwBoxes = (root) => [...(root || document).querySelectorAll('input[type="password"]')].filter(shown);
  const textish = (el) => el && el.tagName === 'INPUT' && /^(text|email|tel|)$/.test(el.getAttribute('type') || '');
  const hints = (el) => `${el.name} ${el.id} ${el.placeholder || ''} ${el.getAttribute('aria-label') || ''} ${el.autocomplete || ''}`;
  const userLike = (el) => textish(el) && shown(el) && (/username|email/.test(el.autocomplete || '') || el.type === 'email' || /user|e-?mail|login|account|identifier|phone/i.test(hints(el)));
  function userBoxFor(pw) {
    const scope = pw.form || document;
    const before = [...scope.querySelectorAll('input')].filter((i) => textish(i) && shown(i) && (i.compareDocumentPosition(pw) & Node.DOCUMENT_POSITION_FOLLOWING));
    return before.find((i) => /username|email/.test(i.autocomplete || '')) || before.reverse().find(userLike) || before[0] || null;
  }
  const isNew = (pw) => pw.autocomplete === 'new-password' || pwBoxes(pw.form || document).length >= 2 || /sign.?up|register|create|join|new.?account|signup/i.test(`${pw.form ? `${pw.form.action} ${pw.form.id} ${pw.form.className}` : ''} ${location.pathname} ${hints(pw)}`);

  function setValue(el, v) {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    el.focus();
    setter.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // ── Bastion, and the look ──
  const MINI = ['............k...', '...kkkkkkk.kEk..', '..kobabobykkEk..', '.krobabobyyHekk.', '.krobabobyyHHHk.', 'kTkkkkkkkkkkHHHn', 'tkkHHk.kHHkkkkkk', '...kk...kk......'];
  const INK = { k: '#3a2a22', y: '#ffd23f', a: '#ffae1a', o: '#ff8a1f', b: '#c4541a', r: '#f2541b', H: '#e8b89a', E: '#d48f72', e: '#3a2a22', n: '#3a2a22', t: '#c9885a', T: '#e0a07c' };
  const bastion = (() => {
    let rects = '';
    MINI.forEach((row, y) => [...row].forEach((c, x) => { if (INK[c]) rects += `<rect x="${x}" y="${y}" width="1" height="1" fill="${INK[c]}"/>`; }));
    return `<svg viewBox="0 0 16 8" width="28" height="14" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
  })();
  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    .card { --bg: #222226; --bg2: #2b2b30; --ink: #ececee; --dim: #a3a2a9; --line: #36363c; --accent: #ef6a1f;
      background: var(--bg); color: var(--ink); border: 1px solid var(--line); border-radius: 16px; box-shadow: 0 18px 50px -12px rgba(0,0,0,.55); overflow: hidden; font-size: 14px; line-height: 1.4; }
    @media (prefers-color-scheme: light) { .card { --bg: #ffffff; --bg2: #f3f2f0; --ink: #1d1c1a; --dim: #66625c; --line: #e4e1dc; --accent: #e05a12; box-shadow: 0 18px 50px -16px rgba(60,40,20,.35); } }
    .bands { height: 4px; background: linear-gradient(90deg, #ffd23f 0 20%, #ffae1a 20% 40%, #ff8a1f 40% 60%, #f2541b 60% 80%, #e10500 80%); }
    .top { display: flex; align-items: center; gap: 9px; padding: 10px 12px 6px; font-size: 12.5px; color: var(--dim); }
    .top b { color: var(--ink); font-size: 13.5px; }
    .top .sp { flex: 1; }
    button { font: inherit; color: inherit; cursor: pointer; }
    .row { display: grid; grid-template-columns: 30px 1fr; gap: 0 10px; align-items: center; width: 100%; text-align: left; border: 0; background: none; padding: 8px 12px; }
    .row:hover, .row:focus-visible, .row.on { background: var(--bg2); outline: none; }
    .row .av { grid-row: span 2; width: 30px; height: 30px; border-radius: 9px; display: grid; place-items: center; color: #fff; font-weight: 750; font-size: 13px; }
    .row b { font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .row small { color: var(--dim); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .row.gen small { font-family: ui-monospace, "SF Mono", Menlo, monospace; color: var(--accent); }
    .foot { display: flex; gap: 6px; padding: 6px 8px 8px; border-top: 1px solid var(--line); }
    .link { border: 0; background: none; color: var(--dim); font-size: 12.5px; padding: 5px 6px; border-radius: 8px; }
    .link:hover { color: var(--ink); background: var(--bg2); }
    .msg { padding: 6px 12px 12px; color: var(--dim); font-size: 13px; }
    .btns { display: flex; flex-wrap: wrap; gap: 6px; padding: 4px 12px 12px; }
    .btn { border: 1px solid var(--line); background: var(--bg2); border-radius: 10px; padding: 7px 12px; font-weight: 650; font-size: 13px; }
    .btn.go { background: var(--accent); border-color: var(--accent); color: #fff; }
    .btn:hover { filter: brightness(1.08); }
    .x { border: 0; background: none; color: var(--dim); font-size: 18px; line-height: 1; padding: 2px 6px; border-radius: 6px; }
    .x:hover { color: var(--ink); background: var(--bg2); }
    .big { padding: 2px 12px 8px; font-size: 15px; font-weight: 700; }
    .sub { padding: 0 12px 6px; color: var(--dim); font-size: 13px; overflow-wrap: anywhere; }
  `;
  const COLORS = ['#ef6a1f', '#e0a020', '#d9480f', '#3d8bd9', '#2f9e6b', '#8a5cd6', '#d6457a', '#4b9ba8', '#b8791f'];
  const colorFor = (s) => { let n = 0; for (const c of String(s)) n = (n * 31 + c.charCodeAt(0)) >>> 0; return COLORS[n % COLORS.length]; };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function box(id) {
    let host = document.getElementById(id);
    if (!host) {
      host = document.createElement('locket-box');
      host.id = id;
      host.style.cssText = 'position:absolute;z-index:2147483647;top:0;left:0;';
      host.attachShadow({ mode: 'open' }).innerHTML = `<style>${CSS}</style><div class="card" part="card"></div>`;
      document.documentElement.appendChild(host);
    }
    return { host, card: host.shadowRoot.querySelector('.card') };
  }

  // ── the list under a box ──
  let drop = null, dropFor = null, closing = 0;
  function closeDrop() { if (drop) { drop.host.remove(); drop = null; dropFor = null; } }
  function place() {
    if (!drop || !dropFor || !dropFor.isConnected) return closeDrop();
    const r = dropFor.getBoundingClientRect();
    const w = Math.max(280, Math.min(380, r.width));
    drop.host.style.width = `${w}px`;
    drop.host.style.left = `${Math.max(8, Math.min(window.scrollX + r.left, window.scrollX + document.documentElement.clientWidth - w - 8))}px`;
    drop.host.style.top = `${window.scrollY + r.bottom + 6}px`;
  }
  addEventListener('scroll', place, true);
  addEventListener('resize', place);

  async function openDrop(field) {
    const pw = field.type === 'password' ? field : null;
    const newPw = pw && isNew(pw);
    const r = await ask({ do: 'logins' });
    if (document.activeElement !== field) return;
    if (pw && pw.value && !newPw) return; // they're already typing it
    if (r.code === 'PAIR' || r.code === 'DOWN' || r.insecure || (r.error && !r.locked)) return; // nothing to offer: stay out of the way
    closeDrop();
    drop = box('locket-drop');
    dropFor = field;
    const { card } = drop;
    let html = `<div class="bands"></div><div class="top">${bastion}<b>locket</b><span class="sp"></span><span>${esc(r.site || location.hostname)}</span></div>`;
    if (r.locked) {
      html += `<div class="msg">locket is locked.</div><div class="btns">${r.touch ? '<button class="btn go" data-a="unlock">Unlock with Touch ID</button>' : ''}<button class="btn" data-a="open">Open locket</button></div>`;
    } else {
      if (newPw) html += `<button class="row gen" data-a="gen"><span class="av" style="background:linear-gradient(180deg,#ffd23f 0 25%,#ffae1a 25% 50%,#ff8a1f 50% 75%,#f2541b 75%)">✦</span><b>Use a strong password</b><small>locket makes one and saves it when you're done</small></button>`;
      const typed = !pw ? field.value.trim().toLowerCase() : '';
      const logins = (r.logins || []).filter((l) => (l.hasPass || !pw) && (!typed || String(l.user).toLowerCase().startsWith(typed)));
      html += logins.slice(0, 6).map((l, i) => `<button class="row" data-id="${esc(l.id)}" data-i="${i}"><span class="av" style="background:${colorFor(l.host)}">${esc((l.name || l.host || '?')[0].toUpperCase())}</span><b>${esc(l.user || l.name)}</b><small>${esc(l.user ? l.host : 'no username')} · ••••••••</small></button>`).join('');
      if (!logins.length && !newPw) { closeDrop(); return; }
    }
    html += `<div class="foot"><button class="link" data-a="open">Manage passwords</button></div>`;
    card.innerHTML = html;
    place();
    card.addEventListener('mousedown', (e) => e.preventDefault()); // keep the box focused
    card.addEventListener('click', (e) => onDrop(e, field));
  }
  async function onDrop(e, field) {
    const b = e.target.closest('button');
    if (!b) return;
    const a = b.dataset.a;
    if (a === 'open') { ask({ do: 'open' }); closeDrop(); return; }
    if (a === 'unlock') { b.textContent = 'Look for the box from macOS…'; const u = await ask({ do: 'unlock' }); if (u.unlocked) { closeDrop(); field.focus(); openDrop(field); } else b.textContent = u.error || 'Try again'; return; }
    if (a === 'gen') {
      const g = await ask({ do: 'generate' });
      if (!g.pass) return;
      const boxes = pwBoxes(field.form || document);
      const targets = boxes.filter((x) => !x.value || x === field).slice(-2); // the new one, and "type it again"
      (targets.length ? targets : [field]).forEach((x) => { setValue(x, g.pass); });
      closeDrop();
      flash('A strong password is filled in. locket saves it when you finish signing up.');
      return;
    }
    if (b.dataset.id) {
      const f = await ask({ do: 'fill', id: b.dataset.id });
      if (!f.pass && !f.user) { flash(f.error || "locket couldn't fill that in."); closeDrop(); return; }
      const pw = field.type === 'password' ? field : pwBoxes(field.form || document)[0] || null;
      const user = pw ? userBoxFor(pw) : field;
      if (user && f.user) setValue(user, f.user);
      else if (!pw && f.user) setValue(field, f.user);
      if (pw && f.pass) setValue(pw, f.pass);
      lastFilled = { user: f.user, pass: f.pass };
      closeDrop();
      if (f.totp) flash(`Your 2-step code is ${f.totp.replace(/(\d{3})(\d{3})/, '$1 $2')} (from locket).`);
    }
  }
  document.addEventListener('focusin', (e) => {
    const t = e.target;
    if (t === dropFor) return;
    if (t instanceof HTMLInputElement && (t.type === 'password' || userLike(t))) { clearTimeout(closing); closeDrop(); openDrop(t); }
    else closeDrop();
  }, true);
  document.addEventListener('mousedown', (e) => { if (drop && e.target !== dropFor && e.target !== drop.host) closeDrop(); }, true);
  document.addEventListener('focusout', (e) => { if (e.target === dropFor) closing = setTimeout(closeDrop, 150); }, true);
  document.addEventListener('keydown', (e) => {
    if (!drop) return;
    const rows = [...drop.card.querySelectorAll('.row')];
    let i = rows.findIndex((r) => r.classList.contains('on'));
    if (e.key === 'Escape') { closeDrop(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!rows.length) return; e.preventDefault(); i = (i + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length; rows.forEach((r, k) => r.classList.toggle('on', k === i)); }
    else if (e.key === 'Enter' && i >= 0) { e.preventDefault(); e.stopPropagation(); rows[i].click(); }
  }, true);
  document.addEventListener('input', (e) => { if (e.target === dropFor && e.target.value && drop && (e.target.type === 'password' || !drop.card.querySelector('.gen'))) closeDrop(); }, true);

  // ── after you sign in or up: offer to save it ──
  let lastFilled = null, lastSent = '', lastSentAt = 0, typedUser = '';
  document.addEventListener('input', (e) => { if (userLike(e.target)) typedUser = e.target.value; }, true);
  function capture(form) {
    const boxes = pwBoxes(form || document).filter((p) => p.value);
    if (!boxes.length) {
      // a "username first" page: remember the username for the password page
      const u = [...(form || document).querySelectorAll('input')].find((i) => userLike(i) && i.value);
      if (u) ask({ do: 'user', user: u.value });
      return;
    }
    const pass = boxes[boxes.length - 1].value;
    const ub = userBoxFor(boxes[0]);
    const user = (ub && ub.value) || typedUser || '';
    if (lastFilled && lastFilled.pass === pass && lastFilled.user === user) return; // it came from locket
    const sig = `${user}\n${pass}`;
    if (sig === lastSent && Date.now() - lastSentAt < 4000) return;
    lastSent = sig; lastSentAt = Date.now();
    ask({ do: 'captured', user, pass }).then((r) => { if (r.prompt) setTimeout(() => prompt(r.prompt), 700); });
  }
  document.addEventListener('submit', (e) => capture(e.target), true);
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('button, input[type="submit"], input[type="button"], [role="button"], a');
    if (!b) return;
    const words = `${b.textContent || ''} ${b.value || ''} ${b.getAttribute('aria-label') || ''} ${b.id || ''}`;
    if (b.type === 'submit' || /log ?in|sign ?in|sign ?up|continue|next|create|register|submit|join|save|verify/i.test(words)) capture(b.form || b.closest('form'));
  }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target instanceof HTMLInputElement && (e.target.type === 'password' || userLike(e.target))) capture(e.target.form); }, true);

  let bar = null;
  function prompt(p) {
    if (bar) bar.host.remove();
    bar = box('locket-save');
    Object.assign(bar.host.style, { position: 'fixed', top: '14px', right: '14px', left: 'auto', width: '340px' });
    const upd = p.status === 'update';
    const who = `${esc(p.user || 'no username')} · ${esc(p.host)}`;
    bar.card.innerHTML = `<div class="bands"></div><div class="top">${bastion}<b>locket</b><span class="sp"></span><button class="x" data-a="later" aria-label="Not now">×</button></div>` +
      `<div class="big">${upd ? 'Update the saved password?' : 'Save this password in locket?'}</div><div class="sub">${who}</div>` +
      `<div class="btns">${p.status === 'locked' ? (p.touch ? '<button class="btn go" data-a="save">Unlock with Touch ID and save</button>' : '<button class="btn go" data-a="open">Open locket to save it</button>') : `<button class="btn go" data-a="save">${upd ? 'Update' : 'Save'}</button>`}<button class="btn" data-a="later">Not now</button>${upd ? '' : '<button class="btn" data-a="never">Never for this site</button>'}</div>`;
    bar.card.addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const a = b.dataset.a;
      if (a === 'open') { ask({ do: 'open' }); return; }
      if (a === 'save') {
        b.textContent = p.status === 'locked' ? 'Look for the box from macOS…' : 'Saving…';
        const r = await ask({ do: 'answer', choice: 'save' });
        if (r.status === 'saved' || r.status === 'updated') { bar.card.innerHTML = `<div class="bands"></div><div class="top">${bastion}<b>locket</b></div><div class="big">${r.status === 'saved' ? 'Saved in locket' : 'Updated in locket'}</div><div class="sub">${who}</div>`; setTimeout(() => { if (bar) { bar.host.remove(); bar = null; } }, 2200); }
        else b.textContent = r.error || 'Try again';
        return;
      }
      ask({ do: 'answer', choice: a });
      bar.host.remove(); bar = null;
    });
  }
  function flash(text) {
    const f = box('locket-flash');
    Object.assign(f.host.style, { position: 'fixed', top: '14px', right: '14px', left: 'auto', width: '320px' });
    f.card.innerHTML = `<div class="bands"></div><div class="top">${bastion}<b>locket</b></div><div class="sub" style="padding-bottom:12px">${esc(text)}</div>`;
    setTimeout(() => f.host.remove(), 4500);
  }

  // a page that opened after signing in: anything waiting to be saved?
  ask({ do: 'pending' }).then((r) => { if (r.prompt) prompt(r.prompt); });
  // the button in the toolbar can ask this page to fill one in
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (msg && msg.do === 'fillHere') {
      const pw = pwBoxes()[0];
      const target = pw || [...document.querySelectorAll('input')].find(userLike);
      if (!target) { reply({ error: "There's no password box on this page." }); return; }
      ask({ do: 'fill', id: msg.id }).then((f) => {
        if (f.error) return reply(f);
        const u = pw ? userBoxFor(pw) : target;
        if (u && f.user) setValue(u, f.user);
        if (pw && f.pass) setValue(pw, f.pass);
        lastFilled = { user: f.user, pass: f.pass };
        reply({ ok: true });
      });
      return true;
    }
    return false;
  });
})();
