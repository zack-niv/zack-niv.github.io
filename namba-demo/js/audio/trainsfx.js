// =============================================================================
// Train sound synthesis (worker-safe).
//   vvvf(): traction inverter whine. Asynchronous PWM at a fixed carrier that
//     steps up in pitch (the iconic "musical" start), sidebands at fc ± 2·fm
//     spreading as the motor speeds up, then synchronous pulse modes whose
//     pitch rises with speed and drops at each mode change (15P → 9P → 5P →
//     3P → 1P), then motor magnetic tone. Decel = regenerative braking: the
//     same physics run with a falling speed profile.
//   roll(): wheel/rail roar loop; brakeSqueal(); airRelease(); doors().
// =============================================================================
import { TAU, rng, Biquad, white, pink, brown, smoothRandom, foldLoop, filt, normalize, addMode, clamp } from './dsp.js?v=9829112';
import { LINES } from '../world/transit/timetable.js?v=9829112';   // v25: per-line kinematics (vIn, decel, accel, vMax, door times) drive the new whine / door recipes

// speed profile → per-sample motor electrical frequency fm (Hz)
function inverterTone(sr, dur, fmAt, torqueAt, variant = 0) {
  const n = Math.floor(dur * sr), out = new Float32Array(n);
  const steps = variant === 1 ? [[0, 620], [4, 700], [8, 785], [12, 880], [16, 990]] : [[0, 740], [5, 830], [10, 932], [15, 1046], [20, 1175]];
  const syncModes = [[26, 15], [40, 9], [56, 5], [70, 3], [85, 1]];
  const ph = new Float64Array(8);
  for (let i = 0; i < n; i++) {
    const t = i / sr, fm = fmAt(t), tq = torqueAt(t);
    if (tq <= 0.001) { out[i] = 0; continue; }
    let fc, async = true;
    if (fm < syncModes[0][0]) { fc = steps[0][1]; for (const [th, f] of steps) if (fm >= th) fc = f; }
    else { async = false; let P = 15; for (const [th, p] of syncModes) if (fm >= th) P = p; fc = P * fm * (P === 1 ? 6 : 1); }
    const comps = async
      ? [[fc, 0.5], [fc + 2 * fm, 0.42], [fc - 2 * fm, 0.42], [fc + 4 * fm, 0.15], [fc - 4 * fm, 0.15], [2 * fc + fm, 0.18], [2 * fc - fm, 0.18], [6 * fm + 1, 0.12]]
      : [[fc, 0.55], [fc + 2 * fm, 0.25], [fc - 2 * fm, 0.25], [2 * fc, 0.12], [6 * fm + 1, 0.25], [12 * fm + 1, 0.08], [fc * 3, 0.05], [fm * 2 + 1, 0.05]];
    let s = 0;
    for (let k = 0; k < comps.length; k++) {
      const [f, a] = comps[k];
      if (f <= 0 || f > sr * 0.45) continue;
      ph[k] += f / sr; if (ph[k] > 1) ph[k] -= Math.floor(ph[k]);
      s += Math.sin(TAU * ph[k]) * a;
    }
    out[i] = s * tq;
  }
  return out;
}
export function vvvf(sr, mode = 'accel', variant = 0) {
  const dur = mode === 'accel' ? 16 : 14;
  // fm (Hz) vs time: accel ~ 3 km/h/s; decel brakes to a stop at the end
  const fmAt = mode === 'accel' ? (t) => Math.min(95, 6.2 * t * (1 - t / 60)) : (t) => Math.max(0, 70 * (1 - t / 12.5));
  const torqueAt = mode === 'accel' ? (t) => clamp(t / 0.4, 0, 1) * (t > 14 ? Math.max(0, 1 - (t - 14) / 1.5) : 1)
    : (t) => clamp(t / 0.5, 0, 1) * (t < 12.2 ? 0.8 : Math.max(0, 1 - (t - 12.2) / 0.3));
  const out = inverterTone(sr, dur, fmAt, torqueAt, variant);
  // the whine radiates from under-floor equipment: soften top, cut bottom
  filt(out, sr, ['highpass', 120, 0.7], ['lowpass', 5000, 0.7]);
  return normalize(out, 0.7);
}
// wheel/rail roar (loop) — runtime modulates rate/filter/gain with speed
export function roll(sr, seconds = 8) {
  const r = rng(700);
  const n = Math.floor(seconds * sr), m = Math.floor(0.4 * sr);
  const L = new Float32Array(n + m), R = new Float32Array(n + m);
  for (const ch of [L, R]) {
    const a = filt(pink(n + m, r), sr, ['lowpass', 1400, 0.6], ['peaking', 380, 1, 5]);
    const b = filt(brown(n + m, r), sr, ['lowpass', 180, 0.7]);
    const hiss = filt(white(n + m, r), sr, ['bandpass', 3200, 1.5]);
    const g = smoothRandom(n + m, sr, 3, r);
    for (let i = 0; i < n + m; i++) ch[i] = a[i] * 0.6 + b[i] * 0.9 + hiss[i] * 0.05 * (0.6 + 0.4 * g[i]);
  }
  const out = [foldLoop(L, sr, n, 0.4), foldLoop(R, sr, n, 0.4)];
  let p = 0; for (const c of out) for (let i = 0; i < c.length; i++) p = Math.max(p, Math.abs(c[i]));
  for (const c of out) for (let i = 0; i < c.length; i++) c[i] *= 0.7 / p;
  return out;
}
// one bogie crossing a rail joint: "ta-tan" (two axles 2.1 m apart @ ~12 m/s)
export function joint(sr, seed = 0) {
  const r = rng(710 + seed);
  const out = new Float32Array(Math.floor(0.6 * sr));
  for (const o of [0, 0.17]) {
    const s = Math.floor(o * sr);
    addMode(out, sr, s, 62 + r() * 8, 0.06, 0.8); addMode(out, sr, s, 180 + r() * 20, 0.03, 0.4);
    addMode(out, sr, s, 1100 + r() * 200, 0.006, 0.15); addMode(out, sr, s, 2700, 0.004, 0.08);
  }
  return normalize(out, 0.7);
}
// brake squeal at the last metres before the stop
export function brakeSqueal(sr, seed = 0) {
  const r = rng(720 + seed);
  const dur = 3.0, n = Math.floor(dur * sr), out = new Float32Array(n);
  const f0 = 2900 + r() * 900;
  const wob = smoothRandom(n, sr, 6, r);
  const fr = filt(pink(n, r), sr, ['bandpass', 1600, 0.6]);
  let ph = 0, ph2 = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const env = Math.min(1, t / 0.6) * (t < 2.4 ? 1 : Math.max(0, 1 - (t - 2.4) / 0.25)) * (0.6 + 0.4 * wob[i]);
    ph += f0 * (1 + 0.006 * wob[i] - 0.03 * t / dur) / sr; ph2 += f0 * 1.51 / sr;
    out[i] = (Math.sin(TAU * ph) * 0.5 + Math.sin(TAU * ph * 2) * 0.12 + Math.sin(TAU * ph2) * 0.08 * env) * env * env + fr[i] * 0.1 * Math.min(1, t / 0.3) * (t < 2.5 ? 1 : 0.2);
  }
  return normalize(out, 0.6);
}
// pneumatic release after the stop: "pshhhh"
export function airRelease(sr, seed = 0) {
  const r = rng(730 + seed);
  const dur = 1.8, n = Math.floor(dur * sr), out = new Float32Array(n);
  const hp = new Biquad('highpass', 1500, 0.7, 0, sr), pk = new Biquad('peaking', 4500, 0.8, 4, sr);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const env = Math.min(1, t / 0.008) * Math.exp(-t / 0.42) + (t < 0.05 ? 0.4 * (1 - t / 0.05) : 0);
    out[i] = pk.tick(hp.tick(r() * 2 - 1)) * env;
  }
  addMode(out, sr, 0, 95, 0.08, 0.5); // valve thump
  return normalize(out, 0.6);
}
// doors sliding open/closed (many doors along the train blur into one)
export function doors(sr, open = true) {
  const r = rng(open ? 740 : 741);
  const dur = 2.2, n = Math.floor(dur * sr), out = new Float32Array(n);
  const lp = new Biquad('lowpass', 900, 0.7, 0, sr), bp = new Biquad('bandpass', 3000, 0.8, 0, sr);
  const travel = 0.9;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const mv = t > 0.15 && t < 0.15 + travel ? Math.sin(Math.PI * (t - 0.15) / travel) : 0;
    const w = r() * 2 - 1;
    out[i] = lp.tick(w) * mv * 0.6 + bp.tick(w) * mv * 0.06;
  }
  // pneumatic hiss at start, thunk at end (several doors, slightly spread)
  for (let k = 0; k < 5; k++) {
    const s = Math.floor((0.15 + travel + k * 0.025 + r() * 0.02) * sr);
    addMode(out, sr, s, open ? 140 : 110, 0.05, 0.5 / (1 + k * 0.4)); addMode(out, sr, s, 700, 0.015, 0.2 / (1 + k * 0.4));
    if (!open) addMode(out, sr, s + Math.floor(0.03 * sr), 260, 0.03, 0.25);
  }
  const hp = new Biquad('highpass', 2000, 0.7, 0, sr);
  for (let i = 0; i < 0.35 * sr; i++) out[i] += hp.tick(r() * 2 - 1) * 0.25 * Math.exp(-i / (0.12 * sr));
  return normalize(out, 0.6);
}
// train auxiliary power hum (parked trains at the terminal: SIV + compressor)
export function auxHum(sr, seconds = 8) {
  const r = rng(750);
  const n = Math.floor(seconds * sr), out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    out[i] = Math.sin(TAU * 360 * t) * 0.15 + Math.sin(TAU * 720 * t) * 0.06 + Math.sin(TAU * 1080 * t) * 0.03 + Math.sin(TAU * 60 * t) * 0.1;
  }
  const nz = foldLoop(filt(pink(n + Math.floor(0.3 * sr), r), sr, ['lowpass', 600, 0.6]), sr, n, 0.3);
  for (let i = 0; i < n; i++) out[i] += nz[i] * 0.3;
  return normalize(out, 0.5);
}


// =============================================================================
// v25 "tw" family (the old recipes above stay untouched: ?oldtrains plays them exactly as before).
// Why: the old whine was 8 pure sines (75 dB above its surroundings, a real one stands ~21 dB over), identical for every train, with a
// pitch ramp that ignored the real speed; the squeal was one sine; the doors were 5 hits from one noise stream. These are rendered at
// 24 kHz (everything here is band-limited under 6.5 kHz) and follow js/world/transit/timetable.js kinematics (LINES).
// Measurements and the prototype they come from: see the v25 audio report (src/synth2.mjs there).
// =============================================================================
const SINT = new Float32Array(4097);
for (let i = 0; i <= 4096; i++) SINT[i] = Math.sin(TAU * i / 4096);
function slowRand(n, sr, rate, r) {      // like smoothRandom, linear segments (no per-sample cosine): ~5x cheaper, plenty for wander / shimmer
  const out = new Float32Array(n), step = Math.max(1, Math.floor(sr / rate));
  let a = r() * 2 - 1, b = r() * 2 - 1;
  for (let i = 0; i < n; i++) { const k = i % step; if (k === 0 && i > 0) { a = b; b = r() * 2 - 1; } out[i] = a + (b - a) * (k / step); }
  return out;
}
const sinT = (ph) => { const x = ph * 4096, i = x | 0, f = x - i; return SINT[i] + (SINT[i + 1] - SINT[i]) * f; };   // ph in [0,1)

// speed -> inverter whine. profile { dur, v(t) m/s, tq(t) 0..1 }; fm = v * 70/16.7 as in the old recipe.
function whine2(sr, { dur, v, tq, seed = 1, carrierScale = 1, cars = 2, level = 0.28, noise = 3 }) {
  const r = rng(1000 + seed * 17);
  const n = Math.floor(dur * sr), out = new Float32Array(n);
  const steps = [[0, 740], [5, 830], [10, 932], [15, 1046], [20, 1175]].map(([a, f]) => [a, f * carrierScale]);
  const sync = [[26, 15], [40, 9], [56, 5], [70, 3], [85, 1]];
  const NC = 7;
  const car = [];
  for (let c = 0; c < cars; c++) car.push({
    ph: new Float64Array(NC).map(() => r()), det: 1 + (r() - 0.5) * 0.007,      // random phases, +-0.35 % detune between cars
    jit: slowRand(n, sr, 4 + r() * 5, r), amp: slowRand(n, sr, 2 + r() * 3, r), path: 0.55 + 0.45 * r(),
  });
  const skirt = white(n, r), grit = pink(n, r);
  const sk = new Biquad('bandpass', 1000, 4, 0, sr), gl = new Biquad('lowpass', 700, 0.7, 0, sr);
  let fcSm = steps[0][1], glide = 0, prevF = fcSm;
  const comps = new Float64Array(NC * 2);
  for (let i = 0; i < n; i++) {
    const t = i / sr, vv = v(t), q = tq(t);
    if (q <= 0.001) continue;
    const fm = vv * 70 / 16.7;
    let fc, asyncMode = true;
    if (fm < sync[0][0]) { fc = steps[0][1]; for (const [th, f] of steps) if (fm >= th) fc = f; }
    else { asyncMode = false; let P = 15; for (const [th, p] of sync) if (fm >= th) P = p; fc = P * fm * (P === 1 ? 6 : 1); }
    if (Math.abs(fc - prevF) > 3) { glide = 0.06 * sr; prevF = fc; }          // a step changes over ~60 ms: the inverter retunes, nothing clicks
    fcSm += (fc - fcSm) * (glide > 0 ? 1 / Math.max(1, glide--) : 1);
    if (asyncMode) { comps[0] = fcSm; comps[1] = 0.5; comps[2] = fcSm + 2 * fm; comps[3] = 0.42; comps[4] = fcSm - 2 * fm; comps[5] = 0.42; comps[6] = fcSm + 4 * fm; comps[7] = 0.15; comps[8] = fcSm - 4 * fm; comps[9] = 0.15; comps[10] = 2 * fcSm + fm; comps[11] = 0.2; comps[12] = 6 * fm + 1; comps[13] = 0.14; }
    else { comps[0] = fcSm; comps[1] = 0.55; comps[2] = fcSm + 2 * fm; comps[3] = 0.25; comps[4] = fcSm - 2 * fm; comps[5] = 0.25; comps[6] = 2 * fcSm; comps[7] = 0.15; comps[8] = 6 * fm + 1; comps[9] = 0.28; comps[10] = 12 * fm + 1; comps[11] = 0.1; comps[12] = 3 * fcSm; comps[13] = 0.06; }
    let s = 0;
    for (let c = 0; c < cars; c++) {
      const C = car[c], jt = 1 + 0.0018 * C.jit[i], sh = 0.7 + 0.3 * C.amp[i];
      let cs = 0;
      for (let k = 0; k < NC; k++) {
        const f = comps[2 * k] * C.det * jt; if (f <= 0 || f > sr * 0.45) continue;
        let ph = C.ph[k] + f / sr; ph -= Math.floor(ph); C.ph[k] = ph;
        cs += sinT(ph) * comps[2 * k + 1];
      }
      s += cs * sh * C.path;
    }
    s /= cars;
    if ((i & 63) === 0) { sk.set('bandpass', clamp(fcSm, 200, sr * 0.4), 4); gl.set('lowpass', 350 + 20 * fm, 0.7); }
    const nz = sk.tick(skirt[i]) * 0.9 + gl.tick(grit[i]) * (0.35 + 0.5 * vv / 16.7);
    out[i] = (s + nz * 0.55 * noise) * q;                                        // tonal lines sit INSIDE noise
  }
  filt(out, sr, ['highpass', 130, 0.7], ['peaking', 850, 1.0, 4], ['peaking', 1900, 1.2, 3], ['lowpass', 5200, 0.7]);
  return normalize(out, level);
}
const LKEY = { m: 'midosuji', s: 'sennichimae', n: 'nankai' };
const LSCALE = { midosuji: 1, sennichimae: 1.04, nankai: 0.88 };      // each line's fleet has its own carrier table
export const TW_REGEN_CUT = 2.2;                                      // m/s (~8 km/h): below this the electric brake is gone and the air brake takes over
// decel: t = 0 is the moment speed starts to fall from vIn. Buffer length = vIn / decel.
export const TW_MOTOR_FADE = [9, 6.5];   // seconds before the stop: the motor sound starts to fade / is gone (owner's marks 5.8 to 12 s; real clips: roar down 10 dB by 6 s)
export function whineDecel(sr, lk) {
  const k = LINES[LKEY[lk]].kin, tb = k.vIn / k.decel, f0 = tb - TW_MOTOR_FADE[0], f1 = tb - TW_MOTOR_FADE[1];
  return whine2(sr, { dur: tb, v: (t) => Math.max(0, k.vIn - k.decel * t), tq: (t) => clamp(t / 0.6, 0, 1) * 0.85 * (t < f0 ? 1 : Math.max(0, 1 - (t - f0) / (f1 - f0))) , seed: lk.charCodeAt(0), carrierScale: LSCALE[LKEY[lk]] });
}
// accel: t = 0 is the 'departing' state; speed follows timetable.js departSpeed (0.6 s lag, then accel); power is cut at vMax and the whine coasts out
// over 3 s, so the motor is audible until just before the train leaves view (old: cut at 15.5 s, 13 s before the train is gone).
export function whineAccel(sr, lk) {
  const k = LINES[LKEY[lk]].kin, ta = 0.6 + k.vMax / k.accel, dur = ta + 3.4;
  const v = (t) => (t < 0.6 ? 0 : Math.min(k.vMax, k.accel * (t - 0.6)));
  const tq = (t) => clamp(t / 0.5, 0, 1) * (1 - 0.35 * clamp(v(t) / k.vMax, 0, 1)) * (t < ta ? 1 : Math.max(0, 1 - (t - ta) / 3));
  return whine2(sr, { dur, v, tq, seed: lk.charCodeAt(0) + 5, carrierScale: LSCALE[LKEY[lk]] });
}
// wheel/rail roar loop (stereo, 8 s like the old one). Body sits at 150-900 Hz (old: 74 % of the energy under 150 Hz, which a phone throws away).
export function roll2(sr, seconds = 8) {
  const r = rng(2000 + 13), n = Math.floor(seconds * sr), m = Math.floor(0.5 * sr), N = n + m;
  const chans = [];
  for (let c = 0; c < 1; c++) {            // one channel is synthesized; the other is the same loop rotated by 37 % (periodic, so still seamless): half the work
    const boom = filt(brown(N, r), sr, ['lowpass', 160, 0.7]), mid = filt(pink(N, r), sr, ['bandpass', 240, 0.8]);
    const roar = filt(pink(N, r), sr, ['bandpass', 520, 0.9]), roar2 = filt(pink(N, r), sr, ['bandpass', 880, 1.1]);
    const grind = filt(white(N, r), sr, ['bandpass', 1900, 1.3]), hiss = filt(white(N, r), sr, ['highpass', 3500, 0.7]), corr = filt(white(N, r), sr, ['bandpass', 300, 8]);
    const g1 = slowRand(N, sr, 0.7, r), g2 = slowRand(N, sr, 1.9, r), g3 = slowRand(N, sr, 5, r), g4 = slowRand(N, sr, 0.35, r);
    const ch = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const bog = 1 + 0.18 * Math.sin(TAU * 3.4 * i / sr + g1[i] * 2);                 // bogies passing: slow irregular beat
      ch[i] = boom[i] * (0.3 + 0.15 * g4[i]) + mid[i] * 0.9 * (0.7 + 0.3 * g2[i]) + roar[i] * 0.55 * (0.7 + 0.3 * g1[i]) * bog + roar2[i] * 0.35 * (0.7 + 0.3 * g2[i])
            + grind[i] * 0.16 * (0.5 + 0.5 * g2[i]) + hiss[i] * 0.05 * (0.6 + 0.4 * g3[i]) + corr[i] * 0.9 * Math.max(0, 0.4 + 0.6 * g4[i]);
    }
    chans.push(foldLoop(ch, sr, n, 0.5));
  }
  { const L = chans[0], sh = Math.floor(0.37 * n), R = new Float32Array(n); for (let i = 0; i < n; i++) R[i] = L[(i + sh) % n]; chans.push(R); }
  let p = 0; for (const c of chans) for (let i = 0; i < c.length; i++) p = Math.max(p, Math.abs(c[i]));
  for (const c of chans) for (let i = 0; i < c.length; i++) c[i] *= 0.7 / p;
  return chans;
}
// ONE axle hit; trains.js plays the second axle of the bogie 2.1 m / v later and skips some (welded rail). Body at 90-400 Hz so it survives a phone.
export function clack2(sr, k = 0) {
  const r = rng(3000 + k * 31), out = new Float32Array(Math.floor(0.5 * sr));
  addMode(out, sr, 0, 95 + r() * 35, 0.05 + r() * 0.03, 0.9); addMode(out, sr, 0, 210 + r() * 90, 0.035, 0.6);
  addMode(out, sr, 0, 420 + r() * 200, 0.012, 0.3); addMode(out, sr, 0, 1200 + r() * 700, 0.006, 0.18); addMode(out, sr, 0, 2600 + r() * 900, 0.003, 0.1);
  const tick = filt(white(Math.floor(0.03 * sr), r), sr, ['bandpass', 1800 + r() * 1500, 1.4]);
  for (let i = 0; i < tick.length; i++) out[i] += tick[i] * 0.5 * Math.exp(-i / (0.006 * sr));
  return normalize(out, 0.7);
}
// brake squeal: noise-excited resonators, stick-slip gating, glides down, release clunk at the end. Exactly `dur` long; trains.js starts it `dur` before the stop.
// v25 refit to the owner's marks + measurements of real Osaka Metro arrivals (see the v25 report, "Part 1"): the "brake squeal" is not a short pure
// tone at the stop. It is a CLUSTER of 4-5 close lines (8-30 Hz apart: several wheels squealing together, so it beats and chorus-wanders) around
// 450-950 Hz, riding on the roar (a line sits +15..+25 dB over its local floor; line power ~ the roar power in 350-1500 Hz), rising about 20 % over the
// first 40 % of its length and falling to about 0.65 of the start by its end, 10-15 s long, ending 3-6 s BEFORE the stop. Weak 2nd partial (-12 dB).
export const SQUEAL_DUR = 11.5;
export function squeal2(sr, dur = SQUEAL_DUR) {
  const r = rng(4007), n = Math.floor(dur * sr), out = new Float32Array(n);
  const NL = 5, off = [-0.022, -0.010, 0, 0.013, 0.027], amp = [1, 0.8, 0.9, 0.7, 0.55];
  const common = slowRand(n, sr, 0.4, r), exc = pink(n, r);
  const lines = off.map((d, k) => ({ d, a: amp[k], w: slowRand(n, sr, 0.7 + 0.2 * k, r), am: slowRand(n, sr, 0.35 + 0.17 * k, r), ph: r(), ph2: r(), h2: k === 0 || k === 2 ? 0.25 : 0.06 }));
  const bq = new Biquad('bandpass', 700, 0.7, 0, sr), bq2 = new Biquad('lowpass', 1500, 0.7, 0, sr);
  let ph = new Float64Array(NL), ph2 = new Float64Array(NL);
  for (let i = 0; i < n; i++) {
    const t = i / sr, u = t / dur;
    const arch = u < 0.4 ? 0.2 * Math.sin(Math.PI * 0.5 * u / 0.4) : 0.2 - 0.55 * Math.pow((u - 0.4) / 0.6, 1.4);
    const f0 = 640 * (1 + arch + 0.05 * common[i]);
    let s = 0;
    for (let k = 0; k < NL; k++) {
      const L = lines[k], f = f0 * (1 + L.d + 0.012 * L.w[i]);
      ph[k] = (ph[k] + f / sr) % 1; ph2[k] = (ph2[k] + 2 * f / sr) % 1;
      const g = L.a * Math.max(0.1, 0.62 + 0.45 * L.am[i]);                 // each line swells and drops on its own: the sound is never one steady tone
      s += g * (sinT(ph[k]) + L.h2 * sinT(ph2[k]));
    }
    if ((i & 63) === 0) bq.set('bandpass', f0 * 1.05, 0.7);
    const env = Math.min(1, t / 1.8) * (t < dur - 2.4 ? 1 : Math.max(0, (dur - t) / 2.4)) * (0.85 + 0.15 * common[i]);
    out[i] = (s * 0.22 + bq2.tick(bq.tick(exc[i] * 6)) * 0.45) * env;
  }
  return normalize(out, 0.6);
}
export function air2(sr, seconds = 2.4) {
  const r = rng(5011), n = Math.floor(seconds * sr), out = new Float32Array(n);
  const nz = white(n, r), bp = new Biquad('bandpass', 5500, 0.8, 0, sr), hp = new Biquad('highpass', 1200, 0.7, 0, sr), flut = smoothRandom(n, sr, 14, r);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    if ((i & 31) === 0) bp.set('bandpass', 6200 - 2800 * Math.min(1, t / 2.2), 0.8);
    out[i] = hp.tick(bp.tick(nz[i])) * Math.min(1, t / 0.015) * Math.exp(-t / 0.62) * (0.75 + 0.25 * flut[i]) * 2.4;
  }
  for (let k = 0; k < 4; k++) {
    const s = Math.floor((0.7 + k * 0.45 + r() * 0.3) * sr), d = Math.floor((0.08 + r() * 0.1) * sr);
    const pf = filt(white(d, r), sr, ['bandpass', 2800 + r() * 2500, 1]);
    for (let i = 0; i < d && s + i < n; i++) out[s + i] += pf[i] * 0.5 * Math.exp(-i / (0.35 * d)) * Math.pow(0.7, k);
  }
  addMode(out, sr, 0, 85 + r() * 25, 0.08, 0.45); addMode(out, sr, Math.floor(0.03 * sr), 210 + r() * 60, 0.03, 0.2);
  return normalize(out, 0.55);
}
// doors: 8 independent doors. `anim` = the visual door animation length (LINES[..].door.openDur / closeDur): every slide starts inside the first
// third of it and every end-stop thunk lands by its end, so the sound is over when the animation is.
// v25 (owner: "suddenly loud at its end"): the 8 thunks used to land together in the last 12 % of `anim` at 0.28..0.58 and, since the global peak sat on them, the slide
// body was scaled down around them: the last 0.5 s was up to 8 dB louder than the body and rose by 10..17 dB in 50 ms. Now each door stops anywhere between 0.5 and
// 1.0 x anim (the last thunk still lands by the end of the animation), the thunks are 0.16..0.30 (3 to 6 dB under the slide peaks), and the buffer is levelled on the
// slide body (loudest 50 ms -18 to -20 dBFS before the game's gain; was -16..-21 depending on the variant). A shared low rumble (door engines / seals) runs under the
// last end-stops so the final thunk lands on it and not on silence (largest 50 ms rise in the last 0.5 s: 1 to 4 dB; was 7 to 17 dB).
const HOLD = 0.5, BED = 1.0;
export function doors2(sr, open, anim) {
  const r = rng(6000 + (open ? 0 : 1) + Math.round(anim * 10)), seconds = anim + 1.6, n = Math.floor(seconds * sr), out = new Float32Array(n);
  let endMax = 0;
  for (let d = 0; d < 8; d++) {
    const t0 = anim * (0.08 + 0.3 * r()), travel = Math.max(0.5, anim * (0.5 + 0.5 * r()) - t0), f0 = 500 + r() * 900, g = 0.35 + 0.4 * r();
    const s0 = Math.floor(t0 * sr), len = Math.floor(travel * sr);
    const nz = white(len, r), lp = new Biquad('lowpass', f0, 0.7, 0, sr), bp = new Biquad('bandpass', 1700 + r() * 1400, 1.2, 0, sr), rat = smoothRandom(len, sr, 22, r);
    for (let i = 0; i < len && s0 + i < n; i++) {
      const u = i / len, mv = Math.max(Math.sin(Math.PI * Math.pow(u, open ? 0.8 : 1.25)), HOLD * u * u);   // (the slide runs on until the door meets its stop: the thunk then lands on it instead of on silence)
      out[s0 + i] += (lp.tick(nz[i]) * 0.8 + bp.tick(nz[i]) * 0.12 * (0.5 + 0.5 * rat[i])) * mv * g * 0.9;
    }
    const se = s0 + len, amp = 0.16 + 0.14 * r(); endMax = Math.max(endMax, se);
    addMode(out, sr, se, (open ? 120 : 95) + r() * 90, 0.045 + r() * 0.03, amp); addMode(out, sr, se, 620 + r() * 500, 0.012, amp * 0.4);
    if (!open) addMode(out, sr, se + Math.floor(0.045 * sr), 240 + r() * 120, 0.03, amp * 0.5);
    const hs = filt(white(Math.floor(0.22 * sr), r), sr, ['highpass', 2200 + r() * 800, 0.7]);
    for (let i = 0; i < hs.length && s0 + i < n; i++) out[s0 + i] += hs[i] * 0.12 * Math.exp(-i / (0.07 * sr));
  }
  {   // the shared low rumble of the door engines / seals: it runs from the first slides to just past the last end-stop, so that thunk lands on it and not on silence
    const bs = Math.floor(anim * 0.12 * sr), be = Math.min(n, endMax + Math.floor(0.12 * sr)), bn = filt(white(be - bs, r), sr, ['lowpass', 420, 0.7]);
    for (let i = 0; i < be - bs; i++) out[bs + i] += bn[i] * BED * Math.min(1, i / (0.35 * sr)) * (bs + i < endMax ? 1 : Math.exp(-(bs + i - endMax) / (0.05 * sr)));
  }
  return normalize(out, 0.36);
}
