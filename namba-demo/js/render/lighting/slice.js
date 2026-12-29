// =============================================================================
// ?look=bake / ?look=refl: pre-calculated light and real reflections for a stretch of the world.
//
//   assets/bake/<name>/  floor.bin  irradiance on the floor, 5 cm texels (soft shadows, light pools)
//                        ceil.bin   the same for the ceiling, 20 cm
//                        vol0/1.bin light volume, 25 cm cells: colour + main direction, for walls, furniture, props AND people
//                        cube<N>_<size>.bin  what the room looks like from probe N (HDR), for reflections
//   made by assets/bake/tools (dump.js exports the running game, bake.py traces it, probes.js photographs it).
//
// Everything is looked up by world position, so no geometry changes, no lightmap UVs, and things that move are lit too.
// Loaded when the player comes near, released when far. Until then (and outside the box) the normal light field applies.
// =============================================================================
import * as THREE from 'three';
import { look } from '../../core/params.js?v=6e9dec5';

export const BAKE = look('bake'), REFL = look('refl');
const BASE = new URL('../../../assets/bake/', import.meta.url).href;
const SLICES = ['walk'];
const NEAR = 60, FAR = 110;      // m from the box: load / release

const d3 = (() => { const t = new THREE.Data3DTexture(new Uint8Array(4), 1, 1, 1); t.needsUpdate = true; return t; })();
const d2 = (() => { const t = new THREE.DataTexture(new Uint8Array(4), 1, 1); t.needsUpdate = true; return t; })();
export const SU = {
  nbS0: { value: d3 }, nbS1: { value: d3 }, nbSF: { value: d2 }, nbSC: { value: d2 },
  nbSBox: { value: new THREE.Vector4(0, 0, 0, 0) },     // x0, z0, x1, z1
  nbSY: { value: new THREE.Vector4(0, 1, 0, 0) },       // floor y, height, on (0..1), -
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
// irradiance for normal n at world position p (rgb) and how much of it to use (a)
vec4 nbSlice( vec3 p, vec3 n ) {
  if ( nbSY.z <= 0.0 ) return vec4( 0.0 );
  vec2 e = min( p.xz - nbSBox.xy, nbSBox.zw - p.xz );
  float h = p.y - nbSY.x;
  if ( e.x <= 0.0 || e.y <= 0.0 || h < -0.1 || h > nbSY.y + 0.25 ) return vec4( 0.0 );
  float w = nbSY.z * smoothstep( 0.0, 2.5, e.x ) * smoothstep( 0.0, 0.6, e.y );
  vec2 d = nbSBox.zw - nbSBox.xy;
  if ( n.y > 0.8 && h < 0.04 ) return vec4( texture2D( nbSF, ( p.xz - nbSBox.xy ) / d ).rgb, w );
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
  vec4 S = nbS;
  S.rgb *= vec3( 1.10, 1.16, 1.26 );   // the camera: a little lift, and white balance for the warm bounce that the old light never had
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
    this.name = SLICES[0];
    fetch(`${BASE}${this.name}/bake.json`).then(r => r.json()).then(m => { this.meta = m; }).catch(e => console.warn('[slice]', e.message));
  }
  _dist(b) {
    const m = this.meta; if (!m || b.level !== m.level) return 1e9;
    const [x0, z0, x1, z1] = m.box; return Math.hypot(Math.max(x0 - b.x, 0, b.x - x1), Math.max(z0 - b.z, 0, b.z - z1));
  }
  async _load() {
    this.state = 'loading';
    const m = this.meta, dir = `${BASE}${this.name}/`;
    try {
      if (BAKE) {
        const [f, a, b, c] = await Promise.all(['floor', 'vol0', 'vol1', 'ceil'].map(n => bin(dir + n + '.bin?v=' + m.v)));
        const [nx, nz, ny] = m.vol;
        this.tex = [setup(new THREE.DataTexture(new Uint32Array(f), m.floor[0], m.floor[1]), true),
          setup(new THREE.Data3DTexture(new Uint32Array(a), nx, nz, ny), true), setup(new THREE.Data3DTexture(new Uint8Array(b), nx, nz, ny), false),
          setup(new THREE.DataTexture(new Uint32Array(c), m.ceil[0], m.ceil[1]), true)];
        SU.nbSF.value = this.tex[0]; SU.nbS0.value = this.tex[1]; SU.nbS1.value = this.tex[2]; SU.nbSC.value = this.tex[3];
        SU.nbSBox.value.set(...m.box); SU.nbSY.value.set(m.y, m.h, 0, 0);
        this.stats.bytes += f.byteLength + a.byteLength + b.byteLength + c.byteLength;
      }
      if (REFL && m.probes) {
        const size = m.cubes.includes(this.env.size) ? this.env.size : m.cubes[m.cubes.length - 1];
        this.probes = await Promise.all(m.probes.map(async (p, i) => {
          const d = new Uint32Array(await bin(`${dir}cube${i}_${size}.bin?v=${m.v}`)), n = size * size;
          const faces = [0, 1, 2, 3, 4, 5].map(k => { const t = setup(new THREE.DataTexture(d.subarray(k * n, k * n + n), size, size), true); t.onUpdate = null; return t; });
          const c = setup(new THREE.CubeTexture(faces), true); c.onUpdate = null; c.flipY = false; c.colorSpace = THREE.LinearSRGBColorSpace;
          return { cube: c, pos: p.pos, ref: p.ref, name: `local${i}` };
        }));
      }
      this.state = 'on';
    } catch (e) { console.warn('[slice] not loaded, keeping the normal light field:', e.message); this.state = 'failed'; }
  }
  _free() {
    SU.nbSF.value = SU.nbSC.value = d2; SU.nbS0.value = SU.nbS1.value = d3; SU.nbSY.value.z = 0; SU.nbPrPos.value.w = 0;
    for (const t of this.tex || []) t.dispose(); this.tex = null;
    for (const p of this.probes || []) { p.cube.dispose(); this.env.dropLocal(p.name); } this.probes = null;
    this.stats.bytes = 0; this.on = 0; this.state = 'off';
  }
  // returns the env map to use instead of the zone's generic one, or null
  update(dt, b) {
    if (!this.meta || this.state === 'failed') return null;
    const d = this._dist(b);
    if (this.state === 'off') { if (d < NEAR) this._load(); return null; }
    if (this.state !== 'on') return null;
    if (d > FAR) { this._free(); return null; }
    if (BAKE) { this.on = Math.min(1, this.on + dt / 0.6); SU.nbSY.value.z = this.on; }
    if (!this.probes) return null;
    // reflections: the nearest probe while inside, with a margin so that it does not flip back and forth
    const m = this.meta, P = this.probes;
    const inside = b.level === m.level && b.x > m.box[0] - 2 && b.x < m.box[2] + 2 && b.z > m.corridor[1] - 10 && b.z < m.corridor[3] + 8;
    if (!inside) { this.cur = null; SU.nbPrPos.value.w = Math.max(0, SU.nbPrPos.value.w - dt / 1.6); return null; }
    let best = this.cur; const D = (p) => Math.abs(p.pos[0] - b.x);
    for (const p of P) if (!best || D(p) < D(best) - 0.8) best = p;
    if (best !== this.cur) {
      if (!this.env.maps[best.name]) this.env.addLocal(best.name, best.cube, best.ref);
      this.cur = best;
    }
    const c = m.corridor;
    SU.nbPrPos.value.set(best.pos[0], best.pos[1], best.pos[2], Math.min(1, SU.nbPrPos.value.w + dt / 1.6));
    SU.nbPrMin.value.set(best.pos[0] - 16, m.y - 0.05, c[1]); SU.nbPrMax.value.set(best.pos[0] + 16, m.y + 3.6, c[3]);
    return best.name;
  }
}
