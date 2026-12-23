// =============================================================================
// Street frontages: rows of mixed-use buildings (ground-floor shopfronts by
// streetshops.js, window-grid facades above, blade signs / wall signs / rooftop
// boards from an atlas, lit at night). Used for the Sennichimae-dori
// neon facades, the Midosuji avenue wall and the plaza-side blocks.
//   const F = new Frontages(ctx)
//   F.run({ ax, az, bx, bz, nx, nz, seed, ... })   // a → b along the street, (nx,nz) = towards the street
//   F.emit(parent)  -> adds 6 meshes (facades, roofs, shopfronts, shop names, signs, solids)
// =============================================================================
import * as THREE from 'three';
import { rng } from '../../core/rng.js?v=a764b33';
import { MeshAcc, lin, mulc } from './meshacc.js?v=a764b33';
import { FKIND, facadeMat } from './facade.js?v=a764b33';
import { lcanvas } from '../../render/canvasres.js?v=a764b33';
import { buildStreetShops, streetShopMaterials, updateStreetShops } from './streetshops.js?v=a764b33';

const FONT = '"Noto Sans JP","Hiragino Kaku Gothic ProN","Yu Gothic",Meiryo,sans-serif';

export const SIGN_ATLAS = { W: 2048, H: 1024, vw: 128, vh: 512, vcols: 8, vrows: 2, hw: 512, hh: 128, hcols: 2, hrows: 8, hx0: 1024 };

function waitFont() {
  const t = new Promise(r => setTimeout(r, 1800));
  const l = (typeof document !== 'undefined' && document.fonts) ? Promise.all([document.fonts.load('700 32px "Noto Sans JP"'), document.fonts.load('400 32px "Noto Sans JP"')]).catch(() => 0) : Promise.resolve();
  return Promise.race([l, t]);
}

function fitText(g, text, maxW, size, weight = 700) {
  g.font = `${weight} ${size}px ${FONT}`;
  let w = g.measureText(text).width;
  if (w > maxW) { size = Math.floor(size * maxW / w); g.font = `${weight} ${size}px ${FONT}`; }
  return size;
}

const VTEXT = ['薬', 'カラオケ', '居酒屋', 'ラーメン', '焼肉', 'パチンコ', '寿司', 'ホテル', 'たこ焼', '串カツ', 'BAR', 'カフェ', '免税', '歯科', 'ネットカフェ', 'ゲーム', 'マッサージ', 'お好み焼', '麺', '酒', 'クラブ', '眼鏡', 'ドラッグ', '蟹'];
const HTEXT = [['なんば', 'NAMBA'], ['ホテル', 'HOTEL'], ['カラオケ館', 'KARAOKE'], ['免税店', 'TAX FREE'], ['大阪名物', 'OSAKA FOOD'], ['アウトレット', 'SALE'], ['家電', 'ELECTRONICS'], ['ゲームセンター', 'AMUSEMENT'],
  ['レストラン', 'RESTAURANT'], ['薬 化粧品', 'DRUG & BEAUTY'], ['ビジネスホテル', 'BUSINESS HOTEL'], ['駐車場', 'PARKING'], ['お土産', 'SOUVENIRS'], ['居酒屋 食べ放題', 'ALL YOU CAN EAT'], ['楽器', 'MUSIC'], ['ラーメン横丁', 'RAMEN']];

export function signAtlas(ctx) {
  return ctx.materials.texture('out_signatlas', () => {
    const A = SIGN_ATLAS;
    const c = lcanvas(A.W, A.H, 'atlas');     // v11.1: fewer real px on mobile
    const g = c.getContext('2d');
    g.fillStyle = '#101012'; g.fillRect(0, 0, A.W, A.H);
    const R = rng(777);
    const NEON = [['#ff2a6d', '#fff'], ['#ffd400', '#2a1a00'], ['#12c2e9', '#fff'], ['#ff7a00', '#fff'], ['#37e07a', '#06260f'], ['#ffffff', '#c1121f'], ['#8a2be2', '#fff'], ['#e8112d', '#fff3d0']];
    // vertical blades
    for (let i = 0; i < A.vcols * A.vrows; i++) {
      const x0 = (i % A.vcols) * A.vw, y0 = Math.floor(i / A.vcols) * A.vh;
      const [bg, fg] = NEON[i % NEON.length];
      g.save(); g.beginPath(); g.rect(x0, y0, A.vw, A.vh); g.clip();
      g.fillStyle = bg; g.fillRect(x0, y0, A.vw, A.vh);
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x0, y0, A.vw, 6); g.fillRect(x0, y0 + A.vh - 6, A.vw, 6);
      g.strokeStyle = fg; g.globalAlpha = 0.9; g.lineWidth = 5; g.strokeRect(x0 + 8, y0 + 8, A.vw - 16, A.vh - 16); g.globalAlpha = 1;
      const txt = VTEXT[i % VTEXT.length];
      const chars = [...txt];
      const cell = Math.min(A.vw * 0.62, (A.vh - 70) / chars.length);
      g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `800 ${Math.floor(cell * 0.92)}px ${FONT}`;
      chars.forEach((ch, k) => g.fillText(ch, x0 + A.vw / 2, y0 + 36 + cell * (k + 0.5) + (A.vh - 70 - cell * chars.length) / 2));
      g.restore();
    }
    // horizontal boards
    for (let i = 0; i < A.hcols * A.hrows; i++) {
      const x0 = A.hx0 + (i % A.hcols) * A.hw, y0 = Math.floor(i / A.hcols) * A.hh;
      const [bg, fg] = NEON[(i * 3 + 1) % NEON.length];
      const [ja, en] = HTEXT[i % HTEXT.length];
      g.save(); g.beginPath(); g.rect(x0, y0, A.hw, A.hh); g.clip();
      g.fillStyle = bg; g.fillRect(x0, y0, A.hw, A.hh);
      g.strokeStyle = fg; g.lineWidth = 4; g.globalAlpha = 0.85; g.strokeRect(x0 + 6, y0 + 6, A.hw - 12, A.hh - 12); g.globalAlpha = 1;
      g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
      fitText(g, ja, A.hw * 0.8, 62, 800); g.fillText(ja, x0 + A.hw / 2, y0 + A.hh * 0.42);
      fitText(g, en, A.hw * 0.8, 28, 700); g.fillText(en, x0 + A.hw / 2, y0 + A.hh * 0.8);
      g.restore();
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
    return t;
  });
}

export async function prepareStorefrontTextures() { await waitFont(); }

// emissive-by-night standard materials (updated by street.js each frame)
export const SF_U = { night: 0 };
export function storefrontMaterials(ctx) {
  const M = ctx.materials;
  if (!M.factories.has('out_signs')) {
    M.define('out_signs', () => { const m = new THREE.MeshStandardMaterial({ map: signAtlas(ctx), roughness: 0.5, metalness: 0.0, emissive: 0xffffff, emissiveMap: signAtlas(ctx), emissiveIntensity: 0.3, side: THREE.DoubleSide }); m.userData.nbReflect = 0; return m; });
    M.define('out_frontage_solid', () => { const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.85 }); m.userData.nbReflect = 0; return m; });
  }
  const st = streetShopMaterials(ctx);
  return { shop: st.room, shopName: st.name, sign: M.get('out_signs'), solid: M.get('out_frontage_solid') };
}
export function updateStorefronts(ctx, night) {
  const m = storefrontMaterials(ctx);
  updateStreetShops(ctx, night);
  m.sign.emissiveIntensity = 0.28 + 2.4 * night;
}

// ---------------------------------------------------------------------------
const PALETTE = ['#d9cdb5', '#e6e2d8', '#b9b8b4', '#c7b08c', '#8c6b55', '#6f737a', '#b8c4b0', '#d2b4a8', '#cfd4d8', '#a79b8a'].map(lin);

function vSignUV(i) { const A = SIGN_ATLAS, c = i % A.vcols, r = Math.floor(i / A.vcols); return [c * A.vw / A.W, 1 - (r + 1) * A.vh / A.H, (c + 1) * A.vw / A.W, 1 - r * A.vh / A.H]; }
function hSignUV(i) { const A = SIGN_ATLAS, c = i % A.hcols, r = Math.floor(i / A.hcols); return [(A.hx0 + c * A.hw) / A.W, 1 - (r + 1) * A.hh / A.H, (A.hx0 + (c + 1) * A.hw) / A.W, 1 - r * A.hh / A.H]; }

export class Frontages {
  constructor(ctx) {
    this.ctx = ctx;
    this.facade = new MeshAcc(); this.facade.k = [];
    this.roof = new MeshAcc();
    this.shop = new MeshAcc(); this.shopName = new MeshAcc();
    this.sign = new MeshAcc();
    this.solid = new MeshAcc();
    this.lots = []; this.fronts = []; this.bays = []; this.runs = 0;
  }
  kind(k) { this.facade.kv = FKIND[k]; }

  // a → b along the street; (nx,nz) = unit normal towards the street (outward from the buildings).
  // skip: array of [u0,u1] ranges (metres along a→b) left empty. opts: hMin,hMax floors range, depth.
  run(o) {
    const { ax, az, bx, bz, nx, nz } = o;
    const R = rng(o.seed || 1);
    const L = Math.hypot(bx - ax, bz - az);
    const tx = (bx - ax) / L, tz = (bz - az) / L;
    const P = (u, d = 0, y = 0) => [ax + tx * u - nx * d, y, az + tz * u - nz * d]; // d = depth behind the facade line
    const depth = o.depth || 16;
    const skip = o.skip || [];
    const inSkip = (u0, u1) => skip.some(([a, b]) => u1 > a && u0 < b);
    let u = 0; const lots = [];
    while (u < L - 4) {
      let w = R.range(o.wMin || 6, o.wMax || 17);
      if (L - u - w < 5) w = L - u;
      const nf = o.tall && R.chance(0.15) ? R.int(10, 13) : R.int(o.fMin || 4, o.fMax || 9);
      const H = 4.6 + (nf - 1) * 3.35 + R.range(0, 0.6);
      lots.push({ u0: u, u1: u + w, H, nf, gap: inSkip(u, u + w) });
      u += w;
    }
    const hasNeon = o.neon !== false, run = this.runs++, walk = this.ctx.world.grids['1F'];
    let lastBay = -8;
    for (let li = 0; li < lots.length; li++) {
      const lot = lots[li];
      if (lot.gap) continue;
      const w = lot.u1 - lot.u0, H = lot.H;
      const col = R.pick(PALETTE);
      const style = R.pick(['office', 'office', 'grid', 'grid', 'apartment', 'curtain']);
      this.kind(style);
      const [a0x, , a0z] = P(lot.u0), [b0x, , b0z] = P(lot.u1);
      // upper facade (above the shopfront band)
      this._fquad(a0x, a0z, b0x, b0z, 4.6, H, nx, nz, mulc(col, R.range(0.9, 1.05)), lot.u0 + (o.uBase || 0));
      // roof
      const r0 = P(lot.u0, depth), r1 = P(lot.u1, depth);
      this.roof.quad([a0x, H, a0z], [b0x, H, b0z], [r1[0], H, r1[2]], [r0[0], H, r0[2]], [0, 1, 0], [[a0x, a0z], [b0x, b0z], [r1[0], r1[2]], [r0[0], r0[2]]], lin(0x8c8a85));
      // rooftop clutter / water tank
      if (R.chance(0.55)) { const q = P(lot.u0 + w * R.range(0.2, 0.8), R.range(3, depth - 4)); this._box(this.solid, q[0], H + 1.1, q[2], R.range(1.5, 3.5), R.range(1.5, 2.5), R.range(1.5, 3), lin(R.pick([0xbdbdbd, 0x9a9a98, 0x6f7377]))); }
      // overhang canopy over the shopfronts (pilotis-like shadow line)
      // v26: a real thin slab (underside 4.4, top 4.65, front lip). The two faces had swapped heights and normals: from the
      // pavement you saw either a black strip or a bright beam with nothing around it.
      const e0 = [a0x + nx * 0.7, a0z + nz * 0.7], e1 = [b0x + nx * 0.7, b0z + nz * 0.7];
      const lr = (-tz * nx + tx * nz) >= 0, cL = lr ? [a0x, a0z] : [b0x, b0z], cR = lr ? [b0x, b0z] : [a0x, a0z], eL = lr ? e0 : e1, eR = lr ? e1 : e0;
      // (in the facade mesh, uv y = 0 = plain wall: it has the daytime fill; the 'solid' material does not)
      const cc = lin(0x9a968d), F0 = [[0, 0], [0, 0], [0, 0], [0, 0]];
      this.kind('office');
      this.facade.quad([cL[0], 4.4, cL[1]], [cR[0], 4.4, cR[1]], [eR[0], 4.4, eR[1]], [eL[0], 4.4, eL[1]], [0, -1, 0], F0, cc);
      this.facade.quad([eL[0], 4.65, eL[1]], [eR[0], 4.65, eR[1]], [cR[0], 4.65, cR[1]], [cL[0], 4.65, cL[1]], [0, 1, 0], F0, cc);
      this.facade.quad([eL[0], 4.4, eL[1]], [eR[0], 4.4, eR[1]], [eR[0], 4.65, eR[1]], [eL[0], 4.65, eL[1]], [nx, 0, nz], F0, cc);
      // shopfronts of ~5.6 m: collected here, built together in emit() (v26: streetshops.js)
      const ns = Math.max(1, Math.round(w / 5.6));
      for (let s = 0; s < ns; s++) {
        let u0 = lot.u0 + w * s / ns; const u1 = lot.u0 + w * (s + 1) / ns;
        R.int(0, 23);                                                        // (was the tile: keeps the buildings above as they were)
        const M = P((u0 + u1) / 2, -1.8), gx = Math.floor(M[0] - walk.x0), gz = Math.floor(M[2] - walk.z0);
        const near = gx >= 0 && gz >= 0 && gx < walk.w && gz < walk.h && walk.type[gz * walk.w + gx] > 0;
        const lr = (-tz * nx + tx * nz) >= 0, piece = (a, b) => { const A = P(a), B = P(b), l = lr ? A : B, r = lr ? B : A; return { x: (A[0] + B[0]) / 2, z: (A[2] + B[2]) / 2, w: b - a, left: [l[0], l[2]], right: [r[0], r[2]], nx, nz, run }; };
        // a wide front gives up 1.75 m to a blank bay for vending machines (they used to stand in the shop windows)
        if (o.vend && near && u1 - u0 > 6 && u0 - lastBay > 16 && u0 > 8) { this.bays.push(piece(u0, u0 + 1.75)); lastBay = u0; u0 += 1.75; }
        this.fronts.push(Object.assign(piece(u0, u1), { near, corner: near && !!((o.corner || '').includes('a') && u0 < 0.1 || (o.corner || '').includes('b') && u1 > L - 0.1) }));
      }
      // dark band between shopfront and first floor
      this.facade.quad(...this._orient([a0x + nx * 0.01, 4.4, a0z + nz * 0.01], [b0x + nx * 0.01, 4.4, b0z + nz * 0.01], 4.4, 4.62, nx, nz), [nx, 0, nz], F0, lin(0x4a4843));
      if (!hasNeon) continue;
      // blade signs (perpendicular to the facade), wall signs, rooftop boards
      const nBlade = R.int(0, Math.max(1, Math.round(w / 6)));
      for (let k = 0; k < nBlade; k++) {
        const uu = lot.u0 + w * R.range(0.08, 0.92);
        const y0 = R.range(5.2, Math.max(5.4, Math.min(H - 5, 15)));
        const hh = R.range(3.2, 6.5), ww = R.range(0.8, 1.2);
        const [x0, , z0] = P(uu);
        const [u0, v0, u1, v1] = vSignUV(R.int(0, SIGN_ATLAS.vcols * SIGN_ATLAS.vrows - 1));
        // slab spans from the wall out along n; its two faces look along ±t
        for (const sgn of [1, -1]) {
          const ex = tx * sgn, ez = tz * sgn;
          const px = x0 + ex * 0.04 + nx * 0.05, pz = z0 + ez * 0.04 + nz * 0.05;
          let A = [px, pz], B = [px + nx * ww, pz + nz * ww];
          if ((-(B[1] - A[1])) * ex + (B[0] - A[0]) * ez < 0) { const t = A; A = B; B = t; }
          this.sign.quad([A[0], y0, A[1]], [B[0], y0, B[1]], [B[0], y0 + hh, B[1]], [A[0], y0 + hh, A[1]], [ex, 0, ez], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
        }
        this._box(this.solid, x0 + nx * 0.2, y0 + hh * 0.5, z0 + nz * 0.2, 0.12, hh, 0.12, lin(0x333333));
      }
      // flat vertical wall sign
      if (R.chance(0.5) && H > 12) {
        const uu = lot.u0 + w * R.range(0.12, 0.88), y0 = R.range(5.5, H - 6), hh = R.range(4, 7.5), ww = R.range(0.8, 1.2);
        const [u0, v0, u1, v1] = vSignUV(R.int(0, SIGN_ATLAS.vcols * SIGN_ATLAS.vrows - 1));
        const A = P(uu - ww / 2), B = P(uu + ww / 2);
        this._signQuad(A, B, y0, y0 + hh, nx, nz, [u0, v0, u1, v1], 0.08);
      }
      // wide horizontal sign / rooftop board
      if (R.chance(0.45)) {
        const ww = Math.min(w * 0.8, R.range(4, 8)), uu = lot.u0 + w * 0.5, hh = ww / 4;
        const y0 = R.chance(0.5) ? H - hh - 0.3 : R.range(6, Math.max(6.5, H - 4));
        const A = P(uu - ww / 2), B = P(uu + ww / 2);
        this._signQuad(A, B, y0, y0 + hh, nx, nz, hSignUV(R.int(0, SIGN_ATLAS.hcols * SIGN_ATLAS.hrows - 1)), 0.1);
      }
      // rooftop billboard (tall thin board standing on the parapet)
      if (R.chance(0.2)) {
        const ww = Math.min(w * 0.7, 9), uu = lot.u0 + w * 0.5, hh = ww / 3;
        const A = P(uu - ww / 2, 0.8), B = P(uu + ww / 2, 0.8);
        this._signQuad(A, B, H + 0.6, H + 0.6 + hh, nx, nz, hSignUV(R.int(0, SIGN_ATLAS.hcols * SIGN_ATLAS.hrows - 1)), 0);
        for (const uq of [uu - ww / 2 + 0.4, uu + ww / 2 - 0.4]) { const q = P(uq, 0.7); this._box(this.solid, q[0], H + 0.6 + hh / 2, q[2], 0.15, hh, 0.15, lin(0x444444)); }
      }
    }
    // party-wall steps where neighbours differ in height
    this.kind('office');
    for (let li = 0; li < lots.length - 1; li++) {
      const a = lots[li], b = lots[li + 1];
      if (a.gap || b.gap || Math.abs(a.H - b.H) < 0.3) continue;
      const hi = a.H > b.H ? a : b, lo = a.H > b.H ? b : a;
      const u = a.u1, dirT = a.H > b.H ? 1 : -1; // face normal along ±t towards the lower lot
      const P0 = P(u, 0), P1 = P(u, depth);
      this._fquad(P0[0], P0[2], P1[0], P1[2], lo.H, hi.H, tx * dirT, tz * dirT, lin(0xb4b0a6), 0);
    }
    this.lots.push(...lots);
    return lots;
  }

  _orient(p0, p1, y0, y1, nx, nz) {
    // quad args (a,b,c,d) facing (nx,nz)
    const tx = p1[0] - p0[0], tz = p1[2] - p0[2];
    const good = (-tz * nx + tx * nz) >= 0;
    const A = good ? p0 : p1, B = good ? p1 : p0;
    return [[A[0], y0, A[2]], [B[0], y0, B[2]], [B[0], y1, B[2]], [A[0], y1, A[2]]];
  }
  _fquad(ax, az, bx, bz, y0, y1, nx, nz, col, u0) {
    if (y1 - y0 < 0.01) return;
    const len = Math.hypot(bx - ax, bz - az);
    const tx = bx - ax, tz = bz - az;
    let A = [ax, az], B = [bx, bz];
    if (-tz * nx + tx * nz < 0) { A = [bx, bz]; B = [ax, az]; }
    this.facade.quad([A[0], y0, A[1]], [B[0], y0, B[1]], [B[0], y1, B[1]], [A[0], y1, A[1]], [nx, 0, nz], [[u0, y0], [u0 + len, y0], [u0 + len, y1], [u0, y1]], col);
  }
  _signQuad(A, B, y0, y1, nx, nz, uv, off) {
    const [u0, v0, u1, v1] = uv;
    const tx = B[0] - A[0], tz = B[2] - A[2];
    const front = (-tz * nx + tx * nz) >= 0;
    const p0 = front ? A : B, p1 = front ? B : A;     // v26: p0 = viewer's left, u is never swapped (see the shopfront quads)
    this.sign.quad([p0[0] + nx * off, y0, p0[2] + nz * off], [p1[0] + nx * off, y0, p1[2] + nz * off], [p1[0] + nx * off, y1, p1[2] + nz * off], [p0[0] + nx * off, y1, p0[2] + nz * off], [nx, 0, nz], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
  }
  _box(acc, cx, cy, cz, sx, sy, sz, col) {
    const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
    acc.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], null, col);
    acc.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], null, col);
    acc.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], null, col);
    acc.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], null, col);
    acc.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], null, col);
  }

  emit(parent) {
    this.kind('office');                                                     // frames, awnings and risers are plain wall in the facade mesh
    this.shops = buildStreetShops(this.ctx, this.fronts, this.bays, { wall: this.facade, room: this.shop, name: this.shopName });
    const m = storefrontMaterials(this.ctx);
    const out = [];
    const add = (acc, mat, name, cast, recv = true) => { if (acc.empty) return; const mesh = acc.mesh(mat, { cast, receive: recv, name }); parent.add(mesh); out.push(mesh); };
    add(this.facade, facadeMat(this.ctx), 'street:facades', true);
    add(this.roof, this.roofMat(), 'street:roofs', false);
    add(this.shop, m.shop, 'street:shopfronts', false);
    add(this.shopName, m.shopName, 'street:shopnames', false);
    add(this.sign, m.sign, 'street:signs', false);
    add(this.solid, m.solid, 'street:solids', true);
    return out;
  }
  roofMat() {
    const M = this.ctx.materials;
    if (!M.factories.has('out_roof')) M.define('out_roof', () => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0, vertexColors: true }));
    return M.get('out_roof');
  }
}
