/* Kurai and the Lull — start-up, the frame loop, screens and messages. */
(function () {
  'use strict';
  var L = window.LULL;
  var Input = L.Input, Audio = L.Audio, Render = L.Render, Art = L.Art;

  var STEP = 1 / 60;
  var game = null, mode = 'title';      // 'title' | 'play' | 'pause' | 'caught' | 'win'
  var acc = 0, last = 0, clock = 0, wall = 0, blackout = 0;   // clock: the game's time, for drawing; wall: real time
  var pending = { act: false, light: false };
  var told = {}, hintEl, calmCount = 0, armAt = 0, owed = false;

  // ?debug=1 adds test helpers; &bot=cautious lets the test bot play; &speed=4 runs faster; &seed=7 fixes the run.
  var q = location.search, debug = /[?&]debug=1/.test(q);
  var speed = debug ? (+(/[?&]speed=([\d.]+)/.exec(q) || [])[1] || 1) : 1;
  var botName = debug ? ((/[?&]bot=(\w+)/.exec(q) || [])[1] || '') : '';
  var fixedSeed = debug ? +((/[?&]seed=(\d+)/.exec(q) || [])[1] || 0) : 0;
  var bot = null;
  // &bot=novice plays as a first-time player would; &light=off or &light=dead sets how it uses the flashlight
  function botOpts() {
    var v = Render.view();
    return { light: (/[?&]light=(\w+)/.exec(q) || [])[1] || 'on', wide: v.wide, tall: v.tall };
  }

  function $(id) { return document.getElementById(id); }
  function touch() { return Input.isTouch(); }

  // ------------------------------------------------------------------ messages
  // One line of text under the display. It runs on the game's own clock, so a pause does not use it up.
  // rank: a message that has only just appeared is not pushed aside by a lesser one (4 a bell lifted, 3 danger,
  //       2 a warning, 1 a lesson, 0 the rest).
  // key:  a lesson given once. It counts as given only after it has been on screen for a couple of seconds.
  // till: 'hide' — the message asks Kurai to hide, so it goes away the moment Kurai has; 'out' — advice for under a bell.
  var HOLD = 4.5, READ = 2, cur = null;

  function clearHint() {
    if (cur && cur.key && cur.shown < READ) delete told[cur.key];
    cur = null; hintEl.className = '';
  }
  function hint(text, secs, warn, rank, key, till) {
    rank = rank || 0;
    if (cur && cur.rank > rank && cur.shown < HOLD) return false;
    clearHint();
    cur = { left: secs || 4, shown: 0, rank: rank, key: key || '', till: till || '' };
    if (key) told[key] = true;
    hintEl.textContent = text;
    hintEl.className = 'show' + (warn ? ' warn' : '');
    return true;
  }
  function once(key, text, secs, warn, rank, till) {
    if (told[key]) return false;
    return hint(text, secs, warn, rank === undefined ? 1 : rank, key, till);
  }
  function tickHint(dt) {
    if (!cur) return;
    cur.shown += dt; cur.left -= dt;
    if (cur.left <= 0) clearHint();
  }
  function word(keyboard, finger) { return touch() ? finger : keyboard; }

  // ------------------------------------------------------------------ screens

  var FIRST = { scrTitle: 'btnStart', scrPause: 'btnResume', scrCaught: 'btnRetry', scrWin: 'btnAgain', scrPrint: 'btnFold' };
  // Where the best time is kept. The name changed when the Lull learned to follow a trail (session 5):
  // a time from before that was won under easier rules and could never be beaten.
  var BEST = 'lull.best.trail';
  function show(id) {
    Object.keys(FIRST).forEach(function (s) { $(s).classList.toggle('show', s === id); });
    document.body.classList.toggle('playing', !id);
    document.body.classList.toggle('silent', id === 'scrCaught');   // "Silence." is a black screen with nothing else on it
    document.body.classList.remove('ending');
    // the keyboard starts on the screen's main button, where Enter and Space do what the button says
    var b = id && $(FIRST[id]);
    if (b && b.focus) { try { b.focus({ preventScroll: true }); } catch (e) { /* old browsers */ } }
  }
  // Times are cut, not rounded, to whole hundredths first, so that minutes, seconds and hundredths always agree.
  function cs(s) { return Math.floor(s * 100 + 1e-6); }
  function mmss(s) { var c = cs(s); return Math.floor(c / 6000) + ':' + ('0' + Math.floor(c / 100) % 60).slice(-2); }
  function hundredths(s) { return '.' + ('0' + cs(s) % 100).slice(-2); }
  function times(n) { return n + (n === 1 ? ' time' : ' times'); }

  function newRun() {
    var seed = fixedSeed || ((Date.now() ^ (Math.random() * 1e9)) >>> 0);
    game = new L.Game(seed);
    bot = (botName && L.Bot) ? new L.Bot(game, botName, seed, botOpts()) : null;
    acc = 0; blackout = 0; calmCount = 0; owed = false; pending.act = pending.light = false;
    mode = 'play';
    Input.clear();
    Render.resetCamera();
    show(null);
    Audio.start(); Audio.setPlaying(true);
    screenArt();
    clearHint();
    hint('Find the three bells. The rose, gold and blue arrows around Kurai point straight at them, through walls: the way round is yours to find.', 8);
  }

  function pause() {
    if (mode !== 'play') return;
    mode = 'pause'; show('scrPause'); Audio.suspend(); Input.clear();
  }
  function resume() {
    if (mode !== 'pause') return;
    mode = 'play'; show(null); Audio.resume(); last = 0;
  }

  function endCaught() {
    var lu = game.lull, line, tip;
    var loud = lu.state === 'hunt' && game.time - lu.lastLoud < 8 ? lu.loudKind : '';
    if (game.caughtBy === 'hide') {
      line = 'It was right on top of you when you hid.';
      tip = 'Hide sooner. Once it is that close, it hears where the sound stops.';
    } else if (loud === 'crunch') {
      line = 'The Lull heard the bronze crunch.';
      tip = 'Bronze swarf crunches under a paw even at a walk, and it carries ten tiles. Look at the floor ahead and step around the shavings.';
    } else if (loud === 'run') {
      line = 'The Lull followed the noise to you.';
      tip = 'Running carries a long way. Walk — and run only to reach a big bell to hide under.';
    } else if (lu.trailed) {
      line = 'The Lull followed your trail to you.';
      tip = 'Once it is on your trail, walking away is not enough: it is faster. Be under a big resting bell before it reaches you.';
    } else if (lu.awareness() > 0) {
      line = 'The Lull heard you close by.';
      tip = 'When the pale arcs grow, it is near enough to hear a footstep. Stop, slip under a big resting bell and wait for it to leave.';
    } else {
      line = 'The Lull drifted into you.';
      tip = 'It had not heard you. The pale arcs show where it is: keep out of its way, or wait under a big resting bell while it passes.';
    }
    $('caughtLine').textContent = line;
    $('caughtTip').textContent = tip + '\n' + game.bellsHeld + ' of 3 bells · ' + mmss(game.time);
    mode = 'caught'; show('scrCaught'); armAt = wall + 0.5;
  }

  function endWin() {
    var s = game.stats, t = game.time, best = 0, pct = game.kurai.battery * 100;
    try { best = +localStorage.getItem(BEST) || 0; } catch (e) { /* private mode */ }
    // A run with the test helpers switched on (a test player, a fixed seed, another speed) is not the player's own.
    var counts = !debug, note;
    if (!counts) note = 'Test run: this time is not kept' + (best ? ' · best ' + mmss(best) + hundredths(best) : '');
    else if (!best) note = 'Your first escape: the time to beat';
    else if (t < best) note = 'New best — ' + (best - t).toFixed(2) + ' s faster than ' + mmss(best) + hundredths(best);
    else note = 'Your best ' + mmss(best) + hundredths(best);
    if (counts && (!best || t < best)) { try { localStorage.setItem(BEST, String(t)); } catch (e) { /* private mode */ } }
    $('winTime').textContent = mmss(t);
    $('winFrac').textContent = hundredths(t);
    $('winBest').textContent = note;
    $('winBest').classList.toggle('record', counts && (!best || t < best));
    $('winStats').textContent = 'Hid ' + times(s.hides) + ' · the Lull came after you ' + times(s.chases) +
      ' · battery left ' + (pct <= 0 ? '0%' : (pct < 1 ? '<1%' : Math.round(pct) + '%'));
    mode = 'win'; show('scrWin'); armAt = wall + 1;
  }

  // ------------------------------------------------------------------ what the game tells us

  function onEvent(e) {
    var bell = 'a big bell (' + word('E', 'HIDE') + ')';
    switch (e.type) {
      case 'noise':
        if (!e.quiet) Audio.play(e.kind);
        if (e.kind === 'crunch') once('crunch', 'Bronze swarf. It crunches — step around it.', 4, true, 2);
        if (e.kind === 'run') once('run', 'Running. That carries a long way.', 3.5, true, 2);
        break;
      case 'bell':
        Audio.play('bell', e);
        if (e.held < 3) hint(e.name + '. It rang: the Lull is coming, and from there it follows your trail. Be under ' + bell + ' when it reaches you.', 8, true, 4, '', 'hide');
        else hint(e.name + ': all three. Back to the yard gate — follow the teal arrow. The Lull is on its way, and the bells jingle if you run.', 9, true, 4);
        break;
      case 'battery': Audio.play('battery'); hint('A spare battery.', 3); break;
      case 'batteryLow': hint('The flashlight is fading. Switch it off (' + word('F', 'LIGHT') + ') when you can do without.', 6, true, 2); break;
      case 'batteryOut': hint('The flashlight is dead. Your markings still glow a little.', 6, true, 2); break;
      case 'lightDead': Audio.play('lightDead'); hint('No battery left.', 3, true); break;
      case 'light': break;
      case 'heard':
        Audio.play(e.level === 2 ? 'heard2' : 'heard1');
        if (e.level === 2) once('heard2', 'It is coming for the sound. Get under ' + bell + ' — run if you must.', 6, true, 3, 'hide');
        else once('heard1', 'It heard something and is coming to look. The teal ring shows a way you can walk to ' + bell + '.', 6, true, 2, 'hide');
        break;
      case 'trail':
        Audio.play('heard1');
        once('trail', 'It has found your trail, and it follows faster than you can walk. The trail ends under ' + bell + ': be there before it reaches you.', 8, true, 3, 'hide');
        break;
      case 'trailEnd':
        once('trailEnd', 'Your trail ends at this bell. It circles, listening. Keep still until the pale arcs have gone.', 7, false, 2, 'out');
        break;
      case 'calm':
        if (calmCount++ < 2) hint('It has lost you.', 3);
        break;
      case 'hide':
        Audio.play('hide');
        if (cur && cur.till === 'hide') { cur.shown = READ; clearHint(); }   // Kurai has done what the message asked
        once('hide', 'Hidden: it cannot hear you here. The pale arcs show where it is. Wait for it to leave, then ' + word('press E', 'tap OUT') + '.', 8, false, 1, 'out');
        break;
      case 'unhide':
        Audio.play('unhide');
        if (cur && cur.till === 'out') { cur.shown = READ; clearHint(); }    // advice for under the bell
        break;
      case 'inscription':
        owed = true;   // said as soon as nothing more urgent is on the line (the frame loop)
        break;
      case 'pinLight':
        Audio.play('pinLight', e);
        if (e.count < 4) {
          hint(['One star answers the click.', 'Two stars shine through the bronze.', 'Three stars. The last is still dark.'][e.count - 1], 7, false, 3, '', 'out');
        } else {
          $('btnPrint').hidden = false;
          if (!debug) { try { localStorage.setItem('lull.nightShift', '1'); } catch (err) { /* private mode */ } }
          hint('A folded print slips from the lining. Kurai pockets it. Open Pause to see what the night shift left you.', 12, false, 4);
        }
        break;
      case 'needBells':
        hint('Not without the bells. ' + e.left + (e.left === 1 ? ' is' : ' are') + ' still inside.', 4);
        break;
      case 'caught':
        Audio.caught(); Audio.setPlaying(false);
        mode = 'ending'; clearHint(); endControls();
        setTimeout(endCaught, 1400);
        break;
      case 'escaped':
        Audio.quietLull(); Audio.play('win'); Audio.setPlaying(false);
        mode = 'ending'; clearHint(); endControls();
        setTimeout(endWin, 900);
        break;
    }
  }

  // The run is over: nothing on screen may look as if it could still be pressed.
  function endControls() {
    document.body.classList.add('ending');
    Input.clear();
  }

  // ------------------------------------------------------------------ the frame loop

  var btnAct, btnLight, actState = '', hideFace = '', outFace = '';
  function touchButtons() {
    if (!touch()) return;
    var k = game.kurai;
    // under a bell the button says OUT; it lights once the rim has settled and a tap will be obeyed
    var st = k.hidden ? (k.hideT > L.CFG.kurai.hideSettle ? 'out' : 'settle') : (game.nearHide >= 0 ? 'hide' : 'idle');
    if (st !== actState) {
      actState = st;
      btnAct.classList.toggle('ready', st === 'hide' || st === 'out');
      btnAct.classList.toggle('out', k.hidden);
      btnAct.firstElementChild.textContent = k.hidden ? 'OUT' : 'HIDE';
      if (hideFace && outFace) {
        btnAct.style.backgroundImage = 'url("' + (k.hidden ? outFace : hideFace) + '")';
        btnAct.style.backgroundSize = k.hidden ? '100% 100%' : '200% 100%';
      }
      if (btnAct.setAttribute) btnAct.setAttribute('aria-label', k.hidden ? 'Come out' : 'Hide');
    }
    btnLight.classList.toggle('off', !k.lightOn);
  }

  // What reaches Kurai's ears this frame: where the Lull is and what it is doing, and where each small bell hums.
  var ears = { dist: 0, pan: 0, state: 'drift', heat: 0, hidden: false, los: true, bells: [] };
  function side(dx) { return Math.max(-1, Math.min(1, dx / 6)); }
  function hearing(k, lu) {
    var lv = L.Level;
    ears.dist = Math.hypot(lu.x - k.x, lu.y - k.y); ears.pan = side(lu.x - k.x);
    ears.state = lu.state; ears.heat = lu.heat; ears.hidden = k.hidden;
    ears.los = lv.los(k.x, k.y, lu.x, lu.y);
    for (var i = 0; i < game.bells.length; i++) {
      var b = game.bells[i], e = ears.bells[i] || (ears.bells[i] = {});
      e.taken = b.taken; e.d = Math.hypot(b.x - k.x, b.y - k.y); e.pan = side(b.x - k.x);
      e.los = b.taken ? true : lv.los(k.x, k.y, b.x, b.y);
    }
    return ears;
  }

  function frame(ts) {
    requestAnimationFrame(frame);
    var dt = last ? Math.min(0.1, (ts - last) / 1000) : STEP;
    last = ts;
    wall += dt;
    var inp = Input.poll();

    if (mode === 'title') showLoading();
    if (inp.mute) toggleSound();
    if (inp.pause) {
      if (mode === 'play') pause();
      else if (mode === 'pause') resume();
      else if (mode === 'print') { mode = 'pause'; show('scrPause'); }
    }
    if (inp.confirm) {
      if (mode === 'title' || ((mode === 'caught' || mode === 'win') && wall >= armAt)) { newRun(); inp.act = false; }
      else if (mode === 'pause') { resume(); inp.act = false; }
    }

    if (mode === 'play') {
      pending.act = pending.act || inp.act; pending.light = pending.light || inp.light;
      acc += dt * speed;
      var n = 0;
      while (acc >= STEP && n < 8 * speed && game.state === 'play') {
        var i = bot ? bot.input(STEP) : { mx: inp.mx, my: inp.my, run: inp.run, act: pending.act, light: pending.light };
        pending.act = pending.light = false;
        game.update(STEP, i);
        acc -= STEP; n++;
        for (var e = 0; e < game.events.length; e++) onEvent(game.events[e]);
        game.events.length = 0;
      }
      if (acc > STEP * 8) acc = 0;
      clock += dt;
      tickHint(dt);
      var k = game.kurai, lu = game.lull;
      if (game.state === 'play') {
        if (game.nearHide >= 0 && !k.hidden) once('nearHide', 'A big resting bell. ' + word('Press E', 'Tap HIDE') + ' to slip under it: hidden is silent.', 6, false, 1, 'hide');
        // the first time the Lull comes within hearing, still humming to itself — said for the eyes when the sound is off
        if (lu.state === 'drift' && game.time > 9 && !k.hidden && Math.hypot(lu.x - k.x, lu.y - k.y) < L.CFG.lull.hearRange * 0.8) {
          once('hum', Audio.isMuted()
            ? 'The pale arcs show where the Lull is, and grow as it nears. It has not heard you. The teal ring shows a way to a big bell.'
            : 'That humming is the Lull: while it hums, it has not heard you. The pale arcs show where it is, the teal ring a way to a big bell.', 8);
        }
        if (owed) {
          if (!k.hidden || game.pinLights) owed = false;
          else if (hint('Under the rim, someone scratched a lamp switch beside four little stars.', 10, false, 2, '', 'out')) owed = false;
        }
        Audio.frame(dt, hearing(k, lu));
        touchButtons();
      }
    } else if (mode === 'ending') {
      clock += dt;
      if (game.state === 'caught') blackout = Math.min(1, blackout + dt * 5);
      else blackout = Math.min(0.85, blackout + dt * 1.2);
    }

    if (game) Render.draw(game, dt, clock, { touch: touch(), hud: mode === 'play' || mode === 'pause', blackout: (mode === 'play' || mode === 'pause') ? 0 : blackout });
  }

  function toggleSound() {
    var m = !Audio.isMuted();
    Audio.setMuted(m);
    $('btnSound').classList.toggle('off', m);
    try { localStorage.setItem('lull.muted', m ? '1' : ''); } catch (e) { /* private mode */ }
  }

  // The full-screen paintings, each fetched when its screen is near: the title at once, the ending when a run
  // begins. Only the one that fits the way the screen is held; turning the phone fetches the other.
  function screenArt() {
    var tall = window.innerHeight > window.innerWidth;
    function still() { return tall === (window.innerHeight > window.innerWidth); }
    if (mode === 'title') {
      Art.whenReady(tall ? 'title_tall' : 'title', function (s) {
        if (still()) $('scrTitle').style.backgroundImage = 'radial-gradient(ellipse at center, rgba(2,4,10,.78) 12%, rgba(2,4,10,.60) 42%, rgba(2,4,10,.22) 80%), url("' + s.url + '")';
      });
      return;
    }
    Art.whenReady(tall ? 'escaped_tall' : 'escaped', function (s) {
      if (!still()) return;
      var shade = tall
        ? 'linear-gradient(transparent 15%, rgba(21,19,24,.75) 37%, rgba(21,19,24,.73) 62%, transparent 85%)'
        : 'radial-gradient(ellipse at center, rgba(21,19,24,.87) 8%, rgba(21,19,24,.69) 28%, rgba(21,19,24,.12) 72%)';
      $('scrWin').style.backgroundImage = shade + ', url("' + s.url + '")';
    });
  }

  // On a slow connection the start button fills as the drawings arrive. It can be pressed before it is full:
  // the game then draws plain shapes until each drawing is there.
  var filled = -1;
  function showLoading() {
    var p = Art.progress();
    if (p === filled) return;
    filled = p;
    var pc = Math.round(p * 100) + '%';
    $('btnStart').style.backgroundImage = p < 1 ? 'linear-gradient(90deg, rgba(47,224,200,.34) ' + pc + ', rgba(47,224,200,0) ' + pc + ')' : '';
  }

  function boot() {
    hintEl = $('hint'); btnAct = $('btnAct'); btnLight = $('btnLight');
    Art.load();
    Render.init($('game'));
    Input.init({ onTouchMode: function () { Render.resize(); } });

    function press(id, fn) {
      $(id).addEventListener('click', function (e) { e.preventDefault(); e.currentTarget.blur(); fn(e); });
    }
    // a key still going down from the run (detail 0: the click came from the keyboard) does not skip the result
    function again(e) { if (e && e.detail === 0 && wall < armAt) return; newRun(); }
    press('btnStart', function () { newRun(); }); press('btnRetry', again); press('btnAgain', again); press('btnRestart', function () { newRun(); });
    press('btnResume', function () { resume(); });
    press('btnPrint', function () {
      if (mode !== 'pause' || $('btnPrint').hidden) return;
      $('nightPrint').src = $('savePrint').getAttribute('href');
      mode = 'print'; show('scrPrint');
    });
    press('btnFold', function () { mode = 'pause'; show('scrPause'); });
    // Pause and Sound. On a phone, a tap made while another finger is on the glass produces no click, and the
    // left thumb is usually on the stick. So a finger acts the moment it lands; a click that follows it is dropped.
    var fingerAt = 0;
    function chip(id, fn) {
      $(id).addEventListener('pointerdown', function (e) { if (e.pointerType === 'touch') { fingerAt = Date.now(); fn(); } });
      press(id, function () { if (Date.now() - fingerAt > 700) fn(); });
    }
    chip('btnPause', function () { if (mode === 'play') pause(); else if (mode === 'pause') resume(); });
    chip('btnSound', function () { Audio.start(); toggleSound(); });

    try { if (localStorage.getItem('lull.muted')) { Audio.setMuted(true); $('btnSound').classList.add('off'); } } catch (e) { /* private mode */ }
    try { $('btnPrint').hidden = localStorage.getItem('lull.nightShift') !== '1'; } catch (err) { /* private mode */ }

    window.addEventListener('resize', function () { Render.resize(); screenArt(); });
    window.addEventListener('orientationchange', function () { setTimeout(Render.resize, 200); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) pause(); });

    // drawings for the page itself, when the artist has supplied them
    Art.skin('btn_run', $('btnRun')); Art.skin('btn_hide', btnAct); Art.skin('btn_light', btnLight);
    Art.whenReady('btn_hide', function (s) { hideFace = s.url; actState = ''; });
    Art.whenReady('btn_out', function (s) { outFace = s.url; actState = ''; });
    Art.skin('btn_sound', $('btnSound')); Art.skin('btn_pause', $('btnPause'));
    Art.skin('stick_base', $('stick')); Art.skin('stick_knob', $('knob'));
    Art.whenReady('logo', function (s) {
      var h = document.querySelector('#scrTitle h1');
      h.innerHTML = ''; var im = new Image(); im.src = s.url; im.alt = 'Kurai and the Lull'; im.style.cssText = 'max-width:100%;height:auto;max-height:34vh';
      h.appendChild(im);
      // the same wordmark signs the result screen, so a screenshot of a time says which game it is
      var sign = document.querySelector('#scrWin .brand');
      sign.innerHTML = ''; var im2 = new Image(); im2.src = s.url; im2.alt = 'Kurai and the Lull';
      sign.appendChild(im2);
    });
    screenArt();

    // a quiet scene behind the title; the keyboard starts on "Go in"
    game = new L.Game(1);
    show('scrTitle');
    requestAnimationFrame(frame);

    if (debug) {
      L.debug = {
        get game() { return game; }, get mode() { return mode; }, get bot() { return bot; },
        start: newRun, render: Render,
        setSpeed: function (s) { speed = s; },
        setBot: function (name) { botName = name; bot = (name && L.Bot) ? new L.Bot(game, name, game.seed, botOpts()) : null; }
      };
      if (/[?&]map=1/.test(q)) { // the whole foundry, lit and labelled
        L.CFG.viewTiles = L.Level.h + 1; L.CFG.maxViewLong = 999;
        Render.opts.fullLight = Render.opts.overview = true; Render.resize();
        show(null); $('topbar').style.display = 'none';
      }
      var sc = document.createElement('script'); sc.src = 'tools/bot.js';
      sc.onload = function () { if (/[?&]autostart=1/.test(q)) newRun(); };
      document.head.appendChild(sc);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
