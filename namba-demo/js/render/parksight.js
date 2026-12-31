// =============================================================================
// ?look=sight: what can be seen from inside the halls of Namba Parks 2F-5F.
//
// visibility.js treats Parks as open air and draws every storey and the whole canyon at all times. Inside the halls there are only two ways to look
// out: up and down through the escalator wells, and east through the two short passages to the bridges. Both are checked here as straight lines
// of sight, always on the generous side, so nothing that could be seen is ever left out.
// =============================================================================
import * as THREE from 'three';
import { look } from '../core/params.js?v=4060743';
import { LAYOUT, LEVELS, LEVEL_ORDER } from '../world/layout.js?v=4060743';

export const SIGHT = look('sight');
const FLOORS = /^[2-5]F$/, HALL = [-20, 214, 4.2, 300], PASSAGES = [[236, 242], [276, 282]], SLAB = 1.8, M = 0.8;      // hall and west shops; slab: ceiling to next floor; margin, m
const WELLS = {};      // upper storey -> its opening
for (const r of LAYOUT.ramps) if (r.zone === 'parks' && r.kind === 'escalator') { const w = WELLS[r.upper] || (WELLS[r.upper] = [1e9, 1e9, -1e9, -1e9]); for (let i = 0; i < 4; i++) w[i] = i < 2 ? Math.min(w[i], r.rect[i] - M) : Math.max(w[i], r.rect[i] + M); }

const _b = new THREE.Box3();
const inView = (f, x0, y0, z0, x1, y1, z1) => { _b.min.set(x0, y0, z0); _b.max.set(x1, y1, z1); return f.intersectsBox(_b); };
// does a line of sight run out through a passage that is in the picture?
function out(x, z, y, fr) {
  const n = Math.max(0.05, 4 - x), f = n + 10;
  for (const [a, b] of PASSAGES) if (inView(fr, 4, y - 8, a - M, 14, y + 8, b + M) && Math.max((a - M - z) / n, (a - M - z) / f) <= Math.min((b + M - z) / n, (b + M - z) / f)) return true;
  return false;
}
// removes what is out of sight from `vis`; returns what hideOpenAir wants: 0 = the open air (sky, canyon, gardens) is in sight
export function parkSight(vis, own, dest, c, fr) {
  if (!SIGHT || !FLOORS.test(own) || c.x < HALL[0] || c.x > HALL[2] || c.z < HALL[1] || c.z > HALL[3] || out(c.x, c.z, c.y, fr)) return 0;
  const S = [-1e9, 1e9, -1e9, 1e9], see = new Set([own, dest]);
  const through = (w, y) => {      // narrows the bundle of sight lines (metres along x and z per metre of height) to those through opening w at height y
    if (!inView(fr, w[0], y - SLAB, w[1], w[2], y + SLAB, w[3])) return false;
    const h = y - c.y; if (Math.abs(h) < 0.3) return true;
    for (let i = 0; i < 2; i++) { const p = (w[i] - (i ? c.z : c.x)) / h, q = (w[i + 2] - (i ? c.z : c.x)) / h; S[2 * i] = Math.max(S[2 * i], Math.min(p, q)); S[2 * i + 1] = Math.min(S[2 * i + 1], Math.max(p, q)); }
    return S[0] <= S[1] && S[2] <= S[3];
  };
  let s = 0; while (s < LEVEL_ORDER.length - 1 && LEVELS[LEVEL_ORDER[s + 1]].y <= c.y) s++;
  if (!FLOORS.test(LEVEL_ORDER[s])) return 0;      // head already in the restaurants' hall
  see.add(LEVEL_ORDER[s]);
  for (let k = s + 1; k < LEVEL_ORDER.length; k++) {
    const lv = LEVEL_ORDER[k], w = WELLS[lv], y = LEVELS[lv].y; if (!w || c.y < y - SLAB && !through(w, y - SLAB)) break;
    see.add(lv); if (!through(w, y)) break;
  }
  S[0] = S[2] = -1e9; S[1] = S[3] = 1e9;
  for (let k = s; k > 0; k--) {
    const w = WELLS[LEVEL_ORDER[k]], y = LEVELS[LEVEL_ORDER[k]].y; if (!w || !through(w, y)) break;
    see.add(LEVEL_ORDER[k - 1]); if (c.y > y - SLAB && !through(w, y - SLAB)) break;
  }
  for (const lv of vis) if (!see.has(lv)) vis.delete(lv);
  return c.y < LEVELS['3F'].y ? 1 : 2;
}
// the fronts across the canyon stay: their near ends show at the passages. `off`: 1 with the street, seen from 2F far through the hall windows of Namba CITY; 2 without
export function hideOpenAir(ext, off) { if (ext && ext.root) for (const g of ext.root.children) g.visible = !off || g.name === 'massing' || g.name === 'sky' || off < 2 && g.name === 'street'; }
