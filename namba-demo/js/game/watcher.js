// =============================================================================
// The watcher: a tall man in a blue suit with a briefcase who stands alone, almost still, and never takes his eyes off you. An original character of
// ours, one person of the crowd's own pool (same models, same materials). The rule: he is seen and cannot be reached, and he never fades while you look.
//   start    in the door of the rapi:t you have just left, during the held opening look (glance / _glance, demo.js begin): he stands at the far side of the car, out of reach behind
//            the platform edge, and is gone once the look has turned away. Not possible (no train, its doors shut, a resumed game) or ?watcherstart=off: the run opens as it did before
//   lunch    seen from your stool: in the open door of Tempura Daikichi for the whole seated shot (seat / unseat, lunch.js). Not possible, or you skip
//            before you have seen him, or ?watcherlunch=off: no lunch sighting
//   train    on the Midosuji platform, close, opposite the train door you stand at, as the doors close and the train leaves (ride.js board)
// ?watcherfree=on brings back the sightings where you are free to walk up to him (he fades inside NEAR_M): the place is worked out from where you are and face (_find)
//   start    (instead of the one in the train) on the Nankai platform, once the title and the look / walk lessons have left the screen, ahead of you beside your way to the gates (demo.js begin)
//   lunch    without the seated one: 6F corridor, ahead of you as you step back out (lunch.js cleanup, still under black)
//   coffee   behind you while you order at a cafe counter in leg 2, on the way you will walk next (an order starts: game._orderT)
// SPOTS: places with something real between you and him; he comes and goes only while you cannot see him. They are tried only on request
// (?watcherspots=gate | bridge | all: on a phone he is too small there to be noticed)
// Once you have seen him (for HOLD_S at least) he is gone when you look away; never seen, he leaves after a while.
// Emits 'story:watcher' { n, at }: n = how many sightings this run has had so far. The end card reads `count` and `total` (demo.summary): total = the sightings this run could have had.
// ?nowatcher switches it off. Nothing in here may ever stop a run: every way in is guarded, and the first error switches him off for good.
// =============================================================================
import * as THREE from 'three';
import { DEMO } from './script.js?v=1cbbb27';
import { params } from '../core/params.js?v=1cbbb27';
import { LEVELS } from '../world/layout.js?v=1cbbb27';
import { CELL } from '../world/world.js?v=1cbbb27';
import { businessBySlot } from '../world/directory.js?v=1cbbb27';
import { BIT, makeLook } from '../npc/looks.js?v=1cbbb27';
import { MOVES, smooth01 } from '../npc/render.js?v=1cbbb27';

const MODE_STAND = 3, STAND = 1;
export const FREE = params.get('watcherfree') === 'on';      // the sightings you can walk up to (start, coffee, the corridor after lunch): off
export const HUSH = 0.5;                            // the crowd's sound while he is in the picture (1 = as always, 0.5 = half; the train sighting never touches it)
const SEEN_S = 0.6, SEEN_M = 40, SEEN_W = 0.7;      // seen: this long without a break, this near, in the middle of the picture
const HOLD_S = 3, AWAY_S = 0.6, NEAR_M = 3.5;       // once seen he stays this long at least; then gone: this long out of the picture. Nearer than NEAR_M: he fades
const WAIT_S = 60, WAIT_M = 30;                     // never seen: he waits this long, while you are this near
const TITLE_S = 6.9, AHEAD_M = 7, LATE_M = 30;                      // the start: the chapter title is over; how near you are when he should be in plain view
const ALONE = 4;                                    // nobody else stands or walks this close to him
// v40: what he does while he stands there, in this order, over and over: the first move FIRST_S after he is in the picture, the next ones EVERY_S (+ up to 3 s) after the last
const HABITS = { start: ['tie', 'watch'], lunch: ['watch', 'tie'], coffee: ['tie', 'watch'], train: ['watch', 'tie'] }, FIRST_S = 0.9, EVERY_S = 4;
// he stands a little turned to his left, his head still on you: the briefcase in his right hand shows its broad side (head on it is a 7 cm sliver, lost on a phone)
const SIDE = 0.55;                             // rad
const CHIN = 0.17, WRIST = [0.12, -0.42];      // the glare: his chin this much lower than facing you, his eyes up from under the brows (rad); his wristwatch: yaw, pitch
// at: level, x, z. when(b, slot): you are on the stretch it is meant for (b: your body, slot: the counter). edge: [z, y] of the floor edge between you and
// him: he shows while the sight line passes above it. round(b): you are walking round to him: he goes the moment you look elsewhere.
// stay(b): you are still about to ride down: a glance elsewhere does not send him away
const WS = params.get('watcherspots');
const SPOTS = {
  ...(WS !== 'gate' && WS !== 'all' ? {} : { start: [
    { at: ['3F', 9.3, -64.8], edge: [-67, 12], when: (b) => b.ramp < 0 && b.z < -78 && b.x > -14 && b.x < 16, round: (b) => b.ramp < 0 && b.z > -76.5, stay: (b) => b.ramp < 0 && b.level === '3F' },
    { at: ['3F', -46, -63.6], edge: [-67, 12], when: (b) => b.ramp < 0 && b.z < -78 && b.x < -30, round: (b) => b.ramp < 0 && b.z > -76.5, stay: (b) => b.ramp < 0 && b.level === '3F' },
  ] }),
  // ?watcherspots=bridge: after the canyon stand he is up on the 3F bridge, at the rail. Nobody can reach him there, but on a phone he is too small to notice
  coffee: WS === 'bridge' || WS === 'all' ? [{ at: ['3F', 32, 241.7], edge: [242, 12.1], when: (b, slot) => slot === 'parks_cyn01' }] : [],
};
export const SEAT = { at: ['6F', -5.7, 308.7], on: params.get('watcherlunch') !== 'off' };      // the lunch shot: outside the open door of Daikichi
// the start: the train, where you stand (metres out from the platform edge and past the door's middle), where he stands (metres in from the edge, past the door's middle), and how far round the door is cleared
const GLANCE = { on: params.get('watcherstart') !== 'off', track: 'nk_track_4', me: [2.3, 0.5], him: [2.3, -0.2], clear: 6.5, far: 12, door: 0.45 };
const SEAT_R = 16;                                  // in the lunch shot: nobody this near him fades in or out in the picture
const ROOM = 1.5;                                   // in SPOTS: people keep this clear of him
const CAFES = ['cafe', 'kissaten', 'coffeestand', 'bakery'];
const TURN_ON = 0.45, TURN_OFF = 0.1, TURN_V = 0.7;  // his shoulders follow (rad, rad/s) once his head is turned further than TURN_ON from his chest, until TURN_OFF
const yawOf = (dx, dz) => Math.atan2(-dx, -dz);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// does the line a-b cross the wall segment s?
const crosses = (ax, az, bx, bz, s) => {
  const dx = bx - ax, dz = bz - az, ex = s[2] - s[0], ez = s[3] - s[1], k = dx * ez - dz * ex; if (Math.abs(k) < 1e-9) return false;
  const t = ((s[0] - ax) * ez - (s[1] - az) * ex) / k, u = ((s[0] - ax) * dz - (s[1] - az) * dx) / k;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
};

// where he may stand: rings round the way you look or will walk: [half angle (deg), nearest, farthest (m)], the first ring with a good place wins
const RINGS = [[14, 6, 7], [25, 5.5, 8], [50, 5, 10], [100, 4.5, 12], [180, 4.5, 14]], BEST_M = 6.5, OFF_PATH = 1.6;
// the train: metres out from the platform edge and ahead of the door you stand at (the way the train leaves), in order of preference
const BY_DOOR = [[2.9, 1.1], [2.9, 0.8], [2.9, 1.4], [3.3, 1.1], [3.3, 0.6], [2.6, 0.8], [2.9, 0.3], [3.4, 1.5], [2.9, 0], [3.4, 0], [2.9, -0.6], [3.4, -1.2]];
// tall, slim, always the same. A slate blue suit (the crowd's are near-black, charcoal and navy: npc/looks.js SUIT);
// suit6F: the same suit under the dining floor's warm lamps, which take the blue out of the other one
export const LOOK = { h: 1.085, build: 0.95, suit: 0x46648c, suit6F: 0x4a74b4, shoes: 0x0e0e10, hair: 0x4a4744, skin: 0xe0bb9c, shirt: 0xf6f5f1, bag: 0x141414, tie: 0x0e1220 };

export class Watcher {
  constructor(ctx, game, demo) {
    this.ctx = ctx; this.game = game; this.demo = demo;
    this.off = params.has('nowatcher');
    this.count = 0;                    // sightings seen in this run (a new run is a new page)
    this.total = FREE ? 4 : 2;         // ...of this many (train() has the last word)
    this.had = {};                     // the moments at which he was really there to be seen
    this.s = null;                     // the sighting that is on: { at, a, serial, spot, from, seenT, awayT, seen, on, hold, left, hush }
    this.done = {};                    // the moments that were used up
    this._g = null;                    // the start: { svc, dz, z, edge, doors }: the train he is aboard, his place along it, the door he shows through, the other doors
    this._ord = undefined;             // the last coffee order looked at (game._orderT)
    this._v = new THREE.Vector3(); this._in = false; this._mid = false; this._dt = 0;
    this._held = []; this._keep = (o) => this._solid(o);      // the lunch shot: people whose fade waits for the black
    this._push = (o) => this._makeRoom(o); this._cross = (o) => this._between(o); this._hid = false; this._wipe = false;
    this._hush = 1;                    // the crowd's sound now (1 = untouched)
  }

  // ---- the ways in (all guarded) ---------------------------------------------------------------------------------
  update(dt) {
    if (this.off || (!this.s && this._hush === 1 && this.game._orderT === this._ord)) return;
    try { this._update(dt); } catch (e) { if (this.s && this.s.seat) { console.warn('[watcher]', e); this.unseat(); } else this._fail(e); }      // (the lunch shot: the train is still to come)
  }
  // the lunch shot, under black: he stands in the door, facing the camera's stool (x, z). open(): the picture is clear. False: not possible now
  canSeat() { return SEAT.on && !this.off && !this.done.lunch && !this.demo.ended && !this.demo.story.classic && !!this._sim(); }
  seat(x, z, open) {
    try {
      const q = SEAT.at; if (!this.canSeat() || !this.ctx.world.isWalkable(...q) || !this._stands(q[0], q[1], q[2], this._walls(q[0], q[1], q[2], 3), 0.3) || !this._sees(x, z)) return false;
      this._end();
      this.s = { at: 'lunch', a: null, serial: 0, spot: [...q, x, z], seat: open, from: q[0], seenT: 0, awayT: 0, seen: false, on: 0, hold: 0, left: WAIT_S, hush: false };
      this._place(); this.had.lunch = true;
      this._sim().near(q[0], q[1], q[2], SEAT_R, (o) => { if (o === this.s.a || !o.alive) return; if (o.fadeDir < 0) this._vanish(o); else if (o.fadeDir > 0) o.fade = 1; });
      return true;
    } catch (e) { console.warn('[watcher]', e); this.unseat(); return false; }
  }
  // the shot is over (under black again): gone at once, and whoever waited fades now
  unseat() {
    try {
      const s = this.s; if (s && s.seat) { const a = this._him(); this.s = null; if (a) this._vanish(a); }
      for (const [o, serial, dir] of this._held.splice(0)) if (o.alive && o.serial === serial) o.fadeDir = dir;
    } catch (e) { console.warn('[watcher]', e); }
  }
  // nothing solid between the stool and his place
  _sees(x, z) { const q = SEAT.at; return !this._walls(q[0], (x + q[1]) / 2, (z + q[2]) / 2, 6).some(s => crosses(x, z, q[1], q[2], s)); }
  // in the lunch shot nobody is half there: who would fade out stays, who would fade in comes later
  _solid(o) {
    if (o === this.s.a || !o.alive || (o.fadeDir === 0 && o.fade >= 1) || (o.fadeDir > 0 && o.fade >= 1)) return;
    const h = this._held.find(h => h[0] === o && h[1] === o.serial), dir = h ? h[2] : o.fadeDir; if (!dir) return;      // (hidden until placed: not ours)
    if (!h) this._held.push([o, o.serial, dir]);
    o.fadeDir = 0; o.fade = dir < 0 ? 1 : 0;
  }
  start() { if (FREE || SPOTS.start) this._start('start', 0, Infinity); else if (this._g) this._glance(); }      // (the first: he comes later, _begin)
  // the opening look, before the first picture of the run: where you stand so that you have just stepped off at his door ({ level, x, z }), or null: not possible now
  glance() {
    this._g = null;
    if (!GLANCE.on || FREE || SPOTS.start || this.off || this.demo.ended || this.demo.story.classic) return null;
    try {
      const T = this.ctx.transit, c = T && T.cfg[GLANCE.track], t = c && T.trackState(GLANCE.track), b = this.ctx.player.body, n = c && c.inward;
      if (!this._sim() || !t || c.axis !== 'z' || t.state !== 'doors' || t.open < 1 || (t.svc.doorsCloseAt - T.now()) * T.RS < 12 || b.level !== c.level) return null;
      const all = T._doorList(c, t.svc), d = all.filter(d => d.z >= b.z && d.z < b.z + GLANCE.far).sort((p, q) => p.z - q.z)[0], at = T.carAt(GLANCE.track, t.svc, 0); if (!d || !at) return null;
      const x = c.edge + n * GLANCE.me[0], z = d.z + GLANCE.me[1]; if (!this._stands(c.level, x, z, this._walls(c.level, x, z, 3), 0.45)) return null;
      this._g = { svc: t.svc, z: d.z, dz: d.z + GLANCE.him[1] - at.along, edge: c.edge, end: c.visRange[1] - 10, spot: [c.level, c.edge - n * GLANCE.him[0], d.z + GLANCE.him[1], x, z], doors: all.filter(q => q !== d) };
      return { level: c.level, x, z };
    } catch (e) { console.warn('[watcher]', e); this._g = null; return null; }
  }
  // the doors the passengers of that train step out of: not his (undefined: all of them)
  doors() { return this._g && this._g.doors.length ? this._g.doors : undefined; }
  _glance() {
    try {
      const g = this._g, q = g.spot, sim = this._sim(); if (!sim) return;
      this.s = { at: 'start', a: null, serial: 0, spot: q, train: g, from: q[0], seenT: 0, awayT: 0, seen: false, on: 0, hold: 0, left: Infinity, hush: false, cut: true, shown: false };
      this._place(); this.s.cut = false; this.had.start = true; this.total++;
      sim.near(q[0], g.edge, g.z, GLANCE.clear, (o) => { if (o !== this.s.a && o.alive && o.ramp < 0) this._vanish(o); });      // (a cut: nobody has been seen there yet)
      // whoever was about to step out of his door takes the next one
      const P = this.ctx.crowd.behave.director.P, K = P && P.trackById[GLANCE.track], to = g.doors.slice().sort((a, b) => Math.abs(a.z - g.z) - Math.abs(b.z - g.z))[0];
      if (K && K.doors && to) for (const d of K.doors) if (Math.abs(d.z - g.z) < 1) { d.x = to.x; d.z = to.z; }
    } catch (e) { this._fail(e); }
  }
  // aboard: he stays while he is in the picture, however long you look (then the train takes him along); out of it he is gone
  _aboardStart(dt) {
    const s = this.s, g = s.train, a = this._him(); if (!a) { this.s = null; return; }
    const at = this.ctx.transit.carAt(GLANCE.track, g.svc, 0), b = this.ctx.player.body, shown = this._shown();
    if (shown) s.shown = true;
    const z = at ? at.along + g.dz : 0;
    if (!at || z > g.end || this.demo.ended || (!shown && (s.shown || !this.game.intro))) { this._vanish(a); this.s = null; return; }      // (not shown yet: the camera is still on its way from the title; end: the train itself is no longer drawn)
    if (Math.abs(z - a.z) > 1e-3) a.z = s.spot[2] = z;
    const cam = this.ctx.engine.camera.position, dx = cam.x - a.x, dz = cam.z - a.z, d = Math.hypot(dx, dz);
    this._habit(a, dt);
    this._gaze(a, yawOf(dx, dz), Math.atan2(cam.y - a.y - 1.72, d) - 0.045, dt);
    if (s.seen) return;
    const see = shown && this._mid && d < SEEN_M && at.open > 0.9 && Math.abs(b.z + (a.z - b.z) * (g.edge - b.x) / (a.x - b.x) - (z - GLANCE.him[1])) < GLANCE.door && !this._line(b.x, b.z, false);
    s.seenT = see ? s.seenT + dt : 0; if (see) s.hush = true;
    if (s.seenT >= SEEN_S) { s.seen = this.done.start = true; this.count++; this.ctx.events.emit('story:watcher', { n: this.count, at: 'start' }); }
  }
  lunch() { if (FREE) this._start('lunch', 0.9, WAIT_S); }      // (the first 0.9 s are the fade back in)
  train() {
    if (!this.off) { const D = FREE ? this.done : this.had; this.total = 1 + !!FREE + !!D.start + !!D.lunch + (FREE ? 0 : !!D.coffee); }      // (a resumed run begins after some of them)
    this._start('train', 0, Infinity);
  }
  dispose() { try { this._end(); } catch (e) { /* the crowd is gone */ } this._quiet(1); this.off = true; }
  _fail(e) {
    console.warn('[watcher]', e);
    this.off = true;
    try { this._end(); } catch (x) { this.s = null; }
    this._quiet(1);
  }

  // ---- a sighting ------------------------------------------------------------------------------------------------
  _sim() { const c = this.ctx.crowd; return c && c.sim && c.behave && c.behave.director ? c.sim : null; }
  // the crowd reuses its agents: he is ours only while the serial he was made with still holds
  _him() { const s = this.s, a = s && s.a; return a && a.alive && a.serial === s.serial ? a : null; }
  _start(at, hold, left, slot) {
    if (this.off || this.done[at] || this.demo.ended || this.demo.story.classic) return;      // (not in free roam after the card)
    try {
      this._end();
      if (!this._sim()) return;
      if (at !== 'coffee') this.done[at] = true;      // (a coffee stop he was not seen at does not count: the next order tries again)
      if (at === 'start') { const sp = this.ctx.player.space; this.s = { at, a: null, spot: null, from: this.ctx.player.body.level, plat: sp && sp.id, age: 0, free: 0, seenT: 0, awayT: 0, seen: false, on: 0, hold, left, hush: false }; return; }
      const fix = this._pick(at, slot);
      if (fix) { this._fixed(fix, hold, left); return; }
      if (at === 'coffee' && !FREE) return;
      const spot = at === 'train' ? this._byDoor() : this._find(at === 'coffee' ? this._way() : this.ctx.player.yaw);
      if (!spot && at !== 'train') return;
      this.s = { at, a: null, serial: 0, spot, from: this.ctx.player.body.level, seenT: 0, awayT: 0, seen: false, on: 0, hold, left, hush: false };
      if (!spot) return;
      this._look(spot);
      if (at === 'lunch' || !this._in) this._place();      // (else as soon as the place is out of the picture)
    } catch (e) { this._fail(e); }
  }
  // the first of the authored places that is meant for where you are, and free
  _pick(at, slot) {
    const b = this.ctx.player.body, sim = this._sim();
    return (SPOTS[at] || []).find(p => p.when(b, slot) && this.ctx.world.isWalkable(...p.at) && !sim.agentsNear(p.at[0], p.at[1], p.at[2], 0.6).length) || null;
  }
  _fixed(fix, hold, left) {
    const at = this.s ? this.s.at : 'coffee', b = this.ctx.player.body;
    this.s = { at, a: null, serial: 0, spot: fix.at, fix, from: b.level, seenT: 0, awayT: 0, seen: false, on: 0, hold, left, hush: false };
    this.had[at] = true;
    if (!this._shown()) this._place();
  }
  // can you see him where he stands? In the picture, and for SPOTS above the edge of the floor between you
  _shown() { const s = this.s; this._look(s.spot); return this._in && (!s.fix || this._over(s.fix)); }
  _over(f) {
    const c = this.ctx.engine.camera.position, q = f.at, t = (f.edge[0] - c.z) / (q[2] - c.z), top = LEVELS[q[0]].y + 1.9;
    if ((c.z - f.edge[0]) * (q[2] - f.edge[0]) >= 0) return c.y > f.edge[1];      // (past that edge: on his floor, or under it)
    return c.y + (top - c.y) * t > f.edge[1];
  }
  // the walking line from here to a field's goal, `m` metres of it: [[x, z], ...]
  _path(f, m) {
    const b = this.ctx.player.body, N = this.ctx.nav, out = []; if (!f || !N) return out;
    for (let v = N.nodeAt(b), i = 0; v >= 0 && i < 200; v = N.next(f, v), i++) { out.push([N.x[v], N.z[v]]); if (Math.hypot(N.x[v] - b.x, N.z[v] - b.z) > m) break; }
    return out;
  }
  // the way you will walk from here (to the Midosuji gates), as a yaw; else straight behind you
  _way() {
    const p = this.ctx.player, b = p.body, L = this._path(this.demo.story._fieldFor('gates'), BEST_M), q = L[L.length - 1];
    return q && Math.hypot(q[0] - b.x, q[1] - b.z) > BEST_M ? yawOf(q[0] - b.x, q[1] - b.z) : p.yaw + Math.PI;
  }
  // the solid lines (walls, shop fronts, columns, furniture) within r of you
  _walls(level, x, z, r) {
    return (this.ctx.world.segs[level] || []).filter(s => Math.min(s[0], s[2]) < x + r && Math.max(s[0], s[2]) > x - r && Math.min(s[1], s[3]) < z + r && Math.max(s[1], s[3]) > z - r);
  }
  // open floor, no wall or furniture within `room` of it, no escalator mouth beside it
  _stands(level, x, z, W, room) {
    const g = this.ctx.world.grids[level]; if (!g || g.typeAt(x, z) !== CELL.WALK) return false;
    for (let i = 0; i < 8; i++) if (g.typeAt(x + Math.cos(i * 0.785) * 1.8, z + Math.sin(i * 0.785) * 1.8) === CELL.RAMP) return false;
    return !W.some(s => {
      const ex = s[2] - s[0], ez = s[3] - s[1], l2 = ex * ex + ez * ez, t = l2 > 0 ? Math.max(0, Math.min(1, ((x - s[0]) * ex + (z - s[1]) * ez) / l2)) : 0;
      return Math.hypot(x - s[0] - ex * t, z - s[1] - ez * t) < room;
    });
  }
  // a place round your way of looking: near, in the middle, in plain sight, better with a wall or a pillar behind him than an open floor
  _find(yaw) {
    const b = this.ctx.player.body, L = b.level, G = this.ctx.world, W = this._walls(L, b.x, b.z, 18);
    const hit = (ax, az, bx, bz) => W.some(s => crosses(ax, az, bx, bz, s));
    for (const sight of [true, false]) for (const [deg, near, far] of RINGS) {
      let best = null, bc = Infinity;
      for (let g = -deg; g <= deg; g += deg > 60 ? 10 : 4) for (let d = near; d <= far + 0.01; d += 0.5) {
        const u = yaw + g / 57.3, ux = -Math.sin(u), uz = -Math.cos(u), x = b.x + ux * d, z = b.z + uz * d;
        const c = Math.abs(d - BEST_M) + Math.abs(Math.abs(g) - 6) * 0.05; if (c >= bc) continue;
        if (!this._stands(L, x, z, W, sight ? 0.6 : 0.35)) continue;
        if (sight && (!G.visible(L, b.x, b.z, x, z) || hit(b.x, b.z, x, z))) continue;
        const k = c + (hit(x, z, x + ux * 3, z + uz * 3) ? 0 : 0.8);
        if (k < bc) { bc = k; best = [L, x, z]; }
      }
      if (best) return best;
    }
    return null;
  }
  // the start. Is the screen his? (the title has gone, the look and walk lessons are learnt and their cards have faded)
  _free() {
    const S = this.demo.story, T = S.tut, C = this.ctx.touch; if (this.game.intro || this.s.age < TITLE_S || !T) return false;
    const late = !(C && C.active) && S.walked > LATE_M;      // (mouse: a player who runs straight on never learns "look"; its one line at the bottom must not cost him the sighting)
    return T.off || ((T.isDone('look') || late) && T.isDone('move') && (T._coachEnd == null || T.t >= T._coachEnd));
  }
  _begin(dt) {
    const s = this.s;
    if (SPOTS.start) { const f = !this.game.intro && this._pick('start'); if (f) { this._look(f.at); if (!this._in) this._fixed(f, 0, WAIT_S); } return; }      // (he takes his place while it is out of the picture)
    s.age += dt; s.free = this._free() ? s.free + dt : 0; if (s.free < 0.5) return;
    if ((s.try = (s.try || 0) - dt) > 0) return; s.try = 0.25;
    const q = this._ahead(); if (!q) return;
    s.spot = q; s.left = WAIT_S; this._appear();      // (you look that way: he fades in)
  }
  // a place beside your way up the platform (never on it), in plain sight from here and near the middle of the picture as you walk
  _ahead() {
    const sim = this._sim(), b = this.ctx.player.body, L = b.level, W = this._walls(L, b.x, b.z, 24), P = this._path(this.demo._field, 26);
    const hit = (ax, az, bx, bz) => W.some(s => crosses(ax, az, bx, bz, s)); let best = null, bc = Infinity;
    for (let dz = -15; dz <= 15; dz += 0.5) for (let dx = -15; dx <= 15; dx += 0.5) {
      const d = Math.hypot(dx, dz); if (d < 8 || d > 11) continue;
      const x = b.x + dx, z = b.z + dz; if (!this._stands(L, x, z, W, 0.5) || P.some(q => Math.hypot(q[0] - x, q[1] - z) < OFF_PATH)) continue;
      const i = P.findIndex(q => Math.hypot(q[0] - x, q[1] - z) <= AHEAD_M), p = P[i], n = P[i + 3]; if (i < 0 || !n || hit(p[0], p[1], x, z) || hit(b.x, b.z, x, z)) continue;
      const off = Math.abs(wrap(yawOf(x - p[0], z - p[1]) - yawOf(n[0] - p[0], n[1] - p[1]))); if (off > 0.45) continue;
      const c = off * 4 + Math.abs(d - 9.5) * 0.3; if (c >= bc) continue;
      const k = c + sim.agentsNear(L, x, z, 3).length * 0.5; if (k < bc) { bc = k; best = [L, x, z]; }
    }
    return best;
  }
  _byDoor() {
    const R = this.demo.ride.on, T = this.ctx.transit, at = T.carAt(DEMO.track, R.svc, R.car), e = T.cfg[DEMO.track].edge, z = at.along + R.dz, W = this._walls('B2', e, z, 8);
    for (const room of [0.5, 0.3]) for (const [out, ahead] of BY_DOOR) {
      const x = e + R.n * out, z1 = z + R.f * ahead;
      if (this._stands('B2', x, z1, W, room) && !W.some(s => crosses(e + R.n, z, x, z1, s))) return ['B2', x, z1, at.cross, z];
    }
    return null;
  }
  _place() {
    const s = this.s, sim = this._sim(), q = s.spot, b = this.ctx.player.body;
    const a = this.ctx.crowd.behave.director.makeAgent('commuter', { look: { female: false } });
    s.a = a; s.serial = a.serial;
    this._dress(a); s.moves = 0; s.wait = FIRST_S;
    sim.setPos(a, q[0], q[1], q[2]);
    // the pattern of ride.js: a tiny seatH keeps the crowd from steering him
    a.legs = null; a.mode = MODE_STAND; a.spot = null; a.seatH = 1e-4; a.seatK = 1; a.pose = STAND; a.vx = a.vz = 0; a.spd = 0;
    a.faceYaw = a.yaw = wrap((q.length > 3 ? yawOf(q[3] - q[1], q[4] - q[2]) : yawOf(b.x - q[1], b.z - q[2])) + SIDE); a.faceSet = true; s.turn = false; s.w = 0;
    a.fade = 1; a.fadeDir = 0;
    a.still = a.serial;                // npc/render.js: slow idle, never the fidget, a head that follows without lag, and always the near model (the far one cannot turn its head)
    s.clear = !s.fix; sim.near(q[0], q[1], q[2], s.fix || s.seat ? ROOM : ALONE, this._push); s.clear = false;
    if (b.level === q[0] && !s.fix) this._line(q.length > 3 ? q[3] : b.x, q.length > 3 ? q[4] : b.z, true);
  }
  // he takes his place while you may be looking: fades in if you are
  _appear() { const s = this.s; this._look(s.spot); const seen = this._in; this._place(); if (seen) { s.a.fade = 0.01; s.a.fadeDir = 1; } }
  // is somebody standing between (x, z) and him? With wipe: they are gone
  _line(x, z, wipe) {
    const a = this.s.a; this._lx = x; this._lz = z; this._hid = false; this._wipe = wipe;
    this._sim().near(a.level, (x + a.x) / 2, (z + a.z) / 2, Math.hypot(a.x - x, a.z - z) / 2 + 0.5, this._cross);
    return this._hid;
  }
  _between(o) {
    const a = this.s.a; if (o === a || !o.alive || o.ramp >= 0 || o.fade < 0.3 || this._aboard(o)) return;
    const dx = a.x - this._lx, dz = a.z - this._lz, L = Math.hypot(dx, dz), px = o.x - this._lx, pz = o.z - this._lz, t = (px * dx + pz * dz) / L, w = Math.abs(px * dz - pz * dx) / L;
    if (t < (this._wipe ? 2.5 : 0.3) || t > L - 0.3) return;
    if (this._wipe) { if (w < 1.2) this._send(o); } else if (w < 0.3) this._hid = true;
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
    const a = this._him(), s = this.s, seen = !!a && !!s.spot && this._shown(); this.s = null;
    if (a && s.spot && a.fadeDir >= 0) { if (seen && !this.demo.ended) a.fadeDir = -1; else this._vanish(a); }
  }
  // somebody in his way: gone at once while nobody can see it, else they fade
  _send(o) {
    this._look([o.level, o.x, o.z]);
    if (this._in && !this.s.cut && (this.s.at !== 'lunch' || this.s.moved) && !this._black()) o.fadeDir = -1; else this._vanish(o);
  }
  _black() { const R = this.demo.ride.on; return !!R && R.phase === 'wait' && R.cutT > 0; }      // (under the film cut)
  // on the train: Aya, the other riders (ride.js _ride), anybody past the platform edge. Never touched
  _aboard(o) {
    if (o._ride && o._ride.serial === o.serial) return true;
    const s = this.s; if (!s || s.at !== 'train') return false;
    const c = this.ctx.transit.cfg[DEMO.track]; return (o.x - c.edge) * c.inward < 0;
  }
  // gone from this very frame. Not sim.kill(): killed and handed out again before the next draw, an agent leaves its near model standing there
  _vanish(a) { a.fade = 0; a.fadeDir = -1; }

  // an order has just started: you face the counter, he takes his place behind you, on the way you will walk
  _ordered() {
    this._ord = this.game._orderT; if (!FREE && !SPOTS.coffee.length) return;
    const b = this.ctx.player.body, S = this.demo.story, s = this.s; if (S.mission.leg !== 2) return;
    const c = (this.ctx.counters || []).find(c => c && c.order && c.level === b.level && Math.hypot(c.order.x - b.x, c.order.z - b.z) < 2.5); if (!c) return;
    const z = businessBySlot[c.slotId]; if (c.kind !== 'cafe' && c.slotId !== S.errand.slot && !(z && CAFES.includes(z.cat))) return;
    if (s && s.at === 'coffee' && s.a) { s.left = WAIT_S; return; }      // (a second cup: he is still there)
    this._start('coffee', 0, WAIT_S, c.slotId);
  }

  _update(dt) {
    if (this.game._orderT !== this._ord) this._ordered();
    this._sound(dt);
    const s = this.s; if (!s) return;
    this._dt = dt;
    if (s.train) { this._aboardStart(dt); return; }
    if (s.at === 'start' && !SPOTS.start && this.ctx.player.space && this.ctx.player.space.id !== s.plat) { this._end(); return; }      // (you have left the platform)
    const R = this.demo.ride.on, b = this.ctx.player.body;
    s.left -= dt; if (!this.game.intro) s.hold -= dt;
    const far = s.spot && Math.hypot(s.spot[1] - b.x, s.spot[2] - b.z) > WAIT_M;
    const over = this.demo.ended || (s.at === 'train' ? !R : (!s.seen && (s.left <= 0 || far)) || b.level !== s.from);      // (another floor: gone)
    if (over && !(s.fix && s.a && !this.demo.ended && this._shown())) { this._end(); return; }      // (SPOTS: never while you see him)
    if (s.at === 'train' && !s.set && R.phase === 'wait') {      // the door is settled (after a cut: still black)
      s.set = true;
      const n = this._byDoor(); if (!n) { this._end(); return; }
      if (!s.a || Math.hypot(n[1] - s.spot[1], n[2] - s.spot[2]) > 0.1) { const a = this._him(); if (a) this._vanish(a); s.spot = n; s.seenT = 0; this._look(n); if (this._black() || !this._in) { this._place(); return; } s.a = null; }
    }
    if (s.at === 'start' && !s.a && !s.spot) { this._begin(dt); return; }
    const q = s.spot; if (!q) return;
    const shown = this._shown();
    if (!s.a) { if (!shown) this._place(); return; }
    const a = this._him(); if (!a) { this.s = null; return; }      // faded out, or the crowd took him
    if (a.fadeDir < 0) return;
    const cam = this.ctx.engine.camera.position, dx = cam.x - a.x, dz = cam.z - a.z, d = Math.hypot(dx, dz);
    if (!s.seat || s.seat()) this._habit(a, dt);      // (the lunch shot: not under black)
    this._gaze(a, yawOf(dx, dz), Math.atan2(cam.y - a.y - 1.72, d) - 0.045, dt);      // (0.045: the idle pose holds the chin that much too high)
    this._sim().near(q[0], q[1], q[2], s.fix || s.seat ? ROOM : ALONE, this._push);
    if (s.seat) this._sim().near(q[0], q[1], q[2], SEAT_R, this._keep);
    if (s.at !== 'train' && !s.seat && d < NEAR_M && (!s.fix || b.level === q[0])) { this._end(); return; }
    if (s.fix && s.fix.round && s.fix.round(b) && !shown) { this._vanish(a); if (s.seen) this.s = null; else { s.a = s.spot = s.fix = null; } return; }      // (not seen yet: he waits for you to come back)
    if (s.at === 'lunch' && !s.seat && !s.seen && !this._in && s.hold <= 0 && this._follow(a, dt)) return;
    if (!s.seen) {
      const see = this._mid && shown && (!s.seat || s.seat()) && s.hold <= 0 && !this.game.intro && d < SEEN_M && !(R && R.phase === 'dip') && this._clear(b, a) && !this._line(b.x, b.z, false);
      s.seenT = see ? s.seenT + dt : 0; if (see) s.hush = true;
      if (s.seenT >= SEEN_S) { s.seen = this.done[s.at] = true; this.count++; this.ctx.events.emit('story:watcher', { n: this.count, at: s.at }); }
    } else {
      s.on += dt; s.awayT = shown ? 0 : s.awayT + dt;
      if (!s.seat && s.on >= HOLD_S && s.awayT >= AWAY_S && !(s.fix && s.fix.stay && s.fix.stay(b) && s.left > 0)) this._end();
    }
  }
  // you came out of lunch and turned away from him before you could see him: while he is out of the picture he is moved to the way you will walk
  // (that place is often at the edge of the picture already, as you turn: he fades in)
  _follow(a, dt) {
    const s = this.s; if ((s.moved || 0) > 2 || (s.try = (s.try || 0) - dt) > 0) return false; s.try = 0.1;
    const n = this._find(this._way()); if (!n || Math.hypot(n[1] - s.spot[1], n[2] - s.spot[2]) < 3) return false;
    this._vanish(a); s.spot = n; s.seenT = 0; s.moved = (s.moved || 0) + 1; this._appear();
    return true;
  }
  // his face is on you in every frame (npc/render.js takes it as it is, for him); past TURN_ON his body comes round too, so the head never reaches its stop
  _gaze(a, want, pitch, dt) {
    const s = this.s, rel = wrap(want + SIDE - a.yaw), r = Math.abs(rel), neck = Math.abs(wrap(want - a.yaw));
    if (r > TURN_ON) s.turn = true; else if (r < TURN_OFF) s.turn = false;
    const v = s.turn ? Math.sign(rel) * (TURN_V * Math.min(1, r / 0.5) + Math.max(0, neck - 0.95) * 8) : 0;      // (neck: how far his head is turned; it must never reach its stop)
    s.w += (v - s.w) * Math.min(1, dt * 5);
    a.faceYaw = a.yaw = wrap(a.yaw + s.w * dt);
    let y = wrap(want - a.yaw), p = pitch - CHIN; const m = a.act;
    if (m && m.of === a.serial) {      // the head goes with the move: down to the watch and back to you, or the chin up while he pulls the tie tight
      const t = this._sim().time - m.at, H = MOVES[m.id].head; let i = 0; while (i + 2 < H.length && t >= H[i + 1][0]) i++;
      const k = smooth01((t - H[i][0]) / (H[i + 1][0] - H[i][0])), w = H[i][1] + (H[i + 1][1] - H[i][1]) * k;
      y += (WRIST[0] - y) * w; p += (WRIST[1] - p) * w + H[i][2] + (H[i + 1][2] - H[i][2]) * k;
    }
    a.lookYaw = y; a.lookPitch = p; a.lookT = 1;
  }
  // now and then he tightens his tie or looks at his watch; only while he is in the picture, so that you do not miss it
  _habit(a, dt) {
    const s = this.s, T = this._sim().time;
    if (a.act && a.act.of === a.serial && T - a.act.at < MOVES[a.act.id].dur) return;
    if (!this._in || this.game.intro) return;
    s.wait -= dt; if (s.wait > 0) return;
    const L = HABITS[s.at]; s.moves = (s.moves || 0) + 1; s.wait = s.at === 'train' ? 0.6 : EVERY_S + Math.random() * 3;      // (the train: you have six seconds of him: the time first, then the tie as you slide away)
    a.act = { id: L[(s.moves - 1) % L.length], at: T, of: a.serial };
  }
  // nothing solid between you; aboard: he shows through the door you stand behind
  _clear(b, a) {
    if (this.s.fix) return this._over(this.s.fix);
    if (this.s.seat) return this._sees(b.x, b.z);
    if (this.s.at === 'train') {
      const x = this.ctx.transit.cfg[DEMO.track].edge;
      return Math.abs((a.z - b.z) * (x - b.x) / (a.x - b.x)) < 0.62;
    }
    return this.ctx.world.visible(b.level, b.x, b.z, a.x, a.z) && !this._walls(b.level, b.x, b.z, WAIT_M).some(s => crosses(b.x, b.z, a.x, a.z, s));
  }
  // the crowd holds its breath: the ambience bus eases to HUSH while he is there, and back. Never at the train (the tunnel wind is on that bus)
  _sound(dt) {
    const s = this.s, k = s && s.hush && s.at !== 'train' ? HUSH : 1; if (k === this._hush) return;
    const v = (1 - HUSH) * dt / (k < this._hush ? 0.6 : 1.5);
    this._quiet(k < this._hush ? Math.max(k, this._hush - v) : Math.min(k, this._hush + v));
  }
  _quiet(k) {
    if (k === this._hush) return;
    this._hush = k;
    try { const A = this.ctx.audio; if (A && A.mixer) A.mixer.setVolume('ambience', A.getVolume('ambience') * Math.sqrt(k)); } catch (e) { /* no sound */ }      // (the volume is squared in there; your own setting is only read)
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
    const s = this.s, a = s.a; if (o === a || !o.alive || o.ramp >= 0 || o.fadeDir < 0 || this._aboard(o)) return;
    const dx = o.x - a.x, dz = o.z - a.z, d = Math.hypot(dx, dz) || 0.01;
    if (s.clear) { this._send(o); return; }
    if (s.fix || s.seat) { if (d < (s.seat ? 0.01 : 0.35) || d > ROOM) return; } else if (o.seatH || o.spd < 0.1 || d < 1.6) { if (d < 3) o.fadeDir = -1; return; }
    const side = o.vx * dz - o.vz * dx > 0 ? 1 : -1, k = ((s.fix || s.seat ? ROOM : ALONE) - d) * 2 * this._dt, nx = o.x + (dx / d + side * dz / d) * k, nz = o.z + (dz / d - side * dx / d) * k;
    if (this.ctx.world.isWalkable(o.level, nx, nz)) { o.x = nx; o.z = nz; }
  }
}
