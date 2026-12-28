// node print.js <photos dir> <out.png>: the bakery's printed sheet (print.html) as a picture
const { chromium } = require('playwright'), path = require('path');
(async () => {
  const [,, photos, out] = process.argv, b = await chromium.launch({ args: ['--allow-file-access-from-files'] }), p = await b.newPage({ viewport: { width: 1024, height: 1024 } });
  await p.goto('file://' + path.join(__dirname, 'print.html') + '?p=' + encodeURIComponent('file://' + path.resolve(photos)));
  await p.waitForLoadState('networkidle').catch(() => {}); console.log('fonts', await p.evaluate(async () => { await document.fonts.ready; return [...document.fonts].filter(f => f.status === 'loaded').length; }));
  await p.screenshot({ path: out }); await b.close();
})();
