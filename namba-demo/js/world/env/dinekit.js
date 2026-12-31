// =============================================================================
// ?look=props: the restaurants of Namba Parks 6F as one family.
//
//   front    a facade in one of eight house styles (plaster and cypress, charred cedar, stone, red ochre, indigo, green tile…): eave, raised name,
//            cloth curtain, lattice, a lit case with the real dishes, a menu on a stand
//   inside   four rooms: counter (sushi, noodles), booth (western food, curry), tavern (izakaya), grill (yakiniku, okonomiyaki)
//   Tempura Daikichi has its own room: daikichi.js
//
// The corridor side (glass, door, cases, stands, waiting chairs, places in the queue) is decided by shopbuild.js exactly as before: it runs with
// painters that draw nothing (muted), and this file draws where it decided. Dishes and pots = props (assets/props/tools/pack_dine.py),
// names = assets/props/tools/signs_dine.js, surfaces = render/dinemat.js.
// =============================================================================
import * as THREE from 'three';
import { NullPainter, Painter, STUB_REGION, WHITE } from './kit.js?v=1cbbb27';
import { props, dineShop } from '../../render/props.js?v=1cbbb27';
import { rng, hash } from '../../core/rng.js?v=1cbbb27';
import { HINOKI, CEDAR, WALNUT, OAK, PLASTER, GRANITE, LINEN, TATAMI, TILE, STONE, WASHI, BOARDS, SIZE, GRAIN } from '../../render/dinemat.js?v=1cbbb27';
import { daikichi } from './daikichi.js?v=1cbbb27';

export const inDine = (id) => props.dine && dineShop(id);
const LUNCH = ['w06', 'e01', 'e06'], DEPTH = 10, STUB = new Proxy({}, { get: () => () => STUB_REGION });
// only the first 10 m of the slot are a restaurant (Daikichi closes its own back)
export function shortenDine(world, slot, b) {
  if (inDine(slot.id) && LUNCH.includes(slot.id.slice(-3))) b.hours = [660, 1440];      // three taverns on the way also serve lunch: only two fronts stay closed by day
  if (!inDine(slot.id) || b.cat === 'closed' || b.key === 'tempura_great') return slot;
  const [x0, z0, x1, z1] = slot.rect, e = slot.front === 'e', m = DEPTH / 2 + 0.5, r = e ? [x1 - DEPTH, z0, x1, z1] : [x0, z0, x0 + DEPTH, z1], c = e ? [x0, z0, x1 - DEPTH, z1] : [x0 + DEPTH, z0, x1, z1];
  b.x = e ? x1 - m : x0 + m; b.z = (z0 + z1) / 2; world.addBox(slot.level, (c[0] + c[2]) / 2, (c[1] + c[3]) / 2, (c[2] - c[0]) / 2 - 0.02, (c[3] - c[1]) / 2 - 0.02, 0); b.rect = r; return { ...slot, rect: r };
}

// ---- photographed surfaces on boxes and faces: the layer travels in uv.x; grain follows the longer side (g: 0 across, 1 up / deep) ----
const M = 'dine_surf';
function lay(l, s0, s1, t0, t1, g) {
  const want = g ?? (Math.abs(s1 - s0) >= Math.abs(t1 - t0) ? 0 : 1), turn = GRAIN[l] >= 0 && GRAIN[l] !== want, k = SIZE[l], o = GRAIN[l] >= 0 && l !== CEDAR && l !== BOARDS ? (s0 * 7.31 + t0 * 3.17) % 1 : 0;
  return turn ? (s, t) => [256 * l + 128 + (t - t0) / k + o, (s - s0) / k + o * 3] : (s, t) => [256 * l + 128 + (s - s0) / k + o, (t - t0) / k + o * 3];
}
export function sd(P, l, c, a0, a1, y0, y1, d, f = -1, g, m = M) { const u = lay(l, a0, a1, y0, y1, g); P.qd(m, a0, a1, y0, y1, d, f, c, f < 0 ? [u(a1, y0), u(a0, y0), u(a0, y1), u(a1, y1)] : [u(a0, y0), u(a1, y0), u(a1, y1), u(a0, y1)]); }
export function sa(P, l, c, d0, d1, y0, y1, a, f = 1, g, m = M) { const u = lay(l, d0, d1, y0, y1, g); P.qa(m, d0, d1, y0, y1, a, f, c, f > 0 ? [u(d1, y0), u(d0, y0), u(d0, y1), u(d1, y1)] : [u(d0, y0), u(d1, y0), u(d1, y1), u(d0, y1)]); }
export function sh(P, l, c, a0, a1, d0, d1, y, up = true, g, m = M) { const u = lay(l, a0, a1, d0, d1, g); P.qh(m, a0, a1, d0, d1, y, up, c, up ? [u(a0, d1), u(a1, d1), u(a1, d0), u(a0, d0)] : [u(a0, d0), u(a1, d0), u(a1, d1), u(a0, d1)]); }
// faces: n towards the corridor, s inwards, e + a, w - a, t top, b below
export function sb(P, l, c, a0, a1, y0, y1, d0, d1, F = 'nsewt', g) {
  for (const f of F) f === 'n' ? sd(P, l, c, a0, a1, y0, y1, d0, -1, g) : f === 's' ? sd(P, l, c, a0, a1, y0, y1, d1, 1, g) : f === 'e' ? sa(P, l, c, d0, d1, y0, y1, a1, 1, g) : f === 'w' ? sa(P, l, c, d0, d1, y0, y1, a0, -1, g) : f === 't' ? sh(P, l, c, a0, a1, d0, d1, y1, true, g) : sh(P, l, c, a0, a1, d0, d1, y0, false, g);
}
// a turned piece: profile [[radius, height], ...]
const LATHE = new Map();
export function turned(P, m, a, y, d, prof, c, seg = 14, l = -1, yaw = 0, sc = 1) {
  const k = JSON.stringify([prof, seg, l]); let g = LATHE.get(k);
  if (!g) { g = new THREE.LatheGeometry(prof.map(([x, h]) => new THREE.Vector2(x, h)), props.low ? Math.max(6, Math.round(seg * 0.6)) : seg).toNonIndexed(); if (l >= 0) { const u = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < u.count; i++) u.setXY(i, 256 * l + 128 + u.getX(i) * prof[prof.length >> 1][0] * 6.28 / SIZE[l], p.getY(i) / SIZE[l]); } LATHE.set(k, g); }
  P.geo(m, g, a, y, d, yaw, sc, c);
}
export const print = (P, r, a0, a1, y0, y1, d, f = -1) => { const q = props.rects[r]; if (!q) return; const [u, v, w, h] = q; P.qd('dine_print', a0, a1, y0, y1, d, f, WHITE, [[u, v + h], [u + w, v + h], [u + w, v], [u, v]]); };
export const printA = (P, r, d0, d1, y0, y1, a, f = 1, sub = null) => { const q = props.rects[r]; if (!q) return; const [u, v, w, h] = sub ? [q[0] + q[2] * sub[0], q[1], q[2] * sub[1], q[3]] : q; P.qa('dine_print', d0, d1, y0, y1, a, f, WHITE, [[u, v + h], [u + w, v + h], [u + w, v], [u, v]]); };
export const glow = (P, a0, a1, d0, d1, y, c = [2.5, 1.95, 1.25]) => P.qh('env_glow', a0, a1, d0, d1, y, false, c);
const HAY = [[0, 0], [0.034, 0], [0.036, 0.004], [0.034, 0.09], [0.031, 0.093], [0, 0.09]];
export const cup = (P, a, y, d, c = [0.3, 0.33, 0.27]) => turned(P, 'env_gloss', a, y, d, HAY, c, 9);
// profiles are short on purpose: there are hundreds of them on the shelves
export const BOTTLE = [[0.051, 0], [0.052, 0.2], [0.04, 0.255], [0.016, 0.3], [0.018, 0.395], [0, 0.397]], ISSHO = [[0.052, 0], [0.0525, 0.26], [0.044, 0.305], [0.018, 0.35], [0.0185, 0.42], [0, 0.421]], TOKKURI = [[0.026, 0], [0.036, 0.03], [0.037, 0.075], [0.016, 0.115], [0.021, 0.14], [0.014, 0.136]];
// n bowls in one another, as one turned piece
export const stack = (n, w = 0.07, h = 0.024) => { const p = [[w * 0.45, 0], [w * 0.52, 0.012]]; for (let i = 0; i < n; i++) p.push([w * (i ? 0.84 : 0.8), 0.026 + i * h], [w, 0.045 + i * h]); p.push([w * 0.93, 0.044 + (n - 1) * h], [w * 0.3, 0.02 + (n - 1) * h]); return p; };
export function bottle(P, a, y, d, r, prof = r() < 0.6 ? ISSHO : BOTTLE) {
  const c = [[0.055, 0.03, 0.014], [0.03, 0.065, 0.035], [0.035, 0.055, 0.1], [0.12, 0.13, 0.12]][Math.floor(r() * 4)]; turned(P, 'env_gloss', a, y, d, prof, c, 7);
  const w = 0.043, h = prof === ISSHO ? 0.13 : 0.09, k = r(); P.qd('env_matte', a - w * 0.85, a + w * 0.85, y + 0.05, y + 0.05 + h, d - 0.0535, -1, k < 0.6 ? [0.78, 0.74, 0.64] : k < 0.8 ? [0.5, 0.06, 0.04] : [0.72, 0.56, 0.24]); P.qd('env_matte', a - w * 0.2, a + w * 0.2, y + 0.07, y + 0.03 + h, d - 0.0545, -1, k < 0.6 ? [0.05, 0.04, 0.04] : [0.8, 0.75, 0.62]);
}
export function sticks(P, a, y, d, yaw = 0, c = [0.3, 0.12, 0.07]) { for (const o of [-0.006, 0.006]) P.rbox('env_matte', a + o * Math.sin(yaw), y + 0.007, d + o * Math.cos(yaw), 0.21, 0.006, 0.006, yaw + o * 3, c, 'nstew'); }
// a place at the table: lacquer tray, the dish, rice, soup, pickles, chopsticks. (fa, fd) = the way the guest looks
export function place(P, dish, a, y, d, fa, fd, r, full = true, tray = [0.035, 0.012, 0.011]) {
  const yaw = Math.atan2(-fa, -fd), at = (f, s) => [a + fa * f - fd * s, d + fd * f + fa * s];      // f away from the guest, s to the side
  if (full) { P.rbox('env_gloss', a, y + 0.006, d, 0.4, 0.012, 0.29, yaw, tray, 'nsewt'); const [p, q] = at(0.035, 0.0); P.prop('d_' + dish, p, y + 0.012, q, yaw + (r() - 0.5) * 0.5, 1); let e = at(-0.075, 0.14); P.prop('d_rice', e[0], y + 0.012, e[1], r() * 6, 0.92); e = at(-0.075, -0.14); P.prop('d_miso', e[0], y + 0.012, e[1], r() * 6, 0.92); e = at(-0.128, 0); sticks(P, e[0], y + 0.012, e[1], yaw); }
  else { const [p, q] = at(0.02, 0); P.prop('d_' + dish, p, y, q, yaw + (r() - 0.5) * 0.6, 1); const e = at(-0.15, 0); sticks(P, e[0], y, e[1], yaw); }
}
export const letters = (S, P, key, part, ac, yc, d, h, maxW, o = {}) => {
  const g = props.dsigns, r = g && g.r[key] && g.r[key][part]; if (!r) return 0; const [x, y, w, hh] = r, sp = g.sp; let k = h / (hh - 2 * sp); if ((w - 2 * sp) * k > maxW) k = maxW / (w - 2 * sp);
  const u0 = x / g.w, u1 = (x + w) / g.w, v0 = 1 - (y + hh) / g.h, v1 = 1 - y / g.h, uv = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], q = w * k / 2, t = hh * k / 2, dep = o.dep ?? 0.03, Q = (m, dd, c) => o.side ? P.qa(m, ac - q, ac + q, yc - t, yc + t, dd, o.side, c, uv) : P.qd(m, ac - q, ac + q, yc - t, yc + t, dd, o.f || -1, c, uv);
  if (o.lit) Q('dine_halo', d - 0.004, [1.5, 1.2, 0.8]); if (dep) for (let i = 0; i < 4; i++) Q('dine_letters', d - 0.006 - dep * i / 4, o.edge || (o.lit ? [0.5, 0.4, 0.27] : [0.012, 0.01, 0.009]));
  Q('dine_letters', d - (o.side ? 0 : 0.006 + dep), o.col || (o.lit ? [3.0, 2.6, 2.0] : [0.03, 0.024, 0.02])); return q - sp * k;
};

// ---- the houses: wall, wood, letters lit?, curtain [cloth, ink], floor, wall and ceiling inside ----
const INK = [0.022, 0.019, 0.018], IRON = [0.03, 0.028, 0.027], PALE = [0.62, 0.55, 0.43], CYP = [0.66, 0.49, 0.31], DARK = [0.105, 0.058, 0.034], MID = [0.27, 0.155, 0.085];
const HOUSE = {
  sukiya: { wall: [PLASTER, [0.66, 0.59, 0.47]], wood: [HINOKI, CYP], lit: 0, noren: [[0.76, 0.72, 0.63], INK], in: [PLASTER, [0.66, 0.6, 0.5]], floor: [GRANITE, [0.12, 0.115, 0.108]], base: [STONE, [0.12, 0.115, 0.105]] },
  kura: { wall: [CEDAR, [0.034, 0.029, 0.026]], wood: [OAK, DARK], lit: 1, noren: [[0.028, 0.04, 0.085], [0.8, 0.77, 0.7]], in: [PLASTER, [0.5, 0.485, 0.45]], floor: [GRANITE, [0.075, 0.077, 0.08]], base: [STONE, [0.07, 0.067, 0.063]] },
  bengara: { wall: [PLASTER, [0.27, 0.075, 0.045]], wood: [WALNUT, DARK], lit: 1, noren: [[0.2, 0.035, 0.028], [0.82, 0.76, 0.65]], in: [PLASTER, [0.63, 0.605, 0.555]], floor: [BOARDS, [0.1, 0.068, 0.046]], base: [STONE, [0.085, 0.078, 0.07]] },
  stone: { wall: [STONE, [0.105, 0.1, 0.094]], wood: [WALNUT, [0.2, 0.115, 0.066]], lit: 1, noren: [[0.03, 0.027, 0.026], [0.74, 0.58, 0.32]], in: [PLASTER, [0.3, 0.295, 0.285]], floor: [GRANITE, [0.085, 0.08, 0.074]], base: [STONE, [0.05, 0.048, 0.045]] },
  indigo: { wall: [PLASTER, [0.63, 0.625, 0.6]], wood: [OAK, DARK], lit: 0, noren: [[0.03, 0.048, 0.115], [0.84, 0.81, 0.74]], in: [PLASTER, [0.67, 0.655, 0.615]], floor: [BOARDS, [0.3, 0.225, 0.155]], base: [STONE, [0.1, 0.096, 0.09]] },
  tile: { wall: [TILE, [0.042, 0.095, 0.072]], wood: [WALNUT, MID], lit: 1, noren: [[0.7, 0.63, 0.5], [0.05, 0.1, 0.075]], in: [PLASTER, [0.68, 0.665, 0.62]], floor: [BOARDS, [0.17, 0.115, 0.075]], base: [STONE, [0.08, 0.077, 0.072]] },
  cream: { wall: [TILE, [0.6, 0.585, 0.545]], wood: [WALNUT, [0.3, 0.17, 0.095]], lit: 0, noren: [[0.5, 0.17, 0.075], [0.86, 0.8, 0.69]], in: [PLASTER, [0.7, 0.685, 0.645]], floor: [GRANITE, [0.17, 0.172, 0.172]], base: [STONE, [0.1, 0.094, 0.086]] },
  haku: { wall: [PLASTER, [0.52, 0.51, 0.485]], wood: [OAK, [0.075, 0.056, 0.043]], lit: 1, noren: [[0.6, 0.59, 0.55], INK], in: [PLASTER, [0.68, 0.665, 0.625]], floor: [GRANITE, [0.12, 0.124, 0.128]], base: [STONE, [0.07, 0.07, 0.07]] },
  iron: { wall: [PLASTER, [0.065, 0.06, 0.056]], wood: [OAK, [0.34, 0.2, 0.11]], lit: 1, noren: [[0.42, 0.36, 0.27], INK], in: [PLASTER, [0.45, 0.44, 0.42]], floor: [GRANITE, [0.1, 0.094, 0.086]], base: [STONE, [0.055, 0.052, 0.05]] },
};
const WHO = { w01: 'indigo', w02: 'tile', w03: 'sukiya', w04: 'cream', w05: 'bengara', w06: 'iron', w07: 'indigo', w08: 'kura', w09: 'stone', w10: 'bengara', e01: 'bengara', e02: 'stone', e03: 'indigo', e04: 'haku', e05: 'kura', e06: 'tile', e07: 'cream', e08: 'iron', e09: 'kura', e10: 'haku' };
const MENU = { sushi: 'menu_wa', udon: 'menu_wa', ramen: 'menu_yo', omurice: 'menu_yo', curry: 'menu_yo', tempura: 'menu_ten' };
const FOOD = { sushi: ['nigiri', 'sashimi', 'nigiri', 'tendon'], udon: ['udon', 'soba', 'tempura', 'tendon'], ramen: ['ramen', 'ramen', 'rice', 'edamame'], omurice: ['omurice', 'hamburg', 'curry', 'omurice'], curry: ['curry', 'curry', 'hamburg', 'omurice'], izakaya: ['yakitori', 'sashimi', 'edamame', 'nigiri', 'okonomi'], yakiniku: ['meat', 'meat', 'edamame', 'rice'], okonomiyaki: ['okonomi', 'okonomi', 'yakitori', 'edamame'] };
const ROOM = { sushi: 'counter', udon: 'counter', ramen: 'counter', omurice: 'booth', curry: 'booth', izakaya: 'tavern', yakiniku: 'grill', okonomiyaki: 'grill' };

// ---- one restaurant ----
export function dineBuild(S, c, old) {
  const P = S.front, I = S.inner, R = S.R, hero = S.b.key === 'tempura_great'; S.k = HOUSE[WHO[S.slot.id.slice(-3)] || 'indigo']; S.dressed = true;
  S.front = S.inner = S.mute || (S.mute = new NullPainter(S.f)); S.R = STUB;
  old.finish(S, c); old.front(S, c);      // where the glass, the door, the case, the stands and the queue are
  if (hero) old.inner(S, c);
  S.front = P; S.inner = I;
  // rng of its own: the shop's rng must answer as before
  S.r2 = rng(hash('dine|' + S.slot.id)); if (!P.isNull) facade(S, P, hero); if (!I.isNull) outsideGoods(S, I, hero);
  if (hero) daikichi(S, P, I); else { shell(S, P); room(S, I); }
  S.front = S.inner = S.mute;      // Daikichi: featured.js still decides the waiting chairs, and draws nothing
}
// what stands in the corridor, as decided: local boxes in front of the shop line
const outs = (S) => S.boxes.map(([x, z, hx, hz]) => { const q = S.local(x, z), al = Math.abs(S.f.c) > 0.5; return { a: q.a, d: q.d, w: 2 * (al ? hx : hz) + 0.02, h: 2 * (al ? hz : hx) + 0.02 }; }).filter(o => o.d < -0.05);

function facade(S, P, hero) {
  const W = S.W, k = S.k, dt = S.doorTop, top = S.top, [wl, wc] = k.wall, [ol, oc] = k.wood, A0 = S.doorA0, A1 = S.doorA1, [D0, D1] = S.doorCells, r = S.r2, dk = oc.map(v => v * 0.62), F = -0.14;
  // wall: header and piers, a stone foot
  sd(P, wl, wc, 0, W, dt, top, -0.06); sd(P, k.in[0], k.in[1], 0, W, dt, top, 0.13, 1); sh(P, ol, dk, 0, W, -0.06, 0.13, dt, false);
  for (const [a0, a1, i] of [[0, A0, 0], [A1, W, 1]]) if (a1 - a0 > 0.05) { sb(P, wl, wc, a0, a1, 0.34, dt, -0.06, 0.5, i ? 'nw' : 'ne'); sb(P, k.base[0], k.base[1], a0, a1, 0, 0.34, -0.085, 0.5, i ? 'nwt' : 'net'); }
  // posts and lintel in the wood of the house
  for (const a of [A0, A1]) sb(P, ol, oc, a - 0.06, a + 0.06, 0, dt, F, 0.03, 'nsew', 1); sb(P, ol, oc, Math.max(0, A0 - 0.3), Math.min(W, A1 + 0.3), dt - 0.02, dt + 0.09, F - 0.015, 0.03, 'nsewtb');
  for (const a of [0, W]) sb(P, ol, dk, a ? W - 0.05 : 0, a ? W : 0.05, 0, top, -0.1, -0.05, 'new', 1);
  // eave: thin boards on rafters
  const e0 = A0 - 0.3, e1 = A1 + 0.3, ey = dt + 0.09;
  P.gb.quad(M, P.f.p(e1, ey + 0.05, -0.36), P.f.p(e0, ey + 0.05, -0.36), P.f.p(e0, ey + 0.16, -0.06), P.f.p(e1, ey + 0.16, -0.06), { col: dk, uv: [[0, 0], [0, 1], [1, 1], [1, 0]].map(([v, u]) => [256 * CEDAR + 128 + u * (e1 - e0) / 1.13, v * 0.4]) });
  P.gb.quad(M, P.f.p(e0, ey + 0.02, -0.36), P.f.p(e1, ey + 0.02, -0.36), P.f.p(e1, ey + 0.13, -0.06), P.f.p(e0, ey + 0.13, -0.06), { col: oc, uv: [[0, 0], [0, 1], [1, 1], [1, 0]].map(([v, u]) => [256 * CEDAR + 128 + u * (e1 - e0) / 1.13, v * 0.4]) });
  sd(P, ol, oc, e0, e1, ey + 0.015, ey + 0.055, -0.362); for (const [a, f] of [[e0, -1], [e1, 1]]) P.gb.quad(M, ...(f > 0 ? [[-0.06, 0.13], [-0.36, 0.02], [-0.36, 0.05], [-0.06, 0.16]] : [[-0.36, 0.02], [-0.06, 0.13], [-0.06, 0.16], [-0.36, 0.05]]).map(([d, y]) => P.f.p(a, ey + y, d)), { col: oc, uv: [[0, 0], [0.4, 0], [0.4, 0.03], [0, 0.03]].map(([u, v]) => [256 * WALNUT + 128 + u, v]) });
  for (let a = e0 + 0.12; a < e1; a += props.low ? 0.9 : 0.6) P.box('env_matte', a - 0.018, a + 0.018, ey - 0.005, ey + 0.045, -0.34, -0.08, dk, 'nb');
  // lamps under the eave wash the curtain and the step
  for (let a = A0 + 0.5; a < A1; a += hero ? 0.6 : 1) glow(P, a - 0.035, a + 0.035, -0.31, -0.24, ey - 0.006 + 0.03, hero ? [6.5, 4.6, 2.6] : [4.4, 3.6, 2.5]);
  // the name
  const hy = (ey + 0.16 + top - 0.12) / 2 + 0.005, hh = 0.28, wide = Math.min(W - 0.8, 7.5), nm = S.b.en;
  if (hero || k.lit === 0) { const bw = Math.min(wide, hero ? 3.7 : 3.3) / 2, ac = W / 2; sb(P, hero ? HINOKI : OAK, hero ? [0.98, 0.76, 0.49] : [0.44, 0.27, 0.15], ac - bw, ac + bw, hy - 0.235, hy + 0.225, -0.2, -0.06, 'newtb', 0); letters(S, P, nm, 'a', ac, hy + 0.045, -0.2, hh * 0.86, bw * 1.7, { dep: 0.02 }); letters(S, P, nm, 'b', ac, hy - hh * 0.6, -0.2, 0.055, bw * 1.4, { dep: 0 }); }
  else { letters(S, P, nm, 'a', W / 2, hy + 0.05, -0.07, hh, wide, { lit: 1 }); letters(S, P, nm, 'b', W / 2, hy - hh * 0.7, -0.066, 0.055, wide * 0.6, { lit: 1, dep: 0.01 }); }
  glow(P, Math.max(0.3, W / 2 - wide / 2), Math.min(W - 0.3, W / 2 + wide / 2), -0.34, -0.315, top - 0.012, hero ? [3.4, 2.3, 1.25] : [2.8, 2.1, 1.3]);      // every name is lit, open or closed
  // Daikichi, the goal of the quest: its name also across the walk, one cypress board at each end of the front, to be read from along the hall
  if (hero) for (const a of [0.42, W - 0.42]) {
    const y1 = Math.min(top - 0.12, dt + 0.95), y0 = Math.max(2.12, y1 - 0.68), d0 = -1.86, d1 = -0.4, dm = (d0 + d1) / 2, ym = (y0 + y1) / 2;
    sb(P, HINOKI, [0.98, 0.76, 0.49], a - 0.04, a + 0.04, y0, y1, d0, d1, 'nsewtb', 0); P.box('env_metal', a - 0.012, a + 0.012, y1 - 0.09, y1 - 0.065, d1, -0.05, [0.05, 0.045, 0.04]);
    for (const f of [-1, 1]) { letters(S, P, nm, 'a', dm, ym + 0.085, a + f * 0.046, 0.29, 1.3, { side: f, dep: 0 }); letters(S, P, nm, 'b', dm, ym - 0.2, a + f * 0.046, 0.12, 1.3, { side: f, dep: 0 }); }
  }
  // glass, sill, lattice in front of it, door frame; the leaves stand open behind the panes
  const gd = 0.5, sill = 0.42;
  for (const [a0, a1] of [[A0, D0], [D1, A1]]) {
    if (a1 - a0 < 1) continue;
    P.qd('env_glass', a0, a1, sill, dt, gd, -1, WHITE); sb(P, wl === TILE || wl === STONE ? wl : ol, wl === TILE || wl === STONE ? wc : dk, a0, a1, 0, sill - 0.05, gd - 0.06, gd + 0.05, 'nst'); sb(P, ol, oc, a0, a1, sill - 0.05, sill, gd - 0.1, gd + 0.07, 'nstb');
    const st = k === HOUSE.tile || k === HOUSE.cream ? 0.98 : hero ? 0.1 : k === HOUSE.stone || k === HOUSE.iron ? 0.17 : 0.125, n = Math.round((a1 - a0) / (props.low ? st * 1.5 : st)), w = st > 0.5 ? 0.022 : 0.013; for (let i = 1; i < n; i++) { const a = a0 + (a1 - a0) * i / n; sb(P, ol, oc, a - w, a + w, sill, dt - 0.05, gd - 0.06, gd - 0.025, 'new', 1); }
    for (const y of st > 0.5 ? [1.9] : [1.05, 2.12]) sb(P, ol, oc, a0, a1, y - 0.018, y + 0.018, gd - 0.055, gd - 0.02, 'ntb', 0);
  }
  sb(P, ol, oc, A0, A1, dt - 0.06, dt, gd - 0.07, gd + 0.05, 'nsb', 0); for (const a of [D0, D1]) sb(P, ol, oc, a - 0.045, a + 0.045, 0, dt - 0.06, gd - 0.08, gd + 0.06, 'nsew', 1);
  sb(P, STONE, [0.16, 0.15, 0.135], D0, D1, 0, 0.012, 0.0, 0.62, 'nt');
  // the curtain: a pole, cloth panels with folds, one big word
  const w = D1 - D0, n = Math.max(3, Math.round(w / 0.62)), pw = w / n, ny1 = dt - 0.1, ny0 = ny1 - (hero ? 0.86 : 0.72), nd = 0.2, wave = (a) => nd + 0.016 * Math.sin(a * 11 + S.W) + 0.008 * Math.sin(a * 27), seg = props.low ? 3 : 6;
  P.rbox('env_matte', (D0 + D1) / 2, ny1 + 0.02, nd, w, 0.028, 0.028, 0, dk);
  for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) {
    const p0 = D0 + i * pw + 0.008, p1 = D0 + (i + 1) * pw - 0.008, a0 = p0 + (p1 - p0) * j / seg, a1 = p0 + (p1 - p0) * (j + 1) / seg, u = (a, y) => [256 * LINEN + 128 + a / 0.8, y / 0.8], sag = (a) => ny0 + 0.012 * Math.sin(a * 6 + i * 2.1), c = k.noren[0];
    for (const f of [-1, 1]) { const q = [[a1, sag(a1), 1.6], [a0, sag(a0), 1.6], [a0, ny1, 0.35], [a1, ny1, 0.35]].map(([a, y, m]) => [P.f.p(a, y, nd + (wave(a) - nd) * m - f * -0.0015), u(a, y)]), o = f < 0 ? q : [q[1], q[0], q[3], q[2]]; P.gb.quad(M, ...o.map(v => v[0]), { col: f < 0 ? c : c.map(v => v * 0.9), uv: o.map(v => v[1]) }); }
  }
  const key = 'w:' + S.b.cat; for (const f of [-1, 1]) letters(S, P, key, 'a', (D0 + D1) / 2, ny0 + (ny1 - ny0) * 0.52, nd + f * 0.036, (ny1 - ny0) * 0.42, w * 0.86, { dep: 0, col: k.noren[1], f });
  // paper lanterns under the eave
  const paper = hero ? [2.5, 1.85, 1.12] : ['izakaya', 'yakiniku', 'okonomiyaki'].includes(S.b.cat) && k !== HOUSE.stone ? [1.5, 0.23, 0.1] : [1.6, 1.25, 0.82], LR = [[0.05, 0], [0.12, 0.03], [0.165, 0.1], [0.18, 0.2], [0.165, 0.3], [0.12, 0.37], [0.05, 0.4]];
  for (const a of [A0 - 0.02, A1 + 0.02]) { const y = dt - 0.64, d = -0.36; turned(P, 'dine_glow', a, y, d, LR, paper, 16, WASHI); for (let i = 1; i < 9 && !props.low; i++) { const t = i / 9 * 0.4, q = Math.sin(Math.PI * (0.1 + 0.8 * i / 9)) * 0.135 + 0.049; turned(P, 'env_matte', a, y + t, d, [[q + 0.0025, -0.002], [q + 0.0025, 0.002]], paper.map(v => v * 0.38), 12); } for (const t of [-0.025, 0.4]) turned(P, 'env_matte', a, y + t, d, [[0, 0], [0.06, 0], [0.06, 0.025], [0, 0.025]], INK, 12); glow(P, a - 0.045, a + 0.045, d - 0.045, d + 0.045, y - 0.026, paper.map(v => v * 1.6)); P.box('env_matte', a - 0.004, a + 0.004, y + 0.42, ey + 0.05, d - 0.004, d + 0.004, INK, 'nsew'); }
}
// cases with the dishes, menus, waiting chairs, ticket machines, flags: drawn with the interior (props belong to it)
function outsideGoods(S, P, hero) {
  const k = S.k, [ol, oc] = k.wood, dk = oc.map(v => v * 0.62), r = S.r2, food = FOOD[S.b.cat] || ['tempura'], menu = MENU[S.b.cat] || 'menu_niku';
  for (const o of outs(S)) {
    const a0 = o.a - o.w / 2, a1 = o.a + o.w / 2, d0 = o.d - o.h / 2, d1 = o.d + o.h / 2;
    if (o.w > 0.85 && o.d > -0.6) showcase(P, S, a0, a1, d0, d1, food, r);
    else if (o.w > 0.55 && o.w < 0.64) {      // ticket machine
      P.box('env_gloss', a0, a1, 0, 1.72, d0, d1, [0.05, 0.05, 0.052], 'nsewt'); P.box('env_metal', a0 + 0.02, a1 - 0.02, 0.05, 0.62, d0 - 0.006, d0, [0.25, 0.25, 0.26], 'n'); print(P, menu, a0 + 0.05, a1 - 0.05, 0.98, 1.66, d0 - 0.004); P.box('env_metal', a0 + 0.1, a1 - 0.1, 0.72, 0.86, d0 - 0.012, d0, [0.55, 0.55, 0.56], 'newtb');
    } else if (o.w > 0.46 && o.d < -0.6) {      // the menu on its stand (two of them at Daikichi)
      for (const a of [a0 + 0.03, a1 - 0.03]) { sb(P, ol, dk, a - 0.02, a + 0.02, 0, 1.36, o.d - 0.02, o.d + 0.02, 'nsewt', 1); sb(P, ol, dk, a - 0.02, a + 0.02, 0, 0.045, o.d - 0.19, o.d + 0.19, 'nsewt', 0); }
      sb(P, ol, oc, a0 + 0.02, a1 - 0.02, 0.52, 1.33, o.d - 0.018, o.d + 0.012, 'nsewtb', 1); const m = (o.w - 0.1) / 2; print(P, menu, o.a - m, o.a + m, 0.54, Math.min(1.31, 0.54 + 2 * m * 1.406), o.d - 0.021);
    } else if (o.w < 0.45 && o.d < -0.9 && !hero) {      // a slim standing lantern where the flag stood
      const y0 = 0.42; for (const [p, q] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) sb(P, ol, dk, o.a + p * 0.12 - 0.012, o.a + p * 0.12 + 0.012, 0, 1.18, o.d + q * 0.12 - 0.012, o.d + q * 0.12 + 0.012, 'nsew', 1);
      for (const [y, h] of [[y0 - 0.03, 0.03], [1.12, 0.03]]) sb(P, ol, dk, o.a - 0.14, o.a + 0.14, y, y + h, o.d - 0.14, o.d + 0.14, 'nsewtb'); for (const [f, x] of [[-1, 0], [1, 0]]) { sd(P, WASHI, [1.5, 1.2, 0.8], o.a - 0.11, o.a + 0.11, y0, 1.12, o.d + f * 0.112, f, 0, 'dine_glow'); sa(P, WASHI, [1.5, 1.2, 0.8], o.d - 0.11, o.d + 0.11, y0, 1.12, o.a + f * 0.112, f, 0, 'dine_glow'); }
      letters(S, P, 'w:' + S.b.cat, 'b', o.a, 0.8, o.d - 0.113, 0.13, 0.19, { dep: 0, col: INK });
    }
  }
  // waiting chairs: where a guest of the queue sits
  for (const s of S._queue || []) { const q = S.local(s.x, s.z); if (hero && Math.abs(q.d + 0.4) < 0.02) bench(P, q.a, -0.3, k); }
}
export function bench(P, a, d, k, col = [0.045, 0.058, 0.1]) {
  const [ol, oc] = k.wood; for (const p of [-0.19, 0.19]) for (const q of [-0.15, 0.15]) sb(P, ol, oc, a + p - 0.018, a + p + 0.018, 0, 0.42, d + q - 0.018, d + q + 0.018, 'nsew', 1);
  for (const q of [-0.15, 0.15]) sb(P, ol, oc, a - 0.19, a + 0.19, 0.12, 0.145, d + q - 0.01, d + q + 0.01, 'nst'); sb(P, ol, oc, a - 0.225, a + 0.225, 0.41, 0.445, d - 0.19, d + 0.19, 'nsewb'); pad(P, a, 0.445, d, 0.42, 0.35, 0.035, col);
}
// a cushion: rounded top
export function pad(P, a, y, d, w, dp, h, c) { sb(P, LINEN, c, a - w / 2, a + w / 2, y, y + h * 0.6, d - dp / 2, d + dp / 2, 'nsew'); const i = 0.03, u = (p, q) => [256 * LINEN + 128 + p / 0.8, q / 0.8], v = [[-w / 2, -dp / 2], [w / 2, -dp / 2], [w / 2, dp / 2], [-w / 2, dp / 2]], y0 = y + h * 0.6, y1 = y + h; for (let n = 0; n < 4; n++) { const A = v[n], B = v[(n + 1) % 4], s = (p) => [p[0] - Math.sign(p[0]) * i, p[1] - Math.sign(p[1]) * i], a1 = s(A), b1 = s(B); P.gb.quad(M, P.f.p(a + B[0], y0, d + B[1]), P.f.p(a + A[0], y0, d + A[1]), P.f.p(a + a1[0], y1, d + a1[1]), P.f.p(a + b1[0], y1, d + b1[1]), { col: c, uv: [u(...B), u(...A), u(...a1), u(...b1)] }); } sh(P, LINEN, c, a - w / 2 + i, a + w / 2 - i, d - dp / 2 + i, d + dp / 2 - i, y1); }
const LIT = [1.9, 1.75, 1.55];      // the dishes stand right under the lamps of their case, closer than a baked light cell can tell
function showcase(P, S, a0, a1, d0, d1, food, r) {
  const k = S.k, [ol, oc] = k.wood, y0 = 0.72, y1 = 1.66, w = a1 - a0; sb(P, k.base[0], k.base[1], a0 + 0.03, a1 - 0.03, 0, 0.1, d0 + 0.03, d1, 'new'); sb(P, ol, oc, a0, a1, 0.1, y0, d0, d1, 'newt', 1); sb(P, ol, oc, a0 - 0.01, a1 + 0.01, y1, y1 + 0.07, d0 - 0.01, d1, 'newtb', 0); sb(P, WALNUT, [0.13, 0.08, 0.05], a0, a1, y0, y1, d1 - 0.03, d1 - 0.02, 'n');
  for (const a of [a0, a1 - 0.025]) for (const d of [d0, d1 - 0.05]) sb(P, ol, oc, a, a + 0.025, y0, y1, d, d + 0.025, 'nsew', 1); P.qd('dine_case', a0 + 0.02, a1 - 0.02, y0, y1, d0 + 0.006, -1, WHITE); for (const [a, f] of [[a0 + 0.004, -1], [a1 - 0.004, 1]]) P.qa('dine_case', d0, d1, y0, y1, a, f, WHITE);
  glow(P, a0 + 0.05, a1 - 0.05, d0 + 0.05, d0 + 0.09, y1 - 0.004, [5.2, 4.5, 3.5]); const n = Math.max(3, Math.round(w / 0.33)), rows = [[y0, d0 + 0.16], [y0 + 0.17, d1 - 0.18], [y0 + 0.48, d1 - 0.15]];
  sb(P, OAK, [0.16, 0.09, 0.052], a0 + 0.03, a1 - 0.03, y0, y0 + 0.17, d1 - 0.32, d1 - 0.03, 'nt'); P.qh('env_glass', a0 + 0.03, a1 - 0.03, d1 - 0.28, d1 - 0.03, y0 + 0.478, true, WHITE); P.box('env_metal', a0 + 0.03, a1 - 0.03, y0 + 0.468, y0 + 0.48, d1 - 0.285, d1 - 0.278, [0.3, 0.25, 0.18], 'nb');
  rows.forEach(([y, d], j) => { for (let i = 0; i < n; i++) { const a = a0 + w * (i + 0.5) / n, t = food[(i + j * 2) % food.length], big = !['rice', 'edamame', 'miso', 'pickle'].includes(t), sc = big ? Math.min(0.98, w / n / 0.26) : 1; if (j < 2 || i % 2) { P.prop('d_' + t, a, y + 0.004, d, Math.PI + (r() - 0.5) * 0.5, sc, LIT); P.rbox('env_matte', a + 0.02, y + 0.018, d - (j ? 0.115 : 0.125), 0.075, 0.03, 0.004, 0, [0.8, 0.77, 0.7], 'n'); P.box('env_matte', a - 0.005, a + 0.035, y + 0.014, y + 0.02, d - (j ? 0.1178 : 0.1278), d - (j ? 0.1174 : 0.1274), INK, 'n'); } } });
}

// ---- the room: floor, walls, ceiling, one line of light along the walls ----
export function shell(S, P) {
  if (P.isNull) return; const W = S.W, D = S.D, H = S.ceil - 0.02, k = S.k, [wl, wc] = k.in, [ol, oc] = k.wood, dk = oc.map(v => v * 0.62), low = oc[0] > 0.4 ? oc.map(v => v * 0.55) : oc;
  sh(P, k.floor[0], k.floor[1], 0.02, W - 0.02, 0.02, D - 0.02, 0.008, true, 0); sd(P, wl, wc, 0, W, 0, H, D - 0.015); sa(P, wl, wc, 0.5, D, 0, H, 0.015); sa(P, wl, wc, 0.5, D, 0, H, W - 0.015, -1);
  sh(P, BOARDS, k.in[1][0] > 0.6 ? [0.42, 0.405, 0.37] : [0.12, 0.084, 0.058], 0.02, W - 0.02, 0.1, D - 0.02, H + 0.012, false, 1);
  for (let a = 1; a < W - 0.3; a += (W - 2) / Math.max(1, Math.round((W - 2) / 1.6))) sb(P, OAK, dk, a - 0.05, a + 0.05, H - 0.1, H, 0.6, D - 0.02, 'ewb', 1);
  for (const a of [0.02, W - 0.04]) { sb(P, OAK, low, a, a + 0.02, 0, 0.86, 0.55, D - 0.02, a < 1 ? 'et' : 'wt', 1); sb(P, OAK, dk, a - (a < 1 ? 0 : 0.012), a + (a < 1 ? 0.032 : 0.02), 0.86, 0.9, 0.55, D - 0.02, a < 1 ? 'et' : 'wt', 0); }
  for (let d = 1.6; d < D - 0.6; d += 1.9) for (let a = 1.7; a < W - 0.8; a += 2.2) { P.qh('env_matte', a - 0.06, a + 0.06, d - 0.06, d + 0.06, H + 0.009, false, IRON); glow(P, a - 0.035, a + 0.035, d - 0.035, d + 0.035, H + 0.006, [3.6, 2.8, 1.85]); }
}
// paper lamp over a table: a drum of washi on a thin ring
export function drum(P, a, y, d, H, r = 0.2, h = 0.24, c = [1.55, 1.18, 0.74]) { turned(P, 'dine_glow', a, y, d, [[r * 0.97, 0], [r, h * 0.5], [r * 0.97, h]], c, 18, WASHI); for (const t of [0, h]) turned(P, 'env_matte', a, y + t, d, [[r * 1.015, -0.006], [r * 1.015, 0.006]], [0.06, 0.035, 0.02], 16); P.box('env_matte', a - 0.003, a + 0.003, y + h, H, d - 0.003, d + 0.003, INK, 'nsew'); glow(P, a - 0.04, a + 0.04, d - 0.04, d + 0.04, y + 0.05, [3.2, 2.3, 1.35]); }
export function stool(P, a, d, k, h = 0.584, c = [0.06, 0.045, 0.04]) { const [, oc] = k.wood; turned(P, M, a, h - 0.075, d, [[0, 0], [0.15, 0], [0.165, 0.012], [0.165, 0.03], [0, 0.03]], oc, 16, OAK); turned(P, M, a, h - 0.045, d, [[0.158, 0], [0.168, 0.014], [0.162, 0.034], [0.14, 0.044], [0, 0.046]], c, 16, LINEN); for (let i = 0; i < 4; i++) { const t = i * Math.PI / 2 + 0.785, x = Math.cos(t), z = Math.sin(t); sb(P, OAK, oc, a + x * 0.125 - 0.014, a + x * 0.125 + 0.014, 0, h - 0.07, d + z * 0.125 - 0.014, d + z * 0.125 + 0.014, 'nsew', 1); } for (const s of [-1, 1]) { sb(P, OAK, oc, a - 0.09, a + 0.09, 0.17, 0.19, d + s * 0.089 - 0.008, d + s * 0.089 + 0.008, 'nst'); sb(P, OAK, oc, a + s * 0.089 - 0.008, a + s * 0.089 + 0.008, 0.25, 0.27, d - 0.09, d + 0.09, 'ewt'); } }
export function chair(P, a, d, fd, k, c = [0.075, 0.05, 0.036]) {      // looks along fd
  const oc = k.wood[1], b = d - fd * 0.19; for (const p of [-0.185, 0.185]) { sb(P, OAK, oc, a + p - 0.016, a + p + 0.016, 0, 0.42, d + fd * 0.17 - 0.016, d + fd * 0.17 + 0.016, 'nsew', 1); sb(P, OAK, oc, a + p - 0.016, a + p + 0.016, 0, 0.83, b - 0.016, b + 0.016, 'nsewt', 1); sb(P, OAK, oc, a + p - 0.01, a + p + 0.01, 0.36, 0.42, Math.min(b, d + fd * 0.17), Math.max(b, d + fd * 0.17), 'ew'); }
  sb(P, OAK, oc, a - 0.2, a + 0.2, 0.7, 0.83, b - 0.011, b + 0.011, 'nstb'); sb(P, OAK, oc, a - 0.185, a + 0.185, 0.53, 0.58, b - 0.008, b + 0.008, 'nstb'); pad(P, a, 0.42, d, 0.42, 0.4, 0.055, c);
}
export function tableTop(P, l, c, a0, a1, d0, d1, y = 0.72, leg = true) { sb(P, l, c, a0, a1, y - 0.035, y, d0, d1, 'nsewtb', a1 - a0 >= d1 - d0 ? 0 : 1); if (leg) for (const a of [a0 + 0.04, a1 - 0.085]) for (const d of [d0 + 0.04, d1 - 0.085]) sb(P, OAK, c.map(v => v * 0.7), a, a + 0.045, 0, y - 0.035, d, d + 0.045, 'nsew', 1); }
function bottles(P, a0, a1, y, d, r) { for (let a = a0 + 0.07; a < a1 - 0.05; a += (props.low ? 0.19 : 0.15) + r() * 0.02) if (r() < 0.93) bottle(P, a, y, d + r() * 0.02, r); }
// kitchen wall behind a counter: tiles, two shelves, steel bench, hood, curtain to the back
function kitchen(S, P, a0, a1, d0, r, o = {}) {
  const D = S.D, k = S.k, oc = k.wood[1], dk = oc.map(v => v * 0.62); sd(P, TILE, o.tile || [0.5, 0.47, 0.4], a0, a1, 0, 2.5, D - 0.02); P.box('env_metal', a0 + 0.1, a1 - 1.2, 0, 0.86, D - 0.62, D - 0.03, [0.42, 0.42, 0.42], 'new'); P.box('env_metal', a0 + 0.08, a1 - 1.18, 0.86, 0.9, D - 0.64, D - 0.03, [0.62, 0.62, 0.62], 'newt');
  for (const y of [1.42, 1.86]) { sb(P, OAK, oc, a0 + 0.15, a1 - 1.25, y - 0.03, y, D - 0.32, D - 0.03, 'nbt'); glow(P, a0 + 0.2, a1 - 1.3, D - 0.3, D - 0.28, y - 0.0305, [1.9, 1.35, 0.75]); }
  bottles(P, a0 + 0.2, a0 + (a1 - a0) * 0.55, 1.86, D - 0.18, r); for (let a = a0 + (a1 - a0) * 0.58; a < a1 - 1.4; a += 0.17) turned(P, 'env_gloss', a, 1.86, D - 0.17, stack(4), [[0.66, 0.64, 0.58], [0.06, 0.09, 0.17], [0.27, 0.2, 0.14]][Math.floor(r() * 3)], 10);
  for (let a = a0 + 0.35; a < a1 - 1.5; a += 0.42) { const t = r(); if (t < 0.25) P.prop('pot_copper', a, 1.42, D - 0.18, r() * 6, 0.62); else if (t < 0.45) P.prop('pot_clay', a, 1.42, D - 0.18, r() * 6, 0.5); else if (t < 0.7) P.prop('bowl_wood', a, 1.42, D - 0.18, r() * 6, 0.8); else P.prop('jug_metal', a, 1.42, D - 0.18, r() * 6, 0.7); }
  for (const [u, t, s] of [[0.5, 'pot_copper', 1.15], [1.15, 'pan_copper', 1], [1.9, 'pot_clay', 0.95]]) if (a0 + u < a1 - 1.6) P.prop(t, a0 + u, 0.9, D - 0.33, u * 3, s);
  sb(P, OAK, dk, a1 - 1.06, a1 - 0.02, 0, 2.02, D - 0.05, D - 0.03, 'n'); for (let i = 0; i < 2; i++) sb(P, LINEN, k.noren[0], a1 - 1.02 + i * 0.5, a1 - 0.54 + i * 0.5, 0.95, 1.96, D - 0.075 - i * 0.006, D - 0.07, 'n');
}
// the wall beside the serving counter: panelling below, a lit niche with bowls and jars above
function wing(P, k, a0, a1, H, d, r) {
  const [ol, oc] = k.wood, dk = oc.map(v => v * 0.6), w = Math.min(1.7, a1 - a0 - 0.5), m = (a0 + a1) / 2, n0 = m - w / 2, n1 = m + w / 2, y0 = 1.12, y1 = 2.05; sb(P, OAK, dk, a0, a1, 0, 0.9, d - 0.02, d, 'nt', 1); sb(P, OAK, oc, a0, a1, 0.9, 0.93, d - 0.03, d, 'ntb', 0); if (w < 0.6) { sd(P, k.in[0], k.in[1], a0, a1, 0.93, H, d); return; }
  for (const [x0, x1, z0, z1] of [[a0, n0, 0.93, H], [n1, a1, 0.93, H], [n0, n1, 0.93, y0], [n0, n1, y1, H]]) sd(P, k.in[0], k.in[1], x0, x1, z0, z1, d);
  sd(P, OAK, dk, n0, n1, y0, y1, d + 0.24, -1, 0); sa(P, OAK, oc, d, d + 0.24, y0, y1, n0, 1); sa(P, OAK, oc, d, d + 0.24, y0, y1, n1, -1); sh(P, OAK, oc, n0, n1, d, d + 0.24, y0); sh(P, OAK, dk, n0, n1, d, d + 0.24, y1, false); const ym = 1.6; sb(P, OAK, oc, n0, n1, ym - 0.025, ym, d + 0.02, d + 0.24, 'ntb', 0); for (const y of [y1 - 0.001, ym - 0.026]) glow(P, n0 + 0.04, n1 - 0.04, d + 0.03, d + 0.045, y, [3.4, 2.8, 2.0]);
  for (const y of [y0, ym]) for (let a = n0 + 0.17; a < n1 - 0.1; a += 0.27) { const t = r(), c = [[0.62, 0.6, 0.54], [0.05, 0.08, 0.16], [0.24, 0.17, 0.11], [0.3, 0.36, 0.3]][Math.floor(r() * 4)]; if (t < 0.4) turned(P, 'env_gloss', a, y, d + 0.13, stack(4), c, 10); else if (t < 0.6) bottle(P, a, y, d + 0.13, r); else if (t < 0.8) turned(P, 'env_gloss', a, y, d + 0.13, TOKKURI.map(([x, h]) => [x * 1.7, h * 1.7]), c, 12); else P.prop('pot_clay', a, y, d + 0.13, r() * 6, 0.6); }
}
function counterRun(P, k, a0, a1, d0, d1, y, top = [HINOKI, [0.7, 0.48, 0.28]]) { sb(P, k.wood[0], k.wood[1].map(v => v * 0.8), a0, a1, 0.08, y - 0.05, d0 + 0.14, d1, 'nsew', 1); sb(P, STONE, IRON, a0 + 0.03, a1 - 0.03, 0, 0.08, d0 + 0.2, d1, 'nsew'); sb(P, top[0], top[1], a0 - 0.03, a1 + 0.03, y - 0.05, y, d0, d1 + 0.02, 'nsewtb', 0); glow(P, a0 + 0.08, a1 - 0.08, d0 + 0.17, d0 + 0.19, y - 0.0505, [2.0, 1.35, 0.7]); }

function room(S, P) {
  const kind = ROOM[S.b.cat] || 'booth', W = S.W, D = S.D, H = S.ceil - 0.02, k = S.k, r = S.r2, food = FOOD[S.b.cat] || FOOD.izakaya, [D0, D1] = S.doorCells, dm = (D0 + D1) / 2, N = P.isNull, oc = k.wood[1], wood = oc[0] < 0.2 ? [0.25, 0.145, 0.08] : oc, pk = (l) => l[Math.floor(r() * l.length)], cloth = k.noren[0][0] > 0.4 ? [0.11, 0.06, 0.04] : k.noren[0].map(v => v * 1.4 + 0.01);
  S.light(W / 2, 2.4, D / 2, [1, 0.84, 0.64], 0.8, 7, 'down');
  if (W < 6) {      // the three metre shop: a standing counter
    S.solid(0, W, 5, D, { force: true }); S.service('chef', [1.5, 4], [1.5, 5.8]); if (N) return; counterRun(P, k, 0.1, W - 0.1, 4.95, 5.5, 1.02); kitchen(S, P, 0.05, W - 0.05, 6, r); for (const a of [0.8, 1.6, 2.3]) P.prop('d_' + pk(food), a, 1.02, 5.2, r() * 6, 0.9); drum(P, 1.5, 1.95, 5.2, H); return;
  }
  // back: a serving counter with the kitchen behind it; in a counter shop the guests sit at it
  const bar = kind === 'counter', kd = bar ? 6.3 : 8.0, b0 = bar ? 1.2 : W / 2 - Math.min(2.4, W * 0.24), b1 = bar ? W - 1.2 : W / 2 + Math.min(2.4, W * 0.24), y = bar ? 1.0 : 1.04;
  S.solid(0, W, kd, D, { force: true });
  S.service('chef', [Math.round(W / 2) + 0.5 > W - 2 ? W / 2 : Math.floor(W / 2) + 0.5, kd - 0.8], [W / 2, kd + 1.15]);
  const seats = []; if (bar) { for (let a = b0 + 0.5; a < b1 - 0.35; a += 0.82) { if (Math.abs(a - W / 2) < 0.55) continue; S.spot('seat', a, kd - 0.45, 0, 1, { h: 0.584 }); seats.push(a); } for (const a of [W / 2 - 2, W / 2 + 2]) S.spot('staff', a, kd + 1.1, 0, -1); }
  if (!N) {
    counterRun(P, k, b0, b1, kd, kd + 0.62, y); if (!bar) for (const [a0, a1] of [[0.02, b0 - 0.03], [b1 + 0.03, W - 0.02]]) wing(P, k, a0, a1, H, kd, r);
    kitchen(S, P, bar ? 0.2 : b0 - 0.2, bar ? W - 0.2 : b1 + 0.2, kd, r, { tile: S.b.cat === 'yakiniku' ? [0.09, 0.08, 0.075] : undefined });
    if (bar) {
      for (const a of seats) { stool(P, a, kd - 0.45, k, 0.584, cloth); if (r() < 0.7) place(P, pk(food), a, y, kd + 0.2, 0, 1, r, r() < 0.5); cup(P, a + 0.27, y, kd + 0.13); }
      sb(P, OAK, oc, b0, b1, y, y + 0.13, kd + 0.5, kd + 0.62, 'nstew'); for (let a = b0 + 0.3; a < b1 - 0.2; a += 0.52) { if (S.b.cat === 'sushi') P.prop('d_nigiri', a, y + 0.13, kd + 0.56, r() * 0.4, 0.62); else if (r() < 0.6) P.prop(pk(['d_tsuyu', 'd_pickle', 'bowl_wood', 'ginger']), a, y + 0.13, kd + 0.56, r() * 6, 0.8); }
      for (let a = b0 + 0.6; a < b1 - 0.3; a += 1.5) drum(P, a, 1.98, kd + 0.35, H, 0.16, 0.2);
    } else { for (let a = b0 + 0.4; a < b1 - 0.3; a += 0.55) { const t = r(); if (t < 0.4) P.prop('d_' + pk(food), a, y, kd + 0.28, r() * 6, 0.95); else if (t < 0.7) for (let i = 0; i < 3; i++) turned(P, 'env_gloss', a + i * 0.1, y, kd + 0.3, TOKKURI, [[0.62, 0.6, 0.54], [0.08, 0.11, 0.19]][i % 2], 10); } for (const a of [W / 2 - 1.2, W / 2, W / 2 + 1.2]) drum(P, a, 2.0, kd + 0.3, H, 0.17, 0.22); }
  }
  // tables: booths along both walls, small tables between them, the way to the door stays free
  const grill = kind === 'grill', set = (a, d, fa, fd, ty) => { if (r() < 0.62) place(P, pk(food), a, ty, d, fa, fd, r, !grill && r() < 0.55); else cup(P, a + 0.12, ty, d + 0.05); };
  for (const side of [0, 1]) for (let d = 1.95; d < kd - 1.15; d += 2.12) {
    const A = (u) => side ? W - u : u, a0 = Math.min(A(0.08), A(1.4)), a1 = Math.max(A(0.08), A(1.4)); if (!S.solid(a0, a1, d - 0.36, d + 0.36, { pocket: 3 })) continue;
    for (const f of [-1, 1]) for (const u of [0.42, 1.02]) S.spot('seat', A(u), d + f * 0.72, 0, -f, { h: 0.46 }); if (N) continue;
    tableTop(P, OAK, wood, a0, a1, d - 0.36, d + 0.36, 0.72);
    for (const f of [-1, 1]) { const q = d + f * 0.74, b = d + f * 1.0; sb(P, k.wood[0], oc.map(v => v * 0.75), a0, a1, 0, 0.36, q - 0.21, q + 0.21, 'nsew', 1); pad(P, (a0 + a1) / 2, 0.36, q, a1 - a0, 0.44, 0.1, cloth); sb(P, k.wood[0], oc, a0, a1, 0, kind === 'tavern' ? 1.42 : 1.12, b - 0.025, b + 0.025, 'nsewt', 1); sb(P, LINEN, cloth, a0 + 0.04, a1 - 0.04, 0.52, 1.02, b - (f > 0 ? 0.075 : -0.025), b + (f > 0 ? -0.025 : 0.075), 'nsewt'); }
    if (grill) { const c = (a0 + a1) / 2; P.box('env_metal', c - 0.24, c + 0.24, 0.722, 0.727, d - 0.19, d + 0.19, [0.45, 0.4, 0.32], 'tnsew'); P.box('env_matte', c - 0.21, c + 0.21, 0.727, 0.732, d - 0.16, d + 0.16, [0.018, 0.017, 0.016], 't'); if (S.b.cat === 'yakiniku') { for (let i = -6; i < 7; i++) P.box('env_metal', c + i * 0.032 - 0.003, c + i * 0.032 + 0.003, 0.735, 0.741, d - 0.16, d + 0.16, [0.2, 0.19, 0.18], 'tew'); P.qh('env_glow', c - 0.17, c + 0.17, d - 0.12, d + 0.12, 0.7335, true, [0.9, 0.16, 0.03]); turned(P, 'env_metal', c, 1.62, d, [[0.16, 0], [0.15, 0.03], [0.055, 0.12], [0.055, H - 1.62]], [0.5, 0.3, 0.17], 14); } else P.prop('d_okonomi', c, 0.725, d, r() * 6, 0.8); }
    for (const f of [-1, 1]) for (const u of [0.38, 1.06]) if (!grill || r() < 0.6) set(A(u), d + f * 0.2, 0, -f, 0.72);
    if (!grill) drum(P, (a0 + a1) / 2, 1.72, d, H, 0.19, 0.22); else if (S.b.cat !== 'yakiniku') drum(P, (a0 + a1) / 2, 1.86, d, H, 0.15, 0.2);
  }
  if (W >= 9) for (const a of [W / 2 - 1.55, W / 2 + 1.55]) for (let d = 3.0; d < kd - 1.4; d += 2.12) {
    if (!S.solid(a - 0.35, a + 0.35, d - 0.35, d + 0.35, { pocket: 1 })) continue; for (const f of [-1, 1]) S.spot('seat', a, d + f * 0.62, 0, -f, { h: 0.475 }); if (N) continue;
    tableTop(P, OAK, wood, a - 0.35, a + 0.35, d - 0.35, d + 0.35); for (const f of [-1, 1]) { chair(P, a, d + f * 0.6, -f, k, cloth); set(a, d + f * 0.18, 0, -f, 0.72); }
  }
  if (N) return;
  // on the walls: menus on wooden strips, sake along a high shelf in the taverns, printed cards elsewhere
  for (const side of [0, 1]) { const a = side ? W - 0.05 : 0.05, f = side ? -1 : 1; if (kind === 'tavern' || kind === 'counter') { for (let d = 1.7; d < kd - 1.2; d += 2.2) printA(P, 'strips', d, d + 1.3, 1.72, 2.2, a, f); } else for (let d = 1.55; d < kd - 1; d += 2.12) { sb(P, OAK, oc.map(v => v * 0.6), Math.min(a, a + f * 0.02) - 0.004, Math.max(a, a + f * 0.02), 1.3, 2.08, d + 0.1, d + 0.68, f > 0 ? 'ensbt' : 'wnsbt'); printA(P, MENU[S.b.cat] || 'menu_niku', d + 0.13, d + 0.65, 1.325, 2.055, a + f * 0.022, f); } }
  if (kind === 'tavern') for (const side of [0, 1]) { const a0 = side ? W - 0.3 : 0.03, a1 = side ? W - 0.03 : 0.3; sb(P, OAK, oc, a0, a1, 2.36, 2.39, 1, kd - 0.4, side ? 'wtb' : 'etb', 1); for (let d = 1.15; d < kd - 0.5; d += (props.low ? 0.3 : 0.2) + r() * 0.03) turned(P, 'env_gloss', (a0 + a1) / 2, 2.39, d, r() < 0.7 ? ISSHO : BOTTLE, pk([[0.055, 0.03, 0.014], [0.03, 0.065, 0.035], [0.035, 0.055, 0.1], [0.5, 0.48, 0.42]]), 7); }
}

// closed: sliding lattice doors over dark paper with a wooden tag, instead of the grey roller shutter. Answers like the shutters' InstancedMesh (shops.js):
// one mesh a shop, made the first time it closes
export function dineDoors(ctx, S, root) {
  let made = null; const make = () => {
    const P = new Painter(null, S.f), [ol, oc] = S.k.wood, H = S.doorTop - 0.02, A0 = S.doorA0 + 0.06, A1 = S.doorA1 - 0.06, n = Math.max(2, Math.round((A1 - A0) / 1.25)), w = (A1 - A0) / n, dk = oc.map(v => v * 0.75); made = new THREE.Group();
    for (let i = 0; i < n; i++) {
      const a0 = A0 + i * w, a1 = a0 + w, d = 0.05 + (i % 2) * 0.03, b = (x0, x1, y0, y1, o = 0, F = 'newtb') => sb(P, ol, oc, x0, x1, y0, y1, d + o, d + 0.03, F);
      sd(P, WASHI, [0.34, 0.29, 0.22], a0, a1, 0.5, H, d + 0.028); sb(P, ol, dk, a0 + 0.05, a1 - 0.05, 0.06, 0.5, d + 0.012, d + 0.03, 'n', 1);
      for (const x of [a0, a1 - 0.055]) b(x, x + 0.055, 0, H); for (const [y, h] of [[0, 0.08], [0.48, 0.05], [H - 0.07, 0.07]]) b(a0 + 0.055, a1 - 0.055, y, y + h, 0.002, 'ntb'); for (const y of [1.18, 1.86]) b(a0 + 0.055, a1 - 0.055, y - 0.011, y + 0.011, 0.012, 'ntb');
      const m = Math.round((w - 0.11) / (props.low ? 0.11 : 0.07)); for (let j = 1; j < m; j++) { const x = a0 + 0.055 + (w - 0.11) * j / m; b(x - 0.0085, x + 0.0085, 0.53, H - 0.07, 0.008, 'new'); }
      sb(P, OAK, INK, i % 2 ? a0 + 0.02 : a1 - 0.035, i % 2 ? a0 + 0.035 : a1 - 0.02, 1.0, 1.16, d - 0.002, d, 'n');
    }
    const m = (S.doorCells[0] + S.doorCells[1]) / 2; sb(P, OAK, [0.5, 0.36, 0.22], m - 0.19, m + 0.19, 1.32, 1.72, 0.012, 0.035, 'nsewtb', 1); letters(S, P, 'w:closed', 'a', m, 1.56, 0.012, 0.1, 0.3, { dep: 0, col: INK }); letters(S, P, 'w:closed', 'b', m, 1.42, 0.012, 0.035, 0.26, { dep: 0, col: INK });
    P.box('env_matte', m - 0.002, m + 0.002, 1.72, 1.86, 0.03, 0.034, INK, 'new'); for (const q of P.gb.build(ctx.materials, { name: 'dinedoors' })) made.add(q); root.add(made);
  };
  return { instanceMatrix: {}, setMatrixAt(i, m) { const on = m.determinant() !== 0; if (on && !made) make(); if (made) made.visible = on; } };
}
