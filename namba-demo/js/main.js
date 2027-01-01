// =============================================================================
// NAMBA — bootstrap & main loop.
//
// Systems are plain classes:  constructor(ctx) · async init() · update(dt)
// Optional: afterBuild() (after all build systems), lateUpdate(dt) (after all
// updates, before render), onStart().
// Each is loaded with fault isolation: if one fails to import/init, the game
// still runs (errors are logged and shown in ?debug).
//
// ctx (shared, also window.__namba):
//   THREE, engine, scene, camera, world, nav, events, clock, input, params,
//   materials, player, and every system by name (ctx.crowd, ctx.audio, ...)
// =============================================================================
import * as THREE from 'three';
import { Engine } from './core/engine.js?v=1cbbb27';
import { Events } from './core/events.js?v=1cbbb27';
import { Clock } from './core/clock.js?v=1cbbb27';
import { Input } from './core/input.js?v=1cbbb27';
import { params } from './core/params.js?v=1cbbb27';
import { startLate } from './core/late.js?v=1cbbb27';
import { World } from './world/world.js?v=1cbbb27';
import { Nav } from './world/nav.js?v=1cbbb27';
import { LAYOUT } from './world/layout.js?v=1cbbb27';
import { Loader } from './core/loader.js?v=1cbbb27';
import { precompileVisible, precompileRest } from './render/precompile.js?v=1cbbb27';
import { bootTouch, TouchUI } from './ui/touch.js?v=1cbbb27';
import { mountBarSlide } from './ui/barslide.js?v=1cbbb27';
import { setCanvasRes } from './render/canvasres.js?v=1cbbb27';
import { flushAtlases } from './world/env/atlas.js?v=1cbbb27';
import { readRecovery, armRecovery } from './core/resilience.js?v=1cbbb27';
import { showReport } from './core/report.js?v=1cbbb27';
import { setGeoCompact } from './render/geobatch.js?v=1cbbb27';

// v24 (the empty station, owner's iPhone 30 Nov 2026): one module request of the first uncached load failed, import('./npc/crowd.js')
// rejected, load() swallowed it and the game ran with no people and no counter staff (namba_beat crowd: null all session). A part
// that did not arrive is now retried in place, and if it is still missing the page reloads ONCE (the cache then holds what did
// arrive). The flag below makes that at most one automatic reload per tab and stamp; it expires after two minutes.
const STAMP = (() => { try { return new URL(import.meta.url).searchParams.get('v') || 'dev'; } catch (e) { return 'dev'; } })();
const BOOT_KEY = 'namba_bootretry';
const bootRetried = (() => { try { const [s, t] = (sessionStorage.getItem(BOOT_KEY) || '').split('|'); return s === STAMP && Date.now() - (+t || 0) < 120000; } catch (e) { return false; } })();
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// [name, module path, export name, phase]
// phase 'build' systems run before the nav graph (they may register obstacles);
// phase 'live' systems run after.
const SYSTEMS = [
  ['materials',    './render/materials.js?v=1cbbb27',   'Materials',    'build'],
  ['lighting',     './render/lighting.js?v=1cbbb27',    'Lighting',     'build'],
  ['architecture', './world/architecture.js?v=1cbbb27', 'Architecture', 'build'],
  ['props',        './world/props.js?v=1cbbb27',        'Props',        'build'],
  ['shops',        './world/shops.js?v=1cbbb27',        'Shops',        'build'],
  ['exterior',     './world/exterior.js?v=1cbbb27',     'Exterior',     'build'],
  ['parks',        './world/parks.js?v=1cbbb27',        'Parks',        'build'],
  ['transit',      './world/transit.js?v=1cbbb27',      'Transit',      'build'],
  ['signage',      './world/signage.js?v=1cbbb27',      'Signage',      'build'],
  ['player',       './player/player.js?v=1cbbb27',      'Player',       'live'],
  ['crowd',        './npc/crowd.js?v=1cbbb27',          'Crowd',        'live'],
  ['audio',        './audio/audio.js?v=1cbbb27',        'Audio',        'live'],
  ['phone',        './ui/phone.js?v=1cbbb27',           'Phone',        'live'],
  ['hud',          './ui/hud.js?v=1cbbb27',             'Hud',          'live'],
  ['game',         './game/game.js?v=1cbbb27',          'Game',         'live'],
  ['visibility',   './render/visibility.js?v=1cbbb27',  'Visibility',   'live'],
  ['post',         './render/post.js?v=1cbbb27',        'Post',         'live'],
  ['memdiet',      './render/memdiet.js?v=1cbbb27',     'MemDiet',      'live'],   // v15: phones drop static geometry's CPU copy
];

// Fetch every system's module graph in parallel right away (no evaluation): the sequential
// `await import()` below would otherwise pay one network round trip per dependency level per system.
const reporting = params.has('report');      // v38: ?report shows the last runs' records (core/report.js) and starts no game
if (!reporting) try {
  for (const [, path] of SYSTEMS) {
    const l = document.createElement('link');
    l.rel = 'modulepreload'; l.href = new URL(path, import.meta.url).href;
    document.head.appendChild(l);
  }
} catch (e) { /* optional */ }

const loader = new Loader(document.getElementById('loading'));
const progress = (key, frac, msg) => loader.stage(key, frac, msg);
// let the loading screen repaint, but never wait on a busy GPU process for it (rAF can be late by seconds
// while uploads / PMREM are queued): whichever comes first, a frame or 50 ms
const frame = () => new Promise(r => { let d = false; const f = () => { if (!d) { d = true; r(); } }; requestAnimationFrame(f); setTimeout(f, 50); });
// v11: phones and tablets are first-class (landscape, on-screen controls: js/ui/touch.js). The old "best on a
// computer" gate is gone; a rotate-to-landscape card (index.html #rotate) shows in portrait instead.
const touchOnly = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
// v18: frame cap. Phones run at 30 fps (every second frame of a 60 Hz display is skipped: half the work and heat). 0 = uncapped; ?fps=60 or ?fps=0 lifts it.
const fpsCap = params.has('fps') ? Math.max(0, +params.get('fps') || 0) : (touchOnly ? 30 : 0);
bootTouch();
mountBarSlide(document.getElementById('loading'));      // iPhone Safari, bars showing: slide up to fold them while it loads
const touchAck = Promise.resolve();
// v11.1 (iOS crash): did the last run die on screen (jetsam / lost GPU)? Then this boot starts a safe tier.
const recovery = reporting ? null : readRecovery();
// v14 (the crash loop, PostHog 31 Oct): the pause menu let an iPhone reload into ?quality=ultra (662 MB of textures,
// killed while loading), and the recovery boot kept that forced tier, so every "safe" reload died the same way.
//   * after a crash, a forced tier is dropped (auto-detect: low on a phone) and ?quality leaves the URL, so the next
//     reload (or the home-screen app's relaunch) can't walk back into it;
//   * v21: a touch device is only ever booted on low. Medium doubles texture memory on a phone (382 MB against ~190 MB) and iOS killed
//     it 141 s into a cold start; it has never survived on an iPhone. The request is dropped (not forced to low), so the device auto-detects
//     low and gets the normal phone range below. ?quality=…&force skips this for tests.
{
  const QO = ['low', 'medium', 'high', 'ultra'], qi = QO.indexOf(params.quality);
  const dropQ = () => { try { const u = new URL(location.href); u.searchParams.delete('quality'); history.replaceState(history.state, '', u.toString()); } catch (e) { /* ignore */ } };
  if (recovery && recovery.reason !== 'param' && qi > 0) { console.warn(`[resilience] dropping forced quality ${params.quality} after a crash`); params.quality = null; dropQ(); }
  else if (touchOnly && qi > 0 && !params.has('force')) { console.warn(`[quality] ${params.quality} is too heavy for a phone: low`); params.quality = null; }
}

async function boot() {
  const canvas = document.getElementById('view');
  const engine = new Engine(canvas);
  engine.fpsCap = fpsCap;
  // v11 mobile default: phones and tablets start on `low` (engine.detectTier: coarse pointer), trimmed further for a
  // mid-range phone GPU/CPU to hold ~30 fps: a smaller pixel-ratio cap on phone-sized screens, fewer simulated people,
  // a shorter draw distance and draw-call budget. ?quality=… still forces a tier untouched.
  engine.mobile = touchOnly;   // v13 critic: also with ?quality forced (the Lodestone shared renderer, the phone audio profile)
  const drsMin0 = engine.quality.drsMin;
  if (touchOnly && !engine.qualityForced) {
    const phone = Math.min(innerWidth, innerHeight) < 600;
    // v21: ?pr=<0.5..3> overrides the touch pixel-ratio cap (A/B checks: ?pr=1.25 is the v20 cap)
    const touchPR = params.has('pr') && +params.get('pr') >= 0.5 && +params.get('pr') <= 3 ? +params.get('pr') : null;
    // v41: ?drsmin=<0.4..1> overrides the floor of the resolution governor (A/B checks on a real phone, with ?perf: the corner readout shows "@0.50" at the floor)
    const drsFloor = params.has('drsmin') && +params.get('drsmin') >= 0.4 && +params.get('drsmin') <= 1 ? +params.get('drsmin') : 0.5;
    Object.assign(engine.quality, { crowdMax: phone ? 480 : 600, drawDist: phone ? 70 : 80, callBudget: phone ? 460 : 520, maxPR: touchPR != null ? touchPR : 1.75, drsMin: drsFloor, distFloor: phone ? 0.45 : 0.5 });   // v11 critic: 1.25 = desktop-low pixels on a phone; the call governor may pull in further; v17: crowd 320/420 → 480/600 (people are instances: no extra memory or draw calls), with a larger share kept near the player (npc/trips.js nearShare); v21: maxPR 1.25/1.35 → 1.75 for both and drsMin 0.5, so the effective ratio moves between ~0.875 and 1.75 (v20 sat at its floor 0.75 after the first dip: the DRS only ever stepped down); v18: call budget 320/380 → 460/520 with the 30 fps cap (half the frames, so more calls per frame still means less work and heat)
    engine.basePR = Math.min(devicePixelRatio * engine.quality.pixelRatio, engine.quality.maxPR);
    engine.renderer.setPixelRatio(engine.basePR);
  }
  // v11.1 (iOS crash): world sign/menu/board canvases at fewer real pixels on touch devices. At 2048² they were 272 MB
  // of 2D canvas + ~250 MB of GPU copies at load (notes/v11.1-ioscrash.md); iOS Safari kills a tab around there.
  if (touchOnly && !params.has('fullres')) setCanvasRes({ atlas: 0.5, sign: 0.6, board: 0.5 });   // ?fullres: A/B check
  // v17: compact world geometry (Int8 normals, Uint8 colours) on phones; ?compact forces it on desktop, ?nocompact turns it off.
  setGeoCompact(!params.has('nocompact') && (touchOnly || params.has('compact')));
  // after a crash (or ?safe): fewer people, fewer pixels, smaller textures. Applies on any device, quality forced or not.
  if (recovery && recovery.safe) {      // v26: safe 0 = a background context loss or a system error: the tier stays as it was
    const S = recovery.safe >= 2;
    Object.assign(engine.quality, { crowdMax: S ? 140 : 220, drawDist: S ? 55 : 62, callBudget: S ? 240 : 280, maxPR: S ? 0.85 : 1.0, distFloor: 0.45, shadows: false, shadowMap: 0 });
    engine.renderer.shadowMap.enabled = false;
    engine.basePR = Math.min(devicePixelRatio * engine.quality.pixelRatio, engine.quality.maxPR);
    engine.renderer.setPixelRatio(engine.basePR);
    setCanvasRes(S ? { atlas: 0.35, sign: 0.42, board: 0.35 } : { atlas: 0.42, sign: 0.5, board: 0.42 });
    if (touchOnly && !engine.qualityForced) engine.quality.drsMin = drsMin0;   // v21: the safe tier keeps its old DRS floor (the new 0.5 floor is for the normal phone range)
    engine.safe = recovery.safe;
    console.warn(`[resilience] recovered from ${recovery.reason} at ${recovery.lastStage} (t ${recovery.t}s): safe tier ${recovery.safe}`);
  }
  if (recovery && !recovery.safe) console.warn(`[resilience] recovered from ${recovery.reason} (tier unchanged)`);
  const events = new Events();
  // v18: flight-recorder timings (read by core/resilience.js and analytics.js); one object, reused every frame
  const frameLog = { gapMax5: 0, tickMax5: 0, tickSys5: '', long: [], n: 0, stage: null };
  const ctx = {
    frameLog, fpsCap,
    THREE, engine, scene: engine.scene, camera: engine.camera, events, params, layout: LAYOUT,
    clock: new Clock(events), input: new Input(canvas),
    errors: [], systems: [], started: false, ready: false,
    // v24: what the boot lost and what it did about it (read by analytics.js: namba_start boot_*, namba_beat boot_missing)
    boot: { missing: [], retry: bootRetried ? 1 : 0, importRetries: 0, willReload: false },
    ui: { root: document.getElementById('ui'), hud: document.getElementById('hud'), phone: document.getElementById('phone-root'), overlay: document.getElementById('overlay'), title: document.getElementById('title') },
  };
  window.__namba = ctx;
  armRecovery(ctx, recovery);
  // v20 (iPhone dies as the fifth game page in one tab): when the page is left (reload, same tab opened on another URL, tab closed)
  // the old page's WebGL context, audio buffers and workers can stay alive for a while and compete with the new page. Hand
  // everything back at once on `pagehide` (persisted or not). `ctx.dead` is set FIRST: the tick / loop / marker writer / timers stop,
  // and core/resilience.js ignores the context loss that forceContextLoss() causes (no crash card, no reload, no marker). Each step has its own try/catch.
  // A hidden tab is NOT left (visibilitychange tears nothing down). A bfcache restore of a dead page reloads it (nothing to resume; the marker was already cleared).
  ctx.dead = false;
  let rafId = 0;
  ctx.teardown = () => {
    if (ctx.dead) return;
    ctx.dead = true;
    try { if (rafId) cancelAnimationFrame(rafId); } catch (e) { /* ignore */ }
    try { ctx.audio && ctx.audio.dispose && ctx.audio.dispose(); } catch (e) { /* ignore */ }
    try { const p = ctx.materials && ctx.materials._workers; if (p) for (const x of p) try { x.w.terminate(); } catch (e) { /* ignore */ } } catch (e) { /* ignore */ }
    try { const f = ctx.crowd && ctx.crowd.sim && ctx.crowd.sim.fields; if (f && f.worker) { f.worker.terminate(); f.worker = null; } } catch (e) { /* ignore */ }
    try { ctx.post && ctx.post.dispose && ctx.post.dispose(); } catch (e) { /* ignore */ }
    try { engine.renderer.dispose(); } catch (e) { /* ignore */ }
    try { engine.renderer.forceContextLoss(); } catch (e) { /* ignore */ }
  };
  addEventListener('pagehide', () => ctx.teardown());
  // v38: whatever `persisted` says: a torn-down page that is shown again has no picture and no loop
  addEventListener('pageshow', () => { if (ctx.dead) { try { location.reload(); } catch (err) { /* ignore */ } } });
  progress('survey', 0.1);
  await frame();
  ctx.world = new World();
  progress('survey', 1);
  ctx.loadTimes = {};

  // v24: import with up to 2 retries (600 ms, then 1500 ms), each under a different specifier (`&retry=N` on the entry path) so
  // the browser fetches the entry module again. Honest limit: this only helps when the ENTRY module itself failed to load. When one
  // of its dependencies failed, browsers may keep that failure in the module map for the life of the page and the retry fails the
  // same way; that case is what the one automatic reload (healBoot) is for.
  const importRetry = async (path) => {
    let first = null;
    for (let i = 0; i < 3; i++) {
      try {
        if (i) await sleep(i === 1 ? 600 : 1500);
        const mod = await import(i ? path + (path.includes('?') ? '&' : '?') + 'retry=' + i : path);
        if (i) ctx.boot.importRetries++;
        return mod;
      } catch (e) { if (!first) first = e; if (i === 2) { first.retried = true; throw first; } }
    }
  };
  const load = async ([name, path, exp]) => {
    progress(name, 0);
    const tf = performance.now();
    await frame();
    const tl = performance.now(), waited = tl - tf;
    try {
      const mod = await importRetry(path);
      const tImp = performance.now() - tl;
      const Cls = mod[exp] || mod.default;
      if (!Cls) throw new Error(`${path} has no export ${exp}`);
      const sys = new Cls(ctx);
      ctx[name] = sys;
      const t0 = performance.now();
      if (sys.init) await sys.init();
      ctx.systems.push({ name, sys });
      console.log(`[load] ${name} init ${(performance.now() - t0).toFixed(0)}ms, import ${tImp.toFixed(0)}ms, frame-wait ${waited.toFixed(0)}ms (at ${(performance.now() / 1000).toFixed(1)}s)`);
    } catch (e) {
      console.error(`[system ${name}] failed`, e);
      ctx.errors.push(`${name}: ${e.message}${e.retried ? ' [after 2 retries]' : ''}`);
      ctx.boot.missing.push(name);      // v24: not imported, or init() threw
    }
    ctx.loadTimes[name] = Math.round(performance.now() - tl);
    loader.finish(name);
  };
  // v24: analytics is imported once and shared: the end of boot as before, or earlier when a boot has to report that it is reloading
  let analyticsP = null;
  const startAnalytics = () => analyticsP || (analyticsP = import('./analytics.js?v=1cbbb27').then((m) => m.setupAnalytics(ctx)));
  // v24: a system is missing and this page has not reloaded for that yet: say so calmly, report it, reload once. Never resolves
  // when it reloads (the rest of boot must not run). Without a working sessionStorage there is no loop guard, so no reload.
  const healBoot = async () => {
    if (!ctx.boot.missing.length || ctx.boot.retry) return;
    try { sessionStorage.setItem(BOOT_KEY, STAMP + '|' + Date.now()); if (!sessionStorage.getItem(BOOT_KEY)) return; } catch (e) { return; }
    ctx.boot.willReload = true;
    console.warn('[boot] missing ' + ctx.boot.missing.join(',') + ': reloading once');
    loader.notice('One part didn’t arrive. Reloading…', '一部が届きませんでした。もう一度読み込みます。');
    try { ctx.bootReload && ctx.bootReload(); } catch (e) { /* optional */ }
    const t0 = performance.now();
    await new Promise((res) => {
      let done = false; const go = () => { if (!done) { done = true; res(); } };
      setTimeout(go, 1500);      // the report never delays the reload by more than this
      startAnalytics().then((api) => { let sent = false; try { sent = !!(api && api.bootFail && api.bootFail({ missing: ctx.boot.missing.join(','), errors: ctx.errors.join(' | ').slice(0, 300) || null, will_reload: true })); } catch (e) { /* optional */ } setTimeout(go, sent ? 450 : 0); }).catch(() => go());
    });
    const rest = 900 - (performance.now() - t0);      // the line stays readable for at least ~0.9 s
    if (rest > 0) await sleep(rest);
    try { ctx.bootReload && ctx.bootReload(); } catch (e) { /* optional */ }      // again: the carry now knows what analytics already reported
    try { location.reload(); } catch (e) { return; }
    await new Promise(() => {});
  };
  for (const s of SYSTEMS.filter(s => s[3] === 'build')) await load(s);
  await healBoot();      // v24: a build system missing: reload now instead of building the rest of a broken world
  // post-build passes (lighting bakes, batching, etc.)
  progress('bake', 0);
  await frame();
  for (const { name, sys } of ctx.systems) if (sys.afterBuild) {
    try { await sys.afterBuild(); } catch (e) { console.error(`[system ${name}] afterBuild failed`, e); ctx.errors.push(`${name}.afterBuild: ${e.message}`); }
  }
  loader.finish('bake');
  progress('nav', 0);
  await frame();
  // finalise collision with obstacles registered by builders, then nav
  for (const lv in ctx.world.grids) ctx.world._buildHash(lv);
  ctx.nav = new Nav(ctx.world);
  loader.finish('nav');
  for (const s of SYSTEMS.filter(s => s[3] === 'live')) await load(s);
  await healBoot();      // v24: a live system (crowd, audio, phone, game…) missing
  if (!ctx.boot.missing.length) { try { sessionStorage.removeItem(BOOT_KEY); } catch (e) { /* ignore */ } }      // a complete boot leaves no flag behind
  // v11: phones & tablets (on-screen controls, rotate card, fullscreen). Not a loader stage: it builds no world.
  try { const t = new TouchUI(ctx); ctx.touch = t; t.init(); ctx.systems.push({ name: 'touch', sys: t }); }
  catch (e) { console.error('[system touch] failed', e); ctx.errors.push(`touch: ${e.message}`); }
  if (params.debug) setupDebug(ctx);
  // v21: a phone starts at drs 0.8 (not 1) so the first seconds are gentle, and the late-fraction governor (render/visibility.js) climbs from there. Not after a crash (safe tier).
  if (touchOnly && !engine.qualityForced && !(recovery && recovery.safe)) engine.setDRS(0.8);
  import('./ui/perf.js?v=1cbbb27').then((m) => { ctx.perf = new m.Perf(ctx); }).catch((e) => console.warn('[perf]', e.message));   // hidden Ctrl+Shift+F / F3 FPS overlay (not a loader stage)
  startAnalytics().catch((e) => console.warn('[analytics]', e.message));   // v7.4 journey funnel (PostHog; off locally / in tests)

  ctx.start = () => {
    if (ctx.started) return;
    ctx.started = true;
    for (const { sys } of ctx.systems) if (sys.onStart) try { sys.onStart(); } catch (e) { console.error(e); }
    events.emit('game:start', {});
  };
  // teleport (test harness / debug): name of a spawn or {level,x,z,yaw,pitch}
  ctx.teleport = (t) => {
    const sp = typeof t === 'string' ? LAYOUT.spawns[t] : t;
    if (!sp || !ctx.player) return false;
    const b = ctx.player.body;
    b.level = sp.level; b.x = sp.x; b.z = sp.z; b.ramp = -1;
    ctx.world.move(b, 0, 0, ctx.player.radius);
    if (sp.yaw != null) ctx.player.yaw = sp.yaw;
    ctx.player.pitch = sp.pitch || 0;
    ctx.player._camY = null;
    events.emit('player:teleport', { level: b.level });
    return true;
  };
  // ---- main loop -------------------------------------------------------------
  let last = performance.now();
  let acc = 0, frames = 0;
  // v18: tick timing. Two 2.5 s buckets (current and previous) give a rolling 5 s maximum without per-frame allocation.
  let lastTickMs = 0, lastTickSys = '';
  let bAt = performance.now(), gA = 0, gB = 0, kA = 0, kB = 0, sA = '', sB = '';
  const playSec = () => Math.round((ctx.game && ctx.game.demo && ctx.game.demo.t) || 0);
  const recordFrame = (now, gap) => {
    frameLog.n++;
    if (now - bAt > 5000) { gA = gB = kA = kB = 0; sA = sB = ''; bAt = now; }
    else if (now - bAt > 2500) { gB = gA; kB = kA; sB = sA; gA = 0; kA = 0; sA = ''; bAt = now; }
    if (gap > gA) gA = gap;
    if (lastTickMs > kA) { kA = lastTickMs; sA = lastTickSys; }
    frameLog.gapMax5 = gA > gB ? gA : gB;
    if (kA >= kB) { frameLog.tickMax5 = kA; frameLog.tickSys5 = sA; } else { frameLog.tickMax5 = kB; frameLog.tickSys5 = sB; }
    if (gap < 400 || !ctx.started) return;        // (loading and the title screen stall by design: only play counts)
    const L = frameLog.long;
    if (L.length >= 5 && gap <= L[L.length - 1].ms) return;
    let st = null;
    try { st = typeof frameLog.stage === 'function' ? frameLog.stage() : null; } catch (e) { /* hook only */ }
    L.push({ ms: Math.round(gap), t: playSec(), sys: lastTickSys, stage: st });
    L.sort((a, b) => b.ms - a.ms);
    if (L.length > 5) L.length = 5;
    if (gap >= 1000) { try { events.emit('app:longtask', { ms: Math.round(gap), sys: lastTickSys, t: playSec() }); } catch (e) { /* recorder only */ } }
  };
  // a backgrounded tab is not a stall: restart the gap clock whenever visibility changes
  document.addEventListener('visibilitychange', () => { last = performance.now(); });
  // v26: every call of a frame is contained. The first failure of a (name, phase) pair is logged and reported once; after 90
  // failing frames in a row of player / game / visibility / render, core/resilience.js reloads (stored reason `syserr`).
  // h[k] counts consecutive failures (only written when something throws, or to reset after it did).
  const CRITICAL = ['player.update', 'game.update', 'visibility.update', 'render'];
  const core = { input: 0, clock: 0, atlas: 0, render: 0, endFrame: 0 };
  const fail = (h, k, where, e) => {
    const n = h[k] = (h[k] || 0) + 1;
    if (!h[k + 'Told']) {
      h[k + 'Told'] = true;
      console.error(`[${where}]`, e);
      const msg = String((e && e.message) || e);
      ctx.errors.push(`${where}: ${msg}`);
      if (ctx.tickError) ctx.tickError(where, msg);
    }
    if (n >= 90 && CRITICAL.includes(where) && ctx.sysRecover) ctx.sysRecover();
  };
  ctx.tick = (dt) => {
    if (ctx.dead) return;
    const T0 = performance.now();
    try { ctx.input.update(); if (core.input) core.input = 0; } catch (e) { fail(core, 'input', 'input', e); }
    if (!params.freeze) try { ctx.clock.update(dt); if (core.clock) core.clock = 0; } catch (e) { fail(core, 'clock', 'clock', e); }
    let tp = performance.now(), slow = 0, slowName = '';
    for (const { name, sys } of ctx.systems) {
      if (!sys.update) continue;
      try { sys.update(dt); if (sys.__fu) sys.__fu = 0; } catch (e) { fail(sys, '__fu', `${name}.update`, e); }
      const t1 = performance.now();
      if (t1 - tp > slow) { slow = t1 - tp; slowName = name; }
      tp = t1;
    }
    for (const { name, sys } of ctx.systems) if (sys.lateUpdate) try { sys.lateUpdate(dt); if (sys.__fl) sys.__fl = 0; } catch (e) { fail(sys, '__fl', `${name}.late`, e); }
    { const t1 = performance.now(); if (t1 - tp > slow) { slow = t1 - tp; slowName = 'late'; } tp = t1; }
    try { flushAtlases(engine.renderer); } catch (e) { fail(core, 'atlas', 'atlas', e); }
    try { engine.render(dt); if (core.render) core.render = 0; } catch (e) { fail(core, 'render', 'render', e); }
    { const t1 = performance.now(); if (t1 - tp > slow) { slow = t1 - tp; slowName = 'render'; } lastTickMs = t1 - T0; }
    lastTickSys = slowName;
    engine.stats.frame++;
    try { ctx.input.endFrame(); if (core.endFrame) core.endFrame = 0; } catch (e) { fail(core, 'endFrame', 'endFrame', e); }
  };
  const loop = (now) => {
    if (ctx.dead) return;
    try { frameStep(now); } finally { rafId = requestAnimationFrame(loop); }      // v26: whatever a frame throws, the next one is scheduled
  };
  const frameStep = (now) => {
    // v18: phone frame cap; a skipped frame does not touch `last` or tick
    if (fpsCap > 0 && now - last < 1000 / fpsCap - 3) return;
    const gapMs = now - last;
    // v25.1: the first frame's timestamp can be earlier than `last` (a frame queued before the loop started, or before
    // a visibility change). A negative step turned a standing player's velocity into NaN and froze the tab.
    const dt = Math.max(0, Math.min(0.05, gapMs / 1000));
    last = now;
    acc += dt; frames++;
    if (acc >= 0.5) { engine.stats.fps = frames / acc; engine.stats.ms = (acc / frames) * 1000; acc = 0; frames = 0; }
    ctx.tick(dt);
    if (!document.hidden) { try { recordFrame(now, gapMs); } catch (e) { /* recorder only */ } }
  };

  // ---- go ---------------------------------------------------------------------
  // `ctx.ready` = every system is built and the game is interactive. The main loop starts now and
  // renders behind the loading screen; the loader only lifts once the shaders for the spawn view
  // are compiled (in parallel where the driver allows it) and a few real frames have been drawn,
  // so the first thing a player sees is a smooth, fully lit frame (not a half-second stall).
  ctx.ready = true;
  console.log(`[load] systems ready in ${(performance.now() / 1000).toFixed(1)}s`);
  if (params.test) events.emit('game:ready', {});
  if (params.test && (params.skip || !ctx.game)) ctx.start();
  if (!ctx.game) canvas.addEventListener('click', () => ctx.input.requestLock());
  rafId = requestAnimationFrame(loop);

  progress('compile', 0);
  try {
    if (ctx.visibility) ctx.visibility.update(1 / 60);
    await precompileVisible(ctx, (f) => progress('compile', f * 0.9), params.test ? 20000 : 12000);
  } catch (e) { console.warn('[render] precompile failed', e); }
  progress('compile', 0.92, 'Drawing the first frame…');
  const t1 = performance.now();
  while (engine.stats.frame < 3 && performance.now() - t1 < (params.test ? 600000 : 20000)) await new Promise(r => setTimeout(r, 40));
  await touchAck;
  if (!params.test) events.emit('game:ready', {});
  loader.done();
  console.log(`[load] first frames drawn, loader lifted at ${(performance.now() / 1000).toFixed(1)}s`);
  ctx.firstFrame = true;
  startLate();      // the pictures of the places further along the walk
  if (!params.test && (params.skip || !ctx.game)) ctx.start();
  if (!params.test) precompileRest(ctx);
}

function setupDebug(ctx) {
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;left:8px;top:8px;font:11px/1.35 ui-monospace,monospace;color:#9f9;background:rgba(0,0,0,.6);padding:6px 8px;z-index:99;white-space:pre;pointer-events:none';
  document.body.appendChild(el);
  const iv = setInterval(() => {
    if (ctx.dead) { clearInterval(iv); return; }
    const p = ctx.player && ctx.player.body;
    const s = ctx.engine.stats;
    el.textContent = `${s.fps.toFixed(0)} fps  ${s.ms.toFixed(1)} ms  calls ${s.calls}  tris ${(s.tris / 1000).toFixed(0)}k\n` +
      (p ? `${p.level}  x ${p.x.toFixed(1)}  z ${p.z.toFixed(1)}  y ${p.y.toFixed(2)}  ramp ${p.ramp}  zone ${ctx.player.zone}  space ${ctx.player.space ? ctx.player.space.id : '-'}\n` : '') +
      `time ${ctx.clock.hhmm}  ${ctx.crowd && ctx.crowd.debugText ? ctx.crowd.debugText() : ''}\n` +
      (ctx.errors.length ? 'ERRORS:\n' + ctx.errors.join('\n') : '');
  }, 250);
}

if (reporting) showReport(true);
else boot().catch(e => { console.error(e); const m = document.querySelector('#loading .ld-msg'); if (m) m.textContent = 'Failed to start: ' + e.message; });
