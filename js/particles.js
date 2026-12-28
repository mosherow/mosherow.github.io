/* ==========================================================
   The 3D dot animation.

   Thousands of dots are drawn on the <canvas id="stage">.
   Each section of the page has a "scene" (a shape the dots
   form). As the visitor scrolls from one section to the next,
   the dots fly from one shape to the other.

   To change where a shape sits or how big it is, edit SCENES
   below. x and y are positions (-1 = left/bottom edge,
   1 = right/top edge), s is size, a is brightness.
   "d" is for desktop screens, "m" is for phones.
   ========================================================== */

(function () {
  'use strict';

  var SCENES = {
    portrait:  { shape: 'portrait',  d: { x: 0.14,  y: -0.14, s: 1.5,  a: 1.0 },  m: { x: 0,    y: 0.17,  s: 1.1,  a: 1.0 },  tilt: 0,    rot: 0,   spin: 0 },
    field:     { shape: 'field',     d: { x: 0,     y: 0,     s: 1.0,  a: 0.5 },  m: { x: 0,    y: 0,     s: 1.0,  a: 0.4 },  tilt: 0,    rot: 0,   spin: 0.03 },
    record:    { shape: 'record',    d: { x: 0.56,  y: -0.05, s: 1.14, a: 0.9 },  m: { x: 0.06, y: 0.05,  s: 0.62, a: 0.3 },  tilt: 1.0,  rot: 0,   spin: 0.22, whole: true },
    bars:      { shape: 'bars',      d: { x: -0.56, y: 0.02,  s: 0.92, a: 0.72 },  m: { x: 0,    y: -0.1,  s: 0.56, a: 0.17 }, tilt: 0.1,  rot: 0.5, spin: 0 },
    flock:     { shape: 'flock',     d: { x: -0.5,  y: 0.02,  s: 0.68, a: 0.8 },  m: { x: 0,    y: -0.05, s: 0.46, a: 0.17 }, tilt: -0.24, rot: 0.2,  spin: 0 },
    guitarist: { shape: 'guitarist', d: { x: 0.5,   y: -0.02, s: 1.14, a: 1.0 },  n: { x: 0.57, s: 0.8 }, m: { x: 0.03, y: 0,     s: 0.6,  a: 0.28 }, tilt: 0,    rot: 0,   spin: 0, face: true },
    strings:   { shape: 'strings',   d: { x: 0,     y: -0.08, s: 1.0,  a: 1.0 },  m: { x: 0.04, y: -0.06, s: 1.0,  a: 1.0 },  tilt: -0.2, rot: -0.2, spin: 0, neck: true },
    crowd:     { shape: 'crowd',     d: { x: 0,     y: 0,     s: 1.0,  a: 1.0 },  m: { x: 0,    y: 0,     s: 1.0,  a: 1.0 },  tilt: 0,    rot: 0,   spin: 0 }
  };

  // The record's needle arm: where it pivots, how long it is, and how far
  // from the record's center the needle starts and ends (1 = the edge).
  var PIVOT = [0.62, -1.05], ARM = 1.4, NEEDLE_START = 0.985, NEEDLE_END = 0.37;

  var COLOR_BG = [14 / 255, 13 / 255, 12 / 255];
  var COLOR_DOT = [0.925, 0.905, 0.875];
  var COLOR_ACCENT = [0.85, 0.66, 0.31];

  var CAMERA = 5.0;          // camera distance
  var HALF_HEIGHT = 1.5;     // how much of the 3D world fits from center to top of screen

  // ---------------------------------------------------------
  // Shaders (small programs that run on the graphics chip)
  // ---------------------------------------------------------

  var VERT = [
    'precision highp float;',
    'attribute vec4 aFrom;',
    'attribute vec4 aTo;',
    'attribute vec3 aRand;',
    'attribute vec3 aWingFrom;',
    'attribute vec3 aWingTo;',
    'uniform float uProgress, uTime, uAspect, uFocal, uCam, uSize, uDpr, uMotion, uMouseOn;',
    'uniform vec2 uRotFrom, uRotTo;',
    'uniform vec3 uOffFrom, uOffTo;',
    'uniform float uAlphaFrom, uAlphaTo, uPixels;',
    'uniform vec2 uView, uMouse;',
    'uniform highp vec3 uColor;',
    'uniform vec3 uAccent;',
    'uniform vec2 uPivot;',
    'uniform float uArm;',
    'uniform float uRoll;',   // how steeply the guitar neck climbs
    'uniform vec3 uPluck[6];',   // the six strings: how hard, where along it, wobble timing
    'uniform vec4 uSpot[5];',   // spotlights on the crowd: x, z, 1 / size squared, strength
    'varying float vAlpha, vSolid, vTone;',
    'varying vec3 vColor;',
    'vec3 rotX(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(p.x, c*p.y - s*p.z, s*p.y + c*p.z); }',
    'vec3 rotY(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(c*p.x + s*p.z, p.y, -s*p.x + c*p.z); }',
    // Per-dot motion marks ("wing"). Every shape's dots are all zeros,
    // which means "never move on their own", except these kinds:
    //  z = 1: the lead bird's wing. x = how far out along the wing the dot
    //     is (+ one side, - the other), y = flap timing. The wing swings
    //     up and down around the body, and the body bobs against it.
    //  z = 2 to 4: a speaker cone. x, y and (z - 2) are how far that dot
    //     moves at the peak of each beat. Nothing else uses the beat.
    //  z = 5 to 7: a person in the crowd (6 and up: their raised arms).
    //     x = their timing, y = how high they jump. The part after the
    //     decimal point is the size of a dark disc (a dot with negative
    //     brightness) that hides the people behind this one.
    //  z = 10 to 15: one of six guitar strings. x = place along the string
    //     (0 to 1), y = this dot's own wobble timing. z = 16: the fretboard.
    //  z = -1: a groove on the record. It doesn't move on its own, but its
    //     brightness comes from glow() below.
    //  z = -2: the needle arm, which swings on its pivot and doesn't spin.
    // Light catching the record's grooves: two bright wedges that depend on
    // where a dot is right now, not on which dot it is. So the reflections
    // stay put while the record spins underneath them.
    'float glow(vec4 dot4, vec3 wing, vec2 rot){',
    '  if (wing.z > -0.5 || wing.z < -1.5) return dot4.w;',
    '  vec3 q = rotY(dot4.xyz, rot.y);',
    '  float c = abs(cos(atan(q.z, q.x) + length(q.xz) * 0.9));',
    '  return 0.22 + 0.6 * pow(max(c, 0.0001), 7.0);',
    '}',
    'float crowd(vec3 wing){ return step(4.5, wing.z) - step(9.0, wing.z); }',
    'float guitar(vec3 wing){ return step(9.0, wing.z); }',
    'vec3 place(vec3 p, vec3 wing, vec2 rot, vec3 off){',
    '  float isFlap = step(0.5, wing.z) - step(1.5, wing.z);',
    '  float isCone = step(1.5, wing.z) - step(4.5, wing.z);',
    '  float flap = sin(uTime * 4.0 + wing.y);',
    '  float ang = isFlap * flap * (0.8 + 1.6 * abs(wing.x));',
    '  p.y += isFlap * (abs(wing.x) * sin(ang) - 0.022 * flap);',
    '  p.z -= isFlap * wing.x * (1.0 - cos(ang));',
    // a kick drum at 100 beats per minute: a quick push out, then a slow settle
    '  float k = fract(uTime * 1.6667) * 9.0;',
    '  p += isCone * k * exp(1.0 - k) * vec3(wing.x, wing.y, wing.z - 2.0);',
    // the crowd: everyone lands on the beat, give or take. Each person has
    // their own timing (wing.x) and height (wing.y), and drifts a little
    // ahead of and behind the beat. Raised arms pump a bit extra.
    '  float isCrowd = crowd(wing);',
    '  float beat = uTime * 5.236 + wing.x + 0.16 * sin(uTime * 0.5 + wing.x * 40.0);',
    '  float hop = abs(sin(beat));',
    '  p.y += isCrowd * hop * (wing.y + 0.03 * step(6.0, wing.z));',
    '  p.x += isCrowd * 0.009 * sin(beat * 0.5 + wing.y * 90.0);',
    '  if (wing.z > 9.0 && wing.z < 15.5) {',
    '    vec3 pl = uPluck[int(wing.z - 9.5)];',
    '    float bend = wing.x < pl.y ? wing.x / pl.y : (1.0 - wing.x) / (1.0 - pl.y);',
    '    float body = mix(bend, sin(3.14159 * wing.x), clamp(pl.z * 0.12, 0.0, 1.0));',
    '    p.y += pl.x * body * sin(pl.z * 6.2832 + wing.y);',
    '    p.y += pl.x * 0.3 * sin(6.2832 * wing.x) * sin(pl.z * 12.566 + wing.y);',
    '  }',
    '  float isArm = step(wing.z, -1.5);',
    '  p.xz -= isArm * uPivot;',
    '  p = rotY(p, isArm * uArm);',
    '  p.xz += isArm * uPivot;',
    '  if (wing.z > 9.0) { float rc = cos(uRoll), rs = sin(uRoll); p.xy = vec2(rc * p.x - rs * p.y, rs * p.x + rc * p.y); }',
    '  p = rotY(p, rot.y * (1.0 - isArm));',
    '  p = rotX(p, rot.x);',
    // the crowd fills the whole width, so it turns only slightly with the cursor
    // (the guitar doesn't turn at all, so its strings stay where you aim)
    '  float still = 1.0 - 0.8 * isCrowd - guitar(wing);',
    '  p = rotY(p, uView.y * still);',
    '  p = rotX(p, uView.x * still);',
    '  p *= off.z;',
    '  p.xy += off.xy;',
    '  return p;',
    '}',
    'void main(){',
    '  float t = clamp(uProgress * 1.5 - aRand.x * 0.5, 0.0, 1.0);',
    '  t = t * t * (3.0 - 2.0 * t);',
    '  vec3 a = place(aFrom.xyz, aWingFrom, uRotFrom, uOffFrom);',
    '  vec3 b = place(aTo.xyz, aWingTo, uRotTo, uOffTo);',
    '  vec3 p = mix(a, b, t);',
    '  float burst = sin(3.14159265 * t);',
    '  p += (aRand - 0.5) * vec3(1.5, 1.1, 1.5) * burst * 0.5;',
    '  float inCrowd = mix(crowd(aWingFrom), crowd(aWingTo), t);',
    '  float inGuitar = mix(guitar(aWingFrom), guitar(aWingTo), t);',
    '  p += uMotion * (1.0 - 0.9 * inCrowd - 0.75 * inGuitar) * 0.011 * vec3(sin(uTime * 0.7 + aRand.y * 50.0), cos(uTime * 0.6 + aRand.z * 50.0), sin(uTime * 0.5 + aRand.x * 50.0));',
    '  float z = uCam - p.z;',
    '  vec2 ndc = vec2(p.x * uFocal / uAspect, p.y * uFocal) / z;',
    '  vec2 d = (ndc - uMouse) * vec2(uAspect, 1.0);',
    '  float dist = length(d);',
    '  float push = uMouseOn * smoothstep(0.26, 0.0, dist) * 0.05 * (1.0 - 0.8 * inGuitar);',
    '  ndc += (d / (dist + 0.0001)) * push / vec2(uAspect, 1.0);',
    '  gl_Position = vec4(ndc, 0.0, 1.0);',
    '  float alpha = mix(glow(aFrom, aWingFrom, uRotFrom) * uAlphaFrom, glow(aTo, aWingTo, uRotTo) * uAlphaTo, t);',
    // people under a spotlight light up
    '  float hit = 0.0;',
    '  if (inCrowd > 0.5) for (int k = 0; k < 5; k++) {',
    '    vec2 q = aTo.xz - uSpot[k].xy;',
    '    hit += uSpot[k].w * exp(-dot(q, q) * uSpot[k].z);',
    '  }',
    '  vSolid = step(alpha, -0.02);',
    '  vAlpha = mix(alpha * (0.5 + 0.5 * aRand.y), clamp(-alpha, 0.0, 1.0), vSolid);',
    '  vTone = max(0.0, -alpha - 1.0) * (1.0 - 0.22 * inCrowd + 2.3 * hit);',
    '  vAlpha *= 1.0 + 2.4 * hit * (1.0 - vSolid);',
    '  vColor = mix(uColor, uAccent, step(0.955, aRand.z));',
    '  gl_PointSize = max(1.0, uSize * uDpr * (uCam / z) * (0.55 + 0.9 * aRand.z));',
    // finer dots for the guitar's frets and birds, so their outlines stay crisp
    '  gl_PointSize = max(1.0, gl_PointSize * (1.0 - 0.38 * mix(step(15.5, aWingFrom.z), step(15.5, aWingTo.z), t)));',
    '  float radius = max(fract(aWingFrom.z) * crowd(aWingFrom), fract(aWingTo.z) * crowd(aWingTo));',
    '  if (vSolid > 0.5) gl_PointSize = radius * uFocal * uPixels / z;',
    '}'
  ].join('\n');

  var FRAG = [
    'precision highp float;',
    'varying float vAlpha, vSolid, vTone;',
    'varying vec3 vColor;',
    'uniform vec3 uBg, uColor;',
    'void main(){',
    '  if (vSolid > 0.5) {',
    // a person's silhouette: dark, with stage light catching the top edge
    '    float r = length((gl_PointCoord - 0.5) * vec2(1.24, 1.0));',   // heads are taller than wide
    '    float k = smoothstep(0.5, 0.44, r) * vAlpha;',
    '    float light = vTone * smoothstep(0.24, 0.48, r) * smoothstep(0.62, 0.08, gl_PointCoord.y);',
    '    gl_FragColor = vec4(mix(uBg, uColor, min(1.0, light)) * k, k);',
    '    return;',
    '  }',
    '  float d = length(gl_PointCoord - 0.5);',
    '  float a = smoothstep(0.5, 0.12, d) * vAlpha;',
    '  gl_FragColor = vec4(vColor * a, 0.0);',   // 0 = adds light, covers nothing
    '}'
  ].join('\n');

  // Light beams: each is a long thin strip. vSide / vWide says how far a
  // point is from the middle of its beam (0 = middle, 1 = edge).
  var BEAM_VERT = [
    'precision highp float;',
    'attribute vec4 aSpot;',    // place on screen (x, y), distance from the middle, half width
    'attribute vec4 aLook;',    // how far along (0 to 1), strength, gold (0 or 1), laser (1) or spotlight (0)
    'varying vec2 vPos, vEdge;',
    'varying vec4 vLook;',
    'void main(){ vPos = aSpot.xy; vEdge = aSpot.zw; vLook = aLook; gl_Position = vec4(aSpot.xy, 0.0, 1.0); }'
  ].join('\n');

  var BEAM_FRAG = [
    'precision highp float;',
    'uniform float uTime;',
    'uniform vec3 uColor, uAccent, uQuiet;',
    'varying vec2 vPos, vEdge;',
    'varying vec4 vLook;',
    'void main(){',
    '  float u = abs(vEdge.x) / vEdge.y;',
    '  float soft = max(0.0, 1.0 - u * u);',
    '  float laser = 0.9 * exp(-u * u * 40.0) + 0.2 * soft * soft * soft;',
    '  float a = mix(soft * soft * mix(1.0, 0.25, vLook.x), laser * mix(1.0, 0.55, vLook.x), vLook.w);',
    '  a *= smoothstep(1.0, 0.86, vLook.x);',
    // drifting haze for the light to catch on
    '  float haze = sin(vPos.x * 5.0 + uTime * 0.35 + 1.7 * sin(vPos.y * 6.0 - uTime * 0.28)) * sin(vPos.y * 7.0 + vPos.x * 3.0 - uTime * 0.22);',
    '  a *= 0.82 + 0.28 * haze;',
    // dimmer behind the words, so they stay easy to read
    '  a *= 1.0 - uQuiet.z * smoothstep(0.25, -0.15, vPos.x - uQuiet.x) * smoothstep(-0.1, 0.12, vPos.y - uQuiet.y);',
    '  gl_FragColor = vec4(mix(uColor, uAccent, vLook.z) * a * vLook.y, 0.0);',
    '}'
  ].join('\n');

  // ---------------------------------------------------------
  // Shapes. Each returns a list of N dots: x, y, z, brightness.
  // ---------------------------------------------------------

  function makeField(N) {
    var out = new Float32Array(N * 4);
    for (var i = 0; i < N; i++) {
      out[i * 4] = (Math.random() - 0.5) * 6.6;
      out[i * 4 + 1] = (Math.random() - 0.5) * 3.8;
      out[i * 4 + 2] = (Math.random() - 0.5) * 3.2;
      out[i * 4 + 3] = 0.12 + Math.pow(Math.random(), 3) * 0.75;
    }
    return out;
  }

  // A vinyl record lying flat (the scene tilts it toward the viewer).
  function makeRecord(N) {
    var out = new Float32Array(N * 4), wing = new Float32Array(N * 3);
    function inGap(r) {
      return (r > 0.515 && r < 0.535) || (r > 0.695 && r < 0.712) || (r > 0.86 && r < 0.874);
    }
    for (var i = 0; i < N; i++) {
      var u = Math.random();
      var th = Math.random() * Math.PI * 2;
      var r, alpha;
      if (i % 20 === 0) { armDot(out, wing, i); continue; }
      if (u < 0.09) {
        // center label
        r = 0.065 + 0.235 * Math.sqrt(Math.random());
        alpha = 0.55;
        if (Math.random() < 0.45) {
          // two short arcs, like text printed on the label
          var inner = Math.random() < 0.5;
          r = (inner ? 0.15 : 0.215) + (Math.random() - 0.5) * 0.008;
          th = (inner ? 3.3 : 0.4) + Math.random() * 1.7;
          alpha = 1.0;
        }
      } else if (u < 0.125) {
        // outer edge
        r = 1.0 + (Math.random() - 0.5) * 0.008;
        alpha = 0.95;
      } else if (u < 0.15) {
        // edge of the label
        r = 0.31 + (Math.random() - 0.5) * 0.006;
        alpha = 0.8;
      } else {
        // grooves
        do {
          r = Math.sqrt(0.34 * 0.34 + Math.random() * (0.975 * 0.975 - 0.34 * 0.34));
        } while (inGap(r));
        r = Math.round(r / 0.0175) * 0.0175 + (Math.random() - 0.5) * 0.0035;
        // mark it as a groove: glow() in the shader sets its brightness
        alpha = 0.22;
        wing[i * 3 + 2] = -1;
      }
      out[i * 4] = r * Math.cos(th);
      out[i * 4 + 1] = (Math.random() - 0.5) * 0.012;
      out[i * 4 + 2] = r * Math.sin(th);
      out[i * 4 + 3] = alpha;
    }
    return { pos: out, wing: wing };
  }

  // One dot of the needle arm. It is built pointing straight from the pivot
  // to the middle of the record; the shader swings it out to the groove.
  function armDot(out, wing, i) {
    var D = Math.sqrt(PIVOT[0] * PIVOT[0] + PIVOT[1] * PIVOT[1]);
    var dx = -PIVOT[0] / D, dz = -PIVOT[1] / D, u = Math.random(), th = Math.random() * Math.PI * 2;
    var along, side, y, a = 0.95;
    if (u < 0.46) {                                   // the long tube
      along = Math.random() * (ARM - 0.1);
      side = Math.cos(th) * 0.011; y = 0.12 + Math.sin(th) * 0.011 - 0.05 * along / ARM;
    } else if (u < 0.64) {                            // the head that holds the needle
      along = ARM - 0.14 + Math.random() * 0.15;
      side = (Math.random() - 0.5) * 0.07; y = 0.05 + Math.random() * 0.03;
      if (Math.random() < 0.15) { along = ARM; side = 0; y = Math.random() * 0.06; }
    } else if (u < 0.8) {                             // the weight at the back
      along = -0.1 - Math.random() * 0.1;
      side = Math.cos(th) * 0.045; y = 0.12 + Math.sin(th) * 0.045;
    } else {                                          // the round base it turns on
      var rr = Math.random() < 0.5 ? 0.1 : 0.1 * Math.sqrt(Math.random());
      along = rr * Math.cos(th); side = rr * Math.sin(th); y = Math.random() < 0.5 ? 0.1 : Math.random() * 0.1; a = 0.7;
    }
    out[i * 4] = PIVOT[0] + dx * along - dz * side;
    out[i * 4 + 1] = y;
    out[i * 4 + 2] = PIVOT[1] + dz * along + dx * side;
    out[i * 4 + 3] = a;
    wing[i * 3 + 2] = -2;
  }

  // Rows of level-meter bars: part equalizer, part bar chart.
  function makeBars(N) {
    var out = new Float32Array(N * 4);
    var bars = 20, width = 2.3, step = width / bars, bw = step * 0.56, seg = 0.058, floor = -0.78;
    var heights = [], total = 0;
    for (var b = 0; b < bars; b++) {
      var arch = Math.pow(Math.sin(Math.PI * (b + 0.5) / bars), 0.55);
      var wob = 0.56 + 0.44 * Math.sin(b * 1.71 + 0.6) * Math.cos(b * 0.63 + 0.2);
      var hgt = Math.max(0.16, 1.5 * arch * wob);
      hgt = Math.max(seg * 2, Math.round(hgt / seg) * seg);
      heights.push(hgt);
      total += hgt;
    }
    for (var i = 0; i < N; i++) {
      // pick a bar, taller bars get more dots
      var t = Math.random() * total, bi = 0;
      while (bi < bars - 1 && t > heights[bi]) { t -= heights[bi]; bi++; }
      var h = heights[bi];
      var cx = -width / 2 + (bi + 0.5) * step;
      var y, alpha;
      if (Math.random() < 0.07) {
        // bright cap on top of each bar
        y = h + seg * 0.9 + (Math.random() - 0.5) * 0.006;
        alpha = 1.0;
      } else {
        var k = Math.floor(Math.random() * Math.round(h / seg));
        y = (k + Math.random() * 0.66) * seg;
        alpha = 0.3 + 0.5 * (y / 1.5);
      }
      // dots sit on the faces of a thin box so the bars read as solid
      var fx = (Math.random() - 0.5) * bw, fz = (Math.random() - 0.5) * bw;
      if (Math.random() < 0.5) { fx = (Math.random() < 0.5 ? -0.5 : 0.5) * bw; } else { fz = (Math.random() < 0.5 ? -0.5 : 0.5) * bw; }
      out[i * 4] = cx + fx;
      out[i * 4 + 1] = floor + y;
      out[i * 4 + 2] = fz;
      out[i * 4 + 3] = alpha;
    }
    return out;
  }

  // A flock of geese flying in a V, seen mostly from the side, like a
  // flock passing overhead. The lead bird is out front and biggest; the
  // birds get smaller toward the back of each arm, and the two arms are
  // uneven (one long and shallow, one short and steep). Only the leader
  // flaps; every other bird is frozen with its wings in its own position.
  // Returns the dots plus, for each dot, wing data the shader uses to
  // flap the leader (all zeros for the other birds).
  function makeFlock(N) {
    var pos = new Float32Array(N * 4), wing = new Float32Array(N * 3);

    // each bird: [x, y, size, brightness, wing angle (+ up, - down), wing bend, flaps?]
    var birds = [[0, 0, 1.15, 1, 0, 0, 1]];
    var upper = [1.0, -0.75, 0.6, 1.2, -0.9, 0.75], lower = [-0.8, 1.0, 0.55, -0.65, 1.1];
    function arm(poses, dx, dy, gap) {
      var x = 0, y = 0, prev = 1.15;
      for (var k = 1; k <= poses.length; k++) {
        var size = Math.max(0.4, 0.92 - 0.09 * k), step = gap * (prev + size) / 2;
        x += step * dx; y += step * dy; prev = size;
        birds.push([x, y, size, 0.9 - 0.07 * k, poses[k - 1], (k % 2 ? -0.35 : 0.3), 0]);
      }
    }
    arm(upper, -0.96, -0.3, 0.52);   // long, shallow arm
    arm(lower, -0.6, -0.82, 0.66);   // short, steep arm

    // share the dots out by bird size so small birds aren't overcrowded
    var weights = birds.map(function (b) { return b[2] * b[2]; }), wsum = 0;
    weights.forEach(function (w) { wsum += w; });
    var cx = 0.75, cy = 0.5, i = 0;

    function egg(cxp, cyp, rx, ry, rz) {
      var u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, rr = Math.sqrt(1 - u * u);
      return [cxp + u * rx, cyp + rr * Math.cos(th) * ry, rr * Math.sin(th) * rz];
    }

    for (var b = 0; b < birds.length; b++) {
      var B = birds[b], S = B[2];
      var n = b === birds.length - 1 ? N - i : Math.round(N * weights[b] / wsum);
      var phase = Math.random() * 6.28;
      for (var j = 0; j < n && i < N; j++, i++) {
        var q, a, reach = 0, r = Math.random();
        if (r < 0.17) {
          q = egg(0, 0, 0.11, 0.032, 0.036); a = 0.9;              // body
        } else if (r < 0.235) {
          var t = Math.random();                                   // neck, reaching forward and a little up
          q = [0.1 + t * 0.13, 0.008 + t * 0.02 + (Math.random() - 0.5) * 0.016, (Math.random() - 0.5) * 0.016]; a = 0.85;
        } else if (r < 0.27) {
          q = egg(0.245, 0.03, 0.026, 0.015, 0.015); a = 1.0;      // head
          if (Math.random() < 0.25) { q = [0.27 + Math.random() * 0.03, 0.025, 0]; }  // bill
        } else if (r < 0.29) {
          var tv = Math.random();                                  // tail
          q = [-0.11 - tv * 0.05, 0.004 + (Math.random() - 0.5) * 0.008, (Math.random() - 0.5) * (0.02 + tv * 0.04)]; a = 0.7;
        } else {
          // wing: wide at the shoulder, swept back, tapering to the tip,
          // rotated up or down around the body by this bird's wing angle
          var side = Math.random() < 0.5 ? -1 : 1, u;
          do { u = Math.random(); } while (Math.random() > 1 - 0.65 * u);
          var chord = 0.1 * (1 - 0.65 * u), lead = 0.045 - 0.17 * u * u, v = Math.random();
          var span = 0.33 * u, ang = B[4] + B[5] * u;
          q = [lead - v * chord, 0.012 + span * Math.sin(ang), side * (0.028 + span * Math.cos(ang))];
          a = v < 0.14 ? 1.0 : 0.45 + 0.3 * (1 - v);
          reach = side * span;
        }
        pos[i * 4] = cx + B[0] + q[0] * S;
        pos[i * 4 + 1] = cy + B[1] + q[1] * S;
        pos[i * 4 + 2] = q[2] * S - (1 - S) * 0.3;
        pos[i * 4 + 3] = a * B[3];
        if (B[6]) {
          wing[i * 3] = reach * S;
          wing[i * 3 + 1] = phase;
          wing[i * 3 + 2] = 1;
        }
      }
    }
    return { pos: pos, wing: wing };
  }

  // Two tower speakers that stand on either side of the guitarist,
  // turned slightly in toward him. Each has a big woofer (the cone that
  // pumps to the beat) and a small tweeter (which stays still).
  // Returns n dots plus their motion marks (see the shader: only the
  // woofer cones get the beat).
  function makeSpeakers(n) {
    var pos = new Float32Array(n * 4), wing = new Float32Array(n * 3);
    var W = 0.29, H = 0.7, D = 0.24, bottom = -0.84;
    // the speakers sit the same distance either side of the middle of
    // the guitarist's body (C), which is a little left of his photo's middle
    var C = -0.05, X = 0.7;
    var woofY = bottom + 0.25, woofR = 0.12, tweetY = bottom + 0.53, tweetR = 0.043;
    var edges = [
      [[-1, -1, -1], [1, -1, -1]], [[-1, 1, -1], [1, 1, -1]], [[-1, -1, 1], [1, -1, 1]], [[-1, 1, 1], [1, 1, 1]],
      [[-1, -1, -1], [-1, 1, -1]], [[1, -1, -1], [1, 1, -1]], [[-1, -1, 1], [-1, 1, 1]], [[1, -1, 1], [1, 1, 1]],
      [[-1, -1, -1], [-1, -1, 1]], [[1, -1, -1], [1, -1, 1]], [[-1, 1, -1], [-1, 1, 1]], [[1, 1, -1], [1, 1, 1]]
    ];
    for (var i = 0; i < n; i++) {
      var sgn = i % 2 ? 1 : -1, yaw = -sgn * 0.3, c = Math.cos(yaw), sn = Math.sin(yaw);
      var x, y, z, a, m = null, r = Math.random();
      if (r < 0.24) {
        // the cabinet's edges
        var e = edges[Math.floor(Math.random() * 12)], t = Math.random();
        x = (e[0][0] + (e[1][0] - e[0][0]) * t) * W / 2;
        y = bottom + H / 2 + (e[0][1] + (e[1][1] - e[0][1]) * t) * H / 2;
        z = (e[0][2] + (e[1][2] - e[0][2]) * t) * D / 2;
        a = 0.85;
      } else if (r < 0.3) {
        // a light dusting on the front, sides and top (the cabinet's body)
        var f = Math.random();
        if (f < 0.6) { x = (Math.random() - 0.5) * W; y = bottom + Math.random() * H; z = D / 2; }
        else if (f < 0.85) { x = (Math.random() < 0.5 ? -0.5 : 0.5) * W; y = bottom + Math.random() * H; z = (Math.random() - 0.5) * D; }
        else { x = (Math.random() - 0.5) * W; y = bottom + H; z = (Math.random() - 0.5) * D; }
        a = 0.22;
      } else if (r < 0.86) {
        // woofer: an outer ring, ridged cone, and a bright dust cap
        var th = Math.random() * Math.PI * 2, q = Math.random(), rr;
        if (q < 0.16) { rr = woofR * (1 + (Math.random() - 0.5) * 0.05); a = 1.0; }
        else if (q < 0.3) { rr = 0.035 * Math.sqrt(Math.random()); a = 1.0; }
        else { rr = 0.04 + Math.sqrt(Math.random()) * (woofR * 0.9 - 0.04); rr = Math.round(rr / 0.018) * 0.018; a = 0.45 + 0.35 * Math.random(); }
        x = rr * Math.cos(th); y = woofY + rr * Math.sin(th);
        z = D / 2 + 0.005 - 0.035 * (1 - rr / woofR);
        // how far it moves on each beat: the cone swells out and pushes
        // forward; the outer ring barely moves
        var give = rr > woofR * 0.95 ? 0.25 : 1;
        m = [x * 0.16 * give, (y - woofY) * 0.16 * give, 0.05 * give * (1 - 0.6 * (rr / woofR) * (rr / woofR))];
      } else {
        // tweeter
        var th2 = Math.random() * Math.PI * 2, rr2 = Math.random() < 0.4 ? tweetR : tweetR * Math.sqrt(Math.random());
        x = rr2 * Math.cos(th2); y = tweetY + rr2 * Math.sin(th2); z = D / 2 + 0.004;
        a = rr2 === tweetR ? 0.95 : 0.55;
      }
      // turn the cabinet toward the guitarist and set it in place
      pos[i * 4] = C + sgn * X + c * x + sn * z;
      pos[i * 4 + 1] = y;
      pos[i * 4 + 2] = -sn * x + c * z - 0.3;
      pos[i * 4 + 3] = a;
      if (m) {
        wing[i * 3] = c * m[0] + sn * m[2];
        wing[i * 3 + 1] = m[1];
        wing[i * 3 + 2] = 2 + (-sn * m[0] + c * m[2]);
      }
    }
    return { pos: pos, wing: wing };
  }

  // Six guitar strings running across the whole screen over a fretboard.
  // Visitors can play them (see main.js).
  // Between the frets are the bird inlays from Madden's own guitar, traced
  // from a photo of its neck. assets/shapes/birds.png holds them side by
  // side, one per fret in BIRD_FRETS, drawn so strings are 64 pixels apart.
  //
  // The neck has a real guitar's proportions (25-inch strings). Each fret is
  // a little narrower than the one before it, and the strings spread apart
  // slightly toward the body. As when you face someone playing, the nut is
  // off to the right, the frets get higher toward the left, and the low E
  // string is on top. x = 0 is the middle of what's on screen, around the
  // 12th fret.
  var STRING_LEN = 8.8, STRING_START = -4.4;
  var SCALE_LEN = 12.4, NUT = 0.498 * SCALE_LEN, BIRD_FRETS = [3, 5, 7, 9, 12, 15, 17, 19, 21];
  function stringGap(x) { return SCALE_LEN * (0.01136 + 0.0052 * (NUT - x) / SCALE_LEN); }
  function stringY(i, x) { return (2.5 - i) * stringGap(x); }
  function fretX(k) { return NUT - SCALE_LEN * (1 - Math.pow(2, -k / 12)); }
  // How the neck lies on this screen: how steeply it climbs, and its size.
  // Wide screens get a gentle slope and tall phones a steep one, always
  // sized so at least 15 frets fit.
  function neckPose(aspect) {
    var roll = Math.atan(0.404 * Math.pow(1.6 / aspect, 1.35));
    return { roll: roll, size: Math.min(aspect / Math.cos(roll), 1 / Math.sin(roll)) * 2 * HALF_HEIGHT / 5.18 };
  }
  function makeStrings(N, img) {
    var out = new Float32Array(N * 4), wing = new Float32Array(N * 3), birds = [];
    var c = document.createElement('canvas'), w = c.width = img.width, h = c.height = img.height, cell = w / BIRD_FRETS.length;
    var g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    var px = g.getImageData(0, 0, w, h).data;
    for (var p = 0; p < w * h; p++) if (px[p * 4] > 127 && p % w >= cell) birds.push(p);   // the one at fret 3 is always off screen
    for (var i = 0; i < N; i++) {
      var r = Math.random(), x, y, z, a;
      if (r < 0.6) {
        var s = Math.floor(Math.random() * 6), along = Math.random(), th = Math.random() * Math.PI * 2;
        var thick = 0.0125 - s * 0.0014;             // low strings are thicker
        x = STRING_START + along * STRING_LEN; y = stringY(s, x) + Math.cos(th) * thick; z = 0.05 + Math.sin(th) * thick;
        a = 0.45 + 0.75 * Math.max(0, Math.cos(th - 0.6));
        wing[i * 3] = along; wing[i * 3 + 1] = (Math.random() - 0.5) * 2.4; wing[i * 3 + 2] = 10 + s;
      } else if (r < 0.7) {                          // frets
        x = fretX(4 + Math.floor(Math.random() * 19)) + (Math.random() - 0.5) * 0.024;
        y = (Math.random() - 0.5) * stringGap(x) * 5.9; z = 0; a = 0.5; wing[i * 3 + 2] = 16;
      } else if (r < 0.74) {                         // the neck's two edges
        x = STRING_START + Math.random() * STRING_LEN;
        y = (Math.random() < 0.5 ? -1 : 1) * stringGap(x) * 2.95; z = 0; a = 0.4; wing[i * 3 + 2] = 16;
      } else {
        var dot = birds[Math.floor(Math.random() * birds.length)], col = dot % w + Math.random(), n = Math.floor(col / cell);
        var fret = BIRD_FRETS[Math.min(n, BIRD_FRETS.length - 1)], mid = (fretX(fret - 1) + fretX(fret)) / 2, unit = stringGap(mid) / 64;
        x = mid + (col - (n + 0.5) * cell) * unit;
        y = (h / 2 - Math.floor(dot / w) - Math.random()) * unit;
        z = 0; a = 1.25; wing[i * 3 + 2] = 16;
      }
      out[i * 4] = x; out[i * 4 + 1] = y; out[i * 4 + 2] = z; out[i * 4 + 3] = a;
    }
    return { pos: out, wing: wing };
  }

  // A huge concert crowd seen from the stage: thousands of heads, packed
  // all the way back to the horizon.
  function makeCrowd(N, aspect) {
    // phones have fewer dots to share out, and a narrower field to fill
    var PEOPLE = N > 60000 ? 6000 : 2400;
    var out = new Float32Array(N * 4), wing = new Float32Array(N * 3), who = [], row = 0;
    // fill the ground from just in front of the stage back to the
    // horizon, only as wide as this screen can see
    var wide = 0.36 * Math.max(0.5, aspect || 1.6);
    while (who.length < PEOPLE) {
      var d = 3.1 + row * 0.15 + row * row * 0.0006, half = d * wide + 0.15, gap = 0.2;
      for (var x = -half + Math.random() * gap; x < half && who.length < PEOPLE; x += gap) {
        who.push({
          x: x + (Math.random() - 0.5) * 0.15, y: -0.93 + (Math.random() - 0.5) * 0.09, z: CAMERA - d + (Math.random() - 0.5) * 0.06, d: d,
          // how early or late they are: most people are close to the beat,
          // a few are well off it (1 = about a third of a beat)
          when: (Math.random() + Math.random() - 1) * 0.75, arms: Math.random() < 0.26 ? (Math.random() < 0.5 ? 2 : 1) : 0, side: Math.random() < 0.5 ? -1 : 1,
          // some people jump, the rest bob their heads
          hop: Math.random() < 0.4 ? 0.035 + Math.random() * 0.04 : 0.012 + Math.random() * 0.018, lit: 0.55 + Math.random() * 0.45, size: 0.92 + Math.random() * 0.18
        });
      }
      row++;
    }
    // Drawn from the back of the field to the front, so people nearer the
    // stage cover the ones behind them. Each person is dark discs
    // (body, shoulders, head, raised hands) and then their own light dots on top.
    who.sort(function (a, b) { return b.d - a.d; });
    var acc = 0, spare = N - Math.round(PEOPLE * 4.45), i = 0;
    // a distant head needs only one light dot; that leaves more sparkle up front
    function least(w) { return w.d > 9 ? 1 : 3; }
    who.forEach(function (w) { acc += 1 / Math.pow(w.d, 1.7); spare -= least(w); });
    spare = Math.max(0, spare);
    var owed = 0;
    function put(w, px, py, pz, a, radius, arm) {
      if (i >= N) return;
      out[i * 4] = w.x + px * w.size; out[i * 4 + 1] = w.y + py * w.size; out[i * 4 + 2] = w.z + pz; out[i * 4 + 3] = a;
      wing[i * 3] = w.when; wing[i * 3 + 1] = w.hop; wing[i * 3 + 2] = (arm ? 6 : 5) + (radius || 0) * w.size;
      i++;
    }
    who.forEach(function (w, k) {
      // the light is behind the crowd, so the back rows glow the most
      var glow = 0.55 + 0.45 * Math.min(1, (w.d - 3.1) / 5);
      put(w, 0, -0.2, 0, -1, 0.108);
      put(w, -0.058, -0.112, 0, -1 - 0.34 * w.lit, 0.052);
      put(w, 0.058, -0.112, 0, -1 - 0.34 * w.lit, 0.052);
      put(w, 0, 0, 0, -1 - 0.5 * w.lit, 0.043);
      if (w.arms) put(w, w.side * 0.098, 0.2, 0, -1 - 0.8 * w.lit, 0.015, true);
      if (w.arms === 2) put(w, -w.side * 0.092, 0.18, 0, -1 - 0.8 * w.lit, 0.015, true);
      owed += spare * (1 / Math.pow(w.d, 1.7)) / acc;
      var n = least(w) + Math.floor(owed);
      owed -= Math.floor(owed);
      if (k === PEOPLE - 1) n = N - i;
      for (var j = 0; j < n; j++) {
        var u = Math.random(), th, px, py, a, arm = false;
        if (u < 0.46 || j === 0) {                     // light along the top of the head
          th = Math.PI * (0.5 + (Math.random() + Math.random() - 1) * 0.72);
          var rr = 0.0395 - Math.pow(Math.random(), 3) * 0.01;
          px = rr * 0.84 * Math.cos(th); py = rr * 1.06 * Math.sin(th);
          a = 0.35 + 0.65 * Math.max(0, Math.sin(th));
        } else if (w.arms && u < 0.86) {               // raised arms and hands
          var side = w.arms === 2 ? (Math.random() < 0.5 ? -1 : 1) : w.side, q = Math.random();
          px = side * (0.078 + 0.022 * Math.sin(q * 3)) + (Math.random() - 0.5) * 0.014; py = -0.07 + 0.26 * q; a = 0.75 + 0.35 * q; arm = true;
        } else {                                       // light along the shoulders
          var s = Math.random() * 2 - 1, down = Math.pow(Math.random(), 4) * 0.05;
          px = s * 0.1; py = -0.05 - 0.05 * s * s * s * s - 0.012 * Math.abs(s) - down; a = 0.75 - down * 9;
        }
        put(w, px, py, 0.004, Math.max(0.05, a) * w.lit * glow, 0, arm);
      }
    });
    return { pos: out, wing: wing };
  }

  // Places dots where the subject of a cut-out photo is,
  // more and brighter dots where the photo is lighter.
  function sampleImage(img, N, o) {
    var w = img.naturalWidth, h = img.naturalHeight;
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    var d = ctx.getImageData(0, 0, w, h).data;
    var total = w * h, cdf = new Float64Array(total), fade = new Float32Array(total), acc = 0, r = 2;
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var i = y * w + x, wgt = 0, f = 1;
        if (d[i * 4 + 3] > 127) {
          var lum = d[i * 4] / 255;
          wgt = o.base + Math.pow(lum, o.gamma);
          if (x >= r && y >= r && x < w - r && y < h - r &&
              (d[(i - r) * 4 + 3] < 128 || d[(i + r) * 4 + 3] < 128 || d[(i - r * w) * 4 + 3] < 128 || d[(i + r * w) * 4 + 3] < 128)) {
            wgt += o.edge;
          }
          var v = y / h, uu = x / w;
          if (v > o.fadeFrom) f *= Math.max(0, 1 - (v - o.fadeFrom) / (1 - o.fadeFrom));
          f *= Math.min(1, uu / 0.05) * Math.min(1, (1 - uu) / 0.05);
          wgt *= f;
        }
        acc += wgt;
        cdf[i] = acc;
        fade[i] = f;
      }
    }
    var out = new Float32Array(N * 4);
    for (var n = 0; n < N; n++) {
      var t = Math.random() * acc, lo = 0, hi = total - 1;
      while (lo < hi) {
        var mid = (lo + hi) >> 1;
        if (cdf[mid] < t) lo = mid + 1; else hi = mid;
      }
      var px = lo % w, py = (lo / w) | 0, l = d[lo * 4] / 255;
      out[n * 4] = (px + Math.random() - w / 2) / h * 2;
      out[n * 4 + 1] = 1 - (py + Math.random()) / h * 2;
      out[n * 4 + 2] = (l - 0.4) * o.depth + (Math.random() - 0.5) * 0.04;
      out[n * 4 + 3] = (o.alphaBase + l * o.alphaGain) * (0.35 + 0.65 * fade[lo]);
    }
    return out;
  }

  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      var im = new Image();
      im.onload = function () { resolve(im); };
      im.onerror = function () { reject(new Error('could not load ' + src)); };
      im.src = src;
    });
  }

  // ---------------------------------------------------------
  // Setup and drawing
  // ---------------------------------------------------------

  function compile(gl, type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
    return sh;
  }

  function init(canvas, options) {
    options = options || {};
    var reduced = !!options.reduced;

    var gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false });
    if (!gl) return Promise.reject(new Error('WebGL is not available'));

    // fewer dots on phones so it stays smooth
    var coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    var small = window.innerWidth < 760 || (coarse && window.innerWidth < 1100);
    var N = small ? 34000 : 82000;

    var prog = gl.createProgram();
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return Promise.reject(new Error(gl.getProgramInfoLog(prog)));
    gl.useProgram(prog);

    var loc = {};
    ['aFrom', 'aTo', 'aRand', 'aWingFrom', 'aWingTo'].forEach(function (n) { loc[n] = gl.getAttribLocation(prog, n); });
    ['uProgress', 'uTime', 'uAspect', 'uFocal', 'uCam', 'uSize', 'uDpr', 'uMotion', 'uMouseOn', 'uRotFrom', 'uRotTo',
      'uOffFrom', 'uOffTo', 'uAlphaFrom', 'uAlphaTo', 'uView', 'uMouse', 'uColor', 'uAccent', 'uPivot', 'uArm', 'uPixels', 'uBg', 'uSpot', 'uPluck', 'uRoll'
    ].forEach(function (n) { loc[n] = gl.getUniformLocation(prog, n); });

    // the concert lights are drawn on their own, on top of the crowd
    var beamProg = gl.createProgram();
    gl.attachShader(beamProg, compile(gl, gl.VERTEX_SHADER, BEAM_VERT));
    gl.attachShader(beamProg, compile(gl, gl.FRAGMENT_SHADER, BEAM_FRAG));
    gl.linkProgram(beamProg);
    if (!gl.getProgramParameter(beamProg, gl.LINK_STATUS)) return Promise.reject(new Error(gl.getProgramInfoLog(beamProg)));
    var beamLoc = { aSpot: gl.getAttribLocation(beamProg, 'aSpot'), aLook: gl.getAttribLocation(beamProg, 'aLook') };
    ['uTime', 'uColor', 'uAccent', 'uQuiet'].forEach(function (n) { beamLoc[n] = gl.getUniformLocation(beamProg, n); });

    function buffer(data) {
      var b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      return b;
    }

    var rand = new Float32Array(N * 3);
    for (var i = 0; i < rand.length; i++) rand[i] = Math.random();
    var randBuf = buffer(rand);

    var shapes = {
      field: buffer(makeField(N)),
      bars: buffer(makeBars(N))
    };
    // wing data for each dot; shapes without any use noWings (all zeros),
    // which means "never move on your own"
    var flock = makeFlock(N);
    shapes.flock = buffer(flock.pos);
    var noWings = buffer(new Float32Array(N * 3));
    var record = makeRecord(N);
    shapes.record = buffer(record.pos);
    var wings = { flock: buffer(flock.wing), record: buffer(record.wing) };

    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(COLOR_BG[0], COLOR_BG[1], COLOR_BG[2], 1);
    gl.uniform3fv(loc.uBg, COLOR_BG);
    gl.uniform3fv(loc.uColor, COLOR_DOT);
    gl.uniform3fv(loc.uAccent, COLOR_ACCENT);
    gl.uniform1f(loc.uCam, CAMERA);
    gl.uniform2fv(loc.uPivot, PIVOT);
    gl.uniform1f(loc.uFocal, CAMERA / HALF_HEIGHT);
    gl.uniform1f(loc.uMotion, reduced ? 0 : 1);

    // --- page sections that have a scene
    var els = Array.prototype.slice.call(document.querySelectorAll('[data-scene]'));
    var scenes = els.map(function (el) { return SCENES[el.getAttribute('data-scene')] || SCENES.field; });
    var marks = [];
    var aspect = 1, dpr = 1, mobile = false, vh = 1;

    function measure() {
      vh = window.innerHeight;
      var m = vh * 0.35, y = window.scrollY || window.pageYOffset;
      marks = els.map(function (el) {
        var r = el.getBoundingClientRect();
        var top = r.top + y, bottom = top + r.height, c = (top + bottom) / 2;
        return { a: Math.min(top + m, c), b: Math.max(bottom - m, c) };
      });
    }

    function resize() {
      var w = canvas.clientWidth, h = canvas.clientHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      var pw = Math.round(w * dpr), ph = Math.round(h * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw; canvas.height = ph;
        gl.viewport(0, 0, pw, ph);
      }
      aspect = w / h;
      mobile = w < 900;
      measure();
      // The crowd is laid out for this screen's shape, so lay it out again
      // when the shape really changes (a turned phone, a much wider window).
      clearTimeout(crowdTimer);
      if (!crowdFor) layCrowd();
      else if (Math.abs(Math.log(aspect / crowdFor)) > 0.15) crowdTimer = setTimeout(layCrowd, 250);
    }

    var crowdFor = 0, crowdTimer = 0;
    function layCrowd() {
      var c = makeCrowd(N, aspect);
      if (crowdFor) { gl.deleteBuffer(shapes.crowd); gl.deleteBuffer(wings.crowd); }
      crowdFor = aspect;
      shapes.crowd = buffer(c.pos);
      wings.crowd = buffer(c.wing);
    }

    // How far the needle arm swings at this scroll position: the needle
    // rests on the record's edge as Experience begins and moves toward the
    // center until Experience ends. Scrolling back up moves it back out.
    var recordAt = scenes.indexOf(SCENES.record);
    function needleSwing(s) {
      var m = marks[recordAt];
      if (!m) return 0;
      var f = Math.min(1, Math.max(0, (s - m.a) / Math.max(1, m.b - m.a)));
      var r = NEEDLE_START + (NEEDLE_END - NEEDLE_START) * f;
      var D = Math.sqrt(PIVOT[0] * PIVOT[0] + PIVOT[1] * PIVOT[1]);
      return Math.acos((D * D + ARM * ARM - r * r) / (2 * D * ARM));
    }

    // which two scenes are we between, and how far along (0 to 1)
    function locate(s) {
      var last = marks.length - 1;
      for (var k = 0; k < last; k++) {
        if (s <= marks[k].b) return { i: k, p: 0 };
        if (s < marks[k + 1].a) {
          var span = marks[k + 1].a - marks[k].b;
          return { i: k, p: span > 1 ? (s - marks[k].b) / span : 1 };
        }
      }
      return { i: last, p: 0 };
    }

    function bind(attr, buf, size) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(attr);
      gl.vertexAttribPointer(attr, size, gl.FLOAT, false, 0, 0);
    }

    // Where a scene sits on this screen. On narrower desktop windows the
    // side shapes get smaller and move toward the edge, away from the text.
    function view(scene) {
      if (scene.neck) {
        var at = mobile ? scene.m : scene.d;
        return { x: at.x, y: at.y, s: at.s * neckPose(aspect).size, a: at.a };
      }
      if (mobile) return scene.m;
      var d = scene.d;
      if (d.x === 0) return d;
      var f = Math.min(1, Math.max(0, (aspect - 1.0) / 0.75));
      // A wide scene (the guitarist with a speaker on each side) can't be
      // pushed toward the edge, or a speaker falls off the screen. Below
      // a 1.6 wide-to-tall ratio it eases toward its own narrow-screen
      // place (n) instead, and shrinks further on very narrow windows.
      if (scene.n && aspect < 1.6) {
        var at16 = { x: d.x + 0.18 * 0.2, s: d.s * 0.944 }, n = scene.n;
        var t = Math.max(0, (aspect - 1.33) / 0.27);
        var shrink = Math.min(1, aspect / 1.33);
        return { x: n.x + (at16.x - n.x) * t, y: d.y, s: (n.s + (at16.s - n.s) * t) * shrink, a: d.a };
      }
      // The record has to fit on the screen whole, or its needle would start
      // off the edge: it shrinks more, and lines up by its right side.
      if (scene.whole) {
        var size = d.s * (0.5 + 0.5 * f);
        return { x: Math.min(d.x, 0.948 - size / (HALF_HEIGHT * aspect)), y: d.y, s: size, a: d.a };
      }
      return { x: d.x + (d.x > 0 ? 1 : -1) * 0.18 * (1 - f), y: d.y, s: d.s * (0.72 + 0.28 * f), a: d.a };
    }

    // --- the six guitar strings
    var plucks = [], pluckData = new Float32Array(18);
    for (var ps = 0; ps < 6; ps++) plucks.push({ amp: 0, at: 0.5, t: 0 });

    // Where each string is on screen at a given x, as a fraction of the
    // screen's height from the top. Uses the same math as the shader.
    function stringsAt(fx) {
      var k = scenes.indexOf(SCENES.strings), scene = scenes[k], now = locate(state.s);
      // only while the dots are actually shaped like the guitar
      if (k < 0 || !((now.i === k && now.p < 0.15) || (now.i === k - 1 && now.p > 0.85))) return [];
      var v = view(scene), halfW = HALF_HEIGHT * aspect, focal = CAMERA / HALF_HEIGHT, target = fx * 2 - 1, res = [];
      var cy = Math.cos(scene.rot), sy = Math.sin(scene.rot), cx = Math.cos(scene.tilt), sx = Math.sin(scene.tilt);
      var pose = neckPose(aspect), rc = Math.cos(pose.roll), rs = Math.sin(pose.roll);
      for (var i = 0; i < 6; i++) {
        var prev = null, hit = null;
        for (var j = 0; j <= 40; j++) {
          var X0 = STRING_START + j / 40 * STRING_LEN, Y0 = stringY(i, X0), X = rc * X0 - rs * Y0, Y = rs * X0 + rc * Y0;
          var x1 = cy * X, z1 = -sy * X, y2 = cx * Y - sx * z1, z2 = sx * Y + cx * z1;
          var z = CAMERA - z2 * v.s, nx = (x1 * v.s + v.x * halfW) * focal / aspect / z, ny = (y2 * v.s + v.y * HALF_HEIGHT) * focal / z;
          if (z > 0.2 && prev && (prev.nx - target) * (nx - target) <= 0) {
            var f = (target - prev.nx) / ((nx - prev.nx) || 1);
            hit = { slope: pose.roll, y: (1 - (prev.ny + (ny - prev.ny) * f)) / 2, at: (j - 1 + f) / 40 };
            break;
          }
          prev = z > 0.2 ? { nx: nx, ny: ny } : null;
        }
        res.push(hit);
      }
      return res;
    }

    // --- the light show over the crowd
    var beamData = new Float32Array(60 * 6 * 8), beamBuf = gl.createBuffer(), beamCount = 0;
    var spotData = new Float32Array(5 * 4);

    // where a point in the crowd's world lands on the screen
    // (turns with the cursor exactly like the crowd does)
    function onScreen(x, y, z, vx, vy) {
      var c = Math.cos(vy * 0.2), n = Math.sin(vy * 0.2), x1 = c * x + n * z, z1 = -n * x + c * z;
      c = Math.cos(vx * 0.2); n = Math.sin(vx * 0.2);
      var y1 = c * y - n * z1, z2 = n * y + c * z1, k = CAMERA / HALF_HEIGHT / (CAMERA - z2);
      return [x1 * k, y1 * k];   // in screen heights, so widths stay even
    }

    // one beam from a to b; wa and wb are its half widths at each end
    function beam(a, b, wa, wb, strength, gold, laser) {
      var dx = b[0] - a[0], dy = b[1] - a[1], len = Math.sqrt(dx * dx + dy * dy) || 1, nx = -dy / len, ny = dx / len;
      [[0, -1], [0, 1], [1, -1], [1, -1], [0, 1], [1, 1]].forEach(function (q) {
        var e = q[0] ? b : a, w = q[0] ? wb : wa, o = beamCount * 8;
        beamData.set([(e[0] + nx * w * q[1]) / aspect, e[1] + ny * w * q[1], w * q[1], w, q[0], strength, gold, laser], o);
        beamCount++;
      });
    }

    // aim every light for this moment. "on" fades the show in and out.
    function aimLights(on, vx, vy) {
      var beat = state.time * 1.6667, sin = Math.sin, k, i;
      var hit = 0.78 + 0.22 * Math.exp(-(beat % 1) * 3.5);      // a soft push on each beat
      var wide = 0.3 * aspect;                                   // half the view's width, per unit of distance
      // the two kinds of laser trade off every eight beats
      var swap = 0.5 + 0.5 * Math.max(-1, Math.min(1, 2.2 * sin(beat * Math.PI / 8)));
      beamCount = 0;

      // spotlights: hang above the stage and sweep over the crowd
      var many = mobile ? 3 : 5;
      for (k = 0; k < 5; k++) {
        var used = k < many, side = used ? (k / (many - 1)) * 2 - 1 : 0;
        var d = 7.2 + 2.6 * sin(beat * 0.21 + k * 2.1), tx = d * wide * (0.62 * side + 0.42 * sin(beat * 0.27 + k * 1.3));
        var size = 0.6 + 0.055 * d, power = used ? on * hit * (0.72 + 0.28 * sin(beat * 0.39 + k * 1.9)) : 0;
        spotData.set([tx, CAMERA - d, 1 / (size * size), power], k * 4);
        if (!used) continue;
        var from = onScreen(side * wide * 4 * 0.8, 1.75, CAMERA - 4, vx, vy), to = onScreen(tx, -0.95, CAMERA - d, vx, vy);
        beam(from, to, 0.035, size * CAMERA / HALF_HEIGHT / d * 0.95, power * 0.42, k % 2, 0);
      }

      // lasers from the stage's top corners, raking down across the crowd
      var each = mobile ? 4 : 7, thin = 0.013;
      [-1, 1].forEach(function (s, g) {
        var a = onScreen(s * wide * 4 * 1.02, 1.32, CAMERA - 4, vx, vy);
        var mid = -s * 0.25 + 0.5 * sin(beat * 0.196 + g * 2.4), open = 0.1 + 0.13 * (0.5 + 0.5 * sin(beat * 0.3927 + g));
        for (i = 0; i < each; i++) {
          var dd = 6.8 + 2.6 * sin(beat * 0.26 + i * 0.5 + g), at = mid + (i - (each - 1) / 2) * open;
          beam(a, onScreen(dd * wide * at, -0.93, CAMERA - dd, vx, vy), thin * 1.2, thin * 0.7, on * hit * (0.14 + 0.62 * (1 - swap)), g, 1);
        }
      });

      // lasers from the back of the field, fanning up over everyone's heads
      (mobile ? [-0.55, 0.55] : [-0.72, 0.12, 0.78]).forEach(function (at, g) {
        var a = onScreen(20 * wide * at, -0.8, CAMERA - 20, vx, vy), fan = mobile ? 5 : 7;
        var spread = 0.09 + 0.17 * (0.5 + 0.5 * sin(beat * 0.3927 + g * 2.1)), lean = 0.35 * sin(beat * 0.17 + g * 1.7) - at * 0.3;
        for (i = 0; i < fan; i++) {
          var ang = lean + (i - (fan - 1) / 2) * spread;
          beam(a, [a[0] + 2.4 * sin(ang), a[1] + 2.4 * Math.cos(ang)], thin * 0.6, thin * 1.7, on * hit * (0.1 + 0.48 * swap), g === 1 ? 0 : 1, 1);
        }
      });
    }

    function drawLights() {
      gl.useProgram(beamProg);
      gl.bindBuffer(gl.ARRAY_BUFFER, beamBuf);
      gl.bufferData(gl.ARRAY_BUFFER, beamData, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(beamLoc.aSpot);
      gl.enableVertexAttribArray(beamLoc.aLook);
      gl.vertexAttribPointer(beamLoc.aSpot, 4, gl.FLOAT, false, 32, 0);
      gl.vertexAttribPointer(beamLoc.aLook, 4, gl.FLOAT, false, 32, 16);
      gl.uniform1f(beamLoc.uTime, state.time);
      gl.uniform3fv(beamLoc.uColor, COLOR_DOT);
      gl.uniform3fv(beamLoc.uAccent, COLOR_ACCENT);
      // the words fill the top left on a computer, the whole top on a phone
      gl.uniform3f(beamLoc.uQuiet, mobile ? 3 : -0.2, -0.05, 0.6);
      gl.drawArrays(gl.TRIANGLES, 0, beamCount);
      gl.useProgram(prog);
    }

    // --- pointer
    var mouse = { x: 0, y: 0, tx: 0, ty: 0, on: 0, ton: 0 };
    var finePointer = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
    if (finePointer && !reduced) {
      window.addEventListener('pointermove', function (e) {
        mouse.tx = (e.clientX / window.innerWidth) * 2 - 1;
        mouse.ty = 1 - (e.clientY / window.innerHeight) * 2;
        mouse.ton = 1;
      }, { passive: true });
      // when the cursor leaves the window, ease back to the neutral angle
      // (as if the cursor were in the middle of the window)
      function leave() { mouse.tx = 0; mouse.ty = 0; mouse.ton = 0; }
      document.documentElement.addEventListener('mouseleave', leave);
      document.addEventListener('mouseout', function (e) { if (!e.relatedTarget) leave(); });
    }

    var state = { s: 0, time: 0, last: 0, intro: reduced ? 1 : 0, running: false, debug: null };

    // Only one animation loop may run at a time. rafId holds its next frame,
    // so leaving the tab can cancel it and coming back can't start a second
    // loop (each extra loop used to add speed).
    var rafId = 0;

    function frame(now) {
      rafId = 0;
      if (!state.running) return;
      rafId = requestAnimationFrame(frame);
      var dt = (now - state.last) / 1000;
      dt = dt > 0 ? Math.min(0.05, dt) : 0;
      state.last = now;
      tick(dt);
    }

    // advance the animation by dt seconds and draw one picture
    function tick(dt) {
      if (!reduced) state.time += dt;

      var target = (window.scrollY || window.pageYOffset) + vh / 2;
      state.s += (target - state.s) * (reduced ? 1 : 1 - Math.exp(-dt * 6.5));
      var at = locate(state.s);
      if (state.debug) at = state.debug;

      var A = scenes[at.i], B = scenes[Math.min(at.i + 1, scenes.length - 1)], p = at.p;
      var va = view(A), vb = view(B);
      var fromBuf = shapes[A.shape] || shapes.field, toBuf = shapes[B.shape] || shapes.field;
      var fromWing = wings[A.shape] || noWings, toWing = wings[B.shape] || noWings;
      var alphaFrom = va.a, alphaTo = vb.a, fromScale = va.s;
      var halfW = HALF_HEIGHT * aspect;
      // A scene sitting off to one side is seen a little from the side,
      // like a TV from the edge of a room. Scenes marked "face" (the
      // guitarist and his speakers, which have a clear front) turn by
      // that viewing angle so they look straight-on with the cursor in
      // the middle of the window.
      function facing(scene, v) { return scene.face ? -Math.atan(v.x * halfW / CAMERA) : 0; }

      // opening: the dots gather from a loose cloud into the first shape
      if (state.intro < 1 && !state.debug) {
        state.intro = Math.min(1, state.intro + dt / 2.8);
        if (at.i === 0 && at.p === 0) {
          var e = 1 - Math.pow(1 - state.intro, 3);
          B = A; vb = va; toBuf = fromBuf; toWing = fromWing; alphaTo = va.a;
          fromBuf = shapes.field; fromWing = noWings; alphaFrom = 0; fromScale = 1.5;
          A = SCENES.field;
          p = e;
        }
      }

      mouse.x += (mouse.tx - mouse.x) * 0.06;
      mouse.y += (mouse.ty - mouse.y) * 0.06;
      mouse.on += (mouse.ton - mouse.on) * 0.08;

      // let the strings die down
      plucks.forEach(function (q, k) {
        q.t += dt * (3.2 + k * 0.55);
        q.amp *= Math.exp(-dt * (1.5 + k * 0.12));
        pluckData[k * 3] = q.amp; pluckData[k * 3 + 1] = q.at; pluckData[k * 3 + 2] = q.t;
      });

      gl.clear(gl.COLOR_BUFFER_BIT);
      bind(loc.aFrom, fromBuf, 4);
      bind(loc.aTo, toBuf, 4);
      bind(loc.aRand, randBuf, 3);
      bind(loc.aWingFrom, fromWing, 3);
      bind(loc.aWingTo, toWing, 3);

      gl.uniform1f(loc.uProgress, p);
      gl.uniform1f(loc.uTime, state.time);
      gl.uniform1f(loc.uArm, needleSwing(state.s));
      gl.uniform3fv(loc.uPluck, pluckData);
      gl.uniform1f(loc.uRoll, neckPose(aspect).roll);
      gl.uniform1f(loc.uAspect, aspect);
      gl.uniform1f(loc.uDpr, dpr);
      gl.uniform1f(loc.uPixels, canvas.height);
      gl.uniform1f(loc.uSize, mobile ? 1.5 : 1.75);
      gl.uniform2f(loc.uRotFrom, A.tilt, A.rot + A.spin * state.time + facing(A, va));
      gl.uniform2f(loc.uRotTo, B.tilt, B.rot + B.spin * state.time + facing(B, vb));
      gl.uniform3f(loc.uOffFrom, va.x * halfW, va.y * HALF_HEIGHT, fromScale);
      gl.uniform3f(loc.uOffTo, vb.x * halfW, vb.y * HALF_HEIGHT, vb.s);
      gl.uniform1f(loc.uAlphaFrom, alphaFrom);
      gl.uniform1f(loc.uAlphaTo, alphaTo);
      var viewX = -mouse.y * 0.1, viewY = mouse.x * 0.2 + Math.sin(state.time * 0.3) * 0.05;
      gl.uniform2f(loc.uView, viewX, viewY);
      // the lights come up once the crowd has nearly gathered
      var show = A === SCENES.crowd ? 1 : B === SCENES.crowd ? Math.max(0, (p - 0.65) / 0.35) : 0;
      if (show > 0) {
        aimLights(show, viewX, viewY);
        gl.uniform4fv(loc.uSpot, spotData);
      }
      gl.uniform2f(loc.uMouse, mouse.x, mouse.y);
      gl.uniform1f(loc.uMouseOn, mouse.on);

      gl.drawArrays(gl.POINTS, 0, N);
      if (show > 0) drawLights();
    }

    function start() {
      if (state.running) return;
      state.running = true;
      state.last = performance.now();
      state.s = (window.scrollY || window.pageYOffset) + vh / 2;
      if (!rafId) rafId = requestAnimationFrame(frame);
    }

    function stop() {
      state.running = false;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
    }

    window.addEventListener('resize', resize);
    window.addEventListener('load', measure);
    if (window.ResizeObserver) new ResizeObserver(measure).observe(document.body);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { stop(); } else { start(); }
    });
    canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); stop(); });

    resize();

    // The shapes made from pictures need their images first.
    return Promise.all([
      loadImage('assets/shapes/portrait.png'),
      loadImage('assets/shapes/guitarist.png'),
      loadImage('assets/shapes/birds.png')
    ]).then(function (imgs) {
      var strings = makeStrings(N, imgs[2]);
      shapes.strings = buffer(strings.pos);
      wings.strings = buffer(strings.wing);
      shapes.portrait = buffer(sampleImage(imgs[0], N, { base: 0.07, gamma: 1.5, edge: 0.55, depth: 0.26, alphaBase: 0.2, alphaGain: 0.85, fadeFrom: 0.66 }));
      // the guitarist keeps 90% of the dots so he stays as detailed as
      // before; the two speakers beside him get the rest
      var ng = Math.round(N * 0.9), stage = new Float32Array(N * 4), stageWing = new Float32Array(N * 3);
      var speakers = makeSpeakers(N - ng);
      stage.set(sampleImage(imgs[1], ng, { base: 0.08, gamma: 1.4, edge: 0.5, depth: 0.22, alphaBase: 0.2, alphaGain: 0.8, fadeFrom: 0.86 }));
      stage.set(speakers.pos, ng * 4);
      stageWing.set(speakers.wing, ng * 3);
      shapes.guitarist = buffer(stage);
      wings.guitarist = buffer(stageWing);
      start();
      return {
        // for testing: hold a given scene, e.g. Stage.api.hold(2, 0)
        hold: function (i, p) { state.debug = (i == null) ? null : { i: i, p: p || 0 }; },
        // for testing: jump straight to the settled picture for the current scroll position
        settle: function (seconds) {
          state.intro = 1;
          measure();
          state.s = (window.scrollY || window.pageYOffset) + vh / 2;
          tick(seconds || 0.016);
        },
        count: N,
        // the strings: where they are at x (0 to 1), and plucking one
        stringsAt: stringsAt,
        pluck: function (i, at, amp) {
          if (reduced) return;
          var q = plucks[i];
          q.at = Math.min(0.92, Math.max(0.08, at)); q.amp = Math.min(0.11, q.amp * 0.4 + amp); q.t = 0.25;
        }
      };
    });
  }

  window.Stage = {
    api: null,
    init: function (canvas, options) {
      return init(canvas, options).then(function (api) { window.Stage.api = api; return api; });
    }
  };
})();
