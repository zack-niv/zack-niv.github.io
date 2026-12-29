// node probes.js <base url> <out dir> [site]: photographs the running game from each probe point into HDR cube files (see bake.py, js/render/lighting/slice.js)
const { chromium } = require('playwright'), fs = require('fs'), zlib = require('zlib'), path = require('path');
const [,, base, out, name = 'walk'] = process.argv, SITE = JSON.parse(fs.readFileSync(path.join(__dirname, 'sites.json')))[name], SIZES = [128, 64], XS = SITE.probes, H = 1.65;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await (await b.newContext({ viewport: { width: 320, height: 180 } })).newPage();
  p.on('pageerror', e => console.log('PE', String(e).slice(0, 300)));
  await p.goto(base + '?test&noaudio&nocrowd&novis&nodiet&quality=high&' + SITE.start + '&look=' + SITE.look, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__namba && __namba.post && __namba.post.frame > 6 && __namba.lighting.slices && __namba.lighting.slices.on >= 1, null, { timeout: 100000 });
  const res = await p.evaluate(async ({ XS, H, N, own, halls }) => {
    const n = __namba; if (own) { const PR = (await import(new URL('js/render/props.js?v=' + [...document.querySelectorAll('script[src]')].map(e => (e.src.match(/v=(\w+)/) || [])[1]).find(Boolean), location.href).href)).props; __namba.shops.buildSite(new RegExp(own)); if (halls) n.props.buildNear(halls, XS[0][0], XS[0][1], 400); if (PR.ready) PR.exportAll(); }
    const T = n.THREE, r = n.engine.renderer, y = n.player.body.y + H, out = [];
    const rt = new T.WebGLCubeRenderTarget(N, { type: T.HalfFloatType, generateMipmaps: false }), cam = new T.CubeCamera(0.05, 200, rt); cam.layers.enableAll(); cam.children.forEach(c => c.layers.enableAll());
    n.scene.add(cam); const fog = n.scene.fog;
    for (const [x, Z] of XS) {
      cam.position.set(x, y, Z); cam.update(r, n.scene);
      const f = []; for (let i = 0; i < 6; i++) { const a = new Uint16Array(N * N * 4); r.readRenderTargetPixels(rt, 0, 0, N, N, a, i); f.push(Array.from(a)); }
      out.push({ pos: [x, y, Z], f });
    }
    return out;
  }, { XS, H, N: SIZES[0], own: name !== 'walk' && SITE.shops, halls: SITE.halls && SITE.level });
  await b.close();
  const half = h => { const e = h >> 10 & 31, m = h & 1023, s = h & 32768 ? -1 : 1; return s * (e ? (e === 31 ? 65504 : 2 ** (e - 15) * (1 + m / 1024)) : m * 2 ** -24); };
  const rgb9e5 = (r, g, bl) => { const m = Math.max(r, g, bl, 1e-9); let e = Math.max(-16, Math.floor(Math.log2(m))) + 16, d = 2 ** (e - 24); if (Math.floor(m / d + .5) === 512) { e++; d *= 2; } const q = v => Math.floor(v / d + .5); return (q(r) | q(g) << 9 | q(bl) << 18 | e << 27) >>> 0; };
  const J = path.join(out, 'bake.json'), meta = JSON.parse(fs.readFileSync(J)); meta.probes = []; meta.cubes = SIZES; meta.v = Math.floor(Date.now() / 1000);
  res.forEach((pr, i) => {
    let N = SIZES[0], faces = pr.f.map(a => Float32Array.from(a, half)), sum = 0;
    // render-target cubes and data cubes differ in handedness: swap +x / -x and mirror every face
    faces = [1, 0, 2, 3, 4, 5].map(k => { const s = faces[k], d = new Float32Array(s.length); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (let c = 0; c < 4; c++) d[(y * N + x) * 4 + c] = s[(y * N + N - 1 - x) * 4 + c]; return d; });
    faces.forEach(a => { for (let j = 0; j < a.length; j += 4) sum += .2126 * a[j] + .7152 * a[j + 1] + .0722 * a[j + 2]; });
    for (const size of SIZES) {
      while (N > size) { const M = N / 2; faces = faces.map(s => { const d = new Float32Array(M * M * 4); for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) for (let c = 0; c < 4; c++) { const o = (y * 2 * N + x * 2) * 4 + c; d[(y * M + x) * 4 + c] = (s[o] + s[o + 4] + s[o + N * 4] + s[o + N * 4 + 4]) / 4; } return d; }); N = M; }
      const u = new Uint32Array(6 * N * N); faces.forEach((a, k) => { for (let j = 0; j < N * N; j++) u[k * N * N + j] = rgb9e5(Math.max(0, a[j * 4]), Math.max(0, a[j * 4 + 1]), Math.max(0, a[j * 4 + 2])); });
      const z = zlib.gzipSync(Buffer.from(u.buffer), { level: 9 }); fs.writeFileSync(path.join(out, `cube${i}_${size}.bin`), z); console.log('cube', i, size, z.length);
    }
    meta.probes.push({ pos: pr.pos, ref: +(sum / (6 * SIZES[0] ** 2) * Math.PI).toFixed(3), ...(XS[i].length > 2 ? { box: XS[i].slice(2) } : {}) });      // box: the room this photo belongs to (x0, z0, x1, z1, height)
  });
  fs.writeFileSync(J, JSON.stringify(meta)); console.log(JSON.stringify(meta));
})();
