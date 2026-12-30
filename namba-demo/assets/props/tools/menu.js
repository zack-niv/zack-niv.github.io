// node menu.js <dish pictures (cook.py)> <out dir>: printed menus of the restaurant floor, with the same dishes that stand in the display cases. Fonts: Google Fonts (OFL)
const { chromium } = require('playwright'), fs = require('fs'), [,, SRC, OUT] = process.argv;
const pic = (n) => `<i style="background-image:url(data:image/png;base64,${fs.readFileSync(`${SRC}/${n}.png`).toString('base64')})"></i>`;
const M = [
  ['ten', '御献立', 'TEMPURA', '#f4efe2', '#2a211a', '#8a2a1c', [['tempura', '天ぷら定食 竹', '1,980'], ['tendon', '海老天丼', '1,650'], ['soba', '天ざる', '1,720'], ['sashimi', 'お造り', '1,480']]],
  ['wa', 'お品書き', 'JAPANESE KITCHEN', '#1d2430', '#efe8d8', '#c9a25a', [['nigiri', 'にぎり 八貫', '1,980'], ['udon', 'きつねうどん', '780'], ['sashimi', '刺身盛合せ', '1,680'], ['yakitori', '串焼き盛合せ', '1,280']]],
  ['yo', '本日のランチ', 'LUNCH', '#f7f3ea', '#33302b', '#b0502c', [['omurice', 'オムライス', '1,180'], ['hamburg', 'ハンバーグ', '1,380'], ['curry', 'カツカレー', '1,080'], ['ramen', '豚骨ラーメン', '920']]],
  ['niku', '鉄板と炭火', 'GRILL', '#2b1512', '#f3e6d2', '#d08a3c', [['meat', '黒毛和牛 盛合せ', '2,980'], ['okonomi', 'お好み焼き', '1,080'], ['yakitori', '炭火串', '1,280'], ['edamame', '枝豆', '420']]],
];
const strips = ['海老', '穴子', 'きす', '蓮根', '南瓜', '大葉', '舞茸', '茄子', '烏賊', '雲丹', '地酒', '冷酒'];
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 }); fs.mkdirSync(OUT, { recursive: true });
  await p.setContent(`<link rel=stylesheet href="https://fonts.googleapis.com/css2?family=Shippori+Mincho:wght@500;700;800&family=Jost:wght@400;500&family=Yuji+Syuku&display=block"><style>*{margin:0;box-sizing:border-box}body{background:#888}
.m{position:absolute;top:0;width:320px;height:450px;padding:20px;font-family:"Shippori Mincho"}.m h1{font-size:37px;font-weight:800;letter-spacing:.12em;text-align:center}.m h2{font:500 11px Jost;letter-spacing:.34em;text-align:center;margin:1px 0 9px}.m div{position:relative;height:84px;border-top:1px solid;padding:8px 0 0 92px}.m i{position:absolute;left:4px;top:3px;width:78px;height:78px;background-size:cover;border-radius:50%}.m b{font-size:20px;display:block}.m u{font:500 17px Jost;text-decoration:none}
.s{position:absolute;top:480px;width:62px;height:300px;font:400 44px "Yuji Syuku";writing-mode:vertical-rl;text-align:center;letter-spacing:.12em;color:#1c1613;line-height:62px;padding-top:12px;background:linear-gradient(90deg,#d8b988,#e9cfa2 30%,#e2c594 70%,#d2b07e)}</style>` +
    M.map((m, i) => `<section class=m id=${m[0]} style="left:${i * 330}px;background:${m[3]};color:${m[4]}"><h1>${m[1]}</h1><h2 style="color:${m[5]}">${m[2]}</h2>${m[6].map(d => `<div style="border-color:${m[5]}">${pic(d[0])}<b>${d[1]}</b><u style="color:${m[5]}">¥${d[2]}</u></div>`).join('')}</section>`).join('') + `<section id=strips style="position:absolute;top:480px;left:0;width:816px;height:300px;background:#22160e">${strips.map((t, i) => `<div class=s style="top:0;left:${i * 68 + 3}px">${t}</div>`).join('')}</section>`, { waitUntil: 'networkidle' });
  await p.evaluate(() => document.fonts.ready); for (const id of [...M.map(m => m[0]), 'strips']) await (await p.$('#' + id)).screenshot({ path: `${OUT}/${id}.png` }); await b.close(); console.log('menus');
})();
