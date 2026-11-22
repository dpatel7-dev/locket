/* mesa.js: a strip of desert along the bottom of locket's window.
 *
 * Flat-topped mesas striped yellow to red, saguaro cacti, sand. By day a
 * pixel sun; by night a crescent moon and stars, the rock gone dusky. Bastion
 * the armadillo potters about while locket is unlocked (and stops to sniff);
 * now and then a tumbleweed rolls through. The page's own background shows
 * through behind it all.
 *
 *   Desert.start(canvas, { night: () => bool, bastion: () => bool })
 */
(function (root) {
  'use strict';
  var PS = root.PixelScene;

  var ART = {
    BIG: [
      '...............................',
      '............kkkk.........k.....',
      '........kkkkabookkkk....kEk....',
      '......kkoobaaboobaabkk..kEEk...',
      '.....krroobaaboobaabyyk.kEEk...',
      '....krrroobaaboobaabyyykHHHkk..',
      '...krrrroobaaboobaabyyyyHHeHk..',
      '...krrrroobaaboobaabyyyyHHHHHkk',
      '..kTkkkkkkkkkkkkkkkkkkkkkHHHHHn',
      '.kTk.kHHk.kHHk..kHHk.kHHkkkkkkk',
      'kTk..kHHk.kHHk..kHHk.kHHk......',
      'tk....kk...kk....kk...kk.......',
    ],
    MINI: [
      '............k...',
      '...kkkkkkk.kEk..',
      '..kobabobykkEk..',
      '.krobabobyyHekk.',
      '.krobabobyyHHHk.',
      'kTkkkkkkkkkkHHHn',
      'tkkHHk.kHHkkkkkk',
      '...kk...kk......',
    ],
    BALL: [
      '.....kkkk..k.',
      '...kkrbobkkEk',
      '..krrbobaykk.',
      '.krrobobayyk.',
      'krrrobabayyyk',
      'krrrobabayyyk',
      'krrrobabayyyk',
      'krrrobabayyyk',
      '.krrobobayyk.',
      '..krrbobayk..',
      'tkkkkrbobkk..',
      '.....kkkk....',
    ],
    INK: { k: '#3a2a22', y: '#ffd23f', a: '#ffae1a', o: '#ff8a1f', b: '#c4541a', r: '#f2541b', H: '#e8b89a', E: '#d48f72', e: '#3a2a22', n: '#3a2a22', t: '#c9885a', T: '#e0a07c' },
  };
  ART.INK_NIGHT = Object.assign({}, ART.INK, { k: '#6b5446', e: '#1a1310', n: '#1a1310' });
  ART.WALK = ART.BIG.slice(0, 9).concat(['.kTk..kHHk.kHHk..kHHk.kHHkkkkkk', 'kTk...kHHk.kHHk..kHHk..kHHk....', 'tk.....kk...kk....kk....kk.....']);
  // the small Bastion, walking (two steps)
  ART.MINI2 = ART.MINI.slice(0, 6).concat(['tkkkHHk.kHHkkkkk', '....kk...kk.....']);
  root.BastionArt = ART;

  var DAY = { bands: ['#ffd23f', '#ffae1a', '#ff8a1f', '#f2541b', '#d9480f'], edge: '#b8471a', sand: ['#ecd7ad', '#e2c999', '#d9bd88'], cactus: ['#5b9a55', '#447d42'], rock: '#c9a77a', sun: '#ffd23f', weed: '#b08d57' };
  var NIGHT = { bands: ['#6b5a2c', '#6b4e22', '#6a4120', '#5e301c', '#4f2617'], edge: '#3a1f14', sand: ['#2b251d', '#262019', '#211c16'], cactus: ['#2c4a2c', '#213a22'], rock: '#3d3428', moon: '#f1ecd8', star: '#e8e4d6', weed: '#4a3d2a' };
  var WEED = [['.kkk.', 'k.k.k', 'kk.kk', 'k.k.k', '.kkk.'], ['.kkk.', 'kk.kk', 'k.k.k', 'kk.kk', '.kkk.']];

  function start(cv, opts) {
    opts = opts || {};
    var bastion = opts.bastion || function () { return true; };
    var small = !!opts.small;
    function build(o) {
      var W = o.W, H = o.H, rnd = o.rnd, P = o.night ? NIGHT : DAY;
      var ground = H - 7;
      var back = PS.canvas(W, H), g = back.getContext('2d');
      // mesas: far ones paler, near ones full colour
      function mesa(x0, w, h, alpha) {
        var top = ground - h, step = 2 + Math.floor(rnd() * 3);
        g.globalAlpha = alpha;
        for (var y = top; y < ground; y++) {
          var d = y - top;
          // a flat top, then sides that slope out in steps
          var spread = Math.min(Math.floor(d / step) * 2, 14) + (d > h - 4 ? 4 : 0);
          var left = x0 - spread, right = x0 + w + spread;
          var band = Math.min(P.bands.length - 1, Math.floor(d / Math.max(2, h / 5)));
          g.fillStyle = P.bands[band]; g.fillRect(left, y, right - left, 1);
          g.fillStyle = P.edge; g.fillRect(left, y, 1, 1); g.fillRect(right - 1, y, 1, 1);
        }
        g.fillStyle = P.edge; g.fillRect(x0, top, w, 1);
        g.globalAlpha = 1;
      }
      var x = -10 + Math.floor(rnd() * 30);
      while (x < W) { var w = 20 + Math.floor(rnd() * 40); mesa(x, w, 16 + Math.floor(rnd() * Math.min(18, ground - 20)), small ? 0.35 : 0.42); x += w + 50 + Math.floor(rnd() * 60); }
      x = 30 + Math.floor(rnd() * 60);
      while (x < W) { var w2 = 14 + Math.floor(rnd() * 26); mesa(x, w2, 9 + Math.floor(rnd() * 10), 1); x += w2 + 70 + Math.floor(rnd() * 90); }
      // sand
      for (var yy = ground; yy < H; yy++) for (var xx = 0; xx < W; xx++) { g.fillStyle = P.sand[(xx * 7 + yy * 13) % 23 === 0 ? 1 : (xx * 3 + yy) % 37 === 0 ? 2 : 0]; g.fillRect(xx, yy, 1, 1); }
      g.fillStyle = P.sand[2]; for (var r = 0; r < W / 9; r++) g.fillRect(Math.floor(rnd() * W), ground + 1 + Math.floor(rnd() * 5), 2, 1);
      // rocks
      for (var k = 0; k < W / 70; k++) { var rx = Math.floor(rnd() * W); g.fillStyle = P.rock; g.fillRect(rx, ground - 1, 4, 2); g.fillRect(rx + 1, ground - 2, 2, 1); }
      // saguaros
      var cacti = Math.max(2, Math.floor(W / 120));
      for (var c = 0; c < cacti; c++) {
        var cx = Math.floor((c + 0.3 + rnd() * 0.4) * W / cacti), ch = 9 + Math.floor(rnd() * 8);
        g.fillStyle = P.cactus[0]; g.fillRect(cx, ground - ch, 3, ch);
        g.fillStyle = P.cactus[1]; g.fillRect(cx + 2, ground - ch, 1, ch);
        var ay = ground - Math.floor(ch * 0.55);
        g.fillStyle = P.cactus[0]; g.fillRect(cx - 3, ay, 3, 2); g.fillRect(cx - 3, ay - 4, 2, 4);
        if (rnd() < 0.7) { var by = ground - Math.floor(ch * 0.4); g.fillRect(cx + 3, by, 3, 2); g.fillRect(cx + 4, by - 5, 2, 5); g.fillStyle = P.cactus[1]; g.fillRect(cx + 5, by - 5, 1, 5); }
      }
      var stars = [];
      if (o.night) for (var s = 0; s < W / 10; s++) stars.push({ x: Math.floor(rnd() * W), y: Math.floor(rnd() * (ground - 24)), ph: rnd() * 6 });
      return { P: P, back: back, ground: ground, stars: stars, sunX: Math.floor(W * (0.12 + rnd() * 0.2)), d: { x: W * 0.62, dir: -1, t: 0, sniff: 0 }, weed: { x: -10, wait: 8 + rnd() * 20 }, rnd: rnd };
    }
    function draw(g, S, t, dt) {
      var P = S.P;
      if (S.night) {
        S.stars.forEach(function (s) { g.globalAlpha = 0.3 + 0.55 * Math.max(0, Math.sin(t * 1.2 + s.ph)); g.fillStyle = P.star; g.fillRect(s.x, s.y, 1, 1); });
        g.globalAlpha = 1;
        // a crescent moon
        g.fillStyle = P.moon; var mx = S.sunX, my = 6;
        for (var y = -4; y <= 4; y++) for (var x = -4; x <= 4; x++) if (x * x + y * y <= 18 && (x + 2) * (x + 2) + (y - 1) * (y - 1) > 13) g.fillRect(mx + x, my + y, 1, 1);
      } else {
        g.fillStyle = P.sun; var sx = S.sunX, sy = 8;
        for (var y2 = -5; y2 <= 5; y2++) for (var x2 = -5; x2 <= 5; x2++) if (x2 * x2 + y2 * y2 <= 22) g.fillRect(sx + x2, sy + y2, 1, 1);
      }
      g.drawImage(S.back, 0, 0);
      // a tumbleweed, now and then
      var w = S.weed;
      if (w.wait > 0) w.wait -= dt;
      else {
        w.x += 26 * dt;
        var hop = Math.abs(Math.sin(t * 5)) * 3;
        PS.sprite(g, WEED[Math.floor(t * 6) % 2], w.x, S.ground - 5 - hop, { k: P.weed }, false);
        if (w.x > S.W + 10) { w.x = -10; w.wait = 25 + S.rnd() * 40; }
      }
      // Bastion
      if (!bastion()) return;
      var D = S.d, art = small ? [ART.MINI, ART.MINI2] : [ART.BIG, ART.WALK], dw = art[0][0].length;
      if (D.sniff > 0) D.sniff -= dt;
      else {
        D.x += D.dir * (small ? 5 : 7) * dt;
        D.t += dt;
        if (D.x < 6) { D.x = 6; D.dir = 1; }
        if (D.x > S.W - dw - 6) { D.x = S.W - dw - 6; D.dir = -1; }
        if (S.rnd() < dt / 5) D.sniff = 1 + S.rnd() * 2;
        if (S.rnd() < dt / 14) D.dir = -D.dir;
      }
      // standing still to sniff, or walking (two steps)
      var frame = D.sniff > 0 ? art[0] : art[Math.floor(D.t * 4) % 2];
      PS.sprite(g, frame, D.x, S.ground - frame.length + 1, S.night ? ART.INK_NIGHT : ART.INK, D.dir < 0);
    }
    return PS.start(cv, { night: opts.night, build: build, draw: draw, fps: 20, px: function () { return 3; } });
  }

  root.Desert = { start: start };
})(window);
