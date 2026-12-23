// Procedural facade materials: window grids computed in the fragment shader
// from metre UVs (u along the facade, v = height), so a whole city block is
// one quad per face. Vertex colour = wall colour; windows reflect a sky-ish
// gradient by day and light up (randomly, warm/cool) at night.
//   facadeMat(ctx, kind)  kind: 'office' | 'grid' | 'curtain' | 'apartment' | 'stone'
import * as THREE from 'three';

export const FACADE_U = { uNight: { value: 0 }, uSkyCol: { value: new THREE.Color(0.6, 0.7, 0.85) },
  // v26: daytime fill on faces turned away from the sun. The light field's ground bounce only knows the sky, not the sunlit road and the
  // sunlit fronts across it, so the shaded side of a street came out about 1:11 against its own pavement and read as night at noon.
  uFill: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) } };
export const DAY_FILL = 0.85;   // extra radiance per unit albedo on a shaded wall at midday
// 0 night .. 1 midday (sun strength times its height: how brightly the road is lit)
export function dayFill(ex) { return ex.sun.baseIntensity * Math.min(1, Math.max(0, ex.sun.direction.y) * 1.6); }

export const FKIND = { office: 0, grid: 1, curtain: 2, apartment: 3, stone: 4, shop: 5 };
// A MeshAcc whose faces use facade kind `kind` (aKind vertex attribute: ONE shader program for every kind)
import { MeshAcc } from './meshacc.js?v=a764b33';
export function facadeAcc(kind) { const a = new MeshAcc(); a.kv = FKIND[kind] || 0; a.k = []; return a; }

export function facadeMat(ctx /*, kind (ignored: kind is per-vertex) */) {
  const M = ctx.materials, name = 'out_facade';
  if (!M.factories.has(name)) M.define(name, () => {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, metalness: 0.0, vertexColors: true });
    m.userData.nbReflect = 0;
    m.customProgramCacheKey = () => 'out_facade_v3';
    m.onBeforeCompile = (s) => {
      s.uniforms.uNight = FACADE_U.uNight; s.uniforms.uSkyCol = FACADE_U.uSkyCol; s.uniforms.uFill = FACADE_U.uFill; s.uniforms.uSunDir = FACADE_U.uSunDir;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aKind;\nvarying float vFK;\nvarying vec2 vFUv;\nvarying vec3 vFN;')
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvFUv = uv;\nvFK = aKind;\nvFN = normalize(mat3(modelMatrix) * objectNormal);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform float uNight, uFill; uniform vec3 uSkyCol, uSunDir; varying vec2 vFUv; varying vec3 vFN; varying float vFK;
        float fh(vec2 p) { p = fract(p * vec2(234.34, 435.345)); p += dot(p, p + 34.23); return fract(p.x * p.y); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          // kind table: cell (w,h), window x0, y0, y1, glassiness, lit probability, ribbon, balcony
          vec2 fcell = vec2(3.2, 3.8); vec3 fwin = vec3(0.06, 0.22, 0.9); float fglass = 0.85, flit = 0.55, fribbon = 1.0, fbalc = 0.0;
          float fk = floor(vFK + 0.5);
          if (fk == 1.0) { fcell = vec2(2.6, 3.3); fwin = vec3(0.18, 0.28, 0.82); fglass = 0.6; flit = 0.45; fribbon = 0.0; }
          else if (fk == 2.0) { fcell = vec2(1.6, 4.0); fwin = vec3(0.03, 0.06, 0.97); fglass = 1.0; flit = 0.5; fribbon = 0.0; }
          else if (fk == 3.0) { fcell = vec2(3.6, 2.95); fwin = vec3(0.12, 0.3, 0.86); fglass = 0.55; flit = 0.6; fribbon = 0.0; fbalc = 1.0; }
          else if (fk == 4.0) { fcell = vec2(3.0, 4.4); fwin = vec3(0.28, 0.25, 0.8); fglass = 0.5; flit = 0.4; fribbon = 0.0; }
          else if (fk == 5.0) { fcell = vec2(2.2, 3.4); fwin = vec3(0.14, 0.2, 0.84); fglass = 0.45; flit = 0.5; fribbon = 0.0; fbalc = 1.0; }
          vec2 fc = vFUv / fcell; vec2 fid = floor(fc); vec2 ff = fract(fc);
          float wx = fribbon > 0.5 ? 1.0 : step(fwin.x, ff.x) * step(ff.x, 1.0 - fwin.x);
          float wmask = wx * step(fwin.y, ff.y) * step(ff.y, fwin.z);
          wmask *= step(0.6, vFUv.y) * (1.0 - step(0.5, abs(vFN.y)));
          float fr = fh(fid + floor(vFUv.x / 37.0) * 7.0);
          float balc = fbalc * step(0.0, ff.y) * step(ff.y, 0.12);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.25 + 0.05, balc);
          // day: glazing reflects the sky (darker below, brighter up high)
          vec3 glass = mix(vec3(0.05, 0.065, 0.08), uSkyCol * 0.35, 0.35 + 0.4 * fr) * fglass + vec3(0.03) * (1.0 - fglass);
          // occasional open blinds / interiors
          glass = mix(glass, vec3(0.28, 0.25, 0.22), step(0.86, fr) * 0.6);
          diffuseColor.rgb = mix(diffuseColor.rgb, glass, wmask);
          float fLit = step(1.0 - flit, fh(fid * 1.37 + 3.1)) * wmask;`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.12, wmask);`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          { vec3 lc = mix(vec3(1.0, 0.78, 0.5), vec3(0.85, 0.92, 1.0), step(0.6, fh(fid + 9.0)));
            // (the stone kind stays out: Takashimaya's columns are a plain material and would end up darker than its wall)
            float shade = (1.0 - smoothstep(0.0, 0.35, dot(vFN, uSunDir))) * (1.0 - step(0.5, vFN.y)) * (fk == 4.0 ? 0.0 : 1.0);
            totalEmissiveRadiance += mix(diffuseColor.rgb, vec3(0.15, 0.17, 0.19) + 0.4 * diffuseColor.rgb, wmask) * uFill * shade;
            totalEmissiveRadiance += lc * fLit * uNight * (1.2 + 1.5 * fh(fid + 2.0)); }`);
    };
    return m;
  });
  return M.get(name);
}

// Add a facade quad (metre UVs) to a MeshAcc: from (ax,az) to (bx,bz), y0..y1, facing n
export function facadeQuad(acc, ax, az, bx, bz, y0, y1, nx, nz, col, u0 = 0) {
  const len = Math.hypot(bx - ax, bz - az);
  const tx = (bx - ax) / len, tz = (bz - az) / len;
  let A = [ax, az], B = [bx, bz];
  if (-tz * nx + tx * nz < 0) { A = [bx, bz]; B = [ax, az]; }
  acc.quad([A[0], y0, A[1]], [B[0], y0, B[1]], [B[0], y1, B[1]], [A[0], y1, A[1]], [nx, 0, nz], [[u0, y0], [u0 + len, y0], [u0 + len, y1], [u0, y1]], col);
}
// axis-aligned box building with facades on 4 sides (+ roof), skipping faces in `skip` ('n','s','e','w')
export function facadeBox(acc, roofAcc, x0, z0, x1, z1, y0, y1, col, skip = '', roofCol) {
  if (!skip.includes('n')) facadeQuad(acc, x0, z0, x1, z0, y0, y1, 0, -1, col, x0);
  if (!skip.includes('s')) facadeQuad(acc, x0, z1, x1, z1, y0, y1, 0, 1, col, x0);
  if (!skip.includes('w')) facadeQuad(acc, x0, z0, x0, z1, y0, y1, -1, 0, col, z0);
  if (!skip.includes('e')) facadeQuad(acc, x1, z0, x1, z1, y0, y1, 1, 0, col, z0);
  if (roofAcc) roofAcc.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], [[x0, z1], [x1, z1], [x1, z0], [x0, z0]], roofCol || [0.55, 0.55, 0.53]);
}
