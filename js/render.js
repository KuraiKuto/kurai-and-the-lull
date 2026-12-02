/* Kurai and the Lull — drawing.
   Order of one frame:
     1. the foundry, fully lit:
          the ground (floor, soot, swarf, gate, walls) — painted once into big squares and kept, see "the ground"
          shadows thrown by Kurai's light, then the things standing on the floor, the bells, the Lull, Kurai
     2. darkness: a black sheet with holes cut where there is light
          (flashlight cone, Kurai's glow, moonlight under the roof lanterns, bell glints, the gate)
     3. what Kurai hears, drawn over the dark (sound rings, marks pointing to bells, hiding places and the Lull)
     4. the display (battery, bells, noise, what the Lull is doing)
   Each thing first asks art.js for a real drawing; the plain shapes are the placeholders. */
(function () {
  'use strict';
  var L = window.LULL = window.LULL || {};
  var C = L.CFG, T = L.T, Art = L.Art, lv = L.Level;

  var cv, ctx, dark, dctx;
  var cw = 1, ch = 1, dpr = 1, S = 40, DS = 0.5;
  var cam = { x: 0, y: 0, set: false };
  var safe = { t: 0, l: 0, r: 0, b: 0 };
  var opts = { fullLight: false, showLull: false, overview: false };
  var glowR = 0, ghost = 0, flipK = false, frameNo = 0;

  var COL = {
    navy: '#1c2b55', navyLight: '#26397a', navyDeep: '#111a38', teal: '#2fe0c8',
    lull: '#cfc9de', lullEdge: '#8d87a3', lullRim: '#f3effa', hollow: '#07060c',
    brass: '#f5d76e', danger: '#ff6b5e', amber: '#ffcf8a', text: '#dfe6f5', dim: '#8792ad',
    hide: '#7deccf', trail: '#ff9d6c'
  };

  function hash(x, y) {
    var h = (x * 374761393 + y * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function init(canvas) {
    cv = canvas; ctx = cv.getContext('2d');
    dark = document.createElement('canvas'); dctx = dark.getContext('2d');
    resize();
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    cw = Math.max(1, window.innerWidth); ch = Math.max(1, window.innerHeight);
    cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr);
    dark.width = Math.ceil(cw * DS); dark.height = Math.ceil(ch * DS);
    S = Math.min(cw, ch) / C.viewTiles;
    if (Math.max(cw, ch) / S > C.maxViewLong) S = Math.max(cw, ch) / C.maxViewLong;
    var tilePixels = Math.min(256, Math.ceil(S * dpr / 64) * 64);
    if (TP !== tilePixels) {
      TP = tilePixels;
      scratch = null; wallTiles = {}; squaresArt = -1;
    }
    // room kept clear for notches and rounded corners
    var probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;padding:var(--sat) var(--sar) var(--sab) var(--sal)';
    document.body.appendChild(probe);
    var ps = getComputedStyle(probe);
    safe.t = parseFloat(ps.paddingTop) || 0; safe.r = parseFloat(ps.paddingRight) || 0;
    safe.b = parseFloat(ps.paddingBottom) || 0; safe.l = parseFloat(ps.paddingLeft) || 0;
    document.body.removeChild(probe);
  }

  function isWall(tx, ty) { return lv.tileAt(tx, ty) === T.WALL; }

  // ------------------------------------------------------------------ the ground: floor, soot, swarf, gate, walls
  // None of it moves, so it is painted once into squares of CH × CH tiles and those are kept.
  // Painting at the size of the art (TP pixels a tile) also means the floor drawings meet without seams.

  function drawFloor(tx, ty) {
    var h = hash(tx, ty);
    if (Art.draw(ctx, 'floor', Math.floor(h * 4), false, tx + 0.5, ty + 0.5, 1, 1)) return;
    ctx.fillStyle = h < 0.33 ? '#2c3549' : (h < 0.66 ? '#283145' : '#30394f');
    ctx.fillRect(tx, ty, 1.01, 1.01);
    ctx.strokeStyle = '#1b2231'; ctx.lineWidth = 0.035;
    ctx.strokeRect(tx + 0.02, ty + 0.02, 0.96, 0.96);
    if (h > 0.82) { // a stain
      ctx.fillStyle = 'rgba(10,13,20,0.4)';
      ctx.beginPath(); ctx.ellipse(tx + 0.3 + h * 0.3, ty + 0.55, 0.22, 0.13, h * 6, 0, 6.3); ctx.fill();
    }
  }

  // A wall is tall: from above only its lip shows, on the sides that face a room. The rest is black.
  // mask: which neighbours are not wall — N 1, E 2, S 4, W 8, NE 16, SE 32, SW 64, NW 128.
  var TP = 128, wallTiles = {}, scratch = null;
  function wallMask(tx, ty) {
    return (isWall(tx, ty - 1) ? 0 : 1) | (isWall(tx + 1, ty) ? 0 : 2) | (isWall(tx, ty + 1) ? 0 : 4) | (isWall(tx - 1, ty) ? 0 : 8) |
      (isWall(tx + 1, ty - 1) ? 0 : 16) | (isWall(tx + 1, ty + 1) ? 0 : 32) | (isWall(tx - 1, ty + 1) ? 0 : 64) | (isWall(tx - 1, ty - 1) ? 0 : 128);
  }
  function wallTile(mask) {
    if (wallTiles[mask]) return wallTiles[mask];
    var s = Art.get('wall'), c = document.createElement('canvas');
    c.width = c.height = TP;
    var g = c.getContext('2d'), D = TP * 0.62;
    if (!scratch) { scratch = document.createElement('canvas'); scratch.width = scratch.height = TP; }
    var sg = scratch.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, TP, TP);
    function stops(gr) { gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.3, 'rgba(0,0,0,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,1)'); return gr; }
    // the bricks, darkening away from one edge or corner; the tile keeps the lightest of all its passes
    function pass(gr) {
      sg.globalCompositeOperation = 'source-over';
      sg.drawImage(s.img, 0, 0, s.fw, s.fh, 0, 0, TP, TP);
      sg.fillStyle = stops(gr); sg.fillRect(0, 0, TP, TP);
      g.globalCompositeOperation = 'lighten'; g.drawImage(scratch, 0, 0);
    }
    if (mask & 1) pass(sg.createLinearGradient(0, 0, 0, D));
    if (mask & 2) pass(sg.createLinearGradient(TP, 0, TP - D, 0));
    if (mask & 4) pass(sg.createLinearGradient(0, TP, 0, TP - D));
    if (mask & 8) pass(sg.createLinearGradient(0, 0, D, 0));
    if ((mask & 16) && !(mask & 3)) pass(sg.createRadialGradient(TP, 0, 0, TP, 0, D));
    if ((mask & 32) && !(mask & 6)) pass(sg.createRadialGradient(TP, TP, 0, TP, TP, D));
    if ((mask & 64) && !(mask & 12)) pass(sg.createRadialGradient(0, TP, 0, 0, TP, D));
    if ((mask & 128) && !(mask & 9)) pass(sg.createRadialGradient(0, 0, 0, 0, 0, D));
    // the worn edge of the top course catches the light
    g.globalCompositeOperation = 'lighter';
    function lip(x0, y0, x1, y1, rx, ry, rw, rh) {
      var gr = g.createLinearGradient(x0, y0, x1, y1);
      gr.addColorStop(0, 'rgba(255,240,214,0.2)'); gr.addColorStop(1, 'rgba(255,240,214,0)');
      g.fillStyle = gr; g.fillRect(rx, ry, rw, rh);
    }
    var e = TP * 9 / 128;
    if (mask & 1) lip(0, 0, 0, e, 0, 0, TP, e);
    if (mask & 2) lip(TP, 0, TP - e, 0, TP - e, 0, e, TP);
    if (mask & 4) lip(0, TP, 0, TP - e, 0, TP - e, TP, e);
    if (mask & 8) lip(0, 0, e, 0, 0, 0, e, TP);
    g.globalCompositeOperation = 'source-over';
    return (wallTiles[mask] = c);
  }

  function drawWall(tx, ty) {
    var mask = wallMask(tx, ty);
    if (!mask) return; // deep inside the wall: nothing to see
    if (Art.has('wall')) {
      ctx.drawImage(wallTile(mask), tx, ty, 1, 1);
      return;
    }
    ctx.fillStyle = '#0b0e17';
    ctx.fillRect(tx, ty, 1.01, 1.01);
    // a lit lip on every side that faces a room
    ctx.fillStyle = '#566583';
    var e = 0.16;
    if (mask & 1) ctx.fillRect(tx, ty, 1.01, e);
    if (mask & 4) ctx.fillRect(tx, ty + 1 - e, 1.01, e + 0.01);
    if (mask & 8) ctx.fillRect(tx, ty, e, 1.01);
    if (mask & 2) ctx.fillRect(tx + 1 - e, ty, e + 0.01, 1.01);
    ctx.strokeStyle = '#1a2233'; ctx.lineWidth = 0.03;
    ctx.beginPath(); ctx.moveTo(tx, ty + 0.5); ctx.lineTo(tx + 1, ty + 0.5); ctx.moveTo(tx + 0.5, ty); ctx.lineTo(tx + 0.5, ty + 1); ctx.stroke();
  }

  // Where floor meets wall the floor is darker: it gives the wall its height.
  function shade(x0, y0, x1, y1, rx, ry, rw, rh, a) {
    var gr = ctx.createLinearGradient(x0, y0, x1, y1);
    gr.addColorStop(0, 'rgba(0,0,0,' + a + ')'); gr.addColorStop(0.45, 'rgba(0,0,0,' + (a * 0.35).toFixed(3) + ')'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gr; ctx.fillRect(rx, ry, rw, rh);
  }
  function corner(x, y, rx, ry, d, a) {
    var gr = ctx.createRadialGradient(x, y, 0, x, y, d);
    gr.addColorStop(0, 'rgba(0,0,0,' + a + ')'); gr.addColorStop(0.45, 'rgba(0,0,0,' + (a * 0.35).toFixed(3) + ')'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gr; ctx.fillRect(rx, ry, d, d);
  }
  function drawWallShade(tx, ty) {
    var d = 0.5, a = 0.7;
    var n = isWall(tx, ty - 1), e = isWall(tx + 1, ty), s = isWall(tx, ty + 1), w = isWall(tx - 1, ty);
    if (n) shade(0, ty, 0, ty + d, tx, ty, 1, d, a);
    if (s) shade(0, ty + 1, 0, ty + 1 - d, tx, ty + 1 - d, 1, d, a);
    if (w) shade(tx, 0, tx + d, 0, tx, ty, d, 1, a);
    if (e) shade(tx + 1, 0, tx + 1 - d, 0, tx + 1 - d, ty, d, 1, a);
    if (!n && !e && isWall(tx + 1, ty - 1)) corner(tx + 1, ty, tx + 1 - d, ty, d, a);
    if (!s && !e && isWall(tx + 1, ty + 1)) corner(tx + 1, ty + 1, tx + 1 - d, ty + 1 - d, d, a);
    if (!s && !w && isWall(tx - 1, ty + 1)) corner(tx, ty + 1, tx, ty + 1 - d, d, a);
    if (!n && !w && isWall(tx - 1, ty - 1)) corner(tx, ty, tx, ty, d, a);
  }

  function blot(x, y, r, col, a) {
    var gr = ctx.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(' + col + ',' + a + ')'); gr.addColorStop(0.55, 'rgba(' + col + ',' + (a * 0.55).toFixed(3) + ')'); gr.addColorStop(1, 'rgba(' + col + ',0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.3); ctx.fill();
  }

  // What years of work left on the floor: soot and an iron hearth plate before each furnace, scorched stone round each pit.
  function drawWear(t, tx, ty) {
    var h = hash(tx + 13, ty + 3), i;
    if (t === T.FURNACE) {
      blot(tx + 0.5, ty + 1.25, 1.15, '7,5,4', 0.5);
      blot(tx + 0.5, ty - 0.25, 0.95, '7,5,4', 0.4);
      if (lv.tileAt(tx, ty + 1) === T.FLOOR) {
        var px = tx + 0.12, py = ty + 1.0, pw = 0.76, ph = 0.24;
        var gr = ctx.createLinearGradient(0, py, 0, py + ph);
        gr.addColorStop(0, '#15161a'); gr.addColorStop(0.5, '#34373f'); gr.addColorStop(1, '#202227');
        ctx.fillStyle = gr; ctx.fillRect(px, py, pw, ph);
        ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.lineWidth = 0.02; ctx.strokeRect(px, py, pw, ph);
        ctx.fillStyle = 'rgba(170,178,196,0.3)'; ctx.fillRect(px + 0.02, py + ph - 0.045, pw - 0.04, 0.02);
        ctx.fillStyle = '#0c0d10';
        ctx.beginPath(); ctx.arc(px + 0.07, py + ph * 0.55, 0.022, 0, 6.3); ctx.arc(px + pw - 0.07, py + ph * 0.55, 0.022, 0, 6.3); ctx.fill();
        // cold ash raked out and never swept
        for (i = 0; i < 5; i++) {
          var a = hash(tx * 3 + i, ty * 5 + i * 7), b = hash(tx * 7 + i * 3, ty + i * 11);
          blot(tx + 0.15 + a * 0.7, py + ph + 0.06 + b * 0.3, 0.07 + b * 0.09, '168,160,152', 0.13 + a * 0.1);
        }
      }
    } else if (t === T.PIT) {
      blot(tx + 0.5, ty + 0.5, 1.25, '9,6,4', 0.5);
      for (i = 0; i < 3; i++) blot(tx + 0.5 + Math.cos(h * 6.3 + i * 2.1) * 0.85, ty + 0.5 + Math.sin(h * 6.3 + i * 2.1) * 0.85, 0.3, '6,4,3', 0.35);
    }
  }

  // Every thing that stands on the floor is darker where it touches it.
  function drawFoot(t, tx, ty) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.8)'; ctx.shadowBlur = shadowPx * 0.13; ctx.fillStyle = '#000';
    if (t === T.HIDE) { ctx.beginPath(); ctx.arc(tx + 0.5, ty + 0.5, 0.5, 0, 6.3); ctx.fill(); }
    else if (t === T.PIT) { ctx.shadowBlur = shadowPx * 0.07; ctx.fillRect(tx + 0.1, ty + 0.1, 0.8, 0.8); }
    else ctx.fillRect(tx + 0.08, ty + 0.08, 0.84, 0.84);
    ctx.restore();
  }
  var shadowPx = TP;

  function drawSwarf(tx, ty) {
    var h = hash(tx + 31, ty + 7), i;
    if (Art.has('swarf')) {
      // the same three drawings, smaller, turned and overlapping: a spill of shavings, not one stamp per tile
      for (i = 0; i < 3; i++) {
        var a = hash(tx * 5 + i * 17 + 3, ty * 7 + i * 29 + 1), b = hash(tx * 11 + i * 7, ty * 3 + i * 13 + 5), c = hash(tx + i * 31, ty * 17 + i);
        var sc = 0.6 + 0.18 * b;
        Art.draw(ctx, 'swarf', (Math.floor(h * 3) + i) % 3, false, tx + 0.5 + (a - 0.5) * 0.42, ty + 0.5 + (c - 0.5) * 0.42, sc, sc,
          Math.floor(c * 4) * Math.PI / 2 + (a - 0.5) * 0.6 + 0.001, b > 0.5);
      }
      return;
    }
    for (i = 0; i < 11; i++) {
      var p = hash(tx * 7 + i, ty * 13 + i * 3), q = hash(tx * 3 + i * 5, ty * 11 + i);
      ctx.save();
      ctx.translate(tx + 0.1 + p * 0.8, ty + 0.1 + q * 0.8); ctx.rotate(p * 6.28);
      ctx.fillStyle = i % 3 === 0 ? '#e0a763' : (i % 3 === 1 ? '#b87333' : '#8f5626');
      ctx.fillRect(-0.07, -0.018, 0.14, 0.036);
      ctx.restore();
    }
  }

  function drawGate() {
    var g = lv.gate;
    if (Art.draw(ctx, 'gate', 0, false, g.x, g.y, 2, 1)) return;
    var x = g.x - 1, y = g.y - 0.5;
    ctx.fillStyle = '#263046'; ctx.fillRect(x, y, 2, 1);
    var gr = ctx.createLinearGradient(0, y + 1, 0, y);
    gr.addColorStop(0, 'rgba(170,215,255,0.75)'); gr.addColorStop(1, 'rgba(170,215,255,0)');
    ctx.fillStyle = gr; ctx.fillRect(x, y, 2, 1);
    ctx.fillStyle = '#0c0f18';
    for (var i = 0; i < 7; i++) ctx.fillRect(x + 0.1 + i * 0.3, y + 0.62, 0.07, 0.38);
    ctx.fillRect(x, y + 0.6, 2, 0.07);
  }

  function standing(t) { return t === T.CRATE || t === T.PIT || t === T.FURNACE || t === T.BENCH || t === T.HIDE; }

  // Paint the ground for tiles x0..x1, y0..y1 into the current canvas. Things that spill over the edge of
  // their own tile (soot, shadows, swarf) are also painted from the tiles just outside.
  function paintGround(x0, y0, x1, y1) {
    var tx, ty, t;
    for (ty = y0; ty <= y1; ty++) for (tx = x0; tx <= x1; tx++) if (!isWall(tx, ty)) drawFloor(tx, ty);
    for (ty = y0 - 2; ty <= y1 + 2; ty++) for (tx = x0 - 2; tx <= x1 + 2; tx++) {
      t = lv.tileAt(tx, ty);
      if (t === T.FURNACE || t === T.PIT) drawWear(t, tx, ty);
    }
    for (ty = y0; ty <= y1; ty++) for (tx = x0; tx <= x1; tx++) if (!isWall(tx, ty)) drawWallShade(tx, ty);
    for (ty = y0 - 1; ty <= y1 + 1; ty++) for (tx = x0 - 1; tx <= x1 + 1; tx++) {
      t = lv.tileAt(tx, ty);
      if (standing(t)) drawFoot(t, tx, ty);
    }
    for (ty = y0 - 1; ty <= y1 + 1; ty++) for (tx = x0 - 1; tx <= x1 + 1; tx++) if (lv.tileAt(tx, ty) === T.SWARF) drawSwarf(tx, ty);
    drawGate();
    for (ty = y0; ty <= y1; ty++) for (tx = x0; tx <= x1; tx++) if (isWall(tx, ty)) drawWall(tx, ty);
  }

  var CH = 4, KEEP = 16, squares = {}, squareCount = 0, squaresArt = -1;
  function square(cx, cy) {
    var key = cx + ',' + cy, sq = squares[key];
    if (sq) { sq.used = frameNo; return sq.el; }
    var x0 = cx * CH, y0 = cy * CH, tx, ty, any = false;
    for (ty = y0 - 1; ty <= y0 + CH && !any; ty++) for (tx = x0 - 1; tx <= x0 + CH; tx++) if (!isWall(tx, ty)) { any = true; break; }
    var el = null;
    if (any) {
      el = document.createElement('canvas'); el.width = el.height = CH * TP;
      var keep = ctx;
      ctx = el.getContext('2d'); ctx.setTransform(TP, 0, 0, TP, -x0 * TP, -y0 * TP);
      shadowPx = TP;
      paintGround(x0, y0, x0 + CH - 1, y0 + CH - 1);
      ctx = keep;
    }
    squares[key] = { el: el, used: frameNo }; squareCount++;
    if (squareCount > KEEP) { // forget the square seen longest ago
      var oldest = null, k;
      for (k in squares) if (k !== key && (!oldest || squares[k].used < squares[oldest].used)) oldest = k;
      if (squares[oldest].el) squares[oldest].el.width = 0;
      delete squares[oldest]; squareCount--;
    }
    return el;
  }

  function drawGround(ox, oy) {
    if (squaresArt !== Art.version()) { // a drawing has just arrived: paint again with it
      for (var k in squares) if (squares[k].el) squares[k].el.width = 0;
      squares = {}; squareCount = 0; wallTiles = {}; squaresArt = Art.version();
    }
    // whole device pixels, so that two squares never leave a hairline between them
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    var side = S * CH, cx, cy, el;
    var cx0 = Math.floor(-ox / side), cx1 = Math.floor((cw - ox) / side), cy0 = Math.floor(-oy / side), cy1 = Math.floor((ch - oy) / side);
    for (cy = cy0; cy <= cy1; cy++) for (cx = cx0; cx <= cx1; cx++) {
      el = square(cx, cy);
      if (!el) continue;
      var px0 = Math.round(dpr * (ox + cx * side)), px1 = Math.round(dpr * (ox + (cx + 1) * side));
      var py0 = Math.round(dpr * (oy + cy * side)), py1 = Math.round(dpr * (oy + (cy + 1) * side));
      ctx.drawImage(el, px0, py0, px1 - px0, py1 - py0);
    }
  }

  // ------------------------------------------------------------------ things standing on the floor

  // A shadow thrown away from the light at (lx, ly) by a thing whose outline on the floor is pts [x, y, x, y…].
  function quad(ax, ay, bx, by, qx, qy, dx, dy) { // always wound the same way round, so overlapping pieces fill as one shape
    var area = ax * by - bx * ay + bx * qy - qx * by + qx * dy - dx * qy + dx * ay - ax * dy;
    ctx.moveTo(ax, ay);
    if (area >= 0) { ctx.lineTo(bx, by); ctx.lineTo(qx, qy); ctx.lineTo(dx, dy); }
    else { ctx.lineTo(dx, dy); ctx.lineTo(qx, qy); ctx.lineTo(bx, by); }
    ctx.closePath();
  }
  var far = [];
  function castShadow(pts, mx, my, r, lx, ly, len, alpha) {
    var n = pts.length / 2, i, j;
    for (i = 0; i < n; i++) {
      var dx = pts[i * 2] - lx, dy = pts[i * 2 + 1] - ly, d = Math.sqrt(dx * dx + dy * dy) || 1;
      far[i * 2] = pts[i * 2] + dx / d * len; far[i * 2 + 1] = pts[i * 2 + 1] + dy / d * len;
    }
    ctx.beginPath();
    for (i = 0; i < n; i++) {
      j = (i + 1) % n;
      quad(pts[i * 2], pts[i * 2 + 1], pts[j * 2], pts[j * 2 + 1], far[j * 2], far[j * 2 + 1], far[i * 2], far[i * 2 + 1]);
    }
    var gr = ctx.createRadialGradient(mx, my, r * 0.8, mx, my, r + len);
    gr.addColorStop(0, 'rgba(0,0,0,' + alpha + ')'); gr.addColorStop(0.5, 'rgba(0,0,0,' + (alpha * 0.6).toFixed(3) + ')'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gr; ctx.fill();
  }
  var box = [0, 0, 0, 0, 0, 0, 0, 0], round = [];
  var TALL = {}; TALL[T.CRATE] = 0.7; TALL[T.BENCH] = 0.42; TALL[T.FURNACE] = 0.8; TALL[T.HIDE] = 0.55;
  function drawPropShadow(t, tx, ty, lx, ly, alpha) {
    var len = TALL[t], cx = tx + 0.5, cy = ty + 0.5;
    if (!len) return;
    if (t === T.HIDE) {
      for (var i = 0; i < 12; i++) { round[i * 2] = cx + Math.cos(i / 12 * 6.2832) * 0.54; round[i * 2 + 1] = cy + Math.sin(i / 12 * 6.2832) * 0.54; }
      round.length = 24;
      castShadow(round, cx, cy, 0.54, lx, ly, len, alpha);
      return;
    }
    var m = t === T.FURNACE ? 0 : 0.05;
    box[0] = tx + m; box[1] = ty + m; box[2] = tx + 1 - m; box[3] = ty + m; box[4] = tx + 1 - m; box[5] = ty + 1 - m; box[6] = tx + m; box[7] = ty + 1 - m;
    castShadow(box, cx, cy, 0.6, lx, ly, len, alpha);
  }

  // A furnace section is a brick block; what makes it a furnace is on top of it:
  // the round mouth of the crucible well with its iron ring, a heavy lid, cold clinker and the last dull embers.
  function drawFurnace(tx, ty, time) {
    var cx = tx + 0.5, cy = ty + 0.5, h = hash(tx + 5, ty + 9), h2 = hash(tx + 41, ty + 23), i;
    if (!Art.draw(ctx, 'furnace', 0, false, cx, cy, 1, 1)) {
      ctx.fillStyle = '#332a2b'; ctx.fillRect(tx, ty, 1.01, 1.01);
      ctx.strokeStyle = '#1c1617'; ctx.lineWidth = 0.04; ctx.strokeRect(tx + 0.03, ty + 0.03, 0.94, 0.94);
    }
    var gr;
    // the iron ring
    gr = ctx.createLinearGradient(cx - 0.3, cy - 0.3, cx + 0.3, cy + 0.3);
    gr.addColorStop(0, '#5d626d'); gr.addColorStop(0.5, '#2f3238'); gr.addColorStop(1, '#17181c');
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.beginPath(); ctx.arc(cx, cy, 0.31, 0, 6.3); ctx.fill();
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(cx, cy, 0.285, 0, 6.3); ctx.fill();
    // the well: black, with a little of the far wall catching the light
    gr = ctx.createRadialGradient(cx + 0.03, cy + 0.04, 0.02, cx, cy, 0.215);
    gr.addColorStop(0, '#000'); gr.addColorStop(0.75, '#0b0807'); gr.addColorStop(1, '#2a1c16');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(cx, cy, 0.215, 0, 6.3); ctx.fill();
    // clinker, and embers that have almost gone out (they breathe a little; they light nothing)
    for (i = 0; i < 6; i++) {
      var a = hash(tx * 9 + i, ty * 5 + i * 3), b = hash(tx * 3 + i * 7, ty * 13 + i);
      var ex = cx + Math.cos(a * 6.3) * b * 0.15, ey = cy + Math.sin(a * 6.3) * b * 0.15;
      if (i < 3) { ctx.fillStyle = 'rgba(58,52,50,0.9)'; ctx.beginPath(); ctx.ellipse(ex, ey, 0.045, 0.03, a * 3, 0, 6.3); ctx.fill(); }
      else {
        var glow = 0.45 + 0.3 * Math.sin(time * (0.5 + a) + i * 2 + tx);
        ctx.fillStyle = 'rgba(150,46,18,' + (glow * 0.8).toFixed(3) + ')'; ctx.beginPath(); ctx.arc(ex, ey, 0.026, 0, 6.3); ctx.fill();
        ctx.fillStyle = 'rgba(232,120,48,' + (glow * 0.5).toFixed(3) + ')'; ctx.beginPath(); ctx.arc(ex, ey, 0.011, 0, 6.3); ctx.fill();
      }
    }
    // the lid: on, pushed half off, or gone
    if (h < 0.72) {
      var off = h < 0.3 ? 0 : 0.15, la = h2 * 6.3, lx = cx + Math.cos(la) * off, ly = cy + Math.sin(la) * off;
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.beginPath(); ctx.arc(lx + 0.02, ly + 0.03, 0.25, 0, 6.3); ctx.fill();
      gr = ctx.createRadialGradient(lx - 0.08, ly - 0.09, 0.02, lx, ly, 0.25);
      gr.addColorStop(0, '#6a6f7b'); gr.addColorStop(0.6, '#3a3d45'); gr.addColorStop(1, '#1d1f24');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(lx, ly, 0.24, 0, 6.3); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 0.018;
      ctx.beginPath(); ctx.arc(lx, ly, 0.24, 0, 6.3); ctx.stroke();
      ctx.beginPath(); ctx.arc(lx, ly, 0.155, 0, 6.3); ctx.stroke();
      // the lifting bar across it
      ctx.save(); ctx.translate(lx, ly); ctx.rotate(h2 * 3.1);
      ctx.fillStyle = '#111215'; ctx.fillRect(-0.15, -0.032, 0.3, 0.064);
      ctx.fillStyle = '#7b818e'; ctx.fillRect(-0.14, -0.026, 0.28, 0.02);
      ctx.fillStyle = '#0a0a0c';
      ctx.beginPath(); ctx.arc(-0.12, 0, 0.02, 0, 6.3); ctx.arc(0.12, 0, 0.02, 0, 6.3); ctx.fill();
      ctx.restore();
    }
    // an iron band closes each end of the row
    function band(x) {
      gr = ctx.createLinearGradient(x, 0, x + 0.1, 0);
      gr.addColorStop(0, '#191a1e'); gr.addColorStop(0.5, '#454851'); gr.addColorStop(1, '#1c1d21');
      ctx.fillStyle = gr; ctx.fillRect(x, ty + 0.02, 0.1, 0.96);
      ctx.fillStyle = '#0a0a0c';
      for (var r = 0; r < 4; r++) { ctx.beginPath(); ctx.arc(x + 0.05, ty + 0.14 + r * 0.24, 0.02, 0, 6.3); ctx.fill(); }
    }
    if (lv.tileAt(tx - 1, ty) !== T.FURNACE) band(tx);
    if (lv.tileAt(tx + 1, ty) !== T.FURNACE) band(tx + 0.9);
  }

  function drawProp(t, tx, ty, game, time) {
    var cx = tx + 0.5, cy = ty + 0.5, h = hash(tx + 5, ty + 9);
    if (t === T.CRATE) {
      if (Art.draw(ctx, 'crate', Math.floor(h * 2), false, cx, cy, 1, 1)) return;
      ctx.fillStyle = '#4f3d2b'; ctx.fillRect(tx + 0.06, ty + 0.06, 0.88, 0.88);
      ctx.strokeStyle = '#2a2016'; ctx.lineWidth = 0.05; ctx.strokeRect(tx + 0.06, ty + 0.06, 0.88, 0.88);
      ctx.beginPath();
      ctx.moveTo(tx + 0.06, ty + 0.35); ctx.lineTo(tx + 0.94, ty + 0.35);
      ctx.moveTo(tx + 0.06, ty + 0.65); ctx.lineTo(tx + 0.94, ty + 0.65);
      if (h > 0.5) { ctx.moveTo(tx + 0.1, ty + 0.1); ctx.lineTo(tx + 0.9, ty + 0.9); }
      ctx.stroke();
    } else if (t === T.PIT) {
      if (!Art.draw(ctx, 'pit', 0, false, cx, cy, 1, 1)) {
        ctx.fillStyle = '#5a6072'; ctx.beginPath(); ctx.arc(cx, cy, 0.46, 0, 6.3); ctx.fill();
        ctx.fillStyle = '#06080c'; ctx.beginPath(); ctx.arc(cx, cy, 0.38, 0, 6.3); ctx.fill();
        ctx.strokeStyle = '#3a3f4e'; ctx.lineWidth = 0.04;
        ctx.beginPath(); ctx.arc(cx, cy, 0.24, 0, 6.3); ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cy, 0.1, 0, 6.3); ctx.stroke();
      }
      // it is a hole: the side nearest the light is the side in shadow
      var k = game.kurai, dx = cx - k.x, dy = cy - k.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, 0.36, 0, 6.3); ctx.clip();
      ctx.beginPath(); ctx.rect(tx - 1, ty - 1, 3, 3); ctx.arc(cx + dx / d * 0.17, cy + dy / d * 0.17, 0.36, 0, 6.3, true);
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fill();
      ctx.restore();
    } else if (t === T.FURNACE) {
      drawFurnace(tx, ty, time);
    } else if (t === T.BENCH) {
      // the two bench drawings, turned, so a long bench is not one picture repeated
      if (Art.draw(ctx, 'bench', (tx + ty * 3 + Math.floor(h * 2)) % 2, false, cx, cy, 1, 1, h > 0.5 ? Math.PI : 0)) return;
      ctx.fillStyle = '#4a4034'; ctx.fillRect(tx + 0.03, ty + 0.12, 0.94, 0.76);
      ctx.strokeStyle = '#2b251e'; ctx.lineWidth = 0.04; ctx.strokeRect(tx + 0.03, ty + 0.12, 0.94, 0.76);
      ctx.fillStyle = '#8b93a3';
      if (h > 0.5) ctx.fillRect(tx + 0.2, ty + 0.3, 0.42, 0.06); else { ctx.beginPath(); ctx.arc(tx + 0.66, ty + 0.5, 0.1, 0, 6.3); ctx.fill(); }
      ctx.fillStyle = '#b87333'; ctx.fillRect(tx + 0.22, ty + 0.6, 0.16, 0.12);
    } else if (t === T.HIDE) {
      var kk = game.kurai, mine = kk.hidden && lv.hides[kk.hideIdx] && lv.hides[kk.hideIdx].tx === tx && lv.hides[kk.hideIdx].ty === ty;
      // the bell is painted with its dark gap on the right; with Kurai under it, the gap is where Kurai looks out
      if (!Art.draw(ctx, 'hidebell', 0, false, cx, cy, 1.5, 1.5, mine ? kk.face : 0)) {
        ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.beginPath(); ctx.arc(cx + 0.05, cy + 0.07, 0.6, 0, 6.3); ctx.fill();
        ctx.fillStyle = '#6f552e'; ctx.beginPath(); ctx.arc(cx, cy, 0.58, 0, 6.3); ctx.fill();
        ctx.fillStyle = '#8f6f3a'; ctx.beginPath(); ctx.arc(cx, cy, 0.5, 0, 6.3); ctx.fill();
        ctx.strokeStyle = '#c9a25a'; ctx.lineWidth = 0.035;
        ctx.beginPath(); ctx.arc(cx, cy, 0.5, 0, 6.3); ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cy, 0.34, 0, 6.3); ctx.stroke();
        ctx.fillStyle = '#b08a48'; ctx.beginPath(); ctx.arc(cx, cy, 0.2, 0, 6.3); ctx.fill();
        ctx.fillStyle = '#d9b56a'; ctx.beginPath(); ctx.arc(cx - 0.04, cy - 0.04, 0.09, 0, 6.3); ctx.fill();
      }
      if (tx === lv.punchedBell.tx && ty === lv.punchedBell.ty) {
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(mine ? kk.face : 0);
        for (var star = 0; star < 4; star++) {
          var angle = 1.15 + star * 0.3;
          ctx.save(); ctx.translate(Math.cos(angle) * 0.43, Math.sin(angle) * 0.43);
          ctx.beginPath();
          for (var point = 0; point < 8; point++) {
            var r = point % 2 ? 0.012 : 0.05, a = point * Math.PI / 4;
            ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
          }
          ctx.closePath(); ctx.strokeStyle = '#493926'; ctx.lineWidth = 0.013; ctx.stroke();
          ctx.fillStyle = star < game.pinLights ? '#fff7cf' : '#ddba77'; ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      }
      if (mine) {
        if (!Art.draw(ctx, 'kurai_peek', time, true, cx, cy, 1.5, 1.5, kk.face)) {
          // two eyes under the rim, looking out
          var blink = (time % 3.4) < 0.12 ? 0.2 : 1;
          ctx.save(); ctx.translate(cx, cy); ctx.rotate(kk.face);
          ctx.fillStyle = '#05070c'; ctx.beginPath(); ctx.ellipse(0.5, 0, 0.11, 0.2, 0, 0, 6.3); ctx.fill();
          ctx.fillStyle = COL.teal;
          ctx.beginPath(); ctx.ellipse(0.52, -0.07, 0.03, 0.04 * blink, 0, 0, 6.3); ctx.fill();
          ctx.beginPath(); ctx.ellipse(0.52, 0.07, 0.03, 0.04 * blink, 0, 0, 6.3); ctx.fill();
          ctx.restore();
        }
      }
    }
  }

  // Cut metal throws back the light: a few sparks on each patch of swarf say "this will crunch".
  function drawGlints(tx, ty, time) {
    for (var i = 0; i < 3; i++) {
      var a = hash(tx * 13 + i * 5, ty * 7 + i * 3), b = hash(tx * 3 + i * 11, ty * 19 + i * 7);
      var tw = Math.sin(time * (1.3 + a * 1.9) + b * 40);
      if (tw < 0.55) continue;
      var x = tx + 0.14 + a * 0.72, y = ty + 0.14 + b * 0.72, r = 0.07 * (tw - 0.55) / 0.45 + 0.025;
      ctx.fillStyle = 'rgba(255,236,196,' + ((tw - 0.55) * 1.6).toFixed(3) + ')';
      ctx.beginPath();
      ctx.moveTo(x - r, y); ctx.lineTo(x - r * 0.16, y - r * 0.16); ctx.lineTo(x, y - r); ctx.lineTo(x + r * 0.16, y - r * 0.16);
      ctx.lineTo(x + r, y); ctx.lineTo(x + r * 0.16, y + r * 0.16); ctx.lineTo(x, y + r); ctx.lineTo(x - r * 0.16, y + r * 0.16);
      ctx.closePath(); ctx.fill();
    }
  }

  function drawBell(b, i, time) {
    ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.beginPath(); ctx.ellipse(b.x + 0.03, b.y + 0.06, 0.27, 0.2, 0, 0, 6.3); ctx.fill();
    if (Art.draw(ctx, 'bell_' + b.id, time + i * 0.4, true, b.x, b.y, 0.75, 0.75)) return;
    var s = 1 + Math.sin(time * 2.4 + i * 2) * 0.05;
    ctx.save(); ctx.translate(b.x, b.y); ctx.scale(s, s);
    ctx.fillStyle = b.color; ctx.beginPath(); ctx.arc(0, 0, 0.23, 0, 6.3); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 0.035;
    ctx.beginPath(); ctx.arc(0, 0, 0.15, 0, 6.3); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.arc(-0.06, -0.07, 0.05, 0, 6.3); ctx.fill();
    ctx.globalAlpha = 1; ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.beginPath(); ctx.arc(0, 0, 0.05, 0, 6.3); ctx.fill();
    ctx.restore();
  }

  function drawBattery(b, time) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(b.x + 0.02, b.y + 0.04, 0.17, 0.12, -0.6, 0, 6.3); ctx.fill();
    if (Art.draw(ctx, 'battery', time, true, b.x, b.y, 0.5, 0.5)) return;
    ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(-0.5);
    ctx.fillStyle = '#d7dbe4'; ctx.fillRect(-0.17, -0.08, 0.34, 0.16);
    ctx.fillStyle = COL.brass; ctx.fillRect(-0.17, -0.08, 0.12, 0.16);
    ctx.fillStyle = '#9aa1b0'; ctx.fillRect(0.17, -0.035, 0.04, 0.07);
    ctx.restore();
  }

  // ------------------------------------------------------------------ placeholders: the two characters

  function drawLull(lu, time, noShadow) {
    var hunt = lu.state === 'hunt', listen = !lu.moving || lu.state === 'search';
    if (!noShadow) { // it does not touch the floor
      var sg = ctx.createRadialGradient(lu.x + 0.1, lu.y + 0.16, 0.2, lu.x + 0.1, lu.y + 0.16, 1.05);
      sg.addColorStop(0, 'rgba(0,0,0,0.5)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(lu.x + 0.1, lu.y + 0.16, 1.05, 0, 6.3); ctx.fill();
    }
    if (Art.draw(ctx, hunt ? 'lull_hunt' : (listen ? 'lull_listen' : 'lull_drift'), time, true, lu.x, lu.y, 2, 2, lu.face)) return;
    ctx.save(); ctx.translate(lu.x, lu.y); ctx.rotate(lu.face);
    // felt strips trailing behind
    var i, a;
    for (i = 0; i < 7; i++) {
      a = Math.PI + (i - 3) * 0.3;
      var len = 0.55 + 0.2 * Math.sin(time * 2.1 + i * 1.7) + (hunt ? 0.45 : 0) + (lu.moving ? 0.15 : 0);
      var wv = Math.sin(time * (hunt ? 9 : 3) + i) * 0.12;
      var bx = Math.cos(a) * 0.55, by = Math.sin(a) * 0.55;
      var ex = Math.cos(a + wv) * (0.55 + len), ey = Math.sin(a + wv) * (0.55 + len);
      var nx = -Math.sin(a) * 0.09, ny = Math.cos(a) * 0.09;
      ctx.fillStyle = i % 2 ? '#9a94b0' : '#aaa4be';
      ctx.beginPath(); ctx.moveTo(bx + nx, by + ny); ctx.lineTo(ex, ey); ctx.lineTo(bx - nx, by - ny); ctx.closePath(); ctx.fill();
    }
    // the mantle
    var g = ctx.createRadialGradient(0.1, 0, 0.1, 0, 0, 0.8);
    g.addColorStop(0, COL.lull); g.addColorStop(1, COL.lullEdge);
    ctx.fillStyle = g; ctx.beginPath();
    for (i = 0; i <= 16; i++) {
      a = i / 16 * Math.PI * 2;
      var r = 0.7 + 0.055 * Math.sin(time * 1.7 + i * 1.9) + (hunt ? 0.03 * Math.sin(time * 16 + i) : 0);
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath(); ctx.fill();
    // the hollow: a bell mouth where a face should be
    var rh = hunt ? 0.38 + 0.04 * Math.sin(time * 14) : (listen ? 0.3 + 0.03 * Math.sin(time * 5) : 0.24 + 0.02 * Math.sin(time * 2));
    ctx.fillStyle = COL.hollow; ctx.beginPath(); ctx.arc(0.12, 0, rh, 0, 6.3); ctx.fill();
    ctx.strokeStyle = COL.lullRim; ctx.lineWidth = 0.05; ctx.beginPath(); ctx.arc(0.12, 0, rh, 0, 6.3); ctx.stroke();
    ctx.strokeStyle = 'rgba(243,239,250,0.28)'; ctx.lineWidth = 0.025;
    ctx.beginPath(); ctx.arc(0.12, 0, rh * 0.66, 0, 6.3); ctx.stroke();
    ctx.beginPath(); ctx.arc(0.12, 0, rh * 0.33, 0, 6.3); ctx.stroke();
    ctx.restore();
  }

  function ell(x, y, rx, ry) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 6.3); ctx.fill(); }

  function drawKurai(k, time) {
    var pose = k.running ? 'kurai_run' : (k.moving ? 'kurai_walk' : 'kurai_idle');
    if (!k.lightOn && !opts.fullLight) pose += '_unlit';
    // Kurai is painted from a little to one side, paws at the bottom of the picture.
    // Facing left, the picture is mirrored so that the paws stay under the fox instead of over it.
    var cf = Math.cos(k.face);
    if (cf < -0.2) flipK = true; else if (cf > 0.2) flipK = false;
    var kg = ctx.createRadialGradient(k.x, k.y, 0.05, k.x, k.y, 0.55);
    kg.addColorStop(0, 'rgba(0,0,0,0.5)'); kg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = kg; ctx.beginPath(); ctx.arc(k.x, k.y, 0.55, 0, 6.3); ctx.fill();
    if (Art.draw(ctx, pose, k.animT, true, k.x, k.y, 1.5, 1.5, k.face, flipK)) return;
    var gait = k.moving ? Math.sin(k.animT * (k.running ? 24 : 14)) : 0;
    var breathe = Math.sin(time * 2.4) * 0.008;
    ctx.save(); ctx.translate(k.x, k.y); ctx.rotate(k.face);
    // tail
    ctx.save(); ctx.translate(-0.22, 0); ctx.rotate(k.moving ? gait * 0.28 : Math.sin(time * 1.6) * 0.2);
    ctx.fillStyle = COL.navy; ell(-0.2, 0, 0.24, 0.105);
    ctx.fillStyle = COL.teal; ell(-0.37, 0, 0.09, 0.065);
    ctx.restore();
    // paws
    if (k.moving) {
      ctx.fillStyle = COL.navyDeep;
      ell(0.12 + gait * 0.08, -0.15, 0.06, 0.04); ell(0.12 - gait * 0.08, 0.15, 0.06, 0.04);
      ell(-0.16 - gait * 0.08, -0.14, 0.06, 0.04); ell(-0.16 + gait * 0.08, 0.14, 0.06, 0.04);
    }
    // body
    ctx.fillStyle = COL.navy; ell(-0.04, 0, 0.25, 0.155 + breathe);
    ctx.strokeStyle = COL.teal; ctx.lineWidth = 0.03; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-0.14, -0.1); ctx.lineTo(-0.09, 0); ctx.lineTo(-0.14, 0.1); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-0.01, -0.11); ctx.lineTo(0.04, 0); ctx.lineTo(-0.01, 0.11); ctx.stroke();
    // ears
    ctx.fillStyle = COL.navyDeep;
    ctx.beginPath(); ctx.moveTo(0.1, -0.08); ctx.lineTo(0.15, -0.27); ctx.lineTo(0.27, -0.11); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0.1, 0.08); ctx.lineTo(0.15, 0.27); ctx.lineTo(0.27, 0.11); ctx.closePath(); ctx.fill();
    ctx.fillStyle = COL.teal;
    ctx.beginPath(); ctx.moveTo(0.14, -0.12); ctx.lineTo(0.16, -0.22); ctx.lineTo(0.22, -0.13); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0.14, 0.12); ctx.lineTo(0.16, 0.22); ctx.lineTo(0.22, 0.13); ctx.closePath(); ctx.fill();
    // head and snout
    ctx.fillStyle = COL.navyLight; ell(0.2, 0, 0.145, 0.135);
    ctx.beginPath(); ctx.moveTo(0.29, -0.075); ctx.lineTo(0.43, 0); ctx.lineTo(0.29, 0.075); ctx.closePath(); ctx.fill();
    ctx.fillStyle = COL.teal;
    ctx.beginPath(); ctx.moveTo(0.14, 0); ctx.lineTo(0.2, -0.035); ctx.lineTo(0.26, 0); ctx.lineTo(0.2, 0.035); ctx.closePath(); ctx.fill();
    // the flashlight, carried in the teeth
    ctx.fillStyle = '#9aa1b0'; ctx.fillRect(0.36, -0.035, 0.13, 0.07);
    ctx.fillStyle = k.lightOn ? '#fff6c8' : '#4a4f5c'; ctx.fillRect(0.47, -0.045, 0.035, 0.09);
    ctx.restore();
  }

  // ------------------------------------------------------------------ darkness

  function flicker(game, time) {
    var k = game.kurai, f = 1;
    var d = Math.hypot(game.lull.x - k.x, game.lull.y - k.y);
    if (k.battery < C.light.low) {
      f *= 0.55 + 0.45 * (k.battery / C.light.low);
      f *= 0.75 + 0.25 * Math.abs(Math.sin(time * 31) * Math.sin(time * 17.3));
      if (Math.sin(time * 3.3) + Math.sin(time * 5.9) > 1.75) f *= 0.3;
    }
    if (d < 5) { // the Lull is close: the light shivers
      var wgt = (5 - d) / 5;
      f *= 1 - wgt * 0.6 * (0.5 + 0.5 * Math.sin(time * 43) * Math.sin(time * 29));
    }
    return Math.max(0.1, f);
  }

  // How far light travels from (x, y) along (dx, dy): to the first wall or furnace, and then a little further —
  // onto a wall just far enough to show its lip; over a furnace all the way across its top, and no further.
  function reach(x, y, dx, dy, range) {
    var d = lv.raycast(x, y, dx, dy, range);
    if (d >= range) return range;
    if (lv.tileAt(Math.floor(x + dx * (d + 0.02)), Math.floor(y + dy * (d + 0.02))) !== T.FURNACE) return Math.min(range, d + 0.5);
    var inside = d + 0.02;
    do { inside += 0.12; } while (inside < range && lv.tileAt(Math.floor(x + dx * inside), Math.floor(y + dy * inside)) === T.FURNACE);
    for (var lo = inside - 0.12, i = 0; i < 4; i++) { // the far edge, closely
      var mid = (lo + inside) / 2;
      if (lv.tileAt(Math.floor(x + dx * mid), Math.floor(y + dy * mid)) === T.FURNACE) lo = mid; else inside = mid;
    }
    return Math.min(range, inside);
  }

  var lastCone = null;
  function cone(x, y, face, half, range, alpha) {
    var n = 48;
    dctx.beginPath(); dctx.moveTo(x, y);
    for (var i = 0; i <= n; i++) {
      var a = face - half + 2 * half * i / n, dx = Math.cos(a), dy = Math.sin(a);
      var d = reach(x, y, dx, dy, range);
      dctx.lineTo(x + dx * d, y + dy * d);
    }
    dctx.closePath();
    lastCone = { x: x, y: y, face: face, half: half, range: range, alpha: alpha };
    var g = dctx.createRadialGradient(x, y, 0.1, x, y, range);
    g.addColorStop(0, 'rgba(0,0,0,' + alpha + ')'); g.addColorStop(0.6, 'rgba(0,0,0,' + alpha * 0.8 + ')'); g.addColorStop(1, 'rgba(0,0,0,0)');
    dctx.fillStyle = g; dctx.fill();
  }

  // Light that spreads all round from a point and stops at walls (Kurai's own glow).
  function glow(x, y, r, alpha) {
    var n = 72;
    dctx.beginPath();
    for (var i = 0; i < n; i++) {
      var a = i / n * 6.2832, dx = Math.cos(a), dy = Math.sin(a);
      var d = reach(x, y, dx, dy, r);
      if (i) dctx.lineTo(x + dx * d, y + dy * d); else dctx.moveTo(x + dx * d, y + dy * d);
    }
    dctx.closePath();
    var g = dctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(0,0,0,' + alpha + ')'); g.addColorStop(0.5, 'rgba(0,0,0,' + alpha * 0.62 + ')'); g.addColorStop(1, 'rgba(0,0,0,0)');
    dctx.fillStyle = g; dctx.fill();
  }

  function hole(x, y, r, alpha) {
    var g = dctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(0,0,0,' + alpha + ')'); g.addColorStop(0.5, 'rgba(0,0,0,' + alpha * 0.55 + ')'); g.addColorStop(1, 'rgba(0,0,0,0)');
    dctx.fillStyle = g; dctx.beginPath(); dctx.arc(x, y, r, 0, 6.3); dctx.fill();
  }

  // Moonlight through a roof lantern: six panes on the floor, and a little spilled round them.
  function panes(c, m, fill) {
    var cols = 3, rows = 2, gap = 0.09, pw = (m.w - gap * (cols - 1)) / cols, ph = (m.h - gap * (rows - 1)) / rows;
    c.fillStyle = fill;
    for (var j = 0; j < rows; j++) for (var i = 0; i < cols; i++) {
      // the lantern is not straight overhead: the patch leans
      var x = m.x + i * (pw + gap), y = m.y + j * (ph + gap), lean = 0.22;
      c.beginPath();
      c.moveTo(x + lean * (1 - (y - m.y) / m.h), y); c.lineTo(x + pw + lean * (1 - (y - m.y) / m.h), y);
      c.lineTo(x + pw + lean * (1 - (y + ph - m.y) / m.h), y + ph); c.lineTo(x + lean * (1 - (y + ph - m.y) / m.h), y + ph);
      c.closePath(); c.fill();
    }
  }
  function onScreen(x, y, r, ox, oy) {
    return (x + r) * S + ox > 0 && (x - r) * S + ox < cw && (y + r) * S + oy > 0 && (y - r) * S + oy < ch;
  }

  function drawDark(game, dt, time, ox, oy) {
    var k = game.kurai, i, m;
    dctx.setTransform(1, 0, 0, 1, 0, 0);
    dctx.globalCompositeOperation = 'source-over';
    dctx.fillStyle = '#000'; dctx.fillRect(0, 0, dark.width, dark.height);
    dctx.globalCompositeOperation = 'destination-out';
    dctx.setTransform(DS * S, 0, 0, DS * S, DS * ox, DS * oy);

    var lit = k.lightOn && !k.hidden;
    if (lit) {
      var fl = flicker(game, time);
      var range = C.light.range * (k.battery < C.light.low ? 0.75 + 0.25 * k.battery / C.light.low : 1);
      cone(k.x, k.y, k.face, C.light.half + 0.2, range, 0.45 * fl);
      cone(k.x, k.y, k.face, C.light.half, range, fl);
    }
    // Kurai's markings give a little light of their own. With the flashlight off, the eyes get used to the dark
    // and that little light goes further.
    var want = k.hidden ? 1.7 : (k.lightOn ? C.kurai.glow : C.kurai.glowDark);
    if (!glowR) glowR = want;
    glowR += (want - glowR) * (1 - Math.exp(-dt / (want > glowR ? C.kurai.darkAdapt / 3 : 0.25)));
    glow(k.x, k.y, glowR, k.hidden ? 0.72 : (k.lightOn ? 0.9 : 0.86));
    // each small bell glints, each battery too, and moonlight comes under the gate and through the roof
    for (i = 0; i < game.bells.length; i++) {
      if (!game.bells[i].taken) hole(game.bells[i].x, game.bells[i].y, 0.75, 0.55 + 0.3 * Math.sin(time * 2.2 + i * 2.1));
    }
    for (i = 0; i < game.batteries.length; i++) {
      if (!game.batteries[i].taken) hole(game.batteries[i].x, game.batteries[i].y, 0.5, 0.35 + 0.15 * Math.sin(time * 3 + i));
    }
    hole(lv.gate.x, lv.gate.y + 0.2, 1.9, 0.75);
    for (i = 0; i < lv.moon.length; i++) {
      m = lv.moon[i];
      if (!onScreen(m.x + m.w / 2, m.y + m.h / 2, 2.6, ox, oy)) continue;
      hole(m.x + m.w / 2 + 0.1, m.y + m.h / 2, Math.max(m.w, m.h) * 0.95, 0.13);
      panes(dctx, m, 'rgba(0,0,0,0.22)');
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(dark, 0, 0, dark.width, dark.height, 0, 0, dark.width / DS * dpr, dark.height / DS * dpr);

    ctx.setTransform(dpr * S, 0, 0, dpr * S, dpr * ox, dpr * oy);
    ctx.globalCompositeOperation = 'lighter';
    // moonlight is cold
    for (i = 0; i < lv.moon.length; i++) {
      m = lv.moon[i];
      if (onScreen(m.x + m.w / 2, m.y + m.h / 2, 2.6, ox, oy)) panes(ctx, m, 'rgba(96,132,214,0.07)');
    }
    // the torch is a warm light: a faint yellow wash where the beam falls
    if (lit && lastCone) {
      var c = lastCone, n = 24;
      ctx.beginPath(); ctx.moveTo(c.x, c.y);
      for (i = 0; i <= n; i++) {
        var a = c.face - c.half + 2 * c.half * i / n, dx = Math.cos(a), dy = Math.sin(a);
        var d = reach(c.x, c.y, dx, dy, c.range);
        ctx.lineTo(c.x + dx * d, c.y + dy * d);
      }
      ctx.closePath();
      var wg = ctx.createRadialGradient(c.x, c.y, 0.1, c.x, c.y, c.range);
      wg.addColorStop(0, 'rgba(255,226,160,' + (0.13 * c.alpha).toFixed(3) + ')'); wg.addColorStop(1, 'rgba(255,226,160,0)');
      ctx.fillStyle = wg; ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';

    // The Lull is pale. Close by, with nothing between, its shape can be made out in the dark without any light on it.
    var lu = game.lull, dl = Math.hypot(lu.x - k.x, lu.y - k.y);
    var see = (dl < 7.5 && lv.los(k.x, k.y, lu.x, lu.y)) ? Math.min(1, (7.5 - dl) / 4.5) : 0;
    ghost += (see - ghost) * Math.min(1, dt * 3);
    if (ghost > 0.01) {
      ctx.globalAlpha = 0.3 * ghost;
      drawLull(lu, time, true);
      ctx.globalAlpha = 1;
    }
  }

  // ------------------------------------------------------------------ what Kurai hears

  var RING = {
    walk:   { c: '47,224,200',  w: 1.5, a: 0.4 },
    run:    { c: '255,255,255', w: 3,   a: 0.75 },
    crunch: { c: '224,167,99',  w: 3,   a: 0.85 },
    click:  { c: '245,215,110', w: 1,   a: 0.35 },
    ting:   { c: '245,215,110', w: 3,   a: 0.9 }
  };

  // Can Kurai walk in a straight line from (ax, ay) to (bx, by)? The middle and both shoulders are checked.
  function walkable(ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay, d = Math.sqrt(dx * dx + dy * dy);
    if (d < 1e-6) return true;
    var nx = -dy / d * C.kurai.r * 0.9, ny = dx / d * C.kurai.r * 0.9, n = Math.ceil(d / 0.1);
    for (var i = 1; i <= n; i++) {
      var x = ax + dx * i / n, y = ay + dy * i / n;
      if (lv.solid(Math.floor(x), Math.floor(y)) || lv.solid(Math.floor(x + nx), Math.floor(y + ny)) || lv.solid(Math.floor(x - nx), Math.floor(y - ny))) return false;
    }
    return true;
  }

  // The resting bell Kurai would reach soonest on foot (game.refuge), and which way to set off:
  // towards the furthest point of the way there that Kurai can walk to in a straight line, never through a wall.
  var refuge = { t: 0, idx: -1, ang: 0, d: 0 };
  function findRefuge(game, dt) {
    var k = game.kurai;
    refuge.t -= dt;
    if (refuge.t > 0) return;
    refuge.t = 0.2;
    var r = game.refuge(), p = r.path;
    refuge.idx = r.idx; refuge.d = r.d;
    if (r.idx < 0) return;
    var aim = lv.hides[r.idx];               // standing beside it already: the bell itself
    if (p.length) {
      aim = p[0];
      for (var i = 1; i < p.length && i < 8; i++) { if (walkable(k.x, k.y, p[i].x, p[i].y)) aim = p[i]; else break; }
    }
    refuge.ang = Math.atan2(aim.y - k.y, aim.x - k.x);
  }

  // How far a sound really carries in each direction: the full distance in the open; where a wall or a furnace
  // stands in the way, as far as the wall, or through it to 70% of the distance — exactly what the Lull's ears do (lull.js).
  var RN = 120;
  function ringShape(rg) {
    if (rg.shape) return rg.shape;
    var sh = rg.shape = new Float32Array(RN), dull = rg.r * C.noise.wallMuffle;
    for (var i = 0; i < RN; i++) {
      var a = i / RN * 6.2832, w = lv.raycast(rg.x, rg.y, Math.cos(a), Math.sin(a), rg.r);
      sh[i] = w >= rg.r ? rg.r : Math.max(w, dull);
    }
    return sh;
  }

  function keyCap(x, y, u, label) {
    var ks = 13 * u;
    ctx.fillStyle = 'rgba(6,14,20,0.82)'; rr(x - ks, y - ks, ks * 2, ks * 2, 5 * u); ctx.fill();
    ctx.strokeStyle = COL.hide; ctx.lineWidth = 1.5 * u; ctx.stroke();
    ctx.fillStyle = '#eafff9'; ctx.font = '700 ' + Math.round(ks * 1.25) + 'px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('E', x, y + ks * 0.05);
    if (label) {
      ctx.font = '600 ' + Math.round(ks * 0.85) + 'px system-ui, sans-serif'; ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillText(label, x + ks * 1.45 + 1, y + ks * 0.05 + 1);
      ctx.fillStyle = '#eafff9'; ctx.fillText(label, x + ks * 1.45, y + ks * 0.05);
    }
  }

  // Is this place inside the picture, and not right at its edge?
  function inView(x, y, ox, oy) {
    var m = S * 0.3, px = x * S + ox, py = y * S + oy;
    return px > m && px < cw - m && py > m && py < ch - m;
  }

  function drawSound(game, dt, time, ox, oy, ui) {
    var k = game.kurai, lu = game.lull, i;
    var kx = k.x * S + ox, ky = k.y * S + oy;
    var u = Math.max(1, Math.min(1.7, S / 80)); // marks grow a little with the view, so they read at any size

    // every sound Kurai makes spreads as a ring: its size is how far it carries, walls and all
    for (i = 0; i < game.rings.length; i++) {
      var rg = game.rings[i], st = RING[rg.kind] || RING.walk;
      var p = Math.min(1, rg.age / (rg.life - 0.1)), e = 1 - (1 - p) * (1 - p);
      ctx.strokeStyle = 'rgba(' + (rg.heard && rg.kind !== 'ting' ? '255,107,94' : st.c) + ',' + (st.a * (1 - p)).toFixed(3) + ')';
      ctx.lineWidth = st.w * u; ctx.lineJoin = 'round';
      var cx = rg.x * S + ox, cy = rg.y * S + oy, grown = rg.r * e;
      if (rg.everywhere) { // a lifted bell: two rings that leave the screen
        ctx.beginPath(); ctx.arc(cx, cy, Math.max(1, grown * S), 0, 6.3); ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cy, Math.max(1, grown * S * 0.6), 0, 6.3); ctx.stroke();
        continue;
      }
      var sh = ringShape(rg);
      ctx.beginPath();
      for (var q = 0; q < RN; q++) {
        var qa = q / RN * 6.2832, qr = Math.max(0.02, Math.min(grown, sh[q])) * S;
        if (q) ctx.lineTo(cx + Math.cos(qa) * qr, cy + Math.sin(qa) * qr); else ctx.moveTo(cx + Math.cos(qa) * qr, cy + Math.sin(qa) * qr);
      }
      ctx.closePath(); ctx.stroke();
    }

    var R = 1.3 * S;
    var dl = Math.hypot(lu.x - k.x, lu.y - k.y), aw = lu.awareness();

    // the trail the Lull is following: Kurai's own steps, from where the Lull is to where Kurai is
    if (lu.state === 'track') {
      var tr = game.trail;
      for (i = Math.max(0, lu.ti); i < tr.length; i++) {
        var c = tr[i];
        if (Math.hypot(c.x - k.x, c.y - k.y) < 0.7 || !inView(c.x, c.y, ox, oy)) continue;
        var wave = 0.5 + 0.5 * Math.sin(time * 7 - (i - lu.ti) * 0.9);
        ctx.fillStyle = 'rgba(232,226,246,' + (0.2 + 0.45 * wave).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(c.x * S + ox, c.y * S + oy, (2 + 1.2 * wave) * u, 0, 6.3); ctx.fill();
      }
    }

    if (!k.hidden) {
      // a resting bell within reach: a teal ring says "here"
      if (game.nearHide >= 0) {
        var hb = lv.hides[game.nearHide], hx = hb.x * S + ox, hy = hb.y * S + oy, beat = 0.5 + 0.5 * Math.sin(time * 5);
        ctx.strokeStyle = 'rgba(125,236,207,' + (0.55 + 0.4 * beat).toFixed(3) + ')'; ctx.lineWidth = 2.5 * u;
        ctx.beginPath(); ctx.arc(hx, hy, S * (0.66 + 0.03 * beat), 0, 6.3); ctx.stroke();
        if (!ui.touch) keyCap(hx, hy - S * 0.66 - 13 * u * 1.3, u); // the key to press, on the bell itself
      }

      // bell marks: the hum of each bell still inside. A bearing, straight through walls — until the bell itself is in view.
      var allHeld = game.bellsHeld >= game.bells.length;
      for (i = 0; i < game.bells.length; i++) {
        var b = game.bells[i];
        if (b.taken) continue;
        if (Math.hypot(b.x - k.x, b.y - k.y) < 2.4 && inView(b.x, b.y, ox, oy)) continue;
        var pulse = 0.5 + 0.5 * Math.sin(time * 2.2 + i * 2.1);
        mark(kx, ky, Math.atan2(b.y - k.y, b.x - k.x), R, b.color, 0.35 + 0.6 * pulse * pulse, 9 * u);
      }
      // teal mark: the way out, once all three are carried
      if (allHeld && !(Math.hypot(lv.gate.x - k.x, lv.gate.y - k.y) < 2.4 && inView(lv.gate.x, lv.gate.y, ox, oy))) {
        mark(kx, ky, Math.atan2(lv.gate.y - k.y, lv.gate.x - k.x), R, COL.teal, 0.55 + 0.45 * Math.sin(time * 4), 11 * u);
      }
      // teal ring: the way to the nearest resting bell, while the Lull is near or listening, right up to the
      // moment the bell itself lights up (the big bells answer its hum; Kurai hears which one is closest)
      if (aw > 0 || dl < C.lull.hearRange) {
        findRefuge(game, dt);
        if (refuge.idx >= 0 && game.nearHide < 0) {
          var ra = aw > 0 ? 0.6 + 0.4 * Math.sin(time * (aw === 2 ? 9 : 5)) : 0.42;
          var rx = kx + Math.cos(refuge.ang) * R * 0.86, ry = ky + Math.sin(refuge.ang) * R * 0.86, rs = 8 * u;
          ctx.save(); ctx.translate(rx, ry); ctx.rotate(refuge.ang); ctx.globalAlpha = ra;
          ctx.strokeStyle = COL.hide; ctx.lineWidth = 2.4 * u; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
          ctx.beginPath(); ctx.arc(0, 0, rs, 0, 6.3); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(rs * 1.5, -rs * 0.7); ctx.lineTo(rs * 2.2, 0); ctx.lineTo(rs * 1.5, rs * 0.7); ctx.stroke();
          ctx.fillStyle = COL.hide; ctx.beginPath(); ctx.arc(0, 0, rs * 0.3, 0, 6.3); ctx.fill();
          ctx.restore();
        }
      } else refuge.t = 0;
    } else {
      refuge.t = 0;
      // under the bell: the key that lets Kurai out again, once the rim has settled
      if (!ui.touch && k.hideT > C.kurai.hideSettle) keyCap(kx - 20 * u, ky - S * 0.66 - 13 * u * 1.3, u, 'out');
    }

    // pale arcs: the Lull, when it is near enough to hear — also from under a bell, where they are all Kurai has to go by
    if (dl < C.lull.hearRange && dl > 0.6) {
      var prox = 1 - dl / C.lull.hearRange, ang = Math.atan2(lu.y - k.y, lu.x - k.x);
      var hunting = lu.state === 'hunt';
      var col = hunting ? '255,120,105' : '232,226,246';
      var half = 0.22 + prox * 0.45;
      ctx.lineCap = 'round';
      for (var j = 0; j < 3; j++) {
        var ph = ((time * (hunting ? 2.2 : 1.1) + j / 3) % 1);
        ctx.strokeStyle = 'rgba(' + col + ',' + ((0.12 + 0.8 * prox) * (1 - ph)).toFixed(3) + ')';
        ctx.lineWidth = (2 + 5 * prox) * u;
        ctx.beginPath(); ctx.arc(kx, ky, R * 1.12 + ph * S * 0.45, ang - half, ang + half); ctx.stroke();
      }
    }
  }

  function mark(x, y, ang, R, color, alpha, size) {
    ctx.save(); ctx.translate(x + Math.cos(ang) * R, y + Math.sin(ang) * R); ctx.rotate(ang);
    ctx.globalAlpha = alpha; ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(size, 0); ctx.lineTo(-size * 0.6, -size * 0.7); ctx.lineTo(-size * 0.2, 0); ctx.lineTo(-size * 0.6, size * 0.7); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  // ------------------------------------------------------------------ the display

  function rr(x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  function drawHud(game, time) {
    var k = game.kurai, x0 = 14 + safe.l, y0 = 16 + safe.t, i;
    ctx.textBaseline = 'middle';

    // battery
    var low = k.battery < C.light.low, blink = low && k.lightOn && (time % 0.8) < 0.4;
    var bc = !k.lightOn ? COL.dim : (low ? COL.danger : COL.brass);
    if (!Art.draw(ctx, 'hud_battery', 0, false, x0 + 24, y0 + 11, 48, 24)) {
      ctx.strokeStyle = bc; ctx.lineWidth = 2; rr(x0, y0, 42, 22, 5); ctx.stroke();
      ctx.fillStyle = bc; ctx.fillRect(x0 + 43, y0 + 7, 4, 8);
    }
    if (!blink) { ctx.fillStyle = bc; ctx.globalAlpha = k.lightOn ? 1 : 0.55; ctx.fillRect(x0 + 4, y0 + 4, Math.max(0, 34 * k.battery), 14); ctx.globalAlpha = 1; }
    if (!k.lightOn) {
      ctx.fillStyle = COL.dim; ctx.font = '600 10px system-ui, sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(k.battery > 0 ? 'OFF' : 'DEAD', x0 + 2, y0 + 34);
    }

    // the three bells
    for (i = 0; i < game.bells.length; i++) {
      var b = game.bells[i], bx = x0 + 70 + i * 28, by = y0 + 11;
      if (Art.draw(ctx, 'hud_bells', b.taken ? i + 1 : 0, false, bx, by, 26, 26)) continue;
      ctx.beginPath(); ctx.arc(bx, by, 10, 0, 6.3);
      if (b.taken) {
        ctx.fillStyle = b.color; ctx.shadowColor = b.color; ctx.shadowBlur = 10; ctx.fill(); ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.beginPath(); ctx.arc(bx, by, 3, 0, 6.3); ctx.fill();
      } else {
        ctx.strokeStyle = b.color; ctx.globalAlpha = 0.45; ctx.lineWidth = 2; ctx.stroke(); ctx.globalAlpha = 1;
      }
    }

    // how loud Kurai is right now
    var loud = k.hidden ? -1 : k.loudness, ny = y0 + 50;
    var ncol = loud === 2 ? COL.danger : (loud === 1 ? COL.brass : COL.teal);
    if (!Art.draw(ctx, 'hud_noise', Math.max(0, loud), false, x0 + 11, ny, 22, 22)) {
      for (i = 0; i < 3; i++) {
        var on = (loud === 2) || (loud === 1 && i === 0);
        ctx.fillStyle = on ? ncol : 'rgba(135,146,173,0.35)';
        ctx.fillRect(x0 + i * 8, ny + 8 - (6 + i * 5), 5, 6 + i * 5);
      }
    }
    ctx.font = '600 12px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = ncol;
    ctx.fillText(loud === -1 ? 'hidden' : (loud === 2 ? 'LOUD' : (loud === 1 ? 'quiet steps' : 'silent')), x0 + 30, ny);

    // what the Lull is doing
    var aw = game.lull.awareness(), cx = cw / 2, cy = y0 + (cw < 560 ? 50 : 11);
    var trail = game.lull.state === 'track';
    var label = aw === 2 ? 'IT HEARS YOU' : (trail ? 'IT IS ON YOUR TRAIL' : (aw === 1 ? 'it is listening' : 'quiet'));
    var col = aw === 2 ? COL.danger : (trail ? COL.trail : (aw === 1 ? COL.amber : COL.dim));
    var pulse = aw === 2 ? 0.6 + 0.4 * Math.sin(time * 12) : (trail ? 0.65 + 0.35 * Math.sin(time * 8) : (aw === 1 ? 0.7 + 0.3 * Math.sin(time * 5) : 0.7));
    ctx.globalAlpha = pulse;
    ctx.font = (aw === 2 ? '800 16px' : (trail ? '800 14px' : '600 13px')) + ' system-ui, sans-serif';
    var tw = ctx.measureText(label).width, ix = cx - tw / 2 - 16;
    if (cw < 560) { ix = cw - 16 - safe.r - tw - 18; cx = ix + 16 + tw / 2; cy = y0 + 62; }
    if (!Art.draw(ctx, 'hud_ear', aw, false, ix, cy, 24, 24)) {
      ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.lineCap = 'round';
      for (i = 0; i <= aw; i++) { ctx.beginPath(); ctx.arc(ix - 6, cy, 4 + i * 4, -0.9, 0.9); ctx.stroke(); }
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(ix - 6, cy, 2, 0, 6.3); ctx.fill();
    }
    ctx.fillStyle = col; ctx.textAlign = 'center';
    ctx.shadowColor = '#000'; ctx.shadowBlur = 6; ctx.fillText(label, cx, cy); ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------------ one frame

  var seen = [];
  // ui: { touch, hud, blackout (0..1) }
  function draw(game, dt, time, ui) {
    var k = game.kurai, lu = game.lull, tx, ty, t, i;
    frameNo++;

    // The view runs ahead of Kurai, further along the long side of the screen than the short one,
    // so that most of what the flashlight shows is on the screen.
    // Not into a wall, though: with a wall in front of Kurai's nose the view stays on Kurai.
    var open = k.hidden ? 0 : Math.max(0, Math.min(1, (lv.raycast(k.x, k.y, Math.cos(k.face), Math.sin(k.face), 5) - 0.8) / 3.2));
    var lookX = open * Math.min(2.6, cw / S * C.lookAhead), lookY = open * Math.min(2.6, ch / S * C.lookAhead);
    var gx = k.x + Math.cos(k.face) * lookX, gy = k.y + Math.sin(k.face) * lookY;
    if (!cam.set) { cam.x = gx; cam.y = gy; cam.set = true; glowR = 0; ghost = 0; }
    var f = 1 - Math.exp(-dt * 3.2);
    cam.x += (gx - cam.x) * f; cam.y += (gy - cam.y) * f;
    if (opts.overview) { cam.x = lv.w / 2; cam.y = lv.h / 2; }
    // on a phone held upright the thumbs cover the bottom, so the view sits a little higher
    var ox = cw / 2 - cam.x * S, oy = ch * ((ui.touch && ch > cw) ? 0.43 : 0.5) - cam.y * S;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cv.width, cv.height);

    var x0 = Math.floor(-ox / S) - 1, x1 = Math.floor((cw - ox) / S) + 1;
    var y0 = Math.floor(-oy / S) - 1, y1 = Math.floor((ch - oy) / S) + 1;

    if (opts.overview) { // the whole map at once: too many squares to keep, so paint it straight
      ctx.setTransform(dpr * S, 0, 0, dpr * S, dpr * ox, dpr * oy);
      shadowPx = S * dpr;
      paintGround(x0, y0, x1, y1);
    } else {
      drawGround(ox, oy);
    }
    ctx.setTransform(dpr * S, 0, 0, dpr * S, dpr * ox, dpr * oy);

    seen.length = 0;
    for (ty = y0 - 1; ty <= y1 + 1; ty++) {
      for (tx = x0 - 1; tx <= x1 + 1; tx++) {
        t = lv.tileAt(tx, ty);
        if (standing(t)) seen.push(t, tx, ty);
        else if (t === T.SWARF && !opts.overview) drawGlints(tx, ty, time);
      }
    }
    // Kurai carries the only light, so every shadow points away from Kurai
    if (!opts.fullLight) {
      var sa = k.hidden ? 0.3 : (k.lightOn ? 0.72 : 0.45);
      for (i = 0; i < seen.length; i += 3) {
        if (Math.abs(seen[i + 1] + 0.5 - k.x) > 8 || Math.abs(seen[i + 2] + 0.5 - k.y) > 8) continue;
        if (k.hidden && Math.abs(seen[i + 1] + 0.5 - k.x) < 0.1 && Math.abs(seen[i + 2] + 0.5 - k.y) < 0.1) continue;
        drawPropShadow(seen[i], seen[i + 1], seen[i + 2], k.x, k.y, sa);
      }
    }
    for (i = 0; i < seen.length; i += 3) drawProp(seen[i], seen[i + 1], seen[i + 2], game, time);
    for (i = 0; i < game.batteries.length; i++) if (!game.batteries[i].taken) drawBattery(game.batteries[i], time);
    for (i = 0; i < game.bells.length; i++) if (!game.bells[i].taken) drawBell(game.bells[i], i, time);
    if (!k.hidden) drawKurai(k, time);
    drawLull(lu, time);

    if (!opts.fullLight) drawDark(game, dt, time, ox, oy);
    if (opts.overview) { // a labelled map of the whole foundry, for the design notes
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.font = '600 ' + Math.max(10, S * 0.95) + 'px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.fillStyle = '#fff';
      var tags = lv.rooms.map(function (r) { return [r.name, r.x, r.y]; })
        .concat(game.bells.map(function (b) { return [b.name, b.x, b.y - 1.1]; }))
        .concat([['Gate (exit)', lv.gate.x, lv.gate.y + 0.9], ['The Lull starts here', lv.lullStart.x, lv.lullStart.y + 1.6]]);
      tags.forEach(function (tg) { ctx.strokeText(tg[0], tg[1] * S + ox, tg[2] * S + oy); ctx.fillText(tg[0], tg[1] * S + ox, tg[2] * S + oy); });
      return;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawSound(game, dt, time, ox, oy, ui);

    // dread: the edges close in as the Lull nears; under a bell the world is a slit
    var dl = Math.hypot(lu.x - k.x, lu.y - k.y);
    var near = Math.max(0, Math.min(1, (7 - dl) / 5.5));
    if (near > 0 || k.hidden) {
      var kx = k.x * S + ox, ky = k.y * S + oy, big = Math.max(cw, ch);
      var vg = ctx.createRadialGradient(kx, ky, S * (k.hidden ? 1.4 : 2.5), kx, ky, big * 0.75);
      vg.addColorStop(0, 'rgba(6,0,12,0)');
      vg.addColorStop(1, 'rgba(6,0,12,' + Math.min(0.92, (k.hidden ? 0.5 : 0) + near * 0.6).toFixed(3) + ')');
      ctx.fillStyle = vg; ctx.fillRect(0, 0, cw, ch);
    }

    if (opts.showLull) {
      ctx.fillStyle = '#f0f'; ctx.font = '12px monospace'; ctx.textAlign = 'left';
      ctx.fillText(lu.state + ' heat ' + lu.heat.toFixed(2) + ' d ' + dl.toFixed(1) + ' t ' + game.time.toFixed(1), 14, ch - 14);
      ctx.strokeStyle = '#f0f'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(lu.x * S + ox, lu.y * S + oy, S * 0.8, 0, 6.3); ctx.stroke();
    }

    if (ui.hud) drawHud(game, time);

    if (ui.blackout > 0) {
      ctx.fillStyle = 'rgba(0,0,0,' + Math.min(1, ui.blackout) + ')'; ctx.fillRect(0, 0, cw, ch);
    }
  }

  L.Render = {
    init: init, resize: resize, draw: draw, opts: opts,
    resetCamera: function () { cam.set = false; },
    scale: function () { return S; },
    // for the checks: what the camera shows, in tiles
    view: function () { return { tile: S, wide: cw / S, tall: ch / S, squares: squareCount, glow: glowR }; }
  };
})();
