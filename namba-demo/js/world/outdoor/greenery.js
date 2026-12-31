// =============================================================================
// ?look=canyon: the plants of Namba Parks out of scanned ones (assets/canyon/tools/pack_green.py made the pictures and green.json).
//   trees    the scan's own trunk, simplified, and flat pictures of its own leaf clumps where its leaves are; far away fewer, larger clumps
//   plants   a few crossed pictures of whole scanned shrubs, ferns, grasses, creepers
// All in their summer green. vegetation.js places, sorts by distance and moves them as before; only shapes and materials come from here.
// =============================================================================
import * as THREE from 'three';
import { rng } from '../../core/rng.js?v=1cbbb27';
import { gpuKind, loadGpuTexture } from '../../render/textures/gpu.js?v=1cbbb27';
import { MeshAcc } from './meshacc.js?v=1cbbb27';
import { STU, barkPatch } from './stone.js?v=1cbbb27';

const BASE = new URL('../../../assets/canyon/', import.meta.url).href, VER = '2', VER_J = '3';
let data = null, job = null, low = false;
const blank = (r, g, b, a) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1); t.needsUpdate = true; return t; };
const U = { nbGrN: { value: blank(128, 128, 255, 255) } };
let leafMat = null;
// asked for as soon as the look is known; the outdoor builders wait for it
export function loadGreenery(engine) {
  if (job) return job;
  low = engine.qualityName === 'low'; const kind = gpuKind(engine.renderer, engine.mobile), o = { anisotropy: Math.min(4, engine.quality.anisotropy || 1), version: VER, late: 'canyon' };
  const pic = loadGpuTexture(BASE + 'green_c', kind, { ...o, colour: [90, 104, 60, 0] }), nor = low ? null : loadGpuTexture(BASE + 'green_n', kind, { ...o, srgb: false, colour: [128, 128, 255, 255] });
  pic.then(t => { leafMaterial().map = t; leafMat.needsUpdate = true; }).catch(e => console.warn('[canyon] plants:', e.message));
  if (nor) nor.then(t => { U.nbGrN.value = t; }).catch(() => {});
  return job = fetch(`${BASE}green.json?v=${VER_J}`).then(r => r.json()).then(j => { data = j; }).catch(e => console.warn('[canyon] plants:', e.message));
}
export const greenReady = () => !!data;

// leaves: lit as a crown (normals point out of it), with the relief of the picture on top, and the sun coming through from behind
export function leafMaterial(patch) {
  if (leafMat) return leafMat;
  const m = leafMat = new THREE.MeshStandardMaterial({ map: blank(90, 110, 60, 0), alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true, roughness: 0.85, metalness: 0, envMapIntensity: 0.35 });      // little mirror: a grey sheen makes leaves look like felt
  m.name = 'veg_leaf'; m.userData.nbReflect = 0;
  m.onBeforeCompile = (s) => {
    if (leafMat.userData.wind) leafMat.userData.wind(s);
    Object.assign(s.uniforms, U);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D nbGrN;')
      // a flat picture seen from its edge gives itself away: let it go
      .replace('#include <alphatest_fragment>', `
        vec3 gF = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) ); float gE = abs( dot( gF, normalize( vViewPosition ) ) ); diffuseColor.a *= smoothstep( 0.14, 0.46, gE );
        #include <alphatest_fragment>`)
      .replace('#include <normal_fragment_maps>', low ? '' : `
        vec4 gN = texture( nbGrN, vMapUv );
        { vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition ); vec2 s0 = dFdx( vMapUv ), s1 = dFdy( vMapUv ); float dt = s0.x * s1.y - s0.y * s1.x;
          vec3 gT = normalize( ( q0 * s1.y - q1 * s0.y ) * sign( dt ) ), gB = normalize( ( q1 * s0.x - q0 * s1.x ) * sign( dt ) );
          normal = normalize( normal + ( gT * ( gN.x * 2.0 - 1.0 ) - gB * ( gN.y * 2.0 - 1.0 ) ) * 0.9 ); }`)
      // The normals belong to the crown, not to the flat picture: many point away from the eye. To the mirror term that is a grazing view, where everything turns
      // into a mirror, and whole clumps went pale grey against the sun. Leaves shine the same from every side.
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularF90 = 0.06;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
        { float gL = dot( normal, directLight.direction ), gV = pow( saturate( dot( - geometryViewDir, directLight.direction ) ), 4.0 );
          // thin outer leaves only (light vertex colour = outside of the crown), and never brighter than a leaf lit from the front
          float gT2 = smoothstep( 0.72, 1.0, vColor.g )${low ? '' : ' * gN.b * gN.b'}; reflectedLight.directDiffuse *= vec3( 0.80, 0.78, 0.74 ); reflectedLight.directSpecular *= 0.35;
          reflectedLight.directDiffuse += directLight.color * BRDF_Lambert( material.diffuseColor * vec3( 1.0, 1.12, 0.5 ) ) * ( 0.20 * saturate( 0.4 - gL ) + 0.42 * gV ) * gT2; }
        #endif`);
  };
  return m;
}
export function barkMaterial(wind) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }); m.name = 'veg_bark'; m.userData.nbReflect = 0;
  m.onBeforeCompile = (s) => { wind(s); barkPatch(s); };
  return m;
}

const tileUV = (i) => { const x = (i % 4) / 4, y = 1 - Math.floor(i / 4) / 4, e = 0.0025; return [x + e, y - 0.25 + e, x + 0.25 - e, y - e]; };      // v grows upwards, pictures are stored from the top
// one flat picture: centre, right and up axes (unit), half sizes, picture, normals from a centre, light at its foot and head
function card(acc, wind, c, X, Y, hw, hh, tile, nrm, s0, s1, w) {
  const [u0, v0, u1, v1] = tileUV(tile), p = (a, b) => [c[0] + X[0] * a * hw + Y[0] * b * hh, c[1] + X[1] * a * hw + Y[1] * b * hh, c[2] + X[2] * a * hw + Y[2] * b * hh], P = [p(-1, -1), p(1, -1), p(1, 1), p(-1, 1)];
  acc.quad(...P, P.map(nrm), [[u0, 1 - v0], [u1, 1 - v0], [u1, 1 - v1], [u0, 1 - v1]], [[s0, s0, s0], [s0, s0, s0], [s1, s1, s1], [s1, s1, s1]]);
  for (const q of P) wind.push(w(q));
}
const norm = (x, y, z) => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function done(acc, w) { const g = acc.build(true); g.setAttribute('aWind', new THREE.Float32BufferAttribute(w, 1)); return g; }

// kinds that have no scan of their own borrow one: [tree, scale across, scale up]
const TREE = { keyaki: ['keyaki', 1, 1], ginkgo: ['keyaki', 0.62, 1.15], kusu: ['kusu', 1, 1.05], sakura: ['kusu', 0.85, 0.8], momiji: ['momiji', 1, 1], olive: ['momiji', 0.6, 0.65], pine: ['kusu', 0.7, 0.7] };
export const hasTree = (k) => !!TREE[k];
export function treeGeometry(kind, far) {
  const [name, sx, sy] = TREE[kind], T = data.trees[name], H = T.h, amp = 0.22, R = rng(31 + kind.length), acc = new MeshAcc(), w = [], wind = (q) => Math.pow(Math.max(0, q[1]) / H, 2) * amp;
  let list = far ? T.far : T.near, k = 1; if (!far && low) { list = list.filter((c, i) => i % 5 < 3); k = 1.24; }
  let cy = 0; for (const c of T.near) cy += c[1] / T.near.length;
  for (const [x, y, z, ox, oy, oz, sh, size, tile] of list) {
    const n = norm(ox * 0.9 + R.range(-0.75, 0.75), oy * 0.35 + R.range(-0.35, 0.45), oz * 0.9 + R.range(-0.75, 0.75)), a = R.range(-0.45, 0.45), X0 = norm(...cross([0, 1, 0], n)), Y0 = cross(n, X0), C = Math.cos(a), S = Math.sin(a), hs = size * k * 0.5 * Math.min(1, sx + 0.25), f = R.chance(0.5) ? -1 : 1;
    const X = [0, 1, 2].map(i => (X0[i] * C + Y0[i] * S) * f), Y = [0, 1, 2].map(i => Y0[i] * C - X0[i] * S);
    card(acc, w, [x * sx, y * sy, z * sx], X, Y, hs, hs, tile, (q) => norm(q[0], (q[1] - cy * sy) * 1.2 + 0.6, q[2]), sh * 0.92, sh * 1.06, wind);
  }
  const leaves = done(acc, w); if (far) return { leaves, trunk: null };
  const W = T.wood[low ? 1 : 0], n = W.p.length / 3, g = new THREE.BufferGeometry(), P = new Float32Array(n * 3), N = new Float32Array(n * 3), Cc = new Float32Array(n * 3), aw = new Float32Array(n);
  for (let i = 0; i < n; i++) { P[i * 3] = W.p[i * 3] / 100 * sx; P[i * 3 + 1] = W.p[i * 3 + 1] / 100 * sy; P[i * 3 + 2] = W.p[i * 3 + 2] / 100 * sx; N.set(norm(W.n[i * 3], W.n[i * 3 + 1], W.n[i * 3 + 2]), i * 3); Cc.fill(W.a[i] / 100, i * 3, i * 3 + 3); aw[i] = wind([0, P[i * 3 + 1], 0]); }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); g.setAttribute('color', new THREE.BufferAttribute(Cc, 3)); g.setAttribute('aWind', new THREE.BufferAttribute(aw, 1)); g.setIndex(W.i);
  return { leaves, trunk: g };
}
// cards: how many cross in the middle, how many lean outwards around it; w, h: size of the picture; tiles: which pictures
const PLANT = {
  shrub: { mid: 2, ring: 4, w: 1.5, h: 1.05, tiles: [7, 7, 8], r: 0.32, lean: 0.35, amp: 0.05 },
  azalea: { mid: 2, ring: 3, w: 1.25, h: 0.78, tiles: [9, 10, 9], r: 0.26, lean: 0.3, amp: 0.04 },
  grass: { mid: 2, ring: 2, w: 1.0, h: 0.92, tiles: [13], r: 0.12, lean: 0.12, amp: 0.2 },
  flower: { mid: 2, ring: 2, w: 1.05, h: 0.64, tiles: [14], r: 0.14, lean: 0.15, amp: 0.12 },
  fern: { mid: 2, ring: 3, w: 1.05, h: 0.62, tiles: [11], r: 0.1, lean: 0.5, amp: 0.08 },
};
export function plantGeometry(kind) {
  const R = rng(77 + kind.length * 5), acc = new MeshAcc(), w = [];
  if (kind === 'hang') {
    for (const [x, z, ry, s] of [[0, 0.12, 0, 1], [-0.28, 0.2, 0.32, 0.82], [0.3, 0.17, -0.3, 0.72]]) { const h = 1.95 * s * 0.92, X = [Math.cos(ry), 0, -Math.sin(ry)]; card(acc, w, [x, 0.12 - h / 2, z], X, [0, 1, 0], 0.72 * s + 0.1, h / 2, 12, (q) => norm(q[0] * 0.5, 0.35, 1), 0.98, 0.7, (q) => 0.05 * Math.max(0, -q[1])); }
    return done(acc, w);
  }
  const p = PLANT[kind], wind = (q) => Math.pow(Math.max(0, q[1]) / p.h, 2) * p.amp, nr = (q) => norm(q[0], Math.max(0.1, q[1]) * 0.9 + 0.35, q[2]); let t = 0;
  for (let i = 0; i < p.mid; i++) { const a = i / p.mid * Math.PI + R.range(-0.2, 0.2) + 0.4, X = [Math.cos(a), 0, Math.sin(a)]; card(acc, w, [0, p.h / 2, 0], X, [0, 1, 0], p.w / 2, p.h / 2, p.tiles[t++ % p.tiles.length], nr, 0.6, 1.04, wind); }
  for (let i = 0; i < p.ring; i++) {
    const a = (i + 0.3) / p.ring * Math.PI * 2 + R.range(-0.3, 0.3), o = [Math.cos(a), 0, Math.sin(a)], k = R.range(0.78, 0.98), l = p.lean + R.range(-0.08, 0.08), Y = [o[0] * Math.sin(l), Math.cos(l), o[2] * Math.sin(l)], X = [o[2], 0, -o[0]], hh = p.h * k / 2;
    card(acc, w, [o[0] * p.r + Y[0] * hh, Y[1] * hh, o[2] * p.r + Y[2] * hh], X, Y, p.w * k / 2, hh, p.tiles[t++ % p.tiles.length], nr, 0.62, 1.04, wind);
  }
  return done(acc, w);
}
