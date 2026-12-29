// node signs.js <names.json> <out dir>: every shop's name in its own typeface, white on black, one big picture per shop (signs.py turns them into one distance-field sheet)
// signs_low.json = the names of Namba CITY 1F / B1 that came later (second sheet: signs.py ... signs_low, stacked under the first by js/render/props.js)
// signs_parks.json = the shops of Namba Parks 3F-5F (third sheet)
// names.json: [[slot, category, english, japanese, width, depth, key], ...] as the running game has them
const { chromium } = require('playwright'), fs = require('fs');
const [,, NAMES, OUT] = process.argv, ALL = /signs_\w+\.json$/.test(NAMES), L = JSON.parse(fs.readFileSync(NAMES)).filter(x => ALL || /^(city_(2|1|b1|d)|parks_2F|word)/.test(x[0]));
// typefaces per kind of shop: [family, weight, letter spacing, upper case]
const T = {
  fashion: [['Jost', 500, .16, 1], ['Playfair Display', 600, .01, 0], ['Bebas Neue', 400, .06, 1], ['Cormorant Garamond', 600, .04, 0], ['Montserrat', 700, .08, 1], ['Josefin Sans', 400, .14, 1]],
  accessories: [['Cinzel', 500, .1, 1], ['Italiana', 400, .06, 0], ['Jost', 400, .2, 1], ['Playfair Display', 500, .02, 0]], eyewear: [['Outfit', 600, .02, 0], ['Jost', 600, .1, 1]],
  cafe: [['DM Serif Display', 400, .01, 0], ['Josefin Sans', 600, .08, 1], ['Yellowtail', 400, .02, 0], ['Outfit', 600, .01, 0]], sweets: [['Playfair Display', 600, .01, 0], ['Yellowtail', 400, .02, 0], ['Shippori Mincho', 700, .06, 0, 'ja'], ['Quicksand', 700, .02, 0]],
  lifestyle: [['Shippori Mincho', 600, .1, 0, 'ja'], ['Cormorant Garamond', 600, .04, 0], ['Jost', 400, .1, 0]], outdoor: [['Bebas Neue', 400, .07, 1], ['Montserrat', 800, .04, 1], ['Oswald', 600, .05, 1]], electronics: [['Outfit', 700, .0, 0], ['Montserrat', 800, .02, 1]],
  books: [['Shippori Mincho', 700, .1, 0, 'ja'], ['DM Serif Display', 400, .01, 0]], shoes: [['Oswald', 600, .05, 1], ['Montserrat', 700, .02, 0]], drugstore: [['Zen Maru Gothic', 900, .02, 0, 'ja']], cosmetics: [['Italiana', 400, .08, 1], ['Jost', 400, .2, 1]], gacha: [['Zen Maru Gothic', 900, .02, 0, 'ja']],
  noren: [['Yuji Syuku', 400, .08, 0, 'ja']], maru: [['Zen Maru Gothic', 900, .04, 0, 'ja']], mincho: [['Shippori Mincho', 800, .1, 0, 'ja']], yoshoku: [['DM Serif Display', 400, .01, 0], ['Yellowtail', 400, .02, 0]], word: [['Jost', 500, .02, 0]],
};
const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 2600, height: 400 } }), fam = [...new Set(Object.values(T).flat().map(t => `family=${t[0].replace(/ /g, '+')}:wght@${t[1]}`))].reduce((m, f) => { const [a, w] = f.split(':wght@'); (m[a] ||= new Set()).add(w); return m; }, {});
  const css = 'https://fonts.googleapis.com/css2?' + Object.entries(fam).map(([a, w]) => `${a}:wght@${[...w].sort().join(';')}`).join('&') + '&family=Noto+Sans+JP:wght@500&display=block';
  await p.setContent(`<link rel=stylesheet href="${css}"><style>*{margin:0}body{background:#000;color:#fff}div{white-space:nowrap;display:inline-block;padding:30px 40px;line-height:1.25}</style><div id=t></div>`, { waitUntil: 'networkidle' });
  const seen = new Map(), last = {}, out = [];
  for (const [slot, cat, en, ja, W] of L) {
    if (seen.has(en)) continue; const list = T[cat] || T.fashion; let i = hash(en) % list.length; if (i === last[cat] && list.length > 1) i = (i + 1) % list.length; last[cat] = i;      // neighbours of one kind never share a typeface
    const [f, w, ls, up, main] = list[i], a = main === 'ja' ? ja : up ? en.toUpperCase() : en, sub = main === 'ja' ? en.toUpperCase() : ja, e = { en, k: out.length, cat };
    for (const [n, text, ff, ww, sp] of [['a', a, `"${f}","Noto Sans JP"`, w, ls], ['b', sub, main === 'ja' ? 'Jost' : '"Noto Sans JP"', 500, main === 'ja' ? .16 : .14]]) {
      const ok = await p.evaluate(async ([text, ff, ww, sp]) => { const d = document.getElementById('t'); d.textContent = text; d.style.cssText = `font:${ww} 150px ${ff};letter-spacing:${sp}em`; await document.fonts.load(d.style.font, text); await document.fonts.ready; return document.fonts.check(d.style.font, text); }, [text, ff, ww, sp]);
      if (!ok) console.log('no font', ff, text); await (await p.$('#t')).screenshot({ path: `${OUT}/${e.k}${n}.png` });
    }
    seen.set(en, e); out.push(e);
  }
  fs.writeFileSync(`${OUT}/list.json`, JSON.stringify(out)); console.log(out.length, 'names'); await b.close();
})();
