// =============================================================================
// Slide up to fold iPhone Safari's bars.
//   mountBarSlide(host, { onRelease })  → the element, appended to host
// Safari folds its bars only when a finger really scrolls the document, so this looks like a button but never scrolls
// by script: the finger that drags the knob is also scrolling the page under it (touch-action: pan-y, passive
// listeners, the spacer from iosSwipe in touch.js). css/barslide.css shows it only while the bars are
// showing: html.ios-cue (loading, title), html.bars-pause (pause menu) or html.bars-play (the small one in play). A tap plays the move instead.
//   onRelease({ folded, event })   called inside the touchend, so the caller can try to start sound there. `folded` is
//   what is known at that moment; onSettled({ folded }) follows once the height has stopped moving.
// =============================================================================
import { iosSwipe } from './touch.js?v=1cbbb27';

const SETTLE = 450;
export const barsShowing = () => innerHeight < Math.min(screen.width, screen.height) - 40;

export function mountBarSlide(host, { onRelease, onSettled } = {}) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'bar-slide';
  b.setAttribute('aria-label', 'Slide up for full screen');
  b.innerHTML = `<span class="bs-track" aria-hidden="true"><i class="bs-fill"></i>
    <svg class="bs-chev" viewBox="0 0 22 40" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11l7-7 7 7"/><path d="M4 23l7-7 7 7"/><path d="M4 35l7-7 7 7"/></svg>
    <i class="bs-knob"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M6 11l6-6 6 6"/></svg></i></span>
    <span class="bs-t">Slide up<small>full screen</small></span>`;
  let id = null, y0 = 0, far = 0, t = 0, travel = 86;
  const size = () => { const tr = b.querySelector('.bs-track').clientHeight, k = b.querySelector('.bs-knob').offsetHeight; if (tr && k) travel = tr - k - 8; b.style.setProperty('--tr', `${-travel}px`); };
  const y = (v) => b.style.setProperty('--y', `${v.toFixed(1)}px`);
  const mine = (e) => Array.from(e.changedTouches).find(k => k.identifier === id);
  b.addEventListener('touchstart', (e) => {
    e.stopPropagation();
    if (id !== null) return;
    const k = e.changedTouches[0];
    id = k.identifier; y0 = k.screenY; far = 0;       // screenY: clientY jumps when the top bar folds away
    size(); clearTimeout(t); iosSwipe.setHold(true);
    b.classList.remove('nudge'); b.classList.add('drag');
  }, { passive: true });
  b.addEventListener('touchmove', (e) => {
    const k = mine(e); if (!k) return;
    const d = y0 - k.screenY; far = Math.max(far, d);
    y(Math.max(0, Math.min(travel, d)));
  }, { passive: true });
  const end = (e) => {
    if (!mine(e)) return;
    id = null; b.classList.remove('drag');
    const slid = far > 12;
    if (slid && onRelease) onRelease({ folded: !barsShowing(), event: e.type });
    t = setTimeout(() => {
      const folded = !barsShowing();
      if (!folded) { y(0); iosSwipe.rearm(); }
      iosSwipe.setHold(false);
      if (!slid) nudge();
      else if (onSettled) onSettled({ folded });
      if (folded) y(0);
    }, slid ? SETTLE : 0);
  };
  b.addEventListener('touchend', end, { passive: true });
  b.addEventListener('touchcancel', end, { passive: true });
  const nudge = () => { b.classList.remove('nudge'); void b.offsetWidth; b.classList.add('nudge'); };
  b.addEventListener('animationend', (e) => { if (e.animationName === 'bs-nudge') b.classList.remove('nudge'); });
  b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); });     // the title begins on any click
  host.appendChild(b);
  return b;
}
