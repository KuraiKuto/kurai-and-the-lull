/* Kurai and the Lull — the creature.
   The Lull is blind. It knows only what it hears:
     drift        wandering between rooms
     investigate  walking to a sound
     hunt         rushing to a loud or very close sound; the longer it hears Kurai, the faster it gets
     track        following the trail Kurai left, faster than Kurai walks, from the place it heard something
                  to wherever the trail ends
     search       circling the last place it heard, or the end of the trail, then giving up
   No drawing or audio in this file. */
(function () {
  'use strict';
  var L = window.LULL = window.LULL || {};

  function Lull(game) {
    var C = L.CFG.lull, lv = game.level;
    this.game = game;
    this.x = lv.lullStart.x; this.y = lv.lullStart.y;
    this.face = Math.PI / 2;
    this.state = 'drift';
    this.wait = C.firstWait;   // pause before the next drift
    this.path = null; this.pi = 0;
    this.tx = this.x; this.ty = this.y;
    this.heat = 0;             // 0..1, grows while it keeps hearing loud sounds
    this.lastLoud = -99;
    this.lastHeard = -99;
    this.searchT = 0;
    this.sx = this.x; this.sy = this.y; // centre of the current search
    this.repath = 0;
    this.rush = false;          // hurrying to a bell that just rang
    this.moving = false;
    this.ti = 0;                // while tracking: the next mark of Kurai's trail (index into game.trail)
    this.loudKind = '';         // the last loud sound it heard: 'run' or 'crunch'
    this.trailed = false;       // it has followed the trail since it last lost Kurai
    this.chased = false;        // this alarm has been counted in stats.chases (one count from first sound to giving up)
    this.heardLoud = false;     // this alarm included running or swarf
    this.leaving = false;       // it has just given up a quiet search: the next place it drifts to is well away from Kurai
  }

  Lull.prototype.awareness = function () {
    return this.state === 'hunt' ? 2 : (this.state === 'drift' ? 0 : 1);
  };

  Lull.prototype.speed = function () {
    var C = L.CFG.lull, s;
    if (this.state === 'hunt') s = C.hunt + (C.huntMax - C.hunt) * this.heat;
    else if (this.state === 'investigate') s = this.rush ? C.rush : C.investigate;
    else if (this.state === 'search') s = C.search;
    else if (this.state === 'track') s = C.track;
    else s = C.drift;
    return s * (1 + C.perBell * this.game.bellsHeld);
  };

  Lull.prototype.goTo = function (x, y) {
    this.tx = x; this.ty = y;
    var p = this.game.level.findPath(this.x, this.y, x, y);
    if (p) {
      var lv = this.game.level;
      if (!lv.solid(Math.floor(x), Math.floor(y))) p.push({ x: x, y: y });
      this.path = p; this.pi = 0;
    } else {
      this.path = null;
    }
    return !!p;
  };

  Lull.prototype.setState = function (s) {
    if (this.state === s) return;
    var before = this.awareness();
    this.state = s;
    var after = this.awareness();
    if (s === 'track') this.trailed = true;
    if (s === 'hunt' || s === 'track') this.chase();
    if (s === 'drift') this.trailed = this.chased = this.heardLoud = false;
    if (after > before) this.game.emit('heard', { level: after });
    else if (after < before && after === 0) this.game.emit('calm', {});
  };

  // It is coming after Kurai: counted once for each alarm, however the alarm goes on.
  Lull.prototype.chase = function () {
    if (!this.chased) { this.chased = true; this.game.stats.chases++; }
  };

  // Called for every sound made in the foundry. Returns true if the Lull heard it.
  Lull.prototype.hear = function (n) {
    var C = L.CFG, lv = this.game.level;
    var d = Math.hypot(n.x - this.x, n.y - this.y);
    var reach = n.radius;
    if (reach < 100 && !lv.los(n.x, n.y, this.x, this.y)) reach *= C.noise.wallMuffle;
    if (d > reach) return false;

    var now = this.game.time;
    this.lastHeard = now;
    var loud = (n.kind === 'run' || n.kind === 'crunch');

    if (n.kind === 'ting') {
      // A bell rang somewhere. It goes to look, but it does not know it is being robbed yet.
      if (this.state !== 'hunt') { this.setState('investigate'); this.rush = true; }
    } else if (loud || (n.kind === 'walk' && d < C.lull.closeHunt) || this.state === 'hunt') {
      // loud, or a footstep right beside it (a switch click is never more than something to go and look at)
      if (loud) { this.lastLoud = now; this.loudKind = n.kind; this.heardLoud = true; }
      this.rush = false;
      this.setState('hunt');
    } else if (this.state === 'track') {
      return true;   // a quiet sound further along the trail it is already following: it keeps to the trail
    } else {
      this.rush = false;
      this.setState('investigate');
    }
    this.sx = n.x; this.sy = n.y;
    if (this.repath <= 0 || !this.path) {
      this.goTo(n.x, n.y);
      this.repath = 0.15;
    } else {
      this.tx = n.x; this.ty = n.y; this.pendingTarget = true;
    }
    this.wait = 0;
    return true;
  };

  Lull.prototype.pickDrift = function () {
    // Wander, but lean towards rooms a middling distance from Kurai,
    // so that the two keep meeting without the Lull ever simply knowing where Kurai is.
    // When it has just given up a quiet search it goes right away first: after the fright, room to breathe and to come out.
    var g = this.game, k = g.kurai, wps = g.level.waypoints, rng = g.rng, C = L.CFG.lull;
    var best = null, total = 0, weights = [], lean = this.leaving ? C.driftAway : C.driftNear;
    for (var i = 0; i < wps.length; i++) {
      var wp = wps[i];
      var dSelf = Math.hypot(wp.x - this.x, wp.y - this.y);
      var dK = Math.hypot(wp.x - k.x, wp.y - k.y);
      var wgt = dSelf < 5 ? 0 : (0.12 + Math.exp(-Math.pow((dK - lean) / C.driftSpread, 2)));
      if (this.leaving && dK < C.driftAway * 0.5) wgt = 0;
      weights.push(wgt); total += wgt;
    }
    this.leaving = false;
    var r = rng() * total;
    for (var j = 0; j < wps.length; j++) {
      r -= weights[j];
      if (r <= 0) { best = wps[j]; break; }
    }
    best = best || wps[Math.floor(rng() * wps.length)];
    if (!this.goTo(best.x, best.y)) this.wait = 0.5;
  };

  Lull.prototype.pickSearchPoint = function () {
    var g = this.game, lv = g.level, rng = g.rng;
    for (var i = 0; i < 10; i++) {
      var a = rng() * Math.PI * 2, d = 1 + rng() * 2.2;
      var x = this.sx + Math.cos(a) * d, y = this.sy + Math.sin(a) * d;
      if (lv.solid(Math.floor(x), Math.floor(y))) continue;
      var p = lv.findPath(this.x, this.y, x, y);
      if (p && p.length <= 8) { this.goTo(x, y); return; }
    }
    this.path = null; this.wait = 0.6;
  };

  // It has reached the place a sound came from. Kurai walked there, or away from there: is the trail still fresh?
  // It takes the newest mark within reach, so it never follows a loop the long way round.
  Lull.prototype.findTrail = function () {
    var C = L.CFG.lull, g = this.game, lv = g.level, tr = g.trail, k = g.kurai;
    for (var i = tr.length - 1; i >= 0; i--) {
      var c = tr[i];
      if (g.time - c.t > C.trailLife) break;
      if (Math.hypot(c.x - this.x, c.y - this.y) > C.trailFind || !lv.los(this.x, this.y, c.x, c.y)) continue;
      if (i === tr.length - 1 && k.hidden) {
        // the trail ends right here, under a bell: there is nothing to follow, only a place to circle
        this.sx = c.x; this.sy = c.y;
        this.trailed = true; this.chase();
        g.emit('trailEnd', {});
        return false;
      }
      this.ti = i;
      this.rush = false;
      this.setState('track');
      this.goTo(c.x, c.y);
      g.emit('trail', {});
      return true;
    }
    return false;
  };

  Lull.prototype.arrived = function () {
    var C = L.CFG.lull, g = this.game;
    this.path = null;
    if (this.state === 'drift') {
      this.wait = 1 + g.rng() * 1.8;
    } else if (this.state === 'investigate') {
      if (this.findTrail()) return;
      this.setState('search'); this.searchT = this.rush ? C.huntSearchTime : C.searchTime; this.wait = 0.8; this.rush = false;
    } else if (this.state === 'hunt') {
      if (g.time - this.lastHeard > 0.5) {
        if (this.findTrail()) return;
        this.setState('search'); this.searchT = C.huntSearchTime; this.wait = 0.5;
      }
    } else if (this.state === 'search') {
      this.wait = 0.5 + g.rng() * 0.6;
    }
  };

  // The trail has been broken off under it (only the test helpers can do that, by moving Kurai): it circles where it is.
  Lull.prototype.lostTrail = function () {
    if (this.state !== 'track') return;
    this.path = null; this.sx = this.x; this.sy = this.y;
    this.setState('search'); this.searchT = L.CFG.lull.searchTime; this.wait = 0.5;
  };

  // One tick along Kurai's trail. Returns true while there is trail left to follow.
  Lull.prototype.followTrail = function (dt) {
    var C = L.CFG.lull, g = this.game, lv = g.level, tr = g.trail, k = g.kurai, i;
    // where the trail doubles back on itself it steps across to the newer part
    for (i = tr.length - 1; i > this.ti; i--) {
      if (Math.hypot(tr[i].x - this.x, tr[i].y - this.y) < 0.8 && lv.los(this.x, this.y, tr[i].x, tr[i].y)) { this.ti = i; break; }
    }
    var left = this.speed() * dt;
    while (left > 0) {
      var p = this.ti < tr.length ? tr[this.ti] : (k.hidden ? null : k);   // past the last mark there is only Kurai
      if (!p) break;
      var dx = p.x - this.x, dy = p.y - this.y, d = Math.sqrt(dx * dx + dy * dy);
      if (d <= left) {
        this.x = p.x; this.y = p.y; left -= d;
        if (this.ti < tr.length) this.ti++; else left = 0;
      } else {
        this.x += dx / d * left; this.y += dy / d * left;
        var want = Math.atan2(dy, dx), diff = want - this.face;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.face += diff * Math.min(1, dt * 6);
        left = 0;
      }
      this.moving = true;
    }
    if (this.ti >= tr.length && k.hidden) {
      // The trail stops at a resting bell. It circles the place, then gives up.
      this.sx = this.x; this.sy = this.y;
      this.setState('search'); this.searchT = C.huntSearchTime; this.wait = 0.5;
      g.emit('trailEnd', {});
      return false;
    }
    return true;
  };

  Lull.prototype.update = function (dt) {
    var C = L.CFG.lull, g = this.game;
    this.repath -= dt;
    if (this.pendingTarget && this.repath <= 0) {
      this.pendingTarget = false;
      this.goTo(this.tx, this.ty);
      this.repath = 0.15;
    }

    // The longer it keeps hearing loud sounds, the faster it comes.
    if (this.state === 'hunt' && g.time - this.lastLoud < 1.0) this.heat = Math.min(1, this.heat + dt / C.heatUp);
    else this.heat = Math.max(0, this.heat - dt / C.heatDown);

    if (this.state === 'search') {
      this.searchT -= dt;
      if (this.searchT <= 0) {
        // It gives up. If all it had was a trail or a quiet sound, it goes right away; if it heard running or
        // swarf, it stays about.
        this.leaving = !this.heardLoud;
        this.setState('drift'); this.path = null; this.wait = 0.4;
      }
    }

    this.moving = false;
    if (this.state === 'track' && !(this.path && this.pi < this.path.length)) {
      this.path = null;
      this.followTrail(dt);
      return;
    }
    if (this.path && this.pi < this.path.length) {
      var left = this.speed() * dt;
      while (left > 0 && this.pi < this.path.length) {
        var p = this.path[this.pi];
        var dx = p.x - this.x, dy = p.y - this.y, d = Math.sqrt(dx * dx + dy * dy);
        if (d <= left) {
          this.x = p.x; this.y = p.y; left -= d; this.pi++;
        } else {
          this.x += dx / d * left; this.y += dy / d * left;
          var want = Math.atan2(dy, dx), diff = want - this.face;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          this.face += diff * Math.min(1, dt * 6);
          left = 0;
        }
        this.moving = true;
      }
      if (this.pi >= this.path.length) { if (this.state === 'track') this.path = null; else this.arrived(); }
    } else if (this.wait > 0) {
      this.wait -= dt;
    } else if (this.state === 'drift') {
      this.pickDrift();
    } else if (this.state === 'search') {
      this.pickSearchPoint();
    } else {
      // It was going somewhere it could not reach, or has nothing left to follow: the trail, if there is one.
      this.arrived();
      if (this.state === 'hunt' && !this.findTrail()) { this.setState('search'); this.searchT = C.huntSearchTime; }
    }
  };

  L.Lull = Lull;
})();
