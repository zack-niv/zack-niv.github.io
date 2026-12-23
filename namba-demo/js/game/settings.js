// Player settings: persisted in localStorage (guarded), applied to systems.
import { params } from '../core/params.js?v=a764b33';

const KEY = 'namba.settings';
const DEFAULTS = { quality: 'high', sensitivity: 1, headBob: 1, volume: 0.8, subtitles: true, duo: 'auto' };
// v26: the foldable phone (js/ui/phone/duo.js). 'auto' = phones only. The words are working copy, kept here.
export const DUO_MODES = ['auto', 'on', 'off'];
const DUO_COPY = { label: 'Duo (foldable phone)', ja: '折りたたみスマホ', auto: 'Auto', on: 'On', off: 'Off', key: 'Fold / unfold Duo (phone up)', keyJa: 'Duoを開く・たたむ' };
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

export function buildSettingsPanel(ctx, onChange) {
  const s = ctx.settings;
  const el = document.createElement('div');
  el.className = 'g-settings';
  const row = (label, ja, control) => {
    const r = document.createElement('div'); r.className = 'g-set-row';
    r.innerHTML = `<div class="g-set-label"><span>${label}</span><small>${ja}</small></div>`;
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
    i.addEventListener('input', () => { s[key] = +i.value; v.textContent = fmt(s[key]); saveSettings(s); applySettings(ctx, s, key); onChange && onChange(key); });
    i.addEventListener('click', e => e.stopPropagation());
    w.append(i, v); return w;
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
  el.appendChild(row(DUO_COPY.label, DUO_COPY.ja, dseg));
  return el;
}

export const CONTROLS = [
  [['W', 'A', 'S', 'D'], 'Walk', '歩く'],
  [['Shift'], 'Hurry', '急ぐ'],
  [['Q'], 'Phone up / down', 'スマホを出す・しまう'],
  [['Right-click'], 'Hold for a quick phone look', '長押しでちらっと確認'],
  [['Tab'], 'Switch apps (phone up)', 'アプリ切り替え'],
  [['1', '2', '3'], 'Reply to Aya (phone up)', '返信'],
  [['V'], 'Lodestone 3D view (phone up)', '3D表示'],
  [['E'], 'Interact', '調べる'],
  [['Esc'], 'Pause', '一時停止'],
];
// v24: the touch card: a glyph where the keys were (drawn as small SVGs, styled in css/touch.css under .g-tg)
const G = {
  stick: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2.5 2.5"/><circle cx="12" cy="10" r="3.6" fill="currentColor" opacity=".7"/></svg>',
  look: '<svg viewBox="0 0 24 24"><path d="M4 12h16M7.5 8.5 4 12l3.5 3.5M16.5 8.5 20 12l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  run: '<svg viewBox="0 0 24 24"><circle cx="14.5" cy="4.6" r="2.1" fill="currentColor"/><path d="M9 21l2.6-5.4 3 2.4.4 3M7.2 11.6l2.6-3.1 4 .4 2 3.3 2.7 1M11.6 15.6l1.7-6.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  phone: '<svg viewBox="0 0 24 24"><rect x="7" y="2.5" width="10" height="19" rx="2.6" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M10.5 5.2h3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
  use: '<svg viewBox="0 0 24 24"><path d="M8.5 12.5V5.8a1.5 1.5 0 0 1 3 0v5.4M11.5 11V4.6a1.5 1.5 0 0 1 3 0V11M14.5 11V6a1.5 1.5 0 0 1 3 0v7.4c0 4-2.6 7.1-6.3 7.1-2.4 0-3.8-1-5.1-2.9l-2.3-3.4a1.5 1.5 0 0 1 2.4-1.8l1.3 1.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M8.5 6v12M15.5 6v12" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',
};
export const TOUCH_CONTROLS = [
  ['stick', 'Left thumb: walk', '左手で歩く'],
  ['look', 'Right thumb: drag to look', '右手で見回す'],
  ['run', 'Run button: hurry (tap again to stop)', '走る'],
  ['phone', 'Phone button: raise or lower your phone', 'スマホを出す・しまう'],
  ['use', 'Gold card: tap to use what is in front of you', '金のカードで調べる'],
  ['pause', 'Pause button', '一時停止'],
];
export function buildControlsCard() {
  const el = document.createElement('div'); el.className = 'g-controls';
  if (touchUI()) {
    el.classList.add('g-controls-touch');
    el.innerHTML = TOUCH_CONTROLS.map(([g, en, ja]) => `<div class="g-ctl"><span class="g-keys"><span class="g-tg g-tg-${g}">${G[g]}</span></span><span class="g-ctl-en">${en}</span><span class="g-ctl-ja">${ja}</span></div>`).join('');
    return el;
  }
  const list = document.documentElement.classList.contains('duo-on') ? [...CONTROLS.slice(0, 6), [['F'], DUO_COPY.key, DUO_COPY.keyJa], ...CONTROLS.slice(6)] : CONTROLS;      // v26: only while Duo is on
  el.innerHTML = list.map(([keys, en, ja]) =>
    `<div class="g-ctl"><span class="g-keys">${keys.map(k => `<kbd class="g-key${k.length > 1 ? ' wide' : ''}">${k}</kbd>`).join('')}</span><span class="g-ctl-en">${en}</span><span class="g-ctl-ja">${ja}</span></div>`).join('');
  return el;
}
