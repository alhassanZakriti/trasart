/*!
 * SubScene — procedural 3D submarine scroll scene (Three.js r160)
 * Exterior approach → porthole dive → project corridor → bow-window exit → abyss.
 * No external assets: every mesh and texture is generated at runtime.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* ------------------------------------------------------------------ utils */
const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const easeOut = (t) => 1 - Math.pow(1 - clamp(t), 3);
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const FONT = '"Archivo Variable", "Archivo", "Arial Black", system-ui, sans-serif';

function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return { c, g: c.getContext('2d') }; }
function ctex(c, srgb = true, repeat = false) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
}
function merge(list) {
  const geos = list.map((g) => {
    let n = g.index ? g.toNonIndexed() : g.clone();
    for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k);
    if (!n.attributes.uv) n.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2));
    return n;
  });
  return mergeGeometries(geos, false);
}
/* 1D uniform Catmull-Rom over keyed values */
function crKeys(keys, p, get) {
  const n = keys.length;
  if (p <= keys[0].p) return get(keys[0]);
  if (p >= keys[n - 1].p) return get(keys[n - 1]);
  let i = 0; while (i < n - 2 && p > keys[i + 1].p) i++;
  const t = (p - keys[i].p) / (keys[i + 1].p - keys[i].p);
  const v0 = get(keys[Math.max(0, i - 1)]), v1 = get(keys[i]), v2 = get(keys[i + 1]), v3 = get(keys[Math.min(n - 1, i + 2)]);
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * v1) + (-v0 + v2) * t + (2 * v0 - 5 * v1 + 4 * v2 - v3) * t2 + (-v0 + 3 * v1 - 3 * v2 + v3) * t3);
}
function crVec(keys, p, out) {
  return out.set(crKeys(keys, p, (k) => k.v[0]), crKeys(keys, p, (k) => k.v[1]), crKeys(keys, p, (k) => k.v[2]));
}

/* ------------------------------------------------------- shared uniforms */
const U = {
  uTime: { value: 0 },
  uCaustic: { value: 1 },
  uCausticColor: { value: new THREE.Color(0.35, 0.75, 1.0) },
  uHoleC: { value: [V3(), V3()] },
  uHoleA: { value: [V3(0, 0, 1), V3(1, 0, 0)] },
  uHoleP: { value: [V3(0.78, -1.3, 0.4), V3(1.0, -0.5, 0.3)] },
};

const CAUSTIC_GLSL = /* glsl */`
float sCaustic(vec2 uv, float t){
  vec2 p = mod(uv * 6.28318, 6.28318) - 250.0;
  vec2 i = p; float c = 1.0; float inten = 0.005;
  for (int n = 0; n < 4; n++) {
    float tt = t * (1.0 - (3.5 / float(n + 1)));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    vec2 dv = vec2(sin(i.x + tt), cos(i.y + tt)) / inten;
    dv = sign(dv) * max(abs(dv), vec2(1e-3));
    c += 1.0 / max(length(vec2(p.x / dv.x, p.y / dv.y)), 1e-3);
  }
  c /= 4.0; c = 1.17 - pow(max(c, 0.0), 1.4);
  return clamp(pow(abs(c), 8.0), 0.0, 2.0);
}`;

/** Patch a standard/physical material with caustics, holes (discard) and/or screen scanlines. */
function patch(mat, { caustic = false, hole = false, scan = false }) {
  const key = `sub-${caustic ? 1 : 0}${hole ? 1 : 0}${scan ? 1 : 0}`;
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'varying vec3 vSWP;\nvarying vec3 vSWN;\n' + sh.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
       vSWP = (modelMatrix * vec4(transformed, 1.0)).xyz;
       vSWN = normalize(mat3(modelMatrix) * objectNormal);`);
    let head = `varying vec3 vSWP;\nvarying vec3 vSWN;\nuniform float uTime;\nuniform float uCaustic;\nuniform vec3 uCausticColor;\nuniform vec3 uHoleC[2];\nuniform vec3 uHoleA[2];\nuniform vec3 uHoleP[2];\n`;
    if (caustic) head += CAUSTIC_GLSL + "\n";
    let fs = head + sh.fragmentShader;
    if (hole) {
      fs = fs.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        for (int hi = 0; hi < 2; hi++) {
          vec3 hd = vSWP - uHoleC[hi];
          float ha = dot(hd, uHoleA[hi]);
          if (length(hd - uHoleA[hi] * ha) < uHoleP[hi].x && ha > uHoleP[hi].y && ha < uHoleP[hi].z) discard;
        }`);
    }
    if (caustic) {
      fs = fs.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          float cz = sCaustic(vSWP.xz * 0.075 + vec2(uTime * 0.004, 0.0), uTime * 0.55);
          float cz2 = sCaustic(vSWP.xz * 0.11 + vec2(3.1, 1.7), uTime * 0.4 + 2.0);
          float up = clamp(vSWN.y * 0.65 + 0.35, 0.0, 1.0);
          totalEmissiveRadiance += uCausticColor * (cz * 0.7 + cz2 * 0.5) * up * up * uCaustic * (0.25 + diffuseColor.rgb);
        }`);
    }
    if (scan) {
      fs = fs.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          float sl = 0.94 + 0.06 * sin(vEmissiveMapUv.y * 1100.0);
          float band = 1.0 - smoothstep(0.0, 0.06, abs(fract(vEmissiveMapUv.y * 0.8 - uTime * 0.11) - 0.5));
          float flick = 0.985 + 0.015 * sin(uTime * 37.0 + vSWP.x * 3.0);
          totalEmissiveRadiance *= (sl + band * 0.22) * flick;
        }`);
    }
    sh.fragmentShader = fs;
  };
  return mat;
}

/* ------------------------------------------------------------- textures */
function hullTextures() {
  const W = 1024, H = 2048, R = rng(7);
  const { c, g } = canvas(W, H); const { c: bc, g: bg } = canvas(W, H);
  // paint by angle: u -> up = -sin(2πu)
  const grad = g.createLinearGradient(0, 0, W, 0);
  const top = new THREE.Color('#0a3bc4'), mid = new THREE.Color('#06208a'), bot = new THREE.Color('#020c3c'), keel = new THREE.Color('#02040f');
  for (let k = 0; k <= 96; k++) {
    const u = k / 96, up = -Math.sin(TAU * u);
    const col = new THREE.Color();
    if (up > 0.05) col.copy(mid).lerp(top, ss(0.05, 0.75, up));
    else if (up > -0.55) col.copy(bot).lerp(mid, ss(-0.55, 0.05, up));
    else col.copy(keel).lerp(bot, ss(-0.95, -0.55, up));
    grad.addColorStop(u, '#' + col.getHexString());
  }
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  bg.fillStyle = '#808080'; bg.fillRect(0, 0, W, H);
  // boot-top stripes (cyan + white) slightly below the equator
  const us = [Math.asin(0.16) / TAU, 0.5 - Math.asin(0.16) / TAU];
  for (const u of us) {
    const x = u * W;
    g.fillStyle = '#00ccff'; g.fillRect(x - 3, 0, 6, H);
    g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillRect(x + (u < 0.25 ? 9 : -11), 0, 2, H);
  }
  // panel seams
  const rows = 20, cols = 16;
  for (let r = 0; r <= rows; r++) {
    const y = Math.round((r / rows) * H);
    g.fillStyle = 'rgba(0,0,10,0.38)'; g.fillRect(0, y - 1, W, 2);
    g.fillStyle = 'rgba(160,200,255,0.10)'; g.fillRect(0, y + 1, W, 1);
    bg.fillStyle = '#303030'; bg.fillRect(0, y - 1, W, 3);
    // rivets along seam
    for (let x = 4; x < W; x += 11) {
      bg.fillStyle = '#e8e8e8'; bg.beginPath(); bg.arc(x, y + 6, 1.7, 0, TAU); bg.fill(); bg.beginPath(); bg.arc(x, y - 6, 1.7, 0, TAU); bg.fill();
      g.fillStyle = 'rgba(190,215,255,0.22)'; g.fillRect(x - 1, y + 5, 2, 2); g.fillRect(x - 1, y - 7, 2, 2);
    }
  }
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * 0.5;
    for (let k = 0; k < cols; k++) {
      const x = Math.round(((k + off) / cols) * W);
      const y0 = (r / rows) * H, y1 = ((r + 1) / rows) * H;
      g.fillStyle = 'rgba(0,0,10,0.32)'; g.fillRect(x - 1, y0, 2, y1 - y0);
      bg.fillStyle = '#383838'; bg.fillRect(x - 1, y0, 3, y1 - y0);
      for (let y = y0 + 6; y < y1; y += 11) { bg.fillStyle = '#e0e0e0'; bg.beginPath(); bg.arc(x + 6, y, 1.5, 0, TAU); bg.fill(); }
      // panel tone variation
      g.fillStyle = `rgba(${R() < 0.5 ? '0,0,0' : '120,170,255'},${(R() * 0.06).toFixed(3)})`;
      g.fillRect(x + 1, y0 + 1, W / cols - 2, y1 - y0 - 2);
    }
  }
  // grime / streaks / scratches
  for (let i = 0; i < 1600; i++) {
    const x = R() * W, y = R() * H, s = R() * 30 + 4;
    g.fillStyle = `rgba(0,4,20,${(R() * 0.08).toFixed(3)})`; g.beginPath(); g.ellipse(x, y, s * 1.6, s, 0, 0, TAU); g.fill();
  }
  for (let i = 0; i < 380; i++) {
    const x = R() * W, y = R() * H, l = R() * 90 + 20;
    g.strokeStyle = `rgba(170,210,255,${(R() * 0.12).toFixed(3)})`; g.lineWidth = 0.8;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * l, y + (R() - 0.5) * 10); g.stroke();
  }
  const id = bg.getImageData(0, 0, W, H), d = id.data;
  for (let i = 0; i < d.length; i += 4) { const n = (R() - 0.5) * 14; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  bg.putImageData(id, 0, 0);
  const map = ctex(c), bump = ctex(bc, false);
  return { map, bump };
}

function panelTexture() { // 1 unit = 1 tile, for extrude uvs (sail / fins)
  const S = 512, R = rng(3); const { c, g } = canvas(S, S);
  g.fillStyle = '#7f7f7f'; g.fillRect(0, 0, S, S);
  g.fillStyle = '#383838'; g.fillRect(0, 0, S, 3); g.fillRect(0, 0, 3, S); g.fillRect(0, S / 2, S, 2);
  for (let x = 8; x < S; x += 16) { g.fillStyle = '#e6e6e6'; g.beginPath(); g.arc(x, 9, 2, 0, TAU); g.fill(); g.beginPath(); g.arc(x, S / 2 + 8, 2, 0, TAU); g.fill(); }
  for (let y = 8; y < S; y += 16) { g.beginPath(); g.arc(9, y, 2, 0, TAU); g.fill(); }
  const id = g.getImageData(0, 0, S, S), d = id.data;
  for (let i = 0; i < d.length; i += 4) { const n = (R() - 0.5) * 18; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(id, 0, 0);
  return ctex(c, false, true);
}

function corridorTextures() {
  const W = 2048, H = 512, R = rng(11);
  const { c, g } = canvas(W, H); const { c: bc, g: bg } = canvas(W, H);
  g.fillStyle = '#1a2130'; g.fillRect(0, 0, W, H);
  bg.fillStyle = '#808080'; bg.fillRect(0, 0, W, H);
  // panels: around (x) 28 panels, along (y) 2 panels per repeat
  const PX = 28;
  for (let i = 0; i < PX; i++) for (let j = 0; j < 2; j++) {
    const x0 = (i / PX) * W, y0 = (j / 2) * H, w = W / PX, h = H / 2;
    const u = (i + 0.5) / PX, up = -Math.sin(TAU * u);
    const base = up < -0.55 ? [24, 26, 32] : up > 0.75 ? [20, 24, 34] : [34 + R() * 6, 40 + R() * 6, 54 + R() * 8];
    g.fillStyle = `rgb(${base[0] | 0},${base[1] | 0},${base[2] | 0})`; g.fillRect(x0 + 3, y0 + 3, w - 6, h - 6);
    const gr = g.createLinearGradient(0, y0, 0, y0 + h); gr.addColorStop(0, 'rgba(255,255,255,0.05)'); gr.addColorStop(1, 'rgba(0,0,0,0.12)');
    g.fillStyle = gr; g.fillRect(x0 + 3, y0 + 3, w - 6, h - 6);
    bg.fillStyle = '#2a2a2a'; bg.strokeStyle = '#2a2a2a'; bg.lineWidth = 6; bg.strokeRect(x0 + 1, y0 + 1, w - 2, h - 2);
    bg.fillStyle = '#9a9a9a'; bg.fillRect(x0 + 10, y0 + 10, w - 20, h - 20);
    for (let k = 0; k < 4; k++) { // corner rivets
      const rx = x0 + (k % 2 ? w - 12 : 12), ry = y0 + (k < 2 ? 12 : h - 12);
      bg.fillStyle = '#f0f0f0'; bg.beginPath(); bg.arc(rx, ry, 3, 0, TAU); bg.fill();
      g.fillStyle = 'rgba(200,210,230,0.35)'; g.beginPath(); g.arc(rx, ry, 2.5, 0, TAU); g.fill();
    }
  }
  // hazard stripes low on the walls (near floor line)
  for (const u of [0.25 - 0.115, 0.25 + 0.115]) {
    const x = u * W;
    g.save(); g.beginPath(); g.rect(x - 18, 0, 36, H); g.clip();
    for (let y = -40; y < H + 40; y += 28) { g.fillStyle = '#c99a1a'; g.beginPath(); g.moveTo(x - 18, y); g.lineTo(x + 18, y + 18); g.lineTo(x + 18, y + 32); g.lineTo(x - 18, y + 14); g.fill(); }
    g.restore();
  }
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(0,0,0,${(R() * 0.06).toFixed(3)})`; g.beginPath(); g.arc(R() * W, R() * H, R() * 18 + 2, 0, TAU); g.fill(); }
  const id = bg.getImageData(0, 0, W, H), d = id.data;
  for (let i = 0; i < d.length; i += 4) { const n = (R() - 0.5) * 10; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  bg.putImageData(id, 0, 0);
  return { map: ctex(c, true, true), bump: ctex(bc, false, true) };
}

function gratingTextures() {
  const S = 256; const { c, g } = canvas(S, S); const { c: ac, g: ag } = canvas(S, S);
  g.fillStyle = '#5a6272'; g.fillRect(0, 0, S, S);
  ag.fillStyle = '#fff'; ag.fillRect(0, 0, S, S);
  ag.fillStyle = '#000';
  for (let y = 0; y < 4; y++) for (let x = 0; x < 2; x++) ag.fillRect(x * 128 + 10, y * 64 + 10, 108, 44);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 2; x++) { g.fillStyle = '#7d8696'; g.fillRect(x * 128 + 6, y * 64 + 6, 116, 3); }
  for (let i = 0; i < 200; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.2})`; g.fillRect(Math.random() * S, Math.random() * S, 3, 3); }
  return { map: ctex(c, true, true), alpha: ctex(ac, false, true) };
}

function radialTex(inner = 'rgba(255,255,255,1)', mid = 'rgba(255,255,255,0.25)') {
  const S = 256; const { c, g } = canvas(S, S);
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, inner); gr.addColorStop(0.25, mid); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  return ctex(c);
}

function hatchTexture() {
  const S = 512; const { c, g } = canvas(S, S);
  g.fillStyle = '#141a26'; g.fillRect(0, 0, S, S);
  g.strokeStyle = '#2b3446'; g.lineWidth = 18; g.beginPath(); g.arc(S / 2, S / 2, 170, 0, TAU); g.stroke();
  g.fillStyle = '#1e2534'; g.beginPath(); g.arc(S / 2, S / 2, 160, 0, TAU); g.fill();
  g.strokeStyle = '#8a6a2a'; g.lineWidth = 10; g.beginPath(); g.arc(S / 2, S / 2, 60, 0, TAU); g.stroke();
  for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU + 0.4; g.beginPath(); g.moveTo(S / 2, S / 2); g.lineTo(S / 2 + Math.cos(a) * 60, S / 2 + Math.sin(a) * 60); g.stroke(); }
  for (let k = 0; k < 24; k++) { const a = (k / 24) * TAU; g.fillStyle = '#5b667c'; g.beginPath(); g.arc(S / 2 + Math.cos(a) * 190, S / 2 + Math.sin(a) * 190, 5, 0, TAU); g.fill(); }
  g.fillStyle = '#00ccff'; g.font = `700 semi-expanded 20px ${FONT}`; g.textAlign = 'center'; g.fillText('HATCH 02 · AFT', S / 2, 470);
  return ctex(c);
}

function signTexture(lines, w = 1024, h = 256) {
  const { c, g } = canvas(w, h);
  g.fillStyle = '#05070d'; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(0,204,255,0.6)'; g.lineWidth = 4; g.strokeRect(10, 10, w - 20, h - 20);
  g.fillStyle = '#00ccff'; g.font = `800 semi-expanded ${Math.round(h * 0.32)}px ${FONT}`; g.textBaseline = 'middle'; g.textAlign = 'left';
  g.fillText(lines[0], 48, h * 0.42);
  g.fillStyle = 'rgba(255,255,255,0.6)'; g.font = `600 semi-expanded ${Math.round(h * 0.13)}px ${FONT}`; g.fillText(lines[1] || '', 50, h * 0.76);
  return ctex(c);
}

function drawScreen(cnv, proj, i, n, img) {
  const g = cnv.getContext('2d'); const W = cnv.width, H = cnv.height;
  g.clearRect(0, 0, W, H);
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0a55ff'); bg.addColorStop(0.55, '#0222a0'); bg.addColorStop(1, '#000e4e');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  if (img) {
    const s = Math.max(W / img.width, H / img.height), iw = img.width * s, ih = img.height * s;
    g.drawImage(img, (W - iw) / 2, (H - ih) / 2, iw, ih);
    const ov = g.createLinearGradient(0, H * 0.25, 0, H); ov.addColorStop(0, 'rgba(0,14,78,0)'); ov.addColorStop(1, 'rgba(0,8,40,0.9)');
    g.fillStyle = ov; g.fillRect(0, 0, W, H);
  } else {
    const rg = g.createRadialGradient(W * 0.82, H * 0.15, 0, W * 0.82, H * 0.15, W * 0.6);
    rg.addColorStop(0, 'rgba(0,204,255,0.55)'); rg.addColorStop(1, 'rgba(0,204,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(255,255,255,0.07)'; g.lineWidth = 1;
    for (let x = 0; x < W; x += 48) { g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, H); g.stroke(); }
    for (let y = 0; y < H; y += 48) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(W, y + 0.5); g.stroke(); }
    // big ghost index
    g.fillStyle = 'rgba(255,255,255,0.06)'; g.font = `800 semi-expanded ${H * 0.72}px ${FONT}`; g.textAlign = 'right'; g.textBaseline = 'alphabetic';
    g.fillText(String(i + 1).padStart(2, '0'), W - 30, H * 0.78);
  }
  // header
  g.textAlign = 'left'; g.textBaseline = 'top';
  g.fillStyle = '#00ccff'; g.font = `600 semi-expanded 26px ${FONT}`;
  g.fillText(`${String(i + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}`, 56, 50);
  g.textAlign = 'right'; g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillText(String(proj.year || ''), W - 56, 50);
  // title (auto-fit, wrapped)
  const title = String(proj.title || 'Untitled').toUpperCase();
  g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = '#ffffff';
  let size = 112, lines;
  const wrap = (sz) => {
    g.font = `800 semi-expanded ${sz}px ${FONT}`;
    const words = title.split(/\s+/); const out = []; let cur = '';
    for (const w of words) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width > W - 112 && cur) { out.push(cur); cur = w; } else cur = t; }
    if (cur) out.push(cur); return out;
  };
  for (;;) { lines = wrap(size); const wide = Math.max(...lines.map((l) => g.measureText(l).width)); if ((lines.length <= 3 && wide <= W - 112) || size < 40) break; size -= 6; }
  const lh = size * 1.02; let y = H - 150 - (lines.length - 1) * lh;
  g.shadowColor = 'rgba(0,10,60,0.6)'; g.shadowBlur = 24;
  for (const l of lines) { g.fillText(l, 54, y); y += lh; }
  g.shadowBlur = 0;
  // type pill
  const type = String(proj.type || 'Project').toUpperCase();
  g.font = `600 semi-expanded 24px ${FONT}`; const tw = g.measureText(type).width;
  g.strokeStyle = '#00ccff'; g.lineWidth = 2;
  const px = 56, py = H - 96, ph = 46;
  g.beginPath(); g.roundRect ? g.roundRect(px, py, tw + 44, ph, 23) : g.rect(px, py, tw + 44, ph); g.stroke();
  g.fillStyle = '#00ccff'; g.textBaseline = 'middle'; g.fillText(type, px + 22, py + ph / 2 + 1);
  g.textAlign = 'right'; g.fillStyle = '#ffffff'; g.fillText('OPEN  \u2197', W - 56, py + ph / 2 + 1);
  // corner brackets
  g.strokeStyle = 'rgba(0,204,255,0.9)'; g.lineWidth = 4; const b = 34, m = 22;
  [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]].forEach(([x, yy, sx, sy]) => {
    g.beginPath(); g.moveTo(x, yy + sy * b); g.lineTo(x, yy); g.lineTo(x + sx * b, yy); g.stroke();
  });
  // scanlines + vignette
  g.fillStyle = 'rgba(0,0,0,0.13)'; for (let yy = 0; yy < H; yy += 4) g.fillRect(0, yy, W, 1.5);
  const vg = g.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.7);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,20,0.45)');
  g.fillStyle = vg; g.fillRect(0, 0, W, H);
}

/* --------------------------------------------------------------- shaders */
const BACKDROP_VS = `varying vec3 vDir;
void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vDir = normalize(wp.xyz - cameraPosition);
  gl_Position = projectionMatrix * viewMatrix * wp; gl_Position.z = gl_Position.w; }`;
const BACKDROP_FS = `varying vec3 vDir; uniform vec3 cTop; uniform vec3 cMid; uniform vec3 cBot; uniform float uTime; uniform float uRays;
void main(){
  float y = vDir.y;
  vec3 col = y > 0.0 ? mix(cMid, cTop, pow(clamp(y,0.0,1.0), 0.7)) : mix(cMid, cBot, pow(clamp(-y,0.0,1.0), 0.55));
  float ang = atan(vDir.x, vDir.z);
  float r = (sin(ang*11.0 + uTime*0.13)*0.5+0.5) * (sin(ang*17.0 - uTime*0.09 + 1.3)*0.5+0.5) * (sin(ang*5.0 + uTime*0.05)*0.5+0.5);
  col += cTop * 1.4 * pow(r, 1.5) * smoothstep(0.05, 0.85, y) * uRays;
  col += vec3(0.45,0.8,1.0) * pow(clamp(y,0.0,1.0), 7.0) * 1.2 * uRays;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const SNOW_VS = `attribute float aSize; attribute float aSeed;
uniform float uTime; uniform float uBox; uniform float uScale; uniform vec3 uCam; uniform float uDrift;
uniform vec3 uBO[2]; uniform vec3 uBD[2]; uniform float uBeam;
varying float vA; varying float vB;
void main(){
  vec3 p = position + vec3(sin(uTime*0.11 + aSeed*6.28)*0.6, -uTime*0.12*uDrift*(0.4+aSeed), cos(uTime*0.09 + aSeed*12.0)*0.6);
  p = mod(p - uCam + uBox*0.5, uBox) - uBox*0.5 + uCam;
  float b = 0.0;
  for (int i=0;i<2;i++){ vec3 d = p - uBO[i]; float a = dot(d, uBD[i]); float pr = length(d - uBD[i]*a);
    b += a > 0.0 ? (1.0 - smoothstep(0.05*a, 0.24*a + 0.2, pr)) * exp(-a*0.05) : 0.0; }
  vB = 1.0 + b * uBeam * 5.0;
  vec4 mv = modelViewMatrix * vec4(p,1.0);
  gl_Position = projectionMatrix * mv;
  float d = -mv.z;
  gl_PointSize = clamp(aSize * uScale / max(d, 0.1), 0.0, 48.0);
  vA = (1.0 - smoothstep(uBox*0.15, uBox*0.5, d)) * smoothstep(0.15, 1.2, d);
}`;
const SNOW_FS = `uniform vec3 uColor; uniform float uOpacity; varying float vA; varying float vB;
void main(){ float d = length(gl_PointCoord - 0.5); float a = 1.0 - smoothstep(0.0, 0.5, d);
  gl_FragColor = vec4(uColor * vB, a * a * vA * uOpacity); }`;

const BUB_VS = `attribute float aSize; attribute float aLife; uniform float uScale; varying float vA;
void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uScale / max(-mv.z,0.1), 0.0, 64.0); vA = smoothstep(0.0,0.1,aLife) * (1.0 - smoothstep(0.6,1.0,aLife)); }`;
const BUB_FS = `uniform float uOpacity; varying float vA;
void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c);
  float ring = (1.0 - smoothstep(0.42,0.5,d)) * (0.18 + 0.82*smoothstep(0.28,0.46,d));
  float hl = 1.0 - smoothstep(0.0,0.14,length(c - vec2(-0.16,-0.16)));
  gl_FragColor = vec4(vec3(0.75,0.92,1.0), (ring + hl) * vA * uOpacity); }`;

const BIO_VS = `attribute float aSeed; uniform float uTime; uniform float uScale; varying float vA;
void main(){ vec3 p = position + vec3(sin(uTime*0.2+aSeed*30.0), cos(uTime*0.17+aSeed*20.0), sin(uTime*0.13+aSeed*9.0))*0.4;
  vec4 mv = modelViewMatrix * vec4(p,1.0); gl_Position = projectionMatrix * mv;
  float tw = 0.5 + 0.5*sin(uTime*(0.6+aSeed*2.2) + aSeed*50.0);
  gl_PointSize = clamp((0.05 + aSeed*0.08) * uScale / max(-mv.z,0.1), 1.0, 20.0);
  vA = tw*tw * (1.0 - smoothstep(20.0, 90.0, -mv.z)); }`;
const BIO_FS = `uniform vec3 uColor; uniform float uOpacity; varying float vA;
void main(){ float d = length(gl_PointCoord-0.5); float a = 1.0 - smoothstep(0.0,0.5,d); gl_FragColor = vec4(uColor*3.0, a*a*vA*uOpacity); }`;

const BEAM_VS = `varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main(){ vUv = uv; vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.0); vV = normalize(-mv.xyz); vP = position;
  gl_Position = projectionMatrix*mv; }`;
const BEAM_FS = `uniform vec3 uColor; uniform float uInt; uniform float uTime; varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main(){ float f = abs(dot(normalize(vN), normalize(vV)));
  float along = vUv.y; float a = pow(along, 1.9) * pow(f, 2.0);
  a *= 0.82 + 0.18*sin(vP.y*1.7 - uTime*1.3 + sin(vP.x*3.0)*2.0);
  gl_FragColor = vec4(uColor, a * uInt); }`;

const SHAFT_VS = `varying vec2 vUv; varying float vD; void main(){ vUv = uv; vec4 mv = modelViewMatrix*vec4(position,1.0); vD = -mv.z; gl_Position = projectionMatrix*mv; }`;
const SHAFT_FS = `uniform float uOpacity; uniform float uTime; uniform float uSeed; varying vec2 vUv; varying float vD;
void main(){ float x = abs(vUv.x - 0.5)*2.0; float edge = pow(clamp(1.0 - x, 0.0, 1.0), 2.5);
  float v = pow(clamp(vUv.y, 0.0, 1.0), 1.6) * smoothstep(0.0, 0.25, vUv.y);
  float fl = 0.7 + 0.3*sin(uTime*0.4 + uSeed*10.0 + vUv.y*3.0);
  float near = smoothstep(2.0, 10.0, vD) * (1.0 - smoothstep(40.0, 120.0, vD));
  gl_FragColor = vec4(vec3(0.45,0.78,1.0), edge * v * fl * near * uOpacity); }`;

/* scrubs NaN/Inf (a single bad pixel would otherwise smear into blocks through the bloom mip chain) */
const SANITIZE_SHADER = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec4 c = texture2D(tDiffuse, vUv);
    if (any(isnan(c)) || any(isinf(c))) c = vec4(0.0, 0.0, 0.0, 1.0);
    gl_FragColor = vec4(clamp(c.rgb, 0.0, 64.0), 1.0); }`,
};

const FINAL_SHADER = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uVig: { value: 0.9 }, uWarp: { value: 1 }, uGrain: { value: 0.035 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; uniform vec2 uRes; uniform float uVig; uniform float uWarp; uniform float uGrain; varying vec2 vUv;
  void main(){ vec2 uv = vUv;
    uv += vec2(sin(uv.y*18.0 + uTime*0.9), cos(uv.x*14.0 + uTime*0.7)) * 0.0011 * uWarp;
    vec2 c = uv - 0.5; float r = dot(c,c);
    vec2 off = c * 0.0022;
    vec3 col = vec3(texture2D(tDiffuse, uv + off).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - off).b);
    col *= 1.0 - uVig * r * 1.25;
    float n = fract(sin(dot(vUv*uRes + fract(uTime)*91.0, vec2(12.9898,78.233))) * 43758.5453);
    col += (n - 0.5) * uGrain;
    gl_FragColor = vec4(max(col, 0.0), 1.0); }`,
};

/* ------------------------------------------------------------- constants */
const HULL_R = 2.6;
const CORR_R = 1.6, CX0 = -9.0, CX1 = 12.4;
const EYE = 0.25, FLOOR_Y = -1.22;
const PORT = { x: -7.6, y: 0.2, r: 0.78 };
const BOW_X = 13.12, BOW_WIN_R = 1.0;
const FRAME_W = 1.5, FRAME_H = 0.94, FRAME_Y = 0.22, FRAME_Z = 1.34;

const DEFAULT_PROJECTS = [
  { title: 'Abyssal Commerce', year: 2026, type: 'Web App', cover: null },
  { title: 'Tidal Motion Reel', year: 2025, type: 'Video', cover: null },
  { title: 'Coral Identity System', year: 2025, type: 'Design', cover: null },
  { title: 'Sonar Dashboard', year: 2024, type: 'Web App', cover: null },
  { title: 'Pressure — Short Film', year: 2024, type: 'Video', cover: null },
  { title: 'Bathyal Type Foundry', year: 2023, type: 'Design', cover: null },
];

/* ======================================================================= */
const state = { ready: false };

function hullProfile() {
  const ctrl = [
    [-16.2, 0.0], [-16.0, 0.2], [-15.5, 0.36], [-15.0, 0.46], [-14.2, 0.8], [-13.0, 1.28], [-11.5, 1.82], [-10.0, 2.26],
    [-8.5, 2.52], [-7.0, 2.6], [0, 2.6], [7.0, 2.6], [8.8, 2.52], [10.4, 2.32], [11.6, 2.08], [12.5, 1.88], [13.0, 1.76],
  ];
  const curve = new THREE.SplineCurve(ctrl.map(([x, r]) => new THREE.Vector2(x, r)));
  const pts = curve.getSpacedPoints(150);
  pts.push(new THREE.Vector2(13.07, 1.69), new THREE.Vector2(BOW_X, 1.56), new THREE.Vector2(BOW_X, 1.2), new THREE.Vector2(BOW_X, 0.6), new THREE.Vector2(BOW_X, 0.0));
  const samples = pts.map((v) => [v.x, Math.max(0, v.y)]);
  const R = (x) => {
    for (let i = 0; i < samples.length - 1; i++) {
      const [x0, r0] = samples[i], [x1, r1] = samples[i + 1];
      if (x >= x0 && x <= x1) return x1 === x0 ? r0 : lerp(r0, r1, (x - x0) / (x1 - x0));
    }
    return 0;
  };
  // Lathe expects (radius, height)
  const lathe = samples.map(([x, r]) => new THREE.Vector2(r, x));
  return { lathe, R };
}

function sailHalfWidth(s, W = 0.55) {
  if (s > 0.7) return W * Math.sqrt(Math.max(0, 1 - ((s - 0.7) / 0.3) ** 2));
  return W * (1 - ((0.7 - s) / 0.7) ** 2);
}

function build(S) {
  const { scene, renderer } = S;
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const sub = new THREE.Group(); scene.add(sub); S.sub = sub;
  S.extMats = []; S.intMats = [];

  /* ---------- hull */
  const { lathe, R } = hullProfile(); S.R = R;
  const hullGeo = new THREE.LatheGeometry(lathe, 128);
  hullGeo.rotateZ(-Math.PI / 2);
  const ht = hullTextures(); ht.map.anisotropy = maxAniso;
  const hullMat = patch(new THREE.MeshPhysicalMaterial({
    color: 0xffffff, map: ht.map, bumpMap: ht.bump, bumpScale: 1.2, roughnessMap: ht.bump, metalness: 0.5, roughness: 0.85,
    clearcoat: 0.65, clearcoatRoughness: 0.22, envMapIntensity: 0.8,
  }), { caustic: true, hole: true });
  const hull = new THREE.Mesh(hullGeo, hullMat); sub.add(hull);

  const pTex = panelTexture(); pTex.repeat.set(0.9, 0.9);
  const sailMat = patch(new THREE.MeshPhysicalMaterial({ color: 0x0b3fd4, bumpMap: pTex, bumpScale: 1.0, metalness: 0.5, roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.3 }), { caustic: true });
  const darkMat = patch(new THREE.MeshPhysicalMaterial({ color: 0x041250, bumpMap: pTex, bumpScale: 0.8, metalness: 0.6, roughness: 0.45, clearcoat: 0.4 }), { caustic: true });
  const gunMat = new THREE.MeshStandardMaterial({ color: 0x1b2230, metalness: 0.9, roughness: 0.32 });

  /* ---------- sail (conning tower) */
  const SL = 4.4, SX = 3.5, SY = 2.25, SH = 2.35;
  const shape = new THREE.Shape();
  const N = 40;
  for (let i = 0; i <= N; i++) { const s = i / N; const x = -SL / 2 + SL * s; const y = sailHalfWidth(s); i ? shape.lineTo(x, y) : shape.moveTo(x, y); }
  for (let i = N; i >= 0; i--) { const s = i / N; shape.lineTo(-SL / 2 + SL * s, -sailHalfWidth(s)); }
  const sailGeo = new THREE.ExtrudeGeometry(shape, { depth: SH, bevelEnabled: true, bevelThickness: 0.14, bevelSize: 0.08, bevelSegments: 4, curveSegments: 8 });
  sailGeo.rotateX(-Math.PI / 2);
  const sail = new THREE.Mesh(sailGeo, sailMat); sail.position.set(SX, SY, 0); sub.add(sail);
  // sail planes + bow planes + masts (dark)
  const planes = [];
  const sp = new THREE.BoxGeometry(1.0, 0.07, 1.25); sp.translate(SX + 0.9, SY + 1.65, 0.55 + 0.08 + 0.62); planes.push(sp);
  const sp2 = sp.clone(); sp2.translate(0, 0, -2 * (0.55 + 0.08 + 0.62)); planes.push(sp2);
  for (const sgn of [1, -1]) { const bp = new THREE.BoxGeometry(1.3, 0.08, 1.4); bp.translate(9.4, 0.55, sgn * (R(9.4) - 0.05 + 0.65)); planes.push(bp); }
  const m1 = new THREE.CylinderGeometry(0.045, 0.06, 0.9, 10); m1.translate(SX + 1.0, SY + SH + 0.5, 0); planes.push(m1);
  const m2 = new THREE.CylinderGeometry(0.07, 0.08, 0.55, 10); m2.translate(SX + 0.2, SY + SH + 0.3, 0); planes.push(m2);
  const m3 = new THREE.BoxGeometry(0.5, 0.1, 0.12); m3.translate(SX + 0.2, SY + SH + 0.6, 0); planes.push(m3);
  // cruciform tail fins
  const fs = new THREE.Shape(); fs.moveTo(-14.5, 0); fs.lineTo(-10.6, 0); fs.lineTo(-12.4, 2.85); fs.lineTo(-14.1, 2.9); fs.lineTo(-14.5, 0);
  const fg = new THREE.ExtrudeGeometry(fs, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2 }); fg.translate(0, 0, -0.05);
  for (let k = 0; k < 4; k++) { const f = fg.clone(); f.rotateX(k * Math.PI / 2 + Math.PI / 4 * 0); planes.push(f); }
  // pump-jet shroud
  const shp = []; for (let i = 0; i <= 24; i++) { const a = (i / 24) * TAU; shp.push(new THREE.Vector2(1.06 + Math.sin(a) * 0.07 * (Math.cos(a) > 0 ? 1 : 0.6), -15.3 + Math.cos(a) * 0.62)); }
  const shroud = new THREE.LatheGeometry(shp, 64); shroud.rotateZ(-Math.PI / 2); planes.push(shroud);
  const darkParts = new THREE.Mesh(merge(planes), darkMat); sub.add(darkParts);

  // propeller
  const blades = [];
  for (let k = 0; k < 7; k++) {
    const b = new THREE.BoxGeometry(0.045, 0.62, 0.34); b.translate(0, 0.66, 0); b.rotateY(0.65);
    const pa = b.attributes.position; for (let i = 0; i < pa.count; i++) { const y = pa.getY(i); pa.setZ(i, pa.getZ(i) * (1.2 - y * 0.5)); }
    b.rotateX((k / 7) * TAU); blades.push(b);
  }
  const prop = new THREE.Mesh(merge(blades), new THREE.MeshStandardMaterial({ color: 0x9aa4b8, metalness: 1, roughness: 0.25 }));
  prop.position.set(-15.35, 0, 0); sub.add(prop); S.prop = prop;

  /* ---------- emissive bits */
  const cyanEm = new THREE.MeshStandardMaterial({ color: 0x001018, emissive: 0x00ccff, emissiveIntensity: 3.2, roughness: 0.3 });
  const warmGlass = new THREE.MeshStandardMaterial({ color: 0x110a04, emissive: 0xffc98a, emissiveIntensity: 1.6, roughness: 0.08, metalness: 0.2 });
  S.cyanEm = cyanEm; S.warmGlass = warmGlass;
  const shroudRing = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.022, 8, 96), cyanEm); shroudRing.rotation.y = Math.PI / 2; shroudRing.position.x = -15.9; sub.add(shroudRing);
  // sail windows
  const winGeo = [];
  for (const sgn of [1, -1]) for (const s of [0.6, 0.7, 0.8, 0.88]) {
    const w = new THREE.PlaneGeometry(0.26, 0.17);
    const x = -SL / 2 + SL * s, hw = sailHalfWidth(s) + 0.085;
    const ds = 0.01, dw = (sailHalfWidth(s + ds) - sailHalfWidth(s - ds)) / (2 * ds * SL);
    w.rotateY(sgn > 0 ? -Math.atan(dw) : Math.PI + Math.atan(dw));
    w.translate(SX + x, SY + SH - 0.38, sgn * hw); winGeo.push(w);
  }
  const winMat = new THREE.MeshStandardMaterial({ color: 0x001a26, emissive: 0x7fe9ff, emissiveIntensity: 2.4, roughness: 0.1 });
  sub.add(new THREE.Mesh(merge(winGeo), winMat));

  // side porthole rows
  const rimM = [], glassM = [], cyanM = [];
  const tmp = new THREE.Object3D();
  for (const sgn of [1, -1]) for (let x = -5.6; x <= 8.2; x += 1.55) {
    if (sgn > 0 && Math.abs(x - PORT.x) < 1.4) continue;
    const y = 0.62, r = R(x), z = sgn * Math.sqrt(r * r - y * y);
    const n = V3(0, y, z).normalize();
    tmp.position.set(x, y, z).addScaledVector(n, 0.01); tmp.lookAt(tmp.position.clone().add(n)); tmp.updateMatrix();
    rimM.push(tmp.matrix.clone()); glassM.push(tmp.matrix.clone()); cyanM.push(tmp.matrix.clone());
  }
  const mkInst = (geo, mat, ms) => { const im = new THREE.InstancedMesh(geo, mat, ms.length); ms.forEach((m, i) => im.setMatrixAt(i, m)); sub.add(im); return im; };
  mkInst(new THREE.TorusGeometry(0.2, 0.05, 10, 28), gunMat, rimM);
  const gg = new THREE.CircleGeometry(0.19, 24); gg.translate(0, 0, -0.01); mkInst(gg, warmGlass, glassM);
  mkInst(new THREE.TorusGeometry(0.29, 0.012, 6, 32), cyanEm, cyanM);

  // keel lights (seen from below on exit)
  const keelM = [];
  for (let x = -9; x <= 10; x += 1.9) { tmp.position.set(x, -R(x) + 0.02, 0); tmp.rotation.set(0, 0, 0); tmp.scale.set(1, 1, 1); tmp.updateMatrix(); keelM.push(tmp.matrix.clone()); }
  mkInst(new THREE.SphereGeometry(0.06, 10, 6), cyanEm, keelM);
  for (const sgn of [1, -1]) {
    const km = [];
    for (let x = -8; x <= 9; x += 2.4) { const a = -1.1; const y = Math.sin(a) * R(x), z = sgn * Math.cos(a) * R(x); tmp.position.set(x, y, z); tmp.updateMatrix(); km.push(tmp.matrix.clone()); }
    mkInst(new THREE.SphereGeometry(0.045, 8, 6), cyanEm, km);
  }
  // nav / running lights
  const navGeo = new THREE.SphereGeometry(0.07, 12, 8);
  S.strobe = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xbff6ff, emissiveIntensity: 8 });
  const st = new THREE.Mesh(navGeo, S.strobe); st.position.set(SX + 1.0, SY + SH + 0.98, 0); sub.add(st);
  const runPos = [[11.2, 1.0, 1], [11.2, 1.0, -1], [-11.5, 1.95, 0], [0.5, 2.62, 0], [-4, 2.62, 0]];
  for (const [x, y, s] of runPos) { const m = new THREE.Mesh(navGeo, cyanEm); m.position.set(x, y, s ? s * Math.sqrt(Math.max(0, R(x) ** 2 - y * y)) : 0); m.scale.setScalar(0.8); sub.add(m); }

  /* ---------- main porthole */
  const pz = Math.sqrt(R(PORT.x) ** 2 - PORT.y ** 2);
  const portN = V3(0, PORT.y, pz).normalize();
  const portC = V3(PORT.x, PORT.y, pz);
  S.portLocal = portC.clone(); S.portN = portN.clone();
  const pg = new THREE.Group(); pg.position.copy(portC); pg.lookAt(portC.clone().add(portN)); sub.add(pg);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.13, 24, 96), gunMat); rim.position.z = 0.03; pg.add(rim);
  const rim2 = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.045, 12, 96), new THREE.MeshStandardMaterial({ color: 0x8a95aa, metalness: 1, roughness: 0.2 })); rim2.position.z = 0.1; pg.add(rim2);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.022, 8, 128), cyanEm); ring.position.z = 0.01; pg.add(ring);
  const boltM = []; for (let k = 0; k < 18; k++) { const a = (k / 18) * TAU; tmp.position.set(Math.cos(a) * 0.88, Math.sin(a) * 0.88, 0.15); tmp.rotation.set(Math.PI / 2, 0, 0); tmp.updateMatrix(); boltM.push(tmp.matrix.clone()); }
  const bolts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.035, 0.035, 0.05, 8), rim2.material, boltM.length); boltM.forEach((m, i) => bolts.setMatrixAt(i, m)); pg.add(bolts);
  const tun = new THREE.CylinderGeometry(PORT.r, PORT.r, 1.25, 48, 1, true); tun.rotateX(Math.PI / 2); tun.translate(0, 0, -0.55);
  pg.add(new THREE.Mesh(tun, new THREE.MeshStandardMaterial({ color: 0x232b3a, metalness: 0.85, roughness: 0.35, side: THREE.DoubleSide })));
  S.portGlass = new THREE.MeshPhysicalMaterial({ color: 0x9fd6ff, metalness: 0, roughness: 0.04, transparent: true, opacity: 0.14, clearcoat: 1, clearcoatRoughness: 0.02, depthWrite: false, envMapIntensity: 0.6 });
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.8, 64), S.portGlass); glass.position.z = -0.02; pg.add(glass); S.portGlassMesh = glass;
  S.portGroup = pg;

  /* ---------- bow window (exterior side) */
  const bowRim = new THREE.Mesh(new THREE.TorusGeometry(BOW_WIN_R + 0.06, 0.1, 20, 96), gunMat); bowRim.rotation.y = Math.PI / 2; bowRim.position.x = BOW_X + 0.02; sub.add(bowRim);
  const bowRing = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.025, 8, 128), cyanEm); bowRing.rotation.y = Math.PI / 2; bowRing.position.x = BOW_X + 0.005; sub.add(bowRing);
  const bowTun = new THREE.CylinderGeometry(BOW_WIN_R, BOW_WIN_R, BOW_X - CX1 + 0.05, 48, 1, true); bowTun.rotateZ(-Math.PI / 2); bowTun.translate((BOW_X + CX1) / 2, 0, 0);
  sub.add(new THREE.Mesh(bowTun, new THREE.MeshStandardMaterial({ color: 0x1c2333, metalness: 0.85, roughness: 0.35, side: THREE.DoubleSide, envMapIntensity: 0.5 })));
  S.bowGlass = new THREE.MeshPhysicalMaterial({ color: 0xbfe8ff, metalness: 0, roughness: 0.03, transparent: true, opacity: 0.16, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.6 });
  const bg = new THREE.Mesh(new THREE.CircleGeometry(BOW_WIN_R, 64), S.bowGlass); bg.rotation.y = Math.PI / 2; bg.position.x = (BOW_X + CX1) / 2; sub.add(bg); S.bowGlassMesh = bg;

  /* ---------- headlights + volumetric beams */
  S.beams = []; S.beamWorld = [];
  const glareTex = radialTex('rgba(255,255,255,1)', 'rgba(140,220,255,0.35)');
  for (const sgn of [1, -1]) {
    const o = V3(SX + SL / 2 + 0.06, SY + 1.55, sgn * 0.3);
    const dir = V3(1, -0.07, sgn * 0.05).normalize();
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.18, 16), gunMat); housing.position.copy(o); housing.quaternion.setFromUnitVectors(V3(0, 1, 0), dir); sub.add(housing);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.11, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 7, 8) }));
    lens.position.copy(o).addScaledVector(dir, 0.095); lens.quaternion.setFromUnitVectors(V3(0, 0, 1), dir); sub.add(lens);
    const L = 30;
    const cg = new THREE.ConeGeometry(Math.tan(0.19) * L, L, 48, 1, true); cg.translate(0, -L / 2, 0);
    const bm = new THREE.ShaderMaterial({ vertexShader: BEAM_VS, fragmentShader: BEAM_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uColor: { value: new THREE.Color(0.55, 0.85, 1.0) }, uInt: { value: 0.35 }, uTime: U.uTime } });
    const cone = new THREE.Mesh(cg, bm); cone.position.copy(o).addScaledVector(dir, 0.1); cone.quaternion.setFromUnitVectors(V3(0, -1, 0), dir); cone.renderOrder = 5; sub.add(cone);
    const glare = new THREE.Sprite(new THREE.SpriteMaterial({ map: glareTex, color: 0xcff4ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.9 }));
    glare.position.copy(o).addScaledVector(dir, 0.2); glare.scale.setScalar(2.2); sub.add(glare);
    S.beams.push({ mat: bm, glare, o, dir });
  }

  /* ---------- interior */
  buildInterior(S, maxAniso);
}

function buildInterior(S, maxAniso) {
  const sub = S.sub;
  const len = CX1 - CX0, xc = (CX0 + CX1) / 2;
  const ct = corridorTextures(); ct.map.repeat.set(1, len / 2.4); ct.bump.repeat.set(1, len / 2.4); ct.map.anisotropy = maxAniso;
  const wallMat = patch(new THREE.MeshStandardMaterial({ map: ct.map, bumpMap: ct.bump, bumpScale: 1.5, metalness: 0.55, roughness: 0.55, side: THREE.BackSide, envMapIntensity: 0.6 }), { hole: true });
  const wg = new THREE.CylinderGeometry(CORR_R, CORR_R, len, 96, 1, true); wg.rotateZ(-Math.PI / 2); wg.translate(xc, 0, 0);
  sub.add(new THREE.Mesh(wg, wallMat));

  // ribs
  const ribShape = new THREE.Shape(); ribShape.absarc(0, 0, CORR_R + 0.02, 0, TAU, false);
  const hole = new THREE.Path(); hole.absarc(0, 0, CORR_R - 0.13, 0, TAU, true); ribShape.holes.push(hole);
  const rg = new THREE.ExtrudeGeometry(ribShape, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 1, curveSegments: 48 });
  rg.translate(0, 0, -0.05); rg.rotateY(Math.PI / 2);
  const ribMat = new THREE.MeshStandardMaterial({ color: 0x2a3142, metalness: 0.8, roughness: 0.4, envMapIntensity: 0.6 });
  const ribXs = []; for (let x = CX0 + 0.6; x < CX1 - 0.3; x += 1.2) ribXs.push(x);
  const ribs = new THREE.InstancedMesh(rg, ribMat, ribXs.length);
  const tmp = new THREE.Object3D();
  ribXs.forEach((x, i) => { tmp.position.set(x, 0, 0); tmp.rotation.set(0, 0, 0); tmp.scale.set(1, 1, 1); tmp.updateMatrix(); ribs.setMatrixAt(i, tmp.matrix); });
  sub.add(ribs);

  // floor grating
  const gt = gratingTextures();
  const fw = 2 * Math.sqrt(CORR_R ** 2 - FLOOR_Y ** 2);
  gt.map.repeat.set(len * 2.5, fw * 2.5); gt.alpha.repeat.copy(gt.map.repeat);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(len, fw), new THREE.MeshStandardMaterial({ map: gt.map, alphaMap: gt.alpha, alphaTest: 0.5, metalness: 0.85, roughness: 0.4, side: THREE.DoubleSide, envMapIntensity: 0.6 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(xc, FLOOR_Y, 0); sub.add(floor);
  const subFloor = new THREE.Mesh(new THREE.PlaneGeometry(len, fw * 0.8), new THREE.MeshStandardMaterial({ color: 0x06080d, roughness: 0.9 }));
  subFloor.rotation.x = -Math.PI / 2; subFloor.position.set(xc, FLOOR_Y - 0.22, 0); sub.add(subFloor);
  // LED strips along the floor edges + ceiling
  const ledG = [];
  for (const s of [1, -1]) { const b = new THREE.BoxGeometry(len, 0.025, 0.03); b.translate(xc, FLOOR_Y + 0.02, s * (fw / 2 - 0.04)); ledG.push(b); }
  const ledMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x00ccff, emissiveIntensity: 2.6 });
  sub.add(new THREE.Mesh(merge(ledG), ledMat)); S.ledMat = ledMat;

  // overhead pipes + cable tray
  const mkPipe = (r, y, z, mat) => { const g = new THREE.CylinderGeometry(r, r, len, 16, 1, true); g.rotateZ(Math.PI / 2); g.translate(xc, y, z); const m = new THREE.Mesh(g, mat); sub.add(m); };
  mkPipe(0.075, 1.3, -0.48, new THREE.MeshStandardMaterial({ color: 0xb2693a, metalness: 0.9, roughness: 0.33, envMapIntensity: 0.8 }));
  mkPipe(0.05, 1.42, -0.2, new THREE.MeshStandardMaterial({ color: 0x9aa3b3, metalness: 0.95, roughness: 0.25, envMapIntensity: 0.8 }));
  mkPipe(0.095, 1.26, 0.42, new THREE.MeshStandardMaterial({ color: 0x0b2a8a, metalness: 0.4, roughness: 0.4, envMapIntensity: 0.8 }));
  mkPipe(0.03, 1.18, 0.62, new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.7 }));
  mkPipe(0.03, 1.15, 0.7, new THREE.MeshStandardMaterial({ color: 0x8a1f1f, roughness: 0.6 }));
  const brG = [];
  ribXs.forEach((x) => { const b = new THREE.BoxGeometry(0.06, 0.05, 1.5); b.translate(x, 1.17, -0.02); brG.push(b); });
  const tray = new THREE.BoxGeometry(len, 0.025, 0.32); tray.translate(xc, 1.5, 0.15); brG.push(tray);
  sub.add(new THREE.Mesh(merge(brG), ribMat));

  // caged lamps
  S.lamps = [];
  const cage = [];
  for (const y of [-0.06, 0.06]) { const t = new THREE.TorusGeometry(0.1, 0.009, 6, 20); t.rotateX(Math.PI / 2); t.translate(0, y, 0); cage.push(t); }
  for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU + 0.4; const c = new THREE.CylinderGeometry(0.008, 0.008, 0.2, 4); c.translate(Math.cos(a) * 0.1, 0, Math.sin(a) * 0.1); cage.push(c); }
  const mount = new THREE.BoxGeometry(0.1, 0.06, 0.2); mount.translate(0, 0.02, 0.15); cage.push(mount);
  const cageGeo = merge(cage);
  const lampXs = []; for (let x = CX0 + 1.2; x < CX1 - 0.4; x += 2.4) lampXs.push(x);
  const cageI = new THREE.InstancedMesh(cageGeo, new THREE.MeshStandardMaterial({ color: 0x3a3226, metalness: 0.8, roughness: 0.4 }), lampXs.length);
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffb469, emissiveIntensity: 9 });
  const bulbI = new THREE.InstancedMesh(new THREE.SphereGeometry(0.06, 14, 10), bulbMat, lampXs.length);
  lampXs.forEach((x, i) => {
    const side = i % 2 ? 1 : -1; const y = 1.0, z = side * 1.12;
    tmp.position.set(x, y, z); tmp.rotation.set(0, side > 0 ? 0 : Math.PI, 0); tmp.updateMatrix(); cageI.setMatrixAt(i, tmp.matrix);
    tmp.rotation.set(0, 0, 0); tmp.updateMatrix(); bulbI.setMatrixAt(i, tmp.matrix);
    S.lamps.push(V3(x, y - 0.05, z * 0.9));
  });
  sub.add(cageI, bulbI); S.bulbMat = bulbMat;

  // indicator LEDs (two blinking groups)
  const R = rng(21); S.ledGroups = [];
  for (let gI = 0; gI < 2; gI++) {
    const m = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: gI ? 0x00ccff : 0x55ffd0, emissiveIntensity: 3 });
    const count = 36; const im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.025, 0.025, 0.025), m, count);
    for (let i = 0; i < count; i++) {
      const x = lerp(CX0 + 0.3, CX1 - 0.3, R()); const a = (R() < 0.5 ? 1 : -1) * lerp(0.15, 0.5, R()) + (R() < 0.5 ? Math.PI : 0);
      const y = Math.sin(a) * (CORR_R - 0.02), z = Math.cos(a) * (CORR_R - 0.02);
      tmp.position.set(x, y * 0.98, z * 0.985); tmp.rotation.set(0, 0, 0); tmp.updateMatrix(); im.setMatrixAt(i, tmp.matrix);
    }
    sub.add(im); S.ledGroups.push(m);
  }

  // stern end wall with hatch
  const endW = new THREE.Mesh(new THREE.CircleGeometry(CORR_R, 64), new THREE.MeshStandardMaterial({ map: hatchTexture(), metalness: 0.7, roughness: 0.45, envMapIntensity: 0.6 }));
  endW.rotation.y = Math.PI / 2; endW.position.x = CX0 + 0.01; sub.add(endW);
  // bow bulkhead with observation window
  const bulk = new THREE.Mesh(new THREE.RingGeometry(BOW_WIN_R, CORR_R, 96, 1), new THREE.MeshStandardMaterial({ color: 0x1e2534, metalness: 0.8, roughness: 0.4, envMapIntensity: 0.6 }));
  bulk.rotation.y = -Math.PI / 2; bulk.position.x = CX1; sub.add(bulk);
  const gunMat = new THREE.MeshStandardMaterial({ color: 0x2a3244, metalness: 0.95, roughness: 0.28, envMapIntensity: 0.8 });
  const inRim = new THREE.Mesh(new THREE.TorusGeometry(BOW_WIN_R + 0.02, 0.085, 20, 96), gunMat); inRim.rotation.y = Math.PI / 2; inRim.position.x = CX1 - 0.02; sub.add(inRim);
  const inRing = new THREE.Mesh(new THREE.TorusGeometry(BOW_WIN_R + 0.2, 0.016, 8, 128), S.cyanEm); inRing.rotation.y = Math.PI / 2; inRing.position.x = CX1 - 0.01; sub.add(inRing);
  const bm = []; for (let k = 0; k < 24; k++) { const a = (k / 24) * TAU; tmp.position.set(CX1 - 0.06, Math.sin(a) * (BOW_WIN_R + 0.02), Math.cos(a) * (BOW_WIN_R + 0.02)); tmp.rotation.set(0, 0, Math.PI / 2); tmp.updateMatrix(); bm.push(tmp.matrix.clone()); }
  const bolts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 8), gunMat, bm.length); bm.forEach((m, i) => bolts.setMatrixAt(i, m)); sub.add(bolts);

  // signage
  const sign1 = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.275), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: signTexture(['ARCHIVE', 'DECK 02 · SELECTED WORK']), emissiveIntensity: 1.1 }));
  sign1.position.set(CX0 + 1.6, 0.95, -1.2); sign1.rotation.y = 0.55; sub.add(sign1);
  const sign2 = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.3), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: signTexture(['EXIT \u25B8', 'OBSERVATION · OPEN OCEAN']), emissiveIntensity: 1.1 }));
  sign2.position.set(CX1 - 0.03, 1.27, 0); sign2.rotation.y = -Math.PI / 2; sub.add(sign2);

  // lights pool (re-assigned to nearest lamps)
  S.lampLights = [];
  for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xffb06a, 0, 6.5, 1.7); S.scene.add(l); S.lampLights.push(l); }
  S.screenLight = new THREE.PointLight(0x3d7bff, 0, 4.5, 1.8); S.scene.add(S.screenLight);

  buildFrames(S, maxAniso);
}

function buildFrames(S, maxAniso) {
  const projects = S.projects; const n = projects.length;
  const span = 15.4, start = -5.2;
  const spacing = n > 1 ? Math.min(2.8, span / (n - 1)) : 0;
  const first = n > 1 ? start + (span - spacing * (n - 1)) / 2 : 2.5;
  const ow = FRAME_W / 2 + 0.075, oh = FRAME_H / 2 + 0.075, iw = FRAME_W / 2, ih = FRAME_H / 2;
  const sh = new THREE.Shape(); sh.moveTo(-ow, -oh); sh.lineTo(ow, -oh); sh.lineTo(ow, oh); sh.lineTo(-ow, oh); sh.lineTo(-ow, -oh);
  const hl = new THREE.Path(); hl.moveTo(-iw, -ih); hl.lineTo(-iw, ih); hl.lineTo(iw, ih); hl.lineTo(iw, -ih); hl.lineTo(-iw, -ih); sh.holes.push(hl);
  const bezelGeo = new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.018, bevelSegments: 3 });
  const parts = [bezelGeo];
  const back = new THREE.BoxGeometry(FRAME_W + 0.1, FRAME_H + 0.1, 0.2); back.translate(0, 0, -0.1); parts.push(back);
  for (const [x, y] of [[-ow + 0.04, -oh + 0.04], [ow - 0.04, -oh + 0.04], [-ow + 0.04, oh - 0.04], [ow - 0.04, oh - 0.04]]) { const c = new THREE.CylinderGeometry(0.018, 0.018, 0.03, 8); c.rotateX(Math.PI / 2); c.translate(x, y, 0.075); parts.push(c); }
  const plate = new THREE.BoxGeometry(0.5, 0.07, 0.02); plate.translate(0, -oh - 0.09, 0.0); parts.push(plate);
  const frameGeo = merge(parts);
  const bezelMat = new THREE.MeshStandardMaterial({ color: 0x232a38, metalness: 0.92, roughness: 0.3, envMapIntensity: 0.9 });
  const haloTex = radialTex('rgba(255,255,255,0.9)', 'rgba(255,255,255,0.3)');
  S.frames = []; S.pickables = [];
  projects.forEach((proj, i) => {
    const side = i % 2 === 0 ? -1 : 1; // even: left wall (-Z), odd: right wall (+Z)
    const x = first + i * spacing;
    const grp = new THREE.Group(); grp.position.set(x, FRAME_Y, side * FRAME_Z); grp.rotation.y = side < 0 ? 0 : Math.PI;
    const tilt = new THREE.Group(); grp.add(tilt);
    const bez = new THREE.Mesh(frameGeo, bezelMat); tilt.add(bez);
    const cnv = document.createElement('canvas'); cnv.width = 1024; cnv.height = 640;
    drawScreen(cnv, proj, i, n, null);
    const tex = ctex(cnv); tex.anisotropy = maxAniso;
    const sm = patch(new THREE.MeshStandardMaterial({ color: 0x050608, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 1.05, roughness: 0.18, metalness: 0.1, envMapIntensity: 0.7 }), { scan: true });
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(FRAME_W, FRAME_H), sm); scr.position.z = 0.03; tilt.add(scr);
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(FRAME_W + 1.3, FRAME_H + 1.1), new THREE.MeshBasicMaterial({ map: haloTex, color: 0x1f5cff, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.position.z = -0.22; tilt.add(halo);
    scr.userData.index = i; bez.userData.index = i;
    S.pickables.push(scr, bez);
    S.sub.add(grp);
    const f = { grp, tilt, scr, sm, halo, tex, cnv, proj, i, x, side, hov: 0, focus: 0, img: null, base: grp.position.clone() };
    S.frames.push(f);
    if (proj.cover) {
      const img = new Image(); img.crossOrigin = 'anonymous'; img.decoding = 'async';
      img.onload = () => { try { f.img = img; drawScreen(cnv, proj, i, n, img); tex.needsUpdate = true; } catch (e) { f.img = null; drawScreen(cnv, proj, i, n, null); tex.needsUpdate = true; } };
      img.onerror = () => {};
      img.src = proj.cover;
    }
  });
  S.frameFirst = first; S.frameSpacing = spacing;
  // redraw once fonts are ready (Archivo)
  const redraw = () => S.frames.forEach((f) => { try { drawScreen(f.cnv, f.proj, f.i, n, f.img); } catch (e) { drawScreen(f.cnv, f.proj, f.i, n, null); } f.tex.needsUpdate = true; });
  if (document.fonts && document.fonts.load) {
    Promise.all([document.fonts.load(`800 80px "Archivo Variable"`), document.fonts.load(`600 24px "Archivo Variable"`)]).then(redraw).catch(() => {});
    document.fonts.ready.then(redraw).catch(() => {});
  }
}

function buildAtmosphere(S) {
  const { scene } = S;
  // backdrop
  S.bdU = { cTop: { value: new THREE.Color() }, cMid: { value: new THREE.Color() }, cBot: { value: new THREE.Color() }, uTime: U.uTime, uRays: { value: 1 } };
  const bd = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 24), new THREE.ShaderMaterial({ vertexShader: BACKDROP_VS, fragmentShader: BACKDROP_FS, uniforms: S.bdU, side: THREE.BackSide, depthWrite: false, fog: false }));
  bd.renderOrder = -1000; bd.frustumCulled = false; scene.add(bd); S.backdrop = bd;

  // marine snow
  const N = S.lowPower ? 900 : 1700, box = 28;
  const pos = new Float32Array(N * 3), size = new Float32Array(N), seed = new Float32Array(N); const R = rng(5);
  for (let i = 0; i < N; i++) { pos[i * 3] = (R() - 0.5) * box; pos[i * 3 + 1] = (R() - 0.5) * box; pos[i * 3 + 2] = (R() - 0.5) * box; const big = R() < 0.04; size[i] = big ? 0.12 + R() * 0.12 : 0.018 + R() * 0.035; seed[i] = R(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSize', new THREE.BufferAttribute(size, 1)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  S.snowU = { uTime: U.uTime, uBox: { value: box }, uScale: { value: 600 }, uCam: { value: V3() }, uDrift: { value: 1 }, uColor: { value: new THREE.Color(0.75, 0.88, 1.0) }, uOpacity: { value: 0.7 },
    uBO: { value: [V3(), V3()] }, uBD: { value: [V3(1, 0, 0), V3(1, 0, 0)] }, uBeam: { value: 1 } };
  const snow = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: SNOW_VS, fragmentShader: SNOW_FS, uniforms: S.snowU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  snow.frustumCulled = false; scene.add(snow);

  // bubbles
  const B = 240; S.bub = { n: B, pos: new Float32Array(B * 3), vel: new Float32Array(B * 3), life: new Float32Array(B), age: new Float32Array(B), size: new Float32Array(B) };
  for (let i = 0; i < B; i++) { S.bub.life[i] = 1; S.bub.age[i] = 1 + Math.random(); S.bub.size[i] = 0.03 + Math.random() * 0.07; }
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(S.bub.pos, 3)); bg.setAttribute('aSize', new THREE.BufferAttribute(S.bub.size, 1)); bg.setAttribute('aLife', new THREE.BufferAttribute(new Float32Array(B), 1));
  S.bubU = { uScale: { value: 600 }, uOpacity: { value: 0.8 } };
  const bub = new THREE.Points(bg, new THREE.ShaderMaterial({ vertexShader: BUB_VS, fragmentShader: BUB_FS, uniforms: S.bubU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  bub.frustumCulled = false; scene.add(bub); S.bubPoints = bub;

  // bioluminescence
  const BN = 520; const bp = new Float32Array(BN * 3), bs = new Float32Array(BN);
  for (let i = 0; i < BN; i++) { bp[i * 3] = lerp(-40, 90, R()); bp[i * 3 + 1] = lerp(-55, 12, R()); bp[i * 3 + 2] = lerp(-40, 40, R()); bs[i] = R(); }
  const big = new THREE.BufferGeometry(); big.setAttribute('position', new THREE.BufferAttribute(bp, 3)); big.setAttribute('aSeed', new THREE.BufferAttribute(bs, 1));
  S.bioU = { uTime: U.uTime, uScale: { value: 600 }, uColor: { value: new THREE.Color(0.1, 0.8, 1.0) }, uOpacity: { value: 0.6 } };
  const bio = new THREE.Points(big, new THREE.ShaderMaterial({ vertexShader: BIO_VS, fragmentShader: BIO_FS, uniforms: S.bioU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  bio.frustumCulled = false; scene.add(bio);

  // light shafts from the surface
  S.shafts = [];
  for (let i = 0; i < 9; i++) {
    const m = new THREE.ShaderMaterial({ vertexShader: SHAFT_VS, fragmentShader: SHAFT_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uOpacity: { value: 0.0 }, uTime: U.uTime, uSeed: { value: R() } } });
    const w = 2.5 + R() * 5;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
    mesh.scale.set(w, 70, 1);
    mesh.position.set(lerp(-34, 30, R()), 22, lerp(-34, 4, R()));
    mesh.userData = { tilt: (R() - 0.5) * 0.35, base: 0.18 + R() * 0.22 };
    scene.add(mesh); S.shafts.push(mesh);
  }

  // lights
  S.hemi = new THREE.HemisphereLight(0x3a78ff, 0x000510, 0.55); scene.add(S.hemi);
  S.sun = new THREE.DirectionalLight(0xa8dcff, 2.4); S.sun.position.set(6, 30, 10); scene.add(S.sun);
  S.rim = new THREE.DirectionalLight(0x00ccff, 3.2); S.rim.position.set(-16, 3, -22); scene.add(S.rim);
  S.fill = new THREE.DirectionalLight(0x6f9cff, 0.55); S.fill.position.set(14, -2, 24); scene.add(S.fill);
  S.under = new THREE.DirectionalLight(0x1a40ff, 0.0); S.under.position.set(0, -20, 5); scene.add(S.under);
}

function buildEnvironments(S) {
  const pmrem = new THREE.PMREMGenerator(S.renderer);
  // exterior: deep-blue gradient dome with a bright surface patch
  const es = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: {},
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'varying vec3 vP; void main(){ float y = vP.y; vec3 c = y>0.0 ? mix(vec3(0.0,0.03,0.12), vec3(0.15,0.45,1.3), pow(y,0.8)) : mix(vec3(0.0,0.03,0.12), vec3(0.0), pow(-y,0.5)); gl_FragColor = vec4(c,1.0); }' }));
  es.add(dome);
  const patchM = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 3.6, 4.5), side: THREE.DoubleSide });
  const p1 = new THREE.Mesh(new THREE.CircleGeometry(2.5, 32), patchM); p1.position.set(0, 9, 0); p1.rotation.x = Math.PI / 2; es.add(p1);
  const p2 = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.0, 1.2, 1.8), side: THREE.DoubleSide })); p2.position.set(-6, 2, -7); p2.lookAt(0, 0, 0); es.add(p2);
  S.envExt = pmrem.fromScene(es, 0.02).texture;
  const room = new RoomEnvironment();
  S.envInt = pmrem.fromScene(room, 0.04).texture;
  pmrem.dispose();
  S.scene.environment = S.envExt;
}

/* ---------------------------------------------------------- choreography */
const POS_IN = [
  { p: 0.00, v: [17, 4.2, 29] },
  { p: 0.09, v: [10, 2.4, 21.5] },
  { p: 0.18, v: [-1.5, 1.1, 13.5] },
  { p: 0.25, v: [-6.8, 0.55, 6.6] },
  { p: 0.29, v: [-7.6, 0.27, 3.6] },
  { p: 0.315, v: [-7.6, 0.24, 1.75] },
  { p: 0.345, v: [-7.3, EYE, 0.5] },
  { p: 0.37, v: [-6.6, EYE, 0.0] },
];
const POS_OUT = [
  { p: 0.80, v: [10.6, EYE, 0] },
  { p: 0.83, v: [11.9, 0.12, 0] },
  { p: 0.86, v: [13.8, 0.0, 0] },
  { p: 0.885, v: [16.0, -1.6, 0.1] },
  { p: 0.91, v: [18.0, -4.6, 0.2] },
  { p: 0.94, v: [20.3, -7.6, 0.3] },
  { p: 0.97, v: [22.0, -9.6, 0.3] },
  { p: 1.00, v: [23.5, -11.8, 0.3] },
];
const H = Math.PI / 2;
const YAW = [{ p: 0.25, v: [0] }, { p: 0.29, v: [0] }, { p: 0.315, v: [0.03] }, { p: 0.35, v: [H * 0.8] }, { p: 0.38, v: [H] }, { p: 0.80, v: [H] }, { p: 1.0, v: [H] }];
const PITCH_OUT = [{ p: 0.80, v: [0] }, { p: 0.86, v: [0] }, { p: 0.88, v: [0.12] }, { p: 0.91, v: [0.42] }, { p: 0.94, v: [0.5] }, { p: 0.965, v: [0.26] }, { p: 1.0, v: [-1.32] }];
const FOV = [{ p: 0, v: [40] }, { p: 0.18, v: [44] }, { p: 0.28, v: [50] }, { p: 0.34, v: [64] }, { p: 0.80, v: [64] }, { p: 0.87, v: [56] }, { p: 1, v: [54] }];

function subPose(p, t, S) {
  const g = easeOut(p / 0.18);
  const pos = V3(lerp(-40, 0, g), lerp(-9, 0, g), lerp(-15, 0, g));
  let yaw = lerp(-0.32, 0, g);
  const out = ss(0.87, 1.0, p);
  pos.x += 42 * Math.pow(out, 1.15); pos.y += 3.0 * out;
  const bob = S.reduced ? 0 : 1 - ss(0.2, 0.26, p) * (1 - ss(0.86, 0.9, p));
  pos.y += Math.sin(t * 0.55) * 0.12 * bob;
  const roll = Math.sin(t * 0.37) * 0.03 * bob, pitch = Math.sin(t * 0.29 + 1) * 0.012 * bob;
  return { pos, yaw, roll, pitch, out };
}

function cameraPose(p, t, S, outPos, outTgt) {
  const sway = S.reduced ? 0 : 1;
  let yaw, pitch;
  if (p <= 0.37) crVec(POS_IN, p, outPos);
  else if (p >= 0.80) crVec(POS_OUT, p, outPos);
  else {
    const k = (p - 0.37) / 0.43; const kk = lerp(k, ss(0, 1, k), 0.25);
    outPos.set(lerp(-6.6, 10.6, kk), EYE + (sway ? Math.sin(kk * 17.2 * TAU / 2) * 0.008 : 0), 0);
  }
  if (p < 0.25) {
    // track the (moving) sub, then hand over to the porthole
    const sp = subPose(p, 0, { reduced: true }).pos;
    const tgt = V3(sp.x - 1.0, sp.y + 0.6, sp.z).lerp(V3(PORT.x, PORT.y, 0), ss(0.13, 0.25, p));
    outTgt.copy(tgt);
  } else {
    yaw = crKeys(YAW, p, (k) => k.v[0]);
    if (p < 0.29) { // blend from look-at to key yaw
      const at = V3(PORT.x, PORT.y, 0).sub(crVec(POS_IN, 0.25, V3()));
      const y0 = Math.atan2(at.x, -at.z), p0 = Math.atan2(at.y, Math.hypot(at.x, at.z));
      const w = ss(0.25, 0.29, p); yaw = lerp(y0, 0, w); pitch = lerp(p0, 0, w);
    } else pitch = p >= 0.80 ? crKeys(PITCH_OUT, p, (k) => k.v[0]) : 0;
    // head turn toward frames
    const inC = ss(0.37, 0.41, p) * (1 - ss(0.76, 0.80, p));
    let best = -1, bw = 0, turn = 0, tw = 0;
    if (S.frames) for (const f of S.frames) {
      const d = (f.x - (outPos.x + 1.25)) / 1.35; const w = Math.exp(-d * d);
      turn += w * f.side; tw += w; if (w > bw) { bw = w; best = f.i; }
    }
    S._focusCand = inC > 0.5 && bw > 0.35 ? best : -1;
    yaw += turn * 0.5 * inC * (S.reduced ? 0.6 : 1);
    pitch += inC * -0.03;
    yaw += sway * Math.sin(t * 0.31) * 0.006; pitch += sway * Math.sin(t * 0.23 + 2) * 0.004;
    outTgt.set(outPos.x + Math.sin(yaw) * Math.cos(pitch), outPos.y + Math.sin(pitch), outPos.z - Math.cos(yaw) * Math.cos(pitch));
  }
  if (p < 0.25) S._focusCand = -1;
}

/* ------------------------------------------------------------------ loop */
const _c1 = new THREE.Color(), _c2 = new THREE.Color();
const C = {
  top0: new THREE.Color('#0a3fd0'), mid0: new THREE.Color('#000e4e'), bot0: new THREE.Color('#010101'),
  top1: new THREE.Color('#041a63'), mid1: new THREE.Color('#00051c'), bot1: new THREE.Color('#010101'),
  fogIn: new THREE.Color('#07090f'),
};

function update(S, dt) {
  const t = (S.time += dt);
  U.uTime.value = t;
  const k = 1 - Math.exp(-dt * (S.reduced ? 9 : 5));
  S.p += (S.pt - S.p) * k; if (Math.abs(S.pt - S.p) < 1e-5) S.p = S.pt;
  const p = S.p;

  // phases
  const inside = ss(0.285, 0.312, p) * (1 - ss(0.84, 0.862, p));
  const intOn = Math.max(0.4 * (1 - ss(0.9, 0.97, p)), ss(0.17, 0.27, p) * (1 - ss(0.9, 0.97, p)));
  const deep = ss(0.80, 1.0, p);
  const ext = 1 - inside;
  const extL = ext * (1 - 0.7 * ss(0.24, 0.29, p) * (1 - ss(0.84, 0.88, p)));

  // sub pose
  const sp = subPose(p, t, S);
  S.sub.position.copy(sp.pos); S.sub.rotation.set(sp.roll, sp.yaw, sp.pitch);
  S.sub.updateMatrixWorld(true);
  S.prop.rotation.x += dt * (1.2 + 7 * (1 - ss(0.12, 0.2, p)) + 9 * sp.out);

  // holes in world space
  const toW = (v) => v.clone().applyMatrix4(S.sub.matrixWorld);
  const nm = new THREE.Matrix3().getNormalMatrix(S.sub.matrixWorld);
  U.uHoleC.value[0].copy(toW(S.portLocal)); U.uHoleA.value[0].copy(S.portN).applyMatrix3(nm).normalize();
  U.uHoleC.value[1].copy(toW(V3(BOW_X, 0, 0))); U.uHoleA.value[1].set(1, 0, 0).applyMatrix3(nm).normalize();

  // camera
  cameraPose(p, t, S, S.camPos, S.camTgt);
  const cam = S.camera;
  cam.position.copy(S.camPos); cam.lookAt(S.camTgt);
  const fov = crKeys(FOV, p, (k) => k.v[0]);
  if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); S.updateScale(); }

  // atmosphere
  const shallow = 1 - ss(0.0, 0.3, p) * 0.15;
  _c1.copy(C.top0).lerp(C.top1, deep); S.bdU.cTop.value.copy(_c1).multiplyScalar(shallow);
  S.bdU.cMid.value.copy(C.mid0).lerp(C.mid1, deep); S.bdU.cBot.value.copy(C.bot0).lerp(C.bot1, deep);
  S.bdU.uRays.value = 1 - deep * 0.75;
  S.backdrop.position.copy(cam.position);
  _c2.copy(S.bdU.cMid.value).lerp(C.fogIn, inside);
  S.scene.fog.color.copy(_c2);
  S.scene.fog.density = lerp(lerp(0.02, 0.032, deep), 0.055, inside);
  S.scene.environment = inside > 0.5 ? S.envInt : S.envExt;
  U.uCaustic.value = ext * (1 - deep * 0.85) * 1.8;

  // lights
  S.sun.intensity = 2.4 * extL * (1 - deep * 0.75);
  S.rim.intensity = 3.2 * extL * (1 - deep * 0.4);
  S.fill.intensity = 0.55 * extL;
  S.under.intensity = 0.9 * deep * ext;
  S.hemi.intensity = lerp(0.55 * (1 - deep * 0.5) * (extL / Math.max(ext, 1e-3)), 0.22, inside);
  S.hemi.color.set(inside > 0.5 ? 0x4060a0 : 0x3a78ff);
  // interior lamp pool
  const sp2 = S.lampSpacing || 2.4; const cx = S.camPos.x - S.sub.position.x + 1.2;
  const sorted = S.lamps.map((l, i) => ({ l, d: Math.abs(l.x - cx), i })).sort((a, b) => a.d - b.d);
  S.lampLights.forEach((L, j) => {
    const s = sorted[j]; if (!s) { L.intensity = 0; return; }
    const w = clamp(1 - s.d / (2.2 * sp2));
    L.position.copy(toW(s.l)); L.intensity = 5.5 * w * intOn;
  });
  S.bulbMat.emissiveIntensity = 9 * (0.3 + 0.7 * intOn) * (0.97 + 0.03 * Math.sin(t * 23));
  S.ledGroups[0].emissiveIntensity = 3 * (Math.sin(t * 2.1) > 0.2 ? 1 : 0.15);
  S.ledGroups[1].emissiveIntensity = 3 * (Math.sin(t * 1.3 + 1) > -0.3 ? 1 : 0.1);
  S.strobe.emissiveIntensity = (t % 2.2) < 0.08 ? 40 : 2;

  // beams
  S.beams.forEach((b, i) => {
    b.mat.uniforms.uInt.value = 0.42 * (1 - inside * 0.9) * (1 - ss(0.96, 1.0, p) * 0.6);
    S.snowU.uBO.value[i].copy(toW(b.o)); S.snowU.uBD.value[i].copy(b.dir).applyMatrix3(nm).normalize();
  });
  S.snowU.uBeam.value = ext;
  S.snowU.uCam.value.copy(cam.position);
  S.snowU.uColor.value.setRGB(lerp(0.7, 1.0, inside), lerp(0.85, 0.82, inside), lerp(1.0, 0.68, inside));
  S.snowU.uOpacity.value = lerp(0.75, 0.22, inside) * (1 - deep * 0.3);
  S.snowU.uDrift.value = lerp(1, 0.2, inside);
  S.bioU.uOpacity.value = 0.25 + 0.75 * deep;

  // shafts
  S.shafts.forEach((m) => {
    m.rotation.set(0, Math.atan2(cam.position.x - m.position.x, cam.position.z - m.position.z), m.userData.tilt + Math.sin(t * 0.2 + m.userData.base * 10) * 0.03);
    m.material.uniforms.uOpacity.value = m.userData.base * ext * (1 - deep * 0.9);
  });

  // glass fade as the camera passes through
  const gpw = toW(S.portLocal);
  S.portGlass.opacity = 0.14 * ss(0.08, 0.7, cam.position.distanceTo(gpw));
  S.portGlassMesh.visible = S.portGlass.opacity > 0.005;
  const bgw = S.bowGlassMesh.getWorldPosition(V3());
  S.bowGlass.opacity = 0.16 * ss(0.08, 0.8, cam.position.distanceTo(bgw));
  S.bowGlassMesh.visible = S.bowGlass.opacity > 0.005;

  // bubbles
  updateBubbles(S, dt, p, sp);

  // frames: hover/focus
  const canHover = p > 0.36 && p < 0.8;
  let hovered = -1;
  if (canHover && S.pointer.active) {
    S.raycaster.setFromCamera(S.pointer.ndc, cam);
    const hit = S.raycaster.intersectObjects(S.pickables, false)[0];
    if (hit && hit.distance < 7) hovered = hit.object.userData.index;
  }
  if (hovered !== S.hovered) { S.hovered = hovered; S.container.style.cursor = hovered >= 0 ? 'pointer' : ''; }
  const focus = S._focusCand;
  if (focus !== S.focus) { S.focus = focus; try { window.dispatchEvent(new CustomEvent('subscene:focus', { detail: { index: focus } })); } catch (e) {} }
  let fpos = null;
  for (const f of S.frames) {
    f.hov += ((f.i === hovered ? 1 : 0) - f.hov) * (1 - Math.exp(-dt * 10));
    f.focus += ((f.i === focus ? 1 : 0) - f.focus) * (1 - Math.exp(-dt * 4));
    f.tilt.position.z = f.hov * 0.08;
    f.tilt.scale.setScalar(1 + f.hov * 0.035);
    f.sm.emissiveIntensity = 0.9 + f.focus * 0.35 + f.hov * 0.6;
    f.halo.material.opacity = 0.22 + f.focus * 0.25 + f.hov * 0.3;
    if (f.i === focus) fpos = f.grp;
  }
  if (fpos) { const wp = fpos.getWorldPosition(V3()); wp.z *= 0.55; S.screenLight.position.lerp(wp, S.screenLight.intensity > 0.05 ? 0.15 : 1); }
  S.screenLight.intensity += ((fpos ? 2.2 : 0) * intOn - S.screenLight.intensity) * (1 - Math.exp(-dt * 4));

  // exposure / post
  S.renderer.toneMappingExposure = lerp(1.05, 1.15, inside) * lerp(1, 0.9, deep);
  S.finalPass.uniforms.uTime.value = t;
  S.finalPass.uniforms.uWarp.value = S.reduced ? 0 : ext * 1.0;
  S.bloom.strength = lerp(0.62, 0.5, inside);
}

function updateBubbles(S, dt, p, sp) {
  const B = S.bub; const life = S.bubPoints.geometry.attributes.aLife.array;
  const emitting = (p < 0.3 || p > 0.84);
  const rate = 1 / (0.5 + 1.5 * (1 - ss(0, 0.2, p)) + 3 * sp.out);
  const m = S.sub.matrixWorld;
  const v = V3();
  for (let i = 0; i < B.n; i++) {
    B.age[i] += dt / (2.5 + (i % 7) * 0.4);
    if (B.age[i] >= 1) {
      if (!emitting || Math.random() > rate * 0.08) { life[i] = 1; continue; }
      const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * 0.9;
      v.set(-15.9 - Math.random() * 0.3, Math.sin(a) * r, Math.cos(a) * r).applyMatrix4(m);
      B.pos[i * 3] = v.x; B.pos[i * 3 + 1] = v.y; B.pos[i * 3 + 2] = v.z;
      B.vel[i * 3] = -1.5 - Math.random() * 1.5 - sp.out * 3; B.vel[i * 3 + 1] = 0.3 + Math.random() * 0.5; B.vel[i * 3 + 2] = (Math.random() - 0.5) * 0.6;
      B.age[i] = 0;
    }
    const ag = B.age[i];
    B.vel[i * 3] *= 1 - dt * 0.9; B.vel[i * 3 + 1] += dt * 0.6; B.vel[i * 3 + 2] *= 1 - dt * 0.5;
    B.pos[i * 3] += B.vel[i * 3] * dt; B.pos[i * 3 + 1] += B.vel[i * 3 + 1] * dt; B.pos[i * 3 + 2] += (B.vel[i * 3 + 2] + Math.sin(ag * 20 + i) * 0.3) * dt;
    life[i] = ag;
  }
  S.bubPoints.geometry.attributes.position.needsUpdate = true;
  S.bubPoints.geometry.attributes.aLife.needsUpdate = true;
}

/* ------------------------------------------------------------------- API */
function init(container, opts = {}) {
  if (state.S) return;
  const S = (state.S = { container, opts, p: 0, pt: 0, time: 0, running: false, paused: false, hovered: -1, focus: -2, _focusCand: -1 });
  S.projects = (opts.projects && opts.projects.length ? opts.projects : DEFAULT_PROJECTS).slice(0, 24);
  const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  S.reduced = !!(mq && mq.matches);
  if (mq && mq.addEventListener) mq.addEventListener('change', (e) => { S.reduced = e.matches; });
  S.lowPower = (navigator.hardwareConcurrency || 8) <= 4;

  let renderer;
  try {
    const test = document.createElement('canvas');
    const gl = test.getContext('webgl2') || test.getContext('webgl');
    if (!gl) throw new Error('no webgl');
    renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
  } catch (e) {
    container.classList.add('subscene--fallback'); state.failed = true; return;
  }
  try {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setClearColor(0x010101, 1);
    const cv = renderer.domElement; cv.style.display = 'block'; cv.style.width = '100%'; cv.style.height = '100%'; cv.setAttribute('aria-hidden', 'true');
    container.appendChild(cv);
    S.renderer = renderer;
    S.scene = new THREE.Scene(); S.scene.fog = new THREE.FogExp2(0x000e4e, 0.02);
    S.camera = new THREE.PerspectiveCamera(40, 1, 0.05, 900);
    S.camPos = V3(); S.camTgt = V3();
    S.raycaster = new THREE.Raycaster(); S.pointer = { ndc: new THREE.Vector2(), active: false };

    buildEnvironments(S);
    buildAtmosphere(S);
    build(S);

    // post
    const w = container.clientWidth || window.innerWidth, h = container.clientHeight || window.innerHeight;
    S.composer = new EffectComposer(renderer);
    S.composer.addPass(new RenderPass(S.scene, S.camera));
    if (renderer.capabilities.isWebGL2) S.composer.addPass(new ShaderPass(SANITIZE_SHADER));
    S.bloom = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.6, 0.55, 0.82);
    S.composer.addPass(S.bloom);
    S.composer.addPass(new OutputPass());
    S.finalPass = new ShaderPass(FINAL_SHADER); S.composer.addPass(S.finalPass);

    S.updateScale = () => {
      const hh = (S.container.clientHeight || window.innerHeight) * renderer.getPixelRatio();
      const sc = hh / (2 * Math.tan(THREE.MathUtils.degToRad(S.camera.fov) / 2));
      S.snowU.uScale.value = sc; S.bubU.uScale.value = sc; S.bioU.uScale.value = sc;
    };
    resize();

    // events
    const cv2 = renderer.domElement;
    const setPtr = (e) => { const r = cv2.getBoundingClientRect(); S.pointer.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); S.pointer.active = true; };
    cv2.addEventListener('pointermove', setPtr, { passive: true });
    cv2.addEventListener('pointerleave', () => { S.pointer.active = false; }, { passive: true });
    cv2.addEventListener('click', (e) => {
      setPtr(e);
      if (!(S.p > 0.36 && S.p < 0.8)) return;
      S.raycaster.setFromCamera(S.pointer.ndc, S.camera);
      const hit = S.raycaster.intersectObjects(S.pickables, false)[0];
      if (hit && hit.distance < 7 && typeof S.opts.onOpen === 'function') S.opts.onOpen(hit.object.userData.index, e.clientX, e.clientY);
    });
    window.addEventListener('resize', resize, { passive: true });
    document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else if (!S.paused) start(); });
    renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); stop(); container.classList.add('subscene--fallback'); });

    S.clock = new THREE.Clock();
    update(S, 0.016); S.composer.render();
    start();
    state.ready = true; if (opts.debug) window.__S = S;
  } catch (err) {
    console.warn('[SubScene] init failed', err);
    container.classList.add('subscene--fallback'); state.failed = true;
    try { renderer.dispose(); renderer.domElement.remove(); } catch (e) {}
    state.S = null;
  }
}

function frame() {
  const S = state.S; if (!S || !S.running) return;
  S.raf = requestAnimationFrame(frame);
  const dt = Math.min(S.clock.getDelta(), 0.05);
  update(S, dt);
  S.composer.render();
}
function start() { const S = state.S; if (!S || S.running || document.hidden) return; S.running = true; S.clock.getDelta(); S.raf = requestAnimationFrame(frame); }
function stop() { const S = state.S; if (!S) return; S.running = false; cancelAnimationFrame(S.raf); }

function setProgress(p, immediate = false) {
  const S = state.S; if (!S) return;
  S.pt = clamp(+p || 0);
  if (immediate) { S.p = S.pt; if (!S.running) { update(S, 0.016); S.composer.render(); } }
}
function resize() {
  const S = state.S; if (!S || !S.renderer) return;
  const w = S.container.clientWidth || window.innerWidth, h = S.container.clientHeight || window.innerHeight;
  S.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  S.renderer.setSize(w, h, false);
  S.composer.setPixelRatio(S.renderer.getPixelRatio());
  S.composer.setSize(w, h);
  S.bloom.resolution.set(w / 2, h / 2);
  S.camera.aspect = w / h; S.camera.updateProjectionMatrix();
  S.finalPass.uniforms.uRes.value.set(w, h);
  S.updateScale();
}
function pause() { const S = state.S; if (!S) return; S.paused = true; stop(); }
function resume() { const S = state.S; if (!S) return; S.paused = false; start(); }

export const SubScene = { init, setProgress, resize, pause, resume };
if (typeof window !== 'undefined') window.SubScene = SubScene;
export default SubScene;
