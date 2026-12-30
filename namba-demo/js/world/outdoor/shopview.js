// =============================================================================
// ?look=canyon: the rooms behind the canyon's painted shop windows. One quad per piece of window as before, but the
// shader looks into a real room (4.6 m deep): shelves on three walls, tables, a floor that mirrors, spots in the ceiling.
// uv = metres along the window, metres above the floor; colour = (room width / 20, kind / 4, seed)
// =============================================================================
import * as THREE from 'three';
import { STU } from './stone.js?v=4e660df';

export function shopViewMaterial() {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true }); m.name = 'parks_shopview';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, STU);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSv; varying vec3 vSp, vSn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSv = uv; vSp = position; vSn = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform highp sampler2DArray nbStC;
varying vec2 vSv; varying vec3 vSp, vSn;
vec3 svH( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) ); q += dot( q, q.yxz + 33.33 ); return fract( ( q.xxy + q.yzz ) * q.zyx ); }
const float SVH = 3.3, SVD = 4.6;
// colour of an article: cloth, ceramics, tins, books - quiet colours, a strong one now and then
vec3 svGoods( vec3 h, float kind ) {
  vec3 a = mix( vec3( 0.62, 0.56, 0.46 ), vec3( 0.16, 0.19, 0.24 ), step( 0.62, h.x ) ); a = mix( a, vec3( 0.40, 0.27, 0.16 ), step( 0.8, h.x ) );
  vec3 b = 0.5 + 0.5 * cos( 6.283 * ( h.y + vec3( 0.0, 0.12, 0.25 ) ) ); b *= b * 0.75;
  return mix( a, b, ( kind < 0.5 ? 0.12 : kind < 1.5 ? 0.3 : kind < 2.5 ? 0.18 : 0.5 ) * step( 0.55, h.z ) ) * ( 0.65 + 0.5 * h.z );
}
// a wall of shelves: u along, v up
vec3 svShelf( vec2 p, float seed, float kind, float px ) {
  float bay = floor( p.x / 1.25 ), u = p.x - bay * 1.25; vec3 hb = svH( vec2( bay, seed ) );
  vec3 wood = mix( vec3( 0.34, 0.23, 0.14 ), vec3( 0.55, 0.52, 0.48 ), step( 0.5, fract( seed * 0.37 ) ) ), wall = vec3( 0.50, 0.46, 0.40 );
  if ( p.y > 2.35 ) return wall * ( 0.75 + 0.25 * smoothstep( 2.35, 2.6, p.y ) );
  if ( hb.x > 0.86 ) return mix( wall, svGoods( hb.zyx, 3.0 ), step( abs( u - 0.62 ), 0.33 ) * step( abs( p.y - 1.5 ), 0.45 ) );      // a picture instead of shelves
  float up = 0.022 + px, H = hb.y > 0.5 ? 0.39 : 0.31, r = floor( p.y / H ), v = p.y - r * H;
  if ( u < up || u > 1.25 - up || v < 0.028 ) return wood * ( v < 0.028 ? 0.9 : 0.6 );
  float w = kind < 0.5 ? 0.29 : kind < 1.5 ? 0.17 : kind < 2.5 ? 0.13 : 0.055; float i = floor( ( u - up ) / w ); vec3 h = svH( vec2( i + bay * 23.0, r + seed * 7.0 ) );
  float hh = ( H - 0.05 ) * ( 0.42 + 0.5 * h.y ), du = ( u - up - i * w ) / w; vec3 back = wood * 0.22;
  if ( v - 0.028 > hh || abs( du - 0.5 ) > 0.36 + 0.1 * h.z || h.x < 0.08 ) return back * ( 0.5 + v / H );
  vec3 c = svGoods( h, kind ); if ( kind < 0.5 ) { float f = floor( ( v - 0.028 ) / 0.05 ); c = svGoods( svH( vec2( i + bay * 23.0 + f * 3.0, r + seed ) ), 0.0 ) * ( 0.7 + 0.3 * smoothstep( 0.0, 0.018, v - 0.028 - f * 0.05 ) ); }      // folded cloth in piles
  return c * ( 0.55 + 0.45 * smoothstep( 0.0, 0.10, H - v ) ) * ( 1.0 - 0.5 * abs( du - 0.5 ) );
}
float svBox( vec3 o, vec3 i, vec3 a, vec3 b, out vec3 n ) { vec3 t0 = ( a - o ) * i, t1 = ( b - o ) * i, mn = min( t0, t1 ), mx = max( t0, t1 ); float e = max( mn.x, max( mn.y, mn.z ) ), x = min( mx.x, min( mx.y, mx.z ) ); n = vec3( equal( mn, vec3( e ) ) ); return e < x && e > 0.0 ? e : 1e5; }
vec3 svRoom( vec3 o, vec3 d, float W, float kind, float seed, bool deep ) {
  vec3 i = 1.0 / ( d + vec3( 1e-5 ) ); float tx = ( d.x > 0.0 ? W - o.x : - o.x ) * i.x, ty = ( d.y > 0.0 ? SVH - o.y : - o.y ) * i.y, tz = ( SVD - o.z ) * i.z, t = min( tx, min( ty, tz ) );
  float best = t; vec3 nb = vec3( 0.0 ), n; float id = - 1.0; float hgt = kind == 2.0 ? 0.74 : 0.86;
  for ( int k = 0; k < 4; k ++ ) { float f = float( k ); vec3 h = svH( vec2( f, seed + 3.0 ) ); float cx = W * ( 0.14 + 0.24 * f ) + ( h.x - 0.5 ) * 0.5, cz = 1.0 + 1.9 * h.y, hw = min( 0.75, W * 0.09 ); float b = svBox( o, i, vec3( cx - hw, 0.0, cz - 0.4 ), vec3( cx + hw, hgt, cz + 0.4 ), n ); if ( b < best ) { best = b; nb = n; id = f; }
    b = svBox( o, i, vec3( cx - hw * 0.7, hgt, cz - 0.22 ), vec3( cx + hw * 0.6, hgt + 0.13 + 0.25 * h.z, cz + 0.2 ), n ); if ( b < best ) { best = b; nb = n; id = f + 10.0; } }
  vec3 p = o + d * best, c; float px = best * 0.0015;
  if ( id >= 10.0 ) { vec3 h = svH( floor( p.xy / vec2( 0.16, 0.09 ) ) + id + seed ); c = svGoods( h, kind ) * ( nb.y > 0.5 ? 1.15 : 0.8 ); }
  else if ( id >= 0.0 ) c = nb.y > 0.5 ? vec3( 0.46, 0.33, 0.21 ) : vec3( 0.26, 0.17, 0.10 ) * ( 0.35 + 0.65 * p.y );
  else if ( best == tz ) c = svShelf( p.xy, seed, kind, px );
  else if ( best == tx ) c = svShelf( p.zy, seed + 5.0, kind, px );
  else if ( d.y > 0.0 ) { vec2 q = abs( fract( vec2( p.x / 1.5, p.z / 1.4 ) ) - 0.5 ) * vec2( 1.5, 1.4 ); float r = length( q ); return vec3( 0.16, 0.145, 0.125 ) + vec3( 5.0, 3.9, 2.6 ) * ( 1.0 - smoothstep( 0.045, 0.06 + px * 2.0, r ) ) + vec3( 0.16, 0.12, 0.08 ) * exp( - r * 5.0 ); }
  else { vec3 w = texture( nbStC, vec3( p.xz * vec2( 0.9, 0.12 ), 6.0 ) ).rgb; c = vec3( 0.36, 0.26, 0.17 ) * ( 0.75 + 0.6 * w.g ) * ( 0.75 + 0.25 * step( 0.012, abs( fract( p.x / 0.14 ) * 0.14 ) ) ); c *= 1.0 - 0.55 * exp( - 3.0 * min( min( p.x, W - p.x ), SVD - p.z ) ); }
  // lamps from above in pools, and daylight that falls in at the window and ends on the floor
  vec2 q = ( fract( vec2( p.x / 1.5, p.z / 1.4 ) ) - 0.5 ) * vec2( 1.5, 1.4 ); float pool = 0.55 + 0.75 * exp( - dot( q, q ) * ( 1.6 + 1.2 * p.y ) ), day = 0.95 * exp( - p.z * 0.9 ) * ( 1.15 - 0.25 * p.y );
  return c * ( vec3( 1.0, 0.82, 0.60 ) * pool * ( best == tz && id < 0.0 ? 1.05 : 0.85 ) * ( 0.7 + 0.3 * smoothstep( 0.0, 1.2, p.y ) ) + vec3( 0.75, 0.86, 1.0 ) * day );
}`)
      .replace('#include <map_fragment>', `{
  vec3 N = normalize( vSn ), T = vec3( N.z, 0.0, - N.x ), D = normalize( vSp - cameraPosition ); vec3 d = vec3( dot( D, T ), D.y, max( 1e-3, - dot( D, N ) ) ), o = vec3( vSv, 0.0 ); float W = vColor.r * 20.0, kind = floor( vColor.g * 4.0 + 0.5 ), seed = floor( vColor.b * 64.0 + 0.5 );
  o.x = clamp( o.x, 0.01, W - 0.01 ); vec3 c = svRoom( o, d, W, kind, seed, true );
  diffuseColor.rgb = c * vec3( 1.0, 0.93, 0.84 ) * 0.95;
}`).replace('#include <color_fragment>', '');
  };
  return m;
}
