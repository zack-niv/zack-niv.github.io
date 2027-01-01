// =============================================================================
// ?look=props: scanned merchandise (shoes, bread, cakes, plants…) in place of the coloured blocks.
//
// Shop builders call P.prop(type, a, y, d, yaw, scale, tint) while they paint; it returns false when scanned props are off
// (or the shop is not in SLOTS yet) and the builder paints its old block instead. One geometry file and one texture atlas for
// everything; every type is one InstancedMesh per detail level, re-sorted by distance as the player walks, so a wall of 200
// shoes is 2-3 draw calls and only the ones within reach carry full detail.
// =============================================================================
import * as THREE from 'three';
import { look } from '../core/params.js?v=8c0ceb6';
import { later } from '../core/late.js?v=8c0ceb6';
import { gpuKind, gunzip, loadGpuTexture } from './textures/gpu.js?v=8c0ceb6';
import { PRINT, loadSurf } from './dinemat.js?v=8c0ceb6';

const ON = look('props');
const BASE = new URL('../../assets/props/', import.meta.url).href, VER = '3';
const SLOTS = new Set(['walk_sf02', 'walk_n16', 'walk_n17']);     // the slice: Ashioto Shoes, Melon Pan Factory, Kakigori Yuki
// the shops built by world/env/citykit.js, one pattern per stretch
const KITS = [/^city_2[ns][ew]\d/, /^city_1[we]\d/, /^city_b1[we]\d/, /^city_d[we]\d/, ...(look('canyon') ? [/^parks_[2-5]F[we]\d/] : [])];
const DINE = /^parks_6Fd[we]\d/;      // the restaurants of Namba Parks 6F: world/env/dinekit.js
export const dineShop = (id) => DINE.test(id);
const COARSE = { mq_coat: 1, mq_jacket: 1, mq_skirt: 1, mq_casual: 1, g_jacket: 2, g_suit: 2 };
const SMALL = /^(croissant|hamburger|pretzel|campagne|bagel|milkroll|oatroll|baguette|applepie|poppyroll|melonpan|shokupan|currypan|lemon|fold|hat|bag_|watch|gamepad)/;      // a hand wide: few pixels from a few steps away
const OWN = /^(city_(1|b1|d)|parks_[2-5]F[we])/, THIN = { env_metal: 'env_matte', env_gloss: 'env_matte', env_glass_case: 'env_glass', glass_show: 'env_glass' };
export const kitShop = (id) => KITS.some(k => k.test(id));
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _f = new THREE.Vector3();

class Props {
  constructor() { this.ready = false; this.print = null; this.sets = new Map(); this.types = new Map(); this.city = false; this.signs = null; this.dine = false; this.dsigns = null; this.rects = {}; this.stats = { items: 0, drawn: 0, tris: 0, bytes: 0 }; }
  // before the shops are built; a failure leaves the painted blocks in place
  async load(ctx) {
    if (!ON) return;
    const { engine } = ctx, kind = gpuKind(engine.renderer, engine.mobile);
    this.ctx = ctx; this.low = engine.mobile || engine.qualityName === 'low';
    if (!kind) { console.warn('[props] no compressed texture support: painted goods stay'); return; }
    try {
      const small = this.low || kind === 'astc', aniso = engine.quality.anisotropy || 1;
      const [geo, col, nrm, print] = await Promise.all([gunzip(`${BASE}props.bin?v=${VER}`), loadGpuTexture(BASE + 'col', kind, { anisotropy: aniso, version: VER, late: 'hall', colour: [96, 92, 70, 255] }),
        small ? null : loadGpuTexture(BASE + 'nrm', kind, { srgb: false, anisotropy: aniso, version: VER, late: 'extra', colour: [128, 128, 160, 255] }),
        loadGpuTexture(BASE + 'print', kind, { anisotropy: Math.max(4, aniso), version: VER, late: 'extra', colour: [226, 216, 198, 255] }).catch(e => { console.warn('[props] signs:', e.message); return null; })]);
      this.print = print;      // the dressed shops' cards, boards and posters (materials shop_print*)
      this.stats.bytes = geo.byteLength + col.userData.bytes + (nrm ? nrm.userData.bytes : 0) + (print ? print.userData.bytes : 0);
      const n = new DataView(geo).getUint32(0, true); this.meta = JSON.parse(new TextDecoder().decode(new Uint8Array(geo, 4, n))); this.buf = geo; this.base = 4 + n;
      const mat = this.mat = new THREE.MeshStandardMaterial({ name: 'props_scan', map: col, roughness: nrm ? 1 : 0.62, normalMap: nrm, roughnessMap: nrm });
      for (const k in this.meta) this.meta[k].k = this;
      await Promise.all([this._city(kind, small, aniso), this._dine(kind, small, aniso), look('canyon') ? this._stand(kind, aniso) : null]);
      // the second picture holds the normal's x and y, and roughness in blue
      if (nrm) mat.onBeforeCompile = (sh) => {
        sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * texture2D( roughnessMap, vRoughnessMapUv ).b;')
          .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace(/(vec3 mapN = [^;]+;)/, '$1\n\tmapN.z = sqrt( max( 0.0, 1.0 - dot( mapN.xy, mapN.xy ) ) );'));
      };
      this.ready = true;
    } catch (e) { console.warn('[props] not loaded, painted goods stay:', e.message); }
  }
  // second set: clothes, bags, vases… and the shop names of Namba CITY (world/env/citykit.js). Without it those shops stay as they were
  async _city(kind, small, aniso) {
    try {
      const B = BASE + 'city/', V = '1', [geo, col, sg, ...later] = await Promise.all([gunzip(`${B}props.bin?v=${V}`), loadGpuTexture(B + 'col', kind, { anisotropy: aniso, version: V, late: 'city' }), gunzip(`${B}signs${small ? '_s' : ''}.bin?v=${V}`), ...['signs_low', ...(look('canyon') ? ['signs_parks'] : [])].map(n => gunzip(`${B}${n}${small ? '_s' : ''}.bin?v=${V}`).catch(() => null))]);
      const json = (b) => { const n = new DataView(b).getUint32(0, true); return [JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), 4 + n]; }, [meta, at] = json(geo), [s, o] = json(sg);
      const k = { buf: geo, base: at, mat: new THREE.MeshStandardMaterial({ name: 'props_city', map: col, roughness: 0.74, side: THREE.DoubleSide }) }; for (const t in meta) { meta[t].k = k; this.meta[t] = meta[t]; }
      let px = new Uint8Array(sg, o);
      for (const lw of later) if (lw) { const [q, p] = json(lw), a = new Uint8Array(px.length + lw.byteLength - p); a.set(px); a.set(new Uint8Array(lw, p), px.length); for (const n in q.r) { for (const f in q.r[n]) q.r[n][f][1] += s.h; s.r[n] = q.r[n]; } s.h += q.h; px = a; }      // the later sheets go under the first
      const t = s.tex = new THREE.DataTexture(px, s.w / s.k, s.h / s.k, THREE.RedFormat); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.flipY = true; t.unpackAlignment = 1; t.anisotropy = Math.max(4, aniso); t.needsUpdate = true;
      this.signs = s; this.city = true; this.stats.bytes += geo.byteLength + col.userData.bytes + sg.byteLength * 1.33;
    } catch (e) { console.warn('[props] city set:', e.message); }
  }
  // third set: dishes, tempura, pots, printed menus and the names of the restaurants of Namba Parks 6F (world/env/dinekit.js), and their surfaces
  async _dine(kind, small, aniso) {
    try {
      const B = BASE + 'dine/', V = '1', [geo, col, sg] = await Promise.all([gunzip(`${B}props.bin?v=${V}`), loadGpuTexture(B + 'col', kind, { anisotropy: aniso, version: V, late: 'dine' }), gunzip(`${B}signs${small ? '_s' : ''}.bin?v=${V}`)]);
      const json = (b) => { const n = new DataView(b).getUint32(0, true); return [JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), 4 + n]; }, [meta, at] = json(geo), [s, o] = json(sg); this.rects = meta._rects; delete meta._rects; PRINT.map = col;
      const k = { buf: geo, base: at, mat: new THREE.MeshStandardMaterial({ name: 'props_dine', map: col, roughness: 0.5 }) }; for (const t in meta) { meta[t].k = k; meta[t].dine = true; this.meta[t] = meta[t]; }
      const t = s.tex = new THREE.DataTexture(new Uint8Array(sg, o), s.w / s.k, s.h / s.k, THREE.RedFormat); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.flipY = true; t.unpackAlignment = 1; t.anisotropy = Math.max(4, aniso); t.needsUpdate = true;
      this.dsigns = s; this.dine = true; this.stats.bytes += geo.byteLength + col.userData.bytes + sg.byteLength * 1.33;
      later('dine', () => loadSurf(B + 'surf', kind, Math.max(2, aniso), V)).then(n => { this.stats.bytes += n; }).catch(e => console.warn('[props] surfaces:', e.message));
    } catch (e) { console.warn('[props] restaurant set:', e.message); }
  }

  // fourth set: the goods of the coffee stand in the canyon (world/env/stratacoffee.js)
  async _stand(kind, aniso) {
    try {
      const B = new URL('../../assets/canyon/stand/', import.meta.url).href, V = '1', [geo, col] = await Promise.all([gunzip(`${B}props.bin?v=${V}`), loadGpuTexture(B + 'col', kind, { anisotropy: aniso, version: V, late: 'canyon' })]);
      const n = new DataView(geo).getUint32(0, true), meta = JSON.parse(new TextDecoder().decode(new Uint8Array(geo, 4, n))), k = { buf: geo, base: 4 + n, mat: new THREE.MeshStandardMaterial({ name: 'props_stand', map: col, roughness: 0.5 }) };
      for (const t in meta) { meta[t].k = k; this.meta[t] = meta[t]; } this.stand = true; this.stats.bytes += geo.byteLength + col.userData.bytes;
    } catch (e) { console.warn('[props] coffee stand:', e.message); }
  }
  // phones: Namba CITY 1F and B1 make do with fewer materials (render/geobatch.js alias)
  thin(id) { return this.low && this.city && OWN.test(id) ? THIN : null; }
  uses(slot) { return this.ready && (this.stand && slot === 'parks_cyn01' || SLOTS.has(slot) || this.city && kitShop(slot) || this.dine && dineShop(slot)); }
  begin(slot, level) { this.cur = this.uses(slot) ? { level, items: [] } : null; }
  // greenery in the halls (world/props.js): not part of a shop, seen twice as far
  green(level, frame, a, y, d, yaw, sc) {
    if (!this.ready) return false; const k = 'green|' + level, x = frame.x(a, d), z = frame.z(a, d); let s = this.sets.get(k); if (!s) this.sets.set(k, s = { level, items: [], at: new Set() });
    const id = x.toFixed(1) + '|' + z.toFixed(1); if (s.at.has(id)) return true; s.at.add(id);
    const was = this.cur; this.cur = s; this.add(frame, 'potted_plant_04', a, y, d, yaw, sc, null); this.cur = was; s.items[s.items.length - 1].f = 2; this.last = null; return true;
  }
  // things that stand in the halls (world/env/cityhalls.js): a set each, never released, seen from further away
  hall(id, level, fn, f = 1.5) { if (!this.city) return; const was = this.cur, s = this.cur = { level, items: [] }; fn(); this.cur = was; for (const i of s.items) i.f = f; if (s.items.length) this.sets.set(id, s); this.last = null; }
  end(slot) { if (this.cur) { this.sets.set(slot, this.cur); this.cur = null; this.last = null; } }
  add(frame, type, a, y, d, yaw, sc, tint, tilt = 0) {
    if (!this.cur || !this.meta[type]) return false;
    _p.set(frame.x(a, d), frame.oy + y, frame.z(a, d)); _e.set(0, frame.rot + yaw, tilt, 'YXZ'); _q.setFromEuler(_e); _s.setScalar(sc);
    this.cur.items.push({ type, m: _m.compose(_p, _q, _s).toArray(), t: tint || null }); return true;
  }
  _geo(type, i) {
    const M = this.meta[type]; let L = M.lod[i]; if (i && L[1] < 60) L = M.lod[i - 1];
    const [nv, ni, op, on, ou, oi] = L, g = new THREE.BufferGeometry(), { base: b, buf } = M.k, pos = new Float32Array(nv * 3), src = new Uint16Array(buf.slice(b + op, b + op + nv * 6));
    for (let k = 0; k < nv * 3; k++) pos[k] = M.lo[k % 3] + src[k] / 65535 * (M.hi[k % 3] - M.lo[k % 3]);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buf.slice(b + on, b + on + nv * 3)), 3, true));
    g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(buf.slice(b + ou, b + ou + nv * 4)), 2, true));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf.slice(b + oi, b + oi + ni * 2)), 1));
    return g;
  }
  _mesh(level, type, lod, n) {
    const k = `${level}|${type}|${lod}`; let m = this.types.get(k);
    if (m && m.instanceMatrix.count >= n) return m;
    const geo = m ? m.geometry : this._geo(type, lod);
    if (m) { m.removeFromParent(); m.dispose(); }
    m = new THREE.InstancedMesh(geo, this.meta[type].k.mat, Math.ceil(n * 1.3) + 4); m.name = 'prop:' + type; m.count = 0; m.receiveShadow = false;
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(m.instanceMatrix.count * 3).fill(1), 3);
    this.types.set(k, m); this.ctx.engine.levelRoot(level).add(m); return m;
  }
  exportAll() { this.all = true; this.last = null; this.update(); }      // assets/bake/tools/dump.js
  update() {
    if (!this.ready || !this.sets.size) return;
    const cam = this.ctx.engine.camera, c = cam.position, l = this.last, F = cam.getWorldDirection(_f);
    if (l && this.all || l && Math.abs(l.x - c.x) + Math.abs(l.y - c.y) + Math.abs(l.z - c.z) < 0.4 && F.dot(this.dir) > 0.98) return;
    this.last = c.clone(); this.dir = F.clone();
    // half the picture's diagonal, and 0.3 rad to turn before the next look
    const tv = Math.tan((cam.fov || 60) * Math.PI / 360), cone = Math.cos(Math.min(3, Math.atan(tv * Math.hypot(1, cam.aspect || 2)) + 0.3));
    const near = this.low ? 2.2 : 3.2, far = this.low ? 26 : 45, bins = new Map(); let items = 0;
    for (const [slot, s] of this.sets) {
      const rec = this.ctx.shops.recs.get(slot); if (rec && !rec.group) { this.sets.delete(slot); continue; }     // the interior was released
      // from outside, the goods of a shop are seen only through its front: the rest is behind its side walls
      const S = rec && rec.S, f = !this.all && S && S.f && kitShop(slot) && Math.abs(c.y - S.y - 1.6) < 1.5 ? S.f : null, ca = f ? (c.x - f.ox) * f.c - (c.z - f.oz) * f.s : 0, cd = f ? (c.x - f.ox) * f.s + (c.z - f.oz) * f.c : 0;
      if (!this.all && S && kitShop(slot) && Math.abs(c.y - S.y - 1.6) > 3.8) continue;      // the shops of another storey are behind its floor
      const own = OWN.test(slot) || slot.startsWith('hall|city');
      for (const it of s.items) {
        items++;
        const X = it.m[12] - c.x, Y = it.m[13] - c.y, Z = it.m[14] - c.z, d = Math.hypot(X, Y, Z); if (d > far * (it.f || 1) && !this.all) continue;
        if (!this.all && d > 3 && X * F.x + Y * F.y + Z * F.z < cone * d) continue;
        if (f && cd < -0.1) { const a = X * f.c - Z * f.s, e = X * f.s + Z * f.c; if (cd + e > 0.3) { const at = ca - a * cd / e; if (at < -0.8 || at > S.W + 0.8) continue; } }
        const q = this.meta[it.type].lod[0][1] > 4000 ? 0.62 : own && SMALL.test(it.type) ? (this.low ? 0.4 : 0.6) : this.meta[it.type].dine ? 0.55 : 1;      // the heavy ones (shoes, plants) change over sooner: they come by the hundred
        const cut = COARSE[it.type] || 0;      // simplified across their seams: the last step (mannequins) or both (jackets) smear the picture
        const lod = this.all ? 1 : cut === 2 && d < (this.low ? 5 : 9) ? 0 : cut && d >= near * q ? 1 : (d < near * q ? 0 : d < (this.low ? (own ? 5.5 : 7) : 14) * q ? 1 : 2), k = `${s.level}|${it.type}|${lod}`;
        let b = bins.get(k); if (!b) bins.set(k, b = { level: s.level, type: it.type, lod, l: [] }); b.l.push(it);
      }
    }
    for (const m of this.types.values()) m.count = 0;
    let drawn = 0, tris = 0;
    for (const b of bins.values()) {
      const m = this._mesh(b.level, b.type, b.lod, b.l.length); m.count = b.l.length;
      b.l.forEach((it, i) => { m.instanceMatrix.array.set(it.m, i * 16); m.instanceColor.array.set(it.t || [1, 1, 1], i * 3); });
      m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; m.computeBoundingSphere(); drawn += b.l.length; tris += b.l.length * m.geometry.index.count / 3;
    }
    for (const m of this.types.values()) m.visible = m.count > 0;
    Object.assign(this.stats, { items, drawn, tris });
  }
}
export const props = new Props();
