/* strength.js: how hard a password would be to guess. Used by the page (as
 * you type) and by locket itself (the check-up). Roughly: how many guesses a
 * computer would need, from the kinds of characters used and the length,
 * with big discounts for the things guessers try first (common passwords,
 * words with a number on the end, keyboard runs, repeats, years).
 *
 *   Strength.score('hunter2') → { score: 0..4, label, bits, tip }
 */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.Strength = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // the passwords tried first (the most common ones in leaks, and a few more)
  var COMMON = ('123456 password 123456789 12345678 12345 qwerty 1234567 111111 1234567890 123123 abc123 1234 password1 iloveyou 1q2w3e4r 000000 qwerty123 zaq12wsx dragon sunshine princess letmein 654321 monkey 27653 1qaz2wsx 123321 qwertyuiop superman asdfghjkl football baseball welcome admin login master hello freedom whatever trustno1 shadow ashley michael jordan jennifer hunter killer soccer batman charlie donald password123 passw0rd p@ssw0rd starwars computer cheese pokemon minecraft roblox fortnite liverpool chelsea arsenal summer winter spring autumn love lovely secret google samsung apple iphone abcdef abcd1234 aa123456 666666 888888 121212 112233 987654321 7777777 159753 asdf asdfgh zxcvbnm qazwsx test test123 guest changeme default access flower hottie loveme mustang maggie buster tigger jessica pepper daniel andrew joshua matthew thomas robert harley hockey ranger' +
    ' school student teacher family friends forever butterfly purple orange banana chocolate cookie').split(' ');
  var ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', '1234567890', 'abcdefghijklmnopqrstuvwxyz'];
  var LEET = { '@': 'a', '4': 'a', '3': 'e', '1': 'i', '!': 'i', '0': 'o', '$': 's', '5': 's', '7': 't' };

  function pool(p) {
    var n = 0;
    if (/[a-z]/.test(p)) n += 26;
    if (/[A-Z]/.test(p)) n += 26;
    if (/[0-9]/.test(p)) n += 10;
    if (/[^a-zA-Z0-9]/.test(p)) n += 33;
    return n || 1;
  }
  function runs(p) {
    // keyboard rows and alphabet runs, forwards or backwards, 4 or longer
    var low = p.toLowerCase(), hits = 0;
    ROWS.forEach(function (row) {
      var rev = row.split('').reverse().join('');
      for (var len = Math.min(low.length, 10); len >= 4; len--) {
        for (var i = 0; i + len <= low.length; i++) {
          var s = low.slice(i, i + len);
          if (row.indexOf(s) >= 0 || rev.indexOf(s) >= 0) { hits = Math.max(hits, len); }
        }
      }
    });
    return hits;
  }

  function score(p) {
    p = String(p || '');
    if (!p) return { score: 0, label: '', bits: 0, tip: '' };
    var low = p.toLowerCase();
    var plain = low.replace(/[@4310!$57]/g, function (c) { return LEET[c] || c; });
    var bits = p.length * Math.log2(pool(p));
    var tip = '';
    var core = plain.replace(/[^a-z]/g, '');
    if (COMMON.indexOf(low) >= 0 || COMMON.indexOf(plain) >= 0) { bits = Math.min(bits, 8); tip = "It's one of the most common passwords."; }
    else if (core.length >= 3 && COMMON.indexOf(core) >= 0 && core.length >= plain.length - 4) { bits = Math.min(bits, 16); tip = 'A common word with a few numbers or symbols is guessed quickly.'; }
    var run = runs(p);
    if (run >= 4) { bits -= run * Math.log2(pool(p)) * 0.8; if (!tip) tip = 'Keyboard runs like "qwerty" or "1234" are tried early.'; }
    var rep = /(.)\1{2,}/.exec(p);
    if (rep) { bits -= (rep[0].length - 1) * Math.log2(pool(p)) * 0.9; if (!tip) tip = 'Repeated characters don\'t add much.'; }
    if (/(19|20)\d\d/.test(p) && p.length <= 12) { bits -= 6; if (!tip) tip = 'Years (like a birthday) are easy to guess.'; }
    if (/^[A-Z]?[a-z]+[0-9!]{1,4}$/.test(p)) { bits = Math.min(bits, 28); if (!tip) tip = 'A word with a number on the end is the first thing guessers try.'; }
    bits = Math.max(0, Math.round(bits));
    var s = bits < 28 ? 0 : bits < 40 ? 1 : bits < 60 ? 2 : bits < 80 ? 3 : 4;
    if (p.length < 8) s = Math.min(s, 1);
    if (!tip && s < 3) tip = p.length < 12 ? 'Longer is stronger: aim for at least 12 characters.' : 'Mix in numbers and symbols, or use more words.';
    return { score: s, label: ['Very weak', 'Weak', 'Okay', 'Strong', 'Very strong'][s], bits: bits, tip: s >= 3 ? '' : tip };
  }

  return { score: score, COMMON: COMMON };
});
