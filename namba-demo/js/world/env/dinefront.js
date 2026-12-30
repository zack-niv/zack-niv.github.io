// =============================================================================
// ?look=props: the restaurants of the dining street, Namba CITY B1 (city_dw*, city_de*): one family of timber fronts.
//
// Posts and a header of timber, a tiled or panelled base, fine upright bars (koushi) in the upper half of the windows, the name in
// raised letters with a soft light behind it. A new house is one line in HOUSE. The room keeps its furniture (env/dining.js,
// shopbuild.js); only its floor, walls, ceiling and lamps are dressed here.
// Frame as in every shop: a along the front, d into the room, d < 0 = the street.
// =============================================================================
import * as THREE from 'three';
import { Painter } from './kit.js?v=1cbbb27';
import { props } from '../../render/props.js?v=1cbbb27';
import { letters } from './citykit.js?v=1cbbb27';

const T = { dark: [0.42, 0.29, 0.21], oak: [0.95, 0.84, 0.7], char: [0.16, 0.13, 0.115], red: [0.5, 0.27, 0.19] };      // timber tints
// id: [timber, base material, base colour, wall inside, floor inside, cloth of the noren, letters lit]
const HOUSE = {
  city_dw01: ['oak', 'env_matte', [0.8, 0.76, 0.68], [0.82, 0.77, 0.67], 'oak', '#1d2b4a', 0], city_dw02: ['dark', 'env_tile', [0.09, 0.14, 0.2], [0.8, 0.74, 0.63], 'slate', '#243a4a', 1],
  city_dw03: ['oak', 'env_matte', [0.2, 0.2, 0.2], [0.84, 0.81, 0.74], 'slate', '#e9e3d4', 0], city_dw04: ['red', 'env_tile', [0.4, 0.13, 0.08], [0.72, 0.62, 0.49], 'slate', '#7a2418', 1],
  city_dw05: ['dark', 'env_gloss', [0.07, 0.15, 0.115], [0.8, 0.74, 0.62], 'oak', '#1f3a30', 1], city_de01: ['char', 'env_matte', [0.1, 0.09, 0.085], [0.46, 0.36, 0.27], 'slate', '#26211d', 1],
  city_de02: ['dark', 'env_matte', [0.78, 0.74, 0.65], [0.82, 0.77, 0.67], 'oak', '#3a2f28', 1], city_de03: ['oak', 'env_tile', [0.62, 0.4, 0.12], [0.84, 0.78, 0.66], 'slate', '#8a5a18', 0],
  city_de04: ['char', 'env_gloss', [0.2, 0.05, 0.05], [0.66, 0.52, 0.42], 'oak', '#4a1814', 1], city_de05: ['red', 'env_tile', [0.07, 0.22, 0.22], [0.85, 0.75, 0.56], 'slate', '#14484a', 1],
};
const FLOOR = { oak: ['floor_shopwood', [0.72, 0.6, 0.5]], slate: ['env_tile', [0.2, 0.195, 0.19]] };
const WARM = [2.4, 1.9, 1.35], WOOD = 'floor_shopwood';
export const inDine = (id) => !!HOUSE[id] && props.uses(id);

export function dineStyle(S) {
  const [t, bm, bc, wall, floor, cloth, lit] = HOUSE[S.slot.id]; S.kit = { mat: bm, col: bc, lit, wall, floor, wood: T[t], cloth, dine: true }; S.wall = wall; S.dressed = true;
  S.st = { ...S.st, mode: 'wood', bg: cloth, fg: '#f2ece0', accent: cloth };
}

export function dineFinish(S) {
  const P = S.front, W = S.W, D = S.D, H = S.ceil - 0.02, k = S.kit, w2 = k.wall.map(v => v * 0.95), [fm, fc] = FLOOR[k.floor], y = 1.05;
  P.qh(fm, 0.02, W - 0.02, 0.02, D - 0.02, 0.006, true, fc); P.qd('env_matte', 0, W, 0, H, D - 0.015, -1, k.wall); P.qa('env_matte', 0, D, 0, H, 0.015, 1, w2); P.qa('env_matte', 0, D, 0, H, W - 0.015, -1, w2);
  // boarded lower wall with a rail
  P.qd(WOOD, 0, W, 0, y, D - 0.03, -1, k.wood); P.qa(WOOD, 0, D, 0, y, 0.03, 1, k.wood); P.qa(WOOD, 0, D, 0, y, W - 0.03, -1, k.wood);
  const r = k.wood.map(v => v * 0.7); P.box(WOOD, 0, W, y, y + 0.04, D - 0.05, D - 0.012, r, 'nt'); P.box(WOOD, 0.012, 0.05, y, y + 0.04, 0, D, r, 'et'); P.box(WOOD, W - 0.05, W - 0.012, y, y + 0.04, 0, D, r, 'wt');
  // ceiling: dark plaster under timber joists, small warm lamps between them
  P.qh('env_matte', 0.02, W - 0.02, 0.02, D - 0.02, H + 0.014, false, [0.26, 0.22, 0.18]);
  for (let d = 1; d < Math.min(D, 15) - 0.3; d += 1.8) { P.box(WOOD, 0.02, W - 0.02, H - 0.14, H + 0.01, d - 0.06, d + 0.06, k.wood.map(v => v * 0.8), 'nsb'); for (let a = 1; a < W - 0.5; a += 1.6) P.qh('env_glow', a - 0.045, a + 0.045, d + 0.85, d + 0.94, H + 0.006, false, WARM); }
}

export function dineFront(S, c, glassFront) {
  const P = S.front, W = S.W, k = S.kit, dt = S.doorTop, top = S.top, F = -0.1, pil = Math.max(0.3, S.doorA0), wd = k.wood, wd2 = wd.map(v => v * 0.8);
  // posts at both ends (the neighbour has its own), base panel between post and opening, header beam
  for (const [a0, a1] of [[0.02, 0.24], [W - 0.24, W - 0.02]]) P.box(WOOD, a0, a1, 0, top, F - 0.06, 0.12, wd2, 'nsew');
  for (const [a0, a1] of [[0.24, pil], [W - pil, W - 0.24]]) if (a1 - a0 > 0.03) { P.box(k.mat, a0, a1, 0, dt, F, 0.42, k.col, 'nsew'); P.box('env_metal', a0, a1, 0, 0.1, F - 0.006, F, [0.16, 0.16, 0.17], 'nt'); }
  P.box(WOOD, 0.24, W - 0.24, dt - 0.02, dt + 0.08, F - 0.04, 0.12, wd2, 'nstb'); P.box(k.lit ? 'env_matte' : k.mat, 0.24, W - 0.24, dt + 0.08, top, F, 0.12, k.lit ? [0.055, 0.05, 0.046] : [0.8, 0.76, 0.68], 'ns');
  P.qd('env_matte', 0, W, dt, top, 0.125, 1, S.wall);
  const sg = props.signs.r[S.b.en], hy = (dt + 0.08 + Math.min(top, S.outCeil)) / 2;
  if (sg) { const h = Math.min(0.3, (Math.min(top, S.outCeil) - dt - 0.08) * 0.5); letters(S, P, 'a', W / 2, hy + 0.055, F, h, W * 0.6); letters(S, P, 'b', W / 2, hy - h / 2 - 0.045, F, 0.07, W * 0.5, { dep: 0.01 }); }
  P.qh('env_glow', 0.4, W - 0.4, F - 0.035, F - 0.012, dt + 0.079, true, WARM.map(v => v * 0.8));      // a line on the beam washes the name from below
  S.light(W / 2, dt + 0.3, -0.4, [1, 0.88, 0.7], 1.2, 5, 'sign');
  glassFront(S, c);
  // upright bars before the upper panes, a boarded or tiled sill below
  const [d0, d1] = S.doorCells || [S.doorA0, S.doorA1];
  for (const [a0, a1] of [[S.doorA0, d0], [d1, S.doorA1]]) {
    if (a1 - a0 < 0.9) continue; P.box(k.mat, a0, a1, 0, 0.62, 0.42, 0.46, k.col, 'nt'); P.box(WOOD, a0, a1, 0.62, 0.67, 0.36, 0.47, wd2, 'ntb');
    P.box(WOOD, a0, a1, 1.52, 1.57, 0.4, 0.45, wd, 'ntb'); const n = Math.round((a1 - a0) / 0.13); for (let i = 1; i < n; i++) { const a = a0 + (a1 - a0) * i / n; P.box(WOOD, a - 0.018, a + 0.018, 1.57, dt - 0.04, 0.405, 0.445, wd, 'new'); }
  }
}

// closed: sliding lattice doors over dark paper instead of the grey roller shutter. Answers like the shutters' InstancedMesh (world/shops.js):
// one mesh a house, made the first time it closes. (The restaurant floor of Namba Parks has its own, env/dinekit.js.)
export function cityDoors(ctx, S, root) {
  let made = null; const make = () => {
    const P = new Painter(null, S.f), wd = S.kit.wood, wd2 = wd.map(v => v * 0.75), H = S.doorTop - 0.04, A0 = S.doorA0 + 0.04, A1 = S.doorA1 - 0.04, n = Math.max(2, Math.round((A1 - A0) / 1.2)), w = (A1 - A0) / n; made = new THREE.Group();
    for (let i = 0; i < n; i++) {
      const a0 = A0 + i * w, a1 = a0 + w, d = 0.05 + (i % 2) * 0.035, b = (x0, x1, y0, y1, o = 0) => P.box(WOOD, x0, x1, y0, y1, d + o, d + 0.03, wd, 'newtb');
      P.qd('env_matte', a0, a1, 0.55, H, d + 0.028, -1, [0.4, 0.33, 0.24]); P.box(WOOD, a0 + 0.05, a1 - 0.05, 0.06, 0.55, d + 0.012, d + 0.03, wd2, 'n');
      b(a0, a0 + 0.055, 0, H); b(a1 - 0.055, a1, 0, H); for (const [y, h] of [[0, 0.08], [0.52, 0.05], [H - 0.07, 0.07]]) b(a0 + 0.055, a1 - 0.055, y, y + h, 0.002); for (const y of [1.2, 1.88]) b(a0 + 0.055, a1 - 0.055, y - 0.012, y + 0.012, 0.012);
      const m = Math.round((w - 0.11) / (props.low ? 0.13 : 0.085)); for (let j = 1; j < m; j++) { const x = a0 + 0.055 + (w - 0.11) * j / m; b(x - 0.01, x + 0.01, 0.57, H - 0.07, 0.008); }
    }
    for (const q of P.gb.build(ctx.materials, { name: 'citydoors' })) made.add(q); root.add(made);
  };
  return { instanceMatrix: {}, setMatrixAt(i, m) { const on = m.determinant() !== 0; if (on && !made) make(); if (made) made.visible = on; } };
}

// real bottles along a shelf instead of the printed picture of bright ones: brown, green and clear glass with a paper label
const GLASS = [[0.06, 0.032, 0.016], [0.028, 0.055, 0.034], [0.05, 0.028, 0.02], [0.032, 0.045, 0.075], [0.42, 0.43, 0.4]], LABEL = [[0.74, 0.7, 0.6], [0.7, 0.62, 0.45], [0.42, 0.09, 0.07], [0.78, 0.76, 0.7]];
export function bottles(P, a0, a1, y, d) {
  let k = Math.round(a0 * 7 + y * 31); for (let a = a0 + 0.08; a < a1 - 0.05; a += props.low ? 0.24 : 0.15) {
    k = (k * 73 + 41) % 997; if (k % 9 === 0) continue; const h = 0.19 + (k % 5) * 0.008, c = GLASS[k % 5];
    P.cyl('env_gloss', a, y, y + h, d, 0.038, c, 'cyl6'); P.cyl('env_gloss', a, y + h, y + h + 0.08, d, 0.014, c, 'cyl6'); P.box('env_matte', a - 0.028, a + 0.028, y + 0.05, y + 0.14, d - 0.041, d - 0.036, LABEL[k % 4], 'n');
  }
}
