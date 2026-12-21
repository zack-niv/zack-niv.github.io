// =============================================================================
// Mixer: buses, master limiter, convolution reverb with crossfaded acoustic
// spaces, listener sync, positional emitters with occlusion filters, and
// one-shot playback. Works with an AudioContext or OfflineAudioContext.
//
//   source → [emitter.input] → lowpass(occlusion) → panner → bus.dry ─┐
//                                         └→ send ──────→ bus.wet ─→ reverb → master
//   bus.dry/bus.wet share the bus volume (setVolume scales both).
// =============================================================================
export const BUSES = ['music', 'sfx', 'voice', 'ambience', 'ui'];
// v11 (feedback 5, "ambience is still too high to hear the platform / area announcements"): a fixed trim under the user's
// sliders. The beds and the mall music sit further back so that the PA (chime + the recorded voice lines) is the clearest thing
// in the soundscape. The slider still goes from silence to its old maximum minus this trim.
export const BUS_TRIM = { ambience: 0.5, music: 0.56 };   // -6 dB, -5 dB
// v13 (Zack on a phone: "it lacks the ambience ... footsteps are not heard"): the phone profile (setProfile) lifts the mix
// +7 dB ahead of the glue compressor / limiter, and the beds and your steps further on their buses (the beds are what a
// phone loses most; the PA chime is already loud). Desktop is untouched.
export const PHONE_MAKEUP = 2.24;                                                       // +7 dB
export const PHONE_TRIM = { ambience: 1.5, music: 1.26, sfx: 1.5, ui: 1, voice: 0.89 };   // +3.5, +2, +3.5, 0, -1 dB (v13 critic: steps keep their desktop balance over the beds)

export class Mixer {
  constructor(ac, bank) {
    this.ac = ac; this.bank = bank;
    const master = this.master = ac.createGain();
    master.gain.value = 0.9;
    // gentle glue + safety limiter
    const comp = this.comp = ac.createDynamicsCompressor();
    comp.threshold.value = -10; comp.knee.value = 8; comp.ratio.value = 6; comp.attack.value = 0.004; comp.release.value = 0.22;
    const lim = this.lim = ac.createDynamicsCompressor();
    lim.threshold.value = -2; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.08;
    master.connect(comp); comp.connect(lim); lim.connect(ac.destination);
    this.profile = 'desktop';
    // reverb
    this.verbIn = ac.createGain();
    this.verbOut = ac.createGain(); this.verbOut.gain.value = 1;
    const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 110; // keep the tail out of the mud
    this.verbIn.connect(hp);
    this.slots = [0, 1].map(() => {
      const conv = ac.createConvolver(); conv.normalize = false;
      const g = ac.createGain(); g.gain.value = 0;
      hp.connect(conv); conv.connect(g); g.connect(this.verbOut);
      return { conv, g, key: null };
    });
    this.verbOut.connect(master);
    this.active = 0; this.acoustic = null; this._wantAcoustic = null;
    // buses
    this.bus = {};
    for (const name of BUSES) {
      const dry = ac.createGain(), wet = ac.createGain(), vol = ac.createGain();
      const wetDuck = ac.createGain();   // announcer ducking acts on dry.gain and wetDuck.gain (bus volume lives on vol / wet)
      dry.connect(vol); vol.connect(master);
      wet.connect(wetDuck); wetDuck.connect(this.verbIn);
      this.bus[name] = { dry, wet, wetDuck, vol, level: 1 };
    }
    this.volumes = { master: 1, music: 1, sfx: 1, voice: 1, ambience: 1, ui: 1 };
    this.listener = ac.listener;
    this._lp = { x: 0, y: 0, z: 0 };
    this.liveOneShots = 0;
    this.hrtf = true;             // HRTF for nearby point sources (off on low quality)
    this.emitters = new Set();   // positional emitters (for distance-dependent reverb sends)
  }
  // Reverberant energy falls off much more slowly than the direct sound, but a
  // source far down a tunnel or across the complex must not excite *your* room
  // at full level. 1 within ~2.5×ref, then ∝ d^-0.8.
  wetFalloff(x, y, z, ref = 2) {
    const d = Math.hypot(x - this._lp.x, y - this._lp.y, z - this._lp.z);
    const k = ref * 2.5;
    return d <= k ? 1 : Math.pow(k / d, 0.8);
  }
  get now() { return this.ac.currentTime; }

  // ---- output profile (v13) ---------------------------------------------------------
  // 'phone': a phone's own speaker reproduces almost nothing below ~300 Hz, and the whole mix was mastered for headphones
  // / desktop speakers (the platform bed measured -38 dBFS RMS, -40 in the 350 Hz-9 kHz band a phone plays; the tunnel bed
  // loses 26 dB there, distant trains 24 dB). So on phones and tablets: cut the sub-bass a phone cannot play (it only eats
  // compressor headroom), give the lows harmonics a small speaker CAN play (rumble, tunnels, trains: "virtual bass"), add a
  // little presence, and raise the whole mix into the glue compressor / limiter. 'desktop' = the old chain, untouched.
  setProfile(name) {
    if (name !== 'phone' || this.profile === 'phone') return;
    this.profile = 'phone';
    const ac = this.ac;
    const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 85; hp.Q.value = 0.6;
    const pres = ac.createBiquadFilter(); pres.type = 'peaking'; pres.frequency.value = 2600; pres.Q.value = 0.8; pres.gain.value = 2.5;
    const makeup = this.makeup = ac.createGain(); makeup.gain.value = PHONE_MAKEUP;
    // harmonics of the lows: < 220 Hz, rectified (octave up), kept to 160-900 Hz, mixed in ~10 dB under the lows
    const exLp = ac.createBiquadFilter(); exLp.type = 'lowpass'; exLp.frequency.value = 220; exLp.Q.value = 0.7;
    const exDrive = ac.createGain(); exDrive.gain.value = 3;
    const sh = ac.createWaveShaper(); sh.curve = harmonicCurve(); sh.oversample = 'none';
    const exHp = ac.createBiquadFilter(); exHp.type = 'highpass'; exHp.frequency.value = 160; exHp.Q.value = 0.7;
    const exLp2 = ac.createBiquadFilter(); exLp2.type = 'lowpass'; exLp2.frequency.value = 900; exLp2.Q.value = 0.7;
    const exG = ac.createGain(); exG.gain.value = 0.3;
    try { this.master.disconnect(); } catch (e) { /* not connected */ }
    this.master.connect(hp); hp.connect(pres); pres.connect(makeup); makeup.connect(this.comp);
    this.master.connect(exLp); exLp.connect(exDrive); exDrive.connect(sh); sh.connect(exHp); exHp.connect(exLp2); exLp2.connect(exG); exG.connect(makeup);
    // a hotter mix into the same glue settings would pump the beds down at every footstep: a higher, softer glue
    this.comp.threshold.value = -6; this.comp.ratio.value = 4; this.comp.knee.value = 6;
    this._phone = { hp, pres, makeup, exG };
  }

  // ---- volumes (perceptual: v^2) -------------------------------------------------
  setVolume(bus, v) {
    v = Math.max(0, Math.min(1, +v || 0));
    this.volumes[bus] = v;
    const g = v * v * (BUS_TRIM[bus] ?? 1) * (this.profile === 'phone' ? PHONE_TRIM[bus] ?? 1 : 1);
    const t = this.now;
    if (bus === 'master') { this.master.gain.setTargetAtTime(0.9 * g, t, 0.05); return; }
    const b = this.bus[bus]; if (!b) return;
    b.vol.gain.setTargetAtTime(g, t, 0.05);
    b.wet.gain.setTargetAtTime(g, t, 0.05);
    if (bus === 'sfx') { this.setVolume('ui', v); }
  }

  // ---- acoustics -----------------------------------------------------------------
  setAcoustic(key, fade = 1.6) {
    if (key === this._wantAcoustic) return;
    this._wantAcoustic = key;
    this.bank.get('ir:' + key, 1).then((buf) => {
      if (this._wantAcoustic !== key) return; // superseded meanwhile
      const cur = this.slots[this.active];
      if (cur.key === key) return;
      const nxt = this.slots[1 - this.active];
      const t = this.now;
      try { nxt.conv.buffer = buf; } catch (e) { console.warn('[audio] convolver', e.message); return; }
      nxt.key = key;
      nxt.g.gain.cancelScheduledValues(t); cur.g.gain.cancelScheduledValues(t);
      nxt.g.gain.setValueAtTime(nxt.g.gain.value, t); cur.g.gain.setValueAtTime(cur.g.gain.value, t);
      nxt.g.gain.linearRampToValueAtTime(1, t + fade);
      cur.g.gain.linearRampToValueAtTime(0, t + fade);
      this.active = 1 - this.active;
      this.acoustic = key;
      // free the old convolver's CPU once it is silent
      const old = cur, oldKey = cur.key;
      if (this._freeTimer) clearTimeout(this._freeTimer);
      if (typeof setTimeout !== 'undefined' && this.ac instanceof (globalThis.AudioContext || Object)) {
        this._freeTimer = setTimeout(() => { if (this.slots[this.active] !== old && old.key === oldKey) { try { old.conv.buffer = null; } catch (e) { /* some browsers refuse null */ } old.key = null; } }, (fade + 4.5) * 1000);
      }
    }).catch(() => {});
  }

  // ---- listener --------------------------------------------------------------------
  setListener(px, py, pz, fx, fy, fz, ux = 0, uy = 1, uz = 0) {
    // camera matrices can be non-finite for a frame (teleport / zero-size resize): keep the last good pose
    if (!(Number.isFinite(px) && Number.isFinite(py) && Number.isFinite(pz) && Number.isFinite(fx) && Number.isFinite(fy) && Number.isFinite(fz) && Number.isFinite(ux) && Number.isFinite(uy) && Number.isFinite(uz))) return;
    const L = this.listener, t = this.now;
    this._lp.x = px; this._lp.y = py; this._lp.z = pz;
    if (L.positionX) {
      L.positionX.setValueAtTime(px, t); L.positionY.setValueAtTime(py, t); L.positionZ.setValueAtTime(pz, t);
      L.forwardX.setValueAtTime(fx, t); L.forwardY.setValueAtTime(fy, t); L.forwardZ.setValueAtTime(fz, t);
      L.upX.setValueAtTime(ux, t); L.upY.setValueAtTime(uy, t); L.upZ.setValueAtTime(uz, t);
    } else {
      L.setPosition(px, py, pz); L.setOrientation(fx, fy, fz, ux, uy, uz);
    }
    for (const em of this.emitters) em._updateSend();
  }

  // ---- emitters --------------------------------------------------------------------
  emitter(opts = {}) { return new Emitter(this, opts); }

  // Play a one-shot. buf: AudioBuffer or recipe name (skipped if not yet synthesized,
  // unless opts.wait). opts: bus, gain, rate, when, send, pos {x,y,z} | pan, lp, hrtf, ref, loop, wetOnly (reverb only)
  play(buf, opts = {}) {
    if (typeof buf === 'string') {
      const b = this.bank.peek(buf);
      if (!b) {
        const p = this.bank.get(buf, opts.prio ?? 3);
        if (opts.wait) return p.then((bb) => this.play(bb, opts)).catch(() => null);
        return null;
      }
      buf = b;
    }
    if (this.liveOneShots > 48 && !opts.force) return null; // voice cap
    const ac = this.ac;
    const src = ac.createBufferSource();
    src.buffer = buf;
    if (opts.rate) src.playbackRate.value = opts.rate;
    if (opts.loop) src.loop = true;
    const g = ac.createGain(); g.gain.value = opts.gain ?? 1;
    src.connect(g);
    let tail = g;
    let lpf = null, sendG = null;
    if (opts.lp) { const f = lpf = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = opts.lp; f.Q.value = 0.6; tail.connect(f); tail = f; }
    if (opts.hp) { const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = opts.hp; f.Q.value = 0.6; tail.connect(f); tail = f; }
    const bus = this.bus[opts.bus || 'sfx'];
    let out = tail;
    if (opts.pos) {
      const p = ac.createPanner();
      p.panningModel = opts.hrtf && this.hrtf ? 'HRTF' : 'equalpower';
      p.distanceModel = 'inverse'; p.refDistance = opts.ref ?? 2; p.rolloffFactor = opts.rolloff ?? 1; p.maxDistance = 400;
      setPannerPos(p, opts.pos.x, opts.pos.y, opts.pos.z, ac.currentTime);
      tail.connect(p); out = p;
    } else if (opts.pan) {
      const sp = ac.createStereoPanner(); sp.pan.value = opts.pan; tail.connect(sp); out = sp;
    }
    if (!opts.wetOnly) out.connect(bus.dry);
    if (opts.send) { const s = sendG = ac.createGain(); s.gain.value = opts.send * (opts.pos ? this.wetFalloff(opts.pos.x, opts.pos.y, opts.pos.z, opts.ref ?? 2) : 1); tail.connect(s); s.connect(bus.wet); }
    const when = opts.when ?? ac.currentTime;
    src.start(when, opts.offset || 0);
    if (opts.duration) src.stop(when + opts.duration);
    this.liveOneShots++;
    src.onended = () => { this.liveOneShots--; try { src.disconnect(); g.disconnect(); out.disconnect(); tail.disconnect(); } catch (e) { /* already */ } };
    // v20: lpf / send are the low-pass and the reverb-send gain (null when not asked for), so a caller can follow the listener while a long clip plays
    return { src, gain: g, lpf, send: sendG, panner: opts.pos ? out : null, stop: (t = 0.05) => { try { g.gain.setTargetAtTime(0, ac.currentTime, t); src.stop(ac.currentTime + t * 6); } catch (e) { /* stopped */ } } };
  }
}

// full-wave rectifier with a soft top: a low tone in, its octave (and even harmonics) out, at a level proportional to the
// input (no threshold, so a quiet rumble gets its harmonics too) and no fundamental; the DC goes in the high-pass after it
function harmonicCurve(n = 1025) {
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(1.5 * Math.abs(x)) / Math.tanh(1.5); }
  return c;
}

export function setPannerPos(p, x, y, z, t) {
  if (!(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z))) return; // a NaN position would throw in setValueAtTime
  if (p.positionX) { p.positionX.setValueAtTime(x, t); p.positionY.setValueAtTime(y, t); p.positionZ.setValueAtTime(z, t); }
  else p.setPosition(x, y, z);
}

// A positional (or 2-D) sound source with occlusion filter and reverb send.
// Holds at most one looping AudioBufferSourceNode at a time (setLoop).
export class Emitter {
  constructor(mixer, { bus = 'sfx', pos = null, hrtf = false, ref = 2, rolloff = 1, send = 0.3, gain = 1, pan = 0, lp = 20000 } = {}) {
    const ac = this.ac = mixer.ac;
    this.mixer = mixer;
    this.input = ac.createGain(); this.input.gain.value = 0;
    this.filter = ac.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.frequency.value = lp; this.filter.Q.value = 0.5;
    this.input.connect(this.filter);
    const b = mixer.bus[bus];
    if (pos) {
      const p = this.panner = ac.createPanner();
      p.panningModel = hrtf && mixer.hrtf ? 'HRTF' : 'equalpower';
      p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = rolloff; p.maxDistance = 500;
      this.filter.connect(p); p.connect(b.dry);
      this.setPos(pos.x, pos.y, pos.z);
    } else if (pan) {
      this.stereo = ac.createStereoPanner(); this.stereo.pan.value = pan;
      this.filter.connect(this.stereo); this.stereo.connect(b.dry);
    } else this.filter.connect(b.dry);
    this.send = ac.createGain(); this.send.gain.value = send;
    this.filter.connect(this.send); this.send.connect(b.wet);
    this.sendBase = send; this.ref = ref; this._wf = 1;
    if (pos) { mixer.emitters.add(this); this._updateSend(true); }
    this.gainTarget = gain; this.level = 0;
    this.src = null; this.buffer = null;
    this.alive = true;
    this.pos = pos ? { ...pos } : null;
  }
  setPos(x, y, z) { if (!this.panner) return; this.pos = { x, y, z }; setPannerPos(this.panner, x, y, z, this.ac.currentTime); }
  _updateSend(force = false) {
    if (!this.pos) return;
    const wf = this.mixer.wetFalloff(this.pos.x, this.pos.y, this.pos.z, this.ref);
    if (force || Math.abs(wf - this._wf) > 0.04 * Math.max(wf, 0.05)) { this._wf = wf; this.send.gain.setTargetAtTime(this.sendBase * wf, this.ac.currentTime, force ? 0.005 : 0.08); }
  }
  rampPos(x, y, z, dt) {
    if (!this.panner) return; this.pos = { x, y, z };
    const p = this.panner, t = this.ac.currentTime;
    if (p.positionX) { p.positionX.linearRampToValueAtTime(x, t + dt); p.positionY.linearRampToValueAtTime(y, t + dt); p.positionZ.linearRampToValueAtTime(z, t + dt); }
    else p.setPosition(x, y, z);
  }
  // fade level (linear gain) with time-constant tc
  fade(v, tc = 0.4) { this.level = v; this.input.gain.setTargetAtTime(v, this.ac.currentTime, tc); }
  setLP(f, tc = 0.15) { this.filter.frequency.setTargetAtTime(Math.max(60, Math.min(20000, f)), this.ac.currentTime, tc); }
  setSend(v, tc = 0.3) { this.sendBase = v; this.send.gain.setTargetAtTime(v * this._wf, this.ac.currentTime, tc); }
  setRate(r, tc = 0.2) { if (this.src) this.src.playbackRate.setTargetAtTime(r, this.ac.currentTime, tc); }
  // start a looping buffer (crossfades from the previous one)
  // v20: loopStart / loopEnd (seconds) bound the repeat for the recorded crowd loops (clips.js: pad .. pad + d); offset is then absolute
  setLoop(buf, { offset = null, rate = 1, loopStart = null, loopEnd = null } = {}) {
    if (!buf || buf === this.buffer) return;
    const ac = this.ac;
    const old = this.src, oldG = this._srcG;
    const src = ac.createBufferSource(); src.buffer = buf; src.loop = true; src.playbackRate.value = rate;
    if (loopEnd != null && loopEnd > (loopStart || 0)) { src.loopStart = loopStart || 0; src.loopEnd = loopEnd; }
    const g = ac.createGain(); g.gain.value = 0; src.connect(g); g.connect(this.input);
    const off = offset == null ? Math.random() * buf.duration : offset;
    src.start(ac.currentTime, off % buf.duration);
    g.gain.setTargetAtTime(1, ac.currentTime, 0.08);
    this.src = src; this._srcG = g; this.buffer = buf;
    if (old) { oldG.gain.setTargetAtTime(0, ac.currentTime, 0.1); try { old.stop(ac.currentTime + 0.8); } catch (e) { /* */ } old.onended = () => { try { old.disconnect(); oldG.disconnect(); } catch (e) { /* */ } }; }
  }
  stopLoop(tc = 0.2) {
    if (!this.src) return;
    const s = this.src, g = this._srcG, ac = this.ac;
    g.gain.setTargetAtTime(0, ac.currentTime, tc);
    try { s.stop(ac.currentTime + tc * 6); } catch (e) { /* */ }
    s.onended = () => { try { s.disconnect(); g.disconnect(); } catch (e) { /* */ } };
    this.src = null; this._srcG = null; this.buffer = null;
  }
  // one-shot through this emitter's chain
  // v25: `offset` (seconds into the buffer) is honoured; before, a caller passing it (trains.js decel whine) had it silently ignored
  oneShot(buf, { gain = 1, rate = 1, when = null, offset = 0 } = {}) {
    if (!buf) return null;
    const ac = this.ac;
    const s = ac.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate;
    const g = ac.createGain(); g.gain.value = gain; s.connect(g); g.connect(this.input);
    s.start(when ?? ac.currentTime, Math.max(0, Math.min(offset, buf.duration - 0.01)));
    s.onended = () => { try { s.disconnect(); g.disconnect(); } catch (e) { /* */ } };
    return s;
  }
  dispose(tc = 0.3) {
    if (!this.alive) return;
    this.alive = false;
    this.mixer.emitters.delete(this);
    this.fade(0, tc);
    this.stopLoop(tc);
    const nodes = [this.input, this.filter, this.panner, this.stereo, this.send];
    const kill = () => { for (const n of nodes) if (n) try { n.disconnect(); } catch (e) { /* */ } };
    if (typeof setTimeout !== 'undefined') setTimeout(kill, tc * 8000); else kill();
  }
}
