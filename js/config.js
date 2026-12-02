/* Kurai and the Lull — tunable numbers.
   All distances are in tiles, all times in seconds, all speeds in tiles/second.
   Change a number, reload the page: there is no build step. */
(function () {
  'use strict';
  var L = window.LULL = window.LULL || {};

  L.CFG = {
    // Camera: the short side of the screen shows this many tiles,
    // and the long side never shows more than maxViewLong.
    // Kurai is about one tile long, so 6 means Kurai is a sixth of the screen's short side.
    viewTiles: 6,
    maxViewLong: 11,
    lookAhead: 0.2,     // the view slides this fraction of the screen towards where Kurai is facing

    kurai: {
      r: 0.27,          // body radius for collisions
      walk: 2.0,
      run: 4.0,
      stepWalk: 0.85,   // distance between two footsteps
      stepRun: 1.15,
      glow: 2.1,        // how far the teal markings light the floor while the flashlight is on
      glowDark: 3.0,    // ...and once Kurai's eyes are used to the dark (flashlight off or dead)
      darkAdapt: 3.5,   // seconds for the eyes to get used to the dark
      pick: 0.8,        // pick-up distance for bells and batteries
      hideReach: 1.35,  // how close to a resting bell Kurai must be to slip under it
      hideSettle: 0.35  // seconds under a bell before Kurai can come out again (a double press must not undo the hide)
    },

    // How far each sound carries. The creature hears a sound if it is inside this radius.
    noise: {
      walk: 3.6,
      run: 11,
      runPerBell: 1.5,  // each carried bell jingles: running gets louder
      crunch: 10,       // stepping on bronze swarf, even at a walk
      ting: 999,        // lifting a bell rings it: heard everywhere
      click: 1.6,       // flashlight switch
      wallMuffle: 0.7   // radius multiplier when a wall stands between sound and creature
    },

    light: {
      range: 6.2,
      half: 0.56,       // half-angle of the cone, radians
      life: 150,        // seconds of light in a full battery
      low: 0.2,         // below this the light flickers
      cell: 0.4         // what one spare battery gives back
    },

    lull: {
      drift: 1.4,       // wandering
      investigate: 1.75, // walking to something it heard
      rush: 2.9,        // hurrying to a bell that just rang
      search: 1.3,      // circling the last place it heard
      track: 2.4,       // following Kurai's trail: faster than Kurai walks, slower than Kurai runs
      trailFind: 2.5,   // it picks up the trail if Kurai walked this close to the place it came to look at...
      trailLife: 40,    // ...less than this many seconds ago
      hunt: 2.8,        // first second of a hunt
      huntMax: 4.5,     // after heatUp seconds of hearing you non-stop (faster than Kurai runs)
      heatUp: 6,
      heatDown: 3,
      perBell: 0.06,    // +6% speed for each bell Kurai carries
      touch: 0.95,      // catch distance
      closeHunt: 2.2,   // a footstep heard this close starts a hunt
      tooCloseToHide: 1.6, // hiding fails if it is hunting and this close
      searchTime: 4.5,
      huntSearchTime: 8,
      driftNear: 8,     // when wandering it favours rooms about this far from Kurai...
      driftSpread: 6,   // ...give or take this much
      driftAway: 18,    // ...but straight after losing a trail (no running, no swarf), a room about this far away, never nearer than half of it
      firstWait: 7,     // seconds of peace at the start of a run
      hearRange: 11     // Kurai hears the Lull from this far
    }
  };
})();
