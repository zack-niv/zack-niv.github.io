// =============================================================================
// ?look=props: the bakery, built like a Japanese self-service one (6-8 m wide shops).
//   front   trays + tongs, a melon pan island in four flavours
//   sides   stepped bread shelves: one kind per tray, a price card under each; loaves, a milk fridge
//   back    slatted counter with till and pastry case, lightbox, menu boards, deck oven, rack of cooling bread
// Bread = scanned props (render/props.js); cards, boards and posters = one printed sheet (assets/props/print, tools/print.html).
// Shops without scanned props keep the old interior (shopbuild.js INTERIOR.bakery).
// =============================================================================
import { WHITE } from './kit.js?v=4060743';
import { props } from '../../render/props.js?v=4060743';
import { rng, hash } from '../../core/rng.js?v=4060743';

// ---- printed sheet regions (px on the 1024 x 2048 sheet, y down; the shoe shop has the lower half) ----
const R = (x, y, w, h) => { const u0 = (x + 1) / 1024, u1 = (x + w - 1) / 1024, v0 = (y + h - 1) / 2048, v1 = (y + 1) / 2048; return [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]; };
const SHEET = { hero: R(0, 0, 1024, 384), menu: [0, 1, 2].map(i => R(Math.round(i * 341.33), 384, 341, 208)), croissant: R(0, 760, 198, 264), loaf: R(198, 760, 198, 264), chalk: R(396, 760, 176, 264),
  trays: R(572, 760, 256, 88), next: R(572, 848, 256, 88), flour: R(828, 760, 196, 176), logo: R(572, 936, 88, 88), name: R(660, 936, 364, 88) };
const CARD = (i) => R(i % 8 * 128, 592 + (i >> 3) * 84, 128, 84);
const PRINT = 'shop_print';

// ---- what is sold: [prop, card, scale, tint, yaw of a piece on the tray] ----
const MATCHA = [0.8, 1.02, 0.62], CHOCO = [0.52, 0.38, 0.32], BERRY = [1.05, 0.7, 0.72];
const B = {
  melon: ['melonpan', 0, 1], matcha: ['melonpan', 1, 1, MATCHA], choco: ['melonpan', 2, 1, CHOCO], berry: ['melonpan', 3, 1, BERRY], croissant: ['croissant', 4, 0.95, null, Math.PI / 2], salt: ['hamburger_buns', 5, 0.92],
  pretzel: ['pretzelbun', 6, 0.95], bagel: ['bagel', 7, 0.9], milk: ['milkroll', 8, 1, null, Math.PI / 2], oat: ['oatroll', 9, 1.25], baguette: ['baguette', 10, 1, null, Math.PI / 2], pie: ['applepie', 11, 1], poppy: ['poppyroll', 12, 1, null, Math.PI / 2],
  campagne: ['campagne', 13, 0.72, null, 0], shoku: ['shokupan', 14, 1, null, 0], curry: ['currypan', 15, 0.95, null, Math.PI / 2],
};
const OAK = [1, 0.97, 0.92], OAK2 = [0.8, 0.75, 0.68], DARK = [0.4, 0.33, 0.27], PAPER = [0.66, 0.57, 0.44], STEEL = [0.66, 0.67, 0.68], INK = [0.09, 0.09, 0.095], CREAM = [0.93, 0.89, 0.8];
const WARM = [2.3, 1.75, 1.15];

export const canDress = (S) => props.uses(S.slot.id) && S.W >= 6 && S.W <= 8 && S.D >= 9;

// one tray's worth of a bread in the box (a0..a1, d0..d1), rows straight, a few sold. out: +1/-1/0 which way the customer stands (yaw)
function fill(P, k, a0, a1, d0, d1, y, r, yaw = 0, opt = {}) {
  const [type, , sc, tint, own = 0] = B[k], M = props.meta && props.meta[type]; if (!M) return;
  const w = (M.hi[0] - M.lo[0]) * sc, l = (M.hi[2] - M.lo[2]) * sc, turn = yaw + (opt.yaw ?? own), c = Math.abs(Math.cos(turn)), s = Math.abs(Math.sin(turn));
  const sa = w * c + l * s, sd = w * s + l * c, W = a1 - a0, D = d1 - d0, na = Math.max(1, Math.floor((W + 0.012) / (sa * 1.03))), nd = Math.max(1, Math.floor((D + 0.012) / (sd * 1.03)));
  const ga = Math.min(W / na, sa * 1.22), gd = Math.min(D / nd, sd * 1.22), round = Math.abs(w - l) < 0.02, sold = opt.sold ?? 0.06;
  for (let j = 0; j < nd; j++) for (let i = 0; i < na; i++) {
    if (r() < sold) continue;
    const a = (a0 + a1) / 2 + (i - (na - 1) / 2) * ga + (r() - 0.5) * 0.008, d = (d0 + d1) / 2 + (j - (nd - 1) / 2) * gd + (r() - 0.5) * 0.008;
    P.prop(type, a, y, d, (round ? r() * 6.3 : turn + (r() - 0.5) * 0.14), sc * (0.97 + r() * 0.06), tint);
  }
  if (opt.pile) for (let j = 0; j < nd - 1; j++) for (let i = 0; i < na - 1; i++) {
    if (r() < 0.25) continue;
    P.prop(type, (a0 + a1) / 2 + (i - (na - 2) / 2) * ga, y + (M.hi[1] - M.lo[1]) * sc * 0.72, (d0 + d1) / 2 + (j - (nd - 2) / 2) * gd, round ? r() * 6.3 : turn + (r() - 0.5) * 0.5, sc, tint);
  }
}
// tray: thin base, raised lip, paper
function tray(P, a0, a1, d0, d1, y, col = DARK, paper = true) {
  P.box('env_wood', a0, a1, y, y + 0.01, d0, d1, col); const h = y + 0.022, t = 0.009;
  P.box('env_wood', a0, a1, y, h, d0, d0 + t, col); P.box('env_wood', a0, a1, y, h, d1 - t, d1, col); P.box('env_wood', a0, a0 + t, y, h, d0, d1, col); P.box('env_wood', a1 - t, a1, y, h, d0, d1, col);
  if (paper) P.qh('env_matte', a0 + 0.02, a1 - 0.02, d0 + 0.02, d1 - 0.02, y + 0.012, true, PAPER);
}

// enamel pendant with a round glowing opening
function pendant(P, a, d, y, ceil, col, r) {
  P.box('env_metal', a - 0.004, a + 0.004, y + r * 0.7, ceil, d - 0.004, d + 0.004, [0.12, 0.12, 0.12]); P.geoT('env_gloss', 'bowl', a, y + r * 0.75, d, 0, Math.PI, [r, r * 0.75, r], col); P.geoT('env_glow', 'disk', a, y + r * 0.28, d, 0, Math.PI, r * 0.78, WARM);
}

export function bakeryInterior(S, P, tools) {
  const W = S.W, D = S.D, mid = W / 2, H = S.ceil, r = rng(hash('bakery|' + S.slot.id));
  const cd0 = D - 2, cd1 = D - 1.4;                      // the counter
  // ---- obstacles and people (asked in the same order in both passes) ----
  const sEnd = D - 3.1;
  const okR = S.solid(0, 0.55, 1.2, sEnd, { pocket: 4 }), okT = S.solid(W - 0.52, W, 1.05, 1.95, { pocket: 4 }), okL = S.solid(W - 0.55, W, 2.1, sEnd, { pocket: 4 });
  const okA = S.solid(mid - 0.62, mid + 0.62, 1.75, 3.35), okB = S.solid(mid - 0.55, mid + 0.55, D - 3.95, D - 3.15);
  const okC = S.solid(1.05, W - 0.05, cd0, cd1, { pocket: 6 });
  S.solid(0, 1.95, D - 0.75, D, { pocket: 6 });
  S.service('clerk', [mid, cd0 - 0.6], [mid + 0.4, D - 0.85]);
  for (const [a, d, fa, fd] of [[1.05, 2.4, -1, 0], [1.05, 4.6, -1, 0], [W - 1.05, 3.1, 1, 0], [W - 1.05, 5.2, 1, 0], [mid, 1.2, 0, 1], [mid + 1.1, 2.6, -1, 0]]) S.spot('browse', a, d, fa, fd);
  tools.queuePoints(S, S.doorA0, S.doorA1, 2);
  if (P.isNull) return;

  const print = (uv, a0, a1, y0, y1, d, face = -1) => P.qd(PRINT, a0, a1, y0, y1, d, face, WHITE, uv);
  const printA = (uv, d0, d1, y0, y1, a, face) => P.qa(PRINT, d0, d1, y0, y1, a, face, WHITE, uv);
  const tileUV = (w, h) => [[0, 0], [w * 3.3, 0], [w * 3.3, h * 6.6], [0, h * 6.6]];

  // ---- walls: glazed tiles where the bread is, painted plaster above ----
  P.qd('env_tile', 0, W, 0.95, 2.02, D - 0.055, -1, [0.95, 0.94, 0.9], tileUV(W, 1.07));
  P.box('env_wood', 0, W, 2.02, 2.06, D - 0.075, D - 0.02, OAK2);
  for (const side of [0, 1]) {
    const a = side ? W - 0.055 : 0.055, f = side ? -1 : 1, d1 = D;
    P.qa('env_tile', 0.9, d1, 0.95, 2.02, a, f, [0.95, 0.94, 0.9], tileUV(d1 - 0.9, 1.07));
    P.box('env_wood', side ? W - 0.075 : 0.02, side ? W - 0.02 : 0.075, 2.02, 2.06, 0.9, d1, OAK2);
    P.box('env_wood', side ? W - 0.075 : 0.02, side ? W - 0.02 : 0.075, 0.08, 2.06, 0.87, 0.9, OAK2);
  }

  // ---- stepped bread shelf along a side wall ----
  const TIERS = [[0.53, 0.55], [0.93, 0.47], [1.3, 0.41]], TOP = 1.67;
  const shelf = (side, d0, d1, plan, top) => {
    const n = Math.max(1, Math.round((d1 - d0) / 0.62)), bw = (d1 - d0) / n, A = (x) => side ? W - x : x, yaw = side ? -Math.PI / 2 : Math.PI / 2;
    const bx = (m, n0, n1, y0, y1, e0, e1, col) => P.box(m, Math.min(A(n0), A(n1)), Math.max(A(n0), A(n1)), y0, y1, e0, e1, col);
    bx('env_matte', 0.06, 0.47, 0, 0.08, d0 + 0.02, d1 - 0.02, INK);
    bx('env_wood', 0.06, 0.51, 0.08, 0.5, d0, d1, OAK);
    for (let i = 0; i < n; i++) {                        // cupboard doors: shadow gap + pull
      const e = d0 + i * bw; bx('env_wood', 0.51, 0.522, 0.1, 0.485, e + 0.006, e + bw - 0.006, [OAK[0] * 0.97, OAK[1] * 0.97, OAK[2] * 0.97]);
      bx('env_metal', 0.522, 0.535, 0.43, 0.442, e + bw / 2 - 0.05, e + bw / 2 + 0.05, [0.3, 0.27, 0.22]);
    }
    bx('env_wood', 0.056, 0.066, 0.53, TOP, d0, d1, OAK2);                         // back boards
    for (const [y, dep] of TIERS) {
      bx('env_wood', 0.06, dep, y - 0.028, y, d0, d1, OAK);
      bx('env_wood', dep, dep + 0.012, y - 0.05, y + 0.012, d0, d1, OAK2);          // front rail that carries the cards
    }
    bx('env_wood', 0.06, 0.36, TOP - 0.028, TOP, d0, d1, OAK);
    for (let k = 0; k <= n; k += (k + 2 > n && k !== n) ? 1 : 2) {                     // uprights, stepping back with the shelves
      const e = Math.min(d1 - 0.012, Math.max(d0 + 0.012, d0 + k * bw));
      bx('env_wood', 0.06, 0.5, 0.53, 0.9, e - 0.012, e + 0.012, OAK2); bx('env_wood', 0.06, 0.43, 0.93, 1.27, e - 0.012, e + 0.012, OAK2); bx('env_wood', 0.06, 0.35, 1.3, TOP, e - 0.012, e + 0.012, OAK2);
    }
    for (const [y, dep] of [[0.93, 0.47], [1.3, 0.41], [TOP, 0.36]]) P.qh('env_glow', Math.min(A(dep - 0.05), A(dep - 0.03)), Math.max(A(dep - 0.05), A(dep - 0.03)), d0 + 0.03, d1 - 0.03, y - 0.029, false, WARM);   // light strip under each board
    TIERS.forEach(([y, dep], t) => {
      for (let i = 0; i < n; i++) {
        const k = plan[t][i % plan[t].length], e0 = d0 + i * bw + 0.025, e1 = d0 + (i + 1) * bw - 0.025, a0 = Math.min(A(0.09), A(dep - 0.02)), a1 = Math.max(A(0.09), A(dep - 0.02));
        tray(P, a0, a1, e0, e1, y, t === 1 ? OAK2 : DARK);
        fill(P, k, a0 + 0.015, a1 - 0.015, e0 + 0.015, e1 - 0.015, y + 0.012, r, yaw, { pile: !/shoku|baguette|campagne|salt|bagel/.test(k) && (t < 2 || k === 'oat') && r() < 0.7 });
        const em = (e0 + e1) / 2; printA(CARD(B[k][1]), em - 0.066, em + 0.066, y - 0.066, y + 0.021, A(dep + 0.0145), side ? -1 : 1);
      }
    });
    top(d0, d1, A, yaw);
  };
  const basket = (a, d, y, k, yaw, n = 3) => {               // baguettes / loaves standing in a wicker basket
    P.prop('wicker_basket_01', a, y, d, yaw, 0.85);
    if (k) for (let i = 0; i < n; i++) P.prop(B[k][0], a + (r() - 0.5) * 0.05, y + 0.045 + i * 0.012, d + (i - (n - 1) / 2) * 0.075, yaw + (r() - 0.5) * 0.2, B[k][2] * 0.9, null, 0.12);
  };
  if (okR) {
    shelf(0, 1.2, sEnd, [['croissant', 'curry', 'milk', 'pie', 'poppy', 'croissant', 'bagel', 'pretzel', 'salt'], ['pretzel', 'bagel', 'croissant', 'salt', 'curry', 'oat', 'milk', 'poppy', 'pie'], ['oat', 'poppy', 'pie', 'bagel', 'milk', 'pretzel', 'curry', 'salt', 'croissant']], (d0, d1, A, yaw) => {
      let d = d0 + 0.3; for (let i = 0; d < d1 - 0.2; i++, d += 0.52) {
        if (i % 3 === 0) basket(A(0.21), d, TOP, 'baguette', yaw + Math.PI / 2, 3);
        else if (i % 3 === 1) for (let j = 0; j < 8; j++) P.prop('jam', A(0.15 + (j >> 2) * 0.09), TOP, d - 0.15 + (j & 3) * 0.095, r() * 6);
        else P.prop('potted_plant_04', A(0.2), TOP, d, r() * 6, 1.15);
      }
    });
    printA(SHEET.croissant, 2.2, 2.72, 2.16, 2.853, 0.045, 1); printA(SHEET.loaf, 5.5, 6.02, 2.16, 2.853, 0.045, 1);
    printA(SHEET.name, 3.25, 5.0, 2.3, 2.723, 0.045, 1);
    for (const [d0, d1] of [[2.2, 2.72], [5.5, 6.02]]) frame(d0, d1, 2.16, 2.853, 0.03, 1);
  }
  function frame(d0, d1, y0, y1, a, f) {
    const b = (e0, e1, h0, h1) => P.box('env_wood', Math.min(a, a + f * 0.03), Math.max(a, a + f * 0.03), h0, h1, e0, e1, DARK), t = 0.022;
    b(d0 - t, d1 + t, y1, y1 + t); b(d0 - t, d1 + t, y0 - t, y0); b(d0 - t, d0, y0, y1); b(d1, d1 + t, y0, y1);
  }
  // ---- trays and tongs by the door ----
  if (okT) {
    const a0 = W - 0.5, a1 = W - 0.06, d0 = 1.08, d1 = 1.92;
    P.box('env_matte', a0 + 0.04, a1, 0, 0.08, d0 + 0.02, d1 - 0.02, INK); P.box('env_wood', a0, a1, 0.08, 0.78, d0, d1, OAK); P.box('env_wood', a0 - 0.02, a1, 0.78, 0.81, d0 - 0.02, d1 + 0.02, OAK2);
    for (let i = 0; i < 13; i++) { const j = (r() - 0.5) * 0.012, y = 0.81 + i * 0.017; P.box('env_wood', a0 + 0.05 + j, a1 - 0.05 + j, y, y + 0.007, d0 + 0.06, d0 + 0.42, i % 5 ? OAK2 : DARK); P.box('env_matte', a0 + 0.06 + j, a1 - 0.06 + j, y + 0.007, y + 0.017, d0 + 0.07 + j, d0 + 0.41 + j, [0.42, 0.3, 0.2]); }
    P.cyl('env_metal', W - 0.29, 0.81, 0.97, d1 - 0.2, 0.085, STEEL);
    for (let i = 0; i < 9; i++) { const t = i * 0.7, a = W - 0.29 + Math.cos(t) * 0.05, d = d1 - 0.2 + Math.sin(t) * 0.05; for (const s of [-1, 1]) P.geoT('env_metal', 'cyl6', a + s * 0.008, 0.83, d, t, 0.14, [0.0065, 0.27, 0.0025], [0.78, 0.78, 0.79]); }
    printA(SHEET.trays, d0 + 0.02, d1 - 0.02, 1.42, 1.695, W - 0.075, -1); frame(d0 + 0.02, d1 - 0.02, 1.42, 1.695, W - 0.05, -1);
  }
  // ---- left wall: loaves, then the milk fridge ----
  if (okL) {
    const f0 = sEnd - 1.3;
    shelf(1, 2.15, f0 - 0.04, [['shoku', 'campagne', 'baguette', 'shoku'], ['campagne', 'shoku', 'poppy', 'milk'], ['baguette', 'salt', 'oat', 'pretzel']], (d0, d1, A, yaw) => {
      let d = d0 + 0.3; for (let i = 0; d < d1 - 0.2; i++, d += 0.5) { if (i % 2) P.prop('potted_plant_04', A(0.2), TOP, d, r() * 6, 1.1); else basket(A(0.21), d, TOP, 'baguette', yaw + Math.PI / 2, 3); }
    });
    printA(SHEET.loaf, 2.75, 3.27, 2.16, 2.853, W - 0.045, -1); frame(2.75, 3.27, 2.16, 2.853, W - 0.03, -1);
    printA(SHEET.croissant, 3.55, 4.07, 2.16, 2.853, W - 0.045, -1); frame(3.55, 4.07, 2.16, 2.853, W - 0.03, -1);
    const a0 = W - 0.62, g = [0.93, 0.93, 0.92];           // fridge: white cabinet, lit, glass doors
    P.box('env_gloss', a0, W - 0.06, 0, 0.28, f0, sEnd, g); P.box('env_gloss', a0, W - 0.06, 1.72, 1.98, f0, sEnd, g); P.box('env_gloss', a0, W - 0.06, 0.28, 1.72, f0, f0 + 0.05, g); P.box('env_gloss', a0, W - 0.06, 0.28, 1.72, sEnd - 0.05, sEnd, g);
    P.qa('env_glow', f0 + 0.05, sEnd - 0.05, 0.28, 1.72, W - 0.08, -1, [0.95, 1, 1.02]); P.qh('env_glow', a0 + 0.03, a0 + 0.06, f0 + 0.06, sEnd - 0.06, 1.715, false, [2, 2.1, 2.15]);
    printA(SHEET.name, f0 + 0.18, sEnd - 0.18, 1.745, 1.955, a0 - 0.003, -1);
    for (let k = 0; k < 4; k++) {
      const y = 0.3 + k * 0.355; P.box('env_metal', a0 + 0.05, W - 0.1, y, y + 0.012, f0 + 0.05, sEnd - 0.05, [0.85, 0.86, 0.87]);
      for (let d = f0 + 0.11, i = 0; d < sEnd - 0.08; d += 0.088, i++) for (const row of [0, 1]) {
        const a = a0 + 0.1 + row * 0.11;
        if (k === 1 || k === 3) { P.geo('env_gloss', 'bottle', a, y + 0.012, d, 0, [0.1, 0.24, 0.1], k === 1 ? [0.97, 0.96, 0.93] : (i >> 2) % 3 === 0 ? [0.96, 0.62, 0.12] : (i >> 2) % 3 === 1 ? [0.62, 0.4, 0.25] : [0.95, 0.66, 0.68]); P.cyl('env_gloss', a, y + 0.245, y + 0.262, d, 0.017, k === 1 ? [0.15, 0.35, 0.75] : [0.9, 0.9, 0.88], 'cyl6'); }
        else { const c = (i >> 2) % 2 ? [0.2, 0.45, 0.8] : [0.82, 0.2, 0.2]; P.box('env_matte', a - 0.034, a + 0.034, y + 0.012, y + 0.1, d - 0.036, d + 0.036, k ? c : [0.96, 0.95, 0.92]); P.box('env_matte', a - 0.034, a + 0.034, y + 0.1, y + 0.2, d - 0.036, d + 0.036, k ? [0.97, 0.96, 0.94] : c); P.box('env_matte', a - 0.034, a + 0.034, y + 0.2, y + 0.225, d - 0.006, d + 0.006, WHITE); }
      }
    }
    const fm = (f0 + sEnd) / 2; P.qa('env_glass_case', f0 + 0.05, sEnd - 0.05, 0.3, 1.7, a0 + 0.004, -1, WHITE);
    for (const e of [f0 + 0.05, fm - 0.014, fm + 0.002, sEnd - 0.062]) P.box('env_metal', a0 - 0.006, a0 + 0.012, 0.3, 1.7, e, e + 0.012, [0.5, 0.51, 0.52]);
    for (const e of [fm - 0.07, fm + 0.055]) P.box('env_metal', a0 - 0.045, a0 - 0.03, 0.8, 1.3, e, e + 0.015, [0.4, 0.4, 0.41]);
  }
  // ---- islands: real tables (legs, lower shelf), a raised middle ----
  const table = (a0, a1, d0, d1) => {
    P.box('env_wood', a0, a1, 0.73, 0.77, d0, d1, OAK); P.box('env_wood', a0 + 0.03, a1 - 0.03, 0.65, 0.73, d0 + 0.03, d1 - 0.03, OAK2); P.box('env_wood', a0 + 0.04, a1 - 0.04, 0.17, 0.195, d0 + 0.04, d1 - 0.04, OAK2);
    for (const a of [a0 + 0.03, a1 - 0.09]) for (const d of [d0 + 0.03, d1 - 0.09]) P.box('env_wood', a, a + 0.06, 0, 0.73, d, d + 0.06, OAK2);
  };
  const sack = (a, y, d, rl) => {                                                     // a flour sack lying down, printed side out
    P.rbox('env_matte', a, y + 0.075, d, 0.4, 0.13, 0.27, rl, [0.5, 0.36, 0.21]); P.rbox('env_matte', a, y + 0.075, d, 0.43, 0.075, 0.24, rl, [0.47, 0.34, 0.2]); print(SHEET.flour, a - 0.13, a + 0.13, y + 0.02, y + 0.13, d - 0.137, -1);
  };
  const post = (a, d, uv, w, h, y = 1.28) => { P.cyl('env_metal', a, 0.77, y, d, 0.006, STEEL, 'cyl6'); P.box('env_matte', a - w / 2 - 0.006, a + w / 2 + 0.006, y - 0.006, y + h + 0.006, d - 0.006, d + 0.006, CREAM); print(uv, a - w / 2, a + w / 2, y, y + h, d - 0.0075, -1); print(uv, a - w / 2, a + w / 2, y, y + h, d + 0.0075, 1); };
  const cardFront = (k, a, y, d) => { P.box('env_metal', a - 0.03, a + 0.03, y, y + 0.006, d, d + 0.03, STEEL); print(CARD(B[k][1]), a - 0.066, a + 0.066, y + 0.006, y + 0.093, d); };
  if (okA) {
    const a0 = mid - 0.62, a1 = mid + 0.62, d0 = 1.75, d1 = 3.35; table(a0, a1, d0, d1);
    const u0 = 2.33, u1 = 2.79; P.box('env_wood', a0 + 0.05, a1 - 0.05, 0.77, 0.93, u0, u1, OAK2); P.box('env_wood', a0 + 0.04, a1 - 0.04, 0.93, 0.95, u0 - 0.01, u1 + 0.01, OAK);
    for (const [k, x0, x1, e0, e1, y, face] of [['melon', a0 + 0.03, mid - 0.01, d0 + 0.05, u0 - 0.02, 0.77, 1], ['matcha', mid + 0.01, a1 - 0.03, d0 + 0.05, u0 - 0.02, 0.77, 1], ['melon', a0 + 0.06, mid - 0.01, u0, u1, 0.95, 1], ['choco', mid + 0.01, a1 - 0.06, u0, u1, 0.95, 1], ['berry', a0 + 0.03, mid - 0.01, u1 + 0.02, d1 - 0.05, 0.77, 0], ['melon', mid + 0.01, a1 - 0.03, u1 + 0.02, d1 - 0.05, 0.77, 0]]) {
      tray(P, x0, x1, e0, e1, y); fill(P, k, x0 + 0.015, x1 - 0.015, e0 + 0.015, e1 - 0.015, y + 0.012, r, 0, { pile: k === 'melon', sold: 0.05 });
      if (face) cardFront(k, (x0 + x1) / 2, y, e0 - 0.036);
      else { const d = e1 + 0.012, a = (x0 + x1) / 2; P.box('env_metal', a - 0.03, a + 0.03, y, y + 0.006, d, d + 0.024, STEEL); print(CARD(B[k][1]), a - 0.066, a + 0.066, y + 0.006, y + 0.093, d + 0.024, 1); }
    }
    post(mid, (u0 + u1) / 2, SHEET.next, 0.44, 0.151, 1.32);
    sack(a0 + 0.32, 0.195, d0 + 0.3, 0.1); sack(a0 + 0.34, 0.325, d0 + 0.31, -0.06); sack(a1 - 0.34, 0.195, d0 + 0.32, 1.5); basket(a1 - 0.3, d1 - 0.35, 0.195, null, 0.2); basket(a0 + 0.3, d1 - 0.35, 0.195, null, 1.4); P.prop('cardboard_box_01', mid, 0.195, 2.55, 0.1, 0.85);
    for (const d of [2.05, 3.05]) pendant(P, mid, d, 2.12, H, [0.16, 0.15, 0.14], 0.2);
  }
  if (okB) {
    const a0 = mid - 0.55, a1 = mid + 0.55, d0 = D - 3.95, d1 = D - 3.15; table(a0, a1, d0, d1);
    [['croissant', a0 + 0.03, mid - 0.19], ['pie', mid - 0.17, mid + 0.17], ['curry', mid + 0.19, a1 - 0.03]].forEach(([k, x0, x1]) => { tray(P, x0, x1, d0 + 0.05, d1 - 0.05, 0.77, OAK2); fill(P, k, x0 + 0.015, x1 - 0.015, d0 + 0.065, d1 - 0.065, 0.782, r, 0, { pile: k === 'croissant', yaw: k === 'croissant' ? 0.12 : undefined }); cardFront(k, (x0 + x1) / 2, 0.77, d0 + 0.012); });
    sack(mid - 0.22, 0.195, d0 + 0.4, 0.05); basket(mid + 0.28, d0 + 0.4, 0.195, null, 0.1);
    pendant(P, mid, (d0 + d1) / 2, 2.12, H, [0.16, 0.15, 0.14], 0.2);
  }
  // ---- counter: slats, stone top, till, pastry case, paper bags ----
  if (okC) {
    const a0 = 1.05, a1 = W - 0.05;
    P.box('env_matte', a0 + 0.03, a1, 0, 0.92, cd0 + 0.03, cd1, [0.3, 0.22, 0.16]);
    for (let a = a0 + 0.02; a < a1 - 0.03; a += 0.062) P.box('env_wood', a, a + 0.04, 0.09, 0.92, cd0 + 0.004, cd0 + 0.03, OAK, 'nsew');
    for (let d = cd0 + 0.04; d < cd1 - 0.03; d += 0.062) P.box('env_wood', a0 + 0.004, a0 + 0.03, 0.09, 0.92, d, d + 0.04, OAK, 'nsew');
    P.box('env_matte', a0 + 0.05, a1, 0, 0.09, cd0 + 0.05, cd1, INK); P.box('env_gloss', a0 - 0.02, a1, 0.92, 0.955, cd0 - 0.03, cd1 + 0.02, [0.82, 0.8, 0.76]);
    print(SHEET.logo, a0 + 0.55, a0 + 0.93, 0.33, 0.71, cd0 - 0.001);
    const c0 = W - 1.75, c1 = W - 0.2, e0 = cd0 + 0.02, e1 = cd1 - 0.1;                 // pastry case
    P.box('env_metal', c0, c1, 0.955, 0.975, e0, e1, [0.4, 0.4, 0.41]); P.box('env_metal', c0, c1, 1.31, 1.335, e0, e1, [0.4, 0.4, 0.41]);
    P.qd('env_glass_case', c0, c1, 0.975, 1.31, e0, -1, WHITE); P.qa('env_glass_case', e0, e1, 0.975, 1.31, c0, -1, WHITE); P.qa('env_glass_case', e0, e1, 0.975, 1.31, c1, 1, WHITE);
    P.box('env_metal', c0 + 0.02, c1 - 0.02, 1.14, 1.147, e0 + 0.12, e1 - 0.02, [0.8, 0.82, 0.83]); P.qh('env_glow', c0 + 0.05, c1 - 0.05, e0 + 0.03, e0 + 0.05, 1.308, false, WARM);
    const m = (c0 + c1) / 2; for (const [k, x0, x1, y] of [['pie', c0, m, 0.977], ['campagne', m, c1, 0.977], ['berry', c0, m, 1.149], ['matcha', m, c1, 1.149]]) { fill(P, k, x0 + 0.05, x1 - 0.05, e0 + (y > 1 ? 0.15 : 0.05), e1 - 0.04, y, r); print(CARD(B[k][1]), (x0 + x1) / 2 - 0.05, (x0 + x1) / 2 + 0.05, y, y + 0.065, e0 + (y > 1 ? 0.125 : 0.025)); }
    const t = mid - 0.55;                                                             // till: tilted screen, card reader, cash tray
    P.box('env_gloss', t - 0.17, t + 0.17, 0.955, 1.01, cd0 + 0.2, cd0 + 0.5, [0.93, 0.93, 0.92]); P.box('env_gloss', t - 0.15, t + 0.15, 1.05, 1.26, cd0 + 0.33, cd0 + 0.35, INK); P.qd('env_glow', t - 0.138, t + 0.138, 1.062, 1.248, cd0 + 0.352, 1, [0.55, 0.62, 0.66]); P.box('env_metal', t - 0.02, t + 0.02, 1.0, 1.08, cd0 + 0.35, cd0 + 0.37, STEEL);
    P.box('env_gloss', t + 0.27, t + 0.35, 0.955, 0.985, cd0 + 0.08, cd0 + 0.23, INK); P.box('env_gloss', t - 0.14, t + 0.1, 0.955, 0.967, cd0 + 0.03, cd0 + 0.17, [0.2, 0.32, 0.5]);
    for (let i = 0; i < 3; i++) P.box('env_matte', a0 + 0.12 + i * 0.012, a0 + 0.34 + i * 0.012, 0.955, 1.27 - i * 0.012, cd0 + 0.18 + i * 0.045, cd0 + 0.21 + i * 0.045, [0.72, 0.56, 0.37]);
    print(SHEET.logo, a0 + 0.175, a0 + 0.285, 1.07, 1.18, cd0 + 0.178); P.prop('potted_plant_04', a0 + 0.5, 0.955, cd0 + 0.35, 1, 0.9);
    for (let i = 0; i < 4; i++) P.prop('jam', t + 0.5 + (i & 1) * 0.085, 0.955, cd0 + 0.12 + (i >> 1) * 0.085, r() * 6);
  }
  // ---- lightbox over the counter, menu boards on the tiles ----
  {
    const w = Math.min(3.1, W - 2.2), h = w * 0.375, y0 = 2.14, d = cd0 + 0.25;
    P.box('env_wood', mid - w / 2 - 0.035, mid + w / 2 + 0.035, y0 - 0.035, y0 + h + 0.035, d, d + 0.07, DARK); P.qd('shop_print_lit', mid - w / 2, mid + w / 2, y0, y0 + h, d - 0.004, -1, WHITE, SHEET.hero);
    for (const a of [mid - w / 2 + 0.2, mid + w / 2 - 0.2]) P.box('env_metal', a - 0.006, a + 0.006, y0 + h + 0.03, H, d + 0.03, d + 0.042, INK);
    const m0 = 2.1, mw = Math.min(1.12, (W - 0.15 - m0) / 3 - 0.05), mh = mw * 0.61;
    SHEET.menu.forEach((uv, i) => { const a = W - 0.12 - (i + 1) * mw - i * 0.05; P.box('env_wood', a - 0.012, a + mw + 0.012, 1.34 - 0.012, 1.34 + mh + 0.012, D - 0.085, D - 0.056, DARK); print(uv, a, a + mw, 1.34, 1.34 + mh, D - 0.087); });
  }
  // ---- behind the counter: deck oven, cooling rack, worktop ----
  {
    const a0 = 0.08, a1 = 1.32, d0 = D - 0.72;
    P.box('env_metal', a0, a1, 0.12, 1.78, d0, D - 0.07, [0.62, 0.63, 0.64]); P.box('env_matte', a0 + 0.05, a1 - 0.05, 0, 0.12, d0 + 0.05, D - 0.07, INK);
    for (let k = 0; k < 3; k++) {
      const y = 0.4 + k * 0.42; P.box('env_metal', a0 + 0.03, a1 - 0.2, y, y + 0.36, d0 - 0.018, d0, [0.5, 0.51, 0.52]); P.qd('env_gloss', a0 + 0.12, a1 - 0.3, y + 0.1, y + 0.27, d0 - 0.02, -1, [0.05, 0.03, 0.02]); P.qd('env_glow', a0 + 0.14, a1 - 0.32, y + 0.12, y + 0.25, d0 - 0.0215, -1, k === 2 ? [0.16, 0.06, 0.02] : [1.25, 0.5, 0.13]);
      P.box('env_metal', a0 + 0.1, a1 - 0.28, y + 0.305, y + 0.325, d0 - 0.065, d0 - 0.045, [0.85, 0.85, 0.86]); for (const a of [a0 + 0.12, a1 - 0.31]) P.box('env_metal', a, a + 0.012, y + 0.31, y + 0.32, d0 - 0.05, d0 - 0.018, STEEL);
      P.box('env_matte', a1 - 0.17, a1 - 0.03, y + 0.03, y + 0.33, d0 - 0.006, d0, INK); P.qd('env_glow', a1 - 0.15, a1 - 0.06, y + 0.24, y + 0.29, d0 - 0.008, -1, [1.5, 0.25, 0.08]); for (const h of [0.1, 0.17]) P.box('env_gloss', a1 - 0.12, a1 - 0.08, y + h, y + h + 0.04, d0 - 0.022, d0 - 0.006, [0.75, 0.75, 0.75]);
    }
    P.box('env_metal', a0 - 0.02, a1 + 0.03, 2.1, 2.42, d0 - 0.08, D - 0.03, [0.7, 0.71, 0.72]); P.box('env_metal', a0 + 0.35, a1 - 0.35, 2.42, H, d0 + 0.12, D - 0.1, [0.6, 0.61, 0.62]);      // hood + duct
    const b0 = 1.42, b1 = 1.92, e0 = D - 0.66, e1 = D - 0.1;                              // rack
    for (const a of [b0, b1 - 0.02]) for (const d of [e0, e1 - 0.02]) { P.box('env_metal', a, a + 0.02, 0.08, 1.72, d, d + 0.02, STEEL); P.geo('env_matte', 'sphere', a + 0.01, 0.045, d + 0.01, 0, 0.042, INK); }
    for (let k = 0; k < 8; k++) { const y = 0.24 + k * 0.19; P.box('env_metal', b0 + 0.02, b1 - 0.02, y, y + 0.012, e0 + 0.01, e1 - 0.01, [0.3, 0.3, 0.31]); fill(P, ['melon', 'melon', 'croissant', 'melon', 'curry', 'milk', 'melon', 'poppy'][k], b0 + 0.03, b1 - 0.03, e0 + 0.03, e1 - 0.03, y + 0.013, r, 0, { sold: 0.12 }); }
    P.box('env_metal', 2.05, W - 0.08, 0.85, 0.89, D - 0.42, D - 0.06, [0.72, 0.73, 0.74]); P.box('env_wood', 2.05, W - 0.08, 0, 0.85, D - 0.38, D - 0.06, OAK2);
    for (let i = 0; i < 4; i++) fill(P, 'shoku', W - 1.75 + i * 0.2, W - 1.56 + i * 0.2, D - 0.36, D - 0.12, 0.89, () => 0.5, Math.PI / 2, { sold: 0 });
    P.prop('wooden_cutting_board', 2.75, 0.89, D - 0.25, 0.1); P.prop('baguette', 2.75, 0.93, D - 0.25, 0.3); sack(3.55, 0.89, D - 0.24, 0); sack(3.56, 1.02, D - 0.24, 0.08); P.prop('jam', 2.25, 0.89, D - 0.2, 0); P.prop('jam', 2.36, 0.89, D - 0.22, 2);
  }
  // ---- track lights over the shelves ----
  for (const side of [0, 1]) {
    const a = side ? W - 1.0 : 1.0, dir = side ? 1 : -1; P.box('env_matte', a - 0.018, a + 0.018, H - 0.05, H - 0.02, 1.2, sEnd, INK);
    for (let d = 1.6; d < sEnd; d += 1.05) { P.box('env_matte', a - 0.012, a + 0.012, H - 0.14, H - 0.04, d - 0.012, d + 0.012, INK); P.geoT('env_matte', 'cyl', a + dir * 0.05, H - 0.31, d, dir > 0 ? Math.PI / 2 : -Math.PI / 2, -0.5, [0.045, 0.19, 0.045], INK); P.qh('env_glow', a + dir * 0.05 - 0.03, a + dir * 0.05 + 0.03, d - 0.03, d + 0.03, H - 0.315, false, [3, 2.5, 1.9]); }
  }
  // ---- the two corners by the entrance ----
  { const a = W - 0.5, d = 0.55; P.box('env_wood', a - 0.31, a + 0.31, 0.06, 1.0, d, d + 0.03, OAK2); print(SHEET.chalk, a - 0.29, a + 0.29, 0.12, 0.99, d - 0.002); P.box('env_wood', a - 0.31, a - 0.27, 0, 0.9, d + 0.2, d + 0.23, OAK2); P.box('env_wood', a + 0.27, a + 0.31, 0, 0.9, d + 0.2, d + 0.23, OAK2); P.box('env_wood', a - 0.31, a + 0.31, 0.86, 0.9, d + 0.03, d + 0.22, OAK2); }
  { const a = 0.5, d = 0.6; P.cyl('env_matte', a, 0, 0.42, d, 0.19, [0.85, 0.82, 0.76]); P.prop('potted_plant_04', a, 0.26, d, 0.6, 3.1); }
}
