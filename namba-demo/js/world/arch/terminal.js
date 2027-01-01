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
import { look } from '../../core/params.js?v=8c0ceb6';
import { KELVIN } from './kit.js?v=8c0ceb6';
import { gpuKind, loadGpuTexture } from '../../render/textures/gpu.js?v=8c0ceb6';

export const NEXT = look('bake') && look('scan');

// a photograph as a material: [file, metres it covers, tint, roughness factor, average colour until it has loaded, slabs along one side of the photograph, how trodden]
const PHOTO = {
  floor_st_platform: ['platform', 1.8, 0xfffaf2, 0.92, [168, 166, 162], 6, 0.4],
  floor_st_granite: ['granite', 2.4, 0xfff5e6, 0.72, [168, 167, 163], 4, 0.14],
  floor_st_hall: ['granite', 2.4, 0xfbe9d0, 0.72, [168, 167, 163], 4, 0.14],      // 2F: the same stone, warmer (it is seen from Namba CITY in plain game light)
  floor_st_metro: ['granite', 2.4, 0xc4ae94, 0.95, [168, 163, 152], 4, 0.06],
  wall_st_stone: ['limestone', 3.6, 0xfff4e4, 0.9, [194, 187, 176], 6, 0],
};
// The slabs are dealt out anew in every repeat (whole slabs, so the joints still meet), each a touch lighter or darker, and floors get the
// marks of use: darker trodden patches, brake dust, old spills, chewing gum, and on the platforms a cut joint every 6 m.
const DEAL = (n, use, size) => `
float sH(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float sN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(sH(i), sH(i + vec2(1.0, 0.0)), f.x), mix(sH(i + vec2(0.0, 1.0)), sH(i + vec2(1.0, 1.0)), f.x), f.y); }
float stR = 0.0;
vec4 stDeal(sampler2D t, vec2 uv) {
  vec2 b = floor(uv), o = floor(vec2(sH(b + 0.5), sH(b.yx + 7.5)) * ${n}.0) / ${n}.0, m = uv * ${size.toFixed(1)};
  vec4 c = textureGrad(t, uv + o, dFdx(uv), dFdy(uv)); vec2 s = floor(uv * ${n}.0 + 1e-3);
  c.rgb *= 0.95 + 0.10 * sH(s + 3.0);
  ${use ? `float big = ${n === 6 ? 'sN(m * vec2(0.8, 0.07)) * 0.6 + sN(m * vec2(2.1, 0.19) + 9.0) * 0.4' : 'sN(m * 0.23) * 0.6 + sN(m * 0.71 + 9.0) * 0.4'}, fine = sN(m * 3.1) * 0.6 + sN(m * 9.0) * 0.4;
  float tread = smoothstep(0.30, 0.90, big + 0.22 * (fine - 0.5)), spill = smoothstep(0.80, 0.86, sN(m * 0.55 + 31.0) + 0.10 * fine) * smoothstep(0.98, 0.88, sN(m * 0.55 + 31.0) + 0.10 * fine);
  vec2 g = floor(m * 1.7), gc = (g + 0.2 + 0.6 * vec2(sH(g + 11.0), sH(g + 23.0))) / 1.7; float gum = step(0.80, sH(g + 41.0)) * smoothstep(0.030, 0.018, length(m - gc) * (0.8 + 0.5 * sH(g)));
  c.rgb *= mix(vec3(1.0), vec3(0.70, 0.665, 0.61), tread * ${use.toFixed(2)} * 0.8); c.rgb *= 1.0 - 0.12 * spill * ${use.toFixed(2)}; c.rgb = mix(c.rgb, vec3(0.075, 0.07, 0.066), gum * 0.6);
  stR = 0.16 * tread * ${use.toFixed(2)} - 0.10 * spill * ${use.toFixed(2)};
  ${n === 6 ? 'float cj = abs(fract(m.y / 6.0) - 0.5) * 6.0, cw = fwidth(m.y); c.rgb *= 1.0 - 0.55 * smoothstep(0.012 + cw, 0.004, cj) * min(1.0, 0.03 / cw);' : ''}` : ''}
  return c;
}`;
const files = new Map();
function photo(ctx, name) {
  const [file, size, tint, rough, avg, n, use] = PHOTO[name];
  const px = new THREE.DataTexture(new Uint8Array([...avg, 190]), 1, 1); px.colorSpace = THREE.SRGBColorSpace; px.needsUpdate = true;
  const m = new THREE.MeshStandardMaterial({ name, color: tint, roughness: rough, map: px }), e = ctx.engine, kind = e && gpuKind(e.renderer, e.mobile);
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <map_pars_fragment>', '#include <map_pars_fragment>\n' + DEAL(n, use, size))
      .replace('#include <map_fragment>', 'vec4 sampledDiffuseColor = stDeal( map, vMapUv ); diffuseColor.rgb *= sampledDiffuseColor.rgb;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp( roughnessFactor * sampledDiffuseColor.a + stR, 0.05, 1.0 );');
  };
  if (name === 'wall_st_stone') { m.polygonOffset = true; m.polygonOffsetFactor = 0; m.polygonOffsetUnits = -16; }      // backs of shop shelves lie in the very plane of this wall (CITY 2F, first shop): the stone wins
  if (use) m.defines.NB_WEAR = Math.min(0.55, 0.22 + 2 * use).toFixed(2);
  m.customProgramCacheKey = () => 'st-' + name;
  if (kind) {
    if (!files.has(file)) files.set(file, loadGpuTexture(new URL('../../../assets/scans/' + file, import.meta.url).href, kind, { anisotropy: e.quality.anisotropy || 1 }).then(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / size, 1 / size); return t; }));
    files.get(file).then(t => { m.map = t; m.needsUpdate = true; }).catch(er => console.warn('[scan]', er.message));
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

// the lit header over the south gates: the line's red; the name fills the left 60 %, the rest stays plain and also covers the pieces between two names
const lineSign = () => canvas(2048, 116, (g, w, h) => {
  g.fillStyle = '#c4121b'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffffff'; g.fillRect(0, h - 9, w, 4);
  g.beginPath(); g.arc(150, 54, 44, 0, 7); g.fill(); g.fillStyle = '#c4121b'; g.beginPath(); g.arc(150, 54, 34, 0, 7); g.fill(); g.fillStyle = '#ffffff'; g.textBaseline = 'middle'; g.textAlign = 'center'; g.font = '800 46px Arial, sans-serif'; g.fillText('M', 150, 57);
  g.textAlign = 'left'; g.font = '800 84px "Noto Sans JP", sans-serif'; g.fillText('御堂筋線', 225, 57); g.font = '700 74px Arial, sans-serif'; g.fillText('Midosuji Line', 600, 60);
});
export function defineStationMaterials(K) {
  const M = K.ctx.materials, sky = (map, k) => () => new THREE.MeshBasicMaterial({ map: map(), color: new THREE.Color(k, k, k) });
  for (const n in PHOTO) M.define(n, () => photo(K.ctx, n));
  M.define('light_st_roof', sky(roofGlass, 1.35)); M.define('light_st_side', sky(sideView, 1.2));
  M.define('ceiling_st_warm', () => new THREE.MeshStandardMaterial({ color: 0xf5eee3, roughness: 0.9, emissive: 0x70675b }));      // ceiling_plaster without its blue
  M.define('ceiling_st_deck', M.pbr('ceil_linear', { color: 0xf4f5f4, scale: 2.4, rough: 0.8, metal: 0 }));
  M.define('steel_st_white', () => new THREE.MeshStandardMaterial({ color: 0xe4e6e6, roughness: 0.42, metalness: 0 }));
  M.define('steel_st_grey', () => new THREE.MeshStandardMaterial({ color: 0x6d7378, roughness: 0.45, metalness: 0.2 }));
  M.define('steel_st_satin', () => new THREE.MeshStandardMaterial({ color: 0xa9abac, roughness: 0.38, metalness: 0.75 }));      // skirtings and thin trims: the brushed texture breaks up into teeth on a strip this narrow
  M.define('wall_st_red', M.pbr('metro_tile', { color: 0x8f1d1c, scale: 2, rough: 2.6, metal: 0, normal: 0.1 }));      // Midosuji: glazed red tile
  M.define('wall_st_rose', M.pbr('metro_tile', { color: 0x9c4468, scale: 2, rough: 2.6, metal: 0, normal: 0.1 }));
  M.define('light_st_line', () => new THREE.MeshBasicMaterial({ map: lineSign(), color: new THREE.Color(0.72, 0.72, 0.72) }));
  M.define('inlay_st_coping', M.pbr('concrete', { offset: true, color: 0xdedbd3, scale: 1.1 }));
  M.define('ballast_st', () => { const m = M.pbr('ballast', {})(); m.color.setRGB(1.7, 1.55, 1.36); return m; });      // sun-bleached, rusty stone, not coal
  M.define('wall_st_wood', () => { const m = M.pbr('ceil_wood_slat', { scale: 1.2 })(); m.color.setRGB(2.75, 3.5, 4.6); return m; });      // the slats of Namba Parks are cedar red: oak here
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
    // cross slots of glass over each platform, two in every bay: the late morning sun (from the right, behind) lays them on the floor as bright bands
    const xc = (X[i] + X[i + 1]) / 2, on = plats.some(p => xc > p.rect[0] && xc < p.rect[2]), s0 = xc - 1.5, s1 = xc + 4.3, cuts = on ? [0.8, 6.8].filter(q => z + q + 2.4 < zz).map(q => [z + q, z + q + 2.4]) : [];
    const deck = (xa, za, xb, zb) => { if (zb - za > 0.01) { b.rectH('ceiling_st_deck', xa, za, xb, zb, R, false); b.rectH('roof_deck', xa, za, xb, zb, R + 0.12, true); } };
    if (!cuts.length) deck(X[i], z, X[i + 1], zz); else {
      deck(X[i], z, s0, zz); deck(s1, z, X[i + 1], zz); let q = z; for (const [a, c] of cuts) { deck(s0, q, s1, a); q = c; } deck(s0, q, s1, zz);
      for (const [a, c] of cuts) {
        const h = R + 0.3; b.rectH('light_st_roof', s0, a, s1, c, h, false, { uv: [[0, 0], [2, 0], [2, 0.8], [0, 0.8]] }); b.rectH('glass_frosted', s0, a, s1, c, h + 0.02, true);
        quad(b, W, [s0, R, c], [s0, R, a], [s0, h, a], [s0, h, c]); quad(b, W, [s1, R, a], [s1, R, c], [s1, h, c], [s1, h, a]); quad(b, W, [s0, R, a], [s1, R, a], [s1, h, a], [s0, h, a]); quad(b, W, [s1, R, c], [s0, R, c], [s0, h, c], [s1, h, c]);
        for (let u = s0 + 1.45; u < s1 - 0.5; u += 1.45) b.box(W, u, h - 0.05, (a + c) / 2, 0.05, 0.1, c - a, 0, { faces: 'ewb' });
      }
    }
    // purlins: thin steel lines along the hall under the wide decks
    for (let x = X[i] + 1.2; x < X[i + 1] - 0.6; x += 1.95) if (!cuts.length || x < s0 || x > s1) b.box(W, x, R - 0.05, (z + zz) / 2, 0.07, 0.1, zz - z, 0, { faces: 'ewb' });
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
  // ---- the block the buffer stops stand on: a concrete step at the head of every track (the ceiling of 2F used to show through the ballast here)
  for (const t of T) { const [xa, , xb] = t.rect, b = K.B(lv, (xa + xb) / 2, zlo); b.rectH('concrete_exposed', xa, zlo - 0.05, xb, zlo + 2.7, y - 0.2, true); quad(b, 'concrete_exposed', [xa, y - 1.12, zlo + 2.7], [xb, y - 1.12, zlo + 2.7], [xb, y - 0.2, zlo + 2.7], [xa, y - 0.2, zlo + 2.7]); }
  // ---- side walls: concrete upstand, glazing in steel frames, the city behind it
  for (const [xw, s] of [[xlo, 1], [xhi, -1]]) for (let z = zlo; z < zhi - 12; z += 3) {
    const zz = z + 3, b = K.B(lv, xw, z), wall = (m, y0, y1, o, uv) => s > 0 ? quad(b, m, [xw + o, y0, zz], [xw + o, y0, z], [xw + o, y1, z], [xw + o, y1, zz], uv && [uv[1], uv[0], uv[3], uv[2]]) : quad(b, m, [xw - o, y0, z], [xw - o, y0, zz], [xw - o, y1, zz], [xw - o, y1, z], uv);
    wall('concrete_exposed', y - 1.2, y + 1.6, 0); wall(W, R - 0.8, R, 0); wall('light_st_side', y + 1.6, R - 0.8, -0.05, [[z / 60, 0], [zz / 60, 0], [zz / 60, 1], [z / 60, 1]]);
    b.box(W, xw + s * 0.09, y + 4.4, z, 0.2, 5.6, 0.1, 0, { faces: s > 0 ? 'nse' : 'nsw' });
    for (const [h, t] of [[1.6, 0.14], [3.45, 0.06], [5.3, 0.06]]) b.box(W, xw + s * 0.06, y + h, z + 1.5, 0.14, t, 3, 0, { faces: s > 0 ? 'tbe' : 'tbw' });
  }
  K.B(lv, (xlo + xhi) / 2, zhi).box(W, (xlo + xhi) / 2, R + 0.2, zhi + 0.2, xhi - xlo, 1.1, 0.4);
}

// The concourse walls, 9 m high: stone below under a lit ledge, oak slats between stone piers that stand under the roof trusses, white above. Two station clocks (they go).
export function concourseWalls(K) {
  const sp = K.L.spaces.find(s => s.id === 'nankai_3f_concourse'); if (!sp) return;
  const lv = sp.level, y = K.y(lv), [x0, z0, x1, z1] = sp.rect, L0 = 3.12, L1 = 3.34, TOP = 7.0;
  const free = (x, z) => { const c = K.cell(lv, x, z); return !c || c.t === 0 || !c.sp; };
  // u runs along the wall, d out of it
  const wall = (n, ua, ub, piers, at) => {
    const ax = n[0] ? 'z' : 'x', P = (u, d) => ax === 'x' ? [u, at + n[1] * d] : [at + n[0] * d, u];
    const bx = (m, u0, u1, y0, y1, d, faces) => { const [x, z] = P((u0 + u1) / 2, d / 2); K.B(lv, x, z).box(m, x, y + (y0 + y1) / 2, z, ax === 'x' ? u1 - u0 : d, y1 - y0, ax === 'x' ? d : u1 - u0, 0, faces ? { faces } : undefined); };
    for (let u = ua; u < ub; u += 8) {
      const v = Math.min(ub, u + 8), [tx, tz] = P((u + v) / 2, -0.6); if (!free(tx, tz)) continue;
      bx('wall_st_stone', u, v, L0, L1, 0.36); bx('steel_dark', u, v, L0 - 0.05, L0, 0.3);
      const [cx, cz] = P((u + v) / 2, 0.24), h = 0.05, r = ax === 'x' ? [u, cz - h, v, cz + h] : [cx - h, u, cx + h, v];
      K.B(lv, cx, cz).rectH('light_line_warm', ...r, y + L0 - 0.055, false); K.light({ level: lv, x: cx, y: y + L0 - 0.1, z: cz, color: KELVIN.depachika, intensity: 0.5, range: 7, kind: 'strip', len: v - u, axis: ax });
      bx('wall_st_wood', u, v, L1, TOP, 0.06, n[1] ? (n[1] > 0 ? 's' : 'n') : n[0] > 0 ? 'e' : 'w'); bx('wall_st_stone', u, v, TOP, TOP + 0.3, 0.2);
    }
    for (const u of piers) if (u > ua + 0.4 && u < ub - 0.4) { const [tx, tz] = P(u, -0.6); if (free(tx, tz)) { bx('wall_st_stone', u - 0.45, u + 0.45, L1, 8.7, 0.3); bx('band_nankai', u - 0.46, u + 0.46, L1 + 0.3, L1 + 0.38, 0.312); } }
  };
  const px = []; for (let x = x0 + 4; x < x1; x += 8) px.push(x);
  wall([0, 1], x0, x1, px, z0); wall([1, 0], z0, z1, [z0 + 8, z0 + 16, z0 + 24], x0); wall([-1, 0], z0, z1, [z0 + 8, z0 + 16, z0 + 24], x1);
  for (const x of [x0 + 16, x0 + 56]) clock(K, lv, x, y + 5.2, z0 + 0.1);
}
function clock(K, lv, x, y, z) {
  const R = 0.85, b = K.B(lv, x, z), N = 40, at = (a, r, d) => [x + Math.sin(a) * r, y + Math.cos(a) * r, z + d];
  for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, c = (i + 1) / N * Math.PI * 2; b.quad('steel_dark', at(a, R + 0.07, 0), at(a, R + 0.07, 0.14), at(c, R + 0.07, 0.14), at(c, R + 0.07, 0)); b.quad('steel_dark', at(a, R + 0.07, 0.14), at(a, R, 0.14), at(c, R, 0.14), at(c, R + 0.07, 0.14)); }
  const face = canvas(256, 256, (g) => { g.fillStyle = '#f7f3ea'; g.fillRect(0, 0, 256, 256); g.translate(128, 128); g.fillStyle = '#1b1d20'; for (let i = 0; i < 60; i++) { const big = i % 5 === 0; g.fillRect(big ? -5 : -1.5, -122, big ? 10 : 3, big ? 26 : 9); g.rotate(Math.PI / 30); } });
  const G = new THREE.Group(), dial = new THREE.Mesh(new THREE.CircleGeometry(R, 40), new THREE.MeshBasicMaterial({ map: face, color: new THREE.Color(1.05, 1.02, 0.95) })); G.position.set(x, y, z + 0.1); G.add(dial); G.name = 'station_clock'; G.userData.chunk = { level: lv, x, z, r: 2 };
  // both hands in one mesh; turned in the vertex shader from the game's clock
  const hand = (w, l, k) => { const g = new THREE.PlaneGeometry(w, l * 1.18); g.translate(0, l * 0.41, 0.02 + k * 0.01); const a = new Float32Array(4).fill(k); g.setAttribute('aH', new THREE.BufferAttribute(a, 1)); return g; };
  const h1 = hand(0.085, 0.46, 0), h2 = hand(0.055, 0.7, 1), g = new THREE.BufferGeometry(), cat = (n, s) => new THREE.BufferAttribute(Float32Array.from([...h1.attributes[n].array, ...h2.attributes[n].array]), s);
  g.setAttribute('position', cat('position', 3)); g.setAttribute('aH', cat('aH', 1)); g.setIndex([...h1.index.array, ...[...h2.index.array].map(i => i + 4)]);
  const m = new THREE.MeshBasicMaterial({ color: 0x17181a }), U = { uM: { value: 0 } };
  m.onBeforeCompile = (s) => { s.uniforms.uM = U.uM; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aH;\nuniform float uM;').replace('#include <begin_vertex>', 'float hA = aH > 0.5 ? uM / 60.0 * 6.2831853 : uM / 720.0 * 6.2831853; vec3 transformed = vec3( position.x * cos( hA ) + position.y * sin( hA ), position.y * cos( hA ) - position.x * sin( hA ), position.z );'); };
  m.customProgramCacheKey = () => 'st-hands';
  const hands = new THREE.Mesh(g, m); hands.onBeforeRender = () => { const c = K.ctx.clock; if (c) U.uM.value = c.minutes % 720; }; G.add(hands); K.ctx.engine.levelRoot(lv).add(G);
}

// Midosuji, the last hall of the quest: a lit red header over the whole south gate line, facing the arriving player (the other face is seen from inside)
export function lineHeader(K) {
  const g = K.L.gates.find(q => q.id === 'g_m_south'); if (!g) return;
  const lv = g.level, y = K.y(lv), a = g.from - 1.5, b = g.to + 1, z = g.at + 0.9, y0 = y + 2.6, y1 = y0 + 0.68, D = 0.16;      // 8 m pieces, a name in every other one: centred between two rows of columns
  for (let x = a; x < b - 0.01; x += 8) {
    const e = Math.min(b, x + 8), B = K.B(lv, (x + e) / 2, z), f = (e - x) / 12, plain = Math.round((x - a) / 8) % 2, u0 = plain ? 0.7 : 0, u1 = plain ? 0.9 : f;
    B.quad('light_st_line', [x, y0, z + D], [e, y0, z + D], [e, y1, z + D], [x, y1, z + D], { uv: [[u0, 0], [u1, 0], [u1, 1], [u0, 1]] });
    B.quad('light_st_line', [e, y0, z - D], [x, y0, z - D], [x, y1, z - D], [e, y1, z - D], { uv: [[u0, 0], [u1, 0], [u1, 1], [u0, 1]] });
    B.box('steel_st_satin', (x + e) / 2, y1 + 0.02, z, e - x, 0.04, D * 2 + 0.06, 0, { faces: 'nst' }); B.box('steel_st_satin', (x + e) / 2, y0 - 0.02, z, e - x, 0.04, D * 2 + 0.06, 0, { faces: 'nsb' });
    for (const u of [x + 2, e - 2]) B.box('steel_st_satin', u, (y1 + y + 3.4) / 2, z, 0.05, y + 3.4 - y1, 0.05, 0, { faces: 'nsew' });
    K.light({ level: lv, x: (x + e) / 2, y: y0 - 0.05, z: z + 0.3, color: 0xffd9d2, intensity: 0.9, range: 7, kind: 'strip', len: e - x, axis: 'x' });
  }
  for (const [x, s] of [[a, -1], [b, 1]]) K.B(lv, x, z).box('steel_st_satin', x + s * 0.02, (y0 + y1) / 2, z, 0.04, y1 - y0 + 0.08, D * 2 + 0.06);
}

// Nankai 2F, the edge to Namba CITY: the track pits of 3F hang 50 cm below this ceiling here (buffer stops, sleepers, the dark pit floor showed). A lower
// bulkhead over the whole edge hides them and carries a line of warm light that washes the oak wall; the open end of CITY's raised ceiling gets its lid
export function edge2F(K) {
  const sp = K.L.spaces.find(q => q.id === 'nankai_2f'); if (!sp) return;
  const lv = sp.level, y = K.y(lv), [x0, , x1, z1] = sp.rect, z0 = z1 - 3.4, yb = y + 4.68, yt = y + sp.ceil + 0.01, zl = z1 - 1.1;
  for (let x = x0; x < x1; x += 10) {
    const e = Math.min(x1, x + 10), b = K.B(lv, (x + e) / 2, z0);
    b.rectH('ceiling_st_warm', x, z0, e, z1, yb, false);
    b.quad('ceiling_st_warm', [e, yb, z0], [x, yb, z0], [x, yt, z0], [e, yt, z0]);
    b.rectH('steel_st_satin', x + 0.3, zl - 0.12, e - 0.3, zl + 0.12, yb - 0.004, false); b.rectH('light_line_warm', x + 0.34, zl - 0.08, e - 0.34, zl + 0.08, yb - 0.008, false);
    K.light({ level: lv, x: (x + e) / 2, y: yb - 0.05, z: zl, color: KELVIN.mall, intensity: 0.8, range: 8, kind: 'strip', len: e - x - 0.7, axis: 'x' });
  }
  const c = K.L.spaces.find(q => q.id === 'city_2f_north'), h = K.y(lv) + c.ceil;
  K.B(lv, 0, z1 + 1).quad('ceiling_st_warm', [-2.4, h, z1 + 0.015], [2.4, h, z1 + 0.015], [2.4, h + 0.5, z1 + 0.015], [-2.4, h + 0.5, z1 + 0.015]);
}
