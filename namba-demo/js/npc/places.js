// =============================================================================
// Places: everything the crowd goes to, derived from LAYOUT + directory so it
// survives layout edits. Portals (where people enter/leave the complex),
// platforms with door markings, gates, ramps (escalator lanes + admission),
// businesses (door points, queue slots, seats), gardens, landmarks, staff posts.
// =============================================================================
import { LEVELS, rampEnds, rampLength } from '../world/layout.js?v=2489d19';
import { BUSINESSES, isOpen } from '../world/directory.js?v=2489d19';
import { rng, hash } from '../core/rng.js?v=2489d19';

// Extra portals at the edges of the modelled world ("the city continues").
// Validated at runtime; missing ones are skipped.
const EDGE_PORTALS = [
  { id: 'walk_east', level: 'B1', x: 217.5, z: -222, w: 1.6, zone: 'nambawalk' },
  { id: 'street_s_w', level: '1F', x: -102, z: -203, w: 0.7, zone: 'street' },
  { id: 'street_s_e', level: '1F', x: 208, z: -203, w: 0.6, zone: 'street' },
  { id: 'street_n_w', level: '1F', x: -102, z: -255, w: 0.5, zone: 'street' },
  { id: 'street_n_e', level: '1F', x: 208, z: -255, w: 0.5, zone: 'street' },
  { id: 'midosuji_s', level: '1F', x: -100, z: -42, w: 0.9, zone: 'street' },
  { id: 'city_south', level: '1F', x: 0, z: 178, w: 0.9, zone: 'city' },
  { id: 'parks_south', level: '2F', x: 45, z: 384, w: 0.6, zone: 'parks' },
  { id: 'taka_b1_in', level: 'B1', x: -30, z: -160, w: 0.8, zone: 'takashimaya', inside: true },
  { id: 'taka_1f_in', level: '1F', x: -30, z: -150, w: 0.6, zone: 'takashimaya', inside: true },
];
const EXIT_WEIGHT = { exit_15: 1.0, exit_18: 1.6, exit_21: 0.9, exit_24: 0.9, exit_m1: 1.2 };

const Q_STEP = 0.8, Q_ROW = 0.95;      // m between people in a line, and between two lines: shoulders and bags stay clear of each other
export class Places {
  constructor({ world, nav, fields, col, ctx }) {
    this.world = world; this.nav = nav; this.fields = fields; this.col = col; this.ctx = ctx;
    this.L = world.layout;
    this._portals(); this._platforms(); this._ramps(); this._biz(); this._gardens(); this._landmarks(); this._staffPosts();
    this.gates = fields.gates;
    // lane directions from the transit system (in / out / both)
    for (const G of this.gates) {
      G.policy = G.lanes.map(() => 'both');
      try {
        const tl = ctx && ctx.transit && ctx.transit.gateLanes ? ctx.transit.gateLanes(G.id) : null;
        if (tl && tl.length === G.lanes.length) {
          tl.forEach((ln, i) => { G.policy[i] = ln.policy || 'both'; G.lanes[i] = G.axis === 'x' ? ln.x : ln.z; });
          if (tl[0].paidSign) G.paidSide = Math.sign(tl[0].paidSign);
        }
      } catch (e) { /* transit optional */ }
    }
    this.gatesByLevel = {};
    for (const g of this.gates) (this.gatesByLevel[g.level] = this.gatesByLevel[g.level] || []).push(g);
  }
  node(level, x, z) { return this.nav.cellNode[level] ? this.nav.nodeAtPoint(level, x, z) : -1; }
  spaceById(id) { return this.L.spaces.find(s => s.id === id); }

  // ---------------------------------------------------------------------------
  _portals() {
    this.portals = [];
    for (const e of this.L.exits) {
      const v = this.node(e.level, e.x, e.z);
      if (v < 0) continue;
      this.portals.push({ id: e.id, level: e.level, x: e.x, z: e.z, node: v, w: EXIT_WEIGHT[e.id] || 0.8, zone: 'street', exit: e });
    }
    for (const p of EDGE_PORTALS) {
      const v = this.node(p.level, p.x, p.z);
      if (v < 0) continue;
      this.portals.push({ ...p, node: v });
    }
    for (const p of this.portals) p.key = 'P:' + p.id;
  }
  portalField(p, pri = 3) { return this.fields.request(p.key, [p.node], { paidOk: false, priority: pri }); }

  // ---------------------------------------------------------------------------
  _platforms() {
    this.platforms = [];
    this.trackById = {};
    const sp = Object.fromEntries(this.L.spaces.map(s => [s.id, s]));
    const byPlat = {};
    for (const t of this.L.tracks) (byPlat[t.platform] = byPlat[t.platform] || []).push(t);
    for (const [pid, tracks] of Object.entries(byPlat)) {
      const s = sp[pid]; if (!s || !s.rect) continue;
      const lv = s.level; const [x0, z0, x1, z1] = s.rect;
      const goals = [];
      const g = this.world.grids[lv], map = this.nav.cellNode[lv];
      for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) { const i = g.cellOf(x + 0.5, z + 0.5); if (i >= 0 && map[i] >= 0) goals.push(map[i]); }
      if (!goals.length) continue;
      const P = { id: pid, space: s, level: lv, rect: s.rect, line: tracks[0].line, zone: s.zone, goals, key: 'L:' + pid, tracks: [] };
      for (const t of tracks) {
        // platform edge along the track, inward normal
        let ex, ez, nx = 0, nz = 0, along;
        if (t.side === 'w') { ex = x0; nx = 1; along = 'z'; } else if (t.side === 'e') { ex = x1; nx = -1; along = 'z'; }
        else if (t.side === 'n') { ez = z0; nz = 1; along = 'x'; } else { ez = z1; nz = -1; along = 'x'; }
        const a0 = along === 'z' ? z0 : x0, a1 = along === 'z' ? z1 : x1;
        // stopping zone: terminal (Nankai) trains stop at the north (concourse) end
        let s0 = a0 + 4, s1 = a1 - 4;
        if (t.terminal) s1 = Math.min(s1, a0 + 150);
        const spacing = t.line === 'nankai' ? 6.7 : 4.6;
        const marks = [];
        // prefer the transit system's painted door markings
        let tinfo = null;
        try { tinfo = this.ctx && this.ctx.transit && this.ctx.transit.trackInfo ? this.ctx.transit.trackInfo(t.id) : null; } catch (e) { tinfo = null; }
        if (tinfo && tinfo.stopDoors && tinfo.stopDoors.length) {
          for (const d of tinfo.stopDoors) {
            let mx = d.x + nx * 0.9, mz = d.z + nz * 0.9;
            if (!this.col.walkable(lv, mx, mz) || !this.col.walkable(lv, mx + nx * 2.5, mz + nz * 2.5)) continue;
            marks.push({ x: mx, z: mz, nx, nz, n: [0, 0], a: along === 'z' ? d.z : d.x, transit: true });
          }
        }
        if (!marks.length) for (let a = s0 + spacing * 0.5; a < s1; a += spacing) {
          const mx = along === 'z' ? ex + nx * 0.9 : a, mz = along === 'z' ? a : ez + nz * 0.9;
          if (!this.col.walkable(lv, mx, mz) || !this.col.walkable(lv, mx + nx * 2.5, mz + nz * 2.5)) continue;
          marks.push({ x: mx, z: mz, nx, nz, n: [0, 0], a });
        }
        const T = { id: t.id, track: t, platform: P, line: t.line, nx, nz, along, marks, doors: null, doorsUntil: 0, lastArrive: -1e9, heading: t.heading };
        P.tracks.push(T);
        this.trackById[t.id] = T;
      }
      this.platforms.push(P);
    }
    this.platformById = Object.fromEntries(this.platforms.map(p => [p.id, p]));
  }
  // v8: the painted marks above are those of the track's STANDARD formation (comm8 on Nankai). The train that really stops has its
  // own door positions (rapi:t has 2 doors per car, 20 m cars; a 6-car local another pitch), so boarders queued at the standard marks
  // walked into car walls. Rebuild the marks of a track from the doors of the train that stops there ({x,z} on the platform edge).
  setTrackDoors(T, doors) {
    const lv = T.platform.level, nx = T.nx, nz = T.nz, marks = [];
    for (const d of doors) {
      const mx = d.x + nx * 0.9, mz = d.z + nz * 0.9;
      if (!this.col.walkable(lv, mx, mz) || !this.col.walkable(lv, mx + nx * 2.5, mz + nz * 2.5)) continue;
      marks.push({ x: mx, z: mz, nx, nz, n: [0, 0], a: T.along === 'z' ? d.z : d.x, transit: true, real: true });
    }
    if (!marks.length) return false;
    T.marks = marks;
    return true;
  }
  platformField(P, pri = 2) { return this.fields.request(P.key, P.goals, { paidOk: true, priority: pri }); }
  // queue slot k (0,1,...) at a door marking: two columns perpendicular to the edge
  markSlot(m, k) {
    const col = k & 1, row = k >> 1;
    const tx = -m.nz, tz = m.nx; // along the edge
    const lat = (col ? 0.36 : -0.36);
    return { x: m.x + m.nx * (0.25 + row * 0.62) + tx * lat, z: m.z + m.nz * (0.25 + row * 0.62) + tz * lat, yaw: Math.atan2(m.nx, m.nz) };
  }

  // ---------------------------------------------------------------------------
  _ramps() {
    this.ramps = this.L.ramps.map((r, ri) => {
      const ends = rampEnds(r);
      return { r, ri, ends, len: rampLength(r), esc: r.kind === 'escalator', stairs: r.kind !== 'escalator',
        hw: r.walkWidth / 2, nextStand: 0, nextWalk: 0, riders: [], lanes: { low: null, high: null } };
    });
    // the boxes people stepping off walk through: nobody waits there
    const exits = [];
    for (const R of this.ramps) for (const w of ['low', 'high']) {
      if (R.esc && (w === 'low') === (R.r.move === 1)) continue;             // an escalator's entry end
      exits.push({ R, e: R.ends[w], lv: w === 'low' ? R.r.lower : R.r.upper, hw: R.hw + 0.3 });
    }
    const taken = [];                                                        // [level, x, z] of every waiting place so far
    for (const R of this.ramps) for (const w of ['low', 'high']) {
      if (R.esc && (w === 'low') !== (R.r.move === 1)) continue;
      R.lanes[w] = this._rampLanes(R, w, exits, taken);
    }
  }
  // The lanes of one ramp mouth: { u (lateral, + = right of travel), walk, slots: [[x, z, yaw]...] (waiting places, head first), q (the
  // people in line, in order), next (time the next one may step on) }. Escalators: the standing and the walking side. Stairs: files 0.75 m apart.
  _rampLanes(R, w, exits, taken) {
    const e = R.ends[w], lv = w === 'low' ? R.r.lower : R.r.upper, tx = -e.dx, tz = -e.dz, rx = -tz, rz = tx, us = [];
    if (R.esc) us.push([0.24, false], [-0.24, true]);
    else { const m = Math.max(0.3, R.hw - 0.4), n = Math.max(2, Math.floor(2 * m / 0.75) + 1); for (let i = 0; i < n; i++) us.push([-m + 2 * m * i / (n - 1), true]); }
    const lanes = us.map(([u, walk]) => ({ u, walk, slots: [[e.x + e.dx * 0.3 + rx * u, e.z + e.dz * 0.3 + rz * u, Math.atan2(e.dx, e.dz)]], q: [], next: 0 }));
    for (const L of lanes) taken.push([lv, L.slots[0][0], L.slots[0][1]]);
    const free = (x, z, deep) => {
      for (const [ox, oz] of [[0, 0], [0.35, 0], [-0.35, 0], [0, 0.35], [0, -0.35]]) if (!this.col.walkable(lv, x + ox, z + oz)) return false;
      for (const t of taken) if (t[0] === lv && Math.hypot(t[1] - x, t[2] - z) < 0.62) return false;
      for (const E of exits) {
        if (E.lv !== lv || E.R === R) continue;
        const px = x - E.e.x, pz = z - E.e.z, along = px * E.e.dx + pz * E.e.dz, lat = Math.abs(px * -E.e.dz + pz * E.e.dx);
        if (along > -0.3 && along < deep && lat < E.hw) return false;
      }
      return true;
    };
    const N = R.esc ? 7 : 3;
    for (const deep of [3, 1.5]) {                                           // (4 m between two escalators in Parks: the exit box shrinks)
      for (const L of lanes) {
        const sd = L.u < 0 ? -1 : 1, dirs = [[e.dx, e.dz], [rx * sd, rz * sd], [-rx * sd, -rz * sd]];
        while (L.slots.length < (L.bent ? 4 : N)) {                          // a line with no room to run straight stays short: the rest go elsewhere
          const p = L.slots[L.slots.length - 1], k = L.slots.length; let hit = null;
          for (const [dx, dz] of dirs) {
            // on the straight the two lines of an escalator stand a little further apart than the lanes on it
            const s = R.esc && k === 1 && dx === e.dx && dz === e.dz ? 0.2 * sd : 0, x = p[0] + dx * 0.9 + rx * s, z = p[1] + dz * 0.9 + rz * s;
            if (free(x, z, deep)) { hit = [x, z, Math.atan2(dx, dz)]; if (dx !== e.dx || dz !== e.dz) L.bent = true; break; }
          }
          if (!hit) break;
          L.slots.push(hit); taken.push([lv, hit[0], hit[1]]);
        }
      }
    }
    return lanes;
  }

  // ---------------------------------------------------------------------------
  _biz() {
    this.biz = [];
    this.bizBySlot = {};
    const slots = Object.fromEntries(this.L.shopSlots.map(s => [s.id, s]));
    for (const b of BUSINESSES) {
      const slot = slots[b.slot]; if (!slot) continue;
      if (!this.nav.cellNode[b.level]) continue;
      const v = this.node(b.level, b.door.ox, b.door.oz);
      if (v < 0) continue;
      const info = b.info || {};
      const rect = b.rect || slot.rect;      // Namba CITY: only the front of the slot is a shop (world/env/citykit.js)
      const area = (rect[2] - rect[0]) * (rect[3] - rect[1]);
      const r = rng(hash('crowd:' + b.slot));
      const pop = Math.max(0.15, ((b.rating || 3.5) - 2.8) / 1.9) * (b.key === 'tempura_great' ? 2.2 : b.key === 'coffee_great' ? 1.8 : 1);
      const food = !!info.food;
      const counter = ['coffeestand', 'takoyaki', 'ramen', 'udon', 'tendon', 'conbini', 'bakery', 'sweets', 'tempura'].includes(b.cat);
      const B = {
        b, slot, id: b.slot, level: b.level, cat: b.cat, info, food, counter, rect, area, node: v, key: 'B:' + b.slot,
        door: b.door, pop, r, cap: Math.max(3, Math.min(32, Math.round(area / (counter ? 3.2 : 4.5)))),
        seated: 0, queue: [], qSlots: null, spots: null, spotUsed: null,
        restaurant: food && !['coffeestand', 'conbini', 'bakery', 'sweets', 'takoyaki'].includes(b.cat),
        cafe: ['cafe', 'kissaten', 'coffeestand'].includes(b.cat),
        closed: b.cat === 'closed',
      };
      this.biz.push(B); this.bizBySlot[b.slot] = B;
    }
  }
  bizOpen(B, minutes) { return !B.closed && isOpen(B.b, minutes); }
  bizField(B, pri = 4) { return this.fields.request(B.key, [B.node], { paidOk: false, priority: pri }); }
  // interior spots (seats / standing / browsing points)
  spots(B) {
    if (B.spots) return B.spots;
    const [x0, z0, x1, z1] = B.rect;
    const out = [];
    const d = B.door;
    for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) {
      const px = x + 0.5, pz = z + 0.5;
      if (!this.col.walkable(B.level, px, pz)) continue;
      // keep the entrance strip clear
      const depth = (px - d.x) * -d.nx + (pz - d.z) * -d.nz;
      if (depth < 1.4) continue;
      out.push({ x: px + (B.r() - 0.5) * 0.3, z: pz + (B.r() - 0.5) * 0.3, depth, used: 0 });
    }
    // shuffle deterministically
    for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(B.r() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
    // restaurants and cafés: diners sit on the REAL chairs / stools the environment built (facing the right way).
    // v4: ONLY on real seats (a sitting pose on a random floor cell = a body floating in the air); with no real seat at all the
    // diners stand (see behave._sitDown). Seat height / kind / exact centre are read from the seat spot (`h`, `kind`) when the
    // environment provides them, otherwise derived (rows of 3+ same-facing seats = counter stools, else chairs) and, as soon as
    // the shop's geometry exists, measured from the built furniture (_scanSeat).
    let spots = out;
    const sh = this.ctx && this.ctx.shops;
    if ((B.restaurant || B.cafe) && sh && sh.seats) {
      try {
        const rawSp = sh.spots ? (sh.spots(B.id) || []).filter(q => q.kind === 'seat') : [];
        const real = (sh.seats(B.id) || []).filter(q => this.col.walkable(B.level, q.x, q.z)).map((q, i) => {
          const ex = rawSp.find(r => Math.abs(r.x - q.x) < 1e-3 && Math.abs(r.z - q.z) < 1e-3) || {};
          const h = ex.h || ex.seatH || q.h || q.seatH || 0;
          return { x: q.x, z: q.z, depth: 9, used: 0, yaw: q.yaw, real: true, h: h || 0.495, hKnown: !!h, scan: h ? 2 : 0, stool: !!(h && h > 0.62) || ex.kind2 === 'stool' };
        });
        if (real.length) this._seatRuns(real);
        if (real.length >= 1) spots = real;
        else spots = out.map(s => (s.real = false, s));
      } catch (e) { /* fall back to sampled cells (diners stand) */ }
    }
    B.spots = spots;
    B.cap = Math.max(2, Math.min(B.cap, spots.length));
    return spots;
  }
  // seats in a straight row of 3+ with the same facing (counter stools) default to the stool height until measured
  _seatRuns(seats) {
    for (const a of seats) {
      if (a.hKnown) continue;
      const fx = -Math.sin(a.yaw), fz = -Math.cos(a.yaw);                 // facing (yaw 0 = -z)
      let n = 0;
      for (const b of seats) {
        if (b === a) continue;
        const dyaw = Math.abs(Math.atan2(Math.sin(a.yaw - b.yaw), Math.cos(a.yaw - b.yaw)));
        const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
        if (dyaw < 0.2 && d < 1.15 && Math.abs(dx * fx + dz * fz) < 0.12) n++;
      }
      if (n >= 2) { a.stool = true; a.h = 0.78; }
    }
  }
  // Measure the real seat from the built furniture: the lowest flat top >= 0.43 m inside a 0.36 m window round the seat spot
  // (chair seat 0.495, stool 0.73, bar stool 0.82, sofa ~0.45), and its centre (the cafe stools sit 0.3 m off their spot).
  // Returns true (measured), false (no seat surface there: nobody sits), null (shop geometry not built yet).
  _scanSeat(B, s) {
    const sh = this.ctx && this.ctx.shops; const rec = sh && sh.recs && sh.recs.get && sh.recs.get(B.id);
    const grp = rec && rec.group; if (!grp) return null;
    const y0 = LEVELS[B.level] ? LEVELS[B.level].y : 0, R = 0.55;
    const pts = [];
    let freed = false;                              // v17: memdiet dropped a position array (empty + __freed): nothing to read
    grp.updateWorldMatrix(true, true);
    grp.traverse((o) => {
      if (freed || !o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
      const pos = o.geometry.attributes.position, m = o.matrixWorld.elements, n = pos.count;
      { const arr = pos.array || (pos.data && pos.data.array); if (pos.__freed || (arr && arr.length === 0)) { freed = true; return; } }
      for (let i = 0; i < n; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const wx = m[0] * x + m[4] * y + m[8] * z + m[12];
        if (wx < s.x - R || wx > s.x + R) continue;
        const wz = m[2] * x + m[6] * y + m[10] * z + m[14];
        if (wz < s.z - R || wz > s.z + R) continue;
        const wy = m[1] * x + m[5] * y + m[9] * z + m[13] - y0;
        if (wy >= 0.43 && wy <= 0.95) pts.push(wx, wy, wz);
      }
    });
    if (freed) return null;
    const np = pts.length / 3;
    if (np < 3) return false;
    const cnt = new Map();
    for (let i = 0; i < np; i++) { const k = Math.round(pts[i * 3 + 1] * 100); cnt.set(k, (cnt.get(k) || 0) + 1); }
    const ks = [...cnt.keys()].sort((a, b) => a - b);
    let k0 = null;
    for (const k of ks) if ((cnt.get(k) || 0) + (cnt.get(k - 1) || 0) + (cnt.get(k + 1) || 0) >= 3) { k0 = k; break; }
    if (k0 == null) return false;
    let top = k0;                                   // extend up through the seat slab (<= 0.09 m)
    for (const k of ks) if (k > top && k <= k0 + 9 && k - top <= 7 && (cnt.get(k) || 0) >= 3) top = k;
    const h = top / 100;
    let cx = s.x, cz = s.z, c = 0;
    for (let it = 0; it < 6; it++) {
      let sx = 0, sz = 0, k = 0;
      for (let i = 0; i < np; i++) {
        if (Math.abs(pts[i * 3 + 1] - h) > 0.014) continue;
        if (Math.hypot(pts[i * 3] - cx, pts[i * 3 + 2] - cz) > (it ? 0.24 : 0.5)) continue;
        sx += pts[i * 3]; sz += pts[i * 3 + 2]; k++;
      }
      if (!k) break; c = k; cx = sx / k; cz = sz / k;
    }
    if (c < 3 || h < 0.4 || h > 0.92) return false;
    s.h = h; s.stool = h >= 0.62; s.hKnown = true;
    if (Math.hypot(cx - s.x, cz - s.z) < 0.45) { s.sx = cx; s.sz = cz; }
    return true;
  }
  takeSpot(B) {
    const S = this.spots(B);
    for (const s of S) {
      if (s.used || s.bad) continue;
      if (s.real && !s.hKnown && s.scan !== 2 && (s.scan | 0) < 2) {
        const r = this._scanSpot(B, s);
        if (r === false) continue;                                     // no furniture to sit on: nobody sits here
      }
      s.used = 1; return s;
    }
    return null;
  }
  // _scanSeat + its bookkeeping on the spot: false → bad (nobody sits), true → measured, null → shop geometry not there (yet)
  _scanSpot(B, s) {
    const r = this._scanSeat(B, s);
    if (r === false) { s.bad = true; s.scan = 2; }
    else if (r === true) s.scan = 2;
    return r;
  }
  // v17 (memdiet): scan every not-yet-measured seat of one shop right after its interior was built, so the geometry diet
  // may drop the interior's vertex arrays. True when every seat of the shop has a final state (measured or bad), or the
  // shop has no real seats; false when something is not ready (the lazy paths in takeSpot / render keep working then).
  scanShop(id) {
    const B = this.bizBySlot[id]; if (!B) return true;
    if (!(B.restaurant || B.cafe)) return true;                        // only these get real seats (see spots)
    let S; try { S = this.spots(B); } catch (e) { return false; }
    let done = true;
    for (const s of S) {
      if (!s.real || s.hKnown || s.bad || s.scan === 2) continue;
      if (this._scanSpot(B, s) === null) done = false;
    }
    return done;
  }
  // is this point on the landing of an escalator / stair?
  nearRamp(level, x, z, r) {
    for (const R of this.ramps) {
      if (R.r.lower === level && Math.hypot(R.ends.low.x - x, R.ends.low.z - z) < r) return true;
      if (R.r.upper === level && Math.hypot(R.ends.high.x - x, R.ends.high.z - z) < r) return true;
    }
    return false;
  }
  // queue slots along the frontage, starting beside the door
  qSlot(B, k) {
    if (!B.qSlots) {
      const d = B.door, slot = B.slot;
      const [ax, az, bx, bz] = slot.door;
      const tx = -d.nz, tz = d.nx;
      // pick the door end with more walkable frontage beyond it
      const ends = [[ax, az], [bx, bz]];
      let best = null, bestN = -1;
      for (const [ex, ez] of ends) {
        const sgn = ((ex - d.x) * tx + (ez - d.z) * tz) >= 0 ? 1 : -1;
        let n = 0;
        for (let i = 0; i < 14; i++) { const px = ex + tx * sgn * (0.3 + i * Q_STEP) + d.nx * 0.7, pz = ez + tz * sgn * (0.3 + i * Q_STEP) + d.nz * 0.7; if (this.col.walkable(B.level, px, pz)) n++; else break; }
        if (n > bestN) { bestN = n; best = { ex, ez, sgn }; }
      }
      const out = [];
      const { ex, ez, sgn } = best;
      let row = 0, i = 0;
      for (let k2 = 0; k2 < 42 && out.length < 24; k2++) {
        let px = ex + tx * sgn * (-0.2 + i * Q_STEP) + d.nx * (0.65 + row * Q_ROW), pz = ez + tz * sgn * (-0.2 + i * Q_STEP) + d.nz * (0.65 + row * Q_ROW);
        if (!this.col.walkable(B.level, px, pz) || i > 10) { row++; i = 0; px = ex + tx * sgn * (-0.2) + d.nx * (0.65 + row * Q_ROW); pz = ez + tz * sgn * (-0.2) + d.nz * (0.65 + row * Q_ROW); if (row > 2) break; }
        i++;
        if (this.nearRamp(B.level, px, pz, 3.05)) continue;                  // the line leaves an escalator landing clear
        out.push({ x: px, z: pz, yaw: Math.atan2(tx * sgn, tz * sgn) });
      }
      if (!out.length) out.push({ x: d.ox, z: d.oz, yaw: Math.atan2(d.nx, d.nz) });
      B.qSlots = out;
    }
    return B.qSlots[Math.min(k, B.qSlots.length - 1)];
  }

  // ---------------------------------------------------------------------------
  _gardens() {
    this.gardens = [];
    for (const s of this.L.spaces) {
      const parky = s.garden || s.style === 'canyon' || s.style === 'canyon_stage' || s.style === 'canyon_bridge' || s.style === 'garden_deck';
      if (!parky || !this.nav.cellNode[s.level]) continue;
      const g = this.world.grids[s.level], map = this.nav.cellNode[s.level];
      const nodes = [];
      for (let i = 0; i < map.length; i++) if (map[i] >= 0 && this.L.spaces[g.space[i]] === s) nodes.push(map[i]);
      if (nodes.length < 10) continue;
      const bounds = s.rect || polyBounds(s.poly);
      // view points: walkable cells near a rail (canyon views) -> photo spots
      const views = [];
      for (const e of this.world.edges[s.level]) {
        if (e.kind !== 'rail' && e.kind !== 'wall') continue;
        const mx = (e.ax + e.bx) / 2 + e.nx * 0.7, mz = (e.az + e.bz) / 2 + e.nz * 0.7;
        if (mx < bounds[0] || mx > bounds[2] || mz < bounds[1] || mz > bounds[3]) continue;
        if (e.kind === 'rail' && this.col.walkable(s.level, mx, mz)) views.push({ x: mx, z: mz, yaw: Math.atan2(e.nx, e.nz) });
      }
      this.gardens.push({ id: s.id, space: s, level: s.level, nodes, bounds, views, key: 'A:' + s.id, w: s.garden ? 1 : 0.7 });
    }
  }
  areaField(A, pri = 4) { return this.fields.request(A.key, A.nodes, { paidOk: false, priority: pri }); }
  randomNodePos(A, r) { const v = A.nodes[Math.floor(r() * A.nodes.length)]; return { x: this.nav.x[v] + (r() - 0.5) * 0.8, z: this.nav.z[v] + (r() - 0.5) * 0.8 }; }

  // ---------------------------------------------------------------------------
  _landmarks() {
    this.landmarks = [];
    for (const p of this.L.pois) {
      if (p.kind !== 'landmark' && p.kind !== 'departureBoard') continue;
      const v = this.node(p.level, p.x, p.z);
      if (v < 0) continue;
      this.landmarks.push({ id: p.id, poi: p, level: p.level, x: this.nav.x[v], z: this.nav.z[v], node: v, key: 'M:' + p.id, board: p.kind === 'departureBoard' });
    }
    // the depachika / busy halls as browse areas
    this.halls = [];
    for (const id of ['taka_b1', 'taka_1f', 'walk_court', 'city_b1_court', 'city_1f_court', 'nankai_1f', 'city_b1_north']) {
      const s = this.spaceById(id); if (!s || !this.nav.cellNode[s.level]) continue;
      const g = this.world.grids[s.level], map = this.nav.cellNode[s.level];
      const nodes = [];
      for (let i = 0; i < map.length; i++) if (map[i] >= 0 && this.L.spaces[g.space[i]] === s) nodes.push(map[i]);
      if (nodes.length > 20) this.halls.push({ id, space: s, level: s.level, nodes, bounds: s.rect || polyBounds(s.poly), key: 'A:' + id });
    }
    this.hallById = Object.fromEntries(this.halls.map(h => [h.id, h]));
  }
  landmarkField(M, pri = 4) { return this.fields.request(M.key, [M.node], { paidOk: false, priority: pri }); }

  // ---------------------------------------------------------------------------
  _staffPosts() {
    this.posts = [];
    // station staff beside each gate line, on the free side near the fence ends
    for (const G of this.fields.gates) {
      const free = G.paidSide ? -G.paidSide : -1;
      for (const [a, k] of [[G.from - 1.2, 0], [G.to + 1.2, 1]]) {
        const x = G.axis === 'x' ? a : G.at + free * 1.5, z = G.axis === 'x' ? G.at + free * 1.5 : a;
        if (!this.col.walkable(G.level, x, z)) continue;
        const yaw = G.axis === 'x' ? (free > 0 ? Math.PI : 0) : (free > 0 ? -Math.PI / 2 : Math.PI / 2);
        this.posts.push({ kind: 'staff_station', level: G.level, x, z, yaw: yaw + Math.PI, gate: G.id, k });
      }
    }
    // shop staff at the entrances of a deterministic subset of shops
    for (const B of this.biz) {
      if (B.closed) continue;
      const r = rng(hash('staff:' + B.id));
      const p = B.restaurant ? 0.55 : B.cafe ? 0.4 : ['fashion', 'shoes', 'cosmetics', 'drugstore', 'souvenir', 'sweets', 'takoyaki', 'bakery'].includes(B.cat) ? 0.5 : 0.2;
      if (r() > p) continue;
      const d = B.door;
      const [ax, az, bx, bz] = B.slot.door;
      const t = 0.25 + r() * 0.5;
      const x = ax + (bx - ax) * t - d.nx * 0.7, z = az + (bz - az) * t - d.nz * 0.7;
      if (!this.col.walkable(B.level, x, z)) continue;
      this.posts.push({ kind: 'staff_shop', level: B.level, x, z, yaw: Math.atan2(-d.nx, -d.nz), biz: B, callout: B.restaurant || B.cat === 'takoyaki' || B.cat === 'drugstore' });
    }
    // real staff spots from the environment (depachika counters, shop counters / tills): people stand exactly there
    const sh = this.ctx && this.ctx.shops;
    const hex = (c) => { if (typeof c === 'number') return c; if (typeof c === 'string' && c[0] === '#') return parseInt(c.slice(1), 16); return null; };
    if (sh) {
      try {
        if (sh.hallSpots) for (const id of ['taka_b1', 'taka_1f']) for (const sp of (sh.hallSpots(id) || [])) {
          if (sp.kind !== 'staff' || sp.svc) continue;
          this.posts.push({ kind: 'staff_shop', level: sp.level, x: sp.x, z: sp.z, yaw: sp.yaw, hall: id, apron: hex(sp.outfit && sp.outfit.apron), cap: !!(sp.outfit && sp.outfit.cap), callout: true, real: true });
        }
        if (sh.spots) for (const B of this.biz) {
          if (B.closed) continue;
          const sps = (sh.spots(B.id) || []).filter(q => q.kind === 'staff' && !q.svc); // svc posts: counters.js (ctx.counters) places that person
          for (const sp of sps.slice(0, B.restaurant ? 2 : 1)) this.posts.push({ kind: 'staff_shop', level: sp.level, x: sp.x, z: sp.z, yaw: sp.yaw, biz: B, apron: hex(sp.outfit && sp.outfit.apron), cap: !!(sp.outfit && sp.outfit.cap), callout: B.restaurant || B.cat === 'takoyaki', real: true });
        }
      } catch (e) { console.warn('[crowd] shop staff spots', e); }
    }
    // security at big concourses
    for (const [id, fx, fz] of [['nankai_2f', 0.3, 0.6], ['nankai_3f_concourse', 0.6, 0.3], ['walk_court', 0.2, 0.7], ['city_b1_north', 0.8, 0.5], ['m_north_free', 0.3, 0.7], ['nankai_1f', 0.7, 0.4], ['parks_2f_hall', 0.4, 0.5]]) {
      const s = this.spaceById(id); if (!s || !s.rect) continue;
      const x = s.rect[0] + (s.rect[2] - s.rect[0]) * fx, z = s.rect[1] + (s.rect[3] - s.rect[1]) * fz;
      if (this.col.walkable(s.level, x, z)) this.posts.push({ kind: 'security', level: s.level, x, z, yaw: (hash(id) % 628) / 100 });
    }
  }
}

function polyBounds(poly) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of poly) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
  return [x0, z0, x1, z1];
}
export { LEVELS };
