/* ==========================================================================
   world.js — shared, page-wide 3D ocean "world"
   Three.js r160 (bare specifiers: 'three', 'three/addons/...')

   A fixed full-viewport canvas behind the page. Scroll drives the camera
   from just above a moonlit night sea (hero), through the surface
   (half-in / half-out "dome port" shot), down the water column to the
   sea floor.

   API (also on window.World):
     init(canvas, {lowPower, adaptive}) → Promise<void>
     setDepth(y, immediate?)   +1.4 … 0 (surface) … -58
     setPointer(nx, ny)        0..1 viewport coords
     burst(nx, ny)             bubbles (in water) / splash ripple (above)
     add(obj, update?) / remove(obj)
     applyCaustics(material, {scale, strength})
     setPlaceholderFloor(bool)
     pause() / resume()
     scene, camera, renderer, THREE, lights, uniforms
   ========================================================================== */

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* ------------------------------------------------------------------ utils */
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const sat = (x) => clamp(x, 0, 1);
const ss = (x) => { x = sat(x); return x * x * (3 - 2 * x); };
const softMax = (a, b, k) => (a + b + Math.sqrt((a - b) * (a - b) + k * k)) * 0.5;
const softMin = (a, b, k) => (a + b - Math.sqrt((a - b) * (a - b) + k * k)) * 0.5;
let _seed = 9157;
const rnd = () => { _seed = (_seed * 16807) % 2147483647; return (_seed - 1) / 2147483646; };
const rr = (a, b) => a + (b - a) * rnd();
const gauss = () => { let s = 0; for (let i = 0; i < 4; i++) s += rnd(); return (s - 2) / 0.58; };
const col = (hex) => new THREE.Color(hex); // sRGB hex → linear (ColorManagement on)

/* ------------------------------------------------------------------ waves */
// [direction of travel (rad, 0 = toward camera / +z), wavelength m, amplitude m]
const WAVE_DEFS = [
  [0.22, 26.0, 0.24],
  [-0.50, 15.0, 0.14],
  [0.95, 9.2, 0.085],
  [-1.15, 6.1, 0.055],
  [0.40, 3.8, 0.032],
  [-0.72, 2.45, 0.02],
  [1.35, 1.55, 0.011],
];
const NW = WAVE_DEFS.length;
const WAVES = WAVE_DEFS.map(([a, l, A], i) => {
  const k = TAU / l;
  return { dx: Math.sin(a), dz: Math.cos(a), k, A, w: Math.sqrt(9.81 * k), ph: i * 1.7 + 0.3, Q: 0.9 / (k * A * NW), l };
});
function waveHeight(x, z, t, amp) {
  let h = 0;
  for (const W of WAVES) h += W.A * amp * Math.sin(W.k * (W.dx * x + W.dz * z) - W.w * t + W.ph);
  return h;
}
function waveSlopeX(x, z, t, amp) {
  let s = 0;
  for (const W of WAVES) s += W.A * amp * W.k * W.dx * Math.cos(W.k * (W.dx * x + W.dz * z) - W.w * t + W.ph);
  return s;
}

/* -------------------------------------------- global fog chunk patch */
// Direction-aware underwater fog: every built-in material (and the caller's
// actors) fades toward the same vertical water gradient as the backdrop:
// brighter looking up, fogColor at the horizon, darker looking down.
const WB_UP = 2.6, WB_DOWN = 0.22;
const _wbT = Math.tanh(1.8);
const WB_C1 = (Math.log(WB_UP) - Math.log(WB_DOWN)) / (2 * _wbT);
const WB_C2 = (Math.log(WB_UP) + Math.log(WB_DOWN)) / (2 * _wbT * _wbT);
THREE.ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogDir;
#endif`;
THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogDir = ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;
#endif`;
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogDir;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif`;
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  float fogT = tanh( 1.8 * normalize( vFogDir ).y );
  vec3 fogC = fogColor * exp( ${WB_C1.toFixed(4)} * fogT + ${WB_C2.toFixed(4)} * fogT * fogT );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogC, fogFactor );
#endif`;

/* ------------------------------------------------------------- palette */
const C = {
  black: col('#010101'), royal: col('#004fff'), cyan: col('#00ccff'), navy: col('#000e4e'),
  fogTop: col('#0a3fd0'), fogMid: col('#000e4e'), fogDeep: col('#010412'),
};

/* ------------------------------------------------------- shared uniforms */
const U = {
  uTime: { value: 0 },
  uWTime: { value: 0 },
  uWAmp: { value: 1 },
  uWA: { value: WAVES.map((w) => new THREE.Vector4(w.dx, w.dz, w.k, w.A)) },
  uWB: { value: WAVES.map((w) => new THREE.Vector4(w.w, w.ph, w.Q, w.l)) },
  uPhoto: { value: null },
  uPhotoOn: { value: 0 },
  uSkyExpo: { value: 1.9 },
  uMoonDir: { value: new THREE.Vector3(0.3, 0.62, -0.72).normalize() },
  uWUp: { value: new THREE.Color() },
  uWHor: { value: new THREE.Color() },
  uWDown: { value: new THREE.Color() },
  uFogDen: { value: 0.03 },
  uCausticTime: { value: 0 },
  uCausticStrength: { value: 1 },
  uCausticScale: { value: 0.32 },
  uCausticColor: { value: new THREE.Color(0.55, 0.85, 1.0) },
};

/* ------------------------------------------------------------------ GLSL */
const GLSL_WAVES = /* glsl */`
#define NW ${NW}
uniform vec4 uWA[NW];
uniform vec4 uWB[NW];
uniform float uWTime;
uniform float uWAmp;
float waveH(vec2 p){
  float h = 0.0;
  for(int i=0;i<NW;i++){ vec4 a=uWA[i]; vec4 b=uWB[i];
    h += a.w*uWAmp*sin(a.z*dot(a.xy,p) - b.x*uWTime + b.y); }
  return h;
}
`;

const GLSL_SKY = /* glsl */`
uniform sampler2D uPhoto;
uniform float uPhotoOn;
uniform float uSkyExpo;
uniform vec3 uMoonDir;
uniform float uTime;
const float PH_AZ = 1.18;       // azimuth span of the photo (rad)
const float PH_VH = 0.552;      // photo v (from bottom) that sits on the horizon
const float PH_VS = 1.729;       // rad per unit v (keeps pixels square)
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec3 skyColor(vec3 d){
  float el = asin(clamp(d.y,-1.0,1.0));
  float az = atan(d.x, -d.z);
  vec3 hor = vec3(0.0015,0.010,0.105);
  vec3 top = vec3(0.0002,0.0012,0.016);
  vec3 c = mix(hor, top, smoothstep(-0.02, 1.0, el));
  c += vec3(0.01,0.03,0.14) * pow(max(dot(d,uMoonDir),0.0), 6.0);
  vec2 sp = vec2(az, el)*160.0; vec2 cell = floor(sp); float h = hash12(cell);
  float star = step(0.988, h) * smoothstep(0.32,0.0,length(fract(sp)-0.5)) * (0.55+0.45*sin(uTime*1.7 + h*91.0)) * smoothstep(0.08,0.35,el);
  c += vec3(0.5,0.65,1.0)*star*0.5;
  if(uPhotoOn > 0.5){
    float u = 0.5 + az/PH_AZ;
    float v = PH_VH + el/PH_VS;
    float w = 1.0 - smoothstep(0.47, 0.62, abs(u-0.5));
    w *= smoothstep(PH_VH-0.02, PH_VH-0.004, v);
    if(w > 0.0){
      vec3 ph = texture2D(uPhoto, vec2(u, min(v,0.995))).rgb * uSkyExpo;
      float lineZone = 1.0 - smoothstep(PH_VH + 0.04, PH_VH + 0.052, v);
      float lum = dot(ph, vec3(0.2,0.3,0.5));
      ph = mix(ph, hor*0.7, lineZone*smoothstep(0.035, 0.12, lum));
      c = mix(c, ph, w);
    }
  }
  return c;
}
`;

const GLSL_WATERBACK = /* glsl */`
#define WB_C1 ${WB_C1.toFixed(4)}
#define WB_C2 ${WB_C2.toFixed(4)}
uniform vec3 uWUp; uniform vec3 uWHor; uniform vec3 uWDown;
// smooth (kink-free) vertical gradient: ln(gain) = c1*tanh(1.8y) + c2*tanh(1.8y)^2
vec3 waterBack(vec3 d){
  float t = tanh(1.8*clamp(d.y,-1.0,1.0));
  return uWHor * exp(WB_C1*t + WB_C2*t*t);
}
`;

// "Tileable water caustic" style iteration
const GLSL_CAUSTIC = /* glsl */`
float causticPattern(vec2 uv, float time){
  vec2 p = mod(uv*6.28318, 6.28318) - 250.0;
  vec2 i = p; float c = 1.0; float inten = 0.005;
  for(int n=0;n<4;n++){
    float t = time*(1.0 - (3.5/float(n+1)));
    i = p + vec2(cos(t-i.x)+sin(t+i.y), sin(t-i.y)+cos(t+i.x));
    c += 1.0/length(vec2(p.x/(sin(i.x+t)/inten), p.y/(cos(i.y+t)/inten)));
  }
  c /= 4.0; c = 1.17 - pow(c, 1.4);
  return pow(abs(c), 8.0);
}
`;

/* -------------------------------------------------------------- textures */
function makeNormalTexture(size = 256) {
  // tileable sum-of-sines height field → slope (rg) + foam noise (b)
  const data = new Uint8Array(size * size * 4);
  const comps = [];
  for (let i = 0; i < 28; i++) {
    const fx = Math.round(rr(-12, 12)), fy = Math.round(rr(-12, 12));
    if (fx === 0 && fy === 0) continue;
    const f = Math.hypot(fx, fy);
    comps.push({ fx, fy, a: 1 / Math.pow(f, 1.1), ph: rr(0, TAU) });
  }
  const foam = [];
  for (let i = 0; i < 18; i++) {
    const fx = Math.round(rr(-20, 20)), fy = Math.round(rr(-20, 20));
    foam.push({ fx, fy, a: 1 / (1 + Math.hypot(fx, fy) * 0.15), ph: rr(0, TAU) });
  }
  let maxS = 0;
  const sx = new Float32Array(size * size), sy = new Float32Array(size * size), fb = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size; let dx = 0, dy = 0, fo = 0;
    for (const c of comps) {
      const th = TAU * (c.fx * u + c.fy * v) + c.ph; const cs = Math.cos(th) * c.a;
      dx += cs * c.fx; dy += cs * c.fy;
    }
    for (const c of foam) fo += Math.sin(TAU * (c.fx * u + c.fy * v) + c.ph) * c.a;
    const i = y * size + x; sx[i] = dx; sy[i] = dy; fb[i] = fo;
    maxS = Math.max(maxS, Math.abs(dx), Math.abs(dy));
  }
  let fmin = Infinity, fmax = -Infinity;
  for (let i = 0; i < fb.length; i++) { fmin = Math.min(fmin, fb[i]); fmax = Math.max(fmax, fb[i]); }
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = Math.round((sx[i] / maxS * 0.5 + 0.5) * 255);
    data[i * 4 + 1] = Math.round((sy[i] / maxS * 0.5 + 0.5) * 255);
    data[i * 4 + 2] = Math.round(((fb[i] - fmin) / (fmax - fmin)) * 255);
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function loadPhoto(url) {
  return new Promise((res) => {
    new THREE.TextureLoader().load(url, (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = THREE.MirroredRepeatWrapping;
      t.wrapT = THREE.ClampToEdgeWrapping;
      t.anisotropy = 4;
      res(t);
    }, undefined, () => res(null));
  });
}

/* ----------------------------------------------------- caustics helper */
const causticMaterials = new Set();
function applyCaustics(material, opts = {}) {
  if (!material || material.userData.__caustics) return material;
  const strength = opts.strength ?? 1;
  const scale = opts.scale ?? 1;
  material.userData.__caustics = true;
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey ? material.customProgramCacheKey.bind(material) : () => '';
  const local = { uCLocal: { value: new THREE.Vector2(strength, scale) } };
  material.userData.causticUniforms = local;
  material.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.uniforms.uCausticTime = U.uCausticTime;
    sh.uniforms.uCausticStrength = U.uCausticStrength;
    sh.uniforms.uCausticScale = U.uCausticScale;
    sh.uniforms.uCausticColor = U.uCausticColor;
    sh.uniforms.uCLocal = local.uCLocal;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCWorld;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 cw = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            cw = instanceMatrix * cw;
          #endif
          vCWorld = (modelMatrix * cw).xyz; }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vCWorld;
        uniform float uCausticTime; uniform float uCausticStrength; uniform float uCausticScale;
        uniform vec3 uCausticColor; uniform vec2 uCLocal;
        ${GLSL_CAUSTIC}`)
      .replace('#include <opaque_fragment>', `{
          vec3 cwN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          float cUp = clamp(cwN.y * 0.75 + 0.25, 0.0, 1.0);
          vec2 cuv = (vCWorld.xz + vCWorld.y * 0.18) * uCausticScale * uCLocal.y;
          float cA = causticPattern(cuv, uCausticTime);
          float cB = causticPattern(cuv * 1.37 + 3.1, uCausticTime * 0.83);
          float cS = (cA * 0.65 + cB * 0.45);
          float cDepth = (1.0 - smoothstep(-0.2, 0.25, vCWorld.y)) * (0.3 + 0.7 * exp(vCWorld.y * 0.04));
          outgoingLight += diffuseColor.rgb * uCausticColor * cS * cUp * cDepth * uCausticStrength * uCLocal.x;
        }
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => prevKey() + '|caustics';
  material.needsUpdate = true;
  causticMaterials.add(material);
  return material;
}

/* =================================================================== state */
const S = {
  inited: false, running: false, fallback: false,
  lowPower: false, adaptive: true, reduced: false,
  target: 1.4, y: 1.4, vy: 0, prevY: 1.4,
  px: 0.5, py: 0.5, spx: 0.5, spy: 0.5,
  t: 0, last: 0, raf: 0, paused: false, hidden: false,
  mode: 0, line: -1.2, h0: 0, pulse: 0, underAmt: 0,
  aboveY: 1.4, belowY: -0.6, pitch: 0, yaw: 0, roll: 0, camX: 0,
  basePR: 1, scale: 1, frameAcc: 0, frameN: 0,
  ripIdx: 0,
};
let renderer, scene, camera, composer, oceanPass, bloomPass, outputPass;
let underGroup, skyDome, backdrop, ocean, oceanMat;
let lights = {};
let fish, jellies, manta, snow, shafts, bubbles, floorMesh;
const actors = new Map();
const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();

/* ============================================================= the ocean */
function buildOceanGeometry(rings, segs) {
  const r0 = 0.2, r1 = 1600, a0 = -128 * DEG, a1 = 128 * DEG;
  const pos = new Float32Array((rings + 1) * (segs + 1) * 3);
  let p = 0;
  for (let i = 0; i <= rings; i++) {
    const r = r0 * Math.pow(r1 / r0, i / rings);
    for (let j = 0; j <= segs; j++) {
      const a = a0 + (a1 - a0) * (j / segs);
      pos[p++] = Math.sin(a) * r; pos[p++] = 0; pos[p++] = -Math.cos(a) * r;
    }
  }
  const idx = [];
  for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
    const a = i * (segs + 1) + j, b = a + segs + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2000);
  return g;
}

function buildOcean() {
  const lp = S.lowPower;
  const geo = buildOceanGeometry(lp ? 150 : 210, lp ? 128 : 200);
  oceanMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: U.uTime, uWTime: U.uWTime, uWAmp: U.uWAmp, uWA: U.uWA, uWB: U.uWB,
      uPhoto: U.uPhoto, uPhotoOn: U.uPhotoOn, uSkyExpo: U.uSkyExpo, uMoonDir: U.uMoonDir,
      uWUp: U.uWUp, uWHor: U.uWHor, uWDown: U.uWDown, uFogDen: U.uFogDen,
      uNormTex: { value: makeNormalTexture(256) },
      uUnder: { value: 0 },
      uRip: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, -100, 0)) },
      uDeep: { value: new THREE.Color(0.0004, 0.002, 0.016) },
      uGlow: { value: new THREE.Color(0.0, 0.055, 0.72) },
      uFoam: { value: new THREE.Color(0.0, 0.2, 1.3) },
      uMoonCol: { value: new THREE.Color(0.18, 0.42, 1.0) },
      uSnell: { value: new THREE.Color(0.25, 0.55, 1.25) },
      uPtr: { value: new THREE.Vector3(0, 0, -5) },
      uPtrOn: { value: 0 },
    },
    vertexShader: /* glsl */`
      ${GLSL_WAVES}
      uniform float uTime;
      uniform vec4 uRip[4];
      varying vec3 vWP; varying vec3 vN; varying float vJ; varying float vH;
      void main(){
        vec2 xz = position.xz;
        float dist = length(xz - cameraPosition.xz);
        vec3 disp = vec3(0.0); float nx=0.0, nz=0.0, jy=0.0;
        for(int i=0;i<NW;i++){
          vec4 a=uWA[i]; vec4 b=uWB[i];
          float fade = 1.0 - smoothstep(b.w*4.0, b.w*16.0, dist);
          float A = a.w*uWAmp*fade;
          float th = a.z*dot(a.xy, xz) - b.x*uWTime + b.y;
          float s = sin(th), c = cos(th);
          float QA = b.z*A;
          disp.x += QA*a.x*c; disp.z += QA*a.y*c; disp.y += A*s;
          float WA = a.z*A;
          nx += a.x*WA*c; nz += a.y*WA*c; jy += b.z*WA*s;
        }
        for(int i=0;i<4;i++){
          vec4 r = uRip[i];
          float age = uTime - r.z;
          if(r.w <= 0.0 || age < 0.0 || age > 7.0) continue;
          vec2 d = xz - r.xy; float rr = length(d) + 1e-4;
          float front = age*1.5;
          float env = exp(-pow((rr-front)*1.1, 2.0)) * exp(-age*0.6) * r.w * smoothstep(0.0,0.15,age);
          float ph = rr*7.0 - age*10.0;
          disp.y += env*0.07*sin(ph);
          float g = env*0.07*7.0*cos(ph);
          nx += g*d.x/rr; nz += g*d.y/rr;
          jy += env*0.35*(0.5+0.5*sin(ph));
        }
        vec3 wp = vec3(xz.x + disp.x, disp.y, xz.y + disp.z);
        vWP = wp; vH = disp.y; vJ = 1.0 - jy;
        vN = normalize(vec3(-nx, 1.0 - jy*0.5, -nz));
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }`,
    fragmentShader: /* glsl */`
      ${GLSL_SKY}
      ${GLSL_WATERBACK}
      uniform float uWAmp;
      uniform sampler2D uNormTex;
      uniform float uUnder; uniform float uFogDen;
      uniform vec3 uDeep; uniform vec3 uGlow; uniform vec3 uFoam; uniform vec3 uMoonCol; uniform vec3 uSnell;
      uniform vec3 uPtr; uniform float uPtrOn;
      varying vec3 vWP; varying vec3 vN; varying float vJ; varying float vH;
      void main(){
        vec3 V = cameraPosition - vWP; float dist = length(V); V /= dist;
        vec3 N = normalize(vN);
        float df = exp(-dist*0.045);
        vec2 uv1 = vWP.xz*0.21 + uTime*vec2(0.012, 0.024);
        vec2 uv2 = vWP.xz*0.57 + uTime*vec2(-0.028, 0.013);
        vec2 uv3 = vWP.xz*1.6 + uTime*vec2(0.05, -0.035);
        vec2 n1 = texture2D(uNormTex, uv1).xy*2.0-1.0;
        vec2 n2 = texture2D(uNormTex, uv2).xy*2.0-1.0;
        vec2 n3 = texture2D(uNormTex, uv3).xy*2.0-1.0;
        vec2 dn = n1*0.55 + n2*0.4 + n3*0.25*df;
        dn *= (0.16 + 0.22*df);
        N = normalize(N + vec3(dn.x, 0.0, dn.y));
        vec3 colr;
        if(uUnder < 0.5){
          if(dot(N,V) < 0.0) N = normalize(N - V*dot(N,V)*1.02);
          float NdV = max(dot(N,V), 0.0);
          float F = 0.02 + 0.98*pow(1.0-NdV, 5.0);
          vec3 R = reflect(-V, N); R.y = abs(R.y) + 0.003; R = normalize(R);
          vec3 refl = skyColor(R);
          float crest = clamp(vH/(0.42*uWAmp+1e-3)*0.5+0.5, 0.0, 1.0);
          float facing = pow(1.0-NdV, 1.5);
          float glowAmt = 0.06 + 0.75*crest*crest*crest*facing*smoothstep(80.0, 6.0, dist);
          vec3 body = uDeep + uGlow*glowAmt;
          colr = mix(body, refl, F);
          vec3 H = normalize(uMoonDir + V);
          float nh = max(dot(N,H), 0.0);
          colr += uMoonCol*(pow(nh, 600.0)*1.1 + pow(nh, 70.0)*0.02);
          if(uPtrOn > 0.0){
            vec3 L = normalize(uPtr - vWP);
            float sp = pow(max(dot(N, normalize(L+V)),0.0), 180.0);
            colr += vec3(0.1,0.45,1.0)*sp*uPtrOn*smoothstep(60.0,4.0,dist);
          }
          // bioluminescent foam on crests
          float fn = texture2D(uNormTex, vWP.xz*0.35 + vec2(uTime*0.03, 0.0)).z;
          float fn2 = texture2D(uNormTex, vWP.xz*1.3 - vec2(0.0, uTime*0.05)).z;
          float foam = smoothstep(0.78, 0.42, vJ);
          float lace = fn*0.55 + fn2*0.65;
          foam *= smoothstep(0.55, 0.85, lace + foam*0.2) + 0.25*smoothstep(0.6,0.2,vJ);
          float spark = pow(fn2, 6.0)*smoothstep(0.85, 0.55, vJ)*(0.5+0.5*sin(uTime*4.0 + vWP.x*7.0 + vWP.z*3.0));
          colr += uFoam*(foam*0.6 + spark*1.4)*smoothstep(260.0, 20.0, dist);
          // distance haze into the horizon
          float haze = 1.0 - exp(-dist*0.0035);
          colr = mix(colr, skyColor(normalize(vec3(-V.x, 0.004, -V.z))), haze*0.7);
        } else {
          vec3 n = -N;           // surface normal facing the (underwater) viewer
          if(dot(n, V) < 0.0) n = normalize(n - V*dot(n,V)*1.02);
          vec3 I = -V;           // view ray, going up
          vec3 T = refract(I, n, 1.333);
          vec3 Rr = reflect(I, n);
          vec3 reflc = waterBack(normalize(Rr))*1.15;
          if(dot(T,T) < 1e-5){
            colr = reflc;
          } else {
            T = normalize(T);
            float ct = clamp(T.y, 0.0, 1.0);
            float F = 0.02 + 0.98*pow(1.0-ct, 5.0);
            vec3 sky = skyColor(T)*1.4 + uSnell*(0.35 + 0.9*pow(ct, 0.6));
            colr = mix(sky, reflc, F);
          }
          float shimmer = texture2D(uNormTex, vWP.xz*0.8 + uTime*vec2(0.04,0.03)).z;
          colr *= 0.85 + 0.35*shimmer;
          float fd = 1.0 - exp(-pow(dist*uFogDen, 2.0));
          colr = mix(colr, waterBack(-V), fd);
        }
        gl_FragColor = vec4(colr, 1.0);
      }`,
  });
  ocean = new THREE.Mesh(geo, oceanMat);
  ocean.frustumCulled = false;
  ocean.renderOrder = 0;
  scene.add(ocean);
}

/* ======================================================= sky & backdrop */
function buildSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false,
    uniforms: { uPhoto: U.uPhoto, uPhotoOn: U.uPhotoOn, uSkyExpo: U.uSkyExpo, uMoonDir: U.uMoonDir, uTime: U.uTime },
    vertexShader: `varying vec3 vDir; void main(){ vec4 wp = modelMatrix*vec4(position,1.0); vDir = wp.xyz - cameraPosition; gl_Position = projectionMatrix*viewMatrix*wp; }`,
    fragmentShader: `${GLSL_SKY}\nvarying vec3 vDir; void main(){ gl_FragColor = vec4(skyColor(normalize(vDir)), 1.0); }`,
  });
  skyDome = new THREE.Mesh(new THREE.SphereGeometry(1000, 64, 32), mat);
  skyDome.renderOrder = -10; skyDome.frustumCulled = false;
  scene.add(skyDome);

  const bmat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false,
    uniforms: { uWUp: U.uWUp, uWHor: U.uWHor, uWDown: U.uWDown },
    vertexShader: `varying vec3 vDir; void main(){ vec4 wp = modelMatrix*vec4(position,1.0); vDir = wp.xyz - cameraPosition; gl_Position = projectionMatrix*viewMatrix*wp; }`,
    fragmentShader: `${GLSL_WATERBACK}\nvarying vec3 vDir; void main(){ gl_FragColor = vec4(waterBack(normalize(vDir)), 1.0); }`,
  });
  backdrop = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), bmat);
  backdrop.renderOrder = -10; backdrop.frustumCulled = false;
  underGroup.add(backdrop);
}

/* ========================================================== environment */
function buildEnvironment() {
  const envScene = new THREE.Scene();
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vP; void main(){ vec3 d = normalize(vP);
      vec3 up = vec3(0.35,0.62,1.5); vec3 hor = vec3(0.02,0.10,0.45); vec3 dn = vec3(0.002,0.008,0.03);
      vec3 c = d.y > 0.0 ? mix(hor, up, pow(d.y, 0.7)) : mix(hor, dn, pow(-d.y, 0.5));
      c += vec3(0.6,0.85,1.2) * pow(max(dot(d, normalize(vec3(0.2,1.0,0.1))),0.0), 24.0) * 2.0;
      gl_FragColor = vec4(c, 1.0); }`,
  });
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), m));
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(envScene, 0.02).texture;
  pm.dispose();
}

function buildLights() {
  const hemi = new THREE.HemisphereLight(col('#3d7bff'), col('#01050f'), 0.8);
  const sun = new THREE.DirectionalLight(col('#cfe6ff'), 2.0);
  sun.position.set(6, 40, 8);
  sun.target.position.set(0, 0, -10);
  const ptr = new THREE.PointLight(col('#40c8ff'), 0, 14, 1.6);
  scene.add(hemi, sun, sun.target, ptr);
  lights = { hemi, sun, pointer: ptr };
}

/* ================================================================= fish */
function buildFishGeometry() {
  const prof = [[0, 0.5], [0.06, 0.44], [0.13, 0.3], [0.17, 0.1], [0.165, -0.08], [0.12, -0.25], [0.06, -0.4], [0.025, -0.48]];
  const body = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 8);
  body.rotateX(Math.PI / 2);  // lathe y → +z (nose at +z)
  body.scale(0.42, 1, 1);
  const tail = new THREE.BufferGeometry();
  const tp = new Float32Array([0, 0, -0.45, 0, 0.17, -0.66, 0, 0.02, -0.56, 0, 0, -0.45, 0, -0.02, -0.56, 0, -0.15, -0.64]);
  tail.setAttribute('position', new THREE.BufferAttribute(tp, 3));
  tail.computeVertexNormals();
  const fin = new THREE.BufferGeometry();
  fin.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0.15, 0.08, 0, 0.27, -0.12, 0, 0.14, -0.18]), 3));
  fin.computeVertexNormals();
  const parts = [body.toNonIndexed(), tail, fin];
  for (const g of parts) {
    g.deleteAttribute('uv');
    const p = g.attributes.position; const c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), z = p.getZ(i);
      const t = ss((y + 0.06) / 0.2);
      const belly = [0.72, 0.80, 0.9], back = [0.02, 0.06, 0.16];
      let r = lerp(belly[0], back[0], t), gg = lerp(belly[1], back[1], t), b = lerp(belly[2], back[2], t);
      const stripe = Math.exp(-Math.pow((y - 0.03) * 40, 2)) * 0.25 * (z > -0.4 ? 1 : 0);
      c[i * 3] = r + stripe * 0.3; c[i * 3 + 1] = gg + stripe * 0.6; c[i * 3 + 2] = b + stripe;
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  }
  return mergeGeometries(parts);
}

function buildFish() {
  const count = S.lowPower ? 90 : 220;
  const base = buildFishGeometry();
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  for (const k in base.attributes) geo.setAttribute(k, base.attributes[k]);
  geo.instanceCount = count;
  const a1 = new Float32Array(count * 4), a2 = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const school = i < count * 0.55 ? 0 : 1;
    a1[i * 4] = gauss() * 1.6; a1[i * 4 + 1] = gauss() * 0.8; a1[i * 4 + 2] = gauss() * 3.2; a1[i * 4 + 3] = rnd();
    a2[i * 4] = school; a2[i * 4 + 1] = gauss() * 0.06; a2[i * 4 + 2] = rr(0.34, 0.58); a2[i * 4 + 3] = rr(0.8, 1.25);
  }
  geo.setAttribute('aFish', new THREE.InstancedBufferAttribute(a1, 4));
  geo.setAttribute('aFish2', new THREE.InstancedBufferAttribute(a2, 4));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -12, -25), 80);

  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.65, roughness: 0.32, envMapIntensity: 1.3, side: THREE.DoubleSide });
  const fu = {
    uSchool: { value: [new THREE.Vector4(-16, -9, -17, 10), new THREE.Vector4(17, -16, -19, 11)] },
    uSchool2: { value: [new THREE.Vector4(7, 0.075, 1.2, 0), new THREE.Vector4(8, -0.065, 1.6, 0)] },
  };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime;
    Object.assign(sh.uniforms, fu);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aFish; attribute vec4 aFish2;
        uniform float uTime; uniform vec4 uSchool[2]; uniform vec4 uSchool2[2];
        mat3 fBasis; vec3 fPos;
        void computeFish(){
          int s = int(aFish2.x + 0.5);
          vec4 A = s == 0 ? uSchool[0] : uSchool[1];
          vec4 B = s == 0 ? uSchool2[0] : uSchool2[1];
          float th = uTime*B.y + 2.2 + aFish2.y + aFish.z/max(A.w,1.0)*sign(B.y);
          float tt = th;
          vec3 c = vec3(A.x + A.w*cos(tt), A.y + B.z*sin(tt*2.0 + 1.3), A.z + B.x*sin(tt));
          vec3 T = normalize(vec3(-A.w*sin(tt), 2.0*B.z*cos(tt*2.0+1.3), B.x*cos(tt)) * sign(B.y));
          vec3 X = normalize(cross(vec3(0.0,1.0,0.0), T)); vec3 Y = cross(T, X);
          vec3 o = vec3(aFish.x, aFish.y, 0.0);
          float ph = aFish.w*40.0;
          o += vec3(sin(uTime*0.55 + ph), 0.6*sin(uTime*0.41 + ph*1.3), 0.0)*0.45;
          fPos = c + X*o.x + Y*o.y;
          float wob = sin(uTime*0.9 + ph)*0.12;
          vec3 Tw = normalize(T + X*wob);
          vec3 Xw = normalize(cross(vec3(0.0,1.0,0.0), Tw)); vec3 Yw = cross(Tw, Xw);
          fBasis = mat3(Xw, Yw, Tw);
        }`)
      .replace('#include <beginnormal_vertex>', `computeFish();
        vec3 objectNormal = fBasis * normal;
        #ifdef USE_TANGENT
          vec3 objectTangent = vec3( tangent.xyz );
        #endif`)
      .replace('#include <begin_vertex>', `vec3 transformed = position;
        float tw = smoothstep(0.1, -0.6, position.z);
        transformed.x += sin(uTime*8.0*aFish2.w + aFish.w*6.283 + position.z*7.0) * (0.015 + 0.09*tw);
        transformed = fBasis * (transformed * aFish2.z) + fPos;`);
  };
  mat.customProgramCacheKey = () => 'fish';
  applyCaustics(mat, { strength: 0.6 });
  fish = new THREE.Mesh(geo, mat);
  fish.frustumCulled = false;
  underGroup.add(fish);
}

/* ============================================================ jellyfish */
const JELLY_DEFS = [
  [-6.8, -19, -13, 0.5], [7.6, -25.5, -17, 0.72], [-9.5, -32, -21, 0.9],
  [5.8, -38.5, -12.5, 0.48], [-5.2, -45, -14, 0.66], [9.5, -51, -22, 0.95], [-13, -28, -30, 0.6],
];
function buildJellies() {
  const defs = S.lowPower ? JELLY_DEFS.slice(0, 4) : JELLY_DEFS;
  const n = defs.length;
  const uJ = { value: [] }, uJ2 = { value: [] };
  for (let i = 0; i < 8; i++) { uJ.value.push(new THREE.Vector4(0, -200, 0, 0)); uJ2.value.push(new THREE.Vector4()); }
  const state = defs.map(([x, y, z, s], i) => ({ x, y, z, s, period: rr(2.6, 3.8), off: rnd(), seed: rr(0, 100), len: rr(3.6, 5.5), drift: rnd() * TAU }));

  // bells
  const prof = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16, a = t * Math.PI * 0.5 * 1.1;
    let r = Math.sin(a), y = Math.cos(a) * 0.72;
    if (t > 0.86) { r -= (t - 0.86) * 0.9; y -= (t - 0.86) * 0.2; }
    prof.push(new THREE.Vector2(Math.max(r, 0.0001), y));
  }
  const bells = [];
  for (let i = 0; i < n; i++) {
    const g = new THREE.LatheGeometry(prof, 36);
    const aj = new Float32Array(g.attributes.position.count).fill(i);
    g.setAttribute('aJ', new THREE.BufferAttribute(aj, 1));
    bells.push(g);
  }
  const bellGeo = mergeGeometries(bells);
  const bellMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uJ, uJ2, uTime: U.uTime, uFogDen: U.uFogDen, uA: { value: C.cyan.clone() }, uB: { value: C.royal.clone() } },
    vertexShader: /* glsl */`
      attribute float aJ; uniform vec4 uJ[8]; uniform vec4 uJ2[8]; uniform float uFogDen;
      varying vec3 vN; varying vec3 vV; varying vec3 vL; varying float vFog; varying float vGlow;
      void main(){
        int i = int(aJ + 0.5); vec4 J = uJ[i]; vec4 J2 = uJ2[i];
        float pulse = J2.x;
        vec3 p = position;
        float low = 1.0 - clamp(p.y/0.72, 0.0, 1.0);
        p.xz *= 1.0 - pulse*0.2*(0.3+low);
        p.y *= 1.0 + pulse*0.14;
        vec3 wp = J.xyz + p*J.w;
        vec3 nn = normal; nn.y *= 1.0 - pulse*0.2; vN = normalize(nn);
        vL = position; vGlow = J2.w;
        vec4 mv = viewMatrix*vec4(wp,1.0);
        vV = normalize(cameraPosition - wp);
        vFog = exp(-pow(-mv.z*uFogDen*0.9, 2.0));
        gl_Position = projectionMatrix*mv;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uA; uniform vec3 uB; uniform float uTime;
      varying vec3 vN; varying vec3 vV; varying vec3 vL; varying float vFog; varying float vGlow;
      void main(){
        float f = 1.0 - abs(dot(normalize(vN), vV));
        float rim = pow(f, 2.2);
        float ang = atan(vL.z, vL.x);
        float lobes = smoothstep(0.55, 0.95, cos(ang*4.0)) * smoothstep(0.75, 0.35, length(vL.xz)) * smoothstep(0.1, 0.5, vL.y);
        float ribs = pow(abs(cos(ang*8.0)), 40.0) * 0.4;
        float edge = smoothstep(0.1, 0.0, vL.y) * 0.9;
        float flick = 0.8 + 0.2*sin(uTime*2.0 + vL.y*10.0);
        vec3 c = uA*(rim*1.25 + edge + ribs*0.5)*flick + uB*(0.08 + lobes*1.2) + vec3(0.5,0.8,1.0)*lobes*0.3;
        gl_FragColor = vec4(c * vFog * vGlow, 1.0);
      }`,
  });
  const bellMesh = new THREE.Mesh(bellGeo, bellMat);
  bellMesh.frustumCulled = false;

  // tentacles + oral arms as line segments
  const TENT = 20, SEG = 22, ARMS = 4, STR = 5;
  const P = [], K = [];
  const pushLine = (ang, j, kind, off) => {
    for (let s = 0; s < SEG; s++) {
      P.push(ang, s / SEG, j, ang, (s + 1) / SEG, j);
      K.push(kind, off, kind, off);
    }
  };
  for (let j = 0; j < n; j++) {
    for (let t = 0; t < TENT; t++) pushLine((t / TENT) * TAU + rr(-0.08, 0.08), j, 0, 0);
    for (let a = 0; a < ARMS; a++) for (let s = 0; s < STR; s++) pushLine((a / ARMS) * TAU + rr(-0.15, 0.15), j, 1, rr(0, 0.09));
  }
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  lg.setAttribute('aK', new THREE.Float32BufferAttribute(K, 2));
  const lineMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uJ, uJ2, uTime: U.uTime, uFogDen: U.uFogDen, uTc: { value: new THREE.Color(0.08, 0.55, 1.0) }, uAc: { value: new THREE.Color(0.25, 0.75, 1.2) } },
    vertexShader: /* glsl */`
      attribute vec2 aK; uniform vec4 uJ[8]; uniform vec4 uJ2[8]; uniform float uTime; uniform float uFogDen;
      varying float vA; varying float vK;
      void main(){
        float ang = position.x, t = position.y; int i = int(position.z + 0.5);
        vec4 J = uJ[i]; vec4 J2 = uJ2[i];
        float pulse = J2.x; float kind = aK.x;
        float rimR = kind < 0.5 ? 0.9*(1.0 - pulse*0.22) : 0.1 + aK.y;
        float L = kind < 0.5 ? J2.z : J2.z*0.42;
        vec3 p = vec3(cos(ang)*rimR, kind < 0.5 ? 0.03 : 0.2, sin(ang)*rimR);
        p.y -= t*L*(1.0 - pulse*0.08);
        float sw = t*(kind < 0.5 ? 0.5 : 0.22);
        p.x += sin(t*4.0 - uTime*1.25 + ang*3.0 + J2.y)*sw + sin(uTime*0.23 + J2.y)*t*t*0.9;
        p.z += cos(t*3.3 - uTime*1.05 + ang*2.0 + J2.y)*sw;
        if(kind > 0.5){ p.x += sin(t*14.0 + aK.y*40.0 - uTime*2.0)*0.05; }
        p.xz *= 1.0 - pulse*0.18*(1.0 - t);
        vec3 wp = J.xyz + p*J.w;
        vec4 mv = viewMatrix*vec4(wp,1.0);
        gl_Position = projectionMatrix*mv;
        float fog = exp(-pow(-mv.z*uFogDen*0.9, 2.0));
        vA = (kind < 0.5 ? pow(1.0 - t, 1.5)*0.5 : (1.0 - t*0.8)*0.38) * fog * J2.w;
        vK = kind;
      }`,
    fragmentShader: `uniform vec3 uTc; uniform vec3 uAc; varying float vA; varying float vK;
      void main(){ gl_FragColor = vec4(mix(uTc, uAc, vK)*vA, 1.0); }`,
  });
  const lines = new THREE.LineSegments(lg, lineMat);
  lines.frustumCulled = false;

  const group = new THREE.Group();
  group.add(lines, bellMesh);
  underGroup.add(group);
  jellies = {
    group, state, uJ, uJ2,
    update(dt, t) {
      state.forEach((s, i) => {
        const ph = ((t / s.period) + s.off) % 1;
        const c = ph < 0.28 ? Math.sin((ph / 0.28) * Math.PI * 0.5) : 1 - ss((ph - 0.28) / 0.72);
        const cyc = Math.floor(t / s.period + s.off);
        const rise = (cyc + ss(Math.min(ph / 0.45, 1))) * 0.11;           // stepwise upward thrust
        const y = s.y + Math.sin(t * 0.05 + s.drift) * 1.6 + Math.sin(rise * 0.35) * 0.9;
        const x = s.x + Math.sin(t * 0.07 + s.drift) * 0.8;
        const z = s.z + Math.cos(t * 0.05 + s.drift) * 0.8;
        uJ.value[i].set(x, y, z, s.s);
        uJ2.value[i].set(c, s.seed, s.len, 1.0);
      });
    },
  };
}

/* ================================================================ manta */
function buildManta() {
  const nu = 30, nv = 10;
  const pos = [], idx = [];
  for (let i = 0; i <= nu; i++) {
    const u = (i / nu) * 2 - 1, au = Math.abs(u);
    const lead = 0.42 - 0.62 * Math.pow(au, 1.25);
    const chord = 0.78 * (1 - Math.pow(au, 1.7)) + 0.04;
    for (let j = 0; j <= nv; j++) {
      const v = j / nv;
      const z = lead - v * chord - (1 - au) * 0.05 * Math.sin(v * Math.PI);
      const y = 0.09 * Math.pow(1 - au, 2.2) * Math.sin(v * Math.PI);
      pos.push(u, y, z);
    }
  }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = i * (nv + 1) + j, b = a + nv + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  body.setIndex(idx); body.computeVertexNormals();
  const tail = new THREE.BufferGeometry();
  tail.setAttribute('position', new THREE.Float32BufferAttribute([-0.012, 0.01, -0.38, 0.012, 0.01, -0.38, 0, 0.005, -1.35], 3));
  tail.computeVertexNormals();
  const horns = new THREE.BufferGeometry();
  horns.setAttribute('position', new THREE.Float32BufferAttribute([
    -0.16, 0.02, 0.38, -0.1, 0.02, 0.4, -0.13, 0.0, 0.58, 0.16, 0.02, 0.38, 0.1, 0.02, 0.4, 0.13, 0.0, 0.58], 3));
  horns.computeVertexNormals();
  const geo = mergeGeometries([body.toNonIndexed(), tail, horns]);
  const mat = new THREE.MeshStandardMaterial({ color: col('#040914'), roughness: 0.8, metalness: 0.0, side: THREE.DoubleSide, envMapIntensity: 0.5 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `vec3 transformed = position;
        float ax = abs(position.x);
        transformed.y += sin(uTime*1.05 - ax*1.5)*pow(ax,1.5)*0.3;
        transformed.y += sin(uTime*1.05 - 1.0 + position.z*2.0)*0.03*(1.0-ax);`);
  };
  mat.customProgramCacheKey = () => 'manta';
  applyCaustics(mat, { strength: 0.4 });
  manta = new THREE.Mesh(geo, mat);
  manta.scale.setScalar(3.1);
  manta.frustumCulled = false;
  underGroup.add(manta);
}

/* =========================================================== marine snow */
function buildSnow() {
  const n = S.lowPower ? 900 : 2600;
  const p = new Float32Array(n * 3), seed = new Float32Array(n);
  for (let i = 0; i < n; i++) { p[i * 3] = rnd(); p[i * 3 + 1] = rnd(); p[i * 3 + 2] = rnd(); seed[i] = rnd(); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: U.uTime, uBox: { value: 28 }, uScale: { value: 400 }, uOpacity: { value: 0.6 }, uFogDen: U.uFogDen, uColor: { value: new THREE.Color(0.45, 0.65, 1.0) } },
    vertexShader: /* glsl */`
      attribute float aSeed; uniform float uTime; uniform float uBox; uniform float uScale; uniform float uFogDen;
      varying float vA;
      void main(){
        vec3 p = position*uBox;
        p.y -= uTime*(0.03 + 0.05*aSeed);
        p.x += sin(uTime*0.15 + aSeed*40.0)*0.4;
        p.z += cos(uTime*0.12 + aSeed*23.0)*0.4;
        vec3 c = cameraPosition;
        p = mod(p - c + uBox*0.5, uBox) - uBox*0.5 + c;
        vec4 mv = viewMatrix*vec4(p,1.0);
        gl_Position = projectionMatrix*mv;
        float d = -mv.z;
        gl_PointSize = clamp(uScale*(0.012 + 0.03*aSeed*aSeed)/max(d,0.1), 1.0, 9.0);
        vA = smoothstep(0.3, 1.4, d) * (1.0 - smoothstep(uBox*0.3, uBox*0.5, d)) * exp(-pow(d*uFogDen,2.0)) * (0.35 + 0.65*aSeed);
        if(p.y > -0.15) vA = 0.0;
      }`,
    fragmentShader: `uniform vec3 uColor; uniform float uOpacity; varying float vA;
      void main(){ vec2 c = gl_PointCoord*2.0-1.0; float r = dot(c,c); if(r>1.0) discard;
        float a = exp(-r*3.0)*vA*uOpacity; gl_FragColor = vec4(uColor*a, 1.0); }`,
  });
  snow = new THREE.Points(g, mat);
  snow.frustumCulled = false;
  underGroup.add(snow);
}

/* ============================================================ god rays */
function buildShafts() {
  const n = S.lowPower ? 10 : 22;
  const base = new THREE.PlaneGeometry(1, 1, 1, 12);
  base.translate(0, -0.5, 0); // y in [-1,0]
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index; geo.setAttribute('position', base.attributes.position); geo.setAttribute('uv', base.attributes.uv);
  geo.instanceCount = n;
  const a = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    let x = rr(-26, 26); const z = rr(-6, -48);
    if (Math.abs(x) < 2.5) x += Math.sign(x || 1) * 3;
    a[i * 4] = x; a[i * 4 + 1] = z; a[i * 4 + 2] = rr(1.2, 5.5) * (rnd() < 0.3 ? 0.35 : 1); a[i * 4 + 3] = rnd();
  }
  geo.setAttribute('aShaft', new THREE.InstancedBufferAttribute(a, 4));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: U.uTime, uI: { value: 1 }, uFogDen: U.uFogDen, uColor: { value: new THREE.Color(0.2, 0.5, 1.0) }, uDir: { value: new THREE.Vector3(0.34, -1, 0.22).normalize() } },
    vertexShader: /* glsl */`
      attribute vec4 aShaft; uniform vec3 uDir; uniform float uTime; uniform float uFogDen;
      varying vec2 vUv; varying float vPh; varying float vFade;
      void main(){
        float L = 46.0;
        vec3 base = vec3(aShaft.x + sin(uTime*0.05 + aShaft.w*20.0)*1.5, 0.0, aShaft.y);
        vec3 p0 = base + uDir*L*(-position.y);
        vec3 side = normalize(cross(uDir, cameraPosition - p0));
        float w = aShaft.z*(1.0 + (-position.y)*1.4);
        vec3 wp = p0 + side*position.x*w;
        vUv = vec2(position.x + 0.5, -position.y);
        vPh = aShaft.w;
        vec4 mv = viewMatrix*vec4(wp,1.0);
        float d = -mv.z;
        vFade = smoothstep(1.5, 7.0, d) * exp(-pow(d*uFogDen*0.55,2.0));
        gl_Position = projectionMatrix*mv;
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime; uniform float uI; uniform vec3 uColor;
      varying vec2 vUv; varying float vPh; varying float vFade;
      void main(){
        float e = max(sin(vUv.x*3.14159), 0.0); e = pow(e, 1.6);
        float streak = 0.6 + 0.4*sin(vUv.x*19.0 + vPh*50.0 + uTime*0.3)*sin(vUv.x*7.0 - uTime*0.2);
        e *= streak;
        float fall = exp(-vUv.y*2.6) * smoothstep(0.0, 0.02, vUv.y);
        float fl = 0.45 + 0.55*sin(uTime*(0.35+vPh*0.5) + vPh*30.0) * sin(uTime*0.21 + vPh*11.0 + vUv.y*3.0);
        fl = max(fl, 0.0);
        float a = e*fall*fl*vFade*uI*0.11;
        gl_FragColor = vec4(uColor*a, 1.0);
      }`,
  });
  shafts = new THREE.Mesh(geo, mat);
  shafts.frustumCulled = false;
  shafts.renderOrder = 5;
  underGroup.add(shafts);
}

/* ============================================================== bubbles */
function buildBubbles() {
  const max = S.lowPower ? 260 : 700;
  const pos = new Float32Array(max * 3), size = new Float32Array(max), alpha = new Float32Array(max);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uScale: { value: 400 }, uFogDen: U.uFogDen, uColor: { value: new THREE.Color(0.5, 0.8, 1.2) } },
    vertexShader: /* glsl */`
      attribute float aSize; attribute float aAlpha; uniform float uScale; uniform float uFogDen;
      varying float vA;
      void main(){ vec4 mv = viewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*mv;
        float d = max(-mv.z, 0.05);
        gl_PointSize = clamp(aSize*uScale/d, 0.0, 140.0);
        vA = aAlpha*exp(-pow(d*uFogDen,2.0)) * smoothstep(0.08, 0.3, d); }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; varying float vA;
      void main(){ vec2 c = gl_PointCoord*2.0-1.0; float r = length(c); if(r>1.0) discard;
        float rim = smoothstep(0.6, 0.93, r)*(1.0 - smoothstep(0.93, 1.0, r));
        float hl = smoothstep(0.22, 0.0, length(c - vec2(-0.34, 0.38)));
        float body = 0.05 + 0.1*r*r;
        vec3 col = uColor*(rim*0.65 + body) + vec3(0.9,0.97,1.0)*hl*0.5;
        gl_FragColor = vec4(col*vA, 1.0); }`,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 6;
  underGroup.add(pts);
  const P = [];
  for (let i = 0; i < max; i++) P.push({ alive: false, x: 0, y: 0, z: 0, vy: 0, s: 0, life: 0, age: 0, ph: 0, wob: 0 });
  const emitters = [[-7.5, -12, 0.0], [9.5, -19, 2.0], [-14, -27, 4.0], [12, -9, 1.0]];
  bubbles = {
    pts, g, mat, P, emitters, next: 0, acc: [0, 0, 0, 0],
    spawn(x, y, z, s, vy, life) {
      for (let k = 0; k < P.length; k++) {
        const i = (this.next + k) % P.length;
        if (!P[i].alive) {
          Object.assign(P[i], { alive: true, x, y, z, s, vy, life, age: 0, ph: rr(0, TAU), wob: rr(0.02, 0.08) });
          this.next = (i + 1) % P.length; return;
        }
      }
    },
    update(dt, t, camY) {
      // occasional bubble columns
      if (camY < -1.2) {
        emitters.forEach((e, k) => {
          const on = Math.sin(t * 0.09 + e[2] * 1.7) > 0.1;
          if (!on) return;
          this.acc[k] += dt * (S.lowPower ? 4 : 9);
          while (this.acc[k] > 1) {
            this.acc[k] -= 1;
            const y0 = camY - rr(6, 12);
            this.spawn(e[0] + rr(-0.15, 0.15), y0, e[1] + rr(-0.15, 0.15), rr(0.02, 0.07), rr(0.6, 1.1), 30);
          }
        });
      }
      const pa = g.attributes.position.array, sa = g.attributes.aSize.array, aa = g.attributes.aAlpha.array;
      for (let i = 0; i < P.length; i++) {
        const b = P[i];
        if (b.alive) {
          b.age += dt;
          b.vy = Math.min(b.vy + dt * 0.4, 1.6);
          b.y += b.vy * dt;
          b.x += Math.sin(t * 6 + b.ph) * b.wob * dt * 6;
          b.z += Math.cos(t * 5 + b.ph) * b.wob * dt * 4;
          if (b.y > -0.03 || b.age > b.life || b.y < camY - 40) b.alive = false;
        }
        pa[i * 3] = b.x; pa[i * 3 + 1] = b.y; pa[i * 3 + 2] = b.z;
        sa[i] = b.alive ? b.s * (1 + 0.08 * Math.sin(t * 20 + b.ph)) : 0;
        aa[i] = b.alive ? Math.min(1, b.age * 4) * (1 - ss((b.age - b.life + 1))) : 0;
      }
      g.attributes.position.needsUpdate = true; g.attributes.aSize.needsUpdate = true; g.attributes.aAlpha.needsUpdate = true;
    },
  };
}

/* ======================================================== placeholder floor */
function buildFloor() {
  const g = new THREE.PlaneGeometry(260, 260, 180, 180);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const h = 0.35 * Math.sin(x * 0.21 + z * 0.08) + 0.12 * Math.sin(x * 0.9 - z * 0.45 + Math.sin(z * 0.2) * 2)
      + 0.05 * Math.sin(x * 2.3 + z * 1.7) + 1.2 * Math.sin(z * 0.035 + 1) * Math.sin(x * 0.02);
    p.setY(i, h);
    const v = 0.85 + 0.15 * Math.sin(x * 3.1 + z * 2.3) * Math.sin(x * 1.3 - z * 4.1) + rr(-0.06, 0.06);
    c[i * 3] = v; c[i * 3 + 1] = v * 0.97; c[i * 3 + 2] = v * 0.9;
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: col('#8f8a7a'), roughness: 0.95, metalness: 0, vertexColors: true, envMapIntensity: 0.5 });
  applyCaustics(mat, { strength: 1.2 });
  floorMesh = new THREE.Mesh(g, mat);
  floorMesh.position.set(0, -62, -30);
  underGroup.add(floorMesh);
}

/* ========================================================== composite */
function makeCompositeMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      tA: { value: null }, tB: { value: null },
      uMode: { value: 0 }, uLine: { value: -1.2 }, uAspect: { value: 1.6 }, uSpan: { value: 0.5 },
      uCamXZ: { value: new THREE.Vector2() }, uH0: { value: 0 }, uPulse: { value: 0 }, uUnderAmt: { value: 0 },
      uTexel: { value: new THREE.Vector2(1 / 1280, 1 / 720) }, uGrade: { value: new THREE.Color(1, 1, 1) },
      uTime: U.uTime, uWTime: U.uWTime, uWAmp: U.uWAmp, uWA: U.uWA, uWB: U.uWB,
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */`
      ${GLSL_WAVES}
      uniform sampler2D tA; uniform sampler2D tB;
      uniform float uMode; uniform float uLine; uniform float uAspect; uniform float uSpan;
      uniform vec2 uCamXZ; uniform float uH0; uniform float uPulse; uniform float uUnderAmt; uniform float uTime;
      uniform vec2 uTexel;
      varying vec2 vUv;
      void main(){
        vec2 uv = vUv; vec2 ndc = uv*2.0 - 1.0;
        float d = 1.0; float under = 0.0;
        if(uMode > 1.5){
          float hx = waveH(vec2(uCamXZ.x + ndc.x*uAspect*uSpan*1.6, uCamXZ.y - 1.2));
          float line = uLine + (hx - uH0)/uSpan*0.75
                     + 0.014*sin(ndc.x*9.0 + uTime*1.7) + 0.006*sin(ndc.x*31.0 - uTime*2.9) + 0.003*sin(ndc.x*83.0 + uTime*5.0);
          d = ndc.y - line;
          under = smoothstep(0.004, -0.004, d);
        } else if(uMode > 0.5){ under = 1.0; d = -1.0; }
        vec2 off = vec2(0.0);
        if(uMode > 1.5){
          float nearL = exp(-abs(d)*14.0);
          off.y += -sign(d)*nearL*0.03;              // water lens bulge at the meniscus
          off.x += nearL*0.004*sin(uv.y*80.0 + uTime*3.0);
        }
        vec2 c = uv - 0.5; float r = length(c);
        off += c*uPulse*0.06*sin(r*26.0 - uTime*10.0);
        off += vec2(sin(uv.y*17.0 + uTime*1.1) + 0.5*sin(uv.y*41.0 - uTime*1.7),
                    cos(uv.x*13.0 + uTime*0.9))*0.0016*uUnderAmt;
        vec3 colr;
        if(uMode < 0.5){
          colr = texture2D(tA, uv + off).rgb;
        } else {
          vec2 ub = uv + off;
          vec3 cb;
          if(uMode > 1.5){
            float sw = 1.0 - smoothstep(0.1, 1.15, uLine);
            ub.y -= (uLine - 0.45)*0.5*sw;
            vec2 o = uTexel*2.2;
            cb = texture2D(tB, ub).rgb*2.0 + texture2D(tB, ub+vec2(o.x,0.0)).rgb + texture2D(tB, ub-vec2(o.x,0.0)).rgb
               + texture2D(tB, ub+vec2(0.0,o.y)).rgb + texture2D(tB, ub-vec2(0.0,o.y)).rgb;
            cb /= 6.0;
            vec3 ca = texture2D(tA, uv + off).rgb;
            colr = mix(ca, cb, under);
            float m = exp(-abs(d)*90.0);
            float thick = 0.7 + 0.3*sin(ndc.x*5.0 - uTime*0.8);
            colr += vec3(0.02,0.28,1.0)*m*0.9*thick + vec3(0.5,0.8,1.0)*exp(-abs(d - 0.002)*600.0)*0.35;
            colr *= 1.0 - 0.45*exp(-abs(d + 0.022)*70.0)*step(d, 0.0);
            colr += vec3(0.0,0.12,0.9)*exp(-abs(d + 0.012)*30.0)*0.35*under;
            colr *= 1.0 - 0.45*smoothstep(0.0, 1.3, -d)*under;
          } else {
            // slight chromatic separation underwater
            float ca = 0.0012*uUnderAmt;
            cb = vec3(texture2D(tB, ub + c*ca).r, texture2D(tB, ub).g, texture2D(tB, ub - c*ca).b);
            colr = cb;
          }
        }
        float vig = smoothstep(1.5, 0.3, length(ndc*vec2(0.82, 1.0)));
        colr *= mix(1.0, vig, 0.42 + 0.25*uUnderAmt);
        if(any(isnan(colr))) colr = vec3(0.0);
        colr = clamp(colr, 0.0, 60.0);
        gl_FragColor = vec4(colr, 1.0);
      }`,
    depthTest: false, depthWrite: false,
  });
}

class OceanPass extends Pass {
  constructor() {
    super();
    this.needsSwap = true;
    const opt = { type: THREE.HalfFloatType, depthBuffer: true };
    this.rtA = new THREE.WebGLRenderTarget(1, 1, opt);
    this.rtB = new THREE.WebGLRenderTarget(1, 1, opt);
    this.mat = makeCompositeMaterial();
    this.quad = new FullScreenQuad(this.mat);
  }
  setSize(w, h) {
    this.rtA.setSize(w, h); this.rtB.setSize(w, h);
    this.mat.uniforms.uTexel.value.set(1 / w, 1 / h);
    this.mat.uniforms.uAspect.value = w / h;
  }
  render(r, writeBuffer) {
    const m = S.mode;
    if (m === 0 || m === 2) renderView(r, 'above', this.rtA);
    if (m === 1 || m === 2) renderView(r, 'below', this.rtB);
    const u = this.mat.uniforms;
    u.tA.value = this.rtA.texture; u.tB.value = this.rtB.texture;
    u.uMode.value = m; u.uLine.value = S.line; u.uH0.value = S.h0;
    u.uCamXZ.value.set(S.camX, 0); u.uPulse.value = S.pulse; u.uUnderAmt.value = S.underAmt;
    r.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(r);
  }
  dispose() { this.rtA.dispose(); this.rtB.dispose(); this.mat.dispose(); this.quad.dispose(); }
}

/* ============================================================ per-view */
const SUN_SHALLOW = col('#cfe6ff'), SUN_DEEP = col('#3f6dff');
const fogAbove = { color: new THREE.Color(), density: 0.0 };
const fogBelow = { color: new THREE.Color(), density: 0.03 };

function renderView(r, which, target) {
  const above = which === 'above';
  skyDome.visible = above;
  underGroup.visible = !above;
  oceanMat.uniforms.uUnder.value = above ? 0 : 1;
  const f = above ? fogAbove : fogBelow;
  scene.fog.color.copy(f.color); scene.fog.density = f.density;
  camera.position.y = above ? S.aboveY : S.belowY;
  camera.updateMatrixWorld();
  skyDome.position.copy(camera.position);
  backdrop.position.copy(camera.position);
  // light rig differs above / below
  if (above) {
    lights.sun.intensity = 0.5; lights.hemi.intensity = 0.25;
    lights.sun.color.copy(SUN_SHALLOW);
  } else {
    lights.sun.intensity = S._sunI; lights.hemi.intensity = S._hemiI;
    lights.sun.color.copy(SUN_SHALLOW).lerp(SUN_DEEP, S._sunDeep || 0);
  }
  r.setRenderTarget(target);
  r.clear();
  r.render(scene, camera);
}

/* ============================================================== update */
function depthColors(d) {
  // d: positive meters below surface
  const out = new THREE.Color();
  if (d < 22) out.copy(C.fogTop).lerp(C.fogMid, ss(d / 22));
  else out.copy(C.fogMid).lerp(C.fogDeep, ss((d - 22) / 36));
  return out;
}

function update(dt) {
  const tScale = S.reduced ? 0.55 : 1;
  S.t += dt * tScale;
  const t = S.t;
  U.uTime.value = t;
  U.uWTime.value = t * (S.reduced ? 0.6 : 1);
  U.uCausticTime.value = t * 0.55;

  // critically damped depth
  const k = 3.2;
  const acc = k * k * (S.target - S.y) - 2 * k * S.vy;
  S.vy += acc * dt; S.y += S.vy * dt;
  const y = S.y;

  // pointer smoothing
  const pk = 1 - Math.exp(-dt * 3);
  S.spx += (S.px - S.spx) * pk; S.spy += (S.py - S.spy) * pk;

  // surface crossing events
  if (S.prevY > 0 && y <= 0) submergeBurst();
  if (S.prevY < 0 && y >= 0) S.pulse = Math.max(S.pulse, 0.6);
  S.prevY = y;
  S.pulse *= Math.exp(-dt * 2.2);

  // waves at camera
  const wt = U.uWTime.value, amp = U.uWAmp.value;
  S.camX = (S.spx - 0.5) * 0.5;
  S.h0 = waveHeight(S.camX, -1.2, wt, amp);
  const bob = S.reduced ? 0.15 : 1;
  const slope = waveSlopeX(S.camX, -1.2, wt, amp);

  S.aboveY = softMax(y, 0.55, 0.22) + S.h0 * bob - (S.spy - 0.5) * 0.12;
  S.belowY = softMin(y, -0.62, 0.22) + S.h0 * bob * 0.35 * ss((y + 3) / 3) - (S.spy - 0.5) * 0.12;
  S.line = lerp(-1.15, 1.15, sat((0.4 - y) / 0.8));
  S.mode = y > 0.78 ? 0 : (y < -0.78 ? 1 : 2);
  S.underAmt = sat(-y / 0.8);

  // camera orientation
  const deep = ss((-48 - y) / 10);
  const shallow = ss(-y / 2);
  let pitch = -4 * (1 - shallow) - 22 * deep;
  pitch += -(S.spy - 0.5) * 2.2;
  const yaw = -(S.spx - 0.5) * 3.2;
  const rollAmt = y > -0.8 ? 1 : 0.2;
  const roll = S.reduced ? 0 : (-slope * 0.22 * rollAmt + Math.sin(t * 0.37) * 0.25 * DEG * (y < -1 ? 1 : 0.3));
  const bobPitch = S.reduced || y < -1 ? 0 : waveSlopeX(S.camX + 0.3, -2.5, wt, amp) * 0.0 + Math.sin(t * 0.55) * 0.35;
  camera.position.x = S.camX;
  camera.position.z = 0;
  camera.rotation.set((pitch + bobPitch) * DEG, yaw * DEG, roll, 'YXZ');
  camera.position.y = S.mode === 1 ? S.belowY : S.aboveY;

  // water-column look by depth
  const d = Math.max(0, -y);
  const fc = depthColors(d);
  fogBelow.color.copy(fc);
  fogBelow.density = 0.03 + 0.02 * ss(d / 45);
  U.uFogDen.value = fogBelow.density;
  const upBoost = WB_UP;
  U.uWHor.value.copy(fc);
  U.uWUp.value.copy(fc).multiplyScalar(upBoost);
  U.uWDown.value.copy(fc).multiplyScalar(WB_DOWN);
  fogAbove.color.copy(fc); fogAbove.density = 0.0;
  oceanMat.uniforms.uSnell.value.setRGB(0.25, 0.55, 1.25).multiplyScalar(lerp(1.0, 0.25, ss(d / 30)));
  S._sunI = lerp(2.6, 0.45, ss(d / 55));
  S._hemiI = lerp(1.1, 0.3, ss(d / 55));
  S.envScale = lerp(1.0, 0.14, ss(d / 50));
  S._sunDeep = ss(d / 35);
  if ((S._envTick = (S._envTick || 0) + 1) % 6 === 0) scaleEnv();
  U.uCausticStrength.value = lerp(1.4, 0.5, ss(d / 58));
  shafts.material.uniforms.uI.value = (1 - ss((d - 4) / 38)) * ss(d / 1.2) + 0.12 * (1 - ss((d - 30) / 20));
  snow.material.uniforms.uOpacity.value = 0.45 + 0.35 * ss(d / 30);

  // pointer light (3m into the scene)
  tmpV.set((S.spx * 2 - 1), -(S.spy * 2 - 1), 0.5).unproject(camera).sub(camera.position).normalize();
  lights.pointer.position.copy(camera.position).addScaledVector(tmpV, 3.2);
  lights.pointer.intensity = y < -0.5 ? lerp(3, 8, ss(d / 40)) : 0;
  tmpV2.copy(camera.position).addScaledVector(tmpV, 14);
  oceanMat.uniforms.uPtr.value.set(tmpV2.x, 2.5, tmpV2.z);
  oceanMat.uniforms.uPtrOn.value = y > 0 ? 0.22 : 0;

  // manta glides across
  const mt = (t * 0.012) % 1;
  manta.position.set(lerp(-45, 45, mt), -28.5 + Math.sin(t * 0.13) * 1.2, -17 + Math.sin(t * 0.07) * 2);
  manta.rotation.set(0.18 + Math.sin(t * 0.2) * 0.05, Math.PI / 2 + Math.sin(t * 0.09) * 0.15, -0.22 + Math.sin(t * 0.3) * 0.08, 'YXZ');

  jellies.update(dt, t);
  if (underGroup.visible !== undefined) bubbles.update(dt, t, y);
  for (const [obj, fn] of actors) if (fn) { try { fn(dt, t); } catch (e) { console.error('[World] actor update', e); } }
}
const tmpCol = new THREE.Color();

// Image-based light dims with depth: scale envMapIntensity of every
// standard/physical material (base value is remembered per material).
// Opt out with material.userData.noEnvScale = true.
function scaleEnv() {
  const k = S.envScale ?? 1;
  scene.traverse((o) => {
    const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : null;
    if (!ms) return;
    for (const m of ms) {
      if (!m || !m.isMeshStandardMaterial || m.userData.noEnvScale) continue;
      if (m.userData.__envBase === undefined) m.userData.__envBase = m.envMapIntensity;
      m.envMapIntensity = m.userData.__envBase * k;
    }
  });
}

function submergeBurst() {
  S.pulse = 1;
  camera.position.y = S.belowY; camera.updateMatrixWorld();
  for (let i = 0; i < (S.lowPower ? 50 : 120); i++) {
    tmpV.set(rr(-1.0, 1.0), rr(-0.7, 0.3), -rr(0.35, 2.5)).applyMatrix4(camera.matrixWorld);
    bubbles.spawn(tmpV.x, Math.min(tmpV.y, -0.1), tmpV.z, Math.pow(rnd(), 2.2) * 0.04 + 0.004, rr(0.4, 1.4), rr(1.5, 4));
  }
}

/* ============================================================ loop */
function frame(now) {
  if (!S.running) return;
  S.raf = requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0.0001, (now - (S.last || now)) / 1000));
  S.last = now;
  update(dt || 0.016);
  composer.render(dt);
  if (S.adaptive) adapt(dt);
}

function adapt(dt) {
  S.frameAcc += dt; S.frameN++;
  if (S.frameAcc < 1.2) return;
  const ms = (S.frameAcc / S.frameN) * 1000;
  S.frameAcc = 0; S.frameN = 0;
  let ns = S.scale;
  if (ms > 24 && S.scale > 0.55) ns = Math.max(0.55, S.scale - 0.12);
  else if (ms < 14 && S.scale < 1) ns = Math.min(1, S.scale + 0.05);
  if (ns !== S.scale) { S.scale = ns; applySize(); }
}

function applySize() {
  const w = window.innerWidth, h = window.innerHeight;
  const pr = S.basePR * S.scale;
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h, false);
  composer.setPixelRatio(pr);
  composer.setSize(w, h);
  camera.aspect = w / h;
  camera.fov = w / h < 0.8 ? 62 : 46;  // portrait: wider vertical fov
  camera.updateProjectionMatrix();
  const scaleH = (h * pr) / (2 * Math.tan((camera.fov * DEG) / 2));
  snow.material.uniforms.uScale.value = scaleH;
  bubbles.mat.uniforms.uScale.value = scaleH;
}

function start() {
  if (S.running || S.paused || S.hidden || !S.inited || S.fallback) return;
  S.running = true; S.last = 0;
  S.raf = requestAnimationFrame(frame);
}
function stop() { S.running = false; cancelAnimationFrame(S.raf); }

/* ============================================================ API */
async function init(canvas, opts = {}) {
  if (S.inited) return;
  try {
    S.lowPower = !!opts.lowPower;
    S.adaptive = opts.adaptive !== false;
    S.reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (S.reduced) U.uWAmp.value = 0.4;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
    } catch (e) { throw new Error('WebGL unavailable: ' + e.message); }
    if (!renderer.getContext()) throw new Error('no GL context');
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 1);
    S.basePR = Math.min(window.devicePixelRatio || 1, S.lowPower ? 1 : 1.5);

    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x000000, 0.03);
    camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.05, 3000);
    camera.rotation.order = 'YXZ';
    scene.add(camera);
    underGroup = new THREE.Group();
    scene.add(underGroup);

    const photo = await loadPhoto(opts.photo || 'assets/bg-top.jpg');
    if (photo) { U.uPhoto.value = photo; U.uPhotoOn.value = 1; }

    buildEnvironment();
    buildLights();
    buildSky();
    buildOcean();
    buildFish();
    buildJellies();
    buildManta();
    buildSnow();
    buildShafts();
    buildBubbles();
    buildFloor();

    composer = new EffectComposer(renderer);
    oceanPass = new OceanPass();
    composer.addPass(oceanPass);
    if (!S.lowPower) {
      bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth / 2, window.innerHeight / 2), 0.55, 0.65, 0.62);
      composer.addPass(bloomPass);
    }
    outputPass = new OutputPass();
    composer.addPass(outputPass);
    applySize();

    window.addEventListener('resize', () => applySize());
    document.addEventListener('visibilitychange', () => {
      S.hidden = document.hidden;
      if (S.hidden) stop(); else start();
    });
    const mq = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mq && mq.addEventListener) mq.addEventListener('change', (e) => { S.reduced = e.matches; U.uWAmp.value = e.matches ? 0.4 : 1; });

    S.inited = true;
    // first frame (compiles all programs for both views)
    S.y = S.target; S.prevY = S.y;
    update(1 / 60);
    const m = S.mode;
    S.mode = 2; composer.render(1 / 60);  // warm both views
    S.mode = m; composer.render(1 / 60);
    S.hidden = document.hidden;
    start();
  } catch (e) {
    console.warn('[World] fallback:', e);
    S.fallback = true;
    document.documentElement.classList.add('world--fallback');
  }
}

function setDepth(y, immediate) {
  S.target = clamp(+y || 0, -60, 3);
  if (immediate) { S.y = S.target; S.vy = 0; S.prevY = S.y; }
}
function setPointer(nx, ny) { S.px = sat(nx); S.py = sat(ny); }

const _ray = new THREE.Raycaster();
const _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function burst(nx, ny) {
  if (!S.inited || S.fallback) return;
  const ndc = new THREE.Vector2(sat(nx) * 2 - 1, -(sat(ny) * 2 - 1));
  // in crossing, decide by which side of the waterline the point is
  let underPt = S.y < 0;
  if (S.mode === 2) underPt = ndc.y < S.line;
  if (!underPt) {
    camera.position.y = S.aboveY; camera.updateMatrixWorld();
    _ray.setFromCamera(ndc, camera);
    const hit = _ray.ray.intersectPlane(_plane, tmpV);
    if (hit && hit.distanceTo(camera.position) < 120) {
      const r = oceanMat.uniforms.uRip.value[S.ripIdx++ % 4];
      r.set(hit.x, hit.z, U.uTime.value, 1);
    }
  } else {
    camera.position.y = S.mode === 2 ? S.belowY : camera.position.y;
    camera.updateMatrixWorld();
    _ray.setFromCamera(ndc, camera);
    const p = _ray.ray.at(2.6, tmpV);
    const n = S.lowPower ? 18 : 40;
    for (let i = 0; i < n; i++) {
      bubbles.spawn(p.x + rr(-0.15, 0.15), Math.min(p.y + rr(-0.15, 0.15), -0.1), p.z + rr(-0.15, 0.15), rr(0.008, 0.045), rr(0.3, 1.0), rr(2, 5));
    }
  }
}

function add(obj, update) {
  if (!scene) { console.warn('[World] add() before init'); return; }
  scene.add(obj); actors.set(obj, update || null);
}
function remove(obj) { if (obj && obj.parent) obj.parent.remove(obj); actors.delete(obj); }
function setPlaceholderFloor(v) { if (floorMesh) floorMesh.visible = !!v; }
function pause() { S.paused = true; stop(); }
function resume() { S.paused = false; start(); }

export const World = {
  init, setDepth, setPointer, burst, add, remove, applyCaustics, setPlaceholderFloor, pause, resume,
  THREE,
  get scene() { return scene; },
  get camera() { return camera; },
  get renderer() { return renderer; },
  get lights() { return lights; },
  get uniforms() { return U; },
  get depth() { return S.y; },
  get mode() { return S.mode; },
  _state: S,
  waveHeight: (x, z) => waveHeight(x, z, U.uWTime.value, U.uWAmp.value),
};
if (typeof window !== 'undefined') window.World = World;
export default World;
