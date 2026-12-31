// =============================================================================
// Wayfinding signage — back-lit hanging signs, exit signs, escalator-mouth
// signs, gate boards, platform name boards, floor guide maps, facility signs,
// street entrance boxes.
//
// TRUTHFUL BY CONSTRUCTION: placements come from the layout (openings between
// spaces, corridor runs, ramp mouths, gate lines, exits) and every arrow is
// the first bearing of the true shortest path, computed by descending the nav
// flow field ~18 m from where you stand reading the sign (see
// ui/phone/routes.js). Ambiguity comes from reality: rival operators listing
// different things in different styles, four stations called "なんば", signs
// that send you up a level, exits that loop back to the street.
//
// Pipeline
//   init()   (build phase, before nav): choose placements, declare lights and
//            obstacles, set up one viewer per readable face (~0.4 s).
//   start()  (non-blocking; kicked by the phone's init or our first update):
//            one shared flow field per DESTINATION (not per sign) on ctx.nav,
//            each sign face descends it; compose contents; draw every face
//            once into a few canvas atlases; batch geometry per (level, 48 m
//            chunk, material). Sliced with macrotask yields (~25 ms) so loading
//            and the first frames never stall. ready() resolves when done.
//
// API: ctx.signage.ready() → Promise; ctx.signage.signs (placements+content);
//      ctx.signage.facilities (toilets/lockers built here, for the phone).
// =============================================================================
import * as THREE from 'three';
import { GeoBatch } from '../render/geobatch.js?v=1cbbb27';
import { CELL } from './world.js?v=1cbbb27';
import { LAYOUT, LEVELS, LEVEL_ORDER, ZONES, rampEnds } from './layout.js?v=1cbbb27';
import { rng, hash } from '../core/rng.js?v=1cbbb27';
import { businessBySlot } from './directory.js?v=1cbbb27';
import { LINES, DESTINATIONS, EXIT_INFO, FACILITIES, FACILITY_INFO, PLATFORM_BOARDS, NANKAI_TRACKS, ZONE_OPERATOR, walkStreet } from '../ui/phone/places.js?v=1cbbb27';
import { computeDirections, STRIDE } from '../ui/phone/routes.js?v=1cbbb27';
import { drawFloor, THEMES } from '../ui/phone/maprender.js?v=1cbbb27';
import { lcanvas } from '../render/canvasres.js?v=1cbbb27';
import { FloorGuides } from './floorguide.js?v=1cbbb27';

const CHUNK = 48;
// font sizes are quantised (2 px steps above 14 px) so the glyph cache is reused
const qpx = (px) => px > 14 ? Math.round(px / 2) * 2 : Math.max(6, Math.round(px));
const JA = (px, w = 700) => `${w} ${qpx(px)}px "Noto Sans JP", "Hiragino Sans", "Yu Gothic", "Meiryo", sans-serif`;
const EN = (px, w = 600) => `${w} ${qpx(px)}px Inter, "Helvetica Neue", Arial, "Noto Sans JP", sans-serif`;
// The printed face of a board lies 3 mm in front of its dark housing. With the camera's near plane at 5 cm one step of the 24-bit depth buffer is 3 mm at
// 50 m, so from about 30 m the housing won pixels at random and the face tore into flickering streaks. The bias (in depth steps, so it grows with the
// distance as the error does) keeps the face in front; 4 steps were enough in every view measured, 8 leaves a margin. Phones tear the same way (56 to 29 m), so it is on everywhere.
const faceMat = (tex) => {
  const m = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1.35, 1.35, 1.35) }); m.name = 'sign_face';
  m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -8;
  return m;
};
// v26: one LETTER SIZE for every board (R2). The English line is 0.45 m tall (em) whatever the height of the board: 10 CSS px from 12 m on a phone
// (focal length 270 px at 852 x 393). A board that is 0.7 to 0.8 m tall gives the English more of its height and the Japanese the rest.
const EN_M = 0.45;
const tyOf = (h) => { const en = Math.min(0.64, Math.max(0.40, EN_M / h)), ja = Math.min(0.40, 0.90 - en); return { ja, en, jaY: 0.04 + ja * 0.55, enY: 0.99 - en * 0.62 }; };
const SECOND_K = 0.72, MIN_K = 0.6, SQUEEZE = 0.82;     // secondary blocks on a sign are drawn at this fraction of the primary block (uniform scale)
const _mcache = new Map();
function measW(g, text) {
  const k = g.font + '|' + text;
  let w = _mcache.get(k);
  if (w === undefined) { w = g.measureText(text).width; _mcache.set(k, w); }
  return w;
}

const LOWER_KINDS = new Set(['floor', 'facility', 'toilet', 'locker', 'taxi', 'exit', 'platform', 'trip']);
const RULE_COLOR = { city: '#1f6fb8', parks: '#5c9e3f', takashimaya: '#1d4a33', walk: '#d9a400' };
// Operator sign families (different companies, different styles).
const STYLES = {
  metro:  { bg: '#1c1e21', fg: '#ffffff', fg2: '#b9bec5', div: '#474b52', arrow: '#ffffff', exitBg: '#ffd400', exitFg: '#141414', frame: 'steel_dark' },
  // v26: colours from the photos. Nankai 3F: the renovated dark green boards with big track numbers; Nankai 1F / 2F and Namba CITY: white light boxes, black type, a thin
  // rule in the colour of the place under the Japanese; Namba Parks: the blue of its entrance boards (the old brown vanished on the brown stone).
  nankai: { bg: '#071a17', fg: '#ffffff', fg2: '#c9d8d3', div: '#3f665d', arrow: '#ffffff', exitBg: '#ffd400', exitFg: '#141414', frame: 'steel_dark' },
  nankaiW: { bg: '#f7f7f4', fg: '#101418', fg2: '#2f363e', div: '#b9bec4', arrow: '#101418', exitBg: '#ffd400', exitFg: '#141414', rule: true, frame: 'steel_dark' },
  walk:   { bg: '#f5f0e2', fg: '#1c1712', fg2: '#40382f', div: '#c9bca2', arrow: '#1c1712', exitBg: '#ffd400', exitFg: '#141414', accentPos: 'left', frame: 'steel_dark' },
  city:   { bg: '#f7f7f4', fg: '#101418', fg2: '#2f363e', div: '#b9bec4', arrow: '#101418', exitBg: '#ffd400', exitFg: '#141414', rule: true, frame: 'steel_dark' },
  // (both darker here than in the photo: the panels are lit x1.35 and tone-mapped, which lifts them; the white on them must stay 4.5:1)
  parks:  { bg: '#0d3157', fg: '#ffffff', fg2: '#dbe8f3', div: '#4d82b0', arrow: '#ffffff', exitBg: '#ffd400', exitFg: '#141414', frame: 'aluminium', lower: true },
  taka:   { bg: '#163424', fg: '#f0e4bf', fg2: '#c0b287', div: '#3a5848', arrow: '#f0e4bf', exitBg: '#ffd400', exitFg: '#141414', frame: 'steel_dark' },
};

// v27: floor guides. Each names a WALL near an escalator, an entrance or a junction and the way the board faces: the side wall of the shops at a cross aisle
// or a court, which the walkers look at as they come, with the board out of their way. The exact spot is found and checked by FloorGuides._site() (floor,
// openings, railings, landings, clear passage, things already on the wall); a guide with no such place is not installed.
const FLOOR_GUIDE_SPECS = [
  { level: 'B1', bld: 'city', x: 7.2, z: 50, nx: 0, nz: 1 },         // court, faces the people riding down from 1F
  { level: '1F', bld: 'city', x: 7.2, z: 86, nx: 0, nz: -1 },        // court, faces the people stepping off from B1
  { level: '1F', bld: 'city', x: 7.2, z: 136, nx: 0, nz: -1 },       // cross aisle behind the escalators to 2F
  { level: '2F', bld: 'city', x: 7.2, z: 26, nx: 0, nz: -1, mapZ: 72 },        // cross aisle, on the way from Nankai to Parks
  { level: '3F', bld: 'nankai', area: true, x: -16, z: -92, nx: 0, nz: 1, reach: 30 },      // back wall of the concourse, opposite the Central Gate
  { level: '2F', bld: 'nankai', area: true, x: -7.5, z: -60, nx: 0, nz: -1, mapX: -6, fill: 0.78 },      // beside the way into Namba CITY
  { level: '2F', bld: 'parks', x: 6.4, z: 214, nx: 0, nz: -1 },      // hall, straight ahead from the bridge
  { level: '3F', bld: 'parks', x: 6.4, z: 242, nx: 0, nz: -1 }, { level: '4F', bld: 'parks', x: 6.4, z: 282, nx: 0, nz: -1 }, { level: '5F', bld: 'parks', x: 6.4, z: 282, nx: 0, nz: -1 },      // aisles to the canyon bridges
  { level: '6F', bld: 'parks', x: 6.4, z: 332, nx: 0, nz: -1 }, { level: '7F', bld: 'parks', x: 6.4, z: 358, nx: 0, nz: -1 },      // aisles to the sky corridors
];

// v23: the Parks restaurant floors were on no sign at all (the Parks landings only pointed back to Nankai / Namba CITY).
// A sign-only destination, shown on Parks signs: same words as the floor guide ("Restaurants レストラン 6F–8F").
const EXTRA_DESTS = [
  { id: 'dining', kind: 'floor', ja: 'レストラン 6F–8F', en: 'Restaurants 6F–8F', tier: 1, ops: ['parks'], only: ['parks'],
    goals: [['6F', -1, 312], ['6F', -1, 340]], level: '6F', lvlTarget: '6F' },
];


// v23 (signs2): hand-placed WAY SIGNS, the overhead signs a visitor needs at the places where the automatic ones were silent
// (platform, the concourse after the gates, the 2F corridor, the Parks landings, 6F, the way back). Each lists destination ids
// (face 1 = read walking away from the sign's `n` side, back = face 2); the ARROWS and level tags are still the true first
// bearing of the nav route (computed per face like every other sign), so a sign can never point the wrong way: a destination
// that lies behind the reader is dropped from that face. `lm` is the name Aya uses when one is in a photo.
const MANUAL_DESTS = [
  { id: 'gatex', kind: 'gatex', ja: '中央改札口', en: 'Central Gate', manual: true, tier: 1, ops: ['nankai'], level: '3F', goals: [['3F', -42, -64], ['3F', -30, -64], ['3F', -16, -64], ['3F', 0, -64], ['3F', 8, -64]] },
  { id: 'nkgate', kind: 'floor', ja: '南海線 中央改札口', en: 'Nankai Line · Central Gate', manual: true, tier: 1, ops: ['nankai'], level: '3F', goals: [['3F', -42, -64], ['3F', -30, -64], ['3F', -16, -64], ['3F', 0, -64], ['3F', 8, -64]] },
  // the same gate seen from the free side (the nav field of the platform side does not enter through a gate)
  { id: 'nkgate', kind: 'floor', ja: '南海線 中央改札口', en: 'Nankai Line · Central Gate', manual: true, tier: 1, ops: ['nankai'], level: '3F', lvlTarget: '3F', goals: [['3F', -42, -70], ['3F', -30, -70], ['3F', -16, -70], ['3F', 0, -70], ['3F', 8, -70]] },
  // Operator boards never name a single shop and never take their goal from one: the Parks boards lead to the places of the building
  // (Canyon Street, Parks Garden) and to the station next door. v26 R1: Canyon Street is the canyon floor itself, and it stops being named once you stand in it.
  // `escVia` puts a place first on the Parks escalator boards whose ride leads down to it.
  Object.assign({ id: 'nkstn', kind: 'area', manual: true, escVia: true, escZones: ['parks'], tier: 1, ops: ['parks'], level: '3F',
    ja: '南海なんば駅', en: 'Nankai Namba Station', lvlTarget: '2F', goals: [['3F', -42, -70], ['3F', -30, -70], ['3F', -16, -70], ['3F', 0, -70], ['3F', 8, -70]] }),
  { id: 'canyon', kind: 'area', manual: true, escVia: true, escZones: ['parks'], tier: 1, ops: ['parks'], level: '2F', lvlTarget: '2F', ja: 'キャニオンストリート', en: 'Canyon Street', goals: [['2F', 33, 226], ['2F', 31, 240]] },
  { id: 'garden', kind: 'area', manual: true, tier: 1, ops: ['parks'], level: '3F', lvlTarget: '3F', ja: 'パークスガーデン', en: 'Parks Garden', goals: [['3F', 62, 222]] },
];
// the list: platform signs are generated (all four islands); the rest are placed by hand. n = the direction the face-1 reader
// comes from (the sign's normal points at the reader): (0,1) = read walking north (-z), (0,-1) south, (-1,0) east, (1,0) west.
// (the existing 'nankai' field enters the paid area, so the bearing from outside the gates is the true one: through the gate)
const _NKG = ['nankai', { ja: '南海線 中央改札口', en: 'Nankai Line · Central Gate', key: 'gate', kind: 'floor' }];
// v26: a board without `op` takes the style of the zone it hangs in (R6: no Metro black inside Namba CITY). The Nankai platforms are in TRACK_BOARDS.
const _corr = [];
// v27: every 58 m (was 29): one straight corridor, and from each board the next one repeated it on the same sightline
for (const z of [-34, 24, 82, 154, 198]) _corr.push({ level: '2F', x: 0, z, nx: 0, nz: -1, h: 1.1, maxW: 8.4, dests: ['parks', 'midosuji'], back: ['midosuji', _NKG], lm: 'the overhead signs' });
const WAY_SIGNS = [
  ..._corr,
  // at the train doors: over the platform edge facing across the platform ("<- 出口 Exit"), read by whoever steps out of a train on either side
  ...[-42.5, -25.5, -8.5, 8.5].map(xc => ({ level: '3F', x: xc + 2.7, z: 22, nx: -1, nz: 0, h: 0.9, maxW: 4.6, dests: ['gatex'], back: ['gatex'], lm: 'the exit sign' })),
  // 3F concourse after the Central Gate: towards the escalator down (and the way back to the gate)
  { level: '3F', x: -9, z: -75, nx: 0, nz: 1, h: 1.1, maxW: 7.4, dests: ['parks', 'city', 'midosuji'], back: [_NKG], lm: 'the big overhead sign' },
  { level: '3F', x: 5, z: -84, nx: -1, nz: 0, h: 1.1, maxW: 8.4, dests: ['parks', 'city'], back: [_NKG], lm: 'the big overhead sign' },
  // Nankai 2F hall: towards the corridor
  { level: '2F', x: 1.5, z: -62, nx: 0, nz: -1, h: 1.1, maxW: 8.4, dests: ['parks', 'city'], back: [_NKG], lm: 'the big overhead sign' },
  // Parks 2F: the hall, the corner of the canyon passage, the mouth of the passage (r3: it hung 3.5 m inside, where the corner of the canyon wall cut it off for everyone who did not stand straight in front), and the mouth of the hall on the canyon side. v27: the two boards on poles that stood on the
  // canyon paving are gone: an operator hangs the board under the soffit of the way in, and the passage board already says what the second one said
  { level: '2F', x: 5, z: 207, nx: -1, nz: 0, h: 1.1, maxW: 6.4, dests: ['canyon', 'garden'], back: ['midosuji', _NKG], lm: 'the hall sign' },
  { level: '2F', x: 1.5, z: 240.5, nx: 0, nz: -1, h: 1.1, maxW: 6, dests: ['canyon', 'garden'], back: ['midosuji', _NKG], lm: 'the corner sign' },
  { level: '2F', x: 23.4, z: 239, nx: -1, nz: 0, h: 1.1, maxW: 5.4, dests: ['canyon', 'garden'], back: ['midosuji', _NKG], lm: 'the passage sign' },
  { level: '2F', x: 30, z: 212.4, nx: 0, nz: 1, h: 1.1, maxW: 8.4, dests: ['midosuji', _NKG], back: ['garden'], lm: 'the canyon sign' },
  // Parks 6F, 10 m past the escalator: the restaurants ahead / the station behind (east of the middle: the shops' own blades on the west side stay in view)
  { level: '6F', x: 1.2, z: 304, nx: 0, nz: -1, h: 1.1, maxW: 5.8, dests: [['dining', { ja: 'レストラン', en: 'Restaurants', key: 'din6' }]], back: ['nkstn'], lm: 'the restaurants sign' },
  // B1 from the escalator foot to the Midosuji south gate
  { level: 'B1', x: 0, z: 8, nx: 0, nz: 1, h: 1.1, maxW: 8.4, dests: ['midosuji', 'sennichimae'], back: ['parks'], lm: 'the Midosuji sign' },
  { level: 'B1', x: -13.5, z: -48, nx: 0, nz: 1, h: 1.1, maxW: 8.4, dests: ['midosuji', 'sennichimae'], back: ['city'], lm: 'the Midosuji sign' },
  // r2: ten metres and more from the green exit signs of the passage (x -15, -45, -75), which hung in front of the letters, (7 m for the first) and clear of the last column (-26.5)
  { level: 'B1', x: -38, z: -54.5, nx: 1, nz: 0, h: 0.7, maxW: 8.4, dests: ['midosuji', 'sennichimae'], back: ['nankai', 'city'], lm: 'the passage sign' },
  { level: 'B1', x: -63.6, z: -53, nx: 1, nz: 0, h: 0.7, maxW: 8.4, dests: ['midosuji', 'sennichimae'], back: ['nankai', 'city'], lm: 'the passage sign' },
  { level: 'B1', x: -91, z: -54, nx: 1, nz: 0, h: 1.0, maxW: 8.4, dests: ['midosuji', 'yotsubashi'], back: ['nankai', 'city'], lm: 'the passage sign' },
];

// v26 F1: TRACK BOARDS. The run ends by boarding Track 2, so which side is which is said at every step of the descent, the way the real
// Midosuji concourse does it: one long black board naming BOTH directions with their track numbers. The halves are laid out from the
// real track positions as the reader of each face sees them (never typed left / right here), only the arrow's meaning is per mode:
//   gate   before the gates: both tracks are straight ahead (up arrows)
//   mouth  over the escalator down: down-left / down-right, the side each track is on at the bottom
//   across over the platform: left / right; both faces
//   edge   along a platform edge, facing the platform: the one track you are standing at
// `back` = what the other face says to people walking out (way-sign destination ids).
const TRACK_BOARDS = [
  // centred on the bay between the two concourse columns (x -119.5 / -111.5), which would cover a board centred on the gate line
  { line: 'midosuji', mode: 'gate', level: 'B1', x: -115.5, z: -77.5, nx: 0, nz: 1, h: 1.1, back: ['nankai', 'city'] },      // in front of the red header over the gate line (arch/terminal.js lineHeader, z -79.1): behind it the header cut off the upper line
  { line: 'midosuji', mode: 'gate', level: 'B1', x: -115.5, z: -180, nx: 0, nz: -1, h: 1.1, single: true },      // r2: plain back: the departure board 2 m behind it hides that face from inside the gates
  // the south bank only: at the north one the departure board (z -178) hangs in front of this spot and names both tracks itself. Plain back: the gate board 6 m on says it
  // r2: over the first steps, not at their edge: from 12 m the gate board 6.6 m in front covered half of it
  { line: 'midosuji', mode: 'mouth', level: 'B1', x: -117, z: -94, nx: 0, nz: 1, h: 1.1 },
  // at the foot of each bank, read all the way down the escalator: half a metre in front of the escalator sign, whose plain back hid the next board from the stairs
  { line: 'midosuji', mode: 'across', level: 'B2', x: -115.5, z: -104.9, nx: 0, nz: 1, h: 1.1, ride: 'esc_m_s', back: ['nankai', 'city'] },      // v39: ride: the back, read from the platform, says where this bank goes up to
  { line: 'midosuji', mode: 'across', level: 'B2', x: -115.5, z: -155.1, nx: 0, nz: -1, h: 1.1, ride: 'esc_m_n', back: ['nankai', 'city'] },
  // r2: the platform columns stand at x -118.5 every 8 m. 1.7 m east of the middle and at least 2.9 m from a column (and 4.6 m from a departure board),
  // no letter or arrow is behind one for a reader on the centre line 8-16 m away (-147: no column within 23 m)
  ...[[-114.2, -79.5], [-114.1, -111.6], [-114.2, -129], [-115.5, -147], [-114.2, -183.3]].map(([x, z]) => ({ line: 'midosuji', mode: 'across', level: 'B2', x, z, nx: 0, nz: 1, h: 1.1 })),
  ...[-72, -119.5, -143, -190].flatMap(z => [
    { line: 'midosuji', mode: 'edge', track: 1, level: 'B2', x: -121.2, z, nx: 1, nz: 0, h: 0.8 },
    { line: 'midosuji', mode: 'edge', track: 2, level: 'B2', x: -110.8, z, nx: -1, nz: 0, h: 0.8 }]),
  { line: 'sennichimae', mode: 'mouth', level: 'B1', x: 56.6, z: -193, nx: -1, nz: 0, h: 0.9, back: ['walk', 'midosuji'] },
  // r2: half way between two columns (z -196.5, every 8 m), 1.7 m off the middle line towards track side; 92.5, not 84.5: that one hid the escalator board at 75.4 from 16 m
  ...[40.5, 92.5, 108.5, 132.5].map(x => ({ line: 'sennichimae', mode: 'across', level: 'B2', x, z: -192.3, nx: 1, nz: 0, h: 1.05, maxW: 8.6 })),
  // the four Nankai platforms: walking in, the two tracks (the renovated boards: a big number each side); walking out, the yellow way to the gate.
  // r2: the platform columns stand on the centre line every 12 m, so whoever walks there always has one ahead. The boards hang on the centre line half way
  // between two columns (z -40 + 12 k) and leave NK_GAP metres free in their middle: from 8 m or more a column covers the gap and nothing else, from both sides
  // (they hung 2 m sideways, 1.3 m out over the track, with the column across the letters). z -52 and -4 carry the departure boards above them (transit.js).
  ...[1, 2, 3, 4].flatMap(i => [-52, -28, -4, 32, 56].map(z => ({ line: 'nankai', plat: `nk_plat_${i}`, mode: z < -50 ? 'head' : 'across', level: '3F', x: -59.5 + i * 17, z, nx: 0, nz: -1, h: 1.0, maxW: 7.2, back: ['gatex'] }))),
];
// v26: the Midosuji gate-name boards hang one bay beside the track board, on the side the walkers come from
const GATE_SHIFT = { g_m_south: [8.6, 2.5], g_m_north: [-7.4, 0] };
const ESC_SHIFT = { '6F|-2|316.6': 1.4 };      // r2: seen from the escalator foot this board hid the name blade of the restaurant beside it
const WALL_GAP = 0.3;      // metres of air between the end of a hung board and the wall
// v39: the two floors on an escalator board, as shares of its height. The floor it takes you to is the big one, with the arrow; the floor you stand on is a
// tile of its own at one end, in the opposite colours under the red 現在地 HERE of the floor guides, and never has an arrow.
const ESC_TO = 0.78, ESC_HERE = 0.58;
const TRACK_BANKS = new Set(['esc_m_n', 'esc_m_s', 'esc_s']);
const NK_GAP = 1.84;
const HUNG = new Set(['hang', 'way', 'gate', 'exitHang', 'esc', 'dirs']);      // the overhead boards
const TRACK_ARROW = { gate: 0, head: 0, mouth: 135, across: 90 };

const WAY_FALLBACK = { metro: ['midosuji', 'nankai'], city: ['midosuji', 'nankai', 'parks'], nankaiW: ['nankai', 'midosuji'], parks: ['nkstn', 'midosuji'] };

const PRIORITY = { gate: 10, esc: 8, exitHang: 7, end: 5, side: 4, hall: 3, interval: 2, column: 1 };

function isOpenCell(world, level, x, z) {
  const g = world.grids[level]; if (!g) return false;
  const i = g.cellOf(x, z); if (i < 0) return false;
  const t = g.type[i];
  if (t === CELL.RAMP || t === CELL.VOID) return true;
  if (t !== CELL.WALK) return false;
  const sp = LAYOUT.spaces[g.space[i]];
  return sp.kind !== 'room';
}
function walkCell(world, level, x, z) {
  const g = world.grids[level]; if (!g) return null;
  const i = g.cellOf(x, z); if (i < 0) return null;
  if (g.type[i] !== CELL.WALK) return null;
  return LAYOUT.spaces[g.space[i]];
}
function rectOf(s) {
  if (s.rect) return s.rect;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of s.poly) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
  return [x0, z0, x1, z1];
}
function corridorAxis(s) {
  const [x0, z0, x1, z1] = rectOf(s);
  const w = x1 - x0, d = z1 - z0;
  if (w >= d * 1.7) return 'x';
  if (d >= w * 1.7) return 'z';
  return null;
}
const withTimeout = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]);

// ---------------------------------------------------------------------------
// Atlas: shelf-packed canvas pages
// ---------------------------------------------------------------------------
class Atlas {
  // v25: `later` = the size of the pages after the second (the third page of the sign atlas is a 1536 px page, not 2048)
  constructor(size, later) { this.size = size; this.later = later || size; this.pages = []; }
  _page() {
    const size = this.pages.length < 2 ? this.size : this.later;
    const c = lcanvas(size, size, 'sign');     // v11.1: fewer real px on mobile (drawing space unchanged)
    const g = c.getContext('2d');
    const p = { canvas: c, g, shelves: [], top: 0, size };
    this.pages.push(p); return p;
  }
  alloc(w, h) {
    w = Math.ceil(w) + 4; h = Math.ceil(h) + 4;
    if (w > this.size) w = this.size;
    for (const p of this.pages) {
      for (const s of p.shelves) if (h <= s.h && s.h <= h * 1.35 && s.x + w <= p.size) { const r = { page: p, x: s.x + 2, y: s.y + 2, w: w - 4, h: h - 4 }; s.x += w; return r; }
      if (p.top + h <= p.size) { const s = { y: p.top, h, x: w }; p.shelves.push(s); p.top += h; return { page: p, x: 2, y: s.y + 2, w: w - 4, h: h - 4 }; }
    }
    const p = this._page();
    const s = { y: 0, h, x: w }; p.shelves.push(s); p.top = h;
    return { page: p, x: 2, y: 2, w: w - 4, h: h - 4 };
  }
}

// ---------------------------------------------------------------------------
// Drawing primitives
// ---------------------------------------------------------------------------
function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
}
// arrow pointing at `deg` (0 = up/ahead, 90 = right), centred in a box of size s
function drawArrow(g, cx, cy, s, deg, color) {
  g.save(); g.translate(cx, cy); g.rotate(deg * Math.PI / 180);
  const L = s * 0.92, hw = s * 0.42, sw = s * 0.14, hl = s * 0.44;
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(0, -L / 2); g.lineTo(hw, -L / 2 + hl); g.lineTo(sw, -L / 2 + hl); g.lineTo(sw, L / 2);
  g.lineTo(-sw, L / 2); g.lineTo(-sw, -L / 2 + hl); g.lineTo(-hw, -L / 2 + hl); g.closePath(); g.fill();
  g.restore();
}
function lineBadge(g, line, cx, cy, r) {
  const L = LINES[line]; if (!L) return;
  g.save();
  if (L.shape === 'circle') {
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = L.color; g.beginPath(); g.arc(cx, cy, r * 0.86, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ffffff'; g.font = EN(r * 1.22, 800); g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(L.letter, cx, cy + r * 0.06);
  } else {
    g.fillStyle = L.color; rr(g, cx - r, cy - r, r * 2, r * 2, r * 0.3); g.fill();
    g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const t = L.letter;
    g.font = /[^\x00-\x7f]/.test(t) ? JA(r * (t.length > 1 ? 0.78 : 1.2), 900) : EN(r * (t.length > 1 ? 0.95 : 1.2), 800);
    g.fillText(t, cx, cy + r * 0.05);
  }
  g.restore();
}
function picto(g, kind, cx, cy, s, fg, bg) {
  g.save(); g.translate(cx, cy);
  if (bg) { g.fillStyle = bg; rr(g, -s / 2, -s / 2, s, s, s * 0.12); g.fill(); }
  g.fillStyle = fg; g.strokeStyle = fg;
  const k = s / 100;
  const person = (ox, skirt) => {
    g.beginPath(); g.arc(ox, -26 * k, 8 * k, 0, Math.PI * 2); g.fill();
    if (skirt) { g.beginPath(); g.moveTo(ox - 6 * k, -15 * k); g.lineTo(ox + 6 * k, -15 * k); g.lineTo(ox + 14 * k, 14 * k); g.lineTo(ox - 14 * k, 14 * k); g.closePath(); g.fill(); g.fillRect(ox - 6 * k, 14 * k, 4 * k, 22 * k); g.fillRect(ox + 2 * k, 14 * k, 4 * k, 22 * k); }
    else { rr(g, ox - 10 * k, -15 * k, 20 * k, 28 * k, 4 * k); g.fill(); g.fillRect(ox - 9 * k, 10 * k, 7 * k, 26 * k); g.fillRect(ox + 2 * k, 10 * k, 7 * k, 26 * k); }
  };
  if (kind === 'toilet') {
    person(-20 * k, false); person(20 * k, true);
    g.fillRect(-1.5 * k, -36 * k, 3 * k, 72 * k);
  } else if (kind === 'locker') {
    g.lineWidth = 5 * k; g.strokeRect(-30 * k, -34 * k, 60 * k, 68 * k);
    g.beginPath(); g.moveTo(0, -34 * k); g.lineTo(0, 34 * k); g.moveTo(-30 * k, 0); g.lineTo(30 * k, 0); g.stroke();
    g.beginPath(); g.arc(-10 * k, -17 * k, 4 * k, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(20 * k, -17 * k, 4 * k, 0, Math.PI * 2); g.fill();
  } else if (kind === 'taxi') {
    rr(g, -36 * k, -4 * k, 72 * k, 24 * k, 6 * k); g.fill();
    g.beginPath(); g.moveTo(-22 * k, -4 * k); g.lineTo(-14 * k, -22 * k); g.lineTo(14 * k, -22 * k); g.lineTo(22 * k, -4 * k); g.closePath(); g.fill();
    g.fillRect(-8 * k, -32 * k, 16 * k, 8 * k);
    g.fillStyle = bg || '#000'; g.beginPath(); g.arc(-20 * k, 22 * k, 8 * k, 0, Math.PI * 2); g.arc(20 * k, 22 * k, 8 * k, 0, Math.PI * 2); g.fill();
    g.fillStyle = fg; g.beginPath(); g.arc(-20 * k, 22 * k, 5 * k, 0, Math.PI * 2); g.arc(20 * k, 22 * k, 5 * k, 0, Math.PI * 2); g.fill();
  } else if (kind === 'info') {
    g.beginPath(); g.arc(0, -24 * k, 8 * k, 0, Math.PI * 2); g.fill();
    g.fillRect(-7 * k, -10 * k, 14 * k, 44 * k); g.fillRect(-14 * k, -10 * k, 8 * k, 6 * k); g.fillRect(-14 * k, 30 * k, 28 * k, 6 * k);
  } else if (kind === 'escalator') {
    g.lineWidth = 7 * k; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(-36 * k, 30 * k); g.lineTo(-16 * k, 30 * k); g.lineTo(18 * k, -10 * k); g.lineTo(36 * k, -10 * k); g.stroke();
    g.beginPath(); g.arc(-4 * k, -16 * k, 6 * k, 0, Math.PI * 2); g.fill();
  } else if (kind === 'stairs') {
    g.beginPath(); g.moveTo(-36 * k, 34 * k);
    for (let i = 0; i < 4; i++) { g.lineTo(-36 * k + i * 18 * k, (34 - (i + 1) * 17) * k); g.lineTo(-36 * k + (i + 1) * 18 * k, (34 - (i + 1) * 17) * k); }
    g.lineTo(36 * k, 34 * k); g.closePath(); g.fill();
  }
  g.restore();
}
function fitFont(g, text, mk, px, maxW, minPx = 8) {
  g.font = mk(px);
  const w = measW(g, text);
  if (w <= maxW) return px;
  const p = Math.max(minPx, Math.floor(px * maxW / w * 0.98));
  g.font = mk(p);
  return p;
}

// ---------------------------------------------------------------------------
export class Signage {
  constructor(ctx) {
    this.ctx = ctx;
    this.signs = [];
    this.facilities = FACILITIES.filter(f => !f.skip);
    this._built = false;
  }

  async init() {
    const { world, params } = this.ctx;
    this.lowQ = (this.ctx.engine && this.ctx.engine.qualityName === 'low');
    this.PPM = this.lowQ ? 90 : 136;      // pixels per metre on sign faces
    this.GPPM = this.lowQ ? 170 : 260;    // legacy floor guide boards (NAMBAWALK, Metro, Takashimaya); v23: 170 so 12 fit one 1024 page on phones
    // v23: the floor guide boards of Namba CITY / Namba Parks / Nankai live in world/floorguide.js (shared textures, own atlas)
    this.fg = new FloorGuides(this, { Atlas, JA, EN, measW, fitFont, picto, rr, drawArrow, lcanvas });
    // fonts (cap the wait: a blocked CDN must not stall loading)
    this._fontsP = (async () => {
      if (!document.fonts || !document.fonts.load) return;
      await withTimeout(Promise.all([
        document.fonts.load('700 32px "Noto Sans JP"', 'なんば駅'), document.fonts.load('900 32px "Noto Sans JP"', '出口'),
        document.fonts.load('500 32px "Noto Sans JP"', '方面'),
        document.fonts.load('600 32px Inter', 'Exit'), document.fonts.load('800 32px Inter', 'M'),
      ]).catch(() => {}), 4000);
    })();
    const T = this.timings = {};
    let t = performance.now();
    const lap = (k) => { const n = performance.now(); T[k] = Math.round(n - t); t = n; };
    this._place(world); lap('place');
    this._declare(); lap('declare');
    this._faces = this._faceViewers();
    this._allDests = [...DESTINATIONS, ...EXTRA_DESTS, ...MANUAL_DESTS];
    this._dests = this._allDests.map(d => ({ id: d.id, kind: d.kind, goals: d.goals })); lap('faces');
  }

  // ===========================================================================
  // PLACEMENT
  // ===========================================================================
  _add(s) {
    s.id = s.id || `sg${this._idn = (this._idn || 0) + 1}`;      // v23: a counter (way signs remove automatic ones, so length is not unique)
    s.y0 = LEVELS[s.level].y;
    const sp = walkCell(this.ctx.world, s.level, s.x, s.z);
    s.space = sp; s.zone = sp ? sp.zone : (s.zone || null);
    s.op = s.op || ZONE_OPERATOR[s.zone] || 'metro';
    if (s.op === 'nankai' && s.level !== '3F') s.op = 'nankaiW';
    this.signs.push(s);
    return s;
  }
  // clear span along (tx,tz) from (x,z), stopping at walls/rooms/outdoors
  _span(level, x, z, tx, tz, max = 9) {
    const w = this.ctx.world;
    let a = 0, b = 0;
    for (let d = 0.25; d <= max; d += 0.25) { if (!isOpenCell(w, level, x - tx * d, z - tz * d)) break; a = d; }
    for (let d = 0.25; d <= max; d += 0.25) { if (!isOpenCell(w, level, x + tx * d, z + tz * d)) break; b = d; }
    return [a, b];
  }
  // the drawn room around an overhead board, along (tx,tz): a wall, or the edge of the hall the board hangs in. The walk grid is open through a doorway, a side
  // passage or a stairwell, but a lintel or a shaft wall stands there at the height of the board
  _room(level, x, z, tx, tz, max = 10) {
    const w = this.ctx.world, g = w.grids[level], own = g.space[g.cellOf(x, z)], out = [0, 0];
    const free = (px, pz) => { const i = g.cellOf(px, pz); return i >= 0 && isOpenCell(w, level, px, pz) && (g.type[i] !== CELL.WALK || g.space[i] === own); };
    for (const k of [0, 1]) for (let d = 0.05; d <= max; d += 0.05) { if (!free(x + (k ? tx : -tx) * d, z + (k ? tz : -tz) * d)) break; out[k] = d; }
    return out;
  }
  // once its real width is known: a board that would run into the wall on one side slides along its own line until both ends stand WALL_GAP clear
  _settle(s) {
    const tx = s.nz, tz = -s.nx, need = s.w / 2 + 0.06 + WALL_GAP, [a, b] = this._room(s.level, s.x, s.z, tx, tz);
    const d = a + b < 2 * need ? (b - a) / 2 : a < need ? need - a : b < need ? b - need : 0;
    if (a + b < 2 * need) s.w = Math.max(1.6, a + b - 0.12 - 2 * WALL_GAP);
    s.x += tx * d; s.z += tz * d;
  }
  _ceilAt(level, x, z) {
    const sp = walkCell(this.ctx.world, level, x, z);
    if (!sp) return 3.4;
    if (sp.outdoor) return null;
    return sp.ceil;
  }
  // v26: an overhead board already standing for this spot: within 8 m, or within `gap` m along the walk on (nearly) the same line
  _crowds(c, gap) {
    return this.signs.find(q => {
      if (q.level !== c.level || q === c || !['hang', 'way', 'dirs', 'gate', 'esc', 'exitHang'].includes(q.kind)) return false;
      const dx = q.x - c.x, dz = q.z - c.z, d = Math.hypot(dx, dz);
      if (d < 8) return true;
      if (Math.abs(q.nx * c.nx + q.nz * c.nz) < 0.7) return false;
      return Math.abs(dx * c.nx + dz * c.nz) < (q.kind === 'esc' || q.kind === 'exitHang' ? 11 : gap) && Math.abs(dx * c.nz - dz * c.nx) < 7;
    });
  }
  // nearest sign on same level
  _near(level, x, z, r) {
    for (const s of this.signs) if (s.level === level && Math.hypot(s.x - x, s.z - z) < r) return s;
    return null;
  }

  _place(world) {
    const L = LAYOUT;
    const R = rng(hash('signage'));
    const cand = [];
    const hang = (o) => cand.push(Object.assign({ kind: 'hang', h: 0.8 }, o));      // v26: 0.62 -> 0.8 m

    // ---- A. openings between non-room spaces -------------------------------
    const open = new Map();
    for (const lv of Object.keys(world.grids)) {
      const g = world.grids[lv];
      for (let cz = 0; cz < g.h; cz++) for (let cx = 0; cx < g.w; cx++) {
        const i = cz * g.w + cx;
        if (g.type[i] !== CELL.WALK) continue;
        const A = g.space[i]; const SA = L.spaces[A];
        if (SA.kind === 'room' || SA.kind === 'platform') continue;
        for (const [dx, dz, o] of [[1, 0, 'v'], [0, 1, 'h']]) {
          if (cx + dx >= g.w || cz + dz >= g.h) continue;
          const j = i + dx + dz * g.w;
          if (g.type[j] !== CELL.WALK) continue;
          const B = g.space[j]; if (B === A) continue;
          const SB = L.spaces[B];
          if (SB.kind === 'room' || SB.kind === 'platform') continue;
          const X = g.x0 + cx, Z = g.z0 + cz;
          const line = o === 'v' ? X + 1 : Z + 1;
          const k = `${lv}|${A}|${B}|${o}|${line}`;
          let e = open.get(k); if (!e) open.set(k, e = { lv, A, B, o, line, cells: [] });
          e.cells.push(o === 'v' ? Z : X);
        }
      }
    }
    for (const e of open.values()) {
      e.cells.sort((a, b) => a - b);
      // contiguous runs
      let s0 = e.cells[0], prev = s0;
      const runs = [];
      for (let k = 1; k <= e.cells.length; k++) {
        const c = e.cells[k];
        if (c === prev + 1) { prev = c; continue; }
        runs.push([s0, prev + 1]); s0 = prev = c;
      }
      for (const [a, b] of runs) {
        const width = b - a; if (width < 2) continue;
        const mid = (a + b) / 2;
        const ox = e.o === 'v' ? e.line : mid, oz = e.o === 'v' ? mid : e.line;
        // n from A into B
        const nA = e.o === 'v' ? [1, 0] : [0, 1];
        for (const [S, n] of [[L.spaces[e.A], nA], [L.spaces[e.B], [-nA[0], -nA[1]]]]) {
          if (S.outdoor) continue;
          const [rx0, rz0, rx1, rz1] = rectOf(S);
          const len = Math.max(rx1 - rx0, rz1 - rz0), wid = Math.min(rx1 - rx0, rz1 - rz0);
          if (len < 8) continue;
          const ax = corridorAxis(S);
          const opAxis = n[0] ? 'x' : 'z';
          let x, z, nx, nz, kind;
          if (ax && ax === opAxis) { // opening at the end of a corridor
            x = ox - n[0] * 3; z = oz - n[1] * 3; nx = n[0]; nz = n[1]; kind = 'end';
            if (width > wid * 0.6 && wid < 14) { x = ax === 'x' ? x : (rx0 + rx1) / 2; z = ax === 'z' ? z : (rz0 + rz1) / 2; }
          } else if (ax) { // opening on the side of a corridor
            x = ax === 'x' ? ox : (rx0 + rx1) / 2; z = ax === 'z' ? oz : (rz0 + rz1) / 2;
            nx = ax === 'x' ? 1 : 0; nz = ax === 'z' ? 1 : 0; kind = 'side';
            if (width > 20) continue; // wide merges are not junctions
          } else { // hall
            x = ox - n[0] * 4; z = oz - n[1] * 4; nx = n[0]; nz = n[1]; kind = 'hall';
          }
          if (!isOpenCell(world, e.lv, x, z)) continue;
          hang({ level: e.lv, x, z, nx, nz, cat: kind, major: kind !== 'side' || width >= 6 });
        }
      }
    }
    // ---- B. corridor interval signs -----------------------------------------
    for (const S of L.spaces) {
      if (S.kind !== 'hall' || S.outdoor || !S.rect || S.paid) continue;      // v26: inside the subway gates the track boards do the talking
      const ax = corridorAxis(S); if (!ax) continue;
      const [x0, z0, x1, z1] = S.rect;
      const len = ax === 'x' ? x1 - x0 : z1 - z0;
      if (len < 45) continue;
      const n = Math.floor(len / 34);
      for (let i = 1; i <= n; i++) {
        const t = i / (n + 1);
        const x = ax === 'x' ? x0 + (x1 - x0) * t : (x0 + x1) / 2;
        const z = ax === 'z' ? z0 + (z1 - z0) * t : (z0 + z1) / 2;
        hang({ level: S.level, x, z, nx: ax === 'x' ? 1 : 0, nz: ax === 'z' ? 1 : 0, cat: 'interval', major: false });
      }
    }
    // ---- C. ramp mouths (escalators / stairs, not street exits) -------------
    this._placeTracks();
    const banks = new Map();
    for (const r of L.ramps) { const k = r.bank || r.id; (banks.get(k) || banks.set(k, []).get(k)).push(r); }
    this.banks = banks;
    const exitBanks = new Set(Object.values(EXIT_INFO).map(e => e.ramp.replace(/_0$/, '')));
    for (const [bk, rs] of banks) {
      if (exitBanks.has(bk)) continue;
      const zone = rs[0].zone;
      if (zone === 'parksGarden') continue; // the garden stairs
      const e0 = rampEnds(rs[0]);
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const r of rs) { x0 = Math.min(x0, r.rect[0]); z0 = Math.min(z0, r.rect[1]); x1 = Math.max(x1, r.rect[2]); z1 = Math.max(z1, r.rect[3]); }
      const r = rs[0];
      for (const end of ['low', 'high']) {
        const E = e0[end];
        const lv = end === 'low' ? r.lower : r.upper;
        const cxm = r.axis === 'z' ? (x0 + x1) / 2 : E.x, czm = r.axis === 'x' ? (z0 + z1) / 2 : E.z;
        let x = cxm + E.dx * 1.4; const z = czm + E.dz * 1.4;
        if (!isOpenCell(world, lv, x, z)) continue;
        x += ESC_SHIFT[`${lv}|${+x.toFixed(1)}|${+z.toFixed(1)}`] || 0;
        // v26 F1: down to the subway platforms the mouth board is a track board (_placeTracks); on the platform the escalator sign is read
        // from the platform only (the people stepping off read the both-ways track board ahead of them)
        if (TRACK_BANKS.has(bk) && end === 'high') continue;
        const bw = r.axis === 'z' ? x1 - x0 : z1 - z0;
        cand.push({ kind: 'esc', h: 0.8, level: lv, x, z, nx: E.dx, nz: E.dz, cat: 'esc', major: true, bank: bk, rampIds: rs.map(q => L.ramps.indexOf(q)), end, single: TRACK_BANKS.has(bk), maxW: Math.min(6.5, Math.max(5.4, bw + 1.6)), mouth: [cxm, czm] });
      }
    }
    // ---- D. gates -----------------------------------------------------------
    for (const gt of L.gates) {
      let x = gt.axis === 'x' ? (gt.from + gt.to) / 2 : gt.at, z = gt.axis === 'x' ? gt.at : (gt.from + gt.to) / 2;
      const gs = GATE_SHIFT[gt.id] || [0, 0]; x += gs[0]; z += gs[1];
      cand.push({ kind: 'gate', h: 1.05, level: gt.level, x, z, nx: gt.axis === 'x' ? 0 : 1, nz: gt.axis === 'x' ? 1 : 0, cat: 'gate', major: true, gate: gt, maxW: Math.min(9, (gt.to - gt.from) * 0.55) });
    }
    // ---- E. exits: yellow hanging sign before the stairs; street box on top --
    for (const ex of L.exits) {
      const info = EXIT_INFO[ex.id]; if (!info) continue;
      const r = L.ramps.find(q => q.id === info.ramp); if (!r) continue;
      const E = rampEnds(r);
      const x = E.low.x + E.low.dx * 2.2, z = E.low.z + E.low.dz * 2.2;
      cand.push({ kind: 'exitHang', h: 0.8, level: r.lower, x, z, nx: E.low.dx, nz: E.low.dz, cat: 'exitHang', major: true, exit: ex, info, maxW: 5.4 });
      // street entrance box on a pole beside the stair top
      const tx = E.high.x, tz = E.high.z;
      const side = r.axis === 'z' ? [1, 0] : [0, 1];
      const hw = (r.axis === 'z' ? r.rect[2] - r.rect[0] : r.rect[3] - r.rect[1]) / 2;
      let px = tx + side[0] * (hw + 0.6) + E.high.dx * 0.8, pz = tz + side[1] * (hw + 0.6) + E.high.dz * 0.8;
      if (!world.isWalkable('1F', px, pz)) { px = tx - side[0] * (hw + 0.6) + E.high.dx * 0.8; pz = tz - side[1] * (hw + 0.6) + E.high.dz * 0.8; }
      this.entrances = this.entrances || [];
      this.entrances.push({ level: r.upper, x: px, z: pz, nx: side[0] ? 0 : 1, nz: side[0] ? 1 : 0, exit: ex, info, dir: [E.high.dx, E.high.dz] });
    }

    // ---- resolve candidates: dedupe by priority, size against walls ---------
    cand.sort((a, b) => (PRIORITY[b.cat] || 0) - (PRIORITY[a.cat] || 0));
    for (const c of cand) {
      // v26 R3: one board per decision point: another board read from the same direction must be 18 m away (24 m for the repeats on a long run)
      const other = c.kind === 'hang' ? this._crowds(c, c.cat === 'interval' ? 24 : 18) : this._near(c.level, c.x, c.z, 4);
      if (other) {
        // the same spot: let a junction sign absorb a weaker one
        if (c.kind === 'hang' && other.kind === 'hang' && c.major) other.major = true;
        continue;
      }
      // also avoid the exact facing of an escalator sign
      const tx = c.nz, tz = -c.nx; // along the sign plane
      const [a, b] = this._span(c.level, c.x, c.z, tx, tz, 10);
      let span = a + b;
      if (span < 1.6) continue;
      // recentre in corridors
      if (span < 16 && c.kind === 'hang') { const [p, q] = this._room(c.level, c.x, c.z, tx, tz), m = (q - p) / 2; span = p + q; c.x += tx * m; c.z += tz * m;
        if (!walkCell(world, c.level, c.x, c.z)) { const at = [2, 4, -2, -4].map(d => walkCell(world, c.level, c.x + tx * d, c.z + tz * d)).find(Boolean); if (at) c.zone = at.zone; } }      // over a stairwell: the colours of the hall around it
      c.maxW = Math.min(c.maxW || 7, span - 0.8, c.kind === 'hang' ? (c.major ? 8 : 7) : 9);
      if (c.maxW < 1.4) continue;
      const ceil = this._ceilAt(c.level, c.x, c.z);
      if (ceil == null) continue; // outdoors: no hanging signs
      c.ceil = Math.min(ceil, 4.6);
      // open above? (atrium / escalator well) → hang on a longer drop
      const g = world.grids[c.level];
      const above = LEVEL_ORDER[LEVEL_ORDER.indexOf(c.level) + 1];
      const ga = above && world.grids[above];
      if (ga) { const t = ga.typeAt(c.x, c.z); if (t === CELL.VOID || t === CELL.RAMP) c.ceil = Math.min(4.6, LEVELS[above].y - LEVELS[c.level].y - 0.3); }
      // v25: the board is as tall as the ceiling allows (its lower edge stays above 2.1 m), never below the old 0.42 m
      const hMaxC = c.ceil - 0.12 - 2.1 - 0.08;
      if (c.h > hMaxC) c.h = Math.max(0.42, hMaxC);
      const hTot = c.h + 0.08;
      c.yc = Math.min(2.62 + c.h / 2 - 0.21, c.ceil - 0.12 - hTot / 2);
      if (c.yc - hTot / 2 < 2.0) continue;
      this._add(c);
    }

    // ---- F. platforms -------------------------------------------------------
    this._placePlatforms(world);
    // ---- G. floor guide boards ------------------------------------------------
    this._placeGuides(world, R);
    this._placeFloorGuides();
    // v23: hand-placed way signs, and the automatic hanging signs that would be hidden behind them go
    this._placeWay();
    // ---- H. column wraps on existing columns ------------------------------------
    this._placeColumns(world);
    // v26 R3: the 12 free-standing totems are gone: on a phone texture their rows could not be read from 2 m, and each stood where an overhead board or a floor guide says it
    // ---- J. facilities ---------------------------------------------------------
    for (const f of this.facilities) {
      if (f.pole) { this.ctx.world.addCylinder(f.level, f.x, f.z, 0.12); continue; }
      // blade sign perpendicular to the wall, 1.2 m out, over the doorway side
      if (f.kind === 'locker') this.ctx.world.addBox(f.level, f.x + f.nx * 0.35, f.z + f.nz * 0.35, f.nx ? 0.32 : 1.6, f.nx ? 1.6 : 0.32, 0);
    }
  }

  // v23: hand-placed overhead way signs (WAY_SIGNS): hung like the automatic ones (rods to the ceiling), never in a doorway
  // (they are overhead), and an automatic hanging sign within 7 m on the same level is dropped so that nothing hides another.
  _placeWay() {
    // ?nowayfind switches them off (the 'before' pictures of the way-finding test)
    if (typeof location !== 'undefined' && /[?&]nowayfind/.test(location.search)) return;
    const world = this.ctx.world, placed = [];
    for (const w of WAY_SIGNS) {
      const ceil = this._ceilAt(w.level, w.x, w.z);
      if (ceil == null || !isOpenCell(world, w.level, w.x, w.z)) { console.warn('[signage] way sign not placed', w.level, w.x, w.z); continue; }
      // v25: as tall as the ceiling allows (lower edge above 2.1 m)
      const h = Math.min(w.h || 0.8, ceil >= 6 ? 1.7 : ceil - 0.12 - 2.1 - 0.08), hTot = h + 0.08;
      const yc = ceil >= 6 ? 3.15 : Math.min(2.62 + h / 2 - 0.21, ceil - 0.12 - hTot / 2) - (w.drop || 0);   // v25 QA: optional drop (m) so a far board clears a nearer one on the same sightline
      let top = ceil;
      const above = LEVEL_ORDER[LEVEL_ORDER.indexOf(w.level) + 1], ga = above && world.grids[above];
      if (ga) { const t = ga.typeAt(w.x, w.z); if (t === CELL.VOID || t === CELL.RAMP) top = Math.min(4.6, LEVELS[above].y - LEVELS[w.level].y - 0.3); }
      const [a, b] = this._span(w.level, w.x, w.z, w.nz, -w.nx, 10);
      const [ra, rb] = this._room(w.level, w.x, w.z, w.nz, -w.nx), maxW = Math.min(w.maxW || 6.5, a + b - 0.8, ra + rb - 0.2 - 2 * WALL_GAP);
      if (maxW < 1.6) { console.warn('[signage] way sign too narrow', w.level, w.x, w.z); continue; }
      const ws = this._add(Object.assign({ kind: 'way', cat: 'way', major: true }, w, { h, yc, ceil: top, maxW }));
      placed.push(ws);
    }
    const has = new Set(placed);
    this.signs = this.signs.filter(q => { if (q.kind !== 'hang') return true; const o = this._crowds(q, 18); return !(o && has.has(o)) && !placed.some(w => w.level === q.level && Math.hypot(w.x - q.x, w.z - q.z) < 8); });
  }

  // v26 F1: the track boards. Hung like the way signs (lower edge at 2.1 m or higher), before the automatic candidates so those keep clear.
  _placeTracks() {
    for (const t of TRACK_BOARDS) {
      const ceil = t.mode === 'edge' ? this._ceilAt(t.level, t.x + t.nx, t.z) : this._ceilAt(t.level, t.x, t.z);
      const h = Math.min(t.h, ceil - 0.12 - 2.1 - 0.08), hTot = h + 0.08;
      const yc = ceil >= 6 ? 3.15 : Math.min(t.mode === 'edge' ? 2.8 : 2.2 + h / 2, ceil - 0.12 - hTot / 2);
      const tracks = LAYOUT.tracks.filter(q => q.line === t.line && (!t.track || q.no === t.track) && (!t.plat || q.platform === t.plat));
      this._add(Object.assign({ kind: 'dirs', cat: 'dirs', op: t.line === 'nankai' ? 'nankai' : 'metro', major: true, single: t.mode === 'edge', dests: [], maxW: 10.6 }, t, { h, yc, ceil, tracks }));
    }
  }

  _placePlatforms(world) {
    const L = LAYOUT;
    const plat = (id) => L.spaces.find(s => s.id === id);
    // --- subway island platforms: hanging station-name & track boards ---------
    for (const [line, pid] of [['midosuji', 'm_platform'], ['sennichimae', 's_platform']]) {
      const P = plat(pid); if (!P) continue;
      const [x0, z0, x1, z1] = P.rect;
      const ax = PLATFORM_BOARDS[line].axis;
      const len = ax === 'z' ? z1 - z0 : x1 - x0;
      const n = Math.floor(len / 26);
      const tracks = L.tracks.filter(t => t.platform === pid);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const x = ax === 'x' ? x0 + (x1 - x0) * t : (x0 + x1) / 2, z = ax === 'z' ? z0 + (z1 - z0) * t : (z0 + z1) / 2;
        // keep clear of escalator wells
        if (!isOpenCell(world, 'B2', x, z) || walkCell(world, 'B2', x, z) == null) continue;
        let near = false;
        for (const r of L.ramps) if (r.lower === 'B2' && x > r.rect[0] - 4 && x < r.rect[2] + 4 && z > r.rect[1] - 4 && z < r.rect[3] + 4) near = true;
        if (near) continue;
        const kind = 'platName';
        if (line === 'midosuji' || i % 2 || this._near('B2', x, z, 6)) continue;      // v26 F1: the track boards took these places; the Midosuji name is on the track walls
        this._add({ kind, level: 'B2', x, z, nx: ax === 'x' ? 1 : 0, nz: ax === 'z' ? 1 : 0, w: 5.2, h: 0.9, yc: 2.75, line, tracks, op: 'metro', ceil: P.ceil, cat: 'plat' });
      }
      // track-wall name boards (seen across the track)
      for (const tr of tracks) {
        const [tx0, tz0, tx1, tz1] = tr.rect;
        const wallC = ax === 'z' ? (tr.side === 'w' ? tx0 : tx1) : (tr.side === 'n' ? tz0 : tz1);
        const nIn = tr.side === 'w' ? [1, 0] : tr.side === 'e' ? [-1, 0] : tr.side === 'n' ? [0, 1] : [0, -1];
        for (let i = 0; i < Math.floor(len / 26); i++) {
          const t = (i + 0.5) / Math.floor(len / 26);
          const x = ax === 'x' ? x0 + (x1 - x0) * t : wallC + nIn[0] * 0.06, z = ax === 'z' ? z0 + (z1 - z0) * t : wallC + nIn[1] * 0.06;
          this._add({ kind: 'wallName', level: 'B2', x, z, nx: nIn[0], nz: nIn[1], w: 4, h: 1.1, yc: 2.2, line, op: 'metro', single: true, cat: 'plat', zone: line });
        }
      }
    }
    // --- Nankai terminal: station name boards (v26: two per platform, between the track boards of _placeTracks)
    for (let i = 1; i <= 4; i++) {
      const P = plat(`nk_plat_${i}`); if (!P) continue;
      const [x0, , x1] = P.rect;
      for (const zz of [-15, 45]) this._add({ kind: 'platName', level: '3F', x: (x0 + x1) / 2 + 2, z: zz, nx: 0, nz: 1, w: 5.2, h: 0.9, yc: 3.05, line: 'nankai', tracks: [], op: 'nankai', cat: 'plat', ceil: 8 });
    }
  }

  _placeGuides(world, R) {
    const anchors = [
      ['B1', 116, -231.6, 'walk'], ['B1', -86, -218.4, 'walk'], ['B1', -126, -225.6, 'metro'], ['B1', -112, -48.4, 'metro'],
      ['B1', -62, -46.4, 'metro'], ['B1', -22, -61.6, 'city'], ['B1', -29.6, 60, 'city'], ['B1', 0, 185.6, 'city'],
      ['B1', 89.6, -212, 'metro'], ['B1', -40, -199.6, 'taka'],
      ['1F', -59.6, -104, 'nankai'], ['1F', -29.6, 70, 'city'],
      ['2F', 39.6, -92, 'nankai'], ['2F', -29.6, 23, 'city'], ['2F', -19.6, 209, 'parks'],
      ['3F', -34, -83.6, 'nankai'], ['3F', -1, 214.4, 'parks'], ['4F', -1, 214.4, 'parks'], ['5F', -1, 214.4, 'parks'],
      ['6F', -1, 284.4, 'parks'], ['7F', -1, 326.4, 'parks'], ['8F', -1, 354.4, 'parks'],
    ];
    this.guides = [];
    for (const [lv, ax, az, op] of anchors) {
      // v23: Namba CITY, Namba Parks and Nankai boards are the new floor guides (_placeFloorGuides)
      if (op === 'city' || op === 'parks' || op === 'nankai') continue;
      // v27: the wall next to the spot gives the side, the floor guides' rules give the place (clear of doors, hoses, posters, vending machines and counters)
      const q = this._wallMount(lv, ax, az, 1.9), m = q && this.fg._site({ level: lv, x: q.x, z: q.z, nx: q.nx, nz: q.nz, w: 1.8, reach: 24 });
      if (!m) { console.warn('[signage] no wall for the guide', lv, ax, az); continue; }
      const north = op === 'nankai' || op === 'metro' || (op === 'parks' && hash(lv) % 2 === 0);
      this._add({ kind: 'guide', level: lv, x: m.x, z: m.z, nx: q.nx, nz: q.nz, clear: m.clear, landing: m.landing, w: 1.8, h: 1.2, yc: 1.45, op, single: true, northUp: north, cat: 'guide' });
    }
  }
  // v23: floor guide boards (フロアガイド). SPECS is filled by hand from the plans: escalator landings on the floors the
  // routes use and their neighbours, the Parks entrance, and the station-area guide outside the Nankai Central Gate.
  _placeFloorGuides() {
    this.fg.place(FLOOR_GUIDE_SPECS);
    this.fguides = this.fg.boards;
  }
  // find a wall (or a solid partition) near (x,z) to mount a board of width w
  _wallMount(level, x, z, w) {
    const E = this.ctx.world.edges[level] || [];
    let best = null, bd = 6;
    for (const e of E) {
      if (e.kind !== 'wall' && e.kind !== 'partition') continue;
      const vert = e.ax === e.bx;
      const len = vert ? Math.abs(e.bz - e.az) : Math.abs(e.bx - e.ax);
      if (len < w + 0.4) continue;
      const lo = vert ? Math.min(e.az, e.bz) : Math.min(e.ax, e.bx), hi = lo + len;
      const along = vert ? z : x;
      const t = Math.max(lo + w / 2 + 0.2, Math.min(hi - w / 2 - 0.2, along));
      const px = vert ? e.ax : t, pz = vert ? t : e.az;
      const d = Math.hypot(px - x, pz - z);
      if (d >= bd) continue;
      // which side is walkable (towards the anchor)
      let nx = vert ? Math.sign(x - e.ax) : 0, nz = vert ? 0 : Math.sign(z - e.az);
      if (!nx && !nz) continue;
      if (!isOpenCell(this.ctx.world, level, px + nx * 0.5, pz + nz * 0.5)) continue;
      bd = d; best = { x: px + nx * 0.05, z: pz + nz * 0.05, nx, nz };
    }
    return best;
  }
  // v26 R3: what a real Midosuji column wears: a red band with one big code. Metro halls only; the bands with 1-2 px arrows on every other column of the complex are gone.
  // v39: the code is the FLOOR. It was a grid reference (row letter + number: J26, C7, B8) that no map or board used.
  _placeColumns(world) {
    const cols = (world.obstacles.B1 || []).filter(o => {
      if (o.rot && Math.abs(Math.sin(o.rot * 2)) > 0.01) return false;
      if (o.hx < 0.22 || o.hz < 0.22 || o.hx > 0.75 || o.hz > 0.75 || Math.abs(o.hx - o.hz) > 0.18) return false;
      const sp = walkCell(world, 'B1', o.cx + o.hx + 0.6, o.cz);
      return sp && sp.zone === 'midosuji' && sp.kind !== 'room' && sp.ceil >= 2.9;
    });
    const xs = [...new Set(cols.map(o => Math.round(o.cx)))].sort((a, b) => a - b), zs = [...new Set(cols.map(o => Math.round(o.cz)))].sort((a, b) => a - b);
    for (const o of cols) {
      if ((xs.indexOf(Math.round(o.cx)) + zs.indexOf(Math.round(o.cz))) % 2) continue;      // every second column, chequered: enough to say where you are
      const code = LEVELS.B1.label;
      this._add({ kind: 'column', level: 'B1', x: o.cx, z: o.cz, hx: o.hx, hz: o.hz, nx: 0, nz: 1, w: o.hx * 2 + 0.04, h: 0.5, yc: 2.0, cat: 'column', major: false, code });
    }
  }

  // lights & sizes declared before the lighting bake
  _declare() {
    const lt = this.ctx.lighting;
    for (const s of this.signs) {
      if (s.kind === 'column' || s.kind === 'wallName' || s.kind === 'way' || s.kind === 'dirs') continue;
      const w = s.w || s.maxW || 3;
      if (lt && lt.addLight) lt.addLight({ level: s.level, x: s.x, y: s.y0 + (s.yc || 2.5) - 0.3, z: s.z, color: s.op === 'walk' || s.op === 'city' || s.op === 'nankaiW' ? 0xfaf6ee : 0xdfe6ff, intensity: Math.min(1.2, 0.25 + w * 0.12), range: 4 + w * 0.6, kind: 'sign' });
    }
  }

  // ===========================================================================
  // DIRECTIONS (worker)
  // ===========================================================================
  _faceViewers() {
    // one viewer per readable face, 1.6 m in front of it, looking at it
    const faces = [];
    this._faceIndex = [];
    for (const s of this.signs) {
      s.faceIdx = [];
      const sides = s.kind === 'hang' || s.kind === 'way' || s.kind === 'esc' || s.kind === 'gate' || s.kind === 'exitHang' || s.kind === 'dirs' ? (s.single ? [1] : [1, -1])
        : s.kind === 'fguide' && s.area ? [1] : [];
      for (const sd of sides) {
        let nx, nz;
        nx = s.nx * sd; nz = s.nz * sd;
        const d = 1.6;
        let vx = s.x + nx * d, vz = s.z + nz * d;
        if (!isOpenCell(this.ctx.world, s.level, vx, vz)) { vx = s.x + nx * 0.6; vz = s.z + nz * 0.6; }
        // escalator mouth: the "approach" face is read from the floor in front;
        // the back face is read by people stepping off — from the mouth
        if (s.kind === 'esc' && sd === -1) { vx = s.mouth[0] + s.nx * 0.7; vz = s.mouth[1] + s.nz * 0.7; }
        s.faceIdx.push(faces.length);
        faces.push({ level: s.level, x: vx, z: vz, fx: -nx, fz: -nz, nx, nz, len: s.kind === 'esc' ? 8 : s.kind === 'fguide' ? 40 : 18 });
      }
    }
    return faces;
  }
  // Non-blocking: started by the phone's init (or our first update once the
  // nav graph exists). Work is sliced with macrotask yields so loading and the
  // first frames keep flowing; ready() resolves when the signs are in place.
  start() {
    if (!this._readyP) this._readyP = this._finish().catch(e => { console.error('[signage] build failed', e); this.ctx.errors && this.ctx.errors.push('signage: ' + e.message); });
    return this._readyP;
  }
  ready() { return this.start(); }
  async _finish() {
    const T = this.timings;
    const yieldNow = () => new Promise(r => setTimeout(r, 0));
    while (!this.ctx.nav) await new Promise(r => setTimeout(r, 60));
    await this._fontsP;
    let t = performance.now();
    const nav = this.ctx.nav, NF = this._faces.length, ND = this._dests.length;
    const res = new Float32Array(NF * ND * STRIDE).fill(NaN);
    for (let d = 0; d < ND; d++) {
      const part = computeDirections(nav, this._faces, [this._dests[d]]);
      for (let i = 0; i < NF; i++) res.set(part.subarray(i * STRIDE, i * STRIDE + STRIDE), (i * ND + d) * STRIDE);
      await yieldNow();
    }
    T.directions = Math.round(performance.now() - t); t = performance.now();
    this._res = res;
    this._steady();
    this._compose();
    T.compose = Math.round(performance.now() - t);
    await yieldNow();
    t = performance.now();
    await this._draw(yieldNow);
    T.draw = Math.round(performance.now() - t); t = performance.now();
    this._buildMeshes();
    T.meshes = Math.round(performance.now() - t);
    this._built = true;
    this.ctx.events && this.ctx.events.emit('signage:ready', { count: this.signs.length });
  }
  update() {
    if (!this._readyP && this.ctx.nav) this.start();
  }

  // v26 R4: ONE WAY ALONG A CORRIDOR. The nav field turns round at the point where two routes cost the same, so two boards of one straight corridor could send
  // you in opposite directions. The boards that hang across the same straight run are read in order; where the way changes from "back" to "on", the side that
  // costs less to turn follows the other, as long as that is at most 20 % longer. Beyond that the side with fewer boards leaves the place out.
  _steady() {
    const F = this._faces, w = this.ctx.world, at = new Map();
    for (const s of this.signs) for (const fi of s.faceIdx || []) at.set(fi, s);
    const runs = [];
    for (const ax of ['x', 'z']) {
      const c = ax === 'x' ? 'z' : 'x', n = ax === 'x' ? 'nx' : 'nz', S = this.signs.filter(s => (s.faceIdx || []).length && Math.abs(s[n]) > 0.9 && s.kind !== 'fguide');
      S.sort((a, b) => a[ax] - b[ax]);
      const used = new Set();
      for (const s of S) {
        if (used.has(s)) continue;
        const run = [s]; used.add(s);
        for (const q of S) {
          const e = run[run.length - 1];
          if (used.has(q) || q.level !== s.level || Math.abs(q[c] - e[c]) > 5 || q[ax] - e[ax] > 60) continue;
          let ok = true;
          for (let d = 1; d < q[ax] - e[ax] && ok; d++) { const k = d / (q[ax] - e[ax]), x = e.x + (q.x - e.x) * k, z = e.z + (q.z - e.z) * k; ok = isOpenCell(w, s.level, x, z) || isOpenCell(w, s.level, x + (c === 'x' ? 2 : 0), z + (c === 'z' ? 2 : 0)); }
          if (ok) { run.push(q); used.add(q); }
        }
        if (run.length > 1) runs.push([ax, run]);
      }
    }
    this.steadied = [];
    for (let di = 0; di < this._dests.length; di++) for (const [ax, run] of runs) {
      const P = [];      // one entry per board: where it hangs, which way along the run the route goes from there, what it costs
      for (const s of run) {
        const r = s.faceIdx.map(fi => this._r(fi, di)).find(Boolean); if (!r) continue;
        const along = r['e' + ax] - F[s.faceIdx[0]][ax], across = r['e' + (ax === 'x' ? 'z' : 'x')] - F[s.faceIdx[0]][ax === 'x' ? 'z' : 'x'];
        P.push({ s, p: s[ax], sg: Math.abs(along) > Math.abs(across) * 1.2 && Math.abs(along) > 3 ? Math.sign(along) : 0, d: r.dist });
      }
      for (let i = 0; i + 1 < P.length; i++) {
        if (!(P[i].sg < 0 && P[i + 1].sg > 0)) continue;
        let a = i, b = i + 1; while (a > 0 && P[a - 1].sg < 0) a--; while (b + 1 < P.length && P[b + 1].sg > 0) b++;
        const L = P.slice(a, i + 1), R = P.slice(i + 1, b + 1);
        const ratio = (G, q) => Math.max(...G.map(o => (Math.abs(o.p - q.p) + q.d) / o.d));
        const rl = ratio(L, P[i + 1]), rr = ratio(R, P[i]), flipL = rl <= rr, G = flipL ? L : R, q = flipL ? P[i + 1] : P[i], ok = Math.min(rl, rr) <= 1.2;
        const drop = L.length <= R.length ? L : R;
        this.steadied.push([this._dests[di].id, run[0].level, ax, P[i].p, P[i + 1].p, +rl.toFixed(2), +rr.toFixed(2), ok ? 'turned' : 'left out']);
        for (const o of ok ? G : drop) for (const fi of o.s.faceIdx) {
          const k = (fi * this._dests.length + di) * STRIDE, A = this._res; if (!(A[k] >= 0)) continue;
          if (!ok) { A[k] = NaN; continue; }
          A[k] = Math.abs(o.p - q.p) + q.d; A[k + 1] = F[fi].x; A[k + 2] = F[fi].z; A[k + (ax === 'x' ? 1 : 2)] += 18 * (flipL ? 1 : -1); A[k + 3] = -1; A[k + 4] = 99;
        }
      }
    }
  }

  // ===========================================================================
  // CONTENT
  // ===========================================================================
  _r(fi, di) {
    const o = (fi * this._dests.length + di) * STRIDE, a = this._res;
    if (!(a[o] >= 0)) return null;
    return { dist: a[o], ex: a[o + 1], ez: a[o + 2], ramp: a[o + 3], rampAt: a[o + 4], dir: a[o + 5], toLevel: a[o + 6] };
  }
  // relative bearing in degrees (+ = right) quantised to signage arrows
  _bearing(face, r, behind) {
    const dx = r.ex - face.x, dz = r.ez - face.z;
    if (Math.hypot(dx, dz) < 1.2) return 0;
    const f = [face.fx, face.fz], right = [-face.fz, face.fx];
    const a = Math.atan2(dx * right[0] + dz * right[1], dx * f[0] + dz * f[1]) * 180 / Math.PI;
    const s = Math.sign(a), m = Math.abs(a);
    if (m < 24) return 0;
    if (m < 62) return 45 * s;
    if (m < 122) return 90 * s;
    if (behind) return m < 158 ? 135 * s : 180;      // v25: a sign at an escalator exit may say "turn back" (only signs flagged `behind`: the route really does turn round there)
    return null; // behind you: belongs on the other face
  }
  // v23: the station-area board's rows: for each destination the TRUE first bearing of the nav route from the board
  // (unquantised and including "behind you", which a hanging sign would leave to its other face), plus the level change
  _areaRows(s) {
    const ids = ['nankai', 'city', 'parks', 'takashimaya', 'midosuji', 'sennichimae', 'yotsubashi', 'walk'];
    const col = { nankai: '#F08300', city: '#1f6fb8', parks: '#5c9e3f', takashimaya: '#1d4a33', midosuji: '#E5171F', sennichimae: '#E44D93', yotsubashi: '#1d6fb8', walk: '#b88a00' };
    const label = { nankai: ['南海線 のりば・改札', 'Nankai Line · platforms'], city: ['なんばCITY', 'Namba CITY'], parks: ['なんばパークス', 'Namba Parks'],
      takashimaya: ['高島屋', 'Takashimaya'], midosuji: ['御堂筋線', 'Osaka Metro Midosuji Line'], sennichimae: ['千日前線', 'Osaka Metro Sennichimae Line'],
      yotsubashi: ['四つ橋線・JR難波', 'Yotsubashi Line / JR Namba'], walk: ['なんばウォーク', 'NAMBAWALK'] };
    const face = this._faces[s.faceIdx[0]]; s.areaRows = [];
    for (const id of ids) {
      const di = this._dests.findIndex(d => d.id === id); if (di < 0) continue;
      const r = this._r(s.faceIdx[0], di); if (!r) continue;
      const dx = r.ex - face.x, dz = r.ez - face.z;
      let ang = 0;
      if (Math.hypot(dx, dz) >= 1.2) { const f = [face.fx, face.fz], rt = [-face.fz, face.fx]; ang = Math.round(Math.atan2(dx * rt[0] + dz * rt[1], dx * f[0] + dz * f[1]) * 180 / Math.PI / 15) * 15; }
      const row = { id, ja: label[id][0], en: label[id][1], color: col[id], ang, dist: r.dist };
      if (r.ramp >= 0 && r.rampAt < 70) {
        row.lvl = LEVEL_ORDER[r.toLevel]; row.dir = r.dir;
        const D = this._allDests[di], to = D.kind === 'line' && (D.lvlTarget || D.level);      // a line: the floor of its gates, as on the hung boards, not the next floor on the way
        if (to && to !== s.level) { row.lvl = to; row.dir = LEVEL_ORDER.indexOf(to) > LEVEL_ORDER.indexOf(s.level) ? 1 : -1; }
      }
      s.areaRows.push(row);
    }
  }
  _compose() {
    const D = this._allDests;
    for (const s of this.signs) {
      s.faces = [];
      if (s.kind === 'fguide') { s.faces = [{ side: 1 }]; if (s.area) this._areaRows(s); continue; }
      if (s.kind === 'way' || s.kind === 'dirs') { this._composeWay(s); continue; }
      if (s.kind === 'guide' || s.kind === 'platName' || s.kind === 'wallName' || s.kind === 'column') {
        s.faces = s.single || s.kind === 'column' ? [{ side: 1 }] : [{ side: 1 }, { side: -1 }];
        continue;
      }
      for (let k = 0; k < s.faceIdx.length; k++) {
        const fi = s.faceIdx[k], face = this._faces[fi];
        const zoneSp = walkCell(this.ctx.world, s.level, face.x, face.z) || s.space;
        const zone = zoneSp ? zoneSp.zone : s.zone;
        const cands = [];
        for (let di = 0; di < D.length; di++) {
          const d = D[di];
          if (d.manual) continue;
          const r = this._r(fi, di); if (!r) continue;
          if (d.only && !d.only.includes(zone)) continue;
          if (d.id === 'dining' && (s.level === '7F' || s.level === '8F')) continue;
          if (d.inside && d.inside.includes(zone) && !(s.kind === 'gate' || s.kind === 'esc')) continue;
          if (d.inside && d.inside.includes(zone) && d.kind === 'area') continue;
          const tierMax = d.tier === 1 ? (s.major ? 1400 : 650) : d.tier === 2 ? (s.major ? 650 : 380) : (s.major ? 230 : 150);
          if (r.dist > tierMax) continue;
          if (r.dist < 6 && d.kind !== 'exit') continue;
          const ang = this._bearing(face, r);
          if (ang === null && s.kind !== 'esc') continue;
          // operator politics
          if ((s.op === 'nankai' || s.op === 'nankaiW') && (d.id === 'walk' || d.kind === 'exit')) continue;
          if ((s.op === 'city' || s.op === 'parks') && d.kind === 'exit') continue;
          if (s.op === 'parks' && (d.id === 'midosuji' || d.id === 'sennichimae' || d.id === 'kintetsu' || d.id === 'yotsubashi')) continue;
          if (s.op === 'taka' && (d.id === 'walk' || d.id === 'city')) continue;
          if (d.kind === 'facility' && r.dist > 110) continue;
          let score = (d.tier === 1 ? 3 : d.tier === 2 ? 2 : 1.5) + (d.ops.includes(s.op === 'nankaiW' ? 'nankai' : s.op) ? 1.3 : 0) - r.dist / 450;      // v26: no random part: neighbouring boards lead with the same place
          if (d.kind === 'facility') score -= 0.8;
          if (d.id === 'midosuji') score += 1.2;      // the subway leads where it competes, as on the real CITY and Nankai passage boards ("Subway" alone on the board)
          if (d.offmap && !s.major) score -= 0.6;
          const lvl = this._chip(d, r, s.level, s.zone);
          cands.push({ d: d.id === 'dining' && s.level === '6F' ? Object.assign({}, d, { ja: 'レストラン', en: 'Restaurants' }) : d, r, ang, score, lvl });
        }
        cands.sort((a, b) => b.score - a.score);
        s.faces.push({ side: k === 0 ? 1 : -1, fi, zone, cands, sideIdx: k });
      }
    }
  }

  // v26 R4: the floor chip, whenever the place is on another floor (it used to appear only within 30-45 m of the escalator)
  _chip(d, r, level, zone) {
    if (d.kind === 'exit') return null;
    let to = d.lvlTarget || d.level;
    if (d.id === 'nankai' || d.id === 'nkstn') to = ['8F', '7F', '6F', '5F', '4F', '3F'].includes(level) && (zone === 'parks' || zone === 'parksGarden') ? '2F' : '3F';      // from the Parks floors the way over is on 2F (Parks has a 3F of its own)
    if (to) return to === level ? null : { dir: LEVEL_ORDER.indexOf(to) > LEVEL_ORDER.indexOf(level) ? 1 : -1, label: to };
    return r.ramp >= 0 && r.rampAt < 45 ? { dir: r.dir, label: LEVEL_ORDER[r.toLevel] } : null;
  }

  // v23: the content of a hand-placed way sign: the listed destinations only, in the listed order of priority; each arrow and
  // level tag is the true first bearing of the nav route from where the face is read (dropped when the goal is behind you).
  // An entry is an id or [id, {ja, en, key, lvlTarget}] (same goal, the sign's own wording).
  _composeWay(s) {
    const D = this._allDests;
    for (let k = 0; k < s.faceIdx.length; k++) {
      const fi = s.faceIdx[k], face = this._faces[fi], list = k === 0 ? s.dests : (s.back || []), cands = [];
      if (s.kind === 'dirs' && (k === 0 || !s.back)) { s.faces.push({ side: k === 0 ? 1 : -1, fi, cands, tracks: true, blocks: [], sideIdx: k }); continue; }      // v26 F1
      for (const ent of list) {
        const id = Array.isArray(ent) ? ent[0] : ent, ov = Array.isArray(ent) ? ent[1] : null;
        const di = this._dests.findIndex(d => d.id === id); if (di < 0) continue;
        const r = this._r(fi, di); if (!r) continue;
        const ang = this._bearing(face, r, s.behind && k === 1); if (ang === null) continue;
        let d = D[di]; if (ov) d = Object.assign({}, d, ov, { id: id + ':' + (ov.key || ov.en) });
        const lvl = this._chip(d, r, s.level, s.zone);
        cands.push({ d, r, ang, lvl, score: 20 - cands.length });
      }
      // a face with nothing listed ahead of the reader takes what its operator would say there; still none = no face at all (a one-sided light box)
      if (!cands.length) for (const id of WAY_FALLBACK[s.op] || []) {
        const di = this._dests.findIndex(d => d.id === id); if (di < 0 || (D[di].inside || []).includes(s.zone)) continue;
        const r = this._r(fi, di); if (!r || r.dist < 12) continue;
        const ang = this._bearing(face, r); if (ang === null) continue;
        cands.push({ d: D[di], r, ang, lvl: this._chip(D[di], r, s.level, s.zone), score: 10 - cands.length });
        if (cands.length >= 2) break;
      }
      s.faces.push({ side: k === 0 ? 1 : -1, fi, cands, sideIdx: k });
    }
  }
  _wayBlocks(s, f, g, st, H, maxPx) {
    const blocks = [];
    for (const c of f.cands) {
      const d = c.d;
      blocks.push({ type: d.kind === 'facility' ? 'fac' : d.kind === 'gatex' ? 'gatex' : 'dir', ang: c.ang, lvl: c.lvl, d, score: c.score });
    }
    return this._layBlocks(blocks, s, g, H, maxPx, st, 3);
  }
  // v26: at most `max` places on a face; the first is drawn at full size, a second one under the same arrow and floor chip shares them (as on the real
  // boards), and what does not fit leaves.
  _layBlocks(blocks, s, g, H, maxPx, st, max) {
    const ty = this._ty(s), lk = b => b.ang + '|' + (b.lvl ? b.lvl.dir + b.lvl.label : '');
    blocks.sort((a, b) => b.score - a.score); blocks.length = Math.min(blocks.length, max);
    for (const b of blocks) { if (b !== blocks[0] && b.type === 'dir' && blocks[0].type === 'dir' && lk(b) === lk(blocks[0])) b.na = true; b.w = this._measureBlock(g, b, H, st, ty); }
    this._fitBlocks(blocks, maxPx, st.accentPos === 'left' ? H * 1.25 : 0);
    // order: left-pointing, ahead, right-pointing; a block that shares the arrow sits on the far side of it
    const key = b => (b.ang < 0 ? 0 : !b.ang ? 1 : 2) * 10 + (b.ang < 0 ? b.ang / 90 : -b.ang / 90) + (b.type === 'exit' ? (b.ang <= 0 ? -5 : 5) : 0) + (b.na ? (b.ang > 0 ? -0.01 : 0.01) : 0);
    return blocks.sort((a, b) => key(a) - key(b));
  }

  // Turn candidates into drawable blocks, fitting the sign width.
  _blocks(s, face, maxPx, g) {
    const H = s.h * this.PPM;
    const maxDir = 2;
    const blocks = [];
    let nDir = 0, nFac = 0;
    const exitGroups = new Map();
    for (const c of face.cands) {
      if (c.ang === null) continue;
      if (c.d.kind === 'exit') {
        const k = c.ang + '|' + (c.lvl ? c.lvl.dir : 0);
        let e = exitGroups.get(k); if (!e) exitGroups.set(k, e = { type: 'exit', ang: c.ang, lvl: c.lvl, nos: [], score: c.score, dests: [] });
        e.nos.push(EXIT_INFO[c.d.exit].no); e.dests.push(c.d); e.score = Math.max(e.score, c.score);
      } else if (c.d.kind === 'facility') {
        if (nFac >= (s.major ? 2 : 1)) continue;
        blocks.push({ type: 'fac', ang: c.ang, lvl: c.lvl, d: c.d, score: c.score }); nFac++;
      } else {
        if (nDir >= maxDir) continue;
        blocks.push({ type: 'dir', ang: c.ang, lvl: c.lvl, d: c.d, score: c.score }); nDir++;
      }
    }
    for (const e of [...exitGroups.values()].sort((a, b) => b.score - a.score).slice(0, s.major ? 2 : 1)) {
      e.nos.sort((a, b) => +a - +b);
      const lo = +e.nos[0], hi = +e.nos[e.nos.length - 1];
      e.label = e.nos.length >= 3 && hi - lo <= 12 ? `${e.nos[0]}–${e.nos[e.nos.length - 1]}` : e.nos.slice(0, 3).join('・');
      blocks.push(e);
    }
    return this._layBlocks(blocks, s, g, H, maxPx, STYLES[s.op] || STYLES.metro, 2);
  }

  _ty(s) { return tyOf(s.h); }
  _measureBlock(g, b, H, st, ty) {
    const pad = H * 0.22, arrow = b.na ? 0 : H * 0.78, lvl = b.lvl && !b.na ? H * 0.9 : 0;
    if (b.type === 'exit') {
      g.font = EN(H * 0.62, 800); const nw = measW(g, b.label);
      g.font = JA(H * ty.ja, 900); const jw = measW(g, '出口');
      g.font = EN(H * ty.en, 800); const ew = measW(g, 'Exit');
      return pad * 2 + arrow + lvl + H * 0.12 + Math.max(jw, ew) + H * 0.14 + nw + pad * 0.5;
    }
    if (b.type === 'gatex') {
      g.font = JA(H * ty.ja, 900); const jw = measW(g, b.d.ja); g.font = EN(H * ty.en, 800); const ew = measW(g, b.d.en);
      return pad * 2 + arrow + lvl + H * 0.7 + Math.max(jw, ew) + pad * 0.5;
    }
    if (b.type === 'fac') {
      const fi = FACILITY_INFO[b.d.fac];
      g.font = JA(H * ty.ja, 700); const jw = measW(g, fi.ja);
      g.font = EN(H * ty.en, 700); const ew = measW(g, fi.en);
      return pad * 2 + arrow + lvl + H * 0.8 + Math.max(jw, ew) + pad * 0.3;
    }
    const d = b.d;
    const ja = this._ja(d), en = this._en(d, st);
    g.font = JA(H * ty.ja, 700); const jw = measW(g, ja);
    g.font = EN(H * ty.en, 700); const ew = measW(g, en);
    const badges = this._badges(d).length;
    return pad * 2 + arrow + lvl + badges * H * 0.62 + H * 0.08 + Math.max(jw, ew);
  }
  // v25: choose which blocks stay and how big each is. The first block (highest score: the route's destination on a way sign) is full
  // size; the others are drawn smaller (uniform scale SECOND_K, then MIN_K) and the lowest scoring ones leave until the row fits.
  // A lone block that is still too wide is shrunk (down to 0.6) so that it never needs a horizontal squeeze.
  _fitBlocks(blocks, maxPx, extra = 0) {
    for (const b of blocks) { b.w0 = b.w; b.k = 1; }
    if (!blocks.length) return blocks;
    blocks.sort((a, b) => b.score - a.score);
    const tot = () => blocks.reduce((a, b) => a + b.w0 * b.k, 0) + extra;
    for (let i = 1; i < blocks.length; i++) blocks[i].k = SECOND_K;
    while (blocks.length > 1 && tot() > maxPx) {
      // first shrink the secondary blocks to the minimum, then drop the lowest scoring one
      for (const b of blocks.slice(1)) b.k = MIN_K;
      if (tot() <= maxPx) break;
      blocks.pop();
      for (let i = 1; i < blocks.length; i++) blocks[i].k = SECOND_K;
    }
    // v26: the lead keeps its letter height: a long name is set a little condensed first (the row is squeezed to the board in _drawDir), only then smaller
    if (blocks.length === 1 && tot() > maxPx) blocks[0].k = Math.min(1, Math.max(0.6, (maxPx - extra) / blocks[0].w0 / SQUEEZE));
    for (const b of blocks) b.w = b.w0 * b.k;
    return blocks;
  }
  _badges(d) {
    if (d.kind === 'line') return d.lines || [d.line];
    return [];
  }
  _ja(d) {
    if (d.kind === 'exit') return '出口';
    if (d.kind === 'line' && d.line === 'nankai') return '南海線 なんば駅';
    if (d.id === 'yotsubashi') return '四つ橋線・JR線';
    return d.ja;
  }
  _en(d, st) {
    let t = d.id === 'yotsubashi' ? 'Yotsubashi / JR Lines' : d.en;
    if (d.kind === 'line' && d.line === 'nankai') t = 'Nankai Line';
    // v25: only generic words follow the lower-case style; proper names (shops, lines, stations, gates, areas) keep their capitals
    return st && st.lower && LOWER_KINDS.has(d.kind) ? t.toLowerCase().replace(/(\d)f\b/g, '$1F') : t;      // v23: floors keep their capital F
  }

  // ===========================================================================
  // DRAWING
  // ===========================================================================
  async _draw(yieldNow) {
    const atlas = this.atlas = new Atlas(2048, 1536);
    let tSlice = performance.now();
    const gAtlas = this.guideAtlas = new Atlas(this.lowQ ? 1024 : 2048);
    this.fg.drawAll();      // v23: the floor guide textures (private atlas), once each
    const meas = document.createElement('canvas').getContext('2d');
    const P = this.PPM;
    const cache = new Map();
    const lay = (s) => {
      const st = STYLES[s.op] || STYLES.metro, maxPx = (s.maxW || s.w || 4) * P, H = s.h * P;
      for (const f of s.faces) {
        if (s.kind === 'esc') f.blocks = this._escBlocks(s, f, meas, st, H);
        else if (s.kind === 'exitHang') f.blocks = this._exitHangBlocks(s, f, meas, st, H, maxPx);
        else if (f.tracks) f.blocks = [];
        else if (s.ride) f.blocks = this._footBlocks(s, f, meas, st, H, this._trackLay(meas, s, H).W);      // the track side sets the width
        else if (s.kind === 'way' || s.kind === 'dirs') f.blocks = this._wayBlocks(s, f, meas, st, H, maxPx);
        else if (s.kind === 'gate') f.blocks = [];
        else f.blocks = this._blocks(s, f, maxPx, meas);
      }
    };
    for (const s of this.signs) if (HUNG.has(s.kind)) lay(s);
    this._thin();
    for (const s of this.signs) {
      if (yieldNow && performance.now() - tSlice > 25) { await yieldNow(); tSlice = performance.now(); }
      if (s.kind === 'fguide' || s.dead) continue;
      const st = STYLES[s.op] || STYLES.metro;
      if (HUNG.has(s.kind)) {
        // decide physical width from both faces' content
        const H = s.h * P;
        if ((s.kind === 'hang' || s.kind === 'way') && s.faces.every(f => !f.blocks.length)) { s.dead = true; continue; }
        if (!s.w) {
          let need = 0;
          if (!s.ride) for (const f of s.faces) need = Math.max(need, f.blocks.reduce((a, b) => a + b.w, 0) + (st.accentPos === 'left' ? H * 1.25 : 0));
          if (s.kind === 'gate') need = Math.max(need, this._gateNeed(meas, s));
          if (s.kind === 'dirs') need = Math.max(need, this._trackLay(meas, s, H).W);
          s.w = Math.max(s.kind === 'esc' ? 2.2 : 1.6, Math.min(s.maxW || 6, need / P + 0.1));
          if (s.kind !== 'gate' && s.kind !== 'dirs') this._settle(s);
        }
      }
      // draw each face
      for (const f of s.faces) {
        // v26: a face with nothing to say is not drawn: the plain back of a one-sided light box, no wordmark slab
        if (['way', 'hang', 'esc', 'exitHang', 'dirs'].includes(s.kind) && !f.tracks && !(f.blocks || []).length) { f.back = true; continue; }
        if (f.blocks && f.blocks.length) f.em = this._mainEm(s, f);      // metres, the tallest English line (read by the sign tests)
        const isGuide = s.kind === 'guide';
        const ppm = isGuide ? this.GPPM : P;
        const wpx = Math.round(s.w * ppm), hpx = Math.round(s.h * ppm);
        const sig = this._sig(s, f);
        let rect = sig && cache.get(sig);
        if (!rect) {
          rect = (isGuide ? gAtlas : atlas).alloc(wpx, hpx);
          rect.guide = isGuide;
          const g = rect.page.g;
          g.save(); g.beginPath(); g.rect(rect.x, rect.y, rect.w, rect.h); g.clip(); g.translate(rect.x, rect.y);
          const t0 = performance.now();
          try { this._drawFace(g, s, f, rect.w, rect.h, st); } catch (e) { console.warn('[signage] face', s.kind, e); }
          const pk = this.profile || (this.profile = {}); pk[s.kind] = (pk[s.kind] || 0) + performance.now() - t0;
          g.restore();
          if (sig) cache.set(sig, rect);
          rect.em = f.em || 0;
        } else if (!f.em) f.em = rect.em;
        f.rect = rect;
      }
    }
    // textures
    const mk = (p) => {
      const t = new THREE.CanvasTexture(p.canvas);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = Math.max(4, (this.ctx.engine && this.ctx.engine.quality && this.ctx.engine.quality.anisotropy) || 4);      // v25: 4 on the low tier too (it was 1): a sign seen at 45 degrees stays sharp
      t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
      return t;
    };
    this.pageMats = new Map();
    for (const p of [...atlas.pages, ...gAtlas.pages, ...(this.fg.atlas ? this.fg.atlas.pages : [])]) {
      const tex = mk(p);
      const m = faceMat(tex);
      this.pageMats.set(p, m);
      p.tex = tex;
    }
    this.stats = { pages: atlas.pages.length + gAtlas.pages.length, faces: cache.size, guidePages: this.fg.atlas ? this.fg.atlas.pages.length : 0, guideBoards: this.fg.boards.length };
  }
  // v27: ONE BOARD PER MESSAGE ON A SIGHTLINE. Of two overhead boards that a walker sees one behind the other within 25 m, the one that says nothing the other
  // does not say (same places, same arrows, same floors) goes: its face is left out, and a board with no face left is not hung. Walked in reading order, so
  // the first board stays, unless the next one says more.
  _thin() {
    const all = [], w = this.ctx.world;
    for (const s of this.signs) if (HUNG.has(s.kind) && s.kind !== 'gate') for (const f of s.faces) {
      if (f.tracks && s.mode === 'edge') continue;
      const say = f.tracks ? [`T|${s.line}|${TRACK_ARROW[s.mode]}`] : (f.blocks || []).map(b => b.ahead || `${b.type}|${b.d ? b.d.id.split(':')[0] : b.label || b.en}|${b.ang}|${b.lvl ? b.lvl.label : ''}`);
      if (say.length) all.push({ s, f, say, nx: s.nx * f.side, nz: s.nz * f.side });
    }
    const open = (a, b, d) => { for (let i = 1; i < d; i++) if (!isOpenCell(w, a.s.level, a.s.x + (b.s.x - a.s.x) * i / d, a.s.z + (b.s.z - a.s.z) * i / d)) return false; return true; };
    // reading order: the walker comes from the side the face points to
    all.sort((a, b) => (b.s.x * b.nx + b.s.z * b.nz) - (a.s.x * a.nx + a.s.z * a.nz));
    // a board at an escalator, a track board and a platform's exit board belong to their place and stay; the ones that only confirm the way give in
    const can = o => o.s.kind === 'hang' || o.s.kind === 'way';
    this.thinned = [];
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i], b = all[j];
      if (a.out || b.out || a.s === b.s || a.s.level !== b.s.level || a.nx * b.nx + a.nz * b.nz < 0.9) continue;
      const dx = b.s.x - a.s.x, dz = b.s.z - a.s.z, d = Math.hypot(dx, dz);
      if (d > 25 || Math.abs(dx * a.nz - dz * a.nx) > 5 || !open(a, b, d)) continue;
      const o = can(b) && b.say.every(q => a.say.includes(q)) ? b : can(a) && a.say.every(q => b.say.includes(q)) ? a : null;
      if (o) { o.out = true; this.thinned.push([o.s.id, o.s.level, o.s.x, o.s.z, o.f.side, (o === a ? b : a).s.id, +d.toFixed(1)]); }
    }
    // a board goes whole or stays whole (r3: the automatic ones too): one blank side in the middle of a corridor is worse than a second reading
    for (const o of all) if (o.out && can(o) && all.some(q => q.s === o.s && !q.out)) { o.out = false; this.thinned = this.thinned.filter(q => q[0] !== o.s.id); }
    for (const o of all) if (o.out) o.f.blocks = [];
    for (const s of this.signs) if (HUNG.has(s.kind) && s.kind !== 'gate' && s.faces.every(f => !f.tracks && !(f.blocks || []).length)) s.dead = true;
  }
  _mainEm(s, f) {
    const lead = f.blocks.reduce((a, b) => (b.score > a.score ? b : a));
    return lead.type === 'lvlBig' ? s.h * ESC_TO : lead.type === 'here' ? s.h * ESC_HERE : lead.type === 'exitBig' ? EN_M : this._ty(s).en * s.h * (lead.k || 1);
  }
  // which way "plus" (south / east) lies for the reader of face f (+1 right, -1 left)
  _orient(s, f) {
    const nx = s.nx * f.side, nz = s.nz * f.side, fx = -nx, fz = -nz, rx = -fz, rz = fx;
    const B = PLATFORM_BOARDS[s.line];
    return Math.sign(B && B.axis === 'z' ? rz : rx) || 1;
  }
  _sig(s, f) {
    if (s.kind === 'guide') return null;
    if (s.kind === 'platName' || s.kind === 'wallName') return `${s.kind}|${s.line}|${s.w.toFixed(2)}|${s.h}|${this._orient(s, f)}`;
    if (s.kind === 'column') return `col|${s.code}|${s.w.toFixed(2)}`;
    if (f.tracks) return `dirs|${s.line}|${s.mode}|${s.track || ''}|${s.plat || ''}|${s.w.toFixed(2)}|${s.h}|${this._trackHalves(s, f).map(q => q.t.no).join()}`;
    const b = (f.blocks || []).map(x => `${x.type}:${x.ang}:${x.lvl ? x.lvl.dir + x.lvl.label : ''}${x.dir || ''}${x.stairs ? 's' : ''}${x.al || x.left ? 'l' : x.pack ? 'p' : ''}:${x.d ? x.d.id : x.label}:${(x.k || 1).toFixed(2)}`).join(',');
    return `${s.kind}|${s.op}|${s.w.toFixed(2)}|${s.h}|${b}|${s.gate ? s.gate.id + f.side : ''}|${s.exit ? s.exit.id : ''}|${s.op === 'walk' ? walkStreet(s.x).no : ''}`;
  }

  _drawFace(g, s, f, W, H, st) {
    if (f.tracks) return this._drawTracks(g, s, f, W, H, st);
    switch (s.kind) {
      case 'column': return this._drawColumn(g, s, W, H);
      case 'hang': case 'way': case 'dirs': return this._drawDir(g, s, f, W, H, st);
      case 'esc': return this._drawDir(g, s, f, W, H, st);
      case 'exitHang': return this._drawDir(g, s, f, W, H, st);
      case 'gate': return this._drawGate(g, s, f, W, H, st);
      case 'platName': return this._drawPlatName(g, s, f, W, H);
      case 'wallName': return this._drawPlatName(g, s, f, W, H, true);
      case 'guide': return this._drawGuide(g, s, f, W, H);
    }
  }

  _bg(g, W, H, st, s) {
    g.fillStyle = st.bg; g.fillRect(0, 0, W, H);
    // subtle back-lit gradient (diffuser panel)
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, 'rgba(255,255,255,0.05)'); gr.addColorStop(1, 'rgba(0,0,0,0.06)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    if (st.accentPos === 'top') { g.fillStyle = st.accent; g.fillRect(0, 0, W, Math.max(3, H * 0.07)); }
    if (st.accentPos === 'bottom') { g.fillStyle = st.accent; g.fillRect(0, H - Math.max(3, H * 0.08), W, Math.max(3, H * 0.08)); }
  }

  _drawColumn(g, s, W, H) {
    g.fillStyle = '#74070f'; g.fillRect(0, 0, W, H);      // a darker line red: the lit #E5171F went salmon in the bright concourse (white on it under 3:1)
    g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    fitFont(g, s.code, p => EN(p, 800), H * 0.78, W * 0.9); g.fillText(s.code, W / 2, H * 0.54);
  }
  _drawDir(g, s, f, W, H, st) {
    this._bg(g, W, H, st, s);
    let x0 = 0;
    if (st.accentPos === 'left') {
      // NAMBAWALK street tag
      const ws = walkStreet(s.x);
      g.fillStyle = ws.color; g.fillRect(0, 0, H * 1.2, H);
      g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = JA(H * 0.3, 900); g.fillText(ws.ja, H * 0.6, H * 0.4);
      g.font = EN(H * 0.15, 700); g.fillText('NAMBAWALK', H * 0.6, H * 0.74);
      x0 = H * 1.25;
    }
    let blocks = f.blocks || [];
    if (!blocks.length) return;
    // v39: the "you are here" floor stands apart at the end of the board (alone on the board: in the middle)
    const here = blocks.find(b => b.type === 'here');
    if (here) {
      blocks = blocks.filter(b => b !== here);
      const left = here.left;
      const end = here.pack && blocks.every(b => b.ang < 0) ? Math.min(W, blocks.reduce((a, b) => a + b.w, 0) + H * 0.1 + here.w) : W;      // pack: right behind the words, not at the far end
      g.save(); g.translate(!blocks.length ? (W - here.w) / 2 : left ? 0 : end - here.w, 0); this._drawHere(g, here, H, st); g.restore();
      if (!blocks.length) return;
      if (left) x0 += here.w; else W = end - here.w;
    }
    if (s.kind === 'dirs' && s.line === 'nankai') return this._drawPlatGate(g, s, f, blocks[0], H, st);
    // distribute: left group from left, right group from right, ahead group centred
    const L = blocks.filter(b => b.ang != null && (b.ang < 0 || b.al)), Rr = blocks.filter(b => b.ang > 0 && !b.al), C = blocks.filter(b => !(b.ang < 0) && !(b.ang > 0));
    const wL = L.reduce((a, b) => a + b.w, 0), wC = C.reduce((a, b) => a + b.w, 0), wR = Rr.reduce((a, b) => a + b.w, 0);
    const avail = W - x0;
    const scale = Math.min(1, avail / Math.max(1, wL + wC + wR));
    let pos = [];
    let x = x0;
    for (const b of L) { pos.push([b, x]); x += b.w * scale; }
    const endL = x;
    let xr = W;
    const posR = [];
    for (let i = Rr.length - 1; i >= 0; i--) { xr -= Rr[i].w * scale; posR.unshift([Rr[i], xr]); }
    let xc = Math.max(endL, Math.min(xr - wC * scale, endL + (xr - endL - wC * scale) / 2));
    for (const b of C) { pos.push([b, xc]); xc += b.w * scale; }
    pos = pos.concat(posR);
    g.save();
    if (scale < 1) { /* squeeze horizontally like a real overfull sign */ }
    let lastEnd = null;
    for (const [b, bx] of pos) {
      if (lastEnd != null && bx > 2 && Math.abs(bx - lastEnd) < 2) { g.fillStyle = st.div; g.fillRect(bx - 1, H * 0.12, 2, H * 0.76); }
      const k = b.k || 1;
      g.save(); g.translate(bx, H * (1 - k) / 2); g.scale(scale * k, k);
      this._drawBlock(g, s, b, b.w0 || b.w, H, st);
      g.restore();
      lastEnd = bx + b.w * scale;
    }
    g.restore();
  }

  _drawBlock(g, s, b, w, H, st) {
    const pad = H * 0.22, A = H * 0.78, ty = this._ty(s);
    const right = b.ang > 0 && !b.al;      // al: the arrow stands before the words (the floor tile has the right-hand end)
    const hasArrow = b.ang != null && !b.na;
    let x = pad;
    if (b.type === 'lvlBig') {
      // the floor is the big thing; v26: のぼり / UP is gone, the arrow beside the floor says it. v39: bigger, the pictogram smaller
      picto(g, b.stairs ? 'stairs' : 'escalator', H * 0.41, H / 2, H * 0.62, st.bg, st.fg);
      drawArrow(g, H * 1.06, H * 0.5, H * 0.68, b.dir > 0 ? 0 : 180, st.arrow);
      g.fillStyle = st.fg; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.font = EN(H * ESC_TO, 800); g.fillText(b.label, H * 1.4, H * 0.53);
      return;
    }
    if (b.type === 'area') {
      g.fillStyle = st.fg; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.font = JA(H * ty.ja, 700); g.fillText(b.ja, pad, H * ty.jaY);
      g.fillStyle = st.fg; g.font = EN(H * ty.en, 700); g.fillText(b.en, pad, H * ty.enY);
      return;
    }
    if (b.type === 'exitBig') {
      const info = s.info;
      g.fillStyle = st.exitBg; g.fillRect(0, 0, w, H);
      g.fillStyle = st.exitFg; g.textBaseline = 'middle'; g.textAlign = 'left';
      drawArrow(g, pad + H * 0.32, H / 2, H * 0.62, 0, st.exitFg);
      const xx = pad + H * 0.75;
      g.font = JA(H * ty.ja, 900); g.fillText('出口', xx, H * ty.jaY); const jw = measW(g, '出口');
      g.font = EN(H * ty.en, 800); g.fillText('Exit', xx, H * ty.enY);
      const nx = xx + Math.max(jw, measW(g, 'Exit')) + H * 0.2;
      g.font = EN(H * 0.86, 900); g.fillText(info.no, nx, H * 0.55);
      return;
    }
    if (b.type === 'gatex') {
      // v23: the yellow "出口 Exit · 中央改札口 Central Gate" block of a Nankai platform sign (arrow + level tag as for any block)
      g.fillStyle = st.exitBg; g.fillRect(0, 0, w, H);
      const gax = right ? w - pad - A / 2 : pad + A / 2;
      if (hasArrow) drawArrow(g, gax, H / 2, A * 0.86, b.ang, st.exitFg);
      let gx = right ? pad * 0.6 : hasArrow ? pad + A + H * 0.08 : pad;
      if (b.lvl) { this._lvlTag(g, right ? w - pad - A - H * 0.92 : gx, H, b.lvl, st.exitFg, st.exitBg); if (!right) gx += H * 0.92; }
      g.fillStyle = st.exitFg; rr(g, gx, H * 0.2, H * 0.6, H * 0.6, H * 0.08); g.fill();
      g.fillStyle = st.exitBg; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = JA(H * 0.28, 900); g.fillText('出口', gx + H * 0.3, H * 0.4);
      g.font = EN(H * 0.17, 800); g.fillText('EXIT', gx + H * 0.3, H * 0.66);
      gx += H * 0.7;
      g.fillStyle = st.exitFg; g.textAlign = 'left';
      g.font = JA(H * ty.ja, 900); g.fillText(b.d.ja, gx, H * ty.jaY);
      g.font = EN(H * ty.en, 800); g.fillText(b.d.en, gx, H * ty.enY);
      return;
    }
    if (b.type === 'exit') {
      g.fillStyle = st.exitBg; g.fillRect(0, 0, w, H);
      const ax = right ? w - pad - A / 2 : pad + A / 2;
      if (hasArrow) drawArrow(g, ax, H / 2, A * 0.86, b.ang, st.exitFg);
      x = right ? pad * 0.6 : hasArrow ? pad + A + H * 0.08 : pad;
      if (b.lvl) { this._lvlTag(g, right ? w - pad - A - H * 0.92 : x, H, b.lvl, st.exitFg, st.exitBg); if (!right) x += H * 0.92; }
      g.fillStyle = st.exitFg; g.textBaseline = 'middle'; g.textAlign = 'left';
      g.font = JA(H * ty.ja, 900); g.fillText('出口', x, H * ty.jaY);
      g.font = EN(H * ty.en, 800); g.fillText('Exit', x + H * 0.02, H * ty.enY);
      g.font = JA(H * ty.ja, 900); const jw = measW(g, '出口'); g.font = EN(H * ty.en, 800); const ew = measW(g, 'Exit');
      g.font = EN(H * 0.62, 800); g.fillText(b.label, x + Math.max(jw, ew) + H * 0.14, H * 0.54);
      return;
    }
    // arrow
    const ax = right ? w - pad - A / 2 : pad + A / 2;
    if (hasArrow) {
      if (st.arrowBg) { g.fillStyle = st.arrowBg; g.beginPath(); g.arc(ax, H / 2, A * 0.5, 0, Math.PI * 2); g.fill(); }
      drawArrow(g, ax, H / 2, st.arrowBg ? A * 0.66 : A * 0.86, b.ang, st.arrowBg ? '#ffffff' : st.arrow);
    }
    x = right ? pad * 0.5 : hasArrow ? pad + A + H * 0.1 : pad;
    if (b.lvl && !b.na) {
      const lx = right ? w - pad - A - H * 0.92 : x;
      this._lvlTag(g, lx, H, b.lvl, st.fg, st.bg);
      if (!right) x += H * 0.92;
    }
    if (b.type === 'fac') {
      const fi = FACILITY_INFO[b.d.fac];
      picto(g, fi.picto, x + H * 0.36, H / 2, H * 0.66, st.bg, st.fg);
      x += H * 0.8;
      g.fillStyle = st.fg; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.font = JA(H * ty.ja, 700); g.fillText(fi.ja, x, H * ty.jaY);
      g.fillStyle = st.fg; g.font = EN(H * ty.en, 700); g.fillText(st.lower ? fi.en.toLowerCase() : fi.en, x, H * ty.enY);
      return;
    }
    const d = b.d;
    for (const ln of this._badges(d)) { lineBadge(g, ln, x + H * 0.27, H / 2, H * 0.26); x += H * 0.62; }
    if (this._badges(d).length) x += H * 0.04;
    g.fillStyle = st.fg; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.font = JA(H * ty.ja, 700); g.fillText(this._ja(d), x, H * ty.jaY);
    g.font = EN(H * ty.en, 700); g.fillText(this._en(d, st), x, H * ty.enY);
    // v26: the thin rule in the colour of the place between the two rows, as on the Nankai / Namba CITY boards
    if (st.rule) { const jw = (g.font = JA(H * ty.ja, 700), measW(g, this._ja(d))), ew = (g.font = EN(H * ty.en, 700), measW(g, this._en(d, st))); g.fillStyle = (LINES[d.line] || {}).color || RULE_COLOR[d.id.split(':')[0]] || st.fg; g.fillRect(x, H * (ty.jaY + ty.ja * 0.56), Math.max(jw, ew), Math.max(2, H * 0.03)); }
  }
  // v39: the floor you are on: 現在地 HERE on red (the tab of the floor guides) over the floor, on a tile in the board's colours turned round
  _drawHere(g, b, H, st) {
    const x = H * 0.09, w = b.w - H * 0.18, y = H * 0.06, h = H * 0.88, cap = H * 0.25;
    g.fillStyle = st.fg; g.fillRect(x, y, w, h); g.fillStyle = '#d7191f'; g.fillRect(x, y, w, cap);
    g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillStyle = '#ffffff';
    g.font = JA(H * 0.19, 900); const jw = measW(g, '現在地'); g.font = EN(H * 0.18, 800); const ew = measW(g, 'HERE'), x0 = x + (w - jw - ew - H * 0.08) / 2;
    g.fillText('HERE', x0 + jw + H * 0.08 + ew / 2, y + cap * 0.54); g.font = JA(H * 0.19, 900); g.fillText('現在地', x0 + jw / 2, y + cap * 0.52);
    g.fillStyle = st.bg; g.font = EN(H * ESC_HERE, 800); g.fillText(b.label, x + w / 2, y + cap + (h - cap) * 0.53);
  }
  _lvlTag(g, x, H, lvl, fg, bg) {
    // v25: 0.86 H x 0.62 H (was 0.68 x 0.5), the floor label 0.40 H (was 0.26 H)
    const w = H * 0.86, h = H * 0.62, y = (H - h) / 2;
    g.strokeStyle = fg; g.lineWidth = Math.max(1.5, H * 0.04);
    rr(g, x, y, w, h, h * 0.18); g.stroke();
    g.fillStyle = fg;
    const tx = x + w * 0.19, ty = H / 2;
    g.beginPath();
    if (lvl.dir > 0) { g.moveTo(tx, ty - h * 0.22); g.lineTo(tx + h * 0.17, ty + h * 0.12); g.lineTo(tx - h * 0.17, ty + h * 0.12); }
    else { g.moveTo(tx, ty + h * 0.22); g.lineTo(tx + h * 0.17, ty - h * 0.12); g.lineTo(tx - h * 0.17, ty - h * 0.12); }
    g.closePath(); g.fill();
    g.font = EN(H * 0.40, 800); g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(lvl.label, x + w * 0.63, ty + 1);
  }

  // escalator mouth. v39: every face says where the ride goes and, set apart, which floor this is: [▲ 2F | what is up there] [HERE 1F]
  //   side 1   read by whoever comes to the escalator (and by whoever steps off the next one opposite)
  //   side -1  read by whoever steps off: the next escalator, when it starts right ahead and has no board of its own (the Parks landings), else the way on
  _escBlocks(s, f, g, st, H) {
    const here = this._hereBlock(s, g, H);
    const room = (s.maxW || 4) * this.PPM - here.w, next = f.side === 1 ? null : this._rideAhead(s);
    const blocks = f.side === 1 ? this._rideBlocks(s, f, g, st, H, room, s.rampIds, s.end) : next ? this._rideBlocks(s, f, g, st, H, room, next.ids, next.end) : this._blocks(s, f, room, g);
    f.esc = true;
    // The tile goes to the end of the board that people stepping off have in front of them, and never next to an arrow that points at it: a right-hand arrow
    // moves before its words when the tile takes the right-hand end; next to a left-hand arrow the tile stays on the right, close behind the words when they step off on the left.
    if (f.side !== 1) {
      const off = s.rampIds.map(i => LAYOUT.ramps[i]).filter(r => r.move !== (s.end === 'low' ? 1 : -1)).map(r => { const e = rampEnds(r)[s.end]; return (s.x - e.x) * s.nz - (s.z - e.z) * s.nx; });
      const u = off.length ? off.reduce((a, b) => a + b, 0) / off.length : 0, toR = blocks.some(b => b.ang > 0);      // u: where they step off, metres to the right of the board's middle as they read it
      here.left = toR ? u < 0.2 : u < -1.3 && !blocks.some(b => b.ang < 0);
      here.pack = !here.left && Math.min(0, ...off) < -0.3;
      if (toR && !here.left) for (const b of blocks) if (b.ang > 0) b.al = true;
    }
    blocks.push(here);
    return blocks;
  }
  // v39: the back of the track board at a Midosuji escalator foot: [up, B1F | what is there] [HERE B2F]
  _footBlocks(s, f, g, st, H, maxPx) {
    const rs = this.banks.get(s.ride); if (!rs) return [];
    const here = this._hereBlock(s, g, H), blocks = this._rideBlocks(s, f, g, st, H, maxPx - here.w, rs.map(q => LAYOUT.ramps.indexOf(q)), 'low');
    blocks.push(here);
    return blocks;
  }
  _hereBlock(s, g, H) {
    const here = { type: 'here', label: LEVELS[s.level].label, ang: null, score: -1, k: 1 };
    g.font = JA(H * 0.19, 900); let hw = measW(g, '現在地') + H * 0.2; g.font = EN(H * 0.18, 800); hw += measW(g, 'HERE'); g.font = EN(H * ESC_HERE, 800);
    here.w = here.w0 = Math.max(hw, measW(g, here.label) + H * 0.16) + H * 0.18;
    return here;
  }
  // the escalator or stair that starts within 8 m straight ahead of people stepping off at board `s`, when no board hangs over it
  _rideAhead(s) {
    for (const [bk, rs] of this.banks) for (const end of ['low', 'high']) {
      if (bk === s.bank || (end === 'low' ? rs[0].lower : rs[0].upper) !== s.level || this.signs.some(q => q.kind === 'esc' && q.bank === bk && q.end === end)) continue;
      const E = rampEnds(rs[0])[end], dx = E.x - s.x, dz = E.z - s.z, on = dx * s.nx + dz * s.nz;
      if (E.dx * s.nx + E.dz * s.nz < -0.9 && on > 0 && on < 8 && Math.abs(dx * s.nz - dz * s.nx) < 3) return { ids: rs.map(q => LAYOUT.ramps.indexOf(q)), end };
    }
    return null;
  }
  // [arrow, floor | up to two places there] for the bank `ids` boarded at its `end`
  _rideBlocks(s, f, g, st, H, maxPx, ids, end) {
    const ty = this._ty(s), bankR = new Set(ids), via = [], r0 = LAYOUT.ramps[ids[0]], dir = end === 'low' ? 1 : -1, near = f.side === 1 ? 6 : 9;
    for (const c of f.cands) if (c.r.ramp >= 0 && bankR.has(c.r.ramp) && c.r.rampAt < near && c.d.kind !== 'facility') via.push(c);
    // v23: sign-only destinations that ride this bank (the café on 1F, the Central Gate on 3F) lead the list
    for (const d of this._allDests) {
      if (!d.manual || !d.escVia || (d.escZones && !d.escZones.includes(s.zone))) continue;
      const di = this._dests.findIndex(q => q.id === d.id), r = di >= 0 && this._r(f.fi, di);
      if (r && r.ramp >= 0 && bankR.has(r.ramp) && r.rampAt < near) via.unshift({ d, r, score: 50 });
    }
    const blocks = [{ type: 'lvlBig', dir, label: LEVELS[dir > 0 ? r0.upper : r0.lower].label, ang: 0, score: 99, stairs: ids.every(i => LAYOUT.ramps[i].kind === 'stairs') }];
    const seen = new Set();
    for (const c of via.sort((a, b) => b.score - a.score)) {
      if (seen.has(c.d.id) || blocks.length > 2) continue; seen.add(c.d.id);
      if (c.d.kind === 'exit') blocks.push({ type: 'exit', ang: null, nos: [EXIT_INFO[c.d.exit].no], label: EXIT_INFO[c.d.exit].no, score: c.score });
      else blocks.push({ type: 'dir', ang: null, d: c.d, score: c.score, ahead: f.side === 1 ? null : `dir|${c.d.id.split(':')[0]}|0|${c.lvl ? c.lvl.label : ''}` });      // ahead: what the ride says about the way on (for _thin)
    }
    if (blocks.length === 1) {
      // nothing on the route list: name the floor's area
      const other = dir > 0 ? r0.upper : r0.lower;
      const z = ZONES[r0.zone];
      blocks.push({ type: 'area', ja: z ? z.ja : other, en: z ? z.name : '', ang: null, score: 1 });
    }
    for (const b of blocks) {
      if (b.type === 'lvlBig') { g.font = EN(H * ESC_TO, 800); b.w = H * 1.52 + measW(g, b.label); }
      else if (b.type === 'area') { g.font = JA(H * ty.ja, 700); b.w = H * 0.5 + Math.max(measW(g, b.ja), (g.font = EN(H * ty.en, 700), measW(g, b.en))); }
      else b.w = this._measureBlock(g, b, H, st, ty) - H * 0.78;
    }
    // v25: the floor block (first) stays; the via blocks shrink, then leave, until the row fits
    const first = blocks.shift();
    this._fitBlocks(blocks, maxPx - first.w);
    first.w0 = first.w; first.k = 1; blocks.unshift(first);
    return blocks;
  }
  // r2: the way out on a Nankai platform: [arrow, exit] and [the gate] as two yellow plates either side of the free middle (NK_GAP).
  _drawPlatGate(g, s, f, b, H, st) {
    const W = s.w * this.PPM, m = W / 2, gap = NK_GAP * this.PPM / 2, ty = this._ty(s), pw = m - gap;
    g.fillStyle = st.exitBg; g.fillRect(0, 0, pw, H); g.fillRect(m + gap, 0, pw, H);
    const a = H * 0.86, e = H * 0.8, x0 = (pw - a - e - H * 0.2) / 2;
    drawArrow(g, x0 + a / 2, H / 2, a, b.ang || 0, st.exitFg);
    const ex = x0 + a + H * 0.2;
    g.fillStyle = st.exitFg; rr(g, ex, H * 0.1, e, e, H * 0.1); g.fill();
    g.fillStyle = st.exitBg; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = JA(H * 0.36, 900); g.fillText('出口', ex + e / 2, H * 0.37); g.font = EN(H * 0.26, 800); g.fillText('EXIT', ex + e / 2, H * 0.7);
    g.fillStyle = st.exitFg; const cx = m + gap + pw / 2, room = pw - H * 0.1;
    fitFont(g, b.d.ja, p => JA(p, 900), H * ty.ja, room); g.fillText(b.d.ja, cx, H * ty.jaY);
    g.font = EN(H * ty.en, 800); const e2 = H * ty.en * Math.min(1, room / measW(g, b.d.en));      // to the pixel: the name needs all of the plate for 9.5 px at 12 m
    g.font = EN(e2, 800); g.fillText(b.d.en, cx, H * ty.enY); f.em = e2 / this.PPM;
  }
  _exitHangBlocks(s, f, g, st, H, maxPx) {
    if (f.side === 1) {
      // facing the stairs: the exit itself
      const info = s.info;
      f.exitFace = true;
      const ty = this._ty(s); g.font = EN(H * ty.en, 800); const ew = measW(g, 'Exit'); g.font = JA(H * ty.ja, 900); const jw = measW(g, '出口'); g.font = EN(H * 0.86, 900);
      return [{ type: 'exitBig', w: Math.min(maxPx, H * 1.4 + Math.max(ew, jw) + measW(g, info.no)), ang: 0, score: 99 }];
    }
    return this._blocks(s, f, maxPx, g);
  }

  // v26: what a gate says: [line badge | the line (at Nankai the gate) in Japanese over English | the gate name]. The old lower band of directions (3 px on
  // a phone, and "JR Namba" through the Midosuji gates) is gone: the track boards beside it carry the directions. From the paid side: the yellow way out.
  _gateText(gt) {
    const ja = gt.ja.replace(/^千日前線\s*/, '');
    if (gt.line === 'nankai') return { bigJa: ja, bigEn: gt.name, smJa: '南海なんば駅', smEn: 'Nankai Namba Station' };
    return { bigJa: LINES[gt.line].ja, bigEn: LINES[gt.line].en, smJa: ja, smEn: gt.name.replace(LINES[gt.line].en + ' ', '') };
  }
  _gateLay(g, s) {
    const P = this.PPM, H = s.h * P, T = this._gateText(s.gate), en = Math.min(0.46 * P, H * 0.5), ja = H * 0.32, sm = H * 0.2;
    const w = (f, t) => { g.font = f; return measW(g, t); };
    const big = Math.max(w(JA(ja, 900), T.bigJa), w(EN(en, 800), T.bigEn)), small = Math.max(w(JA(sm, 700), T.smJa), w(EN(sm, 700), T.smEn));
    const xw = Math.max(w(JA(ja, 900), '出口'), w(EN(en, 800), 'Exit'));
    return { P, H, T, en, ja, sm, big, small, xw, W: H * 0.14 + H * 0.86 + big + H * 0.3 + small + H * 0.18 };
  }
  _gateNeed(g, s) { return this._gateLay(g, s).W; }
  _drawGate(g, s, f, W, H, st) {
    const L = this._gateLay(g, s), T = L.T, paid = this._paidSide(s, f);
    this._bg(g, W, H, st, s);
    f.em = L.en / L.P;
    g.textBaseline = 'middle'; g.textAlign = 'left';
    let x = H * 0.14, big = L.big;
    if (paid) {
      const w = H * 0.14 + H * 0.86 + L.xw + H * 0.16;
      g.fillStyle = st.exitBg; g.fillRect(0, 0, w, H);
      drawArrow(g, H * 0.5, H * 0.5, H * 0.66, 0, st.exitFg);
      g.fillStyle = st.exitFg; x = H; big = L.xw;
      g.font = JA(L.ja, 900); g.fillText('出口', x, H * 0.24); g.font = EN(L.en, 800); g.fillText('Exit', x, H * 0.68);
    } else {
      lineBadge(g, s.gate.line, x + H * 0.37, H * 0.5, H * 0.37); x = H;
      g.fillStyle = st.fg; g.font = JA(L.ja, 900); g.fillText(T.bigJa, x, H * 0.24); g.font = EN(L.en, 800); g.fillText(T.bigEn, x, H * 0.68);
      g.fillStyle = st.div; g.fillRect(x + big + H * 0.14, H * 0.16, 2, H * 0.68);
    }
    x += big + H * 0.3;
    g.fillStyle = st.fg; g.font = JA(L.sm, 700); g.fillText(paid ? T.bigJa : T.smJa, x, H * 0.36); g.font = EN(L.sm, 700); g.fillText(paid ? T.bigEn : T.smEn, x, H * 0.65);
  }
  _paidSide(s, f) {
    const face = this._faces[f.fi];
    const sp = walkCell(this.ctx.world, s.level, face.x, face.z);
    if (s.gate.line === 'nankai') return face.z > s.gate.at;
    return !!(sp && sp.paid);
  }

  // station name board (platform hanging, or on the tunnel wall)
  // v26 F8: the name 0.4 of the board in English, the next stations each side with an arrow the way the trains run, the line colour along the foot
  _drawPlatName(g, s, f, W, H, wall) {
    const B = PLATFORM_BOARDS[s.line], Lc = LINES[s.line], dark = s.line === 'nankai' && !wall;
    g.fillStyle = dark ? STYLES.nankai.bg : '#f6f6f3'; g.fillRect(0, 0, W, H);
    const fg = dark ? '#ffffff' : '#111111';
    g.fillStyle = Lc.color; g.fillRect(0, H * 0.86, W, H * 0.14);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffffff'; g.font = EN(H * 0.12, 800); g.fillText(B.here[2], W / 2, H * 0.935);
    g.fillStyle = fg; g.font = JA(H * 0.3, 900); g.fillText(B.here[0], W / 2, H * 0.2);
    g.font = EN(H * 0.5, 800); g.fillText(B.here[1], W / 2, H * 0.58); f.em = H * 0.5 / this.PPM;
    const o = this._orient(s, f), mid = measW(g, B.here[1]) / 2 + H * 0.12, room = W / 2 - mid - H * 0.42;
    for (const [q, sd] of [[o > 0 ? B.minus : B.plus, -1], [o > 0 ? B.plus : B.minus, 1]]) {
      if (!q) continue;
      drawArrow(g, W / 2 + sd * (W / 2 - H * 0.2), H * 0.45, H * 0.32, 90 * sd, fg);
      const x = W / 2 + sd * (W / 2 - H * 0.42); g.textAlign = sd < 0 ? 'left' : 'right'; g.fillStyle = fg;
      fitFont(g, q[0], p => JA(p, 700), H * 0.2, room); g.fillText(q[0], x, H * 0.3); fitFont(g, q[1], p => EN(p, 700), H * 0.24, room); g.fillText(q[1], x, H * 0.6);
    }
  }

  // v26 F1: the tracks of a board, left to right as the reader of face f sees them
  _trackHalves(s, f) {
    const fx = -s.nx * f.side, fz = -s.nz * f.side, rx = -fz, rz = fx;
    return s.tracks.map(t => ({ t, side: Math.sign(((t.rect[0] + t.rect[2]) / 2 - s.x) * rx + ((t.rect[1] + t.rect[3]) / 2 - s.z) * rz) || 1 })).sort((a, b) => a.side - b.side);
  }
  // Column widths of a track board, px. Two-way boards stack the English ("Umeda" / "Shin-Osaka") so that both halves fit between the
  // columns at the 0.44 m letter a phone needs at 12 m; an edge board has the room for one row.
  _trackLay(g, s, H) {
    const P = this.PPM, one = s.mode === 'edge', nk = s.line === 'nankai', slim = s.line === 'sennichimae' && s.mode === 'across', en = (nk ? 0.36 : slim ? 0.425 : EN_M) * P * Math.min(1, s.h / (one ? 0.8 : nk ? 1 : 0.95)), jaN = one ? H * 0.26 : H * 0.22;
    let ja = jaN;
    const dir = (t) => nk ? NANKAI_TRACKS[t.no] : [t.dirJa, t.dirEn.replace(/^for /, '')];
    const jaOf = (t) => dir(t)[0], words = (t) => one ? [dir(t)[1]] : dir(t)[1].split(nk ? ' ' : ' / ');      // the Nankai boards: the line; the number is the big thing
    let tw = 0;
    for (const t of s.tracks) { g.font = JA(ja, 700); tw = Math.max(tw, measW(g, jaOf(t))); g.font = EN(en, 800); for (const w of words(t)) tw = Math.max(tw, measW(g, w)); }
    const tight = !one && en > H * 0.45;      // r2: the low ceiling over the Sennichimae stairs: a smaller Japanese line makes room for the two English ones
    if (tight) ja = H * 0.17;
    const pad = (slim ? 0.075 : 0.14) * P, num = H * (one ? 0.76 : slim ? 0.64 : 0.72), ar = (slim ? 0.46 : 0.6) * P, arrow = one ? 0 : ar + pad,      // slim (r2): the Sennichimae board must fit between the column row and the track edge
      mid = s.mode === 'mouth' ? 1.25 * P : s.mode === 'gate' ? 0.9 * P : nk ? NK_GAP * P : 0;
    const half = pad + arrow + num + pad + tw + pad;
    return { P, one, nk, tight, ar, en, ja, jaOf, words, tw, pad, num, arrow, mid, half, W: one ? half : half * 2 + mid };
  }
  _drawTracks(g, s, f, W, H, st) {
    this._bg(g, W, H, st, s);
    // v39: the Midosuji platform boards carry the floor between the two directions (same board, same width: the halves close up by a tenth)
    const T = this._trackLay(g, s, H), hH = H * 0.8, here = s.line === 'midosuji' && s.mode === 'across' ? this._hereBlock(s, g, hH) : null;
    const k = here ? Math.min(1, (W - here.w - H * 0.06) / (T.W - T.pad)) : Math.min(1, W / T.W), Lc = LINES[s.line];
    if (!T.nk) { g.fillStyle = Lc.color; g.fillRect(0, H - Math.max(3, H * 0.05), W, Math.max(3, H * 0.05)); }      // the line colour under the text, as on the real boards
    f.em = (T.nk ? T.num * 0.88 : T.en) / T.P;      // main English line, metres (read by the sign tests)
    for (const { t, side } of this._trackHalves(s, f)) {
      const L = T.one || side < 0;
      g.save(); g.translate(L ? 0 : W, 0); g.scale(k, 1);
      const X = (v) => L ? v : -v;
      let x = T.pad;
      if (T.arrow) { drawArrow(g, X(x + T.ar / 2), H * 0.48, T.ar * 1.03, TRACK_ARROW[s.mode] * side, st.arrow); x += T.arrow; }
      const bx = L ? x : -x - T.num, by = H * 0.48 - T.num / 2;
      g.fillStyle = '#ffffff'; rr(g, bx, by, T.num, T.num, T.num * 0.1); g.fill();
      g.fillStyle = '#111111'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = EN(T.num * 0.88, 800); g.fillText(String(t.no), bx + T.num / 2, by + T.num * 0.4);
      g.font = EN(T.num * 0.2, 700); g.fillText('Track', bx + T.num / 2, by + T.num * 0.87);
      x += T.num + T.pad;
      g.textAlign = L ? 'left' : 'right'; g.fillStyle = st.fg;
      g.font = JA(T.ja, 700); g.fillText(T.jaOf(t), X(x), H * (T.one ? 0.2 : T.tight ? 0.1 : 0.135));
      g.font = EN(T.en, 800);
      const ws = T.words(t);
      ws.forEach((w, i) => g.fillText(w, X(x), H * (T.one ? 0.62 : T.tight ? 0.365 + i * 0.4 : 0.42 + i * 0.365)));
      g.restore();
    }
    if (T.one) return;
    g.fillStyle = st.div;
    if (T.nk) return;      // r2: the middle stays empty, a column stands in front of it
    if (here) { g.save(); g.translate((W - here.w) / 2, H * 0.17); this._drawHere(g, here, hH, st); g.restore(); return; }      // low on the board: its upper part is out of the picture at the last step
    if (!T.mid) { g.fillRect(W / 2 - 1, H * 0.1, 2, H * 0.78); return; }
    const m = T.mid * k, cx = W / 2;
    g.fillRect(cx - m / 2 - 1, H * 0.1, 2, H * 0.78); g.fillRect(cx + m / 2 - 1, H * 0.1, 2, H * 0.78);
    // v39: the floor the escalators go down to, as large as the middle allows (it was 0.4 m on the mouth board and missing before the gates): the mark and the arrow above it
    const gate = s.mode === 'gate', y = H * 0.24;
    if (gate) lineBadge(g, s.line, cx - H * 0.2, y, H * 0.17); else picto(g, 'escalator', cx - H * 0.2, y, H * 0.36, st.bg, st.fg);
    drawArrow(g, cx + H * 0.2, y, H * 0.32, 180, st.arrow);
    g.fillStyle = st.fg; g.textAlign = 'center'; g.textBaseline = 'middle'; fitFont(g, 'B2F', p => EN(p, 800), H * 0.56, m * 0.94); g.fillText('B2F', cx, H * 0.68);
  }

  // Floor guide map: "現在地 You are here"
  _drawGuide(g, s, f, W, H) {
    const op = s.op;
    const head = { walk: ['なんばウォーク', 'NAMBAWALK', '#d9a400'], city: ['なんばCITY', 'Namba CITY', '#1f6fb8'], parks: ['なんばパークス', 'namba parks', '#5c9e3f'],
      nankai: ['南海なんば駅', 'Nankai Namba Station', '#F08300'], metro: ['なんば駅 構内図', 'Namba Station Map', '#E5171F'], taka: ['高島屋 大阪店', 'Takashimaya Osaka', '#1d4a33'] }[op] || ['なんば', 'Namba', '#444'];
    g.fillStyle = '#fbfaf6'; g.fillRect(0, 0, W, H);
    const hh = H * 0.12;
    g.fillStyle = '#25282d'; g.fillRect(0, 0, W, hh);
    g.fillStyle = head[2]; g.fillRect(0, hh - 3, W, 3);
    g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.textAlign = 'left';
    g.font = JA(hh * 0.42, 900); g.fillText(head[0], hh * 0.35, hh * 0.45);
    const jw = measW(g, head[0]);
    g.font = EN(hh * 0.26, 600); g.fillStyle = '#c7ccd3'; g.fillText(head[1] + '  ·  フロアガイド Floor Guide', hh * 0.35 + jw + hh * 0.3, hh * 0.5);
    g.textAlign = 'right'; g.font = EN(hh * 0.9, 800); g.fillStyle = '#fff'; g.fillText(LEVELS[s.level].label, W - hh * 0.2, hh * 0.52);
    // map area
    const mx = H * 0.03, my = hh + H * 0.03, mw = W * 0.64, mh = H - my - H * 0.03;
    g.save(); g.beginPath(); g.rect(mx, my, mw, mh); g.clip();
    g.fillStyle = '#d9d5cc'; g.fillRect(mx, my, mw, mh);
    const scale = mh / 78; // px per metre
    // heads-up: you stand with your back to the walkable area → dot high on the map
    const cxp = mx + mw / 2, cyp = my + mh * (s.northUp ? 0.5 : 0.3);
    // orientation: heads-up = viewer's forward (into the wall) is up
    const fx = -s.nx, fz = -s.nz;
    const rot = s.northUp ? 0 : Math.atan2(fx, -fz); // angle to rotate world so forward → up
    g.translate(cxp, cyp); g.rotate(-rot); g.scale(scale, scale); g.translate(-s.x, -s.z);
    const R = Math.hypot(mw, mh) / scale / 2 + 4;
    drawFloor(g, this.ctx.world, s.level, THEMES.guide, { bounds: [s.x - R, s.z - R, s.x + R, s.z + R], businessBySlot });
    g.restore();
    // project helper (world → board px)
    const cr = Math.cos(-rot), sr = Math.sin(-rot);
    const proj = (x, z) => { const dx = (x - s.x) * scale, dz = (z - s.z) * scale; return [cxp + dx * cr - dz * sr, cyp + dx * sr + dz * cr]; };
    // shop numbers + directory
    const list = [];
    const R2 = Math.hypot(mw, mh) / scale / 2;
    for (const sl of LAYOUT.shopSlots) {
      if (sl.level !== s.level) continue;
      const b = businessBySlot[sl.id]; if (!b || b.cat === 'closed') continue;
      const [px, py] = proj(b.x, b.z);
      if (px < mx + 8 || px > mx + mw - 8 || py < my + 8 || py > my + mh - 8) continue;
      list.push({ b, px, py, d: Math.hypot(b.x - s.x, b.z - s.z) });
    }
    list.sort((a, b) => a.d - b.d);
    const shown = list.slice(0, 18);
    shown.sort((a, b) => a.py - b.py || a.px - b.px);
    g.save(); g.beginPath(); g.rect(mx, my, mw, mh); g.clip();
    shown.forEach((it, i) => {
      it.n = i + 1;
      g.fillStyle = '#2d3138'; g.beginPath(); g.arc(it.px, it.py, H * 0.022, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff'; g.font = EN(H * 0.026, 800); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(it.n), it.px, it.py + 0.5);
    });
    // ramps: escalator icons
    for (const r of LAYOUT.ramps) {
      if (r.lower !== s.level && r.upper !== s.level) continue;
      const [px, py] = proj((r.rect[0] + r.rect[2]) / 2, (r.rect[1] + r.rect[3]) / 2);
      if (px < mx || px > mx + mw || py < my || py > my + mh) continue;
      picto(g, r.kind === 'escalator' ? 'escalator' : 'stairs', px + H * 0.045, py - H * 0.045, H * 0.05, '#ffffff', '#3b6fb6');
    }
    // facilities
    for (const fc of this.facilities) {
      if (fc.level !== s.level) continue;
      const [px, py] = proj(fc.x + fc.nx, fc.z + fc.nz);
      if (px < mx || px > mx + mw || py < my || py > my + mh) continue;
      picto(g, FACILITY_INFO[fc.kind].picto, px, py, H * 0.055, '#ffffff', fc.kind === 'toilet' ? '#2b6cb0' : '#4a5568');
    }
    // exits
    for (const ex of LAYOUT.exits) {
      const info = EXIT_INFO[ex.id]; if (!info) continue;
      const r = LAYOUT.ramps.find(q => q.id === info.ramp); if (!r || (r.lower !== s.level && r.upper !== s.level)) continue;
      const E = rampEnds(r);
      const [px, py] = proj(E.low.x, E.low.z);
      if (px < mx || px > mx + mw || py < my || py > my + mh) continue;
      g.fillStyle = '#ffd400'; rr(g, px - H * 0.03, py - H * 0.022, H * 0.06, H * 0.044, 3); g.fill();
      g.fillStyle = '#111'; g.font = EN(H * 0.03, 800); g.textAlign = 'center'; g.fillText(info.no, px, py + 1);
    }
    // you are here
    const [hx, hy] = proj(s.x + s.nx * 1.2, s.z + s.nz * 1.2);
    g.fillStyle = 'rgba(230,30,40,0.18)'; g.beginPath(); g.arc(hx, hy, H * 0.06, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#e61e28'; g.beginPath(); g.arc(hx, hy, H * 0.022, 0, Math.PI * 2); g.fill();
    // viewer heading triangle
    const fa = Math.atan2(fx, -fz) - rot;
    g.save(); g.translate(hx, hy); g.rotate(fa);
    g.beginPath(); g.moveTo(0, -H * 0.06); g.lineTo(H * 0.025, -H * 0.028); g.lineTo(-H * 0.025, -H * 0.028); g.closePath(); g.fill(); g.restore();
    g.fillStyle = '#e61e28'; rr(g, hx + H * 0.03, hy - H * 0.05, H * 0.2, H * 0.06, 4); g.fill();
    g.fillStyle = '#fff'; g.font = JA(H * 0.03, 900); g.textAlign = 'left'; g.fillText('現在地', hx + H * 0.04, hy - H * 0.028);
    g.font = EN(H * 0.019, 700); g.fillText('You are here', hx + H * 0.04, hy - H * 0.004 - H * 0.002);
    g.restore();
    // north arrow
    const nxp = mx + mw - H * 0.07, nyp = my + H * 0.07;
    g.save(); g.translate(nxp, nyp); g.rotate(-rot);
    g.fillStyle = 'rgba(255,255,255,0.85)'; g.beginPath(); g.arc(0, 0, H * 0.045, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#c62828'; g.beginPath(); g.moveTo(0, -H * 0.038); g.lineTo(H * 0.014, 0); g.lineTo(-H * 0.014, 0); g.closePath(); g.fill();
    g.fillStyle = '#333'; g.beginPath(); g.moveTo(0, H * 0.038); g.lineTo(H * 0.014, 0); g.lineTo(-H * 0.014, 0); g.closePath(); g.fill();
    g.fillStyle = '#c62828'; g.font = EN(H * 0.022, 800); g.textAlign = 'center'; g.fillText('N', 0, -H * 0.052);
    g.restore();
    if (!s.northUp) { g.fillStyle = '#555'; g.font = EN(H * 0.02, 600); g.textAlign = 'left'; g.fillText('この地図は進行方向が上です · Map faces the way you look', mx + 6, my + mh - 10); }
    // directory column
    const dx0 = mx + mw + H * 0.03, dw = W - dx0 - H * 0.03;
    g.fillStyle = '#2d3138'; g.font = JA(H * 0.032, 900); g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText('ショップガイド Shop Guide', dx0, my + H * 0.025);
    g.fillStyle = '#d0ccc2'; g.fillRect(dx0, my + H * 0.05, dw, 2);
    const lh = (mh - H * 0.08) / Math.max(10, shown.length);
    shown.forEach((it, i) => {
      const y = my + H * 0.08 + i * lh + lh / 2;
      g.fillStyle = '#2d3138'; g.beginPath(); g.arc(dx0 + lh * 0.35, y, lh * 0.32, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff'; g.font = EN(lh * 0.42, 800); g.textAlign = 'center'; g.fillText(String(it.n), dx0 + lh * 0.35, y + 0.5);
      g.textAlign = 'left'; g.fillStyle = '#1e2126';
      const t = `${it.b.ja}`;
      fitFont(g, t, p => JA(p, 700), lh * 0.46, dw * 0.55); g.fillText(t, dx0 + lh * 0.85, y);
      const tw = measW(g, t);
      g.fillStyle = '#6b6f76'; fitFont(g, it.b.en, p => EN(p, 500), lh * 0.36, dw - lh * 0.9 - tw - 8); g.fillText(it.b.en, dx0 + lh * 0.85 + tw + 6, y + 1);
    });
  }

  // ===========================================================================
  // GEOMETRY
  // ===========================================================================
  _buildMeshes() {
    const { engine, materials } = this.ctx;
    const batches = new Map();
    const B = (lv, x, z) => {
      const k = `${lv}|${Math.floor(x / CHUNK)}|${Math.floor(z / CHUNK)}`;
      let b = batches.get(k); if (!b) batches.set(k, b = new GeoBatch());
      return b;
    };
    // housing materials (own names, defined here)
    if (!materials.factories.has('sign_housing')) materials.define('sign_housing', () => new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.45, metalness: 0.7 }));
    if (!materials.factories.has('sign_housing_light')) materials.define('sign_housing_light', () => new THREE.MeshStandardMaterial({ color: 0xc9ccd0, roughness: 0.35, metalness: 0.8 }));
    if (!materials.factories.has('sign_wood')) materials.define('sign_wood', () => new THREE.MeshStandardMaterial({ color: 0x5a4330, roughness: 0.7, metalness: 0.0 }));
    if (!materials.factories.has('sign_doorway')) materials.define('sign_doorway', () => new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.8 }));
    const quadFace = (b, f, s, cx, cy, cz, nx, nz, w, h, k0 = 0, k1 = 1) => {      // k0..k1: the part of the face from left to right, for a board in two pieces
      const r = f.rect; if (!r) return;
      const S = r.page.canvas.lw || r.page.canvas.width;
      const u0 = (r.x + r.w * k0) / S, u1 = (r.x + r.w * k1) / S, v1 = 1 - r.y / S, v0 = 1 - (r.y + r.h) / S;
      const rx = nz, rz = -nx; // viewer's right
      const a = [cx - rx * w / 2, cy - h / 2, cz - rz * w / 2], bb = [cx + rx * w / 2, cy - h / 2, cz + rz * w / 2];
      const c = [cx + rx * w / 2, cy + h / 2, cz + rz * w / 2], d = [cx - rx * w / 2, cy + h / 2, cz - rz * w / 2];
      b.quad(this.pageMats.get(r.page), a, bb, c, d, { uv: [[u0, v0], [u1, v0], [u1, v1], [u0, v1]] });
    };
    for (const s of this.signs) {
      if (s.dead || !s.faces || !s.faces.length || !s.w) continue;
      const b = B(s.level, s.x, s.z);
      const y = s.y0 + s.yc;
      const st = STYLES[s.op] || STYLES.metro;
      const housing = st.frame === 'aluminium' ? 'sign_housing_light' : 'sign_housing';
      const rotY = Math.atan2(s.nx, s.nz);
      if (s.kind === 'fguide') { this.fg.mesh(b, s, housing); continue; }
      if (s.kind === 'guide' || s.kind === 'wallName') {
        // wall-mounted light box
        const dep = 0.08;
        b.box(housing, s.x + s.nx * dep / 2, y, s.z + s.nz * dep / 2, s.w + 0.08, s.h + 0.08, dep, rotY);
        quadFace(b, s.faces[0], s, s.x + s.nx * (dep + 0.003), y, s.z + s.nz * (dep + 0.003), s.nx, s.nz, s.w, s.h);
        continue;
      }
      if (s.kind === 'column') {
        // four-sided band on a column (one texture, four faces)
        for (const [nx, nz, half, wid] of [[0, 1, s.hz, s.hx], [1, 0, s.hx, s.hz], [0, -1, s.hz, s.hx], [-1, 0, s.hx, s.hz]]) quadFace(b, s.faces[0], s, s.x + nx * (half + 0.025), y, s.z + nz * (half + 0.025), nx, nz, wid * 2 + 0.05, s.h);
        continue;
      }
      // hanging light box (double-sided unless single)
      const dep = s.kind === 'gate' ? 0.22 : 0.16;
      const two = s.kind === 'dirs' && s.line === 'nankai' && s.mode !== 'edge' ? NK_GAP - 0.1 : 0;      // v27: a Nankai platform board is two short boards on one line with open air between
      if (two) {
        const pw = (s.w - two) / 2, k = pw / s.w, o = (two + pw) / 2;
        for (const sd of [-1, 1]) b.box(housing, s.x + s.nz * sd * o, y, s.z - s.nx * sd * o, pw + 0.1, s.h + 0.1, dep, rotY);
        for (const f of s.faces) for (const sd of [-1, 1]) {      // sd: left / right for the reader of this face
          const nx = s.nx * f.side, nz = s.nz * f.side;
          quadFace(b, f, s, s.x + nx * (dep / 2 + 0.003) + nz * sd * o, y, s.z + nz * (dep / 2 + 0.003) - nx * sd * o, nx, nz, pw, s.h, sd < 0 ? 0 : 1 - k, sd < 0 ? k : 1);
        }
      } else {
        b.box(housing, s.x, y, s.z, s.w + 0.12, s.h + 0.1, dep, rotY);      // v26: a rim that shows, 6 cm: a white box needs an edge under a white ceiling
        for (const f of s.faces) quadFace(b, f, s, s.x + s.nx * f.side * (dep / 2 + 0.003), y, s.z + s.nz * f.side * (dep / 2 + 0.003), s.nx * f.side, s.nz * f.side, s.w, s.h);
      }
      // suspension rods to the ceiling
      const top = s.y0 + (s.ceil || 3.2);
      const rodH = top - (y + s.h / 2 + 0.035);
      if (rodH > 0.02) {
        const rx = s.nz, rz = -s.nx;
        for (const o of [-0.36, 0.36]) {
          const ox = s.x + rx * s.w * o, oz = s.z + rz * s.w * o;
          b.box('steel', ox, y + s.h / 2 + 0.035 + rodH / 2, oz, 0.03, rodH, 0.03, 0);
          b.box(housing, ox, top - 0.02, oz, 0.12, 0.04, 0.12, 0);
        }
      }
    }
    // street entrance boxes (Osaka Metro style)
    this._buildEntrances(B);
    // facilities (doorways, plates, blades, lockers, taxi pole)
    this._buildFacilities(B);
    for (const [k, b] of batches) {
      const [lv, cx, cz] = k.split('|');
      const grp = new THREE.Group(); grp.name = `signage:${k}`;
      grp.userData.chunk = { level: lv, x: (+cx + 0.5) * CHUNK, z: (+cz + 0.5) * CHUNK, r: CHUNK * 0.75 };
      for (const m of b.build(materials, { name: 'signage', receiveShadow: false })) { m.castShadow = false; grp.add(m); }
      engine.levelRoot(lv).add(grp);
    }
  }

  // small extra canvases for entrance boxes / facility plates, drawn on demand
  _miniRect(key, wpx, hpx, draw) {
    this._mini = this._mini || new Map();
    let r = this._mini.get(key);
    if (r) return r;
    r = this.atlas.alloc(wpx, hpx);
    const g = r.page.g;
    g.save(); g.beginPath(); g.rect(r.x, r.y, r.w, r.h); g.clip(); g.translate(r.x, r.y);
    draw(g, r.w, r.h); g.restore();
    r.page.tex && (r.page.tex.needsUpdate = true);
    if (!this.pageMats.has(r.page)) {
      const tex = new THREE.CanvasTexture(r.page.canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      r.page.tex = tex;
      const m = faceMat(tex);
      this.pageMats.set(r.page, m);
    }
    this._mini.set(key, r);
    return r;
  }
  _quadRect(b, r, cx, cy, cz, nx, nz, w, h, mat) {
    const S = r.page.canvas.lw || r.page.canvas.width;
    const u0 = r.x / S, u1 = (r.x + r.w) / S, v1 = 1 - r.y / S, v0 = 1 - (r.y + r.h) / S;
    const rx = nz, rz = -nx;
    b.quad(mat || this.pageMats.get(r.page), [cx - rx * w / 2, cy - h / 2, cz - rz * w / 2], [cx + rx * w / 2, cy - h / 2, cz + rz * w / 2], [cx + rx * w / 2, cy + h / 2, cz + rz * w / 2], [cx - rx * w / 2, cy + h / 2, cz - rz * w / 2], { uv: [[u0, v0], [u1, v0], [u1, v1], [u0, v1]] });
  }
  _buildEntrances(B) {
    const P = this.PPM;
    for (const e of this.entrances || []) {
      const lv = e.level, y0 = LEVELS[lv].y;
      const b = B(lv, e.x, e.z);
      const w = 0.95, h = 0.95;
      const r = this._miniRect('ent' + e.info.no, w * P, h * P, (g, W, H) => {
        g.fillStyle = '#f7f7f4'; g.fillRect(0, 0, W, H);
        g.fillStyle = '#0c2a5c'; g.fillRect(0, 0, W, H * 0.3);
        g.fillStyle = '#fff'; g.font = EN(H * 0.12, 800); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('Osaka Metro', W / 2, H * 0.15);
        lineBadge(g, 'midosuji', W * 0.25, H * 0.43, H * 0.08); lineBadge(g, 'sennichimae', W * 0.5, H * 0.43, H * 0.08); lineBadge(g, 'yotsubashi', W * 0.75, H * 0.43, H * 0.08);
        g.fillStyle = '#111'; g.font = JA(H * 0.12, 900); g.fillText('なんば駅', W / 2, H * 0.6);
        g.font = EN(H * 0.07, 600); g.fillStyle = '#555'; g.fillText('Namba Sta.', W / 2, H * 0.71);
        g.fillStyle = '#ffd400'; g.fillRect(0, H * 0.78, W, H * 0.22);
        g.fillStyle = '#111'; g.font = EN(H * 0.17, 900); g.fillText(e.info.no, W * 0.72, H * 0.89);
        g.font = JA(H * 0.08, 900); g.fillText('出口', W * 0.38, H * 0.86); g.font = EN(H * 0.05, 700); g.fillText('Exit', W * 0.38, H * 0.95);
      });
      const yc = y0 + 2.75;
      b.box('sign_housing', e.x, y0 + 1.15, e.z, 0.1, 2.3, 0.1, 0);
      b.box('sign_housing', e.x, yc, e.z, e.nz ? w + 0.06 : 0.22, h + 0.06, e.nz ? 0.22 : w + 0.06, 0);
      for (const sd of [1, -1]) this._quadRect(b, r, e.x + e.nx * sd * 0.113, yc, e.z + e.nz * sd * 0.113, e.nx * sd, e.nz * sd, w, h);
    }
  }
  _buildFacilities(B) {
    const P = this.PPM;
    for (const f of this.facilities) {
      const lv = f.level, y0 = LEVELS[lv].y, b = B(lv, f.x, f.z);
      const info = FACILITY_INFO[f.kind];
      const plate = this._miniRect('fac_' + f.kind, 1.6 * P, 0.42 * P, (g, W, H) => {
        g.fillStyle = f.kind === 'toilet' ? '#1d4f91' : '#2b2f36'; g.fillRect(0, 0, W, H);
        picto(g, info.picto, H * 0.55, H / 2, H * 0.78, f.kind === 'toilet' ? '#1d4f91' : '#2b2f36', '#ffffff');
        g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle';
        g.font = JA(H * 0.34, 700); g.fillText(info.ja, H * 1.1, H * 0.38);
        g.font = EN(H * 0.2, 600); g.fillStyle = '#d5dae2'; g.fillText(info.en, H * 1.1, H * 0.74);
      });
      if (f.pole) {
        b.box('steel', f.x, y0 + 1.4, f.z, 0.08, 2.8, 0.08, 0);
        for (const sd of [1, -1]) this._quadRect(b, plate, f.x + f.nz * sd * 0.03, y0 + 2.5, f.z - f.nx * sd * 0.03, f.nz * sd, -f.nx * sd, 1.6, 0.42);
        b.box('sign_housing', f.x, y0 + 2.5, f.z, f.nz ? 0.05 : 1.66, 0.48, f.nz ? 1.66 : 0.05, 0);
        continue;
      }
      const tx = f.nz, tz = -f.nx; // along the wall
      if (f.kind === 'toilet') {
        // doorway: dark recess with a frame + plate over it
        b.box('sign_doorway', f.x + f.nx * 0.01, y0 + 1.15, f.z + f.nz * 0.01, f.nx ? 0.02 : 1.7, 2.3, f.nx ? 1.7 : 0.02, 0);
        b.box('sign_housing_light', f.x + f.nx * 0.03 + tx * 0.88, y0 + 1.2, f.z + f.nz * 0.03 + tz * 0.88, f.nx ? 0.06 : 0.08, 2.4, f.nx ? 0.08 : 0.06, 0);
        b.box('sign_housing_light', f.x + f.nx * 0.03 - tx * 0.88, y0 + 1.2, f.z + f.nz * 0.03 - tz * 0.88, f.nx ? 0.06 : 0.08, 2.4, f.nx ? 0.08 : 0.06, 0);
        this._quadRect(b, plate, f.x + f.nx * 0.04, y0 + 2.62, f.z + f.nz * 0.04, f.nx, f.nz, 1.6, 0.42);
      } else if (f.kind === 'locker') {
        const lr = this._miniRect('lockerface', 3.2 * 60, 1.9 * 60, (g, W, H) => {
          g.fillStyle = '#c9ced4'; g.fillRect(0, 0, W, H);
          const cols = 8, rows = 5;
          for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
            const x = i * W / cols, y = j * H / rows;
            g.fillStyle = (i * 7 + j * 3) % 11 === 0 ? '#e4b23a' : '#e9ecef'; g.fillRect(x + 2, y + 2, W / cols - 4, H / rows - 4);
            g.fillStyle = '#5b636d'; g.fillRect(x + W / cols - 10, y + H / rows / 2 - 4, 4, 8);
            g.fillStyle = (i + j) % 3 ? '#2fa84f' : '#d64545'; g.fillRect(x + 6, y + 6, 4, 4);
          }
        });
        const cx = f.x + f.nx * 0.35, cz = f.z + f.nz * 0.35;
        b.box('sign_housing_light', cx, y0 + 0.95, cz, f.nx ? 0.62 : 3.2, 1.9, f.nx ? 3.2 : 0.62, 0);
        this._quadRect(b, lr, f.x + f.nx * 0.665, y0 + 0.95, f.z + f.nz * 0.665, f.nx, f.nz, 3.1, 1.85, this.pageMats.get(lr.page));
        this._quadRect(b, plate, f.x + f.nx * 0.04, y0 + 2.55, f.z + f.nz * 0.04, f.nx, f.nz, 1.6, 0.42);
      }
      // projecting blade sign (double sided)
      const bx = f.x + f.nx * 0.7, bz = f.z + f.nz * 0.7, by = y0 + 2.5;
      for (const sd of [1, -1]) this._quadRect(b, plate, bx + tx * sd * 0.03, by, bz + tz * sd * 0.03, tx * sd, tz * sd, 1.2, 0.315);
      b.box('sign_housing', bx, by, bz, f.nx ? 1.24 : 0.05, 0.35, f.nx ? 0.05 : 1.24, 0);
    }
  }
}
