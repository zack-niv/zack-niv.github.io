// =============================================================================
// ?look=props: walls, show windows and seats of the big halls of Namba CITY 1F and B1 (courts, plaza, side passages).
//
// The architecture leaves the walls of these spaces to us (arch/cityfloors.js: own). A wall is a row of bays about 5 m wide, each one
// item of world/props.js (built and released with its 32 m chunk): stone piers, and between them a show window, oak slats, a plain
// panel with big letters or the service doors. Frame: a along the wall, d < 0 = into the hall, d > 0 = into the wall.
// =============================================================================
import * as THREE from 'three';
import { WHITE } from './kit.js?v=8566995';
import { props } from '../../render/props.js?v=8566995';
import { letters } from './citykit.js?v=8566995';
import { rng, hash } from '../../core/rng.js?v=8566995';

const BLACK = [0.03, 0.03, 0.033], INK = [0.05, 0.05, 0.055], BRASS = [0.72, 0.55, 0.3], STEEL = [0.62, 0.63, 0.64], PLASTER = [0.84, 0.825, 0.79], BOARD = [0.88, 0.865, 0.83], OAK = [1, 0.95, 0.88], STONE = [0.74, 0.715, 0.67], WARM = [2.3, 2.0, 1.62];
const LEATHER = [[0.32, 0.17, 0.09], [0.09, 0.085, 0.085], [0.62, 0.4, 0.22], [0.42, 0.09, 0.1], [0.75, 0.68, 0.57], [0.17, 0.22, 0.3]];
const NICHE = { sand: [0.7, 0.6, 0.48], blush: [0.68, 0.47, 0.41], sage: [0.36, 0.42, 0.34], ink: [0.09, 0.1, 0.125], cream: [0.84, 0.8, 0.72], plum: [0.22, 0.08, 0.1], oak: null };

// ---- the plan: walls as [x0, z0, x1, z1, normal, height, bays], bays = [kind, ...]; run once, before the other furniture is placed ----
const W1 = (n, c, set) => ['window', n, c, set];
const WALLS = {
  city_1f_court: [
    [-30, 50, -30, 86, [1, 0], 5.97, [['slat'], W1('NAMI NAMI', 'blush', 0), ['word', '1F'], W1('STUDIO KASANE', 'sand', 1), ['slat'], ['service'], W1('Tea Utensils Chaki', 'sage', 4)]],
    [30, 50, 30, 86, [-1, 0], 5.97, [W1('URBAN FIELD', 'ink', 2), ['slat'], W1('Wallet Works', 'cream', 3), ['word', 'Namba CITY'], W1('La Fleur Mignonne', 'sand', 0), ['service'], ['slat']]],
    [-30, 50, -5, 50, [0, 1], 5.97, [['poster', 1], ['slat'], W1('Trail Head', 'sage', 2), ['niche', 0], W1('Urban Kimono Lab', 'plum', 1)]],
    [5, 50, 30, 50, [0, 1], 5.97, [W1('Hat Trick', 'cream', 3), ['niche', 1], W1('Midnight Market', 'ink', 0), ['slat'], ['poster', 0]]],
    [-30, 86, -5, 86, [0, -1], 5.97, [['slat'], W1('KOTOBUKI DENIM', 'ink', 2), ['niche', 1], ['slat'], ['poster', 2]]],
    [5, 86, 30, 86, [0, -1], 5.97, [['poster', 3], ['slat'], ['niche', 0], W1('WEEKEND HOUSE', 'blush', 1), ['slat']]],
  ],
  city_1f_main: [[-5, 180, 5, 180, [0, -1], 4, [['end', 2]]]],
  city_1f_x1: pass(40, 46, 4, [W1('STUDIO KASANE', 'sand', 0), W1('Hat Trick', 'cream', 3), W1('Room Ninety', 'sage', 4), W1('STEEL BLUE', 'ink', 2), W1('Walk Walk', 'cream', 8), W1('WEEKEND HOUSE', 'blush', 1), W1('Baumkuchen Kirin', 'oak', 5), W1('NAMI NAMI', 'sand', 0)]), city_1f_x2: pass(130, 136, 4, [W1('NAMI NAMI', 'blush', 1), W1('Kitchen Hakobune', 'sage', 4), W1('Kutsu no Hanada', 'cream', 8), W1('KOTOBUKI DENIM', 'ink', 2), W1('Tane Tane', 'oak', 4), W1('Urban Kimono Lab', 'plum', 1), W1('Donut Marumaru', 'blush', 5), W1('Wallet Works', 'cream', 3)]),
};
// B1: more brick and oak, everyday things in the windows
Object.assign(WALLS, {
  city_b1_north: [
    [-30, -62, 30, -62, [0, 1], 3.6, [['slat'], W1('Audio Plaza', 'ink', 6), ['brick'], ['slat'], W1('Utsuwa Shiki', 'sage', 4), ['word', 'Namba CITY'], W1('Bag Garden', 'cream', 3), ['slat'], ['brick'], ['service'], ['brick'], ['slat']]],
    [30, -62, 30, -40, [-1, 0], 3.6, [['slat'], W1('Taiyaki Namba', 'blush', 5), ['word', 'B1'], ['slat']]],
    [-30, -46, -30, -40, [1, 0], 3.6, [['slat']]], [-30, -62, -30, -60, [1, 0], 3.6, [['brick']]],
    [-30, -40, -5, -40, [0, -1], 3.6, [['slat'], W1('Shoseki Namba', 'oak', 7), W1('ANCHOR STREET', 'sand', 2), ['brick'], ['slat']]],
    [5, -40, 30, -40, [0, -1], 3.6, [['slat'], ['brick'], W1('Parfait Hoshi', 'blush', 5), W1('Camp Kansai', 'sage', 2), ['slat']]],
  ],
  city_b1_court: [
    [-30, 50, -30, 86, [1, 0], 4, [['slat'], W1('Tsumugi', 'sand', 1), ['word', 'B1'], W1('Step Up', 'cream', 8), ['brick'], ['service'], ['slat']]],
    [30, 50, 30, 86, [-1, 0], 4, [['slat'], W1('AOZORA', 'sage', 0), ['brick'], ['word', 'Namba CITY'], ['brick'], W1('Pearl Osaka', 'plum', 3), ['slat']]],
    [-30, 50, -5, 50, [0, 1], 4, [['brick'], ['slat'], W1('FOG & FERN', 'sage', 1), ['niche', 0], ['slat']]], [5, 50, 30, 50, [0, 1], 4, [['slat'], ['niche', 1], W1('Mont Blanc Kuri', 'cream', 5), ['slat'], ['brick']]],
    [-30, 86, -5, 86, [0, -1], 4, [['slat'], ['plain'], W1('Utsuwa Shiki', 'sage', 4), ['brick'], ['slat']]], [5, 86, 30, 86, [0, -1], 4, [['slat'], ['brick'], W1('Hitotsubu', 'sand', 0), ['plain'], ['slat']]],
  ],
  city_b1_x1: pass(30, 36, 3.4, [W1('Audio Plaza', 'ink', 6), W1('Tsumugi', 'sand', 1), W1('Shoseki Namba', 'oak', 7), W1('Mont Blanc Kuri', 'cream', 5), W1('AOZORA', 'sage', 0), W1('Bag Garden', 'cream', 3), W1('Yonaga Books', 'sage', 7), W1('River Side Outdoor', 'sand', 2)]), city_b1_x2: pass(96, 102, 3.4, [W1('Step Up', 'cream', 8), W1('Hitotsubu', 'sage', 0), W1('Utsuwa Shiki', 'sage', 4), W1('Mori Gurashi', 'oak', 2), W1('Bijou Momo', 'plum', 3), W1('Hello Sunday', 'blush', 1), W1('Taiyaki Namba', 'cream', 5), W1('Run Run', 'cream', 8)]),
  city_b1_dining: [[-8, 186, 8, 186, [0, -1], 3.2, [['slat'], ['word', 'Dining Street'], ['slat']]], [-8, 150, -5, 150, [0, 1], 3.2, [['slat']]], [5, 150, 8, 150, [0, 1], 3.2, [['slat']]]],
});
// a side passage: windows, a planted niche and posters along it, something green and bright at its far end. win: eight windows
function pass(z0, z1, H, w) {
  return [
    [-30, z0, -5, z0, [0, 1], H, [['poster', 0], ['slat'], w[0], ['niche', 0], w[1]]], [-30, z1, -5, z1, [0, -1], H, [w[2], ['service'], w[3], ['slat'], ['poster', 1]]],
    [5, z0, 30, z0, [0, 1], H, [w[4], ['niche', 1], w[5], ['slat'], ['poster', 2]]], [5, z1, 30, z1, [0, -1], H, [['poster', 3], ['slat'], w[6], ['service'], w[7]]],
    [-30, z0, -30, z1, [1, 0], H, [['end', 0]]], [30, z0, 30, z1, [-1, 0], H, [['end', 1]]],
  ];
}
// islands of green with a bench around them: [x, z]
const ISLANDS = { city_1f_court: [[-13, 59], [-13, 77], [-22, 68], [22.5, 59], [22.5, 77]], city_b1_court: [[-13, 59], [-13, 77], [-22, 68], [23, 59], [23, 77]] };
// hanging rings of light: [x, z, radius, height of the light above the floor]
const RINGS = { city_1f_court: [[8, 60, 1.9, 4.3], [8, 68, 2.5, 3.9], [8, 76, 1.9, 4.3]] };

export function planHalls(S, LAYOUT) {
  for (const [level, z0, z1] of [['1F', 111, 124], ['B1', 55, 70]]) S._push({ k: 'cityunder', level, x: 0, z: 0, rot: 0, z0, z1 });
  for (const [level, z] of [['1F', -39.55], ['B1', -39.6]]) for (const back of [0, 1]) S._push({ k: 'citygate', level, x: 0, z, rot: back * Math.PI, back });
  for (const id in WALLS) {
    const sp = LAYOUT.spaces.find(s => s.id === id), lv = sp.level;
    WALLS[id].forEach(([x0, z0, x1, z1, n, H, plan], k) => {
      const W = Math.abs(x1 - x0) + Math.abs(z1 - z0), w = W / plan.length, rot = Math.atan2(-n[0], -n[1]), c = Math.cos(rot), s = -Math.sin(rot), ox = c < -0.5 ? x1 : x0, oz = s < -0.5 ? z1 : z0;
      plan.forEach((b, i) => S._push({ k: 'cityhall', level: lv, x: ox + c * i * w, z: oz + s * i * w, rot, n, w, H, b, id: `${id}|${k}|${i}`, last: i === plan.length - 1, first: i === 0 }));
    });
    for (const [x, z] of ISLANDS[id] || []) {
      S._box(lv, x, z, 1.62, 1.62); S._claim(lv, [x, z], [1, 0], [0, 1], 2.6, -2.6, 2.6, true); S._push({ k: 'cityisland', level: lv, x, z, rot: 0, id: `${id}|${x}|${z}` });
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + 0.3; S.seats.push({ level: lv, x: x + Math.cos(a) * 1.42, z: z + Math.sin(a) * 1.42, yaw: Math.atan2(-Math.cos(a), -Math.sin(a)), sit: true, kind: 'bench' }); }
    }
    for (const [x, z, r, y] of RINGS[id] || []) S._push({ k: 'cityring', level: lv, x, z, rot: 0, r, y, H: sp.ceil });
  }
}

// ---- shapes with their own metre UVs, so the oak and stone keep their scale ----
const _ring = new Map();
function ring(r0, r1, y0, y1, n = 40, parts = 'ito') {      // parts: i inner side, t top, o outer side, b bottom
  const key = [r0, r1, y0, y1, n, parts].join(); let g = _ring.get(key); if (g) return g;
  const p = [], nn = [], uv = []; const quad = (A, N, U) => { for (const i of [0, 1, 2, 0, 2, 3]) { p.push(...A[i]); nn.push(...N[i]); uv.push(...U[i]); } };
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2, C = [Math.cos(a), Math.sin(a)], D = [Math.cos(b), Math.sin(b)], P = (d, r, y) => [d[0] * r, y, d[1] * r], u = [a * r1, b * r1];
    const side = (r, s) => quad(s > 0 ? [P(D, r, y0), P(C, r, y0), P(C, r, y1), P(D, r, y1)] : [P(C, r, y0), P(D, r, y0), P(D, r, y1), P(C, r, y1)], s > 0 ? [D, C, C, D].map(d => [d[0] * s, 0, d[1] * s]) : [C, D, D, C].map(d => [d[0] * s, 0, d[1] * s]), s > 0 ? [[u[1], y0], [u[0], y0], [u[0], y1], [u[1], y1]] : [[u[0], y0], [u[1], y0], [u[1], y1], [u[0], y1]]);
    const flat = (y, s) => quad(s > 0 ? [P(C, r0, y), P(D, r0, y), P(D, r1, y), P(C, r1, y)] : [P(C, r1, y), P(D, r1, y), P(D, r0, y), P(C, r0, y)], [0, 0, 0, 0].map(() => [0, s, 0]), (s > 0 ? [[u[0], r0], [u[1], r0], [u[1], r1], [u[0], r1]] : [[u[0], r1], [u[1], r1], [u[1], r0], [u[0], r0]]));
    if (parts.includes('o')) side(r1, 1); if (parts.includes('i') && r0 > 0) side(r0, -1); if (parts.includes('t')) flat(y1, 1); if (parts.includes('b')) flat(y0, -1);
  }
  g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); _ring.set(key, g); return g;
}

// upright oak slats: the scanned-look slat texture turned by a quarter, so it stays calm far away where real slats would flicker
const slats = (P, a0, a1, y0, y1, d) => P.qd('wall_slats', a0, a1, y0, y1, d, -1, WHITE, [[y0, a1], [y0, a0], [y1, a0], [y1, a1]]);
const shadowGap = (P, a0, a1, y, d) => P.box('env_matte', a0, a1, y - 0.012, y + 0.012, d - 0.001, d, BLACK, 'n');

// ---- one bay ----
export function cityhall(S, P, R, it) {
  const { w, H } = it, b = it.b, r = rng(hash('hall|' + it.id)), kind = b[0], tall = H > 5, e = 0.26, top = tall ? 3.55 : H;
  const B1 = it.level === 'B1', PIER = B1 ? 'wall_brick' : 'wall_marble', plaster = B1 ? [0.83, 0.785, 0.7] : PLASTER;
  // pier: stone (B1: glazed brick), half of it on each side of the joint between two bays
  for (const [a0, a1] of [[0, e], [w - e, w]]) { P.box(PIER, a0, a1, 0, H, -0.1, 0, WHITE, a0 ? 'nw' : 'ne'); P.box('env_metal', a0, a1, 0, 0.12, -0.108, -0.1, [0.3, 0.3, 0.31], 'nt'); }
  const A0 = e, A1 = w - e, m = w / 2;
  if (tall) {      // above the bays one calm plaster field, a brass line under it
    P.qd('env_matte', A0, A1, top + 0.05, H, 0, -1, PLASTER); P.box('env_metal', A0, A1, top, top + 0.05, -0.03, 0, BRASS, 'nbt'); shadowGap(P, A0, A1, 4.78, 0);
  }
  if (kind !== 'window') { P.box('env_metal', A0, A1, 0, 0.12, -0.012, 0, [0.3, 0.3, 0.31], 'nt'); }
  if (kind === 'slat') { slats(P, A0, A1, 0.12, top, -0.004); if (tall) P.qh('env_glow', A0 + 0.05, A1 - 0.05, -0.028, -0.012, top - 0.001, false, WARM); }
  else if (kind === 'window') window_(S, P, it, A0, A1, top, r, PIER, plaster);
  else if (kind === 'niche' || kind === 'end') niche(S, P, it, A0, A1, top, plaster, r);
  else if (kind === 'poster') {
    P.qd('env_matte', A0, A1, 0.12, top, 0, -1, plaster); shadowGap(P, A0, A1, 2.72, 0);
    [ADS[b[1] * 2 % 6], ADS[(b[1] * 2 + 1) % 6]].forEach((k, i) => { const a = m + (i ? 1.02 : -1.02), reg = R.poster(k, true), q = 0.68, y0 = 0.52, y1 = y0 + 2 * q * reg.h / reg.w; P.box('env_metal', a - q - 0.035, a + q + 0.035, y0 - 0.035, y1 + 0.035, -0.05, 0, BLACK, 'newtb'); P.tq(reg, a - q, a + q, y0, y1, -0.051, -1); P.qh('env_glow', a - q, a + q, -0.13, -0.11, y1 + 0.16, false, WARM); P.box('env_metal', a - q, a + q, y1 + 0.161, y1 + 0.18, -0.14, 0, BLACK, 'nsewt'); });
  }
  else if (kind === 'brick') { P.qd('wall_brick', A0, A1, 0.12, 1.15, 0, -1, WHITE); P.box('floor_shopwood', A0, A1, 1.15, 1.19, -0.05, 0, OAK, 'ntb'); P.qd('env_matte', A0, A1, 1.19, top, 0, -1, plaster); frames(P, A0, A1, r); }
  else {
    const col = kind === 'word' ? [0.8, 0.775, 0.735] : plaster; P.qd('env_matte', A0, A1, 0.12, top, 0, -1, col);
    for (const a of kind === 'service' ? [m - 0.95, m + 0.95] : [A0 + (A1 - A0) / 3, A0 + (A1 - A0) * 2 / 3]) P.box('env_matte', a - 0.005, a + 0.005, 0.12, top, -0.001, 0, [0.2, 0.19, 0.18], 'n');
    shadowGap(P, A0, A1, 2.4, 0);
    if (kind === 'word') word(S, P, b[1], m, tall ? 1.95 : 2.0, -0.002, tall ? 1.15 : 0.6, A1 - A0 - 0.6);
    if (kind === 'service') service(P, R, m);
  }
}
export function word(S, P, name, a, y, d, h, maxW, o = {}) { letters({ b: { en: name }, kit: { lit: 0 } }, P, o.part || 'a', a, y, d, h, maxW, { dep: h * 0.06, col: o.col || BRASS.map(v => v * 0.62), lit: o.lit || 0 }); }

// staff door, fire hose and extinguisher, all flush in the panel
function service(P, R, m) {
  const G = [0.7, 0.68, 0.64]; P.box('env_matte', m - 0.52, m + 0.52, 0.0, 2.14, -0.018, 0, G, 'newt'); P.box('env_matte', m - 0.47, m + 0.47, 0.01, 2.09, -0.022, -0.018, [0.77, 0.755, 0.715], 'n'); P.box('env_metal', m + 0.33, m + 0.44, 1.0, 1.02, -0.075, -0.06, STEEL); P.box('env_metal', m + 0.42, m + 0.44, 1.0, 1.02, -0.06, -0.02, STEEL);
  P.tq(R.label('関係者以外立入禁止', '#e9e5db', '#4a4640', 256, 40), m - 0.3, m + 0.3, 1.62, 1.62 + 0.6 * 40 / 256, -0.024, -1);
  const h = m + 1.5; P.box('env_metal', h - 0.4, h + 0.4, 0.5, 1.75, -0.03, 0, [0.72, 0.7, 0.66], 'newtb'); P.tq(R.label('消火栓', '#b3261e', '#ffffff', 192, 48), h - 0.3, h + 0.3, 1.45, 1.6, -0.032, -1); P.geo('env_glow', 'sphere', h, 1.9, -0.03, 0, 0.045, [1.6, 0.12, 0.08]);
}

// ---- a lit recess with greenery and pots (kind end: the view at the end of a passage, nearly as wide as the wall) ----
const ADS = ['museum', 'cosme', 'expo', 'concert', 'travel', 'movie'];
function niche(S, P, it, A0, A1, top, plaster, r) {
  const end = it.b[0] === 'end', B1 = it.level === 'B1', m = (A0 + A1) / 2, hw = end ? (A1 - A0) / 2 - 0.35 : 1.35, y0 = end ? 0.42 : 0.7, y1 = end ? 2.75 : 2.55, D = end ? 1.1 : 0.55, a0 = m - hw, a1 = m + hw, IN = B1 ? [0.62, 0.52, 0.4] : [0.8, 0.76, 0.68], BACK = B1 ? 'wall_brick' : end ? 'wall_marble' : 'env_matte';
  for (const [p, q, u, v] of [[A0, a0, 0.12, top], [a1, A1, 0.12, top], [a0, a1, 0.12, y0], [a0, a1, y1, top]]) P.qd('env_matte', p, q, u, v, 0, -1, plaster);
  P.qd(BACK, a0, a1, y0, y1, D, -1, BACK === 'env_matte' ? IN : WHITE); P.qa('env_matte', 0, D, y0, y1, a0, 1, IN); P.qa('env_matte', 0, D, y0, y1, a1, -1, IN); P.qh('env_matte', a0, a1, 0, D, y1, false, IN);
  P.box(B1 ? 'floor_shopwood' : 'wall_marble', a0 - 0.05, a1 + 0.05, y0 - 0.05, y0, -0.06, D, B1 ? OAK : WHITE, 'ntb'); P.qh('env_glow', a0 + 0.05, a1 - 0.05, 0.05, 0.08, y1 - 0.004, false, WARM); P.qh('env_glow', a0 + 0.05, a1 - 0.05, D - 0.06, D - 0.04, y1 - 0.004, false, WARM);
  if (it.b[1] === 2) word(S, P, 'Namba CITY', m, 2.05, D - 0.002, 0.5, hw * 1.2);
  const set = it.b[1] ? ['ceramic_vase_02', 'antique_ceramic_vase_01', 'jug_01', 'ceramic_vase_04'] : ['antique_ceramic_vase_01', 'ceramic_vase_01', 'ceramic_vase_03', 'jug_01'], n = end ? (hw > 3 ? 7 : 5) : 3, L = [];
  for (let i = 0; i < n; i++) {
    const a = a0 + (i + 0.5) * (a1 - a0) / n + (r() - 0.5) * 0.15, d = D * (0.42 + r() * 0.16);
    if (i % 2 === (end ? 0 : 1)) L.push(['g', a, y0, d, r() * 6, end ? 4 + r() * 1.4 : 2.6]);      // the scan brings its own fluted pot
    else L.push(['p', a, y0, d, r() * 6, end ? 2.4 : 1.5, set[i % 4]]);
  }
  for (const [k, a, y, d, yaw, s] of L) if (k === 'g') props.green(it.level, P.f, a, y, d, yaw, s);
  props.hall('hall|' + it.id, it.level, () => { for (const [k, a, y, d, yaw, s, t] of L) if (k === 'p') P.prop(t, a, y, d, yaw, s); });
}

// ---- a show window: a lit box 0.9 m deep behind black-framed glass, the tenant's name over it ----
const SETS = [
  (P, q, r) => { q('mq_coat', -0.95, 0, 0.5, 0.25); q('mq_skirt', 0.05, 0, 0.6, -0.1); q('mq_casual', 1.0, 0, 0.5, -0.3); plinth(P, q, 1.62, 0.5, 'bag_tote', r, 0.9); },
  (P, q, r) => { q('mq_jacket', -0.6, 0.24, 0.55, 0.2); q('mq_skirt', 0.55, 0, 0.52, -0.2); plinth(P, q, -1.55, 0.62, 'bag_hand', r, 1); plinth(P, q, 1.5, 0.95, 'bag_small', r, 1); P.stage(-1.1, -0.1, 0.24); },
  (P, q, r) => { q('mq_casual', -0.9, 0, 0.55, 0.35); q('mq_jacket', 0.75, 0, 0.55, -0.25); plinth(P, q, -0.05, 0.42, 'boot', r, 1.1, 2); plinth(P, q, 1.6, 0.8, 'hat', r, 1.1); plinth(P, q, -1.7, 0.6, 'bag_tote', r, 0.9); },
  (P, q, r) => { [[-1.6, 0.55, 'bag_hand'], [-0.95, 0.95, 'bag_tote'], [-0.3, 0.4, 'bag_small'], [0.35, 1.15, 'bag_hand'], [1.0, 0.7, 'hat'], [1.62, 0.95, 'bag_small']].forEach(([a, h, t]) => plinth(P, q, a, h, t, r, 1.05)); },
  (P, q, r) => { [[-1.6, 0.7, 'ceramic_vase_01', 1.1], [-1.0, 0.4, 'jug_01', 1.3], [-0.35, 0.95, 'antique_ceramic_vase_01', 1.05], [0.35, 0.55, 'tea_set_01', 0.85], [1.0, 0.8, 'ceramic_vase_03', 1.05], [1.62, 0.45, 'ceramic_vase_04', 1.2]].forEach(([a, h, t, s]) => plinth(P, q, a, h, t, r, s)); },
  // 5 sweets and bread, 6 sound, 7 a reading corner, 8 shoes
  (P, q, r) => { [[-1.5, 0.75, 'strawberry_chocolate_cake', 1.5], [-0.85, 0.45, 'wicker_basket_01', 0.9], [-0.2, 0.95, 'carrot_cake', 1.5], [0.45, 0.6, 'melonpan', 1.8], [1.05, 0.85, 'strawberry_chocolate_cake', 1.5], [1.6, 0.5, 'wicker_basket_01', 0.9]].forEach(([a, h, t, s]) => plinth(P, q, a, h, t, r, s)); for (const [a, h] of [[-0.85, 0.45], [1.6, 0.5]]) for (let i = 0; i < 4; i++) q(['croissant', 'campagne', 'croissant', 'milkroll'][i], a + (i % 2 - 0.5) * 0.16, h + 0.07 + (i > 1 ? 0.03 : 0), 0.44 + (i > 1 ? 0.12 : 0), i * 1.3, 1); },
  (P, q, r) => { [[-1.4, 0.6, 'boombox', 1.2], [-0.5, 0.95, 'gamepad', 1.6], [0.35, 0.5, 'boombox', 1.2], [1.0, 0.95, 'watch', 1.8], [1.6, 0.7, 'mantel_clock', 1.1]].forEach(([a, h, t, s]) => plinth(P, q, a, h, t, r, s)); },
  (P, q, r) => { [[-1.4, 0.55, 'tea_set_01', 0.8], [1.45, 0.8, 'ceramic_vase_02', 1.1]].forEach(([a, h, t, s]) => plinth(P, q, a, h, t, r, s)); for (let c = 0; c < 4; c++) for (let l = 0; l < 3; l++) { const y = P.y0 + l * 0.34, a = P.m - 0.7 + c * 0.42; if (l) P.box('floor_shopwood', a - 0.2, a + 0.22, y - 0.02, y, 0.4, 0.72, OAK); for (let u = a - 0.17; u < a + 0.17;) { const b = 0.022 + r() * 0.028, h = 0.19 + r() * 0.08; P.box('env_matte', u, u + b, y, y + h, 0.45, 0.62, pick(BOOK, r), 'newt'); u += b + 0.002; } } },
  (P, q, r) => { [[-1.6, 0.4, 'loafer'], [-0.95, 0.75, 'boot'], [-0.3, 0.5, 'pump'], [0.35, 0.9, 'canvas_white'], [1.0, 0.6, 'loafer'], [1.62, 0.8, 'boot']].forEach(([a, h, t]) => plinth(P, q, a, h, t, r, 1.05, 2)); },
];
const BOOK = [[0.55, 0.2, 0.14], [0.16, 0.24, 0.3], [0.8, 0.74, 0.6], [0.3, 0.36, 0.27], [0.7, 0.5, 0.22], [0.12, 0.12, 0.13], [0.62, 0.6, 0.56]], pick = (l, r) => l[Math.floor(r() * l.length)];
function plinth(P, q, a, h, t, r, sc, n = 1) {
  const x = P.m + a, y = P.y0; P.box('env_matte', x - 0.21, x + 0.21, y, y + h, 0.28, 0.7, P.tone, 'nsewt');
  for (let i = 0; i < n; i++) q(t, a + (n > 1 ? (i - 0.5) * 0.14 : 0), h, 0.49, 0.25 * (r() - 0.5) + (n > 1 ? 0.5 : 0), sc, /^bag/.test(t) ? LEATHER[Math.floor(r() * LEATHER.length)] : null);
}
// a loose row of framed prints: brush marks and stones, no words
const PRINT = [[0.55, 0.3, 0.2], [0.2, 0.27, 0.24], [0.62, 0.5, 0.3], [0.16, 0.2, 0.29], [0.45, 0.43, 0.38]];
function frames(P, A0, A1, r) {
  const n = 3, m = (A0 + A1) / 2; for (let i = 0; i < n; i++) {
    const a = m + (i - 1) * 1.05, w = 0.36, y0 = 1.5, y1 = 2.42, c = PRINT[Math.floor(r() * PRINT.length)], c2 = PRINT[Math.floor(r() * PRINT.length)]; P.box('env_matte', a - w, a + w, y0, y1, -0.03, 0, [0.09, 0.065, 0.045], 'newtb'); P.qd('env_matte', a - w + 0.025, a + w - 0.025, y0 + 0.025, y1 - 0.025, -0.031, -1, [0.86, 0.84, 0.78]);
    const e = (x, y, s, t, col, k) => P.geo('env_matte', 'sphere', a + x, y0 + y, -0.032 - k * 0.0006, 0, [s, t, 0.0008], col); e((r() - 0.5) * 0.12, 0.36, 0.17, 0.13 + r() * 0.05, c, 0); e((r() - 0.5) * 0.16, 0.56 + r() * 0.1, 0.09, 0.09, c2, 1); P.qd('env_matte', a - 0.17, a + 0.17, y0 + 0.2, y0 + 0.212, -0.034, -1, [0.1, 0.09, 0.08]);
  }
}
function window_(S, P, it, A0, A1, top, r, PIER, plaster) {
  const [, name, tint, set] = it.b, y0 = 0.32, y1 = Math.min(top - 0.62, 2.95), a0 = A0 + 0.12, a1 = A1 - 0.12, D = 0.92, wall = NICHE[tint];
  // surround: stone sill, dark steel frame, header with the name
  P.qd(PIER, A0, A1, 0, y0, 0, -1, WHITE); P.box('env_metal', A0, A1, 0, 0.12, -0.012, 0, [0.3, 0.3, 0.31], 'nt'); P.qd('env_matte', A0, A1, y1, top, 0, -1, plaster); for (const [p, q] of [[A0, a0], [a1, A1]]) P.qd('env_matte', p, q, y0, y1, 0, -1, plaster);
  for (const a of [a0, a1]) P.box('env_metal', a - 0.03, a + 0.03, y0, y1, -0.03, 0.03, BLACK, 'nsew'); for (const y of [y0, y1]) P.box('env_metal', a0 - 0.03, a1 + 0.03, y - 0.03, y + 0.03, -0.03, 0.03, BLACK, 'nstb');
  P.qd('glass_show', a0, a1, y0, y1, 0, -1, WHITE);
  // the box
  if (wall) P.qd('env_matte', a0, a1, y0, y1, D, -1, wall); else slats(P, a0, a1, y0, y1, D);
  const side = (wall || [0.6, 0.45, 0.3]).map(v => v * 0.94); P.qa('env_matte', 0, D, y0, y1, a0, 1, side); P.qa('env_matte', 0, D, y0, y1, a1, -1, side); P.qh('floor_shopwood', a0, a1, 0, D, y0, true, OAK); P.qh('env_matte', a0, a1, 0, D, y1, false, INK);
  for (let i = 0, n = 6; i < n; i++) { const a = a0 + (i + 0.5) * (a1 - a0) / n; P.geoT('env_matte', 'cyl6', a, y1 - 0.16, 0.2, Math.PI, -0.4, [0.04, 0.15, 0.04], BLACK); P.qh('env_glow', a - 0.035, a + 0.035, 0.2, 0.27, y1 - 0.165, false, WARM); }
  P.qh('env_glow', a0 + 0.05, a1 - 0.05, D - 0.05, D - 0.03, y1 - 0.004, false, WARM);      // and a line that washes the back
  word(S, P, name, w2(A0, A1), y1 + 0.31, -0.002, 0.2, (A1 - A0) * 0.7, { col: [0.03, 0.028, 0.026] });
  const m = w2(A0, A1), dark = wall && wall[0] < 0.3; P.m = m; P.y0 = y0; P.tone = dark ? [0.5, 0.47, 0.42] : BOARD; P.stage = (p, q, h) => P.box('env_matte', m + p, m + q, y0, y0 + h, 0.15, 0.85, P.tone, 'nsewt');
  const L = []; SETS[set](P, (t, a, y, d, yaw, sc = 1, col = null) => L.push([t, m + a, y0 + y, d, Math.PI + yaw, sc, col]), r); props.hall('hall|' + it.id, it.level, () => { for (const q of L) P.prop(...q); });
}
const w2 = (a, b) => (a + b) / 2;

// ---- a round planter with an oak bench around it ----
export function cityisland(S, P, R, it) {
  const g = (m, r0, r1, y0, y1, c, parts) => P.geo(m, ring(r0, r1, y0, y1, 40, parts), 0, 0, 0, 0, 1, c);
  g('env_matte', 1.0, 1.0, 0, 0.62, STONE, 'o'); g('env_matte', 0.9, 1.0, 0.5, 0.62, STONE, 'it'); P.geo('env_matte', ring(0, 0.9, 0.5, 0.52, 24, 't'), 0, 0, 0, 0, 1, [0.09, 0.07, 0.05]);
  g('floor_shopwood', 1.06, 1.62, 0.4, 0.455, OAK, 'itob'); g('env_metal', 1.1, 1.5, 0, 0.06, BLACK, 'to'); g('env_metal', 1.2, 1.24, 0.06, 0.4, BLACK, 'o');
  P.geo('env_glow', ring(1.12, 1.15, 0.385, 0.39, 40, 'b'), 0, 0, 0, 0, 1, [1.5, 1.25, 0.95]);      // a soft line under the seat
  const r = rng(hash(it.id)); for (const [a, d, s] of [[0, 0, 7.6], [0.42, 0.25, 5.2], [-0.38, 0.3, 5.6], [0.1, -0.48, 5], [-0.5, -0.28, 4.6], [0.52, -0.3, 4.4]]) props.green(it.level, P.f, a, 0.5 - 0.12 * s, d, r() * 6, s);
}

// ---- the centre of the B1 plaza: a wide stone planter on two steps with a bench around it, three rings of light above ----
export function cityplaza(S, P, R, it) {
  const g = (m, r0, r1, y0, y1, c, parts) => P.geo(m, ring(r0, r1, y0, y1, 48, parts), 0, 0, 0, 0, 1, c);
  g('wall_brick', 1.5, 1.5, 0, 0.72, WHITE, 'o'); g('env_matte', 1.36, 1.54, 0.72, 0.78, STONE, 'itob'); P.geo('env_matte', ring(0, 1.38, 0.6, 0.66, 28, 't'), 0, 0, 0, 0, 1, [0.09, 0.07, 0.05]);
  g('floor_shopwood', 1.56, 2.08, 0.41, 0.465, OAK, 'itob'); g('env_metal', 1.6, 1.98, 0, 0.06, BLACK, 'to'); g('env_metal', 1.74, 1.78, 0.06, 0.41, BLACK, 'o'); P.geo('env_glow', ring(1.62, 1.65, 0.395, 0.4, 48, 'b'), 0, 0, 0, 0, 1, [1.5, 1.25, 0.95]);
  const r = rng(hash('cityplaza')); for (const [a, d, s] of [[0, 0, 11], [0.55, 0.35, 8], [-0.6, 0.3, 8.4], [0.1, -0.7, 7.6], [-0.65, -0.55, 6.4], [0.75, -0.4, 6.6], [0.95, 0.5, 5.2], [-0.2, 0.95, 5.6], [-1.02, 0, 5.2], [0.35, 1.0, 4.6], [0.6, -0.95, 4.8], [-0.5, -1, 5]]) props.green(it.level, P.f, a, 0.64 - 0.12 * s, d, r() * 6, s);
  for (const [q, y, dx, dz] of [[1.5, 2.72, 0, 0], [0.95, 3.0, 0.3, 0.15], [0.55, 2.86, -0.35, -0.2]]) { P.geo('env_metal', ring(q - 0.045, q + 0.045, y, y + 0.07, 56, 'ito'), dx, 0, dz, 0, 1, BRASS); P.geo('env_glow', ring(q - 0.04, q + 0.04, y - 0.002, y, 56, 'b'), dx, 0, dz, 0, 1, [2.6, 2.25, 1.75]); for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + q; P.box('env_metal', dx + Math.cos(a) * q - 0.004, dx + Math.cos(a) * q + 0.004, y + 0.07, 3.6, dz + Math.sin(a) * q - 0.004, dz + Math.sin(a) * q + 0.004, BLACK, 'nsew'); } }
}

// ---- seats in the corridors: oak around a stone trough with plants (planterbench), or an oak block with a leather pad (bench2) ----
export function citybench(S, P, R, it) {
  const box = (m, a0, a1, y0, y1, d0, d1, c, f = 'nsewt') => P.box(m, a0, a1, y0, y1, d0, d1, c, f), plant = it.k === 'planterbench', hx = it.hx || 1, hz = it.hz || 0.5;
  const [a, d] = hx > hz ? [hx, hz] : [hz, hx], r = rng(it.seed || 1), i = plant ? 0.36 : 0;
  box('env_matte', -a + 0.12, a - 0.12, 0, 0.06, -d + 0.12, d - 0.12, BLACK, 'nsew'); box('env_matte', -a + 0.09, a - 0.09, 0.06, 0.38, -d + 0.09, d - 0.09, STONE, 'nsew');
  for (const s of [-1, 1]) for (let k = 0, n = plant ? 3 : 4, w = (d - i) / n; k < n; k++) box('floor_shopwood', -a, a, 0.38, 0.435, s > 0 ? i + k * w + 0.006 : -i - (k + 1) * w + 0.006, s > 0 ? i + (k + 1) * w - 0.006 : -i - k * w - 0.006, OAK, 'nsewtb');
  if (plant) {
    for (const [p, q, u, v] of [[-a + 0.04, a - 0.04, -i, -i + 0.05], [-a + 0.04, a - 0.04, i - 0.05, i], [-a + 0.04, -a + 0.09, -i, i], [a - 0.09, a - 0.04, -i, i]]) box('env_matte', p, q, 0.38, 0.6, u, v, STONE);
    P.qh('env_matte', -a + 0.09, a - 0.09, -i + 0.05, i - 0.05, 0.53, true, [0.09, 0.07, 0.05]);
    for (let k = 0; k < 5; k++) { const s = 2.7 + r() * 0.5; props.green(it.level, P.f, -a + 0.42 + k * (2 * a - 0.84) / 4, 0.54 - 0.12 * s, (r() - 0.5) * 0.06, r() * 6, s); }
  } else for (const s of [-1, 1]) box('env_matte', s * a * 0.5 - 0.42, s * a * 0.5 + 0.42, 0.435, 0.5, -d + 0.06, d - 0.06, LEATHER[2]);
}

// ---- the way in from the station hall: a deep header with the name on both sides and light under it, high above every head ----
export function citygate(S, P, R, it) {
  const B1 = it.level === 'B1', y0 = B1 ? 2.62 : 2.95, y1 = B1 ? 3.4 : 4, m = B1 ? 'floor_shopwood' : 'wall_marble', c = B1 ? [0.62, 0.52, 0.42] : WHITE;
  if (!it.back) { P.box(m, -4.98, 4.98, y0, y1, -0.35, 0.35, c, 'nsb'); P.box('env_metal', -4.98, 4.98, y0 - 0.012, y0 + 0.03, -0.362, 0.362, BRASS, 'nsb'); }
  if (!it.back) for (const d of [-0.2, 0.2]) P.qh('env_glow', -4.8, 4.8, d - 0.02, d + 0.02, y0 - 0.016, false, WARM);
  word(S, P, 'Namba CITY', 0, (y0 + y1) / 2 + 0.02, -0.35, B1 ? 0.34 : 0.46, 6);
}

// ---- the floor below an escalator: the hall's own floor leaves those cells out, and one looked through to the storey below ----
export function cityunder(S, P, R, it) { const s = P.f.z(0, 1) > P.f.z(0, 0) ? 1 : -1, a = P.f.x(1, 0) > P.f.x(0, 0) ? 1 : -1, d = [it.z0 * s, it.z1 * s].sort((p, q) => p - q), e = [-4.02 * a, 0.02 * a].sort((p, q) => p - q); P.qh(it.level === 'B1' ? 'floor_tile_honey' : 'floor_marble_pale', e[0], e[1], d[0], d[1], -0.004, true, WHITE); }

// ---- rings of light on thin wires ----
export function cityring(S, P, R, it) {
  const { r, y, H } = it; P.geo('env_matte', ring(r - 0.05, r + 0.05, y, y + 0.09, 56, 'ito'), 0, 0, 0, 0, 1, [0.16, 0.13, 0.09]); P.geo('env_glow', ring(r - 0.045, r + 0.045, y - 0.002, y, 56, 'b'), 0, 0, 0, 0, 1, [2.6, 2.3, 1.85]);
  for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + 0.4; P.box('env_metal', Math.cos(a) * r - 0.004, Math.cos(a) * r + 0.004, y + 0.09, H, Math.sin(a) * r - 0.004, Math.sin(a) * r + 0.004, BLACK, 'nsew'); }
}
export const CITY_BUILD = { cityhall, cityisland, cityring, cityplaza, citybench, citygate, cityunder };
