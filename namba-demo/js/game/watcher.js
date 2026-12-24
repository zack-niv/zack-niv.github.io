// =============================================================================
// The watcher: a tall man in a blue suit with a briefcase who stands alone, almost still, and never takes his eyes off you. An original character of
// ours, one person of the crowd's own pool (same models, same materials). At most once at each of three moments of a run:
//   lunch    6F corridor, as you step back out of Tempura Daikichi      (lunch.js cleanup, still under black)
//   coffee   the Parks canyon, behind you while you order at STRATA     (an order there starts: game._orderT)
//   train    on the Midosuji platform, framed by the train door you stand at, as the doors close and the train leaves (ride.js board)
// Never reachable: gone once you have seen him and look away, faded out if you come close, gone unseen after a while.
// Emits 'story:watcher' { n, at }: n = how many sightings this run has had so far. The end card reads `count` (demo.summary).
// ?nowatcher switches it off. Nothing in here may ever stop a run: every way in is guarded, and the first error switches him off for good.
// =============================================================================
import * as THREE from 'three';
import { DEMO } from './script.js?v=a764b33';
import { params } from '../core/params.js?v=a764b33';
import { LEVELS } from '../world/layout.js?v=a764b33';
import { BIT, makeLook } from '../npc/looks.js?v=a764b33';

const MODE_STAND = 3, STAND = 1;
const SEEN_S = 0.6, SEEN_M = 40, SEEN_W = 0.7;      // seen: this long without a break, this near, in the middle of the picture
const AWAY_S = 0.4, NEAR_M = 9, WAIT_S = 25;        // gone: this long out of the picture once seen; nearer than this; unseen for this long after his moment
const ALONE = 4;                                    // nobody else stands or walks this close to him
const TURN_ON = 0.45, TURN_OFF = 0.1, TURN_V = 0.7;  // his shoulders follow (rad, rad/s) once his head is turned further than TURN_ON from his chest, until TURN_OFF
const yawOf = (dx, dz) => Math.atan2(-dx, -dz);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// where he may stand: [level, x, z], in order of preference
export const SPOTS = {
  coffee: [['2F', 35.5, 252], ['2F', 35.5, 250]],
  lunch: [['6F', 0.5, 299.2], ['6F', 1, 297], ['6F', 3, 321]],
};
// the train: this far from the door you stand at (away from the car; the way the train leaves): he slides past both door windows
const BY_DOOR = { out: 9.2, ahead: 3.1 };
// tall, slim, always the same. A slate blue suit (the crowd's are near-black, charcoal and navy: npc/looks.js SUIT);
// suit6F: the same suit under the dining floor's warm lamps, which take the blue out of the other one
export const LOOK = { h: 1.085, build: 0.95, suit: 0x46648c, suit6F: 0x4a74b4, shoes: 0x0e0e10, hair: 0x4a4744, skin: 0xe0bb9c, shirt: 0xf6f5f1, bag: 0x141414, tie: 0x0e1220 };

const DOORWAY = [44, 247.8, 255.2];      // STRATA's open front (x, z from, z to): from inside he shows only through it (its walls are not solid cells)

export class Watcher {
  constructor(ctx, game, demo) {
    this.ctx = ctx; this.game = game; this.demo = demo;
    this.off = params.has('nowatcher');
    this.count = 0;                    // sightings seen in this run (a new run is a new page)
    this.s = null;                     // the sighting that is on: { at, a, serial, spot, face, seenT, awayT, seen, hold, left }
    this.done = {};                    // the moments that were used up
    this._ord = undefined;             // the last coffee order looked at (game._orderT)
    this._v = new THREE.Vector3(); this._in = false; this._mid = false; this._dt = 0;
    this._push = (o) => this._makeRoom(o); this._cross = (o) => this._between(o); this._hid = false; this._wipe = false;
    if (!this.off) ctx.events.on('demo:order', (e) => { const s = this.s; if (s && s.at === 'coffee' && s.left === Infinity && e && e.slotId === DEMO.coffeeSlot) s.left = WAIT_S; });
  }

  // ---- the ways in (all guarded) ---------------------------------------------------------------------------------
  update(dt) {
    if (this.off || (!this.s && this.game._orderT === this._ord)) return;
    try { this._update(dt); } catch (e) { this._fail(e); }
  }
  lunch() { this._start('lunch', 0.9, WAIT_S); }           // (the first 0.9 s are the fade back in)
  train() { this._start('train', 0, Infinity); }
  dispose() { try { this._end(); } catch (e) { /* the crowd is gone */ } this.off = true; }
  _fail(e) {
    console.warn('[watcher]', e);
    this.off = true;
    try { this._end(); } catch (x) { this.s = null; }
  }

  // ---- a sighting ------------------------------------------------------------------------------------------------
  _sim() { const c = this.ctx.crowd; return c && c.sim && c.behave && c.behave.director ? c.sim : null; }
  // the crowd reuses its agents: he is ours only while the serial he was made with still holds
  _him() { const s = this.s, a = s && s.a; return a && a.alive && a.serial === s.serial ? a : null; }
  _start(at, hold, left) {
    if (this.off || this.done[at] || this.demo.ended || this.demo.story.classic) return;      // (not in free roam after the card)
    try {
      this._end();
      if (!this._sim()) return;
      this.done[at] = true;
      const spot = at === 'train' ? this._byDoor() : this._pick(at); if (!spot) return;
      this.s = { at, a: null, serial: 0, spot, from: this.ctx.player.body.level, seenT: 0, awayT: 0, seen: false, hold, left };
      // at the counter he waits until his spot is out of the picture; aboard until the cut to the first car has settled which door is yours
      if (at === 'lunch' || (at === 'train' && this.demo.ride.on.car === 0)) this._place();
    } catch (e) { this._fail(e); }
  }
  _pick(at) {
    const W = this.ctx.world, p = this.ctx.player, b = p.body, fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    for (const q of SPOTS[at]) {
      if (!W.isWalkable(q[0], q[1], q[2])) continue;
      if (at === 'lunch') {       // the way you face as you step out
        const dx = q[1] - b.x, dz = q[2] - b.z, d = Math.hypot(dx, dz);
        if ((dx * fx + dz * fz) / d < 0.8 || !W.visible(q[0], b.x, b.z, q[1], q[2])) continue;
      }
      return q;
    }
    return null;
  }
  _byDoor() {
    const R = this.demo.ride.on, T = this.ctx.transit, at = T.carAt(DEMO.track, R.svc, R.car), W = this.ctx.world, x = T.cfg[DEMO.track].edge + R.n * BY_DOOR.out, z = at.along + R.dz;
    for (const k of [1, 0.6, -0.4]) { const z1 = z + R.f * BY_DOOR.ahead * k; if (W.isWalkable('B2', x, z1)) return ['B2', x, z1, at.cross, z]; }
    return null;
  }
  _place() {
    const s = this.s, sim = this._sim(), q = s.spot, b = this.ctx.player.body;
    const a = this.ctx.crowd.behave.director.makeAgent('commuter', { look: { female: false } });
    s.a = a; s.serial = a.serial;
    this._dress(a);
    sim.setPos(a, q[0], q[1], q[2]);
    // the pattern of ride.js: a tiny seatH keeps the crowd from steering him
    a.legs = null; a.mode = MODE_STAND; a.spot = null; a.seatH = 1e-4; a.seatK = 1; a.pose = STAND; a.vx = a.vz = 0; a.spd = 0;
    a.faceYaw = a.yaw = q.length > 3 ? yawOf(q[3] - q[1], q[4] - q[2]) : yawOf(b.x - q[1], b.z - q[2]); a.faceSet = true; s.turn = false; s.w = 0;
    a.fade = 1; a.fadeDir = 0;
    a.still = a.serial;                // npc/render.js: slow idle, never the fidget, a head that follows without lag, and always the near model (the far one cannot turn its head)
    s.clear = true; sim.near(q[0], q[1], q[2], ALONE, this._push); s.clear = false;
    if (s.at !== 'coffee' && b.level === q[0]) this._line(q.length > 3 ? q[3] : b.x, q.length > 3 ? q[4] : b.z, true);      // (under black)
  }
  // is somebody standing between (x, z) and him? With wipe: they are gone
  _line(x, z, wipe) {
    const a = this.s.a; this._lx = x; this._lz = z; this._hid = false; this._wipe = wipe;
    this._sim().near(a.level, (x + a.x) / 2, (z + a.z) / 2, Math.hypot(a.x - x, a.z - z) / 2 + 0.5, this._cross);
    return this._hid;
  }
  _between(o) {
    const a = this.s.a; if (o === a || !o.alive || o.ramp >= 0 || o.fade < 0.3 || o._ride) return;
    const dx = a.x - this._lx, dz = a.z - this._lz, L = Math.hypot(dx, dz), px = o.x - this._lx, pz = o.z - this._lz, t = (px * dx + pz * dz) / L, w = Math.abs(px * dz - pz * dx) / L;
    if (t < (this._wipe ? 2.5 : 0.3) || t > L - 0.3) return;
    if (this._wipe) { if (w < 1.2) this._vanish(o); } else if (w < 0.3) this._hid = true;
  }
  // always the same man (the way demo.js dresses Aya)
  _dress(a) {
    let k = 7; const r = () => ((k = (k * 16807) % 2147483647) / 2147483647);
    const L = makeLook('commuter', r, { female: false });
    L.flags = (1 << BIT.JACKET) | (1 << BIT.TIE) | (1 << BIT.BRIEFCASE);      // short hair = 0 in the hair bits; no mask, glasses, coat, cap, phone or bag
    L.h = LOOK.h; L.build = LOOK.build; L.stride = 1;
    const suit = this.s.at === 'lunch' ? LOOK.suit6F : LOOK.suit;
    L.colA = [suit, suit, LOOK.shoes, LOOK.hair]; L.colB = [LOOK.skin, LOOK.shirt, LOOK.bag, LOOK.tie];
    a.look = L; a.flags = L.flags; a.dyn = 0; a.phoneUser = 0; a.phoneWalk = false;
  }
  _end() {
    const a = this._him(); this.s = null;
    if (a) this._vanish(a);
  }
  // gone from this very frame. Not sim.kill(): killed and handed out again before the next draw, an agent leaves its near model standing there
  _vanish(a) { a.fade = 0; a.fadeDir = -1; }

  // an order at STRATA has just started: you face the counter, the canyon is behind you
  _ordered() {
    this._ord = this.game._orderT;
    const b = this.ctx.player.body, c = (this.ctx.counters || []).find(x => x && x.slotId === DEMO.coffeeSlot), o = c && c.order;
    if (o && b.level === c.level && Math.hypot(o.x - b.x, o.z - b.z) < 4) this._start('coffee', 0, Infinity);
  }

  _update(dt) {
    if (this.game._orderT !== this._ord) this._ordered();
    const s = this.s; if (!s) return;
    this._dt = dt;
    const R = this.demo.ride.on, b = this.ctx.player.body, q = s.spot;
    s.left -= dt; s.hold -= dt;
    const over = s.at === 'train' ? !R || this.demo.ended : (s.left <= 0 && !s.seen) || b.level !== s.from;      // (another floor: gone)
    if (over) { this._end(); return; }
    if (s.at === 'train' && !s.set && R.phase === 'wait') {      // the door is settled (after a cut: still black)
      s.set = true;
      const n = this._byDoor(); if (!n) { this._end(); return; }
      if (!s.a || Math.hypot(n[1] - q[1], n[2] - q[2]) > 0.5) { const a = this._him(); if (a) this._vanish(a); s.spot = n; s.seenT = 0; this._place(); return; }
    }
    this._look(q);
    if (!s.a) { if (!this._in && s.at !== 'train') this._place(); return; }
    const a = this._him(); if (!a) { this.s = null; return; }      // faded out, or the crowd took him
    if (a.fadeDir < 0) return;
    const cam = this.ctx.engine.camera.position, dx = cam.x - a.x, dz = cam.z - a.z, d = Math.hypot(dx, dz);
    this._gaze(a, yawOf(dx, dz), Math.atan2(cam.y - a.y - 1.72, d) - 0.045, dt);      // (0.045: the idle pose holds the chin that much too high)
    this._sim().near(q[0], q[1], q[2], ALONE, this._push);
    if (s.at !== 'train' && d < NEAR_M) { if (this._in) a.fadeDir = -1; else this._end(); return; }
    if (!s.seen) {
      const see = this._mid && s.hold <= 0 && d < SEEN_M && !(R && R.phase === 'dip') && this._clear(b, a) && !this._line(b.x, b.z, false);
      s.seenT = see ? s.seenT + dt : 0;
      if (s.seenT >= SEEN_S) { s.seen = true; this.count++; this.ctx.events.emit('story:watcher', { n: this.count, at: s.at }); }
    } else {
      s.awayT = this._in ? 0 : s.awayT + dt;
      if (s.awayT >= AWAY_S) this._end();
    }
  }
  // his face is on you in every frame (npc/render.js takes it as it is, for him); past TURN_ON his body comes round too, so the head never reaches its stop
  _gaze(a, want, pitch, dt) {
    const s = this.s, rel = wrap(want - a.yaw), r = Math.abs(rel);
    if (r > TURN_ON) s.turn = true; else if (r < TURN_OFF) s.turn = false;
    const v = s.turn ? Math.sign(rel) * (TURN_V * Math.min(1, r / 0.5) + Math.max(0, r - 0.95) * 8) : 0;
    s.w += (v - s.w) * Math.min(1, dt * 5);
    a.faceYaw = a.yaw = wrap(a.yaw + s.w * dt);
    a.lookYaw = wrap(want - a.yaw); a.lookPitch = pitch; a.lookT = 1;
  }
  // nothing solid between you, and he shows through the opening you stand behind (the train door, STRATA's open front)
  _clear(b, a) {
    if (!this.ctx.world.visible(b.level, b.x, b.z, a.x, a.z)) return false;
    if (this.s.at === 'train') {
      const x = this.ctx.transit.cfg[DEMO.track].edge;
      return Math.abs((a.z - b.z) * (x - b.x) / (a.x - b.x)) < 0.62;
    }
    if (this.s.at !== 'coffee' || b.x <= DOORWAY[0]) return true;
    const z = b.z + (a.z - b.z) * (b.x - DOORWAY[0]) / (b.x - a.x);
    return z > DOORWAY[1] && z < DOORWAY[2];
  }
  // is a man standing at q in the picture (_in), and in the middle of it (_mid)?
  _look(q) {
    const cam = this.ctx.engine.camera, v = this._v.set(q[1], LEVELS[q[0]].y, q[2]).applyMatrix4(cam.matrixWorldInverse), P = cam.projectionMatrix.elements, z = -v.z;
    if (z < 0.3) { this._in = this._mid = false; return; }
    const x = Math.abs(v.x) * P[0] / z, m = 0.5 * P[0] / z, y0 = v.y * P[5] / z, y1 = (v.y + 1.75) * P[5] / z;
    this._in = x < 1 + m && y1 > -1 && y0 < 1;
    this._mid = x < SEEN_W && y1 > -0.9 && y1 < 1;
  }
  // he stands alone: whoever is there when he appears is gone, whoever comes by afterwards is led round him
  _makeRoom(o) {
    const s = this.s, a = s.a; if (o === a || !o.alive || o.ramp >= 0 || o.fadeDir < 0) return;
    const dx = o.x - a.x, dz = o.z - a.z, d = Math.hypot(dx, dz) || 0.01;
    if (s.clear) { this._vanish(o); return; }
    if (o.seatH || o.spd < 0.1 || d < 1.6) { if (d < 3) o.fadeDir = -1; return; }
    const side = o.vx * dz - o.vz * dx > 0 ? 1 : -1, k = (ALONE - d) * 2 * this._dt, nx = o.x + (dx / d + side * dz / d) * k, nz = o.z + (dz / d - side * dx / d) * k;
    if (this.ctx.world.isWalkable(o.level, nx, nz)) { o.x = nx; o.z = nz; }
  }
}
