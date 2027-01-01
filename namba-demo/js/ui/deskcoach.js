// =============================================================================
// The desktop walkthrough: the mouse-and-keyboard equal of the thumb coach (js/ui/touch.js). Three parts:
//   the coach card      look, walk, run: a picture of the control, a progress bar, "Nice". Each step waits for the player.
//                       Driven by js/game/tutorial.js (coach()): a story hint always wins, the card comes back after it.
//   the Controls sheet  H opens / closes it during play without pausing. The pause menu and the title show the same tiles
//                       (buildDeskControls, through js/game/settings.js).
//   the H chip          top right: the first 3 minutes of a first run, and whenever the player has not moved for 20 s
// Styles: css/deskcoach.css (one unit, --dc-u, follows the window height). Never on a touch device.
// Nothing in here may stop a run: the tutorial guards every call and falls back to its one-line hints.
// =============================================================================
const cap = (k, cls = '') => `<kbd class="g-key${k.length > 1 ? ' wide' : ''}${cls ? ' ' + cls : ''}">${k}</kbd>`;
const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const arrowCap = (dir) => `<kbd class="g-key dc-ar ${dir}" data-c="Arrow${dir[0].toUpperCase() + dir.slice(1)}" aria-label="${dir} arrow">${ARROW}</kbd>`;
const letter = (k, code) => `<kbd class="g-key" data-c="${code}">${k}</kbd>`;
const MOUSE = '<svg class="dc-mouse" viewBox="0 0 34 50" aria-hidden="true"><rect x="2" y="2" width="30" height="46" rx="15" fill="rgba(244,241,234,.14)" stroke="currentColor" stroke-width="2.6"/><path class="dc-btn" d="M3 21V17A14 14 0 0 1 17 3V21Z" fill="currentColor" opacity="0"/><path d="M17 11v7" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/></svg>';
const SIDE = (c) => `<svg class="dc-side ${c}" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H5M11 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
// (the same figure, phone and hand as the phone's buttons: ICON in js/ui/touch.js)
const RUN = '<svg class="dc-ic dc-run" viewBox="0 0 24 24" aria-hidden="true"><circle cx="14.5" cy="4.6" r="2.1" fill="currentColor"/><path d="M9 21l2.6-5.4 3 2.4.4 3M7.2 11.6l2.6-3.1 4 .4 2 3.3 2.7 1M11.6 15.6l1.7-6.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const PHONE = '<svg class="dc-ic dc-ph" viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="2" width="11" height="20" rx="2.8" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M10.5 4.9h3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
const HAND = '<svg class="dc-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 12.5V5.8a1.5 1.5 0 0 1 3 0v5.4M11.5 11V4.6a1.5 1.5 0 0 1 3 0V11M14.5 11V6a1.5 1.5 0 0 1 3 0v7.4c0 4-2.6 7.1-6.3 7.1-2.4 0-3.8-1-5.1-2.9l-2.3-3.4a1.5 1.5 0 0 1 2.4-1.8l1.3 1.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const WASD = `<span class="dc-cluster">${letter('W', 'KeyW')}${letter('A', 'KeyA')}${letter('S', 'KeyS')}${letter('D', 'KeyD')}</span>`;
const ARROWS = `<span class="dc-cluster">${['up', 'left', 'down', 'right'].map(arrowCap).join('')}</span>`;
const LOOK_PIC = `${SIDE('l')}${MOUSE}${SIDE('r')}`;

// ---- the words (working copy) ----
export const DESK_TEXT = {
  mouse: 'Mouse', keyboard: 'Keyboard', phone: 'Phone',
  look: 'Look around', lookSub: 'move the mouse', lookOr: `or use ${arrowCap('left')} ${arrowCap('right')}`,
  walk: 'Walk', walkSub: `hold ${cap('W')} to go forward`,
  run: `Tap ${cap('Shift')} to run`, runSub: 'while you walk, or hold it down',
  buzz: 'Your phone buzzed', buzzSub: `press ${cap('Q')} to raise it`, buzzHold: `press ${cap('Q')} or hold right-click`,
  done: 'Nice',
  controls: 'Controls', close: 'close',
  note: 'Click the game if the mouse stops turning the view',
};
const TILES = [
  [LOOK_PIC, 'Mouse: look'],
  [ARROWS, 'Arrow keys: turn and walk'],
  [WASD, 'Walk'],
  [cap('Shift') + RUN, 'Run: tap or hold'],
  [cap('E') + HAND, 'Use'],
  [cap('Q') + PHONE, 'Phone up or down'],
  [cap('Tab'), 'Next app'],
  [cap('1') + cap('2') + cap('3'), 'Reply'],
  [cap('Esc'), 'Pause and free the mouse'],
];
export function buildDeskControls(extra = []) {
  const el = document.createElement('div'); el.className = 'g-controls dc-controls';
  el.innerHTML = `<div class="dc-tiles">${[...TILES, ...extra.map(([k, t]) => [cap(k), t])].map(([p, t]) => `<div class="dc-tile"><span class="dc-pic">${p}</span><span class="dc-l">${t}</span></div>`).join('')}</div><p class="dc-note">${MOUSE}<span>${DESK_TEXT.note}</span></p>`;
  return el;
}

const T = DESK_TEXT;
const FACES = {
  look: { k: T.mouse, b: T.look, em: T.lookSub, or: T.lookOr, pic: LOOK_PIC, bar: true },
  walk: { k: T.keyboard, b: T.walk, em: T.walkSub, pic: WASD, bar: true },
  run: { k: T.keyboard, b: T.run, em: T.runSub, pic: `<kbd class="g-key wide" data-c="ShiftLeft">Shift</kbd>${RUN}`, bar: true },
  phone: { k: T.phone, b: T.buzz, em: T.buzzSub, pic: cap('Q') + PHONE },
  phoneHold: { k: T.phone, b: T.buzz, em: T.buzzHold, pic: cap('Q') + PHONE },
};
const LOOK_RAD = 2.09, WALK_M = 6, RUN_S = 2;       // a step is done: 120 degrees turned, 6 m walked, 2 s of running
const NICE_S = 1.3, FIRST_S = 0.6;
// Running is the one step a player may do without: its card rests after this many seconds of walking under it, and comes back once after as many without it
const RUN_REST_S = 20, RUN_SHOWS = 2;
const CHIP_S = 180, IDLE_S = 20;
const SEEN = 'namba.desk.v1';
const CLOSERS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

export class DeskCoach {
  constructor(ctx, game) {
    this.ctx = ctx; this.game = game;
    this.done = { look: false, walk: false, run: false };
    this.runT = 0; this.pref = null; this.lead = 0; this.moveT = 0; this.still = 0; this.play = 0; this.nice = 0; this.shown = null;
    this.runShow = 0; this.runN = 0; this.runRest = false; this.noRun = 0;
    this.open = false; this.off = false;
    try { this.firstRun = localStorage.getItem(SEEN) !== '1'; } catch (e) { this.firstRun = true; }
    // capture: Esc closes the sheet before the game reads it as "pause"
    addEventListener('keydown', (e) => { try { this._key(e); } catch (x) { console.warn('[deskcoach] key', x); } }, true);
    document.addEventListener('pointerlockchange', () => { if (this.open && !document.pointerLockElement) { this._escT = performance.now(); this.show(false); } });      // Esc while the mouse is captured: the browser takes the key and frees the mouse
    ctx.events.on('game:pause', () => this.show(false));
  }
  get touch() { const t = this.ctx.touch; return !!(t && t.active) || document.documentElement.classList.contains('is-touch'); }
  _playing() { const g = this.game; return !!(g.started && !g.quiet && !g.titleUp && !g.paused && !g.busy && !g.intro && !g.ended && !g._endCard && !(g.panels && g.panels.open)); }
  // "Click to look around" is on screen (html.look-lost, js/game/game.js _mouseChip): it speaks alone. (Not input.lookLost: that stays true for a
  // player whose browser never captures the mouse, who looks by dragging or with the arrow keys and still needs the lessons)
  lost() { const i = this.ctx.input; return document.documentElement.classList.contains('look-lost') || !!(i && i.lookLost === undefined && this.game._chipMode === 'free'); }
  // the controls' own counters, or the story's while they are not there
  _turned() { const i = this.ctx.input, f = (this.game.story || {}).f || {}; return typeof i.turned === 'number' ? i.turned : f.look || 0; }
  _walked() { const i = this.ctx.input; return typeof i.walked === 'number' ? i.walked : (this.game.story || {}).walked || 0; }

  // ---- the sheet -------------------------------------------------------------------------------------------------
  _key(e) {
    if (this.off || this.touch) return;
    if (e.code === 'Escape') {
      if (this.open || performance.now() - (this._escT || -1e9) < 300) { e.preventDefault(); e.stopImmediatePropagation(); this._escT = null; this.show(false); }
      return;
    }
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target, ph = this.ctx.phone;
    if ((t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) || (ph && ph.typing)) return;
    if (e.code === 'KeyH') { if (this.open) this.show(false); else if (this._playing()) this.show(true); }
    else if (this.open && CLOSERS.includes(e.code)) this.show(false);
  }
  show(on) {
    if (on === this.open) return;
    this.open = on;
    const g = this.game;
    if (on) {
      if (!this.sheet) {
        const s = this.sheet = document.createElement('div'); s.className = 'dc-sheet'; s.setAttribute('role', 'dialog'); s.setAttribute('aria-label', T.controls);
        s.addEventListener('click', () => { this.show(false); const ph = this.ctx.phone; if (!(ph && ph.isOpen)) this.ctx.input.requestLock(); });
        (this.ctx.ui.overlay || document.body).appendChild(s);
      }
      this.sheet.innerHTML = `<div class="dc-head"><b>${T.controls} <small>操作</small></b><span>${cap('H')} ${T.close}</span></div>`;
      this.sheet.appendChild(buildDeskControls());
      void this.sheet.offsetWidth;
      clearTimeout(this._unT); g._allowUnlock = true;       // Esc closes the sheet, it does not pause as well (game.js pointerlockchange)
    } else {
      clearTimeout(this._unT); this._unT = setTimeout(() => { if (!this.open) g._allowUnlock = !!g._endCard; }, 400);
    }
    if (this.sheet) this.sheet.classList.toggle('on', on);
    document.documentElement.classList.toggle('dc-open', on);
  }

  // ---- every frame of play (also when no lesson is on) --------------------------------------------------------------
  frame(dt) {
    const inp = this.ctx.input, p = this.ctx.player, playing = this._playing() && !this.touch;
    if (this.open && !playing) this.show(false);
    if (this.open && inp) inp.restRun();      // reading the sheet is not "stopped": a sticky run stays
    if (!playing) { this._chip(false); return; }
    const mv = !!inp && Math.hypot(inp.move.x, inp.move.y) > 0.1, sp = p ? p.speed || 0 : 0;
    this.moving = mv && sp > 0.4;
    this.moveT = this.moving ? this.moveT + dt : 0;
    this.still = mv ? 0 : this.still + dt;
    if (mv && inp.jog && sp > 2) this.runT += dt;
    this.play += dt;
    if (this.firstRun && !this._marked && (this.play > CHIP_S || (this.done.look && this.done.walk && this.done.run))) { this._marked = true; try { localStorage.setItem(SEEN, '1'); } catch (e) { /* private mode */ } }
    this._chip(!this.open && ((this.firstRun && this.play < CHIP_S) || this.still > IDLE_S));
  }
  _chip(on) {
    if (!this.chip) {
      if (!on) return;
      const c = this.chip = document.createElement('div'); c.className = 'dc-chip'; c.innerHTML = `${cap('H')}<span>${T.controls}</span>`;
      this.game.hud.root.appendChild(c); void c.offsetWidth;
    }
    if (on !== this.chip.classList.contains('on')) this.chip.classList.toggle('on', on);
  }

  // ---- the coach ---------------------------------------------------------------------------------------------------
  // h: the story's hint for this frame (or null), id: its step, nudges: how often it nudged. Returns the hint that is still to be drawn as a line.
  coach(dt, h, id, nudges, quiet) {
    const g = this.game, S = g.story || {}, D = this.done, ph = this.ctx.phone;
    if (this.touch) { this._hide(); return h; }
    if (S.resumed) D.look = D.walk = D.run = true;      // picked up after a crash: the opening is behind you
    if (!g.intro) { if (this._turned() >= LOOK_RAD) D.look = true; if (this._walked() >= WALK_M) D.walk = true; if (this.runT >= RUN_S) D.run = true; }
    const up = !!(ph && ph.isOpen), hp = g.hud && g.hud.el && g.hud.el.prompt, prompt = !!hp && hp.classList.contains('on') && !hp.classList.contains('passive');
    this.lead = quiet ? 0 : this.lead + dt;
    // (while "Click to look around" is up the lessons wait, and the phone's hint is the line above the phone, clear of it)
    if (quiet || up || this.open || prompt || this.lost() || (h && id !== 'raise')) { this._hide(); this._rest(dt, false); return this.open ? null : h; }
    // the phone buzzed: it takes the card at once, the lesson comes back after it
    if (h) { this.nice = 0; this._rest(dt, false); this._face(nudges >= 2 ? 'phoneHold' : 'phone', 0); return null; }
    if (this.nice > 0) { this.nice -= dt; if (this.nice > 0) { this._rest(dt, false); return null; } this.shown = null; }
    // the step on the card was just done: say so
    if (this.shown && D[this.shown]) { this.nice = NICE_S; this.card.classList.add('done'); this.card.style.setProperty('--p', 1); if (this.pref === this.shown) this.pref = null; return null; }
    // which one: in order, but a player who is already walking gets the walk step (look comes back after it)
    if (!D.walk && this.moveT > 0.5) this.pref = 'walk';
    let s = this.pref && !D[this.pref] ? this.pref : !D.look ? 'look' : !D.walk ? 'walk' : !D.run ? 'run' : null;
    if (s === 'run' && this.runRest) s = D.look ? null : 'look';
    this._rest(dt, s === 'run');
    if (!s || this.lead < FIRST_S) { this._hide(); return null; }
    this.shown = s;
    this._face(s, s === 'look' ? this._turned() / LOOK_RAD : s === 'walk' ? this._walked() / WALK_M : this.runT / RUN_S);
    this._light();
    return null;
  }
  _rest(dt, on) {
    if (this.done.run || !this.moving) return;
    if (on) { this.noRun = 0; this.runShow += dt; if (this.runShow > RUN_REST_S) { this.runRest = true; this.runShow = 0; this.runN++; if (this.pref === 'run') this.pref = null; } }
    else { this.noRun += dt; if (this.noRun > RUN_REST_S && this.done.walk && this.runN < RUN_SHOWS) { this.runRest = false; this.pref = 'run'; } }
  }
  _hide() { this.shown = null; this.nice = 0; if (this.card && this._on) { this._on = false; this.card.classList.remove('on'); } }
  _face(key, p) {
    let c = this.card;
    if (!c) {
      c = this.card = document.createElement('div'); c.className = 'dc-card'; c.setAttribute('role', 'status'); c.setAttribute('aria-live', 'polite');
      c.innerHTML = `<div class="dc-in"><span class="dc-pic"></span><div class="dc-txt"><small></small><b></b><em></em><em class="dc-or"></em><span class="dc-bar"><u></u></span></div></div><strong class="dc-ok" aria-hidden="true">${T.done}</strong>`;
      this.game.hud.root.appendChild(c); void c.offsetWidth;
      this.q = { pic: c.querySelector('.dc-pic'), k: c.querySelector('small'), b: c.querySelector('b'), em: c.querySelector('em'), or: c.querySelector('.dc-or'), bar: c.querySelector('.dc-bar') };
    }
    if (this._key0 !== key || c.classList.contains('done')) {
      const F = FACES[key], q = this.q;
      if (this._pic !== F.pic) { this._pic = F.pic; q.pic.innerHTML = F.pic; }
      this._key0 = key; c.dataset.f = key; q.k.textContent = F.k; q.b.innerHTML = F.b; q.em.innerHTML = F.em; q.or.innerHTML = F.or || ''; q.or.hidden = !F.or; q.bar.hidden = !F.bar;
      c.classList.remove('done', 'in'); void c.offsetWidth; c.classList.add('in');
      this._caps = null;
    }
    const v = Math.max(0, Math.min(1, p || 0)).toFixed(2);
    if (this._p !== v || !c.style.length) { this._p = v; c.style.setProperty('--p', v); }
    if (!this._on) { this._on = true; c.classList.add('on'); }
  }
  // the caps on the card light while their keys are down; the arrows beside the mouse light the way the view turns
  _light() {
    const inp = this.ctx.input; if (!inp || !inp.down) return;
    if (!this._caps) this._caps = [...this.card.querySelectorAll('[data-c]')];
    for (const k of this._caps) { const c = k.dataset.c, on = inp.down(c) || (c === 'ShiftLeft' && (inp.down('ShiftRight') || inp.runLatch === true)); if (on !== k.classList.contains('lit')) k.classList.toggle('lit', on); }
    const y = this.ctx.player ? this.ctx.player.yaw : 0, d = this._yaw == null ? 0 : Math.atan2(Math.sin(y - this._yaw), Math.cos(y - this._yaw)); this._yaw = y;
    const way = Math.abs(d) < 0.004 ? '' : d > 0 ? 'l' : 'r';
    if (this.card.dataset.way !== way) this.card.dataset.way = way;
  }
}
