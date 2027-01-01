// =============================================================================
// v22: the public scoreboard client ("Top scores"). Talks to a tiny separate score service; the base URL is SCORES.url (script.js).
//   fetchScores()  -> Promise<{ ok:true, top, total } | { ok:false, error }>
//   postScore(run) -> Promise<{ ok:true, rank, total, top } | { ok:false, error }>   run = { name, score, t1, t2, coffee, hints, m, id }
// Both promises NEVER reject: any failure (no url, network, CORS, 5 s timeout, bad status, bad JSON, wrong shape) resolves to
// { ok:false, error }. No retries, no credentials, no cookies. The card shows a friendly line on any failure, so the game never depends on this.
// =============================================================================
import { SCORES, PUBLIC_URL } from './script.js?v=1cbbb27';

// the deploy stamp, read from this module's own URL (?v=...)
const STAMP = (() => { try { return new URL(import.meta.url).searchParams.get('v') || ''; } catch (e) { return ''; } })();
const TIMEOUT_MS = 5000;

export const hasScores = () => !!(SCORES && typeof SCORES.url === 'string' && SCORES.url.trim());
const base = () => SCORES.url.trim().replace(/\/+$/, '');

// (the server derives seats and score from t1, t2 and coffee: its number is the one stored, and `you` is that row)
// keep only well-formed rows, with a safe short name (the card escapes it again when it draws it)
const clean = (list) => (Array.isArray(list) ? list : []).filter(r => r && isFinite(r.score) && r.score >= 0).slice(0, 10)
  .map(r => ({ name: String(r.name == null ? '' : r.name).replace(/[^A-Za-z0-9]/g, '').slice(0, 5).toUpperCase() || '???', score: Math.round(+r.score), seats: !!r.seats, coffee: !!r.coffee, at: r.at }));

async function call(path, init) {
  if (!hasScores()) return { ok: false, error: 'no_url' };
  const ac = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = setTimeout(() => { try { ac && ac.abort(); } catch (e) { /* ignore */ } }, TIMEOUT_MS);
  // belt and braces: if abort is unsupported or the fetch ignores it, still resolve after the timeout
  const guard = new Promise(res => setTimeout(() => res({ ok: false, error: 'timeout' }), TIMEOUT_MS + 300));
  const run = (async () => {
    try {
      const r = await fetch(base() + path, { ...init, mode: 'cors', credentials: 'omit', cache: 'no-store', signal: ac ? ac.signal : undefined });
      if (!r.ok) { let reason = ''; try { const e = await r.json(); reason = String(e && e.error || '').slice(0, 40); } catch (x) { /* not JSON: no reason */ } return { ok: false, error: 'http_' + r.status, reason }; }      // v25: keep the service's reason (bad-name, name-taken, bad-time ...)
      const j = await r.json();
      return j && typeof j === 'object' ? j : { ok: false, error: 'bad_response' };
    } catch (e) { return { ok: false, error: e && e.name === 'AbortError' ? 'timeout' : 'network' }; }
  })();
  try { return await Promise.race([run, guard]); } catch (e) { return { ok: false, error: 'network' }; } finally { clearTimeout(timer); }
}

// A preview build cannot reach the score service (it answers the live site only), so the card would hide the board and the name field
// with it. On a preview address (any *.vercel.app but the public one), or with ?practiceboard, a practice board stands in: sample rows, nothing sent, nothing saved.
const PRACTICE = (() => { try { const h = location.hostname; return (/\.vercel\.app$/.test(h) && h !== new URL(PUBLIC_URL).hostname) || /[?&]practiceboard\b/.test(location.search); } catch (e) { return false; } })();
const SAMPLE = [['AYA', 9100, 1, 1], ['ZAK', 8650, 1, 0], ['NIV', 8200, 1, 1], ['MIKA', 7750, 1, 0], ['KEN', 7300, 0, 1], ['YUKI', 6850, 1, 0], ['RIO', 6400, 0, 0], ['SORA', 5950, 0, 0], ['HANA', 5500, 0, 1], ['TARO', 5050, 0, 0]]
  .map(([name, score, seats, coffee]) => ({ name, score, seats: !!seats, coffee: !!coffee }));
const SAMPLE_TOTAL = 50;
const practicePost = (run) => new Promise(res => setTimeout(() => {
  const score = run.score | 0, rank = 1 + SAMPLE.filter(r => r.score >= score).length;
  const below = SAMPLE.filter(r => r.score < score).length, behind = below ? 0 : Math.round((SAMPLE_TOTAL - SAMPLE.length) * Math.max(0, 1 - score / SAMPLE[SAMPLE.length - 1].score));
  const top = [...SAMPLE, { name: run.name, score, seats: (run.t1 | 0) > 0, coffee: !!run.coffee }].sort((x, y) => y.score - x.score).slice(0, 10);
  res({ ok: true, rank: rank + behind, total: SAMPLE_TOTAL + 1, top: clean(top), you: null });
}, 500));

export async function fetchScores() {
  if (PRACTICE) return { ok: true, top: clean(SAMPLE), total: SAMPLE_TOTAL, practice: true };
  try {
    const j = await call('/api/scores', { method: 'GET' });
    if (j.ok === false) return { ok: false, error: j.error || 'failed' };
    if (!Array.isArray(j.top)) return { ok: false, error: 'bad_response' };
    return { ok: true, top: clean(j.top), total: isFinite(j.total) ? +j.total : j.top.length };
  } catch (e) { return { ok: false, error: 'failed' }; }
}

export async function postScore(run) {
  if (PRACTICE) return practicePost(run);
  try {
    const body = { name: run.name, score: run.score | 0, t1: run.t1 | 0, t2: run.t2 | 0, coffee: !!run.coffee, hints: run.hints | 0, m: run.m | 0, v: STAMP, id: run.id };
    const j = await call('/api/score', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), keepalive: true });      // keepalive: "Run it again" may reload the page while this is in flight
    if (j.ok !== true) return { ok: false, error: String(j.error || 'failed').slice(0, 60), reason: String(j.reason || '').slice(0, 40) };
    if (!isFinite(j.rank) || !isFinite(j.total) || !Array.isArray(j.top)) return { ok: false, error: 'bad_response' };
    return { ok: true, rank: +j.rank, total: +j.total, top: clean(j.top), you: clean([j.you])[0] || null };
  } catch (e) { return { ok: false, error: 'failed' }; }
}
