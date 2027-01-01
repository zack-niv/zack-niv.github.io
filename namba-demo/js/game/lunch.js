// =============================================================================
// v24: the lunch scene. After Aya greets you at Tempura Daikichi the screen fades to black, you are SEATED at the
// counter beside her (the real interior, a real stool, Aya as a crowd agent on the next stool), tempura arrives, the
// clock runs forward ~40 minutes, three short lines, and you step back out of the door with the train as the problem.
//   playLunch(demo, { aya, seatsMade, door, from }) -> Promise (never rejects; resolves when control may return)
// Guarantees: a try/finally around everything, a 25 s (unpaused) watchdog, skippable after 1.5 s, a hidden page ends it.
// The scene does not touch the mission clocks: story.lunchDone() already stopped the seats clock, leg2Begin() (the
// caller) starts the train clock only after this resolves. While demo.over is true the story's stall ladder holds its window.
// Without a 3D shot possible (no interior / no seat) it degrades to a card over black with the same clock and lines.
// =============================================================================
import * as THREE from 'three';
import { GeoBatch } from '../render/geobatch.js?v=8c0ceb6';
import { params } from '../core/params.js?v=8c0ceb6';
import { LEVELS } from '../world/layout.js?v=8c0ceb6';
import { SEAT } from './watcher.js?v=8c0ceb6';
import { canServe, serve } from './lunchset.js?v=8c0ceb6';

const TEST = !!params.test;      // the window hooks below exist only on ?test pages
const SKIP_AFTER = 1.5, HINT_AFTER = 3, WATCHDOG = 25, ADVANCE_MIN = 42;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const fmt = (m) => { m = ((Math.floor(m) % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };

export const LUNCH_LINES = {
  made: [
    { en: 'You made it! I ordered for us.' },
    { en: '…and that is why you never take the first exit you see.' },
    { en: 'Okay. The red line. Go, I\'ll get this.' },
  ],
  standing: [
    { en: 'You made it! They gave our seats away, so this is us.' },
    { en: '…and that is why you never take the first exit you see.' },
    { en: 'Okay. The red line. Go, I\'ll get this.' },
  ],
};

// ---- the seats --------------------------------------------------------------------------------------------------
// Two neighbouring counter stools nearest the door: the camera sits on one, Aya on the other. Returns null when the
// shop has no usable seat pair (then the caller plays the card version).
// far (the watcher stands in the door, watcher.js SEAT): the two stools at the end of the counter past the door, Aya on the door's side.
const HIM_X = 0.62, FAR_ASPECT = 1.5, FAR_END = 3.5;      // where he is across the picture (0 middle, 1 edge). A narrower picture would cut Aya: today's shot
function pickSeats(ctx, biz, far = false) {
  const slot = biz.slot, sh = ctx.shops;
  const P = ctx.crowd && ctx.crowd.sim && ctx.crowd.sim.places, B = P && P.bizBySlot && P.bizBySlot[slot];
  let seats = [];
  try {
    if (B) seats = P.spots(B).filter(s => s.real && !s.bad).map(s => ({ s, x: s.sx !== undefined ? s.sx : s.x, z: s.sz !== undefined ? s.sz : s.z, yaw: s.yaw, h: s.h || 0.584 }));
    else if (sh && sh.spots) seats = sh.spots(slot).filter(s => s.kind === 'seat').map(s => ({ s, x: s.x, z: s.z, yaw: s.yaw || 0, h: s.h || 0.584 }));
  } catch (e) { seats = []; }
  const d = biz.door; let best = null, bd = 1e9;
  for (let i = 0; i < seats.length; i++) for (let j = i + 1; j < seats.length; j++) {
    const a = seats[i], b = seats[j];
    if (Math.abs(wrap(a.yaw - b.yaw)) > 0.2 || a.h > 0.7) continue;
    const g = Math.hypot(a.x - b.x, a.z - b.z); if (g < 0.55 || g > 1.05) continue;
    const dd = Math.hypot((a.x + b.x) / 2 - d.x, (a.z + b.z) / 2 - d.z);
    if (far && (a.z + b.z) / 2 < d.z) continue;
    if (far ? best === null || dd > bd : dd < bd) { bd = dd; best = [a, b]; }
  }
  if (best && far) best.sort((a, b) => Math.hypot(b.x - d.x, b.z - d.z) - Math.hypot(a.x - d.x, a.z - d.z));
  if (!best || (far && best[0].z - d.z < FAR_END)) return null;      // (far: the end stool itself or nothing)
  // the camera takes the stool whose neighbour lies on the door-ward side
  let [me, her] = best;
  return { me, her, B, P };
}

// ---- the set on the counter (a tray, a plate of tempura, a bowl, chopsticks) -----------------------------------------
// One GeoBatch, existing env materials, vertex colours, no textures. ~290 triangles for both places.
function buildSet(ctx, level, me, her) {
  const y = LEVELS[level].y + 1.04, tmp = [], meshes = [], parts = [];
  const root = ctx.engine.levelRoot(level);
  // 10-sided cylinders (vertex-coloured: GeoBatch.cylinder takes no colour)
  const cyl = (gb, mat, x, z, r, y0, y1, col) => { const g = new THREE.CylinderGeometry(r, r, y1 - y0, 10, 1); tmp.push(g); gb.geometry(mat, g, new THREE.Matrix4().makeTranslation(x, (y0 + y1) / 2, z), col); };
  const emit = (gb, name) => { const ms = gb.build(ctx.materials, { name }); for (const m of ms) { m.frustumCulled = false; m.receiveShadow = false; root.add(m); meshes.push(m); } return ms; };
  // a part is its own tiny batch so the time-lapse can switch it: visible while k < t (hide) or from k >= t (show)
  const part = (t, show, fn) => { const gb = new GeoBatch(); fn(gb); parts.push({ t, show, ms: emit(gb, 'lunch-part') }); };
  const base = new GeoBatch();
  const one = (S, full, hides) => {
    const yaw = S.yaw, fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = -fz, rz = fx;      // forward (toward the counter) and right
    const at = (f, r) => [S.x + fx * f + rx * r, S.z + fz * f + rz * r];
    const rot = Math.atan2(-rz, rx);       // gb.box local x -> world lateral
    const [tx, tz] = at(0.5, 0);
    base.box('env_matte', tx, y + 0.006, tz, 0.36, 0.012, 0.25, rot, { col: [0.1, 0.045, 0.035] });                    // lacquer tray
    const [px, pz] = at(0.5, -0.03);
    cyl(base, 'env_gloss', px, pz, 0.1, y + 0.012, y + 0.02, [0.96, 0.95, 0.92]);             // plate
    const n = full ? 4 : 3;
    for (let k = 0; k < n; k++) {
      const [qx, qz] = at(0.5 + (k % 2 ? 0.025 : -0.02), -0.03 + (k - (n - 1) / 2) * 0.045);
      part(hides[k], false, (gb) => gb.box('env_matte', qx, y + 0.034, qz, k === 0 ? 0.095 : 0.075, 0.024, 0.032, rot + (k - 1.5) * 0.35, { col: k === 0 ? [0.85, 0.5, 0.16] : [0.9, 0.64, 0.26] }));
    }
    if (full) { const [qx, qz] = at(0.5 + 0.08, 0.06); part(0.15, false, (gb) => gb.box('env_matte', qx, y + 0.03, qz, 0.03, 0.02, 0.012, rot + 0.5, { col: [0.78, 0.2, 0.1] })); }   // a prawn tail
    const [bx, bz] = at(0.55, 0.17);
    cyl(base, 'env_gloss', bx, bz, 0.052, y + 0.012, y + 0.058, [0.4, 0.06, 0.05]);          // rice bowl
    cyl(base, 'env_matte', bx, bz, 0.044, y + 0.0585, y + 0.0605, [0.97, 0.95, 0.9]);           // rice
    // chopsticks: resting in front of the plate, then (last caption) laid across the empty plate
    part(0.86, false, (gb) => { for (const o of [-0.009, 0.009]) { const [cx, cz] = at(0.33, -0.05 + o * 1.4); gb.box('env_wood', cx, y + 0.016, cz, 0.2, 0.006, 0.006, rot + o * 3, { col: [0.62, 0.42, 0.22] }); } });
    part(0.86, true, (gb) => { for (const o of [-1, 1]) { const [cx, cz] = at(0.5 + o * 0.012, -0.03); gb.box('env_wood', cx, y + 0.026, cz, 0.21, 0.006, 0.006, rot + o * 0.08, { col: [0.62, 0.42, 0.22] }); } });
  };
  one(me, true, [0.88, 0.75, 0.5, 0.3]);
  one(her, false, [0.85, 0.55, 0.3]);
  emit(base, 'lunch-set');
  for (const g of tmp) g.dispose();
  // k: 0..1 through the time-lapse
  const apply = (k) => { for (const q of parts) { const v = q.show ? k >= q.t : k < q.t; for (const m of q.ms) if (m.visible !== v) m.visible = v; } };
  apply(0);
  return { meshes, apply, dispose() { for (const m of meshes) { m.parent && m.parent.remove(m); m.geometry && m.geometry.dispose(); } } };
}

// ---- the scene ----------------------------------------------------------------------------------------------------
export function playLunch(demo, { aya = null, seatsMade = true, door = null, from = null } = {}) {
  const { ctx, game } = demo, hud = game.hud, biz = demo.biz, p = ctx.player, body = p.body;
  const S = { t: 0, abort: false, dead: false, clean: false, skipped: false, seated: false };
  const waiters = [];
  let resolveDone; const done = new Promise(r => { resolveDone = r; });
  const saved = { eye: p.eye, level: body.level, x: body.x, z: body.z, yaw: p.yaw, pitch: p.pitch };
  let set = null, seats = null, ui = null, tick = null, clockFrom = ctx.clock.minutes;
  const T = (sec) => new Promise(res => { if (S.abort || S.dead) res(); else waiters.push({ left: sec, res }); });
  const flush = () => { for (const w of waiters.splice(0)) w.res(); };
  const doAbort = () => { if (S.abort) return; S.abort = true; flush(); };
  const fade = (a, ms) => { try { return hud.fade(a, ms); } catch (e) { return Promise.resolve(); } };
  const log = (e, w) => { console.error('[lunch]', w, e); try { ctx.errors.push(`lunch ${w}: ${e && e.message}`); } catch (x) { /* optional */ } };
  if (TEST) { try { window.__lunchState = S; } catch (e) { /* test hook */ } }
  const lines = (seatsMade ? LUNCH_LINES.made : LUNCH_LINES.standing);

  // -- the little DOM: the clock readout, the bonus pop, the skip hint
  const buildUI = () => {
    const el = document.createElement('div'); el.className = 'lu';
    el.innerHTML = '<div class="lu-clock"><span class="lu-clock-k">LUNCH · 昼食</span><span class="lu-clock-t">--:--</span></div><div class="lu-pop"></div><div class="lu-skip"></div>';
    (ctx.ui.hud || document.body).appendChild(el);
    ui = { el, clock: el.querySelector('.lu-clock'), t: el.querySelector('.lu-clock-t'), pop: el.querySelector('.lu-pop'), skip: el.querySelector('.lu-skip') };
    ui.skip.textContent = (ctx.input && ctx.input.touch) ? 'tap to skip' : 'Enter to skip';
  };
  const setClock = (m) => { if (ui) ui.t.textContent = fmt(m); };

  // -- skipping: a tap / click / E / Enter after 1.5 s of scene time
  const onSkip = (e) => {
    if (S.t < SKIP_AFTER || S.abort || game.paused) return;
    if (e && e.type === 'keydown' && !(e.code === 'KeyE' || e.code === 'Enter' || e.code === 'NumpadEnter')) return;
    if (e && e.target && e.target.closest && e.target.closest('.g-pause, .tu-pause, .g-end')) return;
    S.skipped = true; doAbort();
  };
  const onHide = () => { if (document.hidden) { S.skipped = true; doAbort(); } };

  // -- Aya turns on her stool towards the camera (three-quarter view), her head a little further
  const faceCamera = () => {
    const a = S.aya, her = S.herSeat; if (!a || !a.alive || !S.view) return;
    const toCam = Math.atan2(-(S.view.x - her.x), -(S.view.z - her.z)), turn = Math.max(-2.0, Math.min(2.0, wrap(toCam - her.yaw)));
    a.faceYaw = her.yaw + turn * 0.92; a.faceSet = true; a.yaw = a.faceYaw;
    a.lookYaw = Math.max(-0.5, Math.min(0.5, wrap(toCam - a.yaw))); a.lookT = 5;
  };

  // -- where the camera is on a stool: a little back from the counter, leaning away from her so that she fits the frame beside the plates
  const eyeAt = ({ me, her }) => {
    const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw), gl = Math.hypot(her.x - me.x, her.z - me.z) || 1, ax = (her.x - me.x) / gl, az = (her.z - me.z) / gl;
    return [me.x - fx * 0.3 - ax * 0.14, me.z - fz * 0.3 - az * 0.14];
  };
  // -- the seats with the watcher in the door, if all of it is possible now (he is placed here, under black); else null: the other shot, without him
  const farSeats = () => {
    try {
      if (!demo.watcher.canSeat() || ctx.engine.camera.aspect < FAR_ASPECT) return null;
      const sp = pickSeats(ctx, biz, true);
      return sp && demo.watcher.seat(...eyeAt(sp), () => S.clear && !S.abort && !S.dead) ? sp : null;
    } catch (e) { try { demo.watcher.unseat(); } catch (x) { /* ok */ } return null; }
  };
  // -- the seated camera
  const seat = () => {
    const { me, her } = seats, y0 = LEVELS[biz.level].y;
    // an interior that is not built yet is built now (it exists to ~30 m on phones; the door is a few metres away)
    try { const rec = ctx.shops.recs.get(biz.slot); if (rec && !rec.group) ctx.shops.buildNear(biz.level, me.x, me.z, 0, y0 + 1.5, 24); } catch (e) { /* the card fallback below */ }
    // whoever sits on these two stools leaves (the crowd's own bookkeeping frees the seats); the pair is held for us
    try {
      const sim = ctx.crowd.sim, evict = [];
      for (const s of [me, her]) sim.near(biz.level, s.x, s.z, 0.6, (a) => { if (a && a !== aya && a.alive && (a.seatH || a.spot === s.s)) evict.push(a); });
      for (const a of evict) { if (a.alive) sim.kill(a); }
    } catch (e) { /* nobody to move */ }
    me.s.used = 1; her.s.used = 1;
    S.seated = true;
    // Aya takes the next stool through the crowd's own 'dine' leg, with the seat handed to it
    if (aya && aya.alive && seats.B && ctx.crowd.behave) {
      try {
        const BH = ctx.crowd.behave, P = seats.P, B = seats.B;
        BH.endLeg(aya); aya.legs = null;
        her.s.used = 0;
        P.takeSpot = () => { delete P.takeSpot; her.s.used = 1; return her.s; };
        BH.begin(aya, [{ t: 'dine', B, dur: 600, inside: true }]);
        delete P.takeSpot;
        // already seated (no sit-down animation in the first seconds of the shot)
        if (aya.spot === her.s) BH._seatOn(aya, her.s, B, true);
        aya.fade = 1; aya.fadeDir = 1;
        // she turns a little towards you
        S.aya = aya; S.herSeat = her;
        aya.smile = aya.serial;      // v26: the ride's smile (npc/render.js), while she sits beside you
      } catch (e) { log(e, 'aya'); }
    }
    const [cx, cz] = eyeAt(seats);
    ctx.teleport({ level: biz.level, x: me.x, z: me.z, yaw: me.yaw, pitch: -0.12 });
    body.x = cx; body.z = cz;
    p.eye = me.h + 0.72;
    S.view = { x: cx, z: cz, y0 };
    faceCamera();
    // the look: between the counter and Aya
    const toHer = Math.atan2(-(her.x - cx), -(her.z - cz)), d = wrap(toHer - me.yaw);
    S.look = { yaw: me.yaw + d * 0.6, pitch: -0.17 };
    // with him in the door: turned until he is at HIM_X of the picture's half width, whatever its shape; Aya is left of the middle
    if (S.far) { const cam = ctx.engine.camera, off = Math.atan(HIM_X * Math.tan((ctx.input.settings && ctx.input.settings.fov || cam.fov) * Math.PI / 360) * cam.aspect); S.look.yaw = Math.atan2(-(SEAT.at[1] - cx), -(SEAT.at[2] - cz)) + off; }
    p.yaw = S.look.yaw; p.pitch = S.look.pitch;
    game.lookYaw(S.look.yaw, S.look.pitch, 6);
    if (canServe()) try { set = serve(ctx, biz.level, me, S.far ? null : her); } catch (e) { log(e, 'dishes'); }      // ?look=props: the real dishes
    set = set || buildSet(ctx, biz.level, me, her);
  };

  // -- back out of the door, facing the way you came
  const outside = () => {
    const b = biz.door, nx = b.nx, nz = b.nz, ox = b.ox, oz = b.oz;
    let yaw = Math.atan2(-nx, -nz);
    if (from && Math.hypot(from.x - ox, from.z - oz) > 4) yaw = Math.atan2(-(from.x - ox), -(from.z - oz));
    p.eye = saved.eye;
    ctx.teleport({ level: biz.level, x: ox, z: oz, yaw, pitch: 0 });
    game.clearLook();
  };

  const cleanup = () => {
    if (S.clean) return; S.clean = true;
    S.dead = true; flush();
    if (S.aya) S.aya.smile = 0;
    try { clearInterval(tick); } catch (e) { /* ok */ }
    removeEventListener('pointerdown', onSkip, true); removeEventListener('keydown', onSkip, true); document.removeEventListener('visibilitychange', onHide);
    try { if (p.eye !== saved.eye) p.eye = saved.eye; } catch (e) { /* ok */ }
    if (S.seated) { try { outside(); } catch (e) { log(e, 'outside'); } }
    demo.watcher.unseat();      // (the door is empty before the picture comes back; seen from the stool: no second sighting)
    demo.watcher.lunch();      // (only with ?watcherfree=on: he is standing ahead of you when the picture comes back)
    try { if (seats) seats.me.s.used = 0; } catch (e) { /* ok */ }
    try { if (seats && seats.P) delete seats.P.takeSpot; } catch (e) { /* ok */ }
    try { set && set.dispose(); } catch (e) { /* ok */ }
    try { ui && ui.el.remove(); } catch (e) { /* ok */ }
    try { hud.fadeText(''); hud.veil(false); (ctx.ui.hud || document.body).classList.remove('lu-carding'); } catch (e) { /* ok */ }
    // the in-game clock moves with what the player saw (shops, light and trains read it; the mission clocks do not)
    try { ctx.clock.minutes = clockFrom + ADVANCE_MIN; ctx.clock.update(0); } catch (e) { /* ok */ }
    try { const c = hud._mSeen = hud._mSeen || { s: false, c: false }; c.s = true; } catch (e) { /* the bonus pop is ours now */ }
    try { ctx.events.emit('demo:lunch', { skipped: S.skipped, seconds: +S.t.toFixed(1) }); } catch (e) { /* ok */ }
    resolveDone();
  };

  const run = async () => {
    try { if (TEST && window.__lunchGate) await window.__lunchGate; } catch (e) { /* test hook: holds the scene at its start for a picture */ }
    buildUI(); clockFrom = ctx.clock.minutes; setClock(clockFrom);
    addEventListener('pointerdown', onSkip, true); addEventListener('keydown', onSkip, true); document.addEventListener('visibilitychange', onHide);
    let last = performance.now();
    tick = setInterval(() => {
      const now = performance.now(), dt = Math.min(0.25, (now - last) / 1000); last = now;
      if (game.paused || S.dead || (TEST && window.__lunchHold)) return;      // (__lunchHold: a test-only freeze so a slow screenshot does not eat scene time)
      S.t += dt;
      for (const w of waiters.slice()) { w.left -= dt; if (w.left <= 0) { waiters.splice(waiters.indexOf(w), 1); w.res(); } }
      if (S.t >= WATCHDOG) { S.skipped = true; S.dead = true; log(new Error('watchdog'), 'watchdog'); try { hud.fade(0, 400); } catch (e) { /* ok */ } cleanup(); return; }
      if (ui && S.t > HINT_AFTER && S.shot && !S.abort) ui.skip.classList.add('on');
      // the readout rolls forward and the camera pushes in a hair (slow: ~8 cm over the shot)
      if (S.shot && !S.abort && S.view) {
        const k = Math.max(0, Math.min(1, (S.t - S.shot) / 8));
        const e = k * k * (3 - 2 * k);
        if (ui && S.clockOn) { const kc = Math.max(0, Math.min(1, (S.t - S.clockOn) / 6.6)); setClock(clockFrom + ADVANCE_MIN * kc); if (set) set.apply(kc); }
        const f = me0();
        if (f) { body.x = S.view.x + f.x * 0.08 * e; body.z = S.view.z + f.z * 0.08 * e; }
        faceCamera();
        if (S.look) game.lookYaw(S.look.yaw - (S.far ? 0 : (S.look.yaw - seats.me.yaw) * 0.06 * e), S.look.pitch + 0.02 * e, 3);
      }
    }, 33);
    const me0 = () => (seats ? { x: -Math.sin(S.look ? S.look.yaw : 0) * 0.6, z: -Math.cos(S.look ? S.look.yaw : 0) * 0.6 } : null);

    // 1) to black, 2) set the shot under it
    await fade(1, 700);
    if (S.dead) return;
    try { hud.prompt(null); ctx.phone && ctx.phone.isOpen && ctx.phone.close(true); } catch (e) { /* ok */ }
    try { hud.clearCaptions(); } catch (e) { /* ok */ }
    demo._showMarker(false); demo._wave = 0; demo._aya = null;
    seats = null;
    try { const far = ctx.shops.recs.get(biz.slot) ? farSeats() : null, sp = far || pickSeats(ctx, biz); S.far = !!far; if (sp && ctx.shops.recs.get(biz.slot)) { seats = sp; seat(); } } catch (e) { log(e, 'seat'); demo.watcher.unseat(); S.far = false; seats = null; if (S.seated) { try { outside(); } catch (x) { /* ok */ } S.seated = false; } }
    demo._releaseQueue();
    if (!seats) {
      // the card: the shop's name, the readout, the lines (no 3D shot possible)
      try { (ctx.ui.hud || document.body).classList.add('lu-carding'); } catch (e) { /* ok */ }
      hud.fadeText(`<div class="lu-card"><div class="lu-card-ja">天ぷら 大吉</div><div class="lu-card-en">Tempura Daikichi</div><div class="lu-card-sub">Counter seats · two of you</div></div>`);
    }
    await T(0.3);
    // 3) the shot
    const t0 = S.t; S.shot = t0 + 0.8; S.clockOn = t0 + 0.9;
    if (!S.abort) { ui.clock.classList.add('on'); if (seats) fade(0, 800); }
    // captions live on SCENE time (a slow phone or a long screenshot must not shorten them): each is shown with a long
    // hud duration and retired by us; the picture is clear from t0+0.8, line 1 appears at +0.9 and each line holds 2.6-3.0 s (fully readable >= 2.2 s after its 0.45 s fade-in)
    let cap = null;
    let base = t0;      // moves later (by at most 2 s) only if the fade-in has not actually painted yet: a line must not run under black
    const until = async (sec) => { while (!S.abort && !S.dead && S.t < base + sec) await T(Math.max(0.02, base + sec - S.t)); };
    // (the hud adds its 'on' class from a requestAnimationFrame and fades in over .45 s: under a slow or held frame loop the line stayed at opacity 0, so it is shown at once, see .lu-now in game.css)
    const say = (txt) => { try { if (cap) { cap.style.display = 'none'; hud._retire(cap); } cap = hud.caption({ en: txt, speaker: 'Aya', duration: 60 }) || null; if (cap) { cap.classList.add('lu-now', 'on'); } } catch (e) { cap = null; } };
    const unsay = () => { try { if (cap) { cap.style.display = 'none'; hud._retire(cap); } } catch (e) { /* ok */ } cap = null; };
    await until(0.9);
    try { const fe = hud.el && hud.el.fade; for (let i = 0; seats && fe && i < 20 && !S.abort && parseFloat(getComputedStyle(fe).opacity) > 0.3; i++) await T(0.1); base = Math.max(t0, Math.min(S.t - 0.9, t0 + 2)); } catch (e) { /* ok */ }
    S.clear = true;      // (the fade in has painted: from here he can be seen)
    if (!S.abort) { ctx.audio && ctx.audio.play && ctx.audio.play('tempura'); say(lines[0].en); }
    await until(3.2);
    if (!S.abort && seatsMade) { ui.pop.textContent = '+1,000 seats'; ui.pop.classList.remove('on'); void ui.pop.offsetWidth; ui.pop.classList.add('on'); try { ctx.audio.play('notify'); } catch (e) { /* ok */ } }
    await until(3.7); unsay();
    await until(4.2);
    if (!S.abort) { say(lines[1].en); ctx.audio && ctx.audio.play && ctx.audio.play('tempura'); }
    await until(7.2); unsay();
    await until(7.7);
    if (!S.abort) say(lines[2].en);
    await until(10.4); unsay();
    // 4) to black, step out, fade in
    S.clear = false;
    if (ui) { ui.clock.classList.remove('on'); ui.skip.classList.remove('on'); }
    await fade(1, S.skipped ? 450 : 700);
    if (S.dead) return;
    try { hud.clearCaptions(); } catch (e) { /* ok */ }
    cleanup();
    await hud.fade(0, 900);
  };

  (async () => { try { await run(); } catch (e) { log(e, 'run'); try { hud.fade(0, 400); } catch (x) { /* ok */ } } finally { cleanup(); } })();
  return done;
}
