/* Kurai and the Lull — keyboard and touch.
   Keys are read by position on the keyboard (event.code), so W A S D works where the keys are
   labelled Z Q S D (AZERTY) without any setting.
   Touch: the whole left half of the screen is a movement stick; RUN, HIDE and LIGHT are buttons on the right. */
(function () {
  'use strict';
  var L = window.LULL = window.LULL || {};

  var keys = {};
  var edge = { act: false, light: false, pause: false, mute: false, confirm: false };
  var stick = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
  var pad = { run: false };
  var touchMode = false, onTouchMode = null;
  var STICK_R = 52;

  var MOVE = {
    ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1],
    ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0]
  };

  function keydown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var c = e.code, t = e.target;
    // Enter or Space on a focused menu button belongs to that button: the browser presses it,
    // and the game must not also read the key as "carry on" or "hide".
    if ((c === 'Enter' || c === 'Space') && t && t.closest && t.closest('.screen button, #topbar button')) return;
    if (MOVE[c] || c === 'Space') e.preventDefault();
    if (e.repeat) return;
    keys[c] = true;
    if (c === 'KeyE' || c === 'Space') edge.act = true;
    if (c === 'KeyF') edge.light = true;
    if (c === 'Escape' || c === 'KeyP') edge.pause = true;
    if (c === 'KeyM') edge.mute = true;
    if (c === 'Enter' || c === 'Space') edge.confirm = true;
  }
  function keyup(e) { keys[e.code] = false; }
  function clearAll() {
    keys = {}; pad.run = false; stick.id = null; stick.x = stick.y = 0;
    placeKnob(); ['btnRun', 'btnAct', 'btnLight'].forEach(function (id) { var el = document.getElementById(id); if (el) el.classList.remove('down'); });
  }

  function setTouchMode() {
    if (touchMode) return;
    touchMode = true;
    document.body.classList.add('touch');
    document.getElementById('touch').hidden = false;
    if (onTouchMode) onTouchMode();
  }

  var stickEl, knobEl, homeX = 0, homeY = 0;
  function placeKnob() {
    if (!knobEl) return;
    knobEl.style.transform = 'translate(' + (stick.x * STICK_R) + 'px,' + (stick.y * STICK_R) + 'px)';
    if (stick.id === null) { stickEl.style.left = ''; stickEl.style.top = ''; }
  }

  function bindStick() {
    var zone = document.getElementById('stickZone');
    stickEl = document.getElementById('stick'); knobEl = document.getElementById('knob');
    zone.addEventListener('pointerdown', function (e) {
      if (stick.id !== null) return;
      e.preventDefault();
      stick.id = e.pointerId; stick.ox = e.clientX; stick.oy = e.clientY; stick.x = stick.y = 0;
      try { zone.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
      // the stick appears under the thumb
      stickEl.style.left = e.clientX + 'px'; stickEl.style.top = e.clientY + 'px';
      placeKnob();
    });
    zone.addEventListener('pointermove', function (e) {
      if (e.pointerId !== stick.id) return;
      e.preventDefault();
      var dx = e.clientX - stick.ox, dy = e.clientY - stick.oy, d = Math.sqrt(dx * dx + dy * dy);
      if (d > STICK_R) {
        // the base follows a thumb that slides far, so turning back is quick
        stick.ox += dx / d * (d - STICK_R); stick.oy += dy / d * (d - STICK_R);
        stickEl.style.left = stick.ox + 'px'; stickEl.style.top = stick.oy + 'px';
        dx = dx / d * STICK_R; dy = dy / d * STICK_R;
      }
      stick.x = dx / STICK_R; stick.y = dy / STICK_R;
      placeKnob();
    });
    function end(e) {
      if (e.pointerId !== stick.id) return;
      stick.id = null; stick.x = stick.y = 0; placeKnob();
    }
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
    zone.addEventListener('lostpointercapture', end);
  }

  function bindButton(id, down, up) {
    var el = document.getElementById(id);
    el.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
      el.classList.add('down'); down();
    });
    function end() { el.classList.remove('down'); if (up) up(); }
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', end);
    el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  function init(opts) {
    onTouchMode = opts && opts.onTouchMode;
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);
    window.addEventListener('blur', clearAll);
    bindStick();
    bindButton('btnRun', function () { pad.run = true; }, function () { pad.run = false; });
    bindButton('btnAct', function () { edge.act = true; });
    bindButton('btnLight', function () { edge.light = true; });
    // Any finger on the glass turns the touch controls on.
    window.addEventListener('pointerdown', function (e) { if (e.pointerType === 'touch') setTouchMode(); }, true);
    window.addEventListener('touchstart', setTouchMode, { capture: true, passive: true });
    if (window.matchMedia && window.matchMedia('(hover: none) and (pointer: coarse)').matches) setTouchMode();
    // Stop the page itself from scrolling, zooming or opening menus under the game.
    document.addEventListener('touchmove', function (e) {
      if (e.target && e.target.closest && e.target.closest('.screen')) return; // let a tall screen scroll on a small phone
      e.preventDefault();
    }, { passive: false });
    document.addEventListener('gesturestart', function (e) { e.preventDefault(); });
    document.addEventListener('contextmenu', function (e) { if (touchMode) e.preventDefault(); });
    document.addEventListener('dblclick', function (e) { e.preventDefault(); });
  }

  // What the player wants this frame. Presses (act, light…) are reported once, then forgotten.
  function poll() {
    var mx = 0, my = 0;
    for (var c in MOVE) if (keys[c]) { mx += MOVE[c][0]; my += MOVE[c][1]; }
    mx = Math.max(-1, Math.min(1, mx)); my = Math.max(-1, Math.min(1, my));
    if (mx && my) { mx *= 0.7071; my *= 0.7071; }
    if (!mx && !my && stick.id !== null) {
      var m = Math.sqrt(stick.x * stick.x + stick.y * stick.y);
      if (m > 0.22) { mx = stick.x; my = stick.y; }
    }
    var out = {
      mx: mx, my: my,
      run: !!(keys.ShiftLeft || keys.ShiftRight || pad.run),
      act: edge.act, light: edge.light, pause: edge.pause, mute: edge.mute, confirm: edge.confirm
    };
    edge.act = edge.light = edge.pause = edge.mute = edge.confirm = false;
    return out;
  }

  L.Input = { init: init, poll: poll, clear: clearAll, isTouch: function () { return touchMode; } };
})();
