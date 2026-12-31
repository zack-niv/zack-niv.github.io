// =============================================================================
// v23: floor guide boards (フロアガイド / 館内案内図), the tall panel by the escalators or at an entrance:
//   LEFT   every floor of the building, top floor first: floor tile, category (JA + EN), notable tenants (JA + EN, from
//          world/directory.js; the shops Aya sends you to are starred), a legend. The current floor is lit by a
//          translucent yellow band + a red "現在地" tab laid over the shared list texture.
//   RIGHT  a plan of the floor you stand on, turned so that "up" is the way you face the board, with escalator / toilet /
//          locker / gate pictograms, a star on the named shops and a red 現在地 / YOU ARE HERE pin at your position.
//   The Nankai Central Gate board ("area" boards) swaps the list for a station-area guide: which way to Namba CITY, Namba
//   Parks, the Metro lines, Takashimaya, NAMBAWALK, each arrow the true first bearing of the nav route from the board.
//
// MEMORY (phones): textures are shared. One list texture per building (+ one per area board), one plan texture per
// (building, floor, orientation); the position pin, the row highlight and the row tab are quads of ONE tiny shared
// transparent texture, so no board owns pixels of its own. All of it lives in a private 1024 px atlas (the 'sign'
// canvas scale applies on phones) that memdiet frees after upload like every other static sign canvas.
// Driven by Signage (world/signage.js): place() in _place, drawBoard() in _draw, mesh() in _buildMeshes.
// =============================================================================
import * as THREE from 'three';
import { LAYOUT, LEVELS, LEVEL_ORDER, rampEnds } from './layout.js?v=1cbbb27';
import { CELL } from './world.js?v=1cbbb27';
import { BUSINESSES, CATEGORIES, businessBySlot } from './directory.js?v=1cbbb27';
import { drawFloor, THEMES } from '../ui/phone/maprender.js?v=1cbbb27';
import { FACILITY_INFO, DESTINATIONS, EXIT_INFO } from '../ui/phone/places.js?v=1cbbb27';

// board geometry (metres)
// v23 signs2: 3.0 x 2.2 m (was 2.72 x 1.9) so the list type can be read from 3 m
export const BW = 3.0, BH = 2.2, LW = 1.85, PW = 1.05;
// texture density (logical px per metre): lists carry small tenant text, plans are shapes
// v23 signs2: 270 / 190 so that two lists (499 px) fit a 1024 page side by side and five plans fill the shelf under them (3 pages)
const LD = 230, PD = 190;      // v25 round 5: 270 -> 230 so four per-floor lists (426 x 506) share one 1024 page
const PLAN_HEAD = 0.21;      // the header's share of the plan panel
const LPX = [Math.round(LW * LD), Math.round(BH * LD)], PPX = [Math.round(PW * PD), Math.round(BH * PD)];

// ---- buildings -------------------------------------------------------------
const BLD = {
  city: { ja: 'なんばCITY', en: 'Namba CITY', color: '#1f6fb8', zones: ['city'], levels: ['2F', '1F', 'B1'] },
  parks: { ja: 'なんばパークス', en: 'Namba Parks', color: '#5c9e3f', zones: ['parks'], levels: ['8F', '7F', '6F', '5F', '4F', '3F', '2F'] },
  nankai: { ja: '南海なんば駅', en: 'Nankai Namba Station', color: '#F08300', zones: ['nankai'], levels: ['3F', '2F', '1F'] },
};
// what the Nankai floors hold (no tenants there: the concourse and the platforms)
const NANKAI_ROWS = {
  '3F': { ja: '南海線のりば・中央改札口', en: 'Nankai Line platforms · Central Gate', jaL: '1〜8番線　ラピート・高野線・空港急行', enL: 'Tracks 1–8 · rapi:t · Koya Line · Airport Exp.' },
  '2F': { ja: '南海コンコース', en: 'Nankai concourse', jaL: 'きっぷうりば・ロッカー・トイレ・なんばCITY・パークス方面', enL: 'Tickets · lockers · toilets · to Namba CITY & Parks' },
  '1F': { ja: 'タクシー・地上へ', en: 'Taxi · street level', jaL: 'タクシーのりば・コインロッカー・南海通り', enL: 'Taxi rank · coin lockers · Nankai-dori' },
};
const GROUPS = {
  fashion: ['ファッション', 'Fashion'], dining: ['レストラン', 'Restaurants'], cafe: ['カフェ・スイーツ', 'Cafés & sweets'], lifestyle: ['雑貨', 'Lifestyle'],
  outdoor: ['アウトドア', 'Outdoor'], cosmetics: ['コスメ', 'Beauty'], drugstore: ['ドラッグ', 'Drugstore'], books: ['書店', 'Books'], electronics: ['家電', 'Electronics'], other: ['ショップ', 'Shops'],
};
const groupOf = (cat) => {
  if (['fashion', 'shoes', 'accessories', 'eyewear'].includes(cat)) return 'fashion';
  if (['cafe', 'kissaten', 'coffeestand', 'bakery', 'sweets'].includes(cat)) return 'cafe';
  if (['ramen', 'udon', 'okonomiyaki', 'kushikatsu', 'sushi', 'tonkatsu', 'curry', 'tempura', 'tendon', 'izakaya', 'yakiniku', 'omurice', 'takoyaki'].includes(cat)) return 'dining';
  if (['lifestyle', 'hyakuen', 'souvenir', 'gacha', 'florist', 'stationery'].includes(cat)) return 'lifestyle';
  if (cat === 'outdoor') return 'outdoor'; if (cat === 'cosmetics') return 'cosmetics'; if (cat === 'drugstore') return 'drugstore';
  if (cat === 'books') return 'books'; if (cat === 'electronics') return 'electronics';
  return 'other';
};
// the data of one board's list (cached per building + floor): every OTHER floor is one line (tag + categories); the floor you stand on
// lists its tenants by name (JA + EN, from world/directory.js), grouped by category. Every tenant is treated alike (v25 round 5: no star,
// no highlight, no colour for any shop).
const _data = {};
const floorLine = (arr) => {
  const cnt = {}; for (const b of arr) { const g = groupOf(b.cat); cnt[g] = (cnt[g] || 0) + 1; }
  const order = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]);
  let ja, en;
  if (order.length && cnt[order[0]] / arr.length >= 0.6) { ja = GROUPS[order[0]][0]; en = GROUPS[order[0]][1]; }
  else { const t = order.slice(0, 2); ja = t.map(g => GROUPS[g][0]).join('・'); en = t.map(g => GROUPS[g][1]).join(' & '); }
  return { ja, en };
};
export function buildingData(key, level) {
  const ck = key + '|' + level;
  if (_data[ck]) return _data[ck];
  const B = BLD[key], rows = [];
  let here = null;
  for (const lv of B.levels) {
    if (key === 'nankai') { const r = NANKAI_ROWS[lv]; rows.push({ level: lv, tag: LEVELS[lv].label, ja: r.ja, en: r.en, jaL: r.jaL, enL: r.enL }); continue; }
    const arr = BUSINESSES.filter(b => b.zone === B.zones[0] && b.level === lv && b.cat !== 'closed' && b.en);
    const row = { level: lv, tag: LEVELS[lv].label, ...floorLine(arr) };
    if (lv === level) {
      // tenants grouped by category group (largest group first), each group sorted by English name
      const by = {}; for (const b of arr) (by[groupOf(b.cat)] = by[groupOf(b.cat)] || []).push(b);
      row.groups = Object.keys(by).sort((a, b) => by[b].length - by[a].length || (a < b ? -1 : 1)).map(g => ({ ja: GROUPS[g][0], en: GROUPS[g][1], items: by[g].slice().sort((p, q) => p.en.localeCompare(q.en)).map(b => ({ ja: b.ja, en: b.en })) }));
      row.count = arr.length; here = row;
    }
    rows.push(row);
  }
  return (_data[ck] = { key, level, ...B, rows, here });
}

// ---- footprint of a building's floor (m) -------------------------------------
function footprint(bkey, level) {
  const B = BLD[bkey]; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (const s of LAYOUT.spaces) {
    if (s.level !== level || !B.zones.includes(s.zone) || (s.outdoor && !(bkey === 'parks' && s.id === 'parks_canyon'))) continue;   // v25: the canyon is on the Parks 2F plan (the stand is there)
    if (s.rect) { x0 = Math.min(x0, s.rect[0]); z0 = Math.min(z0, s.rect[1]); x1 = Math.max(x1, s.rect[2]); z1 = Math.max(z1, s.rect[3]); }
    else for (const [x, z] of s.poly) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
  }
  if (x0 > x1) return null;
  return [x0 - 2, z0 - 2, x1 + 2, z1 + 2];
}

// ---- the shared little texture: pin, dot, highlight, row tab ------------------
const PIN = { tab: [2, 4, 252, 84], dot: [80, 104, 96, 120] };

export class FloorGuides {
  // sig = the Signage instance; K = its drawing kit { Atlas, JA, EN, measW, fitFont, picto, rr, drawArrow, lcanvas }
  constructor(sig, K) { this.sig = sig; this.K = K; this.boards = []; this.rects = new Map(); this.plans = new Map(); }

  // ---------------------------------------------------------------------------
  // PLACEMENT: every guide hangs on a wall (v27). The old search took the wall line of the shop fronts for granted (x = 5 the whole length of the mall, also
  // where the front is missing and the floor is open), only added penalties and kept the least bad spot, and the hand-placed stands were not checked at
  // all: a guide hung over an atrium and four stood across a corridor. Now a spec names the spot and the way the board faces; _site() finds the nearest
  // real wall that passes every rule, and where there is none the guide is not installed.
  // ---------------------------------------------------------------------------
  place(specs) {
    const sig = this.sig;
    for (const sp of specs) {
      const m = this._site(sp);
      if (!m) { console.warn('[floorguide] no wall for the guide', sp.level, sp.x, sp.z); continue; }
      const s = sig._add({ kind: 'fguide', level: sp.level, x: m.x, z: m.z, nx: sp.nx, nz: sp.nz, w: BW, h: BH, yc: 1.6, op: sp.bld === 'city' ? 'city' : sp.bld === 'parks' ? 'parks' : 'nankai',
        single: true, cat: 'guide', bld: sp.bld, area: !!sp.area, major: true, label: sp.label || '', clear: m.clear, landing: m.landing, mapX: sp.mapX, mapZ: sp.mapZ, fill: sp.fill });
      this.boards.push(s);
    }
  }
  // the rules of a place, for a board `w` wide (BW) on a wall facing (nx, nz):
  //   behind   one unbroken wall, nothing else mounted there (hose, door, notice, poster, toilets)
  //   in front plain floor over the whole width, CLEAR metres deep: no opening, escalator, track, room, railing or object (the reader and one free lane)
  //   landing  the reader's place is LANDING metres or more from the foot and the head of every escalator and stair
  _site(sp) {
    const { world, architecture, props } = this.sig.ctx, { nx, nz, level } = sp, CLEAR = 3, LANDING = 3, g = world.grids[level], hw = (sp.w || BW) / 2 + 0.2;
    const tx = Math.abs(nz), tz = Math.abs(nx), obs = world.obstacles[level] || [];
    const free = (x, z) => {
      const i = g.cellOf(x, z); if (i < 0 || g.type[i] !== CELL.WALK || LAYOUT.spaces[g.space[i]].kind === 'room') return false;
      return !obs.some(o => { const c = Math.cos(o.rot || 0), s = Math.sin(o.rot || 0), dx = x - o.cx, dz = z - o.cz; return Math.abs(dx * c + dz * s) < o.hx + 0.05 && Math.abs(-dx * s + dz * c) < o.hz + 0.05; });
    };
    const mouths = LAYOUT.ramps.filter(r => r.lower === level || r.upper === level).map(r => { const E = rampEnds(r)[r.lower === level ? 'low' : 'high'], h = r.walkWidth / 2; return r.axis === 'z' ? [E.x - h, E.z, E.x + h, E.z] : [E.x, E.z - h, E.x, E.z + h]; });
    const wk = architecture && ((architecture.K && architecture.K.wallItems) || architecture.wallItems);      // (the public list is taken before the walls are dressed and stays empty)
    const items = [...(wk || []).map(w => [w.level, w.x, w.z, w.w / 2]), ...((props && props.wallItems) || []).map(w => [w.level, w.x, w.z, w.a / 2]),
      ...this.sig.facilities.filter(f => !f.pole).map(f => [f.level, f.x, f.z, 1.7])].filter(w => w[0] === level);
    //   overhead no hanging board over the reader's head: seen from three metres it would cover the top of the guide
    const over = this.sig.signs.filter(q => q.level === level && ['hang', 'way', 'esc', 'dirs', 'gate', 'exitHang'].includes(q.kind)).map(q => { const l = (q.w || q.maxW || 5) / 2; return [q.x, q.z, Math.abs(q.nz) * l + 0.2, Math.abs(q.nx) * l + 0.2]; });
    let best = null;
    for (const e of world.edges[level] || []) {
      if (e.kind !== 'wall' && e.kind !== 'partition') continue;
      const vert = e.ax === e.bx; if (vert !== (nx !== 0)) continue;
      const lo = vert ? Math.min(e.az, e.bz) : Math.min(e.ax, e.bx), hi = vert ? Math.max(e.az, e.bz) : Math.max(e.ax, e.bx);
      for (let t = lo + hw; t <= hi - hw + 1e-6; t += 0.25) {
        const x = vert ? e.ax : t, z = vert ? t : e.az, d = Math.hypot(x - sp.x, z - sp.z);
        if (d > (sp.reach || 9) || (best && d >= best.d)) continue;
        if (items.some(w => Math.abs((w[1] - x) * nx + (w[2] - z) * nz) < 0.7 && Math.abs((w[1] - x) * tx + (w[2] - z) * tz) < w[3] + hw)) continue;
        if (over.some(q => { const a = Math.abs((q[0] - x) * tx + (q[1] - z) * tz) - (q[2] * tx + q[3] * tz), o = (q[0] - x) * nx + (q[1] - z) * nz, d2 = q[2] * tz + q[3] * tx; return a < hw + 0.4 && o + d2 > 0 && o - d2 < 3.5; })) continue;
        let clear = 12;
        for (let u = -hw; u <= hw + 1e-6 && clear >= CLEAR; u += hw / 4) { let q = 0.15; while (q < clear && free(x + tx * u + nx * q, z + tz * u + nz * q)) q += 0.25; clear = Math.min(clear, q); }
        if (clear < CLEAR) continue;
        // the reader's place: the width of the board, 0.3 to 1.6 m in front of it
        let landing = 99;
        for (const m of mouths) for (let u = -hw; u <= hw + 1e-6; u += hw / 2) for (const q of [0.3, 1.6]) for (const k of [0, 0.5, 1]) landing = Math.min(landing, Math.hypot(x + tx * u + nx * q - m[0] - (m[2] - m[0]) * k, z + tz * u + nz * q - m[1] - (m[3] - m[1]) * k));
        if (landing < LANDING) continue;
        best = { x: x + nx * 0.05, z: z + nz * 0.05, d, clear, landing };
      }
    }
    return best;
  }

  // ---------------------------------------------------------------------------
  // DRAW: allocate + paint the shared textures (once each) and set the board's refs
  // ---------------------------------------------------------------------------
  _atlas() { return this.atlas || (this.atlas = new this.K.Atlas(1024)); }
  _paint(rect, fn) {
    const g = rect.page.g;
    g.save(); g.beginPath(); g.rect(rect.x, rect.y, rect.w, rect.h); g.clip(); g.translate(rect.x, rect.y);
    try { fn(g, rect.w, rect.h); } catch (e) { console.warn('[floorguide]', e); }
    g.restore();
  }
  // lists first (they are the tall ones), plans after: called by Signage once, before it draws anything else
  drawAll() {
    const at = this._atlas();
    for (const s of this.boards) if (!s.area && !this.rects.has('list|' + s.bld + '|' + s.level)) {
      const r = at.alloc(LPX[0], LPX[1]); this.rects.set('list|' + s.bld + '|' + s.level, r);
      this._paint(r, (g, W, H) => this._drawList(g, W, H, buildingData(s.bld, s.level), s));
    }
    for (const s of this.boards) {
      if (s.area) { s.listRect = at.alloc(LPX[0], LPX[1]); this._paint(s.listRect, (g, W, H) => this._drawArea(g, W, H, s)); }
      else s.listRect = this.rects.get('list|' + s.bld + '|' + s.level);
    }
    for (const s of this.boards) {
      const f = [-s.nx, -s.nz], rot = ((Math.round(Math.atan2(f[0], -f[1]) / (Math.PI / 4)) % 8) + 8) % 8, fp = footprint(s.bld, s.level);
      if (!fp) continue;
      // the boards of one floor that face the same way share one plan, its window laid over all of them
      const same = this.boards.filter(q => q.bld === s.bld && q.level === s.level && q.nx === s.nx && q.nz === s.nz);
      const key = `plan|${s.bld}|${s.level}|${rot}`;
      let rec = this.plans.get(key);
      if (!rec) {
        const rect = at.alloc(PPX[0], PPX[1]);
        rec = { rect, rot, fp, at: [s.mapX != null ? s.mapX : same.reduce((a, q) => a + q.x, 0) / same.length, s.mapZ != null ? s.mapZ : same.reduce((a, q) => a + q.z, 0) / same.length], fill: s.fill || 0.92 }; this.plans.set(key, rec);
        this._paint(rect, (g, W, H) => this._drawPlan(g, W, H, s, rec));
      }
      s.plan = rec;
    }
    this._pin();
  }
  // texture pages -> THREE textures is done by Signage (it owns pageMats); the pin has its own tiny material
  _pin() {
    const c = this.K.lcanvas(256, 256, 'sign'), g = c.getContext('2d'), { JA, EN } = this.K;
    g.clearRect(0, 0, 256, 256);
    const [dx, dy, dw, dh] = PIN.dot, mx = dx + dw / 2, my = dy + 78;
    // the point, with the way you look at the board (up) over it
    g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(mx, dy + 2); g.lineTo(mx + 30, dy + 52); g.lineTo(mx - 30, dy + 52); g.closePath(); g.fill(); g.beginPath(); g.arc(mx, my, 40, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#d7191f'; g.beginPath(); g.moveTo(mx, dy + 12); g.lineTo(mx + 21, dy + 48); g.lineTo(mx - 21, dy + 48); g.closePath(); g.fill(); g.beginPath(); g.arc(mx, my, 32, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(mx, my, 13, 0, Math.PI * 2); g.fill();
    const [tx, ty, tw, th] = PIN.tab;
    g.fillStyle = '#ffffff'; this.K.rr(g, tx, ty, tw, th, 14); g.fill(); g.fillStyle = '#d7191f'; this.K.rr(g, tx + 4, ty + 4, tw - 8, th - 8, 11); g.fill();
    g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = JA(44, 900); g.fillText('現在地', tx + tw * 0.31, ty + th * 0.53); g.font = EN(34, 800); g.fillText('HERE', tx + tw * 0.78, ty + th * 0.54);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -12 });   // -12: stays in front of the board's face, which carries -8 (signage.js faceMat)
    m.name = 'guide_pin';
    this.pin = { canvas: c, tex, mat: m, page: { canvas: c } };
  }

  // ---- list texture ----------------------------------------------------------
  // header, the floors above the current one (one line each), the CURRENT floor with its tenants by name grouped by category,
  // the floors below (one line each), the legend. Text sizes: the tenant block is fitted to the room that is left (see _fitTenants).
  _drawList(g, W, H, bld, board) {
    const { JA, EN, fitFont, measW } = this.K;
    g.fillStyle = '#f8f6ef'; g.fillRect(0, 0, W, H);
    const hh = Math.round(H * 0.095);
    g.fillStyle = '#24272c'; g.fillRect(0, 0, W, hh); g.fillStyle = bld.color; g.fillRect(0, hh - 4, W, 4);
    g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = '#ffffff';
    fitFont(g, bld.ja, p => JA(p, 900), 22, W * 0.58); g.fillText(bld.ja, 12, hh * 0.32);
    g.fillStyle = '#d3d7dd'; fitFont(g, bld.en, p => EN(p, 700), 14, W * 0.58); g.fillText(bld.en, 12, hh * 0.76);
    g.textAlign = 'right'; g.fillStyle = '#ffffff'; g.font = JA(17, 900); g.fillText('フロアガイド', W - 10, hh * 0.32);
    g.fillStyle = '#d3d7dd'; g.font = EN(12, 800); g.fillText('FLOOR GUIDE', W - 10, hh * 0.76);
    const legH = 44, ROW = 20, top = hh + 3, bot = H - legH;
    const iHere = bld.rows.findIndex(r => r.level === bld.level);
    const nOther = bld.rows.length - 1;
    // one-line floor row
    const oneLine = (r, y, h) => {
      g.fillStyle = '#ece9df'; g.fillRect(0, y, W, h); g.fillStyle = '#cfcabd'; g.fillRect(0, y + h - 1, W, 1);
      g.fillStyle = bld.color; this.K.rr(g, 4, y + 2, 44, h - 4, 5); g.fill();
      g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = EN(Math.min(h * 0.62, 18), 900); g.fillText(r.tag, 26, y + h * 0.54);
      g.textAlign = 'left'; g.fillStyle = '#16191d';
      const x0 = 56, mw = W - x0 - 6, ja = r.ja, en = r.en;
      const jp = Math.min(h * 0.6, 15); g.font = JA(jp, 900); const jw = measW(g, ja);
      g.font = EN(jp * 0.8, 700); const ew = measW(g, en);
      const k = Math.min(1, mw / (jw + 10 + ew));
      g.font = JA(jp * k, 900); g.fillText(ja, x0, y + h * 0.52); g.fillStyle = '#4b5058'; g.font = EN(jp * 0.8 * k, 700); g.fillText(en, x0 + jw * k + 10 * k, y + h * 0.52);
    };
    // the floors above / the current floor block / the floors below
    let y = top;
    const rowsAbove = bld.rows.slice(0, iHere), rowsBelow = bld.rows.slice(iHere + 1);
    for (const r of rowsAbove) { oneLine(r, y, ROW); y += ROW; }
    const hereTop = y, hereH = bot - y - rowsBelow.length * ROW;
    const r = bld.rows[iHere];
    // the current floor: tag tile + 現在地 tab (painted), then the tenants
    g.fillStyle = '#fff6c9'; g.fillRect(0, hereTop, W, hereH);
    g.fillStyle = '#e0b800'; g.fillRect(0, hereTop, W, 2); g.fillRect(0, hereTop + hereH - 2, W, 2);
    const th = 26;
    g.fillStyle = bld.color; this.K.rr(g, 4, hereTop + 4, 60, th - 2, 6); g.fill();
    g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = EN(24, 900); g.fillText(r.tag, 34, hereTop + 4 + (th - 2) / 2 + 1);
    g.textAlign = 'left'; g.fillStyle = '#16191d';
    if (r.groups) {
      fitFont(g, r.ja, p => JA(p, 900), 15, W - 70 - 154); g.fillText(r.ja, 72, hereTop + 11);
      g.fillStyle = '#5c616a'; fitFont(g, r.en, p => EN(p, 700), 11, W - 70 - 154); g.fillText(r.en, 72, hereTop + 24);
    } else {
      fitFont(g, r.ja, p => JA(p, 900), 15, W - 70 - 96); g.fillText(r.ja, 72, hereTop + 11);
      g.fillStyle = '#5c616a'; fitFont(g, r.en, p => EN(p, 700), 11, W - 70 - 96); g.fillText(r.en, 72, hereTop + 26);
    }
    const tx = W - 150; g.fillStyle = '#d7191f'; this.K.rr(g, tx, hereTop + 4, 146, th - 2, 6); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = JA(15, 900); g.fillText('現在地', tx + 32, hereTop + 4 + (th - 2) / 2 + 1); g.font = EN(11, 800); g.fillText('YOU ARE HERE', tx + 96, hereTop + 4 + (th - 2) / 2 + 1);
    g.textAlign = 'left';
    const area = [4, hereTop + th + 6, W - 8, hereH - th - 10];
    if (r.groups) { (this.fits = this.fits || {})[bld.key + ' ' + bld.level] = this._tenants(g, r.groups, area); }
    else {
      // Nankai: what the floor holds, two lines
      g.fillStyle = '#16191d'; fitFont(g, r.jaL, p => JA(p, 900), 22, area[2] - 6); g.fillText(r.jaL, 8, area[1] + 24);
      g.fillStyle = '#4b5058'; fitFont(g, r.enL, p => EN(p, 700), 16, area[2] - 6); g.fillText(r.enL, 8, area[1] + 54);
    }
    y = hereTop + hereH;
    for (const q of rowsBelow) { oneLine(q, y, ROW); y += ROW; }
    this._legend(g, W, H, bld);
  }
  // fit ALL tenants of the floor into the area [x, y, w, h]: groups flow into 1-3 columns. v26 F11: the English name sets the size (it is what a visitor
  // reads from 2 m, 6 cm or more): the Japanese stands small over it, or, on a floor with 40 names, beside it where there is room; a long name is condensed
  // (down to 0.7) before the type gets smaller. Returns { cols, mode, em (English, logical px) } for the report.
  _tenants(g, groups, [ax, ay, aw, ah]) {
    const { JA, EN, measW } = this.K, items = [], GAP = 7;
    for (const gr of groups) { items.push({ h: true, ja: gr.ja, en: gr.en }); for (const t of gr.items) items.push(t); }
    const attempt = (cols, mode, em) => {
      const cw = (aw - GAP * (cols - 1)) / cols, two = mode === 'two', rowH = two ? em * 1.95 : em * 1.24, hdrH = em * 1.05;
      g.font = EN(em, 700);
      for (const it of items) if (!it.h && measW(g, it.en) * 0.7 > cw - 4) return null;
      const colsOut = [[]]; let used = 0, c = 0;      // a header never ends a column
      for (const it of items) {
        const hgt = it.h ? hdrH : rowH;
        if (used + hgt + (it.h ? rowH : 0) > ah + 0.01 && used > 0) { if (++c >= cols) return null; colsOut.push([]); used = 0; }
        colsOut[c].push([it, used, hgt]); used += hgt;
      }
      return { cols, mode, em, cw, colsOut };
    };
    let best = null;
    for (const [mode, lo] of [['two', 14], ['one', 6]]) {
      for (let em = 22; em >= lo && !best; em -= 1) for (let cols = 1; cols <= 3 && !best; cols++) best = attempt(cols, mode, em);
      if (best) break;
    }
    if (!best) return null;
    const { em, cw } = best;
    // one line of text, condensed to `mw` when it is longer; returns its drawn width
    const put = (text, font, x, y, mw) => { g.font = font; const w = measW(g, text), k = Math.min(1, mw / w); g.save(); g.translate(x, y); g.scale(k, 1); g.fillText(text, 0, 0); g.restore(); return w * k; };
    g.textBaseline = 'middle'; g.textAlign = 'left';
    best.colsOut.forEach((col, ci) => {
      const x0 = ax + ci * (cw + GAP), x = x0 + 2;
      for (const [it, y0, hgt] of col) {
        const y = ay + y0;
        if (it.h) { g.fillStyle = '#e8e2cc'; g.fillRect(x0, y, cw, hgt - 1); g.fillStyle = '#6b4a00'; const w = put(it.en, EN(em * 0.78, 800), x, y + hgt * 0.5, cw - 4); if (cw - w > em * 5) put(it.ja, JA(em * 0.7, 900), x + w + 6, y + hgt * 0.5, cw - w - 10); continue; }
        g.fillStyle = '#16191d';
        if (best.mode === 'two') { put(it.ja, JA(em * 0.72, 700), x, y + em * 0.5, cw - 4); put(it.en, EN(em, 700), x, y + em * 1.36, cw - 4); continue; }
        const w = put(it.en, EN(em, 700), x, y + hgt * 0.52, cw - 4), room = cw - 4 - w - 5;
        if (it.ja !== it.en) { g.font = JA(em * 0.68, 700); if (measW(g, it.ja) * 0.8 <= room) { g.fillStyle = '#4b5058'; put(it.ja, JA(em * 0.68, 700), x + w + 5, y + hgt * 0.52, room); } }
      }
    });
    return { count: items.filter(q => !q.h).length, em, cols: best.cols, mode: best.mode };
  }
  _legend(g, W, H, bld) {
    const { JA, EN, picto } = this.K, y = H - 44;
    g.fillStyle = '#e4e0d4'; g.fillRect(0, y, W, 44);
    const items = [['escalator', '#3b6fb6', 'エスカレーター', 'Escalator'], ['toilet', '#2b6cb0', 'トイレ', 'Toilets'], ['locker', '#4a5568', 'ロッカー', 'Lockers'], ['star', '#d7191f', '現在地', 'You are here']];
    // v25: on the CITY and Parks boards the Midosuji line (the way to the subway, B1 of Namba CITY) replaces the lockers
    if (bld && (bld.key === 'city' || bld.key === 'parks')) items[2] = ['midosuji', '#E5171F', '御堂筋線', 'Midosuji · B1'];
    const cw = W / items.length;
    items.forEach(([kind, col, ja, en], i) => {
      const cx = i * cw + 20, cy = y + 22;
      if (kind === 'midosuji') { g.fillStyle = col; g.beginPath(); g.arc(cx, cy, 15, 0, Math.PI * 2); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = EN(18, 900); g.fillText('M', cx, cy + 1); }
      else if (kind === 'star') { g.fillStyle = '#d7191f'; g.beginPath(); g.arc(cx, cy, 12, 0, Math.PI * 2); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(cx, cy, 5.5, 0, Math.PI * 2); g.fill(); }
      else picto(g, kind, cx, cy, 30, '#ffffff', col);
      g.fillStyle = '#1f2328'; g.textAlign = 'left'; g.textBaseline = 'middle';
      this.K.fitFont(g, ja, p => JA(p, 900), 12, cw - 28); g.fillText(ja, cx + 22, cy - 7);
      g.fillStyle = '#5c616a'; this.K.fitFont(g, en, p => EN(p, 700), 10, cw - 28); g.fillText(en, cx + 22, cy + 9);
    });
  }

  // ---- the station-area list (Nankai Central Gate): arrows from the nav ----------
  _drawArea(g, W, H, s) {
    const { JA, EN, fitFont, measW, drawArrow } = this.K, sig = this.sig;
    g.fillStyle = '#f8f6ef'; g.fillRect(0, 0, W, H);
    const hh = Math.round(H * 0.16);
    g.fillStyle = '#24272c'; g.fillRect(0, 0, W, hh); g.fillStyle = '#F08300'; g.fillRect(0, hh - 6, W, 6);
    g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = '#fff';
    fitFont(g, 'なんば駅周辺案内図', p => JA(p, 900), 42, W * 0.7); g.fillText('なんば駅周辺案内図', 14, hh * 0.40);
    g.fillStyle = '#d3d7dd'; fitFont(g, 'Station area guide · where to from here', p => EN(p, 700), 22, W - 28); g.fillText('Station area guide · where to from here', 14, hh * 0.76);
    const rows = s.areaRows || [];
    const top = hh + 8, rh = Math.min(84, (H - top - 8) / Math.max(1, rows.length));
    rows.forEach((r, i) => {
      const y = top + i * rh;
      g.fillStyle = i % 2 ? '#f8f6ef' : '#ece9df'; g.fillRect(0, y, W, rh);
      // arrow disc: up = straight on, as you face this board
      g.fillStyle = r.color; g.beginPath(); g.arc(rh * 0.5 + 6, y + rh / 2, rh * 0.42, 0, Math.PI * 2); g.fill();
      drawArrow(g, rh * 0.5 + 6, y + rh / 2, rh * 0.5, r.ang, '#ffffff');
      const x0 = rh + 16, mw = W - x0 - 78;
      g.textAlign = 'left'; g.fillStyle = '#16191d'; fitFont(g, r.ja, p => JA(p, 900), rh * 0.4, mw); g.fillText(r.ja, x0, y + rh * 0.34);
      g.fillStyle = '#5c616a'; fitFont(g, r.en, p => EN(p, 700), rh * 0.27, mw); g.fillText(r.en, x0, y + rh * 0.74);
      if (r.lvl) {
        g.fillStyle = '#24272c'; this.K.rr(g, W - 72, y + rh * 0.2, 64, rh * 0.6, 8); g.fill();
        g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = EN(rh * 0.32, 900); g.fillText((r.dir > 0 ? '↑' : '↓') + r.lvl, W - 40, y + rh * 0.5);
      }
    });
  }

  // ---- plan texture -------------------------------------------------------------
  _drawPlan(g, W, H, s, rec) {
    const { JA, EN, picto, rr, measW } = this.K, sig = this.sig, world = sig.ctx.world, bld = BLD[s.bld];
    const [x0, z0, x1, z1] = rec.fp, th = -rec.rot * Math.PI / 4;
    g.fillStyle = '#f8f6ef'; g.fillRect(0, 0, W, H);
    // v39: the floor you are on is the headline (0.36 m, it was 0.18 m): read from the landing, the words under it from close by
    const hh = Math.round(H * PLAN_HEAD);
    g.fillStyle = '#24272c'; g.fillRect(0, 0, W, hh); g.fillStyle = bld.color; g.fillRect(0, hh - 5, W, 5);
    g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = EN(68, 900); g.fillText(LEVELS[s.level].label, 8, hh * 0.4);
    g.font = JA(13, 900); g.fillText('フロアマップ', 10, hh * 0.83); g.fillStyle = '#d3d7dd'; g.font = EN(11.5, 700); g.fillText('FLOOR MAP', 96, hh * 0.835);
    const mx = 5, my = hh + 5, mw = W - 10, mh = H - my - 5;
    // v27: the plan is a WINDOW on the floor. A mall 220 m long drawn whole across a panel 1 m wide was a strip 5 cm high (Namba CITY), and a floor turned by
    // 45 degrees filled a fifth of the panel (Parks). The scale now fills the panel's tighter side (`fill` of it) and the window slides along the building to
    // the place where the board hangs, never past the end of the floor.
    const c = Math.cos(th), sn = Math.sin(th), fx = (x0 + x1) / 2, fz = (z0 + z1) / 2;
    const bw = Math.abs((x1 - x0) / 2 * c) + Math.abs((z1 - z0) / 2 * sn), bh = Math.abs((x1 - x0) / 2 * sn) + Math.abs((z1 - z0) / 2 * c);
    const fit = Math.min(mw / (bw * 2), mh / (bh * 2)), cover = Math.max(mw / (bw * 2), mh / (bh * 2)), sc = Math.max(fit, cover * rec.fill);
    const du = Math.max(0, bw - mw / sc / 2), dv = Math.max(0, bh - mh / sc / 2), lim = (v, m) => Math.max(-m, Math.min(m, v));
    const rx = rec.at[0] - fx, rz = rec.at[1] - fz, u = lim(rx * c - rz * sn, du), v = lim(rx * sn + rz * c, dv);
    const cx = fx + u * c + v * sn, cz = fz - u * sn + v * c;
    rec.sc = sc; rec.used = [Math.min(1, bw * 2 * sc / mw), Math.min(1, bh * 2 * sc / mh)];      // the share of the panel the floor fills (read by the sign tests)
    const ox = mx + mw / 2, oy = my + mh / 2, wr = Math.hypot(mw, mh) / sc / 2;
    rec.proj = (x, z) => { const dx = (x - cx) * sc, dz = (z - cz) * sc; return [ox + dx * c - dz * sn, oy + dx * sn + dz * c]; };
    rec.W = W; rec.H = H; rec.marks = [];
    g.save(); g.beginPath(); g.rect(mx, my, mw, mh); g.clip();
    g.fillStyle = '#eceae3'; g.fillRect(mx, my, mw, mh);
    g.save(); g.translate(ox, oy); g.rotate(th); g.scale(sc, sc); g.translate(-cx, -cz);
    drawFloor(g, world, s.level, THEMES.guide, { bounds: [cx - wr, cz - wr, cx + wr, cz + wr], businessBySlot });
    g.restore();
    const proj = rec.proj, inMap = (px, py, m = 0) => px > mx + m && px < mx + mw - m && py > my + m && py < my + mh - m;
    // escalators / stairs: one tile per bank, an arrow for the way it carries you from this floor
    const banks = new Map();
    for (const r of LAYOUT.ramps) {
      if (r.lower !== s.level && r.upper !== s.level) continue;
      if (EXIT_INFO && Object.values(EXIT_INFO).some(e => e.ramp === r.id)) continue;
      const k = r.bank || r.id; if (!banks.has(k)) banks.set(k, []); banks.get(k).push(r);
    }
    for (const [, rs] of banks) {
      const r = rs[0]; let ax = 0, az = 0;
      for (const q of rs) { ax += (q.rect[0] + q.rect[2]) / 2; az += (q.rect[1] + q.rect[3]) / 2; }
      const [px, py] = proj(ax / rs.length, az / rs.length);
      if (!inMap(px, py, 6)) continue;
      // the pictogram, and the floor it takes you to
      const up = r.lower === s.level, lab = LEVELS[up ? r.upper : r.lower].label;
      g.font = EN(15, 800); const lw = measW(g, lab) + 20, w = 24 + lw, qx = Math.max(mx + 2, Math.min(mx + mw - w - 2, px - w / 2));
      g.fillStyle = '#1d4f91'; rr(g, qx, py - 13, w, 26, 4); g.fill();
      picto(g, r.kind === 'escalator' ? 'escalator' : 'stairs', qx + 13, py, 24, '#ffffff', null);
      g.fillStyle = '#ffffff'; g.beginPath(); const ax2 = qx + 31, d = up ? -1 : 1; g.moveTo(ax2, py + d * 6); g.lineTo(ax2 + 5.5, py - d * 4); g.lineTo(ax2 - 5.5, py - d * 4); g.closePath(); g.fill();
      g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(lab, qx + 39, py + 1);
      rec.marks.push([qx, py - 13, w, 26]);
    }
    for (const f of sig.facilities) {
      if (f.level !== s.level || f.pole) continue;
      const [px, py] = proj(f.x + f.nx, f.z + f.nz);
      if (!inMap(px, py, 6)) continue;
      picto(g, FACILITY_INFO[f.kind].picto, px, py, 24, '#ffffff', f.kind === 'toilet' ? '#2b6cb0' : '#4a5568'); rec.marks.push([px - 12, py - 12, 24, 24]);
    }
    // fare gates
    for (const gt of LAYOUT.gates) {
      if (gt.level !== s.level || gt.line !== 'nankai') continue;
      const [px, py] = proj(gt.axis === 'x' ? (gt.from + gt.to) / 2 : gt.at, gt.axis === 'x' ? gt.at : (gt.from + gt.to) / 2);
      if (!inMap(px, py, 4)) continue;
      g.fillStyle = '#24272c'; rr(g, px - 40, py - 12, 80, 24, 5); g.fill(); rec.marks.push([px - 40, py - 12, 80, 24]);
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = JA(12, 900); g.fillText(gt.ja, px, py - 3); g.font = EN(7.5, 800); g.fillText('CENTRAL GATE', px, py + 7.5);
    }
    g.restore();
    // north mark
    g.save(); g.translate(W - 18, hh * 0.72); g.rotate(th);
    g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(0, -13); g.lineTo(6, 4); g.lineTo(-6, 4); g.closePath(); g.fill();
    g.rotate(-th); g.fillStyle = '#ffffff'; g.font = EN(10, 900); g.textAlign = 'center'; g.fillText('N', Math.sin(-th) * 0 + 0, 14); g.restore();
  }

  // ---------------------------------------------------------------------------
  // MESH: housing, list quad, plan quad, the point and its tag
  // ---------------------------------------------------------------------------
  mesh(b, s, housing) {
    const sig = this.sig, y = s.y0 + s.yc, dep = 0.08;
    const nx = s.nx, nz = s.nz, rx = nz, rz = -nx, rotY = Math.atan2(nx, nz);
    const fx = s.x + nx * (dep + 0.004), fz = s.z + nz * (dep + 0.004);
    b.box(housing, s.x + nx * dep / 2, y, s.z + nz * dep / 2, BW + 0.1, BH + 0.1, dep, rotY);
    const at = (u, v, d = 0) => [fx + rx * u + nx * d, y + v, fz + rz * u + nz * d];
    // list (left) and plan (right)
    const lu = -BW / 2 + 0.03 + LW / 2, pu = BW / 2 - 0.03 - PW / 2;
    if (s.listRect) { const p = at(lu, 0); sig._quadRect(b, s.listRect, p[0], p[1], p[2], nx, nz, LW, BH); }
    if (s.plan) { const p = at(pu, 0); sig._quadRect(b, s.plan.rect, p[0], p[1], p[2], nx, nz, PW, BH); }
    if (!this.pin) return;
    const pm = this.pin.mat, pg = this.pin.page, F = 0.004;
    const reg = (a) => ({ page: pg, x: a[0], y: a[1], w: a[2], h: a[3] });
    // pin: the dot at our position on the plan, the callout above it
    if (s.plan && s.plan.proj) {
      const [px, py] = s.plan.proj(s.x + nx * 1.2, s.z + nz * 1.2);
      const u = pu - PW / 2 + (px / s.plan.W) * PW, v = BH / 2 - (py / s.plan.H) * BH;
      const dW = 0.12, dH = dW * 1.25, tW = 0.33, tH = 0.11, k = s.plan.W / PW;
      let p = at(u, v + dH * 0.15, F); sig._quadRect(b, reg(PIN.dot), p[0], p[1], p[2], nx, nz, dW, dH, pm);
      // the tag beside the point, where it covers no pictogram and stays on the map
      const spots = [[0, -0.125], [0, 0.15], [0.24, 0], [-0.24, 0], [0.18, -0.125], [-0.18, -0.125], [0.18, 0.15], [-0.18, 0.15], [0, -0.26], [0, 0.28]];
      let bs = null;
      for (const [a, e] of spots) {
        const qx = px + a * k - tW * k / 2, qy = py - e * k - tH * k / 2, w = tW * k, h = tH * k; let bad = Math.hypot(a, e) * 10;
        bad += (Math.max(0, 6 - qx) + Math.max(0, qx + w - s.plan.W + 6)) * 8 + (Math.max(0, s.plan.H * (PLAN_HEAD + 0.015) - qy) + Math.max(0, qy + h - s.plan.H + 6)) * 8;
        for (const m of s.plan.marks) bad += Math.max(0, Math.min(qx + w, m[0] + m[2]) - Math.max(qx, m[0])) * Math.max(0, Math.min(qy + h, m[1] + m[3]) - Math.max(qy, m[1])) * 0.5;
        if (!bs || bad < bs.bad) bs = { bad, a, e };
      }
      const cu = Math.max(pu - PW / 2 + tW / 2 + 0.03, Math.min(pu + PW / 2 - tW / 2 - 0.03, u + bs.a));
      p = at(cu, v + bs.e, F * 1.5); sig._quadRect(b, reg(PIN.tab), p[0], p[1], p[2], nx, nz, tW, tH, pm);
    }
    // (v25 round 5: the current floor's block, its 現在地 tab included, is painted into the list texture itself)
  }
}
