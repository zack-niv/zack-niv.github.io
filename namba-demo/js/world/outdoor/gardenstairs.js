// =============================================================================
// The stone stairs of the canyon and the roof gardens (new look only; ?look=off keeps arch/escalators.js _stairs).
//
// A flight stands on solid cheek walls with a sloping coping and a pier at the foot. Where it cuts into a terrace, the cut has upright
// stone walls that rise to a parapet around the well. Everything lies on layout.rampProfile, so feet meet the treads.
//   s metres along the flight from its foot, u metres across from its middle line
// One mesh per material for all flights: treads, copings and piers | strata walls | steel.
// =============================================================================
import * as THREE from 'three';
import { CELL } from '../world.js?v=115e509';
import { LEVELS, rampLength, rampEnds, rampFlat } from '../layout.js?v=115e509';
import { MeshAcc, mulc } from './meshacc.js?v=115e509';
import { canyonLook } from './stone.js?v=115e509';

const BOX = new THREE.BoxGeometry(1, 1, 1), TUBE = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true), KNOB = new THREE.SphereGeometry(1, 8, 6), UP = new THREE.Vector3(0, 1, 0);
const TREAD = [0.56, 0.48, 0.375], RISER = [0.56, 0.475, 0.375], NOSE = [0.13, 0.115, 0.1], COPE = [0.66, 0.59, 0.48], WALL = [0.95, 0.95, 0.95];
const IN = 1.88 - 2, OUT = 0.24;            // the walls' faces, from the edge of the footprint
export const isGardenStairs = (r) => !!r && r.kind === 'stairs' && r.zone === 'parksGarden' && canyonLook();

export function buildGardenStairs(ctx, parks) {
  if (!canyonLook()) return;
  const { world, materials: M } = ctx, stone = new MeshAcc(), strata = new MeshAcc(), steel = new MeshAcc();
  for (const r of world.layout.ramps) if (isGardenStairs(r)) flight(world, parks, r, stone, strata, steel);
  if (stone.empty) return;
  parks.root.add(stone.mesh(M.get('parks_vcol_stone'), { name: 'parks:stairs' }));
  parks.root.add(strata.mesh(M.get('parks_strata'), { name: 'parks:stair_walls' }));
  parks.root.add(steel.mesh(M.get('parks_steel'), { name: 'parks:stair_rails' }));
}

function flight(world, parks, r, stone, strata, steel) {
  const [x0, z0, x1, z1] = r.rect, X = r.axis === 'x', len = rampLength(r), low = rampEnds(r).low, a0 = X ? low.x : low.z, cc = X ? (z0 + z1) / 2 : (x0 + x1) / 2, hw = (X ? z1 - z0 : x1 - x0) / 2;
  const yl = LEVELS[r.lower].y, yu = LEVELS[r.upper].y, H = yu - yl, flat = rampFlat(r), run = len - 2 * flat;
  const P = (s, u, y) => (X ? [a0 + r.up * s, y, cc + u] : [cc + u, y, a0 + r.up * s]);
  const T = X ? [r.up, 0, 0] : [0, 0, r.up], U = X ? [0, 0, 1] : [1, 0, 0], neg = (v) => v.map(q => -q), UPN = [0, 1, 0];
  const line = (s) => yl + H * Math.min(1, Math.max(0, (s - flat) / run));
  const face = (acc, a, b, c, d, n, col, uv) => {        // wound towards n
    const e = b.map((q, i) => q - a[i]), f = d.map((q, i) => q - a[i]), k = (e[1] * f[2] - e[2] * f[1]) * n[0] + (e[2] * f[0] - e[0] * f[2]) * n[1] + (e[0] * f[1] - e[1] * f[0]) * n[2];
    const cs = Array.isArray(col[0]) ? col : [col, col, col, col];
    if (k >= 0) acc.quad(a, b, c, d, n, uv, cs); else acc.quad(b, a, d, c, n, uv && [uv[1], uv[0], uv[3], uv[2]], [cs[1], cs[0], cs[3], cs[2]]);
  };
  const box = (acc, s0, s1, u0, u1, y0, y1, col) => {
    const a = P(s0, u0, y0), b = P(s1, u1, y1);
    acc.geometry(BOX, new THREE.Matrix4().compose(new THREE.Vector3((a[0] + b[0]) / 2, (y0 + y1) / 2, (a[2] + b[2]) / 2), new THREE.Quaternion(), new THREE.Vector3(Math.abs(b[0] - a[0]), y1 - y0, Math.abs(b[2] - a[2]))), col);
  };
  const inner = hw + IN;
  // ---- steps: one granite slab in three lengths per tread, a dark strip along its edge ------------------------------
  const n = Math.max(2, Math.round(H / 0.165)), rh = H / n, g = run / n;
  for (let i = 1; i <= n; i++) {
    const s = flat + (i - 0.5) * g, yb = yl + (i - 1) * rh, yt = yl + i * rh, se = i < n ? s + g : len - flat - 0.5 * g, k = 0.94 + 0.1 * (((i * 7) % 5) / 4);
    face(stone, P(s, -inner, yb), P(s, inner, yb), P(s, inner, yt), P(s, -inner, yt), neg(T), [mulc(RISER, 0.72), mulc(RISER, 0.72), RISER, RISER]);
    face(stone, P(s, -inner, yt), P(s, inner, yt), P(s + 0.045, inner, yt), P(s + 0.045, -inner, yt), UPN, NOSE);
    if (i === n) continue;
    const j0 = -inner + inner * (0.55 + 0.25 * (i % 3)), j1 = j0 + inner * 0.7, us = [-inner, j0, j1, inner];
    for (let q = 0; q < 3; q++) { const c = mulc(TREAD, k * (1 + 0.06 * (((i * 3 + q * 5) % 4) - 1.5) / 1.5)); face(stone, P(s + 0.045, us[q], yt), P(s + 0.045, us[q + 1], yt), P(se, us[q + 1], yt), P(se, us[q], yt), UPN, [c, c, mulc(c, 0.74), mulc(c, 0.74)]); }
  }
  const G = world.grids[r.lower];
  for (const side of [-1, 1]) {
    const ui = side * inner, uo = side * (hw + OUT), nI = side < 0 ? U : neg(U), nO = neg(nI);
    // where the flight goes into the terrace: the canyon's face (canyon.js stairFill), else as far as the lower floor runs beside it
    let sw = 0; while (sw < len - 0.01) { const p = P(sw + 0.5, side * (hw + 0.5), 0); if (G.typeAt(p[0], p[2]) !== CELL.WALK) break; sw++; }
    for (const f of parks.stairFill || []) if (X && Math.abs(f.ze - (cc + side * hw)) < 0.1 && f.x > x0 && f.x < x1) sw = Math.abs(f.x - a0);
    const wall = (sa, sb, bot, top, u, nn) => {
      const ss = [sa, flat, len - flat, sb].filter((s, i, A) => i === 0 || i === 3 || (s > A[0] + 0.01 && s < A[3] - 0.01));
      for (let i = 0; i < ss.length - 1; i++) { const s = ss[i], t = ss[i + 1], c = mulc(WALL, 0.62); face(strata, P(s, u, bot(s)), P(t, u, bot(t)), P(t, u, top(t)), P(s, u, top(s)), nn, [c, c, WALL, WALL], [[s / 4, bot(s) / 4], [t / 4, bot(t) / 4], [t / 4, top(t) / 4], [s / 4, top(s) / 4]]); }
    };
    // ---- free-standing part: a solid cheek, its coping parallel to the steps ----------------------------------------
    if (sw > 0.6) {
      const end = sw < len - 0.5 ? sw - 0.13 : len, top = (s) => line(s) + 0.9, u0 = side * (inner - 0.03), u1 = side * (hw + OUT + 0.04);
      wall(0, end, (s) => line(s) - 0.2, top, ui, nI); wall(0, end, () => yl, top, uo, nO);
      const ss = [0.1, flat, len - flat, end].filter((s, i) => i === 0 || i === 3 || s < end - 0.01);
      for (let i = 0; i < ss.length - 1; i++) {
        const s = ss[i], t = ss[i + 1], a = top(s), b = top(t), sl = Math.hypot(t - s, b - a), nn = T.map((q, k) => (k === 1 ? (t - s) / sl : -q * (b - a) / sl));
        face(stone, P(s, u0, a + 0.09), P(t, u0, b + 0.09), P(t, u1, b + 0.09), P(s, u1, a + 0.09), nn, COPE);
        for (const [u, m] of [[u0, nI], [u1, nO]]) face(stone, P(s, u, a), P(t, u, b), P(t, u, b + 0.09), P(s, u, a + 0.09), m, mulc(COPE, 0.86));
        face(stone, P(s, u0, a), P(t, u0, b), P(t, u1, b), P(s, u1, a), neg(nn), mulc(COPE, 0.5));
      }
      const pier = (s0, s1, y0, y1) => { box(stone, s0, s1, side * (inner - 0.06), side * (hw + OUT + 0.06), y0, y1, mulc(COPE, 0.88)); box(stone, s0 - 0.04, s1 + 0.04, side * (inner - 0.1), side * (hw + OUT + 0.1), y1, y1 + 0.08, COPE); };
      pier(-0.2, 0.28, yl, yl + 1.08);
      if (end === len) pier(len - 0.4, len + 0.06, yu - 0.4, yu + 1.08);
      const m = P((end - 0.2) / 2, side * (hw + OUT / 2), 0), hs = (end + 0.2) / 2; world.addBox(r.lower, m[0], m[2], X ? hs : OUT / 2, X ? OUT / 2 : hs);
    }
    // ---- the cut: upright walls up to a parapet around the well ------------------------------------------------------
    if (sw < len - 0.5) {
      const top = yu + 0.98, sa = sw - 0.14;
      wall(sa, len, (s) => line(s) - 0.2, () => top, ui, nI); wall(sa, len, () => yu - 0.8, () => top, uo, nO);
      const c = mulc(WALL, 0.7), q = (s, m) => face(strata, P(s, ui, yl), P(s, uo, yl), P(s, uo, top), P(s, ui, top), m, [c, c, WALL, WALL], [[0, yl / 4], [0.1, yl / 4], [0.1, top / 4], [0, top / 4]]);
      q(sa, neg(T)); q(len, T); wall(sa, sw + 0.2, () => yl, () => yu - 0.8, uo, nO);
      box(stone, sa - 0.05, len + 0.06, side * (inner - 0.05), side * (hw + OUT + 0.05), top, top + 0.09, COPE);
      const e = Math.max(sw, 6), m = P((e + len) / 2, side * (hw + OUT / 2), 0); world.addBox(r.upper, m[0], m[2], X ? (len - e) / 2 : OUT / 2, X ? OUT / 2 : (len - e) / 2);
    }
    // ---- two rails at two heights; their ends turn into the wall ------------------------------------------------------
    const ur = side * (inner - 0.08), sA = 0.45, sB = len - 0.5;
    const bar = (a, b, rad) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), l = d.length(); steel.geometry(TUBE, new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, d.divideScalar(l)), new THREE.Vector3(rad, l, rad))); };
    for (const hy of [0.8, 0.6]) {
      const p = [P(sA, ui, line(sA) + hy), P(sA, ur, line(sA) + hy), ...[flat, len - flat].filter(s => s > sA + 0.05 && s < sB - 0.05).map(s => P(s, ur, line(s) + hy)), P(sB, ur, line(sB) + hy), P(sB, ui, line(sB) + hy)];
      for (let i = 0; i < p.length - 1; i++) { bar(p[i], p[i + 1], 0.02); if (i) steel.geometry(KNOB, new THREE.Matrix4().makeTranslation(...p[i]).scale(new THREE.Vector3(0.02, 0.02, 0.02))); }
    }
    for (let s = 1.3; s < sB - 0.4; s += 1.55) for (const hy of [0.8, 0.6]) bar(P(s, ui, line(s) + hy - 0.05), P(s, ur, line(s) + hy - 0.01), 0.009);
  }
}
