// diver.js — procedural, skinned 3D scuba diver for an underwater Three.js scene (r160).
// No external assets: body is an SDF sculpt polygonised at load (surface nets), skinned to a
// bone rig; gear is procedural; textures are CanvasTextures.
//
// export function createDiver(opts) → { object, update(dt,t), dispose(), setSwimSpeed(s), bubbles, bones, stats }
//
// Units: metres, y up. Default pose: swimming prone toward −x, slightly head-down, origin at chest.

import * as THREE from 'three';

/* ------------------------------------------------------------------ */
/* small math helpers                                                  */
/* ------------------------------------------------------------------ */
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

function smin(a, b, k) {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}
function smax(a, b, k) { return -smin(-a, -b, k); }

// iq round cone: a→b with radii r1,r2
function makeRoundCone(a, b, r1, r2, sx = 1) {
  const bax = b.x - a.x, bay = b.y - a.y, baz = b.z - a.z;
  const l2 = bax * bax + bay * bay + baz * baz;
  const rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / l2;
  const srr = Math.sign(rr) * rr * rr;
  return (px, py, pz) => {
    const pax = (px - a.x) / sx, pay = py - a.y, paz = pz - a.z;
    const y = pax * bax + pay * bay + paz * baz;
    const z = y - l2;
    const xvx = pax * l2 - bax * y, xvy = pay * l2 - bay * y, xvz = paz * l2 - baz * y;
    const x2 = xvx * xvx + xvy * xvy + xvz * xvz;
    const y2 = y * y * l2, z2 = z * z * l2;
    const k = srr * x2;
    let d;
    if (Math.sign(z) * a2 * z2 > k) d = Math.sqrt(x2 + z2) * il2 - r2;
    else if (Math.sign(y) * a2 * y2 < k) d = Math.sqrt(x2 + y2) * il2 - r1;
    else d = (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
    return d * (sx < 1 ? sx : 1);
  };
}
// ellipsoid (approximate distance, iq). Optional basis (u,v,w unit vectors)
function makeEllipsoid(c, r, basis) {
  const rx = r.x, ry = r.y, rz = r.z;
  const u = basis ? basis[0] : null, v = basis ? basis[1] : null, w = basis ? basis[2] : null;
  return (px, py, pz) => {
    let x = px - c.x, y = py - c.y, z = pz - c.z;
    if (u) { const lx = x * u.x + y * u.y + z * u.z, ly = x * v.x + y * v.y + z * v.z, lz = x * w.x + y * w.y + z * w.z; x = lx; y = ly; z = lz; }
    const k0x = x / rx, k0y = y / ry, k0z = z / rz;
    const k0 = Math.sqrt(k0x * k0x + k0y * k0y + k0z * k0z);
    const k1x = x / (rx * rx), k1y = y / (ry * ry), k1z = z / (rz * rz);
    const k1 = Math.sqrt(k1x * k1x + k1y * k1y + k1z * k1z);
    if (k1 < 1e-9) return -Math.min(rx, ry, rz);
    return k0 * (k0 - 1) / k1;
  };
}
// rounded box, optional basis
function makeRoundBox(c, h, rad, basis) {
  const u = basis ? basis[0] : null, v = basis ? basis[1] : null, w = basis ? basis[2] : null;
  return (px, py, pz) => {
    let x = px - c.x, y = py - c.y, z = pz - c.z;
    if (u) { const lx = x * u.x + y * u.y + z * u.z, ly = x * v.x + y * v.y + z * v.z, lz = x * w.x + y * w.y + z * w.z; x = lx; y = ly; z = lz; }
    const qx = Math.abs(x) - h.x + rad, qy = Math.abs(y) - h.y + rad, qz = Math.abs(z) - h.z + rad;
    const mx = Math.max(qx, 0), my = Math.max(qy, 0), mz = Math.max(qz, 0);
    return Math.sqrt(mx * mx + my * my + mz * mz) + Math.min(Math.max(qx, qy, qz), 0) - rad;
  };
}
function basisFromAxis(a, hint = v3(0, 0, 1)) {
  const u = a.clone().normalize();
  const w = hint.clone().sub(u.clone().multiplyScalar(hint.dot(u))).normalize();
  const v = new THREE.Vector3().crossVectors(w, u).normalize();
  return [u, v, w];
}

/* ------------------------------------------------------------------ */
/* Surface-nets polygoniser with coarse skipping + surface projection  */
/* ------------------------------------------------------------------ */
function polygonize(sdf, bmin, bmax, cell, opt = {}) {
  const C = 4;
  const nx = Math.ceil((bmax.x - bmin.x) / cell) + 1;
  const ny = Math.ceil((bmax.y - bmin.y) / cell) + 1;
  const nz = Math.ceil((bmax.z - bmin.z) / cell) + 1;
  const N = nx * ny * nz;
  const val = new Float32Array(N);
  const done = new Uint8Array(N);
  const idx = (i, j, k) => i + nx * (j + ny * k);
  const X = i => bmin.x + i * cell, Y = j => bmin.y + j * cell, Z = k => bmin.z + k * cell;
  // coarse pass
  const cnx = Math.ceil((nx - 1) / C) + 1, cny = Math.ceil((ny - 1) / C) + 1, cnz = Math.ceil((nz - 1) / C) + 1;
  const cval = new Float32Array(cnx * cny * cnz);
  const cidx = (i, j, k) => i + cnx * (j + cny * k);
  for (let k = 0; k < cnz; k++) for (let j = 0; j < cny; j++) for (let i = 0; i < cnx; i++)
    cval[cidx(i, j, k)] = sdf(bmin.x + i * C * cell, bmin.y + j * C * cell, bmin.z + k * C * cell);
  const margin = C * cell * 1.9;
  for (let ck = 0; ck < cnz - 1; ck++) for (let cj = 0; cj < cny - 1; cj++) for (let ci = 0; ci < cnx - 1; ci++) {
    let allFar = true, s0 = Math.sign(cval[cidx(ci, cj, ck)]), mn = Infinity;
    for (let c = 0; c < 8 && allFar; c++) {
      const d = cval[cidx(ci + (c & 1), cj + ((c >> 1) & 1), ck + ((c >> 2) & 1))];
      if (Math.abs(d) < margin || Math.sign(d) !== s0) allFar = false;
      mn = Math.min(mn, Math.abs(d));
    }
    const i0 = ci * C, j0 = cj * C, k0 = ck * C;
    const i1 = Math.min(i0 + C, nx - 1), j1 = Math.min(j0 + C, ny - 1), k1 = Math.min(k0 + C, nz - 1);
    for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const id = idx(i, j, k);
      if (done[id]) continue;
      val[id] = allFar ? s0 * mn : sdf(X(i), Y(j), Z(k));
      done[id] = 1;
    }
  }
  // vertices per cell
  const cnxv = nx - 1, cnyv = ny - 1;
  const cellVert = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const pos = [];
  const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const cv = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) {
      const d = val[idx(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1))];
      cv[c] = d; if (d < 0) mask |= 1 << c;
    }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of EDGES) {
      const da = cv[a], db = cv[b];
      if ((da < 0) === (db < 0)) continue;
      const t = da / (da - db);
      const ax = a & 1, ay = (a >> 1) & 1, az = (a >> 2) & 1, bx = b & 1, by = (b >> 1) & 1, bz = (b >> 2) & 1;
      sx += ax + (bx - ax) * t; sy += ay + (by - ay) * t; sz += az + (bz - az) * t; n++;
    }
    cellVert[i + cnxv * (j + cnyv * k)] = pos.length / 3;
    pos.push(X(i) + sx / n * cell, Y(j) + sy / n * cell, Z(k) + sz / n * cell);
  }
  const cvi = (i, j, k) => cellVert[i + cnxv * (j + cnyv * k)];
  const index = [];
  const P = pos;
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) { const t = b; b = d; d = t; }
    // split along shorter diagonal
    const dac = (P[a * 3] - P[c * 3]) ** 2 + (P[a * 3 + 1] - P[c * 3 + 1]) ** 2 + (P[a * 3 + 2] - P[c * 3 + 2]) ** 2;
    const dbd = (P[b * 3] - P[d * 3]) ** 2 + (P[b * 3 + 1] - P[d * 3 + 1]) ** 2 + (P[b * 3 + 2] - P[d * 3 + 2]) ** 2;
    if (dac < dbd) index.push(a, b, c, a, c, d); else index.push(a, b, d, b, c, d);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const v0 = val[idx(i, j, k)];
    const in0 = v0 < 0;
    // x edge
    if (i < nx - 1 && (val[idx(i + 1, j, k)] < 0) !== in0)
      quad(cvi(i, j - 1, k - 1), cvi(i, j, k - 1), cvi(i, j, k), cvi(i, j - 1, k), !in0);
    if (j < ny - 1 && (val[idx(i, j + 1, k)] < 0) !== in0)
      quad(cvi(i - 1, j, k - 1), cvi(i - 1, j, k), cvi(i, j, k), cvi(i, j, k - 1), !in0);
    if (k < nz - 1 && (val[idx(i, j, k + 1)] < 0) !== in0)
      quad(cvi(i - 1, j - 1, k), cvi(i, j - 1, k), cvi(i, j, k), cvi(i - 1, j, k), !in0);
  }
  // project to surface & normals from gradient
  const nv = pos.length / 3;
  const nrm = new Float32Array(nv * 3);
  const e = cell * 0.35;
  const iters = opt.project ?? 3;
  for (let v = 0; v < nv; v++) {
    let x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    for (let it = 0; it < iters; it++) {
      const d = sdf(x, y, z);
      const gx = sdf(x + e, y, z) - sdf(x - e, y, z), gy = sdf(x, y + e, z) - sdf(x, y - e, z), gz = sdf(x, y, z + e) - sdf(x, y, z - e);
      const gl = Math.hypot(gx, gy, gz) || 1;
      const step = clamp(d, -cell * 0.6, cell * 0.6);
      x -= gx / gl * step; y -= gy / gl * step; z -= gz / gl * step;
    }
    pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z;
    const en = opt.normalEps ?? cell * 0.6;
    const gx = sdf(x + en, y, z) - sdf(x - en, y, z), gy = sdf(x, y + en, z) - sdf(x, y - en, z), gz = sdf(x, y, z + en) - sdf(x, y, z - en);
    const gl = Math.hypot(gx, gy, gz) || 1;
    nrm[v * 3] = gx / gl; nrm[v * 3 + 1] = gy / gl; nrm[v * 3 + 2] = gz / gl;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setIndex(index);
  // fix winding against normals (surface-nets orientation convention)
  const ia = g.index.array;
  let agree = 0, total = 0;
  const A = new THREE.Vector3(), B = new THREE.Vector3(), Cc = new THREE.Vector3(), Nn = new THREE.Vector3();
  for (let t = 0; t < ia.length; t += 3 * 17) {
    A.fromArray(pos, ia[t] * 3); B.fromArray(pos, ia[t + 1] * 3); Cc.fromArray(pos, ia[t + 2] * 3);
    B.sub(A); Cc.sub(A); Nn.crossVectors(B, Cc);
    A.fromArray(nrm, ia[t] * 3);
    if (Nn.dot(A) > 0) agree++; total++;
  }
  if (agree < total / 2) for (let t = 0; t < ia.length; t += 3) { const tmp = ia[t + 1]; ia[t + 1] = ia[t + 2]; ia[t + 2] = tmp; }
  return g;
}

/* ------------------------------------------------------------------ */
/* geometry plumbing: skin attributes, colors, merge                   */
/* ------------------------------------------------------------------ */
function ensureAttrs(g, { color = [1, 1, 1], bone = null, weightFn = null } = {}) {
  if (g.index === null) {
    const n = g.attributes.position.count; const a = new Uint32Array(n); for (let i = 0; i < n; i++) a[i] = i; g.setIndex(new THREE.BufferAttribute(a, 1));
  }
  const n = g.attributes.position.count;
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = color[0]; col[i * 3 + 1] = color[1]; col[i * 3 + 2] = color[2]; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  const p = g.attributes.position;
  for (let i = 0; i < n; i++) {
    if (weightFn) {
      const w = weightFn(p.getX(i), p.getY(i), p.getZ(i));
      for (let k = 0; k < 4; k++) { si[i * 4 + k] = w[k * 2]; sw[i * 4 + k] = w[k * 2 + 1]; }
    } else { si[i * 4] = bone; sw[i * 4] = 1; }
  }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color', 'skinIndex', 'skinWeight'].includes(k)) g.deleteAttribute(k);
  return g;
}
function merge(geoms) {
  const names = ['position', 'normal', 'uv', 'color', 'skinIndex', 'skinWeight'];
  let nv = 0, ni = 0;
  for (const g of geoms) { nv += g.attributes.position.count; ni += g.index.count; }
  const out = new THREE.BufferGeometry();
  for (const name of names) {
    const s = geoms[0].attributes[name];
    const Arr = s.array.constructor;
    const arr = new Arr(nv * s.itemSize);
    let o = 0;
    for (const g of geoms) { arr.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, s.itemSize));
  }
  const ind = new Uint32Array(ni);
  let o = 0, base = 0;
  for (const g of geoms) { const a = g.index.array; for (let i = 0; i < a.length; i++) ind[o++] = a[i] + base; base += g.attributes.position.count; }
  out.setIndex(new THREE.BufferAttribute(ind, 1));
  geoms.forEach(g => g.dispose());
  return out;
}
function cullInside(g, sdf, thr = -0.0015) {
  const ia = g.index.array, p = g.attributes.position.array, keep = [];
  const inside = new Uint8Array(p.length / 3);
  for (let i = 0; i < inside.length; i++) inside[i] = sdf(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]) < thr ? 1 : 0;
  for (let t = 0; t < ia.length; t += 3) if (!(inside[ia[t]] && inside[ia[t + 1]] && inside[ia[t + 2]])) keep.push(ia[t], ia[t + 1], ia[t + 2]);
  g.setIndex(keep); return g;
}
const hex = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };

/* ------------------------------------------------------------------ */
/* canvas textures                                                     */
/* ------------------------------------------------------------------ */
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

function makeEnvCube() {
  // underwater environment: bright Snell's window above, blue horizon, black abyss
  const S = 64, faces = [];
  for (let f = 0; f < 6; f++) {
    const [c, x] = canvas(S, S);
    const img = x.createImageData(S, S);
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const a = (i + 0.5) / S * 2 - 1, b = (j + 0.5) / S * 2 - 1;
      let dx, dy, dz;
      switch (f) { case 0: dx = 1; dy = -b; dz = -a; break; case 1: dx = -1; dy = -b; dz = a; break;
        case 2: dx = a; dy = 1; dz = b; break; case 3: dx = a; dy = -1; dz = -b; break;
        case 4: dx = a; dy = -b; dz = 1; break; default: dx = -a; dy = -b; dz = -1; }
      const l = Math.hypot(dx, dy, dz); const y = dy / l;
      let r, g, bb;
      const up = smoothstep(-0.2, 1, y);
      r = mix(0.0, 0.10, up); g = mix(0.02, 0.38, up); bb = mix(0.07, 0.85, up);
      const win = smoothstep(0.72, 0.95, y); // snell window
      r += win * 0.75; g += win * 0.9; bb += win * 0.95;
      const k = (j * S + i) * 4;
      img.data[k] = clamp(r, 0, 1) * 255; img.data[k + 1] = clamp(g, 0, 1) * 255; img.data[k + 2] = clamp(bb, 0, 1) * 255; img.data[k + 3] = 255;
    }
    x.putImageData(img, 0, 0); faces.push(c);
  }
  const t = new THREE.CubeTexture(faces); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}
function makeTankTexture() {
  const [c, x] = canvas(512, 256); const r = rng(7);
  x.fillStyle = '#aeb9c4'; x.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 1400; i++) { const y = r() * 256; x.fillStyle = `rgba(${r() < .5 ? '255,255,255' : '40,50,60'},${0.03 + r() * 0.07})`; x.fillRect(0, y, 512, 0.6 + r()); }
  // royal-blue band + white text near the shoulder
  x.fillStyle = '#004fff'; x.fillRect(0, 176, 512, 22);
  x.fillStyle = '#e9f3ff'; x.font = 'bold 15px sans-serif';
  for (let i = 0; i < 4; i++) x.fillText('ALU 80  ·  207 BAR', i * 128 + 6, 193);
  x.fillStyle = '#1a232e'; x.font = '10px monospace';
  x.fillText('DOT-3AL 3000  S080  04 A 26', 20, 214); x.fillText('DOT-3AL 3000  S080  04 A 26', 276, 214);
  // hydro sticker
  x.fillStyle = '#f2f2ea'; x.fillRect(300, 118, 40, 46); x.fillStyle = '#d02a2a'; x.fillRect(300, 118, 40, 10);
  // scuffs
  for (let i = 0; i < 60; i++) { x.strokeStyle = `rgba(30,35,40,${0.08 + r() * 0.15})`; x.beginPath(); const px = r() * 512, py = r() * 170; x.moveTo(px, py); x.lineTo(px + (r() - .5) * 30, py + (r() - .5) * 6); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function makeCarbonTexture() {
  const [c, x] = canvas(256, 512);
  for (let j = 0; j < 512; j += 8) for (let i = 0; i < 256; i += 8) {
    const odd = ((i + j) / 8) % 2;
    const g = x.createLinearGradient(i, j, odd ? i + 8 : i, odd ? j : j + 8);
    g.addColorStop(0, '#0b0e13'); g.addColorStop(0.5, odd ? '#2a3240' : '#1b212b'); g.addColorStop(1, '#0b0e13');
    x.fillStyle = g; x.fillRect(i, j, 8, 8);
  }
  // cyan accent chevron near the tip + logo stripe
  x.fillStyle = 'rgba(0,204,255,0.85)'; x.fillRect(0, 470, 256, 4);
  x.fillStyle = 'rgba(0,79,255,0.9)'; x.fillRect(0, 478, 256, 9);
  x.fillStyle = 'rgba(230,240,255,0.65)'; x.font = 'bold 22px sans-serif'; x.save(); x.translate(128, 120); x.rotate(-Math.PI / 2); x.textAlign = 'center'; x.fillText('ABYSS · CARBON', 0, 8); x.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function makeGaugeTexture() {
  const [c, x] = canvas(128, 128);
  x.fillStyle = '#0b0f16'; x.fillRect(0, 0, 128, 128);
  x.fillStyle = '#e8eef2'; x.beginPath(); x.arc(64, 64, 56, 0, 7); x.fill();
  x.fillStyle = '#d73030'; x.beginPath(); x.moveTo(64, 64); x.arc(64, 64, 54, Math.PI * 0.75, Math.PI * 0.95); x.fill();
  x.fillStyle = '#e8eef2'; x.beginPath(); x.arc(64, 64, 44, 0, 7); x.fill();
  x.strokeStyle = '#111'; x.lineWidth = 2;
  for (let i = 0; i <= 12; i++) { const a = Math.PI * 0.75 + i / 12 * Math.PI * 1.5; x.beginPath(); x.moveTo(64 + Math.cos(a) * 44, 64 + Math.sin(a) * 44); x.lineTo(64 + Math.cos(a) * 54, 64 + Math.sin(a) * 54); x.stroke(); }
  x.strokeStyle = '#004fff'; x.lineWidth = 3; x.beginPath(); x.moveTo(64, 64); const a = Math.PI * 1.9; x.lineTo(64 + Math.cos(a) * 46, 64 + Math.sin(a) * 46); x.stroke();
  x.fillStyle = '#111'; x.font = 'bold 12px sans-serif'; x.textAlign = 'center'; x.fillText('BAR', 64, 92);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/* ------------------------------------------------------------------ */
/* shader injections                                                   */
/* ------------------------------------------------------------------ */
function addRim(mat, rim, extraFrag = null) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    if (prev) prev(shader, r);
    shader.uniforms.uRimColor = { value: rim.color };
    shader.uniforms.uRimStrength = rim.strength;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRimColor; uniform float uRimStrength;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          vec3 vdir = normalize( vViewPosition );
          float fr = pow( 1.0 - clamp( abs( dot( normal, vdir ) ), 0.0, 1.0 ), 3.0 );
          // stronger on the upper (lit) side of the silhouette
          totalEmissiveRadiance += uRimColor * fr * uRimStrength;
        }`);
  };
  mat.customProgramCacheKey = () => 'rim' + (extraFrag ? extraFrag : '');
  return mat;
}

const BODY_SHADER_VERT_PARS = 'varying vec3 vBind;\n';
const BODY_SHADER_FRAG = /* glsl */`
varying vec3 vBind;
float seamLine(float d, float w){ float fw = max(fwidth(d), 1e-5); return 1.0 - smoothstep(w*0.5, w*0.5 + fw*1.2, abs(d)); }
float hash3(vec3 p){ p = fract(p*0.3183099 + .1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
`;
function bodyMaterialPatch(mat, rim) {
  addRim(mat, rim, 'body');
  const rimPatch = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    rimPatch(shader, r);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + BODY_SHADER_VERT_PARS)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBind = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + BODY_SHADER_FRAG)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 bp = vBind; float ax = abs(bp.x);
        float seam = 0.0; float pipe = 0.0; float stitch = 0.0;
        // --- skin of the face (hood opening)
        vec2 fe = vec2(bp.x / 0.058, (bp.y - 1.612) / 0.078);
        float faceR = length(fe);
        float face = (1.0 - smoothstep(0.92, 1.0, faceR)) * step(0.045, bp.z);
        float hoodLip = seamLine(faceR - 1.03, 0.07) * step(0.03, bp.z);
        // --- torso side panels (lighter charcoal-blue) & side seams with royal-blue piping
        float torso = step(0.86, bp.y) * step(bp.y, 1.46) * step(ax, 0.24);
        float sideD = bp.z + 0.012;
        float sidePanel = torso * (1.0 - smoothstep(0.035, 0.04, abs(sideD + 0.01))) * step(0.08, ax);
        seam += torso * step(0.09, ax) * seamLine(sideD - 0.028, 0.004);
        pipe += torso * step(0.09, ax) * seamLine(sideD + 0.048, 0.006);
        // chest yoke seam
        seam += step(0.03, bp.z) * step(ax, 0.2) * seamLine(bp.y - 1.355 + 0.25*bp.x*bp.x, 0.004);
        // back zipper
        float zipR = step(bp.z, -0.04) * step(0.94, bp.y) * step(bp.y, 1.44);
        float zip = zipR * seamLine(bp.x, 0.012);
        // legs: outer seam + knee pads
        float leg = step(bp.y, 0.9) * step(0.02, ax);
        float legAxisZ = mix(0.0, -0.02, clamp((0.93 - bp.y)/0.84, 0.0, 1.0));
        seam += leg * step(0.11, ax) * seamLine(bp.z - legAxisZ, 0.004);
        pipe += leg * step(0.11, ax) * seamLine(bp.z - legAxisZ - 0.012, 0.005) * step(0.16, bp.y);
        vec2 kp = vec2((ax - 0.11) / 0.05, (bp.y - 0.5) / 0.075);
        float knee = (1.0 - smoothstep(0.85, 1.0, length(kp))) * step(0.02, bp.z);
        seam += seamLine(length(kp) - 1.0, 0.08) * step(0.02, bp.z) * leg;
        // arms: seam on the outer side + cuffs
        vec2 sh = vec2(0.19, 1.44); vec2 ad = vec2(0.5, -0.866);
        vec2 rel = vec2(ax, bp.y) - sh; float sA = dot(rel, ad); float perp = rel.x*ad.y - rel.y*ad.x;
        float arm = step(0.05, sA) * step(ax, 0.75) * step(0.17, ax);
        seam += arm * step(sA, 0.52) * seamLine(bp.z, 0.004);
        pipe += arm * step(sA, 0.52) * step(0.0, -perp) * seamLine(bp.z - 0.010, 0.004);
        seam += arm * seamLine(sA - 0.535, 0.006);
        float glove = arm * step(0.545, sA);
        // ankle cuff + hood/neck seam
        seam += step(ax, 0.2) * seamLine(bp.y - 0.15, 0.006) * step(bp.y, 0.3);
        seam += step(bp.y, 1.6) * seamLine(bp.y - 1.505 - 0.12*bp.z, 0.005);
        // flatlock stitching either side of seams
        stitch = seam * step(0.5, fract((bp.x + bp.y + bp.z) * 260.0));
        // base neoprene
        vec3 neo = diffuseColor.rgb;
        vec3 col = mix(neo, vec3(0.055, 0.075, 0.11), sidePanel);
        col = mix(col, vec3(0.07, 0.075, 0.085), knee * 0.9);
        col = mix(col, vec3(0.02, 0.022, 0.026), glove);
        col = mix(col, vec3(0.012), clamp(seam, 0.0, 1.0) * 0.85);
        col = mix(col, vec3(0.20, 0.24, 0.30), clamp(stitch, 0.0, 1.0) * 0.25);
        col = mix(col, vec3(0.0, 0.31, 1.0), clamp(pipe, 0.0, 1.0) * 0.9);
        col = mix(col, vec3(0.09, 0.09, 0.1), zip);
        vec3 skin = vec3(0.62, 0.42, 0.34) * (0.9 + 0.1 * hash3(floor(bp * 900.0)));
        col = mix(col, skin, face);
        col = mix(col, vec3(0.01), hoodLip * (1.0 - face));
        diffuseColor.rgb = col;
        float vRough = 0.0; vRough += knee * 0.25 + glove * 0.1 - face * 0.12 + zip * -0.3;
        float neoGrain = hash3(floor(bp * 1400.0)) * 0.08;
      `)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + vRough + neoGrain, 0.05, 1.0);');
  };
  mat.customProgramCacheKey = () => 'diverBody';
  return mat;
}

/* ------------------------------------------------------------------ */
/* the diver                                                           */
/* ------------------------------------------------------------------ */
export function createDiver(opts = {}) {
  const t0 = performance.now();
  const o = Object.assign({
    bodyCell: 0.014,
    rimColor: 0x00ccff, rimStrength: 0.42,
    torch: true, torchColor: 0x7fe6ff, torchIntensity: 1.0, torchLength: 4.0,
    bubbles: true, swimSpeed: 1.0, headDownDeg: 9,
    suitColor: 0x0b111c,
  }, opts);
  const rimStrength = { value: o.rimStrength };
  const rim = { color: new THREE.Color(o.rimColor), strength: rimStrength };

  /* ---------------- skeleton (bind = standing, facing +z, arms in A-pose, toes pointed) */
  const SH = v3(0.19, 1.44, 0), AD = v3(0.5, -0.866, 0).normalize();
  const EL = SH.clone().addScaledVector(AD, 0.29), WR = EL.clone().addScaledVector(AD, 0.255);
  const HJ = v3(0.10, 0.93, 0), KN = v3(0.11, 0.50, 0.012), AN = v3(0.115, 0.09, -0.02);
  const TOE = v3(0.115, -0.135, 0.0);
  const BLADE_ANGLE = 0.3;
  const LDIR = v3(0, -Math.cos(BLADE_ANGLE), -Math.sin(BLADE_ANGLE));
  const R0 = TOE.clone().addScaledVector(LDIR, 0.02);
  const BL = 0.74; // blade length
  const mirror = (p) => v3(-p.x, p.y, p.z);

  const boneDefs = [];
  const B = {};
  const addBone = (name, parent, pos) => { B[name] = boneDefs.length; boneDefs.push({ name, parent, pos }); };
  addBone('hips', null, v3(0, 0.95, 0));
  addBone('spine', 'hips', v3(0, 1.07, 0));
  addBone('chest', 'spine', v3(0, 1.24, 0));
  addBone('neck', 'chest', v3(0, 1.47, -0.01));
  addBone('head', 'neck', v3(0, 1.585, 0.0));
  for (const s of ['L', 'R']) {
    const m = s === 'L' ? (p => p.clone()) : mirror;
    addBone('upperArm' + s, 'chest', m(SH));
    addBone('foreArm' + s, 'upperArm' + s, m(EL));
    addBone('hand' + s, 'foreArm' + s, m(WR));
    addBone('thigh' + s, 'hips', m(HJ));
    addBone('shin' + s, 'thigh' + s, m(KN));
    addBone('foot' + s, 'shin' + s, m(AN));
    addBone('finA' + s, 'foot' + s, m(R0));
    addBone('finB' + s, 'finA' + s, m(R0.clone().addScaledVector(LDIR, BL * 0.33)));
    addBone('finC' + s, 'finB' + s, m(R0.clone().addScaledVector(LDIR, BL * 0.66)));
  }
  const bones = boneDefs.map(d => { const b = new THREE.Bone(); b.name = d.name; return b; });
  boneDefs.forEach((d, i) => {
    if (d.parent) { bones[B[d.parent]].add(bones[i]); bones[i].position.copy(d.pos).sub(boneDefs[B[d.parent]].pos); }
    else bones[i].position.copy(d.pos);
  });

  /* ---------------- body SDF primitives, tagged with bones */
  const prims = []; // {f, bone, group}
  const P = (group, bone, f) => prims.push({ group, bone: B[bone], f });
  const E = (c, r, basis) => makeEllipsoid(c, r, basis);
  const RC = (a, b, r1, r2, sx) => makeRoundCone(a, b, r1, r2, sx);
  // torso
  P('torso', 'hips', E(v3(0, 0.935, -0.005), v3(0.162, 0.11, 0.102)));
  P('torso', 'hips', E(v3(0.068, 0.875, -0.052), v3(0.083, 0.095, 0.074)));
  P('torso', 'hips', E(v3(-0.068, 0.875, -0.052), v3(0.083, 0.095, 0.074)));
  P('torso', 'spine', E(v3(0, 1.0, 0.018), v3(0.138, 0.10, 0.094)));
  P('torso', 'spine', E(v3(0, 1.085, 0.0), v3(0.142, 0.11, 0.096)));
  P('torso', 'chest', E(v3(0, 1.26, 0.006), v3(0.158, 0.17, 0.11)));
  P('torso', 'chest', E(v3(0.07, 1.33, 0.068), v3(0.085, 0.062, 0.045)));
  P('torso', 'chest', E(v3(-0.07, 1.33, 0.068), v3(0.085, 0.062, 0.045)));
  P('torso', 'chest', E(v3(0, 1.315, -0.035), v3(0.182, 0.125, 0.085)));
  P('torso', 'chest', RC(v3(-0.15, 1.425, -0.012), v3(0.15, 1.425, -0.012), 0.062, 0.062));
  P('torso', 'chest', RC(v3(0, 1.49, -0.028), v3(0.15, 1.44, -0.02), 0.045, 0.05));
  P('torso', 'chest', RC(v3(0, 1.49, -0.028), v3(-0.15, 1.44, -0.02), 0.045, 0.05));
  P('torso', 'upperArmL', E(v3(0.205, 1.418, 0.0), v3(0.064, 0.085, 0.07)));
  P('torso', 'upperArmR', E(v3(-0.205, 1.418, 0.0), v3(0.064, 0.085, 0.07)));
  // neck & head (hooded)
  P('head', 'neck', RC(v3(0, 1.40, -0.018), v3(0, 1.615, -0.004), 0.066, 0.06));
  P('head', 'head', E(v3(0, 1.665, 0.004), v3(0.08, 0.112, 0.098)));
  P('head', 'head', E(v3(0, 1.597, 0.036), v3(0.064, 0.05, 0.068)));
  P('head', 'head', E(v3(0, 1.566, 0.08), v3(0.03, 0.022, 0.026)));
  P('head', 'head', E(v3(0.042, 1.632, 0.071), v3(0.032, 0.028, 0.032)));
  P('head', 'head', E(v3(-0.042, 1.632, 0.071), v3(0.032, 0.028, 0.032)));
  P('head', 'head', E(v3(0, 1.704, 0.078), v3(0.066, 0.022, 0.03)));
  P('head', 'head', RC(v3(0, 1.675, 0.098), v3(0, 1.632, 0.12), 0.011, 0.016));
  P('head', 'head', E(v3(0.078, 1.655, -0.004), v3(0.014, 0.03, 0.022)));
  P('head', 'head', E(v3(-0.078, 1.655, -0.004), v3(0.014, 0.03, 0.022)));
  // arms
  for (const s of ['L', 'R']) {
    const m = s === 'L' ? (p => p.clone()) : mirror;
    const ad = s === 'L' ? AD.clone() : v3(-AD.x, AD.y, AD.z);
    const bas = basisFromAxis(ad, v3(0, 0, 1));
    const g = 'arm' + s;
    P(g, 'upperArm' + s, RC(m(SH), m(EL), 0.05, 0.04));
    P(g, 'upperArm' + s, E(m(SH).addScaledVector(ad, 0.15).add(v3(0, 0, 0.014)), v3(0.11, 0.04, 0.044), bas));
    P(g, 'upperArm' + s, E(m(SH).addScaledVector(ad, 0.13).add(v3(0, 0, -0.016)), v3(0.12, 0.042, 0.04), bas));
    P(g, 'foreArm' + s, RC(m(EL), m(WR), 0.042, 0.027));
    P(g, 'foreArm' + s, E(m(EL).addScaledVector(ad, 0.075).add(v3(0, 0, 0.004)), v3(0.09, 0.041, 0.046), bas));
    // hand: mitt-like glove with thumb and a hint of fingers
    const hc = m(WR).addScaledVector(ad, 0.085);
    P(g, 'hand' + s, E(hc, v3(0.088, 0.019, 0.046), bas));
    P(g, 'hand' + s, E(m(WR).addScaledVector(ad, 0.04), v3(0.045, 0.024, 0.044), bas));
    P(g, 'hand' + s, RC(m(WR).addScaledVector(ad, 0.025).add(v3(0, 0, 0.032)), m(WR).addScaledVector(ad, 0.085).add(v3(0, 0, 0.05)), 0.014, 0.010));
    for (let f = 0; f < 4; f++) {
      const zz = -0.03 + f * 0.0195;
      P(g, 'hand' + s, RC(m(WR).addScaledVector(ad, 0.1).add(v3(0, 0, zz)), m(WR).addScaledVector(ad, 0.165 - Math.abs(f - 1.3) * 0.012).add(v3(0, 0, zz * 1.05)), 0.0105, 0.0085));
    }
  }
  // legs
  for (const s of ['L', 'R']) {
    const m = s === 'L' ? (p => p.clone()) : mirror; const sg = s === 'L' ? 1 : -1;
    const g = 'leg' + s;
    P(g, 'thigh' + s, RC(m(HJ), m(KN), 0.083, 0.054));
    P(g, 'thigh' + s, E(v3(sg * 0.106, 0.70, 0.028), v3(0.068, 0.17, 0.066)));
    P(g, 'thigh' + s, E(v3(sg * 0.13, 0.79, -0.006), v3(0.055, 0.12, 0.064)));
    P(g, 'thigh' + s, E(v3(sg * 0.10, 0.71, -0.034), v3(0.064, 0.15, 0.06)));
    P(g, 'shin' + s, E(v3(sg * 0.11, 0.50, 0.024), v3(0.047, 0.05, 0.045)));
    P(g, 'shin' + s, RC(m(KN), m(AN), 0.05, 0.031));
    P(g, 'shin' + s, E(v3(sg * 0.113, 0.36, -0.03), v3(0.051, 0.105, 0.054)));
    P(g, 'shin' + s, E(v3(sg * 0.097, 0.385, -0.02), v3(0.04, 0.09, 0.045)));
    P(g, 'foot' + s, RC(v3(sg * 0.115, 0.06, -0.036), m(TOE), 0.04, 0.025, 1.25));
  }
  const groups = {};
  prims.forEach(p => (groups[p.group] ||= []).push(p));
  const K = { torso: 0.04, head: 0.022, armL: 0.022, armR: 0.022, legL: 0.03, legR: 0.03 };
  const groupSDF = (name, x, y, z) => { let d = 1e9; const k = K[name]; for (const p of groups[name]) d = smin(d, p.f(x, y, z), k); return d; };
  const bodySDF = (x, y, z) => {
    let d = groupSDF('torso', x, y, z);
    d = smin(d, groupSDF('head', x, y, z), 0.03);
    // arms only near their side for speed
    if (x > 0.12) d = smin(d, groupSDF('armL', x, y, z), 0.02);
    if (x < -0.12) d = smin(d, groupSDF('armR', x, y, z), 0.02);
    if (y < 1.0) { if (x > -0.06) d = smin(d, groupSDF('legL', x, y, z), 0.028); if (x < 0.06) d = smin(d, groupSDF('legR', x, y, z), 0.028); }
    return d;
  };
  const headSDF = (x, y, z) => groupSDF('head', x, y, z);

  // skin weights from primitive proximity
  const torsoBones = new Set([B.hips, B.spine, B.chest, B.neck, B.head]);
  function weightsAt(x, y, z, allowed = null, tau = 0.013) {
    const acc = new Map();
    for (const p of prims) {
      if (allowed && !allowed.has(p.bone)) continue;
      const d = p.f(x, y, z);
      if (d > 0.09) continue;
      const w = Math.exp(-Math.max(d, -0.01) / tau);
      acc.set(p.bone, (acc.get(p.bone) || 0) + w);
    }
    let arr = [...acc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
    if (arr.length === 0) arr = [[B.chest, 1]];
    let s = arr.reduce((a, b) => a + b[1], 0);
    arr = arr.map(([b, w]) => [b, w / s]).filter(a => a[1] > 0.02);
    s = arr.reduce((a, b) => a + b[1], 0);
    const out = [0, 0, 0, 0, 0, 0, 0, 0];
    arr.forEach(([b, w], i) => { out[i * 2] = b; out[i * 2 + 1] = w / s; });
    return out;
  }
  const rigidW = (bone) => [bone, 1, 0, 0, 0, 0, 0, 0];
  const blendW = (b0, b1, t) => [b0, 1 - t, b1, t, 0, 0, 0, 0];

  /* ---------------- body mesh */
  const bodyGeo = polygonize(bodySDF, v3(-0.68, -0.18, -0.17), v3(0.68, 1.81, 0.17), o.bodyCell);
  ensureAttrs(bodyGeo, { weightFn: (x, y, z) => weightsAt(x, y, z) });

  /* ---------------- gear (soft: nylon/rubber, vertex-coloured) */
  const gearParts = [];
  const nylon = hex(0x121a28), black = hex(0x07090c), lead = hex(0x3b4048), webbing = hex(0x0c0f14), accent = hex(0x004fff);
  // BCD vest: shell conforming to the torso
  const shell = (inner, outer) => (x, y, z) => { const d = bodySDF(x, y, z); return smax(d - outer, inner - d, 0.004); };
  const vestRegion = (x, y, z) => {
    const ax = Math.abs(x);
    let r = makeRoundBox(v3(0, 1.245, -0.12), v3(0.21, 0.215, 0.12), 0.03)(x, y, z);     // back + sides
    const strap = Math.max(Math.abs(ax - 0.105) - 0.034, Math.abs(y - 1.33) - 0.15, -z - 0.02); // shoulder straps front
    r = smin(r, strap, 0.02);
    const cumm = Math.max(Math.abs(y - 1.075) - 0.04, -0.5); // cummerbund all round
    r = smin(r, cumm, 0.015);
    const chestStrap = Math.max(Math.abs(y - 1.27) - 0.014, ax - 0.12, -z);
    r = smin(r, chestStrap, 0.01);
    return r;
  };
  const vestSDF = (x, y, z) => smax(shell(-0.01, 0.016)(x, y, z), vestRegion(x, y, z), 0.008);
  const vestGeo = cullInside(polygonize(vestSDF, v3(-0.26, 1.0, -0.2), v3(0.26, 1.53, 0.18), 0.0125), bodySDF);
  gearParts.push(ensureAttrs(vestGeo, { color: nylon, weightFn: (x, y, z) => weightsAt(x, y, z, torsoBones, 0.03) }));
  // shoulder pads / wing bladder behind (rigid chest)
  const wingSDF = (x, y, z) => {
    let d = makeRoundBox(v3(0, 1.24, -0.155), v3(0.13, 0.2, 0.028), 0.025)(x, y, z);
    d = smin(d, E(v3(0.11, 1.2, -0.2), v3(0.05, 0.17, 0.06))(x, y, z), 0.03);
    d = smin(d, E(v3(-0.11, 1.2, -0.2), v3(0.05, 0.17, 0.06))(x, y, z), 0.03);
    return d;
  };
  gearParts.push(ensureAttrs(polygonize(wingSDF, v3(-0.2, 0.98, -0.28), v3(0.2, 1.48, -0.1), 0.019), { color: nylon, bone: B.chest }));
  // weight belt + lead blocks
  const beltSDF = (x, y, z) => smax(shell(-0.008, 0.022)(x, y, z), Math.abs(y - 0.955 + 0.05 * z) - 0.024, 0.004);
  gearParts.push(ensureAttrs(cullInside(polygonize(beltSDF, v3(-0.2, 0.88, -0.16), v3(0.2, 1.03, 0.16), 0.011), bodySDF), { color: webbing, weightFn: (x, y, z) => weightsAt(x, y, z, new Set([B.hips, B.spine]), 0.03) }));
  const leadSpots = [[0.12, 0.06], [-0.12, 0.06], [0.15, -0.04], [-0.15, -0.04]];
  for (const [lx, lz] of leadSpots) {
    // find belt surface along the outward direction at this spot
    const dir = v3(lx, 0, lz).normalize();
    let r = 0.05; while (bodySDF(dir.x * r, 0.955, dir.z * r) < 0.022 && r < 0.3) r += 0.002;
    const c = v3(dir.x * (r + 0.012), 0.955, dir.z * (r + 0.012));
    const bas = basisFromAxis(v3(-dir.z, 0, dir.x), v3(0, 1, 0));
    const g = polygonize(makeRoundBox(c, v3(0.034, 0.028, 0.013), 0.006, bas), c.clone().subScalar(0.05), c.clone().addScalar(0.05), 0.0095);
    gearParts.push(ensureAttrs(g, { color: lead, bone: B.hips }));
  }
  // mask strap (around hood) + mask frame + regulator 2nd stage
  const strapN = v3(0, 0.96, 0.28).normalize();
  const strapSDF = (x, y, z) => {
    const d = headSDF(x, y, z);
    const sh = smax(d - 0.007, -0.006 - d, 0.002);
    const slab = Math.abs((x) * strapN.x + (y - 1.672) * strapN.y + (z - 0.0) * strapN.z) - 0.011;
    return smax(smax(sh, slab, 0.003), z - 0.075, 0.004);
  };
  gearParts.push(ensureAttrs(cullInside(polygonize(strapSDF, v3(-0.11, 1.6, -0.12), v3(0.11, 1.76, 0.1), 0.0062), headSDF), { color: black, bone: B.head }));
  const maskC = v3(0, 1.668, 0.114);
  const bend = (x, z) => z + 3.2 * x * x;
  const maskFrameSDF = (x, y, z) => {
    const zb = bend(x, z);
    let d = makeRoundBox(maskC, v3(0.074, 0.035, 0.019), 0.014)(x, y, zb);
    d = smin(d, RC(v3(0, 1.648, 0.122), v3(0, 1.62, 0.134), 0.022, 0.024)(x, y, zb), 0.012);
    // skirt meeting the face
    d = smin(d, makeRoundBox(maskC.clone().add(v3(0, -0.006, -0.022)), v3(0.08, 0.044, 0.012), 0.012)(x, y, zb), 0.01);
    // lens recesses
    const lens = Math.min(
      makeRoundBox(v3(0.034, 1.672, 0.14), v3(0.029, 0.024, 0.012), 0.01)(x, y, zb),
      makeRoundBox(v3(-0.034, 1.672, 0.14), v3(0.029, 0.024, 0.012), 0.01)(x, y, zb));
    d = smax(d, -lens, 0.003);
    return d;
  };
  gearParts.push(ensureAttrs(polygonize(maskFrameSDF, v3(-0.1, 1.58, 0.06), v3(0.1, 1.73, 0.17), 0.0058), { color: hex(0x0a0d12), bone: B.head }));
  // strap buckles at the mask sides
  for (const s of [1, -1]) {
    const c = v3(s * 0.083, 1.672, 0.07);
    gearParts.push(ensureAttrs(polygonize(makeRoundBox(c, v3(0.006, 0.016, 0.014), 0.004), c.clone().subScalar(0.03), c.clone().addScalar(0.03), 0.005), { color: black, bone: B.head }));
  }
  // regulator second stage
  const regC = v3(0, 1.586, 0.142);
  const regSDF = (x, y, z) => {
    let d = RC(v3(0, 1.586, 0.118), v3(0, 1.586, 0.152), 0.03, 0.027)(x, y, z);
    d = smin(d, makeRoundBox(v3(0, 1.553, 0.135), v3(0.034, 0.012, 0.014), 0.008)(x, y, z), 0.012); // exhaust tee
    d = smin(d, RC(v3(-0.02, 1.592, 0.134), v3(-0.045, 1.596, 0.13), 0.012, 0.011)(x, y, z), 0.006); // hose port
    d = smax(d, -makeRoundBox(v3(0, 1.586, 0.158), v3(0.016, 0.016, 0.006), 0.006)(x, y, z), 0.003); // purge recess
    return d;
  };
  gearParts.push(ensureAttrs(polygonize(regSDF, v3(-0.07, 1.53, 0.09), v3(0.06, 1.63, 0.175), 0.0058), { color: hex(0x0b0d10), bone: B.head }));
  // hoses (tube geometry along routes pushed outside the body)
  const pushOut = (p, min, sdf = bodySDF) => {
    for (let it = 0; it < 40; it++) {
      const d = sdf(p.x, p.y, p.z); if (d >= min) break;
      const e = 0.002; const g = v3(sdf(p.x + e, p.y, p.z) - sdf(p.x - e, p.y, p.z), sdf(p.x, p.y + e, p.z) - sdf(p.x, p.y - e, p.z), sdf(p.x, p.y, p.z + e) - sdf(p.x, p.y, p.z - e)).normalize();
      p.addScaledVector(g, min - d + 0.001);
    }
    return p;
  };
  const gearSDF = (x, y, z) => Math.min(bodySDF(x, y, z), vestSDF(x, y, z) , wingSDF(x, y, z));
  function hose(points, radius, color, weightFn, { corrugate = 0, seg = 56, clear = 0.012 } = {}) {
    const pts = points.map((p, i) => (i === 0 || i === points.length - 1) ? p : pushOut(p.clone(), clear + radius, gearSDF));
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const g = new THREE.TubeGeometry(curve, seg, radius, 8, false);
    if (corrugate) {
      const pos = g.attributes.position, nrm = g.attributes.normal;
      for (let i = 0; i < pos.count; i++) {
        const ring = Math.floor(i / 9); const amp = (Math.sin(ring * Math.PI * 0.5 * 2) > 0 ? 1 : -1) * corrugate;
        pos.setXYZ(i, pos.getX(i) + nrm.getX(i) * amp, pos.getY(i) + nrm.getY(i) * amp, pos.getZ(i) + nrm.getZ(i) * amp);
      }
    }
    // weight by parameter along curve
    const ts = new Float32Array(g.attributes.position.count);
    for (let i = 0; i < ts.length; i++) ts[i] = Math.floor(i / 9) / seg;
    let vi = 0;
    ensureAttrs(g, { color, weightFn: (x, y, z) => weightFn(ts[vi++], x, y, z) });
    return g;
  }
  const FS = v3(-0.03, 1.565, -0.255); // first stage (right side of valve)
  gearParts.push(hose([
    v3(-0.045, 1.596, 0.13), v3(-0.075, 1.585, 0.115), v3(-0.11, 1.545, 0.07), v3(-0.14, 1.5, 0.0),
    v3(-0.14, 1.5, -0.1), v3(-0.1, 1.54, -0.2), v3(-0.06, 1.565, -0.25), FS.clone().add(v3(-0.04, 0, 0))],
    0.0085, hex(0x0b0d11), (t) => t < 0.22 ? rigidW(B.head) : t < 0.45 ? blendW(B.head, B.chest, (t - 0.22) / 0.23) : rigidW(B.chest)));
  // spg hose to left hip console
  const SPG = v3(0.175, 1.0, 0.03);
  gearParts.push(hose([
    v3(0.04, 1.56, -0.255), v3(0.1, 1.52, -0.25), v3(0.17, 1.42, -0.2), v3(0.2, 1.3, -0.13), v3(0.2, 1.16, -0.06), v3(0.19, 1.06, 0.0), SPG.clone().add(v3(0, 0.03, 0))],
    0.0075, hex(0x0b0d11), (t) => t < 0.5 ? rigidW(B.chest) : t < 0.8 ? blendW(B.chest, B.spine, (t - 0.5) / 0.3) : blendW(B.spine, B.hips, Math.min(1, (t - 0.8) / 0.2))));
  // corrugated inflator hose over left shoulder
  gearParts.push(hose([
    v3(0.11, 1.46, -0.17), v3(0.14, 1.53, -0.07), v3(0.15, 1.51, 0.04), v3(0.15, 1.42, 0.115), v3(0.145, 1.32, 0.14), v3(0.14, 1.25, 0.15)],
    0.012, nylon, () => rigidW(B.chest), { corrugate: 0.0025, seg: 56 }));
  // inflator unit at end
  {
    const c = v3(0.14, 1.235, 0.155);
    const g = polygonize((x, y, z) => smin(RC(v3(0.14, 1.255, 0.152), v3(0.14, 1.2, 0.158), 0.016, 0.015)(x, y, z), makeRoundBox(v3(0.155, 1.215, 0.16), v3(0.012, 0.01, 0.01), 0.005)(x, y, z), 0.006),
      c.clone().subScalar(0.06), c.clone().addScalar(0.06), 0.006);
    gearParts.push(ensureAttrs(g, { color: hex(0x1a2230), bone: B.chest }));
  }
  // SPG console at the hip
  {
    const g = new THREE.CylinderGeometry(0.036, 0.034, 0.03, 28, 1);
    g.rotateZ(Math.PI / 2); g.translate(SPG.x + 0.01, SPG.y - 0.02, SPG.z);
    gearParts.push(ensureAttrs(g, { color: hex(0x10141c), bone: B.hips }));
  }
  // tank bands
  const TANK = { x: 0, z: -0.262, y0: 0.86, y1: 1.49, r: 0.092 };
  for (const by of [1.06, 1.3]) {
    const g = new THREE.CylinderGeometry(TANK.r + 0.004, TANK.r + 0.004, 0.045, 40, 1, true);
    g.translate(TANK.x, by, TANK.z);
    gearParts.push(ensureAttrs(g, { color: webbing, bone: B.chest }));
  }
  // valve handwheel (black)
  {
    const g = new THREE.CylinderGeometry(0.024, 0.024, 0.014, 18); g.rotateZ(Math.PI / 2); g.translate(0.065, 1.545, TANK.z);
    gearParts.push(ensureAttrs(g, { color: black, bone: B.chest }));
  }
  // torch body (on the left mask strap)
  const TORCH_P = v3(0.096, 1.695, 0.01);
  if (o.torch) {
    const g = new THREE.CylinderGeometry(0.016, 0.014, 0.10, 18); g.rotateX(Math.PI / 2); g.translate(TORCH_P.x, TORCH_P.y, TORCH_P.z);
    gearParts.push(ensureAttrs(g, { color: hex(0x151a22), bone: B.head }));
    const m = new THREE.BoxGeometry(0.012, 0.03, 0.03); m.translate(TORCH_P.x - 0.014, TORCH_P.y - 0.008, TORCH_P.z - 0.01);
    gearParts.push(ensureAttrs(m, { color: black, bone: B.head }));
  }
  const gearGeo = merge(gearParts);
  cullInside(bodyGeo, (x, y, z) => Math.min(vestSDF(x, y, z), beltSDF(x, y, z)), -0.004);

  /* ---------------- chrome bits */
  const chromeParts = [];
  {
    const valve = new THREE.CylinderGeometry(0.024, 0.026, 0.045, 20); valve.translate(TANK.x, TANK.y1 + 0.025, TANK.z); chromeParts.push(ensureAttrs(valve, { bone: B.chest }));
    const vb = polygonize(makeRoundBox(v3(0.01, 1.548, TANK.z), v3(0.045, 0.02, 0.022), 0.008), v3(-0.06, 1.5, TANK.z - 0.05), v3(0.08, 1.6, TANK.z + 0.05), 0.0065);
    chromeParts.push(ensureAttrs(vb, { bone: B.chest }));
    const fs = new THREE.CylinderGeometry(0.026, 0.026, 0.06, 22); fs.rotateZ(Math.PI / 2); fs.translate(FS.x - 0.02, FS.y, FS.z); chromeParts.push(ensureAttrs(fs, { bone: B.chest }));
    const fs2 = new THREE.CylinderGeometry(0.018, 0.018, 0.05, 16); fs2.translate(FS.x - 0.02, FS.y - 0.02, FS.z); chromeParts.push(ensureAttrs(fs2, { bone: B.chest }));
    // purge ring on 2nd stage
    const ring = new THREE.TorusGeometry(0.022, 0.0035, 6, 24); ring.translate(regC.x, regC.y, regC.z + 0.012); chromeParts.push(ensureAttrs(ring, { bone: B.head }));
    // belt buckle
    const bk = new THREE.BoxGeometry(0.06, 0.045, 0.01); bk.translate(0, 0.955 - 0.005, 0.122); chromeParts.push(ensureAttrs(bk, { bone: B.hips }));
    // D-rings on shoulder straps + chest buckle
    for (const s of [1, -1]) { const d = new THREE.TorusGeometry(0.014, 0.003, 6, 18, Math.PI); d.translate(s * 0.105, 1.34, 0.135); chromeParts.push(ensureAttrs(d, { bone: B.chest })); }
    const cb = new THREE.BoxGeometry(0.04, 0.026, 0.008); cb.translate(0, 1.27, 0.14); chromeParts.push(ensureAttrs(cb, { bone: B.chest }));
    // tank band buckles
    for (const by of [1.06, 1.3]) { const g = new THREE.BoxGeometry(0.03, 0.04, 0.012); g.translate(TANK.x + TANK.r + 0.006, by, TANK.z); chromeParts.push(ensureAttrs(g, { bone: B.chest })); }
    if (o.torch) { const bz = new THREE.TorusGeometry(0.0165, 0.003, 8, 24); bz.translate(TORCH_P.x, TORCH_P.y, TORCH_P.z + 0.05); chromeParts.push(ensureAttrs(bz, { bone: B.head })); }
  }
  const chromeGeo = merge(chromeParts);

  /* ---------------- tank (lathe with label texture) */
  const tankGeo = (() => {
    const pts = []; const R = TANK.r, H = TANK.y1 - TANK.y0;
    const nb = 10; for (let i = 0; i <= nb; i++) { const a = i / nb * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(0.001, Math.sin(a) * R), (1 - Math.cos(a)) * 0.045)); }
    for (let i = 1; i <= 10; i++) pts.push(new THREE.Vector2(R, mix(0.045, H - 0.11, i / 10)));
    for (let i = 1; i <= 12; i++) { const a = i / 12 * Math.PI / 2; pts.push(new THREE.Vector2(mix(0.022, R, Math.cos(a)), H - 0.11 + Math.sin(a) * 0.1)); }
    pts.push(new THREE.Vector2(0.021, H)); pts.push(new THREE.Vector2(0.001, H + 0.002));
    const g = new THREE.LatheGeometry(pts, 40);
    // uv.v by height
    const uv = g.attributes.uv, pos = g.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setY(i, pos.getY(i) / H);
    g.translate(TANK.x, TANK.y0, TANK.z);
    return ensureAttrs(g, { bone: B.chest });
  })();
  // tank uv got overwritten by ensureAttrs? (no: uv kept when present)

  /* ---------------- mask glass */
  const glassGeo = (() => {
    const parts = [];
    for (const s of [1, -1]) {
      const f = (x, y, z) => makeRoundBox(v3(s * 0.034, 1.672, 0.0), v3(0.028, 0.023, 0.0016), 0.009)(x, y, bend(x, z) - 0.131);
      parts.push(ensureAttrs(polygonize(f, v3(s * 0.034 - 0.04, 1.64, 0.10), v3(s * 0.034 + 0.04, 1.705, 0.15), 0.0034, { normalEps: 0.004 }), { bone: B.head }));
    }
    return merge(parts);
  })();

  /* ---------------- fins */
  const finParts = [];
  for (const s of ['L', 'R']) {
    const sg = s === 'L' ? 1 : -1;
    const m = s === 'L' ? (p => p.clone()) : mirror;
    // foot pocket
    const toe = m(TOE), r0 = m(R0);
    const pocketSDF = (x, y, z) => {
      let d = RC(v3(sg * 0.115, 0.07, -0.04), toe, 0.052, 0.036, 1.22)(x, y, z);
      d = smin(d, RC(toe.clone().addScaledVector(LDIR, -0.02), r0.clone().addScaledVector(LDIR, 0.09), 0.026, 0.008, 3.4)(x, y, z), 0.03);
      d = smax(d, y - 0.105 + 0.25 * (z + 0.04), 0.01);
      return d;
    };
    const pg = polygonize(pocketSDF, v3(sg * 0.115 - 0.13, -0.27, -0.13), v3(sg * 0.115 + 0.13, 0.13, 0.08), 0.0105);
    finParts.push({ g: ensureAttrs(pg, { bone: B['foot' + s] }), mat: 0 });
    cullInside(bodyGeo, pocketSDF, -0.004);
    // blade
    const nu = 34, nvw = 10;
    const X = v3(1, 0, 0), N = new THREE.Vector3().crossVectors(X, LDIR).normalize();
    const hw = (sl) => { const base = mix(0.078, 0.1, smoothstep(0, 0.3, sl / BL)); const rc = 0.045; const over = Math.max(0, sl - (BL - rc)); return base - rc + Math.sqrt(Math.max(0, rc * rc - over * over)); };
    const thick = (u, v) => { const tb = mix(0.0045, 0.0012, u); const rail = (u < 0.72) ? smoothstep(0.78, 0.97, Math.abs(v)) * 0.009 * (1 - u / 0.72) : 0; return tb + rail; };
    const pos = [], uv = [], idx = [];
    const vert = (u, v, side) => {
      const sl = -0.03 + u * (BL + 0.03);
      const w = hw(Math.max(0, sl)) * (sl < 0 ? mix(0.6, 1, (sl + 0.03) / 0.03) : 1);
      const p = r0.clone().addScaledVector(LDIR, sl).addScaledVector(X, v * w).addScaledVector(N, side * thick(u, v) * 0.5);
      pos.push(p.x, p.y, p.z); uv.push((v * 0.5 + 0.5), u);
    };
    for (const side of [1, -1]) {
      const base = pos.length / 3;
      for (let i = 0; i <= nu; i++) for (let j = 0; j <= nvw; j++) { const u = i / nu; vert(Math.pow(u, 1.0), j / nvw * 2 - 1, side); }
      for (let i = 0; i < nu; i++) for (let j = 0; j < nvw; j++) {
        const a = base + i * (nvw + 1) + j, b = a + 1, c = a + nvw + 1, d = c + 1;
        if (side > 0) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
      }
    }
    // rim strip around the outline
    const rimLoop = [];
    for (let i = 0; i <= nu; i++) rimLoop.push([i / nu, -1]);
    for (let j = 1; j <= nvw; j++) rimLoop.push([1, j / nvw * 2 - 1]);
    for (let i = nu - 1; i >= 0; i--) rimLoop.push([i / nu, 1]);
    for (let j = nvw - 1; j >= 1; j--) rimLoop.push([0, j / nvw * 2 - 1]);
    const rb = pos.length / 3;
    for (const [u, v] of rimLoop) { vert(u, v, 1); vert(u, v, -1); }
    const L = rimLoop.length;
    for (let i = 0; i < L; i++) { const a = rb + i * 2, b = a + 1, c = rb + ((i + 1) % L) * 2, d = c + 1; idx.push(a, b, c, b, d, c); }
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    bg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    bg.setIndex(idx); bg.computeVertexNormals();
    // fix orientation of side +1 / -1 normals if needed: computeVertexNormals uses winding; ensure +N side faces +N
    const fa = B['finA' + s], fb = B['finB' + s], fc = B['finC' + s], fo = B['foot' + s];
    ensureAttrs(bg, {
      weightFn: (x, y, z) => {
        const sl = v3(x, y, z).sub(r0).dot(LDIR);
        const a = BL * 0.33, b = BL * 0.66;
        if (sl < 0) return blendW(fo, fa, clamp((sl + 0.03) / 0.03, 0, 1));
        if (sl < a) return blendW(fa, fb, smoothstep(0, 1, sl / a));
        if (sl < b) return blendW(fb, fc, smoothstep(0, 1, (sl - a) / (b - a)));
        return rigidW(fc);
      }
    });
    finParts.push({ g: bg, mat: 1 });
  }
  const finPocket = merge(finParts.filter(f => f.mat === 0).map(f => f.g));
  const finBlade = merge(finParts.filter(f => f.mat === 1).map(f => f.g));

  /* ---------------- materials */
  const env = makeEnvCube();
  const tex = { tank: makeTankTexture(), carbon: makeCarbonTexture(), gauge: makeGaugeTexture() };
  const mats = {};
  mats.body = bodyMaterialPatch(new THREE.MeshPhysicalMaterial({
    color: o.suitColor, roughness: 0.62, metalness: 0.0, sheen: 0.7, sheenColor: new THREE.Color(0x2c4f86), sheenRoughness: 0.45,
    clearcoat: 0.12, clearcoatRoughness: 0.45, envMap: env, envMapIntensity: 0.45,
  }), rim);
  mats.gear = addRim(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.0, sheen: 0.4, sheenColor: new THREE.Color(0x1d3a66), clearcoat: 0.2, clearcoatRoughness: 0.5, envMap: env, envMapIntensity: 0.5 }), rim);
  mats.chrome = addRim(new THREE.MeshPhysicalMaterial({ color: 0xd6e2ee, roughness: 0.18, metalness: 1.0, envMap: env, envMapIntensity: 1.3 }), { color: rim.color, strength: { value: o.rimStrength * 0.6 } });
  mats.tank = addRim(new THREE.MeshPhysicalMaterial({ map: tex.tank, color: 0xc4c4c4, roughness: 0.34, metalness: 0.75, clearcoat: 0.6, clearcoatRoughness: 0.25, envMap: env, envMapIntensity: 1.1 }), rim);
  mats.glass = new THREE.MeshPhysicalMaterial({ color: 0x050d16, roughness: 0.03, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.02, envMap: env, envMapIntensity: 1.6, transparent: true, opacity: 0.9 });
  mats.pocket = addRim(new THREE.MeshPhysicalMaterial({ color: 0x0a0d12, roughness: 0.5, sheen: 0.3, sheenColor: new THREE.Color(0x24406a), clearcoat: 0.3, clearcoatRoughness: 0.35, envMap: env, envMapIntensity: 0.55 }), rim);
  mats.blade = addRim(new THREE.MeshPhysicalMaterial({ map: tex.carbon, roughness: 0.32, metalness: 0.15, clearcoat: 0.9, clearcoatRoughness: 0.12, envMap: env, envMapIntensity: 0.9, side: THREE.DoubleSide }), rim);
  mats.gauge = new THREE.MeshStandardMaterial({ map: tex.gauge, roughness: 0.25, emissive: 0x9fd8ff, emissiveMap: tex.gauge, emissiveIntensity: 0.15 });

  /* ---------------- assemble */
  const object = new THREE.Group(); object.name = 'Diver';
  const swimRig = new THREE.Group(); swimRig.name = 'DiverSwimRig';
  const bindRoot = new THREE.Group(); bindRoot.name = 'DiverBindRoot';
  object.add(swimRig); swimRig.add(bindRoot);
  bindRoot.add(bones[0]);
  const meshes = [];
  const mk = (geo, mat, name) => { const m = new THREE.SkinnedMesh(geo, mat); m.name = name; m.frustumCulled = false; bindRoot.add(m); meshes.push(m); return m; };
  mk(bodyGeo, mats.body, 'diverBody');
  mk(gearGeo, mats.gear, 'diverGear');
  mk(chromeGeo, mats.chrome, 'diverChrome');
  mk(tankGeo, mats.tank, 'diverTank');
  mk(glassGeo, mats.glass, 'diverMaskGlass').renderOrder = 2;
  mk(finPocket, mats.pocket, 'diverFinPockets');
  mk(finBlade, mats.blade, 'diverFinBlades');
  object.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  meshes.forEach(m => m.bind(skeleton, new THREE.Matrix4()));

  // gauge face: child of hips bone
  const hipsBind = boneDefs[B.hips].pos;
  {
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.03, 28), mats.gauge);
    face.rotation.y = Math.PI / 2; face.position.set(SPG.x + 0.026 - hipsBind.x, SPG.y - 0.02 - hipsBind.y, SPG.z - hipsBind.z);
    bones[B.hips].add(face);
  }
  // torch beam: child of head bone
  const headBind = boneDefs[B.head].pos;
  let beam = null, beamMat = null;
  if (o.torch) {
    const Lb = o.torchLength, Rb = Lb * 0.2;
    const cg = new THREE.ConeGeometry(Rb, Lb, 32, 5, true);
    cg.translate(0, -Lb / 2, 0); cg.rotateX(-Math.PI / 2);
    beamMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(o.torchColor) }, uIntensity: { value: o.torchIntensity }, uLen: { value: Lb }, fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 }, fogNear: { value: 1 }, fogFar: { value: 100 } },
      vertexShader: /* glsl */`
        varying float vAlong; varying vec3 vN; varying vec3 vV;
        uniform float uLen;
        #include <fog_pars_vertex>
        void main(){
          vAlong = length(position) / uLen;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          vN = normalize(normalMatrix * normal); vV = normalize(-mvPosition.xyz);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uColor; uniform float uIntensity;
        varying float vAlong; varying vec3 vN; varying vec3 vV;
        #include <fog_pars_fragment>
        void main(){
          float facing = abs(dot(normalize(vN), normalize(vV)));
          float a = pow(1.0 - vAlong, 1.7) * smoothstep(0.0, 0.04, vAlong) * pow(facing, 1.4) * 0.22 * uIntensity;
          gl_FragColor = vec4(uColor * a, 1.0);
          #ifdef USE_FOG
            #ifdef FOG_EXP2
              float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
            #else
              float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
            #endif
            gl_FragColor.rgb *= (1.0 - fogFactor * 0.85);
          #endif
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: true,
    });
    beam = new THREE.Mesh(cg, beamMat); beam.name = 'diverTorchBeam'; beam.frustumCulled = false; beam.renderOrder = 5;
    beam.position.set(TORCH_P.x - headBind.x, TORCH_P.y - headBind.y, TORCH_P.z + 0.055 - headBind.z);
    beam.rotation.x = -0.5; // aim ahead of the swimmer (gaze is tilted down by the head pose)
    bones[B.head].add(beam);
    // lens glow sprite
    const glowMat = new THREE.SpriteMaterial({ map: (() => { const [c, x] = canvas(64, 64); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(160,240,255,0.6)'); g.addColorStop(1, 'rgba(0,160,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); return t; })(), color: o.torchColor, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    const glow = new THREE.Sprite(glowMat); glow.scale.setScalar(0.12); glow.position.copy(beam.position).add(v3(0, 0, 0.004)); glow.renderOrder = 6;
    bones[B.head].add(glow);
    mats.glow = glowMat;
  }
  // exhaust emitter point (regulator tee)
  const exhaust = new THREE.Object3D(); exhaust.position.set(0 - headBind.x, 1.548 - headBind.y, 0.14 - headBind.z); bones[B.head].add(exhaust);

  // swim orientation: bind (head +y, face +z) → head −x, face −y (prone), slight head-down pitch
  const qBase = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(v3(0, 0, 1), v3(-1, 0, 0), v3(0, -1, 0)));
  const qPitch = new THREE.Quaternion().setFromAxisAngle(v3(0, 0, 1), THREE.MathUtils.degToRad(o.headDownDeg));
  swimRig.quaternion.copy(qPitch).multiply(qBase);
  const chestBind = boneDefs[B.chest].pos;
  bindRoot.position.copy(chestBind).multiplyScalar(-1);

  /* ---------------- bubbles (world space) */
  const NB = 260;
  const bPos = new Float32Array(NB * 3), bSize = new Float32Array(NB), bAlpha = new Float32Array(NB);
  const bVel = new Float32Array(NB * 3), bAge = new Float32Array(NB).fill(1e9), bLife = new Float32Array(NB), bR0 = new Float32Array(NB), bSeed = new Float32Array(NB);
  for (let i = 0; i < NB; i++) { bPos[i * 3 + 1] = -1e5; bSeed[i] = Math.random() * 100; }
  const bGeo = new THREE.BufferGeometry();
  bGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3).setUsage(THREE.DynamicDrawUsage));
  bGeo.setAttribute('size', new THREE.BufferAttribute(bSize, 1).setUsage(THREE.DynamicDrawUsage));
  bGeo.setAttribute('alpha', new THREE.BufferAttribute(bAlpha, 1).setUsage(THREE.DynamicDrawUsage));
  const bMat = new THREE.ShaderMaterial({
    uniforms: Object.assign({ uScale: { value: 600 } }, THREE.UniformsUtils.clone(THREE.UniformsLib.fog)),
    vertexShader: /* glsl */`
      attribute float size; attribute float alpha; varying float vAlpha; uniform float uScale;
      #include <fog_pars_vertex>
      void main(){
        vAlpha = alpha;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = max(1.5, size * uScale / -mvPosition.z);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      varying float vAlpha;
      #include <fog_pars_fragment>
      void main(){
        vec2 c = gl_PointCoord * 2.0 - 1.0; float r = length(c); if (r > 1.0) discard;
        float rim = smoothstep(0.55, 0.93, r) * (1.0 - smoothstep(0.93, 1.0, r));
        float spec = 1.0 - smoothstep(0.0, 0.32, length(c - vec2(-0.32, -0.36)));
        float low = (1.0 - smoothstep(0.0, 0.5, length(c - vec2(0.25, 0.45)))) * 0.35;
        float a = (rim * 0.85 + spec * 0.95 + low + 0.06) * vAlpha;
        vec3 col = mix(vec3(0.55, 0.86, 1.0), vec3(1.0), spec);
        gl_FragColor = vec4(col, a);
        #include <fog_fragment>
      }`,
    transparent: true, depthWrite: false, fog: true,
  });
  const bubbles = new THREE.Points(bGeo, bMat); bubbles.name = 'diverBubbles';
  bubbles.frustumCulled = false; bubbles.matrixAutoUpdate = false; bubbles.renderOrder = 4;
  bubbles.onBeforeRender = (renderer, scene, camera) => {
    const h = renderer.getDrawingBufferSize(_v2).y;
    bMat.uniforms.uScale.value = h * 0.5 * camera.projectionMatrix.elements[5];
  };
  const _v2 = new THREE.Vector2();
  if (o.bubbles) object.add(bubbles);
  let nextBubble = 0, exhaleT = 1.2, exhaleLeft = 0, emitAcc = 0;
  const _w = new THREE.Vector3(), _q = new THREE.Quaternion();
  function spawnBubble(origin, big) {
    const i = nextBubble; nextBubble = (nextBubble + 1) % NB;
    const r = big ? 0.006 + Math.random() * 0.009 : 0.0018 + Math.random() * 0.004;
    bR0[i] = r; bAge[i] = 0; bLife[i] = 5 + Math.random() * 4;
    const side = Math.random() < 0.5 ? -1 : 1;
    // exhaust ports point to both sides of the tee (head local ±x)
    _w.set(side * 0.03, -0.005, 0.0).applyQuaternion(_q);
    bPos[i * 3] = origin.x + _w.x + (Math.random() - .5) * 0.01; bPos[i * 3 + 1] = origin.y + _w.y; bPos[i * 3 + 2] = origin.z + _w.z + (Math.random() - .5) * 0.01;
    _w.set(side * (0.1 + Math.random() * 0.15), 0, 0).applyQuaternion(_q);
    bVel[i * 3] = _w.x + (Math.random() - .5) * 0.06; bVel[i * 3 + 1] = _w.y + 0.05; bVel[i * 3 + 2] = _w.z + (Math.random() - .5) * 0.06;
  }
  function updateBubbles(dt) {
    exhaust.getWorldPosition(_w); const origin = _w.clone();
    exhaust.getWorldQuaternion(_q);
    exhaleT -= dt;
    if (exhaleT <= 0) { exhaleLeft = 0.55 + Math.random() * 0.4; exhaleT = 3.4 + Math.random() * 1.6; }
    if (exhaleLeft > 0) {
      exhaleLeft -= dt; emitAcc += dt * 70;
      while (emitAcc >= 1) { emitAcc -= 1; spawnBubble(origin, Math.random() < 0.3); }
    } else if (Math.random() < dt * 0.6) spawnBubble(origin, false);
    for (let i = 0; i < NB; i++) {
      if (bAge[i] > bLife[i]) { bAlpha[i] = 0; bSize[i] = 0; continue; }
      bAge[i] += dt;
      const r = bR0[i] * (1 + bAge[i] * 0.06);
      const rise = 0.18 + r * 32; // bigger bubbles rise faster
      // relax lateral velocity, accelerate upward to terminal rise
      bVel[i * 3] *= Math.exp(-dt * 1.8); bVel[i * 3 + 2] *= Math.exp(-dt * 1.8);
      bVel[i * 3 + 1] += (rise - bVel[i * 3 + 1]) * Math.min(1, dt * 2.2);
      const wob = Math.sin(bAge[i] * (9 + bSeed[i] % 5) + bSeed[i]) * (0.04 + r * 6);
      bPos[i * 3] += (bVel[i * 3] + wob) * dt;
      bPos[i * 3 + 1] += bVel[i * 3 + 1] * dt;
      bPos[i * 3 + 2] += (bVel[i * 3 + 2] + Math.cos(bAge[i] * 7.3 + bSeed[i]) * (0.03 + r * 5)) * dt;
      bSize[i] = r * 2 * (1 + 0.12 * Math.sin(bAge[i] * 20 + bSeed[i]));
      bAlpha[i] = smoothstep(0, 0.12, bAge[i]) * (1 - smoothstep(bLife[i] - 1.5, bLife[i], bAge[i]));
    }
    bGeo.attributes.position.needsUpdate = true; bGeo.attributes.size.needsUpdate = true; bGeo.attributes.alpha.needsUpdate = true;
  }

  /* ---------------- animation */
  let speed = o.swimSpeed, phase = 0, time = 0;
  let headYaw = 0, headYawTarget = 0, headPitchExtra = 0, headPitchTarget = 0, lookTimer = 3;
  const bn = (n) => bones[B[n]];
  function pose(dt) {
    const ph = phase;
    const amp = 0.24 * clamp(0.35 + 0.65 * speed, 0.3, 1.3);
    for (const [s, off] of [['L', 0], ['R', Math.PI]]) {
      const p = ph + off;
      const sgn = s === 'L' ? 1 : -1;
      // hip: flutter from the hip, mostly straight legs
      bn('thigh' + s).rotation.set(-amp * Math.sin(p) - 0.06, 0, sgn * 0.035);
      // knee: bends during upstroke recovery, snaps straight on the power stroke
      const kb = 0.5 + 0.5 * Math.sin(p + 1.15);
      bn('shin' + s).rotation.set(0.08 + amp * 1.25 * kb * kb, 0, 0);
      // ankle: pointed; slight whip
      bn('foot' + s).rotation.set(0.05 + amp * 0.45 * Math.sin(p - 1.0), 0, 0);
      // fin blade flex lags the leg velocity
      const flex = amp * 1.3 * Math.cos(p - 0.9);
      bn('finA' + s).rotation.set(flex * 0.28, 0, 0);
      bn('finB' + s).rotation.set(flex * 0.42 + 0.02 * Math.sin(p * 2), 0, 0);
      bn('finC' + s).rotation.set(flex * 0.52 + 0.03 * Math.sin(p * 2 - 0.6), 0, 0);
      // arms streamlined along the body, gentle drift
      const drift = 0.035 * Math.sin(time * 0.8 + off * 0.3) + 0.02 * Math.sin(time * 1.9 + off);
      bn('upperArm' + s).rotation.set(0.18 + drift, sgn * 0.12, sgn * (-0.47 + 0.02 * Math.sin(time * 0.7 + off)));
      bn('foreArm' + s).rotation.set(-0.12 - drift * 0.5, sgn * 0.25, sgn * 0.03);
      bn('hand' + s).rotation.set(-0.05, sgn * 0.5, sgn * 0.08 + 0.03 * Math.sin(time * 1.3 + off));
    }
    // torso: hip roll with the alternating kick, counter-rotation of chest, slight undulation
    bn('hips').rotation.set(0.03 * Math.sin(ph * 2), 0.07 * Math.sin(ph), 0.012 * Math.sin(ph));
    bn('spine').rotation.set(-0.025 * Math.sin(ph * 2 - 0.5), -0.035 * Math.sin(ph), 0);
    bn('chest').rotation.set(-0.02 * Math.sin(ph * 2 - 1.0) - 0.03, -0.02 * Math.sin(ph), 0);
    // head: neck extended to look ahead/down, occasional glances
    lookTimer -= dt;
    if (lookTimer <= 0) {
      const r = Math.random();
      headYawTarget = r < 0.45 ? 0 : (r < 0.72 ? 0.45 : -0.4) * (0.6 + Math.random() * 0.4);
      headPitchTarget = (Math.random() - 0.4) * 0.18;
      lookTimer = 2.5 + Math.random() * 4;
    }
    const kk = 1 - Math.exp(-dt * 1.6);
    headYaw += (headYawTarget - headYaw) * kk; headPitchExtra += (headPitchTarget - headPitchExtra) * kk;
    bn('neck').rotation.set(-0.32 + headPitchExtra * 0.4, headYaw * 0.4, 0);
    bn('head').rotation.set(-0.38 + headPitchExtra * 0.6, headYaw * 0.6, 0.03 * Math.sin(time * 0.5));
    // whole-body drift: bob, roll, pitch
    swimRig.position.set(0, 0.03 * Math.sin(time * 0.7) + 0.012 * Math.sin(ph * 2), 0.02 * Math.sin(time * 0.37));
    const roll = 0.05 * Math.sin(time * 0.31) + 0.02 * Math.sin(ph);
    const pitch = 0.025 * Math.sin(time * 0.5) + 0.012 * Math.sin(ph * 2 + 0.6);
    _qa.setFromEuler(_e.set(roll, 0, pitch, 'XYZ'));
    swimRig.quaternion.copy(_qa).multiply(qPitch).multiply(qBase);
  }
  const _qa = new THREE.Quaternion(), _e = new THREE.Euler();

  function update(dt, t) {
    dt = Math.min(Math.max(dt || 0, 0), 0.1);
    time = (t !== undefined) ? t : time + dt;
    phase += dt * Math.PI * 2 * 0.62 * clamp(speed, 0.1, 2.5);
    pose(dt);
    object.updateMatrixWorld(true);
    // bubbles live in world space: cancel the parent transform
    bubbles.matrix.copy(object.matrixWorld).invert();
    bubbles.matrixWorldNeedsUpdate = true;
    if (o.bubbles) updateBubbles(dt);
  }
  update(0, 0);

  // stats
  let tris = 0; meshes.forEach(m => tris += m.geometry.index.count / 3);
  if (beam) tris += beam.geometry.index.count / 3;
  const stats = { triangles: Math.round(tris), drawCalls: meshes.length + (beam ? 2 : 0) + 1 + (o.bubbles ? 1 : 0), buildMs: Math.round(performance.now() - t0), bones: bones.length };

  return {
    object, update, bubbles, bones: Object.fromEntries(Object.keys(B).map(k => [k, bones[B[k]]])), stats, materials: mats,
    setSwimSpeed(s) { speed = s; },
    setRimStrength(s) { rimStrength.value = s; },
    dispose() {
      object.traverse(c => { if (c.geometry) c.geometry.dispose(); });
      Object.values(mats).forEach(m => { m.dispose(); });
      Object.values(tex).forEach(t => t.dispose()); env.dispose();
      if (beamMat) beamMat.dispose(); bMat.dispose(); bGeo.dispose();
      if (mats.glow && mats.glow.map) mats.glow.map.dispose();
      skeleton.dispose();
      object.removeFromParent();
    },
  };
}
