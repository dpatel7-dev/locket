'use strict';
// Which logins belong to which website. Like Chrome's password manager: a
// login saved for accounts.google.com is offered on mail.google.com too (same
// site), but never on google.com.evil.example (a different site).

// two-part endings, where the site is the last three parts (bbc.co.uk)
const TWO = new Set(('co.uk org.uk ac.uk gov.uk me.uk ltd.uk plc.uk net.uk sch.uk nhs.uk com.au net.au org.au edu.au gov.au co.nz org.nz govt.nz ac.nz ' +
  'co.jp ne.jp or.jp ac.jp go.jp co.in net.in org.in ac.in gov.in co.za org.za gov.za ac.za com.br net.br org.br gov.br com.mx org.mx gob.mx ' +
  'com.ar com.co com.pe com.tr com.cn net.cn org.cn gov.cn edu.cn com.hk com.sg edu.sg gov.sg com.tw com.my co.id or.id co.kr or.kr co.il ' +
  'com.pl com.ua co.th ac.th com.ph com.vn com.eg com.sa com.pk edu.pk co.ke github.io gitlab.io pages.dev vercel.app netlify.app herokuapp.com ' +
  'pythonanywhere.com web.app firebaseapp.com blogspot.com glitch.me repl.co').split(' '));

function hostOf(u) {
  try { return new URL(/^[a-z][a-z0-9+.-]*:/i.test(u) ? u : `https://${u}`).hostname.toLowerCase().replace(/\.$/, ''); } catch { return ''; }
}

/** The part of a host that names the website: mail.google.com → google.com, bbc.co.uk → bbc.co.uk */
function site(host) {
  host = String(host || '').toLowerCase().replace(/^www\./, '');
  if (!host || /^[\d.]+$/.test(host) || host.includes(':') || !host.includes('.')) return host; // an address, or localhost
  const parts = host.split('.');
  const last2 = parts.slice(-2).join('.');
  return parts.slice(TWO.has(last2) ? -3 : -2).join('.');
}

/** Does a login saved for `savedUrl` belong on a page at `host`? */
function sameSite(savedUrl, host) {
  const a = hostOf(savedUrl);
  return !!a && !!host && site(a) === site(host);
}

/** A friendly name for a new login: accounts.github.com → GitHub-ish "github.com" */
function nameFor(host) {
  return site(host) || host;
}

module.exports = { hostOf, site, sameSite, nameFor };
