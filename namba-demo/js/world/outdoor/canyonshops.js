// =============================================================================
// v26: the twelve canyon shops beside STRATA Coffee. Each has its own trade, name (directory.js CANYON.shops), window
// and interior: a painted back wall 1.5 m behind the wall face, big readable goods in front of it as real geometry
// (loaves, pots, buckets of flowers, a tent), a stall riser, a framed sliding door, a threshold and a mat, a fascia in
// the shop's own colour, a projecting sign and, for some, an awning, a noren or a menu board on the pavement.
//
// Draw calls: everything lit from inside (back walls, goods, floors) is ONE mesh on one small atlas, everything lit by
// the day (frames, risers, piers, awnings) is one vertex-coloured mesh, the glass is one, and names / hanging signs /
// boards share the existing shop print atlas.
//
// Coordinates of a shop: t = metres from its left end as the visitor sees it, y = metres above the floor,
// o = metres in front of the wall face (negative = inside).
// =============================================================================
import * as THREE from 'three';
import { rng } from '../../core/rng.js?v=a764b33';
import { MeshAcc, lin, mulc } from './meshacc.js?v=a764b33';
import { lcanvas } from '../../render/canvasres.js?v=a764b33';
import { CANYON } from '../directory.js?v=a764b33';
import { envFor } from '../shops.js?v=a764b33';

const Y0 = 6;                 // 2F floor
const DEEP = -1.5;            // back wall
const CEIL = 3.3, HEAD = 3.2; // shop ceiling, top of the glazing
const FASCIA = -0.12;         // plane of the fascia and piers
const TILE = { w: 640, h: 256, cols: 4, rows: 3 };
const ATLAS = { W: 2560, H: 768 };
const DOOR_W = 1.9, DOOR_H = 2.45, RISER = 0.38;

// trade -> look. door: which end (l / r); frame, riser, floor, wall: colours; out: what stands off the wall
const LOOK = {
  florist: { door: 'l', frame: 0x35463a, riser: 0x55684f, floor: 0x9c8f7c, wall: '#d9dccb', awn: [0x3f5a3a, 0x3f5a3a] },
  ceramics: { door: 'r', frame: 0x4a3324, riser: 0x7b5a40, floor: 0x9a7550, wall: '#e4d8c4' },
  bakery: { door: 'l', frame: 0x6b4527, riser: 0x8a5a30, floor: 0xb08a5e, wall: '#e8cfa2', awn: [0xc9862e, 0xf3e8d2], board: true },
  gear: { door: 'r', frame: 0x23303c, riser: 0x2f4152, floor: 0x7d7468, wall: '#c7b08e' },
  books: { door: 'l', frame: 0x2c3a33, riser: 0x3d5046, floor: 0x8f6a45, wall: '#a87d50', board: true },
  tea: { door: 'r', frame: 0x5a4027, riser: 0x4a5a34, floor: 0xa8946c, wall: '#d8cfae', noren: ['お茶', '日本茶', '#2f4a2c', '#f2eedd'] },
  linen: { door: 'l', frame: 0x9a7448, riser: 0xa8845a, floor: 0xb08d60, wall: '#d6bf98' },
  gelato: { door: 'r', frame: 0xe9efef, riser: 0x7fc0bd, floor: 0xc9c4b8, wall: '#b4e0d8', awn: [0x5fb0ae, 0xf6f4ec], board: true },
  bags: { door: 'l', frame: 0x3a2a20, riser: 0x5a3c28, floor: 0x86623f, wall: '#cdb491' },
  eyewear: { door: 'r', frame: 0x30343a, riser: 0xd5d8d8, floor: 0xb9b6ae, wall: '#eef0ee' },
  toys: { door: 'l', frame: 0xb98246, riser: 0xd8a45c, floor: 0xc6a271, wall: '#f3dfae', awn: [0xc8452f, 0xf6ecd6] },
  lamps: { door: 'r', frame: 0x2f2620, riser: 0x40332a, floor: 0x6e543c, wall: '#8d6a48', board: true },
};

// ---------------------------------------------------------------------------
// painted back walls. g is scaled to metres (x right, y down); w = shop length, h = CEIL.
const TAU = Math.PI * 2;
export function brush(g, h) {
  const B = {
    r(x, y, w, hh, c) { g.fillStyle = c; g.fillRect(x, h - y - hh, w, hh); },          // y = bottom, metres above the floor
    e(x, y, rx, ry, c, a = 0) { g.fillStyle = c; g.beginPath(); g.ellipse(x, h - y, rx, ry, a, 0, TAU); g.fill(); },
    p(pts, c) { g.fillStyle = c; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, h - y) : g.moveTo(x, h - y))); g.closePath(); g.fill(); },
    l(pts, c, w) { g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, h - y) : g.moveTo(x, h - y))); g.stroke(); },
    ring(x, y, r, c, w, a0 = 0, a1 = TAU) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(x, h - y, r, a0, a1); g.stroke(); },
    glow(x, y, r, c, a = 0.6) { const q = g.createRadialGradient(x, h - y, 0, x, h - y, r); q.addColorStop(0, c); q.addColorStop(1, 'rgba(255,220,160,0)'); g.globalAlpha = a; g.fillStyle = q; g.fillRect(x - r, h - y - r, 2 * r, 2 * r); g.globalAlpha = 1; },
    shelf(x, y, w, c = '#6d4a2c') { B.r(x, y - 0.05, w, 0.05, c); B.r(x, y - 0.13, w, 0.08, 'rgba(0,0,0,0.16)'); },
  };
  return B;
}
const PAINT = {
  florist(B, w, R) {
    for (let x = 0.25; x < w - 0.6; x += 1.0) {                                       // greenery on two long shelves
      for (const y of [1.55, 2.35]) for (let k = 0; k < 7; k++) B.e(x + R.range(0, 0.9), y + R.range(0.1, 0.45), R.range(0.1, 0.2), R.range(0.12, 0.26), R.pick(['#3f6b3a', '#57834a', '#6f9a55', '#2f5531']), R.range(-0.8, 0.8));
    }
    B.shelf(0.2, 1.55, w - 0.4, '#8b7355'); B.shelf(0.2, 2.35, w - 0.4, '#8b7355');
    for (let x = 0.5; x < w - 0.3; x += 0.62) for (const y of [0.95, 1.95]) for (let k = 0; k < 4; k++) B.e(x + R.range(-0.16, 0.16), y + R.range(-0.05, 0.3), 0.1, 0.1, R.pick(['#e8667e', '#f2c14a', '#f6f0e4', '#b05aa8', '#e2542f']));
  },
  ceramics(B, w, R) {
    for (const y of [0.75, 1.5, 2.3]) {
      B.r(0.2, y, w - 0.4, 0.62, 'rgba(90,60,35,0.18)');
      for (let x = 0.5; x < w - 0.4; x += R.range(0.42, 0.62)) {
        const c = R.pick(['#3f5e78', '#f0e6d2', '#a85a34', '#54453a', '#7d9180', '#d3a566']), k = R.int(0, 3), r = R.range(0.13, 0.19);
        if (k === 0) { B.e(x, y + r * 1.15, r, r * 1.15, c); B.r(x - r * 0.4, y + r * 2, r * 0.8, r * 0.7, c); }                     // vase
        else if (k === 1) { B.p([[x - r * 1.3, y + r * 1.1], [x + r * 1.3, y + r * 1.1], [x + r * 0.6, y], [x - r * 0.6, y]], c); }   // bowl
        else if (k === 2) { B.e(x, y + r, r * 1.05, r, c); B.l([[x + r, y + r], [x + r * 1.7, y + r * 1.6]], c, 0.05); B.ring(x - r, y + r, r * 0.5, c, 0.04); } // teapot
        else B.e(x, y + 0.2, 0.2, 0.2, c);                                                                                            // plate on edge
        B.e(x - r * 0.35, y + r * 1.3, r * 0.18, r * 0.35, 'rgba(255,255,255,0.35)');
      }
      B.shelf(0.2, y, w - 0.4);
    }
  },
  bakery(B, w, R) {
    B.r(0, 0, w, 0.9, '#a8713c');
    for (const y of [1.15, 1.75, 2.35]) {
      B.r(0.2, y, w - 2.4, 0.5, 'rgba(110,60,20,0.25)');
      for (let x = 0.5; x < w - 2.5; x += 0.48) {
        const c = R.pick(['#b8712c', '#c98638', '#a55d22', '#d79a4b']);
        B.e(x, y + 0.14, 0.21, 0.14, c); B.e(x, y + 0.18, 0.15, 0.07, 'rgba(255,222,150,0.45)');
        for (const d of [-0.08, 0, 0.08]) B.l([[x + d - 0.03, y + 0.1], [x + d + 0.03, y + 0.22]], '#f0d09a', 0.02);
      }
      B.shelf(0.2, y, w - 2.4);
    }
    const x = w - 1.95;                                                                // the oven
    B.r(x, 0, 1.7, 2.5, '#8c8f92'); B.r(x + 0.12, 1.5, 1.46, 0.75, '#2b2422'); B.r(x + 0.12, 0.55, 1.46, 0.75, '#2b2422');
    B.glow(x + 0.85, 1.85, 0.8, 'rgba(255,150,50,1)', 0.75); B.glow(x + 0.85, 0.9, 0.8, 'rgba(255,150,50,1)', 0.75);
    for (const y of [1.66, 0.7]) for (let k = 0; k < 4; k++) B.e(x + 0.35 + k * 0.34, y + 0.08, 0.14, 0.09, '#d18c3e');
  },
  gear(B, w, R) {
    B.p([[0, 2.0], [w * 0.18, 3.0], [w * 0.3, 2.45], [w * 0.52, 3.25], [w * 0.74, 2.4], [w * 0.86, 2.85], [w, 2.2], [w, 3.3], [0, 3.3]], '#86a9bd'); // mountains on the upper wall
    B.p([[0, 1.9], [0, 2.3], [w * 0.18, 3.0], [w * 0.3, 2.45], [w * 0.52, 3.22], [w * 0.74, 2.4], [w * 0.86, 2.85], [w, 2.3], [w, 1.9]], '#5d7568');
    B.p([[w * 0.47, 3.05], [w * 0.52, 3.22], [w * 0.57, 3.03], [w * 0.52, 2.93]], '#f4f4ee');
    B.l([[0.25, 1.95], [w - 0.25, 1.95]], '#2b2b2b', 0.05);
    for (let x = 0.55, k = 0; x < w - 0.4; x += 0.62, k++) {                             // jackets on the rail
      const c = ['#d9542b', '#2f6f8f', '#e0a526', '#3f6b45', '#7a2f3a', '#28384a'][k % 6];
      B.p([[x - 0.12, 1.9], [x + 0.12, 1.9], [x + 0.3, 1.7], [x + 0.36, 1.05], [x + 0.24, 1.02], [x + 0.2, 1.45], [x + 0.2, 0.8], [x - 0.2, 0.8], [x - 0.2, 1.45], [x - 0.24, 1.02], [x - 0.36, 1.05], [x - 0.3, 1.7]], c);
      B.l([[x, 1.85], [x, 0.82]], 'rgba(0,0,0,0.45)', 0.025); B.p([[x - 0.12, 1.9], [x + 0.12, 1.9], [x, 1.68]], 'rgba(0,0,0,0.35)');
    }
  },
  books(B, w, R) {
    for (let bx = 0.12; bx < w - 0.5; bx += 1.2) {
      const bw = Math.min(1.1, w - bx - 0.1);
      B.r(bx, 0, bw, 3.0, '#5e3f25'); B.r(bx + 0.06, 0.1, bw - 0.12, 2.82, '#3a2817');
      for (let y = 0.12; y < 2.7; y += 0.47) {
        for (let x = bx + 0.09; x < bx + bw - 0.14;) {
          const bk = R.range(0.045, 0.1), hh = R.range(0.26, 0.38);
          if (R.chance(0.08)) { x += 0.12; continue; }
          B.r(x, y, bk - 0.008, hh, R.pick(['#a63a2c', '#d8c79f', '#2f4e6e', '#e9e2cf', '#466b4c', '#b98a35', '#5b3a55', '#efe9dc', '#26303a'])); x += bk;
        }
        B.r(bx + 0.06, y - 0.05, bw - 0.12, 0.05, '#7a5433');
      }
    }
    B.l([[w * 0.62, 0], [w * 0.68, 3.1]], '#c49a62', 0.05); B.l([[w * 0.62 + 0.42, 0], [w * 0.68 + 0.42, 3.1]], '#c49a62', 0.05);   // ladder
    for (let y = 0.3; y < 3; y += 0.32) B.l([[w * 0.62 + y * 0.018, y], [w * 0.62 + 0.42 + y * 0.018, y]], '#c49a62', 0.04);
  },
  tea(B, w) {
    B.r(0, 0, w, 1.0, '#8a6a42');
    for (const y of [1.3, 1.9, 2.5]) {
      for (let x = 0.5, k = 0; x < w - 0.35; x += 0.4, k++) {                            // caddies with paper labels
        B.r(x - 0.14, y, 0.28, 0.4, ['#24432c', '#2e2a26', '#24432c', '#7d2b22'][k % 4]); B.r(x - 0.14, y + 0.33, 0.28, 0.03, '#c9a24a');
        B.r(x - 0.09, y + 0.07, 0.18, 0.2, '#efe6cc'); B.l([[x, y + 0.1], [x, y + 0.24]], '#2b2b2b', 0.03);
      }
      B.shelf(0.2, y, w - 0.4);
    }
  },
  linen(B, w, R) {
    B.r(0, 0, w, 0.12, '#cbbfa6');
    B.l([[0.3, 2.35], [w * 0.62, 2.35]], '#8a6a48', 0.06);
    for (let x = 0.6, k = 0; x < w * 0.6; x += 0.52, k++) {                              // dresses and shirts on a wooden pole
      const c = ['#7c93a8', '#e0d3b8', '#b5654a', '#f7f3ea', '#6d7a5a', '#c9b48e'][k % 6], long = k % 3 !== 1;
      B.ring(x, 2.38, 0.05, '#6b6b6b', 0.02);
      B.p([[x - 0.1, 2.3], [x + 0.1, 2.3], [x + 0.26, 2.12], [x + 0.2, 1.85], [x + 0.15, 1.72], [x + (long ? 0.34 : 0.2), long ? 0.75 : 1.3], [x - (long ? 0.34 : 0.2), long ? 0.75 : 1.3], [x - 0.15, 1.72], [x - 0.2, 1.85], [x - 0.26, 2.12]], c);
      B.l([[x - 0.1, 1.6], [x - 0.16, long ? 0.8 : 1.34]], 'rgba(0,0,0,0.12)', 0.03); B.l([[x + 0.08, 1.6], [x + 0.14, long ? 0.8 : 1.34]], 'rgba(0,0,0,0.12)', 0.03);
    }
    const x = w * 0.68;                                                                  // folded stacks in a wall shelf
    for (const y of [0.7, 1.3, 1.9]) { for (let q = 0; q < 3; q++) for (let k = 0; k < 4; k++) B.r(x + 0.1 + q * 0.62, y + k * 0.09, 0.5, 0.08, R.pick(['#8fa3b2', '#e4d9c2', '#c98d6e', '#f6f2e8', '#8a9474'])); B.shelf(x, y, Math.min(2.0, w - x - 0.15), '#b39a74'); }
  },
  gelato(B, w) {
    for (let x = 0; x < w; x += 0.5) for (let y = 0; y < 1.2; y += 0.25) B.r(x + 0.015, y + 0.015, 0.47, 0.22, '#f8fbf8');
    const cone = (x, y, s, cs) => { B.p([[x - 0.26 * s, y], [x + 0.26 * s, y], [x, y - 0.85 * s]], '#d59a4e'); for (const d of [-0.14, 0, 0.14]) B.l([[x + d * s, y - 0.02], [x + d * 0.3 * s, y - 0.55 * s]], '#a86d2a', 0.02 * s); cs.forEach((c, i) => B.e(x, y + (0.12 + i * 0.3) * s, (0.32 - i * 0.03) * s, 0.24 * s, c)); };
    cone(w * 0.3, 2.05, 1.15, ['#f3a5b6', '#fbf4e2']); cone(w * 0.52, 2.05, 1.15, ['#8fc98f', '#6b4128']); cone(w * 0.74, 2.05, 1.15, ['#f4d264', '#f3a5b6']);
  },
  bags(B, w, R) {
    for (const y of [0.55, 1.3, 2.05]) for (let x = 0.25, k = 0; x < w - 0.75; x += 0.95, k++) {   // one bag to a pigeon-hole
      B.r(x, y, 0.88, 0.68, '#7a5836'); B.r(x + 0.05, y + 0.05, 0.78, 0.58, '#ead9b6');
      const c = R.pick(['#8a4a24', '#2f2a28', '#b5813f', '#5b2f26', '#4d5a44']), m = x + 0.44;
      B.p([[m - 0.22, y + 0.38], [m + 0.22, y + 0.38], [m + 0.28, y + 0.06], [m - 0.28, y + 0.06]], c); B.ring(m, y + 0.38, 0.13, c, 0.035, Math.PI, TAU);
      B.r(m - 0.05, y + 0.24, 0.1, 0.06, '#d9b75e');
    }
  },
  eyewear(B, w) {
    for (const y of [1.0, 1.42, 1.84, 2.26]) {
      B.r(0.3, y - 0.04, w - 0.6, 0.35, '#ffffff'); B.r(0.3, y - 0.06, w - 0.6, 0.03, '#b9c4c6');
      for (let x = 0.7, k = 0; x < w - 0.5; x += 0.62, k++) {
        const c = ['#1f1f1f', '#8a4a24', '#33506a', '#7a2a2a', '#1f1f1f'][(k + Math.round(y * 5)) % 5];
        B.ring(x - 0.13, y + 0.11, 0.095, c, 0.035); B.ring(x + 0.13, y + 0.11, 0.095, c, 0.035); B.l([[x - 0.035, y + 0.13], [x + 0.035, y + 0.13]], c, 0.03);
      }
    }
    B.r(0.3, 0, w - 0.6, 0.85, '#cfd6d6'); for (let x = 0.3; x < w - 0.4; x += 0.7) { B.l([[x, 0], [x, 0.85]], '#aab4b4', 0.02); B.r(x + 0.27, 0.62, 0.16, 0.03, '#7c8686'); }
  },
  toys(B, w, R) {
    const C = ['#d8452f', '#f0b52e', '#3f82b8', '#5a9a4c', '#e88a3a'];
    for (const y of [0.75, 1.5, 2.25]) {
      for (let x = 0.5, k = 0; x < w - 0.5; x += 0.78, k++) {
        const c = C[(k + Math.round(y)) % 5], t = (k + Math.round(y * 2)) % 4;
        if (t === 0) { B.e(x, y + 0.17, 0.17, 0.18, '#a8733e'); B.e(x, y + 0.42, 0.13, 0.12, '#a8733e'); B.e(x - 0.11, y + 0.53, 0.05, 0.05, '#a8733e'); B.e(x + 0.11, y + 0.53, 0.05, 0.05, '#a8733e'); B.e(x, y + 0.39, 0.055, 0.045, '#e8cfa0'); }
        else if (t === 1) { B.r(x - 0.24, y, 0.22, 0.22, c); B.r(x + 0.02, y, 0.22, 0.22, C[(k + 2) % 5]); B.r(x - 0.11, y + 0.22, 0.22, 0.22, C[(k + 3) % 5]); }
        else if (t === 2) { B.r(x - 0.26, y + 0.08, 0.5, 0.16, c); B.r(x + 0.05, y + 0.24, 0.17, 0.17, c); B.r(x - 0.2, y + 0.24, 0.07, 0.13, '#333'); for (const d of [-0.17, 0, 0.17]) B.e(x + d, y + 0.07, 0.07, 0.07, '#f3e3b8'); }
        else { for (let q = 0; q < 4; q++) B.e(x, y + 0.06 + q * 0.11, 0.2 - q * 0.035, 0.06, C[(k + q) % 5]); B.e(x, y + 0.5, 0.05, 0.05, '#d8452f'); }
      }
      B.shelf(0.2, y, w - 0.4, '#c98f4e');
    }
  },
  lamps(B, w, R) {
    B.r(0, 0, w, 0.8, '#5a4230');
    for (let x = 0.55, k = 0; x < w - 0.35; x += 0.85, k++) {
      const y = 1.1; B.glow(x, y + 0.5, 0.75, 'rgba(255,205,120,1)', 0.8);
      B.r(x - 0.02, y, 0.04, 0.35, '#3a2a1c'); B.e(x, y + 0.02, 0.12, 0.03, '#3a2a1c');
      if (k % 2) B.p([[x - 0.12, y + 0.62], [x + 0.12, y + 0.62], [x + 0.24, y + 0.3], [x - 0.24, y + 0.3]], '#ffe9b4'); else B.e(x, y + 0.5, 0.2, 0.22, '#fff0c8');
      B.glow(x, 2.45, 0.6, 'rgba(255,205,120,1)', 0.55); B.r(x - 0.13, 2.25, 0.26, 0.4, '#ffe2a2'); B.r(x - 0.13, 2.25, 0.26, 0.03, '#3a2a1c'); B.r(x - 0.13, 2.62, 0.26, 0.03, '#3a2a1c');
    }
    B.shelf(0.2, 1.1, w - 0.4, '#3a2a1c');
  },
};

function atlas(ctx, live) {
  return ctx.materials.texture('parks_shopint', () => {
    const c = lcanvas(ATLAS.W, ATLAS.H, 'sign'), g = c.getContext('2d');
    live.forEach((s, k) => {
      const x0 = (k % TILE.cols) * TILE.w, y0 = Math.floor(k / TILE.cols) * TILE.h, L = LOOK[s.def.trade];
      g.save(); g.beginPath(); g.rect(x0, y0, TILE.w, TILE.h); g.clip();
      g.translate(x0, y0); g.scale(TILE.w / s.len, TILE.h / CEIL);
      g.fillStyle = L.wall; g.fillRect(0, 0, s.len, CEIL);
      const sh = g.createLinearGradient(0, 0, 0, CEIL); sh.addColorStop(0, 'rgba(255,246,222,0.35)'); sh.addColorStop(0.45, 'rgba(255,246,222,0)'); sh.addColorStop(1, 'rgba(40,25,15,0.35)');
      const B = brush(g, CEIL);
      PAINT[s.def.trade](B, s.len, rng(900 + k * 31));
      g.fillStyle = sh; g.fillRect(0, 0, s.len, CEIL);
      for (let x = 0.7; x < s.len; x += 1.4) B.glow(x, 2.9, 0.8, 'rgba(255,240,205,1)', 0.28);     // pools of the track lights
      g.restore();
    });
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 8, 8);     // white texel: geometry without a picture takes its colour from the vertices
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  });
}
const WHITE = [2.5 / ATLAS.W, 1 - 2.5 / ATLAS.H];
const W4 = [WHITE, WHITE, WHITE, WHITE];

// a lit sign looks equally bright at noon and at night, but the camera's exposure drops to a third in daylight and left white letters grey:
// undo about half of that (all of it washes the letters out)
export const signGain = (ctx) => Math.max(0.5, Math.min(2.1, 0.92 / Math.sqrt((ctx.post && ctx.post.exposure) || 1)));
// ---------------------------------------------------------------------------
// geometry kit in shop coordinates (t, y, o)
export class Kit {
  // y0: floor height; w4: uv of plain-colour faces; seg: longest straight piece (m), Infinity on a straight wall (streetshops.js)
  constructor(F, sh, { y0 = Y0, w4 = W4, seg = 0.5 } = {}) {
    this.y0 = y0; this.w4 = w4; this.seg = seg;
    this.F = F; this.a = sh.i0; this.b = sh.i1; this.s1 = F[sh.i1].s; this.len = this.s1 - F[sh.i0].s;
  }
  at(t) {                       // wall point and axes at t: r = to the visitor's right, n = towards the visitor
    const s = this.s1 - t; let i = this.a;
    while (i < this.b - 1 && this.F[i + 1].s < s) i++;
    const p = this.F[i], q = this.F[i + 1], k = (s - p.s) / (q.s - p.s || 1), nx = p.nx + (q.nx - p.nx) * k, nz = p.nz + (q.nz - p.nz) * k, l = Math.hypot(nx, nz);
    const n = [nx / l, nz / l];
    return { x: p.x + (q.x - p.x) * k, z: p.z + (q.z - p.z) * k, n, r: [n[1], -n[0]] };
  }
  P(t, y, o) { const f = this.at(t); return [f.x + f.n[0] * o, this.y0 + y, f.z + f.n[1] * o]; }
  // quad facing the visitor, following the wall's curve
  face(acc, t0, t1, y0, y1, o, col, uv) {
    const n = uv || t1 - t0 > 1 ? Math.max(1, Math.ceil((t1 - t0) / this.seg)) : 1;
    for (let i = 0; i < n; i++) {
      const ka = i / n, kb = (i + 1) / n, a = t0 + (t1 - t0) * ka, b = t0 + (t1 - t0) * kb;
      const ua = uv && uv[0] + (uv[2] - uv[0]) * ka, ub = uv && uv[0] + (uv[2] - uv[0]) * kb;
      acc.quadAuto(this.P(a, y0, o), this.P(b, y0, o), this.P(b, y1, o), this.P(a, y1, o), uv ? [[ua, uv[1]], [ub, uv[1]], [ub, uv[3]], [ua, uv[3]]] : this.w4, col);
    }
  }
  flat(acc, t0, t1, oBack, oFront, y, up, col) {
    const n = Math.max(1, Math.ceil((t1 - t0) / this.seg));
    for (let i = 0; i < n; i++) {
      const a = t0 + (t1 - t0) * i / n, b = t0 + (t1 - t0) * (i + 1) / n, p = [this.P(a, y, oFront), this.P(b, y, oFront), this.P(b, y, oBack), this.P(a, y, oBack)];
      if (up) acc.quadAuto(p[0], p[1], p[2], p[3], this.w4, col); else acc.quadAuto(p[3], p[2], p[1], p[0], this.w4, col);
    }
  }
  // a rail along the wall, following its curve (front, top and, where it is overhead, the underside)
  bar(acc, a, b, y, h, d, o, col, under = false) {
    this.face(acc, a, b, y, y + h, o + d / 2, col);
    this.flat(acc, a, b, o - d / 2, o + d / 2, y + h, true, col);
    if (under) this.flat(acc, a, b, o - d / 2, o + d / 2, y, false, col);
  }
  // box: centre t, bottom y, centre o. bake: shade the faces (for the self-lit goods mesh)
  box(acc, t, y, o, w, h, d, col, bake = false, under = false) {
    const f = this.at(t), hw = w / 2, hd = d / 2;
    const v = (a, yy, b) => [f.x + f.r[0] * a + f.n[0] * (o + b), this.y0 + yy, f.z + f.r[1] * a + f.n[1] * (o + b)];
    const k = bake ? [0.9, 0.68, 0.78, 1.06, 0.5] : [1, 1, 1, 1, 1], c = (i) => mulc(col, k[i]);
    acc.quadAuto(v(-hw, y, hd), v(hw, y, hd), v(hw, y + h, hd), v(-hw, y + h, hd), this.w4, c(0));
    acc.quadAuto(v(-hw, y, -hd), v(-hw, y, hd), v(-hw, y + h, hd), v(-hw, y + h, -hd), this.w4, c(1));
    acc.quadAuto(v(hw, y, hd), v(hw, y, -hd), v(hw, y + h, -hd), v(hw, y + h, hd), this.w4, c(2));
    acc.quadAuto(v(-hw, y + h, hd), v(hw, y + h, hd), v(hw, y + h, -hd), v(-hw, y + h, -hd), this.w4, c(3));
    if (under) acc.quadAuto(v(-hw, y, -hd), v(hw, y, -hd), v(hw, y, hd), v(-hw, y, hd), this.w4, c(4));
  }
  // turned shape: prof = [[radius, height], ...] bottom to top; sx, sz stretch it sideways
  lathe(acc, t, y, o, prof, col, seg = 8, sx = 1, sz = 1) {
    const f = this.at(t);
    const v = (r, h, a) => { const x = Math.cos(a) * r * sx, z = Math.sin(a) * r * sz; return [f.x + f.r[0] * x + f.n[0] * (o + z), this.y0 + y + h, f.z + f.r[1] * x + f.n[1] * (o + z)]; };
    for (let i = 0; i < prof.length - 1; i++) {
      const [r0, h0] = prof[i], [r1, h1] = prof[i + 1], up = (r0 - r1) / (Math.hypot(r0 - r1, h1 - h0) || 1);
      for (let k = 0; k < seg; k++) {
        const a = TAU * k / seg - Math.PI / 2, b = TAU * (k + 1) / seg - Math.PI / 2, m = (a + b) / 2;
        if (Math.sin(m) < -0.5) continue;                               // faces the back wall: never seen
        const sh = (q) => mulc(col, 0.8 + 0.2 * Math.sin(q) - 0.14 * Math.cos(q) + 0.2 * up), ca = sh(a), cb = sh(b);   // shaded per corner: round, not faceted
        acc.quadAuto(v(r0, h0, b), v(r0, h0, a), v(r1, h1, a), v(r1, h1, b), this.w4, [cb, ca, ca, cb]);
      }
    }
  }
  ball(acc, t, y, o, rx, ry, col, seg = 7, rz = rx) { this.lathe(acc, t, y, o, [[0.01, 0], [rx * 0.75, ry * 0.35], [rx, ry], [rx * 0.72, ry * 1.66], [0.01, ry * 2]], col, seg, 1, rz / rx); }
}

// big goods in the window. a..b: the free stretch of window (the door is outside it); c: the middle
const GOODS = {
  florist(K, G, a, b, R) {
    const C = [0xe85a78, 0xf4c23c, 0xf7f1e6, 0xa24fa8, 0xe2502c, 0xf2a7b8], step = 0.62;
    for (const [row, y, o] of [[0, 0, -0.5], [1, 0.45, -0.95]]) {
      if (row) K.box(G, (a + b) / 2, 0, o, b - a, y, 0.5, lin(0x9b7a55), true);
      for (let t = a + 0.35 + row * 0.25, k = row * 2; t < b - 0.2; t += step, k++) {
        K.lathe(G, t, y, o, [[0.13, 0], [0.18, 0.36]], lin(k % 2 ? 0x8f9a9c : 0x5f7f86), 7);
        K.ball(G, t, y + 0.3, o, 0.24, 0.14, lin(0x3f6b38), 6);
        const c = lin(C[k % C.length]);
        for (let q = 0; q < 5; q++) { const an = q * 1.26 + k; K.ball(G, t + Math.cos(an) * 0.15, y + 0.48 + (q % 2) * 0.12, o + Math.sin(an) * 0.13, 0.095, 0.09, mulc(c, R.range(0.85, 1.1)), 5); }
      }
    }
  },
  ceramics(K, G, a, b) {
    const m = (a + b) / 2; K.box(G, m, 0.62, -0.75, b - a - 0.3, 0.08, 0.7, lin(0x8a6240), true);
    for (const t of [a + 0.4, b - 0.4]) K.box(G, t, 0, -0.75, 0.12, 0.62, 0.5, lin(0x6a482c), true);
    const V = [[[0.1, 0], [0.24, 0.18], [0.27, 0.38], [0.14, 0.6], [0.11, 0.72], [0.15, 0.78]], [[0.1, 0], [0.3, 0.2], [0.33, 0.26]], [[0.12, 0], [0.2, 0.1], [0.2, 0.42], [0.09, 0.52], [0.09, 0.62]], [[0.08, 0], [0.22, 0.12], [0.24, 0.16]], [[0.14, 0], [0.3, 0.26], [0.24, 0.48], [0.17, 0.54]]];
    const C = [0x3d5f7c, 0xeadfc8, 0xa9552e, 0x6d8c78, 0x4b3a30], n = Math.max(4, Math.floor((b - a - 0.3) / 0.62));
    for (let k = 0; k < n; k++) K.lathe(G, a + 0.45 + k * (b - a - 0.9) / (n - 1), 0.7, -0.62 - (k % 2) * 0.22, V[k % 5], lin(C[k % 5]), 10);
    K.lathe(G, a + 1.0, 0, -0.62, [[0.16, 0], [0.32, 0.28], [0.27, 0.52], [0.2, 0.58]], lin(0x55616a), 10); K.lathe(G, b - 1.0, 0, -0.62, [[0.16, 0], [0.28, 0.24], [0.2, 0.44]], lin(0xb06a3c), 10);
  },
  bakery(K, G, a, b, R) {
    const m = (a + b) / 2, w = b - a - 0.2;
    K.box(G, m, 0, -0.75, w, 0.82, 0.62, lin(0x8e5f33), true); K.box(G, m, 0.82, -0.75, w + 0.06, 0.06, 0.7, lin(0xd9b27a), true);
    K.box(G, m, 1.28, -0.9, w, 0.04, 0.4, lin(0xb98a55), true, true);
    const BR = [0xb56c28, 0xcf8d3e, 0x9d5820, 0xdca252];
    for (let t = a + 0.45, k = 0; t < b - 0.35; t += 0.78, k++) {
      K.box(G, t, 0.88, -0.66, 0.68, 0.07, 0.42, lin(0x7a5230), true);                                 // tray
      const c = BR[k % 4];
      if (k % 3 === 0) for (let q = 0; q < 4; q++) K.lathe(G, t - 0.21 + q * 0.14, 0.9, -0.6, [[0.045, 0], [0.065, 0.2], [0.06, 0.5], [0.02, 0.62]], lin(c), 6);     // baguettes standing
      else if (k % 3 === 1) for (let q = 0; q < 6; q++) K.ball(G, t - 0.2 + (q % 3) * 0.2, 0.95 + (q > 2 ? 0.08 : 0), -0.52 - (q > 2 ? 0.17 : 0), 0.11, 0.075, lin(c), 6); // rolls
      else for (let q = 0; q < 2; q++) K.ball(G, t - 0.16 + q * 0.32, 0.95, -0.58, 0.155, 0.12, lin(c), 8);                                                            // round loaves
      K.box(G, t, 0.9, -0.42, 0.2, 0.11, 0.02, lin(0xfbf5e6), true);                                   // price card
      for (let q = 0; q < 2; q++) K.box(G, t - 0.17 + q * 0.34, 1.32, -0.85, 0.27, 0.2, 0.24, lin(BR[(k + q + 1) % 4]), true);   // tin loaves on the upper shelf
    }
  },
  gear(K, G, a, b) {
    const t = a + 1.05, f = 0.95;                                                                     // an open tent
    const A = K.P(t - f, 0.02, -0.3), B = K.P(t + f, 0.02, -0.3), T = K.P(t, 1.35, -0.4), A2 = K.P(t - f, 0.02, -1.3), B2 = K.P(t + f, 0.02, -1.3), T2 = K.P(t, 1.2, -1.3);
    const c = lin(0xe07a22);
    G.quadAuto(A2, A, T, T2, W4, mulc(c, 0.8)); G.quadAuto(B, B2, T2, T, W4, mulc(c, 0.95));
    G.tri(A, K.P(t - 0.35, 0.02, -0.3), T, [0, 0, 1], W4.slice(0, 3), mulc(c, 1.05)); G.tri(K.P(t + 0.35, 0.02, -0.3), B, T, [0, 0, 1], W4.slice(0, 3), mulc(c, 1.05));
    G.tri(K.P(t - 0.35, 0.02, -0.34), K.P(t + 0.35, 0.02, -0.34), T, [0, 0, 1], W4.slice(0, 3), lin(0x3a2a20));
    for (let u = t + f + 0.45, k = 0; u < b - 0.25; u += 0.72, k++) {                                  // packs on plinths
      const h = 0.45 + (k % 2) * 0.3; K.box(G, u, 0, -0.7, 0.6, h, 0.5, lin(0xb79d78), true);
      const pc = lin([0x2f6f8f, 0xb63a2a, 0x4f6b3c][k % 3]);
      K.box(G, u, h + 0.02, -0.7, 0.42, 0.62, 0.26, pc, true); K.ball(G, u, h + 0.5, -0.7, 0.22, 0.14, mulc(pc, 0.8), 7, 0.15); K.box(G, u, h + 0.08, -0.53, 0.3, 0.26, 0.1, mulc(pc, 1.25), true);
      K.lathe(G, u, h + 0.82, -0.7, [[0.08, 0], [0.09, 0.02]], lin(0xd8c25a), 6, 2.6);
    }
  },
  books(K, G, a, b, R) {
    const m = (a + b) / 2, w = b - a - 0.3, C = [0xb33d2c, 0x2f5678, 0xe9dcb8, 0x4a7350, 0xd09a34, 0x5f3d5c];
    K.box(G, m, 0.55, -0.8, w, 0.07, 0.75, lin(0x7a5433), true); for (const t of [a + 0.4, b - 0.4]) K.box(G, t, 0, -0.8, 0.1, 0.55, 0.6, lin(0x5e3f25), true);
    for (let t = a + 0.5, k = 0; t < b - 0.35; t += 0.52, k++) {
      const n = 2 + (k * 5 + 1) % 4; for (let q = 0; q < n; q++) K.box(G, t + ((q * 7) % 3 - 1) * 0.02, 0.62 + q * 0.07, -0.65, 0.4, 0.06, 0.3, lin(C[(k + q) % 6]), true);
      const c = lin(C[(k + 2) % 6]);                                                                   // a cover facing out behind each pile
      K.box(G, t, 0.62, -1.02, 0.36, 0.52, 0.05, c, true); K.box(G, t, 0.9, -0.99, 0.24, 0.13, 0.01, lin(0xf4eddc), true); K.box(G, t, 0.7, -0.99, 0.16, 0.03, 0.01, lin(0xf4eddc), true);
    }
  },
  tea(K, G, a, b) {
    const m = (a + b) / 2, w = b - a - 0.2;
    K.box(G, m, 0, -0.8, w, 0.85, 0.6, lin(0x9a7646), true); K.box(G, m, 0.85, -0.8, w + 0.06, 0.06, 0.7, lin(0xc49a62), true);
    for (let t = a + 0.4, k = 0; t < b - 0.3; t += 0.66, k++) {
      if (k % 3 === 1) {                                                                               // iron kettle
        K.ball(G, t, 0.91, -0.72, 0.22, 0.16, lin(0x35363a), 10); K.lathe(G, t, 1.2, -0.72, [[0.07, 0], [0.02, 0.07]], lin(0x55565a), 6); K.box(G, t + 0.26, 1.08, -0.72, 0.16, 0.05, 0.05, lin(0x35363a), true);
        for (const s of [-1, 1]) K.box(G, t + s * 0.15, 1.18, -0.72, 0.025, 0.24, 0.03, lin(0x35363a), true); K.box(G, t, 1.42, -0.72, 0.33, 0.025, 0.03, lin(0x35363a), true);
      } else {                                                                                         // big tea chest tins
        const c = lin(k % 2 ? 0x7d2b22 : 0x234a2e); K.lathe(G, t, 0.91, -0.75, [[0.2, 0], [0.2, 0.42], [0.16, 0.47], [0.16, 0.54], [0.01, 0.55]], c, 10); K.box(G, t, 1.0, -0.56, 0.2, 0.24, 0.03, lin(0xf0e7cd), true); K.box(G, t, 1.04, -0.54, 0.035, 0.16, 0.01, lin(0x222222), true);
      }
    }
    for (let t = a + 0.5, k = 0; t < b - 0.3; t += 0.8, k++) { K.box(G, t, 0.3, -0.42, 0.6, 0.12, 0.16, lin(0xc7a873), true); K.ball(G, t, 0.38, -0.42, 0.24, 0.07, lin(k % 2 ? 0x5f7c34 : 0x88a04a), 6, 0.08); } // loose leaf in boxes
  },
  linen(K, G, a, b) {
    for (const [t, c, k] of [[a + 0.7, 0x5f7f9b, 0], [a + 1.65, 0xf0e8d6, 1]]) {                       // two dressed forms
      if (t > b - 0.3) continue;
      K.lathe(G, t, 0, -0.7, [[0.2, 0], [0.2, 0.03], [0.02, 0.04], [0.02, 0.75]], lin(0x6b4a2e), 7);
      K.lathe(G, t, 0.62, -0.7, [[k ? 0.36 : 0.3, 0], [0.2, 0.48], [0.17, 0.62], [0.22, 0.85], [0.2, 1.0], [0.07, 1.08]], lin(c), 9, 1, 0.65);
      K.lathe(G, t, 1.7, -0.7, [[0.055, 0], [0.05, 0.1], [0.1, 0.2], [0.1, 0.32], [0.02, 0.4]], lin(0xd9c7a6), 7);
      if (k === 0) K.box(G, t, 1.2, -0.7, 0.36, 0.05, 0.26, lin(0x8a5a34), true);                      // belt
    }
    const t0 = a + 2.4; if (b - t0 > 0.8) {
      const m = (t0 + b) / 2, w = b - t0; K.box(G, m, 0.5, -0.75, w, 0.07, 0.7, lin(0xb8935f), true); for (const t of [t0 + 0.1, b - 0.1]) K.box(G, t, 0, -0.75, 0.08, 0.5, 0.6, lin(0x9a7748), true);
      const C = [0x8fa3b2, 0xe4d9c2, 0xc98d6e, 0xf6f2e8, 0x8a9474]; let k = 0;
      for (let t = t0 + 0.35; t < b - 0.25; t += 0.55, k++) for (let q = 0; q < 4; q++) K.box(G, t, 0.57 + q * 0.075, -0.7, 0.44, 0.065, 0.36, lin(C[(k + q) % 5]), true);
    }
  },
  gelato(K, G, a, b) {
    const m = (a + b) / 2 + 0.35, w = b - a - 1.0, C = [0xf3a5b6, 0xfaf3df, 0x9ccf92, 0x6b4128, 0xf6d35e, 0xc8a0d8, 0xf08a4a, 0xd9c09a];
    K.box(G, m, 0, -0.75, w, 0.8, 0.62, lin(0xf4f6f3), true); K.box(G, m, 0.22, -0.43, w, 0.12, 0.02, lin(0x5fb0ae), true);
    K.box(G, m, 0.8, -1.02, w, 0.36, 0.05, lin(0xdfe8e6), true);
    let k = 0; for (let t = m - w / 2 + 0.24; t < m + w / 2 - 0.15; t += 0.44, k++) { const c = lin(C[k % 8]); K.box(G, t, 0.8, -0.72, 0.4, 0.05, 0.5, lin(0xb8c0c0), true); K.ball(G, t, 0.8, -0.72, 0.19, 0.12, c, 8, 0.24); K.ball(G, t + 0.05, 0.93, -0.8, 0.1, 0.07, mulc(c, 1.06), 6); }
    const t = a + 0.45;                                                                                // the giant cone every gelateria has in the window
    K.lathe(G, t, 0.12, -0.62, [[0.03, 0], [0.27, 0.95], [0.3, 1.0]], lin(0xd1964a), 10); K.ball(G, t, 1.02, -0.62, 0.33, 0.24, lin(0xf3a5b6), 10); K.ball(G, t, 1.4, -0.62, 0.28, 0.21, lin(0xfaf3df), 10); K.ball(G, t, 1.78, -0.62, 0.07, 0.07, lin(0xc8262a), 6);
    K.lathe(G, t, 0, -0.62, [[0.24, 0], [0.24, 0.14], [0.05, 0.16]], lin(0xf4f6f3), 9);
  },
  bags(K, G, a, b) {
    const C = [0x8f4b22, 0x2c2826, 0xb98445, 0x6a2f27, 0x4c5b45];
    for (let t = a + 0.45, k = 0; t < b - 0.35; t += 0.86, k++) {
      const h = [0.35, 0.75, 0.5][k % 3], c = lin(C[k % 5]); K.box(G, t, 0, -0.7, 0.66, h, 0.5, lin(0xe2d3b4), true);
      if (k % 4 === 3) { K.box(G, t, h, -0.7, 0.58, 0.78, 0.24, c, true); for (const y of [0.12, 0.55]) K.box(G, t, h + y, -0.57, 0.6, 0.06, 0.02, lin(0xd9b679), true); K.box(G, t, h + 0.8, -0.7, 0.2, 0.05, 0.05, lin(0xd9b679), true, true); continue; }  // trunk
      K.lathe(G, t, h, -0.7, [[0.3, 0], [0.31, 0.06], [0.23, 0.4], [0.2, 0.42]], c, 4 + 4, 1, 0.42);
      for (const s of [-1, 1]) K.box(G, t + s * 0.13, h + 0.38, -0.64, 0.035, 0.24, 0.03, mulc(c, 0.8), true); K.box(G, t, h + 0.6, -0.64, 0.29, 0.035, 0.03, mulc(c, 0.8), true);
      K.box(G, t, h + 0.2, -0.555, 0.1, 0.07, 0.02, lin(0xe2bd5e), true);
    }
  },
  eyewear(K, G, a, b) {
    const m = (a + b) / 2, w = b - a - 0.3; K.box(G, m, 0.75, -0.75, w, 0.06, 0.6, lin(0xf2f4f3), true); for (const t of [a + 0.4, b - 0.4]) K.box(G, t, 0, -0.75, 0.4, 0.75, 0.45, lin(0xc9d0d0), true);
    const rim = (t, y, o, r, c) => { for (let q = 0; q < 10; q++) { const p = (k, rr) => K.P(t + Math.cos(k * TAU / 10) * rr, y + Math.sin(k * TAU / 10) * rr * 0.9, o); G.quadAuto(p(q, r), p(q + 1, r), p(q + 1, r * 0.72), p(q, r * 0.72), W4, c); } };
    for (let t = a + 1.15, k = 0; t < b - 0.55; t += 0.72, k++) {                                      // round frames on stands, twice life size so they read
      const c = lin([0x1d1d1d, 0x9a4a1c, 0x2f5678, 0x7a2430][k % 4]); K.box(G, t, 0.81, -0.68, 0.46, 0.1, 0.2, lin(0xc3cbcc), true);
      for (const s of [-1, 1]) { rim(t + s * 0.14, 1.06, -0.6, 0.125, c); K.box(G, t + s * 0.27, 1.08, -0.72, 0.02, 0.025, 0.24, c, true); } K.box(G, t, 1.08, -0.605, 0.06, 0.028, 0.02, c, true);
    }
    // the end wall carries the frame shelves on round the corner, with a tall mirror and a fitting counter in front of it
    const tu = K.tile; if (tu) { const [u0, v0, u1, v1] = tu, fu = (x) => u0 + (u1 - u0) * x / K.len; G.quadAuto(K.P(0.02, 0, -0.2), K.P(0.02, 0, DEEP), K.P(0.02, CEIL, DEEP), K.P(0.02, CEIL, -0.2), [[fu(0.39), v0], [fu(1.63), v0], [fu(1.63), v1], [fu(0.39), v1]], [0.82, 0.82, 0.82]); }
    K.box(G, a + 0.45, 0, -0.95, 0.62, 1.95, 0.06, lin(0x4a5a5e), true); K.box(G, a + 0.45, 0.08, -0.91, 0.5, 1.78, 0.02, lin(0xbfd8de), true); K.box(G, a + 0.36, 0.5, -0.895, 0.07, 1.2, 0.01, lin(0xeaf6f8), true);
    K.lathe(G, b - 0.35, 0.81, -0.95, [[0.1, 0], [0.02, 0.03], [0.02, 0.2]], lin(0x8a8f92), 7); K.lathe(G, b - 0.35, 1.0, -0.95, [[0.01, 0], [0.16, 0.06], [0.22, 0.22], [0.16, 0.38], [0.01, 0.44]], lin(0xbfd6dc), 10, 1, 0.12);
  },
  toys(K, G, a, b) {
    const br = lin(0xa9743f), cr = lin(0xecd6a8), t = a + 0.75;                                        // the big bear
    K.ball(G, t, 0.02, -0.75, 0.4, 0.42, br, 9); K.ball(G, t, 0.16, -0.46, 0.24, 0.27, cr, 7, 0.14); K.ball(G, t, 0.78, -0.72, 0.31, 0.28, br, 9); K.ball(G, t, 0.86, -0.46, 0.13, 0.1, cr, 7);
    for (const s of [-1, 1]) { K.ball(G, t + s * 0.25, 1.2, -0.75, 0.11, 0.11, br, 6); K.ball(G, t + s * 0.27, 0, -0.4, 0.15, 0.15, br, 6); K.ball(G, t + s * 0.4, 0.42, -0.62, 0.12, 0.2, br, 6); K.ball(G, t + s * 0.11, 1.07, -0.44, 0.03, 0.035, lin(0x1a1a1a), 5); }
    K.ball(G, t, 0.98, -0.34, 0.04, 0.03, lin(0x1a1a1a), 5);
    const C = [0xd8452f, 0xf0b52e, 0x3f82b8, 0x5a9a4c, 0xe88a3a], t1 = a + 1.75;
    for (let r = 0, k = 0; r < 4; r++) for (let q = 0; q < 4 - r; q++, k++) if (t1 + 1.2 < b) K.box(G, t1 + q * 0.32 + r * 0.16, r * 0.3, -0.7, 0.3, 0.3, 0.3, lin(C[(k * 2 + r) % 5]), true);   // block pyramid
    for (let u = a + 3.4, k = 0; u < b - 0.4; u += 0.72, k++) {                                        // wooden train on a bench
      K.box(G, u, 0.4, -0.75, 0.74, 0.06, 0.5, lin(0xd2a469), true); K.box(G, u, 0, -0.75, 0.08, 0.4, 0.4, lin(0xb98246), true);
      const c = lin(C[k % 5]); K.box(G, u, 0.55, -0.7, 0.56, 0.22, 0.26, c, true); for (const s of [-1, 1]) K.lathe(G, u + s * 0.17, 0.46, -0.55, [[0.01, 0], [0.09, 0.045], [0.09, 0.13], [0.01, 0.17]], lin(0xf3e3b8), 6, 1, 0.35);
      if (k === 0) { K.box(G, u + 0.12, 0.77, -0.7, 0.24, 0.22, 0.24, c, true); K.lathe(G, u - 0.16, 0.77, -0.7, [[0.05, 0], [0.07, 0.18]], lin(0x333333), 6); }
    }
  },
  lamps(K, G, a, b) {
    const W = [1.7, 1.12, 0.5], P = [1.7, 0.9, 0.3];                                                // over 1: paper and glass that glow
    for (let t = a + 0.4, k = 0; t < b - 0.2; t += 0.66, k++) {                                        // pendants at different heights
      const y = 1.75 + [0.35, 0, 0.55, 0.2][k % 4]; K.box(G, t, y + 0.3, -0.7 - (k % 2) * 0.35, 0.015, CEIL - y - 0.3, 0.015, lin(0x2a2018), true);
      if (k % 2) K.lathe(G, t, y - 0.05, -1.05, [[0.24, 0], [0.13, 0.26], [0.05, 0.34]], P, 9); else K.ball(G, t, y - 0.08, -0.7, 0.22, 0.2, W, 9);
    }
    for (let t = a + 0.5, k = 0; t < b - 0.3; t += 0.95, k++) {
      if (k % 2) { K.box(G, t, 0, -0.7, 0.36, 0.95, 0.36, W, true); for (const s of [-1, 0, 1]) K.box(G, t + s * 0.175, 0, -0.5, 0.025, 0.97, 0.02, lin(0x3a2a1c), true); for (const y of [0, 0.32, 0.64, 0.95]) K.box(G, t, y, -0.5, 0.38, 0.025, 0.02, lin(0x3a2a1c), true); }   // andon
      else { K.box(G, t, 0, -0.75, 0.5, 0.55, 0.45, lin(0x5a4230), true); K.lathe(G, t, 0.55, -0.7, [[0.12, 0], [0.03, 0.04], [0.03, 0.3]], lin(0x2a2018), 7); K.lathe(G, t, 0.78, -0.7, [[0.24, 0], [0.14, 0.3]], W, 9); }
    }
  },
};

// ---------------------------------------------------------------------------
export function buildCanyonShops(ctx, parks, F, shops, stand) {
  const M = ctx.materials;
  // names: the first four go to the shops nearest the stand (as in v25), the rest along the wall in order
  const ref = stand ? { x: stand.cx, z: stand.cz } : { x: 44, z: 252 };
  const live = shops.map((sh, k) => ({ sh, k, K: new Kit(F, sh) })).filter(o => !o.sh.dead);
  const d2 = (o) => { const f = F[(o.sh.i0 + o.sh.i1) >> 1]; return Math.hypot(f.x - ref.x, f.z - ref.z); };
  const near = live.slice().sort((a, b) => d2(a) - d2(b)).slice(0, 4);
  const order = near.concat(live.filter(o => !near.includes(o)));
  order.forEach((o, n) => { o.def = CANYON.shops[n % CANYON.shops.length]; o.sh.name = o.def; o.len = o.K.len; });

  const map = atlas(ctx, live);
  M.define('parks_shop_interior', () => new THREE.MeshBasicMaterial({ map, vertexColors: true, color: new THREE.Color(1.15, 1.1, 1.05) }));
  // clearer than the terrace railing glass: what is behind it is the point
  M.define('parks_shop_glass', () => { const m = M.get('parks_glass').clone(); m.opacity = 0.1; return m; });
  M.define('parks_shopframe', () => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0, vertexColors: true }));
  const glass = new MeshAcc(), S = new MeshAcc(), G = new MeshAcc();
  const todo = [];

  live.forEach((o, i) => {
    const { K, def, len } = o, L = LOOK[def.trade], R = rng(700 + o.k * 17);
    const bg = lin(def.bg), frame = lin(L.frame), riser = lin(L.riser), pier = mulc(lin(L.riser), 0.9), stone = lin(0xcfc6b4);
    // --- inside: back wall, side walls, floor, ceiling with a light line ---
    const u0 = (i % TILE.cols) / TILE.cols, v1 = 1 - Math.floor(i / TILE.cols) / TILE.rows, e = 1.5 / ATLAS.W, eV = 1.5 / ATLAS.H;
    const v0 = v1 - 1 / TILE.rows, top = i === 0 ? v1 - 9 / ATLAS.H : v1 - eV;     // (tile 0: below the white texel)
    K.tile = [u0 + e, v0 + eV, u0 + 1 / TILE.cols - e, top];
    K.face(G, 0, len, 0, CEIL, DEEP, [1, 1, 1], K.tile);
    const wall = lin(L.wall);
    G.quadAuto(K.P(0, 0, FASCIA), K.P(0, 0, DEEP), K.P(0, CEIL, DEEP), K.P(0, CEIL, FASCIA), W4, mulc(wall, 0.62));
    G.quadAuto(K.P(len, 0, DEEP), K.P(len, 0, FASCIA), K.P(len, CEIL, FASCIA), K.P(len, CEIL, DEEP), W4, mulc(wall, 0.72));
    K.flat(G, 0, len, DEEP, FASCIA, 0.012, true, mulc(lin(L.floor), 0.8));
    K.flat(G, 0, len, DEEP, FASCIA, CEIL, false, mulc(wall, 0.5));
    K.flat(G, 0.3, len - 0.3, -0.62, -0.5, CEIL - 0.02, false, [2.2, 2.0, 1.7]);
    // --- door at one end, window over a stall riser on the rest ---
    const dl = L.door === 'l' ? 0.15 : len - 0.15 - DOOR_W, dr = dl + DOOR_W, dm = (dl + dr) / 2;
    const wa = L.door === 'l' ? dr : 0, wb = L.door === 'l' ? len : dl;
    GOODS[def.trade](K, G, wa + 0.2, wb - 0.2, R);
    const strip = (t, y, w, h, d = 0.09, oo = -0.15, c = frame) => K.box(S, t, y, oo, w, h, d, c);
    const long = (a, b, y, h, d, oo, c, under) => K.bar(S, a, b, y, h, d, oo, c, under);
    long(wa, wb, 0, RISER, 0.16, -0.14, riser); long(wa, wb, RISER, 0.05, 0.24, -0.12, mulc(riser, 1.35));
    long(0, len, HEAD - 0.1, 0.12, 0.12, -0.15, frame, true);
    const nw = Math.max(2, Math.round((wb - wa) / 1.5));
    for (let q = 0; q <= nw; q++) strip(wa + (wb - wa) * q / nw, RISER, 0.07, HEAD - RISER);
    K.face(glass, wa, wb, RISER, HEAD, -0.18);
    // door: two sliding leaves in a heavier frame, kick plates, long steel pulls, a fixed light above
    strip(dl, 0, 0.13, HEAD, 0.16); strip(dr, 0, 0.13, HEAD, 0.16); long(dl, dr, DOOR_H, 0.12, 0.16, -0.15, frame, true);
    K.face(glass, dl, dr, 0.02, HEAD, -0.18);
    for (const s of [-1, 1]) {
      const c = dm + s * DOOR_W * 0.25, hw = DOOR_W * 0.25 - 0.05;
      for (const q of [-1, 1]) strip(c + q * (hw - 0.03), 0.03, 0.07, DOOR_H - 0.03, 0.05, -0.12);
      strip(c, 0.03, hw * 2, 0.26, 0.05, -0.12); strip(c, DOOR_H - 0.1, hw * 2, 0.1, 0.05, -0.12);
      strip(dm + s * 0.13, 0.85, 0.035, 0.75, 0.05, -0.05, lin(0xd4d8da));
    }
    // threshold stone along the front, mat at the door
    K.flat(S, 0, len, FASCIA - 0.1, 0.28, 0.018, true, stone);
    K.flat(S, dl + 0.15, dr - 0.15, 0.34, 1.05, 0.02, true, lin(0x3a3a38));
    // --- fascia in the shop's colour, with a cornice and a shadow line; piers in the riser's colour ---
    K.face(S, 0, len, HEAD, 4.22, FASCIA, bg); long(0, len, 4.02, 0.07, 0.1, FASCIA + 0.05, mulc(bg, 1.5)); long(0, len, HEAD + 0.02, 0.05, 0.08, FASCIA + 0.04, mulc(bg, 1.5), true);
    for (const q of [o.sh.i0 - 1, o.sh.i1]) {      // the wall opening is one sample wider than the glazing at both ends
      const a = F[q], b = F[q + 1], V = (f, oo, y) => [f.x + f.nx * oo, Y0 + y, f.z + f.nz * oo];
      S.quadAuto(V(b, FASCIA, 0), V(a, FASCIA, 0), V(a, FASCIA, 4.22), V(b, FASCIA, 4.22), null, pier);
      S.quadAuto(V(b, FASCIA + 0.02, 0), V(a, FASCIA + 0.02, 0), V(a, FASCIA + 0.02, 0.3), V(b, FASCIA + 0.02, 0.3), null, mulc(pier, 0.6));
      S.quadAuto(V(a, FASCIA, 0.018), V(b, FASCIA, 0.018), V(b, 0.28, 0.018), V(a, 0.28, 0.018), null, stone);
    }
    // --- what stands off the wall ---
    if (L.awn) {
      const n = Math.max(6, Math.round(len / 0.55)), yT = HEAD - 0.02, yB = 2.72, oB = 0.95;
      for (let q = 0; q < n; q++) {
        const a = len * q / n, b = len * (q + 1) / n, c = lin(L.awn[q % 2]);
        S.quadAuto(K.P(a, yB, oB), K.P(b, yB, oB), K.P(b, yT, -0.05), K.P(a, yT, -0.05), null, c);
        S.quadAuto(K.P(b, yB, oB), K.P(a, yB, oB), K.P(a, yT - 0.01, -0.05), K.P(b, yT - 0.01, -0.05), null, mulc(c, 0.55));
        S.quadAuto(K.P(a, yB - 0.2, oB), K.P(b, yB - 0.2, oB), K.P(b, yB, oB), K.P(a, yB, oB), null, mulc(c, 0.92));
        S.quadAuto(K.P(b, yB - 0.2, oB - 0.005), K.P(a, yB - 0.2, oB - 0.005), K.P(a, yB, oB - 0.005), K.P(b, yB, oB - 0.005), null, mulc(c, 0.55));
      }
    }
    if (def.trade === 'florist') for (let t = wa + 0.6, k = 0; t < wb - 0.4; t += 0.75, k++) {      // buckets on the pavement
      K.lathe(S, t, 0.02, 0.45, [[0.14, 0], [0.19, 0.38]], lin(0x98a3a6), 7); K.ball(S, t, 0.34, 0.45, 0.25, 0.14, lin(0x3f6b38), 6);
      for (let q = 0; q < 5; q++) K.ball(S, t + Math.cos(q * 1.26 + k) * 0.15, 0.52 + (q % 2) * 0.12, 0.45 + Math.sin(q * 1.26 + k) * 0.14, 0.095, 0.09, lin([0xf4c23c, 0xe85a78, 0xf7f1e6, 0xe2502c][k % 4]), 5);
      const p = K.P(t, 0, 0.45); ctx.world.addCylinder('2F', p[0], p[2], 0.2);
    }
    const bt = L.door === 'l' ? Math.min(dr + 1.1, len - 0.8) : Math.max(dl - 1.1, 0.8);            // menu board on the window side of the door
    if (L.board) { const f = K.at(bt); ctx.world.addBox('2F', f.x + f.n[0] * 0.75, f.z + f.n[1] * 0.75, 0.3, 0.25, Math.atan2(f.r[1], f.r[0])); }
    const sideT = L.door === 'l' ? len - 0.35 : 0.35;                                                 // hanging sign at the end away from the door
    K.box(S, sideT, 2.98 - 0.02, 0.24, 0.04, 0.04, 0.72, lin(0x24262a));
    todo.push({ o, L, bt, sideT });
    const mid = K.at(len / 2);
    if (ctx.lighting) ctx.lighting.addLight({ level: '2F', x: mid.x - mid.n[0] * 0.3, y: 9, z: mid.z - mid.n[1] * 0.3, color: 0xffd9a8, intensity: 1.2, range: 8, kind: 'spot' });
  });
  const parts = [glass.mesh(M.get('parks_shop_glass'), { cast: false, receive: false, name: 'parks:shopglass' }),
    S.mesh(M.get('parks_shopframe'), { cast: false, name: 'parks:shopframe' }),
    G.mesh(M.get('parks_shop_interior'), { cast: false, receive: false, name: 'parks:shopint' })];
  parks.root.add(...parts);

  // ---- lettering: once the web fonts are in, on the shared 'print' atlas (no new page) ----
  let done = false;
  const eye = new THREE.Vector3(), signs = [];
  return function update() {
    // the shops cannot be seen from Sennichimae-dori (450 m north, city blocks between): not drawn there
    const vis = ctx.camera.getWorldPosition(eye).z > 60;
    if (parts[0].visible !== vis) for (const p of parts) p.visible = vis;
    if (vis) for (const m of signs) m.color.setScalar(signGain(ctx) * 1.5);
    if (done) return;
    const env = ctx._envDressing || envFor(ctx);
    if (!env.fontsReady) return;
    done = true;
    const accs = new Map();
    // the boards are lit signs: self-lit from the same print page (as lit paper they went grey in the canyon's shade)
    const litMat = (reg) => { const src = reg.atlas.mat(reg), n = 'parks_shopsign_' + src.name; if (!M.factories.has(n)) M.define(n, () => new THREE.MeshBasicMaterial({ map: src.map })); const lit = M.get(n); if (!signs.includes(lit)) signs.push(lit); return lit; };
    const accOf = (reg) => { const m = litMat(reg); if (!accs.has(m)) accs.set(m, new MeshAcc()); return accs.get(m); };
    const uvr = (r) => [r.u0, r.v0, r.u1, r.v1], uv4 = (r) => [[r.u0, r.v0], [r.u1, r.v0], [r.u1, r.v1], [r.u0, r.v1]];
    for (const { o: { K, def, len }, L, bt, sideT } of todo) {
      // name board: capitals over a Japanese line big enough to read from across the canyon, inside a painted border
      const reg = env.R.custom('cynname|' + def.trade, 600, 108, (g, w, h) => {
        const T = (t, y, px, wt) => { const f = (q) => `${wt} ${q}px "Noto Sans JP","Hiragino Kaku Gothic ProN","Hiragino Sans",sans-serif`; g.font = f(px); const q = g.measureText(t).width; if (q > w - 48) g.font = f(px * (w - 48) / q); g.fillText(t, w / 2, y); };
        g.fillStyle = def.bg; g.fillRect(0, 0, w, h); g.strokeStyle = def.fg; g.globalAlpha = 0.55; g.lineWidth = 3; g.strokeRect(5, 5, w - 10, h - 10); g.globalAlpha = 1;
        g.fillStyle = def.fg; g.textAlign = 'center'; g.textBaseline = 'middle'; T(def.en.toUpperCase(), 40, 48, 800); T(def.ja, 81, 29, 700);
      }), pw = Math.min(len * 0.9, 0.78 * reg.w / reg.h), ph = pw * reg.h / reg.w;
      const yc = (HEAD + 0.07 + 4.02) / 2;   // the board has a frame (built with the front), so its edge is meant to be seen
      K.face(accOf(reg), (len - pw) / 2, (len + pw) / 2, yc - ph / 2, yc + ph / 2, FASCIA + 0.012, [1, 1, 1], uvr(reg));
      // hanging sign, both faces
      const ic = env.R.custom('cyn|' + def.trade, 112, 112, (g, w, h) => {
        g.fillStyle = def.bg; g.fillRect(0, 0, w, h); g.strokeStyle = def.fg; g.lineWidth = 5; g.strokeRect(7, 7, w - 14, h - 14);
        g.fillStyle = def.fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 ${def.mark.length > 1 ? 44 : 72}px "Noto Sans JP","Hiragino Kaku Gothic ProN",sans-serif`; g.fillText(def.mark, w / 2, h / 2 + 3);
      });
      const f = K.at(sideT), A = accOf(ic), y0 = Y0 + 2.36, y1 = y0 + 0.58;
      for (const s of [-1, 1]) {
        const p = (oo, y) => [f.x + f.n[0] * oo + f.r[0] * 0.02 * s, y, f.z + f.n[1] * oo + f.r[1] * 0.02 * s];
        const near = s > 0 ? 0.62 : 0.04, far = s > 0 ? 0.04 : 0.62;
        A.quadAuto(p(near, y0), p(far, y0), p(far, y1), p(near, y1), uv4(ic));
      }
      if (L.noren) {
        const nr = env.R.noren(...L.noren), dl = L.door === 'l' ? 0.15 : len - 0.15 - DOOR_W;
        K.face(accOf(nr), dl + 0.08, dl + DOOR_W - 0.08, DOOR_H - 0.72, DOOR_H, -0.03, [1, 1, 1], uvr(nr));
      }
      if (L.board && def.items) {
        const br = env.R.custom('cynboard|' + def.trade, 176, 264, (g, w, h) => {
          g.fillStyle = '#23282a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#a87c4c'; g.lineWidth = 10; g.strokeRect(5, 5, w - 10, h - 10);
          const FF = '"Noto Sans JP","Hiragino Kaku Gothic ProN",sans-serif', T = (s, x, y, px, c, al, mw) => { g.font = `700 ${px}px ${FF}`; const q = g.measureText(s).width; if (q > mw) g.font = `700 ${Math.floor(px * mw / q)}px ${FF}`; g.textAlign = al; g.fillStyle = c; g.fillText(s, x, y); };
          g.textBaseline = 'middle'; T(def.ja, w / 2, 38, 26, '#f6e7c4', 'center', w - 36);
          def.items.forEach(([ja, en, yen], k) => { const y = 92 + k * 56; T(ja, 20, y, 25, '#ffffff', 'left', w * 0.56); T('¥' + yen, w - 18, y, 22, '#ffd98a', 'right', 60); T(en, 20, y + 21, 13, '#c9d2cf', 'left', w * 0.7); });
        });
        const q = K.at(bt), B = accOf(br), W = 0.31;
        const p = (a, oo, y) => [q.x + q.r[0] * a + q.n[0] * oo, Y0 + y, q.z + q.r[1] * a + q.n[1] * oo];
        const uB = uv4(br);
        B.quadAuto(p(-W, 0.95, 0.03), p(W, 0.95, 0.03), p(W, 0.77, 0.95), p(-W, 0.77, 0.95), uB);
        B.quadAuto(p(W, 0.57, 0.03), p(-W, 0.57, 0.03), p(-W, 0.75, 0.95), p(W, 0.75, 0.95), uB);
      }
    }
    for (const [mat, acc] of accs) if (!acc.empty) { const m = acc.mesh(mat, { cast: false, name: 'parks:shopnames' }); parks.root.add(m); parts.push(m); (parks.shopNames || (parks.shopNames = [])).push(m); }
  };
}
