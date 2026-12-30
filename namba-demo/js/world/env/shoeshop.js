// =============================================================================
// ?look=props: the shoe shop, built like a Japanese station one (9-11 m wide, 6-8 m deep, open front).
//   front   the campaign island in the poster's orange
//   sides   lit shelf walls: a style every 30 cm, a price card under each, stock boxes below, one lightbox poster per wall
//   middle  two double-sided tables, a try-on bench with foot mirrors
//   back    counter with till, the campaign lightbox, walls of shoe boxes
// Shoes = props (render/props.js; scanned trainers and rubber boots, the others made in assets/props/tools/shoes.py); signs = the lower half of the printed sheet.
// Shops without props keep the old interior (shopbuild.js INTERIOR.shoes).
// =============================================================================
import { WHITE } from './kit.js?v=1cbbb27';
import { props } from '../../render/props.js?v=1cbbb27';
import { letters } from './citykit.js?v=1cbbb27';
import { rng, hash } from '../../core/rng.js?v=1cbbb27';

// ---- printed sheet regions (px on the 1024 x 2048 sheet, y down; this shop's part starts at 1024) ----
const R = (x, y, w, h) => { const u0 = (x + 1) / 1024, u1 = (x + w - 1) / 1024, v0 = (y + 1024 + h - 1) / 2048, v1 = (y + 1025) / 2048; return [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]; };
const SHEET = { hero: R(0, 0, 1024, 384), canvas: R(0, 384, 264, 352), leather: R(264, 384, 264, 352), rain: R(528, 384, 264, 352), brand: R(792, 384, 232, 88), size: R(792, 472, 232, 176), deal: R(792, 648, 232, 88),
  head: [0, 1, 2].map(i => R(Math.round(i * 341.33), 736, 341, 96)), box: [0, 1, 2, 3].map(i => R(i * 160, 916, 160, 108)), till: R(640, 916, 192, 108), tryon: R(832, 916, 192, 108) };
const CARD = (i) => R(i * 128, 832, 128, 84), PRINT = 'shop_print', LIT = 'shop_print_lit';

// ---- what is sold: [prop, price card, tint] ----
const K = {
  mid: ['shoe_midnight', 0], beach: ['shoe_beach', 0], street: ['shoe_street', 0], white: ['shoe_white', 6], sand: ['shoe_sand', 6], sale: ['shoe_street', 7, [1, 0.8, 0.62]], sage: ['shoe_white', 6, [0.62, 0.74, 0.6]], sky: ['shoe_white', 7, [0.6, 0.76, 0.95]],
  navy: ['canvas', 1], ecru: ['canvas_white', 1], red: ['canvas_white', 1, [0.72, 0.1, 0.09]], mustard: ['canvas_white', 1, [0.88, 0.56, 0.12]], black: ['canvas_white', 1, [0.1, 0.1, 0.11]],
  brown: ['loafer', 2, [0.36, 0.17, 0.08]], ink: ['loafer', 2, [0.07, 0.065, 0.065]], wine: ['loafer', 2, [0.34, 0.06, 0.07]], tan: ['boot', 3, [0.64, 0.38, 0.18]], coffee: ['boot', 3, [0.24, 0.12, 0.07]], bblack: ['boot', 3, [0.07, 0.065, 0.065]],
  nude: ['pump', 4, [0.95, 0.74, 0.62]], pblack: ['pump', 4, [0.07, 0.065, 0.07]], pred: ['pump', 4, [0.66, 0.06, 0.07]], pnavy: ['pump', 4, [0.09, 0.13, 0.28]],
  yellow: ['rubber_boot', 5, [1.05, 0.7, 0.08]], olive: ['rubber_boot', 5, [0.24, 0.29, 0.13]], rnavy: ['rubber_boot', 5, [0.08, 0.12, 0.26]], rred: ['rubber_boot', 5, [0.62, 0.07, 0.06]],
};
const OAK = [1, 0.97, 0.92], OAK2 = [0.8, 0.75, 0.68], INK = [0.07, 0.07, 0.075], STEEL = [0.66, 0.67, 0.68], BOARD = [0.93, 0.92, 0.89], PLASTER = [0.84, 0.82, 0.78], FLAME = [0.75, 0.2, 0.085], CLAY = [0.62, 0.155, 0.06];
const WARM = [2.2, 1.95, 1.6];

export const canDress = (S) => props.uses(S.slot.id) && S.W >= 9 && S.W <= 11 && S.D >= 6 && S.D <= 9;

export function shoeInterior(S, P) {
  const W = S.W, D = S.D, mid = W / 2, H = S.ceil, r = rng(hash('shoeshop|' + S.slot.id));
  const s0 = 0.55, s1 = D - 0.85, cd0 = D - 1.5, cd1 = D - 0.95, dep = 0.35;
  // ---- obstacles and people (asked in the same order in both passes) ----
  const okS = [S.solid(0, 0.42, s0, s1, { pocket: 4 }), S.solid(W - 0.42, W, s0, s1, { pocket: 4 })];
  const okI = S.solid(mid - 1.0, mid + 1.0, 1.1, 2.1), okT = [S.solid(1.95, 2.95, 2.35, 4.5), S.solid(W - 2.95, W - 1.95, 2.35, 4.5)];
  const okC = S.solid(mid - 1.8, mid + 1.8, cd0, cd1, { pocket: 6 }), okB = S.solid(mid - 1.75, mid + 0.05, 3.9, 4.45);
  S.solid(0.4, mid - 1.95, D - 0.4, D, { pocket: 7 }); S.solid(mid + 1.95, W - 0.4, D - 0.4, D, { pocket: 7 });
  S.service('clerk', [mid + 0.9, cd0 - 0.6], [mid + 0.6, D - 0.5]);
  if (okB) { S.spot('seat', mid - 1.3, 4.17, 0, -1, { h: 0.43 }); S.spot('seat', mid - 0.45, 4.17, 0, -1, { h: 0.43 }); }
  for (const [a, d, fa, fd] of [[1.05, 2.6, -1, 0], [1.05, 4.6, -1, 0], [W - 1.05, 3.4, 1, 0], [W - 1.05, 5.3, 1, 0], [mid + 0.4, 2.8, 0, -1], [3.5, 3.1, -1, 0]]) S.spot('browse', a, d, fa, fd);
  if (P.isNull) return;

  const print = (uv, a0, a1, y0, y1, d, face = -1, m = PRINT) => P.qd(m, a0, a1, y0, y1, d, face, WHITE, uv);
  const printA = (uv, d0, d1, y0, y1, a, face, m = PRINT) => P.qa(m, d0, d1, y0, y1, a, face, WHITE, uv);
  const lean = (q) => (r() - 0.5) * q;
  // a pair on (a, d), toes along yaw
  const pair = (k, a, y, d, yaw, gap = 0.112) => {
    const [type, , tint] = K[k], ca = Math.sin(yaw), sd = Math.cos(yaw), j = lean(0.03);
    for (const s of [-1, 1]) P.prop(type, a + ca * s * gap / 2 + sd * s * j * 0.4, y, d + sd * s * gap / 2 - ca * s * j * 0.4, yaw + s * 0.05 + lean(0.06), 1, tint || null);
  };
  const single = (k, a, y, d, yaw) => P.prop(K[k][0], a, y, d, yaw + lean(0.08), 1, K[k][2] || null);

  // ---- walls: light plaster over the shop's dark shell, a black band and a lit cove at the top ----
  P.qd('env_matte', 0, W, 0, H, D - 0.06, -1, PLASTER); P.qa('env_matte', 0, D, 0, H, 0.06, 1, PLASTER); P.qa('env_matte', 0, D, 0, H, W - 0.06, -1, PLASTER);
  P.box('env_matte', 0.05, W - 0.05, 0, 0.09, D - 0.075, D - 0.05, INK);

  // ---- shoe boxes seen end-on: a printed end each, a few pulled out ----
  const stack = (put, u0, u1, y0, rows, skip = 0.05, tone = null) => {
    const n = Math.floor((u1 - u0) / 0.212), w = (u1 - u0) / n;
    for (let i = 0; i < n; i++) { let c = tone ?? Math.floor(r() * 4); for (let j = 0; j < rows; j++) { if (r() < 0.3 && tone === null) c = Math.floor(r() * 4); if (j === rows - 1 && r() < skip * 4) continue; put(SHEET.box[c], u0 + i * w + 0.004 + lean(0.003), u0 + (i + 1) * w - 0.004 + lean(0.003), y0 + j * 0.128 + 0.002, y0 + (j + 1) * 0.128 - 0.003, r() < skip ? 0.05 : r() * 0.012); } }
  };

  // ---- shelf wall ----
  const TIERS = [0.5, 0.84, 1.18, 1.52, 1.86];
  const wall = (side, plan, poster, heads) => {
    const n = plan.length, bw = (s1 - s0) / n, A = (x) => side ? W - x : x, f = side ? -1 : 1, yaw = side ? Math.PI : 0;
    const bx = (m, n0, n1, y0, y1, e0, e1, col, faces) => P.box(m, Math.min(A(n0), A(n1)), Math.max(A(n0), A(n1)), y0, y1, e0, e1, col, faces);
    bx('env_matte', 0.055, 0.075, 0.47, 2.2, s0, s1, BOARD);                                    // pale back boards: dark shoes stand out
    bx('env_matte', 0.06, dep - 0.03, 0, 0.08, s0, s1, INK); bx('env_matte', 0.06, dep - 0.1, 0.08, 0.47, s0, s1, [0.1, 0.1, 0.1]);
    stack((uv, e0, e1, y0, y1, o) => { printA(uv, e0, e1, y0, y1, A(dep - 0.06 + o), f); if (o > 0.03) bx('env_matte', dep - 0.1, dep - 0.061 + o, y0, y1, e0, e1, [0.5, 0.42, 0.33]); }, s0 + 0.02, s1 - 0.02, 0.08, 3);
    for (let i = 0; i <= n; i++) { const e = Math.min(s1 - 0.012, Math.max(s0 + 0.012, s0 + i * bw)); bx('env_metal', 0.06, 0.1, 0, 2.2, e - 0.012, e + 0.012, INK); bx('env_metal', 0.1, dep, 0.45, 0.475, e - 0.008, e + 0.008, INK); }
    plan.forEach((styles, i) => {
      const e0 = s0 + i * bw + 0.013, e1 = s0 + (i + 1) * bw - 0.013, em = (e0 + e1) / 2, pic = !styles;
      TIERS.forEach((y, t) => {
        if (pic && t) return;
        const keys = pic ? ['white', 'navy', 'tan'] : styles[t % styles.length], m = keys.length, tall = K[keys[0]][0] === 'rubber_boot';
        bx('env_wood', 0.075, dep, y - 0.022, y, e0, e1, OAK);
        bx('env_metal', dep, dep + 0.007, y - 0.052, y + 0.006, e0, e1, INK);                      // rail with the cards
        if (t) P.qh('env_glow', Math.min(A(dep - 0.045), A(dep - 0.022)), Math.max(A(dep - 0.045), A(dep - 0.022)), e0 + 0.02, e1 - 0.02, y - 0.0235, false, WARM);
        keys.forEach((k, q) => {
          const e = e0 + (q + 0.5) * (e1 - e0) / m;
          if (m <= 2 && !tall) { single(k, A(0.22), y, e, side ? Math.PI / 2 : -Math.PI / 2); if (r() < 0.55) single(k, A(0.12), y, e + 0.02, side ? Math.PI / 2 : -Math.PI / 2); }      // in profile
          else pair(k, A(0.2 + lean(0.01)), y, e, yaw + (tall ? f * 0.25 : 0));
          printA(CARD(K[k][1]), e - 0.043, e + 0.043, y - 0.051, y + 0.0055, A(dep + 0.0085), f);
        });
      });
      if (pic) { const w = Math.min(0.88, bw - 0.05), h = w * 352 / 264; bx('env_metal', 0.075, 0.14, 0.93, 0.93 + h + 0.03, em - w / 2 - 0.015, em + w / 2 + 0.015, INK); printA(poster, em - w / 2, em + w / 2, 0.945, 0.945 + h, A(0.1415), f, LIT); }
    });
    bx('env_metal', 0.06, dep, 2.2, 2.225, s0, s1, INK); P.qh('env_glow', Math.min(A(dep - 0.05), A(dep - 0.02)), Math.max(A(dep - 0.05), A(dep - 0.02)), s0 + 0.02, s1 - 0.02, 2.199, false, WARM);
    for (const [i0, i1, uv] of heads) {                                                         // category headers
      const c = s0 + (i0 + i1) / 2 * bw, w = 1.5, h = w * 96 / 341; bx('env_matte', 0.06, dep + 0.02, 2.225, 2.225 + h + 0.03, s0 + i0 * bw + 0.02, s0 + i1 * bw - 0.02, [0.009, 0.0095, 0.011]); printA(uv, c - w / 2, c + w / 2, 2.24, 2.24 + h, A(dep + 0.0215), f, LIT);
    }
  };
  if (okS[0]) wall(0, [[['white', 'white'], ['mid', 'street', 'beach'], ['sand', 'sage', 'white'], ['street', 'mid', 'sale'], ['beach', 'white', 'sky']], [['sky', 'sale', 'sage'], ['white', 'sand', 'mid'], ['street', 'street'], ['beach', 'sage', 'white'], ['mid', 'sand', 'street']], [['street', 'beach', 'sand'], ['sage', 'white', 'street'], ['mid', 'beach', 'sky'], ['sand', 'white'], ['sale', 'street', 'mid']], null,
    [['navy', 'ecru', 'mustard'], ['red', 'black', 'navy'], ['ecru', 'navy'], ['mustard', 'ecru', 'red'], ['yellow', 'rnavy', 'olive']], [['ecru', 'red', 'black'], ['navy', 'mustard', 'ecru'], ['black', 'navy', 'red'], ['ecru', 'black'], ['rred', 'yellow', 'rnavy']]], SHEET.canvas, [[0, 3, SHEET.head[0]], [4, 6, SHEET.head[2]]]);
  if (okS[1]) wall(1, [[['brown', 'ink'], ['tan', 'coffee', 'bblack'], ['ink', 'wine', 'brown'], ['bblack', 'tan', 'coffee'], ['brown', 'ink', 'wine']], [['wine', 'brown', 'ink'], ['coffee', 'bblack', 'tan'], ['brown', 'brown'], ['tan', 'bblack'], ['ink', 'wine', 'brown']], null, [['nude', 'pblack', 'pred'], ['pnavy', 'nude', 'pblack'], ['pred', 'pblack', 'nude'], ['pblack', 'pnavy', 'nude'], ['nude', 'pred', 'pnavy']],
    [['pblack', 'nude', 'pnavy'], ['nude', 'pred', 'pblack'], ['pnavy', 'nude'], ['pblack', 'nude', 'pred'], ['pnavy', 'pblack', 'nude']], [['bblack', 'coffee', 'tan'], ['brown', 'ink', 'wine'], ['tan', 'bblack'], ['wine', 'brown', 'ink'], ['coffee', 'tan', 'bblack']]], SHEET.leather, [[0, 2, SHEET.head[1]]]);

  // ---- campaign island: the poster's orange blocks, for real ----
  if (okI) {
    const b = (a0, a1, d0, d1, y0, y1, c) => P.box('env_matte', mid + a0, mid + a1, y0, y1, d0, d1, c, 'nsewt');
    b(-1, 1, 1.1, 2.1, 0, 0.16, INK); b(-0.97, 0.97, 1.13, 2.07, 0.16, 0.2, FLAME);
    b(-0.92, -0.32, 1.42, 1.98, 0.2, 0.52, FLAME); b(-0.3, 0.34, 1.5, 2.02, 0.2, 0.84, CLAY); b(0.36, 0.92, 1.4, 1.96, 0.2, 0.62, FLAME);
    if (!S.kit) print(SHEET.brand, mid - 0.26, mid + 0.3, 0.45, 0.45 + 0.56 * 88 / 232, 2.0215, 1);      // Namba CITY's shoe shops carry their own names
    pair('white', mid - 0.62, 0.52, 1.7, 2.3, 0.14); pair('tan', mid + 0.02, 0.84, 1.77, 2.25, 0.14); pair('ink', mid + 0.64, 0.62, 1.68, 0.95, 0.14); pair('navy', mid - 0.34, 0.2, 1.28, 0.3, 0.13); pair('mustard', mid + 0.36, 0.2, 1.27, 2.85, 0.13);
    for (const [a, y, d, c] of [[-0.8, 0.52, 1.43, 6], [0.2, 0.84, 1.51, 3], [0.78, 0.62, 1.41, 2], [0.02, 0.2, 1.14, 1]]) { print(CARD(c), mid + a - 0.07, mid + a + 0.07, y, y + 0.092, d + 0.006); P.box('env_metal', mid + a - 0.03, mid + a + 0.03, y, y + 0.05, d + 0.01, d + 0.018, STEEL); }
  }
  // ---- double-sided tables ----
  const table = (a0, a1, d0, d1, left, right, top) => {
    const am = (a0 + a1) / 2, n = left.length, st = (d1 - d0 - 0.1) / n;
    P.box('env_wood', a0, a1, 0.7, 0.74, d0, d1, OAK); P.box('env_wood', a0 + 0.03, a1 - 0.03, 0.14, 0.165, d0 + 0.03, d1 - 0.03, OAK2);
    for (const a of [a0 + 0.02, a1 - 0.05]) for (const d of [d0 + 0.02, d1 - 0.05]) P.box('env_metal', a, a + 0.03, 0, 0.7, d, d + 0.03, INK);
    P.box('env_wood', am - 0.16, am + 0.16, 0.74, 0.9, d0 + 0.12, d1 - 0.12, OAK2, 'nsew'); P.box('env_wood', am - 0.17, am + 0.17, 0.9, 0.92, d0 + 0.11, d1 - 0.11, OAK);
    for (let i = 0; i < n; i++) {
      const d = d0 + 0.05 + (i + 0.5) * st;
      pair(left[i], a0 + 0.17, 0.74, d, Math.PI); pair(right[i], a1 - 0.17, 0.74, d, 0);
      for (const [k, a, s] of [[left[i], a0 - 0.0025, -1], [right[i], a1 + 0.0025, 1]]) printA(CARD(K[k][1]), d - 0.043, d + 0.043, 0.692, 0.748, a, s);
    }
    top.forEach((k, i) => { const d = d0 + 0.12 + (i + 0.5) * (d1 - d0 - 0.24) / top.length; single(k, am - 0.05, 0.92, d - 0.02, -Math.PI / 2 + 0.25); single(k, am + 0.07, 0.92, d + 0.05, -Math.PI / 2 - 0.05); });
    stack((uv, e0, e1, y0, y1) => { printA(uv, e0, e1, y0, y1, a0 + 0.1, -1); printA(uv, e0, e1, y0, y1, a1 - 0.1, 1); P.box('env_matte', a0 + 0.101, a1 - 0.101, y0, y1, e0, e1, [0.42, 0.36, 0.29], 'nst'); }, d0 + 0.1, d1 - 0.1, 0.165, 3, 0.09);
  };
  const ends = (a0, a1, d0) => { P.box('env_matte', a0 + 0.08, a1 - 0.08, 0.166, 0.6, d0 + 0.075, d0 + 0.09, BOARD); print(SHEET.tryon, a0 + 0.15, a1 - 0.15, 0.19, 0.19 + (a1 - a0 - 0.3) * 108 / 192, d0 + 0.0735); };
  if (okT[0]) ends(1.95, 2.95, 2.35); if (okT[1]) ends(W - 2.95, W - 1.95, 2.35);
  if (okT[0]) table(1.95, 2.95, 2.35, 4.5, ['white', 'mid', 'sand', 'street', 'sage', 'beach'], ['navy', 'ecru', 'red', 'mustard', 'black', 'navy'], ['street', 'white', 'sale', 'mid']);
  if (okT[1]) table(W - 2.95, W - 1.95, 2.35, 4.5, ['brown', 'ink', 'wine', 'tan', 'bblack', 'coffee'], ['nude', 'pblack', 'pred', 'pnavy', 'nude', 'pblack'], ['tan', 'bblack', 'coffee', 'tan']);
  // ---- try-on corner: rug, bench, foot mirrors, a pair someone has just taken off the shelf ----
  if (okB) {
    const a0 = mid - 1.75, a1 = mid + 0.05, d0 = 3.92, d1 = 4.42;
    P.qh('env_matte', a0 - 0.2, a1 + 0.35, 3.05, d1 + 0.12, 0.011, true, [0.2, 0.215, 0.23]); P.qh('env_matte', a0 - 0.15, a1 + 0.3, 3.1, d1 + 0.07, 0.0125, true, [0.36, 0.375, 0.39]);
    P.box('env_wood', a0 + 0.02, a1 - 0.02, 0.27, 0.31, d0 + 0.02, d1 - 0.02, OAK2); for (let i = 0; i < 3; i++) { const e0 = a0 + i * (a1 - a0) / 3 + 0.004, e1 = a0 + (i + 1) * (a1 - a0) / 3 - 0.004; P.box('env_gloss', e0, e1, 0.31, 0.415, d0, d1, [0.4, 0.2, 0.1]); P.box('env_gloss', e0 + 0.012, e1 - 0.012, 0.415, 0.43, d0 + 0.012, d1 - 0.012, [0.43, 0.22, 0.11]); }
    for (const a of [a0 + 0.12, a1 - 0.15]) for (const d of [d0 + 0.06, d1 - 0.09]) P.box('env_metal', a, a + 0.03, 0, 0.27, d, d + 0.03, INK);
    for (const a of [a0 - 0.02, a1 + 0.13]) { P.box('env_metal', a - 0.02, a + 0.02, 0.012, 0.5, 3.2, 3.62, INK); for (const f of [-1, 1]) P.qa('env_metal', 3.22, 3.6, 0.03, 0.48, a + f * 0.0212, f, [0.92, 0.94, 0.95]); }
    pair('sky', mid - 0.62, 0.013, 3.62, Math.PI / 2 + 0.3, 0.15); P.box('env_matte', mid - 1.25, mid - 0.92, 0.013, 0.13, 3.55, 3.75, [0.62, 0.24, 0.12]); P.box('env_matte', mid - 1.36, mid - 1.01, 0.014, 0.085, 3.27, 3.48, [0.55, 0.2, 0.1]); print(SHEET.box[3], mid - 1.19, mid - 0.99, 0.02, 0.125, 3.549);
  }
  // ---- counter: oak slats, black top, till, bags, a display pair ----
  if (okC) {
    const a0 = mid - 1.8, a1 = mid + 1.8;
    P.box('env_matte', a0 + 0.03, a1 - 0.03, 0, 0.92, cd0 + 0.03, cd1, [0.1, 0.095, 0.09]); P.box('env_gloss', a0 - 0.02, a1 + 0.02, 0.92, 0.96, cd0 - 0.03, cd1 + 0.02, INK);
    for (let a = a0 + 0.03; a < a1 - 0.05; a += 0.062) P.box('env_wood', a, a + 0.042, 0.09, 0.92, cd0 + 0.004, cd0 + 0.03, OAK, 'new');
    for (const [a, f] of [[a0 + 0.004, 0], [a1 - 0.03, 1]]) for (let d = cd0 + 0.04; d < cd1 - 0.03; d += 0.062) P.box('env_wood', a, a + 0.026, 0.09, 0.92, d, d + 0.042, OAK, f ? 'nse' : 'nsw');
    P.box('env_matte', mid - 0.62, mid + 0.62, 0.26, 0.75, cd0 - 0.012, cd0 + 0.004, INK); if (S.kit) letters(S, P, 'a', mid, 0.505, cd0 - 0.012, 0.12, 1.1, { lit: 1, dep: 0 }); else print(SHEET.brand, mid - 0.6, mid + 0.6, 0.277, 0.732, cd0 - 0.0135);
    const t = mid + 0.95; P.box('env_gloss', t - 0.17, t + 0.17, 0.96, 1.01, cd0 + 0.18, cd0 + 0.46, [0.93, 0.93, 0.92]); P.box('env_gloss', t - 0.16, t + 0.16, 1.05, 1.27, cd0 + 0.31, cd0 + 0.33, INK); P.qd('env_glow', t - 0.148, t + 0.148, 1.062, 1.258, cd0 + 0.332, 1, [0.55, 0.62, 0.66]); P.box('env_metal', t - 0.02, t + 0.02, 1.0, 1.08, cd0 + 0.33, cd0 + 0.35, STEEL);
    P.box('env_gloss', t + 0.27, t + 0.35, 0.96, 0.99, cd0 + 0.08, cd0 + 0.23, INK); P.box('env_gloss', t - 0.14, t + 0.1, 0.96, 0.972, cd0 + 0.03, cd0 + 0.17, [0.42, 0.12, 0.06]);
    print(SHEET.till, t - 0.46, t - 0.24, 0.965, 1.089, cd0 + 0.08); P.box('env_matte', t - 0.46, t - 0.24, 0.96, 1.089, cd0 + 0.0805, cd0 + 0.09, INK);
    for (let i = 0; i < 4; i++) P.box('env_matte', a0 + 0.16 + i * 0.014, a0 + 0.46 + i * 0.014, 0.96, 1.33 - i * 0.012, cd0 + 0.16 + i * 0.045, cd0 + 0.19 + i * 0.045, i % 2 ? [0.72, 0.56, 0.37] : INK);
    if (!S.kit) print(SHEET.brand, a0 + 0.19, a0 + 0.43, 1.11, 1.201, cd0 + 0.158);
    P.box('env_matte', mid - 0.68, mid - 0.32, 0.96, 1.08, cd0 + 0.12, cd0 + 0.34, FLAME); print(SHEET.box[3], mid - 0.6, mid - 0.4, 0.963, 1.077, cd0 + 0.119); single('ecru', mid - 0.5, 1.08, cd0 + 0.2, 0.1); P.prop('potted_plant_04', mid + 0.3, 0.96, cd0 + 0.3, 1, 0.95);
    print(SHEET.size, mid - 0.2, mid + 0.12, 0.965, 1.208, cd0 + 0.12); P.box('env_matte', mid - 0.2, mid + 0.12, 0.96, 1.208, cd0 + 0.1205, cd0 + 0.13, BOARD);
  }
  // ---- back wall: the campaign as a lightbox, stock on both sides ----
  {
    const w = Math.min(3.8, W - 6), h = w * 0.375, y0 = 1.32; P.box('env_metal', mid - w / 2 - 0.03, mid + w / 2 + 0.03, y0 - 0.03, y0 + h + 0.03, D - 0.16, D - 0.06, INK); print(SHEET.hero, mid - w / 2, mid + w / 2, y0, y0 + h, D - 0.162, -1, LIT);
    P.box('env_wood', mid - w / 2, mid + w / 2, 0.86, 0.9, D - 0.34, D - 0.06, OAK2); stack((uv, e0, e1, q0, q1, o) => print(uv, e0, e1, q0, q1, D - 0.3 - o), mid - w / 2 + 0.02, mid + w / 2 - 0.02, 0.9, 2, 0.02);
    for (const [b0, b1] of [[0.42, mid - w / 2 - 0.12], [mid + w / 2 + 0.12, W - 0.42]]) {
      P.box('env_matte', b0, b1, 0, 0.08, D - 0.36, D - 0.06, INK); P.box('env_matte', b0, b1, 0.08, 2.24, D - 0.2, D - 0.06, [0.08, 0.08, 0.08], 'nt');
      for (let k = 0; k < 4; k++) {
        const y = 0.1 + k * 0.545; P.box('env_wood', b0, b1, y - 0.022, y, D - 0.36, D - 0.06, OAK); stack((uv, e0, e1, q0, q1, o) => { print(uv, e0, e1, q0, q1, D - 0.325 - o); if (o > 0.03) P.box('env_matte', e0, e1, q0, q1, D - 0.324 - o, D - 0.3, [0.5, 0.42, 0.33], 'ewt'); }, b0 + 0.02, b1 - 0.02, y, 4, 0.045);
      }
      P.box('env_wood', b0, b1, 2.258, 2.28, D - 0.36, D - 0.06, OAK); P.qh('env_glow', b0 + 0.03, b1 - 0.03, D - 0.352, D - 0.335, 2.256, false, WARM);
      for (const a of [b0, (b0 + b1) / 2 - 0.01, b1 - 0.02]) P.box('env_metal', a, a + 0.02, 0, 2.28, D - 0.365, D - 0.06, INK, 'new');
    }
    const c = (0.42 + mid - w / 2 - 0.12) / 2; print(SHEET.deal, W - c - 0.6, W - c + 0.6, 2.37, 2.37 + 1.2 * 88 / 232, D - 0.063); print(SHEET.size, c - 0.42, c + 0.42, 2.34, 2.34 + 0.84 * 176 / 232, D - 0.063);
  }
  // ---- track lights ----
  for (const [a, dir, n] of [[1.25, -1, 5], [W - 1.25, 1, 5], [mid - 1.6, -1, 3], [mid + 1.6, 1, 3]]) {
    P.box('env_matte', a - 0.018, a + 0.018, H - 0.05, H - 0.02, 0.8, D - 0.9, INK);
    for (let i = 0; i < n; i++) { const d = 1.15 + i * (D - 2.4) / (n - 1); P.box('env_matte', a - 0.012, a + 0.012, H - 0.14, H - 0.04, d - 0.012, d + 0.012, INK); P.geoT('env_matte', 'cyl', a + dir * 0.05, H - 0.31, d, dir > 0 ? Math.PI / 2 : -Math.PI / 2, -0.5, [0.045, 0.19, 0.045], INK); P.qh('env_glow', a + dir * 0.05 - 0.03, a + dir * 0.05 + 0.03, d - 0.03, d + 0.03, H - 0.315, false, [3, 2.65, 2.2]); }
  }
  // ---- the corners by the entrance ----
  P.cyl('env_matte', 0.5, 0, 0.42, 0.28, 0.17, [0.2, 0.2, 0.21]); P.prop('potted_plant_04', 0.5, 0.26, 0.28, 0.6, 2.9);
  for (const [a, uv] of [[W - 0.5, SHEET.rain], [0.5, SHEET.canvas]]) { P.box('env_metal', a - 0.4, a + 0.4, 0.92, 1.99, 0.03, 0.06, INK); print(uv, a - 0.385, a + 0.385, 0.94, 1.967, 0.0615, 1, LIT); }      // on the back of the piers, seen on the way out
}
