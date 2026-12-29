// =============================================================================
// ?look=props: the shops of Namba CITY as one family (2F, 1F, B1).
//
//   front    a calm mall wall, and in it a deep portal in the shop's own material (oak, plaster, steel, tile) with raised letters
//   inside   8 m deep instead of 25, furnished by kind of shop from a few reusable pieces: rails, shelves, tables, counters, cases
//
// Clothes, bags, vases… = props (render/props.js, second set: assets/props/tools/pack_city.py); names = assets/props/tools/signs.*.
// Shops outside KIT, and everything with the look off, keep shopbuild.js.
// =============================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WHITE } from './kit.js?v=95e199a';
import { props, kitShop } from '../../render/props.js?v=95e199a';
import { rng, hash } from '../../core/rng.js?v=95e199a';

const DEPTH = (cat, W) => cat === 'cafe' ? 10 : W <= 5 ? 6 : 8;
export const inKit = (id) => props.city && kitShop(id);
// the shop as built: only the first metres of the 25 m slot; the rest is closed off
export function shorten(world, slot, b) {
  if (!inKit(slot.id) || b.cat === 'closed') return slot;
  const [x0, z0, x1, z1] = slot.rect, W = slot.front === 'e' || slot.front === 'w' ? z1 - z0 : x1 - x0, D = DEPTH(b.cat, W);
  let r, c; const m = D / 2 + 0.5;
  if (slot.front === 'e') { r = [x1 - D, z0, x1, z1]; c = [x0, z0, x1 - D, z1]; b.x = x1 - m; b.z = (z0 + z1) / 2; }
  else if (slot.front === 'w') { r = [x0, z0, x0 + D, z1]; c = [x0 + D, z0, x1, z1]; b.x = x0 + m; b.z = (z0 + z1) / 2; }
  else return slot;
  world.addBox(slot.level, (c[0] + c[2]) / 2, (c[1] + c[3]) / 2, (c[2] - c[0]) / 2 - 0.02, (c[3] - c[1]) / 2 - 0.02, 0);
  b.rect = r; return { ...slot, rect: r };
}

// ---- materials ----
const MALL = [0.8, 0.775, 0.735], INK = [0.05, 0.05, 0.055], STEEL = [0.62, 0.63, 0.64], BLACK = [0.03, 0.03, 0.033], OAK = [1, 0.95, 0.88], WALNUT = [0.4, 0.27, 0.19], BOARD = [0.88, 0.865, 0.83], CREAM = [0.82, 0.78, 0.7];
const WARM = [2.3, 2.0, 1.62], COOL = [2.1, 2.1, 2.05], LIT = [3.0, 2.8, 2.45];
// portal: [material, colour, letters: 1 lit / 0 dark, wall colour inside, floor, ceiling dark?]
const C = {
  ink: ['env_matte', [0.05, 0.052, 0.06], 1, [0.72, 0.7, 0.66], 'oak', 0], walnut: ['floor_shopwood', WALNUT, 1, [0.76, 0.72, 0.65], 'oak', 0], oak: ['floor_shopwood', OAK, 0, [0.82, 0.8, 0.76], 'pale', 0],
  lime: ['env_matte', [0.58, 0.49, 0.38], 1, [0.8, 0.77, 0.71], 'oak', 0], sage: ['env_matte', [0.2, 0.27, 0.22], 1, [0.74, 0.75, 0.69], 'oak', 0], steel: ['env_metal', [0.2, 0.205, 0.215], 1, [0.42, 0.42, 0.42], 'grey', 1],
  navy: ['env_matte', [0.035, 0.055, 0.105], 1, [0.77, 0.76, 0.74], 'oak', 0], white: ['env_gloss', [0.8, 0.8, 0.78], 0, [0.84, 0.84, 0.82], 'pale', 0], brick: ['env_tile', [0.42, 0.17, 0.1], 1, [0.78, 0.72, 0.63], 'grey', 0],
  green: ['env_tile', [0.075, 0.16, 0.125], 1, [0.78, 0.76, 0.69], 'oak', 0], blush: ['env_matte', [0.66, 0.46, 0.41], 1, [0.85, 0.78, 0.74], 'pale', 0], plum: ['env_matte', [0.17, 0.065, 0.085], 1, [0.8, 0.75, 0.72], 'oak', 0],
  butter: ['env_matte', [0.72, 0.6, 0.41], 1, [0.85, 0.8, 0.7], 'pale', 0], mist: ['env_matte', [0.37, 0.44, 0.47], 1, [0.82, 0.82, 0.8], 'pale', 0], rosewood: ['floor_shopwood', [0.5, 0.29, 0.24], 1, [0.82, 0.76, 0.71], 'oak', 0], clay: ['env_matte', [0.46, 0.22, 0.14], 1, [0.83, 0.76, 0.67], 'oak', 0],
  terra: ['env_matte', [0.4, 0.27, 0.2], 1, [0.82, 0.77, 0.7], 'oak', 0], moss: ['env_matte', [0.235, 0.26, 0.21], 1, [0.77, 0.76, 0.7], 'oak', 0], sand: ['env_matte', [0.6, 0.53, 0.44], 1, [0.82, 0.79, 0.73], 'pale', 0],      // Namba Parks: the canyon's own earth colours
  marble: ['wall_marble', WHITE, 0, [0.85, 0.83, 0.79], 'pale', 0], stone: ['wall_stone_warm', WHITE, 0, [0.83, 0.79, 0.72], 'oak', 0], brass: ['env_metal', [0.6, 0.45, 0.25], 0, [0.8, 0.76, 0.69], 'oak', 0],
};
const LOOKS = {
  fashion: ['ink', 'oak', 'lime', 'navy', 'walnut', 'white', 'sage', 'plum'], accessories: ['plum', 'lime', 'green', 'blush', 'navy', 'white'], eyewear: ['white', 'ink'], cafe: ['walnut', 'green', 'oak', 'sage'],
  sweets: ['blush', 'oak', 'brick', 'lime', 'green'], lifestyle: ['oak', 'sage', 'lime'], outdoor: ['steel', 'walnut', 'sage'], electronics: ['steel', 'white', 'ink'], books: ['walnut', 'green'], shoes: ['ink', 'lime'], drugstore: ['white', 'navy'], gacha: ['navy'], cosmetics: ['blush', 'white'],
};
// Namba Parks 2F-5F, around the canyon: plaster in earth colours, oak and stone
const PARKS = { fashion: ['sand', 'ink', 'oak', 'mist', 'walnut', 'terra', 'white', 'moss'], accessories: ['oak', 'rosewood', 'lime', 'ink'], cosmetics: ['blush', 'stone', 'white', 'sand'], lifestyle: ['oak', 'stone', 'moss', 'walnut'], outdoor: ['walnut', 'steel', 'moss', 'terra'], cafe: ['walnut', 'ink', 'oak', 'moss'], sweets: ['stone', 'oak'], books: ['walnut'], shoes: ['stone'] };
// each floor its own mix: 1F stone, marble and brass, the dressy one
const BYFLOOR = {
  '1F': { fashion: ['marble', 'ink', 'stone', 'mist', 'white', 'navy', 'lime', 'sage'], accessories: ['brass', 'marble', 'green', 'rosewood', 'stone', 'plum'], eyewear: ['white', 'marble'], cosmetics: ['blush', 'marble', 'white'], sweets: ['stone', 'butter', 'oak', 'sage'], shoes: ['stone', 'ink', 'marble'], lifestyle: ['oak', 'stone', 'sage'], outdoor: ['walnut', 'sage'] },
  B1: { fashion: ['oak', 'sage', 'brick', 'navy', 'walnut', 'lime', 'green', 'clay'], accessories: ['green', 'oak', 'plum', 'lime'], sweets: ['brick', 'oak', 'green', 'butter'], books: ['walnut', 'green'], drugstore: ['white', 'navy'], shoes: ['walnut', 'lime', 'sage'], lifestyle: ['oak', 'walnut'], electronics: ['steel', 'ink'], outdoor: ['walnut', 'sage', 'steel'] },
};
const FLOOR = { oak: ['floor_shopwood', [0.86, 0.8, 0.73]], pale: ['floor_shopwood', [1, 0.97, 0.92]], grey: ['env_tile', [0.5, 0.49, 0.47]] };
let last = null;
function lookOf(S) {
  if (S.kit) return S.kit;
  const l = (S.slot.id.startsWith('parks') ? PARKS : BYFLOOR[S.slot.level] || LOOKS)[S.b.cat] || LOOKS[S.b.cat] || LOOKS.fashion; let i = hash('kit|' + S.slot.id) % l.length; if (l[i] === last) i = (i + 1) % l.length; last = l[i];      // two neighbours never look alike
  const [mat, col, lit, wall, floor, dark] = C[l[i]]; return (S.kit = { name: l[i], mat, col, lit, wall, floor, dark });
}
export function kitStyle(S) { const k = lookOf(S); S.wall = k.wall; S.dressed = true; }

// ---- soft light for the shops of Namba Parks ----
// Namba CITY's shops stand in calculated light, these floors do not: every wall had one flat tone from floor to ceiling. Once a shop is
// painted, its vertices are shaded by height: the lamps wash the mall wall and the shop walls from above, and it gets darker towards the floor.
const SHADE = ['env_matte', 'env_gloss', 'env_tile', 'env_metal', 'floor_shopwood', 'wall_stone_warm'], lists = (S) => [S.front, S.inner].map(p => p && !p.isNull && p.gb && p.gb.lists).filter(Boolean);
export function kitMark(S) { return lists(S).map(L => [L, new Map([...L].map(([m, l]) => [m, l.p.length]))]); }
export function kitShade(S, mark) {
  if (!mark) return; const f = S.f, H = S.ceil, st = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
  // shelves and counters stand with their backs exactly in the party wall, where the stone of the hall behind it stands too: 12 mm inwards
  for (const [L, at] of mark) for (const [m, l] of L) for (let i = at.get(m) || 0; i < l.p.length; i += 3) {
    const X = l.p[i] - f.ox, Z = l.p[i + 2] - f.oz, a = X * f.c - Z * f.s; if (X * f.s + Z * f.c < 0.2) continue;
    const e = a < 0.012 ? 0.012 - a : a > S.W - 0.012 ? S.W - 0.012 - a : 0; if (e) { l.p[i] += e * f.c; l.p[i + 2] -= e * f.s; }
  }
  if (!S.slot.id.startsWith('parks')) return;
  for (const [L, at] of mark) for (const m of SHADE) {
    const l = L.get(m); if (!l || !l.hasC) continue;
    for (let i = at.get(m) || 0; i < l.p.length; i += 3) {
      const y = l.p[i + 1] - f.oy, d = (l.p[i] - f.ox) * f.s + (l.p[i + 2] - f.oz) * f.c, up = l.n[i + 1], out = d < 0.13;
      let k = out ? 0.72 + 0.28 * st(y / 1.5) + 0.16 * st((y - 2.9) / 1.1) : 0.62 + 0.3 * st(y / 1.3) + 0.14 * st((y - 1.3) / 1.6);      // the corridor side, inside
      if (up > 0.7) k = y < 0.05 ? (out ? 0.9 : 0.94) : 0.8 + 0.2 * st(y / 1.2); else if (up < -0.7) k = y > H - 0.1 ? 1 : 0.7;      // floors and tops, undersides
      for (let c = 0; c < 3; c++) { const v = l.c[i + c]; l.c[i + c] = v > 1 ? v * k : Math.min(1, v * k); }
    }
  }
}

// ---- floor, walls, ceiling ----
export function kitFinish(S) {
  const P = S.front, W = S.W, D = S.D, H = S.ceil - 0.02, k = S.kit, [fm, fc] = FLOOR[k.floor], w2 = k.wall.map(v => v * 0.95);
  P.qh(fm, 0.02, W - 0.02, 0.02, D - 0.02, 0.006, true, fc);
  P.qd('env_matte', 0, W, 0, H, D - 0.015, -1, k.wall); P.qa('env_matte', 0, D, 0, H, 0.015, 1, w2); P.qa('env_matte', 0, D, 0, H, W - 0.015, -1, w2);
  P.box('env_matte', 0, W, 0, 0.09, D - 0.023, D - 0.012, INK, 'n'); P.box('env_matte', 0.012, 0.023, 0, 0.09, 0, D, INK, 'e'); P.box('env_matte', W - 0.023, W - 0.012, 0, 0.09, 0, D, INK, 'w');      // furniture stands 3 cm off the wall: the skirting stays behind it
  P.qh('env_matte', 0.02, W - 0.02, 0.02, D - 0.02, H + 0.014, false, k.dark ? [0.07, 0.07, 0.075] : [0.84, 0.83, 0.8]);
  if (S.b.cat === 'shoes' && W >= 9 && W <= 11) return;      // shoeshop.js hangs its own
  if (['books', 'drugstore', 'gacha'].includes(S.b.cat)) letters(S, P, 'a', W / 2, 2.85, D - 0.02, 0.3, W * 0.55, { lit: 0 });
  // track lights: three black rails, a warm spot every metre
  if (S.b.cat === 'cafe') { for (let d = 1.4; d < D - 0.6; d += 2.2) for (let a = 1.2; a < W - 0.6; a += 2.4) P.qh('env_glow', a - 0.05, a + 0.05, d - 0.05, d + 0.05, H + 0.008, false, WARM); return; }
  const cool = ['drugstore', 'electronics', 'eyewear', 'gacha'].includes(S.b.cat), n = W >= 9 ? 3 : 2;
  for (let i = 0; i < n; i++) {
    const a = W * (i + 0.5) / n;
    if (cool) { P.box('env_matte', a - 0.05, a + 0.05, H - 0.05, H, 0.7, D - 0.7, [0.7, 0.7, 0.7]); P.qh('env_glow', a - 0.04, a + 0.04, 0.72, D - 0.72, H - 0.051, false, COOL); continue; }
    P.box('env_matte', a - 0.016, a + 0.016, H - 0.045, H - 0.015, 0.6, D - 0.6, BLACK, 'ewb');
    for (let d = 1, j = 0; d < D - 0.6; d += 1.35, j++) { const s = i ? i === n - 1 && n > 1 ? 1 : (j % 2 ? 1 : -1) : -1; P.geoT('env_matte', 'cyl6', a + s * 0.02, H - 0.24, d, s > 0 ? Math.PI / 2 : -Math.PI / 2, -0.45, [0.042, 0.17, 0.042], BLACK); P.qh('env_glow', a + s * 0.045 - 0.03, a + s * 0.045 + 0.03, d - 0.03, d + 0.03, H - 0.243, false, WARM); }
  }
}

// ---- raised letters: five thin layers make their sides, one bright face, a soft glow on the wall behind ----
export function letters(S, P, part, ac, yc, d, h, maxW, o = {}) {
  const sg = props.signs, r = sg && sg.r[S.b.en] && sg.r[S.b.en][part]; if (!r) return 0;
  const [x, y, w, hh] = r, ink = hh - 2 * sg.sp; let k = h / ink; if ((w - 2 * sg.sp) * k > maxW) k = maxW / (w - 2 * sg.sp);
  const u0 = x / sg.w, u1 = (x + w) / sg.w, v0 = 1 - (y + hh) / sg.h, v1 = 1 - y / sg.h, uv = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], q = w * k / 2, t = hh * k / 2, lit = o.lit ?? S.kit.lit, dep = o.dep ?? 0.035;
  const quad = (m, dd, col, g = 0) => P.qd(m, ac - q - g, ac + q + g, yc - t - g, yc + t + g, dd, -1, col, uv);
  if (lit && !props.thin(S.slot ? S.slot.id : 'city_1')) quad('shop_halo', d - 0.004, [1.5, 1.28, 0.98]);
  const side = lit ? [0.5, 0.44, 0.35] : [0.012, 0.011, 0.01];
  if (dep) for (let i = 0; i < 5; i++) quad('shop_letters', d - 0.008 - dep * i / 5, side);
  quad('shop_letters', d - 0.008 - dep, o.col || (lit ? LIT : [0.028, 0.026, 0.024])); return q - sg.sp * k;
}

// ---- the front ----
export function kitFront(S, c, glassFront) {
  const P = S.front, W = S.W, k = S.kit, dt = S.doorTop, top = S.top, y1 = Math.min(top - 0.35, dt + 0.68), e = 0.24, pil = Math.max(0.5, S.doorA0), r = rng(hash('front|' + S.slot.id));
  P.box('env_matte', 0, W, dt, top, -0.05, 0.12, MALL, 'ns'); P.qh('env_matte', 0, W, -0.05, 0.12, dt, false, BLACK);
  for (const [a0, a1] of [[0, e], [W - e, W]]) { P.box('env_matte', a0, a1, 0, dt, -0.05, 0.03, MALL); P.box('env_metal', a0, a1, 0, 0.12, -0.056, -0.05, [0.3, 0.3, 0.31], 'nt'); }
  // portal: header and jambs stand 14 cm proud of the mall wall, a black joint all round
  const F = -0.19, ho = 0.03; P.box('env_matte', e - ho, W - e + ho, dt - 0.02, y1 + ho, -0.07, -0.05, BLACK, 'newt'); for (const [a0, a1] of [[e - ho, e + 0.02], [W - e - 0.02, W - e + ho]]) P.box('env_matte', a0, a1, 0, dt, -0.07, -0.05, BLACK, 'new');
  P.box(k.mat, e, W - e, dt - 0.02, y1, F, 0.12, k.col, 'newtb');
  for (const [a0, a1] of [[e, pil], [W - pil, W - e]]) if (a1 - a0 > 0.03) { P.box(k.mat, a0, a1, 0, dt - 0.02, F, 0.42, k.col, 'nsew'); P.box('env_metal', a0 - 0.004, a1 + 0.004, 0, 0.1, F - 0.006, 0.426, [0.16, 0.16, 0.17], 'nsewt'); }
  P.qh('env_glow', pil + 0.1, W - pil - 0.1, F + 0.09, F + 0.12, dt - 0.032, false, WARM);      // light on the threshold
  // name
  const hy = (dt - 0.02 + y1) / 2, wide = W - 2 * e - 0.8, left = !['cafe', 'sweets'].includes(S.b.cat) && r() < 0.35, hA = W < 5 ? 0.22 : 0.32;
  const sg = props.signs.r[S.b.en];
  if (sg) {
    const w0 = Math.min(wide * 0.72, (sg.a[2] - 18) * hA / (sg.a[3] - 18)), ac = left ? W - e - 0.55 - w0 / 2 : W / 2;      // seen from outside, left is high a
    const q = letters(S, P, 'a', ac, hy + 0.06, F, hA, wide * 0.72); letters(S, P, 'b', left ? ac + q - Math.min(q, (sg.b[2] - 18) * 0.08 / (sg.b[3] - 18) / 2) : ac, hy - 0.225, F, 0.08, wide * 0.5, { dep: 0.012 });
  }
  S.light(W / 2, dt + 0.3, -0.4, [1, 0.93, 0.82], 1.3, 5, 'sign');
  // slim projecting sign, for people walking along the wall
  if (W >= 6 && r() < 0.65) {
    const a = r() < 0.5 ? e + 0.16 : W - e - 0.16, yb = dt + 0.33, d0 = F - 0.66, d1 = F - 0.06; P.box('env_metal', a - 0.012, a + 0.012, yb + 0.02, yb + 0.045, d1, F, BLACK); P.box(k.mat === 'floor_shopwood' ? 'env_matte' : k.mat, a - 0.028, a + 0.028, yb - 0.17, yb + 0.17, d0, d1, k.mat === 'floor_shopwood' ? [0.1, 0.07, 0.05] : k.col);
    if (sg) { const [x, y, w, h] = sg.a, s = props.signs, z = Math.min(0.52 / (w - 18), 0.16 / (h - 18)), q = w * z / 2, t = h * z / 2, uv = [[x / s.w, 1 - (y + h) / s.h], [(x + w) / s.w, 1 - (y + h) / s.h], [(x + w) / s.w, 1 - y / s.h], [x / s.w, 1 - y / s.h]], dm = (d0 + d1) / 2, dark = k.lit || k.mat === 'floor_shopwood'; for (const f of [-1, 1]) P.qa('shop_letters', dm - q, dm + q, yb - t, yb + t, a + f * 0.0295, f, dark ? LIT : INK, uv); }
  }
  if (c.front === 'glass') glassFront(S, c); else if (c.front !== 'counter') vitrine(S, r);
}
// a glazed window bay beside the entrance, with something to look at in it (what: vitrineGoods)
const HASWINDOW = ['fashion', 'outdoor', 'accessories', 'shoes', 'eyewear', 'lifestyle', 'cosmetics'];
function vitrine(S, r) {
  const A0 = S.doorA0, A1 = S.doorA1, n = A1 - A0; if (n < 6 || !HASWINDOW.includes(S.b.cat)) return;
  const w = n >= 9 ? 3 : 2, right = r() < 0.5, a0 = right ? A1 - w : A0, a1 = a0 + w, P = S.front, k = S.kit, dt = S.doorTop - 0.02;
  S.doorCells = right ? [A0, a0] : [a1, A1]; for (let i = a0; i < a1; i++) S.occ[i] = 0;
  S.solid(a0, a1, 0.02, 0.95, { force: true }); S.window = [a0, a1];
  P.box('env_matte', a0, a1, 0, 0.16, 0.0, 1.0, k.lit ? [0.62, 0.59, 0.54] : BOARD, 'nsewt'); P.qd('env_glass', a0, a1, 0.16, dt, 0.02, -1, WHITE);
  const in0 = right ? a0 : a1; P.qa('env_glass', 0.02, 1, 0.16, dt, in0, right ? -1 : 1, WHITE);
  for (const a of [a0, a1]) P.box('env_metal', a - 0.018, a + 0.018, 0.16, dt, 0.0, 0.04, BLACK, 'nsew'); P.box('env_metal', in0 - 0.018, in0 + 0.018, 0.16, dt, 0.97, 1.0, BLACK, 'nsew'); P.box('env_metal', a0, a1, dt - 0.04, dt, 0, 0.04, BLACK, 'nsb');
  P.qh('env_glow', a0 + 0.1, a1 - 0.1, 0.1, 0.14, dt - 0.045, false, WARM);
}

// ---- furniture ----
// a wall as a line: u along it, n out from it. side 0: a = 0, 1: a = W, 2: the back
function wallOf(S, P, side) {
  const W = S.W, D = S.D, L = (u, n) => side === 0 ? [n, u] : side === 1 ? [W - n, u] : [u, D - n], f = side === 0 ? 1 : -1;
  return {
    face: side === 0 ? Math.PI / 2 : side === 1 ? -Math.PI / 2 : Math.PI,
    box(m, u0, u1, y0, y1, n0, n1, c) { const [p, q] = L(u0, n0), [s, t] = L(u1, n1); P.box(m, Math.min(p, s), Math.max(p, s), y0, y1, Math.min(q, t), Math.max(q, t), c, side === 0 ? 'nsetb' : side === 1 ? 'nswtb' : 'newtb'); },
    quad(m, u0, u1, y0, y1, n, c, uv) { if (side < 2) P.qa(m, u0, u1, y0, y1, L(0, n)[0], f, c, uv); else P.qd(m, u0, u1, y0, y1, D - n, -1, c, uv); },
    glow(u0, u1, n0, n1, y, c = WARM) { const [p, q] = L(u0, n0), [s, t] = L(u1, n1); P.qh('env_glow', Math.min(p, s), Math.max(p, s), Math.min(q, t), Math.max(q, t), y, false, c); },
    prop(type, u, y, n, yaw = 0, sc = 1, tint = null, tilt = 0) { const [a, d] = L(u, n); return P.prop(type, a, y, d, this.face + yaw, sc, tint, tilt); },
    tex(r, u0, u1, y0, y1, n) { if (side < 2) P.ta(r, u0, u1, y0, y1, L(0, n)[0], f); else P.tq(r, u0, u1, y0, y1, D - n, -1); },
    geo(m, g, u, y, n, sc, c, yaw = 0) { const [a, d] = L(u, n); P.geo(m, g, a, y, d, this.face + yaw, sc, c); },
  };
}
const HT = { g_jacket: 0.757, g_knit: 0.616, g_tee: 0.672, g_suit: 0.705, g_jeans: 0.929, g_skirt: 0.456 };
const pick = (r, l) => l[Math.floor(r() * l.length)];
// clothes on a rail, side on, in runs of one colour
function rail(w, r, u0, u1, y, n, kinds, pal, step = 0.062) {
  w.box('env_metal', u0, u1, y - 0.011, y + 0.011, n - 0.011, n + 0.011, STEEL);
  let u = u0 + 0.07; const end = u1 - 0.07 - r() * (u1 - u0) * 0.2;
  while (u < end) { const t = pick(r, kinds), c = pick(r, pal), m = 3 + Math.floor(r() * 4); for (let i = 0; i < m && u < end; i++, u += step + r() * 0.012) { w.prop(t, u, y - 0.055 - HT[t], n, Math.PI / 2 + (r() - 0.5) * 0.12, 1, c); w.box('env_metal', u - 0.003, u + 0.003, y - 0.07, y + 0.014, n - 0.003, n + 0.003, STEEL); } u += 0.05; }
}
const shelf = (w, u0, u1, y, dep, m = 'floor_shopwood', c = OAK, lit = true) => { w.box(m, u0, u1, y - 0.028, y, 0.03, dep, c); if (lit) w.glow(u0 + 0.03, u1 - 0.03, dep - 0.035, dep - 0.015, y - 0.0285); };
const upright = (w, u, h, dep) => { w.box('env_metal', u - 0.012, u + 0.012, 0, h, dep - 0.03, dep, BLACK); w.box('env_metal', u - 0.012, u + 0.012, 0, h, 0.03, 0.05, BLACK); };
const plant = (P, a, y, d, h = 1) => { P.cyl('env_matte', a, y, y + 0.36 * h, d, 0.15 * h, [0.74, 0.7, 0.63]); P.prop('potted_plant_04', a, y + 0.2 * h, d, a * 7, 2.5 * h); };
function table(P, a0, a1, d0, d1, h, top = ['floor_shopwood', OAK]) {
  P.box(top[0], a0, a1, h - 0.045, h, d0, d1, top[1]); for (const a of [a0 + 0.03, a1 - 0.07]) for (const d of [d0 + 0.03, d1 - 0.07]) P.box('env_metal', a, a + 0.04, 0, h - 0.045, d, d + 0.04, BLACK, 'nsew');
  P.box(top[0], a0 + 0.05, a1 - 0.05, 0.18, 0.205, d0 + 0.05, d1 - 0.05, top[1]);
}
function till(S, P, a0, a1, d0, d1) {      // the counter: portal material, black top, screen, bags
  const k = S.kit; P.box(k.mat, a0, a1, 0.08, 0.94, d0, d1, k.col, 'nsew'); P.box('env_matte', a0 + 0.02, a1 - 0.02, 0, 0.08, d0 + 0.03, d1, BLACK, 'nsew'); P.box('env_gloss', a0 - 0.02, a1 + 0.02, 0.94, 0.975, d0 - 0.03, d1 + 0.02, k.lit ? [0.62, 0.6, 0.56] : INK);
  const t = a0 + 0.45; P.box('env_gloss', t - 0.15, t + 0.15, 1.05, 1.27, d0 + 0.3, d0 + 0.32, INK); P.box('env_metal', t - 0.03, t + 0.03, 0.975, 1.06, d0 + 0.31, d0 + 0.33, INK); P.box('env_gloss', t - 0.15, t + 0.15, 0.975, 1.0, d0 + 0.12, d0 + 0.42, INK);
  P.prop('bag_tote', a1 - 0.35, 0.975, d0 + 0.3, Math.PI, 0.8, [0.72, 0.55, 0.36]); P.geo('env_gloss', 'cyl', a1 - 0.8, 0.975, d0 + 0.2, 0, [0.05, 0.14, 0.05], [0.55, 0.42, 0.3]);
}
// counter against the back, the name glowing above it. The same place in every kit shop: customers and clerks find it
function counter(S, P, o = {}) {
  const W = S.W, D = S.D, w = Math.min(o.w || 2.4, W - 3), a0 = (o.a ?? W / 2) - w / 2, ok = S.solid(a0, a0 + w, D - 1.75, D - 1.15, { pocket: 9 });
  if (ok) { S.service('clerk', [a0 + w / 2, D - 2.35], [a0 + w / 2, D - 0.65]); if (!P.isNull) till(S, P, a0, a0 + w, D - 1.75, D - 1.15); }
  if (S.front.isNull) return;
  const F = S.front, k = S.kit, q = Math.min(W - 2, w + 1.4), am = a0 + w / 2; F.box(k.mat, am - q / 2, am + q / 2, 0, S.ceil - 0.02, D - 0.08, D - 0.014, k.col, 'new'); letters(S, F, 'a', am, 2.2, D - 0.08, 0.2, q - 0.7);
}
const WINDOWS = { fashion: [['mq_coat', 'mq_skirt'], ['mq_jacket', 'mq_casual'], ['mq_skirt', 'mq_jacket'], ['mq_coat', 'mq_casual']], outdoor: [['mq_jacket', 'mq_coat']] };
function vitrineGoods(S, P, r, pal) {
  if (!S.window || P.isNull) return; const [a0, a1] = S.window, m = (a0 + a1) / 2, cat = S.b.cat, y = 0.16;
  if (WINDOWS[cat]) { const [p, q] = pick(r, WINDOWS[cat]); P.prop(p, m - 0.42, y, 0.52, Math.PI + 0.25); P.prop(q, m + 0.4, y, 0.6, Math.PI - 0.2); P.box('env_matte', m + 0.72, m + 0.98, y, y + 0.45, 0.4, 0.66, BOARD, 'nsewt'); P.prop(pick(r, ['bag_hand', 'bag_tote']), m + 0.85, y + 0.45, 0.53, Math.PI + 0.3, 0.8, pick(r, pal)); return; }
  const n = 3; for (let i = 0; i < n; i++) {
    const a = a0 + (i + 0.5) * (a1 - a0) / n, h = [0.55, 0.95, 0.35][i]; P.box('env_matte', a - 0.19, a + 0.19, y, y + h, 0.34, 0.72, i === 1 ? S.kit.col : BOARD, 'nsewt');
    const t = S.goods ? S.goods[i % S.goods.length] : 'bag_hand', one = typeof t === 'string' ? [t, 1] : t; P.prop(one[0], a, y + h, 0.53, Math.PI + 0.25 * (i - 1), one[1], /^bag|^shoe_white|^loafer|^boot/.test(one[0]) ? pick(r, pal) : null);
  }
}

// ---- palettes for cloth (tints of a light grey cloth) ----
const PAL = [
  [[0.9, 0.87, 0.8], [0.62, 0.5, 0.36], [0.2, 0.2, 0.21], [0.42, 0.44, 0.36], [0.78, 0.7, 0.58]], [[0.1, 0.13, 0.22], [0.85, 0.84, 0.8], [0.36, 0.44, 0.56], [0.5, 0.14, 0.12], [0.68, 0.66, 0.6]],
  [[0.82, 0.6, 0.52], [0.92, 0.88, 0.83], [0.56, 0.3, 0.27], [0.62, 0.66, 0.56], [0.88, 0.76, 0.5]], [[0.07, 0.07, 0.075], [0.3, 0.3, 0.31], [0.88, 0.88, 0.86], [0.55, 0.54, 0.52], [0.15, 0.15, 0.17]], [[0.24, 0.32, 0.26], [0.74, 0.46, 0.2], [0.84, 0.8, 0.7], [0.32, 0.23, 0.17], [0.5, 0.56, 0.6]],
];
const DENIM = [[0.16, 0.22, 0.36], [0.3, 0.4, 0.55], [0.08, 0.1, 0.16], [0.07, 0.07, 0.075]], LEATHER = [[0.32, 0.17, 0.09], [0.09, 0.085, 0.085], [0.62, 0.4, 0.22], [0.42, 0.09, 0.1], [0.75, 0.68, 0.57], [0.17, 0.22, 0.3], [0.26, 0.31, 0.24]];

// ---- one bay of a wall ----
const BAY = {
  long(w, r, u0, u1, g) { rail(w, r, u0, u1, 1.86, 0.32, g.long, g.pal); shelf(w, u0, u1, 2.15, 0.38); for (let u = u0 + 0.22; u < u1 - 0.15; u += 0.36) if (r() < 0.8) w.prop(r() < 0.7 ? 'fold3' : 'fold5', u, 2.15, 0.2, 0, 1, pick(r, g.pal)); w.box('floor_shopwood', u0, u1, 0.12, 0.16, 0.03, 0.42, OAK); for (let u = u0 + 0.25; u < u1 - 0.2; u += 0.42) if (r() < 0.7) for (const s of [-0.05, 0.05]) w.prop(pick(r, g.shoes), u + s, 0.16, 0.22, -Math.PI / 2, 1, null); },
  double(w, r, u0, u1, g) { rail(w, r, u0, u1, 2.02, 0.32, g.top, g.pal); rail(w, r, u0, u1, 1.1, 0.32, r() < 0.6 ? g.low : g.top, r() < 0.5 ? DENIM : g.pal, 0.07); w.glow(u0, u1, 0.05, 0.07, 2.3); },
  folded(w, r, u0, u1, g) { for (const y of [0.42, 0.8, 1.18, 1.56, 1.94]) { shelf(w, u0, u1, y, 0.38); const m = Math.max(2, Math.floor((u1 - u0) / 0.32)), c0 = Math.floor(r() * 5); for (let i = 0; i < m; i++) w.prop(r() < 0.75 ? 'fold5' : 'fold3', u0 + (i + 0.5) * (u1 - u0) / m, y, 0.2, 0, 1, (y < 0.6 ? DENIM : g.pal)[(c0 + (i >> 1)) % (y < 0.6 ? 4 : 5)]); } },
  outfit(w, r, u0, u1, g) { const m = (u0 + u1) / 2; for (const s of [-1, 1]) { const u = m + s * (u1 - u0) * 0.24, t = pick(r, g.top.concat(g.long)); w.box('env_metal', u - 0.2, u + 0.2, 1.93, 1.945, 0.1, 0.115, STEEL); w.prop(t, u, 1.9 - HT[t], 0.16, 0, 1, pick(r, g.pal)); w.prop(r() < 0.6 ? 'g_jeans' : 'g_skirt', u, r() < 0 ? 0 : 1.9 - HT[t] - 0.38, 0.13, 0, 1, pick(r, DENIM)); } shelf(w, u0, u1, 0.34, 0.36); w.prop('bag_hand', m, 0.34, 0.2, 0, 1, pick(r, LEATHER)); w.prop('bag_tote', m - 0.42, 0.34, 0.2, 0.2, 0.8, pick(r, LEATHER)); },
  bags(w, r, u0, u1, g) { for (const [y, t, st] of [[0.3, 'bag_tote', 0.46], [0.86, 'bag_hand', 0.42], [1.34, 'bag_small', 0.34], [1.82, 'bag_hand', 0.42]]) { shelf(w, u0, u1, y, 0.36); const m = Math.max(1, Math.floor((u1 - u0) / st)); for (let i = 0; i < m; i++) w.prop(t, u0 + (i + 0.5) * (u1 - u0) / m, y, 0.2, (r() - 0.5) * 0.3, 0.92, pick(r, LEATHER)); } },
  mirror(w, r, u0, u1) { const m = (u0 + u1) / 2; w.box('env_metal', m - 0.42, m + 0.42, 0.15, 2.1, 0.03, 0.06, BLACK); w.quad('env_metal', m - 0.4, m + 0.4, 0.17, 2.08, 0.065, [0.9, 0.92, 0.93]); },
  ceramics(w, r, u0, u1) {
    const V = [['ceramic_vase_01', 0.8], ['ceramic_vase_02', 0.9], ['ceramic_vase_03', 0.72], ['ceramic_vase_04', 0.85], ['antique_ceramic_vase_01', 0.7], ['jug_01', 1], ['pot', 1], ['wooden_bowl_01', 0.9], ['wicker_basket_01', 0.6], ['planter', 0.9]];
    for (const y of [0.36, 0.78, 1.2, 1.62, 2.02]) { shelf(w, u0, u1, y, 0.38); let u = u0 + 0.2; while (u < u1 - 0.12) { const [t, s] = pick(r, V), k = r() < 0.4 ? 2 : 1; for (let i = 0; i < k && u < u1 - 0.12; i++, u += 0.27) w.prop(t, u, y, 0.2 + (r() - 0.5) * 0.06, r() * 6, s, t === 'planter' && r() < 0.6 ? [1.3, 1.25, 1.1] : null); u += 0.05; } }
  },
  hats(w, r, u0, u1, g) { for (const y of [0.4, 0.8, 1.2, 1.6, 2.0]) { shelf(w, u0, u1, y, 0.38); const m = Math.floor((u1 - u0) / 0.36); for (let i = 0; i < m; i++) w.prop('hat', u0 + (i + 0.5) * (u1 - u0) / m, y, 0.2, 0.3, 0.95, pick(r, [[1, 1, 1], [1.5, 1.35, 1.1], [0.5, 0.5, 0.55], [1.1, 0.8, 0.6]])); } },
  socks(w, r, u0, u1) { const H = [[0.85, 0.22, 0.18], [0.95, 0.72, 0.2], [0.2, 0.45, 0.4], [0.15, 0.2, 0.42], [0.9, 0.86, 0.78], [0.86, 0.5, 0.52], [0.3, 0.3, 0.32], [0.5, 0.66, 0.78]]; for (const y of [0.36, 0.64, 0.92, 1.2, 1.48, 1.76, 2.04]) { shelf(w, u0, u1, y, 0.34); const m = Math.floor((u1 - u0) / 0.17), c = Math.floor(r() * 8); for (let i = 0; i < m; i++) w.prop('fold5', u0 + (i + 0.5) * (u1 - u0) / m, y, 0.19, 0, 0.52, H[(c + (i >> 1)) % 8]); } },
  clocks(w, r, u0, u1) { for (const y of [1.0, 1.36, 1.72, 2.08]) for (let u = u0 + 0.22; u < u1 - 0.15; u += 0.4) w.prop('wall_clock', u, y, 0.07, 0, 0.92 - 0.25 * r(), pick(r, [[1, 1, 1], [1.4, 1, 0.8], [0.45, 0.45, 0.5], [1.4, 1.35, 1.2]])); shelf(w, u0, u1, 0.82, 0.38); for (let u = u0 + 0.25; u < u1 - 0.2; u += 0.44) w.prop('mantel_clock', u, 0.82, 0.2, 0, 1); w.box('floor_shopwood', u0, u1, 0.06, 0.7, 0.03, 0.36, OAK); },
  jewels(w, r, u0, u1) { w.box('env_matte', u0, u1, 0.1, 0.86, 0.03, 0.4, BOARD); for (const y of [0.98, 1.42, 1.86]) { w.box('env_matte', u0 + 0.04, u1 - 0.04, y, y + 0.36, 0.031, 0.036, [0.16, 0.05, 0.07]); w.glow(u0 + 0.06, u1 - 0.06, 0.2, 0.22, y + 0.375); shelf(w, u0, u1, y, 0.26, 'env_gloss', BOARD, false); for (let u = u0 + 0.14; u < u1 - 0.1; u += 0.19) bust(w, u, y, 0.14, r); } w.box('env_gloss', u0, u1, 2.24, 2.3, 0.03, 0.28, BOARD); },
  glasses(w, r, u0, u1) { w.box('env_gloss', u0, u1, 0.1, 0.82, 0.03, 0.34, BOARD); w.box('env_matte', u0 + 0.02, u1 - 0.02, 0.86, 2.24, 0.03, 0.04, [0.9, 0.9, 0.88]); for (let y = 0.98; y < 2.2; y += 0.2) { w.box('env_gloss', u0 + 0.02, u1 - 0.02, y - 0.012, y, 0.04, 0.17, WHITE); w.glow(u0 + 0.04, u1 - 0.04, 0.05, 0.065, y + 0.18, COOL); for (let u = u0 + 0.12; u < u1 - 0.08; u += 0.185) w.geo('env_gloss', specs(), u, y + 0.03, 0.115, 1, pick(r, FRAMES)); } },
  tv(w, r, u0, u1, g, S) { const m = (u0 + u1) / 2, q = (u1 - u0) / 2 - 0.05, h = q * 1.125; for (const [y, t] of [[1.15, 1]]) { w.box('env_gloss', m - q, m + q, y, y + h, 0.05, 0.09, BLACK); w.quad('env_glow', m - q + 0.015, m + q - 0.015, y + 0.02, y + h - 0.015, 0.0905, pick(r, [[0.16, 0.34, 0.6], [0.55, 0.3, 0.16], [0.12, 0.4, 0.34], [0.42, 0.18, 0.4]])); void t; } w.box('env_matte', u0, u1, 0.1, 0.62, 0.03, 0.42, [0.1, 0.1, 0.105]); w.box('env_gloss', m - 0.5, m + 0.5, 0.62, 0.72, 0.12, 0.24, BLACK); },
  gear(w, r, u0, u1, g, S) { for (const y of [0.36, 0.8, 1.24, 1.68, 2.1]) { shelf(w, u0, u1, y, 0.38, 'env_gloss', BOARD); let u = u0 + 0.05; while (u < u1 - 0.2) { const k = r(), q = 0.16 + r() * 0.16, h = 0.18 + r() * 0.14; if (k < 0.2 && u < u1 - 0.65) { w.prop('boombox', u + 0.3, y, 0.2, 0, 0.72); u += 0.62; } else if (k < 0.36) { w.box('env_matte', u, u + 0.17, y, y + 0.28, 0.1, 0.3, INK); for (const [yy, rr] of [[0.09, 0.06], [0.2, 0.035]]) w.geo('env_metal', disc(), u + 0.085, y + yy, 0.301, rr, STEEL); u += 0.22; } else { const c = pick(r, [[0.85, 0.85, 0.83], [0.09, 0.1, 0.12], [0.12, 0.3, 0.55], [0.7, 0.2, 0.12]]), m = 1 + Math.floor(r() * 3); for (let i = 0; i < m && u < u1 - q; i++, u += q + 0.012) { w.box('env_matte', u, u + q, y, y + h, 0.08, 0.32, c); w.tex(S.R.prod('gadget', i), u + 0.01, u + q - 0.01, y + 0.02, y + h * 0.7, 0.3205); } } u += 0.04; } } },
};
// bottles and boxes in rows of one product; wallets; umbrellas
Object.assign(BAY, {
  bottles(w, r, u0, u1) {
    for (const y of [0.42, 0.8, 1.14, 1.48, 1.82]) {
      shelf(w, u0, u1, y, 0.3, 'env_gloss', BOARD); let u = u0 + 0.06;
      while (u < u1 - 0.14) { const c = pick(r, TINTS), q = 0.045 + r() * 0.04, h = 0.09 + r() * 0.11, m = 2 + Math.floor(r() * 4), cap = pick(r, [[0.62, 0.47, 0.26], INK, BOARD, STEEL]), jar = r() < 0.25; for (let i = 0; i < m && u < u1 - q - 0.03; i++, u += q + 0.018) for (const n of [0.24, 0.15]) { if (n < 0.2 && r() < 0.4) continue; w.box('env_gloss', u, u + q, y, y + (jar ? 0.06 : h), n - q / 2, n + q / 2, c); w.box('env_metal', u + q * 0.2, u + q * 0.8, y + (jar ? 0.06 : h), y + (jar ? 0.08 : h + 0.03), n - q * 0.3, n + q * 0.3, cap); } u += 0.05; }
    }
  },
  wallets(w, r, u0, u1) { for (const y of [0.4, 0.76, 1.12, 1.48, 1.84]) { shelf(w, u0, u1, y, 0.32); for (let u = u0 + 0.06; u < u1 - 0.18; u += 0.215) { const c = pick(r, LEATHER); w.box('env_matte', u, u + 0.17, y, y + 0.1, 0.18, 0.205, c); w.box('env_metal', u + 0.07, u + 0.1, y + 0.045, y + 0.06, 0.2052, 0.207, [0.7, 0.55, 0.3]); w.box('env_matte', u + 0.01, u + 0.18, y, y + 0.022, 0.215, 0.305, pick(r, LEATHER)); } } },
  umbrellas(w, r, u0, u1) { for (const y of [1.98, 1.0]) { w.box('env_metal', u0, u1, y - 0.01, y + 0.01, 0.25, 0.27, STEEL); const c = [pick(r, BROLLY), pick(r, BROLLY)]; let i = 0; for (let u = u0 + 0.09; u < u1 - 0.05; u += 0.105, i++) { w.geo('env_matte', 'cyl6', u, y - 0.78, 0.26, [0.024, 0.62, 0.024], c[(i >> 2) % 2]); w.box('env_wood', u - 0.009, u + 0.009, y - 0.16, y - 0.0, 0.251, 0.269, [0.45, 0.28, 0.16]); w.box('env_metal', u - 0.004, u + 0.004, y - 0.86, y - 0.78, 0.256, 0.264, STEEL); } } shelf(w, u0, u1, 2.15, 0.36); },
});
const TINTS = [[0.86, 0.72, 0.66], [0.9, 0.88, 0.83], [0.5, 0.6, 0.52], [0.72, 0.52, 0.32], [0.8, 0.84, 0.86], [0.84, 0.58, 0.54], [0.93, 0.9, 0.78], [0.2, 0.24, 0.22]];
const BROLLY = [[0.08, 0.11, 0.2], [0.6, 0.14, 0.12], [0.78, 0.6, 0.24], [0.2, 0.33, 0.28], [0.82, 0.78, 0.7], [0.08, 0.08, 0.09], [0.58, 0.34, 0.42]];
let _brolly; const brolly = () => _brolly || (_brolly = (() => { const g = new THREE.ConeGeometry(0.52, 0.2, 8, 1, true), b = g.clone(); b.index.array.reverse(); b.computeVertexNormals(); return mergeGeometries([g, b].map(x => x.toNonIndexed())); })());
const FRAMES = [[0.03, 0.03, 0.032], [0.16, 0.08, 0.04], [0.62, 0.48, 0.25], [0.35, 0.36, 0.38], [0.4, 0.06, 0.06], [0.08, 0.13, 0.28]];
let _specs, _disc;
const specs = () => _specs || (_specs = mergeGeometries([-1, 1].map(s => new THREE.TorusGeometry(0.024, 0.0036, 3, 8).scale(1.05, 0.86, 1).translate(s * 0.033, 0, 0)).concat([new THREE.BoxGeometry(0.02, 0.005, 0.005).translate(0, 0.006, 0)], [-1, 1].map(s => new THREE.BoxGeometry(0.004, 0.006, 0.12).translate(s * 0.06, 0.006, -0.06))).map(g => g.index ? g.toNonIndexed() : g)));
const disc = () => _disc || (_disc = new THREE.CircleGeometry(1, 12));
function bust(w, u, y, n, r) {      // a small velvet stand with a chain, or a ring box
  if (r() < 0.55) { w.geo('env_matte', 'cyl6', u, y, n, [0.045, 0.16, 0.03], [0.72, 0.68, 0.62]); w.geo('env_metal', new THREE.TorusGeometry(0.032, 0.0035, 4, 10).translate(0, 0.1, 0.03), u, y, n, 1, r() < 0.6 ? [1, 0.75, 0.38] : [0.9, 0.9, 0.92]); }
  else { w.box('env_matte', u - 0.04, u + 0.04, y, y + 0.045, n - 0.04, n + 0.04, [0.1, 0.13, 0.2]); w.geo('env_metal', new THREE.TorusGeometry(0.016, 0.003, 4, 9).translate(0, 0.016, 0), u, y + 0.045, n, 1, [1, 0.78, 0.42]); }
}
// a wall in bays of about 1.25 m
function bays(S, P, side, u0, u1, r, plan, g) {
  const n = Math.max(1, Math.round((u1 - u0) / 1.25)), q = (u1 - u0) / n, w = wallOf(S, P, side); w.box('env_matte', u0, u1, 0, 2.34, 0.02, 0.03, S.kit.name === 'white' ? BOARD : S.kit.wall.map(v => v * 0.86)); w.box('env_metal', u0, u1, 2.34, 2.365, 0.02, 0.4, BLACK); w.glow(u0 + 0.04, u1 - 0.04, 0.35, 0.375, 2.339);
  for (let i = 0; i <= n; i++) upright(w, Math.min(u1 - 0.012, Math.max(u0 + 0.012, u0 + i * q)), 2.35, 0.4);
  for (let i = 0; i < n; i++) BAY[plan[(i + side) % plan.length]](w, r, u0 + i * q + 0.02, u0 + (i + 1) * q - 0.02, g, S);
}

// a glass case to look down into
function caseBox(S, P, a0, a1, d0, d1, r, fill) {
  P.box(S.kit.mat, a0, a1, 0.08, 0.74, d0, d1, S.kit.col, 'nsew'); P.box('env_matte', a0 + 0.02, a1 - 0.02, 0, 0.08, d0 + 0.03, d1 - 0.03, BLACK, 'nsew'); P.box('env_matte', a0 + 0.01, a1 - 0.01, 0.74, 0.76, d0 + 0.01, d1 - 0.01, [0.18, 0.06, 0.08], 't');
  P.box('env_glass_case', a0, a1, 0.76, 1.02, d0, d1, WHITE, 'nsewt'); for (const a of [a0, a1 - 0.012]) for (const d of [d0, d1 - 0.012]) P.box('env_metal', a, a + 0.012, 0.74, 1.02, d, d + 0.012, STEEL, 'nsew');
  P.qh('env_glow', a0 + 0.03, a1 - 0.03, d0 + 0.02, d0 + 0.035, 1.017, false, WARM); const w = { geo: (m, g, u, y, n, sc, c) => P.geo(m, g, a0 + u, y, d0 + n, Math.PI, sc, c), box: (m, u0, u1, y0, y1, n0, n1, c) => P.box(m, a0 + u0, a0 + u1, y0, y1, d0 + n0, d0 + n1, c, 'nsewt') };
  for (let u = 0.12; u < a1 - a0 - 0.08; u += 0.17) for (const n of [0.17, 0.4]) if (n < d1 - d0 - 0.08) fill(w, u, 0.76, n, r, a0 + u, d0 + n);
}

const GLAZE = [[1.5, 0.75, 0.85], [0.42, 0.26, 0.2], [1.55, 1.5, 1.45], [0.85, 1.05, 0.5], [1.35, 1.1, 0.62], [1.05, 0.72, 0.4], [0.62, 0.75, 0.36], [1.1, 0.8, 0.45], [0.7, 0.48, 0.36]];      // sugar, chocolate, matcha… over the plain scans

// closed for renovation: a calm white hoarding with the mall's name
export function kitClosed(S) {
  const P = S.front, W = S.W, dt = S.doorTop, H = Math.min(S.top, S.outCeil), d = 0.08; P.qd('env_matte', 0, W, 0.1, H, d, -1, [0.82, 0.8, 0.76]); P.box('env_matte', 0, W, 0, 0.1, d - 0.02, d, [0.3, 0.29, 0.28], 'nt'); for (const a of [0.008, W - 0.008]) P.qa('env_matte', 0, d, 0, H, a, a < 1 ? 1 : -1, MALL);
  const n = Math.round(W / 1.2); for (let i = 1; i < n; i++) P.box('env_matte', W * i / n - 0.004, W * i / n + 0.004, 0.1, H, d - 0.002, d, [0.35, 0.34, 0.32], 'n');
  const Q = { b: { en: S.slot.id.startsWith('parks') ? 'Namba Parks' : 'Namba CITY' }, kit: { lit: 0 } }; letters(Q, P, 'a', W / 2, 2.05, d, 0.42, W * 0.6, { dep: 0.02, col: [0.16, 0.2, 0.26] }); const lr = S.R.label('ただいま改装中  Opening soon', '#d1ccc2', '#3c4a5a', 512, 48); P.tq(lr, W / 2 - 1.1, W / 2 + 1.1, 1.42, 1.42 + 2.2 * 48 / 512, d - 0.004, -1); void dt;
}

// ---- the shops ----
export const KIT = {
  fashion(S, P) {
    const W = S.W, D = S.D, r = rng(hash('fit|' + S.slot.id)), out = S.b.cat === 'outdoor', pal = out ? PAL[4] : pick(r, PAL), sm = W < 8;
    const g = out ? { pal, top: ['g_jacket', 'g_tee'], long: ['g_jacket'], low: ['g_jeans'], shoes: ['boot', 'shoe_street', 'rubber_boot'] } : pick(r, [{ pal, top: ['g_knit', 'g_tee'], long: ['g_jacket', 'g_suit'], low: ['g_jeans', 'g_skirt'], shoes: ['loafer', 'boot'] }, { pal, top: ['g_tee', 'g_jacket'], long: ['g_jacket'], low: ['g_jeans'], shoes: ['shoe_white', 'canvas'] }, { pal, top: ['g_knit', 'g_suit'], long: ['g_suit'], low: ['g_skirt', 'g_jeans'], shoes: ['pump', 'loafer'] }]);
    const s = [0, 1].map(i => S.solid(i ? W - 0.42 : 0, i ? W : 0.42, 1.1, D - 0.5, { pocket: 6 })), m = W / 2;
    const tb = S.solid(m - 0.9, m + 0.9, 1.5, 2.6), rk = sm ? [] : [0, 1].map(i => S.solid(i ? W - 2.7 : 1.7, i ? W - 1.7 : 2.7, 3.4, 5.2)); counter(S, P); 
    for (const [a, d, fa, fd] of [[1.05, 2.6, -1, 0], [W - 1.05, 3.6, 1, 0], [1.05, 5.1, -1, 0], [m, 1.0, 0, 1], [W - 1.05, 5.6, 1, 0]]) S.spot('browse', a, d, fa, fd);
    if (P.isNull) return; vitrineGoods(S, P, r, LEATHER);
    s.forEach((ok, i) => { if (ok) bays(S, P, i, S.window && (S.window[0] > m) === !!i ? 1.15 : 0.5, D - 0.45, r, i ? ['double', 'folded', 'long', 'outfit'] : ['long', 'double', 'outfit', 'folded', 'double'], g); });
    if (tb) {
      table(P, m - 0.9, m + 0.9, 1.5, 2.6, 0.76); for (let i = 0; i < 5; i++) for (const d of [1.72, 2.12]) if (r() < 0.86) P.prop(r() < 0.6 ? 'fold5' : 'fold3', m - 0.7 + i * 0.34, 0.76, d, Math.PI, 0.95, pal[(i + (d > 2 ? 2 : 0)) % 5]);
      P.prop('bag_hand', m + 0.6, 0.76, 2.42, Math.PI + 0.3, 0.9, pick(r, LEATHER)); P.prop(out ? 'hat' : 'bag_small', m - 0.5, 0.76, 2.42, Math.PI - 0.2, 1, out ? null : pick(r, LEATHER)); P.prop('potted_plant_04', m + 0.05, 0.76, 2.4, 1, 1.5); for (let i = 0; i < 3; i++) P.prop('fold5', m - 0.55 + i * 0.5, 0.205, 2.05, Math.PI, 1, pick(r, pal));
    }
    rk.forEach((ok, i) => {
      if (!ok) return; const a = i ? W - 2.2 : 2.2; for (const d of [3.4, 5.2]) { P.box('env_metal', a - 0.012, a + 0.012, 0, 1.42, d - 0.012, d + 0.012, BLACK); P.box('env_metal', a - 0.3, a + 0.3, 0, 0.025, d - 0.02, d + 0.02, BLACK); }
      const w = { box: (mm, u0, u1, y0, y1, n0, n1, c) => P.box(mm, a + n0, a + n1, y0, y1, u0, u1, c), prop: (t, u, y, n, yaw, sc, c) => P.prop(t, a + n, y, u, yaw + (i ? -1 : 1) * Math.PI / 2, sc, c) }; rail(w, r, 3.42, 5.18, 1.4, 0, i ? g.top : g.long.concat(g.top), pal);
    });
    if (tb && !sm) for (const [t, a, y] of [[pick(r, ['mq_coat', 'mq_casual']), m - 1.45, 0], [pick(r, ['mq_skirt', 'mq_jacket']), m + 1.45, 0]]) { if (S.window && Math.abs(a - (S.window[0] + S.window[1]) / 2) < 1.6) continue; P.cyl('env_matte', a, 0, 0.08, 1.9, 0.3, BOARD); P.prop(t, a, 0.08, 1.9, Math.PI + (a > m ? -0.3 : 0.3)); void y; }
    if (!sm) for (const a of [0.95, W - 0.95]) { P.box('env_metal', a - 0.5, a + 0.5, 2.18, 2.2, D - 0.9, D - 0.88, BLACK); for (let i = 0; i < 9; i++) P.geo('env_matte', 'cyl6', a - 0.45 + i * 0.112, 0.05, D - 0.89 + (i % 2) * 0.03, 0, [0.062, 2.12, 0.035], S.kit.lit ? S.kit.col.map(v => v * 1.3 + 0.03) : [0.55, 0.47, 0.38]); }      // fitting rooms
    plant(P, m + (sm ? 1 : 2.1), 0, D - 0.55, 1.25);
  },
  accessory(S, P) {
    const W = S.W, D = S.D, r = rng(hash('fit|' + S.slot.id)), m = W / 2, n = S.b.en, eye = S.b.cat === 'eyewear', kind = eye ? 'glasses' : /Sock/.test(n) ? 'socks' : /Tokei/.test(n) ? 'clocks' : /Moon|Hoshi|Pearl|Bijou|Kirari|Kanzashi/.test(n) ? 'jewels' : /Hat/.test(n) ? 'hats' : /Umbrella/.test(n) ? 'umbrellas' : /Wallet/.test(n) ? 'wallets' : /Ribbon/.test(n) ? 'socks' : 'bags';
    S.goods = { glasses: ['bag_small'], socks: ['shoe_white', 'canvas', 'loafer'], clocks: ['mantel_clock'], jewels: ['bag_small', 'bag_hand'], hats: ['hat'], umbrellas: ['bag_small', 'hat'], wallets: ['bag_small', 'bag_hand'], bags: ['bag_hand', 'bag_tote', 'bag_small'] }[kind];
    const s = [0, 1].map(i => S.solid(i ? W - 0.42 : 0, i ? W : 0.42, 1.1, D - 0.5, { pocket: 6 })), w = Math.min(2.2, W - 3.2), T = w >= 1 ? [[1.5, 2.1], [2.9, 3.5]].map(([a, b]) => S.solid(m - w / 2, m + w / 2, a, b)) : []; counter(S, P);
    for (const [a, d, fa, fd] of [[1.05, 2.6, -1, 0], [W - 1.05, 3.6, 1, 0], [m, 1.0, 0, 1], [m, 2.5, 0, 1], [1.05, 5.1, -1, 0]]) S.spot('browse', a, d, fa, fd);
    if (P.isNull) return; vitrineGoods(S, P, r, LEATHER);
    const g = { pal: PAL[2] }; s.forEach((ok, i) => { if (ok) bays(S, P, i, S.window && (S.window[0] > m) === !!i ? 1.15 : 0.5, D - 0.45, r, eye ? ['glasses', 'glasses', 'mirror'] : [kind, kind, kind === 'jewels' ? 'mirror' : kind], g); });
    T.forEach((ok, i) => {
      if (!ok) return; const d0 = i ? 2.9 : 1.5, d1 = d0 + 0.6;
      if (['socks', 'bags', 'hats', 'umbrellas', 'wallets'].includes(kind)) { table(P, m - w / 2, m + w / 2, d0, d1, 0.8); for (let u = 0.2; u < w - 0.1; u += kind === 'socks' ? 0.19 : 0.4) { if (kind === 'socks') for (const q of [0.17, 0.42]) P.prop('fold5', m - w / 2 + u, 0.8, d0 + q, Math.PI, 0.52, pick(r, PAL[2].concat(PAL[1]))); else P.prop(kind === 'hats' ? 'hat' : pick(r, ['bag_hand', 'bag_small']), m - w / 2 + u, 0.8, d0 + 0.3, Math.PI, 0.95, kind === 'hats' ? null : pick(r, LEATHER)); } }
      else caseBox(S, P, m - w / 2, m + w / 2, d0, d1, r, (c, u, y, nn, rr, a, d) => { if (kind === 'clocks') P.prop('watch', a, y + 0.01, d, Math.PI / 2, 0.9, pick(rr, [[1, 1, 1], [2.2, 1.8, 1.1], [1.8, 1.8, 1.9]])); else if (eye) c.geo('env_gloss', specs(), u, y + 0.03, nn, 1, pick(rr, FRAMES)); else bust(c, u, y, nn, rr); });
    });
    if (kind === 'umbrellas') for (let i = 0; i < 7; i++) { const a = 1.7 + (W - 3.4) * (i % 4) / 3 + (i > 3 ? 0.9 : 0), d = i > 3 ? 4.1 : 2.2 + (i % 2) * 0.5; P.box('env_metal', a - 0.003, a + 0.003, 2.7, S.ceil, d - 0.003, d + 0.003, BLACK, 'nsew'); P.geo('env_matte', brolly(), a, 2.72, d, i, 1, BROLLY[i]); }      // a few open ones under the ceiling
    plant(P, W - 0.7, 0, D - 0.7, 1.2);
  },
  cosmetics(S, P) {      // shelves of light behind rows of bottles, a tall table to try them at, a mirror
    const W = S.W, D = S.D, r = rng(hash('fit|' + S.slot.id)), m = W / 2, k = S.kit; S.goods = [['ceramic_vase_01', 0.9], ['bag_small', 0.9], ['ceramic_vase_04', 0.9]];
    const s = [0, 1].map(i => S.solid(i ? W - 0.42 : 0, i ? W : 0.42, 1.1, D - 0.5, { pocket: 6 })), w = Math.min(2, W - 3.4), T = [[1.6, 2.3], [3.4, 4.1]].map(([a, b]) => S.solid(m - w / 2, m + w / 2, a, b)); counter(S, P);
    for (const [a, d, fa, fd] of [[1.05, 2.6, -1, 0], [W - 1.05, 3.6, 1, 0], [m, 1.0, 0, 1], [m, 2.85, 0, 1], [1.05, 5.1, -1, 0]]) S.spot('browse', a, d, fa, fd);
    if (P.isNull) return; vitrineGoods(S, P, r, LEATHER); s.forEach((ok, i) => { if (ok) bays(S, P, i, S.window && (S.window[0] > m) === !!i ? 1.15 : 0.5, D - 0.45, r, ['bottles', 'bottles', 'mirror', 'bottles'], {}); });
    T.forEach((ok, i) => {
      if (!ok) return; const d0 = i ? 3.4 : 1.6; P.box('env_gloss', m - w / 2, m + w / 2, 0.88, 0.94, d0, d0 + 0.7, BOARD); P.box(k.mat, m - w / 2 + 0.12, m + w / 2 - 0.12, 0, 0.88, d0 + 0.12, d0 + 0.58, k.col, 'nsew');
      for (const f of [-1, 1]) { const x = m + f * w * 0.3; P.box('env_metal', x - 0.13, x + 0.13, 1.0, 1.34, d0 + 0.34, d0 + 0.36, [0.6, 0.45, 0.25]); P.qd('env_metal', x - 0.12, x + 0.12, 1.01, 1.33, d0 + 0.338, -1, [0.9, 0.92, 0.93]); P.box('env_metal', x - 0.01, x + 0.01, 0.94, 1.0, d0 + 0.34, d0 + 0.36, BLACK); }
      for (let a = m - w / 2 + 0.12; a < m + w / 2 - 0.1; a += 0.09) if (r() < 0.8) { const c = pick(r, TINTS), h = 0.07 + r() * 0.1; P.box('env_gloss', a, a + 0.055, 0.94, 0.94 + h, d0 + 0.1, d0 + 0.155, c); P.box('env_metal', a + 0.012, a + 0.043, 0.94 + h, 0.965 + h, d0 + 0.112, d0 + 0.143, [0.62, 0.47, 0.26]); }
      P.prop('potted_plant_04', m, 0.94, d0 + 0.45, i, 1.4);
    });
    for (const a of [m - 0.55, m + 0.55]) { P.box('env_metal', a - 0.004, a + 0.004, 2.25, S.ceil, 1.946, 1.954, BLACK, 'nsew'); P.geo('env_glow', 'sphere', a, 2.16, 1.95, 0, 0.11, [2.4, 2.1, 1.7]); }
    plant(P, W - 0.7, 0, D - 0.7, 1.3);
  },
  zakka(S, P) {
    const W = S.W, D = S.D, r = rng(hash('fit|' + S.slot.id)), m = W / 2; S.goods = [['antique_ceramic_vase_01', 1], ['tea_set_01', 0.4], ['jug_01', 1.2]];
    const s = [0, 1].map(i => S.solid(i ? W - 0.42 : 0, i ? W : 0.42, 1.1, D - 0.5, { pocket: 6 })), T = [S.solid(m - 1.1, m + 1.1, 1.5, 2.6), S.solid(1.9, 3.1, 3.5, 5.0), S.solid(W - 3.1, W - 1.9, 3.5, 5.0)]; counter(S, P);
    for (const [a, d, fa, fd] of [[1.05, 2.6, -1, 0], [W - 1.05, 3.6, 1, 0], [m, 1.0, 0, 1], [1.05, 5.1, -1, 0]]) S.spot('browse', a, d, fa, fd);
    if (P.isNull) return; vitrineGoods(S, P, r, LEATHER); const cloth = /Tenugui|Washi/.test(S.b.en), g = { pal: PAL[1] }; s.forEach((ok, i) => { if (ok) bays(S, P, i, S.window && (S.window[0] > m) === !!i ? 1.15 : 0.5, D - 0.45, r, cloth ? ['socks', 'folded', 'ceramics'] : ['ceramics', 'ceramics', 'folded'], g); });
    if (T[0]) { table(P, m - 1.1, m + 1.1, 1.5, 2.6, 0.74); P.prop('tea_set_01', m - 0.45, 0.74, 1.85, Math.PI, 1); P.prop('wooden_bowl_01', m + 0.6, 0.74, 1.85, 1, 1.1); P.prop('lemon', m + 0.58, 0.79, 1.84, 1, 1); P.prop('lemon', m + 0.65, 0.79, 1.88, 3, 1); P.prop('jug_01', m + 0.2, 0.74, 2.25, 2.6, 1); P.prop('antique_ceramic_vase_01', m - 0.2, 0.74, 2.3, 0, 0.85); P.prop('potted_plant_04', m - 0.75, 0.74, 2.3, 2, 1.8); P.prop('fold5', m + 0.85, 0.74, 2.3, Math.PI, 0.8, [0.36, 0.44, 0.56]); P.prop('wicker_basket_01', m - 0.6, 0.205, 2.05, 0, 0.9); P.prop('wicker_basket_01', m + 0.5, 0.205, 2.05, 1, 0.9); }
    for (const [ok, a] of [[T[1], 2.5], [T[2], W - 2.5]]) if (ok) { table(P, a - 0.6, a + 0.6, 3.5, 5, 0.62); if (a < m) { P.prop('throw_pillows_01', a, 0.62, 3.9, Math.PI, 0.95); P.prop('throw_pillows_01', a + 0.05, 0.62, 4.55, Math.PI + 0.2, 0.9, [0.6, 0.75, 0.9]); } else for (let i = 0; i < 10; i++) P.prop(pick(r, ['ceramic_vase_01', 'ceramic_vase_02', 'pot', 'planter', 'wooden_bowl_01', 'ceramic_vase_04']), a - 0.4 + (i % 3) * 0.38, 0.62, 3.7 + Math.floor(i / 3) * 0.36, r() * 6, 0.8); }
    for (const [a, h] of [[m - 1.6, 1.5], [m + 1.55, 1.2]]) plant(P, a, 0, D - 0.6, h);
    for (const a of [m - 0.7, m, m + 0.7]) { P.box('env_metal', a - 0.004, a + 0.004, 2.2, S.ceil, 2.046, 2.054, BLACK, 'nsew'); P.geo('env_glow', 'sphere', a, 2.12, 2.05, 0, 0.1, [2.6, 2.1, 1.5]); }
  },
  electronics(S, P) {
    const W = S.W, D = S.D, r = rng(hash('fit|' + S.slot.id)), m = W / 2; const s = [0, 1].map(i => S.solid(i ? W - 0.42 : 0, i ? W : 0.42, 1.1, D - 0.5, { pocket: 6 })), T = [S.solid(1.7, 3.2, 1.4, 3.6), S.solid(W - 3.2, W - 1.7, 1.4, 3.6)]; counter(S, P);
    for (const [a, d, fa, fd] of [[1.05, 2.6, -1, 0], [W - 1.05, 3.6, 1, 0], [m, 2.4, 1, 0], [1.05, 5.1, -1, 0]]) S.spot('browse', a, d, fa, fd);
    if (P.isNull) return; s.forEach((ok, i) => { if (ok) bays(S, P, i, 0.5, D - 0.45, r, i ? ['gear', 'tv', 'gear'] : ['tv', 'tv', 'gear'], {}); });
    const SC = [[0.3, 0.65, 1.2], [1.1, 0.6, 0.35], [0.35, 0.95, 0.75], [0.9, 0.9, 0.95]];
    for (const [ok, a0] of [[T[0], 1.7], [T[1], W - 3.2]]) if (ok) {
      P.box('floor_shopwood', a0, a0 + 1.5, 0.84, 0.9, 1.4, 3.6, OAK); P.box('env_gloss', a0 + 0.35, a0 + 1.15, 0, 0.84, 1.7, 3.3, BOARD, 'nsew');
      for (let i = 0; i < 4; i++) for (const f of [0, 1]) { const d = 1.68 + i * 0.55, a = a0 + (f ? 1.15 : 0.35), o = f ? 1 : -1, c = pick(r, SC); if (i % 2) { P.box('env_metal', a - 0.12, a + 0.12, 0.9, 0.912, d - 0.17, d + 0.17, STEEL); P.box('env_metal', a - o * 0.13 - 0.006, a - o * 0.13 + 0.006, 0.912, 1.13, d - 0.17, d + 0.17, [0.1, 0.1, 0.1]); P.qa('env_glow', d - 0.16, d + 0.16, 0.925, 1.12, a - o * 0.13 + o * 0.0065, o, c); } else if (r() < 0.3) P.prop('gamepad', a, 0.9, d, o * 1.5, 0.5); else for (const e of [-0.12, 0.12]) { P.box('env_gloss', a - 0.04, a + 0.04, 0.9, 0.96, d + e - 0.03, d + e + 0.03, BOARD); P.rbox('env_gloss', a, 1.0, d + e, 0.012, 0.15, 0.075, 0, BLACK); P.qa('env_glow', d + e - 0.033, d + e + 0.033, 0.932, 1.068, a + o * 0.0068, o, c); } }
    }
  },
  sweets(S, P) {
    const W = S.W, D = S.D, r = rng(hash('fit|' + S.slot.id)), n = S.b.en, a0 = 0.6, a1 = Math.max(2, W - 2.1), k = S.kit;
    S.setDoor(Math.ceil(a1 - 0.29), S.doorA1); const ok = S.solid(a0, a1, 0.4, 1.15, { pocket: 99 }), bk = S.solid(0.3, W - 0.3, D - 0.6, D, { pocket: 99 });
    S.service('clerk', [a0 + 1, -0.55], [a0 + 1, 1.9]); if (a1 - a0 > 4) { S.spot('counter', a1 - 1, -0.5, 0, 1); S.spot('staff', a1 - 1, 1.9, 0, -1); }
    for (let i = 0; i < 3; i++) S.spot('queue', a0 + 1 + i * 0.7, -1.2, 0, 1);
    if (!S.front.isNull) { const F = S.front; F.box(k.mat, 0.4, W - 0.4, 0, S.ceil - 0.02, D - 0.08, D - 0.014, k.col, 'new'); letters(S, F, 'a', W / 2, 2.7, D - 0.08, 0.26, W * 0.5); }
    if (P.isNull) return;
    if (ok) {
      P.box(k.mat, a0, a1, 0.1, 0.72, 0.4, 1.15, k.col, 'nsew'); P.box('env_matte', a0 + 0.03, a1 - 0.03, 0, 0.1, 0.45, 1.1, BLACK, 'nsew'); P.box('env_gloss', a0 - 0.01, a1 + 0.01, 0.72, 0.75, 0.39, 1.16, BOARD, 'nsewt'); P.box('env_glass_case', a0 + 0.01, a1 - 0.01, 0.75, 1.3, 0.41, 0.95, WHITE, 'newt'); P.box('env_gloss', a0 - 0.01, a1 + 0.01, 1.3, 1.325, 0.7, 1.16, BOARD);
      P.box('env_glass_case', a0 + 0.02, a1 - 0.02, 1.02, 1.028, 0.5, 0.92, WHITE, 'nt'); for (const y of [1.298, 1.016]) P.qh('env_glow', a0 + 0.04, a1 - 0.04, 0.44, 0.455, y, false, WARM);
      const M = /Donut/.test(n) ? ['bagel#0', 'bagel#1', 'bagel#2', 'bagel', 'bagel#3'] : /Cheesecake/.test(n) ? ['melonpan#4', 'strawberry_chocolate_cake', 'melonpan#4'] : /Baumkuchen/.test(n) ? ['bagel#5', 'bagel#5', 'milkroll'] : /Warabi/.test(n) ? ['milkroll#6', 'milkroll#7', 'milkroll#8'] : /Taiyaki/.test(n) ? ['currypan#5', 'currypan', 'currypan#1'] : /Parfait/.test(n) ? ['ice_strawberry', 'ice_mango', 'ice_matcha', 'strawberry_chocolate_cake'] : /Mont Blanc/.test(n) ? ['melonpan#5', 'melonpan#8', 'applepie', 'melonpan#1'] : /Matcha/.test(n) ? ['ice_matcha', 'melonpan', 'ice_matcha', 'milkroll'] : /Gelato/.test(n) ? ['ice_strawberry', 'ice_mango', 'ice_blue', 'ice_matcha'] : /Senbei/.test(n) ? ['oatroll', 'poppyroll', 'bagel'] : /Castella/.test(n) ? ['shokupan', 'milkroll', 'shokupan'] : /Sando/.test(n) ? ['shokupan', 'strawberry_chocolate_cake', 'lemon'] : /Choux/.test(n) ? ['milkroll', 'melonpan', 'applepie', 'strawberry_chocolate_cake'] : ['strawberry_chocolate_cake', 'carrot_cake', 'applepie', 'croissant'];
      for (const [y, dd] of [[0.752, [0.56, 0.78]], [1.03, [0.6, 0.8]]]) { let i = Math.floor(r() * 4), c = 0, a = a0 + 0.16; while (a < a1 - 0.12) { const [t, g] = M[i % M.length].split('#'), tn = g ? GLAZE[+g] : null, big = /cake/.test(t); if (big) { P.prop(t, a + 0.06, y, 0.69, r() * 6, 0.8); a += 0.29; c += 2; } else { for (const d of dd) P.prop(t, a, y, d, r() * 6, /ice/.test(t) ? 0.95 : tn && /melon/.test(t) ? 1.05 : 0.9, tn); a += 0.155; c++; } if (c > 4) { c = 0; i++; P.box('env_matte', a - 0.06, a - 0.055, y, y + 0.05, 0.47, 0.5, BLACK); a += 0.03; } } }
      const t = a1 - 0.4; P.box('env_gloss', t - 0.14, t + 0.14, 1.36, 1.56, 0.95, 0.97, INK); for (let i = 0; i < 3; i++) P.box('env_matte', a0 + 0.2 + i * 0.27, a0 + 0.44 + i * 0.27, 1.325, 1.325 + 0.07 + 0.07 * (i % 2), 0.85, 1.05, [BOARD, k.col, [0.6, 0.45, 0.28]][i]);
    }
    if (bk) { const w = wallOf(S, P, 2); w.box('floor_shopwood', 0.3, W - 0.3, 0, 0.88, 0.09, 0.6, OAK); w.box('env_gloss', 0.28, W - 0.28, 0.88, 0.91, 0.09, 0.62, BOARD); const col = [BOARD, k.lit ? k.col.map(v => v * 1.6 + 0.04) : [0.5, 0.2, 0.17], [0.7, 0.52, 0.32], CREAM]; for (const y of [0.91, 1.35, 1.8, 2.22]) { if (y > 1) shelf(w, 0.5, W - 0.5, y, 0.4); let u = 0.6; while (u < W - 0.8) { const q = 0.2 + r() * 0.12, m = 1 + Math.floor(r() * 3), c = pick(r, col), h = 0.07 + r() * 0.05; for (let i = 0; i < m; i++) { w.box('env_matte', u, u + q, y + i * h, y + (i + 1) * h - 0.004, 0.14, 0.34, c); w.box('env_gloss', u + q / 2 - 0.012, u + q / 2 + 0.012, y + i * h, y + (i + 1) * h - 0.003, 0.139, 0.3415, [0.62, 0.46, 0.2]); } u += q + 0.06 + (r() < 0.2 ? 0.3 : 0); } } }
    for (let a = a0 + 0.5; a < a1; a += 0.95) { P.box('env_metal', a - 0.004, a + 0.004, 2.1, S.ceil, 0.796, 0.804, BLACK, 'nsew'); P.geo('env_matte', 'cyl', a, 2.0, 0.8, 0, [0.09, 0.14, 0.09], k.lit ? k.col : INK); P.qh('env_glow', a - 0.06, a + 0.06, 0.74, 0.86, 1.999, false, [2.6, 2.1, 1.5]); }
    plant(P, W - 0.75, 0, D - 1, 1.3);
  },
};
