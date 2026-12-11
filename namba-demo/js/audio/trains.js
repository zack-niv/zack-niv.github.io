// =============================================================================
// Trains.
//
// LIVE mode (ctx.transit present): every live train in `ctx.transit.trains`
// ({id, track, state, speed, front, cars}) is rendered as a moving LINE source
// — its emitters sit at the point of the train body nearest to the listener,
// so a 140 m train sounds like a wall of sound sliding past. Sound follows the
// transit kinematics exactly: tunnel push → roll → regenerative-brake VVVF
// whine falling to the stop → flange squeal → air release; doors on
// train:arrive / train:closing; VVVF stepped rise + roll on departure.
// Voice lines come from transit's 'announce' events; their `sound` hints pick
// the approach melody (metro), the PA chime or the departure melody (Nankai).
//
// FALLBACK mode (no transit system): an internal kinematic model driven by
// train:approach {etaSec|eta} / train:arrive / train:closing / train:depart,
// with our own bilingual announcements (phrases.js).
// =============================================================================
import { LAYOUT, LEVELS } from '../world/layout.js?v=9829112';
import { approach, arrival, doorsClosing, departure, firstSentences } from './phrases.js?v=9829112';
import { platformGain, platformOf } from './zones.js?v=9829112';
import { LINES } from '../world/transit/timetable.js?v=9829112';
import { params } from '../core/params.js?v=9829112';
import { rng, hash } from '../core/rng.js?v=9829112';

// v25 slow-device guard: the recordings run on the AUDIO clock, the game on a clock that advances at most 0.05 s per frame, so below 20 fps they drift apart.
// START test (frameEligible): over the last ~3 s of frames (at least 1 s of history) the MEDIAN raw frame time must be <= 0.048 s (a steady device of about 21 fps or more)
// and the time lost in the window (audio time - game time) must be <= 0.25 s (not in the middle of a stall); one hitch does not matter. A train that is not eligible is NOT
// given up: it keeps retrying every frame (like a clip that is not decoded yet; its synthesized roll plays meanwhile, the squeal waits as it does for the clip) and
// late-joins at the matching offset with the fade-in as soon as it is eligible. Only when the retry window closes (arrival: 7 s to the stop, departure: 10 s after its
// start) is the recording given up for that train (real-skip / dep-skip, why 'slow frames'). One real-wait / dep-wait is logged when a train first waits.
// A playing ARRIVAL bails out (0.4 s fade, synthesis takes over for the rest of that pass) when its scheduled stop and the stop predicted now differ by more than 0.35 s
// (real-bail); a playing DEPARTURE bails only below pace 0.6 (pace = game time / audio time over about 3 s; 0.6 s fade; dep-bail).
// TEST-ONLY query values: ?realpace=0 = never guard (needed for the stubbed / fast-stepped test harness, where the game clock runs faster than the audio clock);
// ?realpace=X (X > 0) only sets the departure bail pace to min(0.6, X); ?stallms=N makes every train see 'slow frames' for the first N ms of its start window.
const PACE_MIN = 0.97, ARR_BAIL = 0.35, DEP_BAIL_PACE = 0.6, MED_MAX = 0.048, LOSS_MAX = 0.25;
// frames = [[audio time, cumulative game time], ...] over the last ~3 s -> null (under 1 s of history) or { ok, med, loss }
export function frameEligible(a) {
  const n = a.length; if (n < 3) return null;
  const span = a[n - 1][0] - a[0][0]; if (span < 1) return null;
  const d = []; for (let i = 1; i < n; i++) d.push(a[i][0] - a[i - 1][0]);
  d.sort((x, y) => x - y); const med = d.length % 2 ? d[(d.length - 1) / 2] : (d[d.length / 2 - 1] + d[d.length / 2]) / 2;
  const loss = span - (a[n - 1][1] - a[0][1]);
  return { ok: med <= MED_MAX && loss <= LOSS_MAX, med, loss };
}
const MEL = { midosuji: 'mel:midosuji', sennichimae: 'mel:sennichimae' };
const V0 = 16, TB = 14; // fallback: m/s entry speed, braking time (s)
// v25: the new train sounds ("tw:" recipes, trainsfx.js) follow each line's real kinematics (timetable.js LINES). ?oldtrains plays the v24 sounds and
// logic exactly as they were (the old recipes are still in trainsfx.js).
const LK = { midosuji: 'm', sennichimae: 's', nankai: 'n' };
// v25 refit to the owner's marks (the v25 report, Part 1): the brake squeal is a long wandering sound (tw:squeal, SQUEAL_DUR s, = SQUEAL_DUR in trainsfx.js)
// that starts as the braking becomes audible and ENDS 3 to 6 s BEFORE the stop (per-train variant slot); the air hiss starts about 0.3 s after the stop.
const SQUEAL_DUR = 11.5;
const SQ_END = [4.5, 5.5, 3.5, 6.0, 5.0, 4.0];
// ?realtrain: a real Midosuji arrival (Morinomiya, assets/audio/train/, CREDITS.md) replaces the synthesized decel whine, squeal, roll, joints and air for that
// arrival. `stop` = seconds of content before the stop instant (the roll ends, the release clunk follows at +0.15 s); `gain` = level match to the synthesized arrival.
const REAL = { name: 'train_arrival_midosuji', stop: 22.85, gain: 0.78, lines: ['nankai', 'midosuji'], giveUp: 7 };   // gain: offline level match to the synthesized arrival (phone profile, stop-18 s .. stop+1.5 s)
// REAL.stop: seconds into the clip CONTENT (the file has a 0.25 s pad: file time = content + 0.25) at which the train comes to rest = the broadband clunk of the stop. In the cleaned file the clunk onset is at file 23.00 s and its peak 23.05 to 23.10 s, so 22.85 (file 23.10); the owner's ear mark "stopped" is file 23.24 s.
// v25 recorded DEPARTURE (Tokyo platform, Freesound 364875, CC0; assets/audio/train/, CREDITS.md): replaces the synthesized accel whine, roll and joints of the owner train
// from the moment it starts to move. gain per line = offline level match to the synthesized departure at the platform (phone profile, dep .. dep+20 s). The clip is
// DEP.dur s long (the last 2 s are faded out here on top of the file's own fade); giveUp = seconds after the start of the departure after which a clip that is
// still not ready is given up for that train (the synthesized accel whine then enters).
const DEP = { name: 'train_departure_tokyo', gain: { nankai: 0.55, midosuji: 0.89 }, dur: 25, fadeOut: 2, giveUp: 10 };
// v25: the sim keeps the doors shut for (closeLead - closeDur) s before the train moves (timetable.js door.closeLead: Nankai 6.0 s, Midosuji 4.4 s, Sennichimae 3.9 s);
// a real train lets its brakes off with a short hiss just before it moves. One tw:air at tr.dep - 0.1 s = 0.73 s before the first movement (the train moves from 0.63 s after its departure time, speed = accel x (tau - 0.6); tr.dep is known ahead), on the
// recorded departure and on the synthesized one alike (HISS_HOLD keeps the fx emitter open for its tail when the recording starts).
const REL_LEAD = 0.1, REL_GAIN = 0.32, REL_HOLD = 1.6;
const SQ_GAIN = 1.2;       // offline scene (350-1500 Hz): squeal power 3 to 6 dB above the roar, line contrast 23 dB (the real Morinomiya approach: 21 dB)
const OLD_NAMES = { decel: 'tr:vvvf:decel:0', accel: 'tr:vvvf:accel:0', roll: 'tr:roll', squeal: 'tr:squeal:0', air: 'tr:air:0', dopen: 'tr:doors:open', dclose: 'tr:doors:close', clacks: ['tr:joint:0'] };
export function trainNames(line, old = false) {
  if (old) return OLD_NAMES;
  const id = LK[line] ? line : 'midosuji', L = LINES[id], k = LK[id];
  return { decel: `tw:decel:${k}:0`, accel: `tw:accel:${k}:0`, roll: 'tw:roll', squeal: 'tw:squeal', air: 'tw:air', dopen: `tw:doors:open:${Math.round(L.door.openDur * 10)}`, dclose: `tw:doors:close:${Math.round(L.door.closeDur * 10)}`, clacks: ['tw:clack:0', 'tw:clack:1', 'tw:clack:2', 'tw:clack:3'] };
}
const kinOf = (line) => (LINES[LINES[line] ? line : 'midosuji']).kin;
const doorOf = (line) => (LINES[LINES[line] ? line : 'midosuji']).door;

export class Trains {
  constructor(sys) {
    this.old = params.has('oldtrains');
    // v25: the recorded arrival is the DEFAULT on the REAL lines; ?synthtrains = the refit synthesis only; ?oldtrains = v24. ?realtrain is accepted (no-op), and
    // ?realtrain=midosuji | =nankai | =nankai,midosuji restricts the lines. When the clip cannot be had (no manifest, ?noclips, missing file, decode error) `real` turns
    // itself off (see update()) and every arrival is the refit synthesis.
    this.realWant = !this.old && !params.has('synthtrains');
    this._realDead = false; this._depDead = false;
    const rp = params.get('realpace'); this.paceMin = (rp != null && rp !== '' && !isNaN(+rp)) ? Math.max(0, +rp) : PACE_MIN; this.guard = this.paceMin > 0;
    this._pcs = []; this._gt = 0;
    const sm = params.get('stallms'); this.stallMs = (sm != null && sm !== '' && !isNaN(+sm)) ? Math.max(0, +sm) : 0;   // test-only
    const rv = this.realWant ? String(params.get('realtrain') || '').split(',').map((x) => x.trim()).filter((x) => REAL.lines.includes(x)) : [];
    this.realLines = rv.length ? rv : REAL.lines;
    this.log = params.has('trainlog') ? [] : null;   // test hook: ?trainlog keeps every train one-shot from the very first frame in sys.trains.log
    this.sys = sys; this.mixer = sys.mixer; this.bank = sys.bank; this.ac = sys.mixer.ac; this.ctx = sys.ctx;
    this.trains = new Map(); // key -> state
    const ev = this.ctx.events;
    this.offs = [
      ev.on('train:approach', (e) => this.onApproach(e)),
      ev.on('train:arrive', (e) => this.onArrive(e)),
      ev.on('train:closing', (e) => this.onClosing(e)),
      ev.on('train:depart', (e) => this.onDepart(e)),
      ev.on('announce', (e) => this.onAnnounce(e)),
    ];
  }
  get real() { return this.realWant && !this._realDead; }
  get depReal() { return this.real && !this._depDead; }
  _isReal(line) { return this.real && this.realLines.includes(line); }
  get live() { const t = this.ctx.transit; return !!(t && Array.isArray(t.trains)); }
  dispose() { for (const f of this.offs) f(); }
  // v25: the shared set (roll, clacks, squeal, air, chimes) is fetched for any train with an emitter. The whines and door timings are NOT:
  // they are a near-field sound and are held for ONE line at a time, the line of the nearest in-range train (_claimLine).
  prefetch(tr) {
    if (this.old) { this.bank.want(['tr:roll', 'tr:vvvf:decel:0', 'tr:vvvf:accel:0', 'tr:squeal:0', 'tr:air:0', 'tr:doors:open', 'tr:doors:close', 'chime:door', 'tr:joint:0', 'bed:tunnel', 'chime:pa'], 6); return; }
    const n = trainNames(tr && tr.line);
    this.bank.want([n.roll, ...(this.real ? [] : [n.squeal]), n.air, ...n.clacks, 'chime:door', ...(this.real && !this._nearPlatform(tr) ? [] : ['bed:tunnel']), 'chime:pa'], 6);   // ?realtrain: the 2.9 MB tunnel bed only for a platform that is heard, and no squeal buffer until an audible train that is not on the recording asks for it (_fx)
    if (!this.live && tr && this._nearPlatform(tr)) this._claimLine(tr.line);   // fallback mode: no list of trains to rank
  }
  _fullSet(line) { if (!line) return []; const n = trainNames(line); return [n.decel, n.accel, n.dopen, n.dclose]; }
  _lineSet(line) { if (!line) return []; const n = trainNames(line); return this._isReal(line) ? [...(this.depReal ? [] : [n.accel]), n.dopen, n.dclose] : [n.decel, n.accel, n.dopen, n.dclose]; }
  // hold the whine + door buffers of exactly one line; release the previous line's at once (names shared between lines, e.g. the 2.0 s door, stay)
  _claimLine(line) {
    if (this.old || this.whineLine === line) return;
    const keep = new Set(this._lineSet(line));
    for (const k of this._fullSet(this.whineLine)) if (!keep.has(k)) this.bank.drop(k);   // (the full set: an on-demand fallback buffer is released with the line too)
    if (this.log) this.log.push({ t: +this.ac.currentTime.toFixed(2), name: 'whine-line', from: this.whineLine || null, to: line || null });
    this.whineLine = line;
    if (line) this.bank.want([...keep], 3);
  }
  // whine range: gain 0.9 x distance law 1/(1+(d/16)^1.4) x platform gate must stay >= 0.03 (0.9*lvl < 0.03 is inaudible): on the platform
  // (gate 1) that is d <= 177 m, on the concourse above (gate 0.2) d <= 50 m, elsewhere (gate 0) never. PSD / tunnel only lower it further.
  _whineRange(s, d) { return this._hears(s) * 0.9 / (1 + Math.pow(d / 16, 1.4)) >= 0.03; }
  // every decel / accel attempt of a train that matters, at most once a second per train (test hook: sys.trains.log)
  _attempt(s, kind, info) {
    if (!this.log) return;
    const now = this.ac.currentTime; s._att = s._att || {};
    if (now - (s._att[kind] || -9) < 1) return; s._att[kind] = now;
    this.log.push(Object.assign({ t: +now.toFixed(2), what: kind + '-attempt', train: s.key, slot: s.var.slot, v: +s.v.toFixed(2), ready: this.bank.has(s.nm[kind]), line: s.tr.line, whineLine: this.whineLine || null }, info));
  }
  track(e) {
    const t = e && e.track;
    if (t && typeof t === 'object' && t.rect) return t;
    let tr = LAYOUT.tracks.find(x => x.id === t);
    if (!tr && (t != null || e.trackNo != null)) { const no = e.trackNo ?? t; tr = LAYOUT.tracks.find(x => x.line === e.line && String(x.no) === String(no)); }
    if (!tr && e && e.platform) tr = LAYOUT.tracks.find(x => x.platform === e.platform && (!e.line || x.line === e.line));
    return tr || null;
  }
  // geometry: centre line, axis, stop position of the head, arrival direction
  geo(tr) {
    const [x0, z0, x1, z1] = tr.rect;
    const ax = tr.axis || 'z';
    const plat = LAYOUT.spaces.find(s => s.id === tr.platform);
    const pr = plat && plat.rect ? plat.rect : tr.rect;
    let lo = ax === 'z' ? pr[1] : pr[0], hi = ax === 'z' ? pr[3] : pr[2];
    const terminal = !!tr.terminal || tr.line === 'nankai';
    let dirIn = terminal ? -1 : (tr.heading || 1);
    let c = ax === 'z' ? (x0 + x1) / 2 : (z0 + z1) / 2;
    // prefer transit's own geometry if available
    try {
      const ti = this.ctx.transit && this.ctx.transit.trackInfo && this.ctx.transit.trackInfo(tr.id);
      if (ti) {
        if (ti.centre != null) c = ti.centre;
        if (ti.platformRange) { lo = Math.min(...ti.platformRange); hi = Math.max(...ti.platformRange); }
        if (ti.stopFront != null) dirIn = Math.abs(ti.stopFront - hi) < Math.abs(ti.stopFront - lo) ? 1 : -1;
      }
    } catch (e) { /* transit API changed */ }
    const stop = dirIn > 0 ? hi - 3 : lo + 3;
    const carLen = tr.line === 'nankai' ? 20 : 14;
    return { ax, c, dirIn, dirOut: terminal ? -dirIn : dirIn, stop, len: Math.min(200, hi - lo - 4), carLen, y: LEVELS[tr.level].y + 1.1, level: tr.level, lo, hi, terminal };
  }
  state(key, tr) {
    let s = this.trains.get(key);
    if (!s) { s = { key, tr, g: this.geo(tr), phase: 'idle', head: 0, v: 0, ems: null, seen: 0 }; s.nm = trainNames(tr.line, this.old); s.var = this._variant(key); this.trains.set(key, s); }
    return s;
  }
  // per-train character (v25): a slot 0..5 from the train id, never one that another live train holds, so two trains side by side differ.
  // slot -> whine / squeal pitch +-4 %, roll rate and loop start, which clack is first, joint spacing, chime detune +-1.5 %.
  _variant(key) {
    const used = new Set(); for (const o of this.trains.values()) if (o.var && o.phase !== 'gone') used.add(o.var.slot);
    let slot = hash(String(key)) % 6; for (let i = 0; i < 6 && used.has(slot); i++) slot = (slot + 1) % 6;
    const r = rng(hash('tv' + key));
    return { slot, rate: 1 + (slot - 2.5) * 0.016, rollRate: 1 + (((slot * 5) % 6) - 2.5) * 0.014, rollOff: slot * 1.3, lpK: 1 + (((slot * 7) % 6) - 2.5) * 0.03, chime: 1 + (slot - 2.5) * 0.006, r, jit: 1 };
  }
  _ensureEms(s) {
    if (s.ems) return s.ems;
    const p = { x: 0, y: s.g.y, z: 0 };
    // distance law is applied explicitly (see _render: level = dist × occlusion × PSD) so the dry path and the
    // reverb send fall away together; the panner only supplies direction (rolloff 0)
    const roll = this.mixer.emitter({ bus: 'sfx', pos: p, ref: 6, rolloff: 0, send: 0.55, lp: 600 });
    const motor = this.mixer.emitter({ bus: 'sfx', pos: p, ref: 5, rolloff: 0, send: 0.5, lp: 6000 });
    const fx = this.mixer.emitter({ bus: 'sfx', pos: p, ref: 4, rolloff: 0, send: 0.5 });
    const wind = this.mixer.emitter({ bus: 'ambience', pos: p, ref: 8, rolloff: 0.8, send: 0.6, lp: 200 });
    roll.fade(0, 0.01); motor.fade(0, 0.01); fx.fade(0, 0.01); wind.fade(0, 0.01);
    s.ems = { roll, motor, fx, wind };
    if (this._isReal(s.tr.line)) { s.ems.real = this.mixer.emitter({ bus: 'sfx', pos: p, ref: 6, rolloff: 0, send: 0.45 }); s.ems.real.fade(0, 0.01); s.ems.dep = this.mixer.emitter({ bus: 'sfx', pos: p, ref: 5, rolloff: 0, send: 0.5 }); s.ems.dep.fade(0, 0.01); }
    this.prefetch(s.tr);
    return s.ems;
  }
  // how audible this train's platform is from where the listener stands (zones.js): 1 on the platform, ~0.2 on the
  // concourse directly above it, 0 elsewhere. Everything a train makes (and its PA) is scaled by this.
  // seconds until the stop, from the live kinematics: braking = v / decel; before the braking starts, the constant-speed stretch is added from the distance left
  _tStop(s, K) {
    const tb = K.vIn / K.decel;
    if (s.v < K.vIn - 0.25) return s.v / K.decel;
    const db = K.vIn * K.vIn / (2 * K.decel), dist = Math.max(0, (s.g.stop - s.head) * s.g.dirIn);
    return tb + Math.max(0, dist - db) / K.vIn;
  }
  // ?realtrain: start the recorded arrival once the train is REAL.stop seconds from the stop (the clip's stop instant lands on the game's stop; the clip plays at a
  // per-train rate 0.97..1.03, so the stop instant is REAL.stop / rate into the playback). Not ready / not yet in range is NOT final: it is retried every frame until
  // the train is REAL.giveUp seconds from its stop; a late start enters the clip at the matching point with a 0.25 s fade-in and the synthesized squeal and
  // decel whine of this train are faded out over 0.25 s (see _render).
  _realArrival(s, K, now) {
    const clips = this.sys.clips; if (!clips) return;
    if (s.realOn || s.realSkip) return;
    if (this.realOwner !== s.key) {   // another train owns the recording: this one stays on the refit synthesis for its whole arrival (no swap in the middle)
      if (this.realOwner && s.inR && this._tStop(s, K) <= REAL.stop / (1 + (s.var.slot - 2.5) * 0.012) + 0.05) { s.realSkip = true; if (this.log) this.log.push({ t: +now.toFixed(2), name: 'real-skip', train: s.key, why: 'non-owner', owner: this.realOwner }); }
      return;
    }
    clips.wantLoop(REAL.name); this._realAsk = now;
    const tStop = this._tStop(s, K), rate = 1 + (s.var.slot - 2.5) * 0.012, T = REAL.stop / rate;
    if (tStop > T + 0.05) return;
    if (this.guard || this.stallMs) {
      const c = this._canStart(s, now);
      if (c.ok !== true) {
        if (c.ok === false && !s.realWait) { s.realWait = true; if (this.log) this.log.push({ t: +now.toFixed(2), name: 'real-wait', train: s.key, why: 'slow frames', tStop: +tStop.toFixed(2), ...c.info }); }
        if (tStop <= REAL.giveUp) { s.realSkip = true; s.vvvfOn = true; if (this.log) this.log.push({ t: +now.toFixed(2), name: 'real-skip', train: s.key, why: 'slow frames', tStop: +tStop.toFixed(2), ...(c.info || {}) }); }   // the refit synthesis plays the rest of this arrival (no decel whine in this mode; roll, squeal, hiss, doors do)
        return;
      }
    }
    const L = clips.peekLoop(REAL.name), inRange = s.inR && this._hears(s) > 0.5;
    if (!L || !inRange) {
      this._attempt(s, 'real', { tStop: +tStop.toFixed(2), ready: !!L, inRange: !!inRange, loop: clips.loopState(REAL.name) });
      if (tStop <= REAL.giveUp) { s.realSkip = true; s.vvvfOn = false;   // the refit synthesis takes over (decel whine enters at its matching point)
        if (this.log) this.log.push({ t: +now.toFixed(2), name: 'real-skip', train: s.key, tStop: +tStop.toFixed(2), ready: !!L, inRange: !!inRange }); }
      return;
    }
    const dly = Math.max(0, T - tStop), off = dly * rate, em = s.ems.real;
    if (dly > 0.3) { em.fade(0, 0.004); s.realIn = now; }
    const lag = dly > 0.3 ? 0.04 : 0;   // the fade-in start is 40 ms after this frame: enter 40 ms later in the clip so the stop instant still lands on the game's stop
    const wait = Math.max(0, tStop - T);   // the start gate is 50 ms wide: wait out the rest of it
    s.realSrc = em.oneShot(L.buf, { gain: 1, rate, offset: L.pad + off + lag * rate, when: now + lag + wait });
    s.realOn = true; s.realRate = rate; s.realG = Math.pow(10, ((s.var.slot * 5 % 6) - 2.5) * 0.6 / 20);   // +-1.5 dB per variant
    s.realClipStopAc = now + lag + wait + (REAL.stop - off - lag * rate) / rate;   // audio-clock time at which the clip's stop instant plays
    s.realStopAt = now + Math.max(0, tStop); s.realEndAt = now + (L.d + 0.5 - off) / rate + 1;
    if (this.log) this.log.push({ t: +now.toFixed(2), name: REAL.name, offset: +off.toFixed(2), tStop: +tStop.toFixed(2), rate: +rate.toFixed(3), gainDb: +(20 * Math.log10(s.realG)).toFixed(2), train: s.key, slot: s.var.slot, line: s.tr.line, bus: 'real', fadeIn: dly > 0.3, muteSynth: true, clipStopAc: +s.realClipStopAc.toFixed(3), predStopAc: +(now + Math.max(0, tStop)).toFixed(3) });
  }
  // a playing recorded arrival whose stop instant no longer matches the game's: fade it out over 0.4 s and hand the rest of the arrival to the synthesis
  // (squeal late-join if still due, roll, the hiss at the real stop; no extra buffer is held: a squeal / hiss buffer that is not loaded joins when ready, the decel whine is skipped)
  _realWatch(s, K, now) {
    if (!s.realOn || s.realBail || s.v < 0.05 || (s.phase !== 'approach' && s.phase !== 'arriving')) return;
    const err = (now + this._tStop(s, K)) - s.realClipStopAc;
    if (Math.abs(err) <= ARR_BAIL) return;
    s.realOn = false; s.realBail = true; s.realSkip = true; s.realOut = now; s.squealOn = false; s.airOn = false;
    try { if (s.realSrc) s.realSrc.stop(now + 0.6); } catch (e) { /* already ended */ }
    if (this.log) this.log.push({ t: +now.toFixed(2), name: 'real-bail', train: s.key, errMs: Math.round(err * 1000), pace: (() => { const p = this._pace(now); return p === null ? null : +p.toFixed(3); })(), tStop: +this._tStop(s, K).toFixed(2) });
  }
  _depWatch(s, now) {
    if (!s.depOn || s.depBail) return;
    const pc = this._pace(now); if (pc === null || pc >= Math.min(DEP_BAIL_PACE, this.paceMin)) return;
    s.depOn = false; s.depBail = true; s.depSkip = true; s.depOut = now;   // the synthesized roll returns (no accel whine buffer is loaded for it)
    try { if (s.depSrc) s.depSrc.stop(now + 1.2); } catch (e) { /* already ended */ }
    if (this.log) this.log.push({ t: +now.toFixed(2), name: 'dep-bail', train: s.key, pace: +pc.toFixed(3) });
  }
  // the recorded departure: starts when the train starts to move (offset = seconds since then when it is late: departSpeed = accel * (tau - 0.6)), 0.3 s fade-in,
  // one owner (the nearest in-range train of a REAL line that is departing); a clip that is not ready within DEP.giveUp s of the start is given up for this train.
  _depStart(s, K, now) {
    const clips = this.sys.clips; if (!clips) return;
    if (s.depOn || s.depSkip || this.depOwner !== s.key) return;
    clips.wantLoop(DEP.name);
    const tau = s.v > 0.1 ? s.v / K.accel + 0.6 : 0, rate = 1 + (s.var.slot - 2.5) * 0.012, L = clips.peekLoop(DEP.name), inRange = s.inR && this._hears(s) > 0.5;
    if (this.guard || this.stallMs) {
      const c = this._canStart(s, now);
      if (c.ok !== true) {
        if (c.ok === false && !s.depWait) { s.depWait = true; if (this.log) this.log.push({ t: +now.toFixed(2), name: 'dep-wait', train: s.key, why: 'slow frames', tau: +tau.toFixed(2), ...c.info }); }
        if (tau > DEP.giveUp) { s.depSkip = true; s.accelOn = true; if (this.log) this.log.push({ t: +now.toFixed(2), name: 'dep-skip', train: s.key, why: 'slow frames', tau: +tau.toFixed(2), ...(c.info || {}) }); }   // synthesized roll, no accel whine buffer
        return;
      }
    }
    if (!L || !inRange || tau * rate >= DEP.dur - DEP.fadeOut - 0.5) {
      this._attempt(s, 'dep', { tau: +tau.toFixed(2), ready: !!L, inRange: !!inRange, loop: clips.loopState(DEP.name) });
      if (tau * rate >= DEP.dur - DEP.fadeOut - 0.5) { s.depSkip = true; s.accelOn = true; if (this.log) this.log.push({ t: +now.toFixed(2), name: 'dep-skip', train: s.key, why: 'too late', tau: +tau.toFixed(2) }); return; }   // nothing of the clip is left to play; the accel whine of a train that long gone is not loaded for it
      if (tau > DEP.giveUp) { s.depSkip = true; s.accelOn = false; if (this.log) this.log.push({ t: +now.toFixed(2), name: 'dep-skip', train: s.key, tau: +tau.toFixed(2), ready: !!L, inRange: !!inRange }); }
      return;
    }
    const off = tau * rate, em = s.ems.dep;
    em.fade(0, 0.004); s.depIn = now;   // 0.3 s fade-in (see _render)
    s.depSrc = em.oneShot(L.buf, { gain: 1, rate, offset: L.pad + off, when: now + 0.04 });
    s.depOn = true; s.depRate = rate; s.depG = Math.pow(10, (((s.var.slot * 5 + 2) % 6 - 2.5) * 0.6) / 20);
    const left = (L.d - off) / rate; s.depEndAt = now + left + 0.5; s.depFadeAt = now + left - DEP.fadeOut;
    if (this.log) this.log.push({ t: +now.toFixed(2), name: DEP.name, offset: +off.toFixed(2), tau: +tau.toFixed(2), rate: +rate.toFixed(3), gainDb: +(20 * Math.log10(s.depG)).toFixed(2), train: s.key, slot: s.var.slot, line: s.tr.line, bus: 'dep', fadeIn: true, muteSynth: true, v: +s.v.toFixed(2) });
  }
  // seconds before the stop at which this train's squeal starts (never before the braking itself has started)
  _sqStart(s) { const K = kinOf(s.tr.line); return Math.min(SQ_END[s.var.slot % 6] + SQUEAL_DUR, K.vIn / K.decel - 0.3); }
  // air release: v24 = one puff at the stop; v25 = hiss 0.3 s after the stop, and on slots 0 and 3 a series (about 1.2 s apart, like the real Tsuruhashi trains)
  _air(s, g = 0.8) {
    if (this.old) return this._fx(s, s.nm.air, g);
    if (s.realOn) return true;   // the recorded arrival carries its own release hiss
    if (!this._fx(s, s.nm.air, g, 0.3)) return false;
    if (s.var.slot % 3 === 0) for (const [d, gg] of [[1.6, 0.5], [2.8, 0.4], [4.0, 0.33]]) this._fx(s, s.nm.air, gg, d, 'sfx', null, 0, 1.0);
    return true;
  }
  // train audio in the bank (tw, tr, tunnel bed, door chime) + the decoded recording, MB; cached for half a second
  _trainMB() {
    const t = this.ac.currentTime; if (this._mbAt !== undefined && t - this._mbAt < 0.5) return this._mb;
    let b = 0;
    for (const [k, v] of this.bank.cache) if (v && v.length && (k.startsWith('tw:') || k.startsWith('tr:') || k === 'bed:tunnel' || k === 'chime:door')) b += v.length * v.numberOfChannels * 4;
    for (const nm of [REAL.name, DEP.name]) { const c = this.sys.clips && this.sys.clips.peekLoop(nm); if (c && c.buf) b += c.buf.length * c.buf.numberOfChannels * 4; }
    this._mbAt = t; this._mb = b / 1048576; return this._mb;
  }
  _hears(s) {
    const L = this.sys.L; if (!L) return 0;
    if (s.plat === undefined) s.plat = LAYOUT.spaces.find(sp => sp.id === s.tr.platform) || null;
    return platformGain(s.plat, L);
  }
  _pgTr(tr) {
    const L = this.sys.L; if (!L || !tr) return 0;
    const sp = LAYOUT.spaces.find(x => x.id === tr.platform);
    return platformGain(sp, L);
  }
  _nearPlatform(tr) { return this._pgTr(tr) > 0.06; }
  // platform screen doors: closed -> the train in the tunnel is muffled; they open with the train doors
  _psd(s, now) {
    if (s.psdAt === undefined || now - s.psdAt > 0.2) {
      s.psdAt = now; let v = 1;
      try {
        const t = this.ctx.transit, info = t && t.trackInfo && t.trackInfo(s.tr.id);
        if (info && info.psd) { const st = t.trackState(s.tr.id); v = st && st.psdOpen != null ? Math.max(0.5, Math.min(1, 0.5 + 0.5 * st.psdOpen)) : 1; }
      } catch (e) { v = 1; }
      s.psdV = v;
    }
    return s.psdV;
  }
  _say(item) { if (this.sys.announcer) this.sys.announcer.say(item); }
  _plat(tr) { return LAYOUT.spaces.find(x => x.id === tr.platform) || null; }
  _fx(s, name, gain, delay = 0, bus = 'sfx', at = null, rate = 0, offset = 0) {
    if (!this.old && name.startsWith('tw:doors:') && s.tr.line !== this.whineLine) return true;   // door buffers belong to the held line only
    let buf = this.bank.peek(name);
    if (!buf && this.real && (name === s.nm.squeal || name === s.nm.air)) {
      // recorded-arrival mode keeps the squeal / hiss buffers out of memory until an AUDIBLE train that is not on the recording needs one; an inaudible train
      // just retries (the caller enters at the matching offset once it is audible), and the squeal (0.53 MB) is only fetched while train audio stays <= v24's 12.46 MB
      if (this._hears(s) < 0.1) return false;
      if (name === s.nm.squeal && !s.realSkip && !s.realBail && this._trainMB() + 0.53 > 12.46) {   // (a train whose recording was skipped / bailed / is not its owner always gets its squeal: that is the fallback)
         if (this.log && !s._sqCap) this.log.push({ t: +this.ac.currentTime.toFixed(2), name: 'squeal-capped', train: s.key, mb: +this._trainMB().toFixed(2) }); s._sqCap = true; return false; }
    }
    if (!buf) { this.bank.get(name, 2); return false; }
    const em = this._ensureEms(s).fx;
    let when = this.ac.currentTime + delay;
    if (this.real && offset > 0.3 && name === s.nm.squeal) { em.fade(0, 0.004); s.fxIn = this.ac.currentTime; when += 0.04; }   // late squeal: short fade-in, no click
    if (this.log) this.log.push({ t: +this.ac.currentTime.toFixed(2), name, offset: +offset.toFixed(2), gain: +(gain * this._hears(s)).toFixed(2), delay, train: s.key, slot: s.var && s.var.slot, rate: +(rate || 1).toFixed(3), bus: at || bus === 'voice' ? bus : 'sfx-em' });
    const rr = rate && !this.old ? { rate } : {};
    if (bus === 'voice' || at) this.mixer.play(buf, Object.assign({ bus, pos: at || em.pos || { x: 0, y: s.g.y, z: 0 }, gain: gain * (bus === 'voice' ? 1.2 : 1) * this._hears(s), send: 0.6, ref: 4, when, lp: this._hears(s) < 0.9 ? 500 : undefined }, rr));
    else em.oneShot(buf, Object.assign({ gain: gain * this._hears(s), when }, rr, offset > 0 ? { offset } : {}));
    return true;
  }
  // the motor one-shots (whines). old: exactly v24 (the decel `offset` was ignored by oneShot, so it is not passed any more: same sound).
  _motor(s, kind, offset = 0, when = null) {
    const name = s.nm[kind], b = this.bank.peek(name);
    if (!this.old && s.tr.line !== this.whineLine) return false;   // never fetches a whine for a line that is not the held one
    if (!b) { this.bank.get(name, 2); return false; }
    const em = this._ensureEms(s).motor;
    const gain = kind === 'decel' ? 0.9 : 0.95;
    const o = { gain };
    if (when != null) o.when = when;
    if (!this.old) {
      o.rate = s.var.rate; if (offset > 0) o.offset = offset;
      if (offset > 0.3) { em.fade(0, 0.004); s.motorIn = this.ac.currentTime; if (when == null) o.when = s.motorIn + 0.04; }   // late start: 0.15 s fade-in (see _render), no click
    }
    if (this.log) this.log.push({ t: +this.ac.currentTime.toFixed(2), name, gain, offset: +offset.toFixed(2), train: s.key, slot: s.var.slot, rate: +(o.rate || 1).toFixed(3), bus: 'motor' });
    em.oneShot(b, o);
    return true;
  }
  _key(e) { return e.trainId || (this.track(e) || {}).id; }

  // ---- events ---------------------------------------------------------------------
  onApproach(e) {
    const tr = this.track(e); if (!tr) return;
    this.prefetch(tr);
    if (this.live) return; // kinematics come from ctx.transit.trains; voice from 'announce'
    const s = this.state(this._key(e), tr);
    const now = this.ac.currentTime;
    const eta = Math.max(6, Math.min(90, e.etaSec != null ? +e.etaSec : (+e.eta > 0 && +e.eta < 6 ? +e.eta * 10 : +e.eta || 30)));
    s.phase = 'approach'; s.tStop = now + eta - 2.5; s.vvvfAt = s.tStop - (this.old ? 12.5 : kinOf(tr.line).vIn / kinOf(tr.line).decel); s.squealAt = s.tStop - (this.old ? 3.1 : this._sqStart(s)); s.airAt = s.tStop + (this.old ? 0.4 : 0);
    s.vvvfOn = s.squealOn = s.airOn = false; s.melodyDone = false;
    s.head = s.g.stop - s.g.dirIn * (V0 * TB / 2 + V0 * 10);
    this._ensureEms(s);
    if (!this._nearPlatform(tr)) return;
    if (tr.line !== 'nankai') {
      const mel = MEL[tr.line];
      const pg = this._pgTr(tr);
      if (mel) this.mixer.play(mel, { bus: 'voice', gain: 0.75 * pg, send: 0.9, wait: true, prio: 1 });
      const a = approach(tr);
      setTimeoutAudio(this.ac, 5.5, () => this._say({ kind: 'train', platform: this._plat(tr), parts: [{ lang: 'ja', text: a.ja }, { lang: 'en', text: a.en }] }));
    } else {
      const a = approach(tr);
      this._say({ kind: 'train', chime: 'pa', platform: this._plat(tr), parts: [{ lang: 'ja', text: a.ja }, { lang: 'en', text: a.en }] });
    }
  }
  onArrive(e) {
    const tr = this.track(e); if (!tr) return;
    const s = this.state(this._key(e), tr);
    const now = this.ac.currentTime;
    this._ensureEms(s);
    if (!this.live) {
      if (s.phase !== 'approach' || Math.abs(now - (s.tStop + 2.5)) > 6) this._fx(s, s.nm.air, 0.6);
      s.phase = 'stopped'; s.v = 0; s.head = s.g.stop;
    }
    if (e.initial) return; // train already standing when the game started
    // doors along the train (transit tells us where they are)
    const d = Array.isArray(e.doors) && e.doors.length ? this._nearestDoor(e.doors) : null;
    // v25: the door animation starts at this very event (transit.js _events 'arrive' = doorsOpenAt; open = ease(t / openDur)), so the sound starts now (v24: +0.1 s)
    this._fx(s, s.nm.dopen, 1.2, this.old ? 0.1 : 0, 'sfx', d, s.var.rate);
    if (tr.line !== 'nankai') this._fx(s, 'chime:door', 0.3, 0, 'voice', d, this.old ? 0 : s.var.chime);
    if (!this.live && this._nearPlatform(tr)) {
      const a = arrival(tr);
      setTimeoutAudio(this.ac, 1.5, () => this._say({ kind: 'station', platform: this._plat(tr), parts: [{ lang: 'ja', text: a.ja }, { lang: 'en', text: a.en }] }));
      const dwell = +e.dwell || 0;
      if (dwell > 14 && tr.line === 'nankai') setTimeoutAudio(this.ac, dwell - 12, () => this._melody(s));
    }
  }
  _nearestDoor(doors) {
    const L = this.sys.L; let best = doors[0], bd = 1e9;
    if (L) for (const d of doors) { const dd = Math.hypot(d.x - L.x, d.z - L.z); if (dd < bd) { bd = dd; best = d; } }
    return { x: best.x, y: (LEVELS[best.level] ? LEVELS[best.level].y : 0) + 1.2, z: best.z };
  }
  _melody(s) {
    if (s.melodyDone || !this._nearPlatform(s.tr)) return;
    s.melodyDone = true;
    this.mixer.play(s.tr.no % 2 ? 'mel:nankaiA' : 'mel:nankaiB', { bus: 'voice', gain: 0.8 * this._hears(s), send: 0.7, wait: true, prio: 1 });
    if (!this.live) { const d = departure(s.tr); this._say({ kind: 'train', platform: this._plat(s.tr), delay: 5, parts: [{ lang: 'ja', text: d.ja }, { lang: 'en', text: d.en }] }); }
  }
  onClosing(e) {
    const tr = this.track(e); if (!tr) return;
    const s = this.state(this._key(e), tr);
    this._ensureEms(s);
    s.closed = this.ac.currentTime;
    // v25: 'closing' = doorsCloseAt, the start of the close animation (closeDur 2.6 / 3.0 s): sound now, lock puff when it ends (v24: +0.2 s and +2.0 s)
    this._fx(s, s.nm.dclose, 1.2, this.old ? 0.2 : 0, 'sfx', null, s.var.rate);
    this._fx(s, s.nm.air, 0.3, this.old ? 2.0 : doorOf(tr.line).closeDur - 0.3);
    if (!this.live && this._nearPlatform(tr)) {
      this._fx(s, 'chime:door', 0.4, 0, 'voice');
      const d = doorsClosing();
      this._say({ kind: 'station', platform: this._plat(tr), parts: [{ lang: 'ja', text: d.ja }, { lang: 'en', text: d.en }] });
    }
  }
  onDepart(e) {
    const tr = this.track(e); if (!tr) return;
    const s = this.state(this._key(e), tr);
    this._ensureEms(s);
    if (!s.closed || this.ac.currentTime - s.closed > 30) this._fx(s, s.nm.dclose, 1.0, 0, 'sfx', null, s.var.rate); // no closing event seen
    s.closed = 0;
    if (this.live) return; // live kinematics pick up 'departing'
    if (tr.line === 'nankai' && !s.melodyDone) this._melody(s);
    s.phase = 'closing'; s.head = s.g.stop; s.v = 0;
    s.tMove = this.ac.currentTime + (e.moveIn != null ? +e.moveIn : 0.3);
    if (!this.old) { this._fx(s, s.nm.air, REL_GAIN, 0); s.hissUntil = this.ac.currentTime + REL_HOLD; }   // (no list of trains in this mode: the hiss goes with the departure event)
  }
  onAnnounce(e) {
    if (!e || !this.sys.announcer) return;
    const ja = firstSentences(e.textJa || e.ja, 'ja', 2), en = firstSentences(e.textEn || e.text, 'en', 2);
    const parts = [];
    if (ja) parts.push({ lang: 'ja', text: ja });
    if (en) parts.push({ lang: 'en', text: en });
    if (!parts.length) return;
    const L = this.sys.L; if (!L) return;
    // where is this PA audible? train lines belong to their platform: loud on it, faint on the concourse above, silent elsewhere
    const plat = platformOf(e);
    let pg = 1, gate = {};
    if (plat) { pg = platformGain(plat, L); gate = { platform: plat }; }
    else {
      const p = e.position || (e.x != null ? { x: e.x, y: e.y, z: e.z } : null);
      if (p) { gate = { pos: p, ref: 12, sameLevel: true }; pg = Math.min(1, 12 / Math.max(1, Math.hypot((p.x ?? L.x) - L.x, (p.z ?? L.z) - L.z))); }
    }
    if (pg < 0.06) return;
    const tr = this.track(e);
    // sound hints → melodies / chimes (scaled by how audible the platform is)
    let chime = 'pa';
    const snd = e.sound || '';
    if (snd === 'metro_approach') { chime = null; const mel = MEL[e.line]; if (mel) this.mixer.play(mel, { bus: 'voice', gain: 0.8 * pg, send: 0.9, wait: true, prio: 1 }); }
    else if (snd === 'metro_arrive') chime = null;
    else if (snd === 'metro_door_chime') { chime = null; if (tr) { const s = this.state(e.trainId || tr.id, tr); this._fx(s, 'chime:door', 0.45, 0, 'voice'); } }
    else if (snd === 'nankai_melody') { chime = null; if (tr) { const s = this.state(e.trainId || tr.id, tr); s.melodyDone = false; this._melodyOnly(s); } }
    const kind = e.kind === 'approach' || e.kind === 'depart' ? 'train' : e.kind === 'ambient' ? 'ambient' : 'station';
    // the HUD already subtitles 'announce' events → no caption from us
    this._say(Object.assign({ kind, chime, parts, gain: 1, caption: false, group: `${e.trainId || e.track}:${e.kind}`, delay: snd === 'metro_approach' ? 4.5 : snd === 'nankai_melody' ? 6 : 0 }, gate));
  }
  // the Nankai departure melody without the (fallback) spoken line: transit's own 'announce' speaks it
  _melodyOnly(s) {
    if (s.melodyDone || !this._nearPlatform(s.tr)) return;
    s.melodyDone = true;
    this.mixer.play(s.tr.no % 2 ? 'mel:nankaiA' : 'mel:nankaiB', { bus: 'voice', gain: 0.8 * this._hears(s), send: 0.7, wait: true, prio: 1 });
  }

  // ---- per frame --------------------------------------------------------------------
  // game time advanced / audio time elapsed over the last ~3 s; null until a full second of history exists
  _pace(now) {
    const a = this._pcs; if (a.length < 2) return null;
    const f = a[0]; if (now - f[0] < 1) return null;
    return (this._gt - f[1]) / (now - f[0]);
  }
  // can a recording start now? { ok, info } ; ok null = not enough history yet (wait silently)
  _canStart(s, now) {
    if (s._g0 == null) s._g0 = now;
    let ok = true, info = {};
    if (this.guard) { const e = frameEligible(this._pcs); if (e === null) return { ok: null }; ok = e.ok; info = { medMs: +(e.med * 1000).toFixed(1), loss: +e.loss.toFixed(3) }; }
    if (ok && this.stallMs && now - s._g0 < this.stallMs / 1000) { ok = false; info = { stall: true }; }
    return { ok, info };
  }
  update(dt) {
    {
      const t = this.ac.currentTime; this._gt += dt || 0; this._pcs.push([t, this._gt]);
      while (this._pcs.length > 2 && t - this._pcs[1][0] > 3) this._pcs.shift();
    }
    const L = this.sys.L; if (!L) return;
    const now = this.ac.currentTime;
    if (this.live) this._syncLive(now); else this._fallbackKinematics(now);
    for (const [key, s] of this.trains) {
      if (!s.ems) { if (s.phase === 'gone' || (this.live && now - s.seen > 5)) this.trains.delete(key); continue; }
      this._render(s, L, dt, now);
    }
    // the recording cannot be had (manifest failed, ?noclips, no such clip, fetch or decode error): switch to the refit synthesis for good, silently
    if (this.realWant && !this._realDead && now - (this._deadChk || -9) > 0.25) {
      this._deadChk = now;
      const c = this.sys.clips, st = c ? c.loopState(REAL.name) : 'missing';
      if (st === 'missing' || st === 'error') {
        this._realDead = true; this.realOwner = null; this.depOwner = null; if (c) c.dropLoop(DEP.name);   // the departure clip goes with it
        if (this.log) this.log.push({ t: +now.toFixed(2), name: 'real-off', why: st });
        const wl = this.whineLine; this.whineLine = null; if (wl) this._claimLine(wl);   // the decel whine buffer is held again
      }
    }
    // the departure recording alone cannot be had: the arrival stays on its recording, the departure is the synthesized accel whine (its buffer is held again)
    if (this.real && !this._depDead && now - (this._deadChk2 || -9) > 0.25) {
      this._deadChk2 = now;
      const c = this.sys.clips, st = c ? c.loopState(DEP.name) : 'missing';
      if (st === 'missing' || st === 'error') {
        this._depDead = true; this.depOwner = null;
        if (this.log) this.log.push({ t: +now.toFixed(2), name: 'dep-off', why: st });
        const wl = this.whineLine; this.whineLine = null; if (wl) this._claimLine(wl);
      }
    }
    // ?realtrain: preload the recording while the listener hears any platform of a REAL line (platformGain > 0.05), release it once nothing is playing or due and
    // the listener has been out of that range for 6 s (a 24 kHz decode is about 2.4 MB)
    if (this.real && this.sys.clips && now - (this._realChk || 0) > 0.25) {
      this._realChk = now;
      if (!this._realTracks) this._realTracks = LAYOUT.tracks.filter((t) => this._isReal(t.line));
      let near = false; for (const t of this._realTracks) if (this._pgTr(t) > 0.05) { near = true; break; }
      if (near) { this._realNear = now; this.sys.clips.wantLoop(REAL.name); if (this.depReal) this.sys.clips.wantLoop(DEP.name); }
      let busy = !!this.realOwner; for (const s of this.trains.values()) if (s.realOn && now < (s.realEndAt || 0)) busy = true;
      if (!busy && now - (this._realNear || 0) > 6 && this.sys.clips.loopState(REAL.name) === 'ready') { this.sys.clips.dropLoop(REAL.name); if (this.log) this.log.push({ t: +now.toFixed(2), name: 'real-drop' }); }
      let busyD = !!this.depOwner; for (const s of this.trains.values()) if (s.depOn && now < (s.depEndAt || 0)) busyD = true;
      if (!busyD && now - (this._realNear || 0) > 6 && this.sys.clips.loopState(DEP.name) === 'ready') { this.sys.clips.dropLoop(DEP.name); if (this.log) this.log.push({ t: +now.toFixed(2), name: 'dep-drop' }); }
    }
  }
  _syncLive(now) {
    const list = this.ctx.transit.trains;
    if (!this.old && this.sys.L) {
      // v25: rank the trains that are inside whine range; the nearest one's line owns the whine buffers
      let best = null, bd = 1e9, cur = null, cd = 1e9, rbest = null, rd = 1e9, dbest = null, dd = 1e9;
      for (const t of list) {
        const tr = this.track({ track: t.track, line: t.line, trackNo: t.trackNo, platform: t.platform }); if (!tr) continue;
        const s = this.state(t.id || t.track, tr);
        if (t.front != null) s.head = t.front;
        const d = this._distToTrain(s, this.sys.L);
        s.inR = this._whineRange(s, d);
        if (s.inR) { if (d < bd) { bd = d; best = s; } if (tr.line === this.whineLine && d < cd) { cd = d; cur = s; } }
        if (this.depReal && this._isReal(tr.line) && s.inR && t.state === 'departing' && !s.depSkip && !s.depDone && d < dd) { dd = d; dbest = s; }
        if (this.real && this._isReal(tr.line) && s.inR && (t.state === 'approach' || t.state === 'arriving') && !s.realSkip && !s.realDone && d < rd) { rd = d; rbest = s; }
      }
      if (this.real) {   // ONE train at a time plays the recording: the one that already has it, else the nearest in-range train of a REAL line
        const own = this.realOwner && this.trains.get(this.realOwner);
        // an owner the listener has walked away from (out of range) is released even while its clip still runs (silent), so the nearest train gets the recording
        const keep = own && own.ems && !own.realDone && !own.realSkip && own.inR && (own.phase === 'approach' || own.phase === 'arriving');   // the owner is released at its stop; its clip tail (thud, hiss, about 3 s) may overlap a train that starts within 22 s
        const nxt = keep ? own.key : (rbest ? rbest.key : null);
        if (this.log && nxt !== this.realOwner) this.log.push({ t: +now.toFixed(2), name: 'real-owner', train: nxt, from: this.realOwner });
        this.realOwner = nxt;
        // the departure owner is chosen the same way; it is a different emitter and a different recording, so an arrival owner and a departure owner may play together
        const dwn = this.depOwner && this.trains.get(this.depOwner);
        const dkeep = dwn && dwn.ems && !dwn.depDone && !dwn.depSkip && dwn.inR && dwn.phase === 'departing' && !(dwn.depOn && now > dwn.depEndAt);
        const dnx = dkeep ? dwn.key : (dbest ? dbest.key : null);
        if (this.log && dnx !== this.depOwner) this.log.push({ t: +now.toFixed(2), name: 'dep-owner', train: dnx, from: this.depOwner || null });
        this.depOwner = dnx;
      }
      if (best) { this._noR = 0; if (!(cur && cd <= bd + 15)) this._claimLine(best.tr.line); }
      else { this._noR = (this._noR || 0) + 1; if (this._noR > 240 && this.whineLine) this._claimLine(null); }   // about 4 s with nothing in range at 60 fps
    }
    for (const t of list) {
      const key = t.id || t.track;
      const tr = this.track({ track: t.track, line: t.line, trackNo: t.trackNo, platform: t.platform });
      if (!tr) continue;
      const s = this.state(key, tr);
      s.seen = now;
      const prev = s.phase;
      s.phase = t.state || 'stopped';
      if (!this.old && s.phase === 'closing' && !s.relDone && t.dep != null && this.ctx.transit && this.ctx.transit.now) {   // brake-release hiss: REL_LEAD s before its departure time (0.73 s before it moves)
        const tn = this.ctx.transit, rem = (t.dep - tn.now()) * (tn.RS || 1);
        if (rem <= REL_LEAD && rem > -0.1) { if (this._fx(s, s.nm.air, REL_GAIN, 0)) { s.relDone = true; s.hissUntil = now + REL_HOLD; if (this.log) this.log.push({ t: +now.toFixed(2), name: 'brake-release', train: s.key, inS: +rem.toFixed(2) }); } }
        else if (rem <= -0.1) s.relDone = true;
      }
      s.v = Math.abs(+t.speed || 0);
      if (this.log && s.realOn && !s.stopLogged && (s.v < 0.02 || s.phase === 'stopped' || s.phase === 'doors')) { s.stopLogged = true; this.log.push({ t: +now.toFixed(3), name: 'real-stop-seen', train: s.key, clipStopAc: +(s.realClipStopAc || 0).toFixed(3), errMs: Math.round((now - (s.realClipStopAc || 0)) * 1000), v: +s.v.toFixed(3), phase: s.phase }); }
      if (t.front != null) s.head = t.front;
      if (t.cars) s.g.len = Math.min(s.g.len + 60, t.cars * s.g.carLen);
      // only make noise for trains within earshot of the listener's track area
      const dAlong = this._distToTrain(s, this.sys.L);
      if (!s.ems && dAlong > 260) continue;
      this._ensureEms(s);
      if (this.old) {
      if (s.phase === 'arriving' && prev !== 'arriving' && !s.vvvfOn) {
        // regenerative braking: align the falling whine so it reaches zero at the stop
        s.vvvfOn = true;
        this._motor(s, 'decel');
      }
      if (s.phase === 'arriving' && s.v < 4.5 && !s.squealOn) { s.squealOn = true; this._fx(s, s.nm.squeal, 0.5); }
      if ((s.phase === 'stopped' || s.phase === 'doors') && prev === 'arriving' && !s.airOn) { s.airOn = true; this._fx(s, s.nm.air, 0.8); }
      if (s.phase === 'departing' && prev !== 'departing') {
        s.vvvfOn = s.squealOn = s.airOn = false;
        this._motor(s, 'accel');
      }
      } else {
        // v25: everything is keyed to the line's real kinematics (timetable.js): braking starts when the speed starts to fall below vIn, the whine
        // buffer is entered at the matching point (offset = (vIn - v) / decel), the squeal starts SQUEAL_S before the stop, the accel whine runs
        // until just before the train is out of sight.
        const K = kinOf(s.tr.line), braking = (s.phase === 'approach' || s.phase === 'arriving') && s.v > 0.3 && s.v < K.vIn - 0.25;
        const wOk = s.inR && s.tr.line === this.whineLine;   // whines: only the nearest in-range train's line
        const realLine = this._isReal(s.tr.line);
        if (realLine && (s.phase === 'approach' || s.phase === 'arriving') && s.v > 0.3) this._realArrival(s, K, now);
        if (realLine && this.depReal && s.phase === 'departing' && s.v > 0.02) this._depStart(s, K, now);
        if (this.guard && realLine) { if (s.realOn) this._realWatch(s, K, now); if (s.depOn) this._depWatch(s, now); }
        if (realLine && !s.realSkip) { s.vvvfOn = true; if (s.realOn) { s.squealOn = true; s.airOn = true; } }   // no synthesized decel whine ever on this line in ?realtrain
        // rule: a train in range that is braking and has no decel whine gets it as soon as the buffer is ready, at the matching point of the profile
        if (braking && !s.vvvfOn) {
          const off = (K.vIn - s.v) / K.decel;
          if (wOk) { this._attempt(s, 'decel', { offset: +off.toFixed(2), phase: s.phase }); if (this._motor(s, 'decel', off)) s.vvvfOn = true; }
          else this._attempt(s, 'decel', { offset: +off.toFixed(2), phase: s.phase, skip: s.inR ? 'other line holds the whines' : 'out of whine range' });
        }
        if (braking && !s.squealOn && !(this.real && this.realOwner === s.key && !s.realOn && !s.realSkip)) {   // the recording's owner waits for its clip (until giveUp) before the squeal is considered
          const T0 = this._sqStart(s), rem = s.v / K.decel;
          if (rem <= T0 + 0.05) { const off = Math.max(0, T0 - rem); if (off > SQUEAL_DUR - 1) s.squealOn = true; else if (this._fx(s, s.nm.squeal, SQ_GAIN, 0, 'sfx', null, s.var.rate, off)) s.squealOn = true; }
        }
        if ((s.phase === 'stopped' || s.phase === 'doors') && (prev === 'arriving' || prev === 'approach') && !s.airOn) { if (this._air(s)) s.airOn = true; }
        if (s.phase === 'departing' && prev !== 'departing') { s.vvvfOn = s.squealOn = s.airOn = false; s.accelOn = !!(s.depSkip && s.accelOn); s.realOn = false; s.realDone = true; }   // (a departure given up this very frame - too late / slow frames - stays silent: it must not fetch the 2.8 MB accel whine)
        // accel whine: from the departing transition, or as soon as the train is in range with the buffer ready; offset = time since departure
        // (departSpeed = accel * (tau - 0.6), so tau = v / accel + 0.6)
        if (realLine && this.depReal && s.phase === 'departing' && !s.depSkip) s.accelOn = true;   // no synthesized accel whine on the recorded departure
        if (s.phase === 'departing' && !s.accelOn) {
          const off = s.v > 0.1 ? s.v / K.accel + 0.6 : 0;
          if (wOk) { this._attempt(s, 'accel', { offset: +off.toFixed(2) }); if (this._motor(s, 'accel', off)) s.accelOn = true; }
        }
      }
      if (s.phase === 'approach' && prev !== 'approach') { s.vvvfOn = s.squealOn = s.airOn = s.accelOn = false; s.realOn = s.realSkip = s.realDone = s.stopLogged = s.depOn = s.depSkip = s.depDone = s.realBail = s.depBail = s.realWait = s.depWait = false; s._g0 = null; s.realOut = s.depOut = 0; s.relDone = false; s.hissUntil = 0; }
    }
    // trains that vanished from the list (gone out of the tunnel)
    for (const s of this.trains.values()) if (s.ems && now - s.seen > 1.5) s.phase = 'gone';
  }
  _distToTrain(s, L) {
    const g = s.g;
    const tail = s.head - g.dirIn * g.len;
    const a0 = Math.min(s.head, tail), a1 = Math.max(s.head, tail);
    const la = g.ax === 'z' ? L.z : L.x, lc = g.ax === 'z' ? L.x : L.z;
    const da = la < a0 ? a0 - la : la > a1 ? la - a1 : 0;
    return Math.hypot(da, lc - g.c);
  }
  _fallbackKinematics(now) {
    for (const s of this.trains.values()) {
      const g = s.g;
      if (s.phase === 'approach') {
        const tb0 = s.tStop - TB;
        if (now < tb0) { s.v = V0; s.head = g.stop - g.dirIn * (V0 * TB / 2 + V0 * (tb0 - now)); }
        else if (now < s.tStop) { const tt = s.tStop - now; s.v = V0 * tt / TB; s.head = g.stop - g.dirIn * (V0 / (2 * TB)) * tt * tt; }
        else { s.v = 0; s.head = g.stop; }
        if (!s.vvvfOn && now >= s.vvvfAt) { s.vvvfOn = true; this._motor(s, 'decel', 0, this.old ? s.vvvfAt : null); }
        if (!s.squealOn && now >= s.squealAt) { s.squealOn = true; this._fx(s, s.nm.squeal, this.old ? 0.5 : SQ_GAIN, 0, 'sfx', null, s.var.rate); }
        if (!s.airOn && now >= s.airAt) { s.airOn = true; this._air(s); }
      } else if (s.phase === 'closing' && now >= s.tMove) {
        s.phase = 'departing'; s.tLeave = now; s.vvvfOn = false;
        this._motor(s, 'accel');
      } else if (s.phase === 'departing') {
        const t = now - s.tLeave, vmax = V0 * 1.2, ta = vmax / 0.95;
        s.v = Math.min(vmax, 0.95 * t);
        s.head = g.stop + g.dirOut * (0.5 * 0.95 * Math.min(t, ta) ** 2 + (t > ta ? vmax * (t - ta) : 0));
        if (t > 40) s.phase = 'gone';
      }
    }
  }
  _render(s, L, dt, now) {
    const g = s.g;
    // nearest point on the train body to the listener (cars trail the head against the arrival direction)
    const tail = s.head - (this.live || s.phase !== 'departing' ? g.dirIn : g.dirOut) * g.len;
    const a0 = Math.min(s.head, tail), a1 = Math.max(s.head, tail);
    const la = g.ax === 'z' ? L.z : L.x;
    const along = Math.max(a0, Math.min(a1, la));
    const pos = g.ax === 'z' ? { x: g.c, y: g.y, z: along } : { x: along, y: g.y, z: g.c };
    const hear = this._hears(s);
    for (const k of ['roll', 'motor', 'fx', 'real', 'dep']) if (s.ems[k]) s.ems[k].setPos(pos.x, pos.y, pos.z);
    const realMute = !!(s.realOn || s.depOn);   // the recorded arrival replaces roll + joints (the synthesized ones fade out over 0.25 s when it starts)
    const synthMute = (!!s.realOn && now < (s.realStopAt || 0) + 0.3) || !!s.depOn, fxMute = (!!s.realOn && now < (s.realStopAt || 0) + 0.3) || (!!s.depOn && now >= (s.hissUntil || 0));   // and the synthesized squeal (fx emitter) and decel whine (motor emitter) until the stop
    const sp = Math.min(1.3, s.v / V0);
    // in the tunnel (beyond the platform ends) the train is a dark rumble; it brightens as it bursts in
    const dist = Math.hypot(pos.x - L.x, pos.z - L.z);
    const inTunnel = (a1 < g.lo - 3 || a0 > g.hi + 3) && !g.terminal ? 1 : 0;
    const open = Math.max(0, Math.min(1, 1 - (dist - 12) / 90)) * (inTunnel ? 0.45 : 1);
    // explicit level: distance law x where you stand (platform / elsewhere on the level) x platform screen
    // doors (closed doors mute a train that is still in the tunnel) x the tunnel itself
    const d3 = Math.max(1, Math.hypot(dist, pos.y - (L.y + 1.6)));
    const dl = 1 / (1 + Math.pow(d3 / 16, 1.4));
    const psd0 = this._psd(s, now), tun = inTunnel ? 0.6 : 1;
    const psd = 1 - (1 - psd0) * (inTunnel ? 1 : 0.4); // the glass only really hides a train that is still in the tunnel
    const lvl = dl * psd * tun * hear;   // hear = platform zone gate (zones.js): loud on the platform, faint above it, 0 elsewhere
    const muffled = hear < 0.9, lpK = (0.3 + 0.7 * hear) * (0.45 + 0.55 * psd);
    if (sp > 0.01 && !s.ems.roll.src) { const b = this.bank.peek(s.nm.roll); if (b) s.ems.roll.setLoop(b, this.old ? {} : { offset: s.var.rollOff }); }
    s.ems.roll.fade(realMute ? 0 : 2.6 * Math.pow(sp, !this.old && (s.phase === 'approach' || s.phase === 'arriving') ? 0.7 : 1.1) * lvl, 0.25);   // v25: the real approach holds its roar until about 9 s before the stop (sp^0.7), then steps down
    if (s.ems.dep) {   // the recorded departure: distance law x platform gate x PSD x tunnel (lvl), per-line gain, per-train +-1.5 dB; the last DEP.fadeOut s of the clip fade out
      const on = s.depOn && now < s.depEndAt, ending = now > s.depFadeAt;
      s.ems.dep.setLP(muffled ? 500 + 3000 * lpK : 18000, 0.3);
      s.ems.dep.fade(on && !ending ? lvl * (DEP.gain[s.tr.line] || 0.7) * (s.depG || 1) : 0, s.depOut ? 0.2 : (s.depIn && now - s.depIn < 0.6 ? 0.1 : (ending ? 0.6 : 0.3)));
    }
    if (s.ems.real) s.ems.real.fade(s.realOn ? this._hears(s) * REAL.gain * (s.realG || 1) : 0, s.realOut ? 0.13 : (s.realIn && now - s.realIn < 0.6 ? 0.08 : 0.3));
    const vr = this.old ? 1 : s.var.rollRate, vl = this.old ? 1 : s.var.lpK;   // v25: per-train roll pitch and brightness
    s.ems.roll.setRate((0.65 + 0.45 * sp) * vr, 0.25);
    s.ems.roll.setLP(Math.max(120, (muffled ? 250 : 220 + 3200 * sp * open) * (0.35 + 0.65 * lpK)) * vl, 0.2);
    s.ems.motor.setLP(Math.max(250, (muffled ? 400 : 700 + 5300 * open) * (0.3 + 0.7 * lpK)), 0.3);
    s.ems.motor.fade(synthMute ? 0 : lvl, synthMute ? 0.08 : (!this.old && s.motorIn && now - s.motorIn < 0.6 ? 0.05 : 0.3));
    s.ems.fx.setLP(muffled ? 500 + 3000 * lpK : 18000, 0.3);
    s.ems.fx.fade(fxMute ? 0 : lvl, fxMute || (s.fxIn && now - s.fxIn < 0.6) ? 0.08 : 0.3);   // (a recorded departure mutes the fx emitter once the brake-release hiss has run out)
    // tunnel wind push ahead of an arriving subway train
    if (!g.terminal) {
      const mouth = g.dirIn > 0 ? g.lo : g.hi;
      const wp = g.ax === 'z' ? { x: g.c, y: g.y + 1, z: mouth } : { x: mouth, y: g.y + 1, z: g.c };
      s.ems.wind.setPos(wp.x, wp.y, wp.z);
      let wg = 0;
      const arriving = s.phase === 'approach' || s.phase === 'arriving';
      if (arriving) { const out = g.dirIn > 0 ? mouth - s.head : s.head - mouth; wg = out > 0 ? Math.max(0, 1 - out / 220) : Math.max(0, 1 + out / 60); }
      if (s.phase === 'departing') { const out = g.dirOut > 0 ? tail - g.hi : g.lo - tail; wg = out > -40 && out < 120 ? 0.5 : 0; }
      if (wg > 0 && !s.ems.wind.src) { const b = this.bank.peek('bed:tunnel'); if (b) s.ems.wind.setLoop(b); else if (!this.old && wg > 0.06) this.bank.get('bed:tunnel', 6); }
      s.ems.wind.fade(wg * 0.75 * hear * (0.5 + 0.5 * psd), 1.2);
      s.ems.wind.setLP(160 + wg * 700, 1);
    }
    // rail joints (ta-tan) as bogies pass the listener's projection
    if (sp > 0.15 && la > a0 - 20 && la < a1 + 20 && !realMute) {
      if (this.old) {
        s.jointT = (s.jointT || 0) - dt * s.v / (g.carLen / 2);
        if (s.jointT <= 0) { s.jointT = 1; const b = this.bank.peek('tr:joint:0'); if (b) s.ems.roll.oneShot(b, { gain: (g.terminal ? 0.5 : 0.25) * sp, rate: 0.9 + sp * 0.2 }); }
      } else {
        // v25: a bogie crossing clacks only 7 times in 10 (welded rail), spacing jittered +-30 %, one of 4 clack sounds each time, and the second axle
        // of the bogie follows 2.1 m / v later (so the pair stretches as the train slows, like the real thing); body 90-400 Hz survives the phone's high-pass
        const V = s.var;
        s.jointT = (s.jointT || 0) - dt * s.v / (g.carLen / 2 * V.jit);
        if (s.jointT <= 0) {
          s.jointT = 1; V.jit = 0.75 + V.r() * 0.6;
          if (V.r() < 0.7) {
            const k1 = Math.floor(V.r() * 4), k2 = Math.floor(V.r() * 4), b1 = this.bank.peek(s.nm.clacks[k1]), b2 = this.bank.peek(s.nm.clacks[k2]);
            const gn = (g.terminal ? 0.5 : 0.25) * sp * (0.6 + 0.8 * V.r()), rt = (0.9 + sp * 0.2) * (0.95 + 0.1 * V.r());
            if (b1) { s.ems.roll.oneShot(b1, { gain: gn, rate: rt, when: now }); if (this.log) this.log.push({ t: +now.toFixed(2), name: s.nm.clacks[k1], gain: +(gn * lvl).toFixed(3), train: s.key, slot: V.slot, bus: 'roll' }); }
            if (b2) s.ems.roll.oneShot(b2, { gain: gn * 0.85, rate: rt, when: now + 2.1 / Math.max(2, s.v) });
          }
        }
      }
    }
    if (s.phase === 'gone') { for (const k in s.ems) s.ems[k].dispose(0.5); s.ems = null; s.vvvfOn = s.squealOn = s.airOn = false; s.realOn = false; s.depOn = false; s.depDone = true; }
  }
}

// schedule a callback at AudioContext time (works offline too: polled from update)
const _timers = [];
export function setTimeoutAudio(ac, delay, fn) { _timers.push({ ac, at: ac.currentTime + delay, fn }); }
export function pumpAudioTimers() {
  for (let i = _timers.length - 1; i >= 0; i--) {
    const t = _timers[i];
    if (t.ac.currentTime >= t.at) { _timers.splice(i, 1); try { t.fn(); } catch (e) { console.error('[audio] timer', e); } }
  }
}
