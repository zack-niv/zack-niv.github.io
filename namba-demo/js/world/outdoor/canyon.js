// =============================================================================
// The Canyon: curving walls of layered strata rising from the 2F canyon floor,
// built along a smoothed version of the canyon outline. The visible face is
// always IN FRONT of the 1 m walk-grid boundary and collision boxes are laid
// along it, so what you see is what you bump into.
//
// Each wall is a stack of horizontal bands (strata); every band undulates with
// its own phase, so ledges, overhangs and thin coping fins appear naturally.
// Openings: canyon-view doorways, the garden stairs, bridges and skywalks.
// =============================================================================
import * as THREE from 'three';
import { CELL } from '../world.js?v=1cbbb27';
import { LEVELS, rampFlat } from '../layout.js?v=1cbbb27';
import { rng } from '../../core/rng.js?v=1cbbb27';
import { MeshAcc, lin, mulc } from './meshacc.js?v=1cbbb27';
import { GeoBatch } from '../../render/geobatch.js?v=1cbbb27';
import { STAND, CANYON } from '../directory.js?v=1cbbb27';
import { envFor } from '../shops.js?v=1cbbb27';
import { shopViewMaterial } from './shopview.js?v=1cbbb27';
import { canyonLook, setBands } from './stone.js?v=1cbbb27';
import { buildCanyonShops } from './canyonshops.js?v=1cbbb27';
import { isGardenStairs } from './gardenstairs.js?v=1cbbb27';

export const PALETTE = {
  ochre: lin(0xc89a62), rust: lin(0xa8603f), sand: lin(0xdcc29c), terracotta: lin(0xbc7552),
  cream: lin(0xeadfca), brown: lin(0x86624a), blush: lin(0xd5a487), umber: lin(0x9c7656),
};
const BAND_SEQ = ['sand', 'ochre', 'terracotta', 'cream', 'rust', 'sand', 'blush', 'ochre', 'umber', 'cream', 'terracotta', 'sand', 'brown', 'ochre', 'cream', 'rust', 'blush'];

// Terrace (garden) levels by z, east of the canyon
export const TERRACE_Z = [[204, 252, 12, 50], [252, 290, 18, 52], [290, 320, 24, 54], [320, 346, 30, 56], [346, 366, 36, 58], [366, 388, 42, 60]];
export function terraceAt(z) { for (const t of TERRACE_Z) if (z >= t[0] && z < t[1]) return t; return z < 204 ? TERRACE_Z[0] : TERRACE_Z[TERRACE_Z.length - 1]; }

const GROUND = 6, GROUND_TOP = 10.2;
const STAND_REVEAL = 1.1;   // v25: how far in front of the stand's room front the strata face sits (m)
const ZF = 0.02; // v6: offset that keeps strata caps / sills / soffits out of the plane of floors, ceilings and roofs

// ---------------------------------------------------------------------------
function resample(poly, tags, step) {
  const out = [];
  for (let k = 0; k < poly.length - 1; k++) {
    const [ax, az] = poly[k], [bx, bz] = poly[k + 1];
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / step));
    for (let i = 0; i < n; i++) out.push({ x: ax + (bx - ax) * i / n, z: az + (bz - az) * i / n, side: tags[k] });
  }
  const l = poly[poly.length - 1];
  out.push({ x: l[0], z: l[1], side: tags[tags.length - 1] });
  return out;
}
function smoothPts(P, rad, passes) {
  for (let p = 0; p < passes; p++) {
    const nx = P.map(q => q.x), nz = P.map(q => q.z);
    for (let i = 1; i < P.length - 1; i++) {
      let sx = 0, sz = 0, w = 0;
      for (let k = -rad; k <= rad; k++) { const j = Math.max(0, Math.min(P.length - 1, i + k)); const ww = 1 - Math.abs(k) / (rad + 1); sx += P[j].x * ww; sz += P[j].z * ww; w += ww; }
      nx[i] = sx / w; nz[i] = sz / w;
    }
    P.forEach((q, i) => { q.x = nx[i]; q.z = nz[i]; });
  }
}
function filt(a, rad, fn) { return a.map((_, i) => { let r = fn === 'max' ? -Infinity : 0, w = 0; for (let k = -rad; k <= rad; k++) { const j = Math.max(0, Math.min(a.length - 1, i + k)); if (fn === 'max') r = Math.max(r, a[j]); else { r += a[j]; w++; } } return fn === 'max' ? r : r / w; }); }

// ---------------------------------------------------------------------------
export function buildCanyon(ctx, parks) {
  const { world, materials } = ctx;
  const L = world.layout;
  const NEW = canyonLook(ctx), W1 = [1, 1, 1], WALL = NEW ? { ...PALETTE, cream: W1, brown: W1 } : PALETTE;      // new look: the colour of a layer comes from its height (stone.js), vertex colours only shade
  const g = world.grids['2F'];
  const regionSet = new Set(['parks_canyon', 'parks_stage'].map(id => world.spaceIndex.get(id)));
  const R = rng(1234);

  // ---- outline (open polyline: west side N->S, south, east side S->N) -------
  const poly = [[22, 214], [24, 238], [20, 262], [24, 292], [26, 322], [30, 352], [30, 386], [60, 386], [60, 372], [52, 372], [48, 346], [52, 318], [46, 290], [42, 262], [48, 240], [44, 214]];
  const tags = ['w', 'w', 'w', 'w', 'w', 'w', 's', 'e', 'e', 'e', 'e', 'e', 'e', 'e', 'e'];
  const STEP = 0.5;
  const P = resample(poly, tags, STEP);
  smoothPts(P, 6, 4);
  const N = P.length;
  // tangents / normals (normal points into the canyon)
  for (let i = 0; i < N; i++) {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(N - 1, i + 1)];
    let tx = b.x - a.x, tz = b.z - a.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    P[i].tx = tx; P[i].tz = tz; P[i].nx = tz; P[i].nz = -tx;
  }
  const inRegion = (x, z) => { const i = g.cellOf(x, z); return i >= 0 && g.type[i] === CELL.WALK && regionSet.has(g.space[i]); };
  const otherWalk = (x, z) => { const i = g.cellOf(x, z); if (i < 0) return false; const t = g.type[i]; return t === CELL.RAMP || (t === CELL.WALK && !regionSet.has(g.space[i])); };
  // ---- required offsets so the face is in front of the grid boundary --------
  let off = P.map(p => {
    let o = -1.2;
    for (let it = 0; it < 60; it++) {
      let bad = false;
      for (const t of [0.05, 0.35, 0.7, 1.05, 1.4]) { if (inRegion(p.x + p.nx * (o - t), p.z + p.nz * (o - t))) { bad = true; break; } }
      if (!bad) break;
      o += 0.1;
    }
    return o + 0.05;
  });
  // ground openings (door / ramp) behind the face
  const openKind = P.map((p, i) => {
    for (const t of [0.6, 1.5, 2.4]) {
      const x = p.x + p.nx * (off[i] - t), z = p.z + p.nz * (off[i] - t);
      const ci = g.cellOf(x, z);
      if (ci >= 0 && g.type[ci] === CELL.RAMP) return 'ramp';
      if (otherWalk(x, z)) return 'door';
    }
    return null;
  });
  // interpolate offsets across openings, then smooth (max + blur keeps >= raw)
  for (let i = 0; i < N; i++) if (openKind[i]) {
    let a = i; while (a > 0 && openKind[a]) a--;
    let b = i; while (b < N - 1 && openKind[b]) b++;
    const oa = openKind[a] ? off[b] : off[a], ob = openKind[b] ? off[a] : off[b];
    off[i] = oa + (ob - oa) * (i - a) / Math.max(1, b - a);
  }
  off = filt(filt(off, 3, 'max'), 3, 'avg');
  const F = P.map((p, i) => ({ x: p.x + p.nx * off[i], z: p.z + p.nz * off[i], nx: p.nx, nz: p.nz, tx: p.tx, tz: p.tz, side: p.side }));
  // ---- v25: the STRATA Coffee stand (layout slot parks_cyn01) is a straight room cut into this diagonal wall ------
  // Its front is a straight line (x = slot x0), the strata face was a diagonal through its volume. Over the stand's
  // z-range the face is pulled straight, STAND_REVEAL m in front of the room front (a shallow reveal / deep soffit
  // above the fascia), and blended back to the old line over a few samples either side. Samples outside the range
  // are untouched. The shop loop below keeps running on the canyon as it was without the stand (same random shops
  // elsewhere), then drops the ones that overlap the stand zone and adds one anchored fake shop beside it.
  const gOpenShops = openKind.slice();
  let stand = null;
  const slot = (L.shopSlots || []).find(sl => sl.id === STAND.slot);
  if (slot && slot.front === 'w') {
    const [sx0, sz0, , sz1] = slot.rect;
    const fx = sx0 - STAND_REVEAL;
    for (let i = 0; i < N; i++) if (openKind[i] === 'door' && F[i].side === 'e' && F[i].z > sz0 - 1.0 && F[i].z < sz1 + 1.0 && Math.abs(F[i].x - sx0) < 6) gOpenShops[i] = null;
    const idx = [];
    F.forEach((f, i) => { if (f.side === 'e' && f.z > sz0 + 0.45 && f.z < sz1 - 0.45 && Math.abs(f.x - sx0) < 6) idx.push(i); });
    if (idx.length > 8) {
      const i0 = idx[0], i1 = idx[idx.length - 1], RBS = 5, RBN = 10;
      const x0s = F.map(f => f.x);
      const wgt = (k, RB) => { const t = Math.min(1, k / (RB + 1)); return 1 - t * t * (3 - 2 * t); };
      for (let i = i0 - RBS; i <= i1 + RBN; i++) {
        const w = i < i0 ? wgt(i0 - i, RBS) : i > i1 ? wgt(i - i1, RBN) : 1;
        F[i].x = x0s[i] * (1 - w) + fx * w;
        if (i < i0 || i > i1) { if (openKind[i] === 'door') openKind[i] = null; } else openKind[i] = 'stand';
      }
      for (let i = Math.max(1, i0 - RBS - 1); i <= Math.min(N - 2, i1 + RBN + 1); i++) {
        const a = F[i - 1], b = F[i + 1];
        let tx = b.x - a.x, tz = b.z - a.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
        F[i].tx = tx; F[i].tz = tz; F[i].nx = tz; F[i].nz = -tx;
      }
      stand = { i0, i1, lo: i0 - RBS, hi: i1 + RBN, fx, cx: sx0, cz: (sz0 + sz1) / 2, slot };
    }
  }
  let s = 0;
  F.forEach((f, i) => { if (i) s += Math.hypot(f.x - F[i - 1].x, f.z - F[i - 1].z); f.s = s; });
  // dilate ground openings by one sample so jambs sit on the grid opening
  const gOpen = openKind.slice();

  // ---- wall heights & cap depths per sample ---------------------------------
  F.forEach((f) => {
    if (f.side === 'w') { f.H = 30; f.cap = f.z >= 284 ? Math.max(2, f.x - 22.6) : 3.5; f.ledge = f.z >= 284; }
    else if (f.side === 's') { f.H = 18; f.cap = 4; }
    else { const t = terraceAt(f.z); f.H = t[2] + 0.6; f.cap = Math.max(1.5, t[3] - f.x + 0.05); f.rim = t; }
  });

  // ---- openings at upper levels (bridges, skywalks) ------------------------
  const ups = [];
  for (const sp of L.spaces) {
    if (sp.style !== 'canyon_bridge' && sp.style !== 'parks_skywalk') continue;
    const y = LEVELS[sp.level].y, top = y + (sp.style === 'parks_skywalk' ? 3.6 : 4.2);
    const [x0, z0, x1, z1] = sp.rect;
    ups.push({ sp, y0: y, y1: top, x0, z0, x1, z1 });
  }
  const upOpen = (f, y0, y1) => {
    for (const u of ups) {
      if (y1 <= u.y0 + 0.01 || y0 >= u.y1 - 0.01) continue;
      if (f.z > u.z0 - 0.05 && f.z < u.z1 + 0.05 && f.x > u.x0 - 1 && f.x < u.x1 + 1 && u.y0 < f.H - 0.7) return u;
    }
    return null;
  };

  // ---- bands ------------------------------------------------------------------
  const req = new Set([GROUND, GROUND_TOP]);
  for (const u of ups) { req.add(u.y0); req.add(u.y1); }
  for (const t of TERRACE_Z) req.add(t[2] + 0.6);
  req.add(18); req.add(30); req.add(30.6);
  const reqs = [...req].sort((a, b) => a - b).filter(y => y >= GROUND && y <= 48);
  const BY = [reqs[0]];
  for (let k = 1; k < reqs.length; k++) {
    const a = reqs[k - 1], b = reqs[k];
    let y = a;
    while (b - y > 1.9) { y += R.range(0.45, 1.5); if (b - y < 0.35) break; BY.push(y); }
    BY.push(b);
  }
  const bands = [];
  for (let k = 0; k < BY.length - 1; k++) {
    const y0 = BY[k], y1 = BY[k + 1], ym = (y0 + y1) / 2;
    const ground = y1 <= GROUND_TOP + 0.01;
    bands.push({
      y0, y1, ground,
      col: NEW ? W1 : PALETTE[BAND_SEQ[k % BAND_SEQ.length]], tone: BAND_SEQ[k % BAND_SEQ.length],
      amp: ground ? 0 : Math.min(1.4, 0.18 + (ym - GROUND_TOP) * 0.05) * R.range(0.5, 1.1),
      lam: R.range(9, 26), ph: R.range(0, 100), ph2: R.range(0, 100),
      fin: !ground && R.chance(0.28),
      recess: !ground && R.chance(0.2) ? -R.range(0.15, 0.4) : 0,
    });
  }
  if (NEW) { const R2 = rng(4711), S = [0, 1, 2, 0, 1, 3, 2, 1, 0, 2, 1]; let k = 0; for (const b of bands) b.stone = S[k++ % S.length]; setBands(bands, R2); }
  const bandOff = (b, f) => b.ground ? 0 : b.recess + b.amp * (0.55 + 0.6 * Math.sin(f.s / b.lam + b.ph) * 0.6 + 0.4 * Math.sin(f.s / (b.lam * 0.41) + b.ph2) * 0.4);
  // per-sample weathering noise
  const wn = F.map(f => 0.9 + 0.1 * Math.sin(f.s * 0.37) * Math.sin(f.s * 0.11 + 2));

  // ---- shopfronts set into the ground band ---------------------------------
  const shopAt = new Int16Array(N).fill(-1);
  const shops = [];
  {
    let i = 8;
    while (i < N - 30) {
      const len = Math.round(R.range(12, 22)); // samples (6..11 m)
      let ok = true;
      for (let k = i - 4; k < i + len + 4; k++) if (k < 0 || k >= N || gOpenShops[k] || F[k].side !== F[i].side) { ok = false; break; }
      if (ok && R.chance(0.7)) { shops.push({ i0: i, i1: i + len }); for (let k = i; k <= i + len; k++) shopAt[k] = shops.length - 1; i += len + Math.round(R.range(14, 40)); }
      else i += 6;
    }
  }
  if (stand) {
    // shops overlapping the stand zone give way (kept in the list so the others keep their index / interior variant)
    for (const sh of shops) if (sh.i0 - 4 <= stand.hi && sh.i1 + 4 >= stand.lo) { sh.dead = true; for (let k = sh.i0; k <= sh.i1; k++) shopAt[k] = -1; }
    // one anchored fake shop just south of the stand (the east wall there is clear between the next shop and the stand)
    const prevEnd = Math.max(0, ...shops.filter(sh => !sh.dead && sh.i1 < stand.lo).map(sh => sh.i1));
    const e1 = stand.lo - 2, e0 = Math.max(e1 - 15, prevEnd + 5);
    if (e1 - e0 >= 11) { shops.push({ i0: e0, i1: e1, anchored: true }); for (let k = e0; k <= e1; k++) shopAt[k] = shops.length - 1; }
  }

  // ---- geometry ---------------------------------------------------------------
  const acc = new MeshAcc();
  const V = (f, o, y) => [f.x + f.nx * o, y, f.z + f.nz * o];
  const UVs = (fa, fb, y0, y1) => [[fa.s / 4, y0 / 4], [fb.s / 4, y0 / 4], [fb.s / 4, y1 / 4], [fa.s / 4, y1 / 4]];
  const openAt = (i, b) => {
    if (b.ground && (gOpen[i] || shopAt[i] >= 0)) return gOpen[i] ? { depth: gOpen[i] === 'stand' ? STAND_REVEAL : 2.6 } : { depth: 0.6, shop: true };
    if (gOpen[i] === 'ramp' && b.y0 < F[i].H) return { depth: canyonLook() ? 0.3 : 9 };      // the new stairs' own walls line the cut; these jambs stand square to the curved wall and ran slantwise over the garden path
    const u = upOpen(F[i], b.y0, b.y1);
    if (u) return { depth: Math.max(1, (F[i].nx > 0 ? F[i].x - u.x0 : u.x1 - F[i].x) + 0.3), up: u };
    return null;
  };
  const segOpen = (i, b) => openAt(i, b) || openAt(i + 1, b);
  for (let i = 0; i < N - 1; i++) {
    const fa = F[i], fb = F[i + 1];
    const H = Math.min(fa.H, fb.H);
    const na = [fa.nx, 0, fa.nz], nb = [fb.nx, 0, fb.nz];
    for (let bi = 0; bi < bands.length; bi++) {
      const b = bands[bi];
      if (b.y0 >= H - 0.01) break;
      const y1 = Math.min(b.y1, H);
      const oa = bandOff(b, fa), ob = bandOff(b, fb);
      const op = segOpen(i, b);
      const ca = mulc(b.col, wn[i]), cb = mulc(b.col, wn[i + 1]);
      // ambient darkening near the canyon floor and under overhangs
      const nxt = bands[bi + 1];
      const under = nxt && nxt.y0 < H && (bandOff(nxt, fa) > oa + 0.15) ? 0.72 : 1;
      const yb = b.y0 <= GROUND + 0.01 ? 0.78 : 1;
      if (!op) {
        acc.quad(V(fb, ob, b.y0), V(fa, oa, b.y0), V(fa, oa, y1), V(fb, ob, y1), [nb, na, na, nb], UVs(fb, fa, b.y0, y1),
          [mulc(cb, yb), mulc(ca, yb), mulc(ca, under), mulc(cb, under)]);
      }
      // horizontal transition to the next band
      if (nxt && nxt.y0 < H - 0.01) {
        const opN = segOpen(i, nxt);
        const oa2 = bandOff(nxt, fa), ob2 = bandOff(nxt, fb);
        let y = b.y1;
        if (!op && !opN) {
          const up = (oa + ob) > (oa2 + ob2);
          if (NEW && up && L.spaces.some(q => q.style === 'canyon_bridge' && Math.abs(LEVELS[q.level].y - y) < 0.02 && fa.x > q.rect[0] - 1 && fa.x < q.rect[2] + 1 && Math.max(fa.z, fb.z) > q.rect[1] - 1 && Math.min(fa.z, fb.z) < q.rect[3] + 1)) y -= 0.04;      // under the bridge's boards, not in their plane: it showed as a pale line across the 4F deck
          const c = mulc(WALL.cream, 0.95);
          acc.quadAuto(V(fa, oa2, y), V(fb, ob2, y), V(fb, ob, y), V(fa, oa, y), null, up ? c : mulc(c, 0.7));
          if (b.fin) {
            const fo = Math.max(oa, oa2) + 0.45, fo2 = Math.max(ob, ob2) + 0.45;
            const lo = Math.min(oa, oa2), lo2 = Math.min(ob, ob2);
            const cc = WALL.cream;
            acc.quadAuto(V(fa, lo, y + 0.06), V(fb, lo2, y + 0.06), V(fb, fo2, y + 0.06), V(fa, fo, y + 0.06), null, cc);
            acc.quadAuto(V(fa, fo, y - 0.06), V(fb, fo2, y - 0.06), V(fb, lo2, y - 0.06), V(fa, lo, y - 0.06), null, mulc(cc, 0.6));
            acc.quad(V(fb, fo2, y - 0.06), V(fa, fo, y - 0.06), V(fa, fo, y + 0.06), V(fb, fo2, y + 0.06), [fa.nx, 0, fa.nz], null, cc);
          }
        } else if (op && !opN) { // soffit (opening top)
          const d = op.depth;
          // v6: the opening's soffit / sill lay exactly in the plane of the indoor ceiling / bridge deck it runs into
          // (2F canyon-view ceilings at 10.2, the 3F/5F bridge decks): they z-fought (Zack's item 5, the bridge/floor
          // seam). Tuck them 2 cm behind those surfaces; the band faces still reach y, so the lip stays closed.
          acc.quadAuto(V(fa, oa2, y + ZF), V(fb, ob2, y + ZF), V(fb, ob2 - d, y + ZF), V(fa, oa2 - d, y + ZF), null, mulc(WALL.cream, 0.8));
        } else if (!op && opN) { // sill
          const d = opN.depth;
          acc.quadAuto(V(fa, oa - d, y - ZF), V(fb, ob - d, y - ZF), V(fb, ob, y - ZF), V(fa, oa, y - ZF), null, WALL.cream);
        }
      }
      // jambs at opening ends
      if (op) {
        const prevOpen = i > 0 && segOpen(i - 1, b);
        const nextOpen = i < N - 2 && segOpen(i + 1, b);
        if (!prevOpen) { const d = op.depth; acc.quadAuto(V(fa, oa - d, b.y0), V(fa, oa, b.y0), V(fa, oa, y1), V(fa, oa - d, y1), null, mulc(b.col, 0.85)); }
        if (!nextOpen) { const d = op.depth; acc.quadAuto(V(fb, ob, b.y0), V(fb, ob - d, b.y0), V(fb, ob - d, y1), V(fb, ob, y1), null, mulc(b.col, 0.85)); }
      }
    }
    // top cap
    const top = bands.filter(b => b.y0 < H - 0.01).pop();
    if (top && !(gOpen[i] === 'ramp' || gOpen[i + 1] === 'ramp')) {
      const oa = bandOff(top, fa), ob = bandOff(top, fb);
      const bridgeLanding = fa.rim && ups.some(u => u.y0 <= fa.rim[2] + 0.1 && u.y0 >= fa.rim[2] - 0.1 && fa.z > u.z0 - 0.3 && fa.z < u.z1 + 0.3);
      if (!bridgeLanding) {
        // v6: the west cap (H 30) ran under the Parks mall roof (massing.js, y 30) = coplanar; keep it just below
        const Hc = fa.side === 'w' ? H - ZF : H;
        acc.quadAuto(V(fa, -fa.cap, Hc), V(fb, -fb.cap, Hc), V(fb, ob, Hc), V(fa, oa, Hc), null, WALL.cream);
        if (fa.rim || fa.ledge) parks.planters.push({ kind: fa.rim ? 'rim' : 'ledge', a: V(fa, oa - 0.35, H), b: V(fb, ob - 0.35, H), a2: V(fa, -fa.cap + (fa.rim ? 0.3 : 0.2), H), b2: V(fb, -fb.cap + (fb.rim ? 0.3 : 0.2), H), n: [fa.nx, fa.nz], y: H });
      }
    }
    // step between runs of different height: end cap
    if (Math.abs(fa.H - fb.H) > 0.01) {
      const hi = fa.H > fb.H ? fa : fb, lo = fa.H > fb.H ? fb : fa;
      const f = fa.H > fb.H ? fb : fa; // build at the lower sample position using hi's offsets
      for (const b of bands) {
        if (b.y1 <= lo.H + 0.01 || b.y0 >= hi.H - 0.01) continue;
        const y0 = Math.max(b.y0, lo.H), y1 = Math.min(b.y1, hi.H);
        const o = bandOff(b, f);
        const dir = fa.H > fb.H ? 1 : -1; // face towards the lower run
        const A = V(f, o, y0), B = V(f, -hi.cap, y0), C = V(f, -hi.cap, y1), D = V(f, o, y1);
        if (dir > 0) acc.quadAuto(B, A, D, C, null, mulc(b.col, 0.9)); else acc.quadAuto(A, B, C, D, null, mulc(b.col, 0.9));
      }
    }
  }
  // v26: the opening for the garden stairs is wider than the stairs; beside them you saw through the slot to the city
  // below the garden. Fill it: the wall face carries on to the stairs' edge and turns along them.
  for (let i = 0; i < N - 1; i++) {
    const a = gOpen[i] === 'ramp', b = gOpen[i + 1] === 'ramp';
    if (a === b) continue;
    const f = a ? F[i + 1] : F[i], inn = a ? -1 : 1;             // f: the jamb (last closed sample), inn: index step into the opening
    let k = a ? i : i + 1, x0 = Infinity, z0 = Infinity, z1 = -Infinity, stairs = null;
    while (k > 0 && k < N && gOpen[k] === 'ramp') k += inn;
    const g0 = f, g1 = F[Math.max(0, Math.min(N - 1, k))];       // the two jambs bound the stairs' cells in z
    for (let cz = 0; cz < g.h; cz++) for (let cx = 0; cx < g.w; cx++) {
      if (g.type[cz * g.w + cx] !== CELL.RAMP) continue;
      const X = g.x0 + cx, Z = g.z0 + cz;
      if (Math.abs(X - f.x) > 9 || Z + 1 < Math.min(g0.z, g1.z) - 1 || Z > Math.max(g0.z, g1.z) + 1) continue;
      stairs = L.ramps[g.ramp[cz * g.w + cx]];
      x0 = Math.min(x0, X); z0 = Math.min(z0, Z); z1 = Math.max(z1, Z + 1);
    }
    if (!Number.isFinite(x0)) continue;
    const north = f.z < g1.z, ze = north ? z0 - 0.01 : z1 + 0.01, gap = north ? ze - f.z : f.z - ze;
    if (gap < 0.05 || gap > 2.5) continue;
    const dir = Math.sign(-f.nx) || 1, xe = isGardenStairs(stairs) && dir > 0 ? Math.min(f.x + 9, stairs.rect[2] - 0.1) : f.x + dir * 9;       // away from the canyon, as deep as the jamb (9 m); not past the stairs, where it stood on the garden path as a thin sheet
    const face = (P, n, uv, col) => {                            // wind the quad towards n
      const u = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], v = [P[3][0] - P[0][0], P[3][1] - P[0][1], P[3][2] - P[0][2]];
      const c = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2];
      if (c >= 0) acc.quad(P[0], P[1], P[2], P[3], n, uv, col); else acc.quad(P[1], P[0], P[3], P[2], n, [uv[1], uv[0], uv[3], uv[2]], col);
    };
    for (const b of bands) {
      if (b.y0 >= f.H - 0.01) break;
      const y1 = Math.min(b.y1, f.H), o = bandOff(b, f), x = f.x + f.nx * o, zj = f.z + f.nz * o;
      const s0 = f.s / 4, s1 = (f.s + gap) / 4, d1 = (f.s + gap + 9) / 4;
      face([[x, b.y0, zj], [x, b.y0, ze], [x, y1, ze], [x, y1, zj]], [-dir, 0, 0], [[s0, b.y0 / 4], [s1, b.y0 / 4], [s1, y1 / 4], [s0, y1 / 4]], mulc(b.col, 0.95));
      const nx = bands[bands.indexOf(b) + 1];      // the ledge between two layers of different depth: open, it let a sliver of sky through
      if (NEW && nx && nx.y0 < f.H - 0.01) { const o2 = bandOff(nx, f), x2 = f.x + f.nx * o2, z2 = f.z + f.nz * o2; if (Math.abs(o2 - o) > 0.001) face([[x, y1, zj], [x, y1, ze], [x2, y1, ze], [x2, y1, z2]], [0, o > o2 ? 1 : -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], mulc(WALL.cream, o > o2 ? 0.95 : 0.66)); }
      // along the stairs: only the first 0.3 m rises over the terrace deck behind (12.0), the rest stays under it
      const deck = f.H - 0.62, deep = (y, xx) => (y > deck + 0.01 ? x + dir * 0.3 : xx);
      for (const [ya, yb] of y1 > deck && b.y0 < deck ? [[b.y0, deck], [deck, y1]] : [[b.y0, y1]]) {
        const xx = deep(yb, xe);
        face([[x, ya, ze], [xx, ya, ze], [xx, yb, ze], [x, yb, ze]], [0, 0, north ? 1 : -1], [[s1, ya / 4], [d1, ya / 4], [d1, yb / 4], [s1, yb / 4]], mulc(b.col, 0.85));
      }
    }
    // the stairs start in front of the wall (x0) between one-sided side walls: from outside you looked through them, under
    // the treads, at the city ground. Close that up to the line of the treads only, so the stairs stay in view from the canyon.
    const old = !isGardenStairs(stairs);      // the new flight has solid walls of its own (gardenstairs.js)
    if (old && dir > 0 && x0 < f.x) {
      const flat = rampFlat(stairs), len = stairs.rect[2] - stairs.rect[0], rise = 6 / (len - 2 * flat), top = (x) => GROUND + 0.25 + Math.max(0, x - x0 - flat) * rise;
      const xs = [x0, x0 + flat, f.x].filter((x, q) => q !== 1 || x < f.x);
      const col = mulc(WALL.brown, 0.85);
      for (let q = 0; q < xs.length - 1; q++) {
        const xa = xs[q], xb = xs[q + 1], n = [0, 0, north ? -1 : 1];
        face([[xa, GROUND, ze], [xb, GROUND, ze], [xb, top(xb), ze], [xa, top(xa), ze]], n, [[xa / 4, GROUND / 4], [xb / 4, GROUND / 4], [xb / 4, top(xb) / 4], [xa / 4, top(xa) / 4]], col);
      }
    }
    // v26: the treads stop 0.12 m short of the side wall (seen edge-on you looked down that slit): a sloping strip under them
    if (old) {
      const len = stairs.rect[2] - stairs.rect[0], fl = rampFlat(stairs), yL = (q) => GROUND - 0.06 + 6 * Math.min(1, Math.max(0, (q - fl) / (len - 2 * fl)));
      const zb = ze + (north ? 0.16 : -0.16), qs = [0, fl, len - fl, len];
      for (let q = 0; dir > 0 && q < 3; q++) face([[x0 + qs[q], yL(qs[q]), ze], [x0 + qs[q + 1], yL(qs[q + 1]), ze], [x0 + qs[q + 1], yL(qs[q + 1]), zb], [x0 + qs[q], yL(qs[q]), zb]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], mulc(WALL.brown, 0.7));
    }
    const cap = (xa, xb, za, zb, y) => face([[xa, y, za], [xb, y, za], [xb, y, zb], [xa, y, zb]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], WALL.cream);
    cap(f.x, f.x + dir * 0.3, f.z, ze, f.H - ZF);
    parks.stairFill = (parks.stairFill || []).concat([{ x: f.x, z: f.z, ze, gap, H: f.H }]);
  }
  const mesh = acc.mesh(materials.get('parks_strata'), { name: 'parks:canyon' });
  parks.root.add(mesh);

  floorApron(ctx, parks, g, regionSet);

  // ---- collision along the face --------------------------------------------
  let boxes = 0;
  for (let i = 0; i < N - 1; i += 3) {
    const j = Math.min(N - 1, i + 3);
    let open = false;
    for (let k = i; k <= j; k++) if (gOpen[k]) open = true;
    if (open) continue;
    const a = F[i], b = F[j];
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
    if (len < 0.05) continue;
    const nx = (a.nx + b.nx) / 2, nz = (a.nz + b.nz) / 2;
    const th = 1.0;
    world.addBox('2F', (a.x + b.x) / 2 - nx * th, (a.z + b.z) / 2 - nz * th, len / 2 + 0.03, th, Math.atan2(dz, dx));
    boxes++;
  }

  // ---- shopfronts --------------------------------------------------------------
  // the new look: photographed stone, rooms behind the glass, the shops' names on the band above; the earlier look: canyonshops.js
  if (NEW) buildShopfronts(ctx, parks, F, shops);
  const shopLetters = NEW ? nameShopfronts(ctx, parks, F, shops, stand) : buildCanyonShops(ctx, parks, F, shops, stand);

  parks.canyon = { F, bands, shops, ups, boxes, gOpen, shopAt, stand };
  try { bridgeUndersides(ctx, parks, F, ups); } catch (e) { console.warn('[canyon] bridge undersides', e); }
  parks.canyon.update = shopLetters;
  return parks.canyon;
}

// ---------------------------------------------------------------------------
// v26: the canyon floor is laid per walkable 1 m cell, but the openings in the wall reach up to 2.6 m behind that grid
// (the hall corner at x 20..23, z 214..224, and slivers along the curved walls and beside the garden stairs). There was
// no floor there: you looked 6 m down onto the grey city ground, or at the sky. Pave the solid cells next to the canyon,
// same material and world UVs as the floor itself so the joint does not show. Collision is unchanged.
const APRON = 3;   // cells behind the walkable edge (the deepest opening is 2.6 m)
function floorApron(ctx, parks, g, regionSet) {
  const near = (cx, cz) => {
    for (let dz = -APRON; dz <= APRON; dz++) for (let dx = -APRON; dx <= APRON; dx++) {
      const x = cx + dx, z = cz + dz;
      if (x < 0 || z < 0 || x >= g.w || z >= g.h) continue;
      const j = z * g.w + x;
      if (g.type[j] === CELL.WALK && regionSet.has(g.space[j])) return true;
    }
    return false;
  };
  const gb = new GeoBatch();
  for (let cz = 0; cz < g.h; cz++) {
    let c0 = -1;
    for (let cx = 0; cx <= g.w; cx++) {
      const i = cz * g.w + cx, t = cx < g.w ? g.type[i] : -1;
      // under stairs that climb from here too: their treads stop 12 cm short of the side walls
      const on = (t === CELL.SOLID || (t === CELL.RAMP && ctx.world.layout.ramps[g.ramp[i]].lower === '2F')) && near(cx, cz);
      if (on && c0 < 0) c0 = cx;
      // 4 mm low: never in the plane of a threshold strip or sill that ends on the wall line
      if (!on && c0 >= 0) { gb.rectH('floor_paving_warm', g.x0 + c0, g.z0 + cz, g.x0 + cx, g.z0 + cz + 1, GROUND - 0.004, true); c0 = -1; }
    }
  }
  for (const m of gb.build(ctx.materials, { name: 'parks:apron' })) parks.root.add(m);
}

const LID = -0.135;      // front edge of the lid = the bronze portal's plane, behind the sign band (-0.12) and the name board (PLAQUE.o)
// The fronts of the new look (?look=off: canyonshops.js). Glazed shopfronts recessed into the strata at canyon level.
function buildShopfronts(ctx, parks, F, shops) {
  const M = ctx.materials;
  const glass = new MeshAcc(), frame = new MeshAcc(), inter = new MeshAcc();
  const V = (f, o, y) => [f.x + f.nx * o, y, f.z + f.nz * o];
  const R = rng(55);
  shops.forEach((sh, k) => {
    if (sh.dead) return;
    const variant = k % 4;
    const fa = F[sh.i0], fb = F[sh.i1];
    // interior backdrop (curved with the wall), floor & ceiling glow
    for (let i = sh.i0; i < sh.i1; i++) {
      const a = F[i], b = F[i + 1];
      {      // the room behind the glass: metres along the front from its left end, as seen from outside
        const e = F[sh.i1].s, w = e - F[sh.i0].s, c = [w / 20, variant / 4, (k * 7 % 61) / 64];
        inter.quadAuto(V(b, -0.2, 6.0), V(a, -0.2, 6.0), V(a, -0.2, 9.2), V(b, -0.2, 9.2), [[e - b.s, 0], [e - a.s, 0], [e - a.s, 3.2], [e - b.s, 3.2]], c);
      }
      glass.quadAuto(V(a, -0.18, 6.0), V(b, -0.18, 6.0), V(b, -0.18, 9.2), V(a, -0.18, 9.2));
      frame.quadAuto(V(a, -0.6, 6.01), V(b, -0.6, 6.01), V(b, 0, 6.01), V(a, 0, 6.01), null, lin(0x8a7258));
      // the lid over the window: it ends behind the band. (It used to run out to the wall face, 10 cm in front of the name board that
      // hangs across this height: a dark line through the letters.)
      frame.quadAuto(V(a, LID, 9.7), V(b, LID, 9.7), V(b, -0.6, 9.7), V(a, -0.6, 9.7), null, lin(0x2a2724));
      // transom / sign band
      frame.quadAuto(V(b, -0.12, 9.2), V(a, -0.12, 9.2), V(a, -0.12, 9.7), V(b, -0.12, 9.7), null, lin(0x34302b));
      if ((i - sh.i0) % 3 === 0) {
        // mullion
        const m = V(a, -0.14, 0);
        frame.geometry(BOX, new THREE.Matrix4().makeTranslation(m[0], 7.6, m[2]).multiply(new THREE.Matrix4().makeScale(0.07, 3.2, 0.07)), lin(0x3c3a36));
      }
    }
    // new look: the opening is one sample wider and half a metre higher than the window (you could see the sky through the gap): a bronze portal closes it
    for (let i = Math.max(0, sh.i0 - 1); i <= Math.min(F.length - 2, sh.i1); i++) {
      const a = F[i], b = F[i + 1], side = i < sh.i0 || i >= sh.i1, y0 = side ? 6.0 : 9.68;
      frame.quadAuto(V(b, -0.135, y0), V(a, -0.135, y0), V(a, -0.135, GROUND_TOP + 0.05), V(b, -0.135, GROUND_TOP + 0.05), null, lin(0x2e2a26));
    }
    // jamb mullion at the end
    const e = V(fb, -0.14, 0);
    frame.geometry(BOX, new THREE.Matrix4().makeTranslation(e[0], 7.6, e[2]).multiply(new THREE.Matrix4().makeScale(0.08, 3.2, 0.08)), lin(0x3c3a36));
    // lights for the lighting system (warm spill from the shop)
    const mid = F[(sh.i0 + sh.i1) >> 1];
    if (ctx.lighting) ctx.lighting.addLight({ level: '2F', x: mid.x - mid.nx * 0.3, y: 9, z: mid.z - mid.nz * 0.3, color: 0xffd9a8, intensity: 1.2, range: 8, kind: 'spot' });
  });
  parks.root.add(glass.mesh(M.get('parks_glass'), { cast: false, receive: false, name: 'parks:shopglass' }));
  parks.root.add(frame.mesh(vcolMat(ctx, 'parks_shopframe', 0xffffff, 0.6), { cast: false, name: 'parks:shopframe' }));
  parks.root.add(inter.mesh(shopViewMaterial(), { cast: false, receive: false, name: 'parks:shopint' }));
}

const BOX = new THREE.BoxGeometry(1, 1, 1);

// v25: the canyon bridges (structures.js: grey flat soffit 'parks_slab_under', cream fascia boxes, steel ribs every 3 m)
// read as unfinished stacked grey slabs from the 2F canyon mouth, which sits right under the 3F / 5F bridges (z 236..242).
// structures.js is not ours: this adds a thin warm layer (same geometry footprint, 2 cm below the grey soffit): a
// soffit panel on the existing print atlas (timber-slat look + downlight dots painted in the texture, no lights), sandstone
// cladding on the steel ribs, and ochre / rust bands along the fascia edges. Two meshes, no new texture page.
function bridgeUndersides(ctx, parks, F, ups) {
  const bridges = ups.filter(u => u.sp.style === 'canyon_bridge');
  if (!bridges.length) return;
  const env = ctx._envDressing || envFor(ctx);
  const reg = env.R.custom('bridge|soffit', 640, 128, (g, w, h) => {
    g.fillStyle = '#c79a66'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) { g.fillStyle = x % 32 ? 'rgba(120,70,30,0.16)' : 'rgba(255,225,170,0.10)'; g.fillRect(x, 0, 8, h); }
    g.fillStyle = 'rgba(90,50,25,0.45)'; g.fillRect(0, 0, w, 5); g.fillRect(0, h - 5, w, 5);
    for (const fy of [0.33, 0.67]) for (let x = 40; x < w - 20; x += 64) {
      const gr = g.createRadialGradient(x, h * fy, 1, x, h * fy, 13); gr.addColorStop(0, 'rgba(255,248,215,1)'); gr.addColorStop(0.35, 'rgba(255,226,160,0.95)'); gr.addColorStop(1, 'rgba(255,210,140,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, h * fy, 13, 0, Math.PI * 2); g.fill();
    }
  });
  const panel = new MeshAcc(), clad = new MeshAcc();
  const westX = (z) => { let best = null, bd = 1e9; for (const f of F) if (f.side === 'w') { const d = Math.abs(f.z - z); if (d < bd) { bd = d; best = f; } } return best ? best.x : 22; };
  const cx = (x, y, z, sx, sy, sz, col) => clad.geometry(BOX, new THREE.Matrix4().makeTranslation(x, y, z).multiply(new THREE.Matrix4().makeScale(sx, sy, sz)), col);
  for (const u of bridges) {
    const y = u.y0, z0 = u.z0, z1 = u.z1, x1 = u.x1;
    const xa = Math.max(u.x0, westX((z0 + z1) / 2) - 1.5);
    const yy = y - 0.77, uv = reg.atlas.uv(reg);
    panel.quad([xa, yy, z0 - 0.1], [x1, yy, z0 - 0.1], [x1, yy, z1 + 0.1], [xa, yy, z1 + 0.1], [0, -1, 0], uv);
    for (let x = xa + 2; x < x1 - 1; x += 3) cx(x, y - 0.97, (z0 + z1) / 2, 0.26, 0.44, z1 - z0 + 0.04, mulc(PALETTE.sand, 0.95));
    for (const zz of [z0 - 0.125, z1 + 0.125]) {
      cx((xa + x1) / 2, y - 0.24, zz, x1 - xa, 0.1, 0.03, PALETTE.ochre);
      cx((xa + x1) / 2, y - 0.5, zz, x1 - xa, 0.1, 0.03, PALETTE.rust);
    }
  }
  parks.root.add(panel.mesh(reg.atlas.mat(reg), { cast: false, name: 'parks:bridge_soffit' }));
  parks.root.add(clad.mesh(vcolMat(ctx, 'parks_bridge_clad', 0xffffff, 0.8), { cast: false, name: 'parks:bridge_clad' }));
}

// v25: name fascias (JA + EN, invented, one trade each) on the shopfronts (merge with v35: all twelve; the four nearest the stand first). Drawn with the
// same fascia painter the real shops use, on the shared daylight 'print' atlas (no new texture page): the plaque is a
// strip of curved quads in the transom band, 0.95 m tall (English capitals ~0.36 m). Built once, after the web fonts
// are ready (the region width is measured with them); `update` is a no-op afterwards.
const PLAQUE = { y0: 9.2, y1: 10.15, o: -0.1 };
function nameShopfronts(ctx, parks, F, shops, stand) {
  let done = false;
  const ref = stand ? { x: stand.cx, z: stand.cz } : { x: 44, z: 252 };
  const live = shops.map((sh, k) => ({ sh, k })).filter(o => !o.sh.dead);
  const d2 = (o) => { const f = F[(o.sh.i0 + o.sh.i1) >> 1]; return Math.hypot(f.x - ref.x, f.z - ref.z); };
  const first = live.slice().sort((a, b) => d2(a) - d2(b)).slice(0, 4), near = first.concat(live.filter(o => !first.includes(o))).slice(0, CANYON.shops.length);      // the same shop has the same name as in canyonshops.js
  near.forEach((o, n) => { o.sh.name = CANYON.shops[n]; });
  return function update() {
    if (done) return;
    const env = ctx._envDressing || envFor(ctx);
    if (!env.fontsReady) return;
    done = true;
    const accs = new Map();       // material (atlas page) -> geometry
    const V = (f, o, y) => [f.x + f.nx * o, y, f.z + f.nz * o];
    for (const { sh } of near) {
      const nm = sh.name; if (!nm) continue;
      const st = { bg: nm.bg, fg: nm.fg, accent: nm.fg, mode: 'letters', primary: 'en', serif: false };
      const reg = env.R.fasciaPrint({ en: nm.en, ja: nm.ja }, st);
      const lenS = F[sh.i1].s - F[sh.i0].s, h = PLAQUE.y1 - PLAQUE.y0;
      const pw = Math.min(lenS * 0.92, h * reg.w / reg.h), ph = pw * reg.h / reg.w;
      const sMid = (F[sh.i0].s + F[sh.i1].s) / 2, sA = sMid - pw / 2, sB = sMid + pw / 2;
      const yb = PLAQUE.y1 - ph, yt = PLAQUE.y1;
      const mat = reg.atlas.mat(reg);
      if (!accs.has(mat)) accs.set(mat, new MeshAcc());
      const acc = accs.get(mat);
      const uOf = (sv) => reg.u0 + (reg.u1 - reg.u0) * (1 - (Math.min(sB, Math.max(sA, sv)) - sA) / pw);
      for (let i = sh.i0; i < sh.i1; i++) {
        const a = F[i], b = F[i + 1];
        if (b.s <= sA || a.s >= sB) continue;
        const ua = uOf(a.s), ub = uOf(b.s);
        const na = [a.nx, 0, a.nz], nb = [b.nx, 0, b.nz];
        // viewer's left is the higher sample index (see the strata quads): a = F[i + 1] is bottom-left
        acc.quad(V(b, PLAQUE.o, yb), V(a, PLAQUE.o, yb), V(a, PLAQUE.o, yt), V(b, PLAQUE.o, yt), [nb, na, na, nb],
          [[ub, reg.v0], [ua, reg.v0], [ua, reg.v1], [ub, reg.v1]]);
      }
    }
    for (const [mat, acc] of accs) if (!acc.empty) { const m = acc.mesh(mat, { cast: false, name: 'parks:shopnames' }); parks.root.add(m); (parks.shopNames || (parks.shopNames = [])).push(m); }
  };
}

export function vcolMat(ctx, name, color = 0xffffff, rough = 0.7, metal = 0) {
  const M = ctx.materials;
  if (!M.factories.has(name)) M.define(name, () => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, vertexColors: true }));
  return M.get(name);
}
