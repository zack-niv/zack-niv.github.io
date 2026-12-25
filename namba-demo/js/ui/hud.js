// =============================================================================
// HUD — minimal and diegetic-feeling. Nothing on screen unless it matters:
//   · interaction prompt (key-cap + text) and a faint dot when targeting
//   · toasts (discoveries, goals), subtitles (PA announcements, people)
//   · ICOCA balance chip after a gate tap, cup-in-hand glyph, fades
//   · fallback phone-notification banner if the phone doesn't render texts
// API: hud.prompt(t|null) · hud.toast({kind,title,en,ja}) · hud.caption(textOrObj, {channel})
//        caption object: {en, ja, speaker, duration, kind, distant, channel}
//        channels (v3 item 8):
//          'ambient'  station PA, background voices, shop callouts: small, top-left edge, low contrast, fades
//                     on its own, never more than 2 at once
//          'speech'   someone addressing YOU (すみません, staff, Aya): bottom centre, prominent
//          'action'   what you just did / its result (E interactions, ordering, gates, your thoughts): bottom centre
//        no channel → inferred: kind announce/platform/train, speaker 'PA' or distant → ambient;
//        kind thought/machine/action → action; anything else (a speaker talking) → speech
//      hud.ic({balance,fare,ok,reason,label,note}) · hud.cup(on, label?, count?) · hud.fade(alpha, ms) → Promise
//      hud.chapter({ja,en,sub}) · hud.hint('keys'|'phone'|html, seconds) · hud.setVisible(bool)
// =============================================================================
import { params } from '../core/params.js?v=a764b33';
import { LEVEL_ORDER } from '../world/layout.js?v=a764b33';

export function ensureGameCss() {
  if (document.querySelector('link[data-game-css]') || document.querySelector('link[href$="css/game.css?v=a764b33"]')) return;
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'css/game.css?v=a764b33'; l.dataset.gameCss = '1';
  document.head.appendChild(l);
}
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const STATION_ZONES = new Set(['nankai', 'midosuji', 'sennichimae']);
const yen = (n) => '¥' + Math.round(n).toLocaleString('en-US');
const CHANNELS = new Set(['ambient', 'speech', 'action']);
const PA_KINDS = new Set(['announce', 'platform', 'train', 'pa', 'ambient']);
export function captionChannel(c) {
  if (c && CHANNELS.has(c.channel)) return c.channel;
  if (!c) return 'speech';
  if (PA_KINDS.has(c.kind) || c.speaker === 'PA' || c.distant) return 'ambient';
  if (c.kind === 'thought' || c.kind === 'machine' || c.kind === 'action') return 'action';
  return 'speech';
}

export class Hud {
  constructor(ctx) { this.ctx = ctx; this._captions = []; this._t = 0; }
  init() {
    ensureGameCss();
    const root = this.ctx.ui.hud || document.getElementById('hud');
    this.root = root;
    root.classList.add('g-hud');
    root.innerHTML = `
      <div class="h-dot"></div>
      <div class="h-prompt"><div class="h-prompt-sub"></div><div class="h-prompt-main"><kbd class="g-key">E</kbd><span class="h-prompt-text"></span><span class="h-prompt-ja"></span></div></div>
      <div class="h-toasts"></div>
      <div class="h-captions"></div>
      <div class="h-amb" aria-live="off"></div>
      <div class="h-ic"><div class="h-ic-card"><span class="h-ic-logo">ICOCA</span><span class="h-ic-chip"></span></div><div class="h-ic-info"><div class="h-ic-row h-ic-state"></div><div class="h-ic-note"></div><div class="h-ic-row"><span>残額 Balance</span><b class="h-ic-bal"></b></div></div></div>
      <div class="h-cup" title="Coffee in hand"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M8 11h14l-1.6 15.2a2 2 0 0 1-2 1.8h-6.8a2 2 0 0 1-2-1.8z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M7 8.5h16v2.5H7z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M10 6.5h10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M9.6 16.5h10.8" stroke="currentColor" stroke-width="1.2" opacity=".6"/><path class="h-steam" d="M13 4c-1-1.2 1-2 0-3.2M17 4c-1-1.2 1-2 0-3.2" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/></svg></div>
      <div class="h-run" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="14.5" cy="4.6" r="2.1" fill="currentColor"/><path d="M9 21l2.6-5.4 3 2.4.4 3M7.2 11.6l2.6-3.1 4 .4 2 3.3 2.7 1M11.6 15.6l1.7-6.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg><kbd class="g-key wide">Shift</kbd></div>
      <div class="h-hint"></div>
      <div class="h-notify"></div>
      <div class="h-chapter"><div class="h-chapter-ja"></div><div class="h-chapter-en"></div><div class="h-chapter-sub"></div></div>
      <div class="h-mission" role="timer" aria-label="Mission clock" hidden><span class="h-m-l"></span><b class="h-m-t"></b><small class="h-m-s"></small><i class="h-m-pop"></i></div>
      <div class="h-fade"></div>`;
    const q = (s) => root.querySelector(s);
    this.el = {
      dot: q('.h-dot'), prompt: q('.h-prompt'), promptSub: q('.h-prompt-sub'), promptText: q('.h-prompt-text'), promptJa: q('.h-prompt-ja'), promptKey: q('.h-prompt .g-key'),
      toasts: q('.h-toasts'), captions: q('.h-captions'), amb: q('.h-amb'), ic: q('.h-ic'), icState: q('.h-ic-state'), icNote: q('.h-ic-note'), icBal: q('.h-ic-bal'),
      mission: q('.h-mission'), mL: q('.h-m-l'), mT: q('.h-m-t'), mS: q('.h-m-s'), mP: q('.h-m-pop'), cup: q('.h-cup'), run: q('.h-run'), hint: q('.h-hint'), notify: q('.h-notify'), chapter: q('.h-chapter'), fade: q('.h-fade'),
    };
    // Other leads screenshot with ?test: keep the HUD out of their pictures.
    this.quiet = params.test && !params.has('play');
    if (this.quiet) root.style.display = 'none';
    const ev = this.ctx.events;
    // PA announcements. Station PAs are subtitled whether or not audio is on (audio/trains.js leaves captioning to
    // us for raw 'announce' events; the announcer's own 'caption' events cover the platform PAs it speaks).
    // Only what the player could plausibly hear: same level (or +-1 inside a station) and within ~60 m; a payload
    // without a position counts only while the player is in a station zone.
    const subsOn = () => !(this.ctx.settings && this.ctx.settings.subtitles === false);
    ev.on('announce', (a) => {
      if (!a || !subsOn() || !this.paAudible(a)) return;
      this.caption({ ja: a.ja, en: a.text || a.en, kind: 'announce', channel: a.channel || 'ambient', duration: a.duration || Math.max(4.5, ((a.text || '').length + (a.ja || '').length) * 0.06) });
    });
    ev.on('caption', (c) => {
      if (!c) return;
      const pa = c.speaker === 'PA' || c.kind === 'announce' || c.kind === 'platform' || c.kind === 'train';
      if ((pa || c.distant) && (!subsOn() || !this.paAudible(c))) return;
      const channel = captionChannel(c);
      this.caption(Object.assign({}, c, { en: c.en != null ? c.en : (c.ja ? '' : c.text), speaker: c.speaker === 'PA' ? '' : c.speaker, kind: pa ? 'announce' : (c.kind || 'say'), distant: !!c.distant, channel }));
    });
    ev.on('toast', (t) => t && this.toast(t));
    // shop staff call out as you pass: a quiet, distant subtitle (cooldown so a shopping street isn't a wall of text)
    ev.on('crowd:callout', (c) => {
      if (this.quiet || !c || !c.ja || !subsOn()) return;
      const p = this.ctx.player && this.ctx.player.body;
      if (!p || c.level !== p.level || Math.hypot(c.x - p.x, c.z - p.z) > 9) return;
      const now = performance.now();
      if (this._calloutT && now - this._calloutT < 26000) return;
      this._calloutT = now;
      this.caption({ ja: c.ja, en: c.en || '', kind: 'say', distant: true, channel: c.channel || 'ambient', speaker: c.speaker || '', duration: 3.2 });
    });
    ev.on('phone:message', (m) => {
      if (this.ctx.phone && this.ctx.phone.handlesMessages) return;
      this.notify(m);
    });
  }
  // is this PA / distant line something the player is near enough to hear?
  paAudible(a) {
    // the sound system knows what is actually spoken where the player stands (platforms loud, concourse faint, else silent)
    const au = this.ctx.audio;
    if (au && typeof au.paVolume === 'function') { try { const v = au.paVolume(a); if (typeof v === 'number' && isFinite(v)) return v > 0.06; } catch (e) { /* fall through */ } }
    const pl = this.ctx.player, b = pl && pl.body;
    if (!b) return true;
    const inStation = STATION_ZONES.has(pl.zone);
    const pos = a.position || (a.x != null && a.z != null ? a : null);
    if (!pos || pos.x == null || pos.z == null) return inStation;
    if (Math.hypot(pos.x - b.x, pos.z - b.z) > 60) return false;
    const lv = a.level || pos.level;
    if (!lv || lv === b.level) return true;
    const di = Math.abs(LEVEL_ORDER.indexOf(lv) - LEVEL_ORDER.indexOf(b.level));
    return inStation && di <= 1;
  }
  // the arrival moment (and the end card after it): nothing but Aya and the chef may speak or pop up. Free roam after the card is
  // ordinary play again (demo.over stays true for good, so it alone would keep the station silent on screen).
  arrival() { const g = this.ctx.game, d = g && g.demo; return !!(d && d.over && !(d.ended && d.card && !g._endCard)); }      // v22: the lunch beat / the end of leg 2 (not the whole of leg 2)
  setVisible(v) { if (!this.quiet) this.root.style.visibility = v ? '' : 'hidden'; }

  // ---- interaction prompt -----------------------------------------------------
  prompt(t) {
    const e = this.el;
    if (!t) { e.prompt.classList.remove('on'); e.dot.classList.remove('on'); this._promptId = null; return; }
    const key = t.passive ? '' : (t.key || 'E');
    const sig = `${t.id}|${t.prompt}|${t.promptJa}|${t.sub}|${key}|${t.disabled}`;
    if (sig !== this._promptId) {
      this._promptId = sig;
      e.promptText.textContent = t.prompt || '';
      e.promptJa.textContent = t.promptJa || '';
      e.promptSub.textContent = t.sub || '';
      e.promptSub.style.display = t.sub ? '' : 'none';
      e.promptKey.textContent = key;
      e.promptKey.style.display = key ? '' : 'none';
      e.prompt.classList.toggle('disabled', !!t.disabled);
      e.prompt.classList.toggle('passive', !!t.passive);
    }
    e.prompt.classList.add('on');
    e.dot.classList.toggle('on', !t.passive);
  }

  // ---- toasts -------------------------------------------------------------------
  toast({ kind = 'info', title = '', en = '', ja = '', duration = 4.8 } = {}) {
    if (this.quiet) return;
    const d = document.createElement('div');
    d.className = `h-toast k-${kind}`;
    d.innerHTML = `${title ? `<div class="h-toast-title">${esc(title)}</div>` : ''}<div class="h-toast-en">${esc(en)}</div>${ja ? `<div class="h-toast-ja">${esc(ja)}</div>` : ''}`;
    this.el.toasts.appendChild(d);
    while (this.el.toasts.children.length > 3) this.el.toasts.firstChild.remove();
    requestAnimationFrame(() => d.classList.add('on'));
    setTimeout(() => { d.classList.remove('on'); d.classList.add('off'); setTimeout(() => d.remove(), 900); }, duration * 1000);
  }

  // ---- subtitles ----------------------------------------------------------------
  caption(a, opts) {
    if (this.quiet || a == null) return;
    const c = typeof a === 'string' ? { en: a } : Object.assign({}, a);
    if (opts) Object.assign(c, typeof opts === 'string' ? { channel: opts } : opts);
    if (!c.en && !c.ja) return;
    const channel = captionChannel(c);
    if (channel === 'ambient') return this._ambient(c);
    return this._prominent(c, channel);
  }
  // speech / action: bottom centre, prominent (max 2, a repeat refreshes the one on screen)
  _prominent({ en = '', ja = '', speaker = '', duration, kind = 'say', distant = false }, channel) {
    if (this.arrival() && (kind === 'announce' || distant)) return;
    const dur = duration || Math.max(3.2, (en.length + ja.length * 1.6) * 0.055);
    const key = `${ja}|${en}`;
    for (const c of this.el.captions.children) {
      if (c._key === key && !c._gone) { this._life(c, dur); return c; }
    }
    const d = document.createElement('div');
    d._key = key;
    d.className = `h-cap ch-${channel} k-${kind}${distant ? ' distant' : ''}`;
    const who = speaker ? `<span class="h-cap-who">${esc(speaker)}</span>` : (kind === 'announce' ? '<span class="h-cap-who pa">案内</span>' : '');
    d.innerHTML = `${ja ? `<div class="h-cap-ja">${who}${esc(ja)}</div>` : ''}${en ? `<div class="h-cap-en">${ja ? '' : who}${esc(en)}</div>` : ''}`;
    this.el.captions.appendChild(d);
    while (this.el.captions.children.length > 2) this.el.captions.firstChild.remove();
    requestAnimationFrame(() => d.classList.add('on'));
    this._life(d, dur);
    return d;
  }
  // ambient: the station talking to everyone (and no one). Small, at the edge, low contrast, gone on its own.
  _ambient({ en = '', ja = '', speaker = '', duration, kind = '' }) {
    if (this.arrival()) return;
    const box = this.el.amb;
    const dur = Math.min(9, duration || Math.max(3.6, (en.length + ja.length * 1.6) * 0.05));
    const key = `${ja}|${en}`;
    for (const c of box.children) if (c._key === key && !c._gone) { this._life(c, dur); return c; }
    const d = document.createElement('div');
    d._key = key;
    const pa = PA_KINDS.has(kind) || !speaker || speaker === 'PA';
    d.className = `h-amb-i${pa ? ' pa' : ''}`;
    const tag = pa ? '<span class="h-amb-tag">案内</span>' : `<span class="h-amb-tag who">${esc(speaker)}</span>`;
    d.innerHTML = `${tag}<div class="h-amb-tx">${ja ? `<div class="h-amb-ja">${esc(ja)}</div>` : ''}${en ? `<div class="h-amb-en">${esc(en)}</div>` : ''}</div>`;
    box.appendChild(d);
    const live = [...box.children].filter(x => !x._gone);
    for (let i = 0; i < live.length - 2; i++) this._retire(live[i]);
    requestAnimationFrame(() => d.classList.add('on'));
    this._life(d, dur);
    return d;
  }
  _life(d, dur) { clearTimeout(d._t); d._t = setTimeout(() => this._retire(d), dur * 1000); }
  _retire(d) { if (d._gone) return; d._gone = true; clearTimeout(d._t); d.classList.remove('on'); setTimeout(() => d.remove(), 700); }
  clearCaptions() { this.el.captions.innerHTML = ''; this.el.amb.innerHTML = ''; }

  // ---- ICOCA chip -----------------------------------------------------------------
  // v6: driven by game.icCharge (gates, cafés, vignettes); note = a small line (the route of a fare, the shop's name)
  ic({ balance = 0, fare = 0, ok = true, reason = '', label = '', note = '' } = {}) {
    if (this.quiet) return;
    const e = this.el;
    if (e.icNote) { e.icNote.textContent = note || ''; e.icNote.style.display = note ? '' : 'none'; }
    e.ic.classList.toggle('ng', !ok);
    e.icState.innerHTML = ok
      ? (fare ? `<span>${esc(label || '運賃 Fare')}</span><b>−${yen(fare)}</b>` : `<span class="ok">ピッ</span><b>${esc(reason || '')}</b>`)
      : `<span class="ng">残高不足</span><b>${esc(reason || 'Please charge')}</b>`;
    e.icBal.textContent = yen(balance);
    e.ic.classList.remove('on'); void e.ic.offsetWidth; e.ic.classList.add('on');
    clearTimeout(this._icT);
    this._icT = setTimeout(() => e.ic.classList.remove('on'), ok ? (fare ? 3400 : 2600) : 4200);
  }
  // the cup icon that stays after ordering; label = tooltip ("☕ latte — Pine Tree Coffee"), n = how many so far
  cup(on, label, n) {
    const c = this.el.cup;
    c.classList.toggle('on', !!on);
    if (label) { c.title = label; c.setAttribute('aria-label', label); }
    c.dataset.n = n > 1 ? String(n) : '';
    if (on && label) { c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); }
  }

  // ---- controls hint (bottom centre, fades on its own) ---------------------------------
  // kinds: 'keys' (the four controls) | 'phone' (Q) | or a ready-made html string
  hint(kind, duration = 8) {
    if (this.quiet || this.arrival()) return;
    const k = (x, w) => `<kbd class="g-key${w ? ' wide' : ''}">${x}</kbd>`;
    const html = kind === 'keys'
      ? `<span>${k('W')}${k('A')}${k('S')}${k('D')} <i>walk</i></span><span>${k('Shift', 1)} <i>hurry</i></span><span>${k('Q')} <i>phone</i></span><span>${k('E')} <i>interact</i></span>`
      : kind === 'phone' ? `<span>${k('Q')} <i>take out your phone</i></span>` : String(kind);
    const e = this.el.hint;
    e.innerHTML = html;
    e.classList.remove('on'); void e.offsetWidth; e.classList.add('on');
    clearTimeout(this._hintT);
    this._hintT = setTimeout(() => e.classList.remove('on'), duration * 1000);
  }

  // ---- phone notification banner (fallback) ---------------------------------------
  notify({ from = 'Aya', text = '', time = '' } = {}) {
    if (this.quiet) return;
    const d = document.createElement('div');
    d.className = 'h-note';
    d.innerHTML = `<div class="h-note-head"><span class="h-note-app">💬</span><b>${esc(from)}</b><span class="h-note-time">${esc(time || 'now')}</span></div><div class="h-note-text">${esc(text).replace(/\n/g, '<br>')}</div>`;
    this.el.notify.appendChild(d);
    while (this.el.notify.children.length > 2) this.el.notify.firstChild.remove();
    requestAnimationFrame(() => d.classList.add('on'));
    const dur = Math.min(11, 4.5 + text.length * 0.045);
    setTimeout(() => { d.classList.remove('on'); setTimeout(() => d.remove(), 700); }, dur * 1000);
  }

  // ---- chapter / location card -------------------------------------------------------
  chapter({ ja = '', en = '', sub = '', duration = 5.5 } = {}) {
    if (this.quiet || this.arrival()) return;
    const e = this.el;
    e.chapter.querySelector('.h-chapter-ja').textContent = ja;
    e.chapter.querySelector('.h-chapter-en').textContent = en;
    e.chapter.querySelector('.h-chapter-sub').textContent = sub;
    e.chapter.classList.remove('on'); void e.chapter.offsetWidth; e.chapter.classList.add('on');
    clearTimeout(this._chT);
    this._chT = setTimeout(() => e.chapter.classList.remove('on'), duration * 1000);
  }

  // ---- full-screen fade (0 = clear, 1 = black) ----------------------------------------
  fade(alpha, ms = 900) {
    const f = this.el.fade;
    f.style.transitionDuration = ms + 'ms';
    clearTimeout(this._fadeT);
    if (alpha > 0.01) { f.classList.add('block'); void f.offsetWidth; }
    else this._fadeT = setTimeout(() => f.classList.remove('block'), ms);
    f.style.opacity = String(alpha);
    return new Promise(r => setTimeout(r, ms + 30));
  }
  // veil: dim + soften the live world instead of cutting to black (a coffee brews, the line shuffles forward)
  veil(on) { this.el.fade.classList.toggle('veil', !!on); }
  // ride: black with tunnel lights streaking past the window band
  ride(on) { this.el.fade.classList.toggle('ride', !!on); }
  fadeText(html) { this.el.fade.innerHTML = html ? `<div class="h-fade-text">${html}</div>` : ''; }

  // the run badge (bottom left, keyboard only; css/deskrun.css): dim, gold while the sticky run is on or Shift is held. An indicator, not a button.
  _runBadge() {
    const g = this.ctx.game, inp = this.ctx.input;
    const show = !!(g && inp && g.started && !g.titleUp && !g.paused && !g.busy && !g.intro && !g.ended && !g._endCard && !inp.touch && inp.device !== 'gamepad');
    const cls = 'h-run' + (show ? ' on' : '') + (show && (inp.runLatch || inp.shiftHeld) ? ' gold' : '');
    if (cls !== this._runCls) { this._runCls = cls; this.el.run.className = cls; }
  }

  // v22: the mission chip (top centre): LUNCH = the seats clock, TRAIN = the train clock (mission.js; game.mission). Hidden during the lunch
  // beat, cut-scenes, the pause menu, the end card and free roam. No live score. Amber under 2 min, red under 30 s, a soft pulse at a deadline.
  update() {
    const el = this.el && this.el.mission; if (!el) return;
    this._runBadge();
    const g = this.ctx.game, m = g && g.mission, d = g && g.demo;
    const show = !!(m && (m.leg === 1 || m.leg === 2) && d && d.began && !d.over && !g.paused && !g.busy && !g.intro && !g._endCard && !g.ended && !g.titleUp && !(g.story && g.story.classic));
    if (!show) { if (!el.hidden) el.hidden = true; return; }
    const T = m.leg === 1 ? m.seats : m.train, left = T.left, gone = left <= 0;
    const fmt = (s) => { s = Math.max(0, Math.floor(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
    // v26: a clock held at its end by the story (1e-6: the last train is still boarding) reads 0:00, not the 0:01 it would round up to
    const label = m.leg === 1 ? 'LUNCH' : 'TRAIN', big = gone ? (m.leg === 1 ? 'seats gone' : 'train gone') : fmt(left < 1e-3 ? 0 : Math.ceil(left)), sub = Math.round(m.liveScore).toLocaleString('en-US');      // the live score: 10,000 - tenths + banked bonuses (story._missionTick)
    // the bonus pops: seats made (banked at the lunch, shown when the chip comes back), coffee bought
    const pop = (txt) => { const P = this.el.mP; P.textContent = txt; P.classList.remove('on'); void P.offsetWidth; P.classList.add('on'); };
    this._mSeen = this._mSeen || { s: false, c: false };
    if (m.seats.made && !this._mSeen.s) { this._mSeen.s = true; pop('+1,000 seats'); } else if (m.coffee && !this._mSeen.c) { this._mSeen.c = true; pop('+1,500 coffee'); }
    const cls = 'h-mission' + (gone ? ' gone' : left <= 30 ? ' red' : left <= 120 ? ' amber' : '') + (m.leg === 2 ? ' train' : '');
    const key = m.leg + (gone ? 'g' : '');
    if (el.hidden) el.hidden = false;
    if (this._mK !== key) { const pulse = this._mK && this._mK[0] === String(m.leg) && gone; this._mK = key; if (pulse) { el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse'); } }
    const c2 = cls + (el.classList.contains('pulse') ? ' pulse' : '');
    if (el.className !== c2) el.className = c2;
    if (this._mL !== label) { this._mL = label; this.el.mL.textContent = label; }
    if (this._mT !== big) { this._mT = big; this.el.mT.textContent = big; }
    if (this._mS !== sub) { this._mS = sub; this.el.mS.textContent = sub; }
  }
}
