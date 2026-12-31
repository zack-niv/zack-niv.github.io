// =============================================================================
// ?look=next: the inside of a Midosuji car, as you see it on the last ride (game/ride.js).
//
// It was flat because every surface was one plain colour under one smooth light, and the window panes showed the tunnel wall and nothing else.
// So, for the 'm' cars only:
//   fineCabin    the parts you look at from a metre away: padded benches, racks of tubes, straps with rounded grips, framed screens and
//                line maps over the doors, posters, lamp housings. Same mesh, same draw calls
//   shadeFine    per pixel, from the place in the car: light of the two ceiling strips with the shadow of the racks, seams, window and door
//                frames, handles, vents, moquette, speckled floor, and what steel, floor and poles mirror. One small tiling texture (detailTex)
//   shadeGlass   from inside, the panes mirror the car: the ray is followed to the car's own walls, seats, windows and lamps (a box, no second
//                render). Over the dark tunnel that is all you see in them, as at night in a real train. From outside they stay as they were
// The far version of the cars (buildCar lo) keeps the plain shading.
// =============================================================================
import * as THREE from 'three';
import { iswUV, eswUV, adRect, bigRect, wideRect, ICON } from './textures.js?v=2489d19';

const INT = 2, EMIT = 3;

// ---- geometry ---------------------------------------------------------------------------------------------------------
// C: { zi, x0, x1, doors, I } from buildCar. Local frame as there: x along, z across
export function fineCabin(mb, s, C) {
  const { zi, x0, x1, doors, I } = C, dw2 = s.dw / 2;
  const rectUV = (r) => [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]];
  // a picture on side wall `sd`: centre xc, width w, from (y0, z0) up to (y1, z1); left to right as the passenger reads it
  const pic = (m, sd, xc, w, y0, zz0, y1, zz1, uvs, o) => mb.quad(m, [xc + sd * w / 2, y0, sd * zz0], [xc - sd * w / 2, y0, sd * zz0], [xc - sd * w / 2, y1, sd * zz1], [xc + sd * w / 2, y1, sd * zz1], Object.assign({ uvs }, o));
  // a tube along x or up, with as many sides as it needs and smooth normals
  const tube = (a, b, r, sw, n = 8) => mb.cyl(INT, a, b, r, n, I(sw, { open: true }));

  // ---- lamps: a diffuser between two lips, brighter along its middle, a joint every 1.3 m
  const lampN = Math.round((x1 - x0) / 1.35), lampL = (x1 - x0 - 0.16) / lampN;
  for (const zz of [-0.62, 0.62]) {
    for (let k = 0; k < lampN; k++) {
      const a = x0 + 0.08 + k * lampL + 0.012, b = a + lampL - 0.024, y = s.ceil - 0.02, e = [2.5, 2.52, 2.5], d = [1.35, 1.37, 1.38];
      for (const sg of [-1, 1]) mb.quad(EMIT, [a, y, zz], [b, y, zz], [b, y, zz + sg * 0.1], [a, y, zz + sg * 0.1], { uv: eswUV('white'), cols: [e, e, d, d] });
    }
    for (const sg of [-1, 1]) mb.box(INT, (x0 + x1) / 2, s.ceil - 0.018, zz + sg * 0.112, x1 - x0, 0.045, 0.02, I('luggage', { faces: 'nsb' }));
  }

  // ---- over and round the doors
  const map = wideRect(0);
  for (const xd of doors) for (const sd of [1, -1]) {
    // steel frame round the opening
    for (const e of [-1, 1]) mb.box(INT, xd + e * (dw2 + 0.028), s.dh / 2 + 0.01, sd * (zi - 0.008), 0.05, s.dh + 0.07, 0.03, I('door_in'));
    mb.box(INT, xd, s.dh + 0.025, sd * (zi - 0.008), s.dw + 0.1, 0.045, 0.03, I('door_in'));
    // a leaning housing: the screen on the left, the line map on the right
    const zb = zi - 0.03, zt = zi - 0.215, yb = 1.925, yt = 2.165, w = 1.3;
    pic(INT, sd, xd, w, yb, zb, yt, zt, null, I('dark'));
    mb.quad(INT, [xd - w / 2, yb, sd * zb], [xd + w / 2, yb, sd * zb], [xd + w / 2, yb - 0.012, sd * zi], [xd - w / 2, yb - 0.012, sd * zi], I('dark'));
    for (const e of [-1, 1]) mb.tri(INT, [xd + e * w / 2, yb, sd * zb], [xd + e * w / 2, yt, sd * zt], [xd + e * w / 2, yt, sd * zi], I('luggage'));
    const on = 0.006, L = (y) => zb + (zt - zb) * (y - yb) / (yt - yb) - on;      // a point of the leaning face
    pic(EMIT, sd, xd + sd * 0.355, 0.52, yb + 0.018, L(yb + 0.018), yt - 0.016, L(yt - 0.016), rectUV(ICON.lcd), { col: [0.6, 0.6, 0.6], kind: 5 });
    pic(INT, sd, xd - sd * 0.27, 0.7, yb + 0.03, L(yb + 0.03), yt - 0.03, L(yt - 0.03), rectUV(map), {});
  }

  // ---- benches, and what hangs above them
  const cuts = doors.map(xd => [xd - dw2 - 0.1, xd + dw2 + 0.1]), segs = []; let p = x0 + 0.05;
  for (const [a, b] of cuts) { if (a - p > 0.6) segs.push([p, a, segs.length === 0]); p = b; }
  if (x1 - 0.05 - p > 0.6) segs.push([p, x1 - 0.05, true]);
  // outline of a bench: [distance from the wall, height, normal across, normal up]
  const SEAT = [[0.42, 0.27, 0.3, -0.95], [0.51, 0.31, 0.95, -0.3], [0.53, 0.375, 1, 0.1], [0.505, 0.425, 0.62, 0.78], [0.44, 0.445, 0.1, 1], [0.2, 0.425, 0.05, 1], [0.165, 0.45, 0.8, 0.6], [0.15, 0.56, 1, 0.06], [0.125, 0.86, 1, 0.08], [0.105, 0.95, 0.85, 0.52], [0.07, 0.985, 0.2, 0.98], [0, 0.985, 0, 1]];
  let ad = 0;
  segs.forEach(([a, b, end]) => { for (const sd of [1, -1]) {
    const prio = end && sd > 0, sw = prio ? 'seat_prio' : s.seatSw, zw = sd * zi, xm = (a + b) / 2, L = b - a, at = (d) => zw - sd * d;
    for (let k = 0; k < SEAT.length - 1; k++) {
      const [d0, h0, n0, u0] = SEAT[k], [d1, h1, n1, u1] = SEAT[k + 1], N0 = [0, u0, -sd * n0], N1 = [0, u1, -sd * n1];
      const P = [[b, h0, at(d0)], [a, h0, at(d0)], [a, h1, at(d1)], [b, h1, at(d1)]], ns = [N0, N0, N1, N1]; if (sd < 0) { P.reverse(); ns.reverse(); }
      mb.quad(INT, ...P, I(sw, { ns }));
    }
    mb.box(INT, xm, 0.15, at(0.18), L, 0.3, 0.36, I('seat_frame', { faces: sd > 0 ? 'n' : 's' }));      // heater box under the seat
    // end panels with a tube frame, posts to the ceiling, a post in the middle of a long bench
    for (const xe of [a, b]) {
      mb.box(INT, xe, 0.62, at(0.2975), 0.026, 1.16, 0.595, I('wall_grey'));
      tube([xe, 1.21, at(0.03)], [xe, 1.21, at(0.6)], 0.016, 'pole', 8);
      tube([xe, 0, at(0.6)], [xe, s.ceil, at(0.6)], 0.0175, 'pole', 10);
    }
    if (L > 1.6) tube([xm, 0.4, at(0.56)], [xm, s.ceil, at(0.6)], 0.016, 'pole', 10);
    // rack: a front tube, slats, brackets
    tube([a, 1.79, at(0.39)], [b, 1.79, at(0.39)], 0.015, 'pole', 8);
    for (let k = 0; k < 5; k++) mb.box(INT, xm, 1.777, at(0.055 + k * 0.066), L, 0.01, 0.034, I('pole', { faces: 'tbns' }));
    for (const xe of L > 1.6 ? [a, xm, b] : [a, b]) mb.box(INT, xe, 1.772, at(0.205), 0.014, 0.05, 0.4, I('luggage'));
    // strap rail, belts, grips (a rounded triangle)
    const zr = at(0.6), yR = 1.97, n = Math.max(1, Math.floor(L / 0.36)), sw2 = prio ? 'strap_prio' : 'strap';
    tube([a, yR, zr], [b, yR, zr], 0.0135, 'pole', 8);
    for (let k = 0; k < n; k++) {
      const xs = a + L * (k + 0.5) / n; if (L > 1.6 && Math.abs(xs - xm) < 0.05) continue;
      mb.box(INT, xs, 1.875, zr, 0.026, 0.21, 0.007, I('seat_frame', { faces: 'nsew' }));
      mb.box(INT, xs, 1.775, zr, 0.034, 0.05, 0.02, I(sw2));
      const R = []; for (let q = 0; q < 12; q++) { const t = q / 12 * Math.PI * 2 + Math.PI / 2, r = 0.052 * (1 + 0.13 * Math.cos(3 * (t - Math.PI / 2))); R.push([xs + Math.cos(t) * r * 1.12, 1.70 + Math.sin(t) * r, Math.cos(t), Math.sin(t)]); }
      const T = 4, rr = 0.0095; for (let q = 0; q < 12; q++) { const A = R[q], B = R[(q + 1) % 12]; for (let j = 0; j < T; j++) {
        const V = (c, w) => { const u = w / T * Math.PI * 2 + Math.PI / 4, co = Math.cos(u), si = Math.sin(u); return [[c[0] + c[2] * co * rr, c[1] + c[3] * co * rr, zr + si * rr], [c[2] * co, c[3] * co, si]]; };
        const a0 = V(A, j), b0 = V(B, j), b1 = V(B, j + 1), a1 = V(A, j + 1); mb.quad(INT, a0[0], b0[0], b1[0], a1[0], I(sw2, { ns: [a0[1], b0[1], b1[1], a1[1]] })); } }
    }
    // posters: two small ones on the walls beside a window, a wide one on the cove above it
    const small = (xc) => { mb.box(INT, xc, 1.38, at(0.008), 0.5, 0.27, 0.014, I('luggage')); pic(INT, sd, xc, 0.47, 1.26, zi - 0.017, 1.5, zi - 0.017, rectUV(adRect(ad++ * 5 + 3)), {}); };
    if (L > 1.6) { small(a + 0.3); small(b - 0.3); pic(INT, sd, xm, 1.0, 1.9, zi - 0.004, 2.012, zi - 0.004, rectUV(wideRect(1)), {}); } else small(xm);
  } });
  // hanging posters between the doors, each face on its own side, a clip along the top
  const all = [x0, ...doors, x1];
  for (let i = 0; i < all.length - 1; i++) {
    const xb = (all[i] + all[i + 1]) / 2; if (all[i + 1] - all[i] < 1) continue;
    const zh = 0.4, y0 = 1.72, y1 = 2.12, A = rectUV(bigRect(i)), B = rectUV(bigRect(i + 1));
    mb.quad(INT, [xb + 0.002, y0, zh], [xb + 0.002, y0, -zh], [xb + 0.002, y1, -zh], [xb + 0.002, y1, zh], { uvs: A });
    mb.quad(INT, [xb - 0.002, y0, -zh], [xb - 0.002, y0, zh], [xb - 0.002, y1, zh], [xb - 0.002, y1, -zh], { uvs: B });
    mb.box(INT, xb, y1 + 0.008, 0, 0.022, 0.026, 0.84, I('luggage'));
    for (const zc of [-0.3, 0.3]) mb.box(INT, xb, (y1 + s.ceil) / 2, zc, 0.008, s.ceil - y1, 0.02, I('luggage', { faces: 'nsew' }));
  }
}
// every still corner of the cabin and its glass carries where the first door is (kinds below 0.5 mean nothing else): the shaders count bays from it
export function markBays(mb, x) { for (const m of [1, INT]) { const k = mb.L[m].k; for (let i = 0; i < k.length; i++) if (!k[i]) k[i] = x; } }

// ---- the tiling texture ------------------------------------------------------------------------------------------------
// R seat cloth, G floor speckle, B hairlines (up and down), A soft clouds. 0.5 = no change
let _tex = null;
export function detailTex() {
  if (_tex) return _tex;
  const N = 256, D = new Uint8Array(N * N * 4), w = (i) => ((i % N) + N) % N;
  let h = 7; const rnd = () => { h = (h * 1103515245 + 12345) & 0x7fffffff; return h / 0x7fffffff; };
  const noise = (n) => { const g = Float32Array.from({ length: n * n }, rnd), at = (x, y) => g[(y % n) * n + x % n]; return (x, y) => { const u = x / N * n, v = y / N * n, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b); return (at(i, j) * (1 - p) + at(i + 1, j) * p) * (1 - q) + (at(i, j + 1) * (1 - p) + at(i + 1, j + 1) * p) * q; }; };
  const n8 = noise(8), n16 = noise(16), n32 = noise(32), col = Float32Array.from({ length: N }, rnd), sp = new Float32Array(N * N);
  for (let k = 0; k < 2600; k++) { const x = Math.floor(rnd() * N), y = Math.floor(rnd() * N), v = rnd() < 0.6 ? 0.2 + rnd() * 0.25 : -0.2 - rnd() * 0.2, r = rnd() < 0.25 ? 2 : 1; for (let j = 0; j < r; j++) for (let i = 0; i < r; i++) sp[w(y + j) * N + w(x + i)] = v; }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4;
    // cloth: small diamonds in rows, every other one lighter, over a two-thread weave
    const c = 32, cx = Math.floor(x / c), cy = Math.floor(y / c), dx = Math.abs(x % c - c / 2 + 0.5), dy = Math.abs(y % c - c / 2 + 0.5), dia = dx + dy;
    let t = 0.4 + ((x >> 1) + (y >> 1)) % 2 * 0.09 + (rnd() - 0.5) * 0.1;
    if (dia < 5) t += (cx + cy) % 2 ? 0.42 : -0.24; else if (dia > 11 && dia < 14 && (cx + cy) % 2 === 0) t += 0.17;
    D[i] = 255 * Math.max(0, Math.min(1, t));
    D[i + 1] = 255 * Math.max(0, Math.min(1, 0.5 + sp[y * N + x] + (rnd() - 0.5) * 0.08));
    D[i + 2] = 255 * Math.max(0, Math.min(1, 0.5 + (col[x] - 0.5) * 0.5 + (n32(x, y) - 0.5) * 0.2));
    D[i + 3] = 255 * Math.max(0, Math.min(1, n8(x, y) * 0.55 + n16(x, y) * 0.3 + n32(x, y) * 0.15));
  }
  const t = _tex = new THREE.DataTexture(D, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

// ---- shaders -------------------------------------------------------------------------------------------------------------
const VERT = `#include <common>
varying vec3 vCab;
varying vec3 vRaw;
varying vec3 vEye;
varying vec3 vNl;
varying float vCabZ;
varying float vBay;
varying vec3 vMan;
uniform vec3 uMan;`;
const VERT2 = `#include <project_vertex>
vCab = transformed; vRaw = position; vNl = normal;
{ mat4 cm = modelMatrix * instanceMatrix; vec3 cw = ( cm * vec4( transformed, 1.0 ) ).xyz; vCabZ = cw.z; vEye = transformed + ( cameraPosition - cw ) * mat3( cm ); vMan = transformed + ( uMan - cw ) * mat3( cm ); }
vBay = position.x - ( aKind < -0.5 ? aKind : 0.0 );`;
// uMan: where Aya stands (ride.js); far below the world while nobody rides
export const cabinU = { uMan: { value: new THREE.Vector3(0, -1000, 0) } };
const vertex = (sh) => { sh.uniforms.uMan = cabinU.uMan; sh.vertexShader = sh.vertexShader.replace('#include <common>', VERT).replace('#include <project_vertex>', VERT2); };
// bays: 3.5 m from door to door (cars.js m_mid). cBx: metres from the nearest door's middle; cIn: 1 between the first and the last door
const COMMON = `#include <common>
varying vec3 vCab;
varying vec3 vRaw;
varying vec3 vEye;
varying vec3 vNl;
varying float vCabZ;
varying float vBay;
varying vec3 vMan;
float cBox( vec2 p, vec2 h, float r ) { vec2 q = abs( p ) - h + r; return length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 ) - r; }
float cNear( float b ) { return b - 3.5 * clamp( floor( b / 3.5 + 0.5 ), 0.0, 3.0 ); }
// the car as a mirror sees it: from p along r to the box of walls, floor and ceiling. b = p.x counted from the first door; s = softness
vec3 cRoom( vec3 p, vec3 r, float b, float s ) {
  float tz = ( sign( r.z ) * 1.36 - p.z ) / ( abs( r.z ) < 1e-3 ? 1e-3 : r.z ), ty = ( ( r.y > 0.0 ? 2.2 : 0.0 ) - p.y ) / ( abs( r.y ) < 1e-3 ? 1e-3 : r.y );
  vec3 c;
  if ( ty < tz ) {
    float z = abs( p.z + r.z * ty );
    c = r.y > 0.0 ? vec3( 0.3 ) + vec3( 2.0 ) * ( 1.0 - smoothstep( 0.09 - 0.2 * s, 0.13 + s, abs( z - 0.62 ) ) ) : vec3( 0.045, 0.05, 0.055 );
  } else {
    float y = p.y + r.y * tz, x = b + r.x * tz, n = abs( x - 3.5 * floor( x / 3.5 + 0.5 ) );
    float e = 0.02 + s, bench = smoothstep( 0.7 - e, 0.72 + e, n );
    c = mix( vec3( 0.2 ), vec3( 0.4, 0.4, 0.39 ), bench ) * mix( 0.7, 1.05, smoothstep( 0.6, 1.9, y ) );
    float win = mix( ( 1.0 - smoothstep( -e, e, cBox( vec2( n - 0.31, y - 1.32 ), vec2( 0.2, 0.34 ), 0.05 ) ) ), 1.0 - smoothstep( -e, e, cBox( vec2( 1.75 - n, y - 1.37 ), vec2( 0.45, 0.47 ), 0.07 ) ), bench );
    c = mix( c, vec3( 0.012, 0.014, 0.017 ), win );
    c = mix( c, mix( vec3( 0.24, 0.024, 0.03 ), vec3( 0.15, 0.1, 0.1 ), min( 1.0, s * 3.0 ) ), bench * smoothstep( 0.27 - e, 0.27 + e, y ) * ( 1.0 - smoothstep( 0.97 - e, 0.97 + e, y ) ) );
    c *= mix( 1.0, 0.35, smoothstep( 0.45, 0.1, y ) );
    // posts, end panels and racks stand in front of the benches
    c = mix( c, vec3( 0.3 ) * mix( 0.6, 1.0, smoothstep( 0.0, 1.2, y ) ), ( 1.0 - smoothstep( 0.05, 0.06 + e, abs( n - 0.76 ) ) ) * ( 1.0 - smoothstep( 1.22 - e, 1.22 + e, y ) ) );
    c = mix( c, vec3( 0.42 ), ( 1.0 - smoothstep( 0.012, 0.02 + e, abs( n - 0.72 ) ) ) * 0.8 );
    c = mix( c, vec3( 0.36 ), ( 1.0 - smoothstep( 0.01, 0.02 + e, abs( y - 1.78 ) ) ) * bench * 0.8 );
  }
  return c;
}
// somebody standing at m (feet), seen along the ray: 0..1 body in x, head in y, z = 1 above the hem of the coat
vec3 cMan( vec3 p, vec3 r, vec3 m, float s ) {
  float t = ( m.z - p.z ) / ( abs( r.z ) < 1e-3 ? 1e-3 : r.z ); if ( t < 0.0 ) return vec3( 0.0 );
  vec2 q = vec2( p.x + r.x * t - m.x, p.y + r.y * t - m.y );
  float hem = smoothstep( 0.72 - s, 0.72 + s, q.y ), w = 0.23 - 0.05 * smoothstep( 1.1, 1.36, q.y ) - 0.08 * ( 1.0 - hem );
  return vec3( 1.0 - smoothstep( - s, s, cBox( q - vec2( 0.0, 0.68 ), vec2( w, 0.68 ), 0.12 ) ), 1.0 - smoothstep( - s, s, length( ( q - vec2( 0.0, 1.47 ) ) * vec2( 1.2, 0.9 ) ) - 0.125 ), hem );
}`;

// both are called from the train material's hook (trains.js patchTrainMaterial)
export function shadeFine(sh) {
  sh.uniforms.uDet = { value: detailTex() }; vertex(sh);
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', COMMON + '\nuniform sampler2D uDet;')
    .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec3 V = normalize( vEye - vCab ), n = normalize( vNl ); if ( dot( n, V ) < 0.0 ) n = -n;
  vec3 A = abs( n ), P = vCab;
  float id = vMapUv.y > 0.97 ? floor( vMapUv.x * 32.0 ) : 99.0, az = abs( P.z ), bx = abs( cNear( vBay ) ), wx = 1.75 - bx;
  float between = step( 0.0, vBay ) * step( vBay, 10.5 ), far = length( vEye - vCab ), sharp = exp( - far * 0.16 );
  float gloss = 0.04, soft = 0.1, ao = 1.0;      // how much it mirrors head-on, how blurred
  vec3 c = diffuseColor.rgb;
  float cloud = texture2D( uDet, P.xy * 0.31 + P.z * 0.17 ).a - 0.5;
  bool wall = A.z > 0.6 && az > 1.3 && id > 1.5 && id < 3.5;

  if ( id < 1.5 ) {      // floor: speckled vinyl, a yellow edge and a steel sill at the doors
  vec4 d = texture2D( uDet, P.xz * 1.4 ); float d2 = texture2D( uDet, P.zx * 0.37 ).a;
  c *= 0.5 + 0.95 * mix( 0.5, d.g, sharp ) + 0.35 * ( d2 - 0.5 );
  float dz = ( 1.0 - smoothstep( 0.6, 0.61, bx ) );
  c = mix( c, vec3( 0.62, 0.43, 0.02 ) * ( 0.75 + 0.25 * step( 0.4, fract( P.x * 16.0 ) ) ), dz * smoothstep( 1.13, 1.135, az ) * ( 1.0 - smoothstep( 1.215, 1.22, az ) ) );
  c = mix( c, vec3( 0.42 ), dz * smoothstep( 1.27, 1.275, az ) );
  c *= 1.0 - 0.45 * exp( - abs( az - 0.7 ) * 260.0 ) * sharp;
  ao = mix( 1.0, 0.3, smoothstep( 0.66, 1.2, az ) * smoothstep( 0.68, 0.78, bx ) ); gloss = 0.02 + 0.03 * ( d.g - 0.35 ); soft = 0.5;
  } else if ( wall ) {
  c *= 0.97 + 0.07 * cloud;
  float w = cBox( vec2( wx, P.y - 1.37 ), vec2( 0.4525, 0.47 ), 0.07 );      // the window's aluminium frame
  float f = between * ( 1.0 - smoothstep( 0.036, 0.04, w ) );
  c = mix( c, vec3( 0.4, 0.42, 0.44 ) * ( 0.7 + 0.6 * smoothstep( 0.0, 0.036, w ) ), f );
  ao *= 1.0 - between * 0.35 * smoothstep( 0.065, 0.04, w ) * ( 1.0 - f );
  float seam = exp( - abs( P.y - 1.885 ) * 420.0 ) + exp( - abs( P.y - 0.99 ) * 420.0 ) + exp( - abs( bx - 0.71 ) * 420.0 );
  c *= 1.0 - 0.55 * min( 1.0, seam ) * sharp;
  ao *= 1.0 - 0.22 * exp( - max( bx - 0.68, 0.0 ) * 14.0 ) - 0.25 * smoothstep( 1.95, 2.03, P.y );
  ao *= 1.0 - 0.4 * smoothstep( 0.1, 0.0, P.y - 0.985 ) * step( 0.72, bx ) * step( 0.98, P.y );      // where the bench meets it
  gloss = 0.0;      // (matt: half the picture is wall and ceiling, no ray for it)
  } else if ( id < 3.5 ) {      // end panels, the car's end walls
  c *= 0.97 + 0.07 * cloud;
  vec2 q = vec2( az - 1.05, P.y - 0.62 ); float e = cBox( q, vec2( 0.24, 0.55 ), 0.04 );
  if ( az > 0.7 && P.y < 1.22 ) { c *= 1.0 - 0.4 * exp( - abs( e + 0.01 ) * 260.0 ) * sharp; ao = mix( 1.0, 0.55, smoothstep( 0.75, 1.36, az ) * smoothstep( 1.1, 0.4, P.y ) ); }
  gloss = 0.03; soft = 0.35;
  } else if ( id < 4.5 ) {      // ceiling: vents along the middle and beside the lamps, joints between the panels
  float j = abs( fract( vBay / 1.75 + 0.25 ) - 0.5 ) * 1.75;
  if ( A.y > 0.9 ) {
    float vent = ( 1.0 - smoothstep( 0.075, 0.078, abs( az - 0.3 ) ) ) * smoothstep( 0.05, 0.055, j );
    c = mix( c, c * ( 0.16 + 0.5 * smoothstep( 0.2, 0.5, abs( fract( az * 40.0 ) - 0.5 ) * mix( 0.6, 1.0, sharp ) ) ), vent );
    c *= 1.0 - 0.5 * exp( - abs( abs( az - 0.3 ) - 0.09 ) * 500.0 ) * sharp;
    ao = mix( 0.75, 1.0, smoothstep( 0.0, 0.2, abs( az - 0.62 ) - 0.12 ) );
  } else ao = mix( 0.72, 1.0, smoothstep( 1.36, 1.2, az ) );
  c *= 1.0 - 0.45 * exp( - j * 420.0 ) * sharp;
  gloss = 0.0;
  } else if ( id < 10.5 ) {      // seats: moquette, one hollow per person
  float y = A.y > 0.6 ? az : P.y; vec4 d = texture2D( uDet, vec2( P.x, y ) * 3.4 );
  float th = mix( 0.42, d.r, 0.15 + 0.85 * sharp );
  c = mix( c, vec3( dot( c, vec3( 0.3, 0.5, 0.2 ) ) ), 0.12 ) * ( 0.18 + 0.95 * th ); c += vec3( 0.34, 0.24, 0.19 ) * smoothstep( 0.6, 0.78, th );
  float u = abs( fract( ( bx - 0.725 ) / 0.5125 ) - 0.5 ) * 2.0;      // 0 = a seat's middle, 1 = the join
  ao = ( 1.0 - 0.3 * u * u ) * ( 1.0 - 0.45 * smoothstep( 0.975, 1.0, u ) );
  float bend = ( 1.36 - az ) - 0.16; ao *= mix( 0.45, 1.0, smoothstep( 0.0, 0.14, abs( bend ) + abs( P.y - 0.43 ) ) );
  ao *= mix( 0.35, 1.0, smoothstep( 0.27, 0.42, P.y ) );
  gloss = 0.0;
  c += c * 0.5 * pow( 1.0 - max( dot( n, V ), 0.0 ), 3.0 );      // pile catches the light at the edge
  } else if ( id < 12.5 ) { c = vec3( 0.4, 0.41, 0.42 ); gloss = 0.3; soft = 0.5; }      // poles, racks
  else if ( id < 14.5 ) { gloss = 0.06; soft = 0.05; }      // grips
  else if ( id < 15.5 ) { gloss = 0.09; soft = 0.03; }
  else if ( id < 16.5 ) {      // doors: hairline steel; leaf: window seal and rim, handle, yellow edge, foot plate
  float br = texture2D( uDet, vec2( ( vRaw.x + vRaw.z ) * 1.7, P.y * 0.11 ) ).b - 0.5;
  c = vec3( 0.43, 0.445, 0.46 ) * ( 1.0 + 0.34 * br * ( 0.4 + 0.6 * sharp ) + 0.12 * cloud ); gloss = 0.24; soft = 0.35;
  float lx = abs( cNear( vBay ) );
  if ( az > 1.37 && A.z > 0.6 ) {
    float w = cBox( vec2( lx - 0.3125, P.y - 1.32 ), vec2( 0.2025, 0.34 ), 0.05 );
    c = mix( c, vec3( 0.55 ), ( 1.0 - smoothstep( 0.026, 0.029, w ) ) );
    c = mix( c, vec3( 0.012 ), ( 1.0 - smoothstep( 0.012, 0.015, w ) ) );
    float h = cBox( vec2( lx - 0.085, P.y - 0.82 ), vec2( 0.024, 0.085 ), 0.02 );
    c = mix( c, vec3( 0.6 ), ( 1.0 - smoothstep( 0.005, 0.008, h ) ) ); c = mix( c, vec3( 0.05 ) + 0.2 * smoothstep( 0.9, 0.735, P.y ), ( 1.0 - smoothstep( - 0.002, 0.001, h ) ) );
    float ye = step( 0.02, lx ) * ( 1.0 - step( 0.038, lx ) ) * step( 0.06, P.y ) * step( P.y, 1.8 );
    c = mix( c, vec3( 0.72, 0.5, 0.02 ), ye ); gloss *= 1.0 - 0.8 * ye;
    c *= 1.0 - 0.5 * exp( - abs( P.y - 0.24 ) * 420.0 ) * sharp;
    ao = mix( 0.5, 1.0, smoothstep( 0.0, 0.07, 0.63 - bx ) * smoothstep( 0.0, 0.07, 1.865 - P.y ) );
  }
  } else if ( id > 98.0 ) { gloss = 0.05; soft = 0.04; }      // printed paper behind clear plastic
  else { gloss = 0.06; soft = 0.2; }

  // light: two lines along the car, each cut off by the rack for whoever is behind it
  float e = 0.0, rack = step( 0.7, bx ) * step( P.y, 1.765 );
  for ( int i = 0; i < 2; i ++ ) {
  float lz = i == 0 ? 0.62 : -0.62; vec2 d = vec2( 2.17 - P.y, lz - P.z ); float r = max( length( d ), 0.26 );
  float q = clamp( ( az - 0.97 ) / max( az - lz * sign( P.z ), 0.05 ), 0.0, 1.0 ), hh = P.y + d.x * q;
  e += ( max( dot( n.yz, d / r ), 0.0 ) + 0.34 * A.x ) / r * ( 1.0 - 0.72 * rack * step( 0.97, az ) * smoothstep( 1.68, 1.84, hh ) );
  }
  float low = smoothstep( 0.0, 0.5, P.y );
  float k = 0.075 + 0.05 * n.y + 0.035 * low + 0.245 * e;
  if ( id > 3.5 && id < 4.5 ) k = 0.27 + 0.22 * exp( - max( abs( az - 0.62 ) - 0.1, 0.0 ) * 5.0 );      // the ceiling gets the light back from below
  k *= ao;
  float lamp = abs( fract( ( -206.0 - vCabZ ) * 0.1 + 0.5 ) - 0.5 ) * 10.0;
  float sweep = step( vCabZ, -203.0 ) * exp( - lamp * lamp * 0.9 ) * smoothstep( 0.5, 1.3, P.y ) * smoothstep( 0.2, 1.2, az );
  vec3 light = mix( vec3( 1.03, 0.96, 0.9 ), vec3( 0.985, 0.995, 1.0 ), smoothstep( 0.0, 1.9, P.y ) ) * k + vec3( 0.16, 0.135, 0.095 ) * sweep;
  c *= light;
  if ( gloss > 0.0 ) { float F = 1.0 - max( dot( n, V ), 0.0 ); F *= F; F = gloss + ( 1.0 - gloss ) * F * F * F * 0.6 * ( 1.0 - soft ); c = mix( c, cRoom( P, reflect( - V, n ), vBay, soft ) * mix( 1.0, ao, 0.7 ), F ); }
  diffuseColor.rgb = c;
}`);
}

export function shadeGlass(sh) {
  vertex(sh);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', COMMON).replace('#include <opaque_fragment>', `
if ( abs( vEye.z ) < 1.37 && abs( vEye.x ) < 7.4 ) {      // you are inside this car
  vec3 V = normalize( vEye - vCab ), n = vec3( 0.0, 0.0, - sign( vCab.z ) ), R = reflect( - V, n );
  float F = 1.0 - max( dot( n, V ), 0.0 ); F *= F; F = 0.1 + 0.75 * F * F * F;
  vec3 o = vec3( vCab.xy, sign( vCab.z ) * 1.35 );
  vec3 c = 0.75 * cRoom( o, R, vBay, 0.035 ) + 0.25 * cRoom( o + vec3( 0.03, 0.018, 0.0 ), R, vBay + 0.03, 0.05 );      // two panes, two pictures
  vec3 a = cMan( o, R, vMan, 0.03 ), u = cMan( o, R, vec3( vEye.x, 0.06, vEye.z ), 0.03 );      // Aya from behind, and you
  vec3 coat = mix( vec3( 0.02, 0.028, 0.045 ), vec3( 0.26, 0.135, 0.02 ), a.z );
  bool front = abs( vMan.z - o.z ) < abs( vEye.z - o.z );
  if ( ! front ) c = mix( mix( c, coat, a.x ), vec3( 0.012 ), a.y );
  c = mix( mix( c, vec3( 0.05, 0.055, 0.07 ), u.x ), vec3( 0.03, 0.025, 0.022 ), u.y );
  if ( front ) c = mix( mix( c, coat, a.x ), vec3( 0.012 ), a.y );
  float tint = mix( 0.12, 0.42, smoothstep( -198.0, -206.0, vCabZ ) );      // clear at the platform; the tunnel is darker than its flat light
  diffuseColor.a = 1.0 - ( 1.0 - tint ) * ( 1.0 - F );
  outgoingLight = c * F / diffuseColor.a;
}
#include <opaque_fragment>`);
}

// what passes the windows of the doors you face once the platform is gone, 10 cm away: ribs and conduits on the tunnel wall, and its lamps, drawn out
// by the speed. o: { x, y, z0, end, inward, cable, glow } z0 = the tunnel mouth, glow = the soft spot of the train lamps (trains.js)
export function tunnelStreaks(root, o) {
  const m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -o.inward * Math.PI / 2), p = new THREE.Vector3(), s = new THREE.Vector3(), len = o.z0 - o.end - 6;
  const ribs = Math.floor((len - 2) / 5), run = 40, runs = Math.floor(len / run), pipes = [1.22, 1.3, 0.86], lamps = Math.floor((len - 4) / 10);
  const wall = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), o.cable, ribs + runs * pipes.length); let k = 0;
  for (let i = 0; i < ribs; i++) wall.setMatrixAt(k++, m.makeScale(0.06, 3.2, 0.22).setPosition(o.x, o.y + 1.1, o.z0 - 3.5 - i * 5));
  for (let i = 0; i < runs; i++) for (const h of pipes) wall.setMatrixAt(k++, m.makeScale(0.05, 0.035, run).setPosition(o.x, o.y + h, o.z0 - 1 - (i + 0.5) * run));
  const G = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), o.glow, lamps * 2); G.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(lamps * 6), 3); k = 0;
  for (let i = 0; i < lamps; i++) for (const [l, h, a] of [[4.6, 0.8, 0.26], [2.6, 0.17, 1.5]]) {
    G.setMatrixAt(k, m.compose(p.set(o.x - o.inward * 0.04, o.y + 1.46, o.z0 - 6 - i * 10), q, s.set(l, h, 1))); G.instanceColor.setXYZ(k++, a, a * 0.9, a * 0.72);
  }
  G.renderOrder = 5;
  for (const [im, n] of [[wall, 'cable'], [G, 'lamp']]) { im.frustumCulled = false; im.name = 'ride:' + n; root.add(im); }
  return [G, wall];
}
