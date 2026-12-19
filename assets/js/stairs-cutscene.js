/* BLIND SPOT — stairwell transition cutscene.
 * Pure presentation: a first-person, flashlight-lit walk through an endless
 * concrete U-shaped stairwell, rendered with a WebGL raymarcher into an
 * offscreen canvas. Gameplay never depends on this module: if WebGL or the
 * module is unavailable, the game falls back to a 2D card and still switches
 * floors when the cutscene timer ends.
 * Exposes BlindSpotStairsFx = { GEOMETRY, TIMING, createTimeline, createRenderer }.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BlindSpotStairsFx = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------------------------------------------------------------- geometry
  // Metres. One floor = one period H. Within a period: a top floor landing
  // (y = 0, z < -FL), flight A (x < 0) descending toward +z, a mid landing
  // (y = -H/2, z > FL), flight B (x > 0) descending toward -z, then the next
  // floor landing at y = -H. The open well between flights is |x| < GW.
  const N = 9, H = 3.2, RUN = 0.28;
  const GEOMETRY = Object.freeze({
    H, N, RUN, R: H / 2 / N, FL: N * RUN / 2, WZ: N * RUN / 2 + 1.6, WX: 2.0, GW: 0.3,
    EYE: 1.62, LANE: 1.1
  });

  // Seconds. `step` is the pace of one stair step; it dominates the length.
  const TIMING = Object.freeze({
    intro: 1.0, step: 0.38, landWalkIn: 1.1, landWalkOut: 1.0, holdDown: 0.25,
    holdFigure: 1.45, holdUp: 0.25, outro: 1.5, fadeIn: 0.9, fadeOut: 0.9
  });

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
  const easeIn = u => u * u * (2 - u);
  const easeOut = u => 1 - easeIn(1 - u);
  const easeInOut = u => u * u * (3 - 2 * u);
  const EASE = { linear: u => u, in: easeIn, out: easeOut, inout: easeInOut };
  const EASE_D = {
    linear: () => 1, in: u => 4 * u - 3 * u * u, out: u => 4 * (1 - u) - 3 * (1 - u) * (1 - u),
    inout: u => 6 * u * (1 - u)
  };
  const STRIDE = 0.62;

  function hashSeed(seed) {
    let x = (Number(seed) >>> 0) || 1;
    x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
    return x / 4294967296;
  }

  function bezier(a, c, b, u) {
    const v = 1 - u;
    return [v * v * a[0] + 2 * v * u * c[0] + u * u * b[0], v * v * a[1] + 2 * v * u * c[1] + u * u * b[1]];
  }

  function buildSegments(direction, hold) {
    const { H, FL, LANE } = GEOMETRY, T = TIMING, stairs = N * T.step;
    if (direction === 'down') return [
      { kind: 'walk', dur: T.intro, a: [-LANE, -2.15], c: [-LANE, -1.8], b: [-LANE, -FL - 0.1], y: 0, ease: 'in' },
      { kind: 'stairs', dur: stairs, x: -LANE, z0: -FL - 0.1, dz: 1, y0: 0, dy: -1 },
      { kind: 'walk', dur: T.landWalkIn, a: [-LANE, FL - 0.1], c: [-LANE + 0.15, FL + 0.75], b: [-0.02, FL + 0.42], y: -H / 2, ease: 'out' },
      { kind: 'hold', dur: hold, at: [-0.02, FL + 0.42], lean: [0, 0], dip: 0.0, y: -H / 2 },
      { kind: 'walk', dur: T.landWalkOut, a: [-0.02, FL + 0.42], c: [LANE - 0.15, FL + 0.7], b: [LANE, FL + 0.1], y: -H / 2, ease: 'in' },
      { kind: 'stairs', dur: stairs, x: LANE, z0: FL + 0.1, dz: -1, y0: -H / 2, dy: -1 },
      { kind: 'walk', dur: T.outro, a: [LANE, -FL + 0.1], c: [LANE - 0.15, -1.6], b: [0.35, -1.75], y: -H, ease: 'out' }
    ];
    return [
      { kind: 'walk', dur: T.intro, a: [0.4, -2.2], c: [LANE - 0.1, -1.9], b: [LANE, -FL + 0.1], y: -H, ease: 'in' },
      { kind: 'stairs', dur: stairs, x: LANE, z0: -FL + 0.1, dz: 1, y0: -H, dy: 1 },
      { kind: 'walk', dur: T.landWalkIn, a: [LANE, FL + 0.1], c: [LANE - 0.15, FL + 0.75], b: [0.02, FL + 0.42], y: -H / 2, ease: 'out' },
      { kind: 'hold', dur: hold, at: [0.02, FL + 0.42], lean: [0, 0], dip: 0.0, y: -H / 2 },
      { kind: 'walk', dur: T.landWalkOut, a: [0.02, FL + 0.42], c: [-LANE + 0.15, FL + 0.7], b: [-LANE, FL - 0.1], y: -H / 2, ease: 'in' },
      { kind: 'stairs', dur: stairs, x: -LANE, z0: FL - 0.1, dz: -1, y0: -H / 2, dy: 1 },
      { kind: 'walk', dur: T.outro, a: [-LANE, -FL - 0.1], c: [-LANE + 0.2, -1.75], b: [0.35, -1.75], y: 0, ease: 'out' }
    ];
  }

  // Look keyframes [segmentIndex, fraction, yaw, pitch]. yaw 0 faces +z,
  // +PI/2 faces +x. Pitch is positive upward.
  function lookKeys(direction) {
    const P = Math.PI;
    if (direction === 'down') return [
      [0, 0, 0.0, -0.06], [0, 0.75, 0.04, -0.26],
      [1, 0, 0.0, -0.38], [1, 0.42, 0.25, -0.42], [1, 0.68, 0.08, -0.34], [1, 1, 0.35, -0.12],
      [2, 0.55, 1.55, -0.14], [3, 0, 2.35, -0.16], [3, 1, P - 0.15, -0.22],
      [4, 0.5, P + 0.12, -0.28],
      [5, 0, P, -0.38], [5, 0.48, P + 0.24, -0.42], [5, 0.74, P + 0.04, -0.34], [5, 1, P, -0.1],
      [6, 1, 3.0, -0.02]
    ];
    return [
      [0, 0, 0.55, -0.08], [0, 0.8, 0.08, 0.04],
      [1, 0, 0.0, 0.14], [1, 0.45, -0.24, 0.08], [1, 0.75, 0.0, 0.16], [1, 1, -0.32, 0.10],
      [2, 0.55, -1.55, 0.04], [3, 0, -2.35, 0.06], [3, 1, -P + 0.15, 0.10],
      [4, 0.5, -P - 0.12, 0.12],
      [5, 0, -P, 0.16], [5, 0.48, -P - 0.24, 0.10], [5, 0.78, -P - 0.04, 0.16], [5, 1, -P, 0.0],
      [6, 1, 3.0 - 2 * P, -0.02]
    ];
  }

  function hermite(keys, t, idx) {
    if (t <= keys[0][0]) return keys[0][idx];
    const last = keys.length - 1;
    if (t >= keys[last][0]) return keys[last][idx];
    let i = 0; while (i < last - 1 && t > keys[i + 1][0]) i++;
    const k0 = keys[Math.max(0, i - 1)], k1 = keys[i], k2 = keys[i + 1], k3 = keys[Math.min(last, i + 2)];
    const dt = k2[0] - k1[0], u = (t - k1[0]) / dt;
    const m1 = (k2[idx] - k0[idx]) / Math.max(1e-6, k2[0] - k0[0]) * dt;
    const m2 = (k3[idx] - k1[idx]) / Math.max(1e-6, k3[0] - k1[0]) * dt;
    const u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * k1[idx] + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * k2[idx] + (u3 - u2) * m2;
  }

  function inAny(ranges, t) { for (const [a, b] of ranges) if (t >= a && t < b) return true; return false; }

  /**
   * Builds a deterministic camera/effects timeline for one stairwell walk.
   * The walk always happens between the top landing (y = 0, higher floor) and
   * the bottom landing (y = -H, lower floor) of the same stairwell period.
   */
  function createTimeline(options = {}) {
    const direction = options.direction === 'up' ? 'up' : 'down';
    const fromFloor = Number(options.fromFloor) || 0, toFloor = Number(options.toFloor) || 0;
    const roll = hashSeed(options.seed);
    const figure = false;
    const hold = direction === 'up' ? TIMING.holdUp : figure ? TIMING.holdFigure : TIMING.holdDown;
    const segs = buildSegments(direction, hold);
    let time = 0, phase = 0;
    for (const s of segs) {
      s.t0 = time; s.phase0 = phase; time += s.dur;
      if (s.kind === 'walk') {
        let len = 0, prev = s.a; const c = s.c || [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2];
        for (let i = 1; i <= 24; i++) { const q = bezier(s.a, c, s.b, i / 24); len += Math.hypot(q[0] - prev[0], q[1] - prev[1]); prev = q; }
        s.len = len; s.cc = c; phase += len / STRIDE;
      } else if (s.kind === 'stairs') phase += N;
    }
    const duration = time;
    const keys = lookKeys(direction).map(([si, f, yaw, pitch]) => [segs[si].t0 + segs[si].dur * f, yaw, pitch]);
    const holdSeg = segs[3], e = holdSeg.t0;
    const introOff = [[0, 0.3], [0.38, 0.46], [0.52, 0.64]];
    const eventOff = figure ? [[e + 0.85, e + 0.97], [e + 1.03, e + 1.2]] : [];
    const figureOn = figure ? [e - 0.7, e + 0.97] : null;
    const { H, FL, EYE } = GEOMETRY;

    function ground(t) {
      t = clamp(t, 0, duration);
      let s = segs[segs.length - 1];
      for (const seg of segs) if (t < seg.t0 + seg.dur) { s = seg; break; }
      const u = clamp((t - s.t0) / s.dur, 0, 1);
      if (s.kind === 'walk') {
        const ease = EASE[s.ease] || EASE.linear, e2 = ease(u);
        const q = bezier(s.a, s.cc, s.b, e2);
        const speed = clamp((EASE_D[s.ease] || EASE_D.linear)(u) * s.len / s.dur / 0.9, 0, 1);
        return { x: q[0], y: s.y, z: q[1], phase: s.phase0 + e2 * s.len / STRIDE, gait: speed, dip: 0, kind: s.kind };
      }
      if (s.kind === 'hold') {
        const b = smooth(0, 0.3, u) * (1 - smooth(0.72, 1, u));
        return { x: s.at[0] + s.lean[0] * b, y: s.y, z: s.at[1] + s.lean[1] * b, phase: s.phase0, gait: 0, dip: s.dip * b, kind: s.kind };
      }
      const stepDur = s.dur / N, local = t - s.t0;
      const k = Math.min(N - 1, Math.floor(local / stepDur)), f = clamp((local - k * stepDur) / stepDur, 0, 1);
      const hp = k + (0.4 * f + 0.6 * easeInOut(f));
      const down = s.dy < 0, R = GEOMETRY.R;
      const lift = down ? smooth(0.3, 0.85, f) : smooth(0.05, 0.55, f);
      const dip = down ? -0.03 * Math.exp(-(((f - 0.88) / 0.09) ** 2)) : -0.016 * Math.exp(-(((f - 0.1) / 0.1) ** 2));
      return { x: s.x, y: s.y0 + s.dy * R * (k + lift), z: s.z0 + s.dz * RUN * hp, phase: s.phase0 + k + f, gait: 1, dip, kind: s.kind };
    }

    function orient(t) {
      const tc = clamp(t, 0, duration);
      return { yaw: hermite(keys, tc, 1), pitch: hermite(keys, tc, 2) };
    }

    function basis(yaw, pitch, rollAng) {
      const cp = Math.cos(pitch), fwd = [Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp];
      const r0 = [Math.cos(yaw), 0, -Math.sin(yaw)];
      const u0 = [fwd[1] * r0[2] - fwd[2] * r0[1], fwd[2] * r0[0] - fwd[0] * r0[2], fwd[0] * r0[1] - fwd[1] * r0[0]];
      const cr = Math.cos(rollAng), sr = Math.sin(rollAng);
      const right = [r0[0] * cr + u0[0] * sr, r0[1] * cr + u0[1] * sr, r0[2] * cr + u0[2] * sr];
      const up = [u0[0] * cr - r0[0] * sr, u0[1] * cr - r0[1] * sr, u0[2] * cr - r0[2] * sr];
      return { right, up, fwd };
    }

    function sample(tRaw) {
      const t = clamp(Number(tRaw) || 0, 0, duration);
      const g = ground(t), o = orient(t);
      const swing = Math.sin(Math.PI * g.phase);
      const bob = -0.022 * (0.5 - 0.5 * Math.cos(2 * Math.PI * g.phase)) * g.gait;
      const breathe = 0.006 * Math.sin(t * 1.9);
      const rollAng = 0.008 * swing * g.gait + 0.003 * Math.sin(t * 0.7);
      let yaw = o.yaw + 0.012 * Math.sin(t * 0.83) + 0.008 * swing * g.gait;
      let pitch = o.pitch + 0.008 * Math.sin(t * 1.3 + 1.0);
      // Startle twitch after the lights come back.
      if (figure) { const a = t - (e + 1.2); if (a > 0) { const k = Math.exp(-a * 6) * a * 6; yaw += 0.05 * k * Math.sin(a * 40); pitch += 0.06 * k; } }
      const cam = basis(yaw, pitch, rollAng);
      const sway = 0.025 * swing * g.gait;
      const pos = [g.x + cam.right[0] * sway, g.y + EYE + bob + g.dip + breathe, g.z + cam.right[2] * sway];
      const lag = orient(t - 0.16), lagBasis = basis(lag.yaw, lag.pitch, 0);
      const jx = 0.006 * Math.sin(t * 7.1) + 0.004 * Math.sin(t * 13.3), jy = 0.005 * Math.sin(t * 9.7 + 2.0);
      let dir = [0, 1, 2].map(i => cam.fwd[i] * 0.62 + lagBasis.fwd[i] * 0.38 + cam.right[i] * jx + cam.up[i] * jy);
      const dl = Math.hypot(dir[0], dir[1], dir[2]); dir = dir.map(v => v / dl);
      const lightPos = [0, 1, 2].map(i => pos[i] + cam.right[i] * 0.17 - cam.up[i] * 0.2 + cam.fwd[i] * 0.05);
      let lightOn = 1;
      if (inAny(introOff, t) || inAny(eventOff, t)) lightOn = 0;
      else if (t < 0.9) lightOn = 0.55 + 0.45 * smooth(0.64, 0.9, t);
      const lampDark = figure && t >= e + 0.85 && t < e + 1.2;
      const glitch = inAny(eventOff, t) ? 1 : inAny(introOff, t) && t > 0.3 ? 0.35 : 0;
      const fade = Math.max(1 - smooth(0, TIMING.fadeIn, t), smooth(duration - TIMING.fadeOut, duration, t));
      return {
        t, duration, direction, fromFloor, toFloor, highFloor: Math.max(fromFloor, toFloor),
        pos, right: cam.right, up: cam.up, fwd: cam.fwd, lightPos, lightDir: dir, lightOn,
        lamp: lampDark ? 0 : 1, glitch, fade,
        figure: figureOn && t >= figureOn[0] && t < figureOn[1] ? 1 : 0,
        figurePos: [0.0, -2 * H, -FL - 0.32], groundY: g.y, phase: g.phase, kind: g.kind
      };
    }

    return { direction, fromFloor, toFloor, figure, duration, segments: segs.map(s => ({ kind: s.kind, t0: s.t0, dur: s.dur })), sample };
  }

  // ---------------------------------------------------------------- shaders
  const G = GEOMETRY;
  const f = v => (Number.isInteger(v) ? v.toFixed(1) : String(v));
  const DEFINES = `
#define H ${f(G.H)}
#define R ${f(G.R)}
#define RUN ${f(G.RUN)}
#define NST ${f(G.N)}
#define FL ${f(G.FL)}
#define WZ ${f(G.WZ)}
#define WX ${f(G.WX)}
#define GW ${f(G.GW)}
#define TH 0.25
#define RAIL 0.92
`;

  const VERT = `attribute vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

  const SCENE_FRAG = `precision highp float;
${DEFINES}
uniform vec2 uRes;
uniform float uTime;
uniform vec3 uCamPos;
uniform mat3 uCamRot;
uniform vec3 uLightPos;
uniform vec3 uLightDir;
uniform float uLightOn;
uniform float uLamp;
uniform float uFigure;
uniform vec3 uFigurePos;
uniform sampler2D uLabels;

float hash11(float n){ return fract(sin(n*127.1)*43758.5453); }
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float hash13(vec3 p){ p = fract(p*0.1031); p += dot(p, p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float noise3(vec3 x){
  vec3 i = floor(x); vec3 u = fract(x); u = u*u*(3.0-2.0*u);
  return mix(mix(mix(hash13(i), hash13(i+vec3(1.0,0.0,0.0)), u.x), mix(hash13(i+vec3(0.0,1.0,0.0)), hash13(i+vec3(1.0,1.0,0.0)), u.x), u.y),
             mix(mix(hash13(i+vec3(0.0,0.0,1.0)), hash13(i+vec3(1.0,0.0,1.0)), u.x), mix(hash13(i+vec3(0.0,1.0,1.0)), hash13(i+vec3(1.0,1.0,1.0)), u.x), u.y), u.z);
}
float fbm(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++){ s += a*noise3(p); p = p*2.03 + vec3(1.7,9.2,3.1); a *= 0.5; } return s; }

float sdBox(vec3 p, vec3 b){ vec3 q = abs(p)-b; return length(max(q,0.0)) + min(max(q.x,max(q.y,q.z)),0.0); }
float sdBox2(vec2 p, vec2 b){ vec2 q = abs(p)-b; return length(max(q,0.0)) + min(max(q.x,q.y),0.0); }
float sdSeg(vec3 p, vec3 a, vec3 b, float r){ vec3 pa = p-a, ba = b-a; float h = clamp(dot(pa,ba)/dot(ba,ba), 0.0, 1.0); return length(pa-ba*h)-r; }
float smin(float a, float b, float k){ float h = clamp(0.5+0.5*(b-a)/k, 0.0, 1.0); return mix(b, a, h) - k*h*(1.0-h); }
vec2 opU(vec2 a, vec2 b){ return a.x < b.x ? a : b; }

// Stepped flight profile. q.x = run distance from the flight top, q.y = height (flight top = 0).
float stairsProfile(vec2 q){
  float i = clamp(floor(q.x/RUN), 0.0, NST-1.0);
  float d = 1e5;
  float hh = R*2.0 + TH;
  for (int k = -1; k <= 1; k++){
    float j = clamp(i + float(k), 0.0, NST-1.0);
    float top = -(j+1.0)*R;
    d = min(d, sdBox2(q - vec2((j+0.5)*RUN, top - 0.5*hh), vec2(0.5*RUN, 0.5*hh)));
  }
  float slope = R/RUN;
  float under = (-q.x*slope - TH - q.y)/sqrt(1.0 + slope*slope);
  return max(d, under);
}

float baluster(vec2 q, float dx){
  float j = clamp(floor(q.x/RUN), 0.0, NST-1.0);
  float sj = (j+0.5)*RUN;
  float ytop = RAIL - sj*(R/RUN);
  float ybot = -(j+1.0)*R;
  float d = length(vec2(dx, q.x - sj)) - 0.012;
  return max(d, abs(q.y - 0.5*(ytop+ybot)) - 0.5*(ytop-ybot));
}

vec2 cellMap(vec3 p){
  float w = min(WX - abs(p.x), WZ - abs(p.z));
  w = min(w, 2.68 - p.y);
  w = min(w, p.y + H);
  // Both connected floors have a doorway at the north wall (-WZ).
  w = max(w, -sdBox(p - vec3(0.0, 1.05, -WZ), vec3(0.52, 1.05, 0.1)));
  w = max(w, -sdBox(p - vec3(0.0, -H + 1.05, -WZ), vec3(0.52, 1.05, 0.1)));
  vec2 res = vec2(w, 1.0);
  float top = sdBox(p - vec3(0.0, -TH*0.5, -(WZ+FL)*0.5), vec3(WX+0.05, TH*0.5, (WZ-FL)*0.5));
  float mid = sdBox(p - vec3(0.0, -H*0.5 - TH*0.5, (WZ+FL)*0.5), vec3(WX+0.05, TH*0.5, (WZ-FL)*0.5));
  float cx = (WX+GW)*0.5, hw = (WX-GW)*0.5;
  float fa = max(stairsProfile(vec2(p.z + FL, p.y)), abs(p.x + cx) - hw);
  float fb = max(stairsProfile(vec2(FL - p.z, p.y + H*0.5)), abs(p.x - cx) - hw);
  res = opU(res, vec2(min(min(top, mid), min(fa, fb)), 2.0));
  float xi = GW + 0.03, xw = WX - 0.07;
  float near = min(min(abs(abs(p.x) - xi), abs(abs(p.x) - xw)), abs(abs(p.z) - FL)) - 0.035;
  float rl = near;
  if (near < 0.25){
    rl = sdSeg(p, vec3(-xi, RAIL, -FL), vec3(-xi, RAIL - H*0.5, FL), 0.024);
    rl = min(rl, sdSeg(p, vec3(xi, RAIL - H*0.5, FL), vec3(xi, RAIL - H, -FL), 0.024));
    rl = min(rl, sdSeg(p, vec3(-xi, RAIL - H*0.5, FL + 0.02), vec3(xi, RAIL - H*0.5, FL + 0.02), 0.024));
    rl = min(rl, sdSeg(p, vec3(-xi, RAIL, -FL - 0.02), vec3(xi, RAIL, -FL - 0.02), 0.024));
    rl = min(rl, sdSeg(p, vec3(-xw, 0.86, -FL), vec3(-xw, 0.86 - H*0.5, FL), 0.02));
    rl = min(rl, sdSeg(p, vec3(xw, 0.86 - H*0.5, FL), vec3(xw, 0.86 - H, -FL), 0.02));
    if (abs(p.z) < FL + 0.05){
      rl = min(rl, baluster(vec2(p.z + FL, p.y), p.x + xi));
      rl = min(rl, baluster(vec2(FL - p.z, p.y + H*0.5), p.x - xi));
    }
  }
  res = opU(res, vec2(rl, 3.0));
  res = opU(res, vec2(sdBox(p - vec3(0.0, -H*0.5 + 2.25, WZ - 0.05), vec3(0.2, 0.06, 0.05)), 5.0));
  res = opU(res, vec2(sdBox(p - vec3(0.0, 2.24, -WZ + 0.04), vec3(0.2, 0.07, 0.04)), 6.0));
  res = opU(res, vec2(sdBox(p - vec3(0.0, -H + 2.24, -WZ + 0.04), vec3(0.2, 0.07, 0.04)), 6.0));
  return res;
}

float figureSdf(vec3 p){
  vec3 q = p - uFigurePos;
  float d = length(q - vec3(0.0, 1.7, 0.03)) - 0.105;
  d = smin(d, sdSeg(q, vec3(0.0, 1.0, 0.0), vec3(0.0, 1.44, 0.0), 0.14), 0.1);
  d = smin(d, sdSeg(q, vec3(-0.2, 1.43, 0.0), vec3(0.2, 1.43, 0.0), 0.06), 0.07);
  d = min(d, sdSeg(q, vec3(-0.23, 1.41, 0.0), vec3(-0.3, 0.55, 0.05), 0.038));
  d = min(d, sdSeg(q, vec3(0.23, 1.41, 0.0), vec3(0.29, 0.58, 0.06), 0.038));
  d = min(d, sdSeg(q, vec3(-0.09, 0.98, 0.0), vec3(-0.11, 0.04, 0.0), 0.06));
  d = min(d, sdSeg(q, vec3(0.09, 0.98, 0.0), vec3(0.1, 0.04, 0.0), 0.06));
  return d;
}

vec2 map(vec3 p){
  // Enclosed two-floor stairwell connecting only highFloor (y = 0) and lowFloor (y = -H).
  return cellMap(p);
}

vec3 calcNormal(vec3 p){
  const vec2 e = vec2(0.0015, -0.0015);
  return normalize(e.xyy*map(p + e.xyy).x + e.yyx*map(p + e.yyx).x + e.yxy*map(p + e.yxy).x + e.xxx*map(p + e.xxx).x);
}

vec2 march(vec3 ro, vec3 rd){
  float t = 0.03, m = -1.0;
  for (int i = 0; i < 96; i++){
    vec2 h = map(ro + rd*t);
    if (h.x < 0.0006 + 0.0012*t){ m = h.y; break; }
    t += h.x*0.88;
    if (t > 34.0) break;
  }
  return vec2(t, m);
}

float softShadow(vec3 ro, vec3 rd, float maxt){
  float res = 1.0, t = 0.03;
  for (int i = 0; i < 22; i++){
    float h = map(ro + rd*t).x;
    res = min(res, 9.0*h/t);
    t += clamp(h, 0.025, 0.35);
    if (res < 0.02 || t > maxt) break;
  }
  return clamp(res, 0.0, 1.0);
}

float calcAO(vec3 p, vec3 n){
  float o = 0.0, s = 1.0;
  for (int i = 1; i <= 4; i++){
    float h = 0.03 + 0.07*float(i);
    o += (h - map(p + n*h).x)*s; s *= 0.62;
  }
  return clamp(1.0 - 2.2*o, 0.0, 1.0);
}

float lampLevel(float m){
  float alive = abs(m) < 0.5 ? 1.0 : step(0.3, hash11(m*7.31 + 1.7));
  float tt = floor(uTime*11.0 + m*5.3);
  float flick = mix(0.12, 1.0, step(0.09, hash11(tt + m*31.0)));
  float hum = 0.86 + 0.14*sin(uTime*37.0 + m*3.0);
  return alive*flick*hum*uLamp;
}
float exitLevel(float m){
  float alive = (m > -1.5 && m < 0.5) ? 1.0 : step(0.5, hash11(m*3.17 + 9.1));
  return alive*(0.8 + 0.2*step(0.05, hash11(floor(uTime*7.0) + m*13.0)))*mix(0.35, 1.0, uLamp);
}

float floorLine(vec3 p){
  if (abs(p.z) < FL) return p.x < 0.0 ? -(p.z + FL)/(2.0*FL)*H*0.5 : -H*0.5 - (FL - p.z)/(2.0*FL)*H*0.5;
  return p.z > 0.0 ? -H*0.5 : 0.0;
}

void material(vec3 p, vec3 n, float m, out vec3 alb, out float spk, out float shin, out vec3 emi){
  emi = vec3(0.0); spk = 0.08; shin = 16.0;
  if (m < 1.5){
    float hgt = mod(p.y - floorLine(p), H);
    vec3 lower = vec3(0.055, 0.11, 0.105), upper = vec3(0.40, 0.41, 0.38), stripe = vec3(0.36, 0.075, 0.04);
    alb = hgt < 1.0 ? lower : upper;
    if (hgt > 1.0 && hgt < 1.07) alb = stripe;
    float g = fbm(p*vec3(2.2, 0.9, 2.2));
    float streak = noise3(vec3((p.x + p.z)*9.0, p.y*0.35, 1.0));
    alb *= 0.5 + 0.65*g;
    alb *= 1.0 - 0.5*smoothstep(0.55, 0.85, streak)*smoothstep(1.0, 2.6, hgt);
    float peel = smoothstep(0.6, 0.64, fbm(p*3.1 + 7.0));
    alb = mix(alb, vec3(0.2, 0.19, 0.18)*(0.7 + 0.5*g), peel);
    alb *= mix(0.45, 1.0, smoothstep(0.0, 0.4, hgt));
    if (p.z < -WZ + 0.02 && n.z > 0.5){
      if (p.z < -WZ - 0.05 && abs(p.x) < 0.52 && hgt < 2.1){
        alb = vec3(0.13, 0.16, 0.18)*(0.6 + 0.5*fbm(p*6.0)); spk = 0.5; shin = 40.0;
        if (abs(p.x) < 0.15 && hgt > 1.35 && hgt < 1.75){ alb = vec3(0.01); spk = 1.2; shin = 90.0; }
        if (abs(hgt - 1.0) < 0.025 && abs(p.x) < 0.42) { alb = vec3(0.3); spk = 0.9; }
      }
      float landing = p.y - hgt;
      float tile = clamp(floor(landing/H + 0.5) + 4.0, 0.0, 7.0);
      vec2 uv = vec2((1.45 - p.x)/0.8, (hgt - 0.58)/0.95);
      if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0){
        float a = texture2D(uLabels, vec2((tile + uv.x)/8.0, 1.0 - uv.y)).a;
        alb = mix(alb, vec3(0.62, 0.5, 0.12)*(0.7 + 0.4*g), a*0.9);
      }
    }
  } else if (m < 2.5){
    float g = fbm(p*4.0);
    alb = vec3(0.25, 0.245, 0.23)*(0.55 + 0.7*g)*(0.75 + 0.25*noise3(p*0.8));
    if (n.y > 0.6){
      if (abs(p.z) < FL && abs(p.x) > GW){
        float s = p.x < 0.0 ? p.z + FL : FL - p.z;
        float fr = fract(s/RUN);
        float wear = fbm(p*vec3(14.0, 1.0, 14.0));
        float nose = smoothstep(0.84, 0.87, fr)*smoothstep(0.35, 0.6, wear);
        alb = mix(alb, vec3(0.5, 0.39, 0.06)*(0.6 + 0.5*wear), nose);
        float lane = 1.0 - smoothstep(0.15, 0.5, abs(abs(p.x) - 1.1));
        spk = 0.08 + 0.25*lane; shin = 24.0;
      } else {
        float puddle = smoothstep(0.62, 0.68, fbm(vec3(p.xz*0.9, floor(p.y/H + 0.5)*3.1)));
        alb *= mix(1.0, 0.45, puddle);
        spk = mix(0.06, 1.6, puddle); shin = mix(14.0, 120.0, puddle);
      }
    } else if (n.y < -0.5){
      alb *= 0.55*(0.7 + 0.5*fbm(p*2.0 + 3.0));
    } else {
      alb *= 0.72;
    }
  } else if (m < 3.5){
    float chip = smoothstep(0.62, 0.66, fbm(p*24.0));
    alb = mix(vec3(0.26, 0.045, 0.035), vec3(0.18, 0.18, 0.19), chip)*(0.7 + 0.4*fbm(p*9.0));
    spk = 0.6; shin = 48.0;
  } else if (m < 5.5){
    alb = vec3(0.05); emi = vec3(1.0, 0.12, 0.04)*3.2*lampLevel(floor((p.y + H*0.5 - 2.25)/H + 0.5));
  } else if (m < 6.5){
    float m2 = floor((p.y - 2.24)/H + 0.5);
    vec2 sgn = vec2(p.x, mod(p.y - 2.24 + H*0.5, H) - H*0.5);
    float border = step(0.17, abs(sgn.x)) + step(0.05, abs(sgn.y));
    alb = vec3(0.05); emi = vec3(0.1, 1.0, 0.36)*(border > 0.5 ? 0.35 : 1.2)*exitLevel(m2);
  } else {
    alb = vec3(0.012); spk = 0.05; shin = 8.0;
  }
}

vec3 lighting(vec3 p, vec3 n, vec3 rd, vec3 alb, float spk, float shin){
  vec3 col = alb*vec3(0.004, 0.006, 0.008);
  vec3 Lv = uLightPos - p; float dl = length(Lv); vec3 L = Lv/dl;
  float ca = dot(-L, uLightDir);
  float cone = smoothstep(0.8, 0.965, ca);
  float hot = smoothstep(0.955, 0.996, ca);
  float ring = 0.88 + 0.12*sin(ca*460.0);
  float spot = uLightOn*(cone*0.75*ring + hot*0.7)*4.4/(0.25 + dl*dl);
  if (spot > 0.0004){
    float sh = softShadow(p + n*0.015, L, dl - 0.1);
    float dif = max(dot(n, L), 0.0);
    vec3 hv = normalize(L - rd);
    float sp = pow(max(dot(n, hv), 0.0), shin)*spk;
    col += (alb*dif + vec3(sp))*spot*sh*vec3(1.0, 0.93, 0.82);
  }
  float mb = floor((p.y + H*0.5 - 2.25)/H);
  for (int i = 0; i < 2; i++){
    float mm = mb + float(i);
    vec3 lp = vec3(0.0, H*mm - H*0.5 + 2.25, WZ - 0.15);
    vec3 lv = lp - p; float d = length(lv); vec3 l = lv/d;
    float block = 1.0;
    if (p.z > FL - 0.25 && (p.y < lp.y - 2.3 || p.y > lp.y - 2.25 + H - 0.3)) block = 0.0;
    float dif = max(dot(n, l), 0.0)*0.85 + 0.15;
    col += alb*dif*block*lampLevel(mm)*vec3(1.0, 0.15, 0.05)*1.5/(0.3 + d*d);
  }
  float me = floor((p.y - 2.24)/H);
  for (int i = 0; i < 2; i++){
    float mm = me + float(i);
    vec3 lp = vec3(0.0, H*mm + 2.24, -WZ + 0.2);
    vec3 lv = lp - p; float d = length(lv); vec3 l = lv/d;
    float block = (p.z < -FL + 0.25 && p.y < lp.y - 2.3) ? 0.0 : 1.0;
    float dif = max(dot(n, l), 0.0)*0.8 + 0.2;
    col += alb*dif*block*exitLevel(mm)*vec3(0.12, 1.0, 0.4)*0.28/(0.2 + d*d);
  }
  return col;
}

vec3 halos(vec3 ro, vec3 rd, float tHit){
  vec3 acc = vec3(0.0);
  float mc = floor((ro.y + H*0.5 - 2.25)/H);
  for (int i = -4; i <= 2; i++){
    float mm = mc + float(i);
    vec3 lp = vec3(0.0, H*mm - H*0.5 + 2.25, WZ - 0.12);
    vec3 v = lp - ro; float along = dot(v, rd);
    if (along < 0.0 || along > tHit + 0.25) continue;
    vec3 c = v - rd*along; float d2 = dot(c, c);
    acc += vec3(1.0, 0.13, 0.04)*lampLevel(mm)*0.004/(d2 + 0.003)*exp(-along*0.09);
  }
  float me = floor((ro.y - 2.24)/H);
  for (int i = -3; i <= 1; i++){
    float mm = me + float(i);
    vec3 lp = vec3(0.0, H*mm + 2.24, -WZ + 0.1);
    vec3 v = lp - ro; float along = dot(v, rd);
    if (along < 0.0 || along > tHit + 0.25) continue;
    vec3 c = v - rd*along; float d2 = dot(c, c);
    acc += vec3(0.1, 1.0, 0.35)*exitLevel(mm)*0.0018/(d2 + 0.004)*exp(-along*0.12);
  }
  return acc;
}

vec3 beam(vec3 ro, vec3 rd, float tHit){
  if (uLightOn < 0.01) return vec3(0.0);
  float tm = min(tHit, 9.0);
  float jit = hash12(gl_FragCoord.xy + fract(uTime*7.31)*97.0);
  vec3 acc = vec3(0.0);
  float dt = tm/18.0;
  for (int i = 0; i < 18; i++){
    float s = (float(i) + jit)*dt;
    vec3 pos = ro + rd*s;
    vec3 lv = pos - uLightPos; float dl = length(lv);
    float cone = smoothstep(0.84, 0.975, dot(lv/dl, uLightDir));
    if (cone <= 0.0) continue;
    float dens = 0.45 + 0.9*noise3(pos*1.6 + vec3(0.0, uTime*0.07, uTime*0.03));
    float mote = pow(noise3(pos*24.0 + vec3(0.0, -uTime*0.22, uTime*0.05)), 16.0)*60.0;
    acc += cone*(dens + mote)/(0.35 + dl*dl)*dt;
  }
  return acc*uLightOn*vec3(1.0, 0.93, 0.82)*0.055;
}

vec3 aces(vec3 x){ return clamp((x*(2.51*x + 0.03))/(x*(2.43*x + 0.59) + 0.14), 0.0, 1.0); }

void main(){
  vec2 uv = (gl_FragCoord.xy - 0.5*uRes)/uRes.y;
  vec3 rd = normalize(uCamRot*vec3(uv, 1.12));
  vec3 ro = uCamPos;
  vec2 h = march(ro, rd);
  float t = h.x;
  vec3 col = vec3(0.0);
  if (h.y > 0.0){
    vec3 p = ro + rd*t;
    vec3 n = calcNormal(p);
    vec3 alb, emi; float spk, shin;
    material(p, n, h.y, alb, spk, shin, emi);
    col = lighting(p, n, rd, alb, spk, shin)*calcAO(p, n) + emi;
    col = mix(col, vec3(0.003, 0.005, 0.007), 1.0 - exp(-t*0.085));
  } else t = 34.0;
  col += halos(ro, rd, t) + beam(ro, rd, t);
  col = aces(col*1.35);
  gl_FragColor = vec4(pow(col, vec3(1.0/2.2)), 1.0);
}
`;

  const POST_FRAG = `precision highp float;
uniform sampler2D uScene;
uniform vec2 uRes;
uniform float uTime;
uniform float uFade;
uniform float uGlitch;
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
void main(){
  vec2 uv = gl_FragCoord.xy/uRes;
  vec2 c = uv - 0.5;
  float r2 = dot(c, c);
  uv = 0.5 + c*(1.0 + 0.07*r2);
  float row = floor(uv.y*48.0), tick = floor(uTime*24.0);
  float band = step(1.0 - 0.18*uGlitch, hash12(vec2(row, tick)));
  uv.x += band*uGlitch*(hash12(vec2(tick, row + 3.0)) - 0.5)*0.06;
  float ca = 0.0015 + 0.012*r2 + uGlitch*0.006;
  vec3 col;
  col.r = texture2D(uScene, uv + c*ca).r;
  col.g = texture2D(uScene, uv).g;
  col.b = texture2D(uScene, uv - c*ca).b;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) col = vec3(0.0);
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(l), col, 0.82);
  col *= vec3(0.92, 1.0, 1.04);
  col += vec3(0.0, 0.006, 0.01)*(1.0 - l);
  col *= smoothstep(0.92, 0.22, length(c*vec2(1.0, 0.9)));
  col *= 0.95 + 0.05*sin(gl_FragCoord.y*3.14159);
  float g = hash12(gl_FragCoord.xy + fract(uTime*13.7)*311.0) - 0.5;
  col += g*(0.055 + 0.05*uGlitch);
  col *= 1.0 - uFade;
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}
`;

  // ---------------------------------------------------------------- labels
  function buildLabelCanvas(highFloor) {
    const c = document.createElement('canvas'); c.width = 2048; c.height = 256;
    const g = c.getContext('2d');
    let s = (highFloor * 2654435761) >>> 0 || 7;
    const rnd = () => { s = (Math.imul(1664525, s) + 1013904223) >>> 0; return s / 4294967296; };
    g.clearRect(0, 0, c.width, c.height);
    for (let i = 0; i < 8; i++) {
      const n = highFloor - 4 + i, label = n >= 1 ? `${n}F` : `B${1 - n}`;
      g.save(); g.translate(i * 256 + 128, 128);
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.fillStyle = '#fff';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '700 22px monospace'; g.fillText('STAIR  B', 0, -100);
      g.fillRect(-92, -84, 184, 4);
      g.font = '900 140px Impact, "Arial Black", sans-serif'; g.fillText(label, 0, 12);
      g.fillStyle = '#fff';
      for (let d = 0; d < 7; d++) { const x = (rnd() - 0.5) * 160, len = 12 + rnd() * 46; g.globalAlpha = 0.5 + rnd() * 0.4; g.fillRect(x, 50 + rnd() * 10, 2 + rnd() * 2, len); }
      g.globalCompositeOperation = 'destination-out';
      for (let k = 0; k < 1400; k++) { g.globalAlpha = rnd() * 0.85; const sz = 1 + rnd() * 4; g.fillRect((rnd() - 0.5) * 240, (rnd() - 0.5) * 240, sz, sz); }
      for (let k = 0; k < 5; k++) { g.globalAlpha = 0.6; g.fillRect((rnd() - 0.5) * 220, (rnd() - 0.5) * 200, 30 + rnd() * 60, 3); }
      g.restore();
    }
    return c;
  }

  // ---------------------------------------------------------------- renderer
  let warned = false;
  function warn(msg) { if (!warned && typeof console !== 'undefined') console.warn('Stairs cutscene fallback:', msg); warned = true; }

  function createRenderer() {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
    let canvas, gl;
    try {
      canvas = document.createElement('canvas');
      gl = canvas.getContext('webgl', { antialias: false, depth: false, stencil: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    } catch (error) { warn(error); return null; }
    if (!gl) { warn('WebGL unavailable'); return null; }

    function shader(type, src) {
      const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { warn(gl.getShaderInfoLog(sh)); gl.deleteShader(sh); return null; }
      return sh;
    }
    function program(fragSrc) {
      const vs = shader(gl.VERTEX_SHADER, VERT), fs = shader(gl.FRAGMENT_SHADER, fragSrc);
      if (!vs || !fs) return null;
      const pr = gl.createProgram(); gl.attachShader(pr, vs); gl.attachShader(pr, fs);
      gl.bindAttribLocation(pr, 0, 'aPos'); gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { warn(gl.getProgramInfoLog(pr)); return null; }
      const uni = {}, count = gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < count; i++) { const info = gl.getActiveUniform(pr, i); uni[info.name] = gl.getUniformLocation(pr, info.name); }
      return { pr, uni };
    }
    const scene = program(SCENE_FRAG), post = program(POST_FRAG);
    if (!scene || !post) return null;

    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);

    function texture(filter) {
      const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return tex;
    }
    const sceneTex = texture(gl.LINEAR), fbo = gl.createFramebuffer();
    const labelTex = texture(gl.LINEAR);
    let labelsFor = null, sceneW = 0, sceneH = 0;
    // Adaptive internal resolution: the raymarch runs at a fraction of the
    // output size and is upscaled by the post pass (soft, film-like).
    const scales = [0.34, 0.42, 0.5];
    let scaleIndex = 2, lastNow = 0, avg = 16, lastChange = 0;

    function ensureLabels(high) {
      if (labelsFor === high) return;
      gl.bindTexture(gl.TEXTURE_2D, labelTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, buildLabelCanvas(high));
      labelsFor = high;
    }

    function ensureSize(cssW, cssH) {
      const outScale = Math.min(1, 1280 / Math.max(1, cssW));
      const ow = Math.max(64, Math.round(cssW * outScale)), oh = Math.max(36, Math.round(cssH * outScale));
      if (canvas.width !== ow || canvas.height !== oh) { canvas.width = ow; canvas.height = oh; }
      const sw = Math.max(32, Math.round(ow * scales[scaleIndex])), sh = Math.max(18, Math.round(oh * scales[scaleIndex]));
      if (sw !== sceneW || sh !== sceneH) {
        sceneW = sw; sceneH = sh;
        gl.bindTexture(gl.TEXTURE_2D, sceneTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, sw, sh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sceneTex, 0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }
    }

    function adapt(now) {
      if (!Number.isFinite(now)) return;
      if (lastNow) { const dt = now - lastNow; if (dt > 0 && dt < 250) avg = avg * 0.9 + dt * 0.1; }
      lastNow = now;
      if (now - lastChange < 900) return;
      if (avg > 24 && scaleIndex > 0) { scaleIndex--; lastChange = now; }
      else if (avg < 14 && scaleIndex < scales.length - 1) { scaleIndex++; lastChange = now; }
    }

    function draw(prog) {
      gl.useProgram(prog.pr);
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    return {
      canvas,
      get scale() { return scales[scaleIndex]; },
      setScaleIndex(i) { scaleIndex = clamp(i | 0, 0, scales.length - 1); lastChange = Infinity; },
      render(s, cssW, cssH, now) {
        if (gl.isContextLost()) return false;
        adapt(now);
        ensureSize(cssW, cssH);
        ensureLabels(s.highFloor);
        const u = scene.uni;
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.viewport(0, 0, sceneW, sceneH);
        gl.useProgram(scene.pr);
        gl.uniform2f(u.uRes, sceneW, sceneH);
        gl.uniform1f(u.uTime, s.t);
        gl.uniform3fv(u.uCamPos, s.pos);
        gl.uniformMatrix3fv(u.uCamRot, false, [...s.right, ...s.up, ...s.fwd]);
        gl.uniform3fv(u.uLightPos, s.lightPos);
        gl.uniform3fv(u.uLightDir, s.lightDir);
        gl.uniform1f(u.uLightOn, s.lightOn);
        gl.uniform1f(u.uLamp, s.lamp);
        gl.uniform1f(u.uFigure, s.figure);
        gl.uniform3fv(u.uFigurePos, s.figurePos);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, labelTex);
        gl.uniform1i(u.uLabels, 0);
        draw(scene);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.useProgram(post.pr);
        const p = post.uni;
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sceneTex);
        gl.uniform1i(p.uScene, 0);
        gl.uniform2f(p.uRes, canvas.width, canvas.height);
        gl.uniform1f(p.uTime, s.t);
        gl.uniform1f(p.uFade, s.fade);
        gl.uniform1f(p.uGlitch, s.glitch);
        draw(post);
        return true;
      }
    };
  }

  return { GEOMETRY, TIMING, createTimeline, createRenderer };
});
