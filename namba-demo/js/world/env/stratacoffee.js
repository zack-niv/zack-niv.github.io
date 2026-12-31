// =============================================================================
// ?look=canyon: STRATA Coffee, cut into the canyon wall: the canyon's stone and paving run on inside, an oak counter
// under a thick stone slab, a two-group machine with its polished back to the guests, cakes under glass, iced coffees.
// Local frame as in featured.js canyon_coffee: a 0..10 along the front, d 0..7 into the rock, d < 0 the paving. Everything
// the game asks about (counter, clerk, order point, seats, boxes, lamps, queue) is asked there, in the same order as before.
// F = always built (big pieces), P = built when near (small gear and the scanned goods, assets/canyon/stand).
// =============================================================================
import * as THREE from 'three';
import { WHITE } from './kit.js?v=2489d19';
import { rng } from '../../core/rng.js?v=2489d19';
import { props } from '../../render/props.js?v=2489d19';

const OAK = [1, 0.95, 0.87], OAK2 = [0.72, 0.64, 0.55], WALNUT = [0.42, 0.32, 0.25], INK = [0.05, 0.047, 0.045], CREAM = [0.86, 0.82, 0.74], STEEL = [0.78, 0.78, 0.77], BRASS = [0.86, 0.62, 0.32], PORC = [0.93, 0.91, 0.87];
const WARM = [2.6, 2.1, 1.55], G = new Map(), geo = (k, f) => { let g = G.get(k); if (!g) { g = f(); if (g.index) g = g.toNonIndexed(); G.set(k, g); } return g; };
// box with soft edges (nothing real has a sharp one), centred
const soft = (w, h, d, r) => geo(`s${w}|${h}|${d}|${r}`, () => {
  const g = new THREE.BoxGeometry(1, 1, 1, 3, 3, 3), P = g.attributes.position, N = g.attributes.normal, H = [w / 2, h / 2, d / 2], v = [0, 0, 0], c = [0, 0, 0];
  for (let i = 0; i < P.count; i++) {
    for (let k = 0; k < 3; k++) { const q = P.getComponent(i, k), a = Math.abs(q) > 0.4 ? 1 : 1 - r / H[k]; v[k] = Math.sign(q) * a * H[k]; c[k] = Math.sign(q) * (H[k] - r); }
    const n = [v[0] - c[0], v[1] - c[1], v[2] - c[2]], l = Math.hypot(...n) || 1; for (let k = 0; k < 3; k++) { P.setComponent(i, k, c[k] + n[k] / l * r); N.setComponent(i, k, n[k] / l); }
  }
  return g;
});
const lathe = (key, pts, n = 16) => geo('l' + key + n, () => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), n));
const tube = (key, pts, r, n = 10) => geo('t' + key, () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), n, r, 6));
const disc = (r, h, e = 0.006, n = r < 0.1 ? 12 : 24) => lathe(`d${r}|${h}|${e}`, [[0.0001, 0], [r - e, 0], [r, e], [r, h - e], [r - e, h], [0.0001, h]], n);

export function strataCoffee(S, board) {
  const F = S.front, P = S.inner, W = S.W, D = S.D, H = S.ceil, cd = 4.0, cw = 0.6, top = 1.09, r = rng(2525), ch = 'stand_chrome';
  // phones: every kind of goods is a draw call, so what looks alike shares one model and two tiny things stay away
  const alike = props.low ? { bagel: 'melonpan', choco_cake: 'carrot_cake', beans: '', cup_paper: '' } : {}, prop = (k, ...a) => { const q = alike[k] ?? k; if (q) P.prop(q, ...a); };
  const put = (B, m, g, a, y, d, col = WHITE, rl = 0, sc = 1) => B.geo(m, g, a, y, d, rl, sc, col);

  // ---- the room: canyon stone, the canyon's paving, an oak batten ceiling with the dark above it ----
  F.qh('floor_canyon_stand', 0.0, W, -0.04, D - 0.03, 0.017, true);
  F.qd('wall_canyon_bar', 0.0, W, 0, H, D - 0.056, -1); F.qa('wall_canyon_stand', 0, D, 0, H, 0.056, 1); F.qa('wall_canyon_stand', 0, D, 0, H, W - 0.056, -1);
  F.qh('env_matte', 0.02, W - 0.02, 0.02, D - 0.02, H - 0.082, false, INK);
  for (let a = 0.09; a < W - 0.06; a += 0.105) F.box('env_wood', a, a + 0.042, H - 0.135, H - 0.078, 0.05, D - 0.06, a * 9.5 % 3 < 1 ? [0.8, 0.72, 0.62] : OAK2, 'ewbn');
  for (const a of [1.3, 3.7, 6.3, 8.7]) for (const d of [1.1, 2.7, 5.4]) { F.cyl('env_matte', a, H - 0.175, H - 0.08, d, 0.05, INK, 'cylOpen'); F.qh('env_glow', a - 0.036, a + 0.036, d - 0.036, d + 0.036, H - 0.155, false, [4.4, 3.6, 2.7]); }
  // piers and fascia: stone and oak in place of painted board (the name panel stays where it was)
  const pil = S.doorA0, dt = S.doorTop;
  for (const [a0, a1] of [[0, pil + 0.03], [W - pil - 0.03, W]]) if (pil > 0) F.box('wall_canyon', a0, a1, 0, dt, -0.11, 0.17, WHITE);      // a little wider than the painted jambs below
  for (let a = 0.02; a < W - 0.03; a += 0.075) F.box('env_wood', a, a + 0.05, dt - 0.02, S.top, -0.1, -0.066, a * 13.3 % 4 < 1 ? OAK2 : [0.6, 0.52, 0.44], 'newb');
  F.box(ch, 0, W, dt - 0.035, dt - 0.02, -0.11, 0.13, [0.10, 0.085, 0.07], 'nsb');

  // ---- counter: fluted oak between stone ends, a thick honed slab, brass rail, light under the edge ----
  F.box('env_matte', 0, W, 0, 1.03, cd, cd + cw, INK, 'ns');
  for (let a = 0.46, i = 0; a < W - 0.48; a += 0.0545, i++) F.box('env_wood', a, a + 0.036, 0.1, 1.03, cd - 0.032, cd, i * 7 % 5 ? OAK : [0.88, 0.8, 0.7], 'new');
  for (const [a0, a1] of [[0, 0.44], [W - 0.44, W]]) F.box('wall_canyon_stand', a0, a1, 0, 1.03, cd - 0.05, cd + cw, WHITE, 'nsew');
  F.box('parks_coping', 0, W, 1.03, top, cd - 0.11, cd + cw + 0.03, WHITE, 'nstb');
  F.qh('env_glow', 0.5, W - 0.5, cd - 0.075, cd - 0.055, 1.028, false, WARM);
  F.geoT(ch, geo('rail', () => new THREE.CylinderGeometry(0.018, 0.018, W - 1, 10).rotateZ(Math.PI / 2)), W / 2, 0.17, cd - 0.13, 0, 0, 1, BRASS);
  for (let a = 0.8; a < W; a += 1.68) F.box(ch, a, a + 0.012, 0.16, 0.18, cd - 0.13, cd, BRASS, 'ewtb');

  // ---- espresso machine: two groups on the barista's side, enamelled back with the layers of the canyon ----
  { const m = 3.72, d = cd + 0.31, y = top;
    for (const a of [-0.4, 0.4]) for (const e of [-0.19, 0.19]) put(F, ch, disc(0.022, 0.05), m + a, y, d + e, INK);
    put(F, ch, soft(1.0, 0.1, 0.5, 0.018), m, y + 0.1, d, STEEL); put(F, ch, soft(0.9, 0.012, 0.2, 0.004), m, y + 0.155, d + 0.13, [0.35, 0.35, 0.35]);
    put(F, 'env_gloss', soft(0.98, 0.34, 0.26, 0.045), m, y + 0.31, d - 0.11, CREAM); put(F, ch, soft(1.0, 0.045, 0.46, 0.016), m, y + 0.49, d, STEEL); put(F, ch, soft(0.98, 0.1, 0.42, 0.03), m, y + 0.43, d + 0.02, STEEL);
    for (const s of [-1, 1]) { put(F, 'env_wood', soft(0.028, 0.42, 0.52, 0.012), m + s * 0.505, y + 0.29, d, WALNUT); }
    [[0.235, 0.028, [0.62, 0.3, 0.14]], [0.275, 0.018, [0.42, 0.22, 0.13]], [0.305, 0.03, [0.72, 0.5, 0.26]], [0.345, 0.012, [0.3, 0.16, 0.1]]].forEach(([h, t, c]) => put(F, ch, soft(0.94, t, 0.012, 0.004), m, y + h, d - 0.24, c));
    for (const a of [-0.24, 0.24]) {
      put(P, ch, lathe('grp', [[0.0001, 0], [0.034, 0], [0.036, 0.03], [0.045, 0.05], [0.045, 0.09], [0.03, 0.1]]), m + a, y + 0.29, d + 0.17, STEEL); put(P, 'env_matte', soft(0.03, 0.026, 0.17, 0.011), m + a, y + 0.295, d + 0.29, INK);
      put(P, ch, tube('wand', [[0, 0.16, 0], [0.01, 0.1, 0.05], [0.02, 0, 0.07], [0.02, -0.08, 0.08]], 0.005), m + a * 1.85, y + 0.27, d + 0.2, STEEL);
    }
    for (const e of [-0.2, 0.19]) { put(P, ch, geo('cr', () => new THREE.CylinderGeometry(0.005, 0.005, 0.94, 7).rotateZ(Math.PI / 2)), m, y + 0.555, d + e, STEEL); for (const a of [-0.46, 0, 0.46]) P.cyl(ch, m + a, y + 0.51, y + 0.555, d + e, 0.004, STEEL, 'cyl6'); }
    const mug = lathe('mug', [[0.021, 0], [0.036, 0.03], [0.04, 0.058], [0.034, 0.036], [0.0001, 0.03]], 9);
    for (let i = 0; i < 9; i++) for (let j = 0; j < 4; j++) if (r() > 0.12) { put(P, 'env_gloss', mug, m - 0.4 + i * 0.1 + r() * 0.006, y + 0.513, d - 0.145 + j * 0.098, PORC); if (r() < 0.4) put(P, 'env_gloss', mug, m - 0.4 + i * 0.1, y + 0.545, d - 0.145 + j * 0.098, PORC); }
    prop('metal_jug', m - 0.62, y, d + 0.12, 2.2, 0.42); prop('metal_jug', m - 0.7, y, d + 0.02, 0.8, 0.36);
  }
  // ---- two grinders: beans in the glass cone on top ----
  for (const [a, k] of [[4.52, 0], [4.78, 1]]) {
    const d = cd + 0.33, y = top, c = k ? CREAM : INK;
    put(F, 'env_gloss', soft(0.17, 0.3, 0.24, 0.035), a, y + 0.17, d, c); put(F, 'env_gloss', soft(0.18, 0.03, 0.27, 0.012), a, y + 0.015, d + 0.01, INK); put(F, ch, disc(0.062, 0.04), a, y + 0.32, d, STEEL);
    put(P, 'env_gloss', lathe('hopB', [[0.0001, 0], [0.04, 0], [0.078, 0.1], [0.0001, 0.115]]), a, y + 0.36, d, [0.16, 0.085, 0.045]); prop('beans', a, y + 0.455, d, a * 9, 0.78);
    put(P, 'env_glass_case', lathe('hopG', [[0.042, 0], [0.088, 0.13], [0.09, 0.2]]), a, y + 0.36, d); put(P, 'env_gloss', disc(0.093, 0.018), a, y + 0.56, d, INK);
  }
  // ---- where you order: till for the barista, card reader and a little menu for you ----
  put(P, 'env_gloss', soft(0.13, 0.02, 0.13, 0.008), 6.12, top + 0.01, cd + 0.4, INK); P.cyl(ch, 6.12, top, top + 0.15, cd + 0.4, 0.012, STEEL);
  P.geoT('env_gloss', soft(0.3, 0.21, 0.014, 0.006), 6.12, top + 0.22, cd + 0.4, 0, -0.35, 1, INK);
  P.geoT('env_gloss', soft(0.075, 0.028, 0.15, 0.01), 5.86, top + 0.035, cd + 0.12, 0.15, 0.3, 1, INK); P.geoT('env_glow', soft(0.052, 0.002, 0.04, 0.0008), 5.853, top + 0.056, cd + 0.093, 0.15, 0.3, 1, [0.35, 0.6, 0.62]);
  put(P, 'env_wood', soft(0.17, 0.02, 0.045, 0.006), 5.2, top + 0.01, cd + 0.02, OAK); P.tq(board, 5.12, 5.28, top + 0.012, top + 0.092, cd + 0.012, -1);
  // the round's order: iced coffees waiting on a walnut tray
  put(F, 'env_wood', soft(0.44, 0.016, 0.27, 0.007), 2.76, top + 0.01, cd + 0.2, WALNUT);
  [[2.62, 0.14, 'ice_black'], [2.73, 0.25, 'ice_latte'], [2.84, 0.13, 'ice_black'], [2.9, 0.26, 'ice_latte']].forEach(([a, d, k], i) => { prop(k, a, top + 0.018, cd + d, i * 1.9, 1.04); });

  // ---- cakes and bread under glass ----
  { const a0 = 6.5, a1 = 8.1, d0 = cd + 0.03, d1 = cd + 0.52, y = top, h = 0.42;
    put(F, 'env_wood', soft(a1 - a0 + 0.04, 0.045, d1 - d0 + 0.04, 0.01), (a0 + a1) / 2, y + 0.023, (d0 + d1) / 2, OAK);
    F.box('env_glass_case', a0, a1, y + 0.045, y + h, d0, d1, WHITE, 'newt'); put(F, 'env_wood', soft(a1 - a0 + 0.02, 0.022, d1 - d0 + 0.02, 0.006), (a0 + a1) / 2, y + h + 0.011, (d0 + d1) / 2, OAK);
    for (const a of [a0, a1]) for (const d of [d0, d1]) F.box(ch, a - 0.005, a + 0.005, y + 0.045, y + h, d - 0.005, d + 0.005, BRASS, 'nsew');
    F.box('env_glass_case', a0 + 0.01, a1 - 0.01, y + 0.245, y + 0.251, d0 + 0.12, d1, WHITE, 'ntb'); F.qh('env_glow', a0 + 0.04, a1 - 0.04, d0 + 0.03, d0 + 0.045, y + h - 0.001, false, WARM);
    F.qd('env_glow', a0 + 0.02, a1 - 0.02, y + 0.06, y + h - 0.01, d1 - 0.008, -1, [0.92, 0.76, 0.55]);      // the case's back is a lit opal pane: the cakes stand out against it from across the canyon
    const plate = lathe('plate', [[0.134, 0.016], [0.13, 0.016], [0.1, 0.004], [0.0001, 0.004]].reverse(), 20), Y = y + 0.046, Z = y + 0.252;
    for (const [k, a, dd, sc, t] of [['carrot_cake', 6.72, 0.26, 0.95, 0.6], ['choco_cake', 7.08, 0.26, 0.95, 2.1]]) { put(P, 'env_gloss', plate, a, Y, d0 + dd, PORC); prop(k, a, Y + 0.006, d0 + dd, t, sc); }
    for (let i = 0; i < 8; i++) prop('croissant', 7.36 + (i % 4) * 0.115, Y + (i > 3 ? 0.0 : 0), d0 + 0.13 + (i >> 2) * 0.19, 1.57 + (r() - 0.5) * 0.2, 0.86);
    put(P, 'env_wood', soft(0.5, 0.012, 0.4, 0.004), 7.53, Y + 0.0, d0 + 0.24, OAK2);
    for (let i = 0; i < 5; i++) prop('melonpan', 6.64 + i * 0.13, Z, d0 + 0.3, r() * 6, 0.86); for (let i = 0; i < 5; i++) prop('bagel', 7.36 + i * 0.13, Z, d0 + 0.3, r() * 6, 0.84);
    for (const a of [6.72, 7.08, 7.53]) P.box('env_matte', a - 0.032, a + 0.032, Y, Y + 0.042, d0 + 0.028, d0 + 0.031, [0.9, 0.86, 0.78]);
  }
  // ---- hand-poured: three drippers on an oak bridge, kettle, jars ----
  put(F, 'env_wood', soft(1.16, 0.026, 0.2, 0.008), 1.35, top + 0.19, cd + 0.3, OAK); for (const a of [0.8, 1.9]) put(F, 'env_wood', soft(0.026, 0.18, 0.18, 0.008), a, top + 0.09, cd + 0.3, OAK);
  const drip = lathe('drip', [[0.02, 0], [0.05, 0.004], [0.05, 0.01], [0.022, 0.014], [0.026, 0.026], [0.062, 0.088], [0.0595, 0.088], [0.024, 0.028], [0.0001, 0.026]], 14), jugG = lathe('serv', [[0.0001, 0.002], [0.05, 0.002], [0.056, 0.02], [0.052, 0.09], [0.036, 0.115], [0.038, 0.125]], 13);
  for (let k = 0; k < 3; k++) { const a = 0.99 + k * 0.36; put(P, 'env_gloss', drip, a, top + 0.204, cd + 0.3, k === 1 ? [0.66, 0.36, 0.2] : PORC); put(P, 'env_glass_case', jugG, a, top, cd + 0.3); if (k < 2) put(P, 'env_gloss', lathe('cof', [[0.0001, 0], [0.047, 0], [0.052, 0.018], [0.05, 0.05], [0.0001, 0.052]], 16), a, top + 0.004, cd + 0.3, [0.07, 0.03, 0.015]); }
  put(P, ch, lathe('kettle', [[0.0001, 0], [0.066, 0], [0.07, 0.01], [0.06, 0.1], [0.045, 0.12], [0.044, 0.126], [0.012, 0.134], [0.012, 0.15], [0.0001, 0.153]]), 2.2, top, cd + 0.32, [0.3, 0.29, 0.28]);
  put(P, ch, tube('spout', [[0.06, 0.02, 0], [0.1, 0.03, 0], [0.115, 0.08, 0], [0.13, 0.135, 0], [0.16, 0.14, 0]], 0.006), 2.2, top, cd + 0.32, [0.3, 0.29, 0.28], 0.5); put(P, 'env_wood', tube('grip', [[-0.045, 0.12, 0], [-0.1, 0.13, 0], [-0.115, 0.08, 0], [-0.1, 0.03, 0]], 0.009), 2.2, top, cd + 0.32, WALNUT, 0.5);
  // ---- the other end: beans to take home, cups ----
  put(F, 'env_wood', soft(0.86, 0.14, 0.24, 0.01), 8.86, top + 0.07, cd + 0.42, OAK);
  for (let i = 0; i < 6; i++) { const t = [[0.62, 0.46, 0.3], [0.13, 0.12, 0.12], [0.95, 0.9, 0.82]][i % 3]; prop('bean_bag', 8.5 + i * 0.145, top + 0.14, cd + 0.42, Math.PI + (r() - 0.5) * 0.14, 1, t); if (i < 5) prop('bean_bag', 8.56 + i * 0.145, top, cd + 0.19, Math.PI + (r() - 0.5) * 0.16, 0.86, [[0.95, 0.9, 0.82], [0.62, 0.46, 0.3], [0.13, 0.12, 0.12]][i % 3]); }
  prop('potted_plant_04', 9.48, top, cd + 0.3, 1, 1.25);
  for (let i = 0; i < 3; i++) prop('cup_stack', 5.1 - i * 0.0 + (i - 1) * 0.095 + 0.02, top, cd + 0.42, i, 1);

  // ---- behind the counter ----
  { const b = D - 0.62;
    F.box('env_wood', 0.3, W - 0.3, 0.09, 0.9, b, D - 0.06, OAK2, 'new'); F.box('env_matte', 0.32, W - 0.32, 0, 0.09, b + 0.05, D - 0.06, INK, 'n'); F.box('parks_coping', 0.25, W - 0.25, 0.9, 0.945, b - 0.04, D - 0.06, WHITE, 'newt');
    for (let a = 0.9; a < W - 0.4; a += 0.6) F.box('env_matte', a - 0.003, a + 0.003, 0.1, 0.89, b - 0.002, b, INK, 'n');
    F.box(ch, 1.52, 2.68, 0.12, 0.88, b - 0.012, b, STEEL, 'newtb'); for (const a of [2.04, 2.12]) F.box(ch, a, a + 0.015, 0.3, 0.7, b - 0.045, b - 0.03, [0.4, 0.4, 0.4]);      // fridge
    put(P, ch, tube('tap', [[0, 0, 0], [0, 0.2, 0], [0, 0.28, -0.06], [0, 0.24, -0.14]], 0.011), 7.4, 0.945, D - 0.2, STEEL); F.box(ch, 7.12, 7.68, 0.9455, 0.947, b + 0.06, D - 0.26, [0.3, 0.3, 0.3], 't');
    for (const [a0, a1] of [[0.5, 3.3], [6.7, 9.5]]) for (let k = 0; k < 2; k++) {
      const y = 1.42 + k * 0.46; F.box('env_wood', a0, a1, y, y + 0.032, D - 0.33, D - 0.056, OAK, 'newtb'); F.qh('env_glow', a0 + 0.03, a1 - 0.03, D - 0.1, D - 0.085, y - 0.001, false, WARM);
      for (const a of [a0 + 0.25, a1 - 0.25]) F.box(ch, a, a + 0.018, y - 0.022, y, D - 0.31, D - 0.056, [0.2, 0.17, 0.13], 'newb');
      for (let a = a0 + 0.12, i = 0; a < a1 - 0.08; i++) {
        const q = (i + k * 2 + (a0 > 5 ? 3 : 0)) % 7;
        if (q < 3) { for (let n = 0; n < 3 && a < a1 - 0.08; n++, a += 0.145) prop('bean_bag', a, y + 0.032, D - 0.19, Math.PI + (r() - 0.5) * 0.12, 0.98, [[0.62, 0.46, 0.3], [0.13, 0.12, 0.12], [0.95, 0.9, 0.82]][q]); a += 0.04; }
        else if (q < 5) { prop('jar_beans', a, y + 0.032, D - 0.2, r() * 6, 1); a += 0.16; }
        else if (q === 5) { for (let n = 0; n < 2 && a < a1 - 0.06; n++, a += 0.1) prop('cup_stack', a, y + 0.032, D - 0.2, r() * 6, 1); a += 0.05; }
        else { a += 0.06; prop(k ? 'potted_plant_04' : 'metal_jug', a, y + 0.032, D - 0.2, r() * 6, k ? 1 : 0.8); a += 0.22; }
      }
    }
    F.box('env_wood', 3.47, 6.53, 1.79, 3.41, D - 0.1, D - 0.056, WALNUT, 'newtb'); F.tq(board, 3.53, 6.47, 1.85, 3.35, D - 0.103, -1);
    F.geoT(ch, geo('bar', () => new THREE.CylinderGeometry(0.014, 0.014, 2.7, 8).rotateZ(Math.PI / 2)), 5, 3.36, D - 0.3, 0, 0, 1, BRASS); F.qh('env_glow', 3.7, 6.3, D - 0.31, D - 0.29, 3.343, false, WARM);
    for (let i = 0; i < 5; i++) prop('cup_paper', 5.9 + i * 0.1, 0.945, D - 0.25, i, 1); prop('jar_beans', 4.3, 0.945, D - 0.25, 1, 1.15); prop('jar_beans', 4.46, 0.945, D - 0.22, 2, 1.15); prop('potted_plant_04', 9.4, 0.945, D - 0.3, 2, 1.3);
  }
  // ---- lamps over the counter: spun brass domes with an opal bulb ----
  const dome = lathe('dome', [[0.018, 0.17], [0.022, 0.15], [0.09, 0.128], [0.155, 0.075], [0.18, 0.0], [0.176, 0.0], [0.15, 0.072], [0.088, 0.122], [0.0001, 0.14]], 26);
  for (const a of [2.9, 7.1]) { F.box('env_matte', a - 0.003, a + 0.003, 2.2, H - 0.03, 3.647, 3.653, INK, 'nsew'); put(F, ch, dome, a, 2.05, 3.65, BRASS); put(F, 'env_glow', 'sphere', a, 2.095, 3.65, [3, 2.3, 1.55], 0, 0.045); }

  // ---- outside: a slab of oak on stone, a high table, a stone trough (its plants: outdoor/canyonfloor.js) ----
  put(P, 'env_wood', soft(1.82, 0.065, 0.42, 0.016), 2.0, 0.4275, -0.73, OAK); for (const a of [1.36, 2.64]) P.box('parks_coping', a - 0.13, a + 0.13, 0, 0.396, -0.9, -0.56, WHITE, 'nsew');
  put(P, ch, disc(0.22, 0.014), 8.0, 0, -0.7, INK); P.cyl(ch, 8.0, 0.01, 1.0, -0.7, 0.024, INK); put(P, 'env_wood', disc(0.3, 0.034, 0.012, 36), 8.0, 1.0, -0.7, OAK);
  for (const a of [7.35, 8.65]) {      // stools: a turned oak seat on four steel legs with a foot ring
    put(P, 'env_wood', disc(0.17, 0.036, 0.012), a, 0.762, -0.7, OAK); put(P, ch, disc(0.13, 0.008), a, 0.754, -0.7, INK);
    for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) put(P, ch, tube(`leg${u}${v}`, [[u * 0.085, 0.757, v * 0.085], [u * 0.115, 0.38, v * 0.115], [u * 0.142, 0.0, v * 0.142]], 0.011, 4), a, 0, -0.7, INK);
    put(P, ch, geo('ring', () => new THREE.TorusGeometry(0.176, 0.008, 7, 28).rotateX(Math.PI / 2)), a, 0.27, -0.7, INK);
  }
  prop('ice_latte', 7.9, 1.034, -0.78, 1, 1.04); prop('ice_black', 8.12, 1.034, -0.62, 3, 1.04);
  F.box('parks_coping', 9.1, 9.92, 0, 0.5, -0.98, -0.12, WHITE, 'nsew'); F.box('parks_coping', 9.07, 9.95, 0.5, 0.56, -1.01, -0.115, WHITE); F.qh('parks_groundcover', 9.16, 9.86, -0.92, -0.18, 0.565, true);
}
