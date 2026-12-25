// =============================================================================
// v26: Duo, the foldable phone. A second pane that swings open to the LEFT of the raised phone, like a book.
//
// Loaded lazily by js/ui/phone.js (_duoResolve), only when Duo is on; every call from there goes through Phone._duo(), which
// unmounts this and falls back to the classic phone on any throw. Nothing here may be needed for the phone to work.
//
//   Cover (folded)   one pane: the raised phone as it always was, with a hinge spine. It shows phone.app.
//   Open (unfolded)  the same pane, in the same place, plus a second one of the SAME size to its left.
//                    left = navigation (Maps, or Lodestone once installed), right = the other apps and the dock.
//
// How it works: the shell (.ph-wrap / .ph-device / .ph-screen) never changes size. The leaf (this.leaf: the second body half) is one
// absolutely positioned element hanging off the screen's left edge, and the left app is its normal .ph-view with the class duo-l,
// which moves it over the leaf. No node is re-parented, no pane changes size, so no canvas is reallocated and no app reflows.
// Both swing about the same hinge line with the same perspective, so they read as one rigid half.
//
// Rules (update): raise standing = Open, raise moving = Cover; 0.25 s of walking (or any jog) folds; 0.8 s standing after an
// automatic fold unfolds; the fold button (or F) is the player's own choice and is remembered.
// =============================================================================
import { saveSettings } from '../../game/settings.js?v=a764b33';

// the player-facing words (working copy)
export const DUO_COPY = { fold: 'Fold Duo', unfold: 'Unfold Duo', key: 'F' };

export const HINGE = 12;         // the gap between the two panes (device px)
const SPINE = 6;                 // the closed half's edge, left of the cover
const TAB = 44;                  // the cover's fold tab: tap width, measured outwards from the spine's inner edge
const FOLD_MOVE_S = 0.25, UNFOLD_STILL_S = 0.8;
const T_OPEN = 0.36, T_CLOSE = 0.22;             // seconds of the swing
const PERSP = 1500;
const NAV = { maps: 1, lodestone: 1 };
const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5.5v14M12 5.5 4.5 3.6v13.6L12 19.5l7.5-2.3V3.6z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';

export class Duo {
  constructor(phone) {
    this.phone = phone;
    this.fits = false;           // two panes fit this viewport (else: exactly the classic phone)
    this.want = false;           // unfolded, or on its way there
    this.f = 0;                  // 0 folded .. 1 unfolded
    this.auto = false;           // folded by a rule, not by the player: standing still unfolds it again
    this.nav = 'maps'; this.main = 'messages';
    this.opens = 0; this.autoFolds = 0; this.openSeconds = 0;
    this._moveT = 0; this._stillT = 0; this._down = false;
    this.still = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } })();      // no swing
    const s = phone.ctx.settings;
    this.pref = !(s && s.duoOpen === false);
  }
  get lit() { return this.want || this.f > 0; }                 // the second pane is on screen
  shows(id) { return this.fits && this.lit && (id === this.main || id === this.nav); }
  get _forced() {                                               // Cover only: the install, the reveal, camera mode
    const P = this.phone;
    return (P.app === 'lodestone' && P.upgradeStage !== 'ready') || P._busyUpgrade() || !!(P.lodestone && P.lodestone.revealing) || !!(P.camera && P.camera.active);
  }

  // ---- mount / unmount --------------------------------------------------------------------------------------------
  mount() {
    const P = this.phone, ab = this._ab = new AbortController(), on = (el, ev, fn, o) => el.addEventListener(ev, fn, { signal: ab.signal, ...(o || {}) });
    const touch = !!(P.ctx.input && P.ctx.input.touch), key = touch ? '' : `<kbd>${DUO_COPY.key}</kbd>`;
    const mk = (tag, cls, html) => { const e = document.createElement(tag); e.className = cls; if (html) e.innerHTML = html; return e; };
    this.leaf = mk('div', 'duo-leaf', `<div class="duo-glass"><span class="duo-time"></span><i class="duo-bar"></i></div><button type="button" class="duo-btn duo-fold" aria-label="${DUO_COPY.fold}">${ICON}${key}</button>`);
    this.seam = mk('i', 'duo-seam'); this.ring = mk('i', 'duo-ring');
    this.tab = mk('button', 'duo-btn duo-tab', `<span>${ICON}${key}</span>`); this.tab.type = 'button'; this.tab.setAttribute('aria-label', DUO_COPY.unfold);
    P.el.screen.prepend(this.leaf); P.el.screen.appendChild(this.seam); P.el.screen.querySelector('.ph-views').appendChild(this.ring); P.device.appendChild(this.tab);
    this.time = this.leaf.querySelector('.duo-time');
    on(this.leaf.querySelector('.duo-fold'), 'click', () => this._tap());
    on(this.tab, 'click', () => this._tap());
    // touching a pane makes its app the active one (before the app's own handlers run)
    on(P.el.screen.querySelector('.ph-views'), 'pointerdown', (e) => { const v = e.target.closest && e.target.closest('.ph-view'); if (v && this.lit && this.want) this.activate(v.dataset.v); }, { capture: true });
    // a finger on the glass holds off the automatic unfold: nothing moves under it
    on(P.wrap, 'pointerdown', () => { this._down = true; }, { capture: true });
    for (const ev of ['pointerup', 'pointercancel']) on(window, ev, () => { this._down = false; }, { capture: true });
    if (NAV[P.app]) this.nav = P.app; else this.main = P.app;
    this._act = P.app;
    this._stage = P.upgradeStage; if (this._stage === 'ready') this.nav = 'lodestone';
    document.documentElement.classList.add('duo-on');
    P._layout();
    this._panes();
    P._poseDirty = true;
    if (P.isOpen) this.raised();
  }
  // back to the classic phone, whatever state this is in: each step stands alone (Phone calls _layout afterwards)
  unmount() {
    const P = this.phone, html = document.documentElement;
    const step = (fn) => { try { fn(); } catch (e) { /* the next step still runs */ } };
    this.want = false; this.f = 0; this.fits = false;
    step(() => this._ab.abort());
    for (const e of [this.leaf, this.seam, this.ring, this.tab]) step(() => e.remove());
    step(() => { P.root.classList.remove('duo', 'duo-open', 'duo-swing'); P.root.style.removeProperty('--duo-off'); });
    step(() => { html.classList.remove('duo-on', 'duo-open'); html.style.removeProperty('--duo-strip'); });
    step(() => { for (const k in P.views) { const v = P.views[k]; v.classList.remove('duo-l'); v.style.transform = ''; v.style.transformOrigin = ''; if (!v.getAttribute('style')) v.removeAttribute('style'); v.classList.toggle('on', k === P.app); } });
    step(() => { P.el.screen.dataset.app = P.app; P.el.dock.querySelectorAll('button.duo-vis').forEach(b => b.classList.remove('duo-vis')); });
    P._poseDirty = true;
  }

  // ---- geometry -----------------------------------------------------------------------------------------------------
  // the flat (touch) shell's screen width: today's, or the largest two of which fit; null = classic
  paneW(W, today) { const p = this.phone._duoFit(W, today); this._flatFit = p > 0; return p || null; }
  // the end of Phone._layout: classes, HUD numbers
  layout() {
    const P = this.phone, W = innerWidth, H = innerHeight, s = P._scale, touch = P._touch;
    const flatOK = this._flatFit; this._flatFit = false;
    this.pane = P.viewBox.w;
    this.off = this.pane + HINGE;                                              // the leaf's reach left of the cover's body (device px)
    this.margin = touch ? P._duoMargin() : 24;
    const left = W - this.margin - P._flatPW * s;                              // the cover's left edge
    this.strip = Math.floor(left - this.off * s);
    this.fits = !P._wideOK && !P.land && W > H && (P._flat ? flatOK : !touch && this.strip >= 180);
    if (!this.fits && this.lit) { this.want = false; this.f = 0; this.auto = this.pref; }
    P.root.classList.toggle('duo', this.fits);
    P.root.style.setProperty('--duo-off', this.off + 'px');
    this._gap = [Math.round(W - left + SPINE * s), W - this.strip];            // the space the device takes, from the right edge: [cover, open]
    document.documentElement.style.setProperty('--duo-strip', this.strip + 'px');
    this._panes(); this._swing(); this._hud();
  }
  upCx(uw, vw) { return this.fits ? vw - this.margin - uw / 2 : null; }
  // the touch HUD's right-hand column: target rectangles, so it moves once per fold change (never with the swing or the walking bob)
  hudRight() { return !this.fits ? null : this.lit ? this._gap[1] : this._gap[0] - SPINE + TAB - 8; }
  _hud() {
    const P = this.phone, html = document.documentElement, on = this.fits && this.lit;
    P.root.classList.toggle('duo-open', on);
    html.classList.toggle('duo-open', on);
    if (!this.fits) return;                                                    // (Phone._layout has set the classic numbers)
    P.upGap = this._gap[on ? 1 : 0];
    html.style.setProperty('--ph-wide-gap', (P._flat ? P.upGap : 0) + 'px');
  }

  // ---- panes --------------------------------------------------------------------------------------------------------
  _panes() {
    const P = this.phone;
    if (this.nav === 'lodestone' && P.upgradeStage !== 'ready') { if (P.app !== 'lodestone') this.nav = 'maps'; }     // never before it is installed
    const lit = this.fits && this.lit;
    for (const k in P.views) {
      const v = P.views[k];
      v.classList.toggle('on', lit ? k === this.nav || k === this.main : k === P.app);
      const l = lit && k === this.nav;
      if (v.classList.contains('duo-l') !== l) { v.classList.toggle('duo-l', l); if (!l) { v.style.transform = ''; v.style.transformOrigin = ''; } }
    }
    P.el.screen.dataset.app = lit ? this.main : P.app;
    if (this.leaf.dataset.app !== this.nav) this.leaf.dataset.app = this.nav;
    // the dock says what is on screen: the active app as always, the other pane's app with a quieter mark
    P.el.dock.querySelectorAll('button').forEach(b => { const a = b.dataset.app; b.classList.toggle('on', a === P.app); b.classList.toggle('duo-vis', lit && a !== P.app && (a === this.nav || a === this.main)); });
  }
  // Phone._showApp: true = the view classes are done here
  show(id) {
    const P = this.phone, there = this.lit ? id === this.nav || id === this.main : id === this._act;
    if (NAV[id]) this.nav = id; else this.main = id;
    this._act = id;
    if (!this.fits) return false;
    this._panes();
    if (there && P.isOpen && P._now - P._upAt > 0.4) this._pulse(id);          // (not while the phone is coming up)
    return true;
  }
  // asked for an app that is on screen already: its pane lights up once, so the tap is answered where the app is
  _pulse(id) {
    const r = this.ring; if (!r.animate) return;
    r.classList.toggle('l', this.lit && id === this.nav);
    if (this._ringA) this._ringA.cancel();
    this._ringA = r.animate([{ opacity: 0 }, { opacity: 1, offset: 0.18 }, { opacity: 1, offset: 0.45 }, { opacity: 0 }], { duration: 620, easing: 'ease-out' });
  }
  // (station announcements and passers-by do not hold Duo shut: they are hidden while it is open anyway)
  // on a phone screen subtitles only have room beside the FOLDED phone: a line said to the player (gate, staff, Aya) is left to
  // finish before Duo unfolds again, and a machine's answer (a gate refusing the card or the lane) folds it, once per line
  get _spoken() { return document.documentElement.classList.contains('ph-wide') && !!document.querySelector('#hud .h-captions .h-cap.on:not(.k-announce):not(.distant)'); }
  get _refused() {
    const e = document.querySelector('#hud .h-captions .k-machine.on');
    if (!e || e === this._heard || !this._spoken) return false;
    this._heard = e; return true;
  }
  // a touched pane: active, without onShow (it was on screen already: its scroll position and sheet stay)
  activate(id) {
    const P = this.phone, prev = P.app;
    if (id === prev || !this.shows(id)) return;
    P.app = this._act = id;
    P._appAt = P._now; P._lastPhoneInput = P._now;
    if (id === 'messages') P.el.notif.hidden = true;
    this._panes(); P._badges();
    P.ctx.events.emit('phone:app', { app: id, prev });
  }
  // the pane that came on screen beside the active one
  _companionShown() {
    const P = this.phone, id = P.app === this.nav ? this.main : this.nav, a = P.apps[id];
    if (id === 'messages') { if (P.messages.unread) a.onShow(); P.el.notif.hidden = true; }       // (nothing new: the scroll position stays)
    else if (a && a.onShow) a.onShow();
    P._badges();
  }
  // Phone.open on Messages with nothing new: keep the thread where it was
  stay() { const M = this.phone.messages; if (!this.fits || M.unread || !this._raised) return false; M._refreshPlaces(); return true; }

  // ---- fold / unfold ------------------------------------------------------------------------------------------------
  get _moving() { const m = this.phone.ctx.input && this.phone.ctx.input.move; return !!m && (Math.abs(m.x) > 0.1 || Math.abs(m.y) > 0.1); }
  raised() {
    this._raised = true; this._moveT = 0; this._stillT = 0;
    if (!this.fits) return;
    const p = this.phone.ctx.player, walking = this._moving || !!(p && p.speed > 0.45);
    this.auto = this.pref;
    if (this.pref && !walking && !this._forced) this.set(true, 'raise');
  }
  set(on, how) {
    if (on === this.want) return;
    if (on && (!this.fits || this._forced)) return;
    this.want = on; this._moveT = 0; this._stillT = 0;
    if (on) {
      this.opens++; this.auto = false;
      if (this.phone.ctx.input && this.phone.ctx.input.dropRun) this.phone.ctx.input.dropRun();      // running folds it: a sticky run ends here
      this._panes(); this._hud(); this._companionShown();                      // the HUD steps aside before the pane arrives
    } else {
      this.auto = how !== 'manual' && this.pref;
      if (how === 'move' || how === 'forced') this.autoFolds++;
      if (how === 'forced') { this.f = 0; this._folded(); }                    // the reveal owns the cover from its first frame
    }
    this._swing();
  }
  _folded() { this._panes(); this._hud(); }                                    // (the HUD comes back once the pane is gone)
  _tap() { this.phone._lastPhoneInput = this.phone._now; this.phone._duo('toggle'); }
  // the player's own choice: remembered for the next raise and the next visit
  toggle() {
    const P = this.phone;
    if (!P.isOpen || !this.fits || (!this.want && this._forced)) return;
    this.pref = !this.want;
    this.set(this.pref, 'manual');
    const s = P.ctx.settings; if (s) { s.duoOpen = this.pref; saveSettings(s); }
    P.ctx.audio && P.ctx.audio.play && P.ctx.audio.play(this.want ? 'ui_open' : 'ui_close');
  }

  // Phone.update, before the auto-lower rules
  update(dt) {
    const P = this.phone, inp = P.ctx.input;
    if (P.upgradeStage !== this._stage) { this._stage = P.upgradeStage; if (this._stage === 'ready') this.nav = 'lodestone'; }
    if (!this.fits) return;
    if (P.isOpen) {
      if (inp && inp.pressed('KeyF') && !inp.down('ControlLeft') && !inp.down('ControlRight') && !P.typing && P._canUse()) { P._lastPhoneInput = P._now; this.toggle(); }
      const moving = this._moving, p = P.ctx.player;
      if (moving) { this._moveT += dt; this._stillT = 0; } else { this._moveT = 0; this._stillT = p && p.speed > 0.3 ? 0 : this._stillT + dt; }
      if (this.want) {
        this.openSeconds += dt;
        if (this._forced) this.set(false, 'forced');
        else if (this._moveT >= FOLD_MOVE_S - 1e-6 || (moving && inp.jog) || this._refused) this.set(false, 'move');
      } else if (this.auto && this._stillT >= UNFOLD_STILL_S - 1e-6 && !this._forced && !this._down && P._now - (P._lastPointerT || -1e9) > 0.5 && !this._spoken) this.set(true, 'still');
    } else if (this.want) this.set(false, 'lower');
    const t = this.want ? 1 : 0;
    if (this.f !== t) {
      const was = this.f;
      this.f = this.still ? t : t ? Math.min(1, this.f + dt / T_OPEN) : Math.max(0, this.f - dt / T_CLOSE);
      this._swing();
      if (was > 0 && this.f === 0) this._folded();
    }
    if (this.lit && this.time.textContent !== P.el.time.textContent) this.time.textContent = P.el.time.textContent;
  }
  // both halves of the left side about the hinge line (the middle of the seam), from edge-on to flat
  _swing() {
    const P = this.phone, f = this.f, v = P.views[this.nav], moving = f > 0 && f < 1;
    P.root.classList.toggle('duo-swing', f < 1);
    const e = 1 - Math.pow(1 - f, 2.2), tf = f >= 1 ? '' : `perspective(${PERSP}px) rotateY(${(88 * (1 - e)).toFixed(2)}deg)`;
    this.leaf.style.transform = tf;
    if (v.classList.contains('duo-l')) {
      v.style.transform = tf;
      // the same point in both boxes: the seam's middle, 180 px under the screen's top edge (see css/duo.css .duo-leaf)
      if (!v.style.transformOrigin || moving) v.style.transformOrigin = `${this.pane + HINGE / 2}px calc(180px - var(--ph-st))`;
    }
    this.leaf.style.setProperty('--sh', (0.55 * (1 - e)).toFixed(3));
  }

  info() { return { on: true, unfolded: this.fits && this.want, canOpen: this.fits, opens: this.opens, autoFolds: this.autoFolds, openSeconds: +this.openSeconds.toFixed(1) }; }
}
