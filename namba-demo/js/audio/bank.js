// =============================================================================
// Buffer bank: AudioBuffers synthesized on demand by a module worker (falls
// back to main-thread synthesis, yielding between jobs). Cached by recipe name.
// Priority queue so what the player hears first is rendered first.
// =============================================================================
import { params } from '../core/params.js?v=9829112';

export class Bank {
  constructor(ac, { useWorker = true, events = null } = {}) {
    this.ac = ac;
    this.events = events;       // ctx.events: emits 'audio:job' { name, s: 'start' | 'end', ms } for the crash recorder
    this.noMusic = params.has('nomusic');   // ?nomusic: refuse every mus:* recipe
    this.last = null; this.lastMs = 0;      // the job that finished most recently, and its ms
    this.running = new Set();               // names posted to the worker (or running on the main thread) and not yet back
    this.cache = new Map();     // name -> AudioBuffer
    this.pending = new Map();   // name -> { promise, resolve, reject, prio }
    this.queue = [];            // names waiting (main-thread mode) or not yet posted
    this.inflight = 0;
    this.maxInflight = 2;
    this.stats = { jobs: 0, ms: 0, bytes: 0, errors: [] };
    this.worker = null;
    if (useWorker && typeof Worker !== 'undefined') {
      try {
        this.worker = new Worker(new URL('./worker.js?v=9829112', import.meta.url), { type: 'module' });
        this.worker.onmessage = (e) => this._onResult(e.data);
        this.worker.onerror = (e) => { console.warn('[audio] synthesis worker failed, using main thread', e.message || e); this.worker = null; this.inflight = 0; this._pump(); };
      } catch (e) { this.worker = null; }
    }
    this._id = 0;
    this._names = new Map(); // id -> name
  }
  has(name) { return this.cache.has(name); }
  peek(name) { return this.cache.get(name) || null; }
  // request (if needed) and return a promise of the AudioBuffer
  get(name, prio = 5) {
    if (this.disposed) { if (!this._gone) { this._gone = Promise.reject(new Error('disposed')); this._gone.catch(() => {}); } return this._gone; }
    if (this.noMusic && name.startsWith('mus:')) {
      // ?nomusic: never queued, never synthesized; callers see a promise that rejects (they all ignore or .catch it)
      if (!this._refused) { this._refused = Promise.reject(new Error('nomusic')); this._refused.catch(() => {}); }
      return this._refused;
    }
    if (this._dropped) this._dropped.delete(name);
    const c = this.cache.get(name);
    if (c) return Promise.resolve(c);
    let p = this.pending.get(name);
    if (p) { if (prio < p.prio) { p.prio = prio; this._sortQueue(); } return p.promise; }
    p = { prio };
    p.promise = new Promise((res, rej) => { p.resolve = res; p.reject = rej; });
    p.promise.catch(() => {});
    this.pending.set(name, p);
    this.queue.push(name);
    this._sortQueue();
    this._pump();
    return p.promise;
  }
  // fire-and-forget prefetch
  want(names, prio = 8) { for (const n of names) this.get(n, prio); }
  _sortQueue() { this.queue.sort((a, b) => (this.pending.get(a)?.prio ?? 9) - (this.pending.get(b)?.prio ?? 9)); }
  _pump() {
    if (this.disposed) return;
    while (this.inflight < (this.worker ? this.maxInflight : 1) && this.queue.length) {
      const name = this.queue.shift();
      if (!this.pending.has(name)) continue;
      this.inflight++;
      this._jobEvent(name, 'start');
      if (this.worker) {
        const id = ++this._id; this._names.set(id, name);
        this.worker.postMessage({ id, name, base: this.ac.sampleRate });
      } else {
        // main thread: run in a macrotask so we never block a frame for long
        setTimeout(() => this._runLocal(name), 0);
      }
    }
  }
  async _runLocal(name) {
    let ms = 0;
    try {
      if (!this._recipes) this._recipes = await import('./recipes.js?v=9829112');
      const t0 = performance.now();
      const res = this._recipes.synthesize(name, this.ac.sampleRate);
      ms = performance.now() - t0;
      this._finish(name, res.channels, res.sampleRate, ms);
    } catch (e) { this._fail(name, e); }
    this._jobEvent(name, 'end', ms);
    this.inflight--; this._pump();
  }
  _onResult(d) {
    const name = this._names.get(d.id); this._names.delete(d.id);
    this.inflight--;
    if (d.ok) this._finish(name, d.channels, d.sampleRate, d.ms); else this._fail(name, new Error(d.error));
    this._jobEvent(name, 'end', d.ms);
    this._pump();
  }
  // flight recorder: which job is rendering / finished last (tiny bookkeeping, never throws)
  get cur() { let n; for (const k of this.running) n = k; return n; }
  _jobEvent(name, s, ms) {
    try {
      if (s === 'start') this.running.add(name); else { this.running.delete(name); this.last = name; this.lastMs = Math.round(ms || 0); }
      if (this.events) this.events.emit('audio:job', { name, s, ms: Math.round(ms || 0) });
    } catch (e) { /* recorder only */ }
  }
  _finish(name, channels, sampleRate, ms) {
    const p = this.pending.get(name);
    this.pending.delete(name);
    if (this._dropped && this._dropped.delete(name)) { try { p && p.reject(new Error('dropped')); } catch (e) { /* settled */ } return; }
    try {
      const buf = this.ac.createBuffer(channels.length, channels[0].length, sampleRate);
      channels.forEach((c, i) => buf.copyToChannel(c, i));
      this.cache.set(name, buf);
      this.stats.jobs++; this.stats.ms += ms || 0; this.stats.bytes += channels.length * channels[0].length * 4;
      if (p) p.resolve(buf);
    } catch (e) { this._fail(name, e, p); }
  }
  _fail(name, e, p = this.pending.get(name)) {
    this.pending.delete(name);
    this.stats.errors.push(`${name}: ${e.message}`);
    console.warn('[audio] synthesis failed', name, e.message);
    if (p) p.reject(e);
  }
  // v25: release a buffer. A job still waiting is cancelled; one already rendering is discarded when it finishes (a later get() re-wants it).
  drop(name) {
    this.cache.delete(name);
    const p = this.pending.get(name);
    if (!p) return;
    if (this.running.has(name)) { (this._dropped || (this._dropped = new Set())).add(name); return; }
    this.pending.delete(name);
    const i = this.queue.indexOf(name); if (i >= 0) this.queue.splice(i, 1);
    try { p.reject(new Error('dropped')); } catch (e) { /* settled */ }
  }
  // v20: the page is being left: stop the synthesis worker, drop every buffer and every waiting job (idempotent, never throws)
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    try { if (this.worker) this.worker.terminate(); } catch (e) { /* gone */ }
    this.worker = null;
    for (const p of this.pending.values()) { try { p.reject(new Error('disposed')); } catch (e) { /* settled */ } }
    this.pending.clear(); this.queue.length = 0; this.running.clear(); this._names.clear(); this.cache.clear(); this.inflight = 0;
  }
}
