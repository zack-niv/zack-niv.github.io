// =============================================================================
// Visibility & performance governor.
//
//  1. LEVELS.  Own level always; the other levels only where something opens
//     onto them: a void / ramp (stair, escalator, atrium) near the camera, or
//     everything in the Parks / outdoors where terraces see each other.
//  2. CHUNKS (userData.chunk = {level,x,z,r}) are hidden when
//       · beyond the draw distance (own level; shorter for small chunks),
//       · outside the camera frustum (cheap sphere test, saves traversal too),
//       · occluded: a 720-ray 2D visibility fan is cast over the level's walk
//         grid (solid cells + wall/partition edges block) from the camera;
//         a chunk is shown only if some ray reaches its near edge. Chunks that
//         were visible stay on for HOLD seconds (no flicker at corners).
//     Chunks flagged userData.nbOutdoor (sun shadow casters) skip frustum/LOS.
//  3. Dynamic resolution: GPU timer (engine.stats.gpuMs) or frame time →
//     engine.setDRS().
//  4. Auto quality: GPU/device heuristics at boot (engine.js) + a short
//     benchmark after start steps the tier down if even min DRS can't hold ~50 fps.
//  4b. SHELL (phones, ?shell / ?noshell): beyond the detail draw distance an arch chunk is not hidden
//     but drawn as a shell, only its structural meshes (floors, walls, ceilings, columns, light panels; see
//     SHELL_RE) up to shellDist. Every other culling reason (level, frustum, occlusion) still hides it.
//     The frame-rate governors scale with engine.fpsCap (target frame time 1000 / cap).
//  3b. v21: under a frame cap with no GPU timer (iOS) the interval is quantised to display refreshes (33 ms healthy, 50 ms late),
//     so the averaged-interval rule above only ever ratcheted down. drsGovern() (exported, pure) judges the LATE FRACTION instead.
//  5. ?debug overlay: calls, tris, programs, textures, DRS, GPU ms, EV, culling.
//  ?novis disables chunk culling (for comparisons); ?visdbg logs culling stats.
// =============================================================================
import * as THREE from 'three';
import { SIGHT, parkSight, hideOpenAir } from './parksight.js?v=4060743';
import { LEVELS, LEVEL_ORDER } from '../world/layout.js?v=4060743';
import { CELL } from '../world/world.js?v=4060743';
import { params, look } from '../core/params.js?v=4060743';
import { QUALITY_ORDER } from '../core/engine.js?v=4060743';
import * as visFan from './visfan.js?v=4060743';
import { clipIntrusions } from './intrusions.js?v=4060743';
import { FADE_ON, markFade, setFade } from './fade.js?v=4060743';

// v21: DRS governor under a frame cap (see drsGovern). Each number says why.
const GOV_LATE = 1.2;        // a frame is late when its interval exceeds this x the cap's period (a healthy 30 fps frame is 1.0, a missed refresh 1.5)
const GOV_TAU = 2000;        // ms, time constant of the late-fraction average (slow enough to ignore a hitch, fast enough to react in a couple of seconds)
const GOV_WARM = 3000;       // ms after start ignored (shader compiles, texture uploads, first-use hitches are not the GPU's steady load)
const GOV_GAP = 250;         // ms; a longer interval is a hidden tab / pause / load hitch, not rendering: neither late nor progress
const GOV_DOWN_AT = 0.25;    // late fraction above which resolution drops (about 1 frame in 4 missed)
const GOV_DOWN_STEP = 0.06;  // same step as the uncapped path
const GOV_DOWN_COOL = 1.5;   // s between step downs (the average needs time to show the effect of the last one)
const GOV_UP_BELOW = 0.10;   // late fraction that counts as calm
const GOV_UP_HOLD = 3000;    // ms of calm needed before a step up
const GOV_UP_STEP = 0.05;    // gentle climb
const GOV_UP_COOL = 3.0;     // s between step ups
const GOV_PROBE = 4.0;       // s after a step up during which a late fraction above GOV_DOWN_AT sends it straight back
const GOV_LOCK = 20.0;       // s without a step up after a failed probe (stops oscillation at the edge of what the GPU can do)
const GOV_LOCK_MAX = 60.0;   // each failed probe in a row doubles the wait, up to this (a phone at its limit hitches once a minute, not three times)

// v21: pure DRS decision for the capped path. `st` (from drsGovState) is updated in place; `in_` = { ms: raw frame interval, T: cap period in ms,
// drs: current scale }. Returns 'down', 'up' or null; the caller applies engine.setDRS(drs - GOV_DOWN_STEP / drs + GOV_UP_STEP).
// The pixel ceiling: true once the game has been slow at its lowest resolution for 1.5 s in a row (a hidden tab's huge interval does not count).
export function capGovern(st, { ms, slow, atMin }) {
  if (ms > 2000) return false;
  st.held = slow && atMin ? st.held + Math.min(ms, 250) : 0;   // so that one long hitch is never enough
  return st.held > 1500;
}
export function drsGovState() { return { lateF: 0, warm: 0, calm: 0, cool: 0, probe: 0, lock: 0, fails: 0 }; }
export function drsGovern(st, in_) {
  const { ms, T, drs } = in_;
  if (!(ms > 0) || ms > GOV_GAP) return null;
  if (st.warm < GOV_WARM) { st.warm += ms; return null; }
  const s = ms / 1000;
  st.lateF += ((ms > T * GOV_LATE ? 1 : 0) - st.lateF) * (1 - Math.exp(-ms / GOV_TAU));
  // a probe that ran out without being sent back held: the next failure starts from the short wait again
  if (st.probe > 0 && st.probe - s <= 0) st.fails = 0;
  st.cool -= s; st.lock -= s; st.probe -= s;
  st.calm = st.lateF < GOV_UP_BELOW ? st.calm + ms : 0;
  if (st.lateF > GOV_DOWN_AT) {
    if (st.probe > 0) { st.probe = 0; st.lock = Math.min(GOV_LOCK_MAX, GOV_LOCK * Math.pow(2, st.fails)); st.fails++; st.cool = GOV_DOWN_COOL; st.calm = 0; return 'down'; }
    if (st.cool <= 0) { st.cool = GOV_DOWN_COOL; st.calm = 0; return 'down'; }
  } else if (st.calm > GOV_UP_HOLD && st.cool <= 0 && st.lock <= 0 && drs < 1) {
    st.cool = GOV_UP_COOL; st.probe = GOV_PROBE; st.calm = 0; return 'up';
  }
  return null;
}

// v24 (render/fade.js): things dissolve over the last part of their range instead of popping. An object is only switched off when ALL of it
// is beyond the END of its fade band, so the band and the cull limit are one number. ?nofade = v23 exactly.
// Band widths (the END of the band is the cull limit; one number per class): detail clamp(0.25 x limit, 4, 12) m (25 m: 18.75 to 25; 56 m: 44 to 56),
// shell clamp(0.25 x limit, 4, 28) m. Shop interiors have NO distance band: world/shops.js hides them at its own distance and dissolves them over time.
const bandD = (E) => Math.max(4, Math.min(12, 0.25 * E));
const bandS = (E) => Math.max(4, Math.min(28, 0.25 * E));
const FADE_BIG_R = 100;      // chunks wider than this (the track / platform structure chunks, r 132..240) are STRUCTURE: all their materials use the shell fade and the shell limit, as the shell does for floors and walls
const FADE_PAD = 1.5;        // m: chunk centres sit at floor + 3 and the chunk radius is approximate, so cull this far beyond the band end
// v24 distance governor (?v23dist = the call-count rule above). The lateness signal is the share of frames that missed a refresh; the
// resolution governor (drsGovern) steps down at GOV_DOWN_AT 0.25, so distance gives way first (0.18) and only grows back when the
// resolution is already full. All numbers in one place so they can be tuned after a real phone run.
const DIST_UP_BELOW = 0.06;  // late fraction under which the distance may grow ...
const DIST_UP_HOLD = 4.0;    // ... after this many seconds of calm, one step per hold,
const DIST_UP_STEP = 0.05;   // of distScale (1 = full draw distance)
const DIST_DOWN_AT = 0.18;   // late fraction above which the distance shrinks
const DIST_DOWN_STEP = 0.06;
const DIST_DOWN_COOL = 1.2;  // s between shrink steps
const DIST_LOCK = 12;        // s without growing after a lateness shrink (doubles on repeats within a minute, up to DIST_LOCK_MAX)
const DIST_LOCK_MAX = 48;
const DIST_CEIL = 2.2;       // hard draw-call ceiling = this x callBudget: above it the distance shrinks whatever the frame times say
const DIST_EASE = 1.2;       // 1/s: the applied distScale follows its target smoothly, so the dissolve band slides instead of jumping

const _v = new THREE.Vector3();
const FAN = visFan.FAN;
const HOLD = 0.45;       // seconds an occluded chunk stays on
const OPEN_CELL = 4;     // opening clustering (m)
// v23: nothing within NEAR_KEEP metres (surface distance, i.e. chunk radius already subtracted) of the camera on the player's level (or the level being travelled to) is ever
// dropped by the distance rules, whatever the draw-call governor has done to the draw distance: small chunks (props, shop fronts) used to stop at 0.6 x the shrunk distance (15 m on a phone). ?nonear = v22 rule.
const NEAR_KEEP = 28;
const SHELL_DIST = 110;  // metres the shell (structure only) is drawn to
// v27: structure must outlast every sightline, or a wall dissolves while the haze has hardly touched it (see-through platform ends, black passage
// ends). Desktop: longer than the longest straight view (Nankai platforms 172 m, Namba CITY passage 240 m). Phones keep SHELL_DIST, where the
// indoor haze has all but closed.
const SHELL_DESK = 200;  // exp2 fog is over 90 % there
const DESK_FLOOR = look('bake') ? 0.55 : 0.8;  // the draw-call governor's floor on desktop (props, shop fronts, signs): 0.8 only for ?look=off, the new look keeps its own
// chunk visibility states; rec.shown stays true only for FULL
const HIDDEN = 0, SHELL = 1, FULL = 2;
// structural arch materials: big opaque floor / wall / ceiling / column / light-panel surfaces. Matches floor_*,
// wall_*, ceiling_*, concrete_*, light_* plus arch_slab, arch_vault, arch_daylight, roof_deck. Left out on purpose:
// transparent or decal materials (ao_strip, arch_wear, glass_*), tactile_*, inlay_*, band_*, steel / stainless /
// aluminium trim, rubber, esc_* (escalator parts), arch_kit / arch_exit / arch_adbox (signs, small kit).
// v23: tactile_*, inlay_* and esc_comb (platform-edge dot line, floor inlays: opaque and coplanar with the floor, a handful of
// triangles each) join the shell, so the yellow edge line and floor patterns run out to the shell distance with the floor they sit on
// instead of stopping at the detail distance with the floor still drawn beyond them.
const SHELL_RE = /^(?:floor_|wall_|ceiling_|concrete_|light_|tactile_|inlay_|esc_comb$|sign_face$|arch_slab$|arch_vault$|arch_daylight$|roof_deck$)/;
const SHELL_RE_V22 = /^(?:floor_|wall_|ceiling_|concrete_|light_|arch_slab$|arch_vault$|arch_daylight$|roof_deck$)/;   // ?noshellx: the v22 list, for before / after checks

export class Visibility {
  constructor(ctx) {
    this.ctx = ctx;
    ctx.engine.ctx = ctx;
    this.frameMs = 16.7; this.gpuMs = 0;
    this._last = performance.now();
    this._slow = 0; this._fast = 0; this._drsCool = 0;
    this._gov = drsGovState(); this.govActive = false; this._cap = { held: 0 };
    this._bench = null;
    this.visibleLevels = new Set();
    this.stats = { total: 0, shown: 0, shell: 0, level: 0, dist: 0, frustum: 0, occluded: 0, opening: 0 };
    const P = ctx.params || params;
    this.shell = !P.has('noshell') && (look('bake') || !(ctx.engine.safe && !ctx.engine.mobile));   // v27: every tier (was phones only); not on a desktop recovering from a crash
    this.shellDist = !this.shell ? 0 : ctx.engine.mobile ? SHELL_DIST : SHELL_DESK;
    this._shellRe = P.has('noshellx') ? SHELL_RE_V22 : null;
    this._nearKeep = !P.has('nonear');
    this.fade = FADE_ON && !P.has('nofade');
    this._v24dist = !P.has('v23dist');
    this.dbgLate = null;   // test hook: a number replaces the measured late fraction (0 = "this phone is idle"); null = real signal
    this.lateF = 0; this._lateWarm = 0; this.lateOK = false; this._dTick = 0; this._dCalm = 0; this._dCool = 0; this._dLock = 0; this._dFails = 0; this._dUntil = 0;
    this.fadeD = [1e6, 1e6 + 1]; this.fadeS = [1e6, 1e6 + 1];
    this.shownChunks = 0; this._nChunks = 0;
    this.fan = new Float32Array(FAN);
    this._fanKey = { x: 1e9, z: 1e9, level: '' };
    this._frustum = new THREE.Frustum();
    this._pv = new THREE.Matrix4();
    this._sph = new THREE.Sphere();
    this._now = 0;
    this.enabled = !params.has('novis');
    this.partitionBlocks = !params.has('visleak');
  }

  init() {
    const t0 = performance.now();
    const { engine, world } = this.ctx;
    // structures of other systems that pass through indoor spaces (Nankai viaduct deck in Namba
    // CITY / Parks): removed once, before culling records are built
    try { this.intrusions = clipIntrusions(this.ctx); } catch (e) { console.warn('[render] intrusion clip failed', e); }
    this._maskLevels = {};
    this.openings = {};
    for (const lv of LEVEL_ORDER) {
      const g = world.grids[lv]; if (!g) continue;
      this._maskLevels[lv] = visFan.buildMasks(world, lv, this.partitionBlocks);
      // openings (voids, ramps) clustered on a coarse grid
      const seen = new Set(), pts = [];
      for (let cz = 0; cz < g.h; cz++) for (let cx = 0; cx < g.w; cx++) {
        const t = g.type[cz * g.w + cx];
        if (t !== CELL.VOID && t !== CELL.RAMP) continue;
        const kx = Math.floor((g.x0 + cx) / OPEN_CELL), kz = Math.floor((g.z0 + cz) / OPEN_CELL);
        const key = kx * 100003 + kz;
        if (seen.has(key)) continue; seen.add(key);
        pts.push((kx + 0.5) * OPEN_CELL, (kz + 0.5) * OPEN_CELL);
      }
      this.openings[lv] = pts;
    }
    this._collect();
    if (params.debug) this._debugEl();
    this.drsEnabled = !params.test || params.has('drs');
    this.autoQuality = !engine.qualityForced && !params.test;
    this.ctx.events.on && this.ctx.events.on('player:teleport', () => { this._fanKey.level = ''; this._tele = true; });
    console.log(`[render] visibility init ${(performance.now() - t0).toFixed(0)} ms, ${this._nChunks} chunks`);
  }

  // start a notch below full resolution on the heavy tiers: the governor ramps back up within a few
  // seconds on a strong GPU, and a weak one never sees a stuttering first minute
  onStart() {
    const { engine } = this.ctx;
    if (this.drsEnabled && (engine.qualityName === 'high' || engine.qualityName === 'ultra') && engine.quality.post) engine.setDRS(0.88);
  }

  _collect() {
    const { engine } = this.ctx;
    const old = this._recs || new Map();
    this._recs = new Map();
    this.chunks = {};
    let n = 0;
    for (const lv of LEVEL_ORDER) {
      const root = engine.levelRoot(lv); if (!root) continue;
      const list = [];
      root.traverse(o => {
        if (o === root || !o.userData || !o.userData.chunk) return;
        let rec = old.get(o);
        if (!rec) {
          const c = o.userData.chunk;
          const r = c.r || 40;
          rec = { g: o, level: lv, x: c.x, z: c.z, r, re: Math.min(r, r * 0.8 + 2), int: typeof o.name === 'string' && o.name.startsWith('shop:'), seen: -1e9, los: true, open: true, shown: true, state: FULL, hasShell: false, nk: -1 };
        }
        // v24: opt the chunk's materials into the dissolve (class from the same SHELL_RE the shell uses; shell wins when a material is in both)
        if (this.fade && rec.mk !== o.children.length) {
          rec.mk = o.children.length;
          const re = this._shellRe || SHELL_RE;
          // the declared (x, z, r) of a few chunks (platform boards and gantries) is smaller than the geometry in them, which would switch the part
          // that sticks out off while it is still inside its dissolve band: grow r to cover the real horizontal extent (the culling distance only)
          o.updateMatrixWorld(true);
          let need = rec.r;
          o.traverse(m => {
            if (!m.isMesh) return;
            const gg = m.geometry, bb = gg && (gg.boundingBox || (gg.computeBoundingBox(), gg.boundingBox));
            if (bb && !m.isInstancedMesh && !m.isSkinnedMesh) for (let k = 0; k < 4; k++) { _v.set(k & 1 ? bb.max.x : bb.min.x, 0, k & 2 ? bb.max.z : bb.min.z).applyMatrix4(m.matrixWorld); need = Math.max(need, Math.hypot(_v.x - rec.x, _v.z - rec.z)); }
          });
          if (need > rec.r) rec.r = Math.min(need, 400);
          const big = rec.r > FADE_BIG_R && this.shell;
          o.traverse(m => {
            if (!m.isMesh) return;
            const ms = Array.isArray(m.material) ? m.material : [m.material];
            for (const mat of ms) if (mat) markFade(mat, this.shell && !mat.transparent && re.test(mat.name || '') ? 'S' : big ? 'B' : 'D');
          });
        }
        if (this.shell && rec.nk !== o.children.length && typeof o.name === 'string' && (o.name.startsWith('arch') || o.name.startsWith('signage') || (this.fade && o.name.startsWith('transit')))) {
          rec.nk = o.children.length;
          for (const m of o.children) {
            if (!m.isMesh || m.userData.nbShell !== undefined) continue;
            const mat = m.material;
            m.userData.nbShell = !!(mat && !Array.isArray(mat) && !mat.transparent && (this._shellRe || SHELL_RE).test(mat.name || ''));
            if (m.userData.nbShell) rec.hasShell = true;
          }
        }
        if (rec.state !== FULL) this._setChunk(rec, rec.state, true); // pick up late children
        this._recs.set(o, rec); list.push(rec);
      });
      this.chunks[lv] = list; n += list.length;
    }
    this._nChunks = n;
    this._collectT = 2;
    this._fanKey.level = ''; // re-evaluate occlusion
  }

  // Culling is done with the layer mask of every object in the chunk (not
  // .visible): shops.js / props.js own the .visible flag of their groups for
  // their own distance logic, and we must not fight over it.
  // state: HIDDEN, SHELL (only nbShell meshes) or FULL; true / false mean FULL / HIDDEN
  _setChunk(rec, state, force) {
    const sv = state === true ? FULL : state === false ? HIDDEN : state;
    rec.state = sv; rec.shown = sv === FULL;
    rec.g.traverse(o => { if (sv === FULL || (sv === SHELL && o.userData && o.userData.nbShell)) o.layers.enable(0); else o.layers.disable(0); });
  }

  // ---- 2D visibility fan (js/render/visfan.js) -------------------------------
  _castFan(lv, ox, oz, maxD) {
    const g = this.ctx.world.grids[lv]; const m = this._maskLevels[lv];
    return !!(g && m) && visFan.castFan(g, m, ox, oz, maxD, this.fan);
  }
  _fanSees(rec, ox, oz) { return visFan.fanSees(this.fan, rec.x, rec.z, rec.re, ox, oz); }

  // can anything at (x, z) on another level be seen from here? The rule the chunks of that level follow (an opening between the floors nearby),
  // for things that are not chunks: a train on the platforms is 27k triangles, drawn through the ceiling of the shops below until v32
  sees(level, x, z, r) {
    if (!this.enabled || !this.visibleLevels || this._parks || level === this._own || level === this._dest) return true;
    if (!this.visibleLevels.has(level)) return false;
    const O = this._near || [];
    for (let k = 0; k < O.length; k += 3) { const dx = O[k] - x, dz = O[k + 1] - z, lim = r + (O[k + 2] > 1 ? 22 : 40); if (dx * dx + dz * dz < lim * lim) return true; }
    return false;
  }

  _linkedLevels(b, outdoorish) {
    const set = new Set();
    const i = LEVEL_ORDER.indexOf(b.level);
    set.add(b.level);
    if (i > 0) set.add(LEVEL_ORDER[i - 1]);
    if (i < LEVEL_ORDER.length - 1) set.add(LEVEL_ORDER[i + 1]);
    // own level +-1 only; +-2 only when a void / ramp to that level is near the camera (an atrium
    // looking two floors down), and every level above ground outdoors (see below)
    const O = this._near;
    if (O && !outdoorish) for (let k = 0; k < O.length; k += 3) if (O[k + 2] === 2) { for (const d of [-2, 2]) { const j = LEVEL_ORDER.indexOf(this._nearLv[k / 3]); if (j === i + d) set.add(LEVEL_ORDER[j]); } }
    if (outdoorish) for (const lv of LEVEL_ORDER) if (LEVELS[lv].y >= 0) set.add(lv);
    return set;
  }

  update(dt) {
    const { engine, player, world, lighting } = this.ctx;
    if (!player) return;
    this._now += dt;
    if ((this._collectT -= dt) <= 0) this._collect();
    const b = player.body;
    const cam = engine.camera;
    cam.updateMatrixWorld();
    const cp = cam.position;
    const own = b.level, ownI = LEVEL_ORDER.indexOf(own);
    const sp = world.spaceAt(own, b.x, b.z);
    const zone = sp ? sp.zone : (player.zone);
    const s = lighting && lighting.baked ? lighting.sample(own, b.x, b.z) : null;
    const outdoor = !!((sp && sp.outdoor) || (s && s.sky > 0.45));
    const parks = zone === 'parks' || zone === 'parksGarden' || (outdoor && LEVELS[own].y >= 6);
    const vis = this._linkedLevels(b, parks);
    // riding an escalator / stair: the level you are travelling to is drawn to the full own-level
    // distance from the moment you step on, so nothing pops in when the level swaps at the top
    const ramp = b.ramp >= 0 && world.layout ? world.layout.ramps[b.ramp] : null;
    const dest = ramp ? (ramp.upper === own ? ramp.lower : ramp.upper) : null;
    if (dest) vis.add(dest);
    this.visibleLevels = vis;
    this._own = own; this._dest = dest; this._parks = parks;
    // indoors the exp2 fog already swallows everything beyond ~130 m: draw less of it
    // draw-call governor: when the last frames needed more than the budget, pull the draw distance in
    // (farthest chunks first); creep back out when there is headroom. Budget is per quality tier.
    const nowMs = performance.now();
    // v24: with a lateness signal (frame cap, measured late fraction) the distance follows the frame times (see _distGovern); without it,
    // and under ?v23dist, the v23 call-count rule below
    if (this._v24dist && (this.lateOK || this.dbgLate != null)) this._distGovern(dt, engine);
    else if (nowMs - (this._callT || 0) > 400) {
      this._callT = nowMs;
      const budget = engine.quality.callBudget || 900, calls = engine.stats.calls || 0;
      const k = this.distScale || 1;
      this.distScale = calls > budget ? Math.max(engine.quality.distFloor || (engine.mobile ? 0.55 : DESK_FLOOR), k * (calls > budget * 1.3 ? 0.9 : 0.96)) : calls < budget * 0.75 ? Math.min(1, k + 0.02) : k;
      this._distTarget = this.distScale;
    }
    const dd = engine.quality.drawDist * (outdoor || parks ? 1 : 0.8) * (this.distScale || 1);
    this.dd = dd; // v17: effective draw distance this frame (read by lighting haze mode)
    const st = this.stats; st.total = 0; st.shown = 0; st.shell = 0; st.level = 0; st.dist = 0; st.frustum = 0; st.occluded = 0; st.opening = 0;
    const cull = this.enabled;
    // camera frustum
    this._pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this._frustum.setFromProjectionMatrix(this._pv);
    if (SIGHT) {
      const shut = parks && this.enabled && !this.noSight ? parkSight(vis, own, dest, cp, this._frustum) : 0;
      if (shut !== this._shut && this.ctx.exterior) { this._shut = shut; hideOpenAir(this.ctx.exterior, shut); }
      if (parks) { const k = [...vis].join(); if (k !== this._visKey) { this._visKey = k; this._fanKey.level = ''; } }      // a storey came into sight by a turn of the head: its chunks still carry the answer of an older place
    }
    // recompute the visibility fan / openings when the camera moved
    const fk = this._fanKey;
    const moved = Math.hypot(cp.x - fk.x, cp.z - fk.z) > 0.45 || fk.level !== own || fk.parks !== parks;
    if (cull && moved) {
      fk.x = cp.x; fk.z = cp.z; fk.level = own; fk.parks = parks;
      const useLOS = !outdoor && !parks && this._castFan(own, cp.x, cp.z, Math.max(dd, this.shellDist) + 20);
      this._los = useLOS;
      // nearby openings (own + neighbouring levels)
      const O = this._near || (this._near = []);
      O.length = 0;
      const NL = this._nearLv || (this._nearLv = []); NL.length = 0;
      for (let j = Math.max(0, ownI - 2); j <= Math.min(LEVEL_ORDER.length - 1, ownI + 2); j++) {
        const pts = this.openings[LEVEL_ORDER[j]]; if (!pts) continue;
        for (let k = 0; k < pts.length; k += 2) {
          const dx = pts[k] - cp.x, dz = pts[k + 1] - cp.z;
          if (dx * dx + dz * dz < 75 * 75) { O.push(pts[k], pts[k + 1], Math.abs(j - ownI)); NL.push(LEVEL_ORDER[j]); }
        }
      }
      // per-chunk occlusion
      for (const lv of vis) {
        const list = this.chunks[lv]; if (!list) continue;
        for (const rec of list) {
          if (lv === own) { rec.los = useLOS ? this._fanSees(rec, cp.x, cp.z) : true; rec.open = true; }
          else {
            rec.los = true;
            let ok = false;
            if (!parks) for (let k = 0; k < O.length; k += 3) {
              const dx = O[k] - rec.x, dz = O[k + 1] - rec.z;
              const lim = rec.re + (O[k + 2] > 1 ? 22 : 40);
              if (dx * dx + dz * dz < lim * lim) { ok = true; break; }
            } else ok = true;
            rec.open = ok;
          }
          if (rec.los && rec.open) rec.seen = this._now;
        }
      }
    }
    // v24: the dissolve bands. One limit per class for every level (the old 0.6 x for small chunks and for other levels would cut things
    // that are still visible in the band of the shared material). Ed also honours NEAR_KEEP, as the cull below always did.
    const fadeOn = this.fade;
    const Ed = Math.max(dd, this._nearKeep ? NEAR_KEEP : 0), Es = this.shell ? Math.max(this.shellDist, Ed) : Ed;
    if (fadeOn) {
      const bd = bandD(Ed), bs = bandS(Es);
      setFade('d', Ed - bd, Ed);
      setFade('s', Es - bs, Es);
      this.fadeD[0] = Ed - bd; this.fadeD[1] = Ed; this.fadeS[0] = Es - bs; this.fadeS[1] = Es;
    }
    // per-frame pass
    const frustum = this._frustum, sph = this._sph;
    for (const lv of LEVEL_ORDER) {
      const root = engine.levelRoot(lv); if (!root) continue;
      const list = this.chunks[lv] || [];
      st.total += list.length;
      const on = vis.has(lv);
      root.visible = on || !cull;
      if (!on && cull) { st.level += list.length; continue; }
      const ly = LEVELS[lv].y;
      const isOwn = lv === own;
      const lim = isOwn || lv === dest ? dd : dd * 0.6;
      for (const rec of list) {
        const g = rec.g;
        let state = FULL;
        if (cull) {
          const outdoorChunk = g.userData.nbOutdoor;
          const dx = rec.x - cp.x, dz = rec.z - cp.z, dy = (ly + 3) - cp.y;
          const d = Math.sqrt(dx * dx + dz * dz + dy * dy) - rec.r;
          // small chunks (shops, props, signs) stop reading earlier (v24 dissolve: no, see Ed)
          let l2 = fadeOn ? (rec.r > FADE_BIG_R && this.shell ? Es : Ed) + FADE_PAD : rec.r < 14 ? lim * 0.6 : lim;
          if (!fadeOn && this._nearKeep && (isOwn || lv === dest) && l2 < NEAR_KEEP) l2 = NEAR_KEEP;
          // beyond the detail distance a chunk with structural meshes drops to the shell state while inside shellDist
          // shop interiors (rec.int) are never hidden by distance here: world/shops.js shows and hides them (and fades them over time); frustum and occlusion still apply
          const far = rec.int && fadeOn ? false : d > l2;
          const sl = fadeOn ? Es + FADE_PAD : isOwn || lv === dest ? this.shellDist : this.shellDist * 0.6;
          if (far && !(this.shell && rec.hasShell && d <= sl)) { state = HIDDEN; st.dist++; }
          else {
            if (far) state = SHELL;
            if (!outdoorChunk) {
              sph.center.set(rec.x, ly + 3, rec.z); sph.radius = rec.r + 4;
              if (!frustum.intersectsSphere(sph)) { state = HIDDEN; st.frustum++; }
              else if (!(rec.los && rec.open) && this._now - rec.seen > HOLD) { state = HIDDEN; if (isOwn) st.occluded++; else st.opening++; }
            }
          }
        }
        if (rec.state !== state) this._setChunk(rec, state);
        if (state === FULL) st.shown++;
        else if (state === SHELL) st.shell++;
      }
    }
    this.shownChunks = st.shown;
    this._perf(dt);
  }

  // v24: draw distance from frame times. Called every frame while a lateness signal exists; acts every 0.4 s.
  //   too many calls (> DIST_CEIL x budget)  -> shrink, whatever the frame times say (the guard)
  //   late fraction > DIST_DOWN_AT          -> shrink one step (and lock growth for DIST_LOCK s, doubling when it repeats)
  //   resolution full, late < DIST_UP_BELOW for DIST_UP_HOLD s -> grow one step
  // distScale is the eased value actually used; _distTarget is what the rules move.
  _distGovern(dt, engine) {
    const q = engine.quality, budget = q.callBudget || 900, calls = engine.stats.calls || 0, floor = q.distFloor || 0.55;
    if (this._distTarget == null) this._distTarget = this.distScale || 1;
    this._dTick += dt; this._dCool -= dt; this._dLock -= dt;
    if (this._dTick >= 0.4) {
      const tk = this._dTick; this._dTick = 0;
      const late = this.dbgLate != null ? this.dbgLate : this.lateF;
      const full = this.dbgLate != null || engine.drs >= 0.999;
      let t = this._distTarget;
      if (calls > budget * DIST_CEIL) { t = Math.max(floor, t * (calls > budget * DIST_CEIL * 1.25 ? 0.9 : 0.96)); this._dCalm = 0; }
      else if (late > DIST_DOWN_AT) {
        this._dCalm = 0;
        if (this._dCool <= 0 && t > floor) {
          t = Math.max(floor, t - DIST_DOWN_STEP); this._dCool = DIST_DOWN_COOL;
          this._dFails = this._dLock > -60 ? this._dFails + 1 : 1;
          this._dLock = Math.min(DIST_LOCK_MAX, DIST_LOCK * Math.pow(2, Math.max(0, this._dFails - 1)));
        }
      } else if (late < DIST_UP_BELOW && full && calls < budget * DIST_CEIL * 0.92) {
        this._dCalm += tk;
        if (this._dCalm >= DIST_UP_HOLD && this._dLock <= 0 && t < 1) { t = Math.min(1, t + DIST_UP_STEP); this._dCalm = 0; }
      } else this._dCalm = 0;
      this._distTarget = t;
    }
    const cur = this.distScale || 1;
    this.distScale = cur + (this._distTarget - cur) * (1 - Math.exp(-dt * DIST_EASE));
  }

  // ---- performance governor ------------------------------------------------
  _perf() {
    const now = performance.now();
    const rawMs = now - this._last, ms = Math.min(100, rawMs); this._last = now;
    // v24: own late-fraction average (same definition as drsGovern's: an interval over GOV_LATE x the cap's period), kept for any capped device
    // so the distance governor works whether or not the GPU timer exists. A pause / hidden tab (> GOV_GAP) is ignored.
    {
      const eng = this.ctx.engine, Tp = eng.fpsCap > 0 ? 1000 / eng.fpsCap : 0;
      if (Tp > 0 && this.ctx.started && rawMs > 0 && rawMs <= GOV_GAP) {
        if (this._lateWarm < GOV_WARM) this._lateWarm += rawMs;
        else { this.lateF += ((rawMs > Tp * GOV_LATE ? 1 : 0) - this.lateF) * (1 - Math.exp(-rawMs / GOV_TAU)); this.lateOK = true; }
      }
    }
    this.frameMs += (ms - this.frameMs) * 0.05;
    const { engine } = this.ctx;
    this.gpuMs = engine.stats.gpuMs || 0;
    // thresholds below were tuned for 60 fps (16.7 ms); with engine.fpsCap the frame INTERVAL is the cap's
    // (frameMs and the benchmark are interval averages), so everything scales by T / 16.7
    const T = engine.fpsCap > 0 ? 1000 / engine.fpsCap : 1000 / 60, tk = T / (1000 / 60);
    if (this.drsEnabled && this.ctx.started) {
      this._drsCool -= ms / 1000;
      const gpu = engine.gpuTimerOK && this.gpuMs > 0 ? this.gpuMs : null;
      // v21: capped and no GPU time (iOS): the late-fraction governor decides. rawMs, not the 100 ms clamp: a hidden tab (this._last is stale
      // on return) shows up as one huge interval and is ignored by drsGovern, instead of looking like a 100 ms late frame.
      this.govActive = engine.fpsCap > 0 && gpu == null;
      if (this.govActive) {
        const act = drsGovern(this._gov, { ms: rawMs, T, drs: engine.drs });
        if (act === 'down') engine.setDRS(engine.drs - GOV_DOWN_STEP);
        else if (act === 'up') engine.setDRS(engine.drs + GOV_UP_STEP);
      } else {
      const over = gpu != null ? gpu > 13.5 * tk : this.frameMs > 18.2 * tk;
      const under = gpu != null ? gpu < 9.5 * tk : this.frameMs < 16.9 * tk;
      if (over) { this._slow += ms; this._fast = 0; } else if (under) { this._fast += ms; this._slow = 0; } else { this._slow = 0; this._fast = 0; }
      if (this._drsCool <= 0) {
        if (this._slow > 700) { engine.setDRS(engine.drs - 0.06); this._drsCool = 1.0; this._slow = 0; }
        else if (this._fast > (gpu != null ? 1500 : 4000) && engine.drs < 1) { engine.setDRS(engine.drs + 0.05); this._drsCool = gpu != null ? 1.0 : 3.0; this._fast = 0; }
      }
      }
    }
    // still under ~45 fps at the lowest resolution, in a big window: hold the canvas at the ceiling (engine.capPixels), once
    if (this.drsEnabled && this.ctx.started) {
      if (capGovern(this._cap, { ms: rawMs, slow: this.frameMs > 22 * tk, atMin: engine.drs <= (engine.quality.drsMin || 0.6) + 0.01 }) && engine.capPixels()) this._bench = null;   // judge the tier afresh
    }
    // auto quality: benchmark seconds 1.5..5.5 after start, up to 3 rounds
    if (this.autoQuality && this.ctx.started) {
      if (!this._bench) this._bench = { t: 0, sum: 0, n: 0, rounds: 0 };
      const B = this._bench;
      B.t += ms / 1000;
      if (B.t > 1.5) { B.sum += ms; B.n++; }
      if (B.t > 5.5 && B.n > 30) {
        const avg = B.sum / B.n;
        const atMin = engine.drs <= (engine.quality.drsMin || 0.6) + 0.01;
        const i = QUALITY_ORDER.indexOf(engine.qualityName);
        if (avg > 24 * tk && i > 0 && (atMin || avg > 34 * tk)) {
          if (engine.capPixels()) { this._bench = null; return; }   // fewer pixels first, a plainer look only if that is not enough
          console.log(`[render] auto quality: ${avg.toFixed(1)} ms/frame → ${QUALITY_ORDER[i - 1]}`);
          engine.setQuality(QUALITY_ORDER[i - 1]);
        }
        B.rounds++; B.t = 0; B.sum = 0; B.n = 0;
        if (B.rounds >= 3) this.autoQuality = false;
      }
    }
  }

  _debugEl() {
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;right:8px;top:8px;font:11px/1.35 ui-monospace,monospace;color:#9cf;background:rgba(0,0,0,.6);padding:6px 8px;z-index:99;white-space:pre;pointer-events:none';
    document.body.appendChild(el);
    setInterval(() => {
      const { engine, lighting, post } = this.ctx;
      const i = engine.renderer.info, st = this.stats;
      el.textContent =
        `RENDER ${engine.qualityName}  drs ${engine.drs.toFixed(2)}${this.govActive ? `  pr ${(engine.basePR * engine.drs).toFixed(2)}  lateF ${this._gov.lateF.toFixed(2)}` : ''}  frame ${this.frameMs.toFixed(1)}ms  gpu ${engine.gpuTimerOK ? this.gpuMs.toFixed(1) + 'ms' : 'n/a'}\n` +
        `scene calls ${engine.stats.calls}  tris ${(engine.stats.tris / 1000).toFixed(0)}k  progs ${i.programs ? i.programs.length : '?'}  tex ${i.memory.textures}  geo ${i.memory.geometries}\n` +
        `levels ${[...this.visibleLevels].join(',')}  chunks ${st.shown}+${st.shell}shell/${st.total}  cull: lvl ${st.level} dist ${st.dist} frustum ${st.frustum} occl ${st.occluded} open ${st.opening}\n` +
        (lighting ? `mood ${lighting.mood}  fixtures ${lighting.stats.lights} (${lighting.stats.fallback} fallback)  atlas ${lighting.stats.atlas}  bake ${lighting.stats.bakeMs}ms\n` : '') +
        (post ? `EV ${post.ev.toFixed(2)} → ${post.evTarget.toFixed(2)}  post ${post.enabled ? post.costModel() : 'off'}` : '');
    }, 300);
  }
}
