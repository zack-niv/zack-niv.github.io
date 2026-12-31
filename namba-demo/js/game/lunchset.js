// ?look=props: the lunch at Daikichi served with the real dishes (assets/props/dine) instead of coloured boxes. Same places on the counter,
// same order and times of eating as buildSet in lunch.js, which calls this and falls back to its own set if the dishes did not load.
import * as THREE from 'three';
import { GeoBatch } from '../render/geobatch.js?v=1cbbb27';
import { LEVELS } from '../world/layout.js?v=1cbbb27';
import { props } from '../render/props.js?v=1cbbb27';

const PLATE = [[0, 0], [0.055, 0], [0.06, 0.008], [0.105, 0.02], [0.122, 0.028], [0.12, 0.031], [0.1, 0.0235], [0.06, 0.0125], [0, 0.0125]];
export const canServe = () => !!props.dine && !!props.meta.t_ebi;
export function serve(ctx, level, me, her) {
  const y = LEVELS[level].y + 1.04, root = ctx.engine.levelRoot(level), meshes = [], parts = [], geos = new Map();
  const put = (m) => { m.frustumCulled = false; m.receiveShadow = false; root.add(m); meshes.push(m); return m; };
  const batch = (fn) => { const gb = new GeoBatch(); fn(gb); return gb.build(ctx.materials, { name: 'lunch-set' }).map(put); };
  const dish = (type, x, h, z, yaw, sc = 1, tilt = 0) => { let g = geos.get(type); if (!g) geos.set(type, g = props._geo(type, 0)); const m = new THREE.Mesh(g, props.meta[type].k.mat); m.name = 'lunch:' + type; m.position.set(x, h, z); m.rotation.set(0, yaw, tilt, 'YXZ'); m.scale.setScalar(sc); return put(m); };
  const lathe = new THREE.LatheGeometry(PLATE.map(p => new THREE.Vector2(...p)), 32), cupG = new THREE.LatheGeometry([[0, 0], [0.034, 0], [0.036, 0.004], [0.034, 0.09], [0.031, 0.093], [0, 0.075]].map(p => new THREE.Vector2(...p)), 20);
  const one = (S, full, hides) => {
    const fx = -Math.sin(S.yaw), fz = -Math.cos(S.yaw), rx = -fz, rz = fx, at = (f, r) => [S.x + fx * f + rx * r, S.z + fz * f + rz * r], rot = Math.atan2(-rz, rx), put2 = (t, f, r, h, a, sc, tilt) => { const [x, z] = at(f, r); return dish(t, x, y + h, z, rot + a, sc, tilt); };
    batch((gb) => {
      const [tx, tz] = at(0.5, 0), [px, pz] = at(0.52, -0.035), [cx, cz] = at(0.62, 0.235), M = (x, h, z) => new THREE.Matrix4().makeTranslation(x, h, z), rim = (f, r, w, d) => { const [x, z] = at(0.5 + f, r); gb.box('env_gloss', x, y + 0.011, z, w, 0.022, d, rot, { col: [0.05, 0.016, 0.014] }); };
      gb.box('env_gloss', tx, y + 0.005, tz, 0.42, 0.01, 0.3, rot, { col: [0.035, 0.012, 0.011] }); rim(0.15, 0, 0.424, 0.006); rim(-0.15, 0, 0.424, 0.006); rim(0, 0.21, 0.006, 0.3); rim(0, -0.21, 0.006, 0.3);
      gb.geometry('env_gloss', lathe, M(px, y + 0.01, pz), [0.2, 0.25, 0.27]); gb.geometry('env_gloss', cupG, M(cx, y, cz), [0.33, 0.35, 0.28]);
      gb.box('env_matte', px, y + 0.0245, pz, 0.15, 0.0012, 0.125, rot + 0.22, { col: [0.86, 0.85, 0.8] });      // the sheet of paper under the tempura
    });
    // rice, soup, dip, pickles stay on the tray
    put2('d_rice', 0.42, 0.135, 0.01, 0.4, 0.9); put2('d_miso', 0.42, -0.155, 0.01, 1.2, 0.86); put2('d_tsuyu', 0.585, 0.14, 0.01, 2, 0.85);
    // [piece, forward, right, height, turn, lean]: a heap with the prawns on top; pieces go in the order of `hides`
    const heap = full ? [['t_ebi', 0.505, -0.015, 0.044, 0.3, 0.16], ['t_ebi2', 0.545, -0.03, 0.05, 0.05, 0.2], ['t_kabocha', 0.56, -0.075, 0.03, 0.9, 0.12], ['t_renkon', 0.485, -0.075, 0.03, 0.2, 0.1]] : [['t_ebi2', 0.51, -0.02, 0.042, 0.35, 0.16], ['t_kisu', 0.55, -0.045, 0.032, 0.1, 0.1], ['t_imo', 0.49, -0.085, 0.03, 0.5, 0.08]];
    heap.forEach(([t, f, r, h, a, l], k) => { const ms = [put2(t, f, r, h, a, 1, l)]; if (/ebi/.test(t)) { const w = rot + a, [x, z] = at(f, r); ms.push(dish('t_tail', x + Math.cos(w) * 0.066, y + h + 0.066 * Math.sin(l) + 0.006, z - Math.sin(w) * 0.066, w, 1, l)); } parts.push({ t: hides[k], show: false, ms }); });
    if (full) parts.push({ t: 0.15, show: false, ms: [put2('t_shiso', 0.575, 0.012, 0.034, 1.6, 0.9, 0.35)] });
    // chopsticks: in front of the plate, at the end laid across it
    const rest = (f, r, h, a, o) => (gb) => { for (const s of [-1, 1]) { const [x, z] = at(f + s * o, r); gb.box('env_gloss', x, y + h, z, 0.215, 0.0055, 0.0055, rot + a + s * 0.02, { col: [0.2, 0.06, 0.035] }); } };
    parts.push({ t: 0.86, show: false, ms: batch(rest(0.366, -0.01, 0.014, 0, 0.007)) }, { t: 0.86, show: true, ms: batch(rest(0.52, -0.035, 0.044, 0.25, 0.008)) });
  };
  one(me, true, [0.88, 0.75, 0.5, 0.3]); if (her) one(her, false, [0.85, 0.55, 0.3]);      // (no her: the counter has a meal at her place already, daikichi.js)
  lathe.dispose(); cupG.dispose();
  const apply = (k) => { for (const q of parts) { const v = q.show ? k >= q.t : k < q.t; for (const m of q.ms) if (m.visible !== v) m.visible = v; } };
  apply(0);
  return { meshes, apply, dispose() { for (const m of meshes) { m.parent && m.parent.remove(m); m.geometry && m.geometry.dispose(); } } };
}
