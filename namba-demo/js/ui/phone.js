// =============================================================================
// The player's phone — a DOM overlay in #phone-root, held in the right hand.
//
// Poses (v2, "realistic raise / lower"):
//   'glance'  default while playing: the phone is held low at the bottom-right
//             edge; only its top shows, where the Dynamic-Island-style card
//             (ui/phone/glance.js) carries the next step (Lodestone) or the
//             vague Maps hint, and Aya's texts.
//   'up'      full view. Q / Tab / M / pad Y / touch button toggles it (the
//             cursor is freed to tap the screen); holding the RIGHT mouse
//             button raises it while held (mouse-look keeps working).
//             Raised, it lowers itself when you run, or after ~4.5 s of
//             walking. The motion is a spring: lift, tilt toward you, settle.
//   'down'    pocketed: before the game starts, paused, intro, end card, or
//             forced by pocket(true).
// Apps: Maps (generic indoor map — ui/phone/mapapp.js), Lodestone (the
// upgrade), Messages (Aya), Notes, Transit, home screen.
// v3: a dock (Messages · Maps · Lodestone once installed · Apps) at the bottom
// of the raised phone; Tab / Shift+Tab cycles apps while the phone is up; keys
// 1 / 2 / 3 answer Aya's reply chips (Messages, chips showing) or else jump to
// dock slot 1 / 2 / 3. Lodestone tracks your heading vs the route
// (ui/phone/track.js) and emits 'nav:track'. Full contract: notes/v3-phone.md.
//
// API (ctx.phone):
//   isOpen (= pose 'up'), app, open(app?), close(), toggle(), openApp(id) (emits 'phone:app' {app})
//   message({id, from, text, link?, replies?: [{id,text}], expectReply?})   a text (= emit 'phone:message')
//   showTyping(from, on) / 'phone:typing' {from, on}                      the "Aya is typing…" bubble
//   reply(i)          answer the pending text with chip i (0-based)  → 'phone:reply' {msgId, replyId, text}
//   pendingReply      the reply chips on screen ({msgId, from, replies}) or null
//   pose, setPose('up'|'glance'|'down'), pocket(bool)
//   pos            the phone's location belief {x,z,level,acc,heading,signal,noService}
//   handlesMessages = true (HUD skips its fallback banner)
//   search(q)      programmatic search (opens Maps)
//   --- demo upgrade (Lodestone) ---
//   offerLodestone()      Aya texts a link card (idempotent). v3: the phone never offers it by itself —
//                         the story decides when (no timer fallback any more)
//   installLodestone()    install (~1.8 s) -> calibration (~3 s) -> ready. Raises the phone.
//   positioningMode       'gps' | 'lodestone' (flips to 'lodestone' when stage 'ready' starts)
//   upgradeStage          'none' | 'offer' | 'installing' | 'calibrating' | 'ready'
//   stats()               live before/after numbers (see ui/phone/stats.js)
// Events: emits 'phone:pose' {pose, prev}, 'phone:open' / 'phone:close' {app},
//   'phone:search' {query,count}, 'phone:select' {id,kind,slot,key}, 'phone:route' {id,level},
//   'phone:arrive' {id}, 'phone:upgrade' {stage}, 'lodestone:arrive' {id}
//   'phone:app' {app, prev}, 'phone:reply' {msgId, replyId, text, from}, 'phone:stack' {open},
//   'nav:track' {state: 'on'|'drifting'|'off'|'rerouted', headingErr, lost}
//   v4 (notes/v4-phone.md): suggest(slotId|null), suggested, destination, setDestination(slotId), clearDestination();
//   'nav:destination' {slotId, name, app, suggested}, 'nav:arrived' {slotId, name, app}. Nothing routes until
//   the player picks from the "Where to?" list (both apps; 1–9 / ↑↓ Enter / click; / focuses the search box).
//   listens 'phone:message' {id?,from,text,time,link?,replies?}, 'phone:typing' {from,on}, 'quest:update', 'demo:arrive'
// =============================================================================
import { Positioning } from './phone/positioning.js?v=1cbbb27';
import { MapApp } from './phone/mapapp.js?v=1cbbb27';
import { HomeApp, NotesApp, MessagesApp, TransitApp } from './phone/apps.js?v=1cbbb27';
import { LodestoneApp } from './phone/lodestone.js?v=1cbbb27';
import { PhoneStats } from './phone/stats.js?v=1cbbb27';
import { Glance } from './phone/glance.js?v=1cbbb27';
import { buzzSound } from './phone/track.js?v=1cbbb27';
import { Destinations, DEST_KEYS } from './phone/destinations.js?v=1cbbb27';
import { CameraMode } from './phone/camera.js?v=1cbbb27';

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const lerp = (a, b, t) => a + (b - a) * t;
// v23: the bottom safe-area inset (the iPhone home indicator): the raised phone's dock keeps clear of it
let _sb = null;
function safeBottom() {
  if (_sb != null) return _sb;
  try {
    const d = document.createElement('div'); d.style.cssText = 'position:fixed;bottom:0;height:env(safe-area-inset-bottom,0px);width:0;visibility:hidden';
    document.body.appendChild(d); _sb = d.getBoundingClientRect().height || 0; d.remove();
  } catch (e) { _sb = 0; }
  return _sb;
}
addEventListener('resize', () => { _sb = null; });
// v11: the right safe-area inset (a landscape iPhone's notch side), read once per layout from a CSS probe
let _sr = null;
function safeRight() {
  if (_sr != null) return _sr;
  try {
    const d = document.createElement('div'); d.style.cssText = 'position:fixed;right:0;width:env(safe-area-inset-right,0px);height:0;visibility:hidden';
    document.body.appendChild(d); _sr = d.getBoundingClientRect().width || 0; d.remove();
  } catch (e) { _sr = 0; }
  return _sr;
}
addEventListener('resize', () => { _sr = null; });
// v26: the left one, for Duo's fit rule only
function safeLeft() {
  try {
    const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:0;width:env(safe-area-inset-left,0px);height:0;visibility:hidden';
    document.body.appendChild(d); const w = d.getBoundingClientRect().width || 0; d.remove(); return w;
  } catch (e) { return 0; }
}

// pose geometry (device units: the phone is 340 x 700)
const GLANCE_H = 126;          // how much of the phone's top shows in the glance pose (device px)
const GLANCE_S = 0.97;         // scale vs. the raised phone (held a touch further away)
const GLANCE_S_COMPACT = 0.9;  // v12: the same on a phone-sized (compact) touch screen (v13: 0.9 of the smaller v13 scale =
                               // the v12 card size, ~185 px wide at 750 x 342)
// v13 (Zack: "people weren't paying attention to the phone, nor understood what to do with it", mainly on phones): a text
// that arrives while the phone is lowered makes it buzz up into view for a few seconds (bigger, more of it showing, a
// green glow), rattles it, vibrates the real phone, and on touch a "tap your phone" cue points at it. An unanswered
// text (or Aya's Lodestone link) nudges again later.
const ALERT_S = 4.2;           // seconds the lowered phone stays popped up
const ALERT_H = 176;           // device px of the phone's top that show while it is popped up (vs GLANCE_H)
const ALERT_GROW = 1.12;       // its scale vs the raised phone's
const ALERT_AGAIN = [20, 45];  // seconds after an unanswered text: nudge again (then it stays quiet). v14: was 13 / 32 s
const CUE_MAX = 4;             // touch: the "tap your phone" cue shows on the first few alerts
const FLAT_BEZ = 8;            // v23: the raised touch phone's bezel (device px)
const FLAT_TOP = 6;            // v23: the raised touch phone's top edge sits this far under the viewport's top edge
const HZ_FRAC = 0.62;          // v41: the horizontal iPhone's height as a share of the viewport's
const HZ_MIN_H = 236, HZ_MAX_H = 300;      // ... within these (CSS px)
const HZ_SCALE = 0.8;            // ... drawn at this scale: the phone keeps its size on the glass, its screen holds 1.25x more each way
const HZ_RATIO = 2.16;         // ... and its length (an iPhone's proportions)
const HZ_LEFT = 232;           // ... what stays free left of it, beyond the safe area: the walk ring (to 160), 10, the 52 px buttons, 10
const HZ_MIN_W = 400;          // ... shorter than this it is no use: the tall phone
const HZ_ABOVE = 70;           // ... and what stays free above it: the app switcher, the action button
const WALK_LOWER_S = 3.5;      // seconds of walking with the phone up before it lowers itself
const WIDE_FRAC = 0.70;        // v12: the raised landscape phone's share of the screen width
const WALK_LOWER_WIDE_S = 1.0; // v12: the wide phone covers the crosshair and the look area: walking lowers it to the
                               // glance strip (which carries the next step) after ~1 s instead of 3.5 s

const HINT_S = 4, HINT_N = 2;  // the horizontal iPhone: "Walk or tap ⌄ to lower" shows this long, on this many raises
const HZ_TIGHT = 510;          // ... narrower than this (CSS px) its "Lower" button is only a chevron beside the action button
const CHEV = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9.5 12 15.5 18 9.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// critically-ish damped spring step (semi-implicit Euler, sub-stepped)
function spring(s, target, dt, w, z) {
  let t = dt;
  while (t > 0) {
    const h = Math.min(t, 1 / 120); t -= h;
    s.v += (-(w * w) * (s.x - target) - 2 * z * w * s.v) * h;
    s.x += s.v * h;
  }
}

export class Phone {
  constructor(ctx) {
    this.ctx = ctx;
    this.isOpen = false;
    this.app = 'messages';
    this.handlesMessages = true;
    // the final key bindings (for Story's hints): see notes/v3-phone.md
    this.keys = { raise: 'Q', lower: 'Q', apps: 'Tab', reply: ['1', '2', '3'], appSlots: ['1', '2', '3'], stack: 'V', install: 'Enter', pick: DEST_KEYS, search: '/', endRoute: 'X', openLink: 'Enter' };
    this.battery = 64;
    this.typing = false;
    this.upgradeStage = 'none';
    this.sway = null;          // override while Lodestone calibrates (figure-of-8 wave)
    this._scale = 1;
    this._play = 0;            // seconds of play
    this.pose = 'down';
    this._pocket = false;      // forced down (pocket(true))
    this._held = false;        // raised by the right mouse button (pointer stays locked)
    this._walkUp = 0;          // seconds walked with the phone up
    this._upAt = 0;            // time the phone was raised (no auto-lower right away)
    this._lastPhoneInput = -1e9;
    // springs: raise (0 glance .. 1 up), tilt (lags: lift, then tilt, then settle), pocket (1 = down)
    this._sp = { u: { x: 0, v: 0 }, tilt: { x: 0, v: 0 }, d: { x: 1, v: 0 }, a: { x: 0, v: 0 } };   // a: the alert pop (v13)
    this._alertT = 0; this._alertQ = null; this._alertMsg = null; this._cueN = 0;
    this._bob = { x: 0, y: 0 };
    this._low = { n: 0, t: 0, tap: false, walk: false };      // the "how to lower it" hint: raises it showed on, seconds left, ways already used
    this._now = 0;
  }

  // ---- demo upgrade API -------------------------------------------------------
  get positioningMode() { return this.pos ? this.pos.mode : 'gps'; }
  stats() {
    const s = this._stats ? this._stats.summary() : {};
    if (this.dest) { s.legs = this.dest.legStats(); s.destination = this.destination; }
    return s;
  }
  // ---- v4 destinations API (Story) — notes/v4-phone.md ------------------------
  suggest(slotId) { return this.dest ? this.dest.suggest(slotId || null) : false; }
  get suggested() { return this.dest ? this.dest.suggested : null; }
  get destination() {
    const C = this.dest && this.dest.current;
    return C ? { slotId: C.slotId, name: C.name, level: C.level, app: C.app, suggested: !!C.suggested, arrived: !!C.arrived } : null;
  }
  setDestination(slotId, opts) { return this.dest ? this.dest.set(slotId, opts || {}) : false; }
  clearDestination() { this.dest && this.dest.clear(); }
  // ---- v5 (notes/v5-nav.md) -----------------------------------------------------
  // the next thing to expect on the active route: { kind, dir, toLevel, dist, name, side, level, x, z, app, pass? } | null
  get nextMilestone() {
    if (this.upgradeStage === 'ready' && this.lodestone && this.lodestone.state === 'ready') return this.lodestone.milestone();
    return this.maps && this.maps.milestone ? this.maps.milestone() : null;
  }
  // End route (× / End / key X), same in both apps: no destination, calm "No route · Where to?", 'nav:end'
  endRoute(app) {
    const C = this.dest && this.dest.current; if (!C || C.arrived) return false;
    app = app || (this.app === 'lodestone' || this.app === 'maps' ? this.app : this.upgradeStage === 'ready' ? 'lodestone' : 'maps');
    this._ended = true;
    this.dest.clear();
    this.ctx.events.emit('nav:end', { app, slotId: C.slotId, name: C.name });
    this.ctx.audio && this.ctx.audio.play && this.ctx.audio.play('ui_close');
    return true;
  }
  // New destination at any time (key /, the search pill): the app's "Where to?" with the search box focused
  newDestination() {
    const a = this.app === 'maps' ? this.maps : this.app === 'lodestone' ? this.lodestone : null;
    if (!a) return false;
    if (a === this.lodestone && this.lodestone.state === 'ready' && !this.lodestone.picking) this.lodestone.choose(true);
    return !!(a.focusSearch && a.focusSearch());
  }
  // a place link in a text (item 5): open the active nav app on that place's card (Go = pick it)
  openPlace(id) {
    if (!id || !this.dest || !this.dest.resolve(id)) return false;
    this._lastPhoneInput = this._now;
    if (this.messages) this.messages._pinSeen = id;          // v23: the docked link card (apps.js _syncPin) has done its job
    const ld = this.upgradeStage === 'ready' && this.lodestone.state === 'ready';
    this.open(ld ? 'lodestone' : 'maps');
    if (ld) this.lodestone.preview(id); else this.maps.preview(id);
    this.ctx.events.emit('phone:link', { id, app: ld ? 'lodestone' : 'maps' });
    return true;
  }
  // opts (optional): { text, from, id, replies } — Aya's own line for the link card
  offerLodestone(opts) {
    if (this.upgradeStage !== 'none') return false;
    const o = opts && typeof opts === 'object' ? opts : {};
    this.ctx.events.emit('phone:message', { id: o.id || 'aya_lodestone', from: o.from || 'Aya', text: o.text || 'you’re lost aren’t you 😂 install Lodestone — it actually works indoors', link: 'lodestone', replies: o.replies });
    return true;
  }
  // ---- v3 messages API (Story) ------------------------------------------------
  message(m) { if (m && m.text) this.ctx.events.emit('phone:message', m); }
  showTyping(from, on = true) { this.ctx.events.emit('phone:typing', { from: from || 'Aya', on: !!on }); }
  reply(i) { return this.messages ? this.messages.reply(i) : false; }
  get pendingReply() { return this.messages ? this.messages.pending : null; }
  _noteOffer() {                // called by Messages when a link:'lodestone' text lands
    if (this.upgradeStage !== 'none') return;
    this.upgradeStage = 'offer'; this._offerAt = this._play;
    this.ctx.events.emit('phone:upgrade', { stage: 'offer' });
  }
  lodestoneAction() { if (this.upgradeStage === 'ready') this.openApp('lodestone'); else this.installLodestone(); }
  installLodestone() {
    if (['installing', 'calibrating', 'ready'].includes(this.upgradeStage)) return false;
    if (this.upgradeStage === 'none') this._noteOffer();
    this.open('lodestone');
    this.lodestone.start();
    this.messages && this.messages.render();
    return true;
  }

  async init() {
    const { ctx } = this;
    // stylesheet
    if (!document.querySelector('link[data-namba="phone-css"]')) {
      const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'css/phone.css?v=1cbbb27'; l.dataset.namba = 'phone-css';
      document.head.appendChild(l);
    }
    this.lowQ = ctx.engine && ctx.engine.qualityName === 'low';
    this.pos = new Positioning(ctx);
    this._stats = new PhoneStats(this);
    this.dest = new Destinations(this);
    this.pos.update(0);
    if (!this.pos.level) this.pos.level = (ctx.player && ctx.player.body.level) || '3F';
    this.root = (ctx.ui && ctx.ui.phone) || document.getElementById('phone-root');
    this._buildDom();
    this.home = new HomeApp(this, this.views.home);
    this.maps = new MapApp(this, this.views.maps);
    this.notes = new NotesApp(this, this.views.notes);
    this.messages = new MessagesApp(this, this.views.messages);
    this.transit = new TransitApp(this, this.views.transit);
    this.lodestone = new LodestoneApp(this, this.views.lodestone);
    this.glance = new Glance(this, this.el.isl);
    this.camera = new CameraMode(this);          // v23: camera mode (a viewfinder over the world)
    this.apps = { home: this.home, maps: this.maps, notes: this.notes, messages: this.messages, transit: this.transit, lodestone: this.lodestone };
    this._showApp('messages');
    this._applyPose(0, true);
    // signage finishes its content in the background (never awaited here)
    if (ctx.signage && ctx.signage.start) ctx.signage.start();
    // a pointer lock grabbed by a click on the world lowers the phone (unless it is held up by the right button)
    document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement && this.isOpen && !this._held && !this._locking) this.close(true); });
    this._bindHold();
    // v4: the destination lists' keys (1–9, ↑ ↓, Enter, /) — captured before the game sees them (no walking on ↑ ↓)
    addEventListener('keydown', (e) => this._listKey(e), true);
    ctx.events.on('nav:destination', () => { this._ended = false; });
    // v26: the foldable (never awaited: until it has loaded, and whenever it is off, this is the classic phone)
    addEventListener('resize', () => this._duoResolve());
    this._duoResolve();
  }

  // ---- v26: Duo, the foldable (ui/phone/duo.js, css/duo.css) ----------------------------------------------------------
  // Everything Duo does goes through _duo(): with this.duo null each seam is a no-op, and a throw inside Duo unmounts it for the
  // rest of the page and lets the classic phone carry on in the same frame.
  duoInfo() {
    const w = this._duoWhy || { on: false, why: '' }, D = this.duo;
    return { on: false, unfolded: false, canOpen: false, opens: 0, autoFolds: 0, openSeconds: 0, ...(this._duoLast || {}), ...(D ? D.info() : { on: false, unfolded: false, canOpen: false }), why: w.why, fallback: this._duoDead || null };
  }
  // an app is on screen (Open shows two)
  showing(id) { return this.isOpen && (this.app === id || !!(this.duo && this.duo.shows(id))); }
  _duo(name, ...a) {
    const D = this.duo; if (!D) return undefined;
    try { return D[name](...a); } catch (e) { this._duoFail(name, e); return undefined; }
  }
  _duoFail(where, e) {
    const D = this.duo; this.duo = null;
    const er = { kind: 'duo', where, msg: String((e && e.message) || e || 'unknown').slice(0, 160) };
    this._duoDead = `${where}: ${er.msg}`; this._duoWhy = { on: false, why: 'failed' };
    if (D) { this._duoLast = { opens: D.opens, autoFolds: D.autoFolds, openSeconds: D.openSeconds }; D.unmount(); this._layout(); }
    const ctx = this.ctx;
    if (ctx.errorLog && ctx.errorLog.length < 30) ctx.errorLog.push(er);        // (analytics may load later: it reads this list first)
    ctx.events.emit('app:error', er);
  }
  // the horizontal iPhone: phones only (a tablet has room for the tall one), not with ?duo or ?tallphone, and not in
  // the retired ?lodestone arc (Lodestone has no layout for it)
  _hzWant() {
    const { ctx } = this, q = ctx.params, has = (k) => !!(q && q.has && q.has(k));
    if (has('tallphone') || has('lodestone') || Math.min(innerWidth, innerHeight) > 500) return false;
    // no room for it beside the stick and the buttons, or for the app switcher and the action button above it (Safari's bars
    // showing, the oldest iPhones): the tall phone
    if (innerWidth - 12 - 2 * safeRight() - HZ_LEFT < HZ_MIN_W || innerHeight - this._hzUp() - HZ_MIN_H < HZ_ABOVE) return false;
    return !has('duo');      // (Duo has no setting any more: only ?duo asks for it)
  }
  // the horizontal iPhone's bottom edge, above the viewport's
  _hzUp() { return Math.max(6, safeBottom() - 8); }
  // the right margin of the unfolded phone: the bezel may sit in the notch-side inset, the screen may not
  _duoMargin() { return Math.max(12, safeRight() - FLAT_BEZ); }
  // two panes beside a world strip on a W px wide touch screen: the pane width (at most today's), or 0. The strip (>= 180 px) may
  // reach into the left inset (only the world is drawn there) but keeps at least 120 px beyond it for the controls. 28 = three
  // bezels' worth and the hinge: 8 + 8 round the cover, 12 between the panes... the leaf's outer bezel is inside its own reach.
  _duoFit(W, today) {
    const room = W - this._duoMargin() - 28, L = Math.ceil(safeLeft()), p = Math.min(today, Math.floor((room - Math.max(180, L + 120)) / 2));
    // the smallest phones (812 wide, 44 or 50 px insets): panes of exactly 290 beside a strip of at least 160, 110 of it for the controls
    return p >= 290 ? p : room - 580 >= Math.max(160, L + 110) && today >= 290 ? 290 : 0;
  }
  _duoWant() {
    const { ctx } = this, q = ctx.params, has = (k) => !!(q && q.has && q.has(k));
    if (this._duoDead) return { on: false, why: 'failed' };
    if (has('noduo')) return { on: false, why: '?noduo' };
    if (has('duo')) return { on: true, why: '?duo' };
    return { on: false, why: 'off' };                                          // switched off for everyone: ?duo is the only way in
  }
  _duoResolve() {
    if (this._flat && this._hz !== this._hzWant()) this._layout();
    const w = this._duoWhy = this._duoWant();
    if (!w.on) { const D = this.duo; if (D) { this.duo = null; this._duoLast = D.info(); D.unmount(); this._layout(); } return; }
    if (this.duo || this._duoBusy) return;
    this._duoBusy = true;
    const css = new Promise((ok, no) => {
      let l = document.querySelector('link[data-namba="duo-css"]');
      if (l) return ok();
      l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'css/duo.css?v=1cbbb27'; l.dataset.namba = 'duo-css';
      l.onload = () => ok(); l.onerror = () => { l.remove(); no(new Error('css/duo.css did not load')); };
      document.head.appendChild(l);
    });
    Promise.all([import('./phone/duo.js?v=1cbbb27'), css]).then(([m]) => {
      this._duoBusy = false;
      if (this._duoDead || this.duo || !this._duoWant().on) return;               // (switched off meanwhile)
      this.duo = new m.Duo(this);
      this._duo('mount');
    }).catch((e) => { this._duoBusy = false; this._duoFail('load', e); });
  }

  // the "Where to?" list on screen right now (Maps / Lodestone, phone up), or null
  _activeList() {
    if (!this.isOpen || this._held) return null;
    const a = this.app === 'maps' ? this.maps : this.app === 'lodestone' ? this.lodestone : null;
    return a && a.activeList ? a.activeList() : null;
  }
  _listKey(e) {
    if (!this.ctx.started || !this._canUse()) return;
    const t = e.target; if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const eat = () => { e.preventDefault(); e.stopPropagation(); this._lastPhoneInput = this._now; };
    // v5: the same route keys in both apps (phone up, not held): X ends the route, / = new destination (search)
    if (this.isOpen && !this._held && (this.app === 'maps' || this.app === 'lodestone') && !e.repeat) {
      if (e.code === 'KeyX') { const a = this.app === 'maps' ? this.maps : this.lodestone; if (a.closePreview && a.closePreview()) return eat(); if (this.endRoute(this.app)) return eat(); }
      if (e.code === 'Slash') { if (this.newDestination()) eat(); return; }
    }
    // v5: Enter on Messages opens the newest place link (when no Lodestone offer is waiting for Enter)
    if (this.isOpen && !this._held && this.app === 'messages' && (e.code === 'Enter' || e.code === 'NumpadEnter') && !e.repeat && this.upgradeStage !== 'offer') {
      const id = this.messages && this.messages.lastPlace; if (id && this.openPlace(id)) return eat();
    }
    // Esc on the steps of a route: back to the plain map, the route stays on (with the phone up Esc does nothing else)
    if (e.code === 'Escape' && !e.repeat && this.isOpen && !this._held && this.app === 'maps' && this.maps.sheet === 'steps') { this.maps.closePanel(); return eat(); }
    const L = this._activeList(); if (!L) return;
    const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
    if (m) {
      if (e.repeat) return eat();
      const i = +m[1] - 1; if (i >= L.items.length) return;          // beyond the list: the v3 dock slot
      eat();
      if (this._now - (this._appAt || -1e9) < 0.35) return;           // just switched app: no accidental pick
      L.pick(i); return;
    }
    if (L.chip) return;                                                // the "Next" chip: only its number (arrows still walk)
    if (e.code === 'ArrowDown' || e.code === 'ArrowUp') { eat(); L.move(e.code === 'ArrowDown' ? 1 : -1); return; }
    if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !e.repeat) {
      if (this.upgradeStage === 'offer' && !L.armed) return;          // Enter still installs Lodestone while it is offered
      eat(); L.pick(L.sel); return;
    }
    if (e.code === 'Slash' && !e.repeat) { const a = this.app === 'maps' ? this.maps : this.lodestone; if (a.focusSearch && a.focusSearch()) eat(); }
  }

  // right mouse button: raise while held (pointer lock stays: you can keep looking around)
  _bindHold() {
    const inp = this.ctx.input;
    addEventListener('mousedown', (e) => {
      if (e.button !== 2 || !inp || !inp.locked || !this._canUse()) return;
      if (this.isOpen) return;                       // already up via Q: nothing to hold
      this._held = true; this._lastPhoneInput = this._now;
      this.open(null, true);
    });
    addEventListener('mouseup', (e) => { if (e.button === 2 && this._held) this._releaseHold(); });
    addEventListener('blur', () => { if (this._held) this._releaseHold(); });
    document.addEventListener('contextmenu', (e) => { if (inp && (inp.locked || this._held) && this.ctx.started) e.preventDefault(); });
  }
  _releaseHold() {
    if (!this._held) return;
    this._held = false;
    // the install / calibration keeps the phone up until it's done
    if (this._busyUpgrade()) { this._keepUpAfterHold = true; return; }
    this.close(true);
  }
  _busyUpgrade() { return this.upgradeStage === 'installing' || this.upgradeStage === 'calibrating'; }
  _canUse() { const g = this.ctx.game; return !this.typing && !(g && (g.busy || g.paused || g.titleUp || g.intro || g._endCard)) && !this._pocket; }

  _buildDom() {
    const r = this.root;
    r.innerHTML = `
      <div class="ph-wrap" data-pose="down">
        <div class="ph-device">
          <i class="ph-btn ph-btn-a"></i><i class="ph-btn ph-btn-b"></i><i class="ph-btn ph-btn-c"></i><i class="ph-btn ph-btn-d"></i>
          <div class="ph-screen">
            <div class="ph-status"><span class="ph-time">10:42</span>
              <span class="ph-right"><span class="ph-sig"><i></i><i></i><i></i><i></i></span><span class="ph-net">5G</span><span class="ph-bat"><i></i><b>64</b></span></span></div>
            <div class="ph-views">
              <div class="ph-view" data-v="home"></div><div class="ph-view" data-v="maps"></div><div class="ph-view" data-v="notes"></div>
              <div class="ph-view" data-v="messages"></div><div class="ph-view" data-v="transit"></div><div class="ph-view" data-v="lodestone"></div>
            </div>
            <nav class="ph-dock" aria-label="Apps">
              <button data-app="messages"><i class="ph-d-ic ic-msg"><b class="ph-d-badge" hidden></b></i><span>Messages</span></button>
              <button data-app="maps"><i class="ph-d-ic ic-maps"></i><span>Maps</span></button>
              <button data-app="lodestone" hidden><i class="ph-d-ic ic-lode"><svg viewBox="0 0 32 32"><path d="M16 4 21 16 16 28 11 16Z" fill="#10192b" stroke="#ffb02e" stroke-width="1.8" stroke-linejoin="round"/><path d="M16 4 21 16H16Z" fill="#ffb02e"/><circle cx="16" cy="16" r="2" fill="#fff"/></svg></i><span>Lodestone</span></button>
              <button data-app="home"><i class="ph-d-ic ic-apps"><u></u><u></u><u></u><u></u></i><span>Apps</span></button>
              <kbd class="ph-d-k">Tab</kbd>
            </nav>
            <div class="ph-notif" hidden></div>
            <div class="ph-toast" hidden></div>
            <div class="ph-homebar"><i></i></div>
            <div class="ph-isl"></div>
          </div>
          <div class="ph-glare"></div>
        </div>
      </div>
      <div class="ph-band"><button type="button" class="ph-lower" aria-label="Lower phone">${CHEV}<span>Lower</span><i class="ph-hint" aria-hidden="true">Walk or tap ${CHEV} to lower</i></button></div>
      <div class="ph-peek" hidden></div>
      <button type="button" class="ph-cue" hidden><span class="ph-cue-t"></span><i aria-hidden="true"></i></button>`;
    this.wrap = r.querySelector('.ph-wrap');
    this.device = r.querySelector('.ph-device');
    this.views = {};
    r.querySelectorAll('.ph-view').forEach(v => { this.views[v.dataset.v] = v; });
    this.el = {
      time: r.querySelector('.ph-time'), sig: r.querySelectorAll('.ph-sig i'), net: r.querySelector('.ph-net'), bat: r.querySelector('.ph-bat'),
      batB: r.querySelector('.ph-bat b'), batI: r.querySelector('.ph-bat i'), notif: r.querySelector('.ph-notif'), toast: r.querySelector('.ph-toast'),
      peek: r.querySelector('.ph-peek'), isl: r.querySelector('.ph-isl'), sigBox: r.querySelector('.ph-sig'),
      dock: r.querySelector('.ph-dock'), band: r.querySelector('.ph-band'), lower: r.querySelector('.ph-lower'), hint: r.querySelector('.ph-hint'), screen: r.querySelector('.ph-screen'), cue: r.querySelector('.ph-cue'),
    };
    this.el.cue.addEventListener('click', (e) => { e.stopPropagation(); if (this._canUse()) this.open(this._alertMsg && this._alertMsg.app || 'messages'); });
    // "Lower" is the touch controls' phone button a second time (an open search box lets go first)
    this.el.lower.addEventListener('click', () => { const a = document.activeElement; if (a && this.root.contains(a)) a.blur(); this.ctx.input && this.ctx.input.tap && this.ctx.input.tap('phone'); });
    this.el.dock.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { this._lastPhoneInput = this._now; this._showApp(b.dataset.app); }));
    if (this.ctx.input && this.ctx.input.touch) this.el.dock.querySelector('.ph-d-k').remove();
    r.querySelector('.ph-homebar').addEventListener('click', () => this._showApp(this.app === 'home' ? (this.upgradeStage === 'ready' ? 'lodestone' : 'messages') : 'home'));
    this.el.notif.addEventListener('click', () => { this.el.notif.hidden = true; this.openApp(this._notifApp || 'messages'); });
    // the glance card is a button when the cursor is free (paused-less touch / unlocked mouse)
    this.el.isl.addEventListener('click', () => { if (this.pose === 'glance' && this._canUse()) this.open(this.glance.note ? 'messages' : null); });
    // pointer inside the phone never reaches the game
    for (const ev of ['pointerdown', 'mousedown', 'click', 'wheel', 'touchstart']) for (const el of [this.wrap, this.el.band]) el.addEventListener(ev, e => e.stopPropagation(), { passive: true });
    // recent pointer use on the screen keeps it up while you walk (you are reading / dragging the map)
    for (const ev of ['pointerdown', 'pointermove', 'wheel']) for (const el of [this.wrap, this.el.band]) el.addEventListener(ev, () => { if (this.isOpen) this._lastPointerT = this._now; }, { passive: true });
    this._layout();
    addEventListener('resize', () => this._layout());
  }

  _layout() {
    // scale the 340×700 device to the viewport (held low: the top ~85 % shows when up)
    let s = Math.max(0.55, Math.min(1.15, (innerHeight * 0.9) / 700, (innerWidth * 0.92) / 340));
    let dh = 700;
    const touch = !!(this.ctx.input && this.ctx.input.touch);
    this._touch = touch;
    const W = innerWidth, H = innerHeight;
    const legacyWide = touch && W > H && !!(this.ctx.params && this.ctx.params.has && this.ctx.params.has('widephone'));
    // v23 (Zack: "the in-game mobile is crammed ... the chat is trimmed, or the maps nav app becomes less useful"): on a touch
    // screen in landscape the raised phone is REAL SIZE (scale 1, no shrinking transform): a screen content box
    // FLAT_BEZ-slim bezel round it, 40 % of the width (300..400 px) and the viewport height minus 24 px (300..700), on the
    // right. Slim chrome: no status row (iOS hides it in landscape too) and a 40 px icon dock. The lowered glance card keeps its old size (_sRef).
    const flat = touch && W > H && !legacyWide;
    this._flat = flat;
    // v41 (Zack: "a simple iphone, just held horizontally"): on a phone-sized screen the raised phone is a whole iPhone on its
    // side, real size, in the bottom right corner: the street stays in view above it and to its left. ?tallphone: the v23 one.
    const hz = this._hz = flat && this._hzWant();
    // v11 touch (portrait "play anyway", or ?widephone): legibility first. A 390-px-tall landscape phone would get a 0.55 phone.
    if (touch && !flat) {
      if (H > W) { s = Math.max(0.6, Math.min(1, (W - 24) / 340, (H * 0.8) / 700)); dh = Math.round(Math.min(700, Math.max(430, (H - 14) / s))); }
      else { s = Math.max(0.56, Math.min(1, H / 560, (W * 0.42) / 340)); dh = Math.round(Math.min(700, Math.max(430, (H - 12) / s))); }
    }
    // the glance card's reference scale (v13's: a landscape phone held further away)
    let sRef = s, PW = 340, bez = 12, st = 50, dk = 92, viewH = null, sbot = 0;
    if (flat) {
      // v23 (Zack: "the phone dimension ratio is weird"): a REAL phone's proportions (about 2.1 : 1), held up close and
      // anchored under the top edge: its lower part runs off the bottom of the screen, like the lowered phone peeks up
      // from it. The visible part (status row .. viewport bottom) is the usable box: app view, then a slim dock.
      bez = FLAT_BEZ; st = 28; sbot = safeBottom(); dk = 40 + sbot;
      sRef = Math.max(0.56, Math.min(1, H / 560, (W * 0.42) / 340));
      let sw = Math.max(300, Math.min(400, Math.floor(W * 0.4)));
      if (this.duo) sw = this._duo('paneW', W, sw) || sw;      // v26: folded and unfolded panes are the same box
      s = 1; PW = sw + 2 * bez; dh = Math.max(Math.round(PW * 2.1), H - FLAT_TOP + bez + 60);
      viewH = Math.max(120, H - FLAT_TOP - bez - st - dk);
      if (hz) {
        const room = W - 12 - safeRight() - Math.ceil(safeLeft()) - HZ_LEFT;      // what is left beside the walk stick and the buttons: the phone gives way, not they
        s = HZ_SCALE;
        const ph = Math.max(HZ_MIN_H, Math.min(HZ_MAX_H, H * HZ_FRAC));      // on the glass
        dh = Math.round(ph / s);
        this._landW = Math.round(Math.min(room, ph * HZ_RATIO) / s);
        PW = 340; st = 0; dk = 0; viewH = dh - 2 * bez;
      }
    }
    this._dh = dh; this._sRef = sRef; this._flatPW = PW; this._bez = bez;
    this.wrap.style.height = dh + 'px';
    this.wrap.style.setProperty('--ph-h', dh + 'px');
    this.root.classList.toggle('ph-touch', touch);
    this.root.classList.toggle('ph-flat', flat);
    this.root.classList.toggle('ph-compact', dh < 640 || flat);
    this._scale = s;
    this.wrap.style.setProperty('--s', s.toFixed(3));
    // v23: the app view box (every app's .ph-view): the screen minus the status row and the dock. Apps lay out inside it.
    const rs = this.root.style;
    rs.setProperty('--bez', bez + 'px'); rs.setProperty('--ph-st', st + 'px'); rs.setProperty('--ph-dk', dk + 'px');
    const vh2 = viewH != null ? viewH : dh - 2 * bez - st - dk;
    rs.setProperty('--ph-sb', sbot + 'px');
    const vw2 = (hz ? this._landW : PW) - 2 * bez;
    rs.setProperty('--ph-view-w', vw2 + 'px'); rs.setProperty('--ph-view-h', vh2 + 'px');
    this.viewBox = { w: vw2, h: vh2 };
    this.root.classList.toggle('ph-hz', hz);
    // the horizontal iPhone's app switcher stands on the page above the phone, not in the phone's moving, scaled box (css .ph-band)
    const dock = this.el.dock;
    if (hz) { if (dock.parentNode !== this.el.band) this.el.band.appendChild(dock); }
    else if (dock.parentNode === this.el.band) this.el.screen.insertBefore(dock, this.el.notif);
    // light like the tall phone; ?phonedark: dark Messages and night Maps (css/phone.css .ph-dark, mapapp.js _theme)
    const q = this.ctx.params; this._hzDark = hz && !!(q && q.has && q.has('phonedark'));
    this.root.classList.toggle('ph-dark', this._hzDark);
    // the touch controls and the station captions lay themselves out round it (css/touch.css, html.ph-hz)
    document.documentElement.classList.toggle('ph-hz', hz);
    document.documentElement.classList.toggle('ph-hz-tight', hz && this._landW * s < HZ_TIGHT);
    document.documentElement.style.setProperty('--ph-hz-top', (hz ? Math.round(dh * s + this._hzUp()) : 0) + 'px');      // its top edge, from the viewport's bottom
    // v12 (item 2b): on a short landscape screen (a phone held sideways) the RAISED phone turns sideways too (opt-in now: ?widephone)
    const wide = hz || (legacyWide && dh < 640);
    this._wideOK = wide;
    // v12 (lead / Zack: the lowered card was 301×100 at 852×393, too big): a phone-sized screen holds it further away
    // v23: relative to _sRef; the flat phone's screen is 24 px wider than v13's, so the card gets a touch smaller scale
    this._gS = flat ? GLANCE_S_COMPACT * 0.93 : touch && dh < 640 ? GLANCE_S_COMPACT : GLANCE_S;
    if (!hz) this._landW = wide ? Math.round(Math.min(820, Math.max(540, (innerWidth * WIDE_FRAC) / s))) : 340;
    if (!wide && this.land) this._setLand(false);
    else if (wide && this.isOpen && !this.land) this._setLand(true);
    // where the raised phone starts, from the right edge (CSS px): the touch HUD keeps left of it (contract: Shell)
    // v23: the lowered card's effective scale (CSS sizes its small texts so they come out at a readable size on screen)
    this.root.style.setProperty('--ph-gs', (sRef * this._gS).toFixed(3));
    this.upGap = Math.round((wide ? this._landW : flat ? PW : 340) * s + 12 + (touch ? safeRight() : 0));
    // v23: the flat phone reuses the v12 wide-phone hooks (html.ph-wide + --ph-wide-gap): the touch buttons stack in the
    // free strip left of it, the tutorial hints step aside, and the upper half of the left strip turns the view
    document.documentElement.style.setProperty('--ph-wide-gap', (wide || flat ? this.upGap : 0) + 'px');
    if (this.land || flat) document.documentElement.classList.toggle('ph-wide', this.isOpen);
    if (this.duo) this._duo('layout');
    this._poseDirty = true;
    this._landDirty = true;
  }
  // the wide layout on / off (the class drives css/phone.css .ph-land; the apps re-measure their free bands)
  _setLand(on) {
    on = !!on;
    if (on === !!this.land) return;
    this.land = on;
    this.root.classList.toggle('ph-land', on);
    document.documentElement.classList.toggle('ph-wide', on && this.isOpen);
    if (!on) { this.wrap.style.width = ''; this._curW = 340; }
    this._landDirty = true; this._poseDirty = true;
    try { this.lodestone && this.lodestone.onLayout && this.lodestone.onLayout(); if (this.maps) this.maps._dirty = true; } catch (e) { /* ignore */ }
  }

  // ------------------------------------------------------------------ API ---
  // open = raise to full view. hold: raised by the right mouse button (the pointer stays locked)
  open(app, hold) {
    if (app) this._showApp(app);
    if (this.isOpen) { if (!hold && this._held) { this._held = false; this._unlockForUse(); } return; }
    this.isOpen = true;
    if (this.ctx.input && this.ctx.input.holdRun) this.ctx.input.holdRun(true);      // running lowers the phone: a sticky run waits until it is down
    this._upAt = this._now; this._walkUp = 0; this._raises = (this._raises || 0) + 1;
    const H = this._low; H.t = this._hzWantHint() ? HINT_S : 0; H.counted = false;
    if (this._wideOK) this._setLand(true);
    document.documentElement.classList.toggle('ph-wide', !!(this.land || this._flat));
    this.wrap.classList.add('open');
    this.root.classList.add('ph-is-open');
    if (!hold) this._unlockForUse();
    this.maps._dirty = true;
    if (this.app === 'messages') { if (!(this.duo && this._duo('stay'))) this.messages.onShow(); }
    else if (this.app === 'maps') this.maps.onShow();          // v23: the badge's words show for 5 s again, the floor strip is placed
    this.glance.clearNote(true);
    this._endAlert(true);
    this._badges();
    this.ctx.audio && this.ctx.audio.play && this.ctx.audio.play('ui_open');
    this.ctx.events.emit('phone:open', { app: this.app });
    this._setPose('up');
    if (this.duo) this._duo('raised');
  }
  // the horizontal iPhone says how it is lowered: on its first two raises, until the player has done it both ways
  _hzWantHint() { const H = this._low; return !!this._hz && H.n < HINT_N && !(H.tap && H.walk); }
  _hzHint(dt) {
    const H = this._low, S = this.ctx.game && this.ctx.game.story;
    // it waits while the walkthrough points at something on the phone (answer Aya, pick a place): one instruction at a time
    const on = this.isOpen && !!this._hz && H.t > 0 && this._now - this._upAt > 0.6 && !(S && S.tut && S.tut.pointing);
    if (on) { H.t -= dt; if (!H.counted) { H.counted = true; H.n++; } }
    if (on !== !!H.on) { H.on = on; this.el.hint.classList.toggle('on', on); }
  }
  _unlockForUse() { try { this.ctx.input.exitLock(); } catch (e) { /* ignore */ } }
  close(fromLock) {
    if (!this.isOpen) return;
    const wasHeld = this._held;
    this.isOpen = false; this._held = false; this._keepUpAfterHold = false;
    if (this.ctx.input && this.ctx.input.holdRun) this.ctx.input.holdRun(false);
    document.documentElement.classList.remove('ph-wide');       // (the wide layout itself stays until it is down: _applyPose)
    this.wrap.classList.remove('open');
    this.root.classList.remove('ph-is-open');
    const a = document.activeElement; if (a && this.root.contains(a)) a.blur();
    this.typing = false;
    const g = this.ctx.game;
    // re-grab the mouse for looking (only with a live user gesture: an auto-lower without one would be refused)
    const act = !navigator.userActivation || navigator.userActivation.isActive;
    if (!fromLock && !wasHeld && act && !(g && (g.paused || g._endCard)) && !(this.ctx.input && this.ctx.input.locked)) {
      this._locking = true; try { this.ctx.input.requestLock(); } catch (e) { /* ignore */ } setTimeout(() => { this._locking = false; }, 300);
    }
    this.ctx.audio && this.ctx.audio.play && this.ctx.audio.play('ui_close');
    this.ctx.events.emit('phone:close', { app: this.app });
    this._badges();
    this._setPose(this._wantDown() ? 'down' : 'glance');
  }
  toggle() { this.isOpen ? this.close() : this.open(); }
  openApp(id) { this.open(id); }
  search(q) { this.open('maps'); this.maps.input.value = q; this.maps.doSearch(q); }
  setPose(p) {
    if (p === 'up') this.open();
    else if (p === 'glance') { this._pocket = false; if (this.isOpen) this.close(); else this._setPose(this._wantDown() ? 'down' : 'glance'); }
    else if (p === 'down') this.pocket(true);
  }
  pocket(on) {
    this._pocket = !!on;
    if (on && this.isOpen) this.close(true);
    this._setPose(this.isOpen ? 'up' : this._wantDown() ? 'down' : 'glance');
  }
  _wantDown() {
    const { ctx } = this, g = ctx.game;
    return this._pocket || !!(this.camera && this.camera.active) || !ctx.started || !!(g && (g.titleUp || g.paused || g.intro || g._endCard));
  }
  _setPose(p) {
    if (p === this.pose) return;
    const prev = this.pose;
    this.pose = p;
    this.wrap.dataset.pose = p;
    this.root.classList.toggle('ph-glance', p === 'glance');
    this.el.peek.hidden = p !== 'glance';          // (game.css lifts the captions above the phone while this marker shows)
    if (p === 'glance') this.glance.refresh(true);
    this._poseDirty = true;
    this.ctx.events.emit('phone:pose', { pose: p, prev });
  }

  _showApp(id) {
    if (!this.views[id]) return;
    const prev = this.app;
    this.app = id;
    if (!(this.duo && this._duo('show', id))) {
      for (const k in this.views) this.views[k].classList.toggle('on', k === id);
      this.el.screen.dataset.app = id;
      this.el.dock.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.app === id));
    }
    const a = this.apps && this.apps[id];
    if (a && a.onShow) a.onShow();
    this._badges();
    if (prev !== id && this.apps) {
      this._appAt = this._now;
      if (id === 'messages' && this.el.notif) this.el.notif.hidden = true;
      this.ctx.events.emit('phone:app', { app: id, prev });
    }
  }
  // the dock's apps in order (Lodestone only once it is installed)
  _dockApps() { return ['messages', 'maps'].concat(this.upgradeStage === 'ready' ? ['lodestone'] : []); }
  _cycleApp(dir) {
    const L = this._dockApps(); let i = L.indexOf(this.app);
    i = i < 0 ? (dir > 0 ? 0 : L.length - 1) : (i + dir + L.length) % L.length;
    this._showApp(L[i]);
  }
  // Lodestone joins the dock once it is installed (with a small arrival glow)
  _dockAddLodestone() {
    const b = this.el.dock.querySelector('[data-app="lodestone"]');
    if (!b || !b.hidden) return;
    b.hidden = false; b.classList.add('new');
    setTimeout(() => b.classList.remove('new'), 4200);
  }
  // unread badges: home screen + dock (a reply waiting counts as 1 while you are not looking at the thread)
  _badges() {
    const M = this.messages; if (!M) return;
    const n = M.unread || (M.pending && !this.showing('messages') ? 1 : 0);
    this.home && this.home.badge('messages', n);
    const b = this.el.dock.querySelector('.ph-d-badge');
    if (b) { b.hidden = !n; b.textContent = n; }
  }

  // in-phone notification banner (or, with the phone lowered, in the glance card)
  notify(app, msg) {
    if (app === 'messages' && msg) {
      this.ctx.audio && this.ctx.audio.play && this.ctx.audio.play('phone_buzz');
      this._notifApp = app;
      const html = `<i class="ph-n-ic ic-msg"></i><div><b>${esc(msg.title)}</b><span>${msg.reply ? 'tap to reply' : 'now'}</span><p>${esc(msg.text)}</p></div>`;
      if (this.isOpen && !this.showing('messages')) {
        this.el.notif.innerHTML = html; this.el.notif.hidden = false;
        clearTimeout(this._nT); this._nT = setTimeout(() => { this.el.notif.hidden = true; }, 5000);
      } else if (!this.isOpen) {
        this.glance.showNote(msg);
        // v13: buzz up into view (once the phone is lowered, not pocketed: _alertTick)
        const offer = this.upgradeStage === 'offer' && this._play - (this._offerAt || 0) < 1;
        this._alertMsg = { msg, offer, reply: !!msg.reply, at: this._now, n: 0, app: 'messages' };
        this._alertQ = true;
      }
      this._badges();
    }
    if (app === 'notes') this.home && this.home.badge('notes', '!');
  }
  // a short vibration (Lodestone off-route): the device rattles, the glance card flashes, a soft buzz
  vibrate() {
    this._rattle();
    buzzSound(this.ctx);
  }
  // the device rattles + the glance card flashes + the real phone vibrates (no sound: callers choose it)
  _rattle(pattern = [70, 60, 70]) {
    this._buzzT = 0.62;
    const isl = this.el.isl; isl.classList.remove('buzz'); void isl.offsetWidth; isl.classList.add('buzz');
    clearTimeout(this._bzT); this._bzT = setTimeout(() => isl.classList.remove('buzz'), 900);
    try { const inp = this.ctx.input; if (inp && inp.touch && navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate(pattern); } catch (e) { /* ignore */ }
  }

  // ---- v13: the lowered phone asks for attention ------------------------------------------------------------------
  // _alertQ: a text arrived while lowered → pop now, or as soon as the phone is back in the glance pose (not while
  // pocketed: intro / pause). An unanswered text (pending reply chips, or the Lodestone offer) pops again at ALERT_AGAIN.
  _alertTick(dt) {
    const A = this._alertMsg;
    if (this.isOpen || !A) { if (this._alertT > 0 || this.root.classList.contains('ph-alert')) this._endAlert(); return; }
    if (this._alertT > 0) {
      this._alertT -= dt; this._poseDirty = true;
      if (this.pose !== 'glance') { this._alertT = 0; this._alertQ = true; }       // pocketed mid-pop: pop again later
      if (this._alertT <= 0) this._endAlert();
      else this._placeCue();
      return;
    }
    const waiting = !!(this.messages && this.messages.pending) || (A.offer && this.upgradeStage === 'offer');   // (v13 critic: any unanswered text, not only this one)
    if (!this._alertQ && waiting && A.n <= ALERT_AGAIN.length && this._now - A.at >= ALERT_AGAIN[A.n - 1]) {
      this._alertQ = true; this.glance.showNote(A.msg);                              // the note card comes back with it
    }
    if (this._alertQ && this.pose === 'glance' && !this._wantDown()) {
      this._alertQ = false; A.n++; A.at = A.n === 1 ? this._now : A.at;
      this._alertT = ALERT_S; this._poseDirty = true;
      this.root.classList.add('ph-alert');
      this._rattle(A.n === 1 ? [80, 70, 80] : [60]);
      if (A.n > 1) this.ctx.audio && this.ctx.audio.play && this.ctx.audio.play('phone_buzz');   // (the first one buzzed in notify)
      this._showCue(A);
    }
    if (!waiting && !this._alertQ && A.n > 0 && this._alertT <= 0) this._alertMsg = null;   // (v13 critic: not in the frame it pops)
  }
  // v14 (touch): the phone is popped up for a text, or its "Aya texted you · tap your phone" cue is on screen. The
  // tutorial's own line says the same thing and sat on top of both (playtest screenshot), so it steps aside meanwhile.
  get cueing() { return !this.isOpen && (this.root.classList.contains('ph-alert') || !!(this.el && this.el.cue && !this.el.cue.hidden)); }
  _endAlert(opened) {
    this._alertT = 0; this._poseDirty = true;
    this.root.classList.remove('ph-alert');
    if (this.el && this.el.cue) this.el.cue.hidden = true;
    if (opened) { this._alertQ = false; this._alertMsg = null; }
  }
  // touch: a cue left of the lowered phone, level with its card ("Aya texted · tap your phone")
  _showCue(A) {
    const c = this.el.cue;
    if (!this._touch || this._cueN >= CUE_MAX) { c.hidden = true; return; }
    this._cueN++;
    const who = esc(A.msg.title || 'Aya');
    c.querySelector('.ph-cue-t').innerHTML = A.offer ? `<b>${who} sent you an app</b><span>Tap your phone to see it</span>`
      : A.reply ? `<b>${who} texted you</b><span>Tap your phone to reply</span>` : `<b>${who} texted you</b><span>Tap your phone to read it</span>`;
    c.hidden = false; c.classList.remove('in'); void c.offsetWidth; c.classList.add('in');
    this._placeCue();
  }
  _placeCue() {
    const c = this.el.cue; if (c.hidden) return;
    const r = this.el.isl.getBoundingClientRect();
    if (!r.width) return;
    const top = Math.round(Math.max(8, Math.min(innerHeight - 60, r.top + r.height / 2))), right = Math.round(innerWidth - r.left + 12);
    if (top !== this._cueY || right !== this._cueX) { this._cueY = top; this._cueX = right; c.style.top = top + 'px'; c.style.right = right + 'px'; }
  }
  toastIn(t) {
    this.el.toast.textContent = t; this.el.toast.hidden = false;
    clearTimeout(this._tT); this._tT = setTimeout(() => { this.el.toast.hidden = true; }, 1800);
  }

  // ---------------------------------------------------------------- update ---
  update(dt) {
    const { ctx } = this;
    const inp = ctx.input;
    this._now += dt;
    // while the phone is up: Tab / Shift+Tab cycles the apps (instead of lowering it), 1/2/3 reply or switch apps
    let tabbed = false;
    if (this.isOpen && !this.typing && inp && this._canUse()) {
      if (inp.pressed('Tab')) {
        tabbed = true; this._lastPhoneInput = this._now;          // (never lowers the phone; ignored during the install)
        if (!this._busyUpgrade()) this._cycleApp(inp.down && (inp.down('ShiftLeft') || inp.down('ShiftRight')) ? -1 : 1);
      }
      for (let k = 0; k < 3; k++) {
        if (!(inp.pressed('Digit' + (k + 1)) || inp.pressed('Numpad' + (k + 1)))) continue;
        this._lastPhoneInput = this._now;
        // chips on screen answer; otherwise the number is a dock slot (a short guard after a switch: no accidental reply)
        if (this.app === 'messages' && this.messages.pending && this._now - (this._appAt || -1e9) > 0.35) this.messages.reply(k);
        else if (!this._busyUpgrade()) { const L = this._dockApps(); if (L[k]) this._showApp(L[k]); }
        break;
      }
    }
    const pressed = inp && (typeof inp.action === 'function' ? inp.action('phone') : (inp.pressed('KeyQ') || inp.pressed('Tab')));
    if (pressed && this.camera && this.camera.active) this.camera.close(true);     // v23: Q / the phone button leaves camera mode
    else if (pressed && !tabbed && this._canUse()) {
      this._lastPhoneInput = this._now;
      const M = this.messages;
      if (this.isOpen && this._held) { this._held = false; this._unlockForUse(); }          // Q while holding: keep it up, free the cursor
      else if (!this.isOpen && (this.glance.note || (M.pending && M.unread > 0))) { this.open('messages'); this._openTo = null; }
      else { if (this.isOpen) this._low.tap = true; this.toggle(); }
    }
    // V: expand / collapse Lodestone's 3D stack while the phone is up
    if (this.isOpen && !this.typing && inp && inp.pressed('KeyV') && this.app === 'lodestone') this.lodestone.toggleStack();
    this.pos.update(dt);
    this._stats.update(dt);
    this.dest.update(dt);
    // the upgrade: keyboard (Enter / E while the offer is on screen). v3: no timer fallback — Story calls offerLodestone()
    if (ctx.started && !ctx.paused && !(ctx.game && ctx.game.paused)) this._play += dt;
    this.messages.update(dt);
    if (this.camera.active) { const g = ctx.game; if (g && (g.paused || g._endCard || g.titleUp || g.ended)) this.camera.close(false); }
    if (this.el.screen.dataset.stage !== this.upgradeStage) this.el.screen.dataset.stage = this.upgradeStage;   // (the dock hides during install / calibration)
    if (this._buzzT > 0) { this._buzzT -= dt; this._poseDirty = true; }
    this._alertTick(dt);
    if (this.isOpen && this.upgradeStage === 'offer' && !this.typing && inp && (inp.pressed('Enter') || inp.pressed('KeyE') || inp.pressed('KeyI'))) this.installLodestone();
    if (this._keepUpAfterHold && !this._busyUpgrade() && this._now - this._upAt > 1) { this._keepUpAfterHold = false; if (!this._held) this.close(true); }
    if (this.duo) this._duo('update', dt);          // v26: before the auto-lower rules (walking folds it first)
    this._autoPose(dt);
    this._hzHint(dt);
    // battery: drains faster while the screen is on
    this.battery = Math.max(3, this.battery - dt * (this.isOpen ? 1 / 75 : 1 / 420));
    // status bar (cheap DOM writes only when values change)
    this._statT = (this._statT || 0) - dt;
    if (this._statT <= 0) {
      this._statT = 0.5;
      const t = ctx.clock.hhmm;
      if (this.el.time.textContent !== t) this.el.time.textContent = t;
      const bars = this.pos.signal;
      this.el.sig.forEach((b, i) => b.classList.toggle('on', i < bars));
      this.el.net.textContent = this.pos.net;
      this.el.net.classList.toggle('none', this.pos.noService);
      this.el.sigBox.classList.toggle('none', this.pos.noService);
      const bt = Math.round(this.battery);
      if (this.el.batB.textContent !== String(bt)) { this.el.batB.textContent = bt; this.el.batI.style.width = `${bt}%`; }
      this.el.bat.classList.toggle('low', bt <= 20);
      if (this.isOpen) this.maps.tick();
    }
    this._applyPose(dt);
    if (this._landDirty) { this._landDirty = false; try { this.lodestone.onLayout(); this.maps._dirty = true; } catch (e) { /* ignore */ } }
    this.maps.update(dt, this.showing('maps'));
    this.lodestone.update(dt, this.showing('lodestone'), this.pose === 'glance', this.pose !== 'down');
    if (this.showing('transit')) this.transit.update(dt);
    this.glance.update(dt, this.pose === 'glance');
    // v5: Maps' milestone changes ('nav:milestone'; Lodestone emits its own from its route tick)
    this._msT = (this._msT || 0) - dt;
    if (this._msT <= 0 && this.upgradeStage !== 'ready' && this.maps.milestone) {
      this._msT = 0.5;
      const m = this.maps.milestone(), key = m ? [m.kind, m.dir, m.toLevel, m.name || ''].join('|') : '';
      if (key !== this._msKey) { this._msKey = key; if (m) ctx.events.emit('nav:milestone', m); }
    }
  }

  // pocket / glance / auto-lower
  _autoPose(dt) {
    const { ctx } = this, p = ctx.player, inp = ctx.input;
    const down = this._wantDown();
    if (down && this.pose !== 'down') { if (this.isOpen) this.close(true); this._setPose('down'); return; }
    if (!down && this.pose === 'down' && !this.isOpen) this._setPose('glance');
    if (!this.isOpen) { this._walkUp = 0; return; }
    // raised: walking on lowers it to the glance pose (not during the install / calibration / reveal,
    // not while the cursor is busy in the phone)
    const sp = p ? (p.speed || 0) : 0;
    const moving = !!(inp && (Math.abs(inp.move.x) > 0.1 || Math.abs(inp.move.y) > 0.1)) && sp > 0.45;
    const running = moving && !!(inp && inp.jog) && sp > 1.3;
    const protectedUp = this._busyUpgrade() || (this.lodestone && this.lodestone.revealing) || this.typing || this._now - this._upAt < 1.2
      || this._now - (this._lastPointerT || -1e9) < 2.5;
    if (protectedUp) { this._walkUp = 0; return; }
    if (running) { this._low.walk = true; this.close(); return; }
    if (this._held) { this._walkUp = 0; return; }                    // holding it up on purpose
    this._walkUp = moving ? this._walkUp + dt : Math.max(0, this._walkUp - dt * 2);
    if (this._walkUp > (this.land && !this._hz ? WALK_LOWER_WIDE_S : WALK_LOWER_S)) { this._low.walk = true; this.close(); }
  }

  // the hand: spring-driven transform (lift, tilt, settle) + walking bob
  _applyPose(dt, snap) {
    const S = this._sp, pose = this.pose;
    const uT = pose === 'up' ? 1 : 0, dT = pose === 'down' ? 1 : 0;
    if (snap) { S.u.x = uT; S.tilt.x = uT; S.d.x = dT; S.u.v = S.tilt.v = S.d.v = 0; }
    else {
      spring(S.u, uT, dt, 13, 0.82);
      spring(S.tilt, uT, dt, uT ? 9.5 : 15, uT ? 0.5 : 0.9);      // tilts toward you a beat after the lift, with a small settle
      spring(S.d, dT, dt, 11, 1);
    }
    const aT = this._alertT > 0 && pose === 'glance' ? 1 : 0;           // v13: the alert pop (a springy rise, a slower settle)
    if (snap) { S.a.x = aT; S.a.v = 0; } else spring(S.a, aT, dt, aT ? 11 : 7, aT ? 0.55 : 0.95);
    const settled = Math.abs(S.u.x - uT) < 1e-3 && Math.abs(S.u.v) < 1e-3 && Math.abs(S.tilt.x - uT) < 1e-3 && Math.abs(S.tilt.v) < 1e-3 && Math.abs(S.d.x - dT) < 1e-3 && Math.abs(S.d.v) < 1e-3
      && Math.abs(S.a.x - aT) < 1e-3 && Math.abs(S.a.v) < 1e-3;
    // walking bob / turning sway
    const p = this.ctx.player;
    let bx = 0, by = 0, br = 0;
    if (this.sway) { bx = this.sway.x; by = this.sway.y; br = this.sway.r; }
    else if (p) {
      const sp = Math.min(1, (p.speed || 0) / 1.6), ph = p.bobPhase || 0;
      const amp = S.u.x > 0.5 ? 1 : 1.6;                              // a lowered phone swings more
      const tx = Math.cos(ph) * 4 * sp * amp, ty = Math.abs(Math.sin(ph)) * 5 * sp * amp;
      const k = 1 - Math.exp(-(dt || 0) * 8);
      this._bob.x += (tx - this._bob.x) * k; this._bob.y += (ty - this._bob.y) * k;
      bx = this._bob.x; by = this._bob.y;
    }
    if (this._buzzT > 0) {                                            // vibration: a fast small rattle of the whole device
      const k = Math.min(1, this._buzzT / 0.12), on = Math.sin(this._buzzT * 30) > -0.3 ? 1 : 0.25;  // two short pulses
      bx += Math.sin(this._now * 170) * 2.6 * k * on; br += Math.sin(this._now * 150 + 1) * 0.9 * k * on;
    }
    const moving = Math.abs(bx) + Math.abs(by) > 0.05 || this.sway || this._buzzT > 0;
    if (settled && !moving && !this._poseDirty && !snap) return;
    this._poseDirty = false;
    const vw = innerWidth, s = this._scale, sR = this._sRef || s, a = Math.max(0, S.a.x), DH = this._dh || 700, flat = !!this._flat;
    // (v13: popped up by an alert; on a desktop a gentler pop: the card is already large there)
    const sg = lerp(sR * (this._gS || GLANCE_S), sR * (this._touch ? ALERT_GROW : GLANCE_S * 1.04), a), GH = lerp(GLANCE_H, this._touch ? ALERT_H : 150, a);
    const u = S.u.x, tl = S.tilt.x, d = S.d.x;
    // v12: the wide (landscape) phone morphs from the portrait one as it rises, and back as it lowers; the wide
    // layout drops once the phone is back down to the glance
    if (this.land && !this.isOpen && u < 0.08) this._setLand(false);
    const uc = Math.max(0, Math.min(1, u)), ue = uc * uc * (3 - 2 * uc);
    const PW = this.land ? Math.round(lerp(340, this._landW, ue)) : flat ? this._flatPW : 340;
    if (PW !== this._curW) { this._curW = PW; this.wrap.style.width = PW + 'px'; this._landDirty = true; }
    // up: just right of the crosshair (you can still see where you walk), bottom 35 px below the edge.
    // v11 touch: wholly on screen against the right edge (the dock and reply chips are what you tap), clear of the
    // left thumb's stick; portrait: centred.
    const uw = PW * s;
    let upCx = Math.max(uw / 2 + 8, Math.min(vw - uw / 2 - 16, vw / 2 + uw / 2 + 28)), upY = 35;
    if (this._touch) { upY = this._hz ? -this._hzUp() : flat ? DH - innerHeight + FLAT_TOP : -6; upCx = innerHeight > vw ? vw / 2 : vw - uw / 2 - 12 - safeRight(); }
    if (this.duo) { const x = this._duo('upCx', uw, vw); if (x != null) upCx = x; }
    // glance: bottom-right corner, only the top GLANCE_H shows
    const gw = (flat ? PW : 340) * sg, gCx = Math.min(vw - gw / 2 - 8 - (this._touch ? safeRight() : 0), Math.max(vw * 0.62, vw - 36 - gw / 2)), gY = DH * sg - GH * sg;
    const sc = lerp(sg, s, u);
    const cx = lerp(gCx, upCx, u);
    let y = lerp(gY, upY, u);
    y += d * (GH * sg + 60);                                          // pocketed: slides out of view
    // (a wide phone tilts less: its corners stay on screen; v13: popped up by an alert, it turns toward you a little)
    const rz = lerp(3.2 - a * 2.4, flat ? 0 : this.land ? -0.35 : -1.2, u) + br;
    const rx = lerp(9, flat ? 0 : 2.5, tl);                                      // tilted away a little when lowered
    const lift = Math.sin(Math.PI * Math.min(1, Math.max(0, u))) * -14; // a little arc on the way up
    this.wrap.style.transform = `translate3d(${(cx - PW / 2 + bx).toFixed(1)}px, ${(y + by + lift).toFixed(1)}px, 0) scale(${sc.toFixed(4)}) rotate(${rz.toFixed(2)}deg)`;
    this.device.style.transform = `rotateX(${rx.toFixed(2)}deg)`;
    this.wrap.style.filter = u < 0.6 ? `brightness(${(0.88 + u * 0.2).toFixed(3)})` : '';
    // the glance strip's on-screen height (for HUD layout), 0 when not glancing
    const gh = pose === 'glance' ? Math.round(GLANCE_H * sR * (this._gS || GLANCE_S)) : 0;   // (v13 critic: the resting card, not the alert pop: no restyle per frame)
    if (gh !== this._gh) { this._gh = gh; document.documentElement.style.setProperty('--phone-glance-h', gh + 'px'); }
  }
}
