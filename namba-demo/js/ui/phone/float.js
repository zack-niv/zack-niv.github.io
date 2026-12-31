// =============================================================================
// Floating glass messages (concept, ?glass). On a phone-sized touch screen Aya's texts are not on an in-game phone: they float over
// the street as see-through bubbles with "Aya // 10:42" above them, as in a film. The in-game phone stays for Maps.
//
// It adds no second thread. The Messages app's own view (apps.js MessagesApp) is moved out of the phone into .fl and restyled by
// css/float.css, so reply pills, photos, place links, the typing bubble and the story's hooks are the ones the phone uses.
//
// It is the right half of the screen, where the phone is held; the lowered phone slides away while there is something to read.
//
//   rest    nothing new: only Aya's button (and the camera button when a picture can be sent), beside Run and Phone
//   float   the newest texts and the reply pills over the street; the player can walk and look. Plain texts leave after a few
//           seconds, a question stays until it is answered
//   focus   the whole thread, scrollable, with the street dimmed behind it. For the rest of the game this IS "the phone is up on
//           Messages" (phone.isOpen, app 'messages'; phone.floating is true), so nothing in the story had to learn a new state
//   off     paused, intro, camera mode, or the phone is raised on Maps (a text then uses the phone's own banner)
//
// Minimize puts away what is on screen. The next text floats in as usual; an unanswered question waits behind a dot on Aya's button.
// The glass itself is drawn in the game's canvas (ui/phone/liquid.js): a pane per bubble while they float, one sheet behind the thread.
// =============================================================================
import { LiquidGlass } from './liquid.js?v=4060743';

const READ_MIN = 7, READ_PER_CHAR = 0.07, READ_PLACE = 14;     // seconds a text floats: long enough to read it while walking
const SHOW_MAX = 3;                                             // texts on screen at once (fewer when they do not fit)
const SWIPE = 46;                                               // px to the right, off the screen: minimize
const TAP_MS = 260, TAP_PX = 8;                                 // a tap on the street leaves the thread (a drag still looks around)
const I_DOWN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';

export class FloatMessages {
  constructor(phone) {
    this.phone = phone; this.ctx = phone.ctx; this.mode = 'off';
    this.away = false;            // minimized: what is waiting stays behind Aya's button until the next text
    this.live = new Map();        // text -> seconds left on screen
    this.count = 0;               // how many of the thread's entries have been seen here
  }
  get visible() { return this.mode === 'float' || this.mode === 'focus'; }
  get gap() { return Math.round(innerWidth / 2); }               // what it takes from the right edge (css/float.css .fl): the HUD keeps left of it
  // the opening look / walk lesson needs that side of the screen: a text waits behind the dot until it is done
  get _lesson() { return document.documentElement.classList.contains('tu-coaching'); }

  mount() {
    const P = this.phone, M = P.messages, ab = this._ab = new AbortController();
    const on = (el, ev, fn, o) => el.addEventListener(ev, fn, { signal: ab.signal, ...(o || {}) });
    const el = this.el = document.createElement('section');
    el.className = 'fl'; el.dataset.mode = 'off'; el.setAttribute('aria-label', 'Messages');
    el.innerHTML = `<i class="fl-scrim"></i><i class="fl-sheet"></i><div class="fl-rail"><button type="button" class="fl-btn fl-min" aria-label="Minimize messages">${I_DOWN}</button><button type="button" class="fl-btn fl-aya" aria-label="Open messages from Aya"><span>A</span><i class="fl-dots"><u></u><u></u><u></u></i><b class="fl-dot" hidden></b></button></div>
      <button type="button" class="fl-new" hidden>New message ↓</button>`;
    this._home = M.root.parentNode; this._next = M.root.nextSibling;
    el.insertBefore(M.root, el.querySelector('.fl-new'));
    P.root.appendChild(el);
    this.aya = el.querySelector('.fl-aya'); this.dot = el.querySelector('.fl-dot'); this.fresh = el.querySelector('.fl-new');
    on(this.aya, 'click', () => { if (this.mode === 'focus') P.close(true); else this.focus(); });
    on(el.querySelector('.fl-min'), 'click', () => this.minimize());
    on(this.fresh, 'click', () => { this.fresh.hidden = true; M._pin(); });
    // a tap on a floating bubble opens the thread (links and pills keep their own job)
    on(M.root, 'click', (e) => { if (this.mode === 'float' && !this._swiped && e.target.closest('.ms-b') && !e.target.closest('button')) this.focus(); });
    on(M.root, 'pointerdown', (e) => { clearTimeout(M._pinT); clearTimeout(M._pinT2); this._swiped = false; this._sw = this.mode === 'float' ? { x: e.clientX, y: e.clientY } : null; });
    on(M.root, 'pointermove', (e) => { const s = this._sw; if (s && e.clientX - s.x > SWIPE && Math.abs(e.clientY - s.y) < SWIPE) { this._sw = null; this._swiped = true; this.minimize(); } });
    on(el, 'scroll', () => this._scrolled(), { capture: true, passive: true });
    for (const ev of ['pointerdown', 'mousedown', 'click', 'wheel', 'touchstart']) on(el, ev, (e) => e.stopPropagation(), { passive: true });
    for (const ev of ['pointerdown', 'pointermove']) on(el, ev, () => { if (P.isOpen) P._lastPointerT = P._now; }, { passive: true });
    const cv = document.getElementById('view');
    if (cv) {
      on(cv, 'pointerdown', (e) => { this._tap = { x: e.clientX, y: e.clientY, t: performance.now() }; }, { passive: true });
      on(cv, 'pointerup', (e) => { const t = this._tap; this._tap = null; if (t && this.mode === 'focus' && performance.now() - t.t < TAP_MS && Math.hypot(e.clientX - t.x, e.clientY - t.y) < TAP_PX) P.close(true); }, { passive: true });
    }
    document.documentElement.classList.add('fl-on');
    this.count = M.msgs.length;
    try { this.glass = new LiquidGlass(this.ctx.engine); this.ctx.engine.overlay = (dt) => this._glass(dt); } catch (e) { this.glass = null; }
    el.classList.toggle('fl-gl', !!this.glass);
    M.render();
    this.update(0);
  }
  unmount() {
    const M = this.phone.messages, html = document.documentElement;
    this._ab.abort();
    this.ctx.engine.overlay = null; if (this.glass) this.glass.dispose(); this.glass = null;
    this._home.insertBefore(M.root, this._next);
    this.el.remove(); this.mode = 'off';
    html.classList.remove('fl-on', 'fl-float', 'fl-focus', 'fl-tall');
    M.render();
  }

  get list() { return this.phone.messages.root.querySelector('.ms-list'); }
  focus() { if (this.phone._canUse()) this.phone.open('messages'); }
  minimize() {
    this.away = true; this.live.clear();
    if (this.phone.floating) this.phone.close(true);
    this.update(0);
  }

  // ---- called by MessagesApp -------------------------------------------------------------------------------------------
  // the thread was redrawn: note what is new, then show the entries this mode shows
  painted() {
    const M = this.phone.messages, N = M.msgs.length;
    const first = Math.min(this.count, N);
    for (let i = first; i < N; i++) {
      const m = M.msgs[i]; if (m.day) continue;
      const q = M.msgs[i - 1]; if (m.me && q && !q.me && !q.day) this.live.set(q, Math.max(6, this.live.get(q) || 0));      // an answer keeps what it answers in view
      if (!m.me) this.away = false;                            // the next text always floats in
      this.live.set(m, m.place ? READ_PLACE : Math.max(READ_MIN, 3 + String(m.text || '').length * READ_PER_CHAR));
    }
    this.count = N;
    this._fit(first);
  }
  // the player is reading further up the thread: a redraw must not pull them down to the newest text
  keep() { const l = this.list; return this.mode === 'focus' && l && l.scrollHeight - l.scrollTop - l.clientHeight > 60 ? l.scrollTop : null; }
  arrivedBelow() {
    this.fresh.hidden = false;
    const at = () => { const l = this.list; if (l) this.fresh.style.bottom = Math.round(this.el.getBoundingClientRect().bottom - l.getBoundingClientRect().bottom + 6) + 'px'; };      // over the end of the thread, never over a pill
    at(); requestAnimationFrame(() => requestAnimationFrame(at));
  }
  _scrolled() { if (!this.fresh.hidden && this.keep() == null) this.fresh.hidden = true; }

  _fit(newFrom) {
    const M = this.phone.messages, l = this.list; if (!l) return;
    const kids = Array.from(l.children), msgs = M.msgs, float = this.mode === 'float';
    const askId = M.pending && M.pending.msgId;
    let shown = [];
    this.el.classList.add('fl-still');                       // (an entrance animation's offset would count as overflow)
    kids.forEach((k, i) => {
      const m = msgs[i], typing = !m;
      const on = !float || typing || this.live.has(m) || (askId != null && m.id === askId);
      k.classList.toggle('fl-hide', !on); if (!float || !on) k.classList.remove('fl-out');
      if (newFrom != null && i >= newFrom && m && !m.me) k.classList.add('fl-in');
      if (float && on) shown.push(k);
    });
    const tall = (on) => document.documentElement.classList.toggle('fl-tall', on);
    tall(false); l.parentNode.classList.remove('fl-clip'); if (!float) { this.el.classList.remove('fl-still'); return; }
    while (shown.length > 1 && (shown.length > SHOW_MAX || l.scrollHeight > l.clientHeight + 1)) shown.shift().classList.add('fl-hide');
    const over = () => l.scrollHeight > l.clientHeight + 1;
    if (over()) tall(true);                                                 // one long text with a link and its pills: a slim link
    if (over()) l.parentNode.classList.add('fl-clip');                      // (still too much: two lines of it; a tap shows the rest)
    this.el.classList.remove('fl-still');
    l.scrollTop = l.scrollHeight;
  }

  // the panes: read each element's box, once per rendered frame (at most a dozen, and only while something is on screen)
  _glass(dt) {
    const G = this.glass; if (!G || this.mode === 'off') return;
    if (!G.ok) { this.glass = null; this.el.classList.remove('fl-gl'); return; }
    const now = performance.now(), out = [], q = this.mode === 'float' ? '.fl-btn, .ms-cam, .ms-b:not(.fl-hide) > p, .ms-b:not(.fl-hide) > .ms-place, .ms-chip' : this.mode === 'focus' ? '.fl-sheet, .fl-btn, .ms-cam' : '.fl-btn, .ms-cam';
    const lt = this.mode === 'float' && this.list ? this.list.getBoundingClientRect().top - 3 : -1e4;
    for (const e of this.el.querySelectorAll(q)) {
      const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.top < lt && e.closest('.ms-list')) continue;
      const c = e.classList, b = e.parentNode, chip = c.contains('ms-chip'), sheet = c.contains('fl-sheet'), round = c.contains('fl-btn') || c.contains('ms-cam'), mine = b.classList.contains('me');
      const leaving = b.classList.contains('fl-out'), born = e._born || (e._born = b.classList.contains('ms-b') && !b.classList.contains('fl-in') ? now - 999 : now);
      if (leaving && !e._died) e._died = now;
      const alpha = Math.min(1, (now - born) / 220) * (leaving ? Math.max(0, 1 - (now - e._died) / 320) : 1);
      const R = sheet ? 26 : round || chip ? 22 : 17;
      out.push({ x: r.left, y: r.top, w: r.width, h: r.height, look: chip ? 2 : mine ? 1 : 0, alpha, blur: sheet ? 1.6 : 1, dark: sheet ? .5 : .34,
        rad: sheet || round || chip || c.contains('ms-place') ? [R, R, R, R] : mine ? [R, R, 5, R] : [R, R, R, 5] });
    }
    G.draw(out);
  }

  // ---- per frame -------------------------------------------------------------------------------------------------------
  update(dt) {
    const P = this.phone, M = P.messages, cam = P.camera && P.camera.active;
    const off = P._wantDown() || cam || (P.isOpen && !P.floating);
    const has = this.live.size > 0 || !!M.pending, waiting = !this.away && !this._lesson && (this.live.size > 0 || !!M.pending);
    const mode = off ? 'off' : P.floating ? 'focus' : waiting ? 'float' : 'rest';
    if (mode === 'float') {
      let gone = false;      // a text fades for the last third of a second, then it is gone
      for (const [m, t] of this.live) {
        const v = t - dt, k = v < .34 && !(M.pending && M.pending.msgId === m.id) && this.list ? this.list.children[M.msgs.indexOf(m)] : null;
        if (k) k.classList.add('fl-out');
        if (v <= 0) { this.live.delete(m); gone = true; } else this.live.set(m, v);
      }
      if (gone && (this.live.size || M.pending)) this._fit();
    }
    if (mode !== this.mode) this._set(mode);
    const dot = (!!M.pending || has && this._lesson) && mode === 'rest', typing = !!M.typingFrom && mode === 'rest';
    if (dot === this.dot.hidden) { this.dot.hidden = !dot; this.aya.setAttribute('aria-label', dot ? 'Aya is waiting for your reply' : 'Open messages from Aya'); }
    if (typing !== this._ty) { this._ty = typing; this.aya.classList.toggle('typing', typing); }
  }
  _set(mode) {
    const was = this.mode, html = document.documentElement;
    this.mode = mode; this.el.dataset.mode = mode;
    html.classList.toggle('fl-float', mode === 'float'); html.classList.toggle('fl-focus', mode === 'focus');
    this.phone._poseDirty = true; this.phone._wideCls();
    if (mode !== 'focus') this.fresh.hidden = true;
    if (mode === 'focus') { this.away = false; this.live.clear(); }
    this._fit();
    const M = this.phone.messages;
    if (mode === 'focus') M._pin();
    if (mode === 'float') { M.unread = 0; this.phone._badges(); }
    if (was !== mode && mode === 'float' && M.pending) this.ctx.events.emit('phone:float', { question: true });
  }
}
