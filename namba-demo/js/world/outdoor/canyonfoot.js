// =============================================================================
// ?look=canyon: where the canyon wall meets the ground.
//   apron   the paving is laid on a 1 m grid and the wall is a curve: the paving goes on under the wall (without this you look through the gap at the street 6 m below)
//   foot    one thin layer of what collects there: the shade of the corner, a drain of dark granite, damp stains, small fallen leaves; around the planters too
// No collision, nothing here can be stepped on or over.
// =============================================================================
import * as THREE from 'three';
import { MeshAcc } from './meshacc.js?v=8433fa9';
import { STU } from './stone.js?v=8433fa9';

const Y = 6, AP = 0.03;      // 2F; the apron lies 3 cm lower so that it never fights the real paving
function footMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }); m.name = 'canyon_foot'; m.userData.nbReflect = 0;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, STU);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFt; varying vec2 vFw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFt = uv; vFw = position.xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform highp sampler2DArray nbStC;
varying vec2 vFt; varying vec2 vFw;
vec3 ftHash( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) ); q += dot( q, q.yxz + 33.33 ); return fract( ( q.xxy + q.yzz ) * q.zyx ); }`)
      .replace('#include <map_fragment>', `{
  float d = vFt.y, e = smoothstep( 0.0, 0.35, 1.7 - d ), n1 = texture( nbStC, vec3( vFw * 0.19, 1.0 ) ).g, n2 = texture( nbStC, vec3( vFw.yx * 0.071 + 0.3, 1.0 ) ).g;
  float a = 0.78 * exp( - d * 5.5 ) + 0.55 * exp( - d * 2.0 ) * smoothstep( 0.52, 0.40, n1 ) + 0.16 * exp( - d * 1.1 ) * smoothstep( 0.51, 0.45, n2 );
  vec3 c = vec3( 0.045, 0.038, 0.028 );
  // the drain: a strip of dark granite with a slot (only along the wall: uv.x runs 2..3 there)
  if ( vFt.x > 1.5 ) { float w = max( fwidth( d ), 0.002 ), g = smoothstep( 0.05 - w, 0.05, d ) * ( 1.0 - smoothstep( 0.21, 0.21 + w, d ) ), sl = smoothstep( 0.118 - w, 0.118, d ) * ( 1.0 - smoothstep( 0.142, 0.142 + w, d ) );
    c = mix( c, mix( vec3( 0.115, 0.108, 0.10 ) * ( 0.7 + 0.6 * n1 ), vec3( 0.008 ), sl ), g ); a = mix( a, 0.96, g ); }
  // small leaves, blown into the corner
  float px = length( fwidth( vFw ) ), far = 1.0 - smoothstep( 0.02, 0.06, px ), dens = 0.5 * exp( - d * 2.6 ) * ( 0.25 + 0.75 * smoothstep( 0.44, 0.54, n2 ) ) + 0.035 * exp( - d * 0.9 );
  if ( far > 0.0 ) for ( int k = 0; k < 2; k ++ ) {
    vec2 g = vFw / 0.13 + float( k ) * 0.47, id = floor( g ); vec3 h = ftHash( id + float( k ) * 71.0 );
    if ( h.x < dens ) { float t = h.y * 6.283, C = cos( t ), S = sin( t ); vec2 q = ( fract( g ) - 0.5 - ( h.yz - 0.5 ) * 0.4 ) * 0.13; q = vec2( q.x * C + q.y * S, q.y * C - q.x * S ) / vec2( 0.028 + 0.016 * h.z, 0.013 ); float r = q.x * q.x + abs( q.y ) * ( 1.0 + 0.4 * abs( q.x ) ), l = 1.0 - smoothstep( 0.8, 1.0 + px * 60.0, r );
      c = mix( c, mix( vec3( 0.085, 0.12, 0.03 ), h.z > 0.8 ? vec3( 0.17, 0.12, 0.06 ) : vec3( 0.13, 0.15, 0.05 ), h.y ) * ( 0.75 + 0.5 * step( 0.0, q.y ) ), l * far ); a = max( a, l * far * 0.95 ); }
  }
  diffuseColor = vec4( c, clamp( a, 0.0, 0.95 ) * e );
}`);
  };
  return m;
}

export function canyonFoot(ctx, parks) {
  const { F, gOpen, shopAt } = parks.canyon, apron = new MeshAcc(), foot = new MeshAcc(), up = [0, 1, 0];
  const V = (f, o, y) => [f.x + f.nx * o, y, f.z + f.nz * o];
  const strip = (acc, a, b, o0, o1, y, col, uv) => acc.quad(V(a, o0, y), V(b, o0, y), V(b, o1, y), V(a, o1, y), up, uv || null, col);
  // the outline may run either way round: let the first corner decide which order faces up
  const q0 = [V(F[1], 0, Y), V(F[2], 0, Y), V(F[2], 1, Y)], flip = (q0[1][2] - q0[0][2]) * (q0[2][0] - q0[0][0]) - (q0[1][0] - q0[0][0]) * (q0[2][2] - q0[0][2]) < 0;
  const S = (acc, a, b, ...r) => flip ? strip(acc, b, a, ...r) : strip(acc, a, b, ...r);
  for (let i = 0; i < F.length - 1; i++) {
    const a = F[i], b = F[i + 1], open = gOpen[i] || gOpen[i + 1], shop = shopAt[i] >= 0 || shopAt[i + 1] >= 0;
    S(apron, a, b, open === 'ramp' ? 0 : shop ? -0.7 : open ? -1.2 : -0.35, 2.3, Y - AP);
    if (open) continue;
    S(foot, a, b, -0.02, 1.7, Y + 0.009, null, shop ? [[0, 0], [1, 0], [1, 1.72], [0, 1.72]] : [[2, 0], [3, 0], [3, 1.72], [2, 1.72]]);
  }
  if (parks.canyon.stand) {      // the coffee stand's bench, table, stools and trough (env/stratacoffee.js)
    const [sx, , , sz] = parks.canyon.stand.slot.rect, bed = (a, d, hl, hd, r) => parks.canyonBeds.push([sx + d, sz - a, 0, 1, -1, 0, hl, hd, r]);
    bed(1.36, -0.73, 0.13, 0.17, 0.4); bed(2.64, -0.73, 0.13, 0.17, 0.4); bed(8, -0.7, 0.16, 0.16, 0.3); bed(7.35, -0.7, 0.1, 0.1, 0.28); bed(8.65, -0.7, 0.1, 0.1, 0.28); bed(9.51, -0.55, 0.41, 0.43, 0.6);
    // the shade below the bench: the darkness of a point 0.25 m from a wall
    const y = Y + 0.0085, x0 = sx - 0.95, x1 = sx - 0.51, z0 = sz - 2.92, z1 = sz - 1.08; foot.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], up, [[0, 0.22], [1, 0.22], [1, 0.22], [0, 0.22]]);
  }
  for (const p of parks.canyonBeds || []) {      // four sides of a planter: [cx, cz, ux, uz, nx, nz, half length, half depth]
    const [cx, cz, ux, uz, nx, nz, hl, hd, reach = 1] = p;      // reach: small things cast a smaller shade, and are seen from all sides
    for (const [dx, dz, ex, ez, h, w] of [...(reach < 1 ? [[-nx, -nz, ux, uz, hd, hl]] : []), [nx, nz, ux, uz, hd, hl], [ux, uz, nx, nz, hl, hd], [-ux, -uz, nx, nz, hl, hd]]) {
      const P = (o, t) => [cx + dx * (h + o) + ex * t, Y + 0.0075, cz + dz * (h + o) + ez * t], q = [P(0, -w), P(0, w), P(reach, w + 0.3 * reach), P(reach, -w - 0.3 * reach)], cross = (q[1][0] - q[0][0]) * (q[3][2] - q[0][2]) - (q[1][2] - q[0][2]) * (q[3][0] - q[0][0]), uv = [[0, 0], [1, 0], [1, 1.7], [0, 1.7]];
      if (cross < 0) foot.quad(q[0], q[1], q[2], q[3], up, uv); else foot.quad(q[1], q[0], q[3], q[2], up, uv);
    }
  }
  const M = ctx.materials;
  parks.root.add(apron.mesh(M.get('floor_paving_warm'), { name: 'parks:apron', cast: false }));
  const f = foot.mesh(footMaterial(), { name: 'parks:foot', cast: false }); f.renderOrder = 1; parks.root.add(f);
}
