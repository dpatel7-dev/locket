'use strict';
// Bringing passwords in from other places: the files Chrome, Safari,
// Firefox, Edge, Bitwarden, 1Password and LastPass export. They all export a
// table (CSV) with slightly different column names; Bitwarden can also export
// JSON. locket reads whichever it gets.

/** A CSV file → rows of cells (handles quotes, commas and line breaks inside quotes). */
function csv(text) {
  text = String(text).replace(/^﻿/, '');
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x !== '')) rows.push(row);
  return rows;
}

// which column means what, in each app's export
const COLS = {
  name: ['name', 'title', 'login_name'],
  url: ['url', 'login_uri', 'website', 'web site', 'origin', 'uri', 'hostname'],
  user: ['username', 'login_username', 'user', 'login', 'email', 'user name'],
  pass: ['password', 'login_password', 'pass'],
  totp: ['totp', 'login_totp', 'otpauth', 'otp', 'one-time password'],
  notes: ['notes', 'note', 'extra', 'comments'],
  type: ['type'],
  fav: ['favorite', 'favourite', 'fav'],
};

function fromRows(rows) {
  if (!rows.length) return { items: [], from: '' };
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const at = {};
  for (const [k, names] of Object.entries(COLS)) at[k] = head.findIndex((h) => names.includes(h));
  if (at.pass < 0 && at.notes < 0) throw new Error("That file doesn't have a password column. Export passwords as CSV (or Bitwarden JSON) and try again.");
  const from = head.includes('login_password') ? 'Bitwarden' : head.includes('httprealm') ? 'Firefox' : head.includes('otpauth') && head.includes('title') ? (head.includes('archived') ? '1Password' : 'Safari') : head.includes('grouping') ? 'LastPass' : head.join(',') === 'name,url,username,password,note' || head.join(',') === 'name,url,username,password' ? 'Chrome' : 'a CSV file';
  const get = (r, k) => (at[k] >= 0 ? String(r[at[k]] || '') : '');
  const items = rows.slice(1).map((r) => {
    const type = /note/i.test(get(r, 'type')) || (!get(r, 'pass') && !get(r, 'user') && get(r, 'notes')) ? 'note' : 'login';
    return { type, name: get(r, 'name'), url: get(r, 'url'), user: get(r, 'user'), pass: get(r, 'pass'), totp: get(r, 'totp'), notes: get(r, 'notes'), fav: /^(1|true|yes)$/i.test(get(r, 'fav')) };
  }).filter((i) => i.pass || i.notes || i.user);
  return { items, from };
}

function fromBitwardenJson(j) {
  if (j.encrypted) throw new Error('That Bitwarden export is encrypted. Export again and pick ".json" (not "encrypted"), or ".csv".');
  const items = (j.items || []).map((x) => ({
    type: x.type === 2 ? 'note' : 'login', name: x.name || '', notes: x.notes || '', fav: !!x.favorite,
    url: x.login && x.login.uris && x.login.uris[0] ? x.login.uris[0].uri || '' : '',
    user: (x.login && x.login.username) || '', pass: (x.login && x.login.password) || '', totp: (x.login && x.login.totp) || '',
  })).filter((i) => i.type === 'note' ? i.notes || i.name : i.pass || i.user);
  return { items, from: 'Bitwarden' };
}

/** Any of those files → { items, from } */
function parse(text) {
  const t = String(text || '').trim();
  if (!t) throw new Error('That file is empty.');
  if (t[0] === '{') {
    let j;
    try { j = JSON.parse(t); } catch { throw new Error("That file isn't one locket can read."); }
    return fromBitwardenJson(j);
  }
  return fromRows(csv(t));
}

/** A table to take your passwords somewhere else (most password managers read this). */
function toCsv(items) {
  const q = (s) => (/[",\n\r]/.test(String(s)) ? `"${String(s).replace(/"/g, '""')}"` : String(s));
  const rows = [['type', 'name', 'url', 'username', 'password', 'totp', 'notes', 'favorite']];
  for (const i of items.filter((x) => !x.deleted)) rows.push([i.type, i.name, i.url, i.user, i.pass, i.totp, i.notes, i.fav ? '1' : '']);
  return rows.map((r) => r.map(q).join(',')).join('\n') + '\n';
}

module.exports = { csv, parse, toCsv };
