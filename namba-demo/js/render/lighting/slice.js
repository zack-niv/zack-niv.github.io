// =============================================================================
// ?look=bake / ?look=refl: pre-calculated light and real reflections for a stretch of the world.
//
//   assets/bake/<name>/  floor.bin  irradiance on the floor, 5 cm texels (soft shadows, light pools)
//                        ceil.bin   the same for the ceiling, 20 cm
//                        vol0/1.bin light volume, 25 cm cells: colour + main direction, for walls, furniture, props AND people
//                        s_*.bin    a coarser set for phones (long stretches)
//                        cube<N>_<size>.bin  what the room looks like from probe N (HDR), for reflections
//   made by assets/bake/tools (dump.js exports the running game, bake.py traces it, probes.js photographs it).
//
// Everything is looked up by world position, so no geometry changes, no lightmap UVs, and things that move are lit too.
// Loaded when the player comes near, released when far. Until then (and outside the box) the normal light field applies.
// =============================================================================
import * as THREE from 'three';
import { look } from '../../core/params.js?v=8566995';

export const BAKE = look('bake'), REFL = look('refl');
const BASE = new URL('../../../assets/bake/', import.meta.url).href;
const SLICES = ['walk', 'city2', 'city1', 'cityb1', 'nankai3', 'gates', 'nankai2', ...(look('canyon') ? ['canyon'] : []), ...(look('props') ? ['parks6'] : [])];
const NEAR = 60, FAR = 110;      // m from the box: load / release

const d3 = (() => { const t = new THREE.Data3DTexture(new Uint8Array(4), 1, 1, 1); t.needsUpdate = true; return t; })();
const d2 = (() => { const t = new THREE.DataTexture(new Uint8Array(4), 1, 1); t.needsUpdate = true; return t; })();
export const SU = {
  nbS0: { value: d3 }, nbS1: { value: d3 }, nbSF: { value: d2 }, nbSC: { value: d2 },
  nbSBox: { value: new THREE.Vector4(0, 0, 0, 0) },     // x0, z0, x1, z1
  nbSY: { value: new THREE.Vector4(0, 1, 0, 0) },       // floor y, height, on (0..1), 1: the corridor runs along z, +2: also light what lies below the floor
  nbSHole: { value: new THREE.Vector3(1e6, 0, 0) },     // a side hall inside the box that keeps the normal light: x where it opens, z from, z to
  // a site under the open sky (bake.json: open): x: today's sky against the baked one (0: indoors), y: from how far on the baked sun takes over from live shadows (0: always),
  // z: step off a surface, w: 1 = the floor map already holds the sun. nbSB2: a second box, lying on its side in the same pictures; nbSA: 1 / size of the pictures in m, where the second box starts
  nbSX: { value: new THREE.Vector4(0, 0, 0.26, 0) }, nbSB2: { value: new THREE.Vector4(0, 0, 0, 0) }, nbSA: { value: new THREE.Vector4(1, 1, 0, 0) },
  nbSG: { value: new THREE.Vector4(0, 0, 0, 0) },       // how far the light runs on past each edge of the box (x0, z0, x1, z1) where another site takes over (bake.json: grace)
  // Two sites that open into each other: only one is loaded at a time, so the other one gets the mean colour of its baked light instead of the old, bluish light
  // (bake.json: far = rooms [x0, z0, x1, z1, factor on the old light r g b, ceiling r g b], two of CITY B1 and one of the passage)
  nbFarB: { value: [0, 1, 2].map(() => new THREE.Vector4(1e6, 0, 1e6, 0)) }, nbFarM: { value: [0, 1, 2].map(() => new THREE.Vector4()) }, nbFarC: { value: [0, 1, 2].map(() => new THREE.Vector3()) },
  nbPrPos: { value: new THREE.Vector4(0, 0, 0, 0) },    // reflection probe position, weight
  nbPrMin: { value: new THREE.Vector3() }, nbPrMax: { value: new THREE.Vector3() },
};

export const SLICE_PARS = (BAKE ? /* glsl */`
uniform highp sampler3D nbS0;
uniform highp sampler3D nbS1;
uniform sampler2D nbSF;
uniform sampler2D nbSC;
uniform vec4 nbSBox;
uniform vec4 nbSY;
uniform vec3 nbSHole;
uniform vec4 nbSX;
uniform vec4 nbSG;
uniform vec4 nbFarB[3];
uniform vec4 nbFarM[3];
uniform vec3 nbFarC[3];
uniform vec4 nbSB2;
uniform vec4 nbSA;
float nbSunB = 0.0;     // the same from the bake alone
float nbSun = 0.0;      // how much of the sun the baked place sees (0 indoors)
// (a wall standing exactly on the line between the two boxes belongs to the side it faces: decided by position alone it flickered)
// under the open sky: light of the sky and all bounces by position, the sun itself from the shadow map near the camera and from the bake far away (phones: always)
vec4 nbOpen( vec3 p, vec3 n ) {
  float h = p.y - nbSY.x;
  if ( h < -0.1 || h > nbSY.y ) return vec4( 0.0 );
  bool side = p.z < nbSB2.w + ( n.z < 0.0 ? 0.01 : -0.01 ); vec4 B = side ? nbSB2 : nbSBox;
  vec2 e = min( p.xz - B.xy, B.zw - p.xz ); if ( side ) e.y = p.z - B.y; else e.y = B.w - p.z;
  if ( e.x <= 0.0 || e.y <= 0.0 ) return vec4( 0.0 );
  float w = nbSY.z * smoothstep( 0.0, 0.6, e.x ) * smoothstep( 0.0, side ? 0.8 : 2.5, e.y ) * smoothstep( 0.0, 3.0, nbSY.y - h );
  vec3 q = p + n * nbSX.z; bool s2 = q.z < nbSB2.w;
  vec3 t = vec3( ( s2 ? vec2( q.z - nbSB2.y + nbSA.z, q.x - nbSB2.x + 0.5 ) : q.xz - nbSBox.xy ) * nbSA.xy, ( q.y - nbSY.x ) / nbSY.y );
  vec4 T1 = texture( nbS1, t );
  nbSunB = smoothstep( 0.12, 0.88, T1.a ); nbSun = nbSX.y > 0.0 ? mix( smoothstep( 0.0, 0.2, T1.a ), T1.a, smoothstep( 0.72, 0.92, distance( p, cameraPosition ) / nbSX.y ) ) : nbSunB;
  vec2 f = ( side ? vec2( p.z - nbSB2.y + nbSA.z, p.x - nbSB2.x + 0.5 ) : p.xz - nbSBox.xy ) * nbSA.xy;
  if ( n.y > 0.8 && h < 0.04 ) { if ( nbSX.w > 0.5 ) nbSun = 0.0; return vec4( texture2D( nbSF, f ).rgb, w ); }
  if ( side && n.y < -0.8 && h > 2.4 ) return vec4( texture2D( nbSC, f ).rgb, w );
  vec3 R0 = texture( nbS0, t ).rgb, R1 = T1.rgb * 2.0 - 1.0;
  float r = clamp( length( R1 ), 1e-3, 0.98 ), c = 0.5 * ( 1.0 + dot( n, R1 / r ) ), k = 1.0 + 2.0 * r, a = ( 1.0 - r ) / ( 1.0 + r );
  return vec4( R0 * ( a + ( 1.0 - a ) * ( k + 1.0 ) * pow( c, k ) ), w );
}
// irradiance for normal n at world position p (rgb) and how much of it to use (a)
vec4 nbSlice( vec3 p, vec3 n ) {
  if ( nbSY.z <= 0.0 ) return vec4( 0.0 );
  if ( nbSX.x > 0.0 ) return nbOpen( p, n );
  vec4 G = abs( n.y ) > 0.8 ? nbSG : vec4( 0.0 );      // floor and ceiling only: the cells against an end wall are too dark to stretch
  vec2 e = min( p.xz - nbSBox.xy + G.xy, nbSBox.zw + G.zw - p.xz );
  float h = p.y - nbSY.x;
  if ( e.x <= 0.0 || e.y <= 0.0 || h < ( nbSY.w > 1.5 ? -1.4 : -0.1 ) || h > nbSY.y + 0.25 ) return vec4( 0.0 );
  vec2 s = mod( nbSY.w, 2.0 ) > 0.5 ? e / vec2( 0.6, 2.5 ) : e / vec2( 2.5, 0.6 );
  float w = nbSY.z * smoothstep( 0.0, 1.0, s.x ) * smoothstep( 0.0, 1.0, s.y );
  if ( p.z > nbSHole.y && p.z < nbSHole.z ) w *= 1.0 - smoothstep( 0.0, 2.5, p.x - nbSHole.x );
  vec2 d = nbSBox.zw - nbSBox.xy;
  if ( n.y > 0.8 && h < 0.04 && h > -0.1 ) return vec4( texture2D( nbSF, ( p.xz - nbSBox.xy ) / d ).rgb, w );
  if ( n.y < -0.8 && h > 2.4 ) return vec4( texture2D( nbSC, ( p.xz - nbSBox.xy ) / d ).rgb, w );
  vec3 q = p + n * 0.26;   // one cell off the surface, so that the filter never reaches the other side of a wall
  vec3 t = vec3( ( q.xz - nbSBox.xy ) / d, ( q.y - nbSY.x ) / nbSY.y );
  vec3 R0 = texture( nbS0, t ).rgb;
  vec3 R1 = texture( nbS1, t ).rgb * 2.0 - 1.0;
  // irradiance from the zeroth and first moments (Geomerics' non-linear reconstruction)
  float r = clamp( length( R1 ), 1e-3, 0.98 );
  float c = 0.5 * ( 1.0 + dot( n, R1 / r ) );
  float k = 1.0 + 2.0 * r, a = ( 1.0 - r ) / ( 1.0 + r );
  return vec4( R0 * ( a + ( 1.0 - a ) * ( k + 1.0 ) * pow( c, k ) ), w );
}
` : '') + (REFL ? /* glsl */`
uniform vec4 nbPrPos;
uniform vec3 nbPrMin;
uniform vec3 nbPrMax;
vec3 nbPg = vec3( 0.0 );
// outside the corridor (in a shop) the corridor's photo is only good for a soft overall sheen
float nbPrRough( float r ) { return ( nbPrPos.w > 0.0 && ( any( lessThan( nbPg, nbPrMin ) ) || any( greaterThan( nbPg, nbPrMax ) ) ) ) ? ( r > 0.72 ? 1.0 : max( r, 0.7 ) ) : r; }
// the probe is a photo taken from one point: aim at where the ray meets the room instead of at infinity
vec3 nbParallax( vec3 r ) {
  if ( nbPrPos.w <= 0.0 || any( lessThan( nbPg, nbPrMin ) ) || any( greaterThan( nbPg, nbPrMax ) ) ) return r;
  vec3 f = max( ( nbPrMax - nbPg ) / r, ( nbPrMin - nbPg ) / r );
  return normalize( mix( r, normalize( nbPg + r * min( min( f.x, f.y ), f.z ) - nbPrPos.xyz ), nbPrPos.w ) );
}
` : '');

export const SLICE_PRE = (BAKE ? /* glsl */`
{
  if ( nbS.a < 0.999 ) for ( int i = 0; i < 3; i ++ ) { vec4 B = nbFarB[ i ]; float h = nbWP.y - nbFarM[ i ].w; if ( h > -0.1 && h < 4.3 && nbWP.x > B.x - 0.3 && nbWP.x < B.z + 0.3 && nbWP.z > B.y - 0.3 && nbWP.z < B.w + 0.3 ) { nbE = nbWN.y < -0.8 && h > 2.4 ? nbFarC[ i ] : nbE * nbFarM[ i ].rgb; break; } }
  vec4 S = nbS;
  if ( nbSX.x > 0.0 ) { S.rgb *= nbSX.x * vec3( 1.22, 1.30, 1.44 ); nbSunVis = mix( nbSunVis, receiveShadow ? nbSun : nbSunB, S.a ); }      // shops take no live shadows: without this the sun shone through the rock
  else S.rgb *= vec3( 1.10, 1.16, 1.26 );   // the camera: a little lift, and white balance for the warm bounce that the old light never had
  if ( S.a > 0.0 ) { nbE = mix( nbE, S.rgb + nbAmbient * 0.25, S.a ); nbAO = mix( nbAO, 1.0, S.a ); }
}
` : '') + (REFL ? 'nbPg = nbWP;\n' : '');

const FIND = 'vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );';
export function patchParallax(fs) {
  if (!REFL) return fs;
  const chunk = THREE.ShaderChunk.envmap_physical_pars_fragment;
  if (!chunk.includes(FIND)) { console.warn('[slice] three changed: no parallax reflections'); return fs; }
  return fs.replace('#include <envmap_physical_pars_fragment>', chunk.replace(FIND, FIND.replace('* reflectVec, roughness', '* nbParallax( reflectVec ), nbPrRough( roughness )')));
}

async function bin(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status);
  return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
function setup(t, floatRGB) {
  t.format = floatRGB ? THREE.RGBFormat : THREE.RGBAFormat;
  t.type = floatRGB ? THREE.UnsignedInt5999Type : THREE.UnsignedByteType;
  t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; if (t.isData3DTexture) t.wrapR = THREE.ClampToEdgeWrapping;
  t.unpackAlignment = 4; t.needsUpdate = true;
  // the GPU has it: drop the copy in JS memory (a lost context reloads the page, core/resilience.js)
  t.onUpdate = () => { if (t.image) t.image.data = null; t.onUpdate = null; };
  return t;
}

export class Slices {
  constructor(ctx, env, U) {
    this.ctx = ctx; this.env = env; this.U = U; this.state = 'off'; this.on = 0; this.stats = { bytes: 0 };
    this.metas = {};
    for (const n of SLICES) fetch(`${BASE}${n}/bake.json`).then(r => r.json()).then(m => {
      this.metas[n] = m; (m.far || []).forEach((F, k) => { const i = n === 'cityb1' ? k : 2; SU.nbFarB.value[i].set(F[0], F[1], F[2], F[3]); SU.nbFarM.value[i].set(F[4], F[5], F[6], m.y); SU.nbFarC.value[i].set(F[7], F[8], F[9]); });
    }).catch(e => console.warn('[slice]', n, e.message));
  }
  _dist(b, m) {
    if (!m || b.level !== m.level) return 1e9;
    const D = ([x0, z0, x1, z1]) => Math.hypot(Math.max(x0 - b.x, 0, b.x - x1), Math.max(z0 - b.z, 0, b.z - z1)); return m.box2 ? Math.min(D(m.box), D(m.box2)) : D(m.box);
  }
  // reflections: a photo is fetched when the player comes within reach, and dropped again behind them
  async _probe(p) {
    p.state = 1; const m = this.meta, size = m.cubes.includes(this.env.size) ? this.env.size : m.cubes[m.cubes.length - 1];
    try {
      const d = new Uint32Array(await bin(`${BASE}${this.name}/cube${p.i}_${size}.bin?v=${m.v}`)), n = size * size; if (this.meta !== m || p.state !== 1) return;
      const faces = [0, 1, 2, 3, 4, 5].map(k => { const t = setup(new THREE.DataTexture(d.subarray(k * n, k * n + n), size, size), true); t.onUpdate = null; return t; });
      const c = setup(new THREE.CubeTexture(faces), true); c.onUpdate = null; c.flipY = false; c.colorSpace = THREE.LinearSRGBColorSpace; p.cube = c; p.state = 2;
    } catch (e) { console.warn('[slice] probe', e.message); p.state = 3; }
  }
  async _load() {
    this.state = 'loading';
    const M = this.meta, dir = `${BASE}${this.name}/`, small = this.env.size < 128 && M.small, m = small ? { ...M, ...M.small } : M, pre = small ? 's_' : '';
    try {
      if (BAKE) {
        const [f, a, b, c] = await Promise.all(['floor', 'vol0', 'vol1', 'ceil'].map(n => bin(dir + pre + n + '.bin?v=' + m.v)));
        const [nx, nz, ny] = m.vol;
        this.tex = [setup(new THREE.DataTexture(new Uint32Array(f), m.floor[0], m.floor[1]), true),
          setup(new THREE.Data3DTexture(new Uint32Array(a), nx, nz, ny), true), setup(new THREE.Data3DTexture(new Uint8Array(b), nx, nz, ny), false),
          setup(new THREE.DataTexture(new Uint32Array(c), m.ceil[0], m.ceil[1]), true)];
        SU.nbSF.value = this.tex[0]; SU.nbS0.value = this.tex[1]; SU.nbS1.value = this.tex[2]; SU.nbSC.value = this.tex[3];
        SU.nbSBox.value.set(...m.box); SU.nbSG.value.set(...(m.grace || [0, 0, 0, 0])); SU.nbSHole.value.set(...(m.hole || [1e6, 0, 0])); SU.nbSY.value.set(m.y, m.h, 0, (m.axis === 'z' ? 1 : 0) + (m.pit ? 2 : 0)); SU.nbSX.value.x = 0;      // pit: track beds below the floor take the light of the lowest cells
        if (m.open) { const Q = this.ctx.engine.quality; SU.nbSX.value.set(1, Q.shadows ? Q.shadowRange || 48 : 0, m.off, small ? 1 : 0); SU.nbSB2.value.set(...m.box2); SU.nbSA.value.set(1 / m.atlas[0], 1 / m.atlas[1], m.u2, 0); }
        this.stats.bytes += f.byteLength + a.byteLength + b.byteLength + c.byteLength;
      }
      if (REFL && m.probes) {
        this.probes = m.probes.map((p, i) => ({ i, pos: p.pos, ref: p.ref, box: p.box, name: `${this.name}${i}`, state: 0, cube: null }));
      }
      this.state = 'on';
    } catch (e) { console.warn('[slice] not loaded, keeping the normal light field:', e.message); this.state = 'failed'; }
  }
  _free() {
    SU.nbSF.value = SU.nbSC.value = d2; SU.nbS0.value = SU.nbS1.value = d3; SU.nbSY.value.z = 0; SU.nbPrPos.value.w = 0;
    for (const t of this.tex || []) t.dispose(); this.tex = null;
    for (const p of this.probes || []) { p.state = 0; if (p.cube) p.cube.dispose(); this.env.dropLocal(p.name); } this.probes = null; this.cur = null;
    this.stats.bytes = 0; this.on = 0; this.state = 'off';
  }
  // how much of the moving highlights of lamps is left (sites.json: pool)
  pool() { const q = this.meta && this.meta.pool != null ? this.meta.pool : 1; return 1 - (1 - q) * SU.nbPrPos.value.w; }
  // returns the env map to use instead of the zone's generic one, or null
  update(dt, b) {
    if (this.state === 'failed') return null;
    if (this.state === 'off') {      // the nearest stretch on this floor
      let best = null, bd = NEAR; for (const n in this.metas) { const d = this._dist(b, this.metas[n]); if (d < bd) { bd = d; best = n; } }
      if (best) { this.name = best; this.meta = this.metas[best]; this._load(); } return null;
    }
    if (this.state !== 'on') return null;
    const own = this._dist(b, this.meta);
    if (own > FAR || own > 3 && Object.values(this.metas).some(m => m !== this.meta && this._dist(b, m) === 0)) { this._free(); return null; }      // far away, or inside the next one
    if (BAKE) { this.on = Math.min(1, this.on + dt / 0.6); SU.nbSY.value.z = this.on; if (this.meta.open) SU.nbSX.value.x = Math.max(0.02, this.U.nbSky.value.y / this.meta.sky); }
    if (!this.probes) return null;
    // reflections: the nearest probe while inside, with a margin so that it does not flip back and forth
    const m = this.meta, P = this.probes;
    const bx = m.open ? m.box2 : m.box, ax = m.axis === 'z' && !m.open ? 1 : 0, at = ax ? b.z : b.x, cr = m.open ? m.box2 : m.corridor, D = (p) => Math.abs(p.pos[ax * 2] - at) + (p.box ? Math.abs(p.pos[2 - ax * 2] - (ax ? b.x : b.z)) : 0);
    // a side room (court, passage) has photos of its own, used only inside it
    const hit = (q) => q && b.x > q[0] - 0.3 && b.x < q[2] + 0.3 && b.z > q[1] - 0.3 && b.z < q[3] + 0.3, room = P.some(p => p.state === 2 && hit(p.box)), fits = (p) => room ? hit(p.box) : !p.box;
    const inside = b.level === m.level && at > bx[ax] - 2 && at < bx[ax + 2] + 2 && (m.open ? b.z > cr[1] - 1 && b.z < cr[3] + 3 : P.some(p => hit(p.box)) || (ax ? b.x > cr[0] - 10 && b.x < cr[2] + 10 : b.z > cr[1] - 10 && b.z < cr[3] + 8));
    for (const p of P) { const d = D(p); if ((d < 22 || hit(p.box)) && !p.state) this._probe(p); else if (d > 34 && !hit(p.box) && p.state === 2 && p !== this.cur) { this.env.dropLocal(p.name); if (!this.env.maps[p.name]) { p.cube.dispose(); p.cube = null; p.state = 0; } } }
    if (!inside) { this.cur = null; SU.nbPrPos.value.w = Math.max(0, SU.nbPrPos.value.w - dt / 1.6); return null; }
    let best = this.cur && fits(this.cur) ? this.cur : null;
    for (const p of P) if (p.state === 2 && fits(p) && (!best || D(p) < D(best) - 0.8)) best = p;
    if (!best) return null;
    if (best !== this.cur) {
      if (!this.env.maps[best.name]) this.env.addLocal(best.name, best.cube, best.ref);
      this.cur = best;
    }
    const c = cr;      // (an open-air site has photos in its hall only)
    const R = m.reach || 16;      // half the length of hall one photo stands for: its end shows as a line on a polished floor
    SU.nbPrPos.value.set(best.pos[0], best.pos[1], best.pos[2], Math.min(1, SU.nbPrPos.value.w + dt / 1.6));
    const q = best.pos, H = m.y + (m.open ? 5 : m.top || 3.6);
    if (best.box) { const B = best.box; SU.nbPrMin.value.set(B[0], m.y - 0.05, B[1]); SU.nbPrMax.value.set(B[2], m.y + (B[4] || 4), B[3]); }
    else if (ax) { SU.nbPrMin.value.set(c[0], m.y - 0.05, q[2] - R); SU.nbPrMax.value.set(c[2], H, q[2] + R); } else { SU.nbPrMin.value.set(q[0] - R, m.y - 0.05, c[1]); SU.nbPrMax.value.set(q[0] + R, H, c[3]); }
    return best.name;
  }
}
