// =============================================================================
// ?look=glass: panes as a real shop window shows them.
//
// The old panes were a lit pale blue sheet at 16% opacity: a grey film over every interior (worst on phones, which blend finished screen
// colours), and as slightly metallic mirrors they threw the ceiling lamps back as pale rectangles. A clean pane has no colour of its own:
// seen face-on you look straight through, towards the edge of a grazing look it turns into a mirror. So only the reflection is added,
// and the room behind dims just as far as the pane mirrors.
//
// Phones: shop_glaze also carries the lamps (env_glow) and the raised names (shop_letters) of the same shops, one mesh instead of three.
// The uv says which it is: names have theirs in 0..1, lamps and glass lie outside (mergeGlaze).
// =============================================================================
import * as THREE from 'three';
import { look } from '../core/params.js?v=641bf13';

export const GLASS = look('glass');
const SIGNS = { value: null }, LAMP = -4, PANE = -2;

// tint: how much the pane itself hides face-on; screen: drawn straight to the display (no HDR picture), where light does not add up linearly: there the
// reflection blends towards pale grey, so that a pale wall behind the pane stays as pale as it is
export function glassMaterial(name, { tint = 0.02, glaze = false, screen = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.09, metalness: 0, transparent: true, opacity: 1, depthWrite: false, side: THREE.DoubleSide, vertexColors: glaze, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  m.name = name; m.forceSinglePass = true; m.userData.nbReflect = 0;      // a flat pane needs no second pass for its back
  const FOG = `#ifdef USE_FOG
  { 
  #ifdef FOG_EXP2
    float gf = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    float gf = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor * gl_FragColor.a, gf ); }
#endif`;
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', /* glsl */`
  float gv = 1.0 - saturate( abs( dot( normal, normalize( vViewPosition ) ) ) ), gf5 = gv * gv; gf5 *= gf5 * gv;
  // both faces of the pane mirror. What they mirror is the room on the viewer's side: never brighter than a pale wall in the same light (the
  // environment picture knows only one bright hall), and lamps straight ahead stay faint, the eye looks past them
  float gF = 0.07 + 0.8 * gf5;
  vec3 gMax = nbE * RECIPROCAL_PI * ${screen ? '0.35' : '0.6'} * gF;
  outgoingLight = totalSpecular * mix( 0.35, 1.0, smoothstep( 0.1, 0.8, gv ) );
${screen ? '  outgoingLight = mix( outgoingLight, vec3( dot( outgoingLight, vec3( 0.2126, 0.7152, 0.0722 ) ) ), 0.7 );\n' : ''}  outgoingLight = outgoingLight * gMax / ( outgoingLight + gMax + 1e-5 ) * 1.6;
  diffuseColor.a = ${tint.toFixed(3)} + 0.7 * gf5;
#include <opaque_fragment>`).replace('#include <colorspace_fragment>', '#include <colorspace_fragment>\n' + (screen ? '{ float gs = max( gl_FragColor.r, max( gl_FragColor.g, gl_FragColor.b ) ); gl_FragColor.rgb *= 0.35 + 0.5 * gs; gl_FragColor.a = max( gl_FragColor.a, min( 1.0, gs * ( 0.35 + 0.5 * gs ) * 1.3 ) ); }' : ''))
      .replace('#include <fog_fragment>', FOG).replace('mix( gl_FragColor.rgb, fogColor, ( 1.0 - nbK )', 'mix( gl_FragColor.rgb, fogColor * gl_FragColor.a, ( 1.0 - nbK )');
    if (glaze) {      // last: its text holds the same includes
      s.uniforms.glSigns = SIGNS;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGl;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGl = uv;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vGl;\nuniform sampler2D glSigns;').replace('#include <logdepthbuf_fragment>', /* glsl */`
  if ( vGl.x < ${(LAMP + 1).toFixed(1)} || vGl.x > ${(PANE + 1).toFixed(1)} ) {
    if ( ! gl_FrontFacing ) discard;
    float ga = 1.0;
    if ( vGl.x > ${(PANE + 1).toFixed(1)} ) { float sd = texture2D( glSigns, vGl ).r, sw = clamp( fwidth( sd ) * 0.8, 0.02, 0.45 ); ga = smoothstep( 0.47 - sw, 0.47 + sw, sd ); if ( ga < 0.02 ) discard; }
    gl_FragColor = vec4( vColor.rgb, 1.0 );
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor = vec4( gl_FragColor.rgb * ga, ga );
    ${FOG}
    return;
  }
#include <logdepthbuf_fragment>`);
    }
  };
  return m;
}

export function defineGlass(M, low) {      // low is a question: the answer is not known yet when the materials are listed
  if (!GLASS) return;
  const D = (n, o) => M.define(n, () => glassMaterial(n, { screen: low(), ...o }));
  D('env_glass', {}); D('env_glass_case', { tint: 0.03 }); D('shop_glaze', { glaze: true });
}

// before a phone's shop batch is built: glass, lamps and names into one list. Lamps first, names over them, glass last
export function mergeGlaze(gb, signs) {
  if (!GLASS) return gb;
  const L = gb.lists, src = [['env_glow', LAMP], ['shop_letters', 0], ['env_glass', PANE], ['env_glass_case', PANE]].filter(([n]) => L.has(n) && L.get(n).p.length && (n !== 'shop_letters' || signs));
  if (!src.length) return gb; if (signs) SIGNS.value = signs.tex;
  const o = { p: [], n: [], uv: [], c: [], hasC: true };
  for (const [n, f] of src) {
    const l = L.get(n), k = l.p.length / 3; L.delete(n);
    for (let i = 0; i < l.p.length; i++) { o.p.push(l.p[i]); o.n.push(l.n[i]); o.c.push(l.hasC ? l.c[i] : 1); }
    for (let i = 0; i < k; i++) if (f) o.uv.push(f, 0); else o.uv.push(l.uv[2 * i], l.uv[2 * i + 1]);
  }
  L.set('shop_glaze', o); return gb;
}
