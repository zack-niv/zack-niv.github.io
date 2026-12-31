// =============================================================================
// ?look=props: Namba CITY 1F and B1 get a character of their own (2F keeps the plain mall style they all shared).
//
//   1F  bright and dressy: pale polished stone with brass lines, a luminous slot between white fins along the corridor, a court under
//       white beams and stretched light ceilings
//   B1  warm and everyday: honey stone, oak slats overhead, brick and tile; the dining street under dark timber
//
// Only what the architecture draws is here (floor lines, ceilings, columns); walls, windows and seats: world/env/cityhalls.js.
// Everything hangs on the layout's space ids, so nothing changes elsewhere, and with the look off this file is asleep.
// =============================================================================
import { look } from '../../core/params.js?v=115e509';
import { CELL } from '../world.js?v=115e509';

const ON = look('props');
const L1 = { joint: 'inlay_brass_plain', floor: 'floor_marble_pale', mood: 'dressy', flags: false, border: ['inlay_stone_light', 0.4], skirt: ['steel', 0.1], light: 'light_panel' };
// B1: glazed brick, oak and honey-coloured tiles
const LB = { riser: 'ceil_beam', joint: 'inlay_brick', floor: 'floor_tile_honey', mood: 'mall', border: ['inlay_brick', 0.35], skirt: ['steel_dark', 0.1], light: 'light_warm' };
const OVER = !ON ? {} : {
  city_b1_north: { ...LB, ceilSys: 'cityCoffer', col: 'cityB1', own: true, fascia: 'wall_panel_white', border: null, flags: false },
  city_b1_court: { ...LB, ceilSys: 'cityCoffer', col: 'cityB1', own: true, fascia: 'wall_panel_white', border: null, flags: false },
  city_b1_main: { ...LB, ceilSys: 'cityOak', flags: false, lanes: [[-2.99, -2.87, 'inlay_brick'], [2.87, 2.99, 'inlay_brick']] },
  city_b1_x1: { ...LB, ceilSys: 'cityPass', own: true, border: null, lanes: [], flags: false }, city_b1_x2: { ...LB, ceilSys: 'cityPass', own: true, border: null, lanes: [], flags: false },
  city_b1_dining: { floor: 'floor_sett', ceil: 'ceiling_dusk', mood: 'dining', lamp: 0xffe3c8, ceilSys: 'cityTimber', own: true, border: null, lanes: [], flags: false, fascia: 'timber_dark', skirt: ['steel_dark', 0.1] },
  nankai_1f_south: { troffer: 'light_troffer_warm' },      // the hall seen through the north end of the 1F corridor: no blue hole at the end of a warm street
  city_1f_main: { ...L1, endZ: 180, ceilSys: 'cityFins', lanes: [[-3.03, -2.97, 'inlay_brass_plain'], [2.97, 3.03, 'inlay_brass_plain']] },
  city_1f_court: { ...L1, ceilSys: 'cityBeams', col: 'city1', own: true, fascia: 'wall_panel_white', border: null },
  city_1f_x1: { ...L1, ceilSys: 'cityPass', own: true, border: null, lanes: [] }, city_1f_x2: { ...L1, ceilSys: 'cityPass', own: true, border: null, lanes: [] },
};
const made = new Map();
// the space's own style, or null (arch/styles.js styleOf)
export function cityStyle(sp, STYLE) {
  if (!ON || !sp || !OVER[sp.id]) return null;
  let s = made.get(sp.id); if (!s) made.set(sp.id, s = Object.assign({}, STYLE[sp.style], OVER[sp.id])); return s;
}

// a line on the floor, only where there is floor: along z (at x) or along x (at z)
function floorLine(K, lv, si, axis, c, w, a, b, mat, dy = 0.003) {
  const y = K.y(lv) + dy; for (const [p, q] of K.runs(lv, axis, c, a, b, (i) => i.t === CELL.WALK && i.si === si)) for (let s = p; s < q; s += 12) { const e = Math.min(q, s + 12); axis === 'z' ? K.B(lv, c, (s + e) / 2).rectH(mat, c - w / 2, s, c + w / 2, e, y, true) : K.B(lv, (s + e) / 2, c).rectH(mat, s, c - w / 2, e, c + w / 2, y, true); }
}
const UV01 = [[0, 0], [1, 0], [1, 1], [0, 1]];

// the bays of the B1 court / plaza that can carry a coffer: [centre x, z, half width, half depth], none over a hole in the floor above
function coffers({ bx0, bz0, has }) {
  const Z = bz0 < 0 ? [[-59, 2], [-51, 3], [-43, 2]] : [[59, 3], [68, 3], [77, 3]], out = [];
  for (const cx of [-22, -13, -4, 5, 14, 23]) for (const [cz, hz] of Z) { let ok = cx - 4 > bx0; for (const dx of [-3.5, 0, 3.5]) for (const dz of [-hz - 0.5, 0, hz + 0.5]) ok = ok && has(cx + dx, cz + dz); if (ok) out.push([cx, cz, 3, hz]); }
  return out;
}

// ceiling programs (arch/ceilings.js): raise(x, z) = height above the base plane, step = cove light on its sides, draw = the fittings
export const CITY_CEIL = {
  // 1F corridor: a slot 4 m wide, its top one long stretched light, white fins across it every 1.5 m
  cityFins: {
    raise: (o) => (x) => Math.abs(x - o.midL) < 2 ? 0.62 : 0, cove: null,
    draw({ K, lv, H, midL, along, at, line, downlight, has, raise }) {
      const rise = raise(midL, 0.5); if (rise > 0.2) line(midL, 2.9, 'light_sky', H + rise, 'strip', 1.5);
      for (const z of along(1.5, 0.75)) { if (!has(midL - 1, z) || !has(midL + 1, z)) continue; K.B(lv, midL, z).box('ceil_rib', midL, H + rise / 2 - 0.02, z, 4, rise - 0.04, 0.07, 0, { faces: 'nsb' }); }
      for (const s of [-1, 1]) { line(midL + s * 4.45, 0.09, 'light_line_warm', H, 'strip', 0.5); for (const a of along(3, 1.5)) { const [x, z] = at(a, midL + s * 3.2); downlight(x, z, H, 'light_down_warm', 0.085, Math.round(a / 3) % 2 === 0, 0.6); } }
    },
  },
  // 1F court: white beams from column to column, a stretched light ceiling in every bay
  cityBeams: {
    raise: () => () => 0, cove: null,
    draw({ K, lv, si, H, bx0, bz0, bx1, bz1, has, downlight, col }) {
      const X = [-27, -18, -9, 0, 9, 18, 27].map(x => x + 0.5), Z = [54.5, 63.5, 72.5, 81.5], bw = 0.62, bd = 0.62, m = 'ceil_beam';
      const bar = (x0, z0, x1, z1, f) => { const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; K.B(lv, cx, cz).box(m, cx, H - bd / 2, cz, x1 - x0, bd, z1 - z0, 0, { faces: f }); };
      const xs = [bx0, ...X, bx1], zs = [bz0, ...Z, bz1];
      X.forEach((x) => { for (let j = 0; j < zs.length - 1; j++) bar(x - bw / 2, zs[j] - (j ? bw / 2 : 0), x + bw / 2, zs[j + 1] - bw / 2 + (j === zs.length - 2 ? bw / 2 : 0), 'ewb'); });
      Z.forEach((z) => { for (let i = 0; i < xs.length - 1; i++) bar(xs[i] + (i ? bw / 2 : 0), z - bw / 2, xs[i + 1] - (i < xs.length - 2 ? bw / 2 : 0), z + bw / 2, 'nsb'); });
      for (let i = 0; i < X.length - 1; i++) for (let j = 0; j < Z.length - 1; j++) {
        const cx = (X[i] + X[i + 1]) / 2, cz = (Z[j] + Z[j + 1]) / 2, q = 2.9, b = K.B(lv, cx, cz), yy = H - 0.16;
        for (const [ax, az, sx, sz] of [[0, -q, 2 * q + 0.16, 0.16], [0, q, 2 * q + 0.16, 0.16], [-q, 0, 0.16, 2 * q - 0.16], [q, 0, 0.16, 2 * q - 0.16]]) b.box('steel_painted_white', cx + ax, H - 0.1, cz + az, sx, 0.2, sz, 0, { faces: 'nsewb' });
        b.rectH('light_sky', cx - q + 0.08, cz - q + 0.08, cx + q - 0.08, cz + q - 0.08, yy, false, { uv: UV01 });
        for (const [dx, dz] of [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]]) K.light({ level: lv, x: cx + dx, y: yy - 0.08, z: cz + dz, color: col, intensity: 2.3, range: 11, kind: 'panel' });
      }
      // lamps in the outer strip, close enough to the walls to draw soft arches of light on them
      for (let x = bx0 + 1.5; x < bx1; x += 1.8) for (const z of [bz0 + 0.95, bz1 - 0.95]) if (Math.abs(x) > 5.5) downlight(x, z, H, 'light_down_warm', 0.1, true, 1.1);
      for (let z = bz0 + 2.1; z < bz1 - 1; z += 1.8) for (const x of [bx0 + 0.95, bx1 - 0.95]) downlight(x, z, H, 'light_down_warm', 0.1, true, 1.1);
      // floor: a wide net of dark terrazzo between the columns, a brass hairline on both sides of it
      for (const x of X) { floorLine(K, lv, si, 'z', x, 0.36, bz0, bz1, 'inlay_terrazzo_dark'); for (const s of [-0.2, 0.2]) floorLine(K, lv, si, 'z', x + s, 0.05, bz0, bz1, 'inlay_brass_plain', 0.004); }
      for (const z of Z) { floorLine(K, lv, si, 'x', z, 0.36, bx0, bx1, 'inlay_terrazzo_dark', 0.0032); for (const s of [-0.2, 0.2]) floorLine(K, lv, si, 'x', z + s, 0.05, bx0, bx1, 'inlay_brass_plain', 0.0042); }
    },
  },
  // B1 corridor: a raft of oak ribs floating in a shallow slot, light spilling out on both sides of it
  cityOak: {
    raise: (o) => (x) => Math.abs(x - o.midL) < 2 ? 0.35 : 0, cove: null,
    draw({ K, lv, H, midL, along, at, line, downlight, has, raise }) {
      const rise = raise(midL, 0.5); for (const s of [-1, 1]) { line(midL + s * 1.8, 0.14, 'light_line_warm', H + rise, 'strip', 0.9); line(midL + s * 4.45, 0.09, 'light_line_warm', H, 'strip', 0.45); }
      for (const z of along(3, 1.5)) if ([-1.5, 1.5].every(d => has(midL - 1, z + d * 0.9) && has(midL + 1, z + d * 0.9))) { const b = K.B(lv, midL, z), y = H + 0.1; b.box('ceiling_slats', midL, y + 0.03, z, 3.1, 0.06, 2.88, 0, { faces: 'nsewb' }); b.rectH('timber_dark', midL - 1.6, z - 1.5, midL + 1.6, z + 1.5, y + 0.075, false); }
      for (const a of along(3, 1.5)) for (const s of [-1, 1]) { const [x, z] = at(a, midL + s * 3.2); downlight(x, z, H, 'light_down_warm', 0.085, Math.round(a / 3) % 2 === 0, 0.7); }
      // the corners at the mouth of the dining street: a slit between the last shop and the end wall
      for (const s of [-1, 1]) K.B(lv, s * 4.9, 149).box('wall_panel_white', s * 5.045, (K.y(lv) + H) / 2, 149.89, 0.1, H - K.y(lv), 0.42, 0, { faces: 'nsew' });
    },
  },
  // B1 court and plaza: a coffer lined with oak in every bay between the columns, a drum lamp in the middle of it
  cityCoffer: {
    raise: (o) => { const B = coffers(o); return (x, z) => B.some(([cx, cz, hx, hz]) => Math.abs(x - cx) < hx && Math.abs(z - cz) < hz) ? 0.5 : 0; }, cove: null,
    draw({ K, lv, si, H, bx0, bz0, bx1, bz1, has, raise, downlight, col }) {
      for (const [cx, cz, hx, hz] of coffers({ bx0, bz0, bx1, bz1, has })) {
        const rise = raise(cx, cz); if (rise < 0.2) continue; const b = K.B(lv, cx, cz), y = H + rise - 0.03, e = 0.3;
        b.rectH('ceiling_slats', cx - hx + e, cz - hz + e, cx + hx - e, cz + hz - e, y, false);
        for (const [x0, z0, x1, z1, ax] of [[cx - hx + 0.1, cz - hz + 0.1, cx + hx - 0.1, cz - hz + 0.2, 'x'], [cx - hx + 0.1, cz + hz - 0.2, cx + hx - 0.1, cz + hz - 0.1, 'x'], [cx - hx + 0.1, cz - hz + 0.2, cx - hx + 0.2, cz + hz - 0.2, 'z'], [cx + hx - 0.2, cz - hz + 0.2, cx + hx - 0.1, cz + hz - 0.2, 'z']]) {
          b.rectH('light_line_warm', x0, z0, x1, z1, y, false, { uv: UV01 }); K.light({ level: lv, x: (x0 + x1) / 2, y: y - 0.05, z: (z0 + z1) / 2, color: col, intensity: 0.5, range: 8, kind: 'strip', len: 5, ax });
        }
        const r = Math.min(1, hz * 0.4), y0 = H - 0.12; b.cylinder('steel_painted_white', cx, cz, r, y0, y0 + 0.3, 28, {}); b.rectH('light_drum', cx - r * 1.62, cz - r * 1.62, cx + r * 1.62, cz + r * 1.62, y0 + 0.01, false, { uv: UV01 }); b.box('steel_painted_white', cx, (y0 + 0.3 + y) / 2, cz, 0.03, y - y0 - 0.3, 0.03, 0, { faces: 'nsew' });
        K.light({ level: lv, x: cx, y: y0 - 0.05, z: cz, color: col, intensity: 1.5, range: 10, kind: 'panel' });
      }
      for (let x = bx0 + 1.5; x < bx1; x += 1.8) for (const z of [bz0 + 0.9, bz1 - 0.9]) if (Math.abs(x) > 5.5 || z < -55) downlight(x, z, H, 'light_down_warm', 0.09, true, 0.9);
      for (let z = bz0 + 2.1; z < bz1 - 1; z += 1.8) for (const x of [bx0 + 0.9, bx1 - 0.9]) downlight(x, z, H, 'light_down_warm', 0.09, true, 0.9);
      for (const x of [-26.5, -17.5, -8.5, 0.5, 9.5, 18.5, 27.5]) { floorLine(K, lv, si, 'z', x, 0.3, bz0, bz1, 'inlay_brick'); for (let z = bz0 + 2.5; z < bz1 - 1; z += 3) downlight(x, z, H, 'light_down_warm', 0.085, true, 0.6); }
      for (const z of bz0 < 0 ? [-55.5, -46.5] : [54.5, 63.5, 72.5, 81.5]) floorLine(K, lv, si, 'x', z, 0.3, bx0, bx1, 'inlay_brick', 0.0032);
    },
  },
  // the dining street: dark timber beams, a slatted eave over the fronts, a row of paper lanterns on each side
  cityTimber: {
    raise: () => () => 0, cove: null,
    draw({ K, lv, H, bz0, bz1, midL, along, line, downlight, col }) {
      for (const s of [-1, 1]) line(midL + s * 2.1, 0.07, 'light_line_warm', H, 'strip', 0.7);
      const m = 'timber_dark'; for (const z of along(3, 0)) { if (z < bz0 + 0.3 || z > bz1 - 0.3) continue; K.B(lv, midL, z).box(m, midL, H - 0.17, z, 16, 0.34, 0.26, 0, { faces: 'nsb' }); }
      for (const s of [-1, 1]) for (const z of along(3, 1.5)) {
        const b = K.B(lv, s * 5, z); b.box(m, midL + s * 5.1, H - 0.42, z, 0.16, 0.16, 3, 0, { faces: 'ewb' }); b.box('ceiling_slats', midL + s * 6.62, H - 0.06, z, 2.76, 0.05, 2.7, 0, { faces: 'nsewb' });
        const x = midL + s * 4.72, y1 = H - 0.56, y0 = y1 - 0.5; b.cylinder('light_lantern', x, z, 0.2, y0, y1, 12, {}); for (const y of [y0 - 0.035, y1]) b.cylinder('steel_painted_dark', x, z, 0.13, y, y + 0.035, 12, { caps: 1 }); b.box('steel_painted_dark', x, y1 + 0.15, z, 0.012, 0.24, 0.012, 0, { faces: 'nsew' });
        K.light({ level: lv, x, y: y0 - 0.06, z, color: col, intensity: 1.2, range: 6, kind: 'lamp' });
        downlight(midL + s * 7.1, z, H - 0.086, 'light_down_warm', 0.075, true, 1.4); downlight(midL + s * 6.1, z, H - 0.086, 'light_down_warm', 0.075, true, 0.9);
      }
      for (const z of along(3, 1.5)) downlight(midL, z, H, 'light_down_warm', 0.1, true, 1.4);
    },
  },
  // side passages: a line of light along both walls and a row of lamps
  cityPass: {
    raise: () => () => 0, cove: null,
    draw({ wide, midL, H, along, at, line, downlight }) {
      for (const s of [-1, 1]) line(midL + s * (wide / 2 - 0.14), 0.1, 'light_line_warm', H, 'strip', 0.9);
      for (const a of along(2.4, 1.2)) { const [x, z] = at(a, midL); downlight(x, z, H, 'light_down_warm', 0.1, true, 0.9); }
    },
  },
};
