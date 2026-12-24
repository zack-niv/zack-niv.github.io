// =============================================================================
// Operational departure boards (発車案内), driven by the timetable.
//   - Nankai concourse boards (2F / 3F): LED, black, coloured train types,
//     one row per track (3F) or next departures (2F); JA / EN pages alternate.
//   - Midosuji gate board: Osaka Metro LCD, track 1 | track 2, the next train each.
//   - Hanging platform boards (double-sided) on every platform.
// Canvases redraw only when their content key changes, at most one board per
// frame, and only for boards near the player (others keep their last frame).
// =============================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvas, canvasTex, JP, EN, fitText } from './textures.js?v=a764b33';
import { LINES, TYPES, DESTS, hhmm } from './timetable.js?v=a764b33';
import { LEVELS } from '../layout.js?v=a764b33';

const LCD_NAVY = '#0b1830';

export class Boards {
  constructor(ctx, transit) {
    this.ctx = ctx; this.transit = transit;
    this.boards = [];
    this._rr = 0;
  }

  add(o) {
    // o: { id, kind, level, x, y, z, facing, w, h, cw, ch, tracks, doubleSided, hang, ceilY }
    const c = canvas(o.cw, o.ch);
    const tex = canvasTex(c, { aniso: 8 });
    tex.userData.dynamicCanvas = true;     // v17 memdiet: redrawn on a timer
    const mat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1.5, 1.5, 1.5), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -8 });   // the face lies millimetres in front of its housing and tore into streaks from 30 m (see signage.js faceMat)
    mat.name = 'transit_board:' + o.id;
    const grp = new THREE.Group(); grp.name = 'transit_board:' + o.id;
    grp.position.set(o.x, o.y, o.z);
    grp.rotation.y = o.facing; // local +z faces "facing"
    const housingMat = this.ctx.materials.get('steel_dark');
    const dep = 0.16;
    const hg = [new THREE.BoxGeometry(o.w + 0.16, o.h + 0.16, dep)];
    const sg = [];
    const faces = o.doubleSided ? [1, -1] : [1];
    for (const f of faces) {
      const p = new THREE.PlaneGeometry(o.w, o.h);
      if (f < 0) p.rotateY(Math.PI);
      p.translate(0, 0, f * (dep / 2 + 0.004));
      sg.push(p);
    }
    if (o.hang) {
      for (const sx of [-o.w * 0.35, o.w * 0.35]) {
        const len = Math.max(0.05, o.ceilY - (o.y + o.h / 2 + 0.08));
        const rod = new THREE.BoxGeometry(0.04, len, 0.04); rod.translate(sx, o.h / 2 + 0.08 + len / 2, 0); hg.push(rod);
      }
    }
    const strip = (g) => { g.deleteAttribute('uv'); return g; };
    grp.add(new THREE.Mesh(mergeGeometries(hg.map(g => g.toNonIndexed())), housingMat));
    grp.add(new THREE.Mesh(mergeGeometries(sg), mat));
    grp.traverse(m => { m.matrixAutoUpdate = true; });
    const holder = new THREE.Group();
    holder.userData.chunk = { level: o.level, x: o.x, z: o.z, r: 12 };
    holder.add(grp);
    this.ctx.engine.levelRoot(o.level).add(holder);
    // light from the screen
    const fx = Math.sin(o.facing), fz = Math.cos(o.facing);
    this.ctx.lighting.addLight({ level: o.level, x: o.x + fx * 0.3, y: o.y, z: o.z + fz * 0.3, color: 0xffd9a0, intensity: 0.35 * o.w * o.h, range: 5, kind: 'sign', dir: [fx, 0, fz] });
    const b = Object.assign({ canvas: c, g: c.getContext('2d'), tex, key: null }, o);
    this.boards.push(b);
    return b;
  }

  // ---------------------------------------------------------------------------------
  update(force = false) {
    const ctx = this.ctx;
    const p = ctx.player && ctx.player.body;
    const now = performance.now() / 1000;
    const page = Math.floor(now / 5) % 2; // 0 JA, 1 EN
    const blink = Math.floor(now * 1.5) % 2;
    const t = this.transit.now();
    // round robin: redraw at most one board per call
    const n = this.boards.length;
    const start = this._rr;
    for (let k = 0; k < n; k++) {
      const b = this.boards[(start + k) % n];
      const near = !p || (p.level === b.level && Math.hypot(p.x - b.x, p.z - b.z) < 70) || Math.abs(LEVELS[p.level].y - LEVELS[b.level].y) <= 6 && Math.hypot(p.x - b.x, p.z - b.z) < 40;
      if (!near && b.key !== null && !force) continue;
      const data = this._data(b, t);
      const key = `${page}|${blink * (data.blinky ? 1 : 0)}|${data.key}`;
      if (key === b.key) continue;
      b.key = key;
      this._draw(b, data, page, blink, t);
      b.tex.needsUpdate = true;
      this._rr = (start + k + 1) % n;
      if (!force) return;
    }
  }

  _data(b, t) {
    const tr = this.transit;
    const rows = [];
    let blinky = false;
    for (const id of b.tracks) {
      const list = tr.tt.upcoming(id, t, b.perTrack || 2);
      const st = tr.trackState(id);
      if (st && (st.state === 'approach' || st.state === 'arriving')) blinky = true;
      rows.push({ id, list, st, info: tr.trackInfo(id) });
    }
    const key = rows.map(r => `${r.id}:${r.st ? r.st.state : '-'}:${r.list.map(s => s.id).join(',')}`).join('|') + `|${Math.floor(t)}`;
    return { rows, key, blinky };
  }

  _draw(b, data, page, blink, t) {
    if (b.kind === 'nankai_big') drawNankaiBig(b, data, page, t);
    else if (b.kind === 'nankai_list') drawNankaiList(b, data, page, t, this.transit);
    else if (b.kind === 'metro_gate' || b.kind === 'metro_platform') drawMetroBoard(b, data, page, blink, t);
    else if (b.kind === 'nankai_platform') drawNankaiPlatform(b, data, page, blink, t);
  }
}

// ---- drawing helpers ------------------------------------------------------------------------
function typeLabel(s, lang) {
  const ty = TYPES[s.type];
  if (lang === 0) return ty.short ? ty.short : ty.ja;
  return ty.short ? 'Ltd.Exp.' : ty.en;
}
function typeName(s, lang) { const ty = TYPES[s.type]; return ty.name ? (lang === 0 ? ty.name : ty.nameEn) : ''; }
function destLabel(s, lang) { const d = DESTS[s.dest]; return lang === 0 ? d.ja : d.en; }
function clockTxt(t) { return hhmm(t); }

function ledGrid(g, W, H, pitch = 4) {
  g.save(); g.globalCompositeOperation = 'multiply'; g.fillStyle = 'rgba(40,40,40,1)';
  for (let y = 0; y < H; y += pitch) g.fillRect(0, y + pitch - 1, W, 1);
  for (let x = 0; x < W; x += pitch) g.fillRect(x + pitch - 1, 0, 1, H);
  g.restore();
}

function drawNankaiBig(b, data, page, t) {
  const g = b.g, W = b.cw, H = b.ch;
  g.fillStyle = '#050505'; g.fillRect(0, 0, W, H);
  const hh = H * 0.13;
  g.fillStyle = '#F08300'; g.fillRect(0, 0, W, hh);
  g.fillStyle = '#fff'; g.font = `900 ${hh * 0.6}px ${JP}`;
  g.fillText(page === 0 ? '南海線  発車案内' : 'Nankai Line  Departures', W * 0.02, hh * 0.72);
  g.font = `700 ${hh * 0.6}px ${EN}`; g.textAlign = 'right'; g.fillText(clockTxt(t), W * 0.98, hh * 0.72); g.textAlign = 'left';
  // column titles
  const cols = page === 0 ? ['のりば', '種別', '発車', '行先', '両数', ''] : ['Track', 'Type', 'Dep.', 'Destination', 'Cars', ''];
  const cx = [0.02, 0.1, 0.33, 0.45, 0.72, 0.8].map(f => f * W);
  const th = H * 0.07;
  g.fillStyle = '#9a9a9a'; g.font = `600 ${th * 0.7}px ${page === 0 ? JP : EN}`;
  cols.forEach((c, i) => g.fillText(c, cx[i], hh + th * 0.85));
  const rows = data.rows;
  const rh = (H - hh - th * 1.2) / rows.length;
  rows.forEach((r, k) => {
    const y = hh + th * 1.2 + k * rh;
    const s = r.list[0];
    // track number box
    g.fillStyle = '#F08300'; g.fillRect(cx[0], y + rh * 0.12, rh * 0.76, rh * 0.76);
    g.fillStyle = '#000'; g.font = `900 ${rh * 0.62}px ${EN}`; g.textAlign = 'center'; g.fillText(String(r.info.no), cx[0] + rh * 0.38, y + rh * 0.74); g.textAlign = 'left';
    if (!s) return;
    const ty = TYPES[s.type];
    g.fillStyle = ty.color; g.font = `900 ${rh * 0.56}px ${page === 0 ? JP : EN}`;
    const tl = typeLabel(s, page) + (typeName(s, page) ? (page === 0 ? '' : ' ') + typeName(s, page) : '');
    fitText(g, tl, cx[1], y + rh * 0.72, cx[2] - cx[1] - 10);
    g.fillStyle = '#ffffff'; g.font = `700 ${rh * 0.6}px ${EN}`; fitText(g, clockTxt(s.dep), cx[2], y + rh * 0.74, cx[3] - cx[2] - 8);
    g.fillStyle = '#ff9a2a'; g.font = `800 ${rh * 0.6}px ${page === 0 ? JP : EN}`; fitText(g, destLabel(s, page), cx[3], y + rh * 0.74, cx[4] - cx[3] - 10);
    g.fillStyle = '#ffffff'; g.font = `700 ${rh * 0.52}px ${page === 0 ? JP : EN}`; fitText(g, page === 0 ? `${s.cars}両` : `${s.cars}`, cx[4], y + rh * 0.72, cx[5] - cx[4] - 8);
    // remark
    const st = r.st;
    let rem = '';
    if (st && st.svc === s && st.state === 'doors') rem = page === 0 ? 'ご乗車できます' : 'Now boarding';
    else if (ty.short) rem = page === 0 ? '特急券が必要です' : 'Ltd.Exp. ticket required';
    else if (s.dest === 'kix') rem = page === 0 ? '関西空港へ' : 'To the airport';
    g.fillStyle = rem === 'ご乗車できます' || rem === 'Now boarding' ? '#4cff8a' : '#bdbdbd';
    g.font = `600 ${rh * 0.42}px ${page === 0 ? JP : EN}`; fitText(g, rem, cx[5], y + rh * 0.7, W - cx[5] - 10);
    g.fillStyle = '#1a1a1a'; g.fillRect(0, y + rh - 2, W, 2);
  });
  ledGrid(g, W, H, 4);
}

function drawNankaiList(b, data, page, t, transit) {
  const g = b.g, W = b.cw, H = b.ch;
  // merge all tracks' departures, sort, take N
  const all = [];
  for (const r of data.rows) for (const s of r.list) all.push({ s, no: r.info.no });
  all.sort((a, c) => a.s.dep - c.s.dep);
  const list = all.slice(0, 8);
  g.fillStyle = '#050505'; g.fillRect(0, 0, W, H);
  const hh = H * 0.15;
  g.fillStyle = '#F08300'; g.fillRect(0, 0, W, hh);
  g.fillStyle = '#fff'; g.font = `900 ${hh * 0.58}px ${JP}`; g.fillText(page === 0 ? '南海電車  のりば案内' : 'Nankai Trains  Departures', W * 0.02, hh * 0.7);
  g.font = `700 ${hh * 0.58}px ${EN}`; g.textAlign = 'right'; g.fillText(clockTxt(t), W * 0.98, hh * 0.7); g.textAlign = 'left';
  const rh = (H - hh) / list.length;
  const cx = [0.02, 0.24, 0.38, 0.72, 0.84].map(f => f * W);
  list.forEach(({ s, no }, k) => {
    const y = hh + k * rh;
    const ty = TYPES[s.type];
    g.fillStyle = ty.color; g.font = `900 ${rh * 0.55}px ${page === 0 ? JP : EN}`;
    fitText(g, typeLabel(s, page) + (typeName(s, page) ? (page ? ' ' : '') + typeName(s, page) : ''), cx[0], y + rh * 0.7, cx[1] - cx[0] - 10);
    g.fillStyle = '#fff'; g.font = `700 ${rh * 0.58}px ${EN}`; g.fillText(clockTxt(s.dep), cx[1], y + rh * 0.72);
    g.fillStyle = '#ff9a2a'; g.font = `800 ${rh * 0.58}px ${page === 0 ? JP : EN}`; fitText(g, destLabel(s, page), cx[2], y + rh * 0.72, cx[3] - cx[2] - 10);
    g.fillStyle = '#fff'; g.font = `700 ${rh * 0.5}px ${page === 0 ? JP : EN}`; fitText(g, page === 0 ? `${s.cars}両` : `${s.cars} cars`, cx[3], y + rh * 0.7, cx[4] - cx[3] - 10);
    g.fillStyle = '#F08300'; g.fillRect(cx[4], y + rh * 0.14, rh * 0.72, rh * 0.72);
    g.fillStyle = '#000'; g.font = `900 ${rh * 0.56}px ${EN}`; g.textAlign = 'center'; g.fillText(String(no), cx[4] + rh * 0.36, y + rh * 0.7); g.textAlign = 'left';
    g.fillStyle = '#888'; g.font = `600 ${rh * 0.36}px ${page === 0 ? JP : EN}`; g.fillText(page === 0 ? '番のりば' : 'Track', cx[4] + rh * 0.85, y + rh * 0.66);
  });
  ledGrid(g, W, H, 4);
  void transit;
}

function minsUntil(s, t) { return Math.max(0, Math.ceil(s.dep - t)); }

// v26 r2: one half of an Osaka Metro board, one track: [the number on the line colour | where the next train goes | when]. It says only the next train and
// says it in letters a phone shows at 8 m (0.3 m high on the 5 x 1 m panel, 10 px): the direction, the later train and the header line were 5 px and are gone;
// the direction hangs beside it on the track boards (signage.js).
function drawMetroSection(g, x, y, w, h, r, page, blink, t) {
  const line = LINES[r.info.line], s = r.list[0], st = r.st, font = page === 0 ? JP : EN;
  g.fillStyle = '#14284a'; g.fillRect(x, y, w, h);
  const nw = h * 0.54, tx = x + nw + h * 0.07, tw = w - nw - h * 0.12, em = h * 0.31;
  g.fillStyle = line.color; g.fillRect(x, y, nw, h);
  g.fillStyle = '#fff'; g.font = `900 ${h * 0.6}px ${EN}`; g.textAlign = 'center'; g.fillText(String(r.info.no), x + nw / 2, y + h * 0.72); g.textAlign = 'left';
  if (!s) return;
  g.fillStyle = '#ffd34d'; g.font = `800 ${em}px ${font}`; fitText(g, destLabel(s, page) + (page === 0 ? ' 行' : ''), tx, y + h * 0.4, tw);
  const now = st && st.svc === s, coming = now && (st.state === 'approach' || st.state === 'arriving'), doors = now && st.state === 'doors';
  if (coming || doors) {
    if (!blink) return;
    g.fillStyle = '#ff6b6b'; g.font = `800 ${em}px ${font}`;
    fitText(g, coming ? (page === 0 ? '電車がきます' : 'Arriving') : (page === 0 ? '発車します' : 'Boarding'), tx, y + h * 0.84, tw);
    return;
  }
  const m = minsUntil(s, t);
  g.fillStyle = '#fff'; g.font = `700 ${em}px ${EN}`; fitText(g, clockTxt(s.dep), tx, y + h * 0.84, tw * 0.48);
  g.fillStyle = '#cfd8e3'; g.font = `700 ${em}px ${font}`;
  const rem = page === 0 ? `あと${m}分` : `${m} min`, rw = Math.min(g.measureText(rem).width, tw * 0.49);
  fitText(g, rem, tx + tw - rw, y + h * 0.84, tw * 0.49);
}

function drawMetroBoard(b, data, page, blink, t) {
  const g = b.g, W = b.cw, H = b.ch;
  g.fillStyle = LCD_NAVY; g.fillRect(0, 0, W, H);
  const n = data.rows.length, gap = W * 0.006, w = (W - gap * (n + 1)) / n;
  data.rows.forEach((r, k) => drawMetroSection(g, gap + k * (w + gap), gap, w, H - gap * 2, r, page, blink, t));
}

function drawNankaiPlatform(b, data, page, blink, t) {
  const g = b.g, W = b.cw, H = b.ch;
  g.fillStyle = '#050505'; g.fillRect(0, 0, W, H);
  const n = data.rows.length;
  const w = W / n;
  data.rows.forEach((r, k) => {
    const x = k * w;
    const s = r.list[0], s2 = r.list[1];
    g.fillStyle = '#F08300'; g.fillRect(x + 6, 6, H * 0.42, H * 0.42);
    g.fillStyle = '#000'; g.font = `900 ${H * 0.34}px ${EN}`; g.textAlign = 'center'; g.fillText(String(r.info.no), x + 6 + H * 0.21, 6 + H * 0.35); g.textAlign = 'left';
    if (s) {
      const ty = TYPES[s.type];
      g.fillStyle = ty.color; g.font = `900 ${H * 0.26}px ${page === 0 ? JP : EN}`;
      fitText(g, typeLabel(s, page) + (typeName(s, page) ? (page ? ' ' : '') + typeName(s, page) : ''), x + w * 0.235, H * 0.33, w * 0.27);
      g.fillStyle = '#fff'; g.font = `700 ${H * 0.26}px ${EN}`; fitText(g, clockTxt(s.dep), x + w * 0.52, H * 0.34, w * 0.19);
      g.fillStyle = '#ff9a2a'; g.font = `800 ${H * 0.27}px ${page === 0 ? JP : EN}`; fitText(g, destLabel(s, page), x + w * 0.73, H * 0.34, w * 0.26);
      const st = r.st;
      let line2 = '';
      if (st && st.svc === s && st.state === 'doors') line2 = page === 0 ? `ご乗車できます  ${s.cars}両` : `Now boarding  ${s.cars} cars`;
      else if (s2) line2 = (page === 0 ? '次発 ' : 'Next ') + clockTxt(s2.dep) + '  ' + typeLabel(s2, page) + ' ' + destLabel(s2, page);
      g.fillStyle = line2.startsWith('ご乗車') || line2.startsWith('Now') ? '#4cff8a' : '#bbbbbb';
      g.font = `600 ${H * 0.22}px ${page === 0 ? JP : EN}`; fitText(g, line2, x + 10, H * 0.82, w - 20);
    }
    if (k > 0) { g.fillStyle = '#222'; g.fillRect(x, 0, 3, H); }
  });
  ledGrid(g, W, H, 4);
  void blink;
}
