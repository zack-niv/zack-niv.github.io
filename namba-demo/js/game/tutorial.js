// =============================================================================
// The tutorial (v3 item 5): not a card deck, the opening of the story itself.
//
// A list of steps, each validated by something the player really does
// (phone:pose up, phone:reply, phone:app, metres walked, the gate, E…).
//   step = { id, available(), done(), hint() -> {html, at} | null, nudge?(n), side?, late? }
//     available()  the step makes sense now (e.g. Aya's question has been sent)
//     done()       polled; also true when the player did it early / out of order
//     hint()       ONE small line, anchored where the action is:
//                  'phone' (above the lowered phone), 'phoneup' (beside the raised phone), 'center', 'top'
//     nudge(n)     called after ~12 s of inaction (n = 1, 2, 3); the hint pulses. After 3 nudges it goes quiet.
// The hint always belongs to the first undone, available step (side steps such as "E to interact" only show
// while nothing else does). Nothing here ever freezes the player or blocks movement.
//
// Teaching: every run shows the hints as soon as a step is current (v7: a replay used to hide them all behind a
// sessionStorage flag that every later load in the tab inherited — Zack's "most of the tutorial is missing").
// A player who knows the ropes clears each step in a second, so its hint barely flashes.
// Desktop: look, walk and run are taught by the coach card (js/ui/deskcoach.js). The look / move steps are still validated here (the story
// reads them), but they never hold up the queue: when Aya texts, the phone hint shows at once and the card comes back after it.
//   ?notutorial   no hints at all (the conversation still plays)
// Events: 'tutorial:step' {id, done, t}, 'tutorial:done' {t, skipped}.
// =============================================================================
import { params } from '../core/params.js?v=4060743';
import { TUTORIAL } from './script.js?v=4060743';
import { DeskCoach } from '../ui/deskcoach.js?v=4060743';

const KEY = 'namba.tutorial.v3';
// v24 (R7): never more than two nudges for one step inside a minute (was 12 / 26 / 42: three in 30 s). The idle clock also holds while Aya is typing or has
// just spoken (`voice`), and a hint that is about SENDING A PHOTO stays away while a question's pills are waiting (`asking`)
const NUDGE_S = [14, 40, 78];          // seconds a step may sit idle before each nudge

let doneThisPage = false;
export const tutorialStore = {
  completed() { try { return sessionStorage.getItem(KEY) === 'done'; } catch (e) { return doneThisPage; } },
  mark() { doneThisPage = true; try { sessionStorage.setItem(KEY, 'done'); } catch (e) { /* private mode */ } },
};

// {k:Q} -> key cap; everything else is trusted html from script.js
export const keys = (s) => String(s).replace(/\{k:([^}]+)\}/g, (_, k) => `<kbd class="g-key${k.length > 1 ? ' wide' : ''}">${k}</kbd>`);

export class Tutorial {
  constructor(ctx, game) {
    this.ctx = ctx; this.game = game;
    this.steps = []; this.state = {};
    this.active = false; this.finished = false;
    this.cur = null; this.age = 0; this.t = 0;
    this.off = params.has('notutorial');
    this.teach = true;                 // v7: always (see the header); tutorialStore only records completion
    this.el = null; this._html = ''; this._at = '';
    this.pointing = false;             // v24 (R7): a hint that points at the phone is on screen now (Aya's unprompted beats wait for it)
    this.voice = null; this.asking = null;      // v24: story.js hooks (see NUDGE_S)
    // v23: "open Aya's link / pick where to go" is taught once: after the player has opened Maps and then left it (another app, or the
    // phone lowered) the step is retired even when no destination was picked (the hint stayed up through photos and texts)
    this._mapsIn = false; this._mapsLeft = false;
    this.desk = null; this._hereT = 0; this._hereDone = false; this._goT = 0; this._go = false;
    try { this.desk = new DeskCoach(ctx, game); } catch (e) { console.warn('[tutorial] desk coach', e); }
    const pickLive = () => { const st = this.steps.find(x => x.id === 'pick'); return !!st && safeTrue(st.available); };
    ctx.events.on('phone:app', (e) => { if (!e || !pickLive()) return; if (e.app === 'maps') this._mapsIn = true; else if (this._mapsIn) this._mapsLeft = true; });
    ctx.events.on('phone:open', (e) => { if (e && e.app === 'maps' && pickLive()) this._mapsIn = true; });
    ctx.events.on('phone:close', () => { if (this._mapsIn && pickLive()) this._mapsLeft = true; });
  }
  start(steps) {
    this.steps = steps.map(s => Object.assign({ done: () => false, available: () => true, hint: () => null }, s));
    for (const s of this.steps) this.state[s.id] = { done: false, nudges: 0, shown: false, idle: 0 };
    this.active = true;
    this._build();
    this.ctx.events.emit('tutorial:start', { teach: this.teach, off: this.off });
  }
  // steps added later (the Lodestone link card once Aya sends it)
  add(step) {
    const s = Object.assign({ done: () => false, available: () => true, hint: () => null }, step);
    this.steps.push(s); this.state[s.id] = { done: false, nudges: 0, shown: false, idle: 0 };
    if (!this.active) { this.active = true; this._build(); }
  }
  isDone(id) { return !!(this.state[id] && this.state[id].done); }

  _build() {
    if (this.el) return;
    const hud = this.game.hud;
    if (!hud || hud.quiet || !hud.root) return;
    const el = document.createElement('div');
    el.className = 'g-tip';
    el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
    el.innerHTML = '<span class="g-tip-dot"></span><span class="g-tip-t"></span>';
    hud.root.appendChild(el);
    this.el = el; this._t = el.querySelector('.g-tip-t');
  }

  // the desktop coach, while it is the one teaching (null on touch, with ?notutorial, or after it failed once: the one-line hints take over)
  _desk() { return this.desk && !this.desk.off && !this.desk.touch && !this.off ? this.desk : null; }
  _deskFail(e) { console.warn('[tutorial] desk coach', e); const d = this.desk; d.off = true; try { d.show(false); d._chip(false); d._hide(); } catch (x) { /* cosmetic */ } }
  update(dt) {
    if (this.desk && !this.desk.off) { try { this.desk.frame(dt); } catch (e) { this._deskFail(e); } }
    if (!this.active) return;
    const desk = this._desk();
    this.t += dt;
    const g = this.game;
    // 1) validation: any step whose condition holds is done, in any order
    let coreLeft = 0, liveLeft = 0;
    for (const s of this.steps) {
      const st = this.state[s.id];
      if (st.done) continue;
      let ok = false;
      try { ok = !!s.done(); } catch (e) { ok = false; }
      if (!ok && s.id === 'pick' && this._mapsLeft) ok = true;
      if (ok) { st.done = true; this.ctx.events.emit('tutorial:step', { id: s.id, done: true, t: +this.t.toFixed(1), nudges: st.nudges }); continue; }
      if (!s.side && !s.late) { if (s.core) coreLeft++; if (st.nudges <= NUDGE_S.length) liveLeft++; }
    }
    // complete = the core steps (phone up, answer, Maps) done and nothing else still being taught
    if (!coreLeft && !liveLeft && !this.finished) {
      this.finished = true; tutorialStore.mark();
      this.ctx.events.emit('tutorial:done', { t: +this.t.toFixed(1), skipped: false });
    }
    // 2) which step owns the hint: the first undone, available, not retired main/late step; else a side step
    const quiet = g.paused || g.busy || g.intro || g.ended || g._endCard || (g.demo && g.demo.over) || !g.started;
    // Late steps (the Lodestone link) first; then the main steps strictly in order — if the first pending one is not
    // available yet (Aya still typing) nothing shows rather than a hint from further down; side steps fill the gaps.
    let cur = null;
    if (!quiet) {
      const live = (s) => { const st = this.state[s.id]; return !st.done && st.nudges <= NUDGE_S.length; };
      for (const s of this.steps) if (s.late && live(s) && safeTrue(s.available)) { cur = s; break; }
      let waiting = false;
      if (!cur) for (const s of this.steps) {
        if (s.side || s.late || !live(s)) continue;
        if (desk && (s.id === 'look' || s.id === 'move')) continue;      // the coach card's
        if (safeTrue(s.available)) cur = s; else waiting = true;
        break;
      }
      if (!cur && !waiting) for (const s of this.steps) if (s.side && live(s) && safeTrue(s.available)) { cur = s; break; }
    }
    if (cur !== this.cur) { this.cur = cur; this.age = 0; this._pulse(false); }
    if (cur) {
      const st = this.state[cur.id];
      this.age += dt; if (!(this.voice && this.voice())) st.idle += dt;
      const next = NUDGE_S[st.nudges];
      if (!cur.side && next != null && st.idle >= next) {
        st.nudges++;
        try { cur.nudge && cur.nudge(st.nudges); } catch (e) { console.error('[tutorial] nudge', e); }
        this._pulse(true);
      }
      if (!cur.side && st.nudges >= NUDGE_S.length && st.idle >= NUDGE_S[NUDGE_S.length - 1] + 8) { st.nudges = NUDGE_S.length + 1; this.cur = null; }   // retired: never nags forever
    }
    // 3) the hint itself
    let h = null;
    if (this.cur && !this.off) {
      const st = this.state[this.cur.id];
      const teachNow = this.teach || st.nudges > 0 || this.cur.late;
      if (teachNow && this.age > (this.cur.delay || 0.35)) { try { h = this.cur.hint(); } catch (e) { h = null; } }
      if (h) st.shown = true;
    }
    // v24: a camera / photo hint never shows over a question that is waiting for its answer; and R7: is this hint about the phone?
    if (h && this.asking && this.asking() && (/^(snap|photo|pic|camera)($|[^a-z])/i.test(String((this.cur && this.cur.id) || '')) || h.target === 'camera' || /\b(pic|photo|camera)\b/i.test(String(h.html || '')))) h = null;
    this.pointing = !!h && (h.at === 'phone' || h.at === 'phoneup');
    const T = this.ctx.touch;
    if (T && T.active && T.coach) h = this._touchCoach(T, h);
    // v14 (touch): one voice at a time. While the lowered phone pops up with its own cue, the hint waits (the ghost
    // thumb on the phone button stays); it comes back when the pop ends, if the step is still undone.
    const ph = this.ctx.phone;
    if (h && T && T.active && h.at !== 'phoneup' && ph && ph.cueing) h = null;
    if (desk) { try { h = this._deskHint(desk, dt, h, quiet); } catch (e) { this._deskFail(e); } }
    this._render(h);
  }
  // desktop: one voice at a time (a story hint, else the coach card), and two lines that depend on what is on screen
  _deskHint(desk, dt, h, quiet) {
    const id = this.cur && this.cur.id;
    // "E uses what is in front of you" explains the prompt above it once; aiming away and back does not bring it up again
    const here = !!h && h.html === TUTORIAL.gateHere;
    if (here && this._hereDone) h = null;
    else if (here) this._hereT += dt;
    else if (this._hereT > 1 && !quiet) this._hereDone = true;
    // Maps on a place: its button says Enter, so the hint does too (on the list the rows are numbered: 1)
    if (h && h.html === TUTORIAL.pick) {
      if ((this._goT -= dt) <= 0) { this._goT = 0.25; const b = document.querySelector('#phone-root .ph-view[data-v="maps"] .mq-go'); this._go = !!b && b.getClientRects().length > 0; }
      if (this._go) h = { html: TUTORIAL.pickGo, at: h.at };
    }
    return desk.coach(dt, h, id, id && this.state[id] ? this.state[id].nudges : 0, quiet);
  }
  // v13 (touch): the opening look + walk steps become the two-thumb coach (the zones carry the words, so the one-line
  // hint stays hidden), and every later hint gets a ghost thumb tapping the real control it is about.
  _touchCoach(T, h) {
    const id = this.cur && this.cur.id, st = id && this.state[id];
    const ph = this.ctx.phone, up = !!(ph && ph.isOpen);
    const nudge = st ? st.nudges : 0;
    const L = !!(this.state.look && this.state.look.done), M = !!(this.state.move && this.state.move.done);
    // both thumbs done: the zones stay ~1.3 s more, so the last one to be done still says "Nice" before they fade
    if (L && M && this._coached && this._coachEnd == null) this._coachEnd = this.t + 1.3;
    const hold = this._coachEnd != null && this.t < this._coachEnd;
    if (!this.off && this.state.look && this.state.move && (hold || (!this._coachEnd && (id === 'look' || id === 'move')))) {
      const S = this.game.story || {}, f = S.f || {};
      this._coached = true;
      // v23 (QA m7): one instruction at a time. The look card shows first; when it is done it says "Nice" for ~1.3 s and
      // fades, and only then the walk card appears (it used to be both cards at once, the left one over the tracks).
      // Out of order (walked first): the look card stays up alone. While the phone is up there is no text at all.
      if (L && this._lookT == null) this._lookT = this.t;
      if (M && this._walkT == null) this._walkT = this.t;
      const recent = (t0) => t0 != null && this.t - t0 < 1.4;
      const showLook = !L || recent(this._lookT);
      const showWalk = L && this.t - this._lookT >= 1.4 && (!M || recent(this._walkT));
      T.coach({ zones: { look: L ? 1 : (f.look || 0) / 1.0, walk: M ? 1 : (S.walked || 0) / 8, lookDone: L, walkDone: M, showLook, showWalk }, nudge });
      return null;
    }
    const tg = h ? touchTarget(id, h, ph, up) : null;
    T.coach(h ? { target: tg, nudge } : null);
    // v23 (owner shots 2 / 4: "the IC card prompt is duplicated"): when the thing to do is a control that is itself on
    // screen with its own label (the Use button, the phone button, a reply chip, a dock icon, a message card), the ghost
    // thumb on that control IS the hint and the text line is not drawn. The line stays only when there is nothing to
    // point at (look, walk, "walk up to a lane", "read Aya's message"), and returns half a second after the control
    // goes away so a control that blinks out never leaves a hole.
    if (tg && T.targetOn && T.targetOn(tg.sel)) this._noTextUntil = this.t + 0.5;
    if (h && tg && this._noTextUntil != null && this.t < this._noTextUntil) h = null;
    return h;
  }
  // the player just did something on-topic (raised the phone, walked): the idle clock restarts
  poke(id) { const st = id ? this.state[id] : (this.cur && this.state[this.cur.id]); if (st) st.idle = 0; }

  _render(h) {
    const el = this.el; if (!el) return;
    if (!h) { if (el.classList.contains('on')) el.classList.remove('on'); return; }
    if (h.html !== this._html) { this._html = h.html; this._t.innerHTML = keys(h.html); }
    const at = h.at || 'center';
    if (at !== this._at) { this._at = at; el.dataset.at = at; }
    // polish: a hint never covers the raised phone — anything not meant for it steps aside, left of the phone
    const ph = this.ctx.phone, up = !!(ph && (ph.isOpen || ph.pose === 'up')) && at !== 'phoneup';
    if (up !== el.classList.contains('ph-up')) el.classList.toggle('ph-up', up);
    if (!el.classList.contains('on')) el.classList.add('on');
  }
  _pulse(on) {
    const el = this.el; if (!el) return;
    el.classList.remove('nudge');
    if (on) { void el.offsetWidth; el.classList.add('nudge'); }
  }
}
// the on-screen control a touch hint is about ({ sel, last }: the last match = the newest message card), or null
function touchTarget(id, h, ph, up) {
  const at = h.at;
  // floating messages: the pills, Aya's link and the camera are on the street itself; Aya's button when they are put away
  if (ph && ph.float && (!up || ph.floating)) {
    const v = '#phone-root .fl', aya = `${v}:not([data-mode="focus"]):not([data-mode="float"]) .fl-aya`;
    if (id === 'reply') return { sel: `${v} .ms-replies .ms-chip, ${aya}` };
    if (/^(snap|photo|pic|camera)($|[^a-z])/i.test(String(id || '')) || h.target === 'camera' || /\b(pic|photo|camera)\b/i.test(String(h.html || ''))) return { sel: `${v} .ms-cam` };
    if ((id === 'pick' || id === 'pick2') && (ph.float.visible)) return { sel: `${v} .ms-b:not(.fl-hide) .ms-place, ${v} .ms-pinrow:not([hidden]) .ms-place`, last: true };
  }
  // v23: a hint that is about SENDING AYA A PHOTO points at the camera button (.ms-cam) while Messages is open, at the Messages dock icon
  // while another app is open, and at the phone button while the phone is down. (Recognised by the step id, a h.target of 'camera', or the
  // words pic / photo / camera in the line; no line is drawn while the labelled control is on screen: see _touchCoach.)
  if (/^(snap|photo|pic|camera)($|[^a-z])/i.test(String(id || '')) || h.target === 'camera' || /\b(pic|photo|camera)\b/i.test(String(h.html || ''))) {
    if (!up || !ph) return { sel: '#touch-ui .tu-phone' };
    return ph.app === 'messages' ? { sel: `#phone-root .ph-view[data-v="messages"] .ms-cam` } : { sel: '#phone-root .ph-dock [data-app="messages"]' };
  }
  if (at === 'phone' && !up) return { sel: '#touch-ui .tu-phone' };
  if (at === 'prompt') return { sel: '#touch-ui.has-use .tu-use' };
  if (!up || !ph) return null;
  const v = `#phone-root .ph-view[data-v="${ph.app}"]`;
  if (id === 'reply') return { sel: `${v} .ms-replies .ms-chip` };
  if (id === 'install') return ph.app === 'messages' ? { sel: `${v} .ms-link`, last: true } : { sel: '#phone-root .ph-dock [data-app="messages"]' };
  if (id === 'pick' || id === 'pick2') {
    // v23: with Maps open the thumb stays in Maps (Directions on the place sheet, Aya's pick, the list's Next row); never on the dock
    if (ph.app === 'maps') return { sel: `${v} .mq-go, ${v} .dl-next, ${v} .dl-r.aya, ${v} .mq-aya:not([hidden])` };
    if (h.html === TUTORIAL.maps) return { sel: '#phone-root .ph-dock [data-app="maps"]' };
    if (h.html === TUTORIAL.pickMsg) return { sel: `${v} .ms-place`, last: true };
    return { sel: `${v} .dl-next, ${v} .dl-r.aya, ${v} .mq-aya:not([hidden])` };
  }
  // v23: order / gate / gateAgain point at Use only through at:'prompt' (above): their 'center' lines are about walking up
  // to the counter or lane, when Use is not (or not yet) the control, and a Use button for something else must not be pointed at
  return null;
}
function safeTrue(fn) { try { return !!fn(); } catch (e) { return false; } }
