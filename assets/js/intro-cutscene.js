/* BLIND SPOT — game-start wake-up intro cutscene.
 * Pure presentation: lying on a cold dark concrete floor staring straight up
 * at a flickering cool-white twin fluorescent ceiling light, opening eyes twice
 * (soft eyelid mask + defocus->sharp), then fading smoothly to black into game.
 * Rendered with a WebGL raymarcher into an offscreen canvas with a 2D fallback.
 * Exposes BlindSpotIntroFx = { TIMING, createTimeline, createRenderer }.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BlindSpotIntroFx = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TIMING = Object.freeze({
    duration: 6.8,
    fadeOutStart: 5.4
  });

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };

  /**
   * Deterministic camera + eyelid + focus + flicker timeline for a 5.0s wake-up.
   * Blink 1: open softly to ~0.48, close back to 0.
   * Blink 2: open to ~0.88 -> 1.0 as vision sharpens on the fluorescent tubes.
   */
  function createTimeline() {
    const duration = TIMING.duration;
    function sample(tRaw) {
      const t = clamp(Number(tRaw) || 0, 0, duration);

      // Eyelid openness: 0 = fully shut, 1 = wide open.
      let eyeOpen = 0;
      if (t < 1.55) {
        const up = smooth(0.22, 0.92, t);
        const down = 1 - smooth(1.08, 1.48, t);
        eyeOpen = 0.48 * up * down;
      } else {
        const up1 = smooth(1.62, 2.38, t);
        const up2 = smooth(2.50, 3.35, t);
        eyeOpen = clamp(0.86 * up1 + 0.14 * up2, 0, 1);
      }

      // Blur eases from groggy defocus to crisp as the second open settles.
      const blur = clamp(1 - smooth(1.85, 3.45, t) * 0.92 - (t < 1.55 ? 0.08 * eyeOpen : 0), 0.08, 1.0);

      // Subtle breathing sway & slight head turn toward the end as player prepares to stand.
      const breathe = 0.012 * Math.sin(t * 1.45);
      const lift = smooth(4.2, 6.5, t);
      const yaw = 0.025 * Math.sin(t * 0.55) - lift * 0.10;
      const pitch = Math.PI * 0.5 - 0.04 - lift * 0.22 + 0.012 * Math.sin(t * 0.9);
      const roll = 0.018 * Math.sin(t * 0.65) + lift * 0.04;

      const cp = Math.cos(pitch), fwd = [Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp];
      const r0 = [Math.cos(yaw), 0, -Math.sin(yaw)];
      const u0 = [fwd[1] * r0[2] - fwd[2] * r0[1], fwd[2] * r0[0] - fwd[0] * r0[2], fwd[0] * r0[1] - fwd[1] * r0[0]];
      const cr = Math.cos(roll), sr = Math.sin(roll);
      const right = [r0[0] * cr + u0[0] * sr, r0[1] * cr + u0[1] * sr, r0[2] * cr + u0[2] * sr];
      const up = [u0[0] * cr - r0[0] * sr, u0[1] * cr - r0[1] * sr, u0[2] * cr - r0[2] * sr];
      const pos = [0.02 * Math.sin(t * 0.5), 0.22 + breathe + lift * 0.12, -0.05 + lift * 0.04];

      // Subtle fluorescent tube flicker (brief dip during second wake-up).
      let lamp = 0.94 + 0.06 * Math.sin(t * 42.0);
      if (t > 2.62 && t < 2.74) lamp = 0.48;
      else if (t > 2.78 && t < 2.86) lamp = 0.72;
      else if (t > 0.68 && t < 0.76) lamp = 0.66;

      const fadeOut = smooth(TIMING.fadeOutStart, duration, t);
      return { t, duration, pos, right, up, fwd, eyeOpen, blur, lamp, fadeOut };
    }
    return { duration, sample };
  }

  // ---------------------------------------------------------------- shaders
  const VERT = `attribute vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

  const SCENE_FRAG = `precision highp float;
#define CEIL_Y 2.75
#define ROOM_X 2.6
#define ROOM_Z 2.9
uniform vec2 uRes;
uniform float uTime;
uniform vec3 uCamPos;
uniform mat3 uCamRot;
uniform float uLamp;

float hash13(vec3 p){ p = fract(p*0.1031); p += dot(p, p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float noise3(vec3 x){
  vec3 i = floor(x); vec3 u = fract(x); u = u*u*(3.0-2.0*u);
  return mix(mix(mix(hash13(i), hash13(i+vec3(1.0,0.0,0.0)), u.x), mix(hash13(i+vec3(0.0,1.0,0.0)), hash13(i+vec3(1.0,1.0,0.0)), u.x), u.y),
             mix(mix(hash13(i+vec3(0.0,0.0,1.0)), hash13(i+vec3(1.0,0.0,1.0)), u.x), mix(hash13(i+vec3(0.0,1.0,1.0)), hash13(i+vec3(1.0,1.0,1.0)), u.x), u.y), u.z);
}
float fbm(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 3; i++){ s += a*noise3(p); p = p*2.03 + vec3(1.7,9.2,3.1); a *= 0.5; } return s; }
float sdBox(vec3 p, vec3 b){ vec3 q = abs(p)-b; return length(max(q,0.0)) + min(max(q.x,max(q.y,q.z)),0.0); }
float sdCapsuleZ(vec3 p, float halfLen, float r){ p.z -= clamp(p.z, -halfLen, halfLen); return length(p) - r; }
vec2 opU(vec2 a, vec2 b){ return a.x < b.x ? a : b; }

vec2 map(vec3 p){
  float shell = min(min(ROOM_X - abs(p.x), ROOM_Z - abs(p.z)), CEIL_Y - p.y);
  vec2 res = vec2(shell, 1.0);

  // Subtle concrete ceiling beams
  float beam1 = sdBox(p - vec3(0.0, CEIL_Y - 0.14, -1.55), vec3(ROOM_X + 0.1, 0.14, 0.16));
  float beam2 = sdBox(p - vec3(0.0, CEIL_Y - 0.14,  1.55), vec3(ROOM_X + 0.1, 0.14, 0.16));
  res = opU(res, vec2(min(beam1, beam2), 2.0));

  // Minimalist overhead conduit pipe off to the side
  float pipe = length(vec2(p.x + 1.15, p.y - (CEIL_Y - 0.12))) - 0.055;
  res = opU(res, vec2(pipe, 3.0));

  // Twin-tube ceiling fluorescent fixture centered above player
  float housing = sdBox(p - vec3(0.0, CEIL_Y - 0.04, 0.0), vec3(0.24, 0.045, 0.78));
  res = opU(res, vec2(housing, 3.0));
  float tubeL = sdCapsuleZ(p - vec3(-0.095, CEIL_Y - 0.115, 0.0), 0.68, 0.028);
  float tubeR = sdCapsuleZ(p - vec3( 0.095, CEIL_Y - 0.115, 0.0), 0.68, 0.028);
  res = opU(res, vec2(min(tubeL, tubeR), 4.0));
  return res;
}

vec3 calcNormal(vec3 p){
  const vec2 e = vec2(0.002, -0.002);
  return normalize(e.xyy*map(p + e.xyy).x + e.yyx*map(p + e.yyx).x + e.yxy*map(p + e.yxy).x + e.xxx*map(p + e.xxx).x);
}

vec2 march(vec3 ro, vec3 rd){
  float t = 0.04, m = -1.0;
  for (int i = 0; i < 96; i++){
    vec2 h = map(ro + rd*t);
    if (h.x < 0.001 + 0.0016*t){ m = h.y; break; }
    t += h.x*0.9;
    if (t > 12.0) break;
  }
  return vec2(t, m);
}

vec3 aces(vec3 x){ return clamp((x*(2.51*x + 0.03))/(x*(2.43*x + 0.59) + 0.14), 0.0, 1.0); }

void main(){
  vec2 uv = (gl_FragCoord.xy - 0.5*uRes)/uRes.y;
  vec3 rd = normalize(uCamRot*vec3(uv, 1.02));
  vec3 ro = uCamPos;
  vec2 h = march(ro, rd);
  float t = h.x;
  vec3 col = vec3(0.004, 0.007, 0.011);

  if (h.y > 0.0){
    vec3 p = ro + rd*t;
    vec3 n = calcNormal(p);
    vec3 tubeCol = vec3(0.84, 0.94, 0.98);
    if (h.y > 3.5){
      col = tubeCol * (3.6 * uLamp);
    } else {
      float g = fbm(p*vec3(1.6, 1.2, 1.6));
      vec3 alb = h.y < 1.5 ? vec3(0.024, 0.036, 0.048) * (0.85 + 0.25*g)
        : h.y < 2.5 ? vec3(0.018, 0.028, 0.038) * (0.85 + 0.22*g)
        : vec3(0.055, 0.072, 0.084);
      // Soft fluorescent wash on surrounding ceiling & beams
      vec3 lp = vec3(clamp(p.x, -0.1, 0.1), CEIL_Y - 0.14, clamp(p.z, -0.65, 0.65));
      vec3 lv = lp - p; float d = length(lv) + 0.001; vec3 L = lv / d;
      float dif = max(dot(n, L), 0.0) * 0.72 + 0.28;
      float atten = 2.6 * uLamp / (0.28 + d * d * 0.75);
      col = alb * (vec3(0.01, 0.016, 0.022) + tubeCol * dif * atten);
    }
    // Soft bloom halo around twin fluorescent tubes
    vec3 c0 = vec3(-0.095, CEIL_Y - 0.115, 0.0);
    vec3 c1 = vec3( 0.095, CEIL_Y - 0.115, 0.0);
    for (int i = 0; i < 2; i++){
      vec3 c = i == 0 ? c0 : c1;
      vec3 v = c - ro; float along = dot(v, rd);
      if (along > 0.0 && along <= t + 0.3){
        vec3 off = v - rd*along;
        off.z = max(0.0, abs(off.z) - 0.62);
        float d2 = dot(off, off);
        col += tubeCol * uLamp * 0.045 / (d2 + 0.055);
      }
    }
  }

  col = aces(col * 1.25);
  gl_FragColor = vec4(pow(col, vec3(1.0/2.2)), 1.0);
}
`;

  const POST_FRAG = `precision highp float;
uniform sampler2D uScene;
uniform vec2 uRes;
uniform float uTime;
uniform float uEyeOpen;
uniform float uBlur;
uniform float uFadeOut;
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p.y)*p3.z); }
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 c = uv - 0.5;
  // Soft 9-tap blur while eyes are groggy/unfocused
  vec2 px = (1.0 / uRes) * (uBlur * 7.5);
  vec3 col = texture2D(uScene, uv).rgb * 0.24;
  col += texture2D(uScene, uv + vec2( px.x,  0.0)).rgb * 0.11;
  col += texture2D(uScene, uv + vec2(-px.x,  0.0)).rgb * 0.11;
  col += texture2D(uScene, uv + vec2( 0.0,  px.y)).rgb * 0.11;
  col += texture2D(uScene, uv + vec2( 0.0, -px.y)).rgb * 0.11;
  col += texture2D(uScene, uv + vec2( px.x,  px.y)).rgb * 0.08;
  col += texture2D(uScene, uv + vec2(-px.x,  px.y)).rgb * 0.08;
  col += texture2D(uScene, uv + vec2( px.x, -px.y)).rgb * 0.08;
  col += texture2D(uScene, uv + vec2(-px.x, -px.y)).rgb * 0.08;

  // Curved soft upper/lower eyelids
  float arch = c.x * c.x * 0.72;
  float halfGap = max(0.0, uEyeOpen * 0.62 - arch * 0.35);
  float lidMask = smoothstep(halfGap + 0.09, halfGap - 0.07, abs(c.y));
  col *= lidMask;

  // Subtle dark-blue shadow lift + fine film grain + fade to black
  col *= smoothstep(0.95, 0.24, length(c * vec2(1.0, 0.9)));
  float g = hash12(gl_FragCoord.xy + fract(uTime*12.1)*233.0) - 0.5;
  col += g * 0.011 * lidMask;
  col *= 1.0 - uFadeOut;
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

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
      gl.uniform1f(scene.u.uLamp, state.lamp);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, outW, outH);
      bindQuad(post);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, rt);
      gl.uniform1i(post.u.uScene, 0);
      gl.uniform2f(post.u.uRes, outW, outH);
      gl.uniform1f(post.u.uTime, state.t);
      gl.uniform1f(post.u.uEyeOpen, state.eyeOpen);
      gl.uniform1f(post.u.uBlur, state.blur);
      gl.uniform1f(post.u.uFadeOut, state.fadeOut);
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
