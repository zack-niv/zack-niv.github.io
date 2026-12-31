// =============================================================================
// ?look=props: the surfaces of the restaurant floor (Namba Parks 6F): one array of twelve photographed materials (assets/props/tools/surf.py),
// all of them made neutral, so that the vertex colour is the true average colour of the wall, board or cloth.
//   dine_surf    any of the twelve: the layer travels in uv.x (sb, sd, sa, sh in world/env/dinekit.js write it)
//   dine_floor…  one fixed layer, laid by world position: the halls (world/arch)
// =============================================================================
import * as THREE from 'three';
import { gunzip } from './textures/gpu.js?v=4060743';

// layers and the metres one picture covers; grain: 0 runs along u, 1 along v, -1 none
export const HINOKI = 0, CEDAR = 1, WALNUT = 2, OAK = 3, PLASTER = 4, GRANITE = 5, LINEN = 6, TATAMI = 7, TILE = 8, STONE = 9, WASHI = 10, BOARDS = 11;
export const SIZE = [1.25, 1.13, 1, 1, 2.2, 2.3, 0.8, 1.8, 1.7, 3.2, 1.2, 0.96], GRAIN = [0, 1, 0, 1, -1, -1, -1, -1, -1, -1, -1, 0];
export const PRINT = { map: null };

const px = (() => { const t = new THREE.DataArrayTexture(new Uint8Array(12 * 4).map((_, i) => i % 4 === 3 ? 150 : 172), 1, 1, 12); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; })();
export const SURF = { value: px };
export async function loadSurf(base, kind, aniso, v) {
  const b = await gunzip(`${base}.${kind}.bin?v=${v}`), d = new DataView(b), n = d.getUint32(12, true), k = d.getUint32(16, true) ? 6 : 4, L = d.getUint32(20, true), mips = [];
  let w = d.getUint32(4, true), h = d.getUint32(8, true), o = 24; const W = w, H = h;
  for (let i = 0; i < n; i++) { const s = Math.ceil(w / k) * Math.ceil(h / k) * 16 * L; mips.push({ data: new Uint8Array(b, o, s), width: w, height: h }); o += s; w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); }
  const t = new THREE.CompressedArrayTexture(mips, W, H, L, k === 6 ? THREE.RGBA_ASTC_6x6_Format : THREE.RGBA_BPTC_Format); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = aniso; t.needsUpdate = true; t.onUpdate = () => { for (const m of t.mipmaps) m.data = null; t.onUpdate = null; };
  SURF.value = t; return b.byteLength;
}

function surf(o, fixed, lit) {      // fixed: [layer, scale, turned]; lit: paper with light behind it
  const m = new THREE.MeshStandardMaterial({ roughness: 1, ...o });      // its own varying: a cloned material (render/fade.js) loses its defines
  const at = fixed ? `vec3( ${fixed[2] ? 'dineUv.yx' : 'dineUv'} * ${(1 / (SIZE[fixed[0]] * fixed[1])).toFixed(4)}, ${fixed[0]}.0 )` : 'vec3( dineUv.x - floor( dineUv.x / 256.0 ) * 256.0, dineUv.y, floor( dineUv.x / 256.0 ) )';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.dineT = SURF;
    sh.vertexShader = sh.vertexShader.replace('#include <uv_pars_vertex>', '#include <uv_pars_vertex>\nvarying vec2 dineUv;').replace('#include <uv_vertex>', '#include <uv_vertex>\n\tdineUv = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_pars_fragment>', '#include <map_pars_fragment>\nvarying vec2 dineUv;\nuniform mediump sampler2DArray dineT;')
      .replace('#include <color_fragment>', `#include <color_fragment>\n\tvec4 dineC = texture( dineT, ${at} );\n\tdiffuseColor.rgb *= dineC.rgb * 2.381;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = min( 1.0, roughness * dineC.a );');
    if (lit) sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb;');
  };
  m.customProgramCacheKey = () => 'dine|' + (fixed ? fixed.join('|') : '') + (lit ? 'lit' : '');
  return m;
}
const C = (r, g, b) => new THREE.Color().setRGB(r, g, b);
export function defineDine(materials) {
  const D = (n, f) => materials.define(n, f);
  D('dine_surf', () => surf({ vertexColors: true }));
  D('dine_floor', () => surf({ color: C(0.092, 0.087, 0.081), roughness: 0.5 }, [STONE, 1, 1]));
  D('dine_line', () => new THREE.MeshStandardMaterial({ color: C(0.05, 0.049, 0.047), roughness: 0.95 }));      // joints and sills: dark bronze, not bright steel
  D('dine_ceil', () => surf({ color: C(0.175, 0.124, 0.085) }, [BOARDS, 1.1, 0]));
  D('dine_wall', () => surf({ color: C(0.47, 0.445, 0.405) }, [PLASTER, 1, 0]));
  D('dine_glow', () => surf({ vertexColors: true }, null, true));
  D('light_dine', () => new THREE.MeshBasicMaterial({ vertexColors: true }));
  D('dine_case', () => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.045, depthWrite: false }));      // clear glass of the food cases
  D('dine_print', () => new THREE.MeshStandardMaterial({ roughness: 0.62, map: PRINT.map }));
}
