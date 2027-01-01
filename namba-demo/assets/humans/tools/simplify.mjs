// node simplify.mjs <node_modules dir> <in.bin> <out.bin>: quadric simplification (meshoptimizer) for build.py
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const { MeshoptSimplifier: S } = await import(pathToFileURL(process.argv[2] + '/meshoptimizer/index.js').href).catch(() => import(pathToFileURL(process.argv[2] + '/meshoptimizer/index.mjs').href));
await S.ready;
const b = readFileSync(process.argv[3]), ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.length), dv = new DataView(ab);
let o = 4; const out = [];
for (let k = 0, n = dv.getUint32(0, true); k < n; k++) {
  const nv = dv.getUint32(o, true), ni = dv.getUint32(o + 4, true), tris = dv.getUint32(o + 8, true), mode = dv.getUint32(o + 12, true); o += 16;
  const all = new Float32Array(ab.slice(o, o + nv * 32)); o += nv * 32;
  const idx = new Uint32Array(ab.slice(o, o + ni * 4)); o += ni * 4;
  const pos = new Float32Array(nv * 3), att = new Float32Array(nv * 5);
  for (let i = 0; i < nv; i++) { pos.set(all.subarray(i * 8, i * 8 + 3), i * 3); att.set(all.subarray(i * 8 + 3, i * 8 + 8), i * 5); }
  let r = idx;
  if (ni / 3 > tris && tris > 0) {
    r = mode === 0 || mode === 3 ? S.simplifyWithAttributes(idx, pos, 3, att, 5, [0.4, 0.4, 0.4, 0.5, 0.5], null, tris * 3, 1, mode === 3 ? ['LockBorder'] : [])[0]
      : S.simplifyWithAttributes(idx, pos, 3, att, 5, [0.15, 0.15, 0.15, 0, 0], null, tris * 3, 1, mode === 2 ? ['Prune', 'Permissive'] : ['Prune'])[0];
  }
  out.push(Uint32Array.of(r.length), r);
}
writeFileSync(process.argv[4], Buffer.concat(out.map(a => Buffer.from(a.buffer, a.byteOffset, a.byteLength))));
