// =============================================================================
// ?look=props: the hall of the restaurant floor, Namba Parks 6F.
// Dark honed stone up to the shops; dim down the middle, pools of light along the fronts; a coffered timber ceiling whose middle bays are paper lights (washi behind a lattice);
// small spots in front of the shops. Where the escalators come through (two wells) the ceiling stays as arch/ceilings.js makes it.
// =============================================================================
import { BOARDS, WASHI, CEDAR, SIZE } from '../../render/dinemat.js?v=8433fa9';

export const DINE_STYLE = { floor: 'dine_floor', wall: 'dine_wall', ceil: 'dine_ceil', fascia: 'dine_wall', border: null, line: 'dine_line', ceilSys: 'dine', skirt: ['dine_line', 0.1] };
const enc = (l, u, v) => [256 * l + 128 + u / SIZE[l], v / SIZE[l]];
const BEAM = [0.075, 0.049, 0.032], RIB = [0.08, 0.052, 0.034], PAPER = [1.1, 0.8, 0.47];

export function dineCeiling(K, { lv, H, has }) {
  const col = [1, 0.77, 0.52];      // neutral warm: the amber light belongs to Daikichi
  // a beam: three faces, grain along its length
  const beam = (x0, x1, z0, z1, y0, c, l = CEDAR) => {
    const b = K.B(lv, (x0 + x1) / 2, (z0 + z1) / 2), al = z1 - z0 > x1 - x0, q = (p, u) => b.quad('dine_surf', ...p, { col: c, uv: u.map(([s, t]) => l === CEDAR ? enc(l, t, s) : enc(l, s, t)) }), A = al ? z0 : x0, B = al ? z1 : x1, w = al ? x1 - x0 : z1 - z0, h = H - y0;
    b.quad('dine_surf', [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], { col: c, uv: (al ? [[A, 0], [A, w], [B, w], [B, 0]] : [[A, 0], [B, 0], [B, w], [A, w]]).map(([s, t]) => l === CEDAR ? enc(l, t, s) : enc(l, s, t)) });
    const uv = [[A, 0], [B, 0], [B, h], [A, h]];
    if (al) { q([[x0, y0, z0], [x0, y0, z1], [x0, H, z1], [x0, H, z0]], uv); q([[x1, y0, z1], [x1, y0, z0], [x1, H, z0], [x1, H, z1]], uv); }
    else { q([[x1, y0, z0], [x0, y0, z0], [x0, H, z0], [x1, H, z0]], uv); q([[x0, y0, z1], [x1, y0, z1], [x1, H, z1], [x0, H, z1]], uv); }
  };
  const X0 = -6, X1 = 4, P0 = -2.1, P1 = 0.1, y0 = H - 0.11;
  for (const [a, b] of [[290, 318], [332, 388]]) {
    for (const x of [P0 - 0.14, P1]) beam(x, x + 0.14, a, b, y0, BEAM);
    for (let z = a; z < b; z += 4) {
      const z1 = z + 4, B = K.B(lv, -1, z + 2), yp = H - 0.05, r = yp - 0.02;
      B.quad('dine_glow', [P0, yp, z], [P1, yp, z], [P1, yp, z1], [P0, yp, z1], { col: PAPER, uv: [enc(WASHI, 0, z), enc(WASHI, 2.2, z), enc(WASHI, 2.2, z1), enc(WASHI, 0, z1)] });
      for (let i = 1; i < 6; i++) beam(P0, P1, z + i * 4 / 6 - 0.011, z + i * 4 / 6 + 0.011, r, RIB, BOARDS);
      for (const x of [P0 + 0.55, P0 + 1.1, P0 + 1.65]) beam(x - 0.011, x + 0.011, z, z1, r - 0.004, RIB, BOARDS);
      K.light({ level: lv, x: -1, y: H - 0.25, z: z + 2, color: col, intensity: 0.42, range: 7, kind: 'panel' });
    }
  }
  for (let z = 284; z <= 388; z += 4) { const m = Math.min(387.93, Math.max(284.07, z)); for (const [a, b] of (z > 290 && z < 318 || z > 332) ? [[X0, X1]] : [[X0, -4.05], [0.05, X1]]) beam(a, b, m - 0.07, m + 0.07, y0, BEAM); }
  // the ends of the hall: a wash on the end walls, or they go black
  for (const z of [285.2, 386.6]) for (const x of [-4, 2]) if (has(x, z)) K.light({ level: lv, x, y: H - 0.12, z, color: col, intensity: 0.8, range: 6, kind: 'panel' });
  // spots: a black ring and a small warm lens, two in every bay on each side
  for (let z = 285; z < 388; z += 2) for (const [x, k] of [[-5.05, 0], [3.05, 1]]) {
    if (!has(x, z)) continue; const b = K.B(lv, x, z), c = (r, y, mat, o) => b.rectH(mat, x - r, z - r, x + r, z + r, y, false, o);
    c(0.075, H - 0.004, 'rubber_black'); c(0.045, H - 0.007, 'light_dine', { col: [6.5, 4.9, 3.1] });
    if ((z - 285) / 2 % 2 === k) K.light({ level: lv, x, y: H - 0.05, z, color: col, intensity: 1.35, range: 6, kind: 'down' });
  }
}
