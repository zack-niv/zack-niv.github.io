// =============================================================================
// Scan grain (?look=scan): real stone / concrete grain from CC0 scans, baked
// into the procedural texture families inside the texture worker.
//
// The procedural generator keeps what it is good at (tile grid, joints, bevels,
// strata bands, colour); the scan replaces what noise cannot fake: veins, chips,
// pores. Every tile takes its own crop (random offset and flip), so neighbours
// never match. The result has the same size and count of maps as before: no
// extra GPU memory, texture samples or draw calls, only the scan download.
//
// Scan file: grey, 512 x 1536 = three stacked 512 px panels:
//   luminance / mean (0.5 = mean) | fine height (0.5 = flat) | roughness deviation (0.5 = none)
// =============================================================================
import { tileAt, hash3 } from './procedural.js?v=6e9dec5';

const S = 512;
// family -> scan, m: metres one scan covers, col / nrm / rgh: strength of each channel,
// cols / rows / stag / joint: the family's own tile layout (as in library.js); none = one continuous surface
export const GRAIN = {
  porcelain:    { scan: 'marble',     m: 1.6, col: 0.9,  nrm: 0,   rgh: 0.5, cols: 4, rows: 4, joint: 1.1 },
  marble:       { scan: 'marble',     m: 1.2, col: 1.0,  nrm: 0,   rgh: 0.5 },
  tile_warm:    { scan: 'marble',     m: 0.9, col: 0.9,  nrm: 0.2, rgh: 0.5, cols: 4, rows: 4, joint: 1.0 },
  tile_grey:    { scan: 'granite',    m: 0.6, col: 0.45, nrm: 0,   rgh: 0.5, cols: 4, rows: 4, joint: 1.0 },
  platform:     { scan: 'granite',    m: 0.6, col: 0.4,  nrm: 0,   rgh: 0.5 },
  granite_dark: { scan: 'granite',    m: 0.6, col: 0.6,  nrm: 0,   rgh: 0.4, cols: 2, rows: 2, joint: 0.9 },
  terrazzo:     { scan: 'terrazzo',   m: 1.2, col: 0.35, nrm: 0,   rgh: 0.5 },
  paving:       { scan: 'granite',    m: 0.8, col: 0.6,  nrm: 0.4, rgh: 0.6, cols: 4, rows: 8, stag: 0.5, joint: 1.3 },
  concrete:     { scan: 'concrete',   m: 1.8, col: 1.6,  nrm: 0.6, rgh: 1.0 },
  stone_warm:   { scan: 'travertine', m: 1.2, col: 1.2,  nrm: 0.3, rgh: 0.6, cols: 2, rows: 4, stag: 0.5, joint: 1.1 },
  strata:       { scan: 'travertine', m: 1.5, col: 1.5,  nrm: 0.8, rgh: 0.8 },
};

const cache = new Map();
function load(name) {
  if (!cache.has(name)) cache.set(name, (async () => {
    const r = await fetch(new URL(`../../../assets/scans/${name}.webp`, import.meta.url));
    if (!r.ok) throw new Error(`scan ${name}: ${r.status}`);
    const bmp = await createImageBitmap(await r.blob());
    const g = new OffscreenCanvas(S, S * 3).getContext('2d', { willReadFrequently: true });
    g.drawImage(bmp, 0, 0); bmp.close();
    const px = g.getImageData(0, 0, S, S * 3).data;
    const base = [0, 1, 2].map(k => { const f = new Float32Array(S * S); for (let i = 0; i < f.length; i++) f[i] = px[(k * S * S + i) * 4] / 127.5 - 1; return f; });
    return [base];   // mip chain, halved on demand
  })());
  return cache.get(name);
}
// averaged mips: a phone's 512 px family must not alias against the 512 px scan
function mip(chain, l) {
  while (chain.length <= l) {
    const n = S >> chain.length, up = chain[chain.length - 1], w = n * 2;
    chain.push(up.map(a => { const o = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * 2 * w + x * 2; o[y * n + x] = (a[i] + a[i + 1] + a[i + w] + a[i + w + 1]) / 4; } return o; }));
  }
  return chain[l];
}
const c8 = (v) => v <= 0 ? 0 : v >= 255 ? 255 : (v + 0.5) | 0;
const GAIN = Float32Array.from({ length: 1025 }, (_, i) => Math.pow(i / 256, 1 / 2.2));   // linear gain 0..4 as a factor on stored (gamma 2.2) values

// d: { albedo, orm, normal, N, M } straight from TEX[key].make(); size: metres covered [u, v]. Changes d in place.
export async function applyGrain(key, d, size) {
  const g = GRAIN[key];
  if (!g) return false;
  const { N, M, albedo: A, orm: R, normal: Nn } = d;
  // whole repeats of the scan per texture, so an untiled surface still wraps
  const ku = Math.max(1, Math.round(size[0] / g.m)), kv = Math.max(1, Math.round(size[1] / g.m));
  const lvl = Math.max(0, Math.min(3, Math.round(Math.log2(S * Math.max(ku / N, kv / M)))));
  const [L, H, Q] = mip(await load(g.scan), lvl);
  const n = S >> lvl, su = n * ku / N, sv = n * kv / M;
  const f = (T, u, v) => {   // bilinear, wrapping
    const x0 = Math.floor(u), y0 = Math.floor(v), tx = u - x0, ty = v - y0;
    const a = x0 & (n - 1), b = (x0 + 1) & (n - 1), p = (y0 & (n - 1)) * n, q = ((y0 + 1) & (n - 1)) * n;
    return (T[p + a] * (1 - tx) + T[p + b] * tx) * (1 - ty) + (T[q + a] * (1 - tx) + T[q + b] * tx) * ty;
  };
  for (let y = 0; y < M; y++) for (let x = 0; x < N; x++) {
    let u = x * su, v = y * sv, fu = 1, fv = 1;
    if (g.cols) {
      const t = tileAt(x, y, N / g.cols, M / g.rows, g.stag || 0, N, M);
      if (t.d < g.joint) continue;                       // joints stay as they are
      const r = hash3(t.tx, t.ty, 901);
      if (r < 0.5) fu = -1; if ((r * 4 % 1) < 0.5) fv = -1;
      u = t.lx * su * fu + hash3(t.tx, t.ty, 902) * n; v = t.ly * sv * fv + hash3(t.tx, t.ty, 903) * n;
    }
    const j = ((M - 1 - y) * N + x) * 4;                 // rows are stored bottom-up (procedural.js build)
    const k = GAIN[Math.max(38, Math.min(1024, (1 + f(L, u, v) * g.col) * 256)) | 0];
    A[j] = c8(A[j] * k); A[j + 1] = c8(A[j + 1] * k); A[j + 2] = c8(A[j + 2] * k);
    R[j + 1] = c8(R[j + 1] + f(Q, u, v) * 127 * g.rgh);
    if (Nn && g.nrm) {
      Nn[j] = c8(Nn[j] - (f(H, u + 1, v) - f(H, u - 1, v)) * fu * 64 * g.nrm);
      Nn[j + 1] = c8(Nn[j + 1] + (f(H, u, v + 1) - f(H, u, v - 1)) * fv * 64 * g.nrm);   // y grows downwards = -v
    }
  }
  return true;
}
