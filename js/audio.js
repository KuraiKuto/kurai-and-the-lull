/* Kurai and the Lull — sound.
   Everything is made in the browser with the Web Audio API: there are no sound files yet.

   What the player should hear:
     the foundry    a big, hard, empty room: every sound Kurai makes comes back from the walls a moment later.
                    Air through the broken roof, a drip, iron ticking as it cools, a chain, a timber.
     Kurai          paws on stone (soft), running (claws, and the carried bells jingle), bronze swarf (it snaps and rings).
     the bells      each small bell hums on its own note and gets louder as Kurai nears it; lifted, it rings through the building.
     the Lull       it hums two notes to itself, over and over, like a lullaby. That is how you know it has not heard you.
                    When it hears something the humming stops: silence, and now and then a breath drawn in.
                    When it hunts, the two notes close up, speed up and shake.
     the lull       it swallows sound. As it nears, the echo dies, the room goes dull, and Kurai's heart is what is left.
     under a bell   the world is on the other side of an inch of bronze: dull, small, and the bronze sings faintly with
                    whatever passes. Kurai breathes — and holds that breath while the Lull is close.
   When it catches Kurai, everything simply stops.

   Nothing here is louder for longer than a bell: there is no steady hiss anywhere.
   Low notes carry overtones on purpose, so that they are still heard on a phone or a laptop speaker.
   tools/soundcheck.html plays each sound on its own and measures them. */
(function () {
  'use strict';
  var L = window.LULL = window.LULL || {};

  // LEVEL: how loud the whole game is. Set by measurement (tools/soundcheck.html, "lufs"): a quiet walk through the
  // hall sits about ten below an ordinary video, a hunt about level with one. The loud single sounds (swarf, a lifted
  // bell) were turned down by as much as this was turned up, so they still top out just under full scale.
  var LEVEL = 2.8;
  var ctx = null, offline = false, muted = false, level = LEVEL, playing = false;
  var master, roomIn, muffle, roomOut, verb, verbSend, shellGate, selfBus, bellBus, fxIn, fxOcc, fxPan;
  var white, pink, lull = null, hums = [], bed = null;
  var ambT = 4, beatT = 0, breathT = 1.2, breathIn = true, holding = false, side = 1, sniffT = 1, clock = 0;

  function now() { return ctx.currentTime; }
  function ready() { return !!ctx && (offline || ctx.state === 'running'); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp01(x) { return x < 0 ? 0 : (x > 1 ? 1 : x); }

  // ------------------------------------------------------------------ building blocks

  function noiseBuffer(soft) {
    var len = Math.floor(ctx.sampleRate * 2.5), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    var b0 = 0, b1 = 0, b2 = 0, i, w;
    for (i = 0; i < len; i++) {
      w = Math.random() * 2 - 1;
      if (!soft) { d[i] = w; continue; }
      // "pink" noise: as much low as high, like air and cloth rather than like a tap running
      b0 = 0.99765 * b0 + w * 0.0990460; b1 = 0.96300 * b1 + w * 0.2965164; b2 = 0.57000 * b2 + w * 1.0526913;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.22;
    }
    return buf;
  }

  // The foundry itself: what a clap sounds like in a long stone hall with an iron roof.
  function hallImpulse() {
    var sr = ctx.sampleRate, len = Math.floor(sr * 3.0), buf = ctx.createBuffer(2, len, sr);
    for (var c = 0; c < 2; c++) {
      var d = buf.getChannelData(c), y = 0, i, t;
      for (i = 0; i < len; i++) {
        t = i / sr;
        var a = 0.05 + 0.55 * Math.exp(-t / 0.5);          // the high end dies first
        y += a * ((Math.random() * 2 - 1) - y);
        d[i] = y * Math.exp(-t / 0.42) * Math.min(1, t / 0.012);
      }
      for (i = 0; i < 7; i++) {                             // the first few walls, each on its own
        var at = Math.floor(sr * (0.017 + i * 0.019 + Math.random() * 0.012));
        d[at] += (Math.random() < 0.5 ? -1 : 1) * (0.55 - i * 0.06);
      }
    }
    return buf;
  }

  function gainNode(v) { var g = ctx.createGain(); g.gain.value = v; return g; }
  function filter(type, f, q) { var n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; }
  function panner() {
    if (ctx.createStereoPanner) return ctx.createStereoPanner();
    var g = ctx.createGain(); g.pan = { value: 0, setTargetAtTime: function () {} }; return g;
  }
  function loop(buf) { var s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(0, Math.random() * 2); return s; }
  function osc(type, f) { var o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o; }

  function out(node, dest, pan) {
    if (pan && ctx.createStereoPanner) { var p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); node.connect(p); p.connect(dest); }
    else node.connect(dest);
  }

  // A short burst of filtered noise. o: { t, type, f, f1 (sweep to), q, g, a (attack), d (decay), pan, soft }
  function hush(dest, o) {
    var t = o.t, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = o.soft ? pink : white; s.loop = true;
    f.type = o.type || 'bandpass'; f.Q.value = o.q || 1; f.frequency.setValueAtTime(o.f, t);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + o.a + o.d);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.g, t + o.a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.a + o.d);
    s.connect(f); f.connect(g); out(g, dest, o.pan);
    s.start(t, Math.random() * 2); s.stop(t + o.a + o.d + 0.05);
  }
  // A single note. o: { t, type, f, f1 (slide to), g, a, d, pan }
  function note(dest, o) {
    var t = o.t, w = ctx.createOscillator(), g = ctx.createGain();
    w.type = o.type || 'sine'; w.frequency.setValueAtTime(o.f, t);
    if (o.f1) w.frequency.exponentialRampToValueAtTime(o.f1, t + o.a + o.d);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.g, t + o.a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.a + o.d);
    w.connect(g); out(g, dest, o.pan);
    w.start(t); w.stop(t + o.a + o.d + 0.05);
  }

  // A cast bell struck once. Its overtones are not in tune with each other — that is what makes it a bell —
  // and each one is doubled a hair apart, so the note wavers as it dies.
  var PARTS = [[0.5, 0.3, 1], [1, 1, 0.85], [1.183, 0.5, 0.6], [1.506, 0.32, 0.45], [2, 0.55, 0.38], [2.514, 0.22, 0.26], [2.662, 0.14, 0.22], [3.011, 0.12, 0.18], [4.166, 0.06, 0.1]];
  function strike(dest, f, g, t, len, pan) {
    for (var i = 0; i < PARTS.length; i++) {
      var p = PARTS[i], pf = f * p[0];
      if (pf > 12000) continue;
      note(dest, { t: t, f: pf * 0.9985, g: g * p[1] * 0.5, a: 0.003, d: p[2] * len, pan: pan });
      note(dest, { t: t, f: pf * 1.0018, g: g * p[1] * 0.5, a: 0.003, d: p[2] * len * 0.9, pan: pan });
    }
    hush(dest, { t: t, type: 'bandpass', f: Math.min(9000, f * 3.2), q: 1.5, g: g * 0.5, a: 0.001, d: 0.025, pan: pan });   // the clapper
  }

  // The Lull drawing breath: air pulled in, faster and faster, then nothing.
  function inhale(dest, t, dur, g, f0, f1) {
    var s = ctx.createBufferSource(), f = filter('bandpass', f0, 2.4), a = ctx.createGain();
    s.buffer = pink; s.loop = true;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(g, t + dur * 0.93); a.gain.linearRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(a); a.connect(dest);
    s.start(t, Math.random() * 2); s.stop(t + dur + 0.05);
  }

  // ------------------------------------------------------------------ the standing parts

  function build(c, isOffline) {
    ctx = c; offline = !!isOffline;
    master = gainNode(muted ? 0 : level);
    // a ceiling, not a squeeze: steps, voices and the room all pass under it untouched; only swarf and struck bells
    // reach it, so nothing pumps. After it, a soft edge instead of a hard one for the few peaks that are quicker than it is.
    var lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -6; lim.knee.value = 4; lim.ratio.value = 16; lim.attack.value = 0.002; lim.release.value = 0.12;
    var edge = ctx.createWaveShaper(), curve = new Float32Array(2049), i;
    for (i = 0; i < curve.length; i++) {
      var x = (i - 1024) / 1024 * 2, ax = Math.abs(x);                    // input from -2 to 2
      var y = ax <= 0.8 ? ax : 0.8 + 0.19 * (1 - Math.exp(-(ax - 0.8) / 0.19));   // straight to 0.8, then bending towards 0.99
      curve[i] = x < 0 ? -y : y;
    }
    edge.curve = curve;
    var pad = gainNode(0.5), unpad = gainNode(1);                          // the shaper reads -1..1: halve going in so its table covers -2..2
    master.connect(lim); lim.connect(pad); pad.connect(edge); edge.connect(unpad); unpad.connect(ctx.destination);

    white = noiseBuffer(false); pink = noiseBuffer(true);

    verb = ctx.createConvolver(); verb.buffer = hallImpulse();
    var verbOut = gainNode(1.0); verb.connect(verbOut); verbOut.connect(master);

    // Sounds made in the room go through "muffle" (the Lull dulls them; so does a bell over Kurai's head)
    // and then, dry, to the ear, and by way of the walls ("verb").
    roomIn = gainNode(1); muffle = filter('lowpass', 15000, 0.5); roomOut = gainNode(1); verbSend = gainNode(0.5);
    roomIn.connect(muffle); muffle.connect(roomOut); roomOut.connect(master);
    muffle.connect(verbSend); verbSend.connect(verb);

    // Under a resting bell: the bronze answers whatever sounds outside, on its own three notes.
    shellGate = gainNode(0);
    var shellOut = gainNode(0.7);
    [[220, 1], [331, 0.7], [523, 0.35]].forEach(function (r) {
      var f = filter('bandpass', r[0], 34), g = gainNode(r[1]);
      shellGate.connect(f); f.connect(g); g.connect(shellOut);
    });
    shellOut.connect(master);
    muffle.connect(shellGate);

    // Kurai's own body (heart, breath, the switch between the teeth): nothing dulls these.
    selfBus = gainNode(1); selfBus.connect(master);
    // The small bells when they ring: heard through everything.
    bellBus = gainNode(1); bellBus.connect(master);
    var bellVerb = gainNode(0.55); bellBus.connect(bellVerb); bellVerb.connect(verb);

    buildLull(); buildHums(); buildBed();
  }

  // The Lull's voice: a hum with breath in it, as if it came out of the mouth of a bell.
  function buildLull() {
    var v = lull = { mode: 'off', step: 0, t: 0 };
    v.env = gainNode(0);                      // the shape of each note
    v.trem = gainNode(1);                     // hunting, it shakes
    v.occ = filter('lowpass', 3000, 0.7);     // a wall in the way takes the top off it
    v.pan = panner();
    v.out = gainNode(0);                      // how near it is
    v.env.connect(v.trem); v.trem.connect(v.occ); v.occ.connect(v.pan); v.pan.connect(v.out); v.out.connect(master);
    var send = gainNode(0.4); v.out.connect(send); send.connect(verb);
    v.out.connect(shellGate);

    v.o1 = osc('triangle', 196); v.o2 = osc('sine', 392); v.o3 = osc('sine', 588);
    var g1 = gainNode(0.42), g2 = gainNode(0.2), g3 = gainNode(0.07);
    v.o1.connect(g1); v.o2.connect(g2); v.o3.connect(g3); g1.connect(v.env); g2.connect(v.env); g3.connect(v.env);
    // the breath in the note
    var air = loop(pink);
    v.b1 = filter('bandpass', 392, 22); v.b2 = filter('bandpass', 784, 26);
    var a1 = gainNode(7), a2 = gainNode(4);
    air.connect(v.b1); air.connect(v.b2); v.b1.connect(a1); v.b2.connect(a2); a1.connect(v.env); a2.connect(v.env);
    // the growl under it, only when it hunts
    v.o0 = osc('sawtooth', 98);
    var gl = filter('lowpass', 620, 1.2); v.growl = gainNode(0);
    v.o0.connect(gl); gl.connect(v.growl); v.growl.connect(v.env);
    // a slow waver, like a voice
    var vib = osc('sine', 5.1), vd = gainNode(9);
    vib.connect(vd);
    [v.o0, v.o1, v.o2, v.o3, v.b1, v.b2].forEach(function (n) { vd.connect(n.detune); });
    v.shake = osc('sine', 7); v.depth = gainNode(0);
    v.shake.connect(v.depth); v.depth.connect(v.trem.gain);

    // Its breaths and its starts come from the same place as its voice.
    fxIn = gainNode(1); fxOcc = filter('lowpass', 3000, 0.7); fxPan = panner();
    fxIn.connect(fxOcc); fxOcc.connect(fxPan); fxPan.connect(master);
    var fxSend = gainNode(0.45); fxPan.connect(fxSend); fxSend.connect(verb);
    fxPan.connect(shellGate);
  }
  function pitch(f, t, glide) {
    var v = lull;
    v.o0.frequency.setTargetAtTime(f / 2, t, glide); v.o1.frequency.setTargetAtTime(f, t, glide);
    v.o2.frequency.setTargetAtTime(f * 2, t, glide); v.o3.frequency.setTargetAtTime(f * 3, t, glide);
    v.b1.frequency.setTargetAtTime(f * 2, t, glide); v.b2.frequency.setTargetAtTime(f * 4, t, glide);
  }

  // Its song while it has heard nothing: two notes, a falling third, the way someone hums to a child.
  // [note, seconds] — note 0 is the upper one, 1 the lower, -1 is a breath.
  var SONG = [[0, 1.5], [1, 1.5], [0, 0.75], [0, 0.75], [1, 2.1], [-1, 1.8]];
  var HIGH = 196, LOW = 164.81;
  function sing(dt, t, mode, heat) {
    var v = lull;
    if (mode !== v.mode) {
      v.mode = mode; v.t = 0; v.step = 0;
      v.env.gain.cancelScheduledValues(t);
      if (mode === 'listen' || mode === 'off') v.env.gain.setTargetAtTime(0, t, 0.035);   // the humming stops short
    }
    if (mode === 'listen' || mode === 'off') return;
    v.t -= dt;
    if (v.t > 0) return;
    if (mode === 'hunt') {
      // the same two notes, squeezed to a semitone apart, quicker and higher the longer it has heard Kurai
      var d = 0.42 - 0.2 * heat, up = 1 + 0.16 * heat;
      pitch((v.step++ % 2 ? 207.65 : 220) * up, t, 0.03);
      v.env.gain.setTargetAtTime(1, t, 0.03); v.env.gain.setTargetAtTime(0.5, t + d * 0.6, 0.05);
      v.t = d;
    } else {
      var s = SONG[v.step++ % SONG.length];
      if (s[0] < 0) v.env.gain.setTargetAtTime(0, t, 0.25);
      else {
        pitch(s[0] ? LOW : HIGH, t, 0.07);
        v.env.gain.setTargetAtTime(1, t, 0.18); v.env.gain.setTargetAtTime(0.4, t + s[1] - 0.28, 0.12);
      }
      v.t = s[1];
    }
  }

  // Each small bell hums on its own note until it is taken.
  function buildHums() {
    hums = [];
    var bells = (L.Level && L.Level.bells) || [{ freq: 587.33 }, { freq: 739.99 }, { freq: 880 }];
    bells.forEach(function (b, i) {
      var h = { g: gainNode(0), pan: panner() };
      var o1 = osc('sine', b.freq / 2), o2 = osc('sine', b.freq * 1.002), g2 = gainNode(0.28), sum = gainNode(0.75);
      var lfo = osc('sine', 0.55 + i * 0.17), ld = gainNode(0.25);
      o1.connect(sum); o2.connect(g2); g2.connect(sum); lfo.connect(ld); ld.connect(sum.gain);
      sum.connect(h.pan); h.pan.connect(h.g); h.g.connect(roomIn);
      hums.push(h);
    });
  }

  // The air of the place: quiet enough that every other sound stands clear of it, and nothing a small speaker cannot play.
  var BED = 0.22;
  function buildBed() {
    bed = { g: gainNode(0) };
    var hp = filter('highpass', 130, 0.5), low = filter('lowpass', 620, 0.5), lg = gainNode(0.11);
    bed.wind = filter('bandpass', 480, 1.4); bed.wg = gainNode(0.2);
    var src = loop(pink);
    src.connect(hp); hp.connect(low); low.connect(lg); lg.connect(bed.g);
    src.connect(bed.wind); bed.wind.connect(bed.wg); bed.wg.connect(bed.g);
    bed.g.connect(roomIn);
  }

  function start() {
    if (ctx) { if (!offline && ctx.state === 'suspended') ctx.resume(); return; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    var c;
    try { c = new AC(); } catch (e) { return; }
    try { build(c, false); } catch (e2) { ctx = null; }
  }

  // ------------------------------------------------------------------ single sounds

  // One paw coming down on a stone flag: the pad, the grit under it, a claw.
  function paw(t, hard, pan, claws) {
    note(roomIn, { t: t, f: rnd(185, 230), f1: 100, g: 0.035 * hard, a: 0.005, d: 0.06, pan: pan });
    hush(roomIn, { t: t, f: rnd(380, 520), q: 0.8, g: 0.62 * hard, a: 0.006, d: 0.05, pan: pan, soft: true });
    hush(roomIn, { t: t + 0.004, f: rnd(1500, 2500), q: 0.9, g: 0.1 * hard, a: 0.008, d: 0.045, pan: pan });
    for (var i = 0; i < claws; i++) {
      hush(roomIn, { t: t + rnd(0.006, 0.035), type: 'highpass', f: rnd(3600, 5200), q: 0.7, g: 0.05 * hard * rnd(0.5, 1), a: 0.001, d: 0.011, pan: pan });
    }
  }

  var held = [];   // the notes of the bells Kurai is carrying
  var SFX = {
    // a careful walk: fore paw, then hind paw, softly
    walk: function () {
      var t = now(); side = -side;
      paw(t, 0.8, side * 0.16, 1);
      paw(t + rnd(0.1, 0.13), 0.56, -side * 0.1, Math.random() < 0.4 ? 1 : 0);
    },
    // a sprint: two hard beats, claws scrabbling, and whatever Kurai carries jingles
    run: function () {
      var t = now(); side = -side;
      paw(t, 1.36, side * 0.2, 2);
      paw(t + 0.07, 1.2, -side * 0.2, 2);
      hush(roomIn, { t: t + 0.02, f: rnd(800, 1100), q: 0.8, g: 0.24, a: 0.012, d: 0.09, soft: true });
      for (var i = 0; i < held.length; i++) {
        var f = held[i] * 2, tt = t + rnd(0, 0.09);
        note(roomIn, { t: tt, f: f, g: 0.045, a: 0.001, d: rnd(0.12, 0.26), pan: rnd(-0.2, 0.2) });
        note(roomIn, { t: tt, f: f * 1.506, g: 0.022, a: 0.001, d: rnd(0.08, 0.16) });
      }
    },
    // bronze swarf: weight coming down, chips snapping, curls ringing on the stone and skittering off
    crunch: function () {
      var t = now(), i, n;
      hush(roomIn, { t: t, f: rnd(750, 1050), q: 0.8, g: 0.67, a: 0.003, d: 0.1, soft: true });
      for (i = 0, n = 8 + Math.floor(Math.random() * 5); i < n; i++) {
        hush(roomIn, { t: t + rnd(0, 0.17), f: rnd(2600, 9000), q: rnd(3, 8), g: rnd(0.4, 0.84), a: 0.001, d: rnd(0.012, 0.045), pan: rnd(-0.3, 0.3) });
      }
      for (i = 0; i < 4; i++) {
        var f = rnd(2700, 6500), tt = t + rnd(0.01, 0.2), d = rnd(0.07, 0.24), p = rnd(-0.35, 0.35);
        note(roomIn, { t: tt, f: f, f1: f * 0.985, g: rnd(0.04, 0.073), a: 0.001, d: d, pan: p });
        note(roomIn, { t: tt, f: f * 1.507, g: 0.025, a: 0.001, d: d * 0.6, pan: p });
      }
      var gap = 0.03, at = t + 0.2;
      for (i = 0; i < 5; i++) { // one curl gets away across the floor
        hush(roomIn, { t: at, type: 'highpass', f: rnd(4200, 6500), q: 1, g: 0.17 * (1 - i / 6), a: 0.001, d: 0.012, pan: 0.2 + i * 0.1 });
        at += gap; gap *= 1.35;
      }
    },
    // the flashlight switch, between Kurai's teeth
    click: function () {
      var t = now();
      hush(selfBus, { t: t, type: 'highpass', f: 2400, q: 0.8, g: 0.14, a: 0.001, d: 0.007 });
      note(selfBus, { t: t, f: 1150, f1: 640, g: 0.06, a: 0.001, d: 0.02 });
      hush(selfBus, { t: t + 0.038, type: 'highpass', f: 3200, q: 0.8, g: 0.09, a: 0.001, d: 0.005 });
    },
    ting: function () {},
    // a small bell lifted off the floor: it rings, and the whole foundry hears it
    bell: function (e) {
      var t = now();
      held.push(e.freq);
      strike(bellBus, e.freq, 0.107, t, 5);
      hush(roomIn, { t: t, f: 1400, q: 0.8, g: 0.5, a: 0.01, d: 0.08, soft: true });   // metal dragged an inch across stone
    },
    battery: function () {
      var t = now();
      hush(selfBus, { t: t, type: 'highpass', f: 2800, q: 0.8, g: 0.12, a: 0.001, d: 0.008 });
      note(selfBus, { t: t + 0.03, type: 'triangle', f: 660, g: 0.06, a: 0.004, d: 0.09 });
      note(selfBus, { t: t + 0.12, type: 'triangle', f: 990, g: 0.06, a: 0.004, d: 0.16 });
    },
    // fur against bronze, then the rim settling behind Kurai
    hide: function () {
      var t = now();
      hush(selfBus, { t: t, f: 700, f1: 320, q: 0.8, g: 0.32, a: 0.03, d: 0.24, soft: true });
      note(selfBus, { t: t + 0.16, f: 220, f1: 214, g: 0.05, a: 0.01, d: 0.7 });
      note(selfBus, { t: t + 0.16, f: 331, f1: 326, g: 0.02, a: 0.01, d: 0.5 });
    },
    unhide: function () {
      var t = now();
      hush(selfBus, { t: t, f: 380, f1: 900, q: 0.8, g: 0.26, a: 0.03, d: 0.18, soft: true });
    },
    pinLight: function (e) {
      var pitches = [392, 493.88, 587.33, 783.99];
      strike(selfBus, pitches[(e.count || 1) - 1], 0.045, now(), 2.2);
    },
    // the switch, and nothing
    lightDead: function () {
      var t = now();
      hush(selfBus, { t: t, type: 'highpass', f: 2400, q: 0.8, g: 0.16, a: 0.001, d: 0.007 });
      hush(selfBus, { t: t + 0.09, type: 'highpass', f: 2400, q: 0.8, g: 0.12, a: 0.001, d: 0.007 });
    },
    // it turned towards a sound: one breath drawn in
    heard1: function () { inhale(fxIn, now() + 0.05, 0.42, 2.3, 380, 1500); },
    // it is coming: a long breath drawn in and cut dead, a beat of nothing, then a low cracked bell
    heard2: function () {
      var t = now() + 0.03;
      inhale(fxIn, t, 0.6, 2.4, 300, 2400);
      strike(fxIn, 146.8, 0.14, t + 0.72, 1.7);
      note(fxIn, { t: t + 0.72, type: 'triangle', f: 155.6, g: 0.05, a: 0.004, d: 1.2 });
    },
    // morning: the three bells, one after another, then together
    win: function () {
      var t = now() + 0.35, fs = [587.33, 739.99, 880];
      fs.forEach(function (f, i) { strike(bellBus, f, 0.107, t + i * 0.55, 5.5, (i - 1) * 0.35); });
      fs.forEach(function (f, i) { strike(bellBus, f, 0.07, t + 2.2, 6.5, (i - 1) * 0.35); });
    }
  };

  // Small sounds of an empty building.
  var AMB = {
    drip: function (t, pan) {
      note(roomIn, { t: t, f: rnd(1700, 2300), f1: 1100, g: 0.09, a: 0.002, d: 0.05, pan: pan });
      note(roomIn, { t: t + 0.055, f: rnd(800, 1000), f1: 1500, g: 0.065, a: 0.002, d: 0.045, pan: pan });
    },
    tick: function (t, pan) {   // iron cooling
      var f = rnd(1700, 3200);
      note(roomIn, { t: t, type: 'triangle', f: f, g: 0.08, a: 0.001, d: rnd(0.04, 0.09), pan: pan });
      note(roomIn, { t: t, f: f * 1.48, g: 0.04, a: 0.001, d: 0.04, pan: pan });
    },
    chain: function (t, pan) {  // a hoist chain moving against itself
      for (var i = 0, n = 3 + Math.floor(Math.random() * 3); i < n; i++) {
        var f = rnd(2300, 4200), tt = t + i * rnd(0.09, 0.2);
        note(roomIn, { t: tt, f: f, g: 0.08 * rnd(0.5, 1), a: 0.001, d: rnd(0.08, 0.2), pan: pan });
        note(roomIn, { t: tt, f: f * 1.41, g: 0.035, a: 0.001, d: 0.07, pan: pan });
      }
    },
    creak: function (t, pan) {  // a roof timber taking the cold: it sticks and slips
      var f = rnd(260, 420), gap = rnd(0.05, 0.08), at = t;
      for (var i = 0; i < 9; i++) {
        hush(roomIn, { t: at, f: f * (1 + i * 0.012), q: 14, g: 1.4, a: 0.004, d: 0.03, pan: pan, soft: true });
        at += gap; gap *= 0.9;
      }
    },
    thud: function (t, pan) {   // something shifts, a long way off
      note(roomIn, { t: t, f: 150, f1: 80, g: 0.03, a: 0.006, d: 0.3, pan: pan });
      hush(roomIn, { t: t, f: 260, q: 0.7, g: 0.3, a: 0.006, d: 0.22, pan: pan, soft: true });
    },
    gust: function (t, pan) {   // wind finds the broken lantern in the roof
      var s = ctx.createBufferSource(), f = filter('bandpass', 380, 2.2), g = ctx.createGain(), dur = rnd(2.2, 3.4);
      s.buffer = pink; s.loop = true;
      f.frequency.setValueAtTime(rnd(300, 380), t); f.frequency.linearRampToValueAtTime(rnd(560, 760), t + dur * 0.45); f.frequency.linearRampToValueAtTime(330, t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.14, t + dur * 0.45); g.gain.linearRampToValueAtTime(0.0001, t + dur);
      s.connect(f); f.connect(g); out(g, roomIn, pan);
      s.start(t, Math.random()); s.stop(t + dur + 0.05);
    }
  };
  var AMB_ODDS = [['drip', 0.3], ['tick', 0.22], ['chain', 0.14], ['creak', 0.12], ['thud', 0.1], ['gust', 0.12]];
  function ambient(kind) {
    if (!ready()) return;
    if (!kind) {
      var r = Math.random(), i = 0;
      while (i < AMB_ODDS.length - 1 && r > AMB_ODDS[i][1]) { r -= AMB_ODDS[i][1]; i++; }
      kind = AMB_ODDS[i][0];
    }
    try { AMB[kind](now() + 0.02, rnd(-0.8, 0.8)); } catch (e) { /* a sound must never stop the game */ }
  }

  function play(name, data) {
    if (!ready()) return;
    if (SFX[name]) { try { SFX[name](data || {}); } catch (e) { /* a sound must never stop the game */ } }
  }

  // ------------------------------------------------------------------ every frame

  // s: { dist, pan, state ('drift' | 'investigate' | 'search' | 'hunt'), heat, hidden, los,
  //      bells: [{ d, pan, los, taken }] }
  //   dist: tiles between Kurai and the Lull; pan: -1 (left) .. 1 (right); los: nothing solid between them
  function frame(dt, s) {
    if (!ready() || !playing) return;
    var t = now(), v = lull, range = L.CFG.lull.hearRange, i;
    var prox = clamp01(1 - s.dist / range), farP = clamp01(1 - s.dist / (range * 2.4));
    var near = clamp01((7 - s.dist) / 5.5);
    var mode = s.state === 'hunt' ? 'hunt' : (s.state === 'drift' ? 'drift' : 'listen');
    clock += dt;

    // ---- the Lull
    sing(dt, t, mode, s.heat);
    var loud = mode === 'hunt' ? 0.3 * Math.pow(Math.max(prox, 0.1), 1.2) + 0.03 * farP : 0.3 * Math.pow(prox, 1.5) + 0.03 * farP;
    if (s.hidden) loud *= 0.55;                 // bronze between them
    v.out.gain.setTargetAtTime(loud, t, 0.15);
    var cut = s.hidden ? 420 : (s.dist > range ? 520 : (s.los ? 3000 : 750));
    v.occ.frequency.setTargetAtTime(cut, t, 0.12); fxOcc.frequency.setTargetAtTime(cut, t, 0.12);
    v.pan.pan.setTargetAtTime(s.pan, t, 0.08); fxPan.pan.setTargetAtTime(s.pan, t, 0.08);
    v.growl.gain.setTargetAtTime(mode === 'hunt' ? 0.22 + 0.3 * s.heat : 0, t, 0.15);
    v.depth.gain.setTargetAtTime(mode === 'hunt' ? 0.28 + 0.2 * s.heat : 0, t, 0.2);
    v.shake.frequency.setTargetAtTime(6 + 7 * s.heat, t, 0.2);
    if (mode === 'listen') { // listening, it is silent except for the air it draws in
      sniffT -= dt;
      if (sniffT <= 0) {
        sniffT = rnd(1.5, 2.6);
        if (prox > 0.03) inhale(fxIn, t, rnd(0.34, 0.5), 0.06 + 0.8 * Math.pow(prox, 1.3), 400, rnd(1200, 1700));
      }
    } else sniffT = 0.7;

    // ---- it swallows sound: the room goes dull and the echo dies as it nears. Under a bell everything is dull anyway.
    var dull = 15000 * Math.pow(0.035, near);
    if (s.hidden) dull = Math.min(dull, 420);
    muffle.frequency.setTargetAtTime(dull, t, 0.1);
    verbSend.gain.setTargetAtTime(0.5 * Math.pow(1 - near, 1.5) * (s.hidden ? 0.2 : 1), t, 0.2);
    roomOut.gain.setTargetAtTime((1 - 0.4 * near) * (s.hidden ? 0.55 : 1), t, 0.15);
    shellGate.gain.setTargetAtTime(s.hidden ? 1 : 0, t, 0.1);

    // ---- the small bells hum
    for (i = 0; i < hums.length; i++) {
      var b = s.bells && s.bells[i], h = hums[i];
      var g = (!b || b.taken) ? 0 : 0.085 * Math.pow(clamp01(1 - b.d / 10), 2) * (b.los ? 1 : 0.45);
      h.g.gain.setTargetAtTime(g, t, 0.2);
      if (b && !b.taken) h.pan.pan.setTargetAtTime(b.pan || 0, t, 0.1);
    }

    // ---- the air of the place, and its small sounds
    bed.wind.frequency.setTargetAtTime(470 + 150 * Math.sin(clock * 0.13) + 60 * Math.sin(clock * 0.41), t, 0.3);
    bed.wg.gain.setTargetAtTime(0.2 + 0.14 * Math.sin(clock * 0.09 + 1) * Math.sin(clock * 0.23), t, 0.3);
    ambT -= dt;
    if (ambT <= 0) { ambT = rnd(2.2, 6.5); ambient(); }

    // ---- Kurai's heart
    var fear = Math.max(near, mode === 'hunt' ? 0.55 : 0, (s.hidden && prox > 0.2) ? 0.45 : 0);
    if (fear > 0.05) {
      beatT -= dt;
      if (beatT <= 0) {
        var hg = 0.035 + fear * 0.095;
        beat(t, hg, 1); beat(t + 0.16, hg * 0.7, 1.12);
        beatT = 1.05 - fear * 0.62;
      }
    } else beatT = 0;

    // ---- Kurai's breath under the bell; held while the Lull is close
    if (s.hidden) {
      var hold = s.dist < 5.5 || (mode !== 'drift' && prox > 0.25);
      if (holding && !hold) breathT = 0.2;      // let go at last
      holding = hold;
      breathT -= dt;
      if (!hold && breathT <= 0) {
        if (breathIn) { hush(selfBus, { t: t, f: 950, f1: 1300, q: 1.6, g: 0.07, a: 0.5, d: 0.5, soft: true }); breathT = 1.25; }
        else { hush(selfBus, { t: t, f: 760, f1: 480, q: 1.4, g: 0.1, a: 0.35, d: 1.1, soft: true }); breathT = 2.1; }
        breathIn = !breathIn;
      }
    } else { breathT = 0.9; breathIn = true; holding = false; }
  }

  // One beat of the heart. The low thump is for headphones; the knock an octave up is what a small speaker can play.
  function beat(t, g, k) {
    note(selfBus, { t: t, f: 96 * k, f1: 46, g: g * 0.7, a: 0.006, d: 0.1 });
    note(selfBus, { t: t, type: 'triangle', f: 192 * k, f1: 100, g: g * 0.55, a: 0.006, d: 0.07 });
    hush(selfBus, { t: t, type: 'lowpass', f: 300, q: 0.8, g: g * 2.2, a: 0.005, d: 0.05, soft: true });
  }

  // ------------------------------------------------------------------ the run starts and ends

  function setPlaying(on) {
    playing = on;
    if (!ctx) return;
    var t = now();
    if (on) {
      if (!offline && ctx.state === 'suspended') ctx.resume();
      held = []; ambT = 3.5; beatT = 0; sniffT = 1; clock = 0; lull.mode = 'off'; lull.t = 0;
      master.gain.cancelScheduledValues(t);
      master.gain.setTargetAtTime(muted ? 0 : level, t, 0.05);
      muffle.frequency.setTargetAtTime(15000, t, 0.05); verbSend.gain.setTargetAtTime(0.5, t, 0.05);
      roomOut.gain.setTargetAtTime(1, t, 0.05); shellGate.gain.setTargetAtTime(0, t, 0.05);
      bed.g.gain.setTargetAtTime(BED, t, 0.8);
    } else {
      bed.g.gain.setTargetAtTime(0, t, 0.6);
      for (var i = 0; i < hums.length; i++) hums[i].g.gain.setTargetAtTime(0, t, 0.3);
    }
  }

  function suspend() { if (ctx && !offline && ctx.state === 'running') ctx.suspend(); }
  function resume() { if (ctx && !offline && ctx.state === 'suspended') ctx.resume(); }

  // Caught: every sound stops at once.
  function caught() {
    if (!ctx) return;
    var t = now();
    master.gain.cancelScheduledValues(t);
    master.gain.setTargetAtTime(0, t, 0.03);
    quiet(t + 0.3);
  }
  function quiet(t) {
    lull.mode = 'off';
    lull.env.gain.cancelScheduledValues(t); lull.env.gain.setTargetAtTime(0, t, 0.08);
    lull.out.gain.setTargetAtTime(0, t, 0.2);
  }
  // Escaped: the Lull falls away and the room opens up again.
  function quietLull() {
    if (!ctx) return;
    var t = now();
    quiet(t);
    muffle.frequency.setTargetAtTime(15000, t, 0.3); verbSend.gain.setTargetAtTime(0.5, t, 0.3);
    roomOut.gain.setTargetAtTime(1, t, 0.3); shellGate.gain.setTargetAtTime(0, t, 0.1);
  }

  function setMuted(m) {
    muted = m;
    if (ctx) master.gain.setTargetAtTime(muted ? 0 : level, now(), 0.03);
  }

  // For testing: play every sound once and report any that fail.
  function selfTest() {
    var bad = [];
    if (!ctx) return ['no audio context'];
    Object.keys(SFX).forEach(function (n) { try { SFX[n]({ freq: 587 }); } catch (e) { bad.push(n + ': ' + e.message); } });
    Object.keys(AMB).forEach(function (n) { try { AMB[n](now(), 0.3); } catch (e) { bad.push(n + ': ' + e.message); } });
    var was = playing; playing = true;
    try {
      ['drift', 'investigate', 'hunt', 'search'].forEach(function (st, i) {
        frame(0.016, { dist: 3 + i, pan: 0.5, state: st, heat: 0.5, hidden: i === 3, los: i % 2 === 0, bells: [{ d: 4, pan: 0, los: true, taken: false }] });
      });
    } catch (e) { bad.push('frame: ' + e.message); }
    playing = was;
    return bad;
  }

  L.Audio = {
    start: start, play: play, frame: frame, caught: caught, quietLull: quietLull,
    setPlaying: setPlaying, suspend: suspend, resume: resume,
    setMuted: setMuted, isMuted: function () { return muted; },
    state: function () { return ctx ? ctx.state : 'none'; },
    // for tools/soundcheck.html
    selfTest: selfTest, ambient: ambient, sounds: function () { return Object.keys(SFX); }, ambients: function () { return Object.keys(AMB); },
    attach: function (c, isOffline) { build(c, isOffline); }, detach: function () { ctx = null; },
    roomTone: function (x) { BED = x; }
  };
})();
