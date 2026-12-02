/* Kurai and the Lull — drawings.
   Every drawing the game uses is listed here (ART.md describes each one for the artist).
   Until a drawing exists, the plain-shape placeholder in render.js is drawn instead,
   so art can arrive one file at a time.

   To switch a drawing on:  put the PNG in the folder shown, then change the last number
                            on its line below from 0 to 1.
   To preview without editing anything:  open  index.html?art=all  — the game then tries
                            every file in the list and uses the ones it finds.
   Before publishing:       run  tools/pack-art.sh  — it makes a small WebP copy beside each PNG.
                            The game asks for the small copy first (a phone downloads about a
                            tenth as much) and falls back to the PNG when there is none.

   Animated drawings are horizontal strips: frame 1 on the left, all frames the same size.
   World art uses 256 source pixels per floor tile. UI sizes are independent of the camera.
   Characters are drawn from above, facing RIGHT; the game turns them. */
(function () {
  'use strict';
  var L = window.LULL = window.LULL || {};

  // name: [file, frame width, frame height, frames, frames per second, ready (0 = not yet, 1 = use it)]
  var LIST = {
    // floor and walls
    floor:        ['tiles/floor.png',       256, 256, 4, 0, 1],
    wall:         ['tiles/wall.png',        256, 256, 1, 0, 1],
    swarf:        ['tiles/swarf.png',       256, 256, 3, 0, 1],
    gate:         ['tiles/gate.png',        512, 256, 1, 0, 1],
    // things standing on the floor
    crate:        ['props/crate.png',       256, 256, 2, 0, 1],
    pit:          ['props/pit.png',         256, 256, 1, 0, 1],
    furnace:      ['props/furnace.png',     256, 256, 1, 0, 1],
    bench:        ['props/bench.png',       256, 256, 2, 0, 1],
    hidebell:     ['props/hidebell.png',    384, 384, 1, 0, 1],
    // Kurai
    kurai_idle:   ['kurai/kurai_idle.png',  384, 384, 4, 4, 1],
    kurai_walk:   ['kurai/kurai_walk.png',  384, 384, 8, 10, 1],
    kurai_run:    ['kurai/kurai_run.png',   384, 384, 6, 14, 1],
    kurai_peek:   ['kurai/kurai_peek.png',  384, 384, 2, 1.5, 1],
    // the Lull
    lull_drift:   ['lull/lull_drift.png',   512, 512, 6, 6, 1],
    lull_listen:  ['lull/lull_listen.png',  512, 512, 4, 5, 1],
    lull_hunt:    ['lull/lull_hunt.png',    512, 512, 6, 10, 1],
    // things to pick up
    bell_dawn:    ['items/bell_dawn.png',    192,  192, 4, 5, 1],
    bell_noon:    ['items/bell_noon.png',    192,  192, 4, 5, 1],
    bell_dusk:    ['items/bell_dusk.png',    192,  192, 4, 5, 1],
    battery:      ['items/battery.png',      128,  128, 2, 2, 1],
    // on-screen display
    hud_battery:  ['ui/hud_battery.png',     96,  48, 1, 0, 1],
    hud_bells:    ['ui/hud_bells.png',       64,  64, 4, 0, 1],
    hud_ear:      ['ui/hud_ear.png',         96,  96, 3, 0, 1],
    hud_noise:    ['ui/hud_noise.png',       64,  64, 3, 0, 1],
    // touch controls and buttons (2 frames side by side: normal, then active)
    btn_run:      ['ui/btn_run.png',        192, 192, 2, 0, 1],
    btn_hide:     ['ui/btn_hide.png',       192, 192, 2, 0, 1],
    btn_out:      ['ui/btn_out.png',        192, 192, 1, 0, 1],   // Kurai stepping out beneath the lifted bell
    btn_light:    ['ui/btn_light.png',      192, 192, 2, 0, 1],
    btn_sound:    ['ui/btn_sound.png',       96,  96, 2, 0, 1],
    btn_pause:    ['ui/btn_pause.png',       96,  96, 1, 0, 1],
    stick_base:   ['ui/stick_base.png',     256, 256, 1, 0, 1],
    stick_knob:   ['ui/stick_knob.png',     128, 128, 1, 0, 1],
    // full screens
    logo:         ['ui/logo.png',          1200, 400, 1, 0, 1],
    title:        ['ui/title.png',         1920, 1080, 1, 0, 1],
    title_tall:   ['ui/title_tall.png',    1080, 1920, 1, 0, 1],
    escaped:      ['ui/escaped.png',       1920, 1080, 1, 0, 1],
    escaped_tall: ['ui/escaped_tall.png',  1080, 1920, 1, 0, 1]
  };

  var sprites = {}, waiting = {}, version = 0;

  // Loading order, for a phone connection. The title screen comes first: the buttons, the wordmark and the
  // one title painting that fits the way the screen is held. The drawings of the foundry follow while the
  // player reads. A full-screen painting is fetched only when a screen asks for it (whenReady).
  var LATER = { title: 1, title_tall: 1, escaped: 1, escaped_tall: 1 };
  var all = false, held = [], busy = 0, total = 0, settled = 0;

  function ask(name) {
    var d = LIST[name];
    if (!d || sprites[name] || (!d[5] && !all)) return;
    var png = 'assets/' + d[0], img = new Image(), counted = !LATER[name];
    var s = sprites[name] = { img: img, fw: d[1], fh: d[2], frames: d[3], fps: d[4], ready: false, url: png.replace(/\.png$/, '.webp') };
    if (counted) total++;
    if (held) busy++;
    var first = !!held;
    function done() {
      if (counted) settled++;
      if (first && --busy === 0) release();
    }
    img.onload = function () {
      // Be forgiving: work out the real frame size from the file, so art at another scale still works.
      s.fw = img.naturalWidth / s.frames; s.fh = img.naturalHeight;
      if (name === 'kurai_idle' || name === 'kurai_walk' || name === 'kurai_run') {
        var unlit = document.createElement('canvas');
        unlit.width = img.naturalWidth; unlit.height = img.naturalHeight;
        var ink = unlit.getContext('2d');
        if ('filter' in ink) {
          ink.filter = 'url(#kurai-unlit)';
        } else {
          ink.globalAlpha = 0.3;
        }
        ink.drawImage(img, 0, 0);
        sprites[name + '_unlit'] = { img: unlit, fw: s.fw, fh: s.fh, frames: s.frames, fps: s.fps, ready: true };
      }
      s.ready = true; version++;
      (waiting[name] || []).forEach(function (cb) { cb(s); });
      done();
    };
    img.onerror = function () {
      // no small copy of this drawing yet, or a browser too old for WebP: the artist's PNG
      if (s.url !== png) { s.url = png; img.src = png; return; }
      s.ready = false; done();
    };
    img.src = s.url;
  }

  // The title screen has what it needs (or has waited long enough): fetch the rest.
  function release() {
    if (!held) return;
    var names = held; held = null;
    names.forEach(ask);
  }

  function load() {
    all = /[?&]art=all/.test(location.search);
    Object.keys(LIST).forEach(function (name) {
      if (LATER[name] || (!LIST[name][5] && !all)) return;
      if (LIST[name][0].indexOf('ui/') === 0) ask(name); else held.push(name);
    });
    // whatever the title screen asks for in this same turn (its painting) is fetched ahead of the foundry too
    setTimeout(function () { if (!busy) release(); }, 0);
    setTimeout(release, 4000);
  }

  // How much of the art has arrived, 0 to 1 (the paintings fetched on request are not counted).
  function progress() {
    var n = total + (held ? held.length : 0);
    return n ? settled / n : 1;
  }

  function has(name) { var s = sprites[name]; return !!(s && s.ready); }

  // Draw one frame centred on (x, y), w × h in the current canvas units, turned by rot.
  // frame: a whole number picks that frame; a time in seconds plays the animation (pass time with anim = true).
  // flip: mirror the drawing top-to-bottom before turning it (Kurai's paws stay under Kurai when facing left).
  function draw(ctx, name, frame, anim, x, y, w, h, rot, flip) {
    var s = sprites[name];
    if (!s || !s.ready) return false;
    var f = anim ? Math.floor(frame * (s.fps || 1)) : Math.floor(frame);
    f = ((f % s.frames) + s.frames) % s.frames;
    if (rot || flip) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot || 0);
      if (flip) ctx.scale(1, -1);
      ctx.drawImage(s.img, f * s.fw, 0, s.fw, s.fh, -w / 2, -h / 2, w, h);
      ctx.restore();
    } else {
      ctx.drawImage(s.img, f * s.fw, 0, s.fw, s.fh, x - w / 2, y - h / 2, w, h);
    }
    return true;
  }

  // Run cb(sprite) once the drawing has loaded (never, if the file does not exist).
  function whenReady(name, cb) {
    if (LATER[name]) ask(name);
    var s = sprites[name];
    if (s && s.ready) cb(s);
    else (waiting[name] = waiting[name] || []).push(cb);
  }

  // Use a drawing as the face of a page element (touch buttons, screens).
  function skin(name, el) {
    whenReady(name, function (s) {
      el.style.backgroundImage = 'url("' + s.url + '")';
      if (s.frames === 2) { el.style.backgroundSize = '200% 100%'; }
      el.classList.add('has-art');
    });
  }

  // The picture itself, for code that composes drawings (render.js bakes the floor and walls from them).
  function get(name) { var s = sprites[name]; return (s && s.ready) ? s : null; }

  L.Art = { LIST: LIST, load: load, has: has, get: get, draw: draw, whenReady: whenReady, skin: skin, progress: progress,
    version: function () { return version; } };
})();
