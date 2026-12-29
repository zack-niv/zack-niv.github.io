// =============================================================================
// ?look=props: Tempura Daikichi, where Aya waits. Made by hand: a pale cypress counter in two runs, the chefs' copper pots under a copper hood behind it,
// paper lamps, plaster walls with cypress posts, a wall of sake and ceramics, handwritten strips with the day's catch.
// Every obstacle, stool, chef and place in the queue is INTERIOR['key:tempura_great'] in shopbuild.js, which runs first and draws nothing here;
// the numbers below repeat its layout (a 0..12 along the front, d 0..11 into the room, counter top 1.04).
// =============================================================================

import { props } from '../../render/props.js?v=8566995';
import { HINOKI, CEDAR, WALNUT, OAK, PLASTER, GRANITE, LINEN, TILE, STONE, WASHI, BOARDS } from '../../render/dinemat.js?v=8566995';
import { sd, sa, sh, sb, turned, letters, glow, drum, stool, chair, tableTop, place, cup, sticks, bottle, printA, print, TOKKURI } from './dinekit.js?v=8566995';

const CYP = [0.78, 0.63, 0.43], CYP2 = [0.66, 0.51, 0.33], POST = [0.5, 0.37, 0.23], SMOKE = [0.1, 0.057, 0.034], CLAY = [0.68, 0.62, 0.51], IRON = [0.03, 0.028, 0.027], COPPER = [0.62, 0.3, 0.16], NAVY = [0.03, 0.045, 0.1];

export function daikichi(S, F, P) {
  const W = S.W, H = S.ceil - 0.02, B = 11, r = S.r2, low = props.low, k = S.k;
  if (!F.isNull) shell(F, W, H, B);
  if (P.isNull) return;
  const runs = [[1.0, W / 2 - 0.9], [W / 2 + 0.9, W - 1]], Y = 1.04;
  for (const [a0, a1] of runs) {
    // the counter: one thick cypress plank, a front of upright boards, a foot rail, a low step on the chef's side
    for (const [d0, d1, t] of [[5.18, 5.452, 1], [5.4535, 5.726, 0.95], [5.7275, 6.0, 1.03]]) sb(P, HINOKI, CYP.map(v => v * t), a0 - 0.05, a1 + 0.05, Y - 0.07, Y, d0, d1, d0 < 5.2 ? 'newtb' : 'ewtb', 0);      // three long planks
    { const n = Math.round((a1 - a0) / (low ? 0.2 : 0.137)), w = (a1 - a0) / n; for (let i = 0; i < n; i++) sd(P, HINOKI, CYP2.map(v => v * (0.93 + 0.14 * r())), a0 + i * w + 0.001, a0 + (i + 1) * w - 0.001, 0.1, Y - 0.07, 5.4, -1, 1); sb(P, HINOKI, CYP2, a0, a1, 0.1, Y - 0.07, 5.4015, 6.1, 'nsew', 1); } sb(P, STONE, IRON, a0 + 0.02, a1 - 0.02, 0, 0.1, 5.46, 6.08, 'nsew');
    for (let a = a0 + 0.02; a <= a1; a += (a1 - a0 - 0.04) / 3) sb(P, HINOKI, CYP2, a - 0.02, a + 0.02, 0.1, Y - 0.07, 5.375, 5.4, 'new', 1); sb(P, OAK, CYP2, a0, a1, 0.2, 0.235, 5.3, 5.335, 'nstb', 0);
    sb(P, HINOKI, CYP2, a0, a1, Y, Y + 0.14, 5.98, 6.1, 'nsew', 0); sb(P, HINOKI, CYP, a0 - 0.03, a1 + 0.03, Y + 0.14, Y + 0.165, 5.94, 6.14, 'nsewtb', 0); glow(P, a0 + 0.08, a1 - 0.08, 5.35, 5.365, Y - 0.0705, [2.2, 1.45, 0.75]); glow(P, a0 + 0.05, a1 - 0.05, 5.96, 5.972, Y + 0.139, [1.8, 1.25, 0.7]);
    // on the step: what is fried today
    const goods = ['renkon', 'imo', 'kabocha', 'shiso']; let a = a0 + 0.35, j = 0;
    while (a < a1 - 0.3) { const t = j++ % 5; if (t === 0) basket(P, a, Y + 0.165, 6.04, r, goods, 0); else if (t === 1) P.prop('d_tsuyu', a, Y + 0.165, 6.04, r() * 6, 0.9); else if (t === 2) basket(P, a, Y + 0.165, 6.04, r, goods, 2); else if (t === 3) { for (let i = 0; i < 2; i++) turned(P, 'env_gloss', a + i * 0.09, Y + 0.165, 6.03 + i * 0.02, TOKKURI, i ? [0.09, 0.12, 0.19] : [0.62, 0.6, 0.53], 12); } else { P.prop('lime', a, Y + 0.165, 6.03, 1, 1); P.prop('lime', a + 0.07, Y + 0.165, 6.05, 2.4, 0.95); P.prop('ginger', a + 0.2, Y + 0.17, 6.04, 0.4, 0.8, null, 1.5); } a += 0.46; }
    // places: every stool has its mat, cup and chopsticks; some guests are eating. The two nearest the door stay clear: lunch is served there (game/lunch.js)
    for (let q = a0 + 0.55, i = 0; q < a1 - 0.3; q += 0.82, i++) {
      stool(P, q, 4.85, { wood: [OAK, CYP2] }, 0.584, NAVY); if (a0 > 6 && i < 2) { cup(P, q + 0.27, Y, 5.72); continue; }
      const t = [0, 2, 1, 0, 0, 0, 1, 2][i + (a0 > 6 ? 4 : 0)];
      if (t < 2) place(P, t ? 'tendon' : 'tempura', q, Y, 5.42, 0, 1, r, true); else { sb(P, LINEN, [0.42, 0.38, 0.3], q - 0.2, q + 0.2, Y, Y + 0.003, 5.27, 5.56, 't'); sticks(P, q, Y + 0.004, 5.31); P.prop('d_tsuyu', q + 0.1, Y + 0.004, 5.5, 1, 0.9); }
      cup(P, q + 0.27, Y, 5.62, i % 2 ? [0.3, 0.33, 0.27] : [0.42, 0.36, 0.26]);
    }
  }
  // paper lamps over the counter, hung from a dark beam
  sb(P, OAK, SMOKE, 0.02, W - 0.02, 2.96, 3.1, 5.62, 5.78, 'nsb', 0); for (let a = 1.8; a < W - 1.2; a += 1.65) drum(P, a, 2.0, 5.7, 2.96, 0.17, 0.26, [1.7, 1.28, 0.78]);
  // the chefs' side: two stations with a copper pot of oil, a rack of tempura just out of it, flour, batter; a copper hood over each
  for (const a of [3, W - 3]) {
    P.box('env_metal', a - 0.7, a + 0.7, 0.1, 0.86, 7.12, 7.95, [0.5, 0.5, 0.49], 'nsew'); P.box('env_metal', a - 0.72, a + 0.72, 0.86, 0.905, 7.08, 7.97, [0.7, 0.7, 0.69], 'nsewt'); for (const x of [-0.35, 0.35]) P.box('env_metal', a + x - 0.12, a + x + 0.12, 0.72, 0.735, 7.1, 7.12, [0.75, 0.75, 0.74], 'ntb');
    turned(P, 'env_matte', a - 0.27, 0.905, 7.5, [[0.19, 0], [0.19, 0.045], [0, 0.045]], IRON, 14); turned(P, 'env_metal', a - 0.27, 0.95, 7.5, [[0.13, 0], [0.225, 0.03], [0.255, 0.1], [0.26, 0.155], [0.275, 0.16], [0.272, 0.166], [0.25, 0.16], [0.243, 0.1], [0, 0.098]], COPPER, 24); turned(P, 'env_gloss', a - 0.27, 1.05, 7.5, [[0.246, 0], [0, 0.0006]], [0.52, 0.29, 0.055], 20);
    for (const [t, x, z, y] of [['t_ebi', -0.36, 7.44, 0.2], ['t_ebi2', -0.2, 7.58, 1.6], ['t_renkon', -0.24, 7.4, 0], ['t_kisu', -0.33, 7.6, 2.4]]) P.prop(t, a + x, 1.043, z, y, 1);
    P.box('env_metal', a + 0.06, a + 0.62, 0.905, 0.915, 7.18, 7.5, [0.6, 0.6, 0.58], 'nsewt'); for (let i = 0; i < (low ? 8 : 16); i++) P.box('env_metal', a + 0.07, a + 0.61, 0.932, 0.935, 7.2 + i * 0.28 / (low ? 7 : 15) - 0.0015, 7.2 + i * 0.28 / (low ? 7 : 15) + 0.0015, [0.75, 0.75, 0.73], 'tn');
    [['t_ebi', 0.14, 7.28, 1.3], ['t_ebi2', 0.21, 7.34, 1.45], ['t_ebi', 0.28, 7.29, 1.7], ['t_kisu', 0.37, 7.33, 1.2], ['t_kabocha', 0.46, 7.27, 0.3], ['t_renkon', 0.52, 7.38, 0], ['t_shiso', 0.44, 7.42, 2], ['t_imo', 0.33, 7.44, 0]].forEach(([t, x, z, y]) => P.prop(t, a + x, 0.936, z, y, 1)); for (const [x, z, y] of [[0.14, 7.28, 1.3], [0.28, 7.29, 1.7]]) P.prop('t_tail', a + x + Math.cos(y) * 0.066, 0.943, z - Math.sin(y) * 0.066, y, 1);
    P.prop('pan_copper', a + 0.42, 0.905, 7.72, 1.5, 0.9); P.prop('bowl_wood', a + 0.12, 0.905, 7.68, 0.4, 1.3); turned(P, 'env_matte', a + 0.12, 0.96, 7.68, [[0.075, 0], [0.04, 0.03], [0, 0.036]], [0.86, 0.82, 0.72], 12);
    // hood: a truncated pyramid of hammered copper, lamps under it
    const y0 = 2.26, y1 = 2.72, q = (A, B2, C, D) => P.gb.quad('env_metal', ...[A, B2, C, D].map(([u, y, d]) => P.f.p(u, y, d)), { col: COPPER.map(v => v * 0.75) }), o = [a - 0.82, a + 0.82, 7.0, 8.05], i = [a - 0.34, a + 0.34, 7.3, 7.75];
    P.box('env_metal', o[0], o[1], y0 - 0.09, y0, o[2], o[3], COPPER, 'nsew'); q([o[1], y0, o[2]], [o[0], y0, o[2]], [i[0], y1, i[2]], [i[1], y1, i[2]]); q([o[0], y0, o[2]], [o[0], y0, o[3]], [i[0], y1, i[3]], [i[0], y1, i[2]]); q([o[1], y0, o[3]], [o[1], y0, o[2]], [i[1], y1, i[2]], [i[1], y1, i[3]]); q([o[0], y0, o[3]], [o[1], y0, o[3]], [i[1], y1, i[3]], [i[0], y1, i[3]]); P.box('env_metal', i[0], i[1], y1, H, i[2], i[3], COPPER.map(v => v * 0.6), 'nsew');
    P.qh('env_matte', o[0], o[1], o[2], o[3], y0 - 0.02, false, IRON); for (const x of [-0.4, 0.4]) glow(P, a + x - 0.05, a + x + 0.05, 7.45, 7.55, y0 - 0.03, [3.4, 2.6, 1.7]);
  }
  backWall(S, P, W, B, H, r, low);
  // two tables on each side of the door
  for (const [a, d] of [[1.7, 1.7], [1.7, 3.3], [W - 1.7, 1.7], [W - 1.7, 3.3]]) {
    tableTop(P, OAK, CYP2, a - 0.33, a + 0.33, d - 0.33, d + 0.33, 0.74); for (const f of [-1, 1]) { chair(P, a, d + f * 0.62, -f, { wood: [OAK, CYP2] }, NAVY); if (r() < 0.55) P.prop('d_' + (r() < 0.6 ? 'tempura' : 'soba'), a, 0.74, d + f * 0.14, r() * 6, 0.86); cup(P, a + 0.24, 0.74, d + f * 0.2); sticks(P, a - 0.03, 0.74, d + f * 0.29); }
  }
  // a branch in a tall jar by the window; ceramics on a ledge along the side walls
  turned(P, 'env_gloss', W - 0.5, 0, 0.6, [[0, 0], [0.12, 0], [0.19, 0.12], [0.2, 0.26], [0.12, 0.42], [0.085, 0.46], [0.1, 0.5], [0.08, 0.49]], [0.1, 0.085, 0.07], 18); P.prop('potted_plant_04', W - 0.5, 0.42, 0.6, 1, 2.6);
  for (const [a, f] of [[0.05, 1], [W - 0.05, -1]]) { for (const d of [1.2, 3.35]) printA(P, 'strips', d, d + 1.55, 1.42, 1.99, a + f * 0.004, f); }
}
function basket(P, a, y, d, r, goods, o) { turned(P, 'dine_surf', a, y, d, [[0, 0.004], [0.1, 0.004], [0.115, 0.03], [0.108, 0.03], [0.095, 0.01], [0, 0.01]], [0.5, 0.36, 0.2], 16, LINEN); for (let i = 0; i < 4; i++) { const t = i * 1.7 + o; P.prop(i === 3 ? 'sweet_potato' : 't_' + goods[(i + o) % 4], a + Math.cos(t) * 0.05, y + 0.011 + i * 0.006, d + Math.sin(t) * 0.035, t, 0.8, null, i === 3 ? 1.5 : 0.25); } }

// the wall behind the chefs: cypress shelves lit from below, sake, bowls; the curtain to the back kitchen in the middle, strips with the menu above it
function backWall(S, P, W, B, H, r, low) {
  const m = W / 2; sb(P, OAK, SMOKE, 0.3, W - 0.3, 0.08, 0.93, B - 0.55, B, 'new', 1); sb(P, HINOKI, CYP2, 0.25, W - 0.25, 0.93, 0.98, B - 0.6, B, 'nt', 0); for (let a = 0.95; a < W - 0.5; a += 0.65) sb(P, OAK, IRON, a - 0.003, a + 0.003, 0.08, 0.93, B - 0.553, B - 0.55, 'n');
  for (const [a0, a1] of [[0.55, m - 0.85], [m + 0.85, W - 0.55]]) {
    for (const a of [a0, (a0 + a1) / 2, a1]) sb(P, OAK, CYP2, a - 0.02, a + 0.02, 0.98, 2.5, B - 0.3, B - 0.02, 'new', 1); sb(P, HINOKI, CYP2, a0 - 0.02, a1 + 0.02, 2.46, 2.5, B - 0.31, B, 'nsewtb', 0);
    for (const y of [1.4, 1.93]) { sb(P, HINOKI, CYP, a0, a1, y - 0.03, y, B - 0.3, B - 0.02, 'nbt', 0); glow(P, a0 + 0.04, a1 - 0.04, B - 0.29, B - 0.275, y - 0.0305, [2.4, 1.65, 0.9]); } glow(P, a0 + 0.04, a1 - 0.04, B - 0.29, B - 0.275, 2.459, [2.4, 1.65, 0.9]);
    for (let a = a0 + 0.12; a < a1 - 0.08; a += (low ? 0.18 : 0.128) + r() * 0.02) if (Math.abs(a - (a0 + a1) / 2) > 0.09) bottle(P, a, 1.93, B - 0.16, r);
    for (let a = a0 + 0.16; a < a1 - 0.1; a += 0.21) { if (Math.abs(a - (a0 + a1) / 2) < 0.1) continue; const t = r(), c = [[0.64, 0.62, 0.56], [0.055, 0.085, 0.17], [0.28, 0.2, 0.13], [0.36, 0.42, 0.36]][Math.floor(r() * 4)];
      if (t < 0.55) for (let i = 0; i < 3 + r() * 3; i++) turned(P, 'env_gloss', a, 1.4 + i * 0.024, B - 0.16, [[0.032, 0], [0.036, 0.012], [0.07, 0.045], [0.066, 0.045], [0.02, 0.014]], c, 12); else if (t < 0.75) turned(P, 'env_gloss', a, 1.4, B - 0.16, TOKKURI.map(([x, y]) => [x * 1.5, y * 1.5]), c, 12); else if (t < 0.88) P.prop('pot_clay', a, 1.4, B - 0.17, r() * 6, 0.62); else P.prop('bowl_wood', a, 1.4, B - 0.16, 1, 1.1); }
    for (let a = a0 + 0.3; a < a1 - 0.2; a += 0.55) { const t = r(); if (t < 0.35) P.prop('pot_copper', a, 0.98, B - 0.3, r() * 6, 0.9); else if (t < 0.6) P.prop('pot_clay', a, 0.98, B - 0.3, r() * 6, 0.9); else if (t < 0.8) P.prop('d_rice', a, 0.98, B - 0.3, r() * 6, 1); else P.prop('jug_metal', a, 0.98, B - 0.3, r() * 6, 0.9); }
    print(P, 'strips', (a0 + a1) / 2 - 1.0, (a0 + a1) / 2 + 1.0, 2.52, 3.22, B - 0.03);
  }
  // doorway
  P.qd('env_matte', m - 0.56, m + 0.56, 0, 2.1, B - 0.012, -1, [0.05, 0.034, 0.022]); for (const a of [m - 0.6, m + 0.6]) sb(P, OAK, POST, a - 0.05, a + 0.05, 0, 2.2, B - 0.62, B, 'new', 1); sb(P, OAK, POST, m - 0.75, m + 0.75, 2.12, 2.24, B - 0.64, B, 'newtb', 0);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) { const a0 = m - 0.52 + i * 0.525 + j * 0.128, z = (n) => B - 0.6 + 0.014 * Math.sin(n * 2 + i); const u = (s, y) => [256 * LINEN + 128 + s / 0.8, y / 0.8]; P.gb.quad('dine_surf', P.f.p(a0 + 0.128, 1.02, z(j + 1)), P.f.p(a0, 1.02, z(j)), P.f.p(a0, 2.1, z(j)), P.f.p(a0 + 0.128, 2.1, z(j + 1)), { col: NAVY, uv: [u(a0 + 0.128, 1.02), u(a0, 1.02), u(a0, 2.1), u(a0 + 0.128, 2.1)] }); }
  letters(S, P, 'w:tempura', 'b', m, 1.62, B - 0.622, 0.24, 0.8, { dep: 0, col: [0.82, 0.78, 0.7] });
}

function shell(P, W, H, B) {
  sh(P, GRANITE, [0.15, 0.138, 0.122], 0.02, W - 0.02, 0.02, 6.1, 0.008, true); sh(P, BOARDS, [0.1, 0.075, 0.055], 0.02, W - 0.02, 6.1, B, 0.008, true, 0);
  sd(P, PLASTER, CLAY, 0, W, 0, H, B - 0.005);
  for (const [a, f, x] of [[0.02, 1, 0], [W - 0.02, -1, 1]]) {
    sa(P, PLASTER, CLAY, 0.5, B, 0, H, a, f); const q = (o) => x ? W - o : o, b = (l, c, o0, o1, y0, y1, d0, d1, F, g) => sb(P, l, c, Math.min(q(o0), q(o1)), Math.max(q(o0), q(o1)), y0, y1, d0, d1, F.replace('I', x ? 'w' : 'e'), g);
    b(CEDAR, POST, 0.02, 0.035, 0.1, 0.9, 0.55, B, 'I', 1); b(OAK, CYP2, 0.02, 0.055, 0.9, 0.94, 0.55, B, 'Itb', 0); b(OAK, SMOKE, 0.02, 0.04, 0, 0.1, 0.55, B, 'It', 0); b(OAK, CYP2, 0.02, 0.05, 2.25, 2.33, 0.55, B, 'Itb', 0);
    for (const d of [0.62, 3.05, 5.7, 8.3, 10.92]) b(OAK, POST, 0.02, 0.09, 0, H, d - 0.06, d + 0.06, 'nsI', 1);
  }
  // ceiling: cypress boards between battens, lower and darker over the chefs
  sh(P, HINOKI, [0.6, 0.47, 0.32], 0.02, W - 0.02, 0.1, 6.4, H + 0.01, false, 1); for (let d = 0.9; d < 6.3; d += 0.92) sb(P, OAK, POST, 0.02, W - 0.02, H - 0.045, H + 0.01, d - 0.022, d + 0.022, 'nsb', 0); for (const a of [W / 3, 2 * W / 3]) sb(P, OAK, SMOKE, a - 0.07, a + 0.07, H - 0.13, H, 0.5, 6.4, 'ewb', 1);
  sb(P, OAK, SMOKE, 0.02, W - 0.02, H - 0.26, H, 6.36, 6.46, 'nsb', 0); sh(P, PLASTER, [0.2, 0.17, 0.14], 0.02, W - 0.02, 6.46, B, H - 0.01, false);
  for (const d of [1.7, 3.35, 4.6]) for (let a = 1.7; a < W - 1; a += 2.15) { P.qh('env_matte', a - 0.055, a + 0.055, d - 0.055, d + 0.055, H - 0.047, false, IRON); glow(P, a - 0.034, a + 0.034, d - 0.034, d + 0.034, H - 0.05, [3.8, 2.8, 1.7]); }
  for (const d of [6.8, 9.8]) for (let a = 1.5; a < W - 1; a += 1.8) glow(P, a - 0.034, a + 0.034, d - 0.034, d + 0.034, H - 0.014, [3.6, 2.8, 1.9]);
}
