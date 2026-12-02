/* Kurai and the Lull — the rules of one run.
   Pure logic: no drawing, no audio, no DOM. main.js feeds it input and reads its events;
   tools/sim.js runs it without a browser to check the balance. */
(function () {
  'use strict';
  var L = window.LULL = window.LULL || {};

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function Game(seed) {
    var lv = L.Level;
    this.level = lv;
    this.seed = seed >>> 0;
    this.rng = mulberry32(this.seed);
    this.time = 0;
    this.state = 'play';        // 'play' | 'caught' | 'escaped'
    this.caughtBy = '';         // 'touch' | 'hide'
    this.events = [];
    this.rings = [];            // sounds, kept a moment so they can be drawn
    this.trail = [];            // where Kurai has walked, oldest first: { x, y, t }. The Lull can follow it (lull.js)

    this.kurai = {
      x: lv.start.x, y: lv.start.y, face: -Math.PI / 2,
      moving: false, running: false, speed: 0,
      hidden: false, hideIdx: -1, hideT: 0, outX: 0, outY: 0,
      stepAcc: 0, tileKey: -1, animT: 0,
      lightOn: true, battery: 1,
      loudness: 0               // 0 silent, 1 walking, 2 running/crunching — for the HUD
    };
    this.bells = lv.bells.map(function (b) {
      return { x: b.x, y: b.y, id: b.id, name: b.name, color: b.color, freq: b.freq, taken: false };
    });
    this.batteries = lv.batteries.map(function (b) { return { x: b.x, y: b.y, taken: false }; });
    this.bellsHeld = 0;
    this.pinLights = 0;
    this.nearHide = -1;         // index of the resting bell Kurai could slip under right now
    this.atGate = false;
    this.gateNag = 0;
    // chases: how many times the Lull came after Kurai (followed the trail or hunted a sound), from first sound to giving up
    this.stats = { hides: 0, hiddenTime: 0, heard: 0, hunts: 0, chases: 0, closest: 99, steps: 0, loudSteps: 0 };
    this.lull = new L.Lull(this);
  }

  Game.prototype.emit = function (type, data) {
    data = data || {}; data.type = type;
    this.events.push(data);
    if (type === 'heard') { this.stats.heard++; if (data.level === 2) this.stats.hunts++; }
  };

  // A sound. The ring that is drawn has the size the sound really carries (render.js cuts it where walls dull it);
  // a lifted bell is heard everywhere, so its ring simply leaves the screen.
  Game.prototype.noise = function (x, y, radius, kind, quiet) {
    var heard = this.lull.hear({ x: x, y: y, radius: radius, kind: kind });
    var everywhere = radius >= 100;
    this.rings.push({ x: x, y: y, r: everywhere ? 40 : radius, kind: kind, age: 0, life: everywhere ? 1.3 : 0.7, heard: heard, everywhere: everywhere });
    this.emit('noise', { kind: kind, x: x, y: y, heard: heard, quiet: !!quiet });
  };

  // Kurai's trail: one mark every half tile walked. Nothing is added while Kurai is under a bell.
  Game.prototype.leaveTrail = function () {
    var k = this.kurai, tr = this.trail, last = tr[tr.length - 1];
    var d = last ? Math.hypot(k.x - last.x, k.y - last.y) : 0;
    if (d > 1.5) { tr.length = 0; this.lull.lostTrail(); last = null; }   // Kurai was moved by hand (a test): no trail leads here
    if (!last || d >= 0.5) tr.push({ x: k.x, y: k.y, t: this.time });
  };

  Game.prototype.runRadius = function () {
    return L.CFG.noise.run + L.CFG.noise.runPerBell * this.bellsHeld;
  };

  function resolve(lv, o, r) {
    var x0 = Math.floor(o.x - r), x1 = Math.floor(o.x + r), y0 = Math.floor(o.y - r), y1 = Math.floor(o.y + r);
    for (var ty = y0; ty <= y1; ty++) {
      for (var tx = x0; tx <= x1; tx++) {
        if (!lv.solid(tx, ty)) continue;
        var cx = Math.max(tx, Math.min(o.x, tx + 1)), cy = Math.max(ty, Math.min(o.y, ty + 1));
        var dx = o.x - cx, dy = o.y - cy, d2 = dx * dx + dy * dy;
        if (d2 < r * r && d2 > 1e-10) {
          var d = Math.sqrt(d2);
          o.x += dx / d * (r - d); o.y += dy / d * (r - d);
        }
      }
    }
  }

  Game.prototype.findHide = function () {
    var k = this.kurai, hs = this.level.hides, best = -1, bd = L.CFG.kurai.hideReach;
    for (var i = 0; i < hs.length; i++) {
      var d = Math.hypot(hs[i].x - k.x, hs[i].y - k.y);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  };

  // The resting bell Kurai would reach soonest on foot, and the way there: what the teal ring points along.
  // While Kurai can hear where the Lull is, a bell that the Lull would reach first, or that lies past the Lull,
  // counts as a long way round: the ring must not send Kurai into its arms.
  Game.prototype.refuge = function () {
    var C = L.CFG, lv = this.level, k = this.kurai, lu = this.lull, hs = lv.hides;
    var dl = Math.hypot(lu.x - k.x, lu.y - k.y), audible = dl < C.lull.hearRange, tooNear = Math.min(3, dl * 0.75);
    var best = -1, bd = 1e9, bp = null;
    for (var i = 0; i < hs.length; i++) {
      if (Math.hypot(hs[i].x - k.x, hs[i].y - k.y) > 16) continue;
      var p = lv.findPath(k.x, k.y, hs[i].x, hs[i].y);
      if (!p) continue;
      var d = lv.pathLength(p, k.x, k.y), risky = false;
      if (audible) {
        for (var j = 0; j < p.length && !risky; j++) risky = Math.hypot(p[j].x - lu.x, p[j].y - lu.y) < tooNear;
        if (!risky && lu.state !== 'drift') {
          var lp = lv.findPath(lu.x, lu.y, hs[i].x, hs[i].y);
          risky = !!lp && lv.pathLength(lp, lu.x, lu.y) / lu.speed() < d / C.kurai.walk + 0.8;
        }
      }
      if (risky) d += 12;
      if (d < bd) { bd = d; best = i; bp = p; }
    }
    return { idx: best, path: bp, d: bd };
  };

  Game.prototype.catchKurai = function (how) {
    if (this.state !== 'play') return;
    this.state = 'caught'; this.caughtBy = how;
    this.emit('caught', { how: how });
  };

  // inp: { mx, my, run, act, light }  — mx/my in -1..1, act/light true only on the tick they were pressed.
  Game.prototype.update = function (dt, inp) {
    if (this.state !== 'play') return;
    var C = L.CFG, lv = this.level, T = L.T, k = this.kurai, lu = this.lull;
    this.time += dt;
    k.animT += dt;

    for (var i = this.rings.length - 1; i >= 0; i--) {
      this.rings[i].age += dt;
      if (this.rings[i].age > this.rings[i].life) this.rings.splice(i, 1);
    }

    // ---- Flashlight
    if (inp.light && !k.hidden) {
      if (k.battery > 0) {
        k.lightOn = !k.lightOn;
        this.emit('light', { on: k.lightOn });
        this.noise(k.x, k.y, C.noise.click, 'click');
      } else {
        // a dead switch still clicks (main.js plays the dead-switch sound for it)
        this.noise(k.x, k.y, C.noise.click, 'click', true);
        this.emit('lightDead', {});
      }
    }
    if (k.lightOn && !k.hidden) {
      var before = k.battery;
      k.battery = Math.max(0, k.battery - dt / C.light.life);
      if (before >= C.light.low && k.battery < C.light.low) this.emit('batteryLow', {});
      if (k.battery <= 0) { k.lightOn = false; this.emit('batteryOut', {}); }
    }

    // ---- Hiding
    if (k.hidden) {
      var hiddenBefore = k.hideT;
      k.hideT += dt;
      this.stats.hiddenTime += dt;
      k.moving = false; k.running = false; k.loudness = 0;
      if (inp.act && k.hideT > C.kurai.hideSettle) {
        k.hidden = false; k.x = k.outX; k.y = k.outY; k.hideIdx = -1; k.stepAcc = 0;
        if (this.pinLights < 4) this.pinLights = 0;
        this.emit('unhide', {});
      } else if (lv.hides[k.hideIdx] === lv.punchedBell && this.pinLights < 4) {
        if (inp.light) {
          this.emit('pinLight', { count: ++this.pinLights });
        } else if (!this.pinLights && hiddenBefore < 6 && k.hideT >= 6) {
          this.emit('inscription');
        }
      }
    } else {
      this.nearHide = this.findHide();
      if (inp.act && this.nearHide >= 0) {
        var hs = lv.hides[this.nearHide];
        var dl = Math.hypot(lu.x - k.x, lu.y - k.y);
        if (lu.state === 'hunt' && dl < C.lull.tooCloseToHide) {
          this.catchKurai('hide');
          return;
        }
        k.outX = k.x; k.outY = k.y;
        this.trail.push({ x: k.x, y: k.y, t: this.time }); // the trail ends exactly where Kurai went under
        k.face = Math.atan2(k.y - hs.y, k.x - hs.x); // looking out the way Kurai came in
        k.hidden = true; k.hideIdx = this.nearHide; k.hideT = 0;
        k.x = hs.x; k.y = hs.y;
        k.moving = false; k.running = false; k.loudness = 0;
        this.stats.hides++;
        this.emit('hide', {});
      }
    }

    // ---- Moving
    if (!k.hidden) {
      var mx = inp.mx || 0, my = inp.my || 0, mag = Math.sqrt(mx * mx + my * my);
      if (mag > 1) { mx /= mag; my /= mag; mag = 1; }
      if (mag > 0.15) {
        var running = !!inp.run;
        var sp = running ? C.kurai.run : C.kurai.walk * Math.max(0.55, mag);
        var ox = k.x, oy = k.y;
        k.x += mx / mag * sp * dt; resolve(lv, k, C.kurai.r);
        k.y += my / mag * sp * dt; resolve(lv, k, C.kurai.r);
        var moved = Math.hypot(k.x - ox, k.y - oy);
        k.moving = moved > sp * dt * 0.2;
        k.running = running && k.moving;
        k.speed = moved / dt;

        var want = Math.atan2(my, mx), diff = want - k.face;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        k.face += diff * Math.min(1, dt * 12);

        // Footsteps are the sound. One step every stepWalk / stepRun tiles.
        var tx = Math.floor(k.x), ty = Math.floor(k.y), key = ty * lv.w + tx;
        var onSwarf = lv.tileAt(tx, ty) === T.SWARF;
        var stepNow = false;
        if (key !== k.tileKey) {
          k.tileKey = key;
          if (onSwarf) stepNow = true; // the first paw on swarf always crunches
        }
        k.stepAcc += moved;
        if (k.stepAcc >= (k.running ? C.kurai.stepRun : C.kurai.stepWalk)) stepNow = true;
        if (stepNow && k.moving) {
          k.stepAcc = 0;
          this.stats.steps++;
          // swarf crunches at any pace; sprinting over it is no quieter than sprinting on stone
          if (onSwarf) { this.stats.loudSteps++; this.noise(k.x, k.y, k.running ? Math.max(C.noise.crunch, this.runRadius()) : C.noise.crunch, 'crunch'); }
          else if (k.running) { this.stats.loudSteps++; this.noise(k.x, k.y, this.runRadius(), 'run'); }
          else this.noise(k.x, k.y, C.noise.walk, 'walk');
        }
        k.loudness = !k.moving ? 0 : ((k.running || onSwarf) ? 2 : 1);
      } else {
        k.moving = false; k.running = false; k.speed = 0; k.loudness = 0;
      }
      this.leaveTrail();

      // ---- Picking things up
      for (var b = 0; b < this.bells.length; b++) {
        var bell = this.bells[b];
        if (!bell.taken && Math.hypot(bell.x - k.x, bell.y - k.y) < C.kurai.pick) {
          bell.taken = true; this.bellsHeld++;
          this.emit('bell', { index: b, id: bell.id, name: bell.name, freq: bell.freq, held: this.bellsHeld });
          this.noise(bell.x, bell.y, C.noise.ting, 'ting');
        }
      }
      for (var c = 0; c < this.batteries.length; c++) {
        var cell = this.batteries[c];
        if (!cell.taken && Math.hypot(cell.x - k.x, cell.y - k.y) < C.kurai.pick) {
          cell.taken = true;
          var wasOut = k.battery <= 0;
          k.battery = Math.min(1, k.battery + C.light.cell);
          if (wasOut) k.lightOn = true;
          this.emit('battery', {});
        }
      }

      // ---- The gate
      var onGate = lv.tileAt(Math.floor(k.x), Math.floor(k.y)) === T.GATE;
      this.atGate = onGate;
      this.gateNag -= dt;
      if (onGate) {
        if (this.bellsHeld >= this.bells.length) {
          this.state = 'escaped';
          this.emit('escaped', {});
          return;
        } else if (this.gateNag <= 0) {
          this.gateNag = 6;
          this.emit('needBells', { left: this.bells.length - this.bellsHeld });
        }
      }
    }

    // ---- The Lull
    lu.update(dt);
    var dist = Math.hypot(lu.x - k.x, lu.y - k.y);
    if (dist < this.stats.closest) this.stats.closest = dist;
    if (!k.hidden && dist < C.lull.touch) this.catchKurai('touch');
  };

  L.Game = Game;
})();
