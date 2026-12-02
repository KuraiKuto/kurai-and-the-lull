/* Kurai and the Lull — the map of Thrumwell Bell Foundry.
   One character = one tile. Edit the drawing below and reload.

   #  wall                 .  floor               ~  bronze swarf (crunches underfoot)
   K  Kurai starts here    G  yard gate (exit)    B  resting bell (hiding place)
   1  Dawn bell            2  Noon bell           3  Dusk bell
   b  spare battery        C  crate               P  casting pit
   F  furnace              W  workbench                                              */
(function () {
  'use strict';
  var L = window.LULL = window.LULL || {};

  var ROWS = [
    "############################################################",
    "############################################################",
    "######################.W.........B...C######################",
    "######################........2.......#######B##############",
    "###..........#########...................~~...........######",
    "###.b.CC.....#########.............~..................######",
    "###...C...................FFFFFFFF~~~~##############..######",
    "###...............................~...##############..######",
    "###.~~.......#########................##############.~######",
    "###..........#########..~............B##############..######",
    "###.......C..#########...........WW...#############B..######",
    "###........B.#########B...............##############..######",
    "###CC........#############..########################..######",
    "#####..###################..########################..######",
    "#####..###################~.########################..######",
    "#####..###################..###################..........B##",
    "#####..###################..###################...........##",
    "#####..###################..###################..WW.......##",
    "#####..############.....................C######...........##",
    "##B........B#######.B............~~......######.......BW..##",
    "##C.........#######...............~......######........W~~##",
    "##..........#######.....#..........#.....######......~~W~~##",
    "#########...#######.........P..P.........######..........3##",
    "##..........###B###......~~................~.........~~W~~##",
    "##........~~..............~......B.....................W~~##",
    "##...............~...................~~..###B##........W..##",
    "##.~~##############.........P..P......~..######...........##",
    "##........CC#######.....#..........#.....######..WW.......##",
    "##......~...#######..~~..................######.B.........##",
    "##.......1..#######..........~.........B.######...........##",
    "##.........B#######CC....................###########..######",
    "##B.........#################..#####################..######",
    "######..#####################..#####################..######",
    "######..#####################~.#####################..######",
    "######..B####################..#####################..######",
    "######..#####################..###########........C......###",
    "######..################CC..........######.............b.###",
    "######..################C.........*.######....CC.........###",
    "######......~~................................C......~...###",
    "######.......................K...........................###",
    "###############B########............######.......~~......###",
    "########################..........CC######.B...........CC###",
    "#############################GG#############################",
    "############################################################"
  ];

  var T = L.T = { FLOOR: 0, WALL: 1, SWARF: 2, CRATE: 3, PIT: 4, FURNACE: 5, BENCH: 6, HIDE: 7, GATE: 8 };
  var CODE = { '#': T.WALL, '~': T.SWARF, 'C': T.CRATE, 'P': T.PIT, 'F': T.FURNACE, 'W': T.BENCH, 'B': T.HIDE, '*': T.HIDE, 'G': T.GATE };

  var BELLS = {
    '1': { id: 'dawn', name: 'Dawn bell', color: '#f2b49c', freq: 587.33 },
    '2': { id: 'noon', name: 'Noon bell', color: '#f5d76e', freq: 739.99 },
    '3': { id: 'dusk', name: 'Dusk bell', color: '#9db4e8', freq: 880.0 }
  };

  var w = ROWS[0].length, h = ROWS.length;
  var tiles = new Uint8Array(w * h);
  var punchedBell, bells = [], batteries = [], hides = [], gates = [], start = { x: 1.5, y: 1.5 };

  for (var y = 0; y < h; y++) {
    if (ROWS[y].length !== w) throw new Error('Map row ' + y + ' has the wrong length');
    for (var x = 0; x < w; x++) {
      var ch = ROWS[y][x];
      tiles[y * w + x] = CODE[ch] || T.FLOOR;
      if (BELLS[ch]) {
        var b = BELLS[ch];
        bells.push({ x: x + 0.5, y: y + 0.5, id: b.id, name: b.name, color: b.color, freq: b.freq, order: +ch });
      } else if (ch === 'b') batteries.push({ x: x + 0.5, y: y + 0.5 });
      else if (ch === 'B' || ch === '*') {
        var hide = { x: x + 0.5, y: y + 0.5, tx: x, ty: y };
        hides.push(hide);
        if (ch === '*') punchedBell = hide;
      } else if (ch === 'G') gates.push({ x: x + 0.5, y: y + 0.5 });
      else if (ch === 'K') start = { x: x + 0.5, y: y + 0.5 };
    }
  }
  bells.sort(function (a, b) { return a.order - b.order; });

  var gate = { x: 0, y: 0 };
  gates.forEach(function (g) { gate.x += g.x / gates.length; gate.y += g.y / gates.length; });

  function tileAt(tx, ty) {
    if (tx < 0 || ty < 0 || tx >= w || ty >= h) return T.WALL;
    return tiles[ty * w + tx];
  }
  function solid(tx, ty) {
    var t = tileAt(tx, ty);
    return t === T.WALL || t === T.CRATE || t === T.PIT || t === T.FURNACE || t === T.BENCH || t === T.HIDE;
  }
  // Walls and furnaces stop light and dull sound. Low things do not.
  function opaque(tx, ty) {
    var t = tileAt(tx, ty);
    return t === T.WALL || t === T.FURNACE;
  }

  // Distance from (ox,oy) along (dx,dy) to the first opaque tile, at most maxDist.
  function raycast(ox, oy, dx, dy, maxDist) {
    var tx = Math.floor(ox), ty = Math.floor(oy);
    var stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1;
    var invX = dx !== 0 ? Math.abs(1 / dx) : 1e9, invY = dy !== 0 ? Math.abs(1 / dy) : 1e9;
    var tMaxX = dx !== 0 ? ((dx > 0 ? tx + 1 - ox : ox - tx) * invX) : 1e9;
    var tMaxY = dy !== 0 ? ((dy > 0 ? ty + 1 - oy : oy - ty) * invY) : 1e9;
    var t = 0;
    for (var i = 0; i < 64; i++) {
      if (tMaxX < tMaxY) { t = tMaxX; tMaxX += invX; tx += stepX; }
      else { t = tMaxY; tMaxY += invY; ty += stepY; }
      if (t >= maxDist) return maxDist;
      if (opaque(tx, ty)) return t;
    }
    return maxDist;
  }

  function los(ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay, d = Math.sqrt(dx * dx + dy * dy);
    if (d < 1e-6) return true;
    return raycast(ax, ay, dx / d, dy / d, d) >= d - 1e-6;
  }

  // Breadth-first path over tiles, 8 directions, no cutting corners.
  // Returns tile centres from the tile after the start to the goal, or null.
  // avoidSwarf: treat swarf as blocked (used by the test bot, which looks where it walks).
  // If the goal tile is solid (a resting bell), the path stops on a tile beside it.
  var prev = new Int32Array(w * h), queue = new Int32Array(w * h);
  var NX = [1, -1, 0, 0, 1, 1, -1, -1], NY = [0, 0, 1, -1, 1, -1, 1, -1];
  function findPath(sx, sy, gx, gy, avoidSwarf) {
    var stx = Math.floor(sx), sty = Math.floor(sy), gtx = Math.floor(gx), gty = Math.floor(gy);
    if (solid(stx, sty)) return null;
    var goalSolid = solid(gtx, gty);
    prev.fill(-1);
    var s = sty * w + stx, head = 0, tail = 0, found = -1;
    prev[s] = s; queue[tail++] = s;
    while (head < tail) {
      var c = queue[head++], cx = c % w, cy = (c - cx) / w;
      if (goalSolid ? (Math.abs(cx - gtx) + Math.abs(cy - gty) === 1) : (cx === gtx && cy === gty)) { found = c; break; }
      for (var i = 0; i < 8; i++) {
        var nx = cx + NX[i], ny = cy + NY[i];
        if (solid(nx, ny)) continue;
        if (avoidSwarf && tiles[ny * w + nx] === T.SWARF && !(nx === gtx && ny === gty)) continue;
        if (i >= 4 && (solid(cx + NX[i], cy) || solid(cx, cy + NY[i]))) continue;
        // ...and a careful walker does not squeeze past the corner of a swarf patch either
        if (i >= 4 && avoidSwarf && (tiles[cy * w + cx + NX[i]] === T.SWARF || tiles[(cy + NY[i]) * w + cx] === T.SWARF)) continue;
        var n = ny * w + nx;
        if (prev[n] !== -1) continue;
        prev[n] = c; queue[tail++] = n;
      }
    }
    if (found < 0) return null;
    var path = [];
    for (var p = found; p !== s; p = prev[p]) path.push({ x: (p % w) + 0.5, y: Math.floor(p / w) + 0.5 });
    path.reverse();
    return path;
  }

  function pathLength(path, sx, sy) {
    var d = 0, px = sx, py = sy;
    for (var i = 0; i < path.length; i++) {
      d += Math.hypot(path[i].x - px, path[i].y - py);
      px = path[i].x; py = path[i].y;
    }
    return d;
  }

  L.Level = {
    w: w, h: h, tiles: tiles, rows: ROWS,
    bells: bells, batteries: batteries, hides: hides, punchedBell: punchedBell, gate: gate, gates: gates, start: start,
    // Room names (used by the map overview: index.html?debug=1&map=1).
    rooms: [
      { name: 'Yard', x: 30, y: 37.2 }, { name: 'Casting hall', x: 30, y: 24.5 },
      { name: 'Pattern store', x: 7, y: 20.5 }, { name: 'Sand store', x: 8, y: 8.5 },
      { name: 'Furnace room', x: 25.5, y: 8.5 }, { name: 'Tuning room', x: 51, y: 22.5 },
      { name: 'Clapper shop', x: 49, y: 38.5 }
    ],
    // Where the Lull begins, and the places it drifts between.
    lullStart: { x: 30.5, y: 9.5 },
    waypoints: [
      { x: 29.5, y: 38.5 }, { x: 26.5, y: 40.5 },                       // yard
      { x: 29.5, y: 24.5 }, { x: 22.5, y: 20.5 }, { x: 38.5, y: 28.5 }, // casting hall
      { x: 3.5, y: 24.5 }, { x: 10.5, y: 20.5 }, { x: 6.5, y: 29.5 },   // pattern store
      { x: 8.5, y: 8.5 },                                                // sand store
      { x: 30.5, y: 9.5 }, { x: 24.5, y: 3.5 }, { x: 36.5, y: 3.5 },    // furnace room
      { x: 45.5, y: 4.5 }, { x: 52.5, y: 11.5 },                         // north-east passage
      { x: 52.5, y: 22.5 }, { x: 49.5, y: 19.5 }, { x: 54.5, y: 28.5 }, // tuning room
      { x: 48.5, y: 39.5 }, { x: 54.5, y: 37.5 },                        // clapper shop
      { x: 14.5, y: 38.5 }, { x: 6.5, y: 35.5 }                          // south-west passage
    ],
    // Roof lanterns: where moonlight falls on the floor (x, y = top-left corner, in tiles). Drawing only.
    moon: [
      { x: 31.3, y: 36.4, w: 2.6, h: 1.7 },                                   // yard
      { x: 28.4, y: 23.4, w: 3.2, h: 2.2 }, { x: 21.3, y: 23.3, w: 2.6, h: 1.7 }, { x: 36.6, y: 22.3, w: 2.6, h: 1.7 }, // casting hall
      { x: 4.4, y: 27.6, w: 2.6, h: 1.7 }, { x: 5.4, y: 20.2, w: 2.6, h: 1.6 }, // pattern store
      { x: 7.4, y: 8.6, w: 2.6, h: 1.7 },                                     // sand store
      { x: 23.5, y: 6.3, w: 2.2, h: 1.6 }, { x: 34.6, y: 8.3, w: 2.4, h: 1.6 }, // furnace room
      { x: 48.6, y: 20.4, w: 2.6, h: 1.7 },                                   // tuning room
      { x: 49.4, y: 37.6, w: 2.6, h: 1.7 },                                   // clapper shop
      { x: 45.2, y: 4.2, w: 2.4, h: 1.5 }, { x: 16.2, y: 38.2, w: 2.4, h: 1.5 } // the two long passages
    ],
    tileAt: tileAt, solid: solid, opaque: opaque,
    raycast: raycast, los: los, findPath: findPath, pathLength: pathLength
  };
})();
