// Texture generation worker: builds procedural texture families off the main
// thread and transfers raw RGBA arrays back (see materials.js).
import { TEX } from './library.js?v=115e509';
self.onmessage = async (e) => {
  const { id, key, N, scan } = e.data;
  try {
    const t0 = performance.now();
    const r = TEX[key].make(N);
    // ?look=scan: real grain on top; a scan that fails to load leaves the procedural texture as it was
    if (scan) try { await (await import('./scan.js?v=115e509')).applyGrain(key, r, TEX[key].size); } catch (err) { console.warn('[scan]', key, err && err.message || err); }
    const bufs = [r.albedo.buffer, r.orm.buffer];
    if (r.normal) bufs.push(r.normal.buffer);
    self.postMessage({ id, key, N: r.N, M: r.M, albedo: r.albedo, orm: r.orm, normal: r.normal, ms: performance.now() - t0 }, bufs);
  } catch (err) {
    self.postMessage({ id, key, error: String(err && err.message || err) });
  }
};
