/* BLIND SPOT — escape exit transition cutscene.
 * Pure presentation: a first-person walk down a dark blue-black minimalist
 * concrete corridor toward steel double exit doors that swing open into warm
 * morning daylight. Rendered with a WebGL raymarcher into an offscreen canvas.
 * Gameplay never depends on this module: if WebGL or the module is unavailable,
 * the game falls back to a short 2D whiteout card and still finishes cleanly.
 * Exposes BlindSpotExitFx = { TIMING, createTimeline, createRenderer }.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BlindSpotExitFx = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TIMING = Object.freeze({
    walkIn: 2.8, open: 1.35, stepOut: 1.35, whiteoutHold: 1.2, fadeIn: 0.65, whiteoutStart: 3.95
  });
  const MOTION_END = TIMING.walkIn + TIMING.open + TIMING.stepOut;
  const DURATION = MOTION_END + TIMING.whiteoutHold;
  const DOOR_Z = 2.6;
  const EYE = 1.62;
  const STRIDE = 0.66;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };

  /**
   * Builds a deterministic camera/door/light timeline for the exit walk.
   * Corridor runs from z = -2.4 toward the steel double exit doors at z = DOOR_Z.
   */
  function createTimeline() {
    const duration = DURATION;
    function sample(tRaw) {
      const t = clamp(Number(tRaw) || 0, 0, duration);
      // Camera walks steadily forward, pauses slightly while pushing the doors,
      // then crosses the threshold into the morning daylight.
      const p1 = smooth(0, TIMING.walkIn, t);
      const p2 = smooth(TIMING.walkIn, TIMING.walkIn + TIMING.open, t);
      const p3 = smooth(TIMING.walkIn + TIMING.open, MOTION_END, t);
      const z = -2.35 + p1 * 3.55 + p2 * 0.45 + p3 * 1.95; // -2.35 -> 1.20 -> 1.65 -> 3.60
      const dist = z - (-2.35);
      const phase = dist / STRIDE;
      const walkMask = (1 - smooth(TIMING.walkIn - 0.35, TIMING.walkIn + 0.15, t)) * 0.9
        + smooth(TIMING.walkIn + 0.55, TIMING.walkIn + 1.0, t) * 0.7;
      const gait = clamp(walkMask, 0, 1);
      const bob = -0.019 * (0.5 - 0.5 * Math.cos(2 * Math.PI * phase)) * gait;
      const sway = 0.018 * Math.sin(Math.PI * phase) * gait;
      const breathe = 0.004 * Math.sin(t * 1.6);
      const yaw = 0.012 * Math.sin(t * 0.72) + 0.006 * Math.sin(Math.PI * phase) * gait;
      const pitch = -0.03 + 0.06 * smooth(TIMING.walkIn, duration, t) + 0.005 * Math.sin(t * 1.2);
      const roll = 0.005 * Math.sin(Math.PI * phase) * gait;

      const cp = Math.cos(pitch), fwd = [Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp];
      const r0 = [Math.cos(yaw), 0, -Math.sin(yaw)];
      const u0 = [fwd[1] * r0[2] - fwd[2] * r0[1], fwd[2] * r0[0] - fwd[0] * r0[2], fwd[0] * r0[1] - fwd[1] * r0[0]];
      const cr = Math.cos(roll), sr = Math.sin(roll);
      const right = [r0[0] * cr + u0[0] * sr, r0[1] * cr + u0[1] * sr, r0[2] * cr + u0[2] * sr];
      const up = [u0[0] * cr - r0[0] * sr, u0[1] * cr - r0[1] * sr, u0[2] * cr - r0[2] * sr];
      const pos = [sway, EYE + bob + breathe, z];
      const lightPos = [0, 1, 2].map(i => pos[i] + right[i] * 0.16 - up[i] * 0.19 + fwd[i] * 0.05);

      // Both steel leaves swing outward (positive +Z) up to ~1.22 rad (~70 deg)
      const doorAngle = smooth(TIMING.walkIn, TIMING.walkIn + TIMING.open, t) * 1.22;
      const fadeIn = 1 - smooth(0, TIMING.fadeIn, t);
      const whiteout = smooth(TIMING.whiteoutStart, MOTION_END, t);
      const lightOn = 1 - smooth(TIMING.walkIn + 0.25, TIMING.walkIn + TIMING.open + 0.6, t);
      return {
        t, duration, pos, right, up, fwd, lightPos, lightDir: fwd, lightOn,
        doorAngle, fadeIn, whiteout, phase
      };
    }
    return { duration, sample };
  }

  // ---------------------------------------------------------------- shaders
  const VERT = `attribute vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

  const SCENE_FRAG = `precision highp float;
#define CORR_X 1.55
#define CORR_Y 2.75
#define DOOR_Z 2.6
#define DOOR_W 0.62
#define DOOR_H 2.18
#define DOOR_T 0.045
uniform vec2 uRes;
uniform float uTime;
uniform vec3 uCamPos;
uniform mat3 uCamRot;
uniform vec3 uLightPos;
uniform vec3 uLightDir;
uniform float uLightOn;
uniform float uDoorAngle;
uniform float uWhiteout;
uniform sampler2D uExitTex;

float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float hash13(vec3 p){ p = fract(p*0.1031); p += dot(p, p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float noise3(vec3 x){
  vec3 i = floor(x); vec3 u = fract(x); u = u*u*(3.0-2.0*u);
  return mix(mix(mix(hash13(i), hash13(i+vec3(1.0,0.0,0.0)), u.x), mix(hash13(i+vec3(0.0,1.0,0.0)), hash13(i+vec3(1.0,1.0,0.0)), u.x), u.y),
             mix(mix(hash13(i+vec3(0.0,0.0,1.0)), hash13(i+vec3(1.0,0.0,1.0)), u.x), mix(hash13(i+vec3(0.0,1.0,1.0)), hash13(i+vec3(1.0,1.0,1.0)), u.x), u.y), u.z);
}
float fbm(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 3; i++){ s += a*noise3(p); p = p*2.03 + vec3(1.7,9.2,3.1); a *= 0.5; } return s; }
float sdBox(vec3 p, vec3 b){ vec3 q = abs(p)-b; return length(max(q,0.0)) + min(max(q.x,max(q.y,q.z)),0.0); }
vec2 opU(vec2 a, vec2 b){ return a.x < b.x ? a : b; }
vec2 rotY(vec2 p, float a){ float c = cos(a), s = sin(a); return vec2(c*p.x - s*p.y, s*p.x + c*p.y); }

vec2 map(vec3 p){
  // Real finite-thickness corridor walls, ceiling, back wall, and end wall pierced by doorway.
  float floorD = p.y;
  float leftW = sdBox(p - vec3(-CORR_X - 0.12, CORR_Y*0.5, -0.25), vec3(0.12, CORR_Y*0.5 + 0.2, 3.02));
  float rightW = sdBox(p - vec3( CORR_X + 0.12, CORR_Y*0.5, -0.25), vec3(0.12, CORR_Y*0.5 + 0.2, 3.02));
  float ceilW = sdBox(p - vec3(0.0, CORR_Y + 0.12, -0.25), vec3(CORR_X + 0.24, 0.12, 3.02));
  float backW = sdBox(p - vec3(0.0, CORR_Y*0.5, -3.25), vec3(CORR_X + 0.24, CORR_Y*0.5 + 0.2, 0.12));
  // Far end wall at z = DOOR_Z (thickness 0.24m) with clean rectangular doorway cutout.
  float endSlab = sdBox(p - vec3(0.0, CORR_Y*0.5, DOOR_Z + 0.12), vec3(CORR_X + 0.24, CORR_Y*0.5 + 0.2, 0.12));
  float opening = sdBox(p - vec3(0.0, DOOR_H*0.5 - 0.01, DOOR_Z + 0.12), vec3(DOOR_W, DOOR_H*0.5 + 0.01, 0.40));
  float endW = max(endSlab, -opening);

  float wallD = min(min(leftW, rightW), min(backW, endW));
  vec2 res = opU(vec2(wallD, 1.0), opU(vec2(floorD, 2.0), vec2(ceilW, 3.0)));

  // Subtle recessed door frame around opening.
  float frameTop = sdBox(p - vec3(0.0, DOOR_H + 0.035, DOOR_Z - 0.03), vec3(DOOR_W + 0.08, 0.04, 0.07));
  float frameL = sdBox(p - vec3(-DOOR_W - 0.035, DOOR_H*0.5, DOOR_Z - 0.03), vec3(0.04, DOOR_H*0.5, 0.07));
  float frameR = sdBox(p - vec3( DOOR_W + 0.035, DOOR_H*0.5, DOOR_Z - 0.03), vec3(0.04, DOOR_H*0.5, 0.07));
  res = opU(res, vec2(min(frameTop, min(frameL, frameR)), 4.0));

  // Left and right steel door leaves swinging outward around outer hinges.
  vec3 pl = p - vec3(-DOOR_W, 0.0, DOOR_Z);
  pl.xz = rotY(pl.xz, uDoorAngle);
  float dL = sdBox(pl - vec3(DOOR_W*0.5 - 0.012, DOOR_H*0.5, 0.0), vec3(DOOR_W*0.5 - 0.016, DOOR_H*0.5 - 0.012, DOOR_T));

  vec3 pr = p - vec3(DOOR_W, 0.0, DOOR_Z);
  pr.xz = rotY(pr.xz, -uDoorAngle);
  float dR = sdBox(pr - vec3(-DOOR_W*0.5 + 0.012, DOOR_H*0.5, 0.0), vec3(DOOR_W*0.5 - 0.016, DOOR_H*0.5 - 0.012, DOOR_T));
  res = opU(res, vec2(min(dL, dR), 5.0));

  // EXIT sign box centered above the door.
  float signD = sdBox(p - vec3(0.0, DOOR_H + 0.25, DOOR_Z - 0.06), vec3(0.28, 0.095, 0.035));
  res = opU(res, vec2(signD, 6.0));
  return res;
}

vec3 calcNormal(vec3 p){
  const vec2 e = vec2(0.0018, -0.0018);
  return normalize(e.xyy*map(p + e.xyy).x + e.yyx*map(p + e.yyx).x + e.yxy*map(p + e.yxy).x + e.xxx*map(p + e.xxx).x);
}

vec2 march(vec3 ro, vec3 rd){
  float t = 0.03, m = -1.0;
  for (int i = 0; i < 96; i++){
    vec2 h = map(ro + rd*t);
    if (h.x < 0.0008 + 0.0015*t){ m = h.y; break; }
    t += h.x*0.9;
    if (t > 24.0) break;
  }
  return vec2(t, m);
}

float calcAO(vec3 p, vec3 n){
  float o = 0.0, s = 1.0;
  for (int i = 1; i <= 3; i++){
    float h = 0.05 + 0.09*float(i);
    o += (h - map(p + n*h).x)*s; s *= 0.6;
  }
  return clamp(1.0 - 2.0*o, 0.0, 1.0);
}

vec3 morningSky(vec3 rd){
  float up = clamp(rd.y*0.5 + 0.5, 0.0, 1.0);
  vec3 horizon = vec3(1.0, 0.91, 0.74);
  vec3 zenith = vec3(0.76, 0.88, 0.98);
  float sun = pow(max(dot(rd, normalize(vec3(0.08, 0.22, 1.0))), 0.0), 12.0);
  return mix(horizon, zenith, smoothstep(0.45, 0.95, up)) * 2.2 + vec3(1.0, 0.92, 0.72) * sun * 4.5;
}

vec3 aces(vec3 x){ return clamp((x*(2.51*x + 0.03))/(x*(2.43*x + 0.59) + 0.14), 0.0, 1.0); }

void main(){
  vec2 uv = (gl_FragCoord.xy - 0.5*uRes)/uRes.y;
  vec3 rd = normalize(uCamRot*vec3(uv, 1.1));
  vec3 ro = uCamPos;
  vec2 h = march(ro, rd);
  float t = h.x;
  vec3 skyCol = morningSky(rd);
  vec3 col = skyCol;
  float openAmt = clamp(uDoorAngle / 1.22, 0.0, 1.0);
  vec3 sunCol = vec3(1.0, 0.93, 0.78);

  if (h.y > 0.0 && (ro + rd*t).z < DOOR_Z + 5.5){
    vec3 p = ro + rd*t;
    vec3 n = calcNormal(p);
    float ao = calcAO(p, n);
    vec3 alb = vec3(0.024, 0.036, 0.048);
    float spk = 0.08, shin = 18.0;
    vec3 emi = vec3(0.0);

    if (h.y < 1.5){
      // Ultra-dark navy-black minimalist walls matching BLIND SPOT theme
      float g = fbm(p*vec3(1.8, 0.9, 1.8));
      alb = (p.y < 1.0 ? vec3(0.012, 0.019, 0.026) : vec3(0.024, 0.036, 0.048)) * (0.85 + 0.25*g);
      if (p.y > 1.0 && p.y < 1.04) alb = vec3(0.11, 0.21, 0.26);
    } else if (h.y < 2.5){
      float g = fbm(p*3.2);
      alb = p.z > DOOR_Z + 0.24 ? vec3(0.65, 0.62, 0.56) : vec3(0.055, 0.068, 0.078) * (0.85 + 0.22*g);
      spk = 0.06; shin = 14.0;
    } else if (h.y < 3.5){
      alb = vec3(0.016, 0.024, 0.032);
    } else if (h.y < 4.5){
      alb = vec3(0.09, 0.12, 0.14); spk = 0.35; shin = 36.0;
    } else if (h.y < 5.5){
      // Cool steel double exit doors
      alb = vec3(0.11, 0.145, 0.17) * (0.88 + 0.18*fbm(p*6.0));
      spk = 0.45; shin = 46.0;
    } else {
      vec2 suv = vec2((p.x + 0.28)/0.56, 1.0 - (p.y - (DOOR_H + 0.155))/0.19);
      float mask = 0.0;
      if (n.z < -0.5 && suv.x > 0.0 && suv.x < 1.0 && suv.y > 0.0 && suv.y < 1.0)
        mask = texture2D(uExitTex, suv).a;
      alb = vec3(0.05, 0.11, 0.09);
      emi = mix(vec3(0.18, 0.42, 0.32), vec3(0.76, 0.98, 0.86), mask) * 1.15;
    }

    // Cool cyan-white flashlight
    vec3 lit = alb * vec3(0.008, 0.012, 0.018);
    vec3 Lv = uLightPos - p; float dl = length(Lv); vec3 L = Lv/dl;
    float ca = dot(-L, uLightDir);
    float cone = smoothstep(0.80, 0.96, ca);
    float hot = smoothstep(0.95, 0.995, ca);
    float spot = uLightOn * (cone*0.72 + hot*0.65) * 4.0 / (0.25 + dl*dl);
    if (spot > 0.0005){
      float dif = max(dot(n, L), 0.0);
      vec3 hv = normalize(L - rd);
      float sp = pow(max(dot(n, hv), 0.0), shin) * spk;
      lit += (alb*dif + vec3(sp)) * spot * vec3(0.84, 0.94, 0.98);
    }

    // Warm morning daylight spilling in through the seam and flooding as doors open
    float seamPow = 0.22 + openAmt * 3.8;
    vec3 doorPt = vec3(clamp(p.x, -DOOR_W*0.75, DOOR_W*0.75), clamp(p.y, 0.2, DOOR_H - 0.15), DOOR_Z + 0.05);
    vec3 Dv = doorPt - p; float dd = length(Dv) + 0.001; vec3 D = Dv / dd;
    float spillFacing = max(dot(n, D), 0.0) * 0.72 + 0.28;
    if (p.z <= DOOR_Z + 0.16 || (h.y > 4.5 && h.y < 5.5)) {
      float widthBoost = 1.0 - smoothstep(0.02, 0.35 + openAmt * 1.2, abs(p.x));
      float atten = seamPow * (0.45 + 0.85 * widthBoost) / (0.18 + dd * dd * (0.55 - openAmt * 0.25));
      lit += alb * spillFacing * sunCol * atten * (h.y < 1.5 && p.z >= DOOR_Z - 0.04 ? 0.55 : 1.9);
      // Floor bounce highlight right in front of the door crack
      if (n.y > 0.7) lit += sunCol * (0.10 + openAmt * 1.8) * widthBoost * exp(-abs(DOOR_Z - p.z) * (1.2 - openAmt * 0.75));
    } else {
      // Beyond threshold (outside building): drenched in crisp morning sunlight
      lit = mix(alb * sunCol * 2.4, skyCol * 1.2, 0.55);
    }

    // Subtle green glow from the EXIT sign on the upper wall
    vec3 ep = vec3(0.0, DOOR_H + 0.25, DOOR_Z - 0.12) - p;
    float ed = length(ep) + 0.001;
    lit += alb * (max(dot(n, ep/ed), 0.0)*0.7 + 0.3) * vec3(0.42, 0.78, 0.58) * 0.35 / (0.25 + ed*ed);

    col = lit * ao + emi;
    float fog = 1.0 - exp(-t * 0.09);
    col = mix(col, mix(vec3(0.006, 0.011, 0.016), sunCol * 1.4, openAmt * 0.75), fog);
  }

  // Volumetric morning rays pouring inward through the opening
  float tm = min(t, 7.5);
  float dt = tm / 14.0;
  float jit = hash12(gl_FragCoord.xy + fract(uTime * 6.7) * 89.0);
  float openFactor = 0.18 + openAmt * 1.65;
  vec3 shafts = vec3(0.0);
  for (int i = 0; i < 14; i++){
    float s = (float(i) + jit) * dt;
    vec3 q = ro + rd * s;
    float dz = DOOR_Z - q.z;
    if (dz < -0.15) continue;
    float spread = 0.04 + openAmt * 0.95 + max(0.0, dz) * (0.09 + openAmt * 0.22);
    float inGap = (1.0 - smoothstep(0.0, spread, abs(q.x))) * smoothstep(0.0, 0.2, q.y) * (1.0 - smoothstep(DOOR_H - 0.15, DOOR_H + 0.35, q.y));
    float dens = 0.55 + 0.65 * noise3(q * 1.5 + vec3(0.0, uTime * 0.08, 0.0));
    shafts += inGap * dens * exp(-max(0.0, dz) * 0.65) * dt;
  }
  col += shafts * sunCol * 0.28 * openFactor;

  col = aces(col * (1.28 + uWhiteout * 2.2));
  gl_FragColor = vec4(pow(col, vec3(1.0/2.2)), 1.0);
}
`;

  const POST_FRAG = `precision highp float;
uniform sampler2D uScene;
uniform vec2 uRes;
uniform float uTime;
uniform float uFadeIn;
uniform float uWhiteout;
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
void main(){
  vec2 uv = gl_FragCoord.xy/uRes;
  vec2 c = uv - 0.5;
  vec3 col = texture2D(uScene, uv).rgb;
  col *= smoothstep(0.96, 0.28, length(c*vec2(1.0, 0.9)));
  float g = hash12(gl_FragCoord.xy + fract(uTime*11.3)*271.0) - 0.5;
  col += g * 0.010 * (1.0 - uWhiteout);
  col *= 1.0 - uFadeIn;
  // Blend seamlessly into warm morning daylight whiteout
  vec3 daylight = vec3(1.0, 0.97, 0.91);
  col = mix(col, daylight, uWhiteout);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

  function buildExitCanvas() {
    const c = document.createElement('canvas'); c.width = 256; c.height = 96;
    const g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    g.fillStyle = '#fff';
    g.font = 'bold 58px monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('EXIT', 128, 50);
    return c;
  }

  function compile(gl, type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader error');
    return s;
  }
  function program(gl, vert, frag) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vert));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, frag));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link error');
    const u = {};
    for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
      const info = gl.getActiveUniform(p, i); u[info.name] = gl.getUniformLocation(p, info.name);
    }
    return { p, u };
  }

  function createRenderer() {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false });
    if (!gl) return null;
    const scene = program(gl, VERT, SCENE_FRAG);
    const post = program(gl, VERT, POST_FRAG);
    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const rt = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, rt);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, rt, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    const exitTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, exitTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, buildExitCanvas());

    const scales = [0.34, 0.42, 0.5];
    let scaleIndex = 2, lastNow = 0, avg = 16, lastChange = 0;
    let outW = 0, outH = 0, rtW = 0, rtH = 0;

    function bindQuad(prog) {
      gl.useProgram(prog.p);
      const loc = gl.getAttribLocation(prog.p, 'aPos');
      gl.enableVertexAttribArray(loc);
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    }
    function size(cssW, cssH) {
      const outScale = Math.min(1, 1280 / Math.max(1, cssW));
      const ow = Math.max(64, Math.round(cssW * outScale)), oh = Math.max(36, Math.round(cssH * outScale));
      if (ow !== outW || oh !== outH) { outW = ow; outH = oh; canvas.width = ow; canvas.height = oh; }
      const sw = Math.max(32, Math.round(ow * scales[scaleIndex])), sh = Math.max(18, Math.round(oh * scales[scaleIndex]));
      if (sw !== rtW || sh !== rtH) {
        rtW = sw; rtH = sh;
        gl.bindTexture(gl.TEXTURE_2D, rt);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, sw, sh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      }
    }
    function render(state, cssW, cssH) {
      const now = performance.now();
      if (lastNow) { const ms = now - lastNow; if (ms < 250) avg = avg * 0.85 + ms * 0.15; }
      lastNow = now;
      if (now - lastChange > 800) {
        if (avg > 24 && scaleIndex > 0) { scaleIndex--; lastChange = now; }
        else if (avg < 14 && scaleIndex < scales.length - 1) { scaleIndex++; lastChange = now; }
      }
      size(cssW, cssH);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.viewport(0, 0, rtW, rtH);
      bindQuad(scene);
      gl.uniform2f(scene.u.uRes, rtW, rtH);
      gl.uniform1f(scene.u.uTime, state.t);
      gl.uniform3fv(scene.u.uCamPos, state.pos);
      gl.uniformMatrix3fv(scene.u.uCamRot, false, [...state.right, ...state.up, ...state.fwd]);
      gl.uniform3fv(scene.u.uLightPos, state.lightPos);
      gl.uniform3fv(scene.u.uLightDir, state.lightDir);
      gl.uniform1f(scene.u.uLightOn, state.lightOn);
      gl.uniform1f(scene.u.uDoorAngle, state.doorAngle);
      gl.uniform1f(scene.u.uWhiteout, state.whiteout);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, exitTex);
      gl.uniform1i(scene.u.uExitTex, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, outW, outH);
      bindQuad(post);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, rt);
      gl.uniform1i(post.u.uScene, 0);
      gl.uniform2f(post.u.uRes, outW, outH);
      gl.uniform1f(post.u.uTime, state.t);
      gl.uniform1f(post.u.uFadeIn, state.fadeIn);
      gl.uniform1f(post.u.uWhiteout, state.whiteout);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return true;
    }
    return {
      canvas, render,
      get scale() { return scales[scaleIndex]; },
      dispose() { gl.getExtension('WEBGL_lose_context')?.loseContext(); }
    };
  }

  return { TIMING, createTimeline, createRenderer };
});
