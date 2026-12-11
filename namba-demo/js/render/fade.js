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
import { params } from '../core/params.js?v=0fc69ff';

export const FADE_ON = !params.has('nofade');
// ?noint: shop interiors appear and vanish instantly (v23); without it they dissolve in and out over time (see world/shops.js)
export const INT_ON = FADE_ON && !params.has('noint');
// x start, y end (m); z < 0 = constant mode: x is the share of fragments kept (0..1), used by the interior slots (a shown interior is solid at every distance, it only fades over TIME)
const far = (z = 1) => ({ value: new THREE.Vector3(1e6, 1e6 + 1, z) });   // "never fades" until a governor sets real numbers
export const FADE = { d: far(), s: far(), p: far(), n: far(), i0: far(-1), i1: far(-1), i2: far(-1), i3: far(-1) };
export const INT_SLOTS = 4;
export const setFade = (cls, a, b) => { const v = FADE[cls].value; v.x = a; v.y = b; };
export const setSlot = (k, a) => { const v = FADE['i' + k].value; v.x = a; v.y = 0; };

const VS_PARS = 'varying vec3 vNbMv;';
const FS_PARS = 'varying vec3 vNbMv;\nuniform vec3 nbFade;';
// ?fadehaze=<0..1>: how far the pixels that survive the dither are also pulled to the haze colour at the far end of the band (0 = dither only)
export const FADE_HAZE = params.has('fadehaze') ? Math.max(0, Math.min(1, +params.get('fadehaze') || 0)) : 0.35;
const FS_BODY = /* glsl */`
float nbK = nbFade.z < 0.0 ? nbFade.x : 1.0 - smoothstep( nbFade.x, nbFade.y, length( vNbMv ) );
if ( nbK < 0.999 ) {
  float nbN = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  if ( nbN >= nbK ) discard;
}
`;
const FS_FOG = /* glsl */`
#ifdef USE_FOG
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, ( 1.0 - nbK ) * ( nbFade.z < 0.0 ? 0.0 : ${FADE_HAZE.toFixed(3)} ) );
#endif
`;

// Every plain lit / basic material whose program key is the shared prototype key gets the dissolve code in its shader, marked or not (unmarked ones
// read the 'n' range, which never fades): marked and unmarked materials with the same features then share ONE program, so v24 compiles no more
// programs than v23. This includes materials with a builder-set cache key (env_*, crowd, trains ...): a marked-only dissolve gave each env_* material
// two programs (marked and unmarked users, e.g. the depachika halls), +4 at load.
const plain = (m) => !!(m && m.userData && (m.isMeshStandardMaterial || m.isMeshBasicMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial));

// A material is marked with the KIND of use that needs the dissolve; the class that sets its range follows from all kinds seen so far
// (the same library material can be used by several chunk types, and its range must match the strictest cull that can hide it):
//   'S' shell: the material is on the shell list (floors, walls, ceilings, lights): hidden only beyond the shell distance  -> class s
//   'D' detail: used by a normal chunk (props, shop fronts, signs, kit): hidden at the detail distance                      -> class d
//   'B' structure: used by a very wide chunk (track / platform structure), which is culled at the shell distance             -> class s, unless also D
//   'P' people: far crowd instances                                                                                         -> class p
// Interior variants are FIXED (userData.nbFixed): inject.js interiorVariant gives them the class 'n' (solid) or 'i0'..'i3' (a time-fade slot) for good.
// The shader reads its range through a getter on material.userData.nbFade, so a class that changes later needs no recompile.
const CLASS = (f) => (f & 8 ? 'p' : f & 1 ? 's' : f & 2 ? 'd' : 's');
export function markFade(m, kind) {
  if (!FADE_ON || !m || !m.userData) return false;
  if (!(m.isMeshStandardMaterial || m.isMeshBasicMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial)) return false;
  if (m.userData.nbFixed) return false;
  const bit = kind === 'S' ? 1 : kind === 'D' ? 2 : kind === 'P' ? 8 : 4;
  const had = m.userData.nbFlags || 0;
  if (had & bit) return false;
  m.userData.nbFlags = had | bit;
  m.userData.nbFade = CLASS(m.userData.nbFlags);
  if (had) return false;   // already had a program variant with the dissolve
  return true;   // nothing to recompile: every plain material has the dissolve code from the start (see fadePatch)
}
// a fixed class (interior variants): never changed by markFade
export function fixFade(m, cls) {
  m.userData.nbFixed = true; m.userData.nbFade = cls;
}
export function fadeKey(m) { return FADE_ON && plain(m) ? '|nbf' : ''; }

// called from the material hook (before the builder's own onBeforeCompile); leaves the shader alone when it cannot be done safely
export function fadePatch(m, sh) {
  const cls = FADE_ON && plain(m) && (m.userData.nbFade || 'n');
  if (!cls) return;
  let vs = sh.vertexShader, fs = sh.fragmentShader;
  if (!vs.includes('#include <common>') || !vs.includes('#include <project_vertex>') || !fs.includes('#include <common>') || !fs.includes('#include <clipping_planes_fragment>')) return;
  vs = vs.replace('#include <common>', '#include <common>\n' + VS_PARS).replace('#include <project_vertex>', '#include <project_vertex>\nvNbMv = mvPosition.xyz;');
  fs = fs.replace('#include <common>', '#include <common>\n' + FS_PARS).replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + FS_BODY);
  if (FADE_HAZE > 0 && fs.includes('#include <fog_fragment>')) fs = fs.replace('#include <fog_fragment>', '#include <fog_fragment>\n' + FS_FOG);
  sh.vertexShader = vs; sh.fragmentShader = fs;
  sh.uniforms.nbFade = { get value() { return (FADE[m.userData.nbFade || 'n'] || FADE.n).value; } };
}
