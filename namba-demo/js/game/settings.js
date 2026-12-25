// Player settings: persisted in localStorage (guarded), applied to systems.
import { params } from '../core/params.js?v=a764b33';
import { buildDeskControls } from '../ui/deskcoach.js?v=a764b33';

const KEY = 'namba.settings';
const DEFAULTS = { quality: 'high', sensitivity: 1, headBob: 1, volume: 0.8, subtitles: true, duo: 'auto' };
// v26: the foldable phone (js/ui/phone/duo.js). 'auto' = phones only. The words are working copy, kept here.
export const DUO_MODES = ['auto', 'on', 'off'];
const DUO_COPY = { label: 'Duo (foldable phone)', ja: '折りたたみスマホ', auto: 'Auto', on: 'On', off: 'Off', key: 'Fold / unfold Duo (phone up)',
  note: 'The phone in the game, not yours.' };      // the note: touch devices only
export const QUALITIES = ['low', 'medium', 'high', 'ultra'];

export function loadSettings() {
  let s = { ...DEFAULTS };
  try { const raw = localStorage.getItem(KEY); if (raw) Object.assign(s, JSON.parse(raw)); } catch (e) { /* private mode */ }
  if (params.quality && QUALITIES.includes(params.quality)) s.quality = params.quality;
  if (!QUALITIES.includes(s.quality)) s.quality = DEFAULTS.quality;
  s.sensitivity = clamp(+s.sensitivity || 1, 0.2, 3);
  s.headBob = clamp(+s.headBob, 0, 1);
  s.volume = clamp(+s.volume, 0, 1);
  s.subtitles = s.subtitles !== false;
  if (!DUO_MODES.includes(s.duo)) s.duo = 'auto';
  return s;
}
function clamp(v, a, b) { return Math.max(a, Math.min(b, isNaN(v) ? a : v)); }

export function saveSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* ignore */ }
}

// Apply to running systems (all guarded: other areas may not expose these).
export function applySettings(ctx, s, key) {
  ctx.settings = s;
  if (ctx.input) ctx.input.sensitivity = 0.0022 * s.sensitivity;
  if (ctx.player) { ctx.player.headBob = s.headBob; if ('bobScale' in ctx.player) ctx.player.bobScale = s.headBob; }
  const a = ctx.audio;
  if (a) {
    try {
      if (a.setVolume) a.setVolume(s.volume);
      else if (a.setMasterVolume) a.setMasterVolume(s.volume);
      else if (a.master && a.master.gain) a.master.gain.value = s.volume;
    } catch (e) { /* ignore */ }
  }
  if (key) ctx.events.emit('settings:change', { key, value: s[key], settings: s });
}

// Reload with a new ?quality= (keeps other params except skip/test when
// coming from the title so the title shows again).
export function reloadWithQuality(q) {
  const u = new URL(location.href);
  u.searchParams.set('quality', q);
  location.href = u.toString();
}

// Shared settings form (title + pause menu). Returns an element.
// v24: the same test the rest of the UI uses (bootTouch in js/ui/touch.js puts html.is-touch on coarse-pointer devices)
const touchUI = () => document.documentElement.classList.contains('is-touch');

// Touch: the whole 44 px row of a slider answers a thumb. (iPhone Safari's own range input only answers a touch that starts on
// the knob.) Sideways moves the knob; up or down is left to the browser, which scrolls the page (touch-action: pan-y) and
// cancels our pointer. Without pointer events the plain input stays in charge.
function touchSlider(i) {
  if (!window.PointerEvent) return i;
  const w = document.createElement('div'); w.className = 'g-drag'; w.appendChild(i);
  const KNOB = 28, min = +i.min, max = +i.max, step = +i.step;
  let d = null;                                             // the finger: { id, x, y, on: dragging, off: from the knob's centre }
  const set = (x) => {
    const r = i.getBoundingClientRect(), k = clamp((x - r.left - KNOB / 2) / Math.max(1, r.width - KNOB), 0, 1);
    const v = String(+(min + Math.round(k * (max - min) / step) * step).toFixed(4));
    if (v !== i.value) { i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); }
  };
  w.addEventListener('pointerdown', (e) => {
    if (d || e.button > 0) return;
    const r = i.getBoundingClientRect(), knob = r.left + KNOB / 2 + (r.width - KNOB) * (+i.value - min) / (max - min);
    d = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false, off: Math.abs(e.clientX - knob) < 24 ? e.clientX - knob : 0 };
    try { w.setPointerCapture(e.pointerId); } catch (err) { /* the finger is captured by default */ }
  });
  w.addEventListener('pointermove', (e) => {
    if (!d || e.pointerId !== d.id) return;
    const dx = Math.abs(e.clientX - d.x), dy = Math.abs(e.clientY - d.y);
    if (!d.on && dx > 5 && dx > dy) d.on = true;
    if (d.on) set(e.clientX - d.off);
  });
  w.addEventListener('pointerup', (e) => {
    if (!d || e.pointerId !== d.id) return;
    if (!d.on && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) set(e.clientX - d.off);      // a tap on the track
    d = null;
  });
  w.addEventListener('pointercancel', () => { d = null; });
  w.addEventListener('touchmove', (e) => { if (d && d.on && e.cancelable) e.preventDefault(); }, { passive: false });      // a drag that drifts never turns into a scroll
  w.addEventListener('click', (e) => e.stopPropagation());
  return w;
}

export function buildSettingsPanel(ctx, onChange) {
  const s = ctx.settings;
  const el = document.createElement('div');
  el.className = 'g-settings';
  const row = (label, ja, control) => {
    const r = document.createElement('div'); r.className = 'g-set-row';
    r.innerHTML = `<div class="g-set-label"><span>${label}</span><small>${ja}</small></div>`;
    if (control.classList.contains('g-slider')) r.classList.add('g-set-slide');
    r.appendChild(control); return r;
  };
  // quality: segmented. v14: the lit button is the tier actually running (it used to be the saved default, "High",
  // on a phone running Low). v21: a phone only ever runs Low (Medium killed iOS, main.js), so there is nothing to choose and the row is not shown
  const eng = ctx.engine || {}, running = eng.qualityName || s.quality;
  const seg = document.createElement('div'); seg.className = 'g-seg';
  for (const q of QUALITIES) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = q[0].toUpperCase() + q.slice(1);
    if (q === running) b.classList.add('on');
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (q === running) return;
      s.quality = q; saveSettings(s); reloadWithQuality(q);
    });
    seg.appendChild(b);
  }
  if (!eng.mobile) el.appendChild(row('Graphics quality', '画質 · reloads', seg));
  const slider = (key, min, max, step, fmt) => {
    const w = document.createElement('div'); w.className = 'g-slider';
    const i = document.createElement('input'); i.type = 'range'; i.min = min; i.max = max; i.step = step; i.value = s[key];
    const v = document.createElement('output'); v.textContent = fmt(s[key]);
    const fill = () => i.style.setProperty('--r', ((s[key] - min) / (max - min)).toFixed(3));      // the lit part of the touch track (css/touchmenu.css)
    if (touchUI()) i.addEventListener('input', () => fill());
    i.addEventListener('input', () => { s[key] = +i.value; v.textContent = fmt(s[key]); saveSettings(s); applySettings(ctx, s, key); onChange && onChange(key); });
    i.addEventListener('click', e => e.stopPropagation());
    if (touchUI()) { fill(); w.append(touchSlider(i), v); } else w.append(i, v);
    return w;
  };
  // v24: on a phone it is the right thumb that looks (same slider, same stored key)
  el.appendChild(touchUI() ? row('Look sensitivity', '視点感度', slider('sensitivity', 0.2, 3, 0.05, v => v.toFixed(2) + '×')) : row('Mouse sensitivity', 'マウス感度', slider('sensitivity', 0.2, 3, 0.05, v => v.toFixed(2) + '×')));
  el.appendChild(row('Head bob', '視点の揺れ', slider('headBob', 0, 1, 0.05, v => Math.round(v * 100) + '%')));
  el.appendChild(row('Master volume', '音量', slider('volume', 0, 1, 0.01, v => Math.round(v * 100) + '%')));
  const tog = document.createElement('button'); tog.type = 'button'; tog.className = 'g-toggle' + (s.subtitles ? ' on' : '');
  tog.innerHTML = '<i></i>';
  tog.setAttribute('aria-label', 'Subtitles');
  tog.addEventListener('click', (e) => { e.stopPropagation(); s.subtitles = !s.subtitles; tog.classList.toggle('on', s.subtitles); saveSettings(s); applySettings(ctx, s, 'subtitles'); onChange && onChange('subtitles'); });
  el.appendChild(row('Announcement subtitles', '字幕', tog));
  // v26: Duo, applied live (js/ui/phone.js listens for settings:change)
  const dseg = document.createElement('div'); dseg.className = 'g-seg g-seg-duo';
  for (const m of DUO_MODES) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = DUO_COPY[m]; b.classList.toggle('on', m === s.duo);
    b.addEventListener('click', (e) => { e.stopPropagation(); if (s.duo === m) return; s.duo = m; dseg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); saveSettings(s); applySettings(ctx, s, 'duo'); onChange && onChange('duo'); });
    dseg.appendChild(b);
  }
  const drow = row(DUO_COPY.label, DUO_COPY.ja, dseg);
  if (touchUI()) { const n = document.createElement('em'); n.textContent = DUO_COPY.note; drow.querySelector('.g-set-label').appendChild(n); }
  el.appendChild(drow);
  return el;
}

// v24: the touch card: a glyph where the keys were (drawn as small SVGs, styled in css/touch.css under .g-tg)
const G = {
  stick: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2.5 2.5"/><circle cx="12" cy="10" r="3.6" fill="currentColor" opacity=".7"/></svg>',
  look: '<svg viewBox="0 0 24 24"><path d="M4 12h16M7.5 8.5 4 12l3.5 3.5M16.5 8.5 20 12l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  run: '<svg viewBox="0 0 24 24"><circle cx="14.5" cy="4.6" r="2.1" fill="currentColor"/><path d="M9 21l2.6-5.4 3 2.4.4 3M7.2 11.6l2.6-3.1 4 .4 2 3.3 2.7 1M11.6 15.6l1.7-6.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  phone: '<svg viewBox="0 0 24 24"><rect x="7" y="2.5" width="10" height="19" rx="2.6" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M10.5 5.2h3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
  use: '<svg viewBox="0 0 24 24"><path d="M8.5 12.5V5.8a1.5 1.5 0 0 1 3 0v5.4M11.5 11V4.6a1.5 1.5 0 0 1 3 0V11M14.5 11V6a1.5 1.5 0 0 1 3 0v7.4c0 4-2.6 7.1-6.3 7.1-2.4 0-3.8-1-5.1-2.9l-2.3-3.4a1.5 1.5 0 0 1 2.4-1.8l1.3 1.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  duo: '<svg viewBox="0 0 24 24"><path d="M12 5.5v14M12 5.5 4.5 3.6v13.6L12 19.5l7.5-2.3V3.6z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',      // = the button itself (js/ui/phone/duo.js)
};
export const TOUCH_CONTROLS = [
  ['stick', 'Left thumb: walk. Push further to hurry', '左手で歩く'],
  ['look', 'Right thumb: drag to look', '右手で見回す'],
  ['run', 'Run button: hurry. Switches itself off when you stand still', '走る'],
  ['phone', 'Phone button: raise or lower your phone', 'スマホを出す・しまう'],
  ['use', 'Gold card: tap to use what is in front of you', '金のカードで調べる'],
  ['duo', 'Fold button on the raised phone: fold or unfold Duo', '折りたたむ・開く'],      // only while Duo is on (css/touchmenu.css)
];
export function buildControlsCard() {
  const el = document.createElement('div'); el.className = 'g-controls';
  if (touchUI()) {
    el.classList.add('g-controls-touch');
    el.innerHTML = TOUCH_CONTROLS.map(([g, en, ja]) => `<div class="g-ctl g-ctl-${g}"><span class="g-keys"><span class="g-tg g-tg-${g}">${G[g]}</span></span><span class="g-ctl-en">${en}</span><span class="g-ctl-ja">${ja}</span></div>`).join('');
    return el;
  }
  // desktop: the same tiles as the H sheet (js/ui/deskcoach.js); v26: the fold key only while Duo is on
  return buildDeskControls(document.documentElement.classList.contains('duo-on') ? [['F', DUO_COPY.key]] : []);
}
