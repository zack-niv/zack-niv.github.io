// =============================================================================
// ?look=canyon: the stones of Namba Parks from photographs (assets/canyon, made by assets/canyon/tools/pack_stone.py).
//
// One shader for everything mineral outdoors, looked up by world position so that nothing repeats and no geometry carries textures:
//   wall   the strata. A small table (one row of texels = 5 cm of height) says which stone and which colour lies at that height, so the
//          curved canyon walls, the terraces behind and the blocks above all continue the same layers. Rain streaks, slow drifts of tone.
//   floor  granite pavers, each cut from another place of the photograph; darker and lighter courses run down the canyon in long curves
//   trim   planters, copings, bridge edges: honed granite
//   soil   the ground under the plants
// Two texture arrays (colour variation, normal + roughness + cavity) replace six canvas pictures: less memory than before.
// =============================================================================
import * as THREE from 'three';
import { look } from '../../core/params.js?v=4060743';
import { gpuKind, gunzip } from '../../render/textures/gpu.js?v=4060743';
import { later } from '../../core/late.js?v=4060743';
import { loadGreenery } from './greenery.js?v=4060743';

const BASE = new URL('../../../assets/canyon/', import.meta.url).href, VER = '2';
let ready = null;      // null: not asked yet
// is the photographed canyon in use? (needs compressed textures, like every scan)
// bark in the space of the tree itself, so that it sticks while the tree sways: two photographs across the trunk's sides
export function barkPatch(s) {
  Object.assign(s.uniforms, STU);
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBk; varying vec3 vBn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBk = position; vBn = normal;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform highp sampler2DArray nbStC;\nvarying vec3 vBk; varying vec3 vBn;')
    .replace('#include <map_fragment>', `{ vec3 a = abs( normalize( vBn ) ); float w = smoothstep( -0.15, 0.15, a.x - a.z ); vec3 c = mix( texture( nbStC, vec3( vBk.xy * vec2( 1.25, 0.8 ), 6.0 ) ).rgb, texture( nbStC, vec3( vBk.zy * vec2( 1.25, 0.8 ) + 0.37, 6.0 ) ).rgb, w ); diffuseColor.rgb *= c * c / 1.6; }`);
}
export function canyonLook(ctx) {
  if (ready === null && ctx) { const e = ctx.engine; ready = look('canyon') && !!e && !!gpuKind(e.renderer, e.mobile); if (ready) { define(ctx.materials); load(e); loadGreenery(e); } }
  return !!ready;
}
// the outdoor materials by their usual names (outdoor/mats.js keeps the old ones), plus a wall and a floor for the architecture builders
function define(M) {
  const D = (n, ...a) => M.define(n, () => stoneMaterial(...a));
  D('parks_strata', 'wall', { metres: 4, vertexColors: true });
  D('wall_canyon', 'wall');
  D('floor_paving_warm', 'floor');
  // indoors the lamps are few: the same stone, washed, paler and greyer. The bridge lies in Namba CITY's baked light, which still has the old yellow lamps: its stone leans to blue against them
  const pale = (n, mode, k, wash) => M.define(n, () => { const m = stoneMaterial(mode, { wash }); m.name = n; m.color.setRGB(...k); return m; });
  pale('floor_canyon_hall', 'hall', [1.72, 2.0, 2.55]); pale('wall_canyon_hall', 'wallIn', [1.34, 1.42, 1.56], [0.42, 0.38, 0.33, 11, 1.8]);
  pale('floor_canyon_room', 'room', [1, 1, 1]);      // the shop floors 2F-5F
  pale('floor_canyon_bridge', 'hall', [1.85, 2.5, 4.0]); pale('wall_canyon_bridge', 'wallIn', [1.26, 1.58, 2.2], [0.44, 0.36, 0.26, 10, 1.6]);
  pale('wall_canyon_bar', 'wallIn', [1.26, 1.22, 1.12], [1.25, 1.0, 0.7, 9.6, 1.9]); pale('wall_canyon_stand', 'wallIn', [1.24, 1.2, 1.1], [0.26, 0.21, 0.145, 9.6, 1.5]); pale('floor_canyon_stand', 'hall', [2.1, 2.05, 1.95]);      // the coffee stand: behind the counter, its sides, its floor
  const slats = (n, ...k) => M.define(n, () => { const m = M.pbr('ceil_wood_slat', {})(); m.name = n; m.color.setRGB(...k); return m; });      // the oak slats, greyed
  slats('ceiling_canyon', 0.56, 0.74, 1.08); slats('ceiling_canyon_room', 0.7, 0.94, 1.32); slats('ceiling_canyon_bridge', 0.78, 1.1, 1.8);
  D('parks_paving', 'floor', { offset: true });
  D('parks_vcol_stone', 'trim', { vertexColors: true });
  D('parks_vcol_rock', 'trim', { vertexColors: true });
  D('parks_coping', 'trim', { color: 0xe6dccb });
  D('parks_stone_edge', 'trim', { color: 0xd8ccb4 });
  D('parks_concrete', 'trim', { color: 0xb9b2a6 });
  D('parks_groundcover', 'soil');
  M.define('stand_chrome', () => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 1, envMapIntensity: 1.3 }); m.name = 'stand_chrome'; return m; });      // the coffee stand's metal: steel, brass, dark by vertex colour
}

const blank = (v, n) => { const a = new Uint8Array(n * 4); for (let i = 0; i < n; i++) a.set(v, i * 4); const t = new THREE.DataArrayTexture(a, 1, 1, n); t.needsUpdate = true; return t; };
const Y0 = -2, DY = 0.05, NY = 1024;      // the table of layers: 1024 rows, 51 m
const bandTex = (() => { const t = new THREE.DataTexture(new Uint8Array(NY * 4).fill(160), NY, 1); t.needsUpdate = true; return t; })();
export const STU = { nbStC: { value: blank([128, 128, 128, 255], 7) }, nbStN: { value: blank([128, 128, 230, 255], 7) }, nbStB: { value: bandTex } };

// colours of the real thing: sun-bleached sandstone, clay, iron; stored as sRGB
const TINT = { cream: 0xdacbb0, sand: 0xcdb087, ochre: 0xbf935a, blush: 0xc49c78, terracotta: 0xad7a59, rust: 0x98624a, umber: 0x91775a, brown: 0x7c614c };
export const ASHLAR = 0, SMOOTH = 1, COURSED = 2, STACKED = 3;
// bands: [{ y0, y1, tone, stone, fin }], upwards
export function setBands(bands, R) {
  const d = bandTex.image.data, c = new THREE.Color(), put = (y0, y1, tone, stone, rnd, k = 1) => {
    c.setHex(TINT[tone]); for (let i = Math.max(0, Math.round((y0 - Y0) / DY)); i < Math.min(NY, Math.round((y1 - Y0) / DY)); i++) {
      const h = i * 4; d[h] = Math.min(255, (c.r ** (1 / 2.2)) * 255 * k); d[h + 1] = Math.min(255, (c.g ** (1 / 2.2)) * 255 * k); d[h + 2] = Math.min(255, (c.b ** (1 / 2.2)) * 255 * k); d[h + 3] = stone * 32 + (rnd * 31 | 0);
    }
  };
  put(Y0, Y0 + NY * DY, 'sand', SMOOTH, 0.3);
  for (const b of bands) {
    const h = b.y1 - b.y0; put(b.y0, b.y1, b.tone, b.stone, R());
    // finer beds inside a layer: a thin course at its foot or head, like the real wall
    if (h > 0.7 && R.chance(0.7)) { const t = R.range(0.1, 0.3), low = R.chance(0.5); put(low ? b.y0 : b.y1 - t, low ? b.y0 + t : b.y1, R.pick(['cream', 'umber', 'sand', 'rust']), R.pick([SMOOTH, STACKED]), R()); }
    if (b.fin) put(b.y1 - 0.06, b.y1 + 0.06, 'cream', SMOOTH, 0.5);
  }
  bandTex.needsUpdate = true;
}

const PARS = /* glsl */`
uniform highp sampler2DArray nbStC;
uniform highp sampler2DArray nbStN;
uniform sampler2D nbStB;
varying vec2 vSt;
vec3 stN; float stR = 0.9, stK = 1.0;
float stHash( vec2 p ) { p = fract( p * vec2( 0.1031, 0.1030 ) ); p += dot( p, p.yx + 33.33 ); return fract( ( p.x + p.y ) * p.x ); }
`;
// world position and geometric normal, colour (diffuseColor), normal in world space (stN), roughness (stR), cavity (stK)
const HEAD = /* glsl */`
vec3 sP = ( ( vec4( - vViewPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz;
vec3 sG = normalize( ( vec4( normalize( vNormal ), 0.0 ) * viewMatrix ).xyz );
#ifdef DOUBLE_SIDED
  sG *= gl_FrontFacing ? 1.0 : -1.0;
#endif
stN = sG;
`;
const FRAME = /* glsl */`
  vec3 sT, sB;
  if ( abs( sG.y ) > 0.6 ) { sT = vec3( 1.0, 0.0, 0.0 ); sB = vec3( 0.0, 0.0, 1.0 ); }
  else { sT = normalize( vec3( sG.z, 0.0, - sG.x ) ); sB = vec3( 0.0, 1.0, 0.0 ); }
`;
const MODES = {
  wall: /* glsl */`{
  ${FRAME}
  bool flatTop = abs( sG.y ) > 0.6;
  float ss = vSt.x, along = dot( dFdx( sP ), sT ) * dFdx( ss ) + dot( dFdy( sP ), sT ) * dFdy( ss ); if ( along < 0.0 ) sT = - sT;
  // the layer at this height
  float yy = ( sP.y - ${Y0.toFixed(2)} ) / ${DY.toFixed(3)} - 0.5, y0 = floor( yy ), fw = max( fwidth( yy ), 0.02 );
  vec4 b0 = texelFetch( nbStB, ivec2( int( y0 ), 0 ), 0 ), b1 = texelFetch( nbStB, ivec2( int( y0 ) + 1, 0 ), 0 );
  float w = clamp( ( yy - y0 - 0.5 ) / fw + 0.5, 0.0, 1.0 ); vec4 bb = w < 0.5 ? b0 : b1;
  vec3 tint = pow( mix( b0.rgb, b1.rgb, w ), vec3( 2.2 ) );
  float code = floor( bb.a * 255.0 + 0.5 ), layer = floor( code / 32.0 ), rnd = mod( code, 32.0 ) / 31.0;
  if ( flatTop ) { layer = 1.0; tint = vec3( 0.62, 0.55, 0.43 ); }
  float sc = layer < 0.5 ? 2.3 : layer < 1.5 ? 3.0 : layer < 2.5 ? 1.7 : 1.15;
  vec2 q = ( flatTop ? sP.xz : vec2( ss, sP.y ) ), dq = q / sc; vec2 gx = dFdx( dq ), gy = dFdy( dq ); vec3 uvw = vec3( dq + vec2( rnd * 7.31, rnd * 3.7 ), layer );
  vec3 c = textureGrad( nbStC, uvw, gx, gy ).rgb; vec4 n = textureGrad( nbStN, uvw, gx, gy );
  // slow drifts of tone, and rain that ran down the face
  float m = texture( nbStC, vec3( q * vec2( 0.041, 0.057 ), 1.0 ) ).g, r = flatTop ? 0.5 : texture( nbStC, vec3( ss * 0.31, sP.y * 0.017 + 0.2, 0.0 ) ).g;
  tint *= mix( 1.0, m * m * 4.0, 0.75 ) * ( 1.0 - 0.34 * smoothstep( 0.46, 0.30, r ) ); tint = mix( tint, vec3( dot( tint, vec3( 0.33 ) ) ), 0.12 * smoothstep( 0.52, 0.7, r ) );
  diffuseColor.rgb *= c * c * 4.0 * tint; stR = 0.62 + 0.36 * n.b; stK = mix( 1.0, n.a, 0.85 );
  vec2 e = ( n.xy * 2.0 - 1.0 ) * ( layer < 0.5 ? 1.5 : 1.3 ); stN = normalize( sG + sT * e.x + sB * e.y );
}`,
  floor: /* glsl */`{
  vec2 p = sP.xz;
  // long curved courses; the stones are cut to the curve, so a border is a clean line with a joint
  float cx = p.x - 5.0 * sin( p.y * 0.047 + 0.4 ) - 2.2 * sin( p.y * 0.103 ), per = floor( cx / 8.6 ), u = cx - per * 8.6;
  float b0 = 0.82 + 0.16 * sin( p.y * 0.23 + per ), b1 = 1.42 + 0.1 * sin( p.y * 0.17 + per * 2.0 ), b2 = 4.9 + 0.35 * sin( p.y * 0.11 + per * 1.7 ), b3 = b2 + 0.42;
  float band = u < b0 ? 0.0 : u < b1 ? 1.0 : u < b2 ? 2.0 : u < b3 ? 3.0 : 4.0; bool thin = band == 1.0 || band == 3.0;
  float dB = min( min( min( u, 8.6 - u ), min( abs( u - b0 ), abs( u - b1 ) ) ), min( abs( u - b2 ), abs( u - b3 ) ) ) * 0.93;
  // rows of one height, stones of different lengths; small setts in the thin courses
  float Sy = thin ? 0.15 : 0.3, row = floor( p.y / Sy ), hr = stHash( vec2( row + 3.0, band * 7.0 + per * 31.0 + 5.0 ) ); vec2 S = vec2( thin ? 0.2 : hr < 0.3 ? 0.45 : hr < 0.72 ? 0.6 : 0.9, Sy );
  float sh = stHash( vec2( row, 7.0 + band ) ) * S.x; vec2 id = vec2( floor( ( p.x + sh ) / S.x ), row ), f = ( vec2( p.x + sh, p.y ) / S - id - 0.5 ) * S; id += vec2( band * 37.0, band * 11.0 );
  float h = stHash( id + 17.0 ), h2 = stHash( id.yx + 91.0 );
  vec3 tint = band == 0.0 ? vec3( 0.265, 0.150, 0.092 ) : thin ? vec3( 0.47, 0.385, 0.275 ) : band == 2.0 ? vec3( 0.385, 0.295, 0.195 ) : vec3( 0.335, 0.235, 0.15 );
  tint *= 0.86 + 0.28 * h; tint = mix( tint, vec3( dot( tint, vec3( 0.33 ) ) ), 0.22 * h2 );
  vec2 q = p / 0.56; vec2 gx = dFdx( q ), gy = dFdy( q ); vec3 uvw = vec3( q * ( h2 < 0.5 ? 1.0 : -1.0 ) + vec2( h, h2 ) * 5.0, 4.0 ); vec2 fl = vec2( h2 < 0.5 ? 1.0 : -1.0 );
  vec3 c = textureGrad( nbStC, uvw, gx * fl.x, gy * fl.x ).rgb; vec4 n = textureGrad( nbStN, uvw, gx * fl.x, gy * fl.x );
  // tread, water and years: slow drifts and a few darker stains
  float m = texture( nbStC, vec3( p * 0.043, 1.0 ) ).g, m2 = texture( nbStC, vec3( p.yx * vec2( 0.157, 0.131 ) + 0.21, 1.0 ) ).g; tint *= mix( 1.0, m * m * 4.0, 0.7 ) * ( 1.0 - 0.24 * smoothstep( 0.47, 0.36, m2 ) );
  vec2 d2 = S * 0.5 - abs( f ); float d = min( min( d2.x, d2.y ), dB ), fw = max( length( fwidth( p ) ), 1e-4 ), j = ( 1.0 - smoothstep( 0.003, 0.0045 + fw, d ) ) * min( 1.0, 0.0065 / ( 0.0045 + fw * 0.6 ) );
  diffuseColor.rgb *= mix( c * c * 4.0 * tint, vec3( 0.05, 0.04, 0.03 ), j * 0.85 );
  stR = 0.66 + 0.25 * n.b + 0.1 * j; stK = mix( 1.0, n.a, 0.5 );
  vec2 e = ( n.xy * 2.0 - 1.0 ) * 0.55 * fl; float ed = 1.0 - smoothstep( 0.004, 0.012, min( d2.x, d2.y ) ), nr = 1.0 - smoothstep( 0.004, 0.02, fw );
  e += nr * ed * 0.5 * ( d2.x < d2.y ? vec2( sign( f.x ), 0.0 ) : vec2( 0.0, sign( f.y ) ) ) + ( vec2( h, h2 ) - 0.5 ) * 0.014;
  stN = normalize( vec3( e.x, 1.0, e.y ) );
}`,
  trim: /* glsl */`{
  ${FRAME}
  vec2 q = ( abs( sG.y ) > 0.6 ? sP.xz : vec2( dot( sP, sT ), sP.y ) ) / 0.75; vec3 uvw = vec3( q, 4.0 );
  vec3 c = texture( nbStC, uvw ).rgb; vec4 n = texture( nbStN, uvw ); float m = texture( nbStC, vec3( q * 0.09, 1.0 ) ).g, r = abs( sG.y ) > 0.6 ? 0.5 : texture( nbStC, vec3( q.x * 0.33, sP.y * 0.02, 0.0 ) ).g;
  diffuseColor.rgb *= mix( vec3( 1.0 ), c * c * 4.0, 0.7 ) * mix( 1.0, m * m * 4.0, 0.7 ) * ( 1.0 - 0.25 * smoothstep( 0.46, 0.3, r ) );
  stR = 0.6 + 0.3 * n.b; vec2 e = ( n.xy * 2.0 - 1.0 ) * 0.4; stN = normalize( sG + sT * e.x + sB * e.y );
}`,
  soil: /* glsl */`{
  vec2 q = sP.xz / 1.3; vec3 c = texture( nbStC, vec3( q, 5.0 ) ).rgb, c2 = texture( nbStC, vec3( q.yx * 0.63 + 0.37, 5.0 ) ).rgb; vec4 n = texture( nbStN, vec3( q, 5.0 ) );
  float m = texture( nbStC, vec3( q * 0.11, 1.0 ) ).g; c = mix( c, c2, smoothstep( 0.42, 0.56, m ) );
  diffuseColor.rgb *= c * c / 1.6 * vec3( 0.62, 0.80, 0.62 ); stR = 0.95; stK = n.a; vec2 e = n.xy * 2.0 - 1.0; stN = normalize( sG + vec3( e.x, 0.0, e.y ) );
}`,
};
// mode: wall | floor | trim | soil; metres: how many metres one unit of the mesh's texture coordinate is (wall only)
MODES.wallIn = MODES.wall.replace('diffuseColor.rgb *= c * c * 4.0 * tint;', 'tint = mix( tint, vec3( dot( tint, vec3( 0.30, 0.45, 0.25 ) ) ), 0.42 ); diffuseColor.rgb *= c * c * 4.0 * tint;');
// the same paving indoors: honed and sealed, it mirrors softly
MODES.hall = MODES.floor.replace('stR = 0.66 + 0.25 * n.b + 0.1 * j;', 'stR = 0.25 + 0.22 * n.b + 0.35 * j + 0.10 * m;').replace('* 0.55 * fl;', '* 0.12 * fl;').replace('- 0.5 ) * 0.014;', '- 0.5 ) * 0.005;');
// Light and shade the coarse light field of these halls (one sample per metre) cannot hold: a soft pool under every ceiling lamp (3 x 29 over 10 x 86 m,
// render/lighting/bake.js), dusk under the rising escalators (one flight per storey, each 18 m further south) and a dark foot along the shop fronts
const ROOM_LIGHT = !look('depth') ? '' : /* glsl */`{
    float hall = step( -6.0, p.x ) * step( p.x, 4.0 ) * step( 214.0, p.y ) * step( p.y, 300.0 );
    vec2 lp = ( fract( vec2( ( p.x + 6.0 ) / 3.3333, ( p.y - 214.0 ) / 2.9655 ) ) - 0.5 ) * vec2( 3.3333, 2.9655 ); float pool = exp( - dot( lp, lp ) * 0.95 );
    float up = max( p.y - ( 204.0 + 3.0 * floor( sP.y / 6.0 + 0.5 ) * 6.0 ), 0.0 ) * 0.4286, wx = abs( p.x + 2.0 ) - 2.1;      // height of the flight above, metres outside its edge
    float dusk = up <= 0.0 || up > 5.9 ? 0.0 : ( 1.0 - smoothstep( - 0.25 - 0.3 * up, 0.1 + 0.55 * up, wx ) ) * exp( - up * 0.42 ) * smoothstep( 0.0, 0.25, up );
    float foot = min( p.x + 6.0, ( p.y > 236.0 && p.y < 242.0 ) || ( p.y > 276.0 && p.y < 282.0 ) ? 9.0 : 4.0 - p.x );
    stK = mix( 1.0, ( 0.72 + 0.82 * pool ) * ( 1.0 - 0.72 * dusk ) * ( 1.0 - 0.5 * exp( - max( foot, 0.0 ) * 2.0 ) ), hall ); }`;
// the shop floors: long slabs of the same granite, honed, in half bond along the walk; quiet, so that the shops are what one looks at
MODES.room = /* glsl */`{
  vec2 p = sP.xz, S = vec2( 0.6, 1.2 ); float k = floor( p.x / S.x ), sh = mod( k, 2.0 ) * 0.6; vec2 id = vec2( k, floor( ( p.y + sh ) / S.y ) ), f = ( vec2( p.x, p.y + sh ) / S - id - 0.5 ) * S;
  float h = stHash( id + 17.0 ), h2 = stHash( id.yx + 91.0 ), fl = h2 < 0.5 ? 1.0 : -1.0;
  vec3 tint = mix( vec3( 0.60, 0.565, 0.515 ), vec3( 0.555, 0.54, 0.515 ), h2 ) * ( 0.93 + 0.14 * h );
  vec2 q = p / 0.9; vec2 gx = dFdx( q ) * fl, gy = dFdy( q ) * fl; vec3 uvw = vec3( q * fl + vec2( h, h2 ) * 5.0, 4.0 );
  vec3 c = textureGrad( nbStC, uvw, gx, gy ).rgb; vec4 n = textureGrad( nbStN, uvw, gx, gy );
  float m = texture( nbStC, vec3( p * 0.043, 1.0 ) ).g; tint *= mix( 1.0, m * m * 4.0, 0.22 );
  vec2 d2 = S * 0.5 - abs( f ); float d = min( d2.x, d2.y ), fw = max( length( fwidth( p ) ), 1e-4 ), j = ( 1.0 - smoothstep( 0.0015, 0.0025 + fw, d ) ) * min( 1.0, 0.0045 / ( 0.0025 + fw * 0.6 ) );
  diffuseColor.rgb *= mix( mix( vec3( 1.0 ), c * c * 4.0, 0.42 ) * tint, vec3( 0.16, 0.145, 0.13 ), j * 0.8 );
  stR = 0.15 + 0.12 * n.b + 0.3 * j + 0.08 * m + 0.05 * h; stK = 1.0;
  ${ROOM_LIGHT}
  vec2 e = ( n.xy * 2.0 - 1.0 ) * 0.06 * fl + ( vec2( h, h2 ) - 0.5 ) * 0.004; stN = normalize( vec3( e.x, 1.0, e.y ) );
}`;
// wash: a row of small lamps along the top of an indoor wall that light it at a grazing angle, [r, g, b, height of the lamps in the world, metres the light reaches down]
export function stoneMaterial(mode, { metres = 1, vertexColors = false, color = 0xffffff, offset = false, wash = null } = {}) {
  const m = new THREE.MeshStandardMaterial({ color, vertexColors, roughness: mode === 'floor' ? 0.8 : 0.9, metalness: 0 });
  if (offset) { m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2; }
  if (mode !== 'hall' && mode !== 'room') m.userData.nbReflect = 0;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, STU);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSt = uv * MET;');
    s.vertexShader = s.vertexShader.replace(/MET/g, metres.toFixed(3));
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + PARS)
      .replace('#include <map_fragment>', HEAD + MODES[mode])
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = min( 1.0, stR );')
      .replace('#include <normal_fragment_maps>', 'normal = normalize( ( viewMatrix * vec4( stN, 0.0 ) ).xyz );\ndiffuseColor.rgb *= stK;')
    if (wash) {      // what looks up catches it, what looks down stays dark: this is what shows the relief
      s.uniforms.stWash = { value: new THREE.Vector3(...wash) }; s.uniforms.stWashY = { value: new THREE.Vector2(wash[3], wash[4]) };
      s.fragmentShader = s.fragmentShader.replace('varying vec2 vSt;', 'varying vec2 vSt;\nuniform vec3 stWash; uniform vec2 stWashY;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float t = max( stWashY.x - sP.y, 0.0 ); totalEmissiveRadiance += diffuseColor.rgb * stWash * ( 0.22 + 0.78 * exp( - t / stWashY.y ) ) * smoothstep( 0.0, 0.18, t ) * clamp( 0.62 + 1.5 * stN.y, 0.12, 1.7 ) * ( 0.4 + 0.6 * ( 1.0 - abs( sG.y ) ) ); }');
    }
  };
  return m;
}

async function load(engine) {
  const kind = gpuKind(engine.renderer, engine.mobile) === 'astc' ? 'astc' : 'bc', aniso = engine.quality.anisotropy || 1;
  const one = async (name) => {
    const buf = await gunzip(`${BASE}${name}.${kind}.bin?v=${VER}`), dv = new DataView(buf); if (dv.getUint32(0, false) !== 0x4e425441) throw new Error('not a texture array: ' + name);
    const [w, h, n, f, L] = [4, 8, 12, 16, 20].map(o => dv.getUint32(o, true)), b = f === 1 ? 6 : f === 3 ? 8 : 4, by = f === 2 ? 8 : 16, mips = []; let o = 24;
    for (let i = 0, a = w, c = h; i < n; i++) { const size = Math.ceil(a / b) * Math.ceil(c / b) * by * L; mips.push({ data: new Uint8Array(buf, o, size), width: a, height: c }); o += size; a = Math.max(1, a >> 1); c = Math.max(1, c >> 1); }
    if (f === 2) engine.renderer.extensions.get('WEBGL_compressed_texture_s3tc');
    const t = new THREE.CompressedArrayTexture(mips, w, h, L, f === 0 ? THREE.RGBA_BPTC_Format : f === 1 ? THREE.RGBA_ASTC_6x6_Format : f === 3 ? THREE.RGBA_ASTC_8x8_Format : THREE.RGBA_S3TC_DXT1_Format, THREE.UnsignedByteType);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = aniso; t.needsUpdate = true; t.name = name;
    t.onUpdate = () => { for (const m of t.mipmaps) m.data = null; t.onUpdate = null; };
    return t;
  };
  try { [STU.nbStC.value, STU.nbStN.value] = await Promise.all([later('canyon', () => one('stone_c')), later('canyon', () => one('stone_n'))]); } catch (e) { console.warn('[canyon] stone:', e.message); }
}
