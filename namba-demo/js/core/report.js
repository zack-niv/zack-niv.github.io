// =============================================================================
// v38: the last runs' records, kept on this phone so the owner can read them. Nothing here is ever sent anywhere.
//
// core/resilience.js consumes the "running" marker of a dead run at the next boot; with ?notrack its flight recorder was then lost.
// readRecovery() now hands the marker to keepRun() first. The newest MAX records stay in localStorage under their own key, which no
// clean exit and no later run clears. No place in the story and no text from the player is kept, only how the game was doing.
//   ?report        this card alone, the game does not start (readable even when every start dies); an unread marker is shown, not consumed
//   ?notrack       the recovery line (resilience.js toast) carries a "Report" button that opens the same card
// =============================================================================
const LAST = 'namba_lastrun', RUN = 'namba_run', MAX = 3;
const read = (store, key) => { try { return JSON.parse(window[store].getItem(key) || 'null'); } catch (e) { return null; } };      // private mode: the store itself throws
const strip = ({ cp, ...r }) => (cp ? { ...r, pl: `${cp.lv} ${Math.round(cp.x)},${Math.round(cp.z)}` } : r);
const kept = () => { const L = read('localStorage', LAST); return Array.isArray(L) ? L : []; };

export function keepRun(m) {
  if (!m) return;
  try { localStorage.setItem(LAST, JSON.stringify([strip(m), ...kept().filter((r) => r.at !== m.at)].slice(0, MAX))); } catch (e) { /* nowhere to keep it */ }
}
// unread: also a marker no start has read yet (?report); in the game that marker is the run being played now
export function runs(unread) {
  const m = !unread ? null : read('sessionStorage', RUN) || read('localStorage', RUN), L = kept();
  return m && !L.some((r) => r.at === m.at) ? [strip(m), ...L] : L;
}

const HOW = { ctxlost: 'graphics lost on screen', ctxlost_bg: 'graphics lost in the background', syserr: 'game error' };
const NAMES = { stage: 'last stage', ss: 'seconds since that stage', t: 'play seconds', pl: 'place', up: 'page seconds', safe: 'lighter mode', q: 'quality', mem: 'memory MB', ri: 'renderer', fr: 'last 5 s', lg: 'longest frames', dom: 'page elements', ph: 'phone', dd: 'draw distance', ds: 'distance scale', au: 'audio', sa: 'home screen', err: 'errors', cr: 'path' };
export function reportText(unread) {
  return runs(unread).map((r, i) => {
    const o = [`Run ${i + 1}: ${HOW[r.reason] || r.reason || (r.hidden ? 'closed in the background' : 'closed while on screen')}`, `when: ${new Date(r.at).toISOString()}`];
    for (const k in NAMES) if (r[k] != null) o.push(`${NAMES[k]}: ${typeof r[k] === 'object' ? JSON.stringify(r[k]) : r[k]}`);
    return o.join('\n');
  }).join('\n\n');
}

// the card. page = ?report (opaque, leads to the game); else over the game, and closes
export function showReport(page) {
  if (document.getElementById('runreport')) return;
  const text = reportText(page), d = document.createElement('div'), F = 'Inter,system-ui,sans-serif';
  const btn = (t, main) => `<button type="button" style="min-width:120px;min-height:44px;padding:8px 20px;border:0;border-radius:12px;background:${main ? '#eef1f5' : 'rgba(255,255,255,.14)'};color:${main ? '#0a0c10' : '#eef1f5'};font:600 15px ${F};cursor:pointer;touch-action:manipulation">${t}</button>`;
  d.id = 'runreport'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Last run');
  d.style.cssText = `position:fixed;inset:0;z-index:9500;display:flex;flex-direction:column;gap:10px;box-sizing:border-box;padding:max(14px,env(safe-area-inset-top)) max(18px,env(safe-area-inset-right)) max(14px,env(safe-area-inset-bottom)) max(18px,env(safe-area-inset-left));background:${page ? '#080a0e' : 'rgba(8,10,14,.96)'};color:#eef1f5;font:500 14px/1.4 ${F}`;
  d.innerHTML = `<div><b>Last run</b> · Kept on this phone. This card sends nothing.</div><pre style="flex:1;min-height:0;margin:0;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.45 ui-monospace,monospace;-webkit-user-select:text;user-select:text;touch-action:pan-y"></pre><div style="display:flex;gap:10px">${text ? btn('Copy', true) : ''}${btn(page ? 'Open the game' : 'Close', !text)}</div>`;
  const pre = d.querySelector('pre'), B = d.querySelectorAll('button');
  pre.textContent = text || 'No record on this phone.';
  for (const n of ['pointerdown', 'touchstart', 'touchmove', 'click', 'keydown']) d.addEventListener(n, (e) => e.stopPropagation());      // not a touch for the game
  if (text) B[0].addEventListener('click', async () => {
    let ok = false; try { await navigator.clipboard.writeText(text); ok = true; } catch (e) { /* the old way */ }
    try { const s = getSelection(); s.selectAllChildren(pre); if (!ok) ok = document.execCommand('copy'); if (ok) s.removeAllRanges(); } catch (e) { /* the text can still be selected by hand */ }
    B[0].textContent = ok ? 'Copied' : 'Select the text';
  });
  B[B.length - 1].addEventListener('click', () => { if (!page) { d.remove(); return; } const u = new URL(location.href); u.searchParams.delete('report'); location.replace(u.toString()); });
  document.body.appendChild(d);
}
