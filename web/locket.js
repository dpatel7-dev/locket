/* locket: the window and the side panel. Talks to locket's own little server
 * on this computer. Passwords only come to this page one at a time, when you
 * ask to see or copy one. */
(function () {
  'use strict';
  var C = JSON.parse(document.getElementById('config').textContent);
  var LOCK = C.lock || (C.hello ? 'Windows Hello' : 'Touch ID');
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var PANEL = /[?&]panel=1/.test(location.search);
  var GLASS = PANEL && !/Chrome|Safari\/|Firefox/.test(navigator.userAgent); // the real side panel (Apple's web view)
  if (PANEL) document.body.classList.add('panel');
  if (PANEL && !GLASS) document.body.classList.add('window');
  var night = function () { return !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches); };
  var S = { status: null, items: [], leaks: {}, prefs: {}, view: 'all', q: '', sel: null, full: null, edit: null, reveal: false, open: null, made: null, mk: null };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function api(what, body) {
    return fetch(C.base + '/api/' + what, { method: 'POST', headers: { 'content-type': 'application/json', 'x-locket': C.secret }, body: JSON.stringify(body || {}) })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (r.status === 423) { gate(); throw new Error('locket is locked.'); }
          if (!r.ok) { var e = new Error(j.error || 'Something went wrong.'); e.status = r.status; throw e; }
          return j;
        });
      }, function () { throw new Error("locket isn't running. Open it again: type locket in Terminal."); });
  }
  var toastT = 0;
  function toast(t) { var el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(function () { el.hidden = true; }, 2600); }
  function take(r) { if (r.items) S.items = r.items; if (r.leaks) S.leaks = r.leaks; if (r.prefs) S.prefs = r.prefs; return r; }
  var COLORS = ['#ef6a1f', '#e0a020', '#d9480f', '#3d8bd9', '#2f9e6b', '#8a5cd6', '#d6457a', '#4b9ba8', '#b8791f'];
  function tile(it, big) {
    var label = (it.host || it.name || '?').replace(/^www\./, '');
    var n = 0; for (var i = 0; i < label.length; i++) n = (n * 31 + label.charCodeAt(i)) >>> 0;
    var letter = (it.name || label || '?').trim()[0] || '?';
    return '<span class="tile' + (big ? ' big' : '') + (it.type === 'note' ? ' note' : '') + '" style="background:' + COLORS[n % COLORS.length] + '" aria-hidden="true">' + (it.type === 'note' ? '✎' : esc(letter.toUpperCase())) + '</span>';
  }
  function ago(t) {
    if (!t) return 'never';
    var d = (Date.now() - t) / 1000;
    if (d < 90) return 'just now';
    if (d < 3600) return Math.round(d / 60) + ' minutes ago';
    if (d < 86400) return Math.round(d / 3600) + ' hours ago';
    if (d < 86400 * 45) return Math.round(d / 86400) + ' days ago';
    return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }
  var I = {
    search: '<svg class="i" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
    eye: '<svg class="i" viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    plus: '<svg class="i" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    more: '<svg class="i" viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/></svg>',
    ok: '<svg class="i" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7"/></svg>',
  };
  /* ── the side menu: one band colour per section, with pixel icons ── */
  var PIX = {
    key: ['............', '.####.......', '#....#......', '#....#######', '#....#...#.#', '.####....#.#', '............'],
    person: ['...####...', '..######..', '..######..', '..######..', '...####...', '..........', '.########.', '##########', '##########', '##########'],
    star: ['.....#.....', '....###....', '....###....', '###########', '.#########.', '..#######..', '..###.###..', '.###...###.', '.##.....##.'],
    note: ['#######..', '#.....##.', '#.###..##', '#.......#', '#.#####.#', '#.......#', '#.#####.#', '#.......#', '#########'],
    shield: ['###########', '#.........#', '#........##', '#.......#.#', '#.#....#..#', '#..#..#...#', '#...##....#', '.#.......#.', '..#.....#..', '...##.##...', '.....#.....'],
    dice: ['.##########.', '#..........#', '#.##....##.#', '#.##....##.#', '#..........#', '#....##....#', '#....##....#', '#..........#', '#.##....##.#', '#.##....##.#', '#..........#', '.##########.'],
    inbox: ['.....##.....', '.....##.....', '.....##.....', '...######...', '....####....', '.....##.....', '............', '#..........#', '#..........#', '#...####...#', '############'],
    chrome: ['....####....', '..##....##..', '.#..####..#.', '#..#....#..#', '#.#......#.#', '#.#......#.#', '#..#....#..#', '.#..####..#.', '..##....##..', '....####....'],
    bin: ['...####...', '##########', '..........', '.########.', '.#.#..#.#.', '.#.#..#.#.', '.#.#..#.#.', '.#.#..#.#.', '.#.#..#.#.', '.########.'],
    gear: ['.....#.....', '..#.###.#..', '.#########.', '..##...##..', '.##.....##.', '####...####', '.##.....##.', '..##...##..', '.#########.', '..#.###.#..', '.....#.....'],
  };
  function icon(name) {
    var rows = PIX[name] || PIX.key, w = rows[0].length, h = rows.length, d = '';
    rows.forEach(function (r, y) { for (var x = 0; x < w; x++) if (r[x] === '#') d += 'M' + x + ' ' + y + 'h1v1h-1z'; });
    return '<svg class="pi" viewBox="0 0 ' + w + ' ' + h + '" style="width:' + (w * 1.4).toFixed(1) + 'px" shape-rendering="crispEdges" aria-hidden="true"><path d="' + d + '"/></svg>';
  }
  var SECTIONS = [
    { v: 'all', label: 'Everything', icon: 'key', c: '#ffd23f', group: 'Your passwords', say: 'Every login and note, A to Z.' },
    { v: 'accounts', label: 'Accounts', icon: 'person', c: '#ffae1a', say: 'Sorted by the email (or username) you signed up with.' },
    { v: 'fav', label: 'Favourites', icon: 'star', c: '#ff8a1f', say: 'The ones you starred.' },
    { v: 'notes', label: 'Notes', icon: 'note', c: '#f2541b', say: 'Wi-Fi passwords, codes, anything secret.' },
    { v: 'checkup', label: 'Check-up', icon: 'shield', c: '#ef4a3b', group: 'Keep them safe' },
    { v: 'make', label: 'Make a password', icon: 'dice', c: '#ffd23f' },
    { v: 'import', label: 'Bring passwords in', icon: 'inbox', c: '#ffae1a' },
    { v: 'chrome', label: 'locket in Chrome', icon: 'chrome', c: '#ff8a1f' },
    { v: 'deleted', label: 'Recently deleted', icon: 'bin', c: '#a8a39a', group: '' },
    { v: 'settings', label: 'Settings', icon: 'gear', c: '#a8a39a' },
  ];
  function sec(v) { return SECTIONS.filter(function (x) { return x.v === v; })[0] || SECTIONS[0]; }
  function tileIcon(sc, big) { return '<span class="ti' + (big ? ' big' : '') + '" style="--c:' + sc.c + '">' + icon(sc.icon) + '</span>'; }

  /* ── accounts: logins sorted by the email or username they use ── */
  function accountKey(i) { return String(i.user || '').trim().toLowerCase(); }
  function accounts() {
    var map = {};
    S.items.forEach(function (i) {
      if (i.deleted || i.type !== 'login') return;
      var k = accountKey(i);
      (map[k] = map[k] || { key: k, label: k ? String(i.user).trim() : 'No username', email: /@/.test(k), items: [] }).items.push(i);
    });
    return Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) {
      return (!a.key - !b.key) || (b.email - a.email) || (b.items.length - a.items.length) || a.label.localeCompare(b.label);
    });
  }
  function avatar(label, size) {
    var n = 0; for (var i = 0; i < label.length; i++) n = (n * 31 + label.charCodeAt(i)) >>> 0;
    var ch = (label.match(/[a-z0-9]/i) || ['?'])[0].toUpperCase();
    return '<span class="av" style="--c:' + COLORS[n % COLORS.length] + (size ? ';width:' + size + 'px;height:' + size + 'px;font-size:' + Math.round(size * 0.45) + 'px' : '') + '" aria-hidden="true">' + ch + '</span>';
  }

  function meter(p) {
    if (!p) return '<div class="meter"></div>';
    var s = Strength.score(p);
    return '<div class="meter" data-s="' + s.score + '"><span class="blocks"><i></i><i></i><i></i><i></i><i></i></span><b>' + esc(s.label) + '</b>' + (s.tip ? '<span>' + esc(s.tip) + '</span>' : '') + '</div>';
  }

  /* ── copying ── */
  function copy(id, what, label) {
    return api('copy', { id: id, what: what }).then(function (r) {
      var then = r.clears ? ' (clears in ' + r.clears + ' seconds)' : '';
      if (r.copied) { toast(label + ' copied' + then); return; }
      return navigator.clipboard.writeText(r.value).then(function () {
        toast(label + ' copied' + then);
        if (r.clears) setTimeout(function () { navigator.clipboard.writeText('').catch(function () {}); }, r.clears * 1000);
      });
    }).catch(function (e) { toast(e.message); });
  }
  function copyText(text, label) { navigator.clipboard.writeText(text).then(function () { toast(label + ' copied'); }, function () { toast("Couldn't copy"); }); }

  /* ── locked, or no vault yet ── */
  function paint(cv, rows, scale) {
    var g = cv.getContext('2d');
    cv.width = rows[0].length; cv.height = rows.length;
    g.clearRect(0, 0, cv.width, cv.height);
    PixelScene.sprite(g, rows, 0, 0, night() ? BastionArt.INK_NIGHT : BastionArt.INK, false);
    void scale;
  }
  function gate() {
    $('#shell').hidden = true;
    $('#gate').hidden = false;
    S.items = []; S.full = null; S.edit = null; S.q = ''; S.open = null;
    return api('status').then(function (st) {
      S.status = st;
      paint($('#ball'), st.exists ? BastionArt.BALL : BastionArt.BIG);
      $('#ball').style.width = st.exists ? '' : '186px';
      $('#ball').style.height = st.exists ? '' : '72px';
      if (!st.exists) return makeVault();
      $('#gateBody').innerHTML = '<h1>locket is locked</h1><p>' + (PANEL ? 'Unlock to copy a password.' : 'Bastion curled up to keep your passwords safe.') + '</p>' +
        '<form class="card" id="unlockForm" autocomplete="off">' +
        '<div class="row"><label class="box pw"><input type="password" id="master" placeholder="Master password" aria-label="Master password" autocomplete="current-password"></label><button class="btn go" type="submit">Unlock</button></div>' +
        (st.touch ? '<button type="button" class="btn light" id="touchBtn" style="width:100%;margin-top:10px">Unlock with ' + LOCK + '</button>' : '') +
        '<div class="msg" id="gateMsg">' + (st.wait ? 'Too many tries: wait ' + st.wait + ' seconds.' : '') + '</div>' +
        (st.hint ? '<div class="alt"><button type="button" class="link" id="hintBtn">Show my hint</button></div>' : '') + '</form>';
      $('#unlockForm').addEventListener('submit', function (ev) {
        ev.preventDefault();
        var m = $('#master').value;
        if (!m) { $('#master').focus(); return; }
        say('Unlocking…');
        api('unlock', { master: m }).then(opened).catch(function (e) { say(e.message, true); $('#master').select(); });
      });
      if (st.touch) {
        $('#touchBtn').addEventListener('click', touchUnlock);
        if (!S.triedTouch) { S.triedTouch = true; setTimeout(touchUnlock, 250); }
      }
      if (st.hint) $('#hintBtn').addEventListener('click', function () { say('Your hint: ' + st.hint); });
      if (!st.touch) setTimeout(function () { $('#master') && $('#master').focus(); }, 50);
    });
  }
  function say(t, bad) { var m = $('#gateMsg'); if (m) { m.textContent = t; m.className = 'msg' + (bad ? ' err' : ''); } }
  function touchUnlock() {
    say('Look for the box from macOS…');
    api('unlock-touch').then(opened).catch(function (e) { say(e.message, true); if ($('#master')) $('#master').focus(); });
  }
  function makeVault() {
    $('#gateBody').innerHTML = '<h1>Make your vault</h1><p>One master password locks all your other passwords. It\'s the only one you\'ll need to remember.</p>' +
      '<form class="card wide" id="makeForm" autocomplete="off">' +
      '<ul class="promise"><li>Make it long: a few words strung together works well.</li><li>Don\'t use it anywhere else.</li><li>Nobody can get your passwords back if you forget it, not even locket. Write it down and keep it somewhere safe at home.</li></ul>' +
      '<label class="field"><span>Master password</span><span class="box pw"><input type="password" id="m1" autocomplete="new-password"><button type="button" class="mini" data-act="show-m">Show</button></span></label>' +
      '<div id="m1meter">' + meter('') + '</div>' +
      '<label class="field"><span>Type it again</span><span class="box pw"><input type="password" id="m2" autocomplete="new-password"></span></label>' +
      '<label class="field"><span>A hint, in case you forget (optional, anyone at your Mac can see it)</span><span class="box"><input id="mh" maxlength="120" placeholder="Not the password itself!"></span></label>' +
      '<label class="tick"><input type="checkbox" id="mw"><span>I\'ve written it down somewhere safe. I know my passwords can\'t be got back without it.</span></label>' +
      '<button class="btn go" type="submit" style="width:100%">Make my vault</button><div class="msg" id="gateMsg"></div></form>';
    $('#m1').addEventListener('input', function () { $('#m1meter').innerHTML = meter(this.value); });
    $('#makeForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var a = $('#m1').value, b = $('#m2').value;
      if (a.length < 10) return say('Make it at least 10 characters.', true);
      if (Strength.score(a).score < 2) return say('Make it harder to guess: ' + Strength.score(a).tip, true);
      if (a !== b) return say("The two passwords don't match.", true);
      if (a === $('#mh').value) return say("The hint can't be the password!", true);
      if (!$('#mw').checked) return say('Tick the box once you\'ve written it down.', true);
      say('Making your vault…');
      api('create', { master: a, again: b, hint: $('#mh').value }).then(function (r) { S.fresh = true; opened(r); }).catch(function (e) { say(e.message, true); });
    });
    setTimeout(function () { $('#m1').focus(); }, 50);
  }
  function opened(r) {
    take(r);
    $('#gate').hidden = true;
    $('#shell').hidden = false;
    S.status = Object.assign({}, S.status || {}, { unlocked: true, exists: true });
    if (!S.sel && !PANEL) { var first = visible()[0]; S.sel = first ? first.id : null; }
    render();
    if (S.sel && !PANEL) select(S.sel);
    if (!PANEL) setTimeout(function () { var q = $('#q'); if (q) q.focus(); }, 30);
  }

  /* ── what's in the list ── */
  function visible() {
    var q = S.q.trim().toLowerCase();
    return S.items.filter(function (i) {
      if (S.view === 'deleted' ? !i.deleted : i.deleted) return false;
      if (S.view === 'fav' && !i.fav) return false;
      if (S.view === 'notes' && i.type !== 'note') return false;
      if (S.view === 'accounts' && (i.type !== 'login' || (S.account != null && accountKey(i) !== S.account))) return false;
      if (!q) return true;
      return (i.name + ' ' + i.host + ' ' + i.user + ' ' + i.peek).toLowerCase().indexOf(q) >= 0;
    }).sort(function (a, b) { return (b.fav - a.fav) || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }); });
  }
  function problems() { return S.items.filter(function (i) { return !i.deleted && i.type === 'login' && (i.reused || (i.score != null && i.score < 2) || S.leaks[i.id]); }).length; }

  function toolHead(v) { return '<div class="thead">' + tileIcon(sec(v), true) + '</div>'; }

  /* ── the unlocked app ── */
  function render() {
    if (PANEL) return renderPanel();
    $('#shell').style.setProperty('--sec', sec(S.view).c);
    renderNav();
    var w = $('#work');
    if (['checkup', 'make', 'import', 'chrome', 'settings'].indexOf(S.view) >= 0) {
      w.className = 'work one';
      w.innerHTML = '<section class="pane"><div class="scroll" id="tool"></div></section>';
      ({ checkup: renderCheckup, make: renderMake, import: renderImport, chrome: renderChrome, settings: renderSettings })[S.view]();
      return;
    }
    w.className = 'work';
    var sc = sec(S.view), acc = S.view === 'accounts' && S.account != null ? accounts().filter(function (a) { return a.key === S.account; })[0] : null;
    w.innerHTML = '<section class="pane" aria-label="Your passwords"><div class="phead">' + (acc ? '<button class="back" data-act="accback" aria-label="All accounts">‹</button>' + avatar(acc.label, 30) : tileIcon(sc)) + '<div><b>' + esc(acc ? acc.label : sc.label) + '</b><span>' + esc(acc ? plural(acc.items.length, 'login') + (acc.items.length === 1 ? ' uses' : ' use') + ' this' : sc.say || '') + '</span></div></div><div class="find"><label class="box">' + I.search + '<input id="q" type="search" placeholder="Search locket" value="' + esc(S.q) + '" autocomplete="off" spellcheck="false" aria-label="Search"></label>' +
      (S.view === 'deleted' ? '' : '<button class="btn" data-act="new" title="Add (⌘N)">' + I.plus + 'Add</button>') + '</div><div class="scroll"><ul class="list" id="list"></ul></div></section>' +
      '<section class="pane" aria-label="Details"><div class="scroll" id="detail"></div></section>';
    $('#q').addEventListener('input', function () { S.q = this.value; drawList(); });
    $('#q').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { var v = visible()[0]; if (v) { select(v.id); if (v.hasPass) copy(v.id, 'pass', 'Password'); } }
      if (ev.key === 'ArrowDown') { ev.preventDefault(); var b = $('#list button'); if (b) b.focus(); }
    });
    drawList();
    drawDetail();
  }
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function renderNav() {
    var live = S.items.filter(function (i) { return !i.deleted; });
    var p = problems(), accs = accounts();
    var count = { all: live.length, accounts: accs.length || null, fav: live.filter(function (i) { return i.fav; }).length || null, notes: live.filter(function (i) { return i.type === 'note'; }).length || null, checkup: p || null, deleted: S.items.length - live.length || null };
    var html = '', group = null;
    SECTIONS.forEach(function (sc) {
      if (sc.group !== undefined && sc.group !== group) { group = sc.group; html += group ? '<div class="ng">' + esc(group) + '</div>' : '<div class="ng sep" role="presentation"></div>'; }
      var on = S.view === sc.v;
      html += '<button class="nv" data-view="' + sc.v + '" aria-current="' + on + '" style="--c:' + sc.c + '">' + tileIcon(sc) + '<span class="nl">' + esc(sc.label) + '</span>' + (count[sc.v] != null ? '<span class="n' + (sc.v === 'checkup' ? ' warn' : '') + '">' + count[sc.v] + '</span>' : '') + '</button>';
      if (sc.v === 'accounts' && on && accs.length) {
        html += '<div class="subs" role="group" aria-label="Your accounts">' + accs.slice(0, S.allAccounts ? 200 : 7).map(function (a) {
          return '<button class="sub" data-account="' + esc(a.key || '-') + '" aria-current="' + (S.account === a.key) + '" title="' + esc(a.label) + '">' + avatar(a.label, 20) + '<span class="nl">' + esc(a.label) + '</span><span class="n">' + a.items.length + '</span></button>';
        }).join('') + (accs.length > 7 && !S.allAccounts ? '<button class="sub more" data-act="allacc">Show all ' + accs.length + '</button>' : '') + '</div>';
      }
    });
    $('#navs').innerHTML = html;
  }
  function drawList() {
    var list = visible();
    var ul = $('#list');
    if (!ul) return;
    if (!list.length) {
      ul.innerHTML = '<li class="none">' + (S.q ? 'Nothing matches "' + esc(S.q) + '".' : S.view === 'deleted' ? 'Nothing deleted lately.' : S.view === 'fav' ? 'Star the ones you use most, and they\'ll be here.' : 'Nothing here yet.') + '</li>';
      return;
    }
    var row = function (i) {
      var flags = (i.fav ? '<span class="flag star" title="Favourite">★</span>' : '') + (S.leaks[i.id] ? '<span class="flag">leaked</span>' : i.reused ? '<span class="flag">reused</span>' : i.score != null && i.score < 2 ? '<span class="flag">weak</span>' : '');
      var under = S.view === 'accounts' ? i.host || i.user : i.type === 'note' ? i.peek || 'Note' : i.user || i.host || '';
      return '<li><button data-id="' + esc(i.id) + '" aria-current="' + (i.id === S.sel) + '">' + tile(i) + '<span class="t">' + esc(i.name) + '</span><span class="flags">' + flags + '</span><span class="u">' + esc(under) + '</span></button></li>';
    };
    if (S.view === 'accounts' && S.account == null) {
      // one group per email or username
      var ids = {}; list.forEach(function (i) { ids[i.id] = true; });
      ul.innerHTML = accounts().map(function (a) {
        var mine = a.items.filter(function (i) { return ids[i.id]; });
        if (!mine.length) return '';
        return '<li class="gh"><button data-account="' + esc(a.key || '-') + '">' + avatar(a.label, 22) + '<span class="t">' + esc(a.label) + '</span><span class="n">' + mine.length + '</span></button></li>' + mine.sort(function (x, y) { return x.name.localeCompare(y.name); }).map(row).join('');
      }).join('');
      return;
    }
    ul.innerHTML = list.map(row).join('');
  }
  function select(id) {
    S.sel = id; S.reveal = false; S.edit = null;
    $$('#list button').forEach(function (b) { b.setAttribute('aria-current', String(b.dataset.id === id)); });
    if (!id) { S.full = null; drawDetail(); return; }
    api('item', { id: id }).then(function (r) { if (S.sel !== id) return; S.full = r.item; drawDetail(); }).catch(function (e) { toast(e.message); });
  }

  var codeTimer = 0;
  function drawDetail() {
    clearInterval(codeTimer);
    var d = $('#detail');
    if (!d) return;
    if (S.edit) return drawEdit(d);
    var it = S.full && S.full.id === S.sel ? S.full : null;
    if (!it && S.view === 'accounts') { d.innerHTML = accountPage(); return; }
    if (!it) {
      var live = S.items.filter(function (i) { return !i.deleted; });
      d.innerHTML = live.length && !S.fresh ? '<div class="none" style="padding-top:60px">Pick one on the left.</div>' : welcome();
      return;
    }
    var host = it.url ? (function () { try { return new URL(it.url).hostname.replace(/^www\./, ''); } catch (e) { return it.url; } })() : '';
    var rows = '';
    if (it.type === 'login') {
      rows += '<div class="r"><span class="k">Username</span><span class="v">' + (it.user ? esc(it.user) : '<span class="dim">none</span>') + '</span><span class="b">' + (it.user ? '<button class="chip" data-act="copy" data-what="user">Copy</button>' : '') + '</span></div>';
      rows += '<div class="r"><span class="k">Password</span><span class="v mono" id="pwv">' + (it.pass ? (S.reveal ? esc(it.pass) : '•'.repeat(Math.min(16, it.pass.length))) : '<span class="dim">none</span>') + '</span><span class="b">' + (it.pass ? '<button class="chip" data-act="reveal">' + (S.reveal ? 'Hide' : 'Show') + '</button><button class="chip" data-act="copy" data-what="pass">Copy</button>' : '') + '</span></div>';
      if (it.totp) rows += '<div class="r"><span class="k">2-step code</span><span class="v"><span class="code" id="code">··· ···</span><svg class="ring" viewBox="0 0 24 24" aria-hidden="true"><circle class="bg" cx="12" cy="12" r="9"/><circle class="fg" id="ringfg" cx="12" cy="12" r="9" stroke-dasharray="56.5" stroke-dashoffset="0"/></svg></span><span class="b"><button class="chip" data-act="copy" data-what="totp">Copy</button></span></div>';
      if (it.url) rows += '<div class="r"><span class="k">Website</span><span class="v"><a href="' + esc(it.url) + '" target="_blank" rel="noopener noreferrer">' + esc(it.url) + '</a></span><span class="b"><button class="chip" data-act="copy" data-what="url">Copy</button></span></div>';
    }
    if (it.notes) rows += '<div class="r notes"><span class="k">Notes</span><span class="v">' + esc(it.notes) + '</span><span class="b"><button class="chip" data-act="copy" data-what="notes">Copy</button></span></div>';
    var warn = '';
    if (it.type === 'login' && it.pass) {
      var why = [];
      if (it.leaks) why.push('This password has shown up in ' + it.leaks.toLocaleString() + ' data leaks: change it on the website, then here.');
      var me = S.items.filter(function (x) { return x.id === it.id; })[0];
      if (me && me.reused) why.push('You use this password somewhere else too. If one site leaks it, both are open.');
      if (why.length) warn = '<p class="small" style="color:var(--bad);margin:0 0 14px">' + why.map(esc).join('<br>') + '</p>';
    }
    d.innerHTML = '<div class="detail"><div class="dhead">' + tile({ name: it.name, host: host, type: it.type }, true) + '<div><h2>' + esc(it.name) + '</h2>' + (host ? '<a href="' + esc(it.url) + '" target="_blank" rel="noopener noreferrer">Open ' + esc(host) + '</a>' : '<span class="small">' + (it.type === 'note' ? 'A note' : '') + '</span>') + '</div>' +
      '<div class="acts">' + (it.deleted ? '<button class="btn sm" data-act="restore">Put it back</button><button class="btn sm light" data-act="purge">Delete for good</button>' : '<button class="chip" data-act="fav" title="Favourite">' + (it.fav ? '★ Favourite' : '☆ Favourite') + '</button><button class="btn sm" data-act="edit">Change</button>') + '</div></div>' +
      warn + (rows ? '<div class="rows">' + rows + '</div>' : '') +
      (it.strength && it.type === 'login' ? '<div class="meter" data-s="' + it.strength.score + '"><span class="blocks"><i></i><i></i><i></i><i></i><i></i></span><b>' + esc(it.strength.label) + '</b>' + (it.strength.tip ? '<span>' + esc(it.strength.tip) + '</span>' : '') + '</div>' : '') +
      '<p class="meta">' + (it.type === 'login' ? 'Password changed ' + ago(it.passChanged || it.made) + ' · ' : '') + 'last used ' + ago(it.used) + (it.deleted ? ' · deleted ' + ago(it.deleted) : '') + '</p>' +
      (it.history && it.history.length ? '<details class="old"><summary>Old passwords (' + it.history.length + ')</summary><ul>' + it.history.map(function (h) { return '<li>' + esc(h.pass) + ' <span class="small">until ' + esc(new Date(h.until).toLocaleDateString()) + '</span></li>'; }).join('') + '</ul></details>' : '') +
      (it.deleted ? '' : '<p style="margin-top:22px"><button class="link" data-act="delete" style="color:var(--bad)">Delete</button></p>') + '</div>';
    if (it.totp) tickCode(it.id);
  }
  function accountPage() {
    var accs = accounts();
    var issues = function (a) { return a.items.filter(function (i) { return i.reused || (i.score != null && i.score < 2) || S.leaks[i.id]; }).length; };
    if (S.account != null) {
      var a = accs.filter(function (x) { return x.key === S.account; })[0];
      if (!a) { S.account = null; return accountPage(); }
      var n = function (f) { return a.items.filter(f).length; };
      var reused = n(function (i) { return i.reused; }), weak = n(function (i) { return i.score != null && i.score < 2; }), leaked = n(function (i) { return S.leaks[i.id]; });
      var line = function (k, v, bad) { return '<div class="r"><span class="k">' + k + '</span><span class="v"' + (bad ? ' style="color:var(--bad);font-weight:650"' : '') + '>' + v + '</span></div>'; };
      return '<div class="detail"><div class="dhead">' + avatar(a.label, 52) + '<div><h2>' + esc(a.label) + '</h2><span class="small">' + plural(a.items.length, 'login') + (a.items.length === 1 ? ' uses' : ' use') + ' this ' + (a.email ? 'email' : a.key ? 'username' : '') + '</span></div>' + (a.key ? '<div class="acts"><button class="chip" data-act="copyacc">Copy it</button></div>' : '') + '</div>' +
        '<div class="rows">' + line('Passwords used more than once', reused ? plural(reused, 'login') : 'none', reused) + line('Easy to guess', weak ? plural(weak, 'login') : 'none', weak) + line('Found in data leaks', Object.keys(S.leaks).length ? (leaked ? plural(leaked, 'login') : 'none') : 'not checked yet (Check-up)', leaked) + '</div>' +
        (a.email ? '<p class="tip">This email is the key to all ' + plural(a.items.length, 'login') + ' here: websites send password resets to it. Give the email account itself your strongest password, and turn on 2-step sign-in for it.</p>' : '') +
        '<div class="minis">' + a.items.slice().sort(function (x, y) { return x.name.localeCompare(y.name); }).map(function (i) { return '<button class="mini-card" data-id="' + esc(i.id) + '">' + tile(i) + '<span><b>' + esc(i.name) + '</b><small>' + esc(i.host || '') + '</small></span></button>'; }).join('') + '</div></div>';
    }
    var emails = accs.filter(function (a) { return a.email; }).length;
    return '<div class="detail"><div class="dhead">' + tileIcon(sec('accounts'), true) + '<div><h2>Your accounts</h2><span class="small">' + (accs.length ? plural(emails, 'email') + (accs.length - emails ? ' and ' + plural(accs.length - emails, 'username') : '') : 'None yet') + '</span></div></div>' +
      '<p class="small" style="margin:0 0 14px">Every email or username you sign up with, and the logins that use it. Pick one to see them all.</p>' +
      '<div class="accgrid">' + accs.map(function (a) { var k = issues(a); return '<button class="acc" data-account="' + esc(a.key || '-') + '">' + avatar(a.label, 34) + '<span><b>' + esc(a.label) + '</b><small>' + plural(a.items.length, 'login') + '</small></span>' + (k ? '<span class="flag">' + k + ' to fix</span>' : '') + '</button>'; }).join('') + '</div></div>';
  }
  function tickCode(id) {
    var left = 0, period = 30;
    function fetchCode() {
      api('code', { id: id }).then(function (r) {
        if (!r.code || S.sel !== id) return;
        var c = $('#code'); if (!c) return;
        c.textContent = r.code.code.length === 6 ? r.code.code.slice(0, 3) + ' ' + r.code.code.slice(3) : r.code.code;
        left = r.code.left; period = r.code.period; draw();
      }).catch(function () {});
    }
    function draw() { var f = $('#ringfg'); if (f) f.setAttribute('stroke-dashoffset', String(56.5 * (1 - left / period))); }
    fetchCode();
    codeTimer = setInterval(function () { left--; if (left <= 0) fetchCode(); else draw(); }, 1000);
  }
  function welcome() {
    return '<div class="welcome"><h2>' + (S.fresh ? 'Your vault is ready' : 'Nothing here yet') + '</h2><p>Add the passwords you already have, and locket keeps them locked up. Here\'s where to start:</p><div class="steps">' +
      '<button data-view="import">' + I.plus + '<span><b>Bring in the passwords Chrome or Safari saved</b><span>A few clicks, and they\'re all here.</span></span></button>' +
      '<button data-act="new">' + I.plus + '<span><b>Add one yourself</b><span>A website, your username and the password.</span></span></button>' +
      (C.mac || C.hello ? '<button data-view="settings">' + I.ok + '<span><b>Unlock with ' + LOCK + '</b><span>So you only type your master password now and then.</span></span></button>' : '') +
      '</div></div>';
  }

  /* ── adding and changing ── */
  function startEdit(it) {
    S.edit = it ? JSON.parse(JSON.stringify(it)) : { id: null, type: S.view === 'notes' ? 'note' : 'login', name: '', url: '', user: '', pass: '', totp: '', notes: '', fav: S.view === 'fav' };
    S.editShow = !it;
    if (!it) { S.sel = null; $$('#list button').forEach(function (b) { b.setAttribute('aria-current', 'false'); }); }
    drawDetail();
  }
  function drawEdit(d) {
    var e = S.edit, isNew = !e.id;
    var f = function (id, label, val, extra, ph) { return '<label class="field"><span>' + label + '</span><span class="box' + (id === 'ePass' ? ' pw' : '') + '"><input id="' + id + '" value="' + esc(val) + '" placeholder="' + esc(ph || '') + '" autocomplete="off" spellcheck="false"' + (id === 'ePass' && !S.editShow ? ' type="password"' : '') + '>' + (extra || '') + '</span></label>'; };
    d.innerHTML = '<form class="detail" id="editForm" autocomplete="off"><div class="dhead"><h2>' + (isNew ? 'Add to locket' : 'Change ' + esc(e.name)) + '</h2></div>' +
      '<div class="seg" role="group" aria-label="Kind" style="margin-bottom:16px"><button type="button" data-act="kind" data-kind="login" aria-pressed="' + (e.type === 'login') + '">A login</button><button type="button" data-act="kind" data-kind="note" aria-pressed="' + (e.type === 'note') + '">A note</button></div>' +
      (e.type === 'login' ?
        f('eUrl', 'Website', e.url, '', 'github.com') + f('eName', 'Name (optional)', e.name, '', 'GitHub') + f('eUser', 'Username or email', e.user, '', '') +
        f('ePass', 'Password', e.pass, '<button type="button" class="mini" data-act="eshow">' + (S.editShow ? 'Hide' : 'Show') + '</button><button type="button" class="mini" data-act="egen" style="color:var(--accent)">Make one for me</button>', '') +
        '<div id="emeter">' + meter(e.pass) + '</div>' +
        f('eTotp', '2-step key (optional)', e.totp, '', 'The setup key from the website\'s 2-step page') +
        '<p class="small" style="margin:-8px 0 14px">If a website shows a QR code for an "authenticator app", look for "can\'t scan it?" to see the key. Paste it here and locket shows the codes.</p>'
        : f('eName', 'Name', e.name, '', 'Wi-Fi at home')) +
      '<label class="field"><span>Notes</span><span class="box"><textarea id="eNotes">' + esc(e.notes) + '</textarea></span></label>' +
      '<label class="tick"><input type="checkbox" id="eFav"' + (e.fav ? ' checked' : '') + '><span>Favourite (at the top of the list)</span></label>' +
      '<div style="display:flex;gap:8px;align-items:center"><button class="btn go" type="submit">' + (isNew ? 'Save' : 'Save changes') + '</button><button class="btn light" type="button" data-act="cancel">Cancel</button><span class="err" id="eErr"></span></div></form>';
    var pw = $('#ePass');
    if (pw) pw.addEventListener('input', function () { $('#emeter').innerHTML = meter(this.value); });
    $('#editForm').addEventListener('submit', function (ev) { ev.preventDefault(); saveEdit(); });
    setTimeout(function () { var x = $(e.type === 'login' ? (isNew ? '#eUrl' : '#eUser') : '#eName'); if (x) x.focus(); }, 30);
  }
  function readEdit() {
    var e = S.edit, v = function (id) { var x = $(id); return x ? x.value : undefined; };
    if (v('#eUrl') !== undefined) e.url = v('#eUrl');
    if (v('#eName') !== undefined) e.name = v('#eName');
    if (v('#eUser') !== undefined) e.user = v('#eUser');
    if (v('#ePass') !== undefined) e.pass = v('#ePass');
    if (v('#eTotp') !== undefined) e.totp = v('#eTotp');
    e.notes = v('#eNotes'); e.fav = $('#eFav').checked;
    return e;
  }
  function saveEdit() {
    var e = readEdit();
    if (e.type === 'login' && !e.url && !e.name) { $('#eErr').textContent = 'Add the website (or a name).'; return; }
    if (e.type === 'note' && !e.name && !e.notes) { $('#eErr').textContent = 'Write something first.'; return; }
    api('save', { item: e }).then(function (r) { take(r); S.edit = null; S.fresh = false; S.q = ''; if (S.view === 'deleted') S.view = 'all'; render(); select(r.id); toast('Saved'); }).catch(function (x) { $('#eErr').textContent = x.message; });
  }

  /* ── the check-up ── */
  function renderCheckup() {
    var t = $('#tool');
    api('health').then(function (h) {
      take({ leaks: h.leaks });
      var byId = {}; S.items.forEach(function (i) { byId[i.id] = i; });
      var row = function (i, why) { return '<div class="r">' + tile(i) + '<div class="who"><b>' + esc(i.name) + '</b><span>' + esc(why) + '</span></div><button class="btn sm light" data-open="' + esc(i.id) + '">Fix it</button></div>'; };
      var leaked = Object.keys(h.leaks).filter(function (id) { return byId[id] && !byId[id].deleted; });
      var reused = [].concat.apply([], h.reused);
      var n = leaked.length + reused.length + h.weak.length;
      t.innerHTML = '<div class="tool">' + toolHead('checkup') + '<h2>Check-up</h2><p>' + (h.total ? (n ? 'A few passwords could be safer. To fix one: open the website, change your password there (use "Make one for me"), then save the new one here.' : 'All ' + h.total + ' passwords look good.') : 'Add some passwords first.') + '</p>' +
        '<h3>Found in data leaks</h3>' + (h.checked ? (leaked.length ? '<div class="group">' + leaked.map(function (id) { return row(byId[id], 'Seen ' + h.leaks[id].toLocaleString() + ' times in leaked password lists'); }).join('') + '</div>' : '<div class="good">' + I.ok + 'None of your passwords are in known leaks.</div>') + '<p class="small"><button class="link" data-act="pwned">Check again</button></p>' :
          '<p class="small" style="margin:0 0 10px">locket can check your passwords against billions of leaked ones (Have I Been Pwned). Your passwords never leave this computer: it sends only the first 5 characters of a scrambled fingerprint of each one, and compares the rest here.</p><button class="btn" data-act="pwned">Check for leaks</button>') +
        '<h3>Used more than once</h3>' + (reused.length ? '<div class="group">' + h.reused.map(function (ids) { return ids.map(function (id) { return row(byId[id], 'Same password as ' + (ids.length - 1) + ' other' + (ids.length > 2 ? 's' : '')); }).join(''); }).join('') + '</div>' : '<div class="good">' + I.ok + 'Every password is different.</div>') +
        '<h3>Easy to guess</h3>' + (h.weak.length ? '<div class="group">' + h.weak.map(function (id) { return row(byId[id], 'Short or common'); }).join('') + '</div>' : '<div class="good">' + I.ok + 'No weak passwords.</div>') +
        (h.total ? '<h3>2-step codes</h3><p class="small">' + (h.noTwoStep ? h.noTwoStep + ' of your logins have no 2-step key in locket. Turning on 2-step sign-in (on the website) is the best protection there is.' : 'Every login has a 2-step key. Nice.') + '</p>' : '') + '</div>';
      renderNav();
    }).catch(function (e) { t.innerHTML = '<div class="tool"><p>' + esc(e.message) + '</p></div>'; });
  }

  /* ── making a password ── */
  function renderMake() {
    var o = S.mk || (S.mk = { kind: 'chars', length: 20, numbers: true, symbols: true, words: 6 });
    $('#tool').innerHTML = '<div class="tool">' + toolHead('make') + '<h2>Make a password</h2><p>Strong, random, and different for every website. You don\'t have to remember it: locket does.</p>' +
      '<div class="seg" role="group" aria-label="Kind" style="margin-bottom:14px"><button data-act="mk-kind" data-kind="chars" aria-pressed="' + (o.kind === 'chars') + '">Random characters</button><button data-act="mk-kind" data-kind="words" aria-pressed="' + (o.kind === 'words') + '">Words (easy to type)</button></div>' +
      '<div class="made" id="made" aria-live="polite"></div><div id="mkmeter"></div>' +
      '<div class="opts">' + (o.kind === 'chars' ? '<label>Length <input type="range" id="mkLen" min="10" max="40" value="' + o.length + '"><b id="mkLenV">' + o.length + '</b></label><label><input type="checkbox" id="mkNum"' + (o.numbers ? ' checked' : '') + '>Numbers</label><label><input type="checkbox" id="mkSym"' + (o.symbols ? ' checked' : '') + '>Symbols</label>'
        : '<label>Words <input type="range" id="mkWords" min="4" max="10" value="' + o.words + '"><b id="mkWordsV">' + o.words + '</b></label><label><input type="checkbox" id="mkNum"' + (o.numbers ? ' checked' : '') + '>A number</label>') + '</div>' +
      '<div style="display:flex;gap:8px"><button class="btn go" data-act="mk-copy">Copy it</button><button class="btn light" data-act="mk-again">Make another</button></div></div>';
    var redo = function () {
      o.numbers = $('#mkNum').checked;
      if ($('#mkSym')) o.symbols = $('#mkSym').checked;
      if ($('#mkLen')) { o.length = Number($('#mkLen').value); $('#mkLenV').textContent = o.length; }
      if ($('#mkWords')) { o.words = Number($('#mkWords').value); $('#mkWordsV').textContent = o.words; }
      makeOne();
    };
    $$('#tool input').forEach(function (x) { x.addEventListener('input', redo); });
    makeOne();
  }
  function makeOne() {
    api('generate', S.mk).then(function (r) {
      S.made = r.pass;
      $('#made').innerHTML = r.pass.split('').map(function (c) { return /\d/.test(c) ? '<span class="d">' + esc(c) + '</span>' : /[^a-zA-Z\d]/.test(c) ? '<span class="' + (c === '-' && S.mk.kind === 'words' ? 'w' : 's') + '">' + esc(c) + '</span>' : esc(c); }).join('');
      $('#mkmeter').innerHTML = meter(r.pass);
    }).catch(function (e) { toast(e.message); });
  }

  /* ── bringing passwords in ── */
  var FROM = {
    chrome: ['Chrome', '<li>In Chrome, open the <b>⋮</b> menu › <b>Passwords and autofill</b> › <b>Google Password Manager</b>.</li><li>Click <b>Settings</b> (on the left), then <b>Export passwords</b> › <b>Download file</b>.</li><li>Drop the file (it\'s called <b>Chrome Passwords.csv</b>, in Downloads) below.</li>'],
    safari: ['Safari', '<li>In Safari, open the <b>File</b> menu › <b>Export</b> › <b>Passwords…</b> (on older Macs: System Settings › Passwords › <b>⋯</b> › Export).</li><li>Save it, then drop the file below.</li>'],
    firefox: ['Firefox', '<li>In Firefox, open <b>about:logins</b>, click <b>⋯</b> › <b>Export passwords…</b></li><li>Drop the file below.</li>'],
    bitwarden: ['Bitwarden', '<li>In Bitwarden, open <b>Tools</b> (or Settings) › <b>Export vault</b>.</li><li>Pick <b>.json</b> or <b>.csv</b> (not "encrypted"), export, then drop the file below.</li>'],
    other: ['Something else', '<li>1Password, LastPass, Edge and most others can export passwords as a <b>.csv</b> file: look for <b>Export</b> in their settings.</li><li>Drop the file below.</li>'],
  };
  function renderImport() {
    S.from = S.from || 'chrome';
    $('#tool').innerHTML = '<div class="tool">' + toolHead('import') + '<h2>Bring your passwords in</h2><p>Your browser or old password manager can give you a file of your passwords. locket reads it and keeps them locked up.</p>' +
      '<div class="seg" role="group" aria-label="From" style="margin-bottom:16px">' + Object.keys(FROM).map(function (k) { return '<button data-act="from" data-from="' + k + '" aria-pressed="' + (S.from === k) + '">' + FROM[k][0] + '</button>'; }).join('') + '</div>' +
      '<ol class="how">' + FROM[S.from][1] + '</ol>' +
      '<label class="drop" id="drop"><input type="file" id="file" accept=".csv,.json,text/csv,application/json" hidden><b>Drop the file here</b><span class="small">or click to choose it</span></label>' +
      '<div id="impOut"></div></div>';
    var drop = $('#drop');
    var go = function (file) {
      if (!file) return;
      if (file.size > 20 * 1024 * 1024) { toast("That file is too big to be a password export."); return; }
      file.text().then(function (text) {
        $('#impOut').innerHTML = '<p class="small" style="margin-top:14px">Reading ' + esc(file.name) + '…</p>';
        return api('import', { text: text });
      }).then(function (r) {
        take(r); renderNav();
        $('#impOut').innerHTML = '<div class="formcard" style="margin-top:16px"><div class="good">' + I.ok + 'Brought in ' + r.added + ' from ' + esc(r.from) + '.' + (r.skipped ? ' (' + r.skipped + ' were already here.)' : '') + '</div>' +
          '<p class="small" style="margin:6px 0 0"><b style="color:var(--bad)">Now delete ' + esc(file.name) + '</b> (and empty the Bin): it has all your passwords, not locked. ' + (S.from === 'chrome' ? 'You can also remove them from Chrome now, in Google Password Manager.' : '') + '</p>' +
          '<p style="margin:12px 0 0"><button class="btn sm" data-view="all">See them</button> <button class="btn sm light" data-view="checkup">Run a check-up</button></p></div>';
      }).catch(function (e) { $('#impOut').innerHTML = '<p class="err" style="margin-top:14px">' + esc(e.message) + '</p>'; });
    };
    $('#file').addEventListener('change', function () { go(this.files[0]); });
    drop.addEventListener('dragover', function (ev) { ev.preventDefault(); drop.classList.add('on'); });
    drop.addEventListener('dragleave', function () { drop.classList.remove('on'); });
    drop.addEventListener('drop', function (ev) { ev.preventDefault(); drop.classList.remove('on'); go(ev.dataTransfer.files[0]); });
  }

  /* ── locket in Chrome ── */
  var pairT = 0;
  function renderChrome() {
    clearInterval(pairT);
    var t = $('#tool');
    t.innerHTML = '<div class="tool">' + toolHead('chrome') + '<h2>locket in Chrome</h2><p>Like Chrome\'s own password filling: click a username or password box on a website and your saved logins drop down. When you sign up, it makes a strong password. After you sign in or up, it asks to save the password here.</p>' +
      '<div id="chromeBody"><p class="small">Loading…</p></div></div>';
    api('chrome-list').then(function (r) { drawChrome(r); }).catch(function (e) { t.innerHTML = '<div class="tool"><p>' + esc(e.message) + '</p></div>'; });
  }
  function drawChrome(r, code) {
    var b = $('#chromeBody');
    if (!b) return;
    var list = r.browsers || [];
    b.innerHTML = '<h3>' + (list.length ? 'Connected' : 'Add it to Chrome (once)') + '</h3>' +
      (list.length ? '<div class="group">' + list.map(function (x) { return '<div class="r"><span class="ti" style="--c:#ff8a1f">' + icon('chrome') + '</span><div class="who"><b>' + esc(x.name) + '</b><span>connected ' + ago(x.made) + ', last used ' + ago(x.seen) + '</span></div><button class="btn sm light" data-forget="' + esc(x.id) + '">Disconnect</button></div>'; }).join('') + '</div><h3>Add it to another browser</h3>' : '') +
      '<ol class="steps">' +
      '<li><b>Put it in your home folder.</b> <button class="btn sm" data-act="chromefolder">Do it</button>' + (r.folder ? '<span class="small"> It\'s in <code>' + esc(r.folder) + '</code></span>' : '') + '</li>' +
      '<li><b>Open Chrome\'s extensions page:</b> copy <code>chrome://extensions</code> <button class="btn sm light" data-act="copyext">Copy</button>, paste it in Chrome\'s address bar, press Return.</li>' +
      '<li><b>Turn on Developer mode</b> (the switch at the top right).</li>' +
      '<li>Click <b>Load unpacked</b> and pick the <b>locket for Chrome</b> folder in your home folder.</li>' +
      '<li><b>Pin it:</b> click the puzzle piece in Chrome\'s toolbar, then the pin next to locket.</li>' +
      '<li><b>Connect it:</b> click the locket button in Chrome and type this code. <button class="btn sm go" data-act="chromecode">Show a code</button>' + (code ? '<div class="pcode" aria-live="polite"><span class="mono">' + esc(code.code.slice(0, 3) + ' ' + code.code.slice(3)) + '</span><span class="small" id="pleft"></span></div>' : '') + '</li></ol>' +
      '<p class="small">If Chrome says "your organisation" blocks Developer mode or this extension, it can\'t be added on this computer. Everything else in locket still works.</p>' +
      '<p class="small">It only talks to locket on this computer, only fills in passwords on secure (https) pages, and only for the website each one was saved for.</p>';
    if (code) {
      var tickLeft = function () { var s = Math.max(0, Math.round((code.until - Date.now()) / 1000)); var el = $('#pleft'); if (el) el.textContent = s ? ' Works for ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + ' more' : ' That code ran out: show a new one.'; return s; };
      tickLeft();
      var had = list.length;
      clearInterval(pairT);
      pairT = setInterval(function () {
        if (S.view !== 'chrome' || !tickLeft()) { clearInterval(pairT); return; }
        api('chrome-list').then(function (x) { if ((x.browsers || []).length > had) { clearInterval(pairT); toast('Chrome is connected'); drawChrome(x); } });
      }, 2000);
    }
  }

  /* ── settings ── */
  function renderSettings() {
    var p = S.prefs;
    var sel = function (id, cur, opts) { return '<select id="' + id + '">' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === cur ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>'; };
    $('#tool').innerHTML = '<div class="tool">' + toolHead('settings') + '<h2>Settings</h2><p>locket keeps everything on this computer, locked with your master password.</p>' +
      (C.mac || C.hello ? '<div class="setting"><span><b>Unlock with ' + LOCK + '</b><span class="small">' + (C.hello
        ? 'Your face, fingerprint or PIN instead of your master password. It\'s Windows\' own check, the one that signs you in to Windows, so a photo can\'t fool it. Your vault key is locked with your Windows sign-in for this. You\'ll still need your master password if you turn this off, or on a new PC.'
        : 'Touch the fingerprint reader (or type your Mac\'s password) instead of your master password. It\'s Apple\'s own check, the one that unlocks your Mac, so a photo can\'t fool it. Your vault key is kept in your Mac\'s Keychain for this. You\'ll still need your master password if you turn this off, or on a new Mac.') +
        '</span></span><label class="switch"><input type="checkbox" id="touch"' + (p.touch ? ' checked' : '') + ' aria-label="Unlock with ' + LOCK + '"><i></i></label></div>' : '') +
      '<div class="setting"><span><b>Lock after</b><span class="small">locket locks itself when you haven\'t used it for this long.</span></span>' + sel('lockAfter', p.lockAfter, [[1, '1 minute'], [5, '5 minutes'], [15, '15 minutes'], [30, '30 minutes'], [60, '1 hour'], [240, '4 hours']]) + '</div>' +
      '<div class="setting"><span><b>Clear copied passwords after</b><span class="small">So a password doesn\'t sit on the clipboard. (On a Mac, clipboard keepers like magpie are told not to keep it at all.)</span></span>' + sel('clearAfter', p.clearAfter, [[10, '10 seconds'], [30, '30 seconds'], [60, '1 minute'], [0, 'Never']]) + '</div>' +
      '<h3>Change your master password</h3><form class="formcard" id="cmForm" autocomplete="off">' +
      '<label class="field"><span>Your master password now</span><span class="box pw"><input type="password" id="cm0" autocomplete="current-password"></span></label>' +
      '<label class="field"><span>New master password</span><span class="box pw"><input type="password" id="cm1" autocomplete="new-password"></span></label><div id="cmMeter">' + meter('') + '</div>' +
      '<label class="field"><span>Type the new one again</span><span class="box pw"><input type="password" id="cm2" autocomplete="new-password"></span></label>' +
      '<label class="field"><span>New hint (optional)</span><span class="box"><input id="cmh" maxlength="120"></span></label>' +
      '<button class="btn" type="submit">Change it</button> <span class="err" id="cmErr"></span></form>' +
      '<h3>Take your passwords somewhere else</h3><form class="formcard" id="exForm" autocomplete="off"><p class="small" style="margin:0 0 10px">This saves a file with all your passwords, <b>not locked</b>, that other password managers can read. Delete it as soon as you\'ve used it.</p>' +
      '<div style="display:flex;gap:8px"><label class="box pw" style="flex:1"><input type="password" id="ex0" placeholder="Master password" autocomplete="current-password"></label><button class="btn light" type="submit">Save the file</button></div><span class="err" id="exErr"></span></form></div>';
    var t = $('#touch');
    if (t) t.addEventListener('change', function () {
      var on = t.checked;
      if (on) toast('Look for the box from macOS…');
      api('touch', { on: on }).then(function (r) { take(r); toast(LOCK + (on ? ' unlock is on' : ' unlock is off')); }).catch(function (e) { t.checked = !on; toast(e.message); });
    });
    $('#lockAfter').addEventListener('change', function () { api('prefs', { lockAfter: Number(this.value) }).then(take).then(function () { toast('Saved'); }); });
    $('#clearAfter').addEventListener('change', function () { api('prefs', { clearAfter: Number(this.value) }).then(take).then(function () { toast('Saved'); }); });
    $('#cm1').addEventListener('input', function () { $('#cmMeter').innerHTML = meter(this.value); });
    $('#cmForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      $('#cmErr').textContent = 'Changing…';
      api('change-master', { old: $('#cm0').value, next: $('#cm1').value, again: $('#cm2').value, hint: $('#cmh').value }).then(function () { $('#cmForm').reset(); $('#cmErr').textContent = ''; toast('Your master password is changed'); }).catch(function (e) { $('#cmErr').textContent = e.message; });
    });
    $('#exForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      api('export', { master: $('#ex0').value }).then(function (r) {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([r.csv], { type: 'text/csv' }));
        a.download = r.name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
        $('#ex0').value = ''; $('#exErr').textContent = '';
        toast('Saved ' + r.name + ' to Downloads. Delete it once you\'ve used it.');
      }).catch(function (e) { $('#exErr').textContent = e.message; });
    });
  }

  /* ── the side panel ── */
  function renderPanel() {
    var w = $('#work');
    w.className = 'work';
    w.innerHTML = '<section class="pane"><div class="ptop"><canvas id="pmini" class="px" aria-hidden="true"></canvas><label class="box">' + I.search + '<input id="q" type="search" placeholder="Search locket" value="' + esc(S.q) + '" autocomplete="off" spellcheck="false" aria-label="Search"></label><button class="icon" id="pmore" aria-label="More">' + I.more + '</button></div><div class="scroll"><ul class="list" id="list"></ul></div></section>';
    paint($('#pmini'), BastionArt.MINI);
    $('#q').addEventListener('input', function () { S.q = this.value; S.open = null; drawPanelList(); });
    $('#q').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { var v = visible()[0]; if (v && v.hasPass) copy(v.id, 'pass', 'Password'); } });
    $('#pmore').addEventListener('click', function (ev) {
      ev.stopPropagation();
      var m = document.createElement('div');
      m.className = 'menu';
      m.innerHTML = '<button data-act="pwin">Open locket in a window</button><button data-act="plock">Lock</button>' + (GLASS ? '<button data-act="pclose">Close the panel</button>' : '');
      document.body.appendChild(m);
      setTimeout(function () { document.addEventListener('click', function off() { m.remove(); document.removeEventListener('click', off); }); }, 0);
    });
    drawPanelList();
    setTimeout(function () { $('#q').focus(); }, 30);
  }
  function drawPanelList() {
    var list = visible().slice(0, 200);
    var ul = $('#list');
    if (!list.length) { ul.innerHTML = '<li class="none">' + (S.q ? 'Nothing matches.' : 'Nothing in locket yet. Open it in a window to add some.') + '</li>'; return; }
    ul.innerHTML = list.map(function (i) {
      var open = S.open === i.id;
      return '<li><button data-pid="' + esc(i.id) + '" aria-current="' + open + '">' + tile(i) + '<span class="t">' + esc(i.name) + '</span><span class="flags">' + (i.fav ? '<span class="flag star">★</span>' : '') + '</span><span class="u">' + esc(i.type === 'note' ? i.peek : i.user || i.host) + '</span></button>' +
        (open ? '<div class="pitem">' + (i.user ? '<button class="chip" data-act="pcopy" data-what="user">Copy username</button>' : '') + (i.hasPass ? '<button class="chip" data-act="pcopy" data-what="pass">Copy password</button>' : '') + (i.hasTotp ? '<button class="chip" data-act="pcopy" data-what="totp">Copy 2-step code</button>' : '') + (i.type === 'note' ? '<button class="chip" data-act="pcopy" data-what="notes">Copy the note</button>' : '') + (i.url ? '<a class="chip" href="' + esc(i.url) + '" target="_blank" rel="noopener noreferrer" style="text-decoration:none">Open ' + esc(i.host) + '</a>' : '') + '</div>' : '') + '</li>';
    }).join('');
  }

  /* ── clicks ── */
  document.addEventListener('click', function (ev) {
    var v = ev.target.closest('[data-view]');
    if (v) { S.view = v.dataset.view; S.edit = null; S.account = null; if (S.view === 'accounts') { S.sel = null; S.full = null; render(); return; } if (['all', 'fav', 'notes', 'deleted'].indexOf(S.view) >= 0) { var f = visible()[0]; S.sel = S.sel && visible().some(function (i) { return i.id === S.sel; }) ? S.sel : f ? f.id : null; } render(); if (S.sel && !$('#tool')) select(S.sel); return; }
    var ac = ev.target.closest('[data-account]');
    if (ac) { S.view = 'accounts'; S.account = ac.dataset.account === '-' ? '' : ac.dataset.account; S.sel = null; S.full = null; S.edit = null; S.q = ''; render(); return; }
    var mc = ev.target.closest('.mini-card[data-id]');
    if (mc) { select(mc.dataset.id); return; }
    var li = ev.target.closest('#list button[data-id]');
    if (li) { select(li.dataset.id); return; }
    var pl = ev.target.closest('#list button[data-pid]');
    if (pl) { S.open = S.open === pl.dataset.pid ? null : pl.dataset.pid; drawPanelList(); return; }
    var fg = ev.target.closest('[data-forget]');
    if (fg) { api('chrome-forget', { id: fg.dataset.forget }).then(function (r) { toast('Disconnected'); drawChrome(r); }); return; }
    var o = ev.target.closest('[data-open]');
    if (o) { S.view = 'all'; S.sel = o.dataset.open; render(); select(S.sel); api('item', { id: S.sel }).then(function (r) { S.full = r.item; startEdit(r.item); }); return; }
    var b = ev.target.closest('[data-act]');
    if (!b) return;
    var a = b.dataset.act, it = S.full;
    switch (a) {
      case 'new': if (['all', 'notes', 'fav', 'accounts'].indexOf(S.view) < 0) { S.view = 'all'; render(); } startEdit(null); break;
      case 'accback': S.account = null; S.sel = null; S.full = null; render(); break;
      case 'allacc': S.allAccounts = true; renderNav(); break;
      case 'copyacc': { var acc = accounts().filter(function (x) { return x.key === S.account; })[0]; if (acc) copyText(acc.label, acc.email ? 'Email' : 'Username'); break; }
      case 'edit': startEdit(it); break;
      case 'cancel': S.edit = null; if (!S.sel) { var f2 = visible()[0]; if (f2) { select(f2.id); break; } } drawDetail(); break;
      case 'kind': readEdit(); S.edit.type = b.dataset.kind; drawDetail(); break;
      case 'eshow': readEdit(); S.editShow = !S.editShow; drawDetail(); break;
      case 'egen': readEdit(); api('generate', S.mk || { kind: 'chars', length: 20 }).then(function (r) { S.edit.pass = r.pass; S.editShow = true; drawDetail(); toast('Made a strong one. Save, then use it on the website.'); }); break;
      case 'reveal': S.reveal = !S.reveal; drawDetail(); break;
      case 'copy': copy(it.id, b.dataset.what, { user: 'Username', pass: 'Password', totp: '2-step code', url: 'Website', notes: 'Notes' }[b.dataset.what]); break;
      case 'fav': api('fav', { id: it.id, on: !it.fav }).then(function (r) { take(r); it.fav = !it.fav; renderNav(); drawList(); drawDetail(); }); break;
      case 'delete': api('delete', { id: it.id }).then(function (r) { take(r); toast('Moved to Recently deleted'); S.sel = (visible()[0] || {}).id || null; render(); select(S.sel); }); break;
      case 'restore': api('restore', { id: it.id }).then(function (r) { take(r); toast('Put back'); S.sel = (visible()[0] || {}).id || null; render(); select(S.sel); }); break;
      case 'purge': if (!confirm('Delete "' + it.name + '" for good? This can\'t be undone.')) return; api('purge', { id: it.id }).then(function (r) { take(r); S.sel = (visible()[0] || {}).id || null; render(); select(S.sel); }); break;
      case 'pwned': b.disabled = true; b.textContent = 'Checking…'; api('pwned').then(function (r) { take(r); renderCheckup(); toast(Object.keys(r.leaks).length ? 'Some passwords were found in leaks' : 'No leaks found'); }).catch(function (e) { b.disabled = false; b.textContent = 'Check for leaks'; toast(e.message); }); break;
      case 'mk-kind': S.mk.kind = b.dataset.kind; renderMake(); break;
      case 'mk-again': makeOne(); break;
      case 'mk-copy': if (S.made) copyText(S.made, 'Password'); break;
      case 'from': S.from = b.dataset.from; renderImport(); break;
      case 'show-m': { var m1 = $('#m1'), m2 = $('#m2'); var t = m1.type === 'password' ? 'text' : 'password'; m1.type = m2.type = t; b.textContent = t === 'text' ? 'Hide' : 'Show'; break; }
      case 'pcopy': { var pi = S.items.filter(function (x) { return x.id === S.open; })[0]; if (pi) copy(pi.id, b.dataset.what, { user: 'Username', pass: 'Password', totp: '2-step code', notes: 'Note' }[b.dataset.what]); break; }
      case 'pwin': api('window'); break;
      case 'chromefolder': api('chrome-folder').then(function (r) { toast('It\'s in your home folder: ' + r.folder.split('/').pop()); return api('chrome-list'); }).then(drawChrome).catch(function (e) { toast(e.message); }); break;
      case 'copyext': copyText('chrome://extensions', 'Address'); break;
      case 'chromecode': api('chrome-code').then(function (r) { drawChrome(r, r); }).catch(function (e) { toast(e.message); }); break;
      case 'plock': lockNow(); break;
      case 'pclose': api('panel', { do: 'hide' }); break;
    }
  });
  function lockNow() { api('lock').then(function () { S.sel = null; gate(); }).catch(function () { gate(); }); }
  $('#lockBtn').addEventListener('click', lockNow);
  document.addEventListener('keydown', function (ev) {
    var mod = ev.metaKey || ev.ctrlKey;
    if (!S.status || !S.status.unlocked || $('#shell').hidden) return;
    if (mod && ev.key.toLowerCase() === 'l') { ev.preventDefault(); lockNow(); }
    else if (mod && ev.key.toLowerCase() === 'f') { var q = $('#q'); if (q) { ev.preventDefault(); q.focus(); q.select(); } }
    else if (mod && ev.key.toLowerCase() === 'n' && !PANEL) { ev.preventDefault(); startEdit(null); }
    else if (ev.key === 'Escape' && S.edit) { S.edit = null; drawDetail(); }
    else if (ev.key === 'Escape' && PANEL && GLASS) api('panel', { do: 'hide' });
    else if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && ev.target.closest && ev.target.closest('#list')) {
      ev.preventDefault();
      var bs = $$('#list button'), k = bs.indexOf(ev.target) + (ev.key === 'ArrowDown' ? 1 : -1);
      if (k < 0) { $('#q').focus(); return; }
      if (bs[k]) { bs[k].focus(); if (!PANEL) select(bs[k].dataset.id); }
    }
  });
  // check now and then that it hasn't locked itself (after a quiet while)
  setInterval(function () { if (document.hidden || !S.status || !S.status.unlocked) return; api('status').then(function (st) { if (!st.unlocked) { S.status = st; gate(); } }).catch(function () {}); }, 20000);
  window.panelShown = function () { api('status').then(function (st) { if (!st.unlocked) gate(); else api('items').then(function (r) { take(r); if (!$('#shell').hidden) { S.open = null; render(); } }); }).catch(function () {}); };
  window.panelHidden = function () { S.q = ''; S.open = null; };

  // the desert, and Bastion
  paint($('#mini'), BastionArt.MINI);
  paint($('#lockball'), BastionArt.BALL);
  Desert.start($('#desert'), { night: night, small: PANEL, bastion: function () { return !$('#shell').hidden; } });
  if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () { paint($('#mini'), BastionArt.MINI); if (!$('#gate').hidden && S.status) paint($('#ball'), S.status.exists ? BastionArt.BALL : BastionArt.BIG); });

  api('status').then(function (st) {
    S.status = st;
    if (st.unlocked) return api('items').then(opened);
    return gate();
  }).catch(function (e) { $('#gate').hidden = false; $('#gateBody').innerHTML = '<p>' + esc(e.message) + '</p>'; });
})();
