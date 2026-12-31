// =============================================================================
// v3 items 1 + 5: the opening is a short in-game tutorial, and Aya's v2 beats
// are gated on the player (replies + where they are) instead of timers.
//
//   tutorial (~60-90 s): look → walk → Q phone up → answer Aya → open Maps → E.
//     Each step is validated by the real action (any order), shows one small
//     hint, nudges after ~12 s of inaction, and never blocks movement.
//   Aya (v2 texts): "Landed??" arrives once you have looked + walked (or ~8 s)
//     and asks for a reply; "Meet me at Tempura Daikichi…" follows the answer
//     (or 30 s / 30 m of ignoring it). "Where are you??" is sent when the player
//     is clearly lost / stalled / on a wrong floor (not at 58 s) and asks
//     "I'm lost 😭" / "On my way!".
//   Lodestone offer = engagement: "I'm lost", or "On my way!" while the director
//     says you're lost (then "Ask your phone!" → offer). Fallback at DEMO.offerAt.
// v4 (items 4 + 6): right after "Meet me…" Aya asks for an iced latte from a café
//   off the straight line (DEMO.coffeeSlot, CITY 1F) and suggests it in the
//   phones' destination lists. The tutorial's Maps step is now "pick where to
//   go" (any pick counts; a different pick gets one light reaction). Ordering
//   there ('demo:order') → she suggests Daikichi and a short "next stop" hint
//   shows. Walking on past the café without it → one tease, never a block.
// Words in script.js (AYA, UPGRADE, TUTORIAL); measurements in demo.js.
// v22: NO Lodestone (unless ?lodestone = this.classic, the old arc untouched). Leg 1 LUNCH (seats clock) → lunch beat → leg 2 TRAIN (train clock,
//   optional coffee, finish = a Midosuji gate tap), scored in points (mission.js). Every old _offer(why) funnels into _help(why): Aya offers to read a photo.
// v23 (story): the game never leaves a player silently lost, and every photo earns an answer. _ladderTick: no progress toward the CURRENT target for
//   DEMO.stallS s = a stall; stall 1 is the photo offer, stall 2 and on are outright zone-level steps (AYA.steps, read off her "friend dot").
//   A photo with nothing readable in it gets the same step (coarse), a floor / ceiling shot a retry line, with no cap. Mission arc only.
// v24 (Aya pacing): one beat at a time (PacedAya below, constants in script.js DEMO "v24"). Unprompted beats wait 12 s after her last bubble and your last
//   reply, and while a question's pills are unanswered (40 ACTIVE seconds, then one nudge and the same pills); the rescue ladder and every check-in run on
//   ACTIVE seconds (this.at: not paused / hidden / phone raised / cut-scene / just after a bubble) and only after the "meet me" was answered or opened.
//   A photo is an interruption, not a replacement: her answer comes and the pills are still there (or come back: askBack).
// v9 (notes/v9-progression.md): every beat is gated on the conversation + whereabouts + time, never time alone.
//   HELLO? ─reply─► MEET? (On my way / Which way??) ─► LATTE? (Sure / Not today) — each waits for its answer, Aya
//   nudges ("hello?? 👀") and then follows up naturally (aya.js patience). The latte is asked only if the player is
//   not already past the café (else the errand is dropped). "Where are you??" needs no fresh question and real
//   lostness against the ACTIVE target (the café during the errand; demo.setTarget), never while on task or right
//   after buying her latte. The offer: I'm lost · On my way while lost · early "Which way??" + no progress ·
//   Where unanswered 45 s ('silent') · reaching Parks first ('ahead') · fallback 195 s (+15 s grace for a fresh
//   (v10, V10.md: no fixed-clock beats — check-ins only when behind Aya's expectation for the leg or really lost, with
//   words for the real state; offers at the places Maps fails: 'floors' (CITY, latte leg) and 'parks' (Parks entry);
//   the 240 s cap is only a never-stall guard and logs 'story:timer'. Every beat logs 'story:beat' {id, why}.)
//   question or the café counter); its words fit the why. The offer closes any open question (no stale chips).
// =============================================================================
import { AYA, TUTORIAL, DEMO, QUESTS, ERRAND_DRINK, ERRAND_DRINK_V22, UPGRADE, LATTE_REFUSABLE } from './script.js?v=1cbbb27';
import { businessBySlot } from '../world/directory.js?v=1cbbb27';
import { LEVEL_ORDER, LAYOUT, rampEnds } from '../world/layout.js?v=1cbbb27';
import { params } from '../core/params.js?v=1cbbb27';
import { missionScore, START_PTS, SEATS_PTS, COFFEE_PTS } from './mission.js?v=1cbbb27';
import { Aya } from './aya.js?v=1cbbb27';
import { Tutorial } from './tutorial.js?v=1cbbb27';

// =============================================================================
// v24 (Aya pacing): PacedAya = the v9 outbox with the turn-taking rules of a friend who types with her thumbs.
//   Owner (v23, iPhone): "Aya is rushing into things so I get a flood of messages, and before I start replying, the canned replies are gone".
//   R1 one beat at a time: a beat is at most DEMO.beatMax bubbles (the opening: 3); before each bubble she is typing for
//      clamp(typeBase + typePerChar x characters, typeMin, typeMax) s; bubbles of a beat are >= beatGapS apart. No more than
//      burstMax bubbles in any burstWinS window (the opening is exempt).
//   R2 unprompted beats (not a direct answer to a reply / a photo) wait quietS after her last bubble and after the player's last reply.
//      Direct answers (say() inside an onReply, a photo answer, or {direct:true}) skip that and come after their typing time.
//   R3 open question: while its pills are up and unanswered, no unprompted beat for openGuardS ACTIVE seconds; then ONE nudge, same
//      pills. Pills are only withdrawn when answered, or MOOT (valid() false: the link was opened, the errand ended, a photo answered it).
//      Every withdrawal is logged: 'aya:closed' {reason}. Nothing is ever withdrawn because another text arrived or because time ran out
//      (except {lapse}: a long safety net for the optional questions, see DEMO.lapseS).
//   R4 a direct QUESTION that arrives while another question is open parks the old one; when the new one is done the old one comes back
//      (re-asked with one very short bubble: AYA.askBack). A direct statement (a photo answer) leaves the pills on screen as they are.
//   R7 an unprompted beat also waits while a tutorial hint that points at the phone is on screen (at most DEMO.coachWaitS per text).
// All clocks here that say "active" are story.at (R6: not while paused / hidden / phone raised / cut-scene / <6 s after a bubble).
// =============================================================================
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
class PacedAya extends Aya {
  constructor(ctx, game, story) {
    super(ctx, game);
    this.story = story;
    this.parked = [];              // R4: questions put on hold by a direct question
    this.bursts = [];              // game-time stamps of the bubbles sent (the burst window)
    this._tickN = 0; this._beatSeq = 0; this._lastSayTick = -1; this._lastSayDirect = false; this._direct = 0;
    this.muted = false;
    this.beatNo = 0; this.beatSent = 0;      // the beat that sent last, and how many bubbles it has sent
  }
  get at() { return this.story.at; }
  // text length -> seconds of "typing…" (R1); explicit {typing: 0} keeps an instant send (the Lodestone fallback)
  typeFor(msg, opts) {
    if (opts && opts.typing === 0) return 0;
    const n = (msg.text || '').length;
    return clamp(DEMO.typeBase + DEMO.typePerChar * n, DEMO.typeMin, DEMO.typeMax);
  }
  say(m, opts = {}) {
    const msg = typeof m === 'string' ? { text: m } : Object.assign({}, m);
    if (!msg.id) msg.id = `aya_${++this._seq}`;
    msg.from = msg.from || 'Aya';
    if (this.muted || this._fin) return msg.id;      // v25: _fin = the mission is over: nothing but the finish line itself reaches the thread; v24: the lunch scene owns the screen: nothing of leg 1 is said (or queued) until leg2Begin
    const direct = opts.direct != null ? !!opts.direct : this._direct > 0;
    // beats: everything said in the same tick (and the same kind) is one beat; {newBeat:true} starts another
    const same = !opts.newBeat && this._lastSayTick === this._tickN && this._lastSayDirect === direct && this._beatSeq > 0;
    if (!same) this._beatSeq++;
    this._lastSayTick = this._tickN; this._lastSayDirect = direct;
    this.q.push({ msg, beat: this._beatSeq, direct, urgent: !!opts.urgent, opening: !!opts.opening, supersede: !!opts.supersede,
      // `wait` is only a breath before the typing starts now (the gates below are the pacing); direct answers keep at most a second of it
      wait: Math.min(opts.wait != null ? opts.wait : 0.25, direct ? 1.0 : 0.6), typing: this.typeFor(msg, opts), run: opts.run || null, onReply: opts.onReply || null,
      onExpire: opts.onExpire || null, onTimeout: opts.onTimeout || null, patience: opts.patience || null, nudge: opts.nudge || null, valid: opts.valid || null,
      lapse: opts.lapse != null ? opts.lapse : null, keepOpen: !!opts.keepOpen, nudgeOf: opts.nudgeOf || null, defer: opts.defer != null ? opts.defer : null,
      stale: opts.stale || null, qt: this.t, coach: 0, state: 'wait', t: 0 });
    return msg.id;
  }
  // right now, outside the queue (the arrival / lunch cut-scene runs on real time): a direct bubble of its own beat
  sayNow(m) {
    const msg = typeof m === 'string' ? { text: m } : Object.assign({}, m);
    if (!msg.id) msg.id = `aya_${++this._seq}`;
    msg.from = msg.from || 'Aya';
    this._typing(false); this._send({ msg, beat: ++this._beatSeq, direct: true, opening: true });
    return msg.id;
  }
  // a custom send behind the typing beat (the old Lodestone offer): an unprompted one-off
  act(run, o = {}) { super.act(run, o); const it = this.q[this.q.length - 1]; it.beat = ++this._beatSeq; it.direct = false; it.coach = 0; it.qt = this.t; it.typing = clamp(DEMO.typeBase + 0.3, DEMO.typeMin, DEMO.typeMax); }
  // v24 (arrival): everything of leg 1 that has not been said is DROPPED, not delayed: the outbox, the bubble being typed, any open question (closed as
  // moot, reason "arrived", pills removed) and anything said until unmute() (leg2Begin)
  dropAll(reason = 'arrived') {
    this.q.length = 0; this.parked.length = 0; this.bursts.length = 0;
    if (this.cur) { this._typing(false); this.cur = null; }
    this.closeOpen(reason);
    this.muted = true;
  }
  unmute() { this.muted = false; }
  // v25: the mission finished (gate tap / timeout): drop everything queued, parked, typing or open, and refuse new sends. The finish line itself goes out through sayNow() first.
  finish() { this._fin = true; this.q.length = 0; this.parked.length = 0; this.bursts.length = 0; if (this.cur) { this._typing(false); this.cur = null; } this.closeOpen('finished'); }
  // a statement said inside fn() is a direct answer (a photo answer, the ack to a chip)
  directly(fn) { this._direct++; try { return fn(); } finally { this._direct--; } }
  // v26: tapped in: nothing written before the tap (a step to the gates, the gates themselves, the resume text) may land after it. Her questions stay, and so
  // do the lines marked `anyTime` (true on both sides of the gates); their place card moves to Track 2
  tapped() {
    const keep = (it) => !it.msg || !!(it.msg.replies && it.msg.replies.length) || !!it.msg.anyTime;
    if (this.cur && !keep(this.cur)) { this._typing(false); this.cur = null; }
    this.q = this.q.filter(keep);
    for (const it of this.cur ? [this.cur, ...this.q] : this.q) if (it.msg && it.msg.place === DEMO.gatesPlace) it.msg.place = DEMO.platPlace;
  }
  // the next thing she is going to say is a direct answer: the camera button waits for it
  answering() { return !!(this.cur && this.cur.direct) || this.q.some(it => it.direct); }
  // v36: written but not on the phone yet (waiting or being typed)
  unsent(id) { return !!(this.cur && this.cur.msg && this.cur.msg.id === id) || this.q.some(it => it.msg && it.msg.id === id); }
  // she is typing now, or a bubble of the beat she has started is still to come (waiting beats do not count: they are "later")
  busy() { return !!this.cur || this.q.some(it => it.direct || (it.beat === this.beatNo && this.beatSent < DEMO.beatMax)); }
  // a question is open and still inside its R3 protection
  guarded() {
    const o = this.open; if (!o) return false;
    if (this.at - o.at < DEMO.openGuardS) return true;
    return !!o.nudged && this.at - o.nudgeAt < DEMO.afterNudgeS;      // after the one nudge the other beats stay held a little longer
  }
  fresh() { return this.guarded(); }

  // ---- the open question -----------------------------------------------------------------------------------------------
  _patience() {
    const o = this.open; if (!o) return;
    let ok = true;
    if (o.valid) { try { ok = !!o.valid(); } catch (e) { ok = true; } }
    if (!ok) { this.closeOpen('moot'); return; }
    const age = this.at - o.at;
    if (o.patience && o.patience[0] != null && o.nudge && !o.nudged && age >= o.patience[0] && !this.cur) this.nudgeNow();
    if (o.patience && o.patience[1] != null && !o.gaveUp && age >= o.patience[1] && !this.cur) { o.gaveUp = true; if (o.onTimeout) { try { o.onTimeout(); } catch (e) { console.error('[aya] timeout', e); } } }
    if (o.lapse != null && age >= o.lapse) this.closeOpen('moot: lapsed');
  }
  // ONE short text, the same pills stay attached (R3)
  nudgeNow() {
    const o = this.open; if (!o || o.nudged || !o.nudge) return false;
    o.nudged = true; o.nudgeT = this.t; o.nudgeAt = this.at;
    this.say({ text: o.nudge }, { newBeat: true, nudgeOf: o.msg.id });
    this.q.unshift(this.q.pop());      // the nudge goes before anything else that is waiting
    this.ctx.events.emit('aya:nudge', { msgId: o.msg.id, at: +this.at.toFixed(1) });
    return true;
  }
  closeOpen(reason = 'closed', timeout = false) {
    const o = this.open; if (!o) return false;
    this.open = null;
    const ph = this.ctx.phone;
    try { const P = ph && ph.pendingReply; if (P && (P.msgId === o.msg.id || P.msgId === o.alias) && ph.messages && typeof ph.messages.clearReplies === 'function') ph.messages.clearReplies(); } catch (e) { /* cosmetic */ }
    this.ctx.events.emit('aya:closed', { msgId: o.msg.id, reason });      // v24: every withdrawal of pills says why
    const fn = timeout ? o.onTimeout : o.onExpire;
    if (fn) { try { fn(); } catch (e) { console.error('[aya] close', e); } }
    this._restore();
    return true;
  }
  // R4: put the open question on hold (a direct question is about to take the pills), and bring it back afterwards
  _park() { const o = this.open; if (!o) return; this.open = null; this.parked.push(o); this.ctx.events.emit('aya:parked', { msgId: o.msg.id }); }
  _restore() {
    if (this.open || !this.parked.length) return;
    if (this.q.some(it => it.msg && it.msg.replies && it.msg.replies.length) || (this.cur && this.cur.msg && this.cur.msg.replies)) return;      // a question of hers is on its way: it can wait
    const o = this.parked.pop();
    if (o.valid) { try { if (!o.valid()) { this.ctx.events.emit('aya:closed', { msgId: o.msg.id, reason: 'moot: premise gone while parked' }); return this._restore(); } } catch (e) { /* keep it */ } }
    const back = (AYA.askBack && (AYA.askBack[o.msg.id] || AYA.askBack.default)) || 'so?? 👀';
    // the bubble carries a fresh id (the phone ignores an id it has already shown); the question keeps its own and answers under it (o.alias)
    const msg = Object.assign({}, o.msg, { id: o.msg.id + '~' + (++this._seq), text: back });
    delete msg.place; delete msg.link;
    const id = this.say(msg, { direct: true, newBeat: true });
    const it = this.q[this.q.length - 1]; it.restored = o;
    this.ctx.events.emit('aya:restore', { msgId: o.msg.id, as: id });
  }

  // ---- the outbox ----------------------------------------------------------------------------------------------------
  // can this item start now?  returns true | false
  _ready(it) {
    const t = this.t, S = this.story;
    const sinceBubble = t - this.lastSentT, sinceReply = t - this.lastReplyT;
    const cont = it.beat === this.beatNo && this.beatSent > 0 && this.beatSent < DEMO.beatMax;      // the second bubble of the beat she is in
    if (cont) return sinceBubble >= 0;
    if (!it.direct) {
      if (!it.urgent) {
        if (sinceBubble < DEMO.quietS || sinceReply < DEMO.quietS) return false;                           // R2
        if (this.open && !it.nudgeOf && !it.supersede && this.guarded()) return false;                   // R3
        if (it.msg && it.msg.replies && it.msg.replies.length && this.open && !it.supersede && !it.nudgeOf) return false;       // never a second question over an open one
        const tut = S.tut;
        if (tut && tut.pointing && !it.nudgeOf && it.coach < DEMO.coachWaitS) return false;               // R7 (counted in update; a nudge is about the very question the hint teaches)
      } else if (sinceBubble < DEMO.urgentQuietS) return false;
    }
    return true;
  }
  _burstOk(it) {
    if (it.opening || it.typing === 0) return true;
    const t = this.t, W = DEMO.burstWinS, w = this.bursts.filter(x => t + it.typing - x < W);
    return w.length < DEMO.burstMax;
  }
  update(dt) {
    this.t += dt; this._tickN++;
    if (this._fin) { if (this.q.length) this.q.length = 0; return; }      // v25: the mission is over: nothing more is queued or sent
    this._patience();
    // choose what she does next: stale / deferred items are dropped, a direct answer jumps the queue, then the first waiting item whose gates are open
    if (!this.cur && this.q.length) {
      for (let i = this.q.length - 1; i >= 0; i--) {
        const nx = this.q[i];
        // an unprompted question that has waited 45 s behind an open one is dropped (never two questions at once)
        if (!nx.direct && !nx.supersede && nx.msg && nx.msg.replies && nx.msg.replies.length && this.open && this.t - nx.qt > 45) { this.q.splice(i, 1); this.ctx.events.emit('aya:dropped', { msgId: nx.msg.id }); }
        else if (nx.stale && (() => { try { return !!nx.stale(); } catch (e) { return false; } })()) this.q.splice(i, 1);
        else if (nx.defer != null && !nx.direct && this.t - nx.qt > nx.defer + DEMO.quietS) this.q.splice(i, 1);
      }
      // R7: count how long unprompted beats have been held by a hint that points at the phone (and let them through after coachWaitS)
      const tut = this.story.tut;
      if (tut && tut.pointing) for (const it of this.q) if (!it.direct) it.coach += dt;
      let pick = -1, head = -1;
      const answer = this.q.some(it => it.direct);      // v36: while a direct answer waits (for the burst window) nothing unprompted goes before it, wherever it sits in the queue
      for (let i = 0; i < this.q.length; i++) {
        const it = this.q[i];
        if (!it.direct) { if (answer || head >= 0) continue; head = i; }       // the unprompted queue stays in order
        if (this._ready(it) && this._sendOk(it)) { pick = i; break; }
      }
      if (pick >= 0) { this.cur = this.q.splice(pick, 1)[0]; this.cur.t = 0; }
    }
    const c = this.cur;
    if (c) {
      c.t += dt;
      if (c.state === 'wait' && c.t >= c.wait) {
        // the bubble must land at least beatGapS after the one before it: start typing late enough for that
        const need = this.lastSentT + DEMO.beatGapS - this.t - c.typing;
        if (need <= 0) { c.state = 'typing'; c.t = 0; if (c.typing > 0) this._typing(true); }
      }
      if (c.state === 'typing' && c.t >= c.typing) { this._typing(false); this._send(c); this.cur = null; }
    }
    const o = this.open, ph = this.ctx.phone;
    if (o && !this.rich) {
      const reading = ph && ph.isOpen && ph.app === 'messages';
      this._readT = reading ? this._readT + dt : 0;
      if (this._readT > 1.5) { this._readT = 0; const r = o.msg.replies && o.msg.replies[0]; this._onReply({ msgId: o.msg.id, replyId: r ? r.id : null, text: r ? r.text : '', auto: true }); }
    }
  }
  _sendOk(it) { return this._burstOk(it); }
  _send(c) {
    this.lastSentT = this.t;
    if (c.beat !== this.beatNo) { this.beatNo = c.beat; this.beatSent = 0; }
    this.beatSent++;
    if (c.msg) this.bursts.push(this.t);
    if (this.bursts.length > 12) this.bursts.shift();
    this.story._atTalk = this.story.at;
    if (c.run) { try { c.run(); } catch (e) { console.error('[aya] run', e); } }
    const m = c.msg; if (!m) return;
    const replies = m.replies && m.replies.length ? m.replies.map(r => (r.photo ? { id: r.id, text: r.text, photo: true } : { id: r.id, text: r.text })) : null;
    if (replies) {
      if (this.open && this.open.msg.id !== m.id) {
        const o = this.open;
        if (c.direct && !c.restored) this._park();                         // R4: it comes back after this one
        else { this.open = null; this.ctx.events.emit('aya:closed', { msgId: o.msg.id, reason: c.supersede ? 'moot: superseded by the plan' : 'superseded' }); if (o.onExpire) { try { o.onExpire(); } catch (e) { console.error('[aya] expire', e); } } }
      }
      // (a re-asked question has had its nudge: "so, are you coming?" IS the nudge)
      this.open = c.restored ? Object.assign({}, c.restored, { alias: m.id, t: this.t, at: this.at, nudged: true, nudgeAt: this.at })
        : { msg: m, onReply: c.onReply, onExpire: c.onExpire, onTimeout: c.onTimeout, patience: c.patience, nudge: c.nudge, valid: c.valid, lapse: c.lapse, t: this.t, at: this.at };
    }
    // (v24: a statement NEVER closes the open question: v9's "a new topic closes the old question" is what took the pills away)
    this.sent.push(m.id);
    const ph = this.ctx.phone;
    const payload = { id: m.id, from: m.from, text: m.text, time: this.ctx.clock.hhmm };
    if (m.link) payload.link = m.link;
    if (m.place) payload.place = m.place;
    if (this.rich) {
      if (replies) { payload.replies = replies; payload.expectReply = true; }
      try { ph.message(payload); return; } catch (e) { console.error('[aya] phone.message', e); }
    }
    this.ctx.events.emit('phone:message', payload);
  }
  _onReply(e) {
    if (!e || !e.msgId) return;
    const o = this.open;
    if (!o || (o.msg.id !== e.msgId && o.alias !== e.msgId)) { if (e.msgId && this.answers[e.msgId] == null) this.answers[e.msgId] = e.replyId; return; }
    this.open = null;
    e = Object.assign({}, e, { msgId: o.msg.id });
    this.answers[e.msgId] = e.replyId;
    this.lastReplyT = this.t; this.story._atTalk = this.story.at;
    if (!e.auto) this.replied++;
    const reply = (o.msg.replies || []).find(r => r.id === e.replyId) || null;
    this.ctx.events.emit('aya:answered', { msgId: e.msgId, replyId: e.replyId, lost: !!(reply && reply.lost), auto: !!e.auto });
    if (o.onReply) { this._direct++; try { o.onReply(e.replyId, reply); } catch (err) { console.error('[aya] onReply', err); } finally { this._direct--; } }
    this._restore();
  }
}

export class Story {
  constructor(ctx, game, demo) {
    this.ctx = ctx; this.game = game; this.demo = demo;
    // v22: no Lodestone. Aya looks at your photos instead (_help), the mission clock runs (_missionStart). ?lodestone = the old arc, untouched
    this.classic = params.has('lodestone');
    this._helpT = null; this._helpN = 0; this._helpUsed = new Set(); this._photoT = -1e9; this._mf = {};
    // v11: was the 📸 really taken? (registered before Aya's own listener, so her onReply already knows)
    ctx.events.on('phone:reply', (e) => { if (e && e.photo) this._photoOk = e.img !== false; });
    // v24: the clocks of the pacing rules. `at` = ACTIVE play seconds (R6: not while paused / hidden / the phone is raised / a cut-scene or beat owns the
    // screen / within DEMO.activeQuietS s after an Aya bubble); `_atTalk` = `at` at her last bubble or the player's last answer
    this.at = 0; this._act = false; this._atTalk = 0; this._meetNudged = false;
    this.aya = new PacedAya(ctx, game, this);
    this.tut = new Tutorial(ctx, game);
    // v24 (R7): the coach waits its nudges while she is talking, and keeps its camera hint away from an open question
    this.tut.voice = () => this.aya.busy() || this.aya.t - this.aya.lastSentT < 4;
    this.tut.asking = () => !!this.aya.open;
    this.t = 0; this._tick = 0;
    this.f = { raised: false, maps: false, mapsT: 0, interacted: false, walk0: 0, look: 0, lastYaw: null };
    this.engaged = null; this._offering = false;
    this.helloT = null; this.whereT = null; this._checkins = {};
    this._meetDone = false;                  // v9: Meet answered or given up — the latte gate opens
    // v4: the coffee errand. state: 'none' → 'asked' → 'done' (got a coffee) | 'skipped' (walked on without one)
    // v9: | 'declined' ("Not today 🙈") | 'dropped' (already past the café when she would have asked: never asked)
    // v25: leg 2's coffee is the stand in the Parks canyon (DEMO.coffeeSlot); the old arc keeps its CITY 1F café. A slot that does not exist (the stand failed
    // to build / load) leaves the errand slot null: the coffee question is skipped and the run goes straight to the gates
    const cslot = this.classic ? DEMO.classicCoffeeSlot : DEMO.coffeeSlot, cb = businessBySlot[cslot] || null;
    this.errand = { slot: cb ? cslot : null, biz: cb, name: cb ? cb.en : 'the café', state: 'none', got: null, at: null };
    this.f.picked = false; this.f.picks = 0; this.f.pick2 = false; this.f.atCafe = false;
    this.suggested = null; this._reacted = false; this._leg2 = false;
    // v23: the stall ladder (see _ladderTick). A fresh Story (a crash resume builds one) always starts with a clean ladder
    this._stall = { key: null, best: Infinity, tBest: 0, n: 0 }; this._stallT = -1e9; this._lk = 0; this._fields = {}; this._zoneLast = null; this._viaBtn = false;
  }
  // the phone's destination list (v4 contract) — feature-detected, v3 behaviour without it
  get dests() { const p = this.ctx.phone; return !!(p && typeof p.suggest === 'function'); }
  _suggest(slot) {
    this.suggested = slot;
    const p = this.ctx.phone;
    if (p && typeof p.suggest === 'function') { try { p.suggest(slot); } catch (e) { console.error('[story] suggest', e); } }
  }
  _destSlot() { const p = this.ctx.phone, d = p && p.destination; return d && d.slotId || null; }
  get hasCoffee() { return !!this.errand.got; }
  get mission() { return this.demo.mission; }
  // v22: the old arc keeps its old words for the three lines that sent you to your phone
  _w(k) { return this.classic && AYA.classic[k] != null ? AYA.classic[k] : AYA[k]; }
  // order.js: the drink the player orders at the errand café while Aya is waiting for it
  // v22: in leg 2 the drink is bought after "Straight to the train" too (the coffee stays possible)
  errandDrink(slot) {
    const E = this.errand, ok = E.state === 'asked' || (!this.classic && this.mission.leg === 2 && E.state === 'declined');
    return ok && slot === E.slot ? Object.assign({ errand: true }, this.classic ? ERRAND_DRINK : ERRAND_DRINK_V22) : null;
  }
  // Lodestone's first line once it is live: about the latte while that's where it is taking you
  readyText(second) { return this.errand.state === 'asked' && (!this._destSlot() || this._destSlot() === this.errand.slot) ? UPGRADE.readyCoffee : second ? UPGRADE.ready2 : UPGRADE.ready; }
  get walked() { return Math.max(0, this.game.journal.distance - this.f.walk0); }
  _free() { const g = this.game; return !g.busy && !g.intro && !g.paused && !this.demo.over && !g.ended; }      // v22: demo.over, not arrived (leg 2 follows the lunch)
  // v22: no latte ask before lunch any more (the café is leg 2's optional errand): the opening conversation ends with Meet
  _noLatte() { return !this.classic || !this.errand.slot || this.errand.state === 'dropped'; }
  // v22: what Aya's photo answers point at: Daikichi (leg 1), the coffee stand while the coffee is wanted, else the Midosuji gates (leg 2)
  _target() { if (this.classic) return this.errand.state === 'asked' ? 'cafe' : 'dk'; if (this.mission.leg < 2) return 'dk'; return this.errand.state === 'asked' ? 'cafe' : 'gates'; }

  begin(tHold) {
    const { ctx, game } = this, ev = ctx.events;
    this.f.walk0 = game.journal.distance;
    this.tHold = tHold;
    ev.on('phone:pose', (e) => { if (e && e.pose === 'up') { this.f.raised = true; this.tut.poke('raise'); } });
    ev.on('phone:open', (e) => { this.f.raised = true; if (e && e.app === 'maps' && this.aya.wasSent('meet')) this.f.mapsEv = true; });
    ev.on('phone:app', (e) => { if (e && e.app === 'maps' && this.aya.wasSent('meet')) { this.f.maps = true; this.f.mapsEv = true; } });      // (v24: mapsEv = you SWITCHED to Maps after her text came: the "meet me" question is moot)
    ev.on('interact', () => { this.f.interacted = true; });
    // v24: the ladder opens once she has nudged the unanswered "meet me" (a player who never answers is never left without help)
    ev.on('aya:nudge', (e) => { if (e && e.msgId === 'meet') this._meetNudged = true; });
    // v6 (item 2): the gate teaches E. A player tap ('gate:tap', notes/v6-gates.md) is the lesson; walking into a lane
    // untapped ('gate:blocked' reason 'notap') brings a short "tap first" hint back
    const mine = (e) => !!(e && (e.player === true || (e.player == null && this.game._isPlayerGateEv && this.game._isPlayerGateEv(e))));
    ev.on('gate:tap', (e) => {
      if (!mine(e)) return;
      this.f.gateTapped = true; this.f.blockedT = null;
      // v25: leg 2 ends when the player taps IN at a Midosuji gate (v22-v24: a Nankai gate). A Nankai (or Sennichimae) tap is the wrong line: Aya says so once
      if (!this.classic && this.mission.leg === 2 && !this.demo.finished && e && !(e.dir < 0)) {
        if (e.line === 'midosuji') this._through();      // v26: a checkpoint, not the finish: the run ends aboard (js/game/ride.js)
        else if (e.line === 'nankai' || e.line === 'sennichimae') this._wrongLine(e.line);
      }
    });   // v6 critic: a tap ends the "tap first" hint (it sat beside "Open — walk through")
    // only the player is ever blocked; 'lane' (wrong-way channel) and a refused card get their own words in game.js
    ev.on('gate:blocked', (e) => { if (e && (!e.reason || e.reason === 'notap')) { this.f.blockedT = this.t; this.f.blocks = (this.f.blocks || 0) + 1; this.tut.poke('gate'); } });
    // v4: the player chose a destination in Maps or Lodestone (any pick satisfies the step)
    ev.on('nav:destination', (e) => this._onPick(e || {}));
    ev.on('nav:arrived', (e) => { if (e && e.slotId && e.slotId === this.errand.slot) this.f.atCafe = true; });
    ev.on('demo:order', (e) => this._onOrder(e || {}));
    this._steps();
  }
  // v26: through the Midosuji gates (the first tap of leg 2; tapping out and in again changes nothing): the clock runs on, the Track 2 train is cued
  // from this instant, and everything that said "the gates" now says Track 2
  _through() {
    if (this.gate) return;
    const g = this.gate = { t: this.t, clock: this.demo.ride.now(), platT: null };
    this.demo.ride.cue(0);
    this.ctx.events.emit('story:gate', { t: +this.mission.train.seconds.toFixed(1) });
    this._toPlatform();
    this._stall.tBest = this.at; this._stallT = this.at;
    this.aya.tapped();
    this.aya.say({ text: AYA.mission.through, place: DEMO.platPlace }, { direct: true, newBeat: true, wait: 0.4, typing: 0.8, stale: () => this.demo.over });
    return g;
  }
  _toPlatform() {
    this.game.setQuest('train', 'active', QUESTS.train.detail2, true);
    this._suggest(DEMO.platPlace);
  }
  _trainPlace() { return this.gate ? DEMO.platPlace : DEMO.gatesPlace; }
  // v26: ride.js: a Track 2 train left without you (you were on the platform); a try at Track 1
  missedTrain() {
    const M = AYA.mission.missed, n = this._missed = (this._missed || 0) + 1; this._stall.tBest = this.at;
    if (n <= M.length) this.aya.say(M[n - 1], { urgent: true, wait: 0.5, stale: () => this.demo.over });
  }
  refused() {
    this._stall.tBest = this.at;
    if (this._refusedSaid) return; this._refusedSaid = true;
    this.aya.say({ text: AYA.mission.track1, place: DEMO.platPlace }, { direct: true, newBeat: true, wait: 0.2, typing: 0.6, stale: () => this.demo.over });
  }
  // v25: leg 2, a tap at the wrong line's gates: no finish, one text (ever), the ladder's window restarts and the Midosuji gates are suggested again
  _wrongLine(line) {
    if (this._wrongSaid) return;
    this._wrongSaid = true;
    this._stall.tBest = this.at; this._stallT = this.at;
    this.ctx.events.emit('story:wrongline', { t: +this.t.toFixed(1), line });
    this._beat('wrongline', line);
    this._suggest(DEMO.gatesPlace);
    this.aya.say(AYA.mission.wrongLine, { urgent: true, wait: 0.8, stale: () => this.demo.over });
  }
  _onPick(e) {
    this.f.picked = true; this.f.picks++;
    if (this._leg2) this.f.pick2 = true;
    this.ctx.events.emit('story:pick', { slotId: e.slotId, suggested: this._isSuggested(e), leg: this._leg2 ? 2 : 1 });
    // v11: no reaction to your pick — Aya can't see your Maps app (V11.md item 3)
  }
  _isSuggested(e) { return e.suggested === true || (!!e.slotId && e.slotId === this.suggested); }
  _onOrder(e) {
    const E = this.errand;
    if (!this.classic) {      // v22: the coffee is leg 2's bonus: bought at THE café, while the train clock runs, once
      if (this.mission.leg !== 2 || this.demo.finished || e.kind !== 'cafe' || !e.item || E.state === 'done' || E.state === 'none' || e.slotId !== E.slot) return;
      E.state = 'done'; E.got = { slotId: e.slotId, name: e.name, item: e.item }; E.at = this.t; this.mission.coffee = true;
      this.game.setQuest('coffee', 'done', `${e.item} from ${E.name}, to go`, true);
      this._mine(AYA.mission.mine);
      this._suggest(this._trainPlace());
      this.aya.say({ text: AYA.mission.gotCoffee, place: this._trainPlace(), anyTime: true }, { wait: 2.0, stale: () => this.demo.over });      // v25: the thread's pinned card moves to the gates; no reply after the finish
      this.ctx.events.emit('story:errand', { state: 'done', t: +this.t.toFixed(1) });
      return;
    }
    if (e.kind !== 'cafe' || !e.item || E.state === 'done' || E.state === 'none' || E.state === 'dropped') return;
    const mine = e.slotId === E.slot;
    const was = E.state;
    E.state = 'done'; E.got = { slotId: e.slotId, name: e.name, item: e.item }; E.at = this.t;
    this.demo.setTarget && this.demo.setTarget('dk');
    this.game.setQuest('coffee', 'done', mine ? `${e.item} from ${E.name}, to go` : `${e.item} from ${e.name || 'a café'} (close enough)`, true);
    // v11: she only knows because YOU text her (she can't see you buy it)
    this._mine(mine ? AYA.mineCoffee : AYA.mineOtherCoffee.replace('{name}', e.name || 'a café'));
    if (was === 'skipped' || was === 'declined') { this.aya.say('wait is that a coffee?? for ME?? 🥹', { wait: 2.6 }); return; }
    this.aya.say({ text: mine ? AYA.gotCoffee : AYA.gotOtherCoffee.replace('{cafe}', E.name), place: DEMO.slot }, { wait: 2.6, run: () => this._leg2Start() });
  }
  // the second leg: Daikichi becomes Aya's pick and a short "next stop" hint shows (not the full tutorial again)
  _leg2Start() {
    if (this._leg2) return;
    this._leg2 = true;
    this._suggest(DEMO.slot);
    const ph = () => this.ctx.phone || {};
    const up = () => !!ph().isOpen;
    this.tut.add({ id: 'pick2', late: true, delay: 3.5,
      available: () => !this.aya.busy() && this.dests,
      done: () => this.f.pick2 || this._destSlot() === DEMO.slot || !this.dests || this.demo.arrived,
      hint: () => {
        if (!up()) return { html: TUTORIAL.pick2Down, at: 'phone' };
        const d = ph().destination;      // still routing somewhere else (not arrived): the list is one step away
        const routing = d && !d.arrived && d.slotId !== DEMO.slot;
        return { html: routing ? (ph().app === 'lodestone' ? TUTORIAL.pick2RouteLs : TUTORIAL.pick2Route) : TUTORIAL.pick2, at: 'phoneup' };
      } });
  }
  _sendCoffee() {
    const E = this.errand;
    if (!E.slot || E.state !== 'none') return;
    this._coffeeQueued = true;
    this._beat('coffee', this._meetHow || 'reply');
    this.aya.say({ id: 'coffee', text: AYA.coffee.text.replace('{cafe}', E.name), place: E.slot, replies: LATTE_REFUSABLE ? AYA.coffeeReplies : AYA.coffeeRepliesYes }, { wait: 1.2,
      run: () => {
        E.state = 'asked';
        this._suggest(E.slot);
        this.game.setQuest('coffee', 'active', null, true);
        this.demo.setTarget && this.demo.setTarget('cafe');
        this._orderStep();
      },
      // v9: silence = yes (chips withdrawn after 25 s); the question dies with the errand (ordered / walked past)
      patience: [null, DEMO.latteGiveUp], valid: () => E.state === 'asked',
      onReply: (r) => { if (r === 'no') this._declineCoffee(); else this.aya.say(AYA.coffeeYes, { wait: 0.5 }); } });
  }
  _declineCoffee() {
    const E = this.errand; if (E.state !== 'asked') return;
    E.state = 'declined';
    this.game.setQuest('coffee', 'hidden', null, true);
    this.demo.setTarget && this.demo.setTarget('dk');
    this.aya.say({ text: AYA.coffeeNo, place: DEMO.slot }, { wait: 0.8, run: () => this._leg2Start() });
  }
  // v9: Daikichi-distance of the café door; "past the café" = clearly nearer Daikichi than the café is
  _cafeDkm() {
    const E = this.errand, d = this.demo;
    if (this._cafeDk == null && E.biz && d._field && this.ctx.nav) {
      const b = E.biz, v = this.ctx.nav.nodeAtPoint(b.level, b.door.ox, b.door.oz);
      const x = v >= 0 ? d._field.dist[v] : null;
      this._cafeDk = typeof x === 'number' && isFinite(x) ? x : -1;
    }
    return this._cafeDk;
  }
  _pastCafe(margin) { const c = this._cafeDkm(), rem = this.demo._lost.rem; return c != null && c > 0 && rem != null && rem < c - margin; }
  // v9: the latte is asked once Meet is answered (or given up), Aya is free, and the player is not already past the café
  _coffeeGate() {
    if (!this.classic) return;      // v22: no latte ask before lunch
    const E = this.errand;
    if (!E.slot || E.state !== 'none' || this._coffeeQueued || !this._meetDone || this.aya.busy() || this.aya.fresh()) return;
    if (this.aya.t - Math.max(this.aya.lastSentT, this.aya.lastReplyT) < DEMO.coffeeBreath) return;     // v14: a breath after Meet (her text or your answer) before the next question
    if (this._pastCafe(10)) { E.state = 'dropped'; this.ctx.events.emit('story:errand', { state: 'dropped', t: +this.t.toFixed(1) }); return; }
    this._sendCoffee();
  }
  // at the café without the coffee yet: one line on how to order (the counter prompt does the rest)
  _orderStep() {
    const E = this.errand, b = E.biz;
    const near = () => {
      if (this.f.atCafe) return true;
      const p = this.ctx.player && this.ctx.player.body; if (!p || !b || !b.door || p.level !== b.level) return false;
      return Math.hypot(p.x - b.door.ox, p.z - b.door.oz) < 13;
    };
    this.tut.add({ id: 'order', late: true, delay: 2.5,
      // v7: E works with the phone up (it lowers the phone and orders), so the hint shows then too once you face the counter
      available: () => { if (E.state !== 'asked' || !near()) return false; if (!(this.ctx.phone && this.ctx.phone.isOpen)) return true; const t = this.game.interactions && this.game.interactions.target; return !!(t && !t.passive && /^order:/.test(t.id)); },
      done: () => E.state !== 'asked',
      hint: () => { const t = this.game.interactions && this.game.interactions.target; return { html: TUTORIAL.order, at: t && !t.passive ? 'prompt' : 'center' }; } });
  }
  // walked on well past the café without the latte (nearer Daikichi than the café is): one tease, then Daikichi
  _checkSkip() {
    if (!this.classic) return;
    const E = this.errand, d = this.demo;
    if (E.state !== 'asked' || !E.biz || !d._field || !this.ctx.nav) return;
    if (!this._pastCafe(40) || !this.aya.idle(4)) return;
    E.state = 'skipped';
    this.game.setQuest('coffee', 'hidden', null, true);
    this.demo.setTarget && this.demo.setTarget('dk');
    // v11: she can't know you walked past the café — no text; she finds out at the counter (ARRIVAL.tease)
    this._leg2Start();
  }
  _sendHello() {
    if (this.helloT != null) return;
    this.helloT = this.t; this._helloW = this.walked;
    // v9: she waits for the answer; "hello?? 👀" after 20 s (or 30 m walked), then the plan anyway
    // v24: the nudge after openGuardS ACTIVE seconds, the plan anyway helloPlanS later (the hello pills stay until then). The ack and the plan are
    // direct answers (one beat, "opening": hello / ack / meet is the only place she may send three inside ten seconds)
    this.aya.say(AYA.hello, { wait: 0, opening: true,
      patience: this.classic ? [DEMO.helloNudge, DEMO.helloNudge + DEMO.helloGiveUp] : [DEMO.openGuardS, DEMO.openGuardS + DEMO.helloPlanS], nudge: AYA.helloNudge,
      onReply: (r) => { const ack = AYA.helloAck[r]; if (ack) this.aya.say(ack, { wait: 0.5, opening: true }); this._sendMeet(DEMO.openingBreath, false); },
      onTimeout: () => this._sendMeet(0.4, true),
      onExpire: () => this._sendMeet(0.4, true) });
  }
  _sendMeet(wait, anyway) {
    if (this._meetQueued) return;
    this._meetQueued = true;
    const m = Object.assign({}, AYA.meet);
    if (anyway) m.text = AYA.meetAnyway + m.text;
    this._beat('meet', anyway ? 'patience' : 'reply');
    const done = (how) => { this._meetDone = true; if (!this._meetHow) this._meetHow = how; };
    // v24 (R3): the pills stay until you answer, or until it is moot: you opened her link in Maps (or picked a place, or the run is over). One
    // nudge after openGuardS active seconds ("psst, tap my link"), same pills. (v9-v23: they were withdrawn after meetGiveUp / meetGiveUpM)
    this.aya.say(m, { wait, opening: true, supersede: !!anyway,
      run: () => { this.game.setQuest('tempura', 'active', null, true); this._meetW = this.walked; if (!this.classic) this._missionStart(); },
      patience: this.classic ? [null, DEMO.meetGiveUp] : [DEMO.openGuardS, null], nudge: this.classic ? null : AYA.meetNudge,
      valid: this.classic ? null : () => !(this.f.mapsEv || this.f.picked) && !this.demo.over,
      onTimeout: () => done('patience'), onExpire: () => done('moot'),
      onReply: (r, reply) => {
        done('reply');
        // "Which way?? 😵": an early cry for help — she points at Maps for now; it earns the offer sooner (see _beforeOffer)
        if (reply && reply.lost) { this.engaged = this.engaged || 'early'; this._whichWay(); }
      } });
  }
  // "Which way?? 😵": before the gate tap the Central Gate signs are the way; after it they point back, so she gives the next step instead (the gate moment itself, once)
  _whichWay() {
    const aya = this.aya, G = AYA.moments.gate;
    if (this.classic || !this.f.gateTapped) { aya.say(this._w('meetLost'), { wait: 0.6 }); return; }
    const past = this._inCity || /^(city|parks)/.test(this._space()), waiting = aya.unsent(G.id);
    if (!past && (!this._mf.gate || waiting)) {
      if (aya.cur && aya.cur.msg && aya.cur.msg.id === G.id) return;      // she is typing it right now
      if (waiting) aya.q = aya.q.filter(it => !(it.msg && it.msg.id === G.id)); else this._moment('gate', { via: 'lost' });
      aya.say(G, { wait: 0.6 }); return;
    }
    const step = this._stepFor('dk', this._zoneKey()); aya.say(step ? step.go : G.text, { wait: 0.6 });
  }
  // v24: walking on no longer closes or hurries a question (v9's _walkPatience took the pills away after 25 m): R3 is about active seconds only

  _steps() {
    const { ctx, aya } = this, ph = () => ctx.phone || {};
    const up = () => !!ph().isOpen;
    const readHint = { html: 'Read Aya\'s message', at: 'phoneup' };
    this.tut.start([
      { id: 'look', delay: 0.6, done: () => this.f.look > 1.0, hint: () => ({ html: TUTORIAL.look, at: 'center' }) },
      { id: 'move', delay: 0.4, done: () => this.walked >= 8, hint: () => ({ html: TUTORIAL.move, at: 'center' }) },
      { id: 'raise', core: true,
        available: () => aya.wasSent('hello'),
        done: () => this.f.raised,
        hint: () => ({ html: this._raiseHold ? TUTORIAL.raiseHold : TUTORIAL.raise, at: 'phone' }),
        nudge: (n) => { if (n >= 2) this._raiseHold = true; } },
      // v9: any open question teaches replying; done on a REAL answer (or once the latte was asked: taught 3× by then)
      { id: 'reply', core: true,
        available: () => !!aya.open,
        done: () => aya.replied > 0 || aya.wasSent('coffee') || (this._meetDone && !aya.open && this._noLatte()),
        hint: () => (up() ? (aya.rich ? { html: TUTORIAL.reply, at: 'phoneup' } : readHint) : { html: TUTORIAL.replyDown, at: 'phone' }) },
      // v4: "choose where to go" — open Maps and pick a place (Aya's pick is highlighted; any pick counts).
      // Without the phone's destination list (older phone) the v3 rule holds: opening Maps is enough.
      { id: 'pick', core: true, delay: 1.0,
        // v9: never beside fresh latte chips (one glance, one decision); a dropped errand picks from Meet's card
        available: () => (aya.wasSent('coffee') || (this._meetDone && this._noLatte())) && !aya.busy()
          && !(aya.open && aya.fresh()),     // v9 critic: nor beside a fresh "Where are you??" (silent-110.png)
        done: () => this.f.picked || (!this.dests && this.f.maps),
        hint: () => {
          if (!up()) return { html: this.dests ? TUTORIAL.pickDown : TUTORIAL.mapsDown, at: 'phone' };
          const app = ph().app;
          if (this.dests && app === 'messages' && ph().messages && ph().messages.lastPlace) return { html: TUTORIAL.pickMsg, at: 'phoneup' };
          return this.dests && (app === 'maps' || app === 'lodestone') ? { html: TUTORIAL.pick, at: 'phoneup' } : { html: TUTORIAL.maps, at: 'phoneup' };
        } },
    ]);
    this._gateSteps();
  }
  // v6 (item 2): "Tap your IC card at the gate (E)". A late step (it takes over from whatever else is being taught the
  // moment you reach the gate line, and is always taught, even on a replay: you cannot get through without it).
  _gateSteps() {
    const g = this.game, ph = () => this.ctx.phone || {};
    // v7: E works with the phone raised (game.js), so the gate lesson shows with it up too — at the channel or after the
    // flaps stopped you (the tip steps aside to the left of the phone). Merely "near the gate" with the phone up stays
    // the phone's own hint (reply / pick), so walking towards the gate behind Maps isn't nagged.
    const aimed = () => { const t = g.interactions && g.interactions.target; return !!(t && t.id === 'gatetap' && g._gateTgt); };
    const blocked = () => this.f.blockedT != null && this.t - this.f.blockedT < 5;
    const hint = (base) => () => {
      if (blocked()) return { html: TUTORIAL.gateBlocked, at: aimed() ? 'prompt' : 'center' };
      return aimed() ? { html: TUTORIAL.gateHere, at: 'prompt' } : base && !ph().isOpen ? { html: base, at: 'center' } : null;
    };
    this.tut.add({ id: 'gate', late: true, delay: 0.3,
      available: () => (aimed() || blocked() || (!ph().isOpen && this._nearGate())) && g._newGates && g._newGates(),
      done: () => this.f.gateTapped,
      hint: hint(TUTORIAL.gate) });
    // after the lesson: walking into a lane untapped again brings back the one-liner for a few seconds
    this.tut.add({ id: 'gateAgain', late: true, delay: 0,
      available: () => this.f.gateTapped && blocked(),
      done: () => false,
      hint: hint(null) });
  }
  // while the gate lesson is pending and you are near the line, the IC reader pads pulse (Gates: setGateHint)
  _gatePulse() {
    const tr = this.ctx.transit; if (!tr || typeof tr.setGateHint !== 'function') return;
    const want = !this.f.gateTapped && !this.game.paused && this._nearGate() ? this._nearGateId : null;
    if (want === this._pulsing) return;
    this._pulsing = want;
    try { tr.setGateHint(want || null); } catch (e) { /* cosmetic */ }
  }
  // on the paid side of a gate line, within ~12 m of it (the Nankai central gate right after the platform)
  _nearGate() {
    const g = this.game, p = this.ctx.player && this.ctx.player.body; if (!p || !g._gates) return false;
    for (const { gt, paidSign } of g._gates) {
      if (gt.level !== p.level) continue;
      const along = gt.axis === 'x' ? p.x : p.z, across = (gt.axis === 'x' ? p.z : p.x) - gt.at;
      if (along > gt.from - 3 && along < gt.to + 3 && Math.abs(across) < 12 && across * paidSign > 0) { this._nearGateId = gt.id; return true; }
    }
    return false;
  }
  // v24 (R6): ACTIVE play seconds. The game is live, the tab is visible, the phone is DOWN (raised = the player is reading or on the map: working on it),
  // no cut-scene / lunch beat owns the screen, and she has not just spoken. Every rescue / check-in / nudge clock below counts these, not wall time.
  _activeTick(dt) {
    const a = this.aya, ph = this.ctx.phone;
    const raised = !!(ph && (ph.isOpen || ph.pose === 'up'));
    const hidden = typeof document !== 'undefined' && document.hidden;
    const cam = !!(ph && ph.camera && ph.camera.active);      // the viewfinder is open: busy with her too
    const live = this._free() && !hidden && !raised && !cam && a.t - a.lastSentT >= DEMO.activeQuietS && !(a.cur && a.cur.state === 'typing');
    this._act = live; if (live) this.at += dt;
  }
  update(dt) {
    const { ctx, demo, aya } = this;
    this.t += dt;
    this._activeTick(dt);
    aya.update(dt);
    const ph = ctx.phone, p = ctx.player;
    if (ph && ph.isOpen && ph.app === 'maps' && aya.wasSent('meet')) { this.f.mapsT += dt; if (this.f.mapsT > 0.5) this.f.maps = true; } else this.f.mapsT = 0;
    // "look": radians of yaw turned by the player (not by the intro camera)
    if (p && !this.game.intro && !this.game._look) {
      if (this.f.lastYaw != null) { let d = p.yaw - this.f.lastYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) < 0.5) this.f.look += Math.abs(d); }
      this.f.lastYaw = p.yaw;
    } else if (p) this.f.lastYaw = p.yaw;
    this.tut.update(dt);
    this._gatePulse();
    this._missionTick();
    this._ladderTick(dt);

    this._tick -= dt;
    if (this._tick > 0) return;
    this._tick = 0.5;
    if (!this._free()) return;
    this._cityWatch();
    this._moments();
    if (!this.classic && this.mission.leg === 2) return;      // v22: leg 2 has its own, quieter conversation (v23: its help is the stall ladder, _ladderTick)
    // the phone buzzes once you have had a look and a few steps (or after a few seconds anyway)
    if (this.helloT == null && (this.tut.isDone('move') || this.t >= this.tHold + 8)) {
      if (!this.tut.isDone('move')) this._timer('hello-start', { moving: false });   // only a player who hasn't moved
      this._beat('hello', this.tut.isDone('move') ? 'moved' : 'standing');
      this._sendHello();
    }
    // v36: past the gate without answering "Landed??": you clearly have. The plan goes out now
    if (!this.classic && !this._meetQueued && this.f.gateTapped && aya.open && aya.open.msg.id === 'hello' && this.at - aya.open.at >= 15) this._sendMeet(0.4, true);
    // v9: unanswered questions — walking on brings the nudge / the follow-up sooner; then the latte gate
    this._coffeeGate();
    this._engage();
    if (!demo.offered && !this._offering && aya.wasSent('meet')) this._beforeOffer();
    this._checkSkip();
  }

  _beforeOffer() {
    const { demo, aya } = this, t = this.classic ? this.t : this.at;      // v24: the mission arc's offers / check-ins run on ACTIVE seconds (R6)
    const prog = demo.progressOver(30), moving = prog != null && prog >= 15;
    // v10: the never-stall safety cap — NOT a pacing beat. Logged ('story:timer') so a moving player hitting it shows up
    if (t >= demo._offerAt && this.classic) {      // v22: the cap only guards the old Lodestone arc (Aya's help is rate-limited, never a gate)
      this._timer('offer-cap', { moving, leg: demo._leg && demo._leg.key });
      this._offer(aya.open && /^where/.test(aya.open.msg.id) ? 'silent' : 'time'); return;
    }
    if (this.engaged && t >= demo._offerMin && (demo._isLost() || (this.engaged === 'early' && !moving)) && !aya.fresh()) { this._offer(this.engaged); return; }
    // v10 (V10.md 3-4): the places where Maps really fails — reality creates the need, not a timer
    if (this.classic && t >= demo._offerMin && !aya.fresh()) {      // v36: the mission arc has _moments for these places
      if (this._cityFloors()) { this._offer('floors'); return; }
      if (this._parksEntry()) { this._offer('parks'); return; }
    }
    this._checkIn(t);
  }
  // v10: Aya checks in only when the player is behind her expectation for this leg (demo.legState) or really lost
  // (wrong floor 20 s, stalled, walking away — against the CURRENT target). Specific words for the real state; at most
  // 2 per leg, 40 s apart, never over an open question, never at the café counter or right after the latte.
  _checkIn(t) {
    const d = this.demo, aya = this.aya, cap = (v) => Math.min(v, Math.max(5, d._offerAt - 15));   // ?offerat=N (tests)
    if (t < cap(DEMO.whereMin) || aya.open || aya.fresh() || !aya.idle(10)) return;
    if (!this.classic && !this._ladderOpen()) return;      // v24 (R5): not before the "meet me" was seen and answered (or nudged) / the link opened
    const leg = d.legState ? d.legState() : null, key = leg && leg.key === 'cafe' ? 'cafe' : 'dk';
    const n = this._checkins[key] || 0;
    if (n >= DEMO.checkinsPerLeg || (this._lastCheckT != null && t - this._lastCheckT < DEMO.checkinGap)) return;
    if (t - this._stallT < 20) return;      // v23: never within 20 s of a stall message (the ladder holds the same gap the other way)
    const E = this.errand;
    if (E.at != null && this.t - E.at < DEMO.orderCool) return;      // (E.at is story time)
    if (this.engaged === 'early') return;              // she already knows ("Which way?? 😵"): the early offer handles it
    const prog = d.progressOver(30), known = prog != null, moving = known && prog >= 15;
    const onTask = d.onTask ? d.onTask() : moving;
    // lost kinds need no progress and not on task; "behind" is a slow-but-steady player (on task, just slow) — only
    // the last metres to the door silence it. No 30 s of history yet (just switched leg) = no evidence of being lost.
    const why = known && !moving && !onTask ? d._isLost() : null;
    const rem = d.targetRem ? d.targetRem() : null;
    const kind = why ? (why === 'far' ? 'away' : why) : leg && leg.behind && !(rem != null && rem < 25) ? 'behind' : null;
    if (!kind) return;
    // v23: a plain stall is the ladder's job now (photo offer, then outright steps); a check-in question here only queued two more
    // questions (nudge, timeout, a second photo offer) in front of it. Wrong floor / walked away / behind keep their check-ins.
    if (!this.classic && kind === 'stalled') return;
    const C = AYA.checkin, p = this.ctx.player.body;
    const text = kind === 'floor' ? C.floor[key].replace('{lvl}', p.level)
      : kind === 'stalled' ? (this._atStation() ? C.stalledStation : C.stalled[key])
      : kind === 'away' ? C.away[key] : C.behind[key];
    this._checkins[key] = n + 1; this._lastCheckT = t;
    if (!this.classic) this._stall.tBest = t;      // v23: she just talked to you about it: the stall window restarts
    const id = this._wseq ? `where_${this._wseq + 1}` : 'where';
    this._wseq = (this._wseq || 0) + 1;
    this.whereWhy = kind;
    this.ctx.events.emit('story:where', { t: +t.toFixed(1), why: kind, leg: key, n: n + 1 });
    this._beat(id, kind);
    const rs = key === 'cafe' ? AYA.whereCoffee.replies : AYA.where.replies;
    aya.say({ id, text, replies: this._pic() ? [rs[0], AYA.photoChip, rs[1]] : [rs[0], rs[1]] }, {      // v11: I'm lost · 📸 Send a pic · On my way
      // v24: one nudge after openGuardS active s, the pills stay (lapse = the long safety net); the stall ladder carries on from here
      patience: this.classic ? [DEMO.whereNudge, DEMO.whereGiveUp] : [DEMO.openGuardS, null], nudge: AYA.whereNudge, lapse: this.classic ? null : DEMO.lapseS,
      onTimeout: () => this._offer(kind === 'behind' ? 'behind' : 'silent'),
      onReply: (r, reply) => {
        if (reply && reply.lost) { this._offer('lost'); return; }
        if (reply && reply.photo) { this._photoReply(true); return; }          // v11: she reads your photo, then helps
        if (kind === 'behind') { this._behindReplied = true; this._offer('behind'); return; }   // "On my way!" — at that pace? (v10 critic: she answers it)
        const WA = this._pic() ? this._w('whereAck') : AYA.whereAckEarly; aya.say(WA[r] || WA.omw, { wait: 0.5 });
        if (d._isLost()) this._offer('checkin'); else this.engaged = 'checkin';   // answered while clearly lost
      } });
  }
  _atStation() { const sp = this.ctx.player.space && this.ctx.player.space.id; return !!sp && /^nankai/.test(sp); }
  _space() { const sp = this.ctx.player && this.ctx.player.space; return sp && sp.id || ''; }
  // v10: latte leg, in Namba CITY, a floor away from the café and closing in — the floor change Maps can't do
  _cityFloors() {
    const E = this.errand, p = this.ctx.player && this.ctx.player.body;
    if (E.state !== 'asked' || !E.biz || !p || p.level === E.biz.level || !/^city/.test(this._space())) return false;
    const rem = this.demo.targetRem ? this.demo.targetRem() : null;
    // v10 critic: ...or still a floor off after a while in CITY — a ~1 m/s first-timer (looks around, reads the phone)
    // reached the 150 m mark only after the 240 s cap, so the cap fired for a MOVING player (storysim 'first-timer')
    return (rem != null && rem < DEMO.floorsM) || this._cityDwell();
  }
  // v10: the Daikichi leg enters Namba Parks (6+ floors, the canyon, split escalators): the moment of maximum need
  //      ...or its approach: the last stretch of CITY before the Parks bridge (Daikichi < 300 m by foot, measured walks)
  _parksEntry() {
    if (this.errand.state === 'asked') return false;
    const sp = this._space(), rem = this.demo._lost && this.demo._lost.rem;
    this._parksFar = false;
    if (/^parks/.test(sp) || (/^city/.test(sp) && rem != null && rem < DEMO.parksNearM)) return true;
    // v10 critic: a slower walker crossing CITY on the Daikichi leg — warned before Parks, not at the 240 s cap
    if (/^city/.test(sp) && this._cityDwell()) { this._parksFar = true; return true; }
    return false;
  }
  // v10 critic: a while in Namba CITY since her tip (her dot-watching: you're in the mall, the hard part is ahead)
  _cityDwell() { return this._cityT != null && this.t - this._cityT >= DEMO.cityDwell; }
  // v11: when the player first walks into Namba CITY (internal; Aya is never told) — it times the photo ask and the dwell
  _cityWatch() { if (this._cityT == null && /^city/.test(this._space())) this._cityT = this.t; }
  _mine(text) { const m = this.ctx.phone && this.ctx.phone.messages; if (m && typeof m.sendMine === 'function') { try { m.sendMine(text); } catch (e) { console.error('[story] mine', e); } } }
  _moving() {
    const W = this._wh || (this._wh = []), t = this.t;
    W.push([t, this.walked]); while (W.length > 2 && W[1][0] < t - 20) W.shift();
    return W.length > 1 && W[0][0] <= t - 15 && this.walked - W[0][1] >= 12;
  }
  // v11 (V11.md item 2): engagement — a friend waiting in a queue texts now and then. After DEMO.engageQuiet s with no
  // contact while you walk; never over a question, never stacking, never more often than DEMO.engageGap.
  //   before Lodestone: "you ok? 😊" (a question), the 📸 photo ask (in CITY, or after 2 min), then light lines;
  //   after it: "is it working? 😌", queue / tempura lines. Each line once.
  _engage() {
    const aya = this.aya, d = this.demo, t = this.at;      // v24: her check-in style lines run on ACTIVE seconds (R6)
    const moving = this._moving();
    if (d.arrived || this._offering || aya.open || aya.busy() || (d.offered && !d.upgraded) || !this._meetDone) return;
    if (this.classic && this.errand.slot && this.errand.state === 'none') return;            // the opening conversation is still going
    const quiet = this.at - this._atTalk;      // v24: active seconds since she or you last spoke
    // the photo ask, timed by where you are (internal): just inside Namba CITY, the first mall floor puzzle (not held by
    // the engagement gap: it is the beat that matters here; it still never stacks — 8 s of quiet, no open question)
    if (this.classic && !this._photoAsked && !d.offered && this._cityT != null && quiet >= DEMO.photoQuiet) { this._lastEngageT = t; this._askPhoto('city'); return; }
    if (this._lastEngageT != null && t - this._lastEngageT < (d.offered ? DEMO.engageGapAfter : DEMO.engageGap)) return;
    if (quiet < DEMO.engageQuiet || !moving) return;
    this._lastEngageT = t;
    if (!d.offered) {
      if (!this._okAsked && (this.classic || !this._mf.pic)) { this._askOk(); return; }      // v36: before Namba CITY only; after it she has asked for a pic
      if (this.classic && !this._photoAsked && t >= 120) { this._askPhoto('quiet'); return; }
      return this._engageLine(AYA.engageBefore, 'before');
    }
    this._engageLine(AYA.engageAfter, 'after');
  }
  _engageLine(pool, tag) {
    // v11 critic: the queue must only move forward. "almost our turn" / "we're next" wait until "I'm 2nd in line!!"
    // (demo QUEUE_LINES, 170 m) has gone out, else she'd be "next" and then "2nd" again
    const k = '_engUsed_' + tag, used = this[k] || (this[k] = new Set());
    const q2 = !!(this.demo && this.demo._sent && this.demo._sent.has(230));
    const isQ = (s) => /our turn|we're next/.test(s);
    let i = q2 ? pool.findIndex((s, j) => !used.has(j) && isQ(s)) : -1;     // once she's 2nd, the queue lines come first
    if (i < 0) i = pool.findIndex((s, j) => !used.has(j) && !isQ(s));
    if (i < 0) return;
    used.add(i); const text = pool[i];
    this._beat('engage', tag); this.ctx.events.emit('story:engage', { t: +this.t.toFixed(1), text });
    this.aya.say(text, { wait: 0.4 });
  }
  _askOk() {
    this._okAsked = true; this._beat('ok', 'quiet');
    this.ctx.events.emit('story:engage', { t: +this.t.toFixed(1), text: AYA.okAsk.text });
    this.aya.say(AYA.okAsk, { patience: this.classic ? [null, 25] : null, lapse: this.classic ? null : DEMO.lapseS, onReply: (r, reply) => {
      if (!(reply && reply.lost)) { this.aya.say(AYA.okAck, { wait: 0.5 }); return; }
      if (!this.classic || this.t >= this.demo._offerMin) { this._offer('lost'); return; }
      this.engaged = this.engaged || 'early'; this.aya.say(this._w('okLostEarly'), { wait: 0.6 });
    } });
  }
  // v36: may she talk about photos? In leg 1 only once her 📸 question in Namba CITY is on your phone (or you sent a photo yourself)
  _pic() { return this.classic || this.mission.leg > 1 || (!!this._mf.pic && !this.aya.unsent(AYA.moments.pic.id)); }
  _moment(id, o) { this._mf[id] = 1; this._beat('m:' + id, 'place'); this.ctx.events.emit('story:moment', Object.assign({ id, t: +this.t.toFixed(1) }, o || {})); }
  // v36: the conversation follows the walk, not a clock. Leg 1: past the gate -> the way to Namba CITY; inside CITY -> the 📸 (the first place it helps);
  // at the Parks bridge -> fast or pretty. Leg 2: B1 -> the red M signs. Once each, one at a time, never over a question that is still fresh (R2 / R3 hold)
  _moments() {
    if (this.classic || this.demo.over) return;
    const f = this._mf, m = this.mission, aya = this.aya, M = AYA.moments, b = this.ctx.player.body, sp = this._space();
    if (!m.leg || m.leg > 2 || !aya.wasSent('meet')) return;
    if (/^city/.test(sp)) this._inCity = true;
    if (aya.busy() || aya.q.some(it => it.msg && (it.msg.id === M.pic.id || it.msg.id === M.way.id))) return;
    // her opening questions protect their pills for 25 active s here (elsewhere longer): if you have walked on to the next place, that is your answer
    const o = aya.open;
    if (o && aya.guarded() && !(m.leg === 1 && o.msg.id === 'meet' && this.at - o.at >= 25)) return;
    // the place matters now: ahead of any small talk still waiting, but behind the seats / train warnings (the queue goes out in order; direct answers go first anyway)
    const first = (n) => { const its = aya.q.splice(-n); let i = aya.q.length; while (i > 0 && !aya.q[i - 1].urgent) i--; aya.q.splice(i, 0, ...its); };
    if (m.leg === 2) {
      if (this.gate) return;      // v26: tapped in: the red M signs are behind you, only Track 2 matters
      if (!f.b1 && b.level === 'B1' && /^(city|link|walk|namba)/.test(sp) && !(this.errand.state === 'asked' && this._coffeeYes)) { this._moment('b1'); aya.say(M.b1, { stale: () => this.demo.over || !!this.gate }); }
      return;
    }
    const past = this._inCity || /^parks/.test(sp);
    if (!f.gate && this.f.gateTapped && !past) { this._moment('gate'); aya.say(M.gate, { supersede: true, stale: () => this._inCity || this.demo.over }); first(1); return; }
    if (!f.pic && this._inCity && !/^parks/.test(sp)) {
      // the pills of an older, unanswered question make way: you are in the mall, it has answered itself
      this._moment('pic'); f.gate = 1;      // (in the mall: "down to 2F" is behind you, also after a crash resume)
      const gone = () => this.demo.over || !!this._picSent || (!aya.wasSent(M.pic.id) && /^parks/.test(this._space()));
      aya.say(M.picLead, { newBeat: true, supersede: true, stale: gone });
      aya.say(M.pic, { supersede: true, stale: gone, lapse: DEMO.lapseS, valid: () => !this._picSent, onReply: (r, reply) => {
        if (reply && reply.photo) this._photoReply(false); else aya.say(M.picFine, { wait: 0.6 });
      } });
      first(2);
      return;
    }
    const rem = this.demo._lost && this.demo._lost.rem;      // the last stretch of CITY before the bridge: time to answer before you choose
    if (!f.way && b.level === '2F' && ((this._inCity && rem != null && rem < 165) || /^parks/.test(sp))) {
      this._moment('way');
      aya.say(M.way, { supersede: true, lapse: DEMO.lapseS, stale: () => this.demo.over || !['2F'].includes(this.ctx.player.body.level), valid: () => this.ctx.player.body.level === '2F' || this.ctx.player.body.ramp >= 0,
        onReply: (r) => { if (M.wayAck[r]) aya.say(M.wayAck[r], { wait: 0.5 }); } });
      first(1);
    }
  }
  // her answer to "I'm lost" / a stall before the 📸 has been introduced: the next step in words, from the station's own signs
  _stepNow(via) {
    const key = this._ltarget(), zone = this._zoneKey(), step = this._stepFor(key, zone); if (!step) return false;
    const S = this._stall; S.tBest = this.at; this._stallT = this.at; if (S.n < 1) S.n = 1; this._helpT = this.at;
    this.ctx.events.emit('story:rescue', { t: +this.t.toFixed(1), n: 0, zone, target: key, rem: this._remRound(), via });
    this._beat('step', via);
    this._sayAll(this._stepBubbles(step, AYA.rescueLead[0]), { stale: () => this.demo.over });
    return true;
  }
  _askPhoto(why) {
    this._photoAsked = true; this._beat('photo', why);
    this.ctx.events.emit('story:engage', { t: +this.t.toFixed(1), text: AYA.photoAsk.text });
    this.aya.say(AYA.photoAsk, { patience: this.classic ? [null, 30] : null, lapse: this.classic ? null : DEMO.lapseS, onReply: (r, reply) => {
      if (reply && reply.photo) this._photoReply(false); else this.aya.say(AYA.photoFine, { wait: 0.6 });
    } });
  }
  // she looks at your photo. v11 (lead): she reads what is IN it — the camera pose at capture decides whether a landmark
  // is plausibly in frame; if not, "that could be anywhere 😅" and one more try (2 blurs at most, then she lets it go)
  _photoReply(fromCheckin) {
    const aya = this.aya, sc = this._photoOk === false ? { ok: false, why: 'nocapture' } : this._photoScene();
    const p = this.ctx.player.body, sp = this._space();
    const follow = () => { if (!this.classic) return; if (fromCheckin) { if (this.t >= this.demo._offerMin) this._offer('photo'); else this.engaged = this.engaged || 'checkin'; } };
    const via = this._viaBtn ? 'button' : 'chip';
    if (!sc.ok) {
      this._blurs = (this._blurs || 0) + 1;
      // v23: the mission arc never leaves a photo without an answer (no cap, no "I give up")
      if (!this.classic) {
        if (sc.why === 'plain') { this._coarsePhoto(sc, via); return; }
        this._beat('spot', 'blur-' + sc.why);
        this.ctx.events.emit('story:photo', { t: +this.t.toFixed(1), ok: false, coarse: false, why: sc.why, via, space: sp, level: p.level, pitch: +(this.ctx.player.pitch || 0).toFixed(2) });
        aya.say(Object.assign({}, AYA.photoBlur, { id: `photo_again_${this._blurs}`, text: AYA.photoRetry[sc.why] || AYA.photoRetry.nocapture }), { wait: 1.2, lapse: DEMO.lapseS,
          onReply: (r, reply) => { if (reply && reply.photo) this._photoReply(fromCheckin); else aya.say(AYA.photoFine, { wait: 0.6 }); } });
        return;
      }
      this._beat('spot', 'blur-' + sc.why);
      this.ctx.events.emit('story:photo', { t: +this.t.toFixed(1), ok: false, why: sc.why, space: sp, level: p.level, pitch: +(this.ctx.player.pitch || 0).toFixed(2) });
      if (this._blurs >= 2) { aya.say(AYA.photoGiveUp, { wait: 1.4, typing: 1.6 }); follow(); return; }
      aya.say(Object.assign({}, AYA.photoBlur, { id: `photo_again_${this._blurs}` }), { wait: 1.4, typing: 1.6, patience: [null, 30],
        onReply: (r, reply) => { if (reply && reply.photo) this._photoReply(fromCheckin); else { aya.say(AYA.photoFine, { wait: 0.6 }); follow(); } } });
      return;
    }
    // v23: a floor guide board in the picture: her usual answer for where you are, with the board named first
    const text = (sc.fg ? 'oh nice, the floor guide 🗺️ ' : sc.shop ? AYA.spotShop.replace('{shop}', sc.shop) : '') + this._spot(sc);      // v36: outdoors her answer is about the place only, so the shop you framed goes in front
    if (this.mission.leg) this.mission.hints++;      // v22: a photo she could read
    this._beat('spot', sc.lm || sc.zone);
    this.ctx.events.emit('story:photo', { t: +this.t.toFixed(1), ok: true, coarse: false, lm: sc.lm, zone: sc.zone, via, space: sp, level: p.level, text });
    aya.say(text, { wait: 1.6 });
    if (!this.classic && !this._mf.again) { this._mf.again = 1; aya.say(AYA.moments.picAgain); }      // v36: once: the photo is a tool to come back to
    if (!this.classic) this._stall.tBest = this.at;      // v23: she told you where to go: the stall window restarts
    follow();
  }
  // every shopfront she can read, as a line on the ground { level, en, ax, az, bx, bz, nx, nz (towards the visitor), open: outdoors }: the shops of the layout, and the named
  // fronts that stand outside it: the canyon wall (world/outdoor/canyon.js) and the streets (streetshops.js)
  _fronts() {
    if (this._frontList) return this._frontList;
    const L = this._frontList = [], ctx = this.ctx;
    for (const slot of LAYOUT.shopSlots) {
      const b = businessBySlot[slot.id]; if (!b || !b.en || b.cat === 'closed' || !b.door) continue;
      const [x0, z0, x1, z1] = slot.rect, nx = b.door.nx, nz = b.door.nz, fx = nx > 0 ? x1 : x0, fz = nz > 0 ? z1 : z0;
      L.push(nx ? { level: slot.level, en: b.en, ax: fx, az: z0, bx: fx, bz: z1, nx, nz } : { level: slot.level, en: b.en, ax: x0, az: fz, bx: x1, bz: fz, nx, nz });
    }
    try {
      const C = ctx.parks && ctx.parks.canyon, S = ctx.exterior && ctx.exterior.streetShops;
      for (const sh of C ? C.shops : []) { const a = C.F[sh.i0], b = C.F[sh.i1], m = C.F[(sh.i0 + sh.i1) >> 1]; if (!sh.dead && sh.name) L.push({ level: '2F', en: sh.name.en, open: true, ax: a.x, az: a.z, bx: b.x, bz: b.z, nx: m.nx, nz: m.nz }); }
      for (const f of S || []) L.push({ level: '1F', en: f.en, open: true, ax: f.x - f.nz * f.w / 2, az: f.z + f.nx * f.w / 2, bx: f.x + f.nz * f.w / 2, bz: f.z - f.nx * f.w / 2, nx: f.nx, nz: f.nz });
    } catch (e) { console.warn('[story] outdoor fronts', e); }
    return L;
  }
  // v36: the shopfront that fills most of the framed picture. Each front is sampled along its width: what counts is how wide it looks from
  // here (near and face-on beats far and side-on), the middle (where the name hangs) counts more, and only what is inside the frame counts
  _framedShop() {
    const pl = this.ctx.player, p = pl.body, eng = this.ctx.engine, cam = eng && eng.camera, ph = this.ctx.phone, fr = ph && ph.camera && ph.camera.frameFrac;
    const T = cam && cam.fov ? Math.tan(cam.fov * Math.PI / 360) * (cam.aspect || 1.6) : 0.9, w = fr && fr.w ? fr : { x: 0.2, w: 0.6 };
    const lo = (2 * w.x - 1) * T, hi = (2 * (w.x + w.w) - 1) * T, sn = Math.sin(pl.yaw), cs = Math.cos(pl.yaw);
    const wd = this.ctx.world; let best = null, top = 0.12;
    for (const { level, en, open, ax, az, bx, bz, nx, nz } of this._fronts()) {
      if (level !== p.level || Math.abs((ax + bx) / 2 - p.x) > 40 || Math.abs((az + bz) / 2 - p.z) > 40) continue;
      const W = Math.hypot(bx - ax, bz - az);
      if ((p.x - (ax + bx) / 2) * nx + (p.z - (az + bz) / 2) * nz < 0.4) continue;      // behind its front
      let s = 0, n = 0, dm = 99;
      for (let i = 0; i < 12; i++) {
        const u = (i + 0.5) / 12, x = ax + u * (bx - ax), z = az + u * (bz - az), dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
        if (d > 24) continue;
        const f = -dx * sn - dz * cs, r = dx * cs - dz * sn; if (f < 0.6 || r / f < lo || r / f > hi) continue;
        if (wd && !wd.visible(p.level, p.x, p.z, x + nx * 0.7, z + nz * 0.7)) continue;      // round a corner or behind a wall
        const face = -(dx * nx + dz * nz) / d, core = u > 0.25 && u < 0.75;
        s += (core ? 1 : 0.35) * W / 12 * face / Math.max(1.5, d); n++; if (d < dm) dm = d;
      }
      if (n >= 3 && s > top) { top = s; best = { en, d: dm, s, open: !!open }; }
    }
    return best;
  }
  // the camera at capture: pitch (floor / ceiling = nothing), then the most specific landmark within ~22 m inside the
  // ±35° view cone — a directory shop, a gate, an escalator — or a distinctive zone (platforms, canyon, Parks bridges)
  _photoScene() {
    const pl = this.ctx.player, p = pl.body, sp = pl.space || {}, id = sp.id || '', zone = sp.zone || '';
    const f = { x: -Math.sin(pl.yaw), z: -Math.cos(pl.yaw) }, rt = { x: Math.cos(pl.yaw), z: -Math.sin(pl.yaw) };
    const inView = (x, z, max) => { const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz); if (d > max) return null; return d < 1.5 || (dx * f.x + dz * f.z) / d > 0.82 ? d : null; };
    const rel = (x, z) => { const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz) || 1, a = (dx * f.x + dz * f.z) / d, sd = (dx * rt.x + dz * rt.z) / d;
      return a > 0.7 ? 'right ahead' : a < -0.6 ? 'behind you' : sd > 0 ? 'to your right' : 'to your left'; };
    if (Math.abs(pl.pitch || 0) > 0.6) return { ok: false, why: (pl.pitch || 0) < 0 ? 'floor' : 'ceiling' };
    const platform = p.level === '3F' && p.z > -66 && p.z < 60 && p.x > -56 && p.x < 22;
    const distinct = platform ? 'platform' : /^parks_(canyon|stage)/.test(id) ? 'canyon' : /^parks_bridge_/.test(id) ? 'bridge' : null;
    let lm = null, bd = 22;
    for (const k in businessBySlot) {
      const b = businessBySlot[k]; if (!b || !b.door || b.level !== p.level || !b.en) continue;
      const d = inView(b.door.ox, b.door.oz, bd); if (d != null) { bd = d; lm = b.en; }
    }
    // v36: the shop you actually framed, not the one whose door happens to be nearest: she names the sign a friend would read off the picture
    let framed = false, shop = null;
    if (!this.classic) { const s = this._framedShop(); if (s) { lm = s.en; bd = s.d; framed = true; if (s.open) shop = s.en; } }
    // v23: the floor guide boards (フロアガイド) and the hand-placed way-finding signs are landmarks too. A board counts only from
    // its readable side (the viewer stands in front of it), inside the view cone and within 8 m; it wins over a shop that is
    // not clearly nearer (Aya: "oh nice, the floor guide"). A way sign counts within 12 m under the same two rules.
    const sgn = this.ctx.signage;
    let fgBoard = false;
    if (sgn && sgn.signs) {
      let bestFg = null, fgd = 1e9;
      for (const s of sgn.signs) {
        const isBoard = s.kind === 'fguide', isWay = s.kind === 'way' && s.lm;
        if (!(isBoard || isWay) || s.level !== p.level || s.dead) continue;
        const dx = s.x - p.x, dz = s.z - p.z, d = Math.hypot(dx, dz);
        if (d > (isBoard ? 8 : 12) || d < 0.6) continue;
        // readable side: the viewer must be on the side the sign faces (face 1 normal; way signs read from both sides)
        const side = -(dx * s.nx + dz * s.nz) / d;
        if (isBoard ? side < 0.3 : Math.abs(side) < 0.3) continue;
        // a way sign counts from a side only when that face is drawn (a sign with nothing to say that way is a plain light box)
        if (isWay) { const fc = s.faces && s.faces[side > 0 ? 0 : 1]; if (!(fc && fc.rect)) continue; }
        if (d >= 1.5 && (dx * f.x + dz * f.z) / d <= 0.82) continue;
        const eff = isBoard ? d * 0.6 : d;
        if (eff < fgd) { fgd = eff; bestFg = s; }
      }
      if (bestFg && fgd < bd && !(framed && bestFg.kind !== 'fguide')) { bd = fgd; lm = bestFg.kind === 'fguide' ? 'the escalators' : bestFg.lm; fgBoard = bestFg.kind === 'fguide'; }
    }
    const g = this.game, gates = (g && g._gates) || [];
    let gateNear = null, gd = Infinity;
    for (const { gt } of gates) {
      if (gt.level !== p.level) continue;
      const x = gt.axis === 'x' ? Math.max(gt.from, Math.min(gt.to, p.x)) : gt.at, z = gt.axis === 'x' ? gt.at : Math.max(gt.from, Math.min(gt.to, p.z));
      const d = Math.hypot(x - p.x, z - p.z); if (d < gd) { gd = d; gateNear = { x, z, name: gt.name || 'the gates' }; }
      if (!lm && inView(x, z, 22) != null) lm = (AYA.gateLm && AYA.gateLm[gt.line]) || `the ${gt.name || 'gates'}`;
    }
    const ramps = (LAYOUT && LAYOUT.ramps) || [];
    const ends = (want) => { let best = null, d0 = Infinity;
      for (const r of ramps) { if (r.kind !== 'escalator' && r.kind !== 'stairs') continue;
        const e = rampEnds(r), pt = r.upper === p.level && (!want || r.lower === want) ? e.high : r.lower === p.level && (!want || r.upper === want) ? e.low : null;
        if (!pt) continue; const d = Math.hypot(pt.x - p.x, pt.z - p.z); if (d < d0) { d0 = d; best = pt; } }
      return best; };
    if (!lm) { const e = ends(null); if (e && inView(e.x, e.z, 20) != null) lm = 'the escalators'; }
    if (!lm && !distinct) return { ok: false, why: 'plain' };
    // where the escalator she means is: toward the café's floor on the latte leg, else up toward 2F
    const tg = this._target(), li = LEVEL_ORDER.indexOf(p.level), E = this.errand;
    // v25: leg 2 goes DOWN to the Midosuji gates (B1) and to the stand on 2F; the old arc's targets are as before
    const leg2 = !this.classic && this.mission.leg === 2;
    const want = leg2 && this.gate ? 'B2' : leg2 ? (tg === 'gates' ? LEVEL_ORDER[Math.max(0, li - 1)] : '2F') : tg === 'gates' ? (li < LEVEL_ORDER.indexOf('3F') ? LEVEL_ORDER[li + 1] : '3F') : tg === 'cafe' && E.biz ? (li > LEVEL_ORDER.indexOf(E.biz.level) ? LEVEL_ORDER[li - 1] : LEVEL_ORDER[li + 1]) : '2F';
    const esc = ends(want);
    return { ok: true, lm, shop: fgBoard ? null : shop, fg: fgBoard, distinct: fgBoard ? null : distinct, zone, id, esc: esc ? rel(esc.x, esc.z) : 'nearby', gate: gateNear ? rel(gateNear.x, gateNear.z) : 'ahead' };
  }
  // v25: leg 2: a photo answer from AYA.spotCafe (the coffee is still wanted: the stand) or AYA.spotGates (the Midosuji gates). The same zone keys as the steps
  _spotLeg2(S, sc) {
    const p = this.ctx.player.body;
    const fill = (t) => t.replace('{lm}', sc.lm || 'the shops').replace('{esc}', sc.esc).replace('{gate}', sc.gate).replace('{cafe}', this.errand.name);
    if (sc.distinct === 'platform') return fill(S.platform);
    if (!sc.id) return AYA.spot.ramp;
    return fill(this._entry(S, this.gate ? this._zoneKey() : this._zoneFrom(sc.id, sc.zone, p.level)) || S.other);
  }
  _spot(sc) {
    const S = AYA.spot, p = this.ctx.player.body, { id, zone } = sc;
    const leg = this._target(), lvl = p.level;
    if (!this.classic && this.mission.leg === 2) return this._spotLeg2(this.gate ? AYA.spotPlat : leg === 'cafe' ? AYA.spotCafe : AYA.spotGates, sc);      // v25
    const fill = (t) => t.replace('{lm}', sc.lm || 'the shops').replace('{esc}', sc.esc).replace('{gate}', sc.gate);
    if (sc.distinct === 'platform') return fill(S.platform);
    if (sc.distinct === 'canyon') return S.canyon;
    if (sc.distinct === 'bridge') return fill(S.parks.replace('{lm}', 'the glass bridge'));
    if (zone === 'nankai' || /^nankai/.test(id)) return fill(lvl === '3F' ? S.nankai : lvl === '2F' ? S.nankai2 : S.nankaiLow);
    if (zone === 'city' || /^city/.test(id)) return fill(lvl === '2F' ? S.city2[leg] : lvl === '1F' ? S.city1[leg] : S.cityB1[leg]);
    if (zone === 'nambawalk' || zone === 'link') return fill(S.walk);
    if (zone === 'street') return S.street;
    if (/^parks/.test(zone) || /^parks/.test(id)) return fill(LEVEL_ORDER.indexOf(lvl) >= LEVEL_ORDER.indexOf('5F') ? S.parksHigh : S.parks);
    if (!id) return S.ramp;
    return fill(leg === 'cafe' && S.otherCafe ? S.otherCafe : S.other);      // v22: the latte leg points at the café
  }
  _beat(id, why) { this.ctx.events.emit('story:beat', { id, why, t: +this.t.toFixed(1) }); }

  // ---- v15: checkpoint / resume (a crash on a phone costs a few seconds, not the run) ------------------------------
  // core/resilience.js stores checkpoint() in its crash marker (every stage and every 10 s); a boot that finds one calls
  // resume(cp) right after begin(). Only what the story needs to carry on: where you stood (last spot off any stairs or
  // escalator), the beats reached, the errand, your destination and how far Lodestone got. Message history is not
  // restored: Aya re-sends the place you are heading for, and Lodestone is offered again (one tap, the real install).
  checkpoint() {
    const d = this.demo, P = this.ctx.player, b = P && P.body, ph = this.ctx.phone || {};
    const won = d.finished && d.how === 'board' && !d.ended;      // v26: aboard, the end card not up yet: the result is latched and survives a kill
    if (!d.began || (!won && (this.classic ? d.arrived : d.over)) || this.game.ended || this.helloT == null || !b) return null;
    if (!P.carry && (b.ramp == null || b.ramp < 0)) this._cpPos = { lv: b.level, x: +b.x.toFixed(2), z: +b.z.toFixed(2), yaw: +P.yaw.toFixed(3) };
    const pos = this._cpPos; if (!pos) return null;
    return Object.assign({}, pos, { t: Math.round(d.t), st: Math.round(this.t), meet: !!this._meetQueued, err: this.errand.state,
      got: this.errand.got ? this.errand.got.name || null : null, dest: this._destSlot(), lode: ph.upgradeStage || 'none',
      tut: !!this.tut.finished, gate: !!this.f.gateTapped, leg2: !!this._leg2,
      w: this.classic ? undefined : d.footMetres() == null ? null : +d.footMetres().toFixed(1),      // metres on foot so far (null = unknown)
      ms: this.mission.leg ? { leg: this.mission.leg, e1: +this.mission.seats.seconds.toFixed(1), sm: this.mission.seats.made ? 1 : 0, e2: +this.mission.train.seconds.toFixed(1), h: this.mission.hints, c: this.mission.coffee ? 1 : 0, f: this._saidFlags(), g: this.gate ? +d.ride.since(this.gate.clock).toFixed(1) : undefined, gt: this.gate ? Math.round(this.gate.t) : undefined } : undefined });      // v22: the leg and both clocks survive a crash
  }
  // v36: a place moment is saved as said only once its text is on the phone: killed in between, she says it after the resume
  _saidFlags() {
    const f = Object.assign({}, this._mf), M = AYA.moments;
    for (const [k, id] of [['gate', M.gate.id], ['pic', M.pic.id], ['way', M.way.id], ['b1', M.b1.id]]) if (f[k] && this.aya.unsent(id)) delete f[k];
    return f;
  }
  resume(cp) {
    const { aya, game, demo } = this, E = this.errand, ph = this.ctx.phone;
    this.resumed = cp;
    // the clocks: the beats' timers (offer cap, check-in floors) carry on from where they were; Aya starts quiet now
    this.t = cp.st || 0; demo.t = cp.t || 0; aya.t = this.t; aya.lastSentT = aya.t;
    // the opening is behind you: no "Landed??", no hello/meet chain, no look/walk/phone lessons
    this.helloT = this.t; this.f.raised = true; this.f.look = 2; this.f.gateTapped = !!cp.gate; this.f.picked = !!cp.dest;
    const done = (id) => { const st = this.tut.state[id]; if (st) st.done = true; };
    ['look', 'move', 'raise', 'reply'].forEach(done);
    if (cp.dest || cp.tut) done('pick');
    if (cp.gate || cp.tut) done('gate');
    aya.sent.push('hello');
    // v22: the leg and both clocks carry on from the elapsed seconds the checkpoint holds (never restarted, never refunded)
    const ms = cp.ms && !this.classic ? cp.ms : null;
    if (!this.classic) demo.footResume(cp.w, !(ms && ms.leg === 3));
    if (ms) {
      const m = this.mission, S = m.seats, T = m.train;
      m.leg = ms.leg || 1; S.seconds = ms.e1 || 0; S.made = !!ms.sm; S.left = Math.max(0, S.limit - S.seconds); T.seconds = ms.e2 || 0; T.left = Math.max(0, T.limit - T.seconds);
      m.hints = ms.h || 0; m.coffee = !!ms.c; m.seconds = S.seconds + T.seconds; if (m.leg >= 2) m.t1 = Math.round(S.seconds * 10);
      this._t1 = this.t - S.seconds; this._t2 = this.t - T.seconds;
      this._mf = Object.assign({}, ms.f);
      if (m.leg >= 2) { demo.arrived = true; demo.arriveT = demo.t; demo._seeded = true; game.setQuest('tempura', 'done', 'Lunch', true); game.setQuest('train', 'active', null, true); }
      // v26: killed aboard, after the result was latched: straight to the end card, nothing is scored or reported twice
      if (m.leg === 3) {
        T.made = true; m.t2 = Math.round(T.seconds * 10); Object.assign(m, missionScore(m)); m.liveScore = m.score;
        if (ms.c) E.got = { name: cp.got || E.name };
        if (ms.c) E.state = 'done';
        this.ctx.events.emit('story:resume', { t: this.t, lv: cp.lv, err: cp.err || 'none', lode: 'none', dest: null, won: true });
        demo.resumeWon();
        return;
      }
      if (ms.g != null) { this.gate = { t: ms.gt || 0, clock: demo.ride.now() - demo.ride.g(ms.g), platT: null }; demo.ride.cue(ms.g); this._toPlatform(); }
      this.ctx.events.emit('mission:start', m);
    }
    if (cp.meet) { this._meetQueued = true; this._meetDone = true; this._meetHow = 'resume'; aya.sent.push('meet'); game.setQuest('tempura', 'active', null, true); }
    // the latte errand, as it stood
    const st = cp.err || 'none';
    if (st === 'asked' && E.slot) {
      E.state = 'asked'; this._coffeeQueued = true; aya.sent.push('coffee');
      this._suggest(E.slot); game.setQuest('coffee', 'active', null, true); demo.setTarget && demo.setTarget('cafe'); this._orderStep();
    } else if (st !== 'none') {
      E.state = st; this._coffeeQueued = true; demo.setTarget && demo.setTarget('dk');
      if (st === 'done') { E.got = { name: cp.got || E.name }; E.at = this.t; game.setQuest('coffee', 'done', `iced latte from ${cp.got || E.name}, to go`, true); }
    }
    if (this.classic && (cp.leg2 || st === 'done' || st === 'declined' || st === 'skipped')) this._leg2Start();
    else if (!this.classic && this.mission.leg === 2 && (st !== 'asked' || this.gate)) this._suggest(this._trainPlace());      // v22: leg 2 without the coffee pending: the gates
    // her first text: the place you are heading for, as a link card (the old thread is gone with the crash)
    if (cp.meet) {
      const cafe = st === 'asked' && E.slot && !this.gate;
      const leg2 = !this.classic && this.mission.leg === 2;      // v22: leg 2: the stand (if the coffee is still wanted) and the Midosuji gates
      const text = leg2 ? (cafe ? AYA.resume.leg2cafe.replace('{cafe}', E.name) : this.gate ? AYA.resume.plat : AYA.resume.leg2) : cafe ? AYA.resume.cafe.replace('{cafe}', E.name) : AYA.resume.dk;
      aya.say({ id: 'resume', text, place: cafe ? E.slot : leg2 ? this._trainPlace() : DEMO.slot }, { wait: 2.5 });
    }
    // your destination comes back in Maps; Lodestone is offered again if it had been (installing it is one tap)
    if (cp.dest && ph && typeof ph.setDestination === 'function') game.after(0.6, () => { try { if (!this._destSlot()) ph.setDestination(cp.dest, { app: 'maps', via: 'resume' }); } catch (e) { console.warn('[story] resume dest', e); } });
    if (cp.lode && cp.lode !== 'none') game.after(7, () => { if (!demo.offered && !demo.arrived) this._offer('resume'); });
    this.ctx.events.emit('story:resume', { t: this.t, lv: cp.lv, err: st, lode: cp.lode || 'none', dest: cp.dest || null });
  }
  _timer(beat, extra) { this.ctx.events.emit('story:timer', Object.assign({ beat, t: +this.t.toFixed(1) }, extra || {})); }
  _offer(why) {
    const { demo, aya } = this;
    // v22: every old Lodestone offer becomes Aya offering to look at a photo (none after she just read one)
    if (!this.classic) { if (why === 'photo') return false; this.engaged = null; return this._help(why); }
    if (demo.offered || this._offering) return;
    this._offering = true;
    this.ctx.events.emit('story:engaged', { why, t: this.t });
    this._beat('offer', why);
    // v9: the words fit the why — "you're lost aren't you" only to someone who is (or said so)
    const text = () => {
      const o = aya.open, nudged = o && o.nudgeT != null && aya.t - o.nudgeT < 10;   // she just said "hello?? 👀"
      if (why === 'silent') return nudged ? UPGRADE.offerSilentShort : UPGRADE.offerSilent;
      if (why === 'floors') return UPGRADE.offerFloors;
      if (why === 'photo') return UPGRADE.offerPhoto;
      if (why === 'parks') return this._parksFar ? UPGRADE.offerFine : UPGRADE.offerParks;   // far side of CITY: "before you hit Parks"
      if (why === 'behind') return this._behindReplied && UPGRADE.offerBehindReply ? UPGRADE.offerBehindReply : UPGRADE.offerBehind;
      if (why === 'ahead') return UPGRADE.offerAhead;
      if (why === 'resume') return UPGRADE.offerResume;
      // v9 critic: she answers what you just told her ("I'm lost 😭" → "lol I knew it"), never asks it back
      if (why === 'lost' && UPGRADE.offerLost) return UPGRADE.offerLost;
      if (why === 'early' && UPGRADE.offerEarly) return UPGRADE.offerEarly;
      return why === 'time' && !demo._isLost() ? (this._parksEntry() ? UPGRADE.offerParks : this._cityFloors() ? UPGRADE.offerFloors : UPGRADE.offerFine) : UPGRADE.offer;
    };
    aya.act(() => { this._offering = false; const words = text(); aya.closeOpen('offer'); demo.offer(why, words); this._installStep(); }, { typing: 1.5, wait: 0.7 });
  }
  // v9: at Aya's café counter with her latte still wanted (the offer fallback waits a few seconds for the order)
  _atCafe() {
    const E = this.errand, b = E.biz, p = this.ctx.player && this.ctx.player.body;
    if (E.state !== 'asked' || !b || !b.door || !p || p.level !== b.level) return false;
    return Math.hypot(p.x - b.door.ox, p.z - b.door.oz) < 15;
  }
  _installStep() {
    const ph = () => this.ctx.phone || {};
    const stage = () => ph().upgradeStage;
    this.tut.add({ id: 'install', late: true, delay: 6,
      available: () => stage() === 'offer',
      done: () => ['installing', 'calibrating', 'ready'].includes(stage()),
      hint: () => (ph().isOpen ? { html: ph().app === 'messages' ? TUTORIAL.installUp : TUTORIAL.install.replace('{k:Q} and tap', 'open Messages, tap'), at: 'phoneup' } : { html: TUTORIAL.install, at: 'phone' }) });
  }

  // ---- v22: the mission (mission.js): leg 1 LUNCH, leg 2 TRAIN ---------------------------------------------------
  // Clocks count story seconds (pause-aware: story.update only runs while the game is not paused, the same base as every beat).
  // leg 1 starts when Aya sends "meet me at Tempura Daikichi"; it stops at the door (demo.arrive → lunchDone); leg 2 starts when
  // the lunch beat ends (leg2Begin) and stops when the player steps aboard a Track 2 train (v26: demo.finish('board')) or at zero (demo.finish('timeout')).
  _missionStart() {
    const m = this.mission; if (m.leg) return;
    m.leg = 1; this._t1 = this.t;
    this._suggest(DEMO.slot);      // Aya's pick in the destination list: Daikichi
    this.ctx.events.emit('mission:start', m);
    const mins = (x) => Math.round(x / 60), fill = (x) => x.replace('{seats}', mins(DEMO.seatsS)).replace('{train}', mins(DEMO.trainS));
    const M = AYA.mission;
    // v24: two beats, never on top of the "meet me" question (R3) or of the coach (R7): the seats + the Shinkansen, then (>= quietS later) the 📸 tip
    this.aya.say(fill(M.seats), {});
    // v36: that is all on the platform. The Shinkansen waits for leg 2 (it matters then), the 📸 for Namba CITY (_moments)
  }
  _fire(k, text, ev) {
    const f = this._mf; if (f[k]) return; f[k] = 1;
    if (ev) this.ctx.events.emit(ev, this.mission);
    if (text) this.aya.say(text, { urgent: true, stale: () => this.demo.over });      // v24: the warnings skip R2 / R3 (they matter now)
    // v23: "they gave our seats away" is followed by how to get there; the 2-minute warnings add it when you are stuck right now
    if (text && (k === 'sl' || ((k === 'sw' || k === 'tw') && this._stuckNow()))) {
      const key = this._ltarget(), step = this._stepFor(key, this._zoneKey());
      if (step && !this._nearTarget()) {
        this._stallT = this.at;
        this.ctx.events.emit('story:rescue', { t: +this.t.toFixed(1), n: this._stall.n, zone: this._zoneKey(), target: key, rem: this._remRound(), via: k === 'sl' ? 'seatsLost' : k === 'sw' ? 'seatsWarn' : 'trainWarn' });
        this._sayAll(this._stepBubbles(step, AYA.stepLead), { urgent: true, stale: () => this.demo.over });
      }
    }
  }
  _missionTick() {
    const m = this.mission, d = this.demo, M = AYA.mission; if (!m.leg || m.leg > 2 || d.over) return;
    if (m.leg === 1) {
      const S = m.seats; S.seconds = this.t - this._t1; S.left = Math.max(0, S.limit - S.seconds); m.seconds = S.seconds;
      m.liveScore = START_PTS - Math.round(S.seconds * 10);
      if (S.left > 0 && S.left <= 120) this._fire('sw', M.seatsWarn);
      if (S.left <= 0) this._fire('sl', M.seatsLost, 'mission:seats_lost');
    } else {
      const S = m.seats, T = m.train; T.seconds = this.t - this._t2; T.left = Math.max(0, T.limit - T.seconds);
      // v26: tapped in before the limit: the train that tap called is yours. The clock holds at 0:00 (hud.js reads 0 as "train gone") until its doors have closed
      const hold = T.left <= 0 && d.ride.sure();
      if (hold) { T.seconds = T.limit; T.left = 1e-6; }
      m.seconds = S.seconds + T.seconds;
      m.liveScore = START_PTS - m.t1 - Math.round(T.seconds * 10) + (S.made ? SEATS_PTS : 0) + (m.coffee ? COFFEE_PTS : 0);      // ticks 10 times a second; frozen while paused / in the lunch beat (the tick does not run)
      if (T.left > 0 && T.left <= 120) this._fire('tw', { text: M.trainWarn, place: this._trainPlace(), anyTime: true });      // v25: the pinned card is the gates again (v26: or Track 2)
      if (T.left <= 0) { this._fire('tl', null, 'mission:train_lost'); d.finish('timeout'); }
    }
  }
  // the door was reached (demo.arrive): the seats clock stops; made = inside the limit
  lunchDone() {
    const m = this.mission, S = m.seats;
    if (!m.leg) { m.leg = 1; this._t1 = this.t; }
    S.seconds = this.t - this._t1; S.left = Math.max(0, S.limit - S.seconds); S.made = S.seconds <= S.limit; m.seconds = S.seconds;
    this.aya.dropAll('arrived');      // v24: nothing of leg 1 survives the door (the active clock is already held: demo.over)
    m.t1 = Math.round(S.seconds * 10); m.liveScore = START_PTS - m.t1 + (S.made ? SEATS_PTS : 0);      // v22 (amendment 2): the leg's tenths, rounded once
    this.ctx.events.emit('mission:lunch', m);
  }
  // the lunch beat is over: the train clock starts, Aya sets the errand
  leg2Begin() {
    const m = this.mission, E = this.errand, M = AYA.mission, aya = this.aya;
    m.leg = 2; this._t2 = this.t; this.mission.train.seconds = 0;
    // v24: leg 2's clocks start here (active time), whatever leg 1 or the scene did; her first beat is a direct, prompt one (a train clock is running and she has said nothing)
    this.aya.unmute();
    const S2 = this._stall; S2.key = null; S2.n = 0; S2.best = Infinity; S2.tBest = this.at; this._stallT = -1e9; this._helpT = null; this._helpUsed.clear();
    this._lastCheckT = null; this._checkins = {}; this._atTalk = this.at; this._lastEngageT = null;
    this.game.setQuest('train', 'active', null, true);
    this.ctx.events.emit('mission:leg2', m);
    const fill = (x) => x.replace('{train}', Math.round(DEMO.trainS / 60)).replace('{cafe}', E.name);
    // v24: the lunch beat is over: the train first (cantMove + the gates = one beat), the optional coffee as the next beat (>= quietS later, a question of its own)
    aya.say(fill(M.cantMove), { wait: 0.3, direct: true });
    aya.say(M.gates, { direct: true });
    if (E.slot) {
      aya.say({ id: 'coffee', text: fill(M.coffee.text), place: E.slot, replies: M.coffee.replies }, { newBeat: true, lapse: DEMO.lapseS, valid: () => E.state === 'asked',
        run: () => {
          E.state = 'asked'; this._coffeeQueued = true; if (!this.gate) this._suggest(E.slot);
          this.game.setQuest('coffee', 'active', null, true); this._orderStep();
        },
        onReply: (r) => {
          if (r === 'no') { E.state = 'declined'; this.game.setQuest('coffee', 'hidden', null, true); this._suggest(this._trainPlace()); aya.say({ text: M.coffeeNo, place: this._trainPlace() }, { wait: 0.6 }); }      // v25: place = the pinned card moves to the gates
          else { this._coffeeYes = true; aya.say(M.coffeeYes, { wait: 0.6 }); }      // v23: only an explicit yes sends the ladder to the café
        } });
    } else this._suggest(DEMO.gatesPlace);
  }
  // leg 2 is over. Returns the (final) mission object; Aya's line goes out at once (the end card follows in ~3 s)
  leg2Done(how) {
    const m = this.mission, S = m.seats, T = m.train, M = AYA.mission;
    T.seconds = how === 'timeout' ? T.limit : Math.min(T.limit, Math.max(0, this.t - this._t2));      // v26: never over the limit: the guaranteed train can be boarded after it (_missionTick)
    T.left = Math.max(0, T.limit - T.seconds);
    T.made = how === 'board'; m.seconds = S.seconds + T.seconds; m.leg = 3;
    m.t2 = Math.round(T.seconds * 10);
    Object.assign(m, missionScore(m)); m.liveScore = m.score;
    this.game.setQuest('train', T.made ? 'done' : 'failed', T.made ? QUESTS.train.made : QUESTS.train.lost, true);
    this.game.setQuest('coffee', 'hidden', null, true);
    this.aya.sayNow(T.made ? (m.coffee ? M.madeCoffee : M.made) : M.trainLost);
    this.aya.finish();      // v25: no queued reply ("yesss", a help offer, a nudge ...) may land after the finish line
    this.ctx.events.emit('mission:done', m);
    return m;
  }
  // ---- v22: Aya offers to look at a photo (the old Lodestone offer's funnel) ---------------------------------------
  // at most once per DEMO.helpGap s, never over a question of hers (open or queued), never after arrival; floors / parks once each
  _asking() { const a = this.aya, q = (c) => !!(c && c.msg && c.msg.replies && c.msg.replies.length); return !!a.open || q(a.cur) || a.q.some(q); }
  _help(why, src) {
    const { aya, demo } = this;
    if (this.classic || demo.over || this.game.ended || !aya.wasSent('meet') || this._asking()) return false;
    if (!this._ladderOpen()) return false;      // v24 (R5): not before the "meet me" was seen and answered (or its link opened, or she nudged it once)
    if (this._helpT != null && this.at - this._helpT < DEMO.helpGap) return false;      // (v24: active seconds)
    if (this._nearTarget()) return false;      // v23: within 25 m of the door (or at the café counter) she stays quiet: you are nearly there
    const key = why === 'floors' ? 'floors' : why === 'parks' ? 'parks' : why === 'behind' ? 'behind' : 'lost';
    if ((key === 'floors' || key === 'parks') && this._helpUsed.has(key)) return false;
    if (!this._pic()) return this._stepNow(why);      // v36: before the 📸 has been introduced in Namba CITY: the way in words, wherever you have got to
    this._mf.pic = 1;
    this._helpUsed.add(key); this._helpT = this.at;
    // v23: whichever path made it, a photo offer is the ladder's first rung: the window restarts, outright steps follow
    if (!this.classic) { const S = this._stall; S.tBest = this.at; this._stallT = this.at; if (S.n < 1) S.n = 1; }
    const id = `help_${++this._helpN}`;
    this.ctx.events.emit('story:help', { why, key, src: src || null, t: +this.t.toFixed(1) });
    this._beat('help', why);
    // v24: the pills stay until you answer or send a photo (moot); lapseS of silence is the safety net
    aya.say({ id, text: AYA.help[key], replies: AYA.photoAsk.replies }, { wait: 0.7, lapse: DEMO.lapseS,
      stale: () => demo.over || !!aya.open,
      onReply: (r, reply) => { if (reply && reply.photo) this._photoReply(false); else aya.say(AYA.photoFine, { wait: 0.6 }); } });
    return true;
  }
  // ---- v23: the stall ladder (the game never leaves a player silently lost) -------------------------------------------------------
  // Progress = the smallest nav distance to the CURRENT target (Daikichi in leg 1; the café while the coffee is wanted, else the Nankai
  // Midosuji gates in leg 2) seen so far. It is measured here with the nav fields (own fields: demo.targetRem() only follows Daikichi and the
  // classic café leg, and stops updating at the lunch beat). It is route metres over every floor: escalator metres weigh 0.7, stairs 1.6,
  // so riding the escalator the route needs counts as progress, and a floor change that takes you away from the route does not.
  // Sampled once a second. An improvement of DEMO.stallStepM restarts the window. DEMO.stallS s without one = a STALL:
  //   stall 1: the photo offer (_help('lost'));  stall 2 and on: she sends the next step outright (AYA.steps) and suggests the place again.
  // A new target (leg change, coffee answered / bought) starts a fresh window and a fresh count.
  // the ladder's target: the train is the must, the coffee optional. Leg 2 points at the café ONLY after an explicit yes, before the order,
  // with more than 150 s of train clock left; in every other case (unanswered, declined, bought, late) the gates. (Bonus rules are untouched.)
  _ltarget() {
    if (this.classic || this.mission.leg < 2) return 'dk';
    if (this.gate) return 'plat';      // v26
    return this.errand.state === 'asked' && this._coffeeYes && this.mission.train.left > 150 ? 'cafe' : 'gates';
  }
  // v25: the zone a player is in, as the step / spot tables key it. Leg 2 crosses CITY by floor and ends in the B1 passages, so the old 'city' / 'walk' split
  // into: city2 / city1 / cityB1 / cityB1n (the plaza at the north end of the B1 corridor) · parks (Parks floors above 2F and the gardens) / parks2 (Parks 2F: the bridge
  // and the hall) / canyon · walk (NAMBAWALK) / link (the passage west of CITY B1) / linkN (its north arm, towards Takashimaya) / mid (the Midosuji concourse and
  // platforms) / sen (Sennichimae line). Tables fall back through AYA.zoneAlias to the v22 keys (nankai, city, walk, street, parks, other).
  _zoneFrom(id, z, level) {
    id = id || ''; z = z || '';
    if (z === 'nankai') return 'nankai';
    if (z === 'city') return level === 'B1' ? (id === 'city_b1_north' ? 'cityB1n' : 'cityB1') : level === '1F' ? 'city1' : 'city2';
    if (z === 'parks' || z === 'parksGarden') return /^parks_(canyon|stage|cyn)/.test(id) ? 'canyon' : level === '2F' && z === 'parks' ? 'parks2' : 'parks';
    if (z === 'nambawalk') return 'walk';
    if (z === 'link') return id === 'link_south' || id === 'link_sw' ? 'link' : 'linkN';
    if (z === 'midosuji') return 'mid';
    if (z === 'sennichimae') return 'sen';
    if (z === 'takashimaya') return level === 'B1' || level === 'B2' ? 'linkN' : 'street';
    return 'street';
  }
  _zoneKey() {
    const P = this.ctx.player, sp = P && P.space, b = P && P.body;
    if (!sp || !sp.id || !b) return this._zoneLast;      // on a ramp or between spaces: the last place you were in
    let k = this._zoneFrom(sp.id, sp.zone, b.level);
    if (k === 'mid' && this.gate) k = b.level === 'B2' ? (b.x < -116.5 ? 'plat1' : 'plat2') : this.game.paidArea === 'midosuji' ? 'midPaid' : 'mid';      // v26
    return (this._zoneLast = k);
  }
  // a table entry for a zone key: its own, else its AYA.zoneAlias parent's, and so on
  _entry(T, k) { for (let i = 0; i < 5 && k; i++) { if (T[k]) return T[k]; k = AYA.zoneAlias[k]; } return null; }
  // the step for a target and a zone; a `go` list gives a different text per rung r (1, 2, 3 ...)
  _stepFor(key, zone, r) {
    const T = AYA.steps[key]; if (!T) return null;
    if (key === 'dk' && zone === 'nankai' && this.f.gateTapped) zone = 'nankaiOut';      // v36: through the Central Gate already: its signs point back
    const e = this._entry(T, zone) || T.other; if (!e) return null;
    return Array.isArray(e.go) ? Object.assign({}, e, { go: e.go[(Math.max(1, r || 1) - 1) % e.go.length] }) : e;
  }
  // the texts of a step: the lead-in, then the step's text; neighbours merge while they stay within `max` characters. The phone's thread
  // shows about 3.5 lines (~22 characters a line) above the pinned place card, so a bubble over ~70 characters is clipped at the top
  _bubbles(parts, max = 70) {
    const out = [];
    for (const t of parts) {
      const last = out.length ? out[out.length - 1] : null;
      // (a full stop between two clauses unless the first already ends in one, a ?, a ! or an emoji)
      if (last != null && last.length + 2 + t.length <= max) out[out.length - 1] += (/[.!?]$|[^\x00-\x7f]$/.test(last) ? ' ' : '. ') + t; else out.push(t);
    }
    return out;
  }
  _stepBubbles(step, lead, tail) { return this._bubbles([lead.replace('{at}', step.at), step.go.replace('{cafe}', this.errand.name)].concat(tail ? [tail] : [])); }
  _sayAll(list, o) { list.forEach((t, i) => this.aya.say(t, Object.assign({}, o, { wait: i ? 0.9 : (o && o.wait != null ? o.wait : 0.6), typing: i ? 1.2 : (o && o.typing != null ? o.typing : 1.6) }))); }
  _slotFor(key) { return key === 'dk' ? DEMO.slot : key === 'cafe' ? this.errand.slot : key === 'plat' ? DEMO.platPlace : DEMO.gatesPlace; }
  // the nav field of a target (cached; dk is the demo's own)
  _fieldFor(key) {
    const F = this._fields; if (key in F) return F[key];
    let f = null; const nav = this.ctx.nav, b = this.errand.biz;
    try {
      if (key === 'dk') f = this.demo._field || null;
      else if (key === 'cafe') f = nav && b && b.door ? nav.fieldToPoint('demo:cafe', b.level, b.door.ox, b.door.oz) : null;
      else if (key === 'plat') f = nav ? nav.fieldToPoint('story:plat', DEMO.platAt[0], DEMO.platAt[1], DEMO.platAt[2]) : null;      // v26
      else f = nav ? nav.fieldToPoint('story:gates', DEMO.gatesAt[0], DEMO.gatesAt[1], DEMO.gatesAt[2]) : null;
    } catch (e) { console.warn('[story] field', key, e); }
    if (f) F[key] = f;
    return f;
  }
  _remTo(key) {
    const f = this._fieldFor(key), b = this.ctx.player && this.ctx.player.body; if (!f || !b || !this.ctx.nav) return null;
    const d = this.ctx.nav.distance(f, b); return typeof d === 'number' && isFinite(d) ? d : null;
  }
  _remRound() { const r = this._remTo(this._ltarget()); return r == null ? null : Math.round(r); }
  _nearTarget() { const r = this._remTo(this._ltarget()); return (r != null && r < DEMO.stallNearM) || this._atCafe(); }
  // stuck right now (for the seats / train warnings): no progress for DEMO.stallNowS s on the current target, not by the door
  _stuckNow() { const S = this._stall; return !this.classic && S.key === this._ltarget() && this.at - S.tBest >= DEMO.stallNowS && !this._nearTarget(); }
  // v24 (R5): the ladder and the check-ins start only once the "meet me" text has been seen and answered (or its link opened: moot), or she has
  // nudged it once and it is still unanswered (a player who never answers is not left alone with the clock)
  _ladderOpen() { return !!this._meetDone || this._meetNudged; }
  // test helper: forget the ladder (a teleport is not walking; the next sample starts a clean window and count)
  ladderReset() { this._stall.key = null; this._stallT = -1e9; }
  _ladderTick(dt) {
    if (this.classic) return;
    this._lk += dt; if (this._lk < 1) return; this._lk = 0;
    const { aya, demo: d } = this, m = this.mission, S = this._stall, t = this.at;      // v24: ACTIVE seconds (R6)
    const key = this._ltarget();
    if (key !== S.key) { S.key = key; S.best = Infinity; S.tBest = t; S.n = key === 'plat' ? 1 : 0; }      // (v26: past the gates there is nothing to photograph: the outright step is the first rung)
    this._zoneKey();
    // nothing runs before "meet me" went out, in a cut-scene / pause / the lunch beat / after the run (the window is held, not spent)
    if (!m.leg || m.leg > 2 || !aya.wasSent('meet') || !this._ladderOpen() || !this._free() || d.over) { S.tBest = t; return; }
    const rem = this._remTo(key); if (rem == null) return;
    if (rem < S.best - DEMO.stallStepM) { S.best = rem; S.tBest = t; return; }
    if (t - S.tBest < DEMO.stallS || t - this._stallT < DEMO.stallS) return;
    if ((rem < DEMO.stallNearM && key !== 'plat') || this._atCafe()) return;      // v26: standing on the platform is not there yet
    if (aya.busy() || aya.t - aya.lastSentT < 10 || aya.t - aya.lastReplyT < 10 || this._offering) return;      // (she spoke, or you answered her, in the last 10 s)
    // v24 (R3 / R8): a question of hers is on its way, or its pills are still protected: wait. A question that has been open past its guard does NOT stop the
    // ladder (it used to, and a player who ignored the photo offer got nothing more): the next step goes out and the pills stay
    if (aya.cur && aya.cur.msg && aya.cur.msg.replies || aya.q.some(x => x.msg && x.msg.replies && x.msg.replies.length) || (aya.open && aya.guarded())) return;
    if (this._lastCheckT != null && t - this._lastCheckT < 20) return;      // a check-in and a stall message never land within 20 s
    // rung 1 = the photo offer (a question): not while another question is open (its pills stay), then the outright step is rung 1
    const r = S.n === 0 && aya.open ? 1 : S.n;
    if (r === 0) { this._help('lost', 'stall'); return; }      // rung 1 (_help counts it and restarts the window itself)
    this._rescue(r, key, rem);
    S.n = r + 1; S.tBest = t; this._stallT = t;
  }
  // stall 2 and on: the next step, outright (no question, no reply needed), and the place suggested again in Maps
  _rescue(r, key, rem) {
    const zone = this._zoneKey(), step = this._stepFor(key, zone, r); if (!step) return;
    const list = this._stepBubbles(step, AYA.rescueLead[(r - 1) % AYA.rescueLead.length], r % 3 === 0 ? AYA.floorGuide : null);      // every third rescue ends with the floor guide board
    this._suggest(this._slotFor(key));
    this.ctx.events.emit('story:rescue', { t: +this.t.toFixed(1), n: r, zone, target: key, rem: Math.round(rem), via: 'stall' });
    this._beat('rescue', zone || 'other');
    this._sayAll(list, { typing: 1.6, wait: 0.6, stale: () => this.demo.over });
  }
  // a shot with nothing readable in it: the zone-level step, "no sign in that one 😅 but ...", then what to aim at next time
  _coarsePhoto(sc, via) {
    const aya = this.aya, C = AYA.photoCoarse, key = this._ltarget(), zone = this._zoneKey(), step = this._stepFor(key, zone), p = this.ctx.player.body;
    if (!step) return;
    const list = [C.head].concat(this._stepBubbles(step, AYA.rescueLead[0])), text = list.join(' ');
    if (this.mission.leg) this.mission.hints++;      // an answer she could give counts as a hint
    this._beat('spot', 'coarse');
    this.ctx.events.emit('story:photo', { t: +this.t.toFixed(1), ok: false, coarse: true, why: sc.why, via, zone, target: key, space: this._space(), level: p.level, text });
    this._stall.tBest = this.at;
    this._sayAll(list, { wait: 1.6 });
  }
  // the persistent "📸 Send Aya a pic" button: 'hide' (before the mission / after arrival / old arc) · 'ready' · 'wait' (cooldown, or she is typing)
  snapState() {
    if (this.classic || !this.mission.leg || this.mission.leg > 2 || this.demo.over || this.game.ended) return 'hide';
    // v24 (R4): a photo is an interruption, not a replacement: it is allowed while a question's pills are up. Only a direct answer of hers (typing now or about to) makes it wait
    return this.t - this._photoT >= DEMO.photoGap && !this.aya.cur && !this.aya.answering() ? 'ready' : 'wait';
  }
  // v23: how far the camera button's 15 s cooldown has run (0..1; 1 = ready). The button draws it as a ring.
  snapProgress() { const gap = DEMO.photoGap || 15; return Math.max(0, Math.min(1, (this.t - this._photoT) / gap)); }
  // v23: `img` is the picture the camera mode framed and shot (phone/camera.js); the pose is judged right now, at the shutter
  sendPhoto(img) {
    const m = this.ctx.phone && this.ctx.phone.messages;
    if (!m || typeof m.sendPhoto !== 'function' || this.snapState() !== 'ready') return false;      // (v24: no `m.pending` test: the pills may stay up)
    const r = m.sendPhoto(img); if (!r) return false;
    this._photoT = this.t; this._blurs = 0; this._photoOk = r.img !== false; this._picSent = true; this._mf.pic = 1;
    this.ctx.events.emit('story:snap', { t: +this.t.toFixed(1), open: this.aya.open ? this.aya.open.msg.id : null });
    const aya = this.aya; aya.lastReplyT = aya.t; this._atTalk = this.at;      // (R2: a photo counts as your reply)
    // a photo is the answer to a question that asks for one (the photo offer / check-in pills); any other open question keeps its pills (R4)
    const o = aya.open; if (o && (o.msg.replies || []).some(x => x.photo)) aya.closeOpen('moot: photo sent');
    this._viaBtn = true;      // v23: reported on the photo event: the camera button, not a reply chip
    try { aya.directly(() => this._photoReply(false)); } finally { this._viaBtn = false; }
    return true;
  }

  // test helper: answer Aya's open question (prefers a "lost" chip when asked to)
  answer(prefer) {
    const o = this.aya.open; if (!o) return null;
    const rs = o.msg.replies || [];
    const pick = (prefer === 'lost' && rs.find(r => r.lost)) || rs.find(r => r.id === prefer) || rs[0];
    if (!pick) return null;
    this.aya.answer(o.msg.id, pick.id);
    return `${o.msg.id}:${pick.id}`;
  }
}
