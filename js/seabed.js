/* ==========================================================================
   seabed.js — procedural 3D sea-floor vignette (Three.js r160)
   An octopus guarding a half-open treasure chest, a Mark V brass diving
   helmet, an oil lantern, an admiralty anchor + chain, a ship's wheel,
   an amphora and bottles — on rippled sand with rocks, coral, sponges,
   sea fans, sea grass, kelp, fish, a crab and marine snow.
   No external assets: all geometry + Canvas/Data textures are generated.

   export function createSeabed(opts) -> {
     object: THREE.Group, update(dt, t), dispose(),
     camera: { position: THREE.Vector3, target: THREE.Vector3 },
     lights: { spot, lantern, glow }, stats()
   }
   ========================================================================== */
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2, PI = Math.PI;
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/* ----------------------------------------------------------------------- RNG + noise */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function ih(x, y, z) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(z | 0, 0x2f6b3a95);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vn3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let fx = x - xi, fy = y - yi, fz = z - zi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  return lerp(
    lerp(lerp(ih(xi, yi, zi), ih(xi + 1, yi, zi), fx), lerp(ih(xi, yi + 1, zi), ih(xi + 1, yi + 1, zi), fx), fy),
    lerp(lerp(ih(xi, yi, zi + 1), ih(xi + 1, yi, zi + 1), fx), lerp(ih(xi, yi + 1, zi + 1), ih(xi + 1, yi + 1, zi + 1), fx), fy), fz);
}
function fbm3(x, y, z, o = 4) {
  let s = 0, a = 1, n = 0, f = 1;
  for (let i = 0; i < o; i++) { s += a * vn3(x * f + i * 17.31, y * f - i * 7.7, z * f); n += a; a *= 0.5; f *= 2.03; }
  return s / n;
}
// tileable 2D value noise (period p, integer)
function tn2(x, y, p, seed) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let fx = x - xi, fy = y - yi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const w = (v) => ((v % p) + p) % p;
  const x0 = w(xi), x1 = w(xi + 1), y0 = w(yi), y1 = w(yi + 1);
  return lerp(lerp(ih(x0, y0, seed), ih(x1, y0, seed), fx), lerp(ih(x0, y1, seed), ih(x1, y1, seed), fx), fy);
}
function tfbm(x, y, p, o = 4, seed = 0) {
  let s = 0, a = 1, n = 0, f = 1;
  for (let i = 0; i < o; i++) { s += a * tn2(x * f, y * f, p * f, seed + i * 31); n += a; a *= 0.5; f *= 2; }
  return s / n;
}

/* ----------------------------------------------------------------------- textures */
function finishTex(c, srgb, repeat = [1, 1]) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
function makeCanvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function pixelTex(size, fn, srgb = true, repeat) {
  const c = makeCanvas(size), ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size), d = img.data, o = [0, 0, 0, 255];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    o[3] = 255; fn(x / size, y / size, o, x, y);
    const i = (y * size + x) * 4; d[i] = o[0]; d[i + 1] = o[1]; d[i + 2] = o[2]; d[i + 3] = o[3];
  }
  ctx.putImageData(img, 0, 0);
  return finishTex(c, srgb, repeat);
}
function normalTexFromHeight(size, hfn, strength, repeat) {
  const H = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) H[y * size + x] = hfn(x / size, y / size, x, y);
  const at = (x, y) => H[((y + size) % size) * size + ((x + size) % size)];
  return pixelTex(size, (u, v, o, x, y) => {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
    const dy = (at(x, y - 1) - at(x, y + 1)) * strength;
    const l = Math.hypot(dx, dy, 1);
    o[0] = (-dx / l * 0.5 + 0.5) * 255; o[1] = (-dy / l * 0.5 + 0.5) * 255; o[2] = (1 / l * 0.5 + 0.5) * 255;
  }, false, repeat);
}

function buildTextures() {
  const T = {};
  // ---- sand
  T.sandC = pixelTex(512, (u, v, o, x, y) => {
    const n = tfbm(u * 6, v * 6, 6, 4, 1), n2 = tfbm(u * 24, v * 24, 24, 2, 5), g = ih(x, y, 99);
    let k = 0.8 + 0.55 * (n - 0.5) + 0.3 * (n2 - 0.5);
    if (g > 0.985) k += 0.35; else if (g < 0.02) k -= 0.35;
    o[0] = 176 * k; o[1] = 163 * k; o[2] = 136 * k;
  });
  T.sandN = normalTexFromHeight(512, (u, v, x, y) => {
    const w = tfbm(u * 3, v * 3, 3, 3, 7);
    const ph = TAU * (v * 10 + 1.3 * w + 0.25 * tfbm(u * 8, v * 8, 8, 2, 8));
    const r = Math.pow(0.5 + 0.5 * Math.sin(ph), 1.7);
    return r * 1.0 + 0.35 * tfbm(u * 48, v * 48, 48, 2, 9) + 0.15 * ih(x, y, 3);
  }, 7.0);
  // ---- brass with verdigris
  T.brassC = pixelTex(256, (u, v, o) => {
    const n = tfbm(u * 4, v * 4, 4, 5, 11), n2 = tfbm(u * 12, v * 12, 12, 3, 12);
    const pat = smooth(0.54, 0.66, n + 0.18 * (n2 - 0.5)), grime = smooth(0.5, 0.75, n2) * 0.55;
    const k = 0.8 + 0.35 * (n2 - 0.5);
    let r = lerp(0.72 * k, 0.2, pat), g = lerp(0.5 * k, 0.4, pat), b = lerp(0.22 * k, 0.33, pat);
    r *= 1 - grime * 0.6; g *= 1 - grime * 0.55; b *= 1 - grime * 0.5;
    o[0] = r * 255; o[1] = g * 255; o[2] = b * 255;
  }, true, [2, 2]);
  T.brassRM = pixelTex(256, (u, v, o) => {
    const n = tfbm(u * 4, v * 4, 4, 5, 11), n2 = tfbm(u * 12, v * 12, 12, 3, 12);
    const pat = smooth(0.54, 0.66, n + 0.18 * (n2 - 0.5));
    o[0] = (pat * 0.6 + n2 * 0.4) * 255; o[1] = (lerp(0.3, 0.85, pat) + 0.1 * n2) * 255; o[2] = lerp(0.95, 0.12, pat) * 255;
  }, false, [2, 2]);
  // ---- rusty iron
  T.rustC = pixelTex(256, (u, v, o, x, y) => {
    const n = tfbm(u * 5, v * 5, 5, 5, 21), n2 = tfbm(u * 16, v * 16, 16, 3, 22), al = tfbm(u * 3, v * 3, 3, 3, 23);
    const t = smooth(0.38, 0.62, n);
    let r = lerp(0.2, lerp(0.3, 0.58, n2), t), g = lerp(0.18, lerp(0.14, 0.28, n2), t), b = lerp(0.16, lerp(0.07, 0.11, n2), t);
    const am = smooth(0.56, 0.72, al) * 0.65;
    r = lerp(r, 0.22, am); g = lerp(g, 0.3, am); b = lerp(b, 0.16, am);
    if (ih(x, y, 5) > 0.992) { r *= 0.4; g *= 0.4; b *= 0.4; }
    o[0] = r * 255; o[1] = g * 255; o[2] = b * 255;
  }, true, [2, 2]);
  T.rustRM = pixelTex(256, (u, v, o, x, y) => {
    const n = tfbm(u * 5, v * 5, 5, 5, 21), n2 = tfbm(u * 16, v * 16, 16, 3, 22);
    o[0] = (n2 * 0.7 + n * 0.3 - (ih(x, y, 5) > 0.992 ? 0.3 : 0)) * 255; o[1] = (0.78 + 0.2 * n2) * 255; o[2] = lerp(0.55, 0.08, smooth(0.38, 0.62, n)) * 255;
  }, false, [2, 2]);
  // ---- waterlogged wood
  T.woodC = pixelTex(256, (u, v, o) => {
    const w = tfbm(u * 4, v * 4, 4, 4, 31);
    const grain = 0.5 + 0.5 * Math.sin(TAU * (v * 18 + 2.2 * w));
    const fine = tfbm(u * 32, v * 4, 4, 2, 32);
    const al = smooth(0.55, 0.72, tfbm(u * 3, v * 3, 3, 3, 33)) * 0.7;
    const k = 0.65 + 0.35 * grain * 0.7 + 0.25 * (fine - 0.5);
    o[0] = lerp(0.32 * k, 0.2, al) * 255; o[1] = lerp(0.21 * k, 0.26, al) * 255; o[2] = lerp(0.12 * k, 0.14, al) * 255;
  }, true, [1, 1]);
  T.woodRM = pixelTex(256, (u, v, o) => {
    const w = tfbm(u * 4, v * 4, 4, 4, 31);
    const grain = 0.5 + 0.5 * Math.sin(TAU * (v * 18 + 2.2 * w));
    o[0] = (grain * 0.7 + tfbm(u * 32, v * 4, 4, 2, 32) * 0.3) * 255; o[1] = 0.82 * 255; o[2] = 0;
  }, false, [1, 1]);
  // ---- terracotta
  T.terraC = pixelTex(256, (u, v, o, x, y) => {
    const n = tfbm(u * 6, v * 6, 6, 4, 41), enc = smooth(0.6, 0.7, tfbm(u * 10, v * 10, 10, 3, 42));
    const k = 0.8 + 0.3 * (n - 0.5);
    o[0] = lerp(0.62 * k, 0.72, enc) * 255; o[1] = lerp(0.32 * k, 0.68, enc) * 255; o[2] = lerp(0.2 * k, 0.6, enc) * 255;
  }, true, [2, 1]);
  // ---- octopus skin papillae (bump)
  {
    const S = 256, c = makeCanvas(S), ctx = c.getContext('2d'), R = rng(77);
    ctx.fillStyle = '#7a7a7a'; ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 520; i++) {
      const x = R() * S, y = R() * S, r = 1.5 + Math.pow(R(), 2.5) * 9, a = 0.35 + R() * 0.5;
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
        const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g; ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
    // wrinkle lines
    ctx.globalAlpha = 0.18; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.2;
    for (let i = 0; i < 60; i++) { ctx.beginPath(); let x = R() * S, y = R() * S; ctx.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (R() - 0.5) * 30; y += (R() - 0.5) * 30; ctx.lineTo(x, y); } ctx.stroke(); }
    T.skinB = finishTex(c, false, [1, 1]);
  }
  // ---- octopus eye (planar, iris facing +z)
  {
    const S = 256, c = makeCanvas(S), ctx = c.getContext('2d'), R = rng(5);
    const cx = S / 2, cy = S / 2;
    ctx.fillStyle = '#3a2410'; ctx.fillRect(0, 0, S, S);
    let g = ctx.createRadialGradient(cx, cy, 10, cx, cy, S * 0.46);
    g.addColorStop(0, '#f6d27a'); g.addColorStop(0.55, '#d9a440'); g.addColorStop(0.85, '#8a5a1c'); g.addColorStop(1, '#3a2410');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, S * 0.46, 0, TAU); ctx.fill();
    for (let i = 0; i < 160; i++) {
      const a = R() * TAU, r0 = S * (0.1 + R() * 0.1), r1 = S * (0.3 + R() * 0.15);
      ctx.strokeStyle = R() < 0.5 ? 'rgba(90,50,10,0.35)' : 'rgba(255,230,160,0.25)'; ctx.lineWidth = 1 + R() * 1.5;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0 * 0.8); ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1 * 0.8); ctx.stroke();
    }
    // horizontal slit pupil (rounded rectangle, slightly dumbbell)
    ctx.fillStyle = '#050302';
    const pw = S * 0.62, ph = S * 0.13;
    ctx.beginPath(); ctx.ellipse(cx, cy, pw / 2, ph / 2, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx - pw * 0.3, cy, ph * 0.62, ph * 0.62, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + pw * 0.3, cy, ph * 0.62, ph * 0.62, 0, 0, TAU); ctx.fill();
    g = ctx.createRadialGradient(cx, cy, S * 0.4, cx, cy, S * 0.5);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(20,8,0,0.9)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
    T.eye = finishTex(c, true); T.eye.wrapS = T.eye.wrapT = THREE.ClampToEdgeWrapping;
  }
  // ---- sea fan textures
  const fan = (cA, cB, seed) => {
    const S = 512, c = makeCanvas(S), ctx = c.getContext('2d'), R = rng(seed), pts = [];
    ctx.lineCap = 'round';
    const br = (x, y, a, len, w, d) => {
      const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
      ctx.strokeStyle = d > 4 ? cA : cB; ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(x, y);
      ctx.quadraticCurveTo((x + x2) / 2 + (R() - 0.5) * len * 0.35, (y + y2) / 2, x2, y2); ctx.stroke();
      pts.push([x2, y2]);
      if (d > 0) for (let k = 0; k < 2; k++) br(x2, y2, a + (k ? 1 : -1) * (0.22 + R() * 0.38) + (R() - 0.5) * 0.15, len * (0.74 + R() * 0.12), Math.max(1.2, w * 0.68), d - 1);
    };
    br(256, 508, -PI / 2, 100, 10, 7);
    ctx.lineWidth = 1.3; ctx.strokeStyle = cB;
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
      const dx = pts[i][0] - pts[j][0], dy = pts[i][1] - pts[j][1];
      if (dx * dx + dy * dy < 30 * 30 && R() < 0.5) { ctx.beginPath(); ctx.moveTo(pts[i][0], pts[i][1]); ctx.lineTo(pts[j][0], pts[j][1]); ctx.stroke(); }
    }
    const t = finishTex(c, true); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
  };
  T.fanA = fan('#7d2a63', '#b8418a', 3);
  T.fanB = fan('#8a3a22', '#d0643a', 9);
  // ---- underwater environment (equirect): bright Snell's window above, dark abyss below
  {
    const c = makeCanvas(256, 128), ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, '#9fd6ff'); g.addColorStop(0.12, '#3d86d8'); g.addColorStop(0.35, '#0d3a86');
    g.addColorStop(0.5, '#06205a'); g.addColorStop(0.65, '#030d2a'); g.addColorStop(1, '#010309');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 128);
    const t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
    T.env = t;
  }
  // ---- soft particle sprite
  {
    const c = makeCanvas(64), ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
    T.dot = finishTex(c, true); T.dot.wrapS = T.dot.wrapT = THREE.ClampToEdgeWrapping;
  }
  return T;
}

/* ----------------------------------------------------------------------- GLSL chunks */
const GLSL_NOISE = /* glsl */`
vec3 sb_m289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 sb_m289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 sb_perm(vec4 x){return sb_m289(((x*34.0)+1.0)*x);}
float sb_snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0); const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.0-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
  i=sb_m289(i);
  vec4 p=sb_perm(sb_perm(sb_perm(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  vec3 ns=0.142857142857*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z); vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0; vec4 s1=floor(b1)*2.0+1.0; vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
  vec4 nr=1.79284291400159-0.85373472095314*vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3));
  p0*=nr.x; p1*=nr.y; p2*=nr.z; p3*=nr.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0); m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}
float sb_caustic(vec2 p, float time){
  vec2 q = mod(p*0.62, 6.2831853) - 250.0;
  vec2 i = q; float c = 1.0; float inten = 0.005;
  for (int n = 0; n < 4; n++) {
    float t = time * 0.33 * (1.0 - (3.5 / float(n+1)));
    i = q + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));
    c += 1.0/length(vec2(q.x / (sin(i.x+t)/inten), q.y / (cos(i.y+t)/inten)));
  }
  c /= 4.0; c = 1.17 - pow(c, 1.4);
  return clamp(pow(abs(c), 8.0), 0.0, 2.5);
}
`;

/* Decorates an env material (sand / rocks / coral) with world-space moss tint + caustics. */
function decorateEnv(mat, U, { top = 0, caustic = 1, edgeFade = false, instanced = false } = {}) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime; sh.uniforms.uCaustic = U.uCaustic;
    sh.vertexShader = 'varying vec3 vSbWN; varying vec3 vSbWP; varying vec3 vSbL;\n' + sh.vertexShader.replace('#include <fog_vertex>', `#include <fog_vertex>
      vec4 sbP = vec4(transformed, 1.0);
      vec3 sbN = objectNormal;
      #ifdef USE_INSTANCING
        sbP = instanceMatrix * sbP; sbN = mat3(instanceMatrix) * sbN;
      #endif
      vSbWP = (modelMatrix * sbP).xyz; vSbWN = normalize(mat3(modelMatrix) * sbN); vSbL = position;`);
    sh.fragmentShader = 'uniform float uTime; uniform float uCaustic; varying vec3 vSbWN; varying vec3 vSbWP; varying vec3 vSbL;\n' + GLSL_NOISE +
      sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      ${top > 0 ? `{
        float up = smoothstep(0.3, 0.85, normalize(vSbWN).y);
        float nn = sb_snoise(vSbWP * 1.6) * 0.5 + 0.5;
        float cover = smoothstep(0.35, 0.65, sb_snoise(vSbWP * 0.7 + 3.0) * 0.5 + 0.5 + 0.15);
        vec3 moss = mix(vec3(0.07, 0.1, 0.04), vec3(0.26, 0.09, 0.17), smoothstep(0.45, 0.7, nn));
        diffuseColor.rgb = mix(diffuseColor.rgb, moss, up * cover * ${top.toFixed(2)});
        diffuseColor.rgb *= 0.75 + 0.5 * smoothstep(-0.3, 0.6, sb_snoise(vSbWP * 3.1));
        diffuseColor.rgb *= 0.85 + 0.3 * (sb_snoise(vSbWP * 7.0) * 0.5 + 0.5);
      }` : ''}
      ${edgeFade ? `{
        float er = max(length(vec2(vSbL.x / 30.0, vSbL.z / 20.0)), max(abs(vSbL.x) / 30.0, abs(vSbL.z) / 20.0) * 0.96);
        float ef = smoothstep(1.0, 0.62, er);
        diffuseColor.a *= ef; diffuseColor.rgb *= mix(0.25, 1.0, ef);
        diffuseColor.rgb *= 0.8 + 0.35 * (sb_snoise(vec3(vSbWP.xz * 0.12, 1.0)) * 0.5 + 0.5);
      }` : ''}`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      {
        float cu = smoothstep(0.1, 0.9, normalize(vSbWN).y);
        float ca = sb_caustic(vSbWP.xz + vSbWP.y * 0.25, uTime);
        totalEmissiveRadiance += diffuseColor.rgb * vec3(0.45, 0.8, 1.0) * ca * cu * uCaustic * ${caustic.toFixed(2)};
      }`);
  };
  mat.customProgramCacheKey = () => `sbenv-${top}-${caustic}-${edgeFade}-${instanced}`;
  return mat;
}

/* Swaying vegetation material (vertex-shader sway driven by aSway 0..1). */
function swayMaterial(params, U, amp, freq, glow = 0) {
  const mat = new THREE.MeshStandardMaterial(params);
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime;
    sh.vertexShader = 'attribute float aSway; varying float vSway; uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      {
        vSway = aSway;
        vec4 swp = modelMatrix * vec4(position, 1.0);
        float ph = swp.x * 0.37 + swp.z * 0.29;
        float hh = aSway * aSway;
        transformed.x += (sin(uTime * ${freq.toFixed(3)} + ph) + 0.35 * sin(uTime * ${(freq * 2.3).toFixed(3)} + ph * 1.7)) * hh * ${amp.toFixed(3)};
        transformed.z += cos(uTime * ${(freq * 0.8).toFixed(3)} + ph * 1.3) * hh * ${(amp * 0.6).toFixed(3)};
      }`);
    sh.fragmentShader = 'varying float vSway;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      ${glow > 0 ? `totalEmissiveRadiance += diffuseColor.rgb * pow(vSway, 3.0) * ${glow.toFixed(2)};` : ''}`);
  };
  mat.customProgramCacheKey = () => `sbsway-${amp}-${freq}-${glow}`;
  return mat;
}

/* ----------------------------------------------------------------------- geometry helpers */
const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _sv = new THREE.Vector3(), _pv = new THREE.Vector3();
function M(p = [0, 0, 0], r = [0, 0, 0], s = 1) {
  _e.set(r[0], r[1], r[2]); _q.setFromEuler(_e);
  if (typeof s === 'number') _sv.set(s, s, s); else _sv.set(s[0], s[1], s[2]);
  return new THREE.Matrix4().compose(_pv.set(p[0], p[1], p[2]), _q, _sv);
}
/* matrix whose local +Z points along dir (x stays horizontal) */
function aimM(pos, dir, s = 1) {
  const z = dir.clone().normalize();
  const x = new THREE.Vector3().crossVectors(V3(0, 1, 0), z);
  if (x.lengthSq() < 1e-6) x.set(1, 0, 0);
  x.normalize();
  const y = new THREE.Vector3().crossVectors(z, x);
  const m = new THREE.Matrix4().makeBasis(x, y, z);
  if (typeof s === 'number') m.scale(V3(s, s, s)); else m.scale(V3(s[0], s[1], s[2]));
  m.setPosition(pos);
  return m;
}
/* matrix whose local +Y points along dir */
function upM(pos, dir, s = 1) {
  const y = dir.clone().normalize();
  const ref = Math.abs(y.y) > 0.9 ? V3(1, 0, 0) : V3(0, 1, 0);
  const x = new THREE.Vector3().crossVectors(y, ref).normalize();
  const z = new THREE.Vector3().crossVectors(x, y);
  const m = new THREE.Matrix4().makeBasis(x, y, z);
  if (typeof s === 'number') m.scale(V3(s, s, s)); else m.scale(V3(s[0], s[1], s[2]));
  m.setPosition(pos);
  return m;
}
function prep(geo) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(n)) g.deleteAttribute(n);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  geo.dispose();
  return g;
}
class Bucket {
  constructor() { this.g = new Map(); }
  add(key, geo, m) {
    const g = prep(geo); if (m) g.applyMatrix4(m);
    if (!this.g.has(key)) this.g.set(key, []);
    this.g.get(key).push(g); return this;
  }
  build(mats, parent, cast = true, receive = true) {
    const out = {};
    for (const [k, list] of this.g) {
      const geo = mergeGeometries(list, false); list.forEach((x) => x.dispose());
      const mesh = new THREE.Mesh(geo, mats[k]); mesh.name = 'sb-' + k;
      mesh.castShadow = cast; mesh.receiveShadow = receive; parent.add(mesh); out[k] = mesh;
    }
    return out;
  }
}
const lathe = (pts, seg = 24) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
function displaceRock(geo, seed, rough = 0.35) {
  geo.deleteAttribute('normal'); geo.deleteAttribute('uv');
  const g = mergeVertices(geo);
  const p = g.attributes.position, v = V3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = fbm3(v.x * 1.3 + seed, v.y * 1.3, v.z * 1.3, 4), n2 = fbm3(v.x * 5 + seed, v.y * 5, v.z * 5, 2);
    v.multiplyScalar(1 + rough * (n - 0.5) * 2.2 + 0.09 * (n2 - 0.5));
    if (v.y < -0.25) v.y = -0.25 + (v.y + 0.25) * 0.35;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/* ======================================================================= MAIN */
export function createSeabed(opts = {}) {
  const S = opts.heroScale ?? 2.4;          // hero cluster scale (chest ~2.2 m wide)
  const R = rng(opts.seed ?? 1337);
  const root = new THREE.Group(); root.name = 'seabed';
  const hero = new THREE.Group(); hero.name = 'seabed-hero'; hero.scale.setScalar(S); root.add(hero);
  const U = { uTime: { value: 0 }, uCaustic: { value: opts.caustics ?? 0.55 } };
  const T = buildTextures();
  const disposables = [];
  const updaters = [];

  /* ---------------- materials */
  const std = (p) => new THREE.MeshStandardMaterial({ envMap: T.env, ...p });
  const mats = {
    wood: std({ map: T.woodC, bumpMap: T.woodRM, bumpScale: 3, roughnessMap: T.woodRM, roughness: 1, metalness: 0, envMapIntensity: 0.35 }),
    woodDark: std({ color: 0x1a120b, roughness: 0.95, envMapIntensity: 0.2 }),
    iron: std({ map: T.rustC, bumpMap: T.rustRM, bumpScale: 4, roughnessMap: T.rustRM, metalnessMap: T.rustRM, roughness: 1, metalness: 1, envMapIntensity: 0.6 }),
    brass: std({ map: T.brassC, roughnessMap: T.brassRM, metalnessMap: T.brassRM, bumpMap: T.brassRM, bumpScale: 2, roughness: 1, metalness: 1, envMapIntensity: 1.4 }),
    gold: std({ color: 0xffc457, metalness: 1, roughness: 0.25, emissive: 0xff8a1a, emissiveIntensity: 0.45, envMapIntensity: 1.6 }),
    goldHeap: std({ color: 0xffbf4a, metalness: 1, roughness: 0.35, emissive: 0xffa030, emissiveIntensity: 0.9, envMapIntensity: 1.2, bumpMap: T.skinB, bumpScale: 4 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x0a1c26, roughness: 0.04, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, envMap: T.env, envMapIntensity: 2.2 }),
    dark: std({ color: 0x040404, roughness: 0.9, envMapIntensity: 0 }),
    barnacle: std({ color: 0xa8a294, roughness: 0.95, bumpMap: T.rustRM, bumpScale: 3, envMapIntensity: 0.3 }),
    terra: std({ map: T.terraC, roughness: 0.92, bumpMap: T.rustRM, bumpScale: 2, envMapIntensity: 0.3 }),
    lanternGlass: new THREE.MeshPhysicalMaterial({ color: 0xffe2b0, roughness: 0.12, transparent: true, opacity: 0.32, emissive: 0xff9a40, emissiveIntensity: 0.55, envMap: T.env, envMapIntensity: 1.5, side: THREE.DoubleSide, depthWrite: false }),
    flame: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.0, 1.6, 0.55), toneMapped: false }),
    bottleG: new THREE.MeshPhysicalMaterial({ color: 0x2f6a45, roughness: 0.18, transparent: true, opacity: 0.72, clearcoat: 1, envMap: T.env, envMapIntensity: 1.6 }),
    bottleB: new THREE.MeshPhysicalMaterial({ color: 0x5a3214, roughness: 0.22, transparent: true, opacity: 0.78, clearcoat: 1, envMap: T.env, envMapIntensity: 1.6 }),
    gemR: new THREE.MeshPhysicalMaterial({ color: 0xff2040, roughness: 0.05, metalness: 0.1, clearcoat: 1, emissive: 0x900018, emissiveIntensity: 0.9, envMap: T.env }),
    gemG: new THREE.MeshPhysicalMaterial({ color: 0x20ff90, roughness: 0.05, metalness: 0.1, clearcoat: 1, emissive: 0x007a3a, emissiveIntensity: 0.9, envMap: T.env }),
    pearl: new THREE.MeshPhysicalMaterial({ color: 0xf4efe6, roughness: 0.2, clearcoat: 1, sheen: 1, sheenColor: 0xbfd8ff, envMap: T.env, envMapIntensity: 1.5 }),
  };

  /* ===================================================================== SAND */
  const mounds = [ // world meters
    { x: -1.58 * S, z: 0.5 * S, r: 1.1, h: 0.13 }, { x: 1.2 * S, z: 0.72 * S, r: 0.55, h: 0.05 },
    { x: 2.15 * S, z: -1.0 * S, r: 1.4, h: 0.08 }, { x: -2.3 * S, z: -1.0 * S, r: 1.0, h: 0.1 },
    { x: -0.98 * S, z: -1.15 * S, r: 0.8, h: 0.08 }, { x: 0, z: 0.05, r: 1.4, h: 0.04 },
  ];
  const aoSpots = [
    { x: 0, z: 0, r: 1.55, a: 0.55 }, { x: -1.58 * S, z: 0.5 * S, r: 0.85, a: 0.5 }, { x: 1.2 * S, z: 0.72 * S, r: 0.35, a: 0.45 },
    { x: 2.15 * S, z: -1.0 * S, r: 0.9, a: 0.3 }, { x: -2.3 * S, z: -1.0 * S, r: 0.8, a: 0.35 }, { x: -0.98 * S, z: -1.15 * S, r: 0.7, a: 0.35 },
  ];
  function sandHeight(x, z) {
    const r = Math.hypot(x, z * 1.1);
    const calm = smooth(3.4, 9.5, r);
    let h = 0;
    h += (fbm3(x * 0.07, 0.5, z * 0.07, 3) - 0.5) * 2.0 * calm;
    h += Math.sin(x * 0.33 + z * 0.12 + fbm3(x * 0.1, 1.5, z * 0.1, 2) * 3) * 0.12 * calm;
    h += (fbm3(x * 0.55, 2.5, z * 0.55, 2) - 0.5) * 0.1 * smooth(2.8, 5, r);
    for (const m of mounds) h += m.h * Math.exp(-((x - m.x) ** 2 + (z - m.z) ** 2) / (m.r * m.r));
    h += smooth(-7, -19, z) * 3.2 * (0.6 + 0.8 * fbm3(x * 0.08, 7, 0, 2));
    const ex = Math.max(0, Math.abs(x) / 30 - 0.72) / 0.28, ez = Math.max(0, z / 20 - 0.6) / 0.4;
    h -= (ex * ex + ez * ez) * 1.5;
    return h;
  }
  {
    const W = 60, D = 40;
    const g = new THREE.PlaneGeometry(W, D, 160, 108); g.rotateX(-PI / 2);
    const p = g.attributes.position, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      p.setY(i, sandHeight(x, z));
      let k = 0.78 + 0.45 * (fbm3(x * 0.18, 3, z * 0.18, 3) - 0.5);
      for (const a of aoSpots) k *= 1 - a.a * Math.exp(-((x - a.x) ** 2 + (z - a.z) ** 2) / (a.r * a.r));
      col[i * 3] = k; col[i * 3 + 1] = k; col[i * 3 + 2] = k * 1.02;
      // store for rocks AO later
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    T.sandC.repeat.set(W / 3.2, D / 3.2); T.sandN.repeat.set(W / 3.2, D / 3.2);
    const m = decorateEnv(std({ map: T.sandC, normalMap: T.sandN, normalScale: new THREE.Vector2(1.1, 1.1), roughness: 0.96, vertexColors: true, transparent: true, envMapIntensity: 0.25 }), U, { caustic: 1, edgeFade: true });
    const sand = new THREE.Mesh(g, m); sand.name = 'sb-sand'; sand.receiveShadow = true; sand.renderOrder = -1;
    root.add(sand);
    mats.sand = m;
    var sandColAttr = g.attributes.color, sandGeo = g; // eslint-disable-line no-var
  }

  /* ===================================================================== ROCKS (instanced) */
  {
    const rockMat = decorateEnv(std({ vertexColors: true, roughness: 0.93, envMapIntensity: 0.25 }), U, { top: 0.85, caustic: 0.8, instanced: true });
    mats.rock = rockMat;
    const variants = [0, 1].map((k) => {
      const g = displaceRock(new THREE.IcosahedronGeometry(1, 4), k * 11.3 + 2, 0.33 + k * 0.08);
      const p = g.attributes.position, c = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const n = fbm3(p.getX(i) * 3 + k, p.getY(i) * 3, p.getZ(i) * 3, 3);
        const s = 0.12 + 0.22 * n + (ih(i, k, 9) > 0.97 ? 0.1 : 0);
        c[i * 3] = s * 0.92; c[i * 3 + 1] = s * 0.95; c[i * 3 + 2] = s * 1.05;
      }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      return g;
    });
    const place = [];
    // framing boulders (back, sides) + scattered stones (avoid hero zone)
    const big = [[-10.5, -9, 2.0], [-7.5, -11.5, 1.6], [9.6, -8.5, 1.9], [12.5, -11.5, 2.4], [5.5, -12.5, 1.4], [-13.5, -6.5, 1.6], [-3.6, -10.8, 1.1], [2.4, -11.0, 1.0], [-16, -13, 3.0], [17, -14, 3.2]];
    for (const [x, z, s] of big) place.push([x, z, s]);
    let tries = 0;
    while (place.length < 46 && tries++ < 600) {
      const x = (R() - 0.5) * 34, z = (R() - 0.5) * 22 - 2;
      const r = Math.hypot(x, z);
      if (r < 4.2 || Math.abs(x) < 3 && z > -3) continue;
      place.push([x, z, 0.1 + Math.pow(R(), 2.6) * (Math.abs(x) > 6 ? 0.9 : 0.55)]);
    }
    const dummy = new THREE.Object3D();
    variants.forEach((g, k) => {
      const mine = place.filter((_, i) => i % 2 === k);
      const im = new THREE.InstancedMesh(g, rockMat, mine.length);
      mine.forEach(([x, z, s], i) => {
        dummy.position.set(x, sandHeight(x, z) + s * 0.12 - 0.02, z);
        dummy.rotation.set((R() - 0.5) * 0.4, R() * TAU, (R() - 0.5) * 0.4);
        dummy.scale.set(s * (0.9 + R() * 0.6), s * (0.55 + R() * 0.4), s * (0.9 + R() * 0.5));
        dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix);
        // ambient-occlusion skirt on the sand
        aoSpots.push({ x, z, r: s * 1.5, a: 0.45 });
      });
      im.castShadow = im.receiveShadow = true; im.name = 'sb-rocks' + k;
      root.add(im);
    });
    // re-bake sand AO with rock skirts
    const p = sandGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      let k = 1;
      for (let j = 6; j < aoSpots.length; j++) { const a = aoSpots[j]; const d2 = (x - a.x) ** 2 + (z - a.z) ** 2; if (d2 < a.r * a.r * 4) k *= 1 - a.a * Math.exp(-d2 / (a.r * a.r)); }
      sandColAttr.setXYZ(i, sandColAttr.getX(i) * k, sandColAttr.getY(i) * k, sandColAttr.getZ(i) * k);
    }
  }

  /* ===================================================================== CORAL, SPONGES, FANS */
  const env = new Bucket();
  {
    // brain coral heads
    const brain = (x, z, s, seed) => {
      const g = new THREE.SphereGeometry(1, 56, 34);
      const p = g.attributes.position, c = new Float32Array(p.count * 3), v = V3();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        const w = fbm3(v.x * 2.2 + seed, v.y * 2.2, v.z * 2.2, 3);
        const ridge = Math.pow(Math.abs(Math.sin(w * 34)), 0.6);
        const r = 1 + 0.045 * ridge + 0.08 * (fbm3(v.x + seed, v.y, v.z, 2) - 0.5);
        v.multiplyScalar(r);
        if (v.y < -0.15) v.y = -0.15 + (v.y + 0.15) * 0.25;
        p.setXYZ(i, v.x, v.y, v.z);
        const k = lerp(0.28, 0.75, ridge);
        c[i * 3] = k * 0.78; c[i * 3 + 1] = k * 0.72; c[i * 3 + 2] = k * 0.5;
      }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mats.coral);
      m.position.set(x, sandHeight(x, z) + 0.05 * s, z); m.scale.set(s, s * 0.62, s * 0.9); m.rotation.y = seed;
      m.castShadow = m.receiveShadow = true; m.name = 'sb-braincoral';
      root.add(m);
    };
    mats.coral = decorateEnv(std({ vertexColors: true, roughness: 0.85, envMapIntensity: 0.3 }), U, { top: 0, caustic: 1 });
    brain(5.6, -3.6, 0.85, 1.3); brain(-6.2, -2.2, 0.65, 4.1); brain(3.4, -7.6, 0.75, 7.7);

    // tube sponges
    const sponge = (key, x, z, n, hmax, seed) => {
      const r = rng(seed);
      const y0 = sandHeight(x, z);
      for (let i = 0; i < n; i++) {
        const h = hmax * (0.45 + r() * 0.55), rad = 0.07 + r() * 0.06;
        const prof = [[rad * 0.9, -0.1], [rad, 0.1 * h], [rad * 1.08, 0.5 * h], [rad * 1.2, 0.92 * h], [rad * 1.32, h], [rad * 1.22, h * 1.01], [rad * 1.02, h * 0.97], [rad * 0.85, h * 0.5], [rad * 0.6, h * 0.1]];
        const g = lathe(prof, 18);
        const p = g.attributes.position, v = V3();
        for (let k = 0; k < p.count; k++) { v.fromBufferAttribute(p, k); const f = 1 + 0.12 * (fbm3(v.x * 18 + seed, v.y * 9, v.z * 18, 2) - 0.5); p.setXYZ(k, v.x * f, v.y, v.z * f); }
        g.computeVertexNormals();
        const a = r() * TAU, d = r() * 0.25;
        env.add(key, g, M([x + Math.cos(a) * d, y0, z + Math.sin(a) * d], [(r() - 0.5) * 0.35, r() * TAU, (r() - 0.5) * 0.35]));
      }
    };
    mats.spongeA = decorateEnv(std({ color: 0xd8902a, roughness: 0.9, bumpMap: T.skinB, bumpScale: 3, envMapIntensity: 0.3, side: THREE.DoubleSide, emissive: 0x3a1a00, emissiveIntensity: 0.3 }), U, { caustic: 0.6 });
    mats.spongeB = decorateEnv(std({ color: 0x6a3a8a, roughness: 0.9, bumpMap: T.skinB, bumpScale: 3, envMapIntensity: 0.3, side: THREE.DoubleSide }), U, { caustic: 0.6 });
    sponge('spongeA', 4.1, -4.6, 6, 1.2, 3); sponge('spongeB', -4.6, -5.4, 5, 1.4, 8); sponge('spongeA', -7.6, -1.0, 4, 0.7, 13); sponge('spongeB', 6.8, -2.0, 3, 0.8, 21);
  }
  // sea fans (alpha-tested planes, gentle sway)
  {
    const fanGeo = (w, h) => {
      const g = new THREE.PlaneGeometry(w, h, 8, 12); g.translate(0, h / 2, 0);
      const p = g.attributes.position, uv = g.attributes.uv, sw = new Float32Array(p.count);
      for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setZ(i, x * x * 0.18); sw[i] = uv.getY(i); }
      g.setAttribute('aSway', new THREE.BufferAttribute(sw, 1)); g.computeVertexNormals();
      return g;
    };
    const mA = swayMaterial({ map: T.fanA, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8, envMap: T.env, envMapIntensity: 0.3 }, U, 0.08, 0.9);
    const mB = swayMaterial({ map: T.fanB, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8, envMap: T.env, envMapIntensity: 0.3 }, U, 0.08, 0.8);
    mats.fanA = mA; mats.fanB = mB;
    for (const [x, z, h, ry, m] of [[-2.9, -5.8, 2.3, 0.25, mA], [1.7, -6.6, 1.9, -0.3, mB], [6.8, -6.0, 2.6, -0.5, mA], [-7.4, -6.4, 2.0, 0.6, mB], [-1.2, -9.5, 2.8, 0.1, mB]]) {
      const f = new THREE.Mesh(fanGeo(h * 0.9, h), m);
      f.position.set(x, sandHeight(x, z) - 0.05, z); f.rotation.y = ry; f.name = 'sb-seafan';
      f.castShadow = false; f.receiveShadow = true; root.add(f);
    }
  }

  /* ===================================================================== SEA GRASS + KELP + ANEMONES */
  class Ribbons {
    constructor() { this.pos = []; this.uv = []; this.sw = []; this.col = []; this.idx = []; this.n = 0; }
    strip(centers, side, widths, sways, c0, c1) {
      const base = this.n, L = centers.length;
      for (let k = 0; k < L; k++) {
        const c = centers[k], s = Array.isArray(side) ? side[k] : side, w = widths[k], f = k / (L - 1);
        for (const j of [-1, 1]) {
          this.pos.push(c.x + s.x * w * j * 0.5, c.y + s.y * w * j * 0.5, c.z + s.z * w * j * 0.5);
          this.uv.push(j < 0 ? 0 : 1, f); this.sw.push(sways[k]);
          this.col.push(lerp(c0[0], c1[0], f), lerp(c0[1], c1[1], f), lerp(c0[2], c1[2], f));
        }
        this.n += 2;
      }
      for (let k = 0; k < L - 1; k++) { const a = base + k * 2; this.idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    geometry() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
      g.setAttribute('aSway', new THREE.Float32BufferAttribute(this.sw, 1));
      g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
      g.setIndex(this.idx); g.computeVertexNormals();
      return g;
    }
  }
  {
    const grass = new Ribbons();
    const clumps = [[-6.5, 2.5, 60], [-4.2, 4.8, 40], [5.6, 3.2, 55], [7.8, 0.6, 40], [-9.5, -2.5, 50], [10.5, -3.6, 50], [-2.2, -4.2, 30], [3.0, -3.2, 26], [-11, 3.5, 40], [12, 2.5, 40]];
    for (const [cx, cz, n] of clumps) {
      for (let i = 0; i < n; i++) {
        const a = R() * TAU, d = Math.sqrt(R()) * 0.7, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
        const y0 = sandHeight(x, z) - 0.03, h = 0.35 + R() * 0.75, bend = (R() - 0.3) * 0.35, dir = R() * TAU;
        const bx = Math.cos(dir), bz = Math.sin(dir);
        const centers = [], widths = [], sways = [];
        for (let k = 0; k <= 6; k++) {
          const f = k / 6;
          centers.push(V3(x + bx * bend * f * f * h, y0 + h * f, z + bz * bend * f * f * h));
          widths.push(0.035 * (1 - f * 0.85)); sways.push(f);
        }
        const side = V3(-bz, 0, bx);
        const g = 0.55 + R() * 0.5;
        grass.strip(centers, side, widths, sways, [0.06 * g, 0.12 * g, 0.05 * g], [0.22 * g, 0.36 * g, 0.12 * g]);
      }
    }
    const gm = swayMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.6, envMap: T.env, envMapIntensity: 0.4 }, U, 0.12, 1.3);
    mats.grass = gm;
    const mesh = new THREE.Mesh(grass.geometry(), gm); mesh.name = 'sb-seagrass'; mesh.receiveShadow = true; root.add(mesh);

    // giant kelp (tall, dark silhouettes in the fog at the sides)
    const kelp = new Ribbons();
    const strands = [[-8.5, -9, 11], [-10.5, -12, 13], [-6.8, -12.5, 9], [9.2, -10, 12], [11.4, -7.5, 9], [7.4, -13.5, 13], [-13.5, -8, 10], [14, -11, 12]];
    for (const [x, z, H] of strands) {
      const y0 = sandHeight(x, z);
      const nodes = 26, centers = [], widths = [], sways = [];
      for (let k = 0; k <= nodes; k++) {
        const f = k / nodes;
        centers.push(V3(x + Math.sin(f * 3 + x) * 0.25, y0 + f * H, z + Math.cos(f * 2.3 + z) * 0.2));
        widths.push(0.05); sways.push(f);
      }
      kelp.strip(centers, V3(1, 0, 0), widths, sways, [0.05, 0.05, 0.02], [0.14, 0.12, 0.04]);
      // blades
      for (let k = 2; k <= nodes; k += 1) {
        const c = centers[k], f = k / nodes, a = R() * TAU, len = 0.7 + R() * 0.7;
        const dx = Math.cos(a), dz = Math.sin(a);
        const bc = [], bw = [], bs = [];
        for (let j = 0; j <= 6; j++) {
          const g = j / 6;
          bc.push(V3(c.x + dx * len * g, c.y + len * g * 0.55 - g * g * len * 0.35, c.z + dz * len * g));
          bw.push(0.16 * Math.sin(PI * Math.min(1, g * 1.1 + 0.05)) + 0.01);
          bs.push(Math.min(1, f + g * 0.08));
        }
        kelp.strip(bc, V3(-dz, 0.25, dx).normalize(), bw, bs, [0.12, 0.1, 0.03], [0.22, 0.18, 0.05]);
      }
    }
    const km = swayMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.55, envMap: T.env, envMapIntensity: 0.5, emissive: 0x0b0d02, emissiveIntensity: 1 }, U, 0.9, 0.45);
    mats.kelp = km;
    const kmesh = new THREE.Mesh(kelp.geometry(), km); kmesh.name = 'sb-kelp'; root.add(kmesh);

    // anemones (tentacle tips glow softly -> bloom accents)
    const an = new Ribbons();
    const anemone = (x, z, s, c0, c1) => {
      const y0 = sandHeight(x, z) + 0.04;
      const N = 46;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * TAU + R() * 0.2, ring = i % 2 ? 0.07 : 0.12;
        const ox = Math.cos(a), oz = Math.sin(a), len = s * (0.28 + R() * 0.12);
        const cs = [], ws = [], ss = [];
        for (let k = 0; k <= 5; k++) {
          const f = k / 5;
          cs.push(V3(x + ox * (ring * s + f * len * 0.55), y0 + f * len * 0.85 - f * f * len * 0.15, z + oz * (ring * s + f * len * 0.55)));
          ws.push(0.022 * s * (1 - f * 0.7)); ss.push(f);
        }
        an.strip(cs, V3(-oz, 0, ox), ws, ss, c0, c1);
        an.strip(cs, V3(0, 1, 0), ws, ss, c0, c1);
      }
      // column
      const col = new THREE.CylinderGeometry(0.12 * s, 0.15 * s, 0.12, 20, 1, false);
      env.add('anemoneBase', col, M([x, y0 - 0.02, z]));
    };
    anemone(3.3, 1.2, 1.0, [0.55, 0.35, 0.45], [0.75, 0.25, 0.95]);
    anemone(-3.9, -2.6, 0.9, [0.55, 0.4, 0.3], [1.0, 0.45, 0.3]);
    anemone(5.4, -1.0, 0.8, [0.5, 0.4, 0.4], [0.35, 0.85, 1.0]);
    const am = swayMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.5, envMap: T.env, envMapIntensity: 0.4 }, U, 0.08, 1.6, 0.9);
    mats.anemone = am;
    mats.anemoneBase = std({ color: 0x5a3a48, roughness: 0.8, envMapIntensity: 0.2 });
    const amesh = new THREE.Mesh(an.geometry(), am); amesh.name = 'sb-anemones'; root.add(amesh);
  }

  /* ===================================================================== HERO: CHEST */
  const CH = { W: 0.9, D: 0.56, H: 0.45, T: 0.032, R: 0.28, open: 0.38 };
  const heroB = new Bucket();
  function lidPt(x, th, off) {
    const r = CH.R + off, ly = r * Math.cos(th), lz = CH.D / 2 + r * Math.sin(th), a = -CH.open;
    return [x, CH.H + ly * Math.cos(a) - lz * Math.sin(a), -CH.D / 2 + ly * Math.sin(a) + lz * Math.cos(a)];
  }
  {
    const { W, D, H, T: TK, R: LR } = CH;
    const h3 = H / 3;
    for (let k = 0; k < 3; k++) {
      const y = h3 * (k + 0.5) + 0.004;
      for (const sz of [-1, 1]) heroB.add('wood', new THREE.BoxGeometry(W - 0.004, h3 - 0.008, TK), M([(R() - 0.5) * 0.006, y, sz * (D / 2 - TK / 2)], [0, 0, (R() - 0.5) * 0.012]));
      for (const sx of [-1, 1]) heroB.add('wood', new THREE.BoxGeometry(TK, h3 - 0.008, D - 2 * TK), M([sx * (W / 2 - TK / 2), y, 0], [(R() - 0.5) * 0.012, 0, 0]));
    }
    heroB.add('wood', new THREE.BoxGeometry(W, TK, D), M([0, TK / 2, 0]));
    heroB.add('woodDark', new THREE.BoxGeometry(W - 2 * TK - 0.002, 0.3, D - 2 * TK - 0.002), M([0, 0.18, 0]));
    // gold heap inside
    heroB.add('goldHeap', new THREE.SphereGeometry(1, 40, 16, 0, TAU, 0, PI / 2), M([0, 0.355, 0.0], [0, 0, 0], [W / 2 - TK - 0.01, 0.075, D / 2 - TK - 0.01]));
    // iron bands + rivets
    const rivet = () => new THREE.SphereGeometry(0.0075, 8, 5);
    const bandsX = [-0.3, 0.3];
    for (const bx of bandsX) {
      for (const sz of [-1, 1]) {
        heroB.add('iron', new THREE.BoxGeometry(0.045, H, 0.008), M([bx, H / 2, sz * (D / 2 + 0.004)]));
        for (let k = 0; k < 4; k++) heroB.add('iron', rivet(), M([bx, 0.05 + k * 0.12, sz * (D / 2 + 0.009)], [0, 0, 0], [1, 1, 0.6]));
      }
      heroB.add('iron', new THREE.BoxGeometry(0.045, 0.008, D + 0.016), M([bx, -0.002, 0]));
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      heroB.add('iron', new THREE.BoxGeometry(0.05, H, 0.008), M([sx * (W / 2 - 0.025), H / 2, sz * (D / 2 + 0.004)]));
      heroB.add('iron', new THREE.BoxGeometry(0.008, H, 0.05), M([sx * (W / 2 + 0.004), H / 2, sz * (D / 2 - 0.025)]));
      for (let k = 0; k < 4; k++) heroB.add('iron', rivet(), M([sx * (W / 2 - 0.025), 0.05 + k * 0.12, sz * (D / 2 + 0.009)], [0, 0, 0], [1, 1, 0.6]));
    }
    for (const yy of [0.03, H - 0.0175]) {
      for (const sz of [-1, 1]) heroB.add('iron', new THREE.BoxGeometry(W + 0.012, 0.035, 0.008), M([0, yy, sz * (D / 2 + 0.006)]));
      for (const sx of [-1, 1]) heroB.add('iron', new THREE.BoxGeometry(0.008, 0.035, D + 0.012), M([sx * (W / 2 + 0.006), yy, 0]));
    }
    // lock plate + keyhole
    heroB.add('iron', new THREE.BoxGeometry(0.1, 0.11, 0.014), M([0, H - 0.07, D / 2 + 0.01]));
    heroB.add('dark', new THREE.CylinderGeometry(0.009, 0.009, 0.01, 10), M([0, H - 0.06, D / 2 + 0.018], [PI / 2, 0, 0]));
    heroB.add('dark', new THREE.BoxGeometry(0.007, 0.022, 0.01), M([0, H - 0.075, D / 2 + 0.018]));
    // handles on the sides (iron rings)
    for (const sx of [-1, 1]) heroB.add('iron', new THREE.TorusGeometry(0.05, 0.008, 6, 16, PI), M([sx * (W / 2 + 0.02), H * 0.62, 0], [0, PI / 2, PI]));

    // ---- lid (built in hinge frame, then rotated open)
    const L = new THREE.Matrix4().multiplyMatrices(M([0, H, -D / 2]), M([0, 0, 0], [-CH.open, 0, 0]));
    const addL = (k, g, m) => heroB.add(k, g, new THREE.Matrix4().multiplyMatrices(L, m || new THREE.Matrix4()));
    const NP = 7, dth = PI / NP;
    for (let k = 0; k < NP; k++) {
      const th = -PI / 2 + dth * (k + 0.5), rr = LR - TK / 2;
      addL('wood', new THREE.BoxGeometry(W - 0.004, TK, 2 * LR * Math.sin(dth / 2) - 0.003), M([(R() - 0.5) * 0.004, rr * Math.cos(th), D / 2 + rr * Math.sin(th)], [th, 0, 0]));
    }
    const sh = new THREE.Shape(); sh.moveTo(LR, 0); sh.absarc(0, 0, LR, 0, PI, false); sh.lineTo(LR, 0);
    for (const sx of [-1, 1]) {
      const g = new THREE.ExtrudeGeometry(sh, { depth: TK, bevelEnabled: false, curveSegments: 24 });
      g.translate(0, 0, -TK / 2); g.rotateY(PI / 2);
      addL('wood', g, M([sx * (W / 2 - TK / 2), 0, D / 2]));
    }
    for (const bx of [-0.3, 0.3, -(W / 2 - 0.02), W / 2 - 0.02]) {
      const g = new THREE.TorusGeometry(LR + 0.005, 0.008, 4, 28, PI); g.rotateY(PI / 2);
      addL('iron', g, M([bx, 0, D / 2], [0, 0, 0], [3.0, 1, 1]));
      for (let k = 1; k < 6; k++) { const th = -PI / 2 + (k / 6) * PI; addL('iron', new THREE.SphereGeometry(0.0075, 8, 5), M([bx, (LR + 0.013) * Math.cos(th), D / 2 + (LR + 0.013) * Math.sin(th)])); }
    }
    addL('iron', new THREE.BoxGeometry(W + 0.01, 0.032, 0.008), M([0, 0.018, D + 0.004]));
    addL('iron', new THREE.BoxGeometry(0.045, 0.085, 0.01), M([0, -0.02, D + 0.012]));
    addL('iron', new THREE.TorusGeometry(0.018, 0.005, 6, 12), M([0, -0.06, D + 0.018]));
  }

  /* ---------------- coins & gems (instanced) */
  {
    const coinGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.0045, 14);
    const list = [];
    const { W, D, TK } = CH;
    for (let i = 0; i < 110; i++) {
      const u = (R() * 2 - 1), v = (R() * 2 - 1); if (u * u + v * v > 1) { i--; continue; }
      const x = u * (W / 2 - TK - 0.03), z = v * (D / 2 - TK - 0.03);
      const y = 0.355 + 0.075 * Math.sqrt(Math.max(0, 1 - u * u - v * v)) + 0.002;
      list.push([x, y, z, (R() - 0.5) * 0.9, R() * TAU, (R() - 0.5) * 0.9]);
    }
    // spilled over the front lip and on the sand
    for (let i = 0; i < 6; i++) list.push([(R() - 0.5) * 0.5, CH.H + 0.003, D / 2 - 0.01 + R() * 0.02, (R() - 0.5) * 0.3, R() * TAU, (R() - 0.5) * 0.3]);
    for (let i = 0; i < 48; i++) {
      const a = R(), x = (R() - 0.35) * 1.3 * (0.4 + a), z = D / 2 + 0.04 + Math.pow(a, 1.3) * 0.8;
      list.push([x, 0.0005 + R() * 0.003, z, (R() - 0.5) * 0.5, R() * TAU, (R() - 0.5) * 0.5]);
    }
    // small stack where the curious arm taps
    for (let i = 0; i < 5; i++) list.push([0.69 + (R() - 0.5) * 0.008, 0.0025 + i * 0.0047, 1.06 + (R() - 0.5) * 0.008, (R() - 0.5) * 0.06, R() * TAU, (R() - 0.5) * 0.06]);
    for (let i = 0; i < 4; i++) list.push([0.6 + R() * 0.16, 0.002, 1.0 + R() * 0.14, 0.4, R() * TAU, 0.1]);
    const im = new THREE.InstancedMesh(coinGeo, mats.gold, list.length);
    const d = new THREE.Object3D();
    list.forEach(([x, y, z, rx, ry, rz], i) => { d.position.set(x, y, z); d.rotation.set(rx, ry, rz); d.scale.setScalar(0.85 + R() * 0.3); d.updateMatrix(); im.setMatrixAt(i, d.matrix); });
    im.castShadow = true; im.receiveShadow = true; im.name = 'sb-coins';
    hero.add(im);
    const gem = new THREE.OctahedronGeometry(0.022, 0);
    for (const [x, z, m] of [[-0.15, 0.05, 'gemR'], [0.12, -0.08, 'gemG'], [0.25, 0.08, 'gemR'], [-0.3, 0.42, 'gemG'], [0.33, 0.62, 'gemR']]) {
      const y = z > 0.3 ? 0.012 : 0.43;
      heroB.add(m, gem.clone(), M([x, y, z], [R(), R(), R()], [1, 1.4, 1]));
    }
    // pearl necklace draped over the front lip
    const pearlPts = new THREE.CatmullRomCurve3([V3(-0.25, 0.43, 0.15), V3(-0.22, 0.452, 0.27), V3(-0.2, 0.36, 0.3), V3(-0.15, 0.2, 0.3), V3(-0.08, 0.31, 0.299), V3(-0.04, 0.452, 0.27), V3(0.0, 0.44, 0.1)]).getSpacedPoints(60);
    const pg = new THREE.SphereGeometry(0.0085, 8, 6);
    for (const p of pearlPts) heroB.add('pearl', pg.clone(), M([p.x, p.y, p.z]));
    pg.dispose(); gem.dispose();
  }

  /* ===================================================================== HERO: DIVING HELMET (Mark V) */
  const barnacleGeo = () => lathe([[0.0, 0.012], [0.006, 0.013], [0.009, 0.01], [0.014, 0.003], [0.016, 0.0], [0.016, -0.01]], 9);
  {
    const P = M([-1.56, -0.075, 0.52], [0.08, 0.95, -0.22]);
    const add = (k, g, m) => heroB.add(k, g, m ? new THREE.Matrix4().multiplyMatrices(P, m) : P);
    add('brass', lathe([[0.282, -0.07], [0.285, 0.0], [0.275, 0.04], [0.25, 0.085], [0.205, 0.125], [0.165, 0.155], [0.146, 0.175], [0.142, 0.19]], 56), M([0, 0, 0], [0, 0, 0], [1, 1, 0.82]));
    const rim = new THREE.TorusGeometry(0.283, 0.013, 8, 56); rim.rotateX(PI / 2);
    add('brass', rim, M([0, -0.005, 0], [0, 0, 0], [1, 1, 0.82]));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + 0.13, x = Math.cos(a) * 0.265, z = Math.sin(a) * 0.265 * 0.82;
      add('brass', new THREE.CylinderGeometry(0.011, 0.013, 0.03, 6), M([x, 0.022, z]));
      add('brass', new THREE.BoxGeometry(0.05, 0.012, 0.01), M([x, 0.04, z], [0, -a, 0]));
    }
    // brails (clamping straps)
    for (const a of [PI / 2, -PI / 2, 0, PI]) {
      const x = Math.cos(a) * 0.255, z = Math.sin(a) * 0.255 * 0.82;
      add('brass', new THREE.BoxGeometry(0.16, 0.014, 0.045), M([x, 0.025, z], [0, -a + PI / 2, 0]));
    }
    const neck = new THREE.TorusGeometry(0.146, 0.019, 10, 48); neck.rotateX(PI / 2);
    add('brass', neck, M([0, 0.192, 0]));
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; add('brass', new THREE.CylinderGeometry(0.01, 0.01, 0.02, 6), M([Math.cos(a) * 0.162, 0.2, Math.sin(a) * 0.162])); }
    // bonnet
    add('brass', new THREE.SphereGeometry(0.176, 56, 36, 0, TAU, 0, PI * 0.82), M([0, 0.336, 0], [0, 0, 0], [1, 1.04, 1]));
    const C = V3(0, 0.336, 0);
    const port = (dir, rr, grille, bars) => {
      const d = dir.clone().normalize(), pos = C.clone().addScaledVector(d, 0.168);
      const A = aimM(pos, d);
      const tor = new THREE.TorusGeometry(rr, 0.015, 10, 36);
      add('brass', tor, A);
      add('brass', new THREE.CylinderGeometry(rr + 0.012, rr + 0.02, 0.022, 36, 1, true), new THREE.Matrix4().multiplyMatrices(A, M([0, 0, -0.008], [PI / 2, 0, 0])));
      const cr = rr / Math.sin(0.62);
      const cap = new THREE.SphereGeometry(cr, 28, 8, 0, TAU, 0, 0.62); cap.rotateX(PI / 2); cap.translate(0, 0, -cr * Math.cos(0.62) - 0.002);
      add('glass', cap, A);
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; add('brass', new THREE.SphereGeometry(0.007, 6, 4), new THREE.Matrix4().multiplyMatrices(A, M([Math.cos(a) * (rr + 0.016), Math.sin(a) * (rr + 0.016), 0.008]))); }
      if (grille) {
        for (const ox of bars) add('brass', new THREE.CylinderGeometry(0.0048, 0.0048, rr * 2 + 0.02, 6), new THREE.Matrix4().multiplyMatrices(A, M([ox * rr, 0, 0.026])));
        add('brass', new THREE.CylinderGeometry(0.0048, 0.0048, rr * 2 + 0.02, 6), new THREE.Matrix4().multiplyMatrices(A, M([0, 0, 0.03], [0, 0, PI / 2])));
        for (const ox of bars) for (const oy of [-1, 1]) add('brass', new THREE.CylinderGeometry(0.006, 0.006, 0.03, 6), new THREE.Matrix4().multiplyMatrices(A, M([ox * rr, oy * (rr + 0.008), 0.014], [PI / 2, 0, 0])));
      }
    };
    port(V3(0, 0.08, 1), 0.074, true, [-0.5, 0.5]);
    port(V3(1, 0.06, 0.12), 0.055, true, [-0.45, 0, 0.45]);
    port(V3(-1, 0.06, 0.12), 0.055, true, [-0.45, 0, 0.45]);
    port(V3(0, 0.82, 0.58), 0.036, true, [0]);
    // air inlet gooseneck (back) + exhaust valve (front-right) + spitcock
    const gz = new THREE.TorusGeometry(0.055, 0.017, 8, 18, PI * 0.9); gz.rotateY(PI / 2);
    add('brass', gz, M([0, 0.39, -0.2], [0.3, 0, 0]));
    add('brass', new THREE.CylinderGeometry(0.022, 0.022, 0.03, 12), M([0, 0.43, -0.175], [-0.9, 0, 0]));
    const ex = C.clone().addScaledVector(V3(0.72, -0.25, 0.64).normalize(), 0.17);
    add('brass', new THREE.CylinderGeometry(0.022, 0.026, 0.07, 14), upM(ex, V3(0.72, -0.15, 0.64)));
    add('brass', new THREE.SphereGeometry(0.02, 10, 8), M([ex.x + 0.036, ex.y - 0.004, ex.z + 0.032]));
    const sc = C.clone().addScaledVector(V3(-0.6, -0.1, 0.78).normalize(), 0.172);
    add('brass', new THREE.CylinderGeometry(0.009, 0.009, 0.045, 8), upM(sc, V3(-0.6, -0.1, 0.78)));
    // marine growth
    const rb = rng(31);
    for (let i = 0; i < 16; i++) {
      const a = rb() * TAU, up = 0.15 + rb() * 0.9;
      const d = V3(Math.cos(a), up * 0.6 - 0.2, Math.sin(a)).normalize();
      const p = i < 7 ? V3(Math.cos(a) * 0.24, 0.07 + rb() * 0.05, Math.sin(a) * 0.2) : C.clone().addScaledVector(d, 0.177);
      add('barnacle', barnacleGeo(), upM(p, i < 7 ? V3(Math.cos(a), 1.3, Math.sin(a)) : d, 0.7 + rb() * 0.9));
    }
  }

  /* ===================================================================== HERO: LANTERN */
  const lanternPos = V3(1.22, -0.02, 0.74);
  {
    const P = M([lanternPos.x, lanternPos.y, lanternPos.z], [0.12, 0.4, 0.2]);
    const add = (k, g, m) => heroB.add(k, g, m ? new THREE.Matrix4().multiplyMatrices(P, m) : P);
    add('brass', lathe([[0, 0], [0.075, 0], [0.078, 0.008], [0.072, 0.03], [0.068, 0.05], [0.07, 0.065], [0.05, 0.08], [0.045, 0.085], [0, 0.085]], 36));
    add('lanternGlass', lathe([[0.045, 0.082], [0.058, 0.11], [0.066, 0.15], [0.062, 0.2], [0.048, 0.235], [0.04, 0.25]], 32));
    add('brass', lathe([[0.04, 0.245], [0.062, 0.255], [0.066, 0.265], [0.05, 0.29], [0.024, 0.305], [0.02, 0.34], [0.03, 0.345], [0.03, 0.355], [0.0, 0.36]], 32));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      const pts = [0.085, 0.13, 0.17, 0.21, 0.25].map((y, k) => V3(Math.cos(a) * (0.066 + Math.sin(k / 4 * PI) * 0.014), y, Math.sin(a) * (0.066 + Math.sin(k / 4 * PI) * 0.014)));
      add('brass', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.0035, 5, false));
    }
    for (const y of [0.13, 0.2]) { const tg = new THREE.TorusGeometry(0.074, 0.003, 5, 36); tg.rotateX(PI / 2); add('brass', tg, M([0, y, 0])); }
    add('brass', new THREE.TorusGeometry(0.06, 0.0045, 6, 24, PI), M([0, 0.36, 0], [0, 0.4, 0]));
    add('brass', new THREE.CylinderGeometry(0.008, 0.008, 0.03, 8), M([0, 0.095, 0]));
    add('flame', new THREE.SphereGeometry(0.011, 12, 8), M([0, 0.125, 0], [0, 0, 0], [1, 2.1, 1]));
    for (let i = 0; i < 4; i++) { const a = i * 1.7 + 0.4; add('barnacle', barnacleGeo(), upM(V3(Math.cos(a) * 0.072, 0.03, Math.sin(a) * 0.072), V3(Math.cos(a), 0.6, Math.sin(a)), 0.5)); }
    var lanternM = P; // eslint-disable-line no-var
  }

  /* ===================================================================== HERO: ANCHOR + CHAIN */
  {
    const P = M([2.2, 0.032, -1.05], [0, 0.55, -PI / 2 + 0.06]);
    const add = (k, g, m) => heroB.add(k, g, m ? new THREE.Matrix4().multiplyMatrices(P, m) : P);
    add('iron', new THREE.CylinderGeometry(0.03, 0.044, 1.1, 14), M([0, 0.55, 0]));
    add('iron', new THREE.SphereGeometry(0.06, 16, 12), M([0, 0, 0]));
    const RA = 0.38, span = 1.0;
    const arms = new THREE.TorusGeometry(RA, 0.036, 10, 32, span * 2); arms.rotateZ(-PI / 2 - span);
    add('iron', arms, M([0, RA, 0]));
    const fsh = new THREE.Shape(); fsh.moveTo(-0.1, 0); fsh.quadraticCurveTo(-0.11, 0.12, 0, 0.21); fsh.quadraticCurveTo(0.11, 0.12, 0.1, 0); fsh.quadraticCurveTo(0, 0.04, -0.1, 0);
    for (const sgn of [-1, 1]) {
      const a = -PI / 2 + sgn * span, e = V3(Math.cos(a) * RA, RA + Math.sin(a) * RA, 0);
      const tan = sgn > 0 ? V3(-Math.sin(a), Math.cos(a), 0) : V3(Math.sin(a), -Math.cos(a), 0);
      const fg = new THREE.ExtrudeGeometry(fsh, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 1 });
      fg.translate(0, -0.13, -0.01);
      const X = V3(0, 0, 1), Y = tan.clone(), Z = new THREE.Vector3().crossVectors(X, Y);
      const m = new THREE.Matrix4().makeBasis(X, Y, Z); m.setPosition(e);
      add('iron', fg, m);
      add('iron', new THREE.ConeGeometry(0.02, 0.07, 8), upM(e.clone().addScaledVector(tan, 0.1), tan));
    }
    add('iron', lathe([[0, -0.53], [0.03, -0.52], [0.034, -0.49], [0.022, -0.46], [0.034, -0.05], [0.04, 0], [0.034, 0.05], [0.022, 0.46], [0.034, 0.49], [0.03, 0.52], [0, 0.53]], 14), M([0, 1.04, 0], [PI / 2, 0, 0]));
    const ring = new THREE.TorusGeometry(0.08, 0.016, 8, 28); ring.rotateY(PI / 2);
    add('iron', ring, M([0, 1.17, 0]));
    // barnacles + growth on the anchor
    const rb = rng(57);
    for (let i = 0; i < 26; i++) {
      const y = rb() * 1.05, a = rb() * TAU;
      add('barnacle', barnacleGeo(), upM(V3(Math.cos(a) * 0.035, y, Math.sin(a) * 0.035), V3(Math.cos(a), 0, Math.sin(a)), 0.6 + rb() * 0.8));
    }
    // chain on the sand
    const ringW = V3(0, 1.25, 0).applyMatrix4(P);
    const curve = new THREE.CatmullRomCurve3([V3(ringW.x, 0.02, ringW.z), V3(ringW.x + 0.35, 0.02, ringW.z + 0.25), V3(ringW.x + 0.9, 0.02, ringW.z + 0.15), V3(ringW.x + 1.3, 0.02, ringW.z - 0.35), V3(ringW.x + 1.9, 0.02, ringW.z - 0.6), V3(ringW.x + 3.0, 0.02, ringW.z - 0.5), V3(ringW.x + 4.2, 0.02, ringW.z - 1.1)]);
    const n = Math.floor(curve.getLength() / 0.075);
    const link = new THREE.TorusGeometry(0.03, 0.0095, 6, 14); link.scale(1.65, 1, 1);
    const im = new THREE.InstancedMesh(link, mats.iron, n);
    const m = new THREE.Matrix4(), up = V3(0, 1, 0);
    for (let i = 0; i < n; i++) {
      const u = i / n, p = curve.getPointAt(u), t = curve.getTangentAt(u).setY(0).normalize();
      const side = new THREE.Vector3().crossVectors(up, t).normalize();
      if (i % 2 === 0) { m.makeBasis(t, side, up); p.y = 0.007; }
      else { m.makeBasis(t, up, side.clone().negate()); p.y = 0.018; }
      m.setPosition(p); im.setMatrixAt(i, m);
    }
    im.castShadow = im.receiveShadow = true; im.name = 'sb-chain';
    hero.add(im);
  }

  /* ===================================================================== HERO: SHIP'S WHEEL, AMPHORA, BOTTLES */
  {
    const P = M([-0.98, 0.17, -1.12], [-0.85, 0.35, 0.12]);
    const add = (k, g, m) => heroB.add(k, g, m ? new THREE.Matrix4().multiplyMatrices(P, m) : P);
    add('wood', new THREE.TorusGeometry(0.33, 0.024, 10, 56));
    add('wood', new THREE.TorusGeometry(0.22, 0.013, 8, 48));
    add('brass', new THREE.TorusGeometry(0.33, 0.026, 6, 56), M([0, 0, 0], [0, 0, 0], [1, 1, 0.3]));
    add('wood', new THREE.CylinderGeometry(0.065, 0.065, 0.09, 20), M([0, 0, 0], [PI / 2, 0, 0]));
    add('brass', new THREE.CylinderGeometry(0.04, 0.04, 0.1, 16), M([0, 0, 0], [PI / 2, 0, 0]));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU, d = V3(Math.cos(a), Math.sin(a), 0);
      add('wood', new THREE.CylinderGeometry(0.012, 0.016, 0.33, 8), upM(d.clone().multiplyScalar(0.2), d));
      add('wood', lathe([[0, 0], [0.018, 0.005], [0.022, 0.03], [0.016, 0.06], [0.02, 0.085], [0.0, 0.1]], 10), upM(d.clone().multiplyScalar(0.35), d));
    }
  }
  {
    const P = M([-2.3, 0.1, -1.0], [0.1, 0.65, PI / 2 - 0.18]);
    const add = (k, g, m) => heroB.add(k, g, m ? new THREE.Matrix4().multiplyMatrices(P, m) : P);
    add('terra', lathe([[0, -0.36], [0.03, -0.34], [0.08, -0.24], [0.13, -0.06], [0.14, 0.06], [0.12, 0.19], [0.06, 0.3], [0.045, 0.36], [0.045, 0.44], [0.058, 0.46], [0.05, 0.48], [0.038, 0.48], [0.035, 0.44]], 28));
    for (const sx of [-1, 1]) add('terra', new THREE.TorusGeometry(0.06, 0.013, 6, 12, PI * 1.1), M([sx * 0.06, 0.36, 0], [0, 0, sx > 0 ? -0.5 : PI + 0.5 - PI * 0.1]));
    const rb = rng(91);
    for (let i = 0; i < 10; i++) { const a = rb() * TAU, y = (rb() - 0.5) * 0.4; add('barnacle', barnacleGeo(), upM(V3(Math.cos(a) * 0.13, y, Math.sin(a) * 0.13), V3(Math.cos(a), 0, Math.sin(a)), 0.7)); }
  }
  {
    const bottle = () => lathe([[0, 0], [0.035, 0], [0.04, 0.012], [0.04, 0.13], [0.03, 0.16], [0.012, 0.19], [0.012, 0.24], [0.016, 0.246], [0.01, 0.252], [0.0, 0.252]], 20);
    heroB.add('bottleG', bottle(), M([1.58, 0.035, 0.28], [0, 1.0, PI / 2 - 0.05]));
    heroB.add('bottleB', bottle(), M([1.45, -0.01, 0.48], [0.15, 0, -0.25]));
    heroB.add('bottleG', bottle(), M([-1.95, 0.032, -0.48], [0, -0.6, PI / 2]));
    heroB.add('dark', new THREE.CylinderGeometry(0.011, 0.011, 0.025, 8), M([1.45 + 0.058, 0.225, 0.48], [0.15, 0, -0.25]));
  }

  // shells & pebbles (instanced) – world meters, outside the chest footprint
  {
    const shell = new THREE.BufferGeometry();
    {
      const pos = [], idx = [], RS = 18, RR = 6;
      pos.push(0, 0.002, 0);
      for (let j = 1; j <= RR; j++) for (let i = 0; i <= RS; i++) {
        const a = -1.25 + (i / RS) * 2.5, r = j / RR, rib = 0.006 * Math.abs(Math.sin(i * PI / 2));
        pos.push(Math.sin(a) * r * 0.05, 0.012 * Math.sqrt(1 - r * r * 0.9) + rib * r, Math.cos(a) * r * 0.05);
      }
      for (let i = 0; i < RS; i++) idx.push(0, 1 + i + 1, 1 + i);
      for (let j = 0; j < RR - 1; j++) for (let i = 0; i < RS; i++) { const a = 1 + j * (RS + 1) + i, b = a + RS + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
      shell.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); shell.setIndex(idx); shell.computeVertexNormals();
    }
    const pebble = displaceRock(new THREE.IcosahedronGeometry(1, 2), 5, 0.2);
    const sm = std({ color: 0xffffff, roughness: 0.6, envMapIntensity: 0.6, side: THREE.DoubleSide });
    const pm = std({ color: 0xffffff, roughness: 0.75, envMapIntensity: 0.4 });
    mats.shell = sm; mats.pebble = pm;
    const ish = new THREE.InstancedMesh(shell, sm, 36), ipb = new THREE.InstancedMesh(pebble, pm, 140);
    const d = new THREE.Object3D(), c = new THREE.Color();
    const pick = (minR) => { for (;;) { const x = (R() - 0.5) * 22, z = (R() - 0.5) * 12 + 0.5; if (Math.abs(x) > minR * 1.1 || z > 1.2 || z < -1.3) return [x, z]; } };
    for (let i = 0; i < 36; i++) {
      const [x, z] = pick(1.4); const s = 1.4 + R() * 1.4;
      d.position.set(x, sandHeight(x, z) + 0.003, z); d.rotation.set((R() - 0.5) * 0.4, R() * TAU, (R() - 0.5) * 0.4); d.scale.setScalar(s); d.updateMatrix(); ish.setMatrixAt(i, d.matrix);
      c.setHSL(0.03 + R() * 0.08, 0.35 + R() * 0.3, 0.55 + R() * 0.25); ish.setColorAt(i, c);
    }
    for (let i = 0; i < 140; i++) {
      const [x, z] = pick(1.3); const s = 0.025 + Math.pow(R(), 3) * 0.11;
      d.position.set(x, sandHeight(x, z) + s * 0.15, z); d.rotation.set(R(), R() * TAU, R()); d.scale.set(s, s * 0.6, s * (0.8 + R() * 0.4)); d.updateMatrix(); ipb.setMatrixAt(i, d.matrix);
      c.setHSL(0.08 + R() * 0.5, 0.05 + R() * 0.12, 0.18 + R() * 0.35); ipb.setColorAt(i, c);
    }
    ish.receiveShadow = ipb.receiveShadow = true; ipb.castShadow = true; ish.name = 'sb-shells'; ipb.name = 'sb-pebbles';
    root.add(ish, ipb);
  }

  /* ===================================================================== THE OCTOPUS */
  const skinU = { uRim: { value: opts.octopusRim ?? 0.55 }, uBreath: { value: 0 }, uBreathC: { value: V3(0, 1.05, -0.2) } };
  const skin = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: 0.42, metalness: 0, clearcoat: 0.45, clearcoatRoughness: 0.32,
    sheen: 0.5, sheenColor: new THREE.Color(0xd06040), sheenRoughness: 0.45,
    bumpMap: T.skinB, bumpScale: 2.2, envMap: T.env, envMapIntensity: 0.55,
  });
  skin.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uTime: U.uTime }, skinU);
    sh.vertexShader = 'attribute vec3 aSkin; attribute float aUnder; attribute float aBreath; varying vec3 vSkin; varying float vUnder; uniform float uBreath; uniform vec3 uBreathC;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed += (transformed - uBreathC) * aBreath * uBreath;
        vSkin = aSkin; vUnder = aUnder;`);
    sh.fragmentShader = 'uniform float uTime; uniform float uRim; varying vec3 vSkin; varying float vUnder;\n' + GLSL_NOISE +
      sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec3 sp = vSkin; float t = uTime;
        float n1 = sb_snoise(sp * 9.0 + vec3(0.0, t * 0.035, 0.0));
        float n2 = sb_snoise(sp * 26.0 + vec3(t * 0.05, 0.0, -t * 0.04));
        float n3 = sb_snoise(sp * 80.0 + vec3(0.0, t * 0.08, 0.0));
        float hueT = 0.5 + 0.5 * sin(t * 0.21 + sp.x * 2.0 + sp.z * 1.5);
        vec3 rust = vec3(0.30, 0.06, 0.03), coral = vec3(0.58, 0.17, 0.07), purple = vec3(0.20, 0.05, 0.20), pale = vec3(0.56, 0.36, 0.30);
        vec3 col = mix(rust, coral, smoothstep(-0.55, 0.65, n1));
        col = mix(col, purple, smoothstep(0.05, 0.85, n2 * 0.55 + (hueT - 0.5) * 1.0) * 0.6);
        float pulse = 0.42 + 0.14 * sin(t * 1.6 + n1 * 5.0);
        col = mix(col, vec3(0.08, 0.015, 0.01), smoothstep(pulse, pulse + 0.12, n3) * 0.85);
        col = mix(col, pale, smoothstep(0.55, 0.9, n2) * 0.35);
        float wave = sin(dot(sp, vec3(7.0, 3.0, 5.0)) - t * 1.3);
        col *= 1.0 - 0.22 * smoothstep(0.55, 1.0, wave);
        col = mix(col, pale, vUnder * 0.55);
        diffuseColor.rgb = col * diffuse;
      }`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      {
        float fr = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.6);
        totalEmissiveRadiance += uRim * fr * mix(diffuseColor.rgb * 1.8, vec3(0.2, 0.6, 1.0), 0.35);
        totalEmissiveRadiance += diffuseColor.rgb * 0.05;
      }`);
  };
  skin.customProgramCacheKey = () => 'sb-octoskin';
  mats.skin = skin;
  const octo = new THREE.Group(); octo.name = 'sb-octopus'; hero.add(octo);
  const skinify = (g, fnSkin, fnUnder, fnBreath) => {
    const p = g.attributes.position, n = p.count;
    const a = new Float32Array(n * 3), u = new Float32Array(n), b = new Float32Array(n), v = V3();
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(p, i); const s = fnSkin(v, i); a[i * 3] = s.x; a[i * 3 + 1] = s.y; a[i * 3 + 2] = s.z; u[i] = fnUnder(v, i); b[i] = fnBreath(v, i); }
    g.setAttribute('aSkin', new THREE.BufferAttribute(a, 3)); g.setAttribute('aUnder', new THREE.BufferAttribute(u, 1)); g.setAttribute('aBreath', new THREE.BufferAttribute(b, 1));
    return g;
  };
  // ---- body (head + mantle + crown, implicit smooth union raymarched onto a sphere)
  const HEAD = { c: V3(0, 0.928, -0.055), r: V3(0.1, 0.082, 0.095) };
  const MANT = { c: V3(0, 1.06, -0.2), r: V3(0.128, 0.2, 0.138), axis: V3(0, 0.74, -0.67).normalize() };
  const CROWN = { c: V3(0, 0.862, -0.055), r: V3(0.13, 0.042, 0.13) };
  const mqi = new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), MANT.axis).invert();
  const EYES = [-1, 1].map((sx) => {
    const dir = V3(sx, 0.42, 0.62).normalize(), pos = V3(sx * 0.074, 0.978, 0.0);
    return { sx, dir, pos, bump: pos.clone().addScaledVector(dir, -0.02) };
  });
  const sdEll = (q, r) => { const k0 = Math.hypot(q.x / r.x, q.y / r.y, q.z / r.z), k1 = Math.hypot(q.x / (r.x * r.x), q.y / (r.y * r.y), q.z / (r.z * r.z)); return k0 * (k0 - 1) / Math.max(k1, 1e-6); };
  const smin = (a, b, k) => { const h = clamp(0.5 + 0.5 * (b - a) / k, 0, 1); return lerp(b, a, h) - k * h * (1 - h); };
  const _q1 = V3();
  const bodySDF = (p) => {
    let d = sdEll(_q1.copy(p).sub(HEAD.c), HEAD.r);
    d = smin(d, sdEll(_q1.copy(p).sub(MANT.c).applyQuaternion(mqi), MANT.r), 0.075);
    d = smin(d, sdEll(_q1.copy(p).sub(CROWN.c), CROWN.r), 0.05);
    for (const e of EYES) d = smin(d, p.distanceTo(e.bump) - 0.036, 0.03);
    return d;
  };
  {
    const O = V3(0, 0.96, -0.11);
    const g = new THREE.SphereGeometry(1, 80, 56);
    const p = g.attributes.position, dir = V3(), q = V3();
    for (let i = 0; i < p.count; i++) {
      dir.fromBufferAttribute(p, i).normalize();
      let t0 = 0, t1 = 0;
      for (let t = 0.004; t < 0.6; t += 0.006) { q.copy(O).addScaledVector(dir, t); if (bodySDF(q) > 0) { t1 = t; break; } t0 = t; }
      for (let k = 0; k < 16; k++) { const tm = (t0 + t1) / 2; q.copy(O).addScaledVector(dir, tm); if (bodySDF(q) > 0) t1 = tm; else t0 = tm; }
      let t = (t0 + t1) / 2;
      q.copy(O).addScaledVector(dir, t);
      const mw = smooth(0.0, 0.12, q.clone().sub(HEAD.c).dot(MANT.axis));
      t += 0.004 * (fbm3(q.x * 70, q.y * 70, q.z * 70, 2) - 0.5) * 2 + mw * 0.003 * Math.sin(q.y * 160 + fbm3(q.x * 20, q.y * 20, q.z * 20, 2) * 8);
      q.copy(O).addScaledVector(dir, t);
      p.setXYZ(i, q.x, q.y, q.z);
    }
    g.computeVertexNormals();
    skinify(g, (v) => v, (v) => smooth(0.885, 0.845, v.y) * 0.85, (v) => smooth(0.02, 0.16, v.clone().sub(HEAD.c).dot(MANT.axis)));
    const body = new THREE.Mesh(g, skin); body.castShadow = true; body.receiveShadow = true; body.name = 'sb-octo-body';
    T.skinB.repeat.set(1, 1);
    octo.add(body);
    // siphon
    const sg = new THREE.CylinderGeometry(0.014, 0.022, 0.07, 14, 3, true);
    skinify(sg, (v) => v.clone().addScalar(3), () => 0.2, () => 0);
    const siphon = new THREE.Mesh(sg, skin); siphon.castShadow = true;
    siphon.position.set(0.105, 0.9, -0.09); siphon.rotation.set(0.3, 0, 1.1); siphon.name = 'sb-octo-siphon';
    octo.add(siphon);
    var siphonMesh = siphon; // eslint-disable-line no-var
  }
  // ---- eyes + lids
  const eyeMat = new THREE.MeshPhysicalMaterial({ map: T.eye, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.04, emissive: 0xffffff, emissiveMap: T.eye, emissiveIntensity: 0.35, envMap: T.env, envMapIntensity: 1.5 });
  mats.eye = eyeMat;
  const eyes = EYES.map((e) => {
    const grp = new THREE.Group();
    grp.matrixAutoUpdate = false;
    grp.matrix.copy(aimM(e.pos, e.dir)); grp.matrixWorldNeedsUpdate = true;
    const eg = new THREE.SphereGeometry(0.03, 32, 20);
    const p = eg.attributes.position, uv = eg.attributes.uv, v = V3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); const k = v.z > 0 ? 1 : 1.6; uv.setXY(i, 0.5 + v.x * 0.5 * k, 0.5 + v.y * 0.5 * k); }
    const ball = new THREE.Mesh(eg, eyeMat); ball.name = 'sb-octo-eye';
    const lg = new THREE.SphereGeometry(0.0335, 24, 10, 0, TAU, 0, 1.4);
    skinify(lg, (v) => v.clone().add(e.pos), () => 0, () => 0);
    const lid = new THREE.Mesh(lg, skin); lid.castShadow = true;
    const lower = new THREE.Mesh(lg, skin); lower.rotation.x = PI + 0.3; lower.scale.setScalar(0.995);
    grp.add(ball, lid, lower);
    octo.add(grp);
    return { grp, ball, lid, lower, e };
  });

  // ---- arms
  const N = 56, RS = 12, RV = RS + 1;
  const HC = HEAD.c;
  const F = CH.D / 2 + 0.012;
  const arms = [
    { phi: 105, r0: 0.04, wp: [lidPt(-0.04, 0.55, 0.036), lidPt(-0.08, 1.05, 0.033), lidPt(-0.105, 1.45, 0.03), [-0.125, 0.6, 0.312], [-0.145, 0.42, F + 0.026], [-0.165, 0.2, F + 0.024], [-0.2, 0.035, F + 0.062], [-0.27, 0.02, 0.5], [-0.37, 0.016, 0.65], [-0.5, 0.013, 0.73], [-0.62, 0.011, 0.71]], curl: { s: 0.8, amt: 4.6, axis: 'up', sign: 1, speed: 0.35 } },
    { phi: 78, r0: 0.04, tap: true, wp: [lidPt(0.05, 0.6, 0.036), lidPt(0.09, 1.1, 0.033), lidPt(0.12, 1.48, 0.03), [0.15, 0.6, 0.312], [0.18, 0.4, F + 0.026], [0.21, 0.2, F + 0.024], [0.24, 0.035, F + 0.062], [0.32, 0.022, 0.52], [0.43, 0.05, 0.72], [0.55, 0.075, 0.9], [0.64, 0.055, 1.0], [0.685, 0.03, 1.055]], curl: { s: 0.9, amt: 0.9, axis: 'under', speed: 0.6 } },
    { phi: 92, r0: 0.036, wp: [lidPt(0.0, 0.75, 0.036), lidPt(0.01, 1.3, 0.031), [0.02, 0.676, 0.304], [0.03, 0.612, 0.33], [0.035, 0.545, 0.318], [0.02, 0.505, 0.22], [-0.03, 0.5, 0.1], [-0.085, 0.52, 0.0]], curl: { s: 0.82, amt: 1.6, axis: 'up', sign: -1, speed: 0.5 } },
    { phi: 175, r0: 0.04, wp: [[-0.16, 0.866, -0.07], lidPt(-0.3, 0.12, 0.033), lidPt(-0.43, 0.2, 0.033), [-0.492, 0.72, -0.07], [-0.493, 0.5, 0.0], [-0.493, 0.28, 0.04], [-0.512, 0.04, 0.08], [-0.62, 0.021, 0.16], [-0.78, 0.016, 0.26], [-0.94, 0.013, 0.3], [-1.06, 0.011, 0.24]], curl: { s: 0.78, amt: 4.2, axis: 'up', sign: -1, speed: 0.3 } },
    { phi: 5, r0: 0.04, wp: [[0.16, 0.866, -0.08], lidPt(0.3, 0.05, 0.033), lidPt(0.43, 0.0, 0.033), [0.492, 0.74, -0.14], [0.493, 0.52, -0.1], [0.493, 0.28, -0.06], [0.512, 0.04, -0.03], [0.64, 0.021, -0.02], [0.8, 0.016, 0.05], [0.95, 0.013, 0.02], [1.04, 0.011, -0.08]], curl: { s: 0.78, amt: 4.4, axis: 'up', sign: 1, speed: 0.33 } },
    { phi: 215, r0: 0.038, wp: [lidPt(-0.1, -0.5, 0.035), lidPt(-0.15, -1.0, 0.032), lidPt(-0.18, -1.45, 0.03), [-0.2, 0.5, -0.318], [-0.24, 0.28, -F - 0.024], [-0.28, 0.04, -F - 0.062], [-0.38, 0.02, -0.48], [-0.52, 0.016, -0.62], [-0.68, 0.012, -0.64]], curl: { s: 0.78, amt: 3.6, axis: 'up', sign: 1, speed: 0.4 } },
    { phi: 325, r0: 0.04, raised: true, wp: [[0.1, 0.9, -0.15], [0.19, 1.0, -0.23], [0.28, 1.12, -0.27], [0.37, 1.24, -0.25], [0.45, 1.32, -0.17], [0.5, 1.35, -0.07], [0.52, 1.32, 0.02]], amp: [0.004, 0.012, 0.028, 0.045, 0.065, 0.085, 0.095], curl: { s: 0.6, amt: 5.2, axis: 'under', speed: 0.45 } },
    { phi: 140, r0: 0.04, wp: [lidPt(-0.13, 0.45, 0.035), lidPt(-0.26, 0.85, 0.033), lidPt(-0.38, 1.3, 0.03), [-0.43, 0.6, 0.302], [-0.44, 0.38, F + 0.024], [-0.46, 0.18, F + 0.022], [-0.5, 0.035, F + 0.062], [-0.66, 0.02, 0.5], [-0.86, 0.016, 0.58], [-1.06, 0.013, 0.6], [-1.2, 0.022, 0.56], [-1.285, 0.06, 0.53]], curl: { s: 0.92, amt: 1.1, axis: 'under', speed: 0.5 } },
  ];
  const armGeo = new THREE.BufferGeometry();
  const AV = arms.length * (N + 1) * RV;
  const aPos = new Float32Array(AV * 3), aNor = new Float32Array(AV * 3), aUV = new Float32Array(AV * 2), aSkinA = new Float32Array(AV * 3), aUnderA = new Float32Array(AV), aBreathA = new Float32Array(AV);
  const aIdx = [];
  const rTab = new Float32Array(N + 1);
  arms.forEach((a, ai) => {
    a.index = ai; a.ph = ai * 1.37 + 0.4;
    const ang = a.phi * PI / 180;
    a.base = [CROWN.c.x + Math.cos(ang) * 0.07, CROWN.c.y - 0.012, CROWN.c.z + Math.sin(ang) * 0.07];
    a.np = a.wp.length + 2;
    a.cp = new Float32Array(a.np * 3);
    a.dense = new Float32Array((a.np * 12 + 2) * 3); a.dl = new Float32Array(a.np * 12 + 2);
    a.P = new Float32Array((N + 1) * 3); a.seg = new Float32Array((N + 1) * 3); a.Tn = new Float32Array((N + 1) * 3); a.Un = new Float32Array((N + 1) * 3); a.Bn = new Float32Array((N + 1) * 3);
    a.r = new Float32Array(N + 1);
    for (let i = 0; i <= N; i++) { const s = i / N; a.r[i] = (a.r0 * 1.3 * Math.pow(1 - s, 0.9) + 0.0035) * (1 + 0.3 * Math.exp(-s * 18)); }
    a.amp = a.amp || a.wp.map((w, k) => (w[1] < 0.03 ? 0.004 + 0.012 * (k / a.wp.length) ** 2 : 0.003));
    const vo = ai * (N + 1) * RV;
    for (let i = 0; i <= N; i++) for (let j = 0; j <= RS; j++) {
      const k = vo + i * RV + j, v = (j / RS) * TAU, s = i / N;
      aUV[k * 2] = s * 6; aUV[k * 2 + 1] = j / RS;
      aSkinA[k * 3] = s * 1.1 + ai * 3.1; aSkinA[k * 3 + 1] = Math.cos(v) * 0.045; aSkinA[k * 3 + 2] = Math.sin(v) * 0.045 + ai * 1.7;
      aUnderA[k] = smooth(0.15, 0.85, Math.sin(v));
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < RS; j++) {
      const a0 = vo + i * RV + j, b0 = a0 + RV;
      aIdx.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1);
    }
  });
  armGeo.setAttribute('position', new THREE.BufferAttribute(aPos, 3).setUsage(THREE.DynamicDrawUsage));
  armGeo.setAttribute('normal', new THREE.BufferAttribute(aNor, 3).setUsage(THREE.DynamicDrawUsage));
  armGeo.setAttribute('uv', new THREE.BufferAttribute(aUV, 2));
  armGeo.setAttribute('aSkin', new THREE.BufferAttribute(aSkinA, 3));
  armGeo.setAttribute('aUnder', new THREE.BufferAttribute(aUnderA, 1));
  armGeo.setAttribute('aBreath', new THREE.BufferAttribute(aBreathA, 1));
  armGeo.setIndex(aIdx);
  armGeo.boundingSphere = new THREE.Sphere(V3(0, 0.5, 0.2), 2.2);
  const armMesh = new THREE.Mesh(armGeo, skin); armMesh.frustumCulled = false; armMesh.castShadow = true; armMesh.receiveShadow = true; armMesh.name = 'sb-octo-arms';
  octo.add(armMesh);
  // suckers
  const SPA = 46;
  const suckerGeo = lathe([[0, 0.25], [0.45, 0.34], [0.75, 0.62], [0.98, 0.55], [1.0, 0.3], [0.85, 0.0]], 8);
  const suckerMat = new THREE.MeshPhysicalMaterial({ color: 0xb88a7c, roughness: 0.45, clearcoat: 0.4, sheen: 0.5, sheenColor: new THREE.Color(0xffd0c0), envMap: T.env, envMapIntensity: 0.6, emissive: 0x2a1210, emissiveIntensity: 0.5 });
  mats.sucker = suckerMat;
  const suckers = new THREE.InstancedMesh(suckerGeo, suckerMat, arms.length * SPA);
  suckers.instanceMatrix.setUsage(THREE.DynamicDrawUsage); suckers.frustumCulled = false; suckers.castShadow = false; suckers.receiveShadow = true; suckers.name = 'sb-octo-suckers';
  octo.add(suckers);
  const suckerSpec = [];
  for (let k = 0; k < SPA; k++) { const row = k % 2, f = Math.floor(k / 2) / (SPA / 2 - 1); suckerSpec.push({ s: 0.045 + 0.93 * Math.pow(f, 0.92) + row * 0.008, v: PI / 2 + (row ? 0.36 : -0.36) }); }

    function evalCR(cp, i, t, out, oi) {
    // centripetal Catmull–Rom between cp[i] and cp[i+1]
    const n = cp.length / 3;
    const i0 = Math.max(0, i - 1), i2 = i + 1, i3 = Math.min(n - 1, i + 2);
    const p0x = cp[i0 * 3], p0y = cp[i0 * 3 + 1], p0z = cp[i0 * 3 + 2];
    const p1x = cp[i * 3], p1y = cp[i * 3 + 1], p1z = cp[i * 3 + 2];
    const p2x = cp[i2 * 3], p2y = cp[i2 * 3 + 1], p2z = cp[i2 * 3 + 2];
    let p3x = cp[i3 * 3], p3y = cp[i3 * 3 + 1], p3z = cp[i3 * 3 + 2];
    if (i3 === i2) { p3x = 2 * p2x - p1x; p3y = 2 * p2y - p1y; p3z = 2 * p2z - p1z; }
    const d01 = Math.sqrt(Math.hypot(p1x - p0x, p1y - p0y, p1z - p0z)) || 1e-4;
    const d12 = Math.sqrt(Math.hypot(p2x - p1x, p2y - p1y, p2z - p1z)) || 1e-4;
    const d23 = Math.sqrt(Math.hypot(p3x - p2x, p3y - p2y, p3z - p2z)) || 1e-4;
    const t0 = 0, t1 = d01, t2 = t1 + d12, t3 = t2 + d23, u = t1 + (t2 - t1) * t;
    for (let c = 0; c < 3; c++) {
      const P0 = c === 0 ? p0x : c === 1 ? p0y : p0z, P1 = c === 0 ? p1x : c === 1 ? p1y : p1z, P2 = c === 0 ? p2x : c === 1 ? p2y : p2z, P3 = c === 0 ? p3x : c === 1 ? p3y : p3z;
      const A1 = ((t1 - u) * P0 + (u - t0) * P1) / (t1 - t0), A2 = ((t2 - u) * P1 + (u - t1) * P2) / (t2 - t1), A3 = ((t3 - u) * P2 + (u - t2) * P3) / (t3 - t2);
      const B1 = ((t2 - u) * A1 + (u - t0) * A2) / (t2 - t0), B2 = ((t3 - u) * A2 + (u - t1) * A3) / (t3 - t1);
      out[oi + c] = ((t2 - u) * B1 + (u - t1) * B2) / (t2 - t1);
    }
  }
  const SEG = 12;
  function updateArm(a, t) {
    const cp = a.cp, nw = a.wp.length;
    cp[0] = HC.x; cp[1] = HC.y; cp[2] = HC.z;
    cp[3] = a.base[0]; cp[4] = a.base[1]; cp[5] = a.base[2];
    for (let k = 0; k < nw; k++) {
      const w = a.wp[k], A = a.amp[k], ph = a.ph + k * 0.8, o = (k + 2) * 3;
      const onSand = w[1] < 0.03 && !a.raised;
      cp[o] = w[0] + A * Math.sin(t * 0.9 + ph);
      cp[o + 1] = w[1] + (onSand ? 0 : A * 0.7 * Math.sin(t * 1.13 + ph * 1.3));
      cp[o + 2] = w[2] + A * Math.cos(t * 0.77 + ph);
    }
    if (a.tap) {
      const cyc = (t % 7) / 7, gate = smooth(0.45, 0.55, cyc) * (1 - smooth(0.88, 0.97, cyc));
      const tap = Math.pow(Math.max(0, Math.sin(t * 4.2)), 3) * gate;
      const o = (nw + 1) * 3; cp[o + 1] += 0.06 * tap + 0.02 * gate; cp[o - 2] += 0.035 * tap + 0.03 * gate; cp[o - 5] += 0.012 * gate;
    }
    if (a.raised) { const o = (nw + 1) * 3; cp[o] += 0.04 * Math.sin(t * 0.6); cp[o + 1] += 0.05 * Math.sin(t * 0.5 + 1.0); }
    // dense samples from base (cp[1]) to tip
    const D = a.dense, L = a.dl; let m = 0;
    for (let i = 1; i < a.np - 1; i++) for (let s = 0; s < SEG; s++) { evalCR(cp, i, s / SEG, D, m * 3); m++; }
    const last = (a.np - 1) * 3; D[m * 3] = cp[last]; D[m * 3 + 1] = cp[last + 1]; D[m * 3 + 2] = cp[last + 2]; m++;
    L[0] = 0;
    for (let i = 1; i < m; i++) L[i] = L[i - 1] + Math.hypot(D[i * 3] - D[i * 3 - 3], D[i * 3 + 1] - D[i * 3 - 2], D[i * 3 + 2] - D[i * 3 - 1]);
    const total = L[m - 1];
    const P = a.P; let j = 0;
    for (let i = 0; i <= N; i++) {
      const target = (i / N) * total;
      while (j < m - 2 && L[j + 1] < target) j++;
      const f = (target - L[j]) / Math.max(1e-6, L[j + 1] - L[j]);
      P[i * 3] = lerp(D[j * 3], D[j * 3 + 3], f); P[i * 3 + 1] = lerp(D[j * 3 + 1], D[j * 3 + 4], f); P[i * 3 + 2] = lerp(D[j * 3 + 2], D[j * 3 + 5], f);
    }
    // tip curl (length preserving)
    const c = a.curl;
    if (c) {
      const ic = Math.round(c.s * N), amt = c.amt * (0.62 + 0.38 * Math.sin(t * c.speed + a.ph));
      let ax, ay, az;
      if (c.axis === 'up') { ax = 0; ay = c.sign; az = 0; }
      else {
        let tx = P[ic * 3 + 3] - P[ic * 3 - 3], ty = P[ic * 3 + 4] - P[ic * 3 - 2], tz = P[ic * 3 + 5] - P[ic * 3 - 1];
        const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
        // underside ~ down, made perpendicular to T: axis = T x U
        let ux = -tx * -ty, uy = -1 - ty * -ty, uz = -tz * -ty; const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
        ax = ty * uz - tz * uy; ay = tz * ux - tx * uz; az = tx * uy - ty * ux;
        const al = Math.hypot(ax, ay, az) || 1; ax /= al; ay /= al; az /= al;
      }
      const SG = a.seg;
      for (let i = ic; i < N; i++) { SG[i * 3] = P[i * 3 + 3] - P[i * 3]; SG[i * 3 + 1] = P[i * 3 + 4] - P[i * 3 + 1]; SG[i * 3 + 2] = P[i * 3 + 5] - P[i * 3 + 2]; }
      let wsum = 0; for (let i = ic; i < N; i++) wsum += Math.pow((i - ic + 1) / (N - ic), 1.6);
      let phi = 0, px = P[ic * 3], py = P[ic * 3 + 1], pz = P[ic * 3 + 2];
      for (let i = ic; i < N; i++) {
        const sx = SG[i * 3], sy = SG[i * 3 + 1], sz = SG[i * 3 + 2];
        phi += amt * Math.pow((i - ic + 1) / (N - ic), 1.6) / wsum;
        const cs = Math.cos(phi), sn = Math.sin(phi), dt = ax * sx + ay * sy + az * sz;
        const rx = sx * cs + (ay * sz - az * sy) * sn + ax * dt * (1 - cs);
        const ry = sy * cs + (az * sx - ax * sz) * sn + ay * dt * (1 - cs);
        const rz = sz * cs + (ax * sy - ay * sx) * sn + az * dt * (1 - cs);
        px += rx; py += ry; pz += rz;
        if (c.axis === 'up' || a.tap) py = Math.max(py, a.r[i + 1] * 0.85);
        P[i * 3 + 3] = px; P[i * 3 + 4] = py; P[i * 3 + 5] = pz;
      }
    }
    // frames (parallel transport)
    const Tn = a.Tn, Un = a.Un, Bn = a.Bn;
    for (let i = 0; i <= N; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(N, i + 1);
      let tx = P[i1 * 3] - P[i0 * 3], ty = P[i1 * 3 + 1] - P[i0 * 3 + 1], tz = P[i1 * 3 + 2] - P[i0 * 3 + 2];
      const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      Tn[i * 3] = tx; Tn[i * 3 + 1] = ty; Tn[i * 3 + 2] = tz;
      let ux, uy, uz;
      if (i === 0) { ux = (HC.x - P[0]) * 0.5; uy = -1; uz = (HC.z - P[2]) * 0.5; }
      else { ux = Un[i * 3 - 3]; uy = Un[i * 3 - 2]; uz = Un[i * 3 - 1]; }
      const d = ux * tx + uy * ty + uz * tz; ux -= d * tx; uy -= d * ty; uz -= d * tz;
      const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
      Un[i * 3] = ux; Un[i * 3 + 1] = uy; Un[i * 3 + 2] = uz;
      Bn[i * 3] = ty * uz - tz * uy; Bn[i * 3 + 1] = tz * ux - tx * uz; Bn[i * 3 + 2] = tx * uy - ty * ux;
    }
    // ring vertices
    const vo = a.index * (N + 1) * RV;
    for (let i = 0; i <= N; i++) {
      const r = a.r[i], rw = r * 1.1, px = P[i * 3], py = P[i * 3 + 1], pz = P[i * 3 + 2];
      const bx = Bn[i * 3], by = Bn[i * 3 + 1], bz = Bn[i * 3 + 2], ux = Un[i * 3], uy = Un[i * 3 + 1], uz = Un[i * 3 + 2];
      for (let jj = 0; jj <= RS; jj++) {
        const cv = COS[jj], sv = SIN[jj];
        const rh = sv > 0 ? r * 0.78 : r * 0.95;
        const k = (vo + i * RV + jj) * 3;
        aPos[k] = px + bx * cv * rw + ux * sv * rh; aPos[k + 1] = py + by * cv * rw + uy * sv * rh; aPos[k + 2] = pz + bz * cv * rw + uz * sv * rh;
        let nx = bx * cv / rw + ux * sv / rh, ny = by * cv / rw + uy * sv / rh, nz = bz * cv / rw + uz * sv / rh;
        const nl = Math.hypot(nx, ny, nz) || 1;
        aNor[k] = nx / nl; aNor[k + 1] = ny / nl; aNor[k + 2] = nz / nl;
      }
    }
    // suckers
    const im = suckers.instanceMatrix.array;
    for (let k = 0; k < SPA; k++) {
      const sp = suckerSpec[k], fi = sp.s * N, i = Math.min(N - 1, Math.floor(fi)), f = fi - i;
      const r = lerp(a.r[i], a.r[i + 1], f), rw = r * 1.1, rh = r * 0.78;
      const cv = Math.cos(sp.v), sv = Math.sin(sp.v);
      const L3 = (arr, c) => lerp(arr[i * 3 + c], arr[i * 3 + 3 + c], f);
      const bx = L3(Bn, 0), by = L3(Bn, 1), bz = L3(Bn, 2), ux = L3(Un, 0), uy = L3(Un, 1), uz = L3(Un, 2), tx = L3(Tn, 0), ty = L3(Tn, 1), tz = L3(Tn, 2);
      const px = L3(P, 0) + bx * cv * rw * 0.9 + ux * sv * rh * 0.86, py = L3(P, 1) + by * cv * rw * 0.9 + uy * sv * rh * 0.86, pz = L3(P, 2) + bz * cv * rw * 0.9 + uz * sv * rh * 0.86;
      let nx = bx * cv / rw + ux * sv / rh, ny = by * cv / rw + uy * sv / rh, nz = bz * cv / rw + uz * sv / rh;
      const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      let xx = ny * tz - nz * ty, xy = nz * tx - nx * tz, xz = nx * ty - ny * tx; const xl = Math.hypot(xx, xy, xz) || 1; xx /= xl; xy /= xl; xz /= xl;
      const zx = xy * nz - xz * ny, zy = xz * nx - xx * nz, zz = xx * ny - xy * nx;
      const s = r * 0.4 * (sp.s < 0.08 ? 0.6 : 1), sh = s * 0.75;
      const o = (a.index * SPA + k) * 16;
      im[o] = xx * s; im[o + 1] = xy * s; im[o + 2] = xz * s; im[o + 3] = 0;
      im[o + 4] = nx * sh; im[o + 5] = ny * sh; im[o + 6] = nz * sh; im[o + 7] = 0;
      im[o + 8] = zx * s; im[o + 9] = zy * s; im[o + 10] = zz * s; im[o + 11] = 0;
      im[o + 12] = px; im[o + 13] = py; im[o + 14] = pz; im[o + 15] = 1;
    }
  }
  const COS = new Float32Array(RV), SIN = new Float32Array(RV);
  for (let j = 0; j <= RS; j++) { COS[j] = Math.cos((j / RS) * TAU); SIN[j] = Math.sin((j / RS) * TAU); }

  /* ---------------- build merged hero meshes */
  const heroMeshes = heroB.build(mats, hero, true, true);
  for (const k of ['flame', 'lanternGlass', 'bottleG', 'bottleB', 'pearl']) if (heroMeshes[k]) heroMeshes[k].castShadow = false;
  env.build(mats, root, true, true);

  /* ===================================================================== FISH */
  const fishGeo = (() => {
    const body = new THREE.SphereGeometry(1, 14, 10); body.scale(0.16, 0.38, 1);
    const tail = new THREE.BufferGeometry();
    tail.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.85, 0, 0.42, -1.55, 0, -0.42, -1.55, 0, 0, -0.85, 0, -0.42, -1.55, 0, 0.42, -1.55], 3));
    tail.computeVertexNormals();
    const dors = new THREE.BufferGeometry();
    dors.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.3, 0.3, 0, 0.55, -0.2, 0, 0.3, -0.45, 0, 0.3, 0.3, 0, 0.3, -0.45, 0, 0.55, -0.2], 3));
    dors.computeVertexNormals();
    const g = mergeGeometries([prep(body), prep(tail), prep(dors)]);
    const p = g.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), z = p.getZ(i);
      let col = y > 0.05 ? [0.08, 0.2, 0.45] : [0.75, 0.8, 0.88];
      if (z < -0.8 || y > 0.32) col = [1.0, 0.75, 0.15];
      if (Math.abs(z - 0.1) < 0.12 && y > -0.2) col = [1.0, 0.85, 0.3];
      c.set(col, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    return g;
  })();
  const fishMat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.45, roughness: 0.35, envMap: T.env, envMapIntensity: 1.2, side: THREE.DoubleSide });
  fishMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      { float ph = float(gl_InstanceID) * 1.7; float bz = min(position.z, 0.3) - 0.3; transformed.x += sin(uTime * 14.0 + ph + position.z * 2.0) * bz * bz * 0.12; }`);
  };
  fishMat.customProgramCacheKey = () => 'sb-fish';
  mats.fish = fishMat;
  const fishes = [];
  const fishMesh = new THREE.InstancedMesh(fishGeo, fishMat, 22);
  fishMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); fishMesh.frustumCulled = false; fishMesh.castShadow = true; fishMesh.name = 'sb-fish';
  for (let i = 0; i < 22; i++) {
    const near = i < 7;
    fishes.push(near
      ? { c: V3(0.2, 2.6, 0.4), R: 0.9 + R() * 1.4, ry: 0.55 + R() * 0.3, h: (R() - 0.3) * 1.2, w: (0.35 + R() * 0.35) * (R() < 0.5 ? -1 : 1), a0: R() * TAU, ph: R() * TAU, s: 0.07 + R() * 0.04 }
      : { c: V3(-6, 4.2, -5), R: 1.2 + R() * 1.4, ry: 0.4, h: (R() - 0.5) * 1.4, w: 0.22, a0: (i / 15) * 1.2 + R() * 0.3, ph: R() * TAU, s: 0.09 + R() * 0.03 });
  }
  root.add(fishMesh);
  const _fm = new THREE.Matrix4(), _fp = V3(), _fq = V3(), _fx = V3(), _fy = V3(), _fz = V3();
  const fishPos = (f, t, out) => {
    const a = f.a0 + t * f.w + 0.6 * Math.sin(t * 0.5 + f.ph) + 1.1 * Math.pow(0.5 + 0.5 * Math.sin(t * 0.23 + f.ph * 2), 12) * Math.sign(f.w);
    return out.set(f.c.x + Math.cos(a) * f.R, f.c.y + f.h + 0.25 * Math.sin(t * 0.6 + f.ph), f.c.z + Math.sin(a) * f.R * f.ry);
  };

  /* ===================================================================== CRAB */
  const crab = new THREE.Group(); crab.name = 'sb-crab'; hero.add(crab);
  {
    const cm = std({ color: 0xc0391e, roughness: 0.55, envMapIntensity: 0.6, bumpMap: T.skinB, bumpScale: 2, emissive: 0x220500, emissiveIntensity: 0.5 });
    mats.crab = cm;
    const cb = new Bucket();
    cb.add('crab', new THREE.SphereGeometry(0.05, 20, 12), M([0, 0.032, 0], [0, 0, 0], [1, 0.45, 0.78]));
    for (const sx of [-1, 1]) {
      cb.add('crab', new THREE.CylinderGeometry(0.006, 0.008, 0.05, 6), M([sx * 0.045, 0.035, 0.035], [0.4, 0, sx * 1.0]));
      cb.add('crab', new THREE.SphereGeometry(0.018, 10, 8), M([sx * 0.07, 0.045, 0.05], [0, 0, 0], [1.4, 0.8, 1]));
      cb.add('crab', new THREE.ConeGeometry(0.008, 0.03, 6), M([sx * 0.085, 0.05, 0.07], [1.3, 0, 0]));
      cb.add('dark', new THREE.SphereGeometry(0.005, 6, 4), M([sx * 0.015, 0.052, 0.04]));
      for (let k = 0; k < 4; k++) {
        const z = 0.02 - k * 0.018;
        cb.add('crab', new THREE.CylinderGeometry(0.004, 0.004, 0.05, 5), M([sx * 0.065, 0.035, z], [0, 0, sx * -1.1]));
        cb.add('crab', new THREE.CylinderGeometry(0.0035, 0.0015, 0.045, 5), M([sx * 0.1, 0.018, z], [0, 0, sx * 0.5]));
      }
    }
    cb.build({ crab: cm, dark: mats.dark }, crab, true, true);
    crab.position.set(0.82, 0, 1.18);
  }

  /* ===================================================================== PARTICLES (marine snow) */
  const PN = opts.particles ?? 650;
  const pPos = new Float32Array(PN * 3), pVel = new Float32Array(PN * 3);
  for (let i = 0; i < PN; i++) {
    pPos[i * 3] = (R() - 0.5) * 30; pPos[i * 3 + 1] = R() * 12; pPos[i * 3 + 2] = (R() - 0.5) * 26 - 3;
    pVel[i * 3] = (R() - 0.5) * 0.05; pVel[i * 3 + 1] = -0.02 - R() * 0.05; pVel[i * 3 + 2] = (R() - 0.5) * 0.05;
  }
  const pGeo = new THREE.BufferGeometry(); pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3).setUsage(THREE.DynamicDrawUsage));
  const pMat = new THREE.PointsMaterial({ map: T.dot, size: 0.06, color: 0x9fd2ff, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
  mats.particles = pMat;
  const points = new THREE.Points(pGeo, pMat); points.frustumCulled = false; points.name = 'sb-snow'; root.add(points);

  /* ===================================================================== LIGHTS (3 local) */
  const spotTarget = new THREE.Object3D(); spotTarget.position.set(0, 0.45 * S, 0.1 * S); root.add(spotTarget);
  const spot = new THREE.SpotLight(0xd6ecff, opts.spotIntensity ?? 160, 0, 0.36, 0.85, 2);
  spot.position.set(0.9, 10.5, 2.0); spot.target = spotTarget; spot.name = 'sb-spot';
  if (opts.shadows !== false) {
    spot.castShadow = true; spot.shadow.mapSize.set(2048, 2048); spot.shadow.camera.near = 5; spot.shadow.camera.far = 14;
    spot.shadow.bias = -0.0004; spot.shadow.normalBias = 0.02; spot.shadow.radius = 3;
  }
  root.add(spot);
  const lantern = new THREE.PointLight(0xffb46a, opts.lanternIntensity ?? 5.5, 9, 2); lantern.name = 'sb-lantern';
  lantern.position.copy(V3(0, 0.15, 0).applyMatrix4(lanternM)); hero.add(lantern);
  const glow = new THREE.PointLight(0xffaa40, opts.glowIntensity ?? 3.2, 4, 2); glow.name = 'sb-chestglow';
  glow.position.set(0.0, 0.5, 0.24); hero.add(glow);

  // faint volumetric shaft from the spot
  const shaftMat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uColor: { value: new THREE.Color(0x5aa8ff) }, uStr: { value: opts.shaft ?? 0.16 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying float vH; varying vec3 vP;
      void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); vH = uv.y; vP = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uStr; uniform float uTime; varying vec3 vN; varying vec3 vV; varying float vH; varying vec3 vP;
      void main(){ float f = pow(abs(dot(normalize(vN), normalize(vV))), 2.2);
        float h = smoothstep(0.0, 0.4, vH) * smoothstep(1.0, 0.6, vH);
        float n = 0.7 + 0.3 * sin(vP.x * 2.3 + uTime * 0.4) * sin(vP.z * 1.7 - uTime * 0.31 + vP.y * 0.5);
        gl_FragColor = vec4(uColor * f * h * n * uStr, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  mats.shaft = shaftMat;
  {
    const sg = new THREE.CylinderGeometry(0.35, 2.6, 10.2, 40, 1, true); sg.translate(0, -5.1, 0);
    const shaft = new THREE.Mesh(sg, shaftMat); shaft.name = 'sb-shaft';
    shaft.position.copy(spot.position);
    const dir = spotTarget.position.clone().sub(spot.position).normalize();
    shaft.quaternion.setFromUnitVectors(V3(0, -1, 0), dir);
    shaft.renderOrder = 2; root.add(shaft);
  }

  /* ===================================================================== UPDATE */
  let lastT = 0;
  function update(dt = 0.016, t) {
    if (t === undefined) t = lastT + dt;
    lastT = t;
    U.uTime.value = t;
    skinU.uBreath.value = 0.035 * Math.sin(t * 1.25) + 0.012 * Math.sin(t * 2.7);
    for (const a of arms) updateArm(a, t);
    armGeo.attributes.position.needsUpdate = true; armGeo.attributes.normal.needsUpdate = true;
    suckers.instanceMatrix.needsUpdate = true;
    // siphon pulse + eye blinks / glances
    const sp = 1 + 0.12 * Math.sin(t * 1.25 + 0.6); siphonMesh.scale.set(sp, 1, sp);
    const bc = t % 5.3, blink = bc < 0.22 ? Math.sin((bc / 0.22) * PI) : 0;
    for (const e of eyes) {
      e.lid.rotation.x = lerp(-0.75, 1.25, blink);
      e.lower.rotation.x = PI + 0.3 - blink * 0.25;
      e.ball.rotation.y = 0.18 * Math.sin(t * 0.37 + e.e.sx) + 0.1 * Math.sin(t * 1.3);
      e.ball.rotation.x = 0.08 * Math.sin(t * 0.29);
    }
    // lantern flicker + chest glow
    const fl = 0.84 + 0.08 * Math.sin(t * 11.3) + 0.05 * Math.sin(t * 23.7 + 1.0) + 0.04 * Math.sin(t * 5.1);
    lantern.intensity = (opts.lanternIntensity ?? 5.5) * fl;
    glow.intensity = (opts.glowIntensity ?? 3.2) * (0.88 + 0.12 * Math.sin(t * 0.8));
    // fish
    for (let i = 0; i < fishes.length; i++) {
      const f = fishes[i];
      fishPos(f, t, _fp); fishPos(f, t + 0.05, _fq);
      _fz.subVectors(_fq, _fp).normalize(); _fx.crossVectors(V3UP, _fz).normalize(); _fy.crossVectors(_fz, _fx);
      _fm.makeBasis(_fx, _fy, _fz).scale(_fq.set(f.s, f.s, f.s)).setPosition(_fp);
      fishMesh.setMatrixAt(i, _fm);
    }
    fishMesh.instanceMatrix.needsUpdate = true;
    // crab scuttle
    const cc = (t % 9) / 9, mv = smooth(0.1, 0.35, cc) - smooth(0.6, 0.85, cc);
    crab.position.x = 0.8 + 0.16 * mv; crab.position.y = 0.003 * Math.abs(Math.sin(t * 18)) * (mv > 0.02 && mv < 0.98 ? 1 : 0);
    crab.rotation.y = -0.4 + 0.1 * Math.sin(t * 0.7);
    // marine snow
    for (let i = 0; i < PN; i++) {
      const o = i * 3;
      pPos[o] += (pVel[o] + 0.03 * Math.sin(t * 0.3 + i)) * dt; pPos[o + 1] += pVel[o + 1] * dt; pPos[o + 2] += pVel[o + 2] * dt;
      if (pPos[o + 1] < -0.2) pPos[o + 1] += 12;
      if (pPos[o] > 15) pPos[o] -= 30; else if (pPos[o] < -15) pPos[o] += 30;
    }
    pGeo.attributes.position.needsUpdate = true;
  }
  const V3UP = V3(0, 1, 0);
  update(0, 0);

  /* ===================================================================== API */
  function stats() {
    let tris = 0, draws = 0;
    root.traverse((o) => {
      if (!(o.isMesh || o.isPoints)) return;
      draws++;
      if (o.isPoints) return;
      const g = o.geometry, n = (g.index ? g.index.count : g.attributes.position.count) / 3;
      tris += n * (o.isInstancedMesh ? o.count : 1);
    });
    return { triangles: Math.round(tris), meshes: draws };
  }
  function dispose() {
    root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    for (const m of Object.values(mats)) m.dispose();
    eyeMat.dispose(); suckerMat.dispose(); skin.dispose();
    for (const t of Object.values(T)) t.dispose();
    for (const d of disposables) d.dispose();
    spot.shadow?.map?.dispose?.();
    root.removeFromParent();
  }
  void updaters;
  return {
    object: root,
    update,
    dispose,
    stats,
    lights: { spot, lantern, glow },
    camera: { position: V3(0, 5.2, 10.6), target: V3(0, 0.95, -0.3) },
  };
}
