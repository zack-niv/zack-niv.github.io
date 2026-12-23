// =============================================================================
// v26: the shopfronts of the streets around the complex. storefront.js cuts every building into fronts of ~5.6 m and hands
// them over; here each one gets a trade, a business name and a look.
//   near fronts (the player can walk up to them, 114): a room 1.2 m deep with a painted back wall, goods, a door, a riser or
//     a lattice, a sign band, a hanging sign, and by trade a noren, an awning, lanterns or a menu board on the pavement.
//     Every one has its own name (directory.js STREET_SHOPS).
//   far fronts: the painting and the sign band, flat (two quads).
// Two atlases: interiors + small printed things (vending faces, hanging marks, noren, boards), and the name boards, which are
// denser because they are read from 6 m. Frames, awnings and risers are plain wall in the facade mesh: no extra draw call.
// Coordinates as in canyonshops.js: t from the visitor's left, y up, o towards the visitor.
// =============================================================================
import * as THREE from 'three';
import { rng } from '../../core/rng.js?v=a764b33';
import { lin, mulc } from './meshacc.js?v=a764b33';
import { lcanvas } from '../../render/canvasres.js?v=a764b33';
import { STREET_SHOPS } from '../directory.js?v=a764b33';
import { Kit, brush, signGain } from './canyonshops.js?v=a764b33';

const FONT = '"Noto Sans JP","Hiragino Kaku Gothic ProN","Yu Gothic",Meiryo,sans-serif';
const HEAD = 3.15, BAND = 4.4, DEEP = -1.2, FLAT = -0.3;     // top of the glazing, top of the sign band, back wall (FLAT: at a building corner, where two rooms would cut into each other)
const RW = 5.6;                                              // metres of wall a painting shows
const ROOM = { w: 576, h: 320, cols: 4, rows: 4 };           // logical px; half of it on a phone
const INT = { W: 2304, H: 1440, y: 1280 };                   // y: where the strip of small printed things starts
const NAME = { w: 512, h: 88, cols: 4, rows: 29 };
const NAMES = { W: 2048, H: 88 * 29 };
const TAU = Math.PI * 2;

export const TRADES = Object.keys(STREET_SHOPS);
// kind: lattice = wooden sliding door and slatted window, window = door beside a shop window on a riser, wide = glass front with automatic doors
// pal: [board, letters]; the board colour also goes to the band. noren / board: index of the printed cell
const T = {
  sushi: { mark: '鮨', kind: 'lattice', frame: 0x8a5f38, wall: '#b98b55', floor: 0x8d7a62, pal: [['#1d2c4c', '#f7f1e0'], ['#f1e6cd', '#22201c'], ['#7a1f1c', '#f9efd9']], noren: 0 },
  izakaya: { mark: '酒', kind: 'lattice', frame: 0x4a2f1c, wall: '#8a5a34', floor: 0x5a4634, pal: [['#7d1812', '#fff3da'], ['#2a1c14', '#ffd98c'], ['#f0dfb8', '#7d1812']], noren: 1, lantern: true },
  ramen: { mark: '麺', kind: 'lattice', frame: 0x5c2a1e, wall: '#c99a62', floor: 0x6c5a4a, pal: [['#1d1b1a', '#ffd23f'], ['#8a1610', '#fff6df'], ['#f3cf4a', '#2a1208']], noren: 2, board: 0 },
  kissa: { mark: '茶', kind: 'window', frame: 0x4a3020, wall: '#6f4a30', floor: 0x5b4030, pal: [['#4a3022', '#f6e6c6'], ['#e9dcc0', '#40281a'], ['#24443a', '#f3e8c8']], awn: [0x6b2f28, 0xefe4cd], board: 1 },
  drug: { mark: '薬', kind: 'wide', frame: 0xd9dedd, wall: '#eef4ee', floor: 0xc9ccc6, pal: [['#0a4a29', '#ffffff'], ['#f6f7f2', '#c01f2a'], ['#ffd52e', '#17417a']] },
  konbini: { mark: '24', kind: 'wide', frame: 0xc9d0d4, wall: '#f4f6f4', floor: 0xd4d6d2, pal: [['#0d3f78', '#ffffff'], ['#f7f7f3', '#1c6b45'], ['#a02e10', '#ffffff']] },
  books: { mark: '本', kind: 'window', frame: 0x3a4a40, wall: '#a87d50', floor: 0x8f6a45, pal: [['#2a4f3a', '#f5ead0'], ['#eee3cb', '#33281c'], ['#34405a', '#f3ead4']], awn: [0x2f5a42, 0xeee6d2] },
  barber: { mark: '髪', kind: 'window', frame: 0xdfe3e2, wall: '#cfe0e2', floor: 0xb5b9b6, pal: [['#f4f6f5', '#1f3f7a'], ['#24384a', '#f4f1e6'], ['#b9405a', '#ffffff']], pole: true, board: 2 },
  teppan: { mark: '鉄', kind: 'lattice', frame: 0x7a3a1e, wall: '#d99a4e', floor: 0x6b5646, pal: [['#8a2010', '#fff1cf'], ['#f6c632', '#5a1a0c'], ['#2c211b', '#ffcf6a']], noren: 3, lantern: true, board: 3 },
  game: { mark: '遊', kind: 'wide', frame: 0x3a3d66, wall: '#3c2f7a', floor: 0x4a4668, pal: [['#351a80', '#ffee58'], ['#96164a', '#ffffff'], ['#0d5f8a', '#ffffff']] },
  karaoke: { mark: '歌', kind: 'wide', frame: 0x2a2433, wall: '#4a1f4c', floor: 0x3a2c40, pal: [['#8e1244', '#ffffff'], ['#1c1a2c', '#ff9ac0'], ['#f2c91e', '#3a1240']], neon: true, board: 4 },
  hotel: { mark: '宿', kind: 'wide', frame: 0x6b5a3c, wall: '#c9b48c', floor: 0x9a8f7e, pal: [['#23282f', '#f0d9a0'], ['#ece5d6', '#3a3026'], ['#3a2c44', '#f3e6cf']], carpet: true },
  boutique: { mark: '服', kind: 'window', frame: 0x26282c, wall: '#e6d9cf', floor: 0xb5a896, pal: [['#232634', '#f7efe6'], ['#f0e3dd', '#54262e'], ['#5c6b50', '#fbf6e8']], awn: [0x33384a, 0x33384a] },
  shoes: { mark: '靴', kind: 'window', frame: 0x5a3a22, wall: '#ead7b8', floor: 0x9a7a56, pal: [['#6b3f1f', '#fbeed3'], ['#f2e8d4', '#5a2c14'], ['#1f5a5c', '#fdf5e2']] },
  phone: { mark: '修', kind: 'window', frame: 0xc5ced2, wall: '#e2eef2', floor: 0xb8bfc0, pal: [['#084659', '#ffffff'], ['#f5f8f8', '#0d5a94'], ['#d9e021', '#1b2a30']], board: 5 },
  massage: { mark: '揉', kind: 'window', frame: 0x8a7a5a, wall: '#d6dcc4', floor: 0x9a8c72, pal: [['#35452a', '#fbf6e2'], ['#efe7d2', '#4a5a2e'], ['#6a3a62', '#fbeef4']], board: 6 },
};
const NOREN = [['すし', '#22365c', '#f6f0df'], ['酒処', '#8e1f18', '#fff2d8'], ['らーめん', '#c22a1c', '#fff4d6'], ['お好み', '#33241c', '#ffcf6a']];
const BOARDS = [['らーめん', [['醤油', 850], ['味噌', 900], ['餃子', 380]]], ['喫茶', [['珈琲', 480], ['紅茶', 480], ['ケーキ', 520]]], ['ヘア', [['カット', 3800], ['カラー', 5600], ['シャンプー', 900]]], ['鉄板', [['たこ焼', 550], ['お好み焼', 950], ['焼そば', 850]]],
  ['カラオケ', [['30分', 280], ['1時間', 520], ['フリー', 1480]]], ['修理', [['画面', 6800], ['電池', 4800], ['充電口', 5800]]], ['もみほぐし', [['30分', 2200], ['60分', 3980], ['足つぼ', 2500]]]];

// ---------------------------------------------------------------------------
// painted back walls, in metres (5.6 x 3.15), y up. Big shapes: a painting gets 288 x 160 real px on a phone.
function person(B, x, coat, hat, y = 0.95) {      // staff behind a counter
  B.r(x - 0.2, y, 0.4, 0.5, coat); B.e(x, y + 0.5, 0.2, 0.1, coat); B.e(x, y + 0.75, 0.12, 0.15, '#e3b48e');
  if (hat) B.r(x - 0.13, y + 0.83, 0.26, 0.13, hat); else B.e(x, y + 0.85, 0.13, 0.08, '#2a211c');
}
const slips = (B, x0, x1, y, h, step, c = '#f4ead0') => { for (let x = x0; x < x1; x += step) { B.r(x, y, step * 0.62, h, c); B.r(x + step * 0.26, y + h * 0.15, step * 0.1, h * 0.7, '#3a2418'); } };     // paper menu slips
const bottle = (B, x, y, c, label = '#efe6cf', s = 1) => { B.r(x - 0.055 * s, y, 0.11 * s, 0.26 * s, c); B.r(x - 0.022 * s, y + 0.26 * s, 0.044 * s, 0.12 * s, c); B.r(x - 0.055 * s, y + 0.07 * s, 0.11 * s, 0.11 * s, label); };
const ROOMS = {
  sushi(B, w) {
    slips(B, 0.35, w - 0.3, 2.05, 0.62, 0.36);
    B.r(0, 0, w, 0.95, '#b98a55'); B.r(0, 0.95, w, 0.1, '#e0b77c');
    B.r(0.7, 1.05, w - 1.4, 0.34, '#bcd6da'); B.r(0.7, 1.36, w - 1.4, 0.04, '#7f8f92');                           // glass case with the fish
    for (let x = 0.95, k = 0; x < w - 0.8; x += 0.42, k++) { B.e(x, 1.14, 0.17, 0.075, '#fffaf0'); B.e(x, 1.21, 0.19, 0.065, ['#ef7a4a', '#c8302c', '#f6d9cc', '#f2b634', '#d8d4da'][k % 5]); }
    person(B, 1.9, '#fbfbf7', '#fbfbf7', 1.38); person(B, 3.8, '#fbfbf7', '#fbfbf7', 1.38);
    for (let x = 0.6; x < w; x += 0.75) { B.r(x - 0.03, 0, 0.06, 0.5, '#5a3a20'); B.e(x, 0.54, 0.2, 0.06, '#7d2a22'); }
  },
  izakaya(B, w) {
    for (const y of [1.35, 2.0]) { for (let x = 0.4, k = 0; x < w - 0.3; x += 0.24, k++) bottle(B, x, y, ['#2f4a34', '#5a3a1e', '#e9e4d4', '#1f2f4a', '#7a2a22'][(k * 3 + (y > 1.5 ? 1 : 0)) % 5], '#efe6cf', 1.15); B.shelf(0.2, y, w - 0.4, '#3f2716'); }
    slips(B, 0.35, w - 0.3, 2.6, 0.42, 0.34);
    B.r(0, 0, w, 0.95, '#5a3820'); B.r(0, 0.95, w, 0.09, '#a8713c'); person(B, 2.2, '#22365c', '#e8e2d0', 1.0);
    for (const x of [0.8, 3.4, 4.6]) { B.r(x - 0.1, 1.04, 0.2, 0.26, '#f0b43a'); B.r(x - 0.1, 1.26, 0.2, 0.08, '#fffaf0'); B.ring(x + 0.13, 1.17, 0.07, '#f0dfa8', 0.03); }     // beer mugs
  },
  ramen(B, w) {
    slips(B, 0.35, w - 0.3, 2.35, 0.55, 0.42, '#ffe9a8');
    B.r(0, 0, w, 0.95, '#8a2a1c'); B.r(0, 0.95, w, 0.1, '#e8c48a');
    B.r(0.5, 1.05, 1.5, 0.62, '#a9afb2'); B.r(0.5, 1.6, 1.5, 0.07, '#d5dadc'); for (const x of [0.85, 1.6]) { B.e(x, 1.72, 0.28, 0.08, '#6f7679'); B.glow(x, 2.05, 0.5, 'rgba(255,255,255,1)', 0.55); }     // stock pots, steam
    person(B, 2.7, '#1f1f22', '#f4f1e6', 1.05);
    for (const x of [3.6, 4.7]) { B.p([[x - 0.42, 1.5], [x + 0.42, 1.5], [x + 0.2, 1.08], [x - 0.2, 1.08]], '#c8281c'); B.e(x, 1.5, 0.42, 0.13, '#e9b45a'); B.e(x - 0.12, 1.52, 0.13, 0.07, '#b56a45'); B.e(x + 0.14, 1.53, 0.09, 0.06, '#fff6d8'); B.e(x + 0.14, 1.53, 0.045, 0.03, '#f0a02a'); B.r(x + 0.22, 1.5, 0.1, 0.2, '#22352a'); B.l([[x - 0.3, 1.56], [x + 0.05, 2.0]], '#5a2a1a', 0.03); B.l([[x - 0.22, 1.56], [x + 0.12, 1.98]], '#5a2a1a', 0.03); }
  },
  kissa(B, w) {
    B.r(0, 0, w, 1.15, '#4a2e1c'); for (let x = 0.1; x < w; x += 0.7) B.r(x, 0.12, 0.56, 0.9, '#5c3a24');
    for (const x of [0.7, 2.8, 4.9]) { B.glow(x, 2.3, 0.75, 'rgba(255,205,130,1)', 0.8); B.p([[x - 0.3, 2.2], [x + 0.3, 2.2], [x + 0.16, 2.55], [x - 0.16, 2.55]], '#f2b95a'); }
    B.r(1.35, 1.6, 0.85, 1.0, '#c9a24a'); B.r(1.42, 1.67, 0.71, 0.86, '#5f8a78'); B.e(1.78, 2.0, 0.2, 0.2, '#e8d9a8');                                           // a framed picture
    B.ring(3.85, 2.2, 0.34, '#c9a24a', 0.07); B.e(3.85, 2.2, 0.3, 0.3, '#f6efdc'); B.l([[3.85, 2.42], [3.85, 2.2], [4.0, 2.12]], '#2a211c', 0.035);                 // clock
    for (const x of [1.1, 3.4, 4.9]) { B.r(x - 0.62, 0, 0.26, 1.35, '#8f2f2c'); B.r(x + 0.36, 0, 0.26, 1.35, '#8f2f2c'); B.r(x - 0.36, 0.72, 0.72, 0.07, '#d9b27a'); B.r(x - 0.03, 0, 0.06, 0.72, '#2a1c12'); B.e(x - 0.1, 0.84, 0.1, 0.07, '#fbf7ec'); B.r(x + 0.1, 0.79, 0.14, 0.2, '#7bc06a'); }   // velvet seats, a cup, a melon soda
  },
  drug(B, w, R) {
    for (let bx = 0.15, q = 0; bx < w - 0.4; bx += 1.36, q++) {
      const c = ['#e0457a', '#2f8fc8', '#f0b429', '#4fa85a'][q % 4]; B.r(bx, 0, 1.24, 2.35, '#fafcfa'); B.r(bx, 2.35, 1.24, 0.42, c); B.r(bx + 0.2, 2.5, 0.84, 0.11, '#ffffff');
      for (let y = 0.12, r = 0; y < 2.1; y += 0.46, r++) { for (let x = bx + 0.07, k = 0; x < bx + 1.1; x += 0.19, k++) { const cc = r % 2 ? ['#f7d3df', c][k % 2] : [c, '#ffffff', '#8fd0c8'][k % 3]; if (r % 2) { B.r(x + 0.02, y, 0.12, 0.26, cc); B.r(x + 0.05, y + 0.26, 0.06, 0.08, '#d8dcdc'); } else { B.r(x, y, 0.17, 0.33, cc); B.r(x + 0.03, y + 0.2, 0.11, 0.05, '#33506a'); } } B.r(bx, y - 0.05, 1.24, 0.05, '#ffe14a'); }
    }
  },
  konbini(B, w) {
    for (let bx = 0.1, q = 0; bx < w * 0.55; bx += 1.0, q++) {                                                         // drinks behind glass doors
      B.r(bx, 0.1, 0.94, 2.5, '#dfeef4'); for (let y = 0.25, r = 0; y < 2.3; y += 0.5, r++) { for (let x = bx + 0.12, k = 0; x < bx + 0.88; x += 0.17, k++) bottle(B, x, y, ['#2f8f4a', '#d8402c', '#3f82c8', '#f0a030', '#6b4128'][(r + q + (k >> 1)) % 5], '#ffffff', 1.05); B.r(bx, y - 0.04, 0.94, 0.04, '#9fb2ba'); }
      B.r(bx + 0.9, 0.1, 0.05, 2.5, '#7f8c92');
    }
    B.r(0, 2.65, w, 0.3, '#2f9a5a'); B.r(0, 2.65, w, 0.08, '#f08a24');
    const x0 = w * 0.6; B.r(x0 - 0.05, 0.1, w - x0 - 0.15, 2.4, '#8fb4c4'); for (let y = 0.2, r = 0; y < 2.3; y += 0.55, r++) { for (let x = x0, k = 0; x < w - 0.3; x += 0.36, k++) { if (r < 2) B.p([[x, y], [x + 0.32, y], [x + 0.28, y + 0.36], [x + 0.04, y + 0.36]], ['#f0b429', '#d8402c', '#4fa85a'][(k + r) % 3]); else { B.p([[x + 0.02, y], [x + 0.3, y], [x + 0.16, y + 0.28]], '#fbfbf4'); B.r(x + 0.1, y, 0.12, 0.13, '#23352a'); } } B.r(x0 - 0.05, y - 0.05, w - x0 - 0.15, 0.05, '#aab4b8'); }   // bags of crisps, rice balls
  },
  books(B, w, R) {
    for (let bx = 0.1; bx < w - 0.4; bx += 1.36) {
      B.r(bx, 0, 1.28, 2.95, '#5e3f25'); B.r(bx + 0.06, 0.08, 1.16, 2.8, '#38261a');
      for (let y = 0.12; y < 2.6; y += 0.56) { for (let x = bx + 0.09; x < bx + 1.1;) { const bk = R.range(0.07, 0.13), hh = R.range(0.32, 0.46); B.r(x, y, bk - 0.012, hh, R.pick(['#b03c2c', '#dcca9f', '#2f5578', '#efe8d6', '#4a7350', '#c4923a', '#643f5e'])); x += bk; } B.r(bx + 0.06, y - 0.05, 1.16, 0.05, '#7a5433'); }
    }
  },
  barber(B, w) {
    B.r(0, 0, w, 0.7, '#8fb2b8');
    for (const x of [1.0, 2.8, 4.6]) {
      B.r(x - 0.5, 1.05, 1.0, 1.45, '#f7fbfb'); B.r(x - 0.43, 1.12, 0.86, 1.31, '#a9cbd4'); B.p([[x - 0.43, 1.6], [x + 0.1, 2.43], [x + 0.3, 2.43], [x - 0.43, 1.3]], '#cfe6ea');      // mirror
      B.r(x - 0.6, 0.92, 1.2, 0.08, '#6b4a30'); for (const d of [-0.42, -0.28, 0.4]) bottle(B, x + d, 1.0, ['#d8506a', '#3f82b8', '#4fa88a'][Math.abs(Math.round(d * 7)) % 3], '#fff', 0.8);
      B.r(x - 0.3, 0.45, 0.6, 0.16, '#9c2a24'); B.r(x - 0.27, 0.6, 0.54, 0.62, '#b5332b'); B.r(x - 0.16, 1.2, 0.32, 0.18, '#b5332b'); B.r(x - 0.4, 0.62, 0.1, 0.12, '#d5dadc'); B.r(x + 0.3, 0.62, 0.1, 0.12, '#d5dadc'); B.r(x - 0.06, 0.08, 0.12, 0.4, '#aab4b8'); B.e(x, 0.08, 0.3, 0.05, '#7f8c92');   // chair
    }
  },
  teppan(B, w) {
    B.e(1.5, 2.15, 0.62, 0.55, '#d8321e'); for (const s of [-1, 1]) { B.e(1.5 + s * 0.22, 2.2, 0.14, 0.17, '#fff'); B.e(1.5 + s * 0.2, 2.18, 0.06, 0.08, '#1a1a1a'); } for (let k = 0; k < 5; k++) B.e(0.95 + k * 0.275, 1.6 + (k % 2) * 0.06, 0.15, 0.2, '#d8321e'); B.e(1.5, 1.95, 0.12, 0.08, '#f6a08a'); B.r(1.05, 2.55, 0.9, 0.12, '#fff6e0');   // octopus with a headband
    slips(B, 2.7, w - 0.3, 2.2, 0.6, 0.42, '#ffe9a8');
    B.r(0, 0, w, 0.95, '#7a4424'); B.r(0, 0.95, w, 0.14, '#2c2b2c');                                                    // the iron plate
    for (let x = 0.4; x < 2.5; x += 0.24) { B.e(x, 1.13, 0.11, 0.1, '#c9822e'); B.e(x - 0.02, 1.18, 0.07, 0.04, '#5a2a12'); }
    for (const x of [3.3, 4.6]) { B.e(x, 1.13, 0.46, 0.1, '#c98a3a'); B.e(x, 1.17, 0.4, 0.06, '#5a2412'); for (let k = -3; k < 4; k++) B.l([[x + k * 0.1 - 0.04, 1.14], [x + k * 0.1 + 0.04, 1.2]], '#fff2c0', 0.025); B.glow(x, 1.5, 0.5, 'rgba(255,255,255,1)', 0.4); }
    person(B, 3.95, '#b8321c', '#fff6e0', 1.3);
  },
  game(B, w, R) {
    for (let bx = 0.12, q = 0; bx < w - 0.5; bx += 1.36, q++) {                                                        // a row of crane machines
      const c = ['#f04a8a', '#ffd23f', '#3fc8e0', '#8ae05a'][q % 4]; B.r(bx, 0, 1.26, 2.75, c); B.r(bx + 0.1, 0.95, 1.06, 1.45, '#dff4ff'); B.r(bx + 0.1, 0.95, 1.06, 0.12, '#5a4a8a');
      B.r(bx + 0.18, 2.5, 0.9, 0.14, '#ffffff'); B.r(bx + 0.15, 0.6, 0.96, 0.2, '#2a2440'); B.e(bx + 0.4, 0.74, 0.07, 0.07, '#ff3b30'); B.e(bx + 0.8, 0.74, 0.07, 0.07, '#3fe06a');
      B.l([[bx + 0.63, 2.4], [bx + 0.63, 1.95]], '#5a6068', 0.04); B.l([[bx + 0.5, 1.72], [bx + 0.63, 1.95], [bx + 0.76, 1.72]], '#5a6068', 0.045);
      for (let k = 0; k < 7; k++) { const x = bx + 0.24 + (k % 4) * 0.26 + (k > 3 ? 0.12 : 0), y = 1.17 + (k > 3 ? 0.2 : 0), cc = ['#ff8ab0', '#ffe07a', '#8ad0ff', '#c8a0f0', '#ffffff'][(k + q) % 5]; B.e(x, y, 0.13, 0.12, cc); B.e(x - 0.08, y + 0.12, 0.05, 0.05, cc); B.e(x + 0.08, y + 0.12, 0.05, 0.05, cc); }
    }
  },
  karaoke(B, w) {
    for (const [x, y, r, c] of [[0.8, 2.3, 0.8, 'rgba(255,60,150,1)'], [4.7, 2.2, 0.9, 'rgba(80,140,255,1)'], [2.8, 1.2, 1.2, 'rgba(255,190,60,1)']]) B.glow(x, y, r, c, 0.55);
    B.r(0.3, 0.85, 1.75, 1.75, '#f7f2e0'); B.r(0.3, 2.3, 1.75, 0.3, '#f2c91e'); for (let k = 0; k < 4; k++) { B.r(0.45, 1.98 - k * 0.31, 0.6, 0.14, '#4a2a5a'); B.r(1.3, 1.96 - k * 0.31, 0.6, 0.18, '#d8205a'); }                                         // price board
    B.r(2.35, 0, 1.3, 2.35, '#1a1424'); B.r(2.45, 0, 0.53, 2.25, '#5a3a78'); B.r(3.02, 0, 0.53, 2.25, '#5a3a78'); B.r(2.9, 0.9, 0.05, 0.4, '#f0d9a0'); B.r(3.06, 0.9, 0.05, 0.4, '#f0d9a0');                                                            // lift
    B.r(3.95, 0, 1.5, 1.05, '#7a2a6a'); B.r(3.9, 1.05, 1.6, 0.08, '#f0d9a0'); person(B, 4.7, '#1f2f5a', null, 1.12);
    B.l([[4.1, 2.35], [4.5, 2.75]], '#e8e8ee', 0.1); B.e(4.55, 2.8, 0.16, 0.16, '#c8ccd8');                                  // microphone
  },
  hotel(B, w) {
    B.r(0, 0, w, 1.1, '#8a6a44'); for (const x of [0.5, 5.1]) { B.r(x - 0.14, 0, 0.28, 3.15, '#e8dcc0'); }
    B.r(1.3, 0, 2.9, 1.08, '#5a3a24'); B.r(1.2, 1.08, 3.1, 0.1, '#e6d8be'); person(B, 2.2, '#26304a', null, 1.18); person(B, 3.3, '#26304a', null, 1.18);
    B.r(1.5, 2.05, 2.5, 0.8, '#6f5230'); for (let y = 0; y < 2; y++) for (let k = 0; k < 7; k++) { B.r(1.58 + k * 0.345, 2.12 + y * 0.36, 0.28, 0.28, '#3f2c1a'); B.r(1.69 + k * 0.345, 2.18 + y * 0.36, 0.06, 0.16, '#e8c25a'); }   // key rack
    for (const x of [0.95, 4.65]) { B.glow(x, 2.1, 0.6, 'rgba(255,220,150,1)', 0.8); B.r(x - 0.1, 1.95, 0.2, 0.32, '#fff0c8'); }
    B.r(1.9, 1.18, 0.12, 0.12, '#d9b04a');
  },
  boutique(B, w) {
    B.l([[0.3, 2.3], [2.6, 2.3]], '#b08a4a', 0.05); B.l([[3.6, 2.3], [w - 0.3, 2.3]], '#b08a4a', 0.05);
    for (const [a, b] of [[0.55, 2.5], [3.85, 5.3]]) for (let x = a, k = 0; x < b; x += 0.44, k++) { const c = ['#a8324a', '#33506a', '#d9b48a', '#3f5a48', '#e8e2d6'][(k + (a > 3 ? 2 : 0)) % 5]; B.p([[x - 0.09, 2.24], [x + 0.09, 2.24], [x + 0.23, 2.05], [x + 0.16, 1.7], [x + 0.28, 0.95], [x - 0.28, 0.95], [x - 0.16, 1.7], [x - 0.23, 2.05]], c); B.l([[x, 2.3], [x, 2.24]], '#6b6b6b', 0.02); }
    B.r(2.75, 0.3, 0.7, 2.1, '#b08a4a'); B.r(2.82, 0.37, 0.56, 1.96, '#c5d8dc'); B.p([[2.82, 1.2], [3.38, 2.1], [3.38, 1.7], [2.82, 0.8]], '#e2eef0');
    B.r(0.3, 0.1, 2.3, 0.45, '#c9a57a'); for (let x = 0.4, k = 0; x < 2.4; x += 0.42, k++) B.r(x, 0.55, 0.34, 0.16, ['#e8e2d6', '#a8324a', '#33506a'][k % 3]);
  },
  shoes(B, w) {
    for (const y of [0.55, 1.12, 1.69, 2.26]) { B.r(0.25, y - 0.05, w - 0.5, 0.05, '#8a5f38'); B.r(0.25, y, w - 0.5, 0.42, '#f6ead2');
      for (let x = 0.62, k = Math.round(y * 3); x < w - 0.4; x += 0.6, k++) { const c = ['#6b3f1f', '#1f1f22', '#c8402c', '#2f5a8a', '#e9e4da', '#b5813f'][k % 6]; B.p([[x - 0.24, y + 0.04], [x + 0.26, y + 0.04], [x + 0.24, y + 0.14], [x + 0.02, y + 0.22], [x - 0.08, y + 0.33], [x - 0.24, y + 0.31]], c); B.r(x - 0.24, y, 0.5, 0.05, k % 2 ? '#fff8ea' : '#2a1c12'); } }
  },
  phone(B, w) {
    const ph = (x, y, h, c, crack) => { const q = h * 0.5; B.r(x - q / 2, y, q, h, '#1c2228'); B.r(x - q * 0.43, y + h * 0.06, q * 0.86, h * 0.88, c); if (crack) { B.l([[x - q * 0.3, y + h * 0.85], [x, y + h * 0.5], [x + q * 0.35, y + h * 0.6]], '#fff', 0.03); B.l([[x, y + h * 0.5], [x - q * 0.1, y + h * 0.15]], '#fff', 0.03); } };
    ph(0.85, 1.2, 1.5, '#4a7a9a', true); B.p([[1.45, 1.85], [1.8, 1.85], [1.8, 1.72], [2.05, 1.95], [1.8, 2.18], [1.8, 2.05], [1.45, 2.05]], '#f08a24'); ph(2.6, 1.2, 1.5, '#4fc8d8');                              // broken -> mended
    for (let q = 0; q < 2; q++) for (let k = 0; k < 5; k++) { B.r(3.5 + k * 0.38, 1.35 + q * 0.7, 0.3, 0.56, ['#f05a7a', '#ffd23f', '#4fa8e0', '#f7f7f2', '#7ac87a'][(k + q * 2) % 5]); B.e(3.58 + k * 0.38, 1.83 + q * 0.7, 0.035, 0.035, '#2a2a2a'); }     // cases on hooks
    B.r(0, 0, w, 0.95, '#f7fafa'); B.r(0, 0.95, w, 0.08, '#0b6480'); B.r(0, 0.4, w, 0.14, '#0b8aa8');
  },
  massage(B, w) {
    B.r(0, 0, w, 0.7, '#a8926a');
    for (const x of [1.3, 4.3]) { B.r(x - 0.95, 0.35, 1.9, 0.2, '#6b4a2e'); B.r(x - 0.95, 0.55, 1.9, 0.16, '#fbf8ee'); B.e(x - 0.7, 0.76, 0.18, 0.09, '#ffffff'); B.r(x - 0.2, 0.68, 1.05, 0.07, '#7f9a68'); }                  // couches with towels
    B.r(2.3, 0, 1.0, 2.9, '#eee6cf'); for (let k = 0; k < 5; k++) B.r(2.32 + k * 0.2, 0, 0.09, 2.9, '#dccfae');                                                                                               // curtain
    B.p([[0.9, 1.35], [1.25, 1.35], [1.38, 2.0], [1.36, 2.35], [0.85, 2.35], [0.82, 1.8]], '#f0c8a4'); for (let k = 0; k < 5; k++) B.e(0.88 + k * 0.115, 2.42 + (k === 0 ? 0.03 : 0), 0.06, 0.075, '#f0c8a4'); B.e(1.08, 2.12, 0.14, 0.1, '#d8604a'); B.e(1.1, 1.75, 0.12, 0.1, '#4f8ac0'); B.e(1.08, 1.48, 0.1, 0.08, '#e8b83a');   // the reflexology foot
    B.e(4.3, 2.0, 0.55, 0.55, '#a8b884'); for (const a of [-0.7, 0, 0.7]) B.e(4.3 + Math.sin(a) * 0.22, 1.95 + Math.cos(a) * 0.2, 0.12, 0.3, '#4d6a3a', a);
  },
};

const at = (g, s, x, y, px, c, maxW, al = 'center') => { const f = (q) => `800 ${q}px ${FONT}`; g.font = f(px); const q = g.measureText(s).width; if (q > maxW) g.font = f(Math.floor(px * maxW / q)); g.textAlign = al; g.textBaseline = 'middle'; g.fillStyle = c; g.fillText(s, x, y); };

function roomAtlas(ctx) {
  return ctx.materials.texture('out_streetrooms', () => {
    const c = lcanvas(INT.W, INT.H, 'atlas'), g = c.getContext('2d'), H = HEAD;
    TRADES.forEach((id, k) => {
      const x0 = (k % ROOM.cols) * ROOM.w, y0 = Math.floor(k / ROOM.cols) * ROOM.h;
      g.save(); g.beginPath(); g.rect(x0, y0, ROOM.w, ROOM.h); g.clip(); g.translate(x0, y0); g.scale(ROOM.w / RW, ROOM.h / H);
      g.fillStyle = T[id].wall; g.fillRect(0, 0, RW, H);
      const B = brush(g, H); ROOMS[id](B, RW, rng(300 + k * 17));
      const sh = g.createLinearGradient(0, 0, 0, H); sh.addColorStop(0, 'rgba(255,246,222,0.28)'); sh.addColorStop(0.4, 'rgba(255,246,222,0)'); sh.addColorStop(1, 'rgba(40,25,15,0.3)'); g.fillStyle = sh; g.fillRect(0, 0, RW, H);
      g.restore();
    });
    const Y = INT.y, cell = (x, y, w, h, f) => { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); f(w, h); g.restore(); };
    // vending machines: three rows of drinks behind a lit window, price buttons, coin slot, delivery flap; no brand
    ['#c8241c', '#1b57a8', '#eceeec', '#17794a', '#e8761c', '#22262c'].forEach((col, k) => cell(k * 72, Y, 72, 160, (w, h) => {
      g.fillStyle = col; g.fillRect(0, 0, w, h); g.fillStyle = '#f6fbff'; g.fillRect(6, 7, w - 12, 87);
      for (let r = 0; r < 3; r++) { for (let q = 0; q < 6; q++) { const x = 8.5 + q * 9.3, y = 11 + r * 28; g.fillStyle = ['#c8302c', '#2f8f4a', '#8a5a2c', '#2f6fc0', '#f0a828', '#f2f2ee', '#1f1f22'][(q + r * 2 + k) % 7]; if ((q + r + k) % 3) { g.fillRect(x, y, 7, 18); } else { g.fillRect(x + 2, y, 3, 5); g.fillRect(x + 0.5, y + 5, 6, 13); } g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillRect(x + 1, y + 8, 5, 3); }
        g.fillStyle = '#9aa6ae'; g.fillRect(6, 29.5 + r * 28, w - 12, 2); for (let q = 0; q < 6; q++) { g.fillStyle = q % 3 === 2 && r ? '#e23b2c' : '#2f7fd8'; g.fillRect(9 + q * 9.3, 32.5 + r * 28, 6, 3); } }
      g.fillStyle = '#d5dadc'; g.fillRect(w - 24, 99, 17, 20); g.fillStyle = '#14181c'; g.fillRect(w - 21, 103, 11, 2.5); g.fillRect(w - 21, 110, 11, 5); g.fillStyle = '#ffd23f'; g.fillRect(8, 101, 30, 10);
      g.fillStyle = '#15191d'; g.fillRect(9, 126, w - 18, 17); g.fillStyle = '#4a5258'; g.fillRect(11, 128, w - 22, 8); g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(0, h - 8, w, 8);
    }));
    TRADES.forEach((id, k) => cell(432 + (k % 8) * 80, Y + (k >> 3) * 80, 80, 80, (w, h) => { const [bg, fg] = T[id].pal[0]; g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = fg; g.lineWidth = 4; g.strokeRect(6, 6, w - 12, h - 12); at(g, T[id].mark, w / 2, h / 2 + 2, 52, fg, w - 22); }));
    NOREN.forEach(([t, bg, fg], k) => cell(1072 + (k % 2) * 200, Y + (k >> 1) * 80, 200, 80, (w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); const ch = [...t]; ch.forEach((s, i) => at(g, s, w * (i + 0.5) / ch.length, h * 0.5, 46, fg, 46)); g.fillStyle = 'rgba(0,0,0,0.45)'; for (let i = 1; i < 4; i++) g.fillRect(w * i / 4 - 1, 14, 2, h); g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, 0, w, 5); }));
    BOARDS.forEach(([t, items], k) => cell(1472 + k * 100, Y, 100, 160, (w, h) => { g.fillStyle = k % 2 ? '#f6f0de' : '#23282a'; g.fillRect(0, 0, w, h); const ink = k % 2 ? '#2a211a' : '#ffffff', am = k % 2 ? '#b0241a' : '#ffd98a'; g.strokeStyle = '#a87c4c'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6); at(g, t, w / 2, 26, 22, am, w - 20); items.forEach(([n, p], i) => { at(g, n, 11, 58 + i * 36, 17, ink, 42, 'left'); at(g, '¥' + p, w - 10, 58 + i * 36, 17, am, 40, 'right'); }); }));
    g.fillStyle = '#ffffff'; g.fillRect(INT.W - 28, Y, 28, 160);     // white: geometry without a picture takes its colour from the vertices
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  });
}
const ALL = [];      // name index -> { trade, ja, en, pal }
{ const n = Math.max(...TRADES.map(t => STREET_SHOPS[t].length)); for (let k = 0; k < n; k++) TRADES.forEach(t => { const s = STREET_SHOPS[t][k]; if (s) ALL.push({ trade: t, ja: s[0], en: s[1], pal: T[t].pal[k % 3] }); }); }

function nameAtlas(ctx) {
  return ctx.materials.texture('out_streetnames', () => {
    const c = lcanvas(NAMES.W, NAMES.H, 'atlas'), g = c.getContext('2d');
    ALL.forEach((s, k) => {
      const x = (k % NAME.cols) * NAME.w, y = Math.floor(k / NAME.cols) * NAME.h;
      g.fillStyle = s.pal[0]; g.fillRect(x, y, NAME.w, NAME.h);
      at(g, s.ja, x + NAME.w / 2, y + 25, 42, s.pal[1], NAME.w - 24); at(g, s.en.toUpperCase(), x + NAME.w / 2, y + 66, 33, s.pal[1], NAME.w - 24);
    });
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    return t;
  });
}
export function streetShopMaterials(ctx) {
  const M = ctx.materials;
  if (!M.factories.has('out_shopfront')) {
    M.define('out_shopfront', () => new THREE.MeshBasicMaterial({ map: roomAtlas(ctx), vertexColors: true }));
    M.define('out_shopnames', () => new THREE.MeshBasicMaterial({ map: nameAtlas(ctx) }));
  }
  return { room: M.get('out_shopfront'), name: M.get('out_shopnames') };
}
export function updateStreetShops(ctx, night) {      // lit rooms and lit boards: brighter by day, against the sunlit pavement; at night that much washes the reds out to pink
  const m = streetShopMaterials(ctx);
  m.room.color.setRGB(1.15 - 0.5 * night, 1.1 - 0.5 * night, 1.04 - 0.48 * night); m.name.color.setScalar(signGain(ctx));
}

// uv rectangles [u0, v0, u1, v1] with an inset against bleeding
const cut = (W, H, x, y, w, h, e) => [(x + e) / W, 1 - (y + h - e) / H, (x + w - e) / W, 1 - (y + e) / H];
const roomUV = (t) => { const k = TRADES.indexOf(t); return cut(INT.W, INT.H, (k % ROOM.cols) * ROOM.w, Math.floor(k / ROOM.cols) * ROOM.h, ROOM.w, ROOM.h, 4); };
const strip = (x, y, w, h) => cut(INT.W, INT.H, x, INT.y + y, w, h, 3);
const nameUV = (k) => cut(NAMES.W, NAMES.H, (k % NAME.cols) * NAME.w, Math.floor(k / NAME.cols) * NAME.h, NAME.w, NAME.h, 3);
const quadUV = ([a, b, c, d]) => [[a, b], [c, b], [c, d], [a, d]];
const WHITE = [1 - 14 / INT.W, 1 - (INT.y + 80) / INT.H], W4 = [WHITE, WHITE, WHITE, WHITE], ZERO = [[0, 0], [0, 0], [0, 0], [0, 0]];

// 3D goods behind the glass: few and large
const GOODS = {
  kissa(K, G, a, b) { for (let t = a + 0.4, k = 0; t < b - 0.2; t += 0.62, k++) { K.box(G, t, 0, -0.55, 0.6, 0.72 + (k % 2) * 0.22, 0.4, lin(0x5c3a24), true); const y = 0.72 + (k % 2) * 0.22; K.lathe(G, t, y, -0.5, [[0.09, 0], [0.03, 0.05], [0.12, 0.34]], lin([0x7fd06a, 0xf6d9b0, 0xe8506a][k % 3]), 6); K.lathe(G, t, y + 0.34, -0.5, [[0.12, 0], [0.01, 0.13]], lin(0xfffaf0), 6); } },
  drug(K, G, a, b, R) { const C = [0xf0457a, 0x2f8fc8, 0xffd23f, 0x4fa85a]; for (const [t, q] of [[a + 0.55, 0], [b - 0.55, 2]]) for (let r = 0; r < 3; r++) for (let k = 0; k < 3 - r; k++) { const x = t + (k - (2 - r) / 2) * 0.32, y = r * 0.34; K.box(G, x, y, -0.5, 0.3, 0.33, 0.34, lin(C[(q + r) % 4]), true); K.face(G, x - 0.11, x + 0.11, y + 0.1, y + 0.22, -0.325, lin(0xffffff)); K.face(G, x - 0.07, x + 0.03, y + 0.13, y + 0.19, -0.322, lin(C[(q + r + 1) % 4])); } },
  konbini(K, G, a, b) {                                                       // magazine rack: covers with a title and a picture
    K.box(G, a + 0.8, 0, -0.5, 1.4, 0.5, 0.35, lin(0xaab4b8), true);
    for (let r = 0; r < 2; r++) for (let k = 0; k < 4; k++) {
      const t = a + 0.28 + k * 0.35, y = 0.5 + r * 0.42, o = -0.5 - r * 0.1, q = (k + r * 2) % 5; K.box(G, t, y, o - 0.02, 0.29, 0.38, 0.03, lin([0xe8506a, 0x3f82c8, 0xffd23f, 0x5aa86a, 0xf08a24][q]), true);
      K.face(G, t - 0.12, t + 0.12, y + 0.28, y + 0.35, o, lin(q === 2 ? 0xc8302c : 0xffffff)); K.face(G, t - 0.085, t + 0.085, y + 0.02, y + 0.17, o, lin([0x33506a, 0xf0c89a, 0x3a2a4a, 0xf6efe0, 0x2a211c][q])); K.face(G, t - 0.045, t + 0.045, y + 0.15, y + 0.25, o + 0.002, lin(0xe9b98f));
    }
  },
  books(K, G, a, b) { K.box(G, (a + b) / 2, 0.42, -0.6, b - a - 0.3, 0.07, 0.6, lin(0x7a5433), true); for (let t = a + 0.45, k = 0; t < b - 0.3; t += 0.6, k++) { K.box(G, t, 0.49, -0.5, 0.44, 0.1 + (k % 3) * 0.08, 0.32, lin([0xb33d2c, 0x2f5678, 0xe9dcb8, 0x4a7350][k % 4]), true); K.box(G, t, 0.7, -0.78, 0.4, 0.55, 0.05, lin([0xe9dcb8, 0xd09a34, 0xb33d2c, 0x5f3d5c][k % 4]), true); } },
  game(K, G, a, b) { for (const t of [a + 0.6, b - 0.6]) { const c = lin(t < (a + b) / 2 ? 0xf04a8a : 0x3fc8e0); K.box(G, t, 0, -0.7, 0.95, 0.85, 0.7, c, true); K.box(G, t, 1.95, -0.7, 0.95, 0.3, 0.7, c, true); for (const s of [-1, 1]) K.box(G, t + s * 0.45, 0.85, -0.4, 0.05, 1.1, 0.05, c, true); for (const [d, q] of [[-0.24, 0xffd23f], [0.05, 0xffffff], [0.27, 0x8ad0ff]]) K.ball(G, t + d, 0.85, -0.6, 0.15, 0.14, lin(q), 5); } },
  karaoke(K, G, a, b) { for (const [y, c] of [[0.35, [1.6, 0.3, 0.9]], [2.75, [0.4, 0.8, 1.8]]]) K.box(G, (a + b) / 2, y, -1.1, b - a - 0.1, 0.06, 0.05, c); },
  hotel(K, G, a, b) { for (const t of [a + 0.45, b - 0.45]) { K.lathe(G, t, 0, -0.55, [[0.17, 0], [0.23, 0.45]], lin(0x3a3a3e), 6); K.box(G, t, 0.45, -0.55, 0.06, 0.4, 0.06, lin(0x5a3a22), true); K.ball(G, t, 0.8, -0.55, 0.34, 0.33, lin(0x3f6b38), 7); K.ball(G, t, 1.42, -0.55, 0.23, 0.22, lin(0x4f7f45), 7); } },
  boutique(K, G, a, b) { for (const [t, c, d] of [[a + 0.55, 0xa8324a, 1], [Math.min(b - 0.45, a + 1.6), 0x33506a, 0]]) { K.lathe(G, t, 0.05, -0.55, [[0.2, 0], [0.03, 0.03], [0.03, 0.6]], lin(0x6b6b6b), 5); K.lathe(G, t, 0.55, -0.55, [[d ? 0.34 : 0.22, 0], [0.18, 0.55], [0.23, 0.92], [0.07, 1.05]], lin(c), 7, 1, 0.65); K.lathe(G, t, 1.6, -0.55, [[0.05, 0], [0.1, 0.13], [0.09, 0.25], [0.02, 0.33]], lin(0xe6d3bd), 6); } },
  shoes(K, G, a, b) { for (let t = a + 0.45, k = 0; t < b - 0.3; t += 0.72, k++) { const h = 0.3 + (k % 2) * 0.3, c = lin([0xc8402c, 0x1f1f22, 0xb5813f, 0x2f5a8a][k % 4]); K.box(G, t, 0, -0.55, 0.6, h, 0.4, lin(0xe6d3b0), true); K.box(G, t, h, -0.5, 0.42, 0.06, 0.16, lin(0xfff8ea), true); K.box(G, t + 0.04, h + 0.06, -0.5, 0.34, 0.08, 0.14, c, true); K.box(G, t - 0.1, h + 0.13, -0.5, 0.2, 0.13, 0.14, c, true); } },
  phone(K, G, a, b) { K.box(G, (a + b) / 2, 0, -0.65, b - a - 0.3, 0.8, 0.35, lin(0xf3f7f7), true); for (let t = a + 0.5, k = 0; t < b - 0.3; t += 0.62, k++) { K.box(G, t, 0.8, -0.6, 0.3, 0.56, 0.04, lin(0x1c2228), true); K.box(G, t, 0.84, -0.575, 0.25, 0.48, 0.01, lin([0x4fc8d8, 0xf08a5a, 0x8a7ad8][k % 3]), true); } },
  massage(K, G, a, b) {                                                      // frosted up to eye height with a leaf band: what is behind it is nobody's business
    K.face(G, a - 0.05, b + 0.05, 0.42, 1.45, -0.06, [0.8, 0.84, 0.74]); K.face(G, a - 0.05, b + 0.05, 1.45, 1.52, -0.058, lin(0x7f9a68));
    for (let t = a + 0.3, k = 0; t < b - 0.1; t += 0.5, k++) G.quadAuto(K.P(t, 0.7, -0.055), K.P(t + 0.13, 0.93, -0.055), K.P(t + 0.02, 1.2, -0.055), K.P(t - 0.11, 0.95, -0.055), W4, lin(k % 2 ? 0x9ab482 : 0xb9cba2));
  },
  ramen(K, G, a, b) { for (let t = a + 0.4; t < b - 0.2; t += 0.62) { K.box(G, t, 0, -0.55, 0.07, 0.55, 0.07, lin(0xb8bec0), true); K.lathe(G, t, 0.55, -0.55, [[0.19, 0], [0.19, 0.09], [0.01, 0.1]], lin(0xc8281c), 7); } },
};

// ---------------------------------------------------------------------------
// one front the player can walk up to. acc: { wall (facade mesh), room, name }
function nearFront(ctx, f, acc, k) {
  const { wall: S, room: G, name: N } = acc, s = ALL[f.name], L = T[s.trade], R = rng(5000 + k * 13), w = f.w;
  // wall samples run right to left as the visitor sees them (see Kit.at)
  const Fr = [{ x: f.right[0], z: f.right[1], nx: f.nx, nz: f.nz, s: 0 }, { x: f.left[0], z: f.left[1], nx: f.nx, nz: f.nz, s: w }];
  const K = new Kit(Fr, { i0: 0, i1: 1 }, { y0: 0, w4: W4, seg: Infinity }), Q = new Kit(Fr, { i0: 0, i1: 1 }, { y0: 0, w4: ZERO, seg: Infinity });     // K: self-lit things, Q: things lit by the day
  const col = lin(s.pal[0]), frame = lin(L.frame), wallC = lin(L.wall), deep = f.corner ? FLAT : DEEP;
  const PIER = 0.16, a0 = PIER, b0 = w - PIER;
  // room
  K.face(G, 0, w, 0, HEAD, deep, [1, 1, 1], roomUV(s.trade));
  G.quadAuto(K.P(0, 0, 0), K.P(0, 0, deep), K.P(0, HEAD, deep), K.P(0, HEAD, 0), W4, mulc(wallC, 0.62));
  G.quadAuto(K.P(w, 0, deep), K.P(w, 0, 0), K.P(w, HEAD, 0), K.P(w, HEAD, deep), W4, mulc(wallC, 0.7));
  K.flat(G, 0, w, deep, 0, 0.012, true, mulc(lin(L.floor), 0.8)); K.flat(G, 0, w, deep, 0, HEAD, false, mulc(wallC, 0.5));
  if (!f.corner) K.flat(G, 0.4, w - 0.4, -0.6, -0.48, HEAD - 0.02, false, [2, 1.85, 1.6]);
  // piers, header, threshold
  const pier = mulc(lin(L.frame), 0.8);
  for (const t of [PIER / 2, w - PIER / 2]) Q.box(S, t, 0, -0.02, PIER, HEAD, 0.14, pier);
  Q.face(S, 0, w, HEAD - 0.1, HEAD + 0.04, 0.05, frame); Q.flat(S, 0, w, -0.05, 0.05, HEAD - 0.1, false, mulc(frame, 0.6));
  Q.flat(S, 0, w, -0.05, 0.3, 0.02, true, lin(0xb9b2a4));
  // door
  const wide = L.kind === 'wide', lattice = L.kind === 'lattice', dw = wide ? 1.9 : lattice ? 1.75 : 1.35, dh = wide ? 2.5 : 2.2;
  const left = R.chance(0.5), dl = wide ? (w - dw) / 2 : left ? a0 + 0.02 : b0 - 0.02 - dw, dr = dl + dw, dm = (dl + dr) / 2;
  const post = (t, y, ww, h, o = -0.02, c = frame) => { const p = (a, oo) => Q.P(t + a, y, oo); const h2 = ww / 2, up = (q) => [q[0], q[1] + h, q[2]]; for (const [u, v] of [[p(-h2, o), p(h2, o)], [p(-h2, o - 0.07), p(-h2, o)], [p(h2, o), p(h2, o - 0.07)]]) S.quadAuto(u, v, up(v), up(u), ZERO, c); };
  post(dl, 0, 0.09, HEAD); post(dr, 0, 0.09, HEAD); Q.face(S, dl, dr, dh, dh + 0.1, -0.02, frame);
  const steel = lin(0xd4d8da);
  if (lattice) {                                                             // two sliding leaves with upright slats over a solid foot
    for (let q = 1; q < 8; q++) Q.face(S, dl + dw * q / 8 - (q === 4 ? 0.05 : 0.018), dl + dw * q / 8 + (q === 4 ? 0.05 : 0.018), 0.4, dh, -0.05, frame);
    Q.face(S, dl, dr, 0, 0.42, -0.05, mulc(frame, 0.85)); Q.face(S, dl, dr, 1.25, 1.3, -0.045, frame);
  } else {
    for (const q of wide ? [-1, 1] : [0]) { const lw = wide ? dw / 2 : dw, c = dm + q * dw / 4; post(c - lw / 2 + 0.05, 0.02, 0.07, dh, -0.04); post(c + lw / 2 - 0.05, 0.02, 0.07, dh, -0.04); Q.face(S, c - lw / 2, c + lw / 2, 0.02, wide ? 0.14 : 0.3, -0.04, frame); }
    if (wide) { Q.face(S, dl, dr, dh + 0.1, dh + 0.24, -0.015, lin(0x3a3f42)); for (const q of [-1, 1]) Q.face(S, dm + q * 0.1 - 0.02, dm + q * 0.1 + 0.02, 0.9, 1.5, -0.03, steel); } else Q.face(S, left ? dr - 0.2 : dl + 0.16, left ? dr - 0.16 : dl + 0.2, 0.8, 1.5, -0.03, steel);
  }
  Q.flat(S, dl + 0.1, dr - 0.1, 0.1, 0.75, 0.024, true, L.carpet ? lin(0x8e1f24) : lin(0x3a3a38));
  // windows beside the door
  const wins = wide ? [[a0, dl], [dr, b0]] : [left ? [dr, b0] : [a0, dl]], ris = wide ? 0.12 : lattice ? 0.85 : 0.42, riser = lattice ? mulc(frame, 0.9) : wide ? frame : mulc(col, 0.8);
  for (const [a, b] of wins) {
    Q.face(S, a, b, 0, ris, 0, riser); Q.flat(S, a, b, -0.12, 0.03, ris, true, mulc(riser, 1.35)); Q.face(S, a, b, ris - 0.05, ris, 0.03, mulc(riser, 1.2));
    if (lattice) { const n = Math.max(5, Math.round((b - a) / 0.26)); for (let q = 1; q < n; q++) Q.face(S, a + (b - a) * q / n - 0.022, a + (b - a) * q / n + 0.022, ris, HEAD - 0.1, -0.03, frame); Q.face(S, a, b, 2.2, 2.28, -0.025, frame); }
    else { const n = Math.max(1, Math.round((b - a) / 1.7)); for (let q = 1; q < n; q++) post(a + (b - a) * q / n, ris, 0.06, HEAD - ris); }
  }
  if (!f.corner && GOODS[s.trade]) { const [a, b] = wide ? [a0 + 0.1, b0 - 0.1] : wins[0]; GOODS[s.trade](K, G, a + 0.08, b - 0.08, R); }
  // sign band: the name board in the middle, its own colour carried on to both ends
  const [u0, v0, u1, v1] = nameUV(f.name), bw = Math.min(w - 0.2, 5.0), bh = Math.min(0.9, bw * NAME.h / NAME.w), bg = [u0, v0, u0 + 1 / NAMES.W, v0 + 1 / NAMES.H], ya = (HEAD + 0.04 + BAND) / 2 - bh / 2, yb = ya + bh, tl = (w - bw) / 2, tr = tl + bw, O = 0.045;
  const nq = (a, b, y0, y1, uv) => N.quadAuto(K.P(a, y0, O), K.P(b, y0, O), K.P(b, y1, O), K.P(a, y1, O), quadUV(uv));
  nq(tl, tr, ya, yb, [u0, v0, u1, v1]); nq(0, w, HEAD + 0.04, ya, bg); nq(0, w, yb, BAND, bg); nq(0, tl, ya, yb, bg); nq(tr, w, ya, yb, bg);
  // hanging sign, both faces: below the name band, or it hides the neighbour's name from the side. Shops with an awning have none (same place)
  if (!L.awn) { const kt = TRADES.indexOf(s.trade), uv = quadUV(strip(432 + (kt % 8) * 80, (kt >> 3) * 80, 80, 80)), t = left ? w - 0.3 : 0.3, p = K.at(t), y0 = 2.42, y1 = 3.04;
    for (const q of [-1, 1]) { const v = (o, y) => [p.x + p.n[0] * o + p.r[0] * 0.03 * q, y, p.z + p.n[1] * o + p.r[1] * 0.03 * q], n = q > 0 ? 0.74 : 0.12, m = q > 0 ? 0.12 : 0.74; G.quadAuto(v(n, y0), v(m, y0), v(m, y1), v(n, y1), uv, [1, 1, 1]); }
    Q.box(S, t, y0, 0.75, 0.06, y1 - y0, 0.02, lin(0x33363a)); Q.box(S, t, y1, 0.4, 0.05, 0.05, 0.74, lin(0x33363a)); }
  if (L.noren != null) K.face(G, dl + 0.05, dr - 0.05, dh - 0.62, dh + 0.04, 0.1, [1, 1, 1], strip(1072 + (L.noren % 2) * 200, (L.noren >> 1) * 80, 200, 80));
  if (L.awn) {
    const n = L.awn[0] === L.awn[1] ? 1 : Math.round(w / 0.62);
    for (let q = 0; q < n; q++) { const a = w * q / n, b = w * (q + 1) / n, c = lin(L.awn[q % 2]); S.quadAuto(Q.P(a, 2.62, 0.8), Q.P(b, 2.62, 0.8), Q.P(b, 3.1, 0.05), Q.P(a, 3.1, 0.05), ZERO, c); S.quadAuto(Q.P(a, 2.42, 0.8), Q.P(b, 2.42, 0.8), Q.P(b, 2.62, 0.8), Q.P(a, 2.62, 0.8), ZERO, mulc(c, 0.92)); }
    S.quadAuto(Q.P(0, 3.09, 0.05), Q.P(w, 3.09, 0.05), Q.P(w, 2.61, 0.8), Q.P(0, 2.61, 0.8), ZERO, mulc(lin(L.awn[0]), 0.6)); S.quadAuto(Q.P(w, 2.42, 0.795), Q.P(0, 2.42, 0.795), Q.P(0, 2.62, 0.795), Q.P(w, 2.62, 0.795), ZERO, mulc(lin(L.awn[0]), 0.5));
  }
  if (L.lantern) for (const t of [wins[0][0] + 0.35, wins[0][1] - 0.35]) { K.lathe(G, t, 2.22, 0.24, [[0.1, 0], [0.19, 0.12], [0.19, 0.4], [0.1, 0.52]], [0.62, 0.05, 0.025], 7); K.box(G, t, 2.74, 0.24, 0.2, 0.05, 0.2, lin(0x1d1a18), true); }
  if (L.pole) { const t = left ? dr + 0.12 : dl - 0.12; for (let q = 0; q < 9; q++) K.box(G, t, 1.35 + q * 0.09, 0.16, 0.15, 0.09, 0.15, [[0.9, 0.9, 0.9], lin(0xc8241c), [0.9, 0.9, 0.9], lin(0x1b57a8)][q % 4], true); for (const y of [1.29, 2.16]) Q.box(S, t, y, 0.16, 0.2, 0.07, 0.2, steel); }
  if (L.neon) { const c = [2.0, 0.35, 1.1]; K.box(G, dl - 0.1, 0.1, 0.07, 0.05, dh + 0.1, 0.05, c); K.box(G, dr + 0.1, 0.1, 0.07, 0.05, dh + 0.1, 0.05, c); K.box(G, dm, dh + 0.18, 0.07, dw + 0.25, 0.05, 0.05, c); }
  if (L.board != null) {                                                     // two-sided board on the pavement, clear of the door
    const t = wide ? dl - 0.75 : left ? dr + 0.75 : dl - 0.75, uv = quadUV(strip(1472 + L.board * 100, 0, 100, 160)), p = K.at(t), v = (a, o, y) => [p.x + p.r[0] * a + p.n[0] * o, y, p.z + p.r[1] * a + p.n[1] * o];
    G.quadAuto(v(-0.3, 0.72, 0.03), v(0.3, 0.72, 0.03), v(0.3, 0.55, 0.98), v(-0.3, 0.55, 0.98), uv, [1, 1, 1]); G.quadAuto(v(0.3, 0.36, 0.03), v(-0.3, 0.36, 0.03), v(-0.3, 0.53, 0.98), v(0.3, 0.53, 0.98), uv, [1, 1, 1]);
    ctx.world.addBox('1F', p.x + p.n[0] * 0.54, p.z + p.n[1] * 0.54, 0.3, 0.2, Math.atan2(p.r[1], p.r[0]));
  }
}
function farFront(f, acc) {
  const s = ALL[f.name], n = [f.nx, 0, f.nz], p = (e, y) => [e[0] + f.nx * 0.02, y, e[1] + f.nz * 0.02];
  acc.room.quad(p(f.left, 0), p(f.right, 0), p(f.right, HEAD), p(f.left, HEAD), n, quadUV(roomUV(s.trade)), [0.92, 0.92, 0.92]);
  acc.name.quad(p(f.left, HEAD), p(f.right, HEAD), p(f.right, BAND), p(f.left, BAND), n, quadUV(nameUV(f.name)));
}

// a blank tiled bay between two fronts with vending machines standing against it. Returns the machines for street.js (bodies, collision)
function vendBay(v, acc, k) {
  const Fr = [{ x: v.right[0], z: v.right[1], nx: v.nx, nz: v.nz, s: 0 }, { x: v.left[0], z: v.left[1], nx: v.nx, nz: v.nz, s: v.w }], K = new Kit(Fr, { i0: 0, i1: 1 }, { y0: 0, w4: W4, seg: Infinity }), Q = new Kit(Fr, { i0: 0, i1: 1 }, { y0: 0, w4: ZERO, seg: Infinity }), out = [];
  Q.face(acc.wall, 0, v.w, 0, BAND, 0.02, lin([0xb9ab94, 0x9c8a78, 0xa9adab][k % 3])); Q.box(acc.wall, v.w / 2, 0, 0.03, v.w, 0.25, 0.06, lin(0x6f6a62));
  for (let q = 0; q < 2; q++) { const t = v.w / 2 + (q - 0.5) * 0.8, o = 0.4, c = (k * 2 + q * 3) % 6, m = K.at(t); K.face(acc.room, t - 0.36, t + 0.36, 0.06, 1.83, o + 0.315, [1, 1, 1], strip(c * 72, 0, 72, 160)); out.push({ x: m.x + m.n[0] * o, z: m.z + m.n[1] * o, ang: Math.atan2(m.r[1], m.r[0]), c }); }
  return out;
}

// give every front a trade and a name, then build them. fronts: { x, z, w, left, right, nx, nz, near, corner, run }
export function buildStreetShops(ctx, fronts, bays, acc) {
  const R = rng(9119), left = {}; ALL.forEach((s, k) => (left[s.trade] = left[s.trade] || []).push(k));
  const near = fronts.filter(f => f.near), placed = [];
  for (const f of near) {
    // no trade again within 32 m (more than five fronts), across building corners too; the fullest list first, so nothing is left over at the end
    const taken = new Set(placed.filter(p => Math.hypot(p.x - f.x, p.z - f.z) < 32).map(p => ALL[p.name].trade));
    let opt = TRADES.filter(t => left[t].length && !taken.has(t)); if (!opt.length) opt = TRADES.filter(t => left[t].length);
    if (!opt.length) { f.near = false; continue; }                           // more fronts than names: treated as a far one
    const m = Math.max(...opt.map(t => left[t].length)), pool = opt.filter(t => left[t].length >= m - 0.5);
    f.name = left[R.pick(pool)].shift(); placed.push(f);
  }
  // far fronts borrow names whose own shop is at least 150 m away
  const recent = [];
  for (const f of fronts) if (!f.near) {
    let k = 0; for (let q = 0; q < 40; q++) { k = R.int(0, ALL.length - 1); const own = placed.find(p => p.name === k); if (!recent.includes(ALL[k].trade) && (!own || Math.hypot(own.x - f.x, own.z - f.z) > 150)) break; }
    f.name = k; recent.push(ALL[k].trade); if (recent.length > 5) recent.shift();
  }
  fronts.forEach((f, k) => { if (f.near) nearFront(ctx, f, acc, k); else farFront(f, acc); });
  const machines = []; bays.forEach((v, k) => machines.push(...vendBay(v, acc, k)));
  return { machines, list: placed.map(f => ({ x: f.x, z: f.z, nx: f.nx, nz: f.nz, w: f.w, run: f.run, corner: !!f.corner, ...ALL[f.name] })) };
}
