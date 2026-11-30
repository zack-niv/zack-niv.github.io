// =============================================================================
// v24: distance dissolve ("things dissolve, they never pop").
//
// Everything the visibility governor can switch off by distance (chunk props, shop fronts, signs, boards, the arch shell,
// the crowd) used to pop on / off at its limit. Now each such material discards a screen-door dither share of its
// fragments that grows from 0 at `start` to 100 % at `end` metres of view distance, and the governor only switches an
// object off when ALL of it lies beyond `end`. No transparency, no sorting, no extra draw calls, no per-object clones: the
// patch is injected centrally by render/lighting/inject.js (the one material hook every lit material already goes
// through), into materials that visibility.js / npc/render.js MARK (opt-in: sky, skyline, street, parks, vegetation and
// trains manage their own distance and must not dissolve).
//
//   FADE.d  detail class  (props, shop fronts, signs, boards, kit)          x start, y end (m)   set by Visibility.update
//   FADE.s  shell class   (floors, walls, ceilings, lights; SHELL_RE)       x start, y end (m)   set by Visibility.update
//   FADE.p  people class  (far crowd instances)                             x start, y end (m)   set by CrowdRenderer.update
//
// The uniform OBJECT is chosen per material in onBeforeCompile (which three calls once per material), so materials of all
// classes share the same shader program: one extra program variant per feature set, not three.
// Noise: interleaved gradient noise on gl_FragCoord (Jimenez): fixed per pixel, so a still picture is a still picture.
// ?nofade restores v23 exactly (nothing is marked, the hook adds nothing, the governors use the old limits).
// =============================================================================
import * as THREE from 'three';
import { params } from '../core/params.js?v=e3de39b';

export const FADE_ON = !params.has('nofade');
export const INT_ON = FADE_ON && !params.has('noint');   // ?noint: shop interiors share the detail class (the first v24 build), for before / after pictures
// x start, y end (m), z vertical weight of the distance (1 = true distance; the interior classes use 3, the same as world/shops.js's hide rule dy * 3)
const far = (z = 1) => ({ value: new THREE.Vector3(1e6, 1e6 + 1, z) });   // "never fades" until a governor sets real numbers
export const FADE = { d: far(), s: far(), p: far(), i0: far(3), i1: far(3), i2: far(3), n: far() };
export const setFade = (cls, a, b) => { const v = FADE[cls].value; v.x = a; v.y = b; };

const VS_PARS = 'varying vec3 vNbMv;';
const FS_PARS = 'varying vec3 vNbMv;\nuniform vec3 nbFade;';
// ?fadehaze=<0..1>: how far the pixels that survive the dither are also pulled to the haze colour at the far end of the band (0 = dither only)
export const FADE_HAZE = params.has('fadehaze') ? Math.max(0, Math.min(1, +params.get('fadehaze') || 0)) : 0.35;
const FS_BODY = /* glsl */`
vec3 nbW = ( vec4( vNbMv, 0.0 ) * viewMatrix ).xyz;
float nbDist = nbFade.z > 1.5 ? length( vec3( nbW.x, nbW.y * nbFade.z, nbW.z ) ) : length( vNbMv );
float nbK = 1.0 - smoothstep( nbFade.x, nbFade.y, nbDist );
if ( nbK < 0.999 ) {
  float nbN = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  if ( nbN >= nbK ) discard;
}
`;
const FS_FOG = /* glsl */`
#ifdef USE_FOG
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, ( 1.0 - nbK ) * ${FADE_HAZE.toFixed(3)} );
#endif
`;

// Every plain lit / basic material whose program key is the shared prototype key gets the dissolve code in its shader, marked or not (unmarked ones
// read the 'n' range, which never fades): marked and unmarked materials with the same features then share ONE program, so v24 compiles no more
// programs than v23. Materials with a builder-set cache key only get it once marked (their key is wrapped at that moment).
const plain = (m) => !!(m && m.userData && (m.isMeshStandardMaterial || m.isMeshBasicMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial));
const ownKey = (m) => Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey');

// A material is marked with the KIND of use that needs the dissolve; the class that sets its range follows from all kinds seen so far
// (the same library material can be used by several chunk types, and its range must match the strictest cull that can hide it):
//   'S' shell: the material is on the shell list (floors, walls, ceilings, lights): hidden only beyond the shell distance  -> class s
//   'D' detail: used by a normal chunk (props, shop fronts, signs, kit): hidden at the detail distance                      -> class d
//   'B' structure: used by a very wide chunk (track / platform structure), which is culled at the shell distance             -> class s, unless also D
//   'P' people: far crowd instances                                                                                         -> class p
//   'I0','I1','I2' interior: the per-material variant a shop interior of that radius bucket uses (inject.js interiorVariant); fades before the interior's own hide distance -> class i0..i2
// The shader reads its range through a getter on material.userData.nbFade, so a class that changes later needs no recompile.
// interior radius buckets: r <= 8 / <= 12 / larger (max 15.5): each has its own end, far - bucket radius, so its nearest point is already gone when world/shops.js hides it (centre `far` away)
export const INT_RMAX = [8, 12, 15.5];
export const intBucket = (r) => (r <= INT_RMAX[0] ? 0 : r <= INT_RMAX[1] ? 1 : 2);
const CLASS = (f) => (f & 8 ? 'p' : f & 16 ? 'i0' : f & 32 ? 'i1' : f & 64 ? 'i2' : f & 1 ? 's' : f & 2 ? 'd' : 's');
export function markFade(m, kind) {
  if (!FADE_ON || !m || !m.userData) return false;
  if (!(m.isMeshStandardMaterial || m.isMeshBasicMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial)) return false;
  const bit = kind === 'S' ? 1 : kind === 'D' ? 2 : kind === 'P' ? 8 : kind === 'I0' ? 16 : kind === 'I1' ? 32 : kind === 'I2' ? 64 : 4;
  const had = m.userData.nbFlags || 0;
  if (had & bit) return false;
  m.userData.nbFlags = had | bit;
  m.userData.nbFade = CLASS(m.userData.nbFlags);
  if (had) return false;   // already had a program variant with the dissolve
  // a material with its own program cache key (instance property, set by a builder) never sees the prototype key: append ours
  if (Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey') && !m.userData.nbKeyWrapped) {
    m.userData.nbKeyWrapped = true;
    const f = m.customProgramCacheKey;
    m.customProgramCacheKey = function () { return f.call(this) + '|nbf'; };
  }
  if (ownKey(m)) m.needsUpdate = true;   // its key just changed; prototype-key materials had the dissolve code from the start
  return true;
}
export function fadeKey(m) { return FADE_ON && plain(m) ? '|nbf' : ''; }

// called from the material hook (before the builder's own onBeforeCompile); leaves the shader alone when it cannot be done safely
export function fadePatch(m, sh) {
  const cls = FADE_ON && plain(m) && (m.userData.nbFade || (ownKey(m) ? null : 'n'));
  if (!cls) return;
  let vs = sh.vertexShader, fs = sh.fragmentShader;
  if (!vs.includes('#include <common>') || !vs.includes('#include <project_vertex>') || !fs.includes('#include <common>') || !fs.includes('#include <clipping_planes_fragment>')) return;
  vs = vs.replace('#include <common>', '#include <common>\n' + VS_PARS).replace('#include <project_vertex>', '#include <project_vertex>\nvNbMv = mvPosition.xyz;');
  fs = fs.replace('#include <common>', '#include <common>\n' + FS_PARS).replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + FS_BODY);
  if (FADE_HAZE > 0 && fs.includes('#include <fog_fragment>')) fs = fs.replace('#include <fog_fragment>', '#include <fog_fragment>\n' + FS_FOG);
  sh.vertexShader = vs; sh.fragmentShader = fs;
  sh.uniforms.nbFade = { get value() { return (FADE[m.userData.nbFade || 'n'] || FADE.n).value; } };
}
