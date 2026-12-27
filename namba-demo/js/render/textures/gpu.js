// GPU-native textures: pictures stored as the blocks a GPU reads directly (assets/props/tools/gputex.py writes them).
//   desktop GPUs: BC7 (8 bit/px), phones and Apple: ASTC 6x6 (3.6 bit/px); an ordinary RGBA texture takes 32.
// Nothing is decoded, on the CPU or anywhere else: gunzip, upload, done. Returns null when the GPU knows neither format.
import * as THREE from 'three';

export function gpuKind(renderer, mobile) {
  const e = renderer.extensions, astc = e.has('WEBGL_compressed_texture_astc'), bc = e.has('EXT_texture_compression_bptc');
  if (mobile) return astc ? 'astc' : bc ? 'bc7' : null;
  return bc ? 'bc7' : astc ? 'astc' : null;
}
export async function gunzip(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status);
  return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
export async function loadGpuTexture(base, kind, { srgb = true, anisotropy = 4, version = '1' } = {}) {
  const buf = await gunzip(`${base}.${kind}.bin?v=${version}`), dv = new DataView(buf);
  if (dv.getUint32(0, false) !== 0x4e425458) throw new Error('not a GPU texture: ' + base);
  let w = dv.getUint32(4, true), h = dv.getUint32(8, true), o = 20; const n = dv.getUint32(12, true), b = dv.getUint32(16, true) ? 6 : 4, mips = [];
  const W = w, H = h;
  for (let i = 0; i < n; i++) {
    const size = Math.ceil(w / b) * Math.ceil(h / b) * 16;
    mips.push({ data: new Uint8Array(buf, o, size), width: w, height: h });
    o += size; w = Math.max(1, w >> 1); h = Math.max(1, h >> 1);
  }
  const t = new THREE.CompressedTexture(mips, W, H, b === 6 ? THREE.RGBA_ASTC_6x6_Format : THREE.RGBA_BPTC_Format);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = anisotropy; t.needsUpdate = true;
  t.userData.bytes = buf.byteLength;
  t.onUpdate = () => { for (const m of t.mipmaps) m.data = null; t.onUpdate = null; };   // the GPU has it (a lost context reloads the page)
  return t;
}
