// =============================================================================
// v26: the last train. Leg 2 ends aboard a Midosuji train on Track 2 (B2), not at the ticket gate.
//
//   before the gate tap   Track 2 is held empty while the player is near the concourse, out of sight and earshot of it (transit.hold), so that
//   at the gate tap       its services can be laid out from that instant (transit.cue): doors open 28 s later, for everyone, whatever the clock says
//   on the platform       walking into an open Track 2 doorway, or the "Board" prompt, steps aboard; Track 1 is refused. A few passengers ride in the
//                         two cars nearest to the player (people of the crowd's own pool: same models, same materials)
//   aboard                demo.finish('board') latches the result, then the body is carried by the car (player.carry): the car's place is a pure
//                         function of the clock, so the offset in the car is exact on every frame. Look only. A film cut shortens a long dwell.
//                         Doors close, the platform slides away, the tunnel, the end card over it
//   leave()               free roam: black, back on the platform, everything of the ride undone
//
// The car is never part of the walk grid. Everything here runs in game time (demo.update): paused with the game, and with the clock the trains run on.
// =============================================================================
import * as THREE from 'three';
import { AYA, DEMO } from './script.js?v=115e509';
import { spaceById, LEVELS } from '../world/layout.js?v=115e509';
import { BIT } from '../npc/looks.js?v=115e509';
import { serviceTime, LINES } from '../world/transit/timetable.js?v=115e509';
import { cabinU, tunnelStreaks } from '../world/transit/cabin.js?v=115e509';

const GLIDE = 1.5;            // s: from the platform to your place in the car
const CUT_ABOVE = 3.2, CUT_TO = 2.6, CUT_MS = 380;    // a dwell longer than CUT_ABOVE s is cut to CUT_TO s before the doors close
const TUNNEL_S = 4, CARD_MAX = 13;                    // the end card: this long after the windows went into the tunnel (at the latest CARD_MAX s after the train starts)
const LOOP_Z = -350, LOOP = 90;                       // behind the card the train runs on: from here the place wraps by three lamp-light spans of the tunnel (env.js)
const INSIDE = 0.3;                                   // your place: this far past the car's centre line, away from the platform
const WALK_IN = 0.62;                                 // walking into a doorway: this close to the platform edge
const MODE_STAND = 3, STAND = 1, SIT = 3, PHONE = 2;
const SEAT_H = 0.44;
const KINDS = ['commuter', 'shopper', 'student', 'commuter', 'elderly', 'shopper', 'commuter', 'tourist', 'student', 'commuter'];
// people around a door: m = doors ahead (+) or behind (-) of it, n = the seat counted from that door, s = +1 the platform side, -1 the far side; `up` = standing at n m
const PLACES = [
  { m: 0, n: 2, s: 1 }, { m: 0, n: 1, s: -1 }, { m: 1, up: 0.1, s: 0.55, ph: 1 },
];
const GROUPS = [2, 1];        // riders in the nearest car, and in the next (three and Aya: ~8.3k triangles each, close up)
const ease = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const yawOf = (dx, dz) => Math.atan2(-dx, -dz);

export class Ride {
  constructor(ctx, game, demo) {
    this.ctx = ctx; this.game = game; this.demo = demo;
    this.on = null;            // aboard: { svc, car, info, dz, t, ... }
    this.crew = null;          // the passengers: { svc, groups: [{ car, list }] }
    this._tryT = 0; this._refT = -1e9; this._t = 0;
    game.interactions.add(this._item(DEMO.track, false));
    game.interactions.add(this._item(DEMO.trackWrong, true));
  }
  // service-day minutes, and seconds <-> minutes of it
  now() { return serviceTime(this.ctx.clock.minutes); }
  g(sec) { return sec / this.ctx.transit.RS; }
  since(clock) { return (this.now() - clock) * this.ctx.transit.RS; }
  // the train the gate tap called has not shut its doors yet
  sure() { const S = this.demo.story; return !!S.gate && this.since(S.gate.clock) < DEMO.cue.open + DEMO.cue.dwell + LINES.midosuji.door.closeDur; }
  cue(since) { const T = this.ctx.transit; if (T && T.cue) T.cue(DEMO.track, since, DEMO.cue); }

  // the prompt at an open doorway ("Board"); at Track 1 the same door says no
  _item(track, wrong) {
    return {
      id: wrong ? 'board:wrong' : 'board', level: 'B2', keepPhone: false,
      test: (b, fwd) => {
        if (!this._live() || !this.ctx.transit.isBoardable(track, b)) return null;
        const n = this.ctx.transit.cfg[track].inward, look = -fwd.x * n;      // facing the train
        return look > 0.35 ? 0.2 + (1 - look) : null;
      },
      view: () => (wrong ? { prompt: 'Not this one', promptJa: '1番線', sub: 'Track 1 · for Tennoji / Nakamozu' } : { prompt: 'Board', promptJa: '乗車', sub: 'Track 2 · for Umeda / Shin-Osaka' }),
      onUse: () => (wrong ? this.refuse() : this.board()),
    };
  }
  // leg 2, through the gates, not over
  _live() { const S = this.demo.story; return !!(!S.classic && S.gate && S.mission.leg === 2 && !this.demo.finished && !this.on && this.ctx.transit); }

  // ---------------------------------------------------------------------------
  // every frame the game is not paused (demo.update; after transit, player and crowd)
  update(dt) {
    this._t += dt;
    if (this.on) { try { this._aboard(dt); } catch (e) { this._fail(e); } return; }
    this._hold(dt);
    if (this._live()) { this._crew(); this._doors(dt); }
    else if (this.crew) this._crewGone();
  }

  // before the tap: no Track 2 train while you are near enough to be at the gates soon. Released once you walk away, or after the run
  _hold(dt) {
    const S = this.demo.story, T = this.ctx.transit; if (!T || !T.hold) return;
    this._holdT = (this._holdT || 0) - dt; if (this._holdT > 0) return; this._holdT = 0.25;
    const b = this.ctx.player.body, r = spaceById[T.cfg[DEMO.track].t.platform].rect;
    const d = Math.hypot(Math.max(r[0] - b.x, 0, b.x - r[2] - 6), Math.max(r[1] - b.z, 0, b.z - r[3]));
    const want = !S.gate && S.mission.leg === 2 && !this.demo.finished;
    if (T.held) { if (S.gate || d > DEMO.holdOutM || (!want && !T.tt.activeAt(DEMO.track, T.now()).length)) T.hold(DEMO.track, false); }
    else if (want && d < DEMO.holdM) T.hold(DEMO.track, true);
  }

  // on the platform: walking into a doorway, and the train that leaves without you
  _doors(dt) {
    const { ctx, demo } = this, T = ctx.transit, b = ctx.player.body, S = demo.story;
    if (b.level === 'B2' && S.gate.platT == null) S.gate.platT = S.t;
    const st = T.trackState(DEMO.track), id = st && st.state !== 'departing' && st.state !== 'approach' ? st.svc.id : null;
    if (st && st.state === 'departing' && this._here === st.svc.id) { this._here = null; if (b.level === 'B2') S.missedTrain(); }
    else if (id && b.level === 'B2' && st.state === 'doors') this._here = id;
    if (b.level !== 'B2' || this.game.busy) { this._tryT = 0; return; }
    const mv = ctx.input.move, p = ctx.player;
    const wx = -Math.sin(p.yaw) * mv.y + Math.cos(p.yaw) * mv.x;
    for (const track of [DEMO.track, DEMO.trackWrong]) {
      const cfg = T.cfg[track];
      if (Math.abs(b.x - cfg.edge) > WALK_IN + 0.3 || -wx * cfg.inward < 0.3) continue;
      if (Math.abs(b.x - cfg.edge) > WALK_IN || !T.isBoardable(track, b)) continue;      // (as wide as the prompt: pushing at the jamb of an open door gets you in)
      this._tryT += dt;
      if (this._tryT < 0.12) return;
      this._tryT = 0;
      if (track === DEMO.track) this.board(); else this.refuse();
      return;
    }
    this._tryT = 0;
  }
  refuse() {
    if (this._t - this._refT < 2) return;
    this._refT = this._t;
    this.ctx.events.emit('story:board_refused', { track: DEMO.trackWrong });
    this.demo.story.refused();
  }

  // ---------------------------------------------------------------------------
  // step aboard: the result first (nothing after this instant can change it), then the scene
  board() {
    const { ctx, game, demo } = this, T = ctx.transit, p = ctx.player, b = p.body;
    if (!this._live() || !T.isBoardable(DEMO.track, b)) return false;
    const sp = T.boardingSpot(DEMO.track, b), svc = T.trackState(DEMO.track).svc, car = sp.door.car - 1, at = T.carAt(DEMO.track, svc, car);
    const S = demo.story, gate = S.gate;
    if (ctx.phone && ctx.phone.pocket) ctx.phone.pocket(true);      // she is standing in front of you: her text waits in the thread, the phone stays in the pocket for the ride
    demo.finish('board');
    ctx.events.emit('story:boarded', { after_gate_s: +(S.t - gate.t).toFixed(1), wait_s: +(S.t - (gate.platT != null ? gate.platT : S.t)).toFixed(1), track: DEMO.track });
    const R = this.on = { svc, car, info: T.carInfo(DEMO.track, svc, car), dz: sp.door.along - at.along, t: 0, k: 0, z0: b.z, from: { x: b.x, z: b.z }, back: { x: T.cfg[DEMO.track].edge + T.cfg[DEMO.track].inward * 1.8, z: sp.door.along }, phase: 'in', cutT: 0, sway: 0, roll: 0, clack: 0 };
    R.n = R.info.inward;       // towards the platform, along x
    R.f = T.cfg[DEMO.track].hDep;      // the way the train will leave, along z
    this._stay();
    p.carry = { look: false, pose: (dt) => this._pose(dt) };
    p.head && p.kick(-0.05 * p._bobScale(), 0, 0, 0);
    this._settle(); this._aya(); this._lamps(); this._light(true); this._sound();
    demo.watcher.train();
    return true;
  }
  // how far the train may run before its place wraps: always in the tunnel, always the same lamp pattern
  _stay() {
    const R = this.on, T = this.ctx.transit, at = T.carAt(DEMO.track, R.svc, R.car);
    T.ride(DEMO.track, R.svc, { at: at.along - LOOP_Z, period: LOOP });
  }
  // the body for this frame (player.update; transit has run, so the clock is this frame's)
  _pose(dt) {
    const R = this.on, T = this.ctx.transit; if (!R) return null;
    const at = T.carAt(DEMO.track, R.svc, R.car); if (!at) return null;
    if (!this.ctx.paused) R.t += dt;
    const k = ease(R.t / GLIDE), z = at.along + R.dz, x1 = at.cross - R.n * INSIDE + R.sway, xd = at.cross + R.n * 1.7;
    if (k < 1) {      // a bend through the middle of the doorway
      const u = 1 - k;
      return { x: u * u * R.from.x + 2 * u * k * xd + k * k * x1, z: u * u * R.from.z + 2 * u * k * z + k * k * z, y: at.y, level: 'B2' };
    }
    return { x: x1, z, y: at.y, level: 'B2' };
  }

  _aboard(dt) {
    const R = this.on, { ctx, game } = this, T = ctx.transit, p = ctx.player, hud = game.hud;
    const at = T.carAt(DEMO.track, R.svc, R.car);
    if (!at) throw new Error('the train is gone');
    // you walk in facing the far doors and turn round to the ones you came through, as people do; a drag on the view takes over
    const li = ctx.input.look, lr = ctx.input.lookRad;
    const free = R.t >= GLIDE;
    if (!R.turned) {
      if (R.t > GLIDE * 0.45) game.lookYaw(yawOf(R.n, R.f * 0.42), -0.03, 3.2);
      if (R.t > GLIDE + 1.6 || (free && (Math.abs(li.x) + Math.abs(li.y) > 0 || (lr && (lr.x || lr.y))))) { R.turned = true; game.clearLook(); }
    }
    p.carry.look = free && !this.demo.ended;
    // the film cut
    const left = (R.svc.doorsCloseAt - T.now()) * T.RS;
    if (R.phase === 'in' && R.t > GLIDE + 0.6) {
      if (left > CUT_ABOVE || R.car !== 0) { R.phase = 'dip'; hud && hud.fade(1, CUT_MS); } else R.phase = 'wait';
    } else if (R.phase === 'dip') {
      R.cutT += dt;
      if (R.cutT > CUT_MS / 1000 + 0.06) { this._cut(left); R.phase = 'wait'; hud && hud.fade(0, CUT_MS + 80); this._wave(2.4); }
    }
    // under way: a breath of sway, a small knock at every rail joint
    const v = at.speed / 20, calm = p._bobScale();
    R.sway = 0.004 * Math.min(1, v) * Math.sin(R.t * 2.3) * Math.min(1, calm);
    if (v > 0.05) {
      R.roll += at.speed * dt;
      if (R.roll > 25) { R.roll -= 25; p.kick(-0.012 * calm * v, 0, (Math.sin(R.t * 7) > 0 ? 1 : -1) * 0.02 * calm * v, 0); this._clack(v); }
    }
    this._place(at);
    this._soundTick(at, v);
    // the windows go dark, her line, the card
    if (at.sinceDep > 0 && at.along + R.dz < R.mouth) R.tun = (R.tun || 0) + dt;
    if ((R.tun > 0.3 || at.sinceDep > CARD_MAX - 4) && !R.said) { R.said = true; hud && hud.caption({ en: AYA.mission.aboard, speaker: 'Aya', duration: 3.4 }); this._wave(1.8); }
    if (!this.demo.ended && (R.tun >= TUNNEL_S || at.sinceDep >= CARD_MAX)) this.demo._end();
  }
  // under black: the clock runs on to shortly before the doors close, and you stand at one of the first car's two rear doors: most of the platform still goes by, and the tunnel comes ~6 s after the start
  _cut(left) {
    const R = this.on, T = this.ctx.transit;
    if (left > CUT_TO) this.ctx.clock.minutes += (left - CUT_TO) / T.RS;
    const info = T.carInfo(DEMO.track, R.svc, 0), rear = info.doors.slice().sort((a, b) => (a - b) * R.f).slice(0, 2);
    if (R.car !== 0 || !rear.includes(R.dz)) {
      R.dz = Math.abs(rear[0] - R.dz) <= Math.abs(rear[1] - R.dz) ? rear[0] : rear[1];
      R.car = 0; R.info = info;
      this._stay();
    }
    this._settle(true);
  }
  _fail(e) {
    console.error('[ride]', e); try { this.ctx.errors.push(`ride: ${e && e.message}`); } catch (x) { /* optional */ }
    this._undo();
    try { this.game.hud.fade(0, 300); } catch (x) { /* optional */ }
    if (!this.demo.ended) this.demo._end();
  }
  // free roam after the card: black, off the train, back on the platform where you got on
  leave(then) {
    const hud = this.game.hud;
    if (hud) hud.fade(1, 350);
    this.game.after(0.42, () => { this._undo(); then && then(); if (hud) hud.fade(0, 700); });
  }
  _undo() {
    const R = this.on, p = this.ctx.player; if (!R) return;
    this.on = null; p.carry = null; cabinU.uMan.value.y = -1000;
    this.ctx.transit.ride(null);
    if (this.ctx.phone && this.ctx.phone.pocket) this.ctx.phone.pocket(false);
    this._crewGone(); this._light(false);
    if (R.aya) this._kill(R.aya);
    if (R.lamps) for (const m of R.lamps) { m.parent && m.parent.remove(m); m.dispose && m.dispose(); m.geometry.dispose(); }
    if (R.snd) for (const k in R.snd) R.snd[k].dispose(0.4);
    this.ctx.teleport({ level: 'B2', x: R.back.x, z: R.back.z, yaw: yawOf(R.n, 0), pitch: 0 });
    this.game.clearLook();
  }

  // ---- the people -------------------------------------------------------------------------------------------------
  _sim() { const c = this.ctx.crowd; return c && c.sim && c.behave && c.behave.director ? c.sim : null; }
  // the crowd reuses its agents: one is ours only while the serial it had when we made it still holds
  _ours(a) { return !!(a && a.alive && a._ride && a._ride.serial === a.serial); }
  _kill(a) { const s = this._sim(); if (s && this._ours(a)) { a.seatH = 0; a._ride = null; s.kill(a); } }
  // riders in the two cars that stop (or stand) nearest to you: placed while the train is still in the tunnel; you walk along: the farther group moves on
  _crew() {
    const T = this.ctx.transit, b = this.ctx.player.body, sim = this._sim(); if (!sim) return;
    const st = b.level === 'B2' || b.ramp >= 0 ? T.trackState(DEMO.track) : null;
    if (!st || (this.crew && this.crew.svc !== st.svc)) { if (this.crew) this._crewGone(); if (!st) return; }
    const cars = T.cfg[DEMO.track].layouts[st.svc.formation].cars, cfg = T.cfg[DEMO.track];
    const d = cars.map((c, i) => [Math.abs(cfg.sStop - cfg.hArr * c.off - b.z), i]).sort((p, q) => p[0] - q[0]);
    if (!this.crew) {
      if (st.state === 'departing' || st.state === 'closing') return;
      this.crew = { svc: st.svc, groups: [0, 1].map(k => ({ car: d[k][1], list: this._people(k * GROUPS[0], GROUPS[k]) })) };
      for (const g of this.crew.groups) this._assign(g, this._midDoor(g.car));
    } else if (d[2][0] > d[1][0] + 1.5) {
      const near = [d[0][1], d[1][1]], out = this.crew.groups.find(g => !near.includes(g.car)), need = near.find(i => !this.crew.groups.some(g => g.car === i));
      if (out && need != null) { out.car = need; this._assign(out, this._midDoor(need)); }
    }
    for (const g of this.crew.groups) { const at = T.carAt(DEMO.track, this.crew.svc, g.car); for (const a of g.list) this._put(a, at); }
  }
  _midDoor(car) { const I = this.ctx.transit.carInfo(DEMO.track, this.crew ? this.crew.svc : this.ctx.transit.trackState(DEMO.track).svc, car); return { info: I, dz: I.doors[1] }; }
  _people(i0, n) {
    const D = this.ctx.crowd.behave.director, out = [];
    for (let i = 0; i < n; i++) {
      const a = D.makeAgent(KINDS[(i0 + i) % KINDS.length], { look: { bags: 0, suitcase: false } });
      a._ride = { slot: i0 + i, serial: a.serial }; a.legs = null; a.mode = MODE_STAND; a.fadeDir = 0; a.fade = 1;
      out.push(a);
    }
    return out;
  }
  // a group's places around a door of its car
  _assign(g, ref, places = null) {
    g.list.forEach((a, i) => {
      const P = PLACES[places ? places[i] : i], f = this.ctx.transit.cfg[DEMO.track].hDep, I = ref.info, pitch = Math.abs(I.doors[1] - I.doors[0]);
      if (!this._ours(a)) return;
      const q = a._ride; q.ok = true;
      let dz = ref.dz + f * (P.m * pitch + (P.up != null ? P.up : I.dw / 2 + 0.36 + (P.n - 1) * 0.55));
      if (Math.abs(dz) > I.L / 2 - 0.9) { dz = ref.dz - (dz - ref.dz); if (Math.abs(dz) > I.L / 2 - 0.9) q.ok = false; }
      q.dz = dz; q.dx = P.up != null ? P.s * I.inward : P.s * I.inward * (I.half - 0.34);
      a.pose = P.up != null ? (P.ph ? PHONE : STAND) : SIT; a.seatH = P.up != null ? 1e-4 : SEAT_H; a.seatK = 1; a.spot = null;      // (a seatH of any size keeps sim.js from steering them)
      a.faceYaw = a.yaw = P.up != null ? yawOf(I.inward * 0.6, f * (i % 2 ? 0.8 : -0.8)) : yawOf(-P.s * I.inward, 0); a.faceSet = true;
      if (P.ph) { a.dyn |= 1 << BIT.PHONE; a.flags &= ~(1 << BIT.BRIEFCASE | 1 << BIT.SHOPBAG2); }      // (v40: one right hand: a briefcase in it stuck out flat like a tray under the phone)
    });
  }
  _put(a, at) {
    const q = a._ride; if (!this._ours(a)) return;
    a.level = 'B2'; a.lv = this._sim().lvIndex.B2; a.y = at ? at.y : LEVELS.B2.y; a.ramp = -1; a.vx = a.vz = 0; a.spd = 0;
    a.fade = at && q.ok ? 1 : 0; a.fadeDir = 0;
    if (at) { a.x = at.cross + q.dx; a.z = at.along + q.dz; }
  }
  _place(at) {
    const T = this.ctx.transit;
    if (this.crew) for (const g of this.crew.groups) { const c = g.car === this.on.car ? at : T.carAt(DEMO.track, this.crew.svc, g.car); for (const a of g.list) this._put(a, c); }
    const a = this.on.aya; if (a) { this._put(a, at); if (this._ours(a)) cabinU.uMan.value.set(a.x, a.y, a.z); }      // (the panes mirror her: cabin.js)
  }
  // you are in: your car's people sit round your door (all: under the cut, everyone in one car)
  _settle(all) {
    const R = this.on; if (!this.crew) return;
    const ref = { info: R.info, dz: R.dz };
    if (all) { this.crew.groups.forEach((g, k) => { g.car = R.car; this._assign(g, ref, g.list.map((a, i) => k * GROUPS[0] + i)); }); }
    if (R.aya) this._ayaPlace();
  }
  _crewGone() { if (this.crew) for (const g of this.crew.groups) for (const a of g.list) this._kill(a); this.crew = null; }
  // Aya, by the door, turned to you
  _aya() {
    const R = this.on, sim = this._sim(); if (!sim) return;
    const a = this.ctx.crowd.behave.director.makeAgent('shopper', { look: { female: true, bags: 0 } });
    a._ride = { ok: true, serial: a.serial }; a.legs = null; a.mode = MODE_STAND; a.spot = null; a.seatH = 1e-4; a.seatK = 1; a.fade = 1; a.fadeDir = 0; a.flags = 0;
    this.demo._dressAya(a); a.pose = STAND; a.faceSet = true;
    a.smile = a.hiOf = a.serial; a.hi = false; a._hiK = 0;      // she is pleased you made it (npc/render.js; for this agent, this life of it)
    R.aya = a; this._ayaPlace();
    const at = this.ctx.transit.carAt(DEMO.track, R.svc, R.car); this._put(a, at);
    this._wave(3.4);
  }
  // a small wave beside her face (npc/render.js _hi)
  _wave(s) {
    const R = this.on, a = R && R.aya; if (!this._ours(a)) return;
    a.hi = true; const n = R.waves = (R.waves || 0) + 1;
    this.game.after(s, () => { if (this.on === R && R.waves === n && this._ours(a)) a.hi = false; });
  }
  _ayaPlace() {
    const R = this.on, a = R.aya, q = a._ride; if (!this._ours(a)) return;
    q.dx = R.n * 0.5; q.dz = R.dz + R.f * 1.0;
    a.faceYaw = a.yaw = yawOf(-R.n * (0.5 + INSIDE), -R.f * 1.0);
  }

  // past the end of the baked light field the shaders take plain daylight (render/lighting: nbOutside, meant for the city outside). Down here that is the
  // tunnel: for the ride it is set to the light at the tunnel mouth, and the sun (rewritten every frame, unmasked out there) is held at 0, so nobody
  // changes as the car leaves the field. The sun stays in the scene: one light less would recompile every lit material
  _light(on) {
    const L = this.ctx.lighting, U = L && L.U; if (!U || !U.nbOutside) return;
    const o = U.nbOutside.value, sun = L.sun;
    if (!on) { if (this._out) { o.copy(this._out.o); if (sun) { delete sun.intensity; sun.intensity = this._out.sun; } this._out = null; } return; }
    const R = this.on, s = U.nbSky.value;
    const at = L.lumAt('B2', this.ctx.transit.cfg[DEMO.track].edge + R.n * -1.5, R.mouth - 3), e = (at > 0 ? at : 1) / 0.75;
    this._out = { o: o.clone(), sun: sun ? sun.intensity : 0 };
    if (sun) Object.defineProperty(sun, 'intensity', { get: () => 0, set: () => {}, configurable: true, enumerable: true });
    o.set(e / Math.max(e, s.x), e / Math.max(e, s.y), e / Math.max(e, s.z));
  }

  // ---- the tunnel, and the sound of it ------------------------------------------------------------------------------
  // env.js lights the far wall every 10 m; the doors you face pass a bare wall 10 cm away. The same lamps, and the wall's ribs, on that side: two instanced boxes
  _lamps() {
    const R = this.on, T = this.ctx.transit, cfg = T.cfg[DEMO.track], M = this.ctx.materials;
    const z0 = R.mouth = cfg.platformRange[0], end = cfg.visRange[0], root = this.ctx.engine.levelRoot('B2'), x = cfg.edge - cfg.inward * 0.02;
    const make = (mat, step, off, sx, sy, sz, y) => {
      const n = Math.floor((z0 - off - end - 2) / step), im = new THREE.InstancedMesh(new THREE.BoxGeometry(sx, sy, sz), M.get(mat), n), m = new THREE.Matrix4();
      for (let i = 0; i < n; i++) im.setMatrixAt(i, m.makeTranslation(x, cfg.y + y, z0 - off - i * step));
      im.frustumCulled = false; im.name = 'ride:' + mat; root.add(im); return im;
    };
    const G = T.renderer && T.renderer.glow && T.renderer.glow.B2;
    if (T.renderer.pane && G) { R.lamps = tunnelStreaks(root, { x, y: cfg.y, z0, end, inward: cfg.inward, cable: M.get('transit_cable'), glow: G.im.material }); return; }
    R.lamps = [make('transit_lamp', 10, 6, 0.05, 0.1, 0.9, 1.66), make('transit_cable', 5, 3.5, 0.06, 3.2, 0.22, 1.1)];
  }
  _sound() {
    const R = this.on, A = this.ctx.audio, mx = A && A.enabled !== false && A.mixer; if (!mx || !A.bank) return;
    try {
      A.bank.want(['tw:roll', 'bed:tunnel', 'tw:clack:0', 'tw:clack:1', 'tw:clack:2', 'tw:clack:3'], 6);
      R.snd = { roll: mx.emitter({ bus: 'sfx', send: 0.1, lp: 900 }), wind: mx.emitter({ bus: 'sfx', send: 0.15, lp: 1400 }) };
    } catch (e) { R.snd = null; }
  }
  _soundTick(at, v) {
    const R = this.on, S = R.snd, bank = this.ctx.audio && this.ctx.audio.bank; if (!S) return;
    R.sndT = (R.sndT || 0) - 1; if (R.sndT > 0) return; R.sndT = 6;
    if (!S.roll.src) { const b = bank.peek('tw:roll'); if (b) S.roll.setLoop(b, { rate: 0.85 }); }
    if (!S.wind.src) { const b = bank.peek('bed:tunnel'); if (b) S.wind.setLoop(b); }
    // the platform's own mix lets the train go at the tunnel mouth (zones.js platformGain): the cabin takes over from there
    const inT = Math.max(0, Math.min(1, (R.mouth + 12 - at.along - R.dz) / 24)), duck = this.demo.ended ? 0.45 : 1, m = Math.min(1, v);
    S.roll.fade((0.12 + 0.4 * inT) * m * duck, 0.4); S.roll.setRate(0.75 + 0.4 * m, 0.4); S.wind.fade(0.5 * inT * m * duck, 0.5);
  }
  _clack(v) {
    const S = this.on.snd, bank = this.ctx.audio && this.ctx.audio.bank; if (!S) return;
    const k = this.on.clack = (this.on.clack + 1) % 4, b = bank.peek('tw:clack:' + k);
    if (b) { S.roll.oneShot(b, { gain: 0.5 }); S.roll.oneShot(b, { gain: 0.4, when: S.roll.ac.currentTime + Math.min(0.5, 2.1 / Math.max(4, v * 20)) }); }
  }
}
