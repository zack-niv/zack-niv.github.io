// =============================================================================
// Journey analytics (v7.4): PostHog (EU), so Zack can build a funnel of the journeys taken in Namba.
//
// Privacy: cookieless (persistence 'memory': a new anonymous id per page load, nothing written to the device), no
// autocapture, no session recording, no personal data, IPs anonymised in the project. Only the story beats below.
// Off on localhost and in test runs (?test), unless ?track; ?notrack turns it off anywhere.
//
// Every custom event is prefixed namba_ and carries app=lost-in-namba (v7.4.1: Zack's own experiments org; the tag keeps
// future games in the same project apart).
// Super properties: v (deploy stamp), ref (?r= / ?ref= / utm_source: who the link was sent to), quality, gpu,
// screen, and `stage`: the furthest beat reached, so a $pageleave tells where a player dropped out.
//
//   namba_start · namba_tutorial_step {step} · namba_tutorial_done · namba_destination {app, slot, suggested, via}
//   namba_gate_tap (first) · namba_lost_prompt · namba_lodestone_offer · namba_lodestone_install · namba_lodestone_ready
//   namba_coffee_ordered · namba_arrived {stats} · namba_endcard · namba_choice {roam|replay}
//   namba_recovered {last_stage, reason, ago_s, safe, since_stage_s, tex_mb, canvas_mb, heap_mb, gl_contexts, ld_mode}
//   namba_run_hidden {last_stage, ago_s, …same memory props} (v12.1: last tab hidden and never back)
//   v22: namba_score {ok, score, tier, rank, total, error, reason} (a finish-screen scoreboard post succeeded or failed; no initials)
//   namba_name_prompt {via: card|leave, action: post|skip|close, to: replay|roam|linkedin|mate|null} (the finish screen asking for a name)
//   namba_contact {kind: agent|call, where: endcard|pause} · namba_pause · namba_restart · namba_perf {fps, p95Ms, …}
//   namba_reply {msg, reply, lost} (v9: every reply chip the player picks)
//   v24: namba_lunch {skipped, seconds, t} · namba_bars {up, h, max, paused, t} (at most 12 per page)
//   v23: namba_help {why, key, src, t} · namba_rescue {n, zone, target, rem, via, t} · namba_photo {ok, coarse, why, via, lm, zone, target, level, t}
//   namba_pa {at: first|summary, mode, speech, tried, started, ended, missing, late, errors, last_err, clips, clip_mb, state, t} (v20: did a recorded PA line play?
//   v12-v19 reported the browser voice: ja, unlocked, unlock_via, no_start; speechSynthesis is gone)
//   namba_error {kind, msg, where, at_stage, t} (v14: JS errors and unhandled rejections, at most 15 per page)
//   v14: namba_recovered / namba_run_hidden also carry crumbs (the dead run's last stages "stage@t …"), last_quality
//   (its tier, "!" = forced by ?quality), last_errors and geo_mb (core/resilience.js flight recorder)
//   namba_resume {t, level, errand, lodestone, dest} (v15: a run picked up from its crash checkpoint; super prop resumed)
//   namba_memdiet {passes, mb} (v15: static geometry released on phones, sent with the first namba_perf)
//   v17: namba_recovered / namba_run_hidden / namba_resume are sent with send_instantly (a recovery report was lost when the page died again before the batch flushed)
//   v18 (the iPhone dies a few minutes in, with no report): namba_recovered / namba_run_hidden also carry the flight recorder's last readings:
//   gap_max_ms, tick_max_ms, tick_sys, frames (worst frame gap / tick in the last 5 s, slowest system, frames run), long_tasks (the worst
//   gaps over 400 ms, "<ms>ms@<t>:<system> | …"), geometries, textures, programs, calls, tris (renderer), dom_nodes, phone, was_standalone,
//   page_up_s, draw_dist, dist_scale. Super properties standalone (home-screen app), fps_cap (0 = uncapped), dpr, cores.
//   namba_beat {t, stage, fps, gap_max_ms, tick_max_ms, tick_sys, calls, tris, geometries, textures, programs, crowd, phone, draw_dist,
//   dist_scale, drs, diet_mb, diet_canvases, dom_nodes, page_up_s, n} every 30 s while playing and visible (send_instantly, at most 60 per page)
//   v21: namba_beat and namba_perf also carry pr (effective pixel ratio, basePR x drs) and late (late-frame fraction 0..1 of the capped DRS governor, null when it is not active).
//   v38: namba_audio {s, state, by, hidden, ms, t, stage} (at most 40 per page): s = off (the context left 'running') | on (back; by =
//   auto | gesture; ms = how long it was off) | nudge (suspend+resume; state before) | stall ('running' with a frozen clock) | fail (a tap did not bring it back)
//   namba_longtask {ms, sys, t, at_stage} when one frame gap lasted 1 s or more while visible (at most 10 per page)
//   v19 (is it the audio? ?nomusic / ?nopa / ?noaudio bisect): super property `flags` = the debug switches active on this page, comma-joined
//   (noaudio, nomusic, nopa, nocrowd, nohaze, noshell, fps=<n>), null when none. namba_beat / namba_recovered / namba_run_hidden also carry the
//   audio bank's figures (core/resilience.js `au`, null when audio is off): audio_buffers (cached), audio_mb (their size), audio_pending (jobs
//   waiting), audio_jobs (jobs done), audio_last / audio_cur (last finished / currently rendering recipe), audio_state (AudioContext state).
//   v20: the same panels also carry audio_clips / audio_clip_mb (decoded recorded clips held now and their size, js/audio/clips.js) and the flags list
//   knows noclips.
//   The crumbs of a dead run also hold mus+<name> / mus-<name> when a shop-music recipe starts / ends rendering.
//   v24 (the empty station: a first uncached load lost one module and the game ran with no people, no one noticed): namba_start also carries
//   boot_errors (the boot's ctx.errors, " | " joined, 300 chars, null when none), boot_missing (systems that failed to import or init, comma-joined,
//   null when none), boot_retry (1 = this page is the one automatic reload main.js does when a part is missing) and boot_import_retries (module
//   imports that succeeded on an in-place retry). namba_beat carries boot_missing too, only when it is not null.
//   namba_boot_fail {missing, errors, will_reload} (send_instantly, just before that automatic reload; the failed boot's page, so its super properties
//   are the new run's only in part). Off under ?notrack / locally / ?test exactly as every other event.
// =============================================================================
const KEY = 'phc_yJA7mFjotHz8F3fe8xfArsxYokMgEkQxqc373mRE9ZoQ';    // project API key (Zack's experiments org, EU): public by design (client-side)
const HOST = 'https://eu.i.posthog.com';

const STAGES = ['start', 'tutorial', 'destination', 'gate', 'lost', 'offer', 'lodestone', 'arrived', 'metro_gate', 'boarded', 'endcard', 'contact'];      // v26: metro_gate, boarded

import { liveStats } from './core/resilience.js?v=1cbbb27';

// v12.1: the resilience marker's stage age + memory picture (core/resilience.js), flattened for PostHog
const memProps = (r) => { const m = (r && r.mem) || {}; return { since_stage_s: r && r.sinceStage != null ? r.sinceStage : null, tex_mb: m.tex != null ? m.tex : null, canvas_mb: m.cv != null ? m.cv : null, geo_mb: m.geo != null ? m.geo : null, heap_mb: m.heap != null ? m.heap : null, gl_contexts: m.gl != null ? m.gl : null, ld_mode: m.ld || null,
  crumbs: (r && r.crumbs) || null, last_quality: (r && r.quality) || null, last_errors: r && r.errs && r.errs.length ? r.errs.join(' | ').slice(0, 600) : null,
  ...flightProps(r) }; };
// v18: the flight recorder's fields (core/resilience.js), flattened
const flightProps = (r) => { const f = (r && r.fr) || {}, i = (r && r.ri) || {}, n = (x) => (x != null ? x : null); return { gap_max_ms: n(f.g), tick_max_ms: n(f.k), tick_sys: f.s || null, frames: n(f.n),
  long_tasks: r && r.lg && r.lg.length ? r.lg.join(' | ').slice(0, 400) : null, geometries: n(i.g), textures: n(i.t), programs: n(i.p), calls: n(i.c), tris: n(i.tr),
  dom_nodes: n(r && r.dom), phone: (r && r.ph) || null, was_standalone: !!(r && r.sa), page_up_s: n(r && r.up), draw_dist: n(r && r.dd), dist_scale: n(r && r.ds), ...auProps(r && r.au) }; };
// v19: the audio bank's figures (core/resilience.js `au`), flattened
const auProps = (a) => { const n = (x) => (x != null ? x : null); a = a || {}; return { audio_buffers: n(a.b), audio_mb: n(a.mb), audio_pending: n(a.p), audio_jobs: n(a.j), audio_last: a.last || null, audio_cur: a.cur || null, audio_state: a.st || null, audio_clips: n(a.c), audio_clip_mb: n(a.cmb) }; };

// v19: the debug switches in the URL, for comparing runs in PostHog
const flagList = (q) => { try { const f = ['noaudio', 'nomusic', 'nopa', 'noclips', 'nocrowd', 'nohaze', 'noshell'].filter(k => q.has(k)); if (q.has('look')) f.push('look=' + q.get('look').slice(0, 60)); if (q.has('fps')) f.push('fps=' + (Math.max(0, +q.get('fps') || 0))); return f.length ? f.join(',') : null; } catch (e) { return null; } };

export function setupAnalytics(ctx) {
  const q = new URLSearchParams(location.search);
  const local = /^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(location.hostname) || location.protocol === 'file:';
  const on = !q.has('notrack') && (q.has('track') || (!local && !q.has('test')));
  const queue = [];
  let ph = null, stage = -1, gateSent = false;
  const send = (ev, props, now) => {
    const p = Object.assign({ app: 'lost-in-namba' }, props || {});
    if (ph) { try { (window.posthog || ph).capture(ev, p, now ? { send_instantly: true } : undefined); } catch (e) { /* analytics never breaks the game */ } } else if (queue.length < 200) queue.push([ev, p, now]);
  };
  const reach = (name) => {
    const i = STAGES.indexOf(name);
    if (i > stage) { stage = i; if (ph) try { (window.posthog || ph).register({ stage: name }); } catch (e) { /* ignore */ } }
  };
  // v24: main.js healBoot(): a system is missing and the page is about to reload once. true = handed to PostHog (or a beacon).
  // With analytics off nothing is sent; the console says what would have been.
  const bootFail = (props) => {
    const p = Object.assign({ app: 'lost-in-namba' }, props || {});
    if (!on) { console.info('[analytics off] would send namba_boot_fail', JSON.stringify(p)); return false; }
    try {
      const ph0 = window.posthog;
      if (ph0 && ph0.__loaded) ph0.capture('namba_boot_fail', p, { send_instantly: true });
      else {
        // posthog-js (array.js) has not arrived yet: its stub would lose the call to the reload, so the event goes out by beacon
        if (navigator.sendBeacon) navigator.sendBeacon(HOST + '/e/', new Blob([JSON.stringify({ api_key: KEY, event: 'namba_boot_fail', properties: { ...p, distinct_id: 'boot-' + Math.random().toString(36).slice(2, 12), v: (new URL(import.meta.url).searchParams.get('v') || 'dev'), test: q.has('track'), $lib: 'namba-beacon' } })], { type: 'text/plain' }));
      }
      return true;
    } catch (e) { return false; }
  };
  const api = { enabled: on, capture: send, reach, bootFail, get stage() { return STAGES[stage] || null; } };
  ctx.analytics = api;
  if (!on) return api;

  // ---- super properties --------------------------------------------------------------------------------------
  const v = (() => { try { return new URL(import.meta.url).searchParams.get('v') || 'dev'; } catch (e) { return 'dev'; } })();
  const ref = (q.get('r') || q.get('ref') || q.get('utm_source') || '').slice(0, 64) || null;
  const gpu = (() => {
    try {
      const gl = ctx.engine.renderer.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)).slice(0, 120);
    } catch (e) { return null; }
  })();
  const quality = () => { try { return ctx.engine.qualityName || q.get('quality') || null; } catch (e) { return null; } };

  // ---- load posthog-js: PostHog's standard snippet (a stub that queues calls, then array.js takes over) ------------
  /* eslint-disable */
  !function(t,e){var o,n,p,r;e.__SV||(window.posthog&&window.posthog.__loaded)||(window.posthog=e,e._i=[],e.init=function(i,s,a){function g(t,e){var o=e.split(".");2==o.length&&(t=t[o[0]],e=o[1]),t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}}(p=t.createElement("script")).type="text/javascript",p.crossOrigin="anonymous",p.async=!0,p.src=s.api_host.replace(".i.posthog.com","-assets.i.posthog.com")+"/static/array.js",(r=t.getElementsByTagName("script")[0]).parentNode.insertBefore(p,r);var u=e;for(void 0!==a?u=e[a]=[]:a="posthog",u.people=u.people||[],u.toString=function(t){var e="posthog";return"posthog"!==a&&(e+="."+a),t||(e+=" (stub)"),e},u.people.toString=function(){return u.toString(1)+".people (stub)"},o="init capture register register_once register_for_session unregister unregister_for_session identify reset get_distinct_id get_session_id set_config opt_in_capturing opt_out_capturing has_opted_out_capturing debug".split(" "),n=0;n<o.length;n++)g(u,o[n]);e._i.push([i,s,a])},e.__SV=1)}(document,window.posthog||[]);
  /* eslint-enable */
  try {
    window.posthog.init(KEY, {
      api_host: HOST, persistence: 'memory', autocapture: false, capture_pageview: true, capture_pageleave: true,
      disable_session_recording: true, disable_surveys: true, person_profiles: 'identified_only', advanced_disable_feature_flags: true,
      opt_out_useragent_filter: q.has('track'),     // test runs only: headless Chrome counts as a bot and would be dropped
    });
    window.posthog.register({ app: 'lost-in-namba', test: q.has('track'), v, ref, gpu, quality: quality(), screen: `${screen.width}x${screen.height}`, input: (ctx.input && ctx.input.touch) ? 'touch' : 'kbm', orient: innerWidth > innerHeight ? 'land' : 'port',   // v11: mobile/tablet
      standalone: (() => { try { return navigator.standalone === true || matchMedia('(display-mode: standalone)').matches; } catch (e) { return false; } })(), fps_cap: ctx.fpsCap != null ? ctx.fpsCap : null, dpr: devicePixelRatio || null, cores: navigator.hardwareConcurrency || null,   // v18
      flags: flagList(q), stage: 'loaded' });
    ph = window.posthog;               // the stub until array.js arrives (it queues), then the real client
    for (const [ev, p, now] of queue.splice(0)) ph.capture(ev, p, now ? { send_instantly: true } : undefined);
  } catch (e) { console.warn('[analytics]', e.message); }
  // (blocked by an ad blocker or offline: the stub just keeps queueing; the game does not care)

  // ---- the story beats ---------------------------------------------------------------------------------------
  // v24: what the boot lost (ctx.boot from main.js), flattened for namba_start; the beat carries boot_missing alone, and only when something is missing
  const bootMissing = () => { try { return ctx.boot && ctx.boot.missing.length ? ctx.boot.missing.join(',') : null; } catch (e) { return null; } };
  const bootProps = () => { try { const b = ctx.boot || {}; return { boot_errors: ctx.errors && ctx.errors.length ? ctx.errors.join(' | ').slice(0, 300) : null, boot_missing: bootMissing(), boot_retry: b.retry ? 1 : 0, boot_import_retries: b.importRetries || 0 }; } catch (e) { return {}; } };
  const E = ctx.events, t = () => Math.round((ctx.game && ctx.game.demo && ctx.game.demo.t) || 0);
  // v26: Duo, the foldable phone: on or off and why (a super property, so every later event carries it), and how much it was used
  const duoInfo = () => { try { const d = ctx.phone && ctx.phone.duoInfo && ctx.phone.duoInfo(); return d || null; } catch (e) { return null; } };
  const duoProps = () => { const d = duoInfo(); return d ? { duo: !!d.on, duo_why: d.why || null } : { duo: null, duo_why: null }; };
  const duoUse = () => { const d = duoInfo(); return d ? { duo_opens: d.opens || 0, duo_open_s: Math.round(d.openSeconds || 0), duo_auto_folds: d.autoFolds || 0, duo_fallback: d.fallback || null } : {}; };
  const duoReg = () => { try { window.posthog && window.posthog.register && window.posthog.register(duoProps()); } catch (e) { /* optional */ } };
  const started = () => { duoReg(); reach('start'); send('namba_start', { quality: quality(), ...duoProps(), ...bootProps() }); perfAt(45, 'play'); paWatch(); };
  E.on('mission:start', duoReg);      // (Duo loads after the first frame: by now `duo` is what the player really has; `duo_why` is right from the start)
  E.on('settings:change', (e) => { if (e && e.key === 'duo') { setTimeout(() => { duoReg(); send('namba_duo_setting', { value: e.value != null ? String(e.value) : null, ...duoProps(), t: t() }); }, 0); } });
  if (ctx.started) started(); else E.on('game:start', started);
  // v11.1: the previous run died on screen (iOS memory kill / context loss) and this boot is the recovery
  try { const r = ctx.recovered; if (r && r.reason !== 'param' && !r.reported) { r.reported = true; (window.posthog || {}).register && window.posthog.register({ safe: r.safe != null ? r.safe : 1 }); send('namba_recovered', { last_stage: r.lastStage || null, reason: r.reason || null, ago_s: r.ago != null ? r.ago : null, safe: r.safe != null ? r.safe : 1, ...memProps(r) }, true); } } catch (e) { /* optional */ }     // (a test run can start before this module loads)
  // v12.1: the last run's tab went hidden and never came back (a background discard, or a kill announced as hidden)
  try { const h = ctx.lastRunHidden; if (h && !h.reported) { h.reported = true; send('namba_run_hidden', { last_stage: h.lastStage || null, ago_s: h.ago != null ? h.ago : null, ...memProps(h) }, true); } } catch (e) { /* optional */ }
  // v14: JS errors (core/resilience.js), the ones before this module loaded first; at most 15 per page
  let errSent = 0;
  const sendErr = (e) => { if (e && errSent++ < 15) send('namba_error', { kind: e.kind, msg: e.msg, where: e.where, at_stage: e.stage, t: e.t }); };
  try { for (const e of ctx.errorLog || []) sendErr(e); } catch (e) { /* optional */ }
  E.on('app:error', sendErr);
  // v15: resumed runs (story.js resume) — and a super property, so the rest of a resumed run can be told apart
  E.on('story:resume', (e) => { try { window.posthog && window.posthog.register && window.posthog.register({ resumed: true }); } catch (err) { /* optional */ } reach('start'); send('namba_resume', { t: e && Math.round(e.t), level: e && e.lv, errand: e && e.err, lodestone: e && e.lode, dest: e && e.dest }, true); });
  E.on('tutorial:step', (e) => { if (e && e.done) { reach('tutorial'); send('namba_tutorial_step', { step: e.id, t: e.t, nudges: e.nudges }); } });
  E.on('tutorial:done', (e) => send('namba_tutorial_done', { t: e && e.t }));
  E.on('lodestone:stack3d', (e) => send('namba_stack3d', { ok: !!(e && e.ok), mode: e && e.mode, w: e && e.w, h: e && e.h }));   // v13: does the shared-renderer copy work on this device?
  E.on('nav:destination', (e) => { reach('destination'); send('namba_destination', { app: e.app, slot: e.slotId, place: e.name, suggested: !!e.suggested, via: e.via, t: t() }); });
  E.on('gate:tap', (e) => { if (e && e.player && !e.auto && !gateSent) { gateSent = true; reach('gate'); send('namba_gate_tap', { gate: e.gate, line: e.line || null, t: t() }); } });
  E.on('aya:answered', (e) => { if (e && !e.auto) send('namba_reply', { msg: e.msgId, reply: e.replyId, lost: !!e.lost, t: t() }); });   // v9: which chip each player picks
  E.on('story:where', (e) => { reach('lost'); send('namba_lost_prompt', { why: e && e.why, t: t() }); });
  // v23: the stall ladder and her photo answers. namba_help = her "want me to look?" offer (src stall = the ladder's first rung);
  // namba_rescue = a step she sent unasked (via stall | seatsLost | seatsWarn | trainWarn); namba_photo = every photo she read, from the
  // camera button or a reply chip (ok = a landmark answer; coarse = a plain shot answered with the zone step; why = plain | floor | ceiling | nocapture)
  E.on('story:moment', (e) => { if (e) send('namba_moment', { id: e.id, t: t() }); });      // v36: which place-moments of Aya's talk were reached
  E.on('story:help', (e) => { if (e) send('namba_help', { why: e.why, key: e.key, src: e.src, t: t() }); });
  E.on('story:rescue', (e) => { if (e) send('namba_rescue', { n: e.n, zone: e.zone, target: e.target, rem: e.rem, via: e.via, t: t() }); });
  E.on('story:photo', (e) => { if (e) send('namba_photo', { ok: !!e.ok, coarse: !!e.coarse, why: e.why || null, via: e.via || null, lm: e.lm || null, zone: e.zone || null, target: e.target || null, level: e.level || null, t: t() }); });
  // v24: the lunch scene between the two legs (js/game/lunch.js) and Safari's bars returning mid-run (js/ui/touch.js viewportBars)
  E.on('demo:lunch', (e) => { if (e) send('namba_lunch', { skipped: !!e.skipped, seconds: e.seconds != null ? e.seconds : null, t: t() }); });
  let barsSent = 0;
  E.on('viewport:bars', (e) => { if (e && barsSent++ < 12) send('namba_bars', { up: !!e.up, h: e.h != null ? Math.round(e.h) : null, max: e.max != null ? Math.round(e.max) : null, paused: !!e.paused, t: t() }); });
  E.on('demo:offer', (e) => { reach('offer'); send('namba_lodestone_offer', { why: e && e.why, t: t() }); });
  E.on('phone:upgrade', (e) => {
    if (e && e.stage === 'installing') send('namba_lodestone_install', { t: t() });
    if (e && e.stage === 'ready') { reach('lodestone'); send('namba_lodestone_ready', { t: t() }); }
  });
  E.on('demo:order', (e) => { if (e && e.errand) send('namba_coffee_ordered', { place: e.name, item: e.item, t: t() }); });
  E.on('demo:arrive', (e) => {
    reach('arrived');
    const s = (e && e.summary) || {}, b = s.before || {}, a = s.after || {};
    const n = (x) => (typeof x === 'number' && isFinite(x) ? Math.round(x * 10) / 10 : null);
    send('namba_arrived', {
      t: n(e && e.t), upgraded: !!(e && e.upgraded), coffee: !!(s.errand && s.errand.delivered),
      seconds_before: n(b.seconds), seconds_after: n(a.seconds),
      on_track_before: n(b.onTrackPct), on_track_after: n(a.onTrackPct), off_route_before_s: n(b.offRouteSec), off_route_after_s: n(a.offRouteSec),
      error_before_m: n(b.err), error_after_m: n(a.err), wrong_floor_before_pct: n(b.wrongPct), wrong_floor_after_pct: n(a.wrongPct),
      total_s: n(s.totalSeconds), total_m: n(s.totalMeters),
      seats_made: s.mission ? !!s.mission.seats.made : null, seats_left: s.mission ? n(s.mission.seats.left) : null, hints: s.mission ? s.mission.hints : null,      // v22: "arrived" = reached Aya for lunch
    });
    perfAt(0, 'arrived');
  });
  // v22: the end of leg 2 (train made or missed): the score
  const n0 = (x) => (typeof x === 'number' && isFinite(x) ? Math.round(x * 10) / 10 : null);
  E.on('mission:done', (m) => { if (!m) return; send('namba_finished', { score: m.score, tier: m.tier, seats_made: !!m.seats.made, coffee: !!m.coffee, train_left: n0(m.train.left), t1: m.t1, t2: m.t2, hints: m.hints, total_s: n0(m.seconds), t: t() }); });
  // v26: leg 2 now ends aboard the Track 2 train: the tap at the Metro gates, the boarding, a try at the wrong train; and the opening ride
  E.on('story:gate', (e) => { reach('metro_gate'); send('namba_metro_gate', { leg_s: e && e.t != null ? e.t : null, t: t() }); });
  E.on('story:boarded', (e) => { reach('boarded'); send('namba_boarded', { after_gate_s: e && e.after_gate_s != null ? e.after_gate_s : null, wait_s: e && e.wait_s != null ? e.wait_s : null, track: (e && e.track) || null, t: t() }); });
  let refused = 0;
  E.on('story:board_refused', (e) => { if (refused++ < 5) send('namba_board_refused', { track: (e && e.track) || null, t: t() }); });
  E.on('intro:start', () => send('namba_intro', { state: 'start' }));
  E.on('intro:skip', (e) => send('namba_intro', { state: 'skip', at_s: e && e.at_s != null ? e.at_s : null }));
  E.on('intro:end', (e) => send('namba_intro', { state: 'end', looked: !!(e && e.looked) }));
  E.on('story:watcher', (e) => { if (e) send('namba_watcher', { n: e.n, at: e.at, t: t() }); });      // the man in the suit was noticed (js/game/watcher.js): at: start, lunch, coffee, train; each at most once a run
  E.on('demo:end', (e) => { reach('endcard'); send('namba_endcard', { t: t(), watcher_seen: (e && e.summary && e.summary.watcher) || 0, ...duoUse() }); });
  E.on('demo:choice', (e) => send('namba_choice', { choice: e && e.choice }));
  E.on('score:post', (e) => { e = e || {}; send('namba_score', { ok: !!e.ok, score: e.score != null ? e.score : null, tier: e.tier || null, rank: e.rank != null ? e.rank : null, total: e.total != null ? e.total : null, error: e.error || null, reason: e.reason || null }); });
  // the end card asking for a name (js/game/endcard.js): via card | leave, action post | skip | close, to = the way out that was tapped
  E.on('score:prompt', (e) => { if (e) send('namba_name_prompt', { via: e.via, action: e.action, to: e.to || null }, true); });
  let auSent = 0;      // v38: does the sound come back on a real phone
  E.on('audio:state', (e) => { if (e && auSent++ < 40) send('namba_audio', { s: e.s, state: e.state || null, by: e.by || null, hidden: !!e.hidden, ms: e.ms != null ? e.ms : null, t: t(), stage: STAGES[stage] || null }, true); });
  E.on('game:pause', () => send('namba_pause', { t: t(), stage: STAGES[stage] || null }));
  E.on('game:restart', () => send('namba_restart', { t: t(), stage: STAGES[stage] || null }));
  // the contact cards (end card and pause menu): one delegated listener, capture phase (the cards stop propagation)
  addEventListener('click', (ev) => {
    const a = ev.target && ev.target.closest && ev.target.closest('a.e-link');
    if (!a || (a.closest('.g-end[data-ask]') && !(ev.metaKey || ev.ctrlKey || ev.shiftKey))) return;      // held for "Post your score first?": counted when it opens
    reach('contact');
    send('namba_contact', { kind: a.classList.contains('call') ? 'call' : 'agent', where: a.closest('.g-pause') ? 'pause' : 'endcard', t: t() });
  }, true);

  // ---- v18: the heartbeat and the long frames ----------------------------------------------------------------------
  // namba_beat every 30 s while playing (not on a hidden tab, not after the end card), at most 60 per page
  let beats = 0;
  // v21: effective pixel ratio and the capped DRS governor's late fraction (null when that path is not active)
  const prLate = () => { try { const e = ctx.engine, v = ctx.visibility; return { pr: e.basePR != null ? +(e.basePR * e.drs).toFixed(2) : null, late: v && v.govActive ? +v._gov.lateF.toFixed(2) : null }; } catch (e) { return { pr: null, late: null }; } };
  const beat = () => {
    try {
      if (!ctx.started || document.hidden || stage >= STAGES.indexOf('endcard') || beats >= 60) return;
      const L = liveStats(ctx) || {}, f = L.fr || {}, i = L.ri || {}, md = ctx.memdiet && ctx.memdiet.stats, n = (x) => (x != null ? x : null);
      send('namba_beat', { t: t(), stage: STAGES[stage] || null, fps: ctx.engine.stats.fps != null ? Math.round(ctx.engine.stats.fps) : null, gap_max_ms: n(f.g), tick_max_ms: n(f.k), tick_sys: f.s || null,
        calls: n(i.c), tris: n(i.tr), geometries: n(i.g), textures: n(i.t), programs: n(i.p), crowd: ctx.crowd ? ctx.crowd.count : null, phone: L.ph || null, draw_dist: n(L.dd), dist_scale: n(L.ds),
        drs: ctx.engine.drs != null ? +ctx.engine.drs.toFixed(2) : null, ...prLate(), diet_mb: md ? md.mb : null, diet_canvases: md ? md.canvases : null, dom_nodes: n(L.dom), page_up_s: n(L.up), ...auProps(L.au), ...(bootMissing() ? { boot_missing: bootMissing() } : {}), n: ++beats }, true);
    } catch (e) { /* analytics never breaks the game */ }
  };
  setInterval(beat, 30000);
  let longSent = 0;
  E.on('app:longtask', (e) => { try { if (e && longSent++ < 10) send('namba_longtask', { ms: e.ms, sys: e.sys || null, t: e.t, at_stage: STAGES[stage] || null }); } catch (err) { /* optional */ } });

  // ---- v12 / v20: did the station PA actually play on this device? (v20: recorded clips; 'first' once a line started / was missing / was late / failed) ----
  // 'first': once the first PA line has an outcome (played / not in the manifest / late / error); 'summary': 90 s into play
  function paWatch() {
    const read = () => { try { const a = ctx.audio; return a && (a.paStats ? a.paStats() : a.announcer && a.announcer.stats && a.announcer.stats()); } catch (e) { return null; } };
    const props = (s, at) => ({ at, mode: s.mode || null, speech: !!s.speech, tried: s.tried, started: s.started, ended: s.ended, missing: s.missing, late: s.late,
      errors: (s.errors || []).slice(0, 6).join(',') || null, last_err: s.lastErr || null, clips: s.clips != null ? s.clips : null, clip_mb: s.clipMb != null ? s.clipMb : null, state: s.state || null, t: t() });
    let firstSent = false;
    const iv = setInterval(() => {
      const s = read();
      if (s && !firstSent && (s.started > 0 || s.missing > 0 || s.late > 0 || (s.errors && s.errors.length))) { firstSent = true; send('namba_pa', props(s, 'first')); clearInterval(iv); }
    }, 2000);
    setTimeout(() => { clearInterval(iv); const s = read(); if (s) send('namba_pa', props(s, 'summary')); }, 90000);
  }

  // ---- real frame rate from real machines (never measured before v7.4) ----------------------------------------
  function perfAt(delay, at) {
    setTimeout(() => {
      const P = ctx.perf;
      if (!P || !P.sample || document.hidden) return;
      P.sample(3).then((r) => r && send('namba_perf', {
        at, fps: r.fps != null ? Math.round(r.fps) : null, avg_ms: r.avgMs != null ? +r.avgMs.toFixed(1) : null,
        p95_ms: r.p95Ms != null ? +r.p95Ms.toFixed(1) : null, calls: r.calls, memdiet_mb: ctx.memdiet && ctx.memdiet.on ? ctx.memdiet.stats.mb : null, quality: r.quality, drs: r.drs, ...prLate(), crowd: ctx.crowd && ctx.crowd.count, ...(() => { try { const m = ctx.memEstimate && ctx.memEstimate(); return m ? { tex_mb: Math.round(m.texMB), canvas_mb: Math.round(m.canvasMB), geo_mb: m.geoMB } : {}; } catch (e) { return {}; } })(),
      })).catch(() => { /* optional */ });
    }, delay * 1000);
  }
  return api;
}
