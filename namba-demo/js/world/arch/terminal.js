// =============================================================================
// ?look=next: Nankai Namba, the hall where the quest starts, and the surfaces of both stations.
//
//   materials  photographed floors and stone (assets/scans/tools/station.py: colour in rgb, roughness in alpha), painted
//              steel, glazing with the sky and a pale city behind it
//   shed       steel roof on tree columns: white decks over the platforms, and over the tracks long glass monitors that let the
//              daylight (and at 11:20 a strip of sun) down beside the trains. Same roof height, columns and sign beams as before.
// The daylight itself is calculated offline: assets/bake/tools/sites.json "nankai3", keys sky and sun.
// =============================================================================
import * as THREE from 'three';
import { look } from '../../core/params.js?v=8566995';
import { KELVIN } from './kit.js?v=8566995';
import { gpuKind, loadGpuTexture } from '../../render/textures/gpu.js?v=8566995';

export const NEXT = look('bake') && look('scan');

// a photograph as a material: [file, metres it covers, tint, roughness factor, average colour until it has loaded]
const PHOTO = {
  floor_st_platform: ['platform', 1.8, 0xffffff, 0.92, [143, 141, 138]],
  floor_st_granite: ['granite', 2.4, 0xffffff, 0.72, [168, 167, 163]],
  floor_st_metro: ['granite', 2.4, 0xfff3e2, 0.8, [168, 163, 152]],
  wall_st_stone: ['limestone', 3.6, 0xffffff, 0.9, [194, 187, 176]],
};
const files = new Map();
function photo(ctx, name) {
  const [file, size, tint, rough, avg] = PHOTO[name];
  const px = new THREE.DataTexture(new Uint8Array([...avg, 190]), 1, 1); px.colorSpace = THREE.SRGBColorSpace; px.needsUpdate = true;
  const m = new THREE.MeshStandardMaterial({ name, color: tint, roughness: rough, map: px }), e = ctx.engine, kind = e && gpuKind(e.renderer, e.mobile);
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= sampledDiffuseColor.a;'); };
  if (kind) {
    if (!files.has(file)) files.set(file, loadGpuTexture(new URL('../../../assets/scans/' + file, import.meta.url).href, kind, { anisotropy: e.quality.anisotropy || 1 }));
    files.get(file).then(t => { const c = files.get(file + '|' + size) || t; files.set(file + '|' + size, c); c.wrapS = c.wrapT = THREE.RepeatWrapping; c.repeat.set(1 / size, 1 / size); m.map = c; m.needsUpdate = true; }).catch(er => console.warn('[scan]', er.message));
  }
  return m;
}

const canvas = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
const rnd = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
// roof glass from below: thin cloud, dust that has run down to the lower edge, streaks
const roofGlass = () => canvas(256, 256, (g, w, h) => {
  const r = rnd(77), sk = g.createLinearGradient(0, 0, 0, h); sk.addColorStop(0, '#e9f0f6'); sk.addColorStop(1, '#dfe9f3'); g.fillStyle = sk; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 26; i++) { const x = r() * w, y = r() * h, q = 20 + r() * 60, a = g.createRadialGradient(x, y, 0, x, y, q); a.addColorStop(0, r() < 0.5 ? 'rgba(255,255,255,.35)' : 'rgba(176,196,216,.28)'); a.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = a; g.fillRect(0, 0, w, h); }
  const d = g.createLinearGradient(0, 0, 0, h); d.addColorStop(0, 'rgba(92,90,84,.5)'); d.addColorStop(0.09, 'rgba(120,118,110,.16)'); d.addColorStop(0.5, 'rgba(120,118,110,0)'); g.fillStyle = d; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 60; i++) { const x = r() * w, l = 20 + r() * 150; g.fillStyle = `rgba(104,102,94,${0.04 + r() * 0.09})`; g.fillRect(x, 0, 1 + r() * 2.5, l); }
});
// side glazing: what a camera set for the hall sees outside, nearly burnt out: sky, and the pale outlines of the buildings across the tracks
const sideView = () => canvas(1024, 256, (g, w, h) => {
  const r = rnd(4242), s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, '#e2ecf6'); s.addColorStop(0.75, '#f3f5f6'); s.addColorStop(1, '#eeeeea'); g.fillStyle = s; g.fillRect(0, 0, w, h);
  g.filter = 'blur(1.6px)';
  for (const [n, k, lo, hi] of [[22, 0, 70, 150], [26, 1, 30, 105]]) for (let i = 0; i < n; i++) {
    const bw = 26 + r() * 70, x = i / n * w + (r() - 0.5) * 20, bh = lo + r() * (hi - lo), v = (k ? 190 : 214) + r() * 22, y = h - bh; g.fillStyle = `rgb(${v | 0},${(v + 2) | 0},${(v + 5) | 0})`; g.fillRect(x, y, bw, bh); if (x + bw > w) g.fillRect(x - w, y, bw, bh);
    g.fillStyle = `rgba(120,132,146,${k ? 0.34 : 0.2})`; const fl = 7 + r() * 3; for (let q = y + 7; q < h; q += fl) for (let u = x + 4; u < x + bw - 5; u += 6) if (r() < 0.86) { g.fillRect(u, q, 4, fl * 0.45); }
  }
  g.filter = 'none'; const d = g.createLinearGradient(0, h, 0, h - 40); d.addColorStop(0, 'rgba(90,90,84,.4)'); d.addColorStop(1, 'rgba(90,90,84,0)'); g.fillStyle = d; g.fillRect(0, h - 40, w, 40);
});

export function defineStationMaterials(K) {
  const M = K.ctx.materials, sky = (map, k) => () => new THREE.MeshBasicMaterial({ map: map(), color: new THREE.Color(k, k, k) });
  for (const n in PHOTO) M.define(n, () => photo(K.ctx, n));
  M.define('light_st_roof', sky(roofGlass, 1.35)); M.define('light_st_side', sky(sideView, 1.2));
  M.define('ceiling_st_deck', M.pbr('ceil_linear', { color: 0xf4f5f4, scale: 2.4, rough: 0.8, metal: 0 }));
  M.define('steel_st_white', () => new THREE.MeshStandardMaterial({ color: 0xe4e6e6, roughness: 0.42, metalness: 0 }));
  M.define('steel_st_grey', () => new THREE.MeshStandardMaterial({ color: 0x6d7378, roughness: 0.45, metalness: 0.2 }));
  M.define('inlay_st_coping', M.pbr('concrete', { offset: true, color: 0xdedbd3, scale: 1.1 }));
  M.define('wall_st_panel', M.pbr('panel_white', { color: 0xf6f6f3, normal: 0.7, rough: 0.9, metal: 0 }));
}

const W = 'steel_st_white', bar = (b, a, c, w, h) => b.sweep(W, [a, c], [[-h / 2, -w / 2], [h / 2, -w / 2], [h / 2, w / 2], [-h / 2, w / 2]]);
// the glass monitors over the tracks: [x0, x1]
export function monitors(L) {
  const p = L.spaces.filter(s => s.style === 'terminal_platform').map(s => [s.rect[0], s.rect[2]]).sort((a, b) => a[0] - b[0]), out = [];
  for (let i = 0; i <= p.length; i++) {
    const a = i ? p[i - 1][1] : p[0][0] - 5.6, b = i < p.length ? p[i][0] : p[p.length - 1][1] + 5.6, c = (a + b) / 2, w = b - a > 8 ? 3.2 : 1.7; out.push([c - w, c + w]);
  }
  return out;
}

export function shed(K, out) {
  const L = K.L, plats = L.spaces.filter(s => s.style === 'terminal_platform'); if (!plats.length) return;
  const lv = plats[0].level, y = K.y(lv), R = y + plats[0].ceil, UPSTAND = 0.42, RISE = 0.62;
  const T = L.tracks.filter(t => t.terminal), xlo = Math.min(...T.map(t => t.rect[0])) - 0.6, xhi = Math.max(...T.map(t => t.rect[2])) + 0.6;
  const zlo = Math.min(...plats.map(p => p.rect[1])), zhi = Math.max(...plats.map(p => p.rect[3])), M = monitors(L), Z = [];
  for (let z = zlo; z < zhi; z += 12) Z.push([z, Math.min(zhi, z + 12)]);
  const quad = (b, m, a, bb, c, d, uv) => b.quad(m, a, bb, c, d, uv ? { uv } : undefined);
  // ---- decks between the monitors: white profiled steel below, roof above
  const X = [xlo, ...M.flat(), xhi];
  for (const [z, zz] of Z) for (let i = 0; i < X.length; i += 2) {
    const b = K.B(lv, (X[i] + X[i + 1]) / 2, (z + zz) / 2);
    b.rectH('ceiling_st_deck', X[i], z, X[i + 1], zz, R, false); b.rectH('roof_deck', X[i], z, X[i + 1], zz, R + 0.12, true);
    // purlins: thin steel lines along the hall under the wide decks
    for (let x = X[i] + 1.2; x < X[i + 1] - 0.6; x += 1.95) b.box(W, x, R - 0.05, (z + zz) / 2, 0.07, 0.1, zz - z, 0, { faces: 'ewb' });
  }
  // ---- monitors: upstand, two panes, glazing bars every 1.5 m, ridge
  for (const [x0, x1] of M) {
    const xc = (x0 + x1) / 2, yc = R + UPSTAND, yr = yc + RISE * (x1 - x0) / 5.2;
    for (const [z, zz] of Z) {
      const b = K.B(lv, xc, (z + zz) / 2);
      quad(b, W, [x0, R - 0.34, zz], [x0, R - 0.34, z], [x0, yc, z], [x0, yc, zz]); quad(b, W, [x1, R - 0.34, z], [x1, R - 0.34, zz], [x1, yc, zz], [x1, yc, z]);      // upstand, down over an edge beam
      for (const [x, s] of [[x0, -1], [x1, 1]]) { quad(b, W, s < 0 ? [x - 0.16, R - 0.34, z] : [x + 0.16, R - 0.34, zz], s < 0 ? [x - 0.16, R - 0.34, zz] : [x + 0.16, R - 0.34, z], s < 0 ? [x - 0.16, R, zz] : [x + 0.16, R, z], s < 0 ? [x - 0.16, R, z] : [x + 0.16, R, zz]); b.rectH(W, Math.min(x, x + s * 0.16), z, Math.max(x, x + s * 0.16), zz, R - 0.34, false); }
      for (let q = z; q < zz - 0.01; q += 3) {
        const e = Math.min(zz, q + 3), f = (e - q) / 3;
        quad(b, 'light_st_roof', [x0, yc, q], [xc, yr, q], [xc, yr, e], [x0, yc, e], [[0, 0], [0, 1], [f, 1], [f, 0]]);
        quad(b, 'light_st_roof', [xc, yr, q], [x1, yc, q], [x1, yc, e], [xc, yr, e], [[0.4, 1], [0.4, 0], [0.4 + f, 0], [0.4 + f, 1]]);
      }
      b.rectH('glass_frosted', x0 - 0.1, z, x1 + 0.1, zz, yr + 0.05, true);
      for (let q = z; q < zz - 0.01; q += 1.5) { bar(b, [x0, yc - 0.03, q], [xc, yr - 0.03, q], 0.055, 0.12); bar(b, [xc, yr - 0.03, q], [x1, yc - 0.03, q], 0.055, 0.12); }
      b.box(W, xc, yr - 0.05, (z + zz) / 2, 0.1, 0.14, zz - z, 0, { faces: 'ewb' });
    }
    for (const [z, s] of [[zlo, 1], [zhi, -1]]) { const b = K.B(lv, xc, z), P = [[x0, R - 0.01, z], [x1, R - 0.01, z], [x1, yc, z], [xc, yr, z], [x0, yc, z]]; if (s < 0) P.reverse(); for (let i = 1; i < 4; i++) b.tri(W, P[0], P[i], P[i + 1]); }
  }
  // ---- cross girders on the column lines: flange, web, flange, stiffeners
  for (let z = zlo + 4; z < zhi; z += 12) {
    for (let i = 0; i < 3; i++) {
      const xa = xlo + (xhi - xlo) * i / 3, xb = xlo + (xhi - xlo) * (i + 1) / 3, xm = (xa + xb) / 2, b = K.B(lv, xm, z), l = xb - xa;
      b.box(W, xm, R - 0.68, z, l, 0.05, 0.32, 0, { faces: 'nsbt' }); b.box(W, xm, R - 0.35, z, l, 0.62, 0.035, 0, { faces: 'ns' }); b.box(W, xm, R - 0.04, z, l, 0.05, 0.32, 0, { faces: 'nsb' });
    }
    for (let x = xlo + 1.6; x < xhi; x += 2.2) K.B(lv, x, z).box(W, x, R - 0.36, z, 0.03, 0.6, 0.26, 0, { faces: 'nsew' });
  }
  for (const p of plats) {
    const [x0, z0, x1, z1] = p.rect, xc = (x0 + x1) / 2; K.ceilFns[p.id] = () => R;
    for (let z = -46; z < z1 - 6; z += 12) {
      if (z < z0 + 6 || !K.clear(lv, xc, z, 0.6)) continue;
      const b = K.B(lv, xc, z);
      b.cylinder(W, xc, z, 0.2, y + 1.15, R - 0.7, 18); b.cylinder('steel_st_grey', xc, z, 0.225, y + 0.12, y + 1.15, 18, { caps: 1 }); b.cylinder('stainless', xc, z, 0.27, y, y + 0.12, 18, { caps: 1 });
      b.cylinder('band_nankai', xc, z, 0.204, y + 2.6, y + 2.7, 18);
      b.cylinder(W, xc, z, 0.25, y + 5.5, y + 5.62, 18, { caps: 2 });
      for (const s of [-1, 1]) { bar(b, [xc + s * 0.16, y + 5.55, z], [xc + s * 2.5, R - 0.7, z], 0.14, 0.16); bar(b, [xc, y + 5.55, z + s * 0.16], [xc, R - 0.06, z + s * 3], 0.12, 0.14); }
      K.world.addBox(lv, xc, z, 0.27, 0.27, 0); K.reserve(lv, xc, z, 0.6);
      out.platformColumns.push({ level: lv, x: xc, z, r: 0.27, platform: p.id });
    }
    // sign beam with its two light lines, as before (signs hang from it)
    const yb = y + 4.6;
    for (let z = z0 + 1; z < z1 - 1; z += 12) {
      const zz = Math.min(z1 - 1, z + 12), zm = (z + zz) / 2, b = K.B(lv, xc, zm);
      b.box(W, xc, yb + 0.13, zm, 0.34, 0.22, zz - z); b.box('steel_st_grey', xc, yb + 0.27, zm, 0.2, 0.06, zz - z, 0, { faces: 'ewt' });
      for (const s of [-1, 1]) { b.rectH('light_line_neutral', xc + s * 0.1 - 0.045, z + 0.06, xc + s * 0.1 + 0.045, zz - 0.06, yb + 0.014, false); for (let q = z + 3; q < zz; q += 6) b.box('steel_st_grey', xc + s * 0.13, (yb + 0.24 + R) / 2, q, 0.018, R - yb - 0.24, 0.018, 0, { faces: 'nsew' }); }
      K.light({ level: lv, x: xc, y: yb - 0.05, z: zm, color: KELVIN.terminal, intensity: 1.4, range: 10, kind: 'strip', len: zz - z, axis: 'z' });
    }
    out.serviceBeams.push({ level: lv, x: xc, z0: z0 + 1, z1: z1 - 1, yBottom: yb, yTop: yb + 0.3, platform: p.id });
  }
  // ---- side walls: concrete upstand, glazing in steel frames, the city behind it
  for (const [xw, s] of [[xlo, 1], [xhi, -1]]) for (let z = zlo; z < zhi - 12; z += 3) {
    const zz = z + 3, b = K.B(lv, xw, z), wall = (m, y0, y1, o, uv) => s > 0 ? quad(b, m, [xw + o, y0, zz], [xw + o, y0, z], [xw + o, y1, z], [xw + o, y1, zz], uv && [uv[1], uv[0], uv[3], uv[2]]) : quad(b, m, [xw - o, y0, z], [xw - o, y0, zz], [xw - o, y1, zz], [xw - o, y1, z], uv);
    wall('concrete_exposed', y - 1.2, y + 1.6, 0); wall(W, R - 0.8, R, 0); wall('light_st_side', y + 1.6, R - 0.8, -0.05, [[z / 60, 0], [zz / 60, 0], [zz / 60, 1], [z / 60, 1]]);
    b.box(W, xw + s * 0.09, y + 4.4, z, 0.2, 5.6, 0.1, 0, { faces: s > 0 ? 'nse' : 'nsw' });
    for (const [h, t] of [[1.6, 0.14], [3.45, 0.06], [5.3, 0.06]]) b.box(W, xw + s * 0.06, y + h, z + 1.5, 0.14, t, 3, 0, { faces: s > 0 ? 'tbe' : 'tbw' });
  }
  K.B(lv, (xlo + xhi) / 2, zhi).box(W, (xlo + xhi) / 2, R + 0.2, zhi + 0.2, xhi - xlo, 1.1, 0.4);
}
