/* ==========================================================
   The electric guitar. Each note is worked out from scratch,
   then played through the same chain a real one goes through:

     string > pickups > amp > speaker > chorus > reverb

   The amp sits right at the edge of breaking up: gentle plucks
   stay clean, and hard ones (or a full strum) crunch a little.
   (No recordings, nothing to download.)

   Everything is silent until the visitor turns sound on.
   ========================================================== */

(function () {
  'use strict';

  // the open strings of a guitar in standard tuning: E A D G B E
  var OPEN = [82.41, 110.0, 146.83, 196.0, 246.94, 329.63];
  var SECONDS = 6;      // how long a note can ring

  // ---- the tone. These are the knobs to turn.
  var CRUNCH = 2.6;     // how hard the amp is pushed
  var TREBLE = 7;       // how bright it is, in decibels
  var SHIMMER = 0.6;    // how much chorus
  var REVERB = 0.24;    // how much room
  var VOLUME = 0.32;

  var ctx = null, input = null, notes = [], ringing = [], on = false;

  function filter(type, freq, q, gain) {
    var f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq;
    if (q !== undefined) f.Q.value = q;
    if (gain !== undefined) f.gain.value = gain;
    return f;
  }
  function level(v) { var g = ctx.createGain(); g.gain.value = v; return g; }
  function chain(parts) {
    for (var i = 1; i < parts.length; i++) parts[i - 1].connect(parts[i]);
    return parts[parts.length - 1];
  }

  // A tube amp: quiet sounds pass straight through, loud ones get squashed,
  // slightly more on one side than the other.
  function tube() {
    var n = 2049, curve = new Float32Array(n), lean = 0.18, rest = Math.tanh(lean);
    for (var i = 0; i < n; i++) curve[i] = Math.tanh((i / (n - 1) * 2 - 1) * 4 + lean) - rest;
    var s = ctx.createWaveShaper();
    s.curve = curve; s.oversample = '4x';
    return s;
  }

  // A copy of each side, drifting slightly in and out of tune. The two
  // sides drift separately, which is what makes it sound wide.
  function chorus(from, to) {
    var split = ctx.createChannelSplitter(2), join = ctx.createChannelMerger(2);
    from.connect(split);
    [[0.011, 0.62], [0.016, 0.83]].forEach(function (c, side) {
      var d = ctx.createDelay(0.05), lfo = ctx.createOscillator(), depth = level(0.0013);
      d.delayTime.value = c[0]; lfo.frequency.value = c[1];
      lfo.connect(depth); depth.connect(d.delayTime); lfo.start();
      split.connect(d, side);
      chain([d, filter('highpass', 350), level(SHIMMER)]).connect(join, 0, side);
    });
    join.connect(to);
  }

  function reverb(from, to) {
    var sr = ctx.sampleRate, len = Math.floor(sr * 2.2), gap = Math.floor(sr * 0.018), echo = ctx.createBuffer(2, len, sr);
    for (var c = 0; c < 2; c++) {
      var d = echo.getChannelData(c), soft = 0;
      for (var i = gap; i < len; i++) {
        var t = i / len;
        soft += ((Math.random() * 2 - 1) - soft) * (0.75 - 0.55 * t);   // the tail gets darker as it fades
        d[i] = soft * Math.pow(1 - t, 3.4);
      }
    }
    var room = ctx.createConvolver();
    room.buffer = echo;
    chain([from, filter('highpass', 260), room, level(REVERB), to]);
  }

  function setup() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    input = level(1);
    var speaker = level(1), master = level(VOLUME), limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -9; limit.knee.value = 6; limit.ratio.value = 12;
    limit.attack.value = 0.002; limit.release.value = 0.18;
    chain([
      input,
      filter('highpass', 110),
      filter('highshelf', 1500, undefined, TREBLE),
      filter('lowpass', 5200, 4),               // the pickups' bright peak (Q is in dB here)
      level(CRUNCH / 4), tube(), level(1 / CRUNCH),
      filter('highpass', 95),                   // the speaker cabinet
      filter('peaking', 420, 0.9, -3.5),
      filter('peaking', 2900, 0.8, 5),
      filter('lowpass', 7200, 0),
      speaker
    ]);
    speaker.connect(master);
    chorus(speaker, master);
    reverb(speaker, master);
    chain([master, limit, ctx.destination]);
    OPEN.forEach(function (f, i) { notes[i] = note(f); });
    return true;
  }

  // One plucked string: a wave travels round a loop as long as the string
  // and loses a little of its edge each time.
  function ring(d, freq, beta, seconds, dull, amount) {
    var sr = ctx.sampleRate, period = sr / freq, size = Math.floor(period - dull - 0.1), rest = period - dull - size;
    var tune = (1 - rest) / (1 + rest), keep = Math.pow(0.001, 1 / (freq * seconds));
    var loop = new Float32Array(size), soft = 0, i;
    for (i = 0; i < size; i++) {
      // the kink a pick leaves in the string, plus a little scrape
      var kink = (i / size < beta ? 1 - beta : -beta) + (Math.random() - 0.5) * 0.16;
      soft += (kink - soft) * 0.85;
      loop[i] = soft;
    }
    var at = 0, last = 0, inWas = 0, outWas = 0;
    for (i = 0; i < d.length; i++) {
      var x = loop[at];
      d[i] += x * amount;
      var y = ((1 - dull) * x + dull * last) * keep;
      last = x;
      outWas = tune * y + inWas - tune * outWas;   // fine tuning, between samples
      inWas = y;
      loop[at] = outWas;
      if (++at === size) at = 0;
    }
  }

  function note(freq) {
    var sr = ctx.sampleRate, n = Math.floor(sr * SECONDS), string = new Float32Array(n), i;
    var buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0), high = freq / 330;
    // a real string swings in two directions at once, never perfectly in
    // tune with each other, which makes the note shimmer as it rings
    ring(string, freq * 1.0002, 0.14, 7.5 - 2.5 * high, 0.16, 0.65);
    ring(string, freq * 0.9998, 0.14, 4.5 - 1.5 * high, 0.24, 0.35);
    // two pickups at once, bridge and middle, for a glassy tone
    var bridge = Math.round(sr / freq * 0.075), middle = Math.round(sr / freq * 0.23), peak = 0;
    for (i = 0; i < n; i++) {
      d[i] = string[i] - 0.5 * (string[i - bridge] || 0) - 0.5 * (string[i - middle] || 0);
      if (Math.abs(d[i]) > peak) peak = Math.abs(d[i]);
    }
    for (i = 0; i < n; i++) d[i] *= Math.min(1, i / (sr * 0.0006), (n - i) / (sr * 0.8)) / peak;
    return buf;
  }

  // i = which string (0 is low E), loud = 0 to 1, side = -1 (left) to 1
  // (right), wait = seconds from now
  function string(i, loud, side, wait) {
    if (!on || !ctx) return;
    var when = ctx.currentTime + (wait || 0), was = ringing[i];
    if (was) {                                     // plucking a ringing string stops the old note
      was.gain.gain.setTargetAtTime(0, when, 0.008);
      was.src.stop(when + 0.08);
    }
    var src = ctx.createBufferSource(), g = level(0.12 + 0.5 * loud);
    src.buffer = notes[i];
    chain([src, filter('lowpass', 2600 + 6000 * loud, 0), g]);   // harder plucks are brighter
    // full strength on the near side, quieter on the far one
    var far = Math.tan((1 - Math.min(1, Math.abs(side))) * Math.PI / 4);
    var left = level(side > 0 ? far : 1), right = level(side < 0 ? far : 1), both = ctx.createChannelMerger(2);
    g.connect(left); g.connect(right);
    left.connect(both, 0, 0); right.connect(both, 0, 1);
    both.connect(input);
    src.start(when);
    ringing[i] = { src: src, gain: g };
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
    string: string
  };
})();
