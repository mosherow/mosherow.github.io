/* ==========================================================
   The guitar. Each note is built from scratch the way a real
   string works: a burst of noise goes round and round a loop
   the length of the string, losing its edge as it rings.
   (No recordings, nothing to download.)

   Everything is silent until the visitor turns sound on.
   ========================================================== */

(function () {
  'use strict';

  // the open strings of a guitar in standard tuning: E A D G B E
  var OPEN = [82.41, 110.0, 146.83, 196.0, 246.94, 329.63];

  var ctx = null, out = null, notes = {}, on = false;

  function setup() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    out = ctx.createGain();
    out.gain.value = 0.5;
    var squash = ctx.createDynamicsCompressor();
    // a small room, so the notes don't sound like they're in a box
    var room = ctx.createConvolver(), wet = ctx.createGain(), len = Math.floor(ctx.sampleRate * 1.6);
    var echo = ctx.createBuffer(2, len, ctx.sampleRate);
    for (var c = 0; c < 2; c++) {
      var d = echo.getChannelData(c);
      for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    room.buffer = echo;
    wet.gain.value = 0.16;
    out.connect(squash);
    out.connect(room); room.connect(wet); wet.connect(squash);
    squash.connect(ctx.destination);
    return true;
  }

  // Makes one plucked note and keeps it for next time.
  function note(freq) {
    if (notes[freq]) return notes[freq];
    var sr = ctx.sampleRate, n = Math.floor(sr * 3), buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
    var period = sr / freq - 0.5, size = Math.floor(period), frac = period - size, loop = new Float32Array(size + 1);
    var soft = 0, i;
    for (i = 0; i <= size; i++) {
      // a softer burst of noise sounds like fingers rather than a hard pick
      soft += ((Math.random() * 2 - 1) - soft) * 0.55;
      loop[i] = soft;
    }
    // where the string was plucked thins out some overtones
    var spot = Math.floor(size * 0.18), burst = loop.slice();
    for (i = 0; i <= size; i++) loop[i] = burst[i] - 0.8 * burst[(i + size - spot) % (size + 1)];
    var at = 0, last = 0, keep = Math.pow(0.001, 1 / (freq * (3.6 - Math.min(1.8, freq / 260))));
    for (i = 0; i < n; i++) {
      var a = loop[at], b = loop[(at + 1) % (size + 1)], s = a + (b - a) * (1 - frac);
      var y = (s * 0.5 + last * 0.5) * keep;
      last = s;
      loop[at] = y;
      at = (at + 1) % (size + 1);
      d[i] = a * Math.min(1, (n - i) / (sr * 0.4));
    }
    return (notes[freq] = buf);
  }

  function play(freq, loud, pan, wait) {
    if (!on || !ctx) return;
    var src = ctx.createBufferSource(), g = ctx.createGain(), tone = ctx.createBiquadFilter();
    src.buffer = note(freq);
    tone.type = 'lowpass';
    tone.frequency.value = 1400 + 3600 * loud;     // harder plucks are brighter
    g.gain.value = 0.15 + 0.6 * loud;
    src.connect(tone); tone.connect(g);
    if (ctx.createStereoPanner) {
      var p = ctx.createStereoPanner();
      p.pan.value = Math.max(-0.7, Math.min(0.7, pan || 0));
      g.connect(p); p.connect(out);
    } else g.connect(out);
    src.start(ctx.currentTime + (wait || 0));
  }

  window.Guitar = {
    supported: !!(window.AudioContext || window.webkitAudioContext),
    isOn: function () { return on; },
    turn: function (want) {
      if (want && !ctx && !setup()) return false;
      on = want;
      if (ctx) { if (want) ctx.resume(); else ctx.suspend(); }
      return on;
    },
    string: function (i, loud, pan, wait) { play(OPEN[i], loud, pan, wait); }
  };
})();
