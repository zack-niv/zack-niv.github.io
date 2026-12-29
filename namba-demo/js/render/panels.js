// =============================================================================
// ?look=esc: escalators and slab edges in satin steel and white panel (materials esc_deck, esc_cladding, esc_cladding_white, esc_landing).
//
// The brushed-steel picture is a strong streak map: on a deck seen along its length it glitters like chrome. A real deck is satin:
// one calm sheet, its light changing slowly, and a fine joint where the next sheet begins. Both are drawn here from one coordinate:
// the mesh gives metres (u along the flight, v across), so no texture and nothing to tile.
// =============================================================================
import * as THREE from 'three';
import { look } from '../core/params.js?v=95e199a';

// ?look=depth, Namba Parks 2F-5F: a flight's side gets darker towards the floor and its underside where it comes down to it
const SHADE = !look('depth') ? '' : /* glsl */`
  { vec3 w = ( ( vec4( - vViewPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz; float ny = ( vec4( normalize( vNormal ), 0.0 ) * viewMatrix ).y, y = w.y - 6.0 * floor( w.y / 6.0 );
    if ( w.y > 6.0 && w.y < 30.0 && abs( w.x + 1.0 ) < 5.0 && abs( w.z - 257.0 ) < 43.0 ) diffuseColor.rgb *= ny < -0.3 ? 0.5 + 0.5 * smoothstep( 0.0, 3.4, y ) : 1.0 - 0.42 * exp( - y * 1.1 ); }`;
// color, roughness, metalness; pitch = metres between two joints, gap = width of a joint, grain = how strongly the brushing shows
export function panelMaterial(name, { color, rough, metal, pitch = 1.5, gap = 0.005, grain = 0, dark = 0.16 }) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }); m.name = name; m.userData.nbReflect = 0;
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPn = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vPn;\nfloat pnR = 0.0;\nfloat pnHash( float n ) { return fract( sin( n * 91.345 ) * 47453.55 ); }')
      .replace('#include <map_fragment>', /* glsl */`{
  float u = vPn.x / ${pitch.toFixed(3)}, i = floor( u ), d = min( u - i, 1.0 - u + i ) * ${pitch.toFixed(3)}, fw = max( fwidth( vPn.x ), 1e-4 );
  // a joint thinner than a pixel fades instead of breaking up into dashes
  float j = ( 1.0 - smoothstep( ${(gap * 0.5).toFixed(4)}, ${(gap * 0.5).toFixed(4)} + fw, d ) ) * min( 1.0, ${(gap * 1.6).toFixed(4)} / ( ${gap.toFixed(4)} + fw ) );
  float h = pnHash( i + 3.0 ); diffuseColor.rgb *= ( 0.975 + 0.05 * h ) * mix( 1.0, ${dark.toFixed(2)}, j ); pnR = 0.05 * ( h - 0.5 ) + 0.3 * j;
  ${grain ? `{ float g = pnHash( floor( vPn.y * 700.0 ) ) - 0.5, a = 1.0 - smoothstep( 0.0004, 0.0016, fwidth( vPn.y ) ); pnR += ${grain.toFixed(3)} * g * a; diffuseColor.rgb *= 1.0 + 0.10 * g * a; }` : ''}
}${name === 'esc_cladding_white' ? SHADE : ''}`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp( roughnessFactor + pnR, 0.05, 1.0 );');
  };
  return m;
}
export const PANELS = {
  esc_deck: { color: 0x9c9d9d, rough: 0.46, metal: 0.72, pitch: 1.6, grain: 0.10 },              // decks, skirts: satin steel, brushed along the flight
  esc_cladding: { color: 0xa9aaaa, rough: 0.44, metal: 0.62, pitch: 1.2, gap: 0.006 },           // sides down to the floor (stations)
  esc_cladding_white: { color: 0xd9d6cf, rough: 0.58, metal: 0, pitch: 1.5, gap: 0.007, dark: 0.34 },  // sides, undersides and slab edges in the malls: enamelled panel
};
