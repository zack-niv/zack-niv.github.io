# (part of build.py) one atlas per person: colour (scan / garment texture x fold shading x occlusion), alpha = tint mask / hair cut-out
A_KEEP, A_TINT = .6, 1.0   # alpha below 0.4 = hair cut-out; 0.6 = keep the texture's own colour; 1 = takes the person's tint
def raster(AT, F, res):
    tid = np.full((res, res), -1, int); bc = np.zeros((res, res, 3), np.float32); P = AT * res - .5
    for i, f in enumerate(F):
        a, b, c = P[f]; x0, y0 = np.maximum(np.floor(np.minimum(np.minimum(a, b), c)).astype(int) - 1, 0); x1, y1 = np.minimum(np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 2, res)
        d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(d) < 1e-9 or x1 <= x0 or y1 <= y0: continue
        X, Y = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1)); u = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / d; v = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / d
        w = np.stack([1 - u - v, u, v], -1); m = w.min(-1); s = max(.5, 1) / max(np.sqrt(abs(d)), 1); q = (m > -s * .8) & ((tid[y0:y1, x0:x1] < 0) | (m >= 0))
        tid[y0:y1, x0:x1][q] = i; bc[y0:y1, x0:x1][q] = w[q]
    return tid, bc
def fill(img, ok):
    """push-pull: texels outside the islands take the colour of their neighbourhood, so mip levels do not bleed black"""
    lv = [(img * ok[..., None], ok.astype(np.float32))]
    while lv[-1][0].shape[0] > 1:
        c, w = lv[-1]; h = c.shape[0] // 2; c2 = c.reshape(h, 2, h, 2, -1).sum((1, 3)); w2 = w.reshape(h, 2, h, 2).sum((1, 3)); s = np.minimum(1, 1 / np.maximum(w2, 1e-9)); lv.append((c2 * s[..., None], w2 * s))
    up = lv[-1][0] / np.maximum(lv[-1][1], 1e-9)[..., None]
    for c, w in lv[-2::-1]:
        u = up.repeat(2, 0).repeat(2, 1); up = c + u * (1 - w[..., None])
    return np.where(ok[..., None], img, up)
def boxdown(im, k):
    h, w = (im.shape[0] // k) * k, (im.shape[1] // k) * k; return im[:h, :w].reshape(h // k, k, w // k, k, -1).mean((1, 3))

def bake(name, H, pcs, V, N, UV, AT, F, PC, CL, occ, res):
    P = H['P']; tid, bc = raster(AT, F, res); yy, xx = np.nonzero(tid >= 0); t = tid[yy, xx]; b = np.clip(bc[yy, xx], 0, 1); b /= b.sum(1, keepdims=True); f = F[t]
    pos = np.einsum('ij,ijk->ik', b, V[f]); nor = norm(np.einsum('ij,ijk->ik', b, N[f])); uv = np.einsum('ij,ijk->ik', b, UV[f]); pc = PC[f[:, 0]]; cl = CL[f[:, 0]]
    gn = norm(np.cross(V[f[:, 1]] - V[f[:, 0]], V[f[:, 2]] - V[f[:, 0]])); nor = np.where((nor * gn).sum(1, keepdims=True) < .1, gn, nor)
    # occlusion: 24 rays, 22 cm
    ao = np.zeros(len(pos)); d = hemi(nor, 24)
    for k in range(24):
        r = d[:, k]; hit = np.full(len(pos), 1e9); o = pos + nor * 1.5e-3
        loc, ri, _ = occ.intersects_location(o, r, multiple_hits=False); hit[ri] = np.linalg.norm(loc - o[ri], axis=1); ao += np.clip(hit / .22, 0, 1) ** .7
    ao /= 24; aoi = np.ones((res, res), np.float32); aoi[yy, xx] = ao; aoi = fill(aoi[..., None], tid >= 0)
    aoi = np.asarray(Image.fromarray((aoi[..., 0] * 65535).astype(np.uint16)).convert('F')) / 65535; from PIL import ImageFilter
    k5 = np.array([1, 4, 6, 4, 1]) / 16
    for ax in (0, 1): aoi = sum(np.roll(aoi, s - 2, ax) * k5[s] for s in range(5))
    ao = aoi[yy, xx]
    col = np.zeros((len(pos), 3)); al = np.full(len(pos), A_KEEP); gain = {}; hemiL = lambda n: .6 + .4 * n[:, 1] + .12 * n[:, 2]
    for i, p in enumerate(pcs):
        q = pc == i
        if not q.any(): continue
        # source texture at about the atlas' own density
        e = UV[F[:, 1]] - UV[F[:, 0]]; g = AT[F[:, 1]] - AT[F[:, 0]]; fp = PC[F[:, 0]] == i; r = np.median(np.linalg.norm(e[fp] * p.tex.shape[1], axis=1) / np.maximum(np.linalg.norm(g[fp] * res, axis=1), 1e-6))
        tex = p.tex.copy(); rgb = lin(tex[..., :3])
        if p.name == 'male_casualsuit02':   # plain long-sleeve: paint out the printed logo and the coloured trims
            h = tex.shape[0]; top = np.zeros(tex.shape[:2], bool); s = p.t[p.ft[p.cl == TOP]]; med = np.median(bilinear(tex[..., :3], s.mean(1)), 0); far = np.abs(tex[..., :3] - med).max(-1) > .13
            from PIL import ImageFilter as IF
            far = np.asarray(Image.fromarray((far * 255).astype(np.uint8)).filter(IF.MaxFilter(13))) > 0; lab = far & (tex[..., 2] - tex[..., 0] * 0 >= 0)
            jeans = np.zeros_like(far); jb = p.t[p.ft[p.cl == BOTTOM]]; x0, y0 = jb.reshape(-1, 2).min(0); x1, y1 = jb.reshape(-1, 2).max(0)
            tb = s.reshape(-1, 2)
            m = np.zeros((h // 8, h // 8), bool); uvp = np.concatenate([s.mean(1), tb]); m[np.clip(((1 - uvp[:, 1]) * h / 8).astype(int), 0, h // 8 - 1), np.clip((uvp[:, 0] * h / 8).astype(int), 0, h // 8 - 1)] = True
            m = np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(IF.MaxFilter(9)).resize((h, h))) > 0
            noise = rng.normal(0, .012, far.shape)[..., None]; rgb = np.where((far & m)[..., None], lin(np.clip(med + noise, 0, 1)), rgb)
        kd = max(1, int(round(r))) if r > 1.4 else 1; src = boxdown(np.dstack([rgb, tex[..., 3:]]), kd); s = bilinear(src, uv[q]); c, a = s[:, :3], s[:, 3]
        if p.ao is not None: c = c * (bilinear(boxdown(p.ao, max(1, kd * p.ao.shape[0] // p.tex.shape[0])), uv[q]) ** .7)
        if p.nm is not None:   # fold shading from the garment's normal map, lit softly from above (the station's ceilings)
            m = bilinear(boxdown(p.nm, max(1, kd * p.nm.shape[0] // p.tex.shape[0])), uv[q]) * 2 - 1; fq = f[q]; e1, e2 = V[fq[:, 1]] - V[fq[:, 0]], V[fq[:, 2]] - V[fq[:, 0]]; u1, u2 = UV[fq[:, 1]] - UV[fq[:, 0]], UV[fq[:, 2]] - UV[fq[:, 0]]
            det = u1[:, 0] * u2[:, 1] - u2[:, 0] * u1[:, 1]; det = np.where(np.abs(det) < 1e-12, 1e-12, det)[:, None]; T = (e1 * u2[:, 1:] - e2 * u1[:, 1:]) / det; Bt = (e2 * u1[:, :1] - e1 * u2[:, :1]) / det; n0 = nor[q]
            T = norm(T - n0 * (T * n0).sum(1, keepdims=True)); Bt = norm(Bt - n0 * (Bt * n0).sum(1, keepdims=True)); n1 = norm(T * m[:, :1] * 1.6 + Bt * m[:, 1:2] * 1.6 + n0 * np.maximum(m[:, 2:], .2)); c = c * np.clip(hemiL(n1) / hemiL(n0), .5, 1.5)[:, None]
        cq = cl[q]; lum = c @ [.2126, .7152, .0722]; out = c.copy(); aa = np.full(len(c), A_KEEP); po = pos[q]
        for K in np.unique(cq):
            z = cq == K
            if K in (TOP, BOTTOM, HAIR, INNER, SHOES):
                L = lum[z]
                if K == HAIR and P.get('hd'):   # one colour from root to tip, the strands stay
                    b_ = np.clip((uv[q][z][:, 1] * 40).astype(int), 0, 39); ok_ = a[z] > .5; mb = np.array([L[(b_ == i) & ok_].mean() if ((b_ == i) & ok_).sum() > 20 else np.nan for i in range(40)]); mb = np.where(np.isnan(mb), np.nanmean(mb), mb); L = L / np.interp(uv[q][z][:, 1] * 40 - .5, np.arange(40), mb)
                keep = np.zeros(len(L))
                if p.name == 'male_elegantsuit01' and K == TOP:   # white shirt, cuffs and tie keep their own colours
                    u = uv[q][z]; keep = np.maximum(np.clip((L - .10) / .1, 0, 1), ((u[:, 0] > .345) & (u[:, 0] < .5) & (1 - u[:, 1] < .19) & (np.abs(po[z][:, 0]) < .05) & (po[z][:, 2] > .04)) * 1.0)
                mean = np.median(L[keep < .5]) if K != HAIR else L[a[z] > .5].mean(); x = L / max(mean, 1e-4); ct = getattr(p, 'contrast', 1); ct = ct if K in (TOP, INNER) else 1; ct = (1.15 if P.get('hd') else .75) if K == HAIR else .55 if K == BOTTOM and 'casual' in p.name else ct
                x = np.clip(x, .02, 6) ** ct
                if K != HAIR: x /= np.mean(x[keep < .5])
                out[z] = np.where(keep[:, None] > .5, c[z], (.5 * np.clip(x, 0, 2))[:, None]); aa[z] = np.where(keep > .5, A_KEEP, A_TINT); gain[int(K)] = [2., 2., 2.]
            elif K == SKIN: aa[z] = A_TINT
        if p.name == 'low-poly':   # dark brown iris, slightly shaded white
            L = out.max(1, keepdims=True); d = np.clip((.45 - L) / .2, 0, 1); out = (out * .5 + out.mean(1, keepdims=True) * .5) * (.8 - .5 * d)
        if P.get('hd') and p.name == 'low-poly': out = eye_paint(H, po)
        if getattr(p, 'lash', False): out = np.tile([.012, .009, .008], (len(a), 1)); aa = np.where(a < .22, a, A_KEEP); ao[q] = 1
        if p.name == 'skin':
            out, aa = skin_paint(H, P, po, nor[q], out, aa, pcs, gain)
            if 'seam' in H: ao[q] = np.maximum(ao[q], .55 * H['seam'])
        if not np.isscalar(p.cls) or p.cls != HAIR: pass
        else: aa = np.where(a < .5, a * .7, aa); out = np.where(a[:, None] < .02, np.median(out, 0), out)
        col[q] = out; al[q] = aa
    if P.get('hd'): eq = np.isin(pc, [i for i, p in enumerate(pcs) if p.name == 'low-poly']); ao[eq] = .75 + .25 * ao[eq]   # an eye is wet: it never goes as dark as its socket
    col *= (.28 + .72 * ao ** .9)[:, None]
    img = np.zeros((res, res, 4), np.float32); img[yy, xx, :3] = srgb(np.clip(col, 0, 1)); img[yy, xx, 3] = al; ok = tid >= 0
    rgb = fill(img[..., :3], ok); a = np.where(ok, img[..., 3], fill(img[..., 3:], ok)[..., 0]); a = np.where(ok, a, np.maximum(a, 0))
    return np.dstack([rgb, a]), gain

def eye_paint(H, p):
    """white, dark brown iris with a darker rim, pupil: the same eye the game draws up close (js/npc/humans.js EYE), for the distance"""
    e = np.array(H['eye']); c = e[:3] * np.stack([np.sign(p[:, 0]), np.ones(len(p)), np.ones(len(p))], 1); d = norm(p - c); a = np.degrees(np.arccos(np.clip(d[:, 2], -1, 1)))
    w = np.tile([.60, .56, .53], (len(p), 1)); t = lambda x, w_: np.clip((a - x) / w_ + .5, 0, 1)[:, None]
    iris = np.array([.060, .028, .014]) * (1.15 - .75 * t(24, 7)); c_ = iris * t(11, 2) + np.array([.004, .003, .003]) * (1 - t(11, 2)); return c_ * (1 - t(30, 3)) + w * t(30, 3)

def skin_paint(H, P, p, n, c, a, pcs, gain):
    face = (p[:, 1] > H['hy'] - .05) & (p[:, 2] > .02); ref = np.median(c[face], 0); gain[SKIN] = list(1 / ref)
    if P.get('hd'):   # where the lips touch: one soft dark line, and dark behind it. The line is the deepest point between the two lips, traced from the front
        s = pcs[0]; I = RayMeshIntersector(trimesh.Trimesh(s.v, s.f, process=False)); m = H['mouth']; X, Y = np.linspace(-.026, .026, 53), m[1] + np.linspace(-.0065, .005, 61)
        def front(x, y): loc, ri, _ = I.intersects_location(np.stack([x, y, np.full(len(x), 1.)], -1), np.tile([0, 0, -1.], (len(x), 1)), multiple_hits=False); z = np.full(len(x), 0.); z[ri] = loc[:, 2]; return z
        gx, gy = np.meshgrid(X, Y, indexing='ij'); z = front(gx.ravel(), gy.ravel()).reshape(gx.shape); hull = np.maximum(np.maximum.accumulate(z, 1), 0); hull = np.minimum(hull, np.maximum.accumulate(z[:, ::-1], 1)[:, ::-1]); dip = hull - z
        ys = Y[dip.argmax(1)]; w = dip.max(1) + 1e-6; q = np.polyfit(X, ys, 4, w=w); print('seam', np.round(np.polyval(q, [-.02, 0, .02]) - m[1], 4), 'dip mm', np.round(dip.max(1)[::8] * 1e3, 2))
        near_ = (np.abs(p[:, 0]) < .045) & (np.abs(p[:, 1] - m[1]) < .03) & (p[:, 2] > m[2] - .04); k = np.zeros(len(p)); g = p[near_]; dy = np.abs(g[:, 1] - np.polyval(q, np.clip(g[:, 0], -.026, .026))); fade = np.clip((.027 - np.abs(g[:, 0])) / .006, 0, 1); X_, zb_ = H['behind']; deep = (np.abs(g[:, 2] - np.interp(g[:, 0], X_, zb_)) < .0009) * (np.abs(g[:, 0]) < .0275) * (np.abs(g[:, 1] - m[1] + .002) < .010) * 1.0
        k[near_] = np.maximum(np.clip(1.2 - dy / .0014, 0, 1) * fade, deep); c = c * (1 - k[:, None]) + np.array([.15, .035, .030]) * k[:, None]; H['seam'] = k
        ey = np.array(H['eye']); med = np.median(c[face & (p[:, 1] < ey[1] - .02) & (p[:, 1] > ey[1] - .04)], 0)   # tired red-brown sockets out of the scan: halfway back to the colour of the cheek
        r = np.hypot((np.abs(p[:, 0]) - ey[0]) / 1.5, p[:, 1] - ey[1]); t = (np.clip((.026 - r) / .012, 0, 1) * face * .6)[:, None]; c = c * (1 - t) + (med * .97) * t
    b = H['brow']; tm = trimesh.Trimesh(b.v, np.vstack([b.f, b.f[:, ::-1]]), process=False); I = RayMeshIntersector(tm); idx = np.where(face)[0]; o = p[idx] - n[idx] * .006
    loc, ri, ti = I.intersects_location(o, n[idx], multiple_hits=False); near = np.linalg.norm(loc - o[ri], axis=1) < .022; loc, ri, ti = loc[near], ri[near], ti[near] % len(b.f)
    w = trimesh.triangles.points_to_barycentric(b.v[b.f[ti]], loc); s = bilinear(b.tex, np.einsum('ij,ijk->ik', w, b.t[b.ft[ti]])); k = np.zeros(len(p)); k[idx[ri]] = np.minimum(1, s[:, 3] * (2.1 if P.get('hd') else 1.6))
    c = c * (1 - .8 * k[:, None]) + np.array([.022, .016, .012]) * .8 * k[:, None]
    if P.get('blush'):   # a little colour on the cheeks and lips
        ey = next(q for q in pcs if q.name == 'low-poly').v
        for sx in (-1, 1):
            q = ey[np.sign(ey[:, 0]) == sx].mean(0) + [sx * .008, -.030, 0]; k = np.exp(-((p[:, 0] - q[0]) ** 2 + (p[:, 1] - q[1]) ** 2) / (2 * .013 ** 2)) * face * P['blush']; c = c * (1 - k[:, None] * np.array([0., .30, .26]))
    e = next(q for q in pcs if q.name == 'low-poly')   # soft lash line where the lids meet the eye
    for sx in (-1, 1):
        ev = e.v[np.sign(e.v[:, 0]) == sx]; ctr = (ev.min(0) + ev.max(0)) / 2; R = (ev.max(0) - ev.min(0)).max() / 2; d = np.linalg.norm(p - ctr, axis=1) - R; up = np.clip((p[:, 1] - ctr[1]) / .004 + .5, 0, 1) * (.75 if P.get('hd') else 1); front = p[:, 2] > ctr[2]
        k = np.clip(1 - np.maximum(d - .0004, 0) / .0016, 0, 1) * front * (.05 + .75 * up); c = c * (1 - k[:, None]) + np.array([.02, .014, .012]) * k[:, None]
    # scalp shade under and just outside the hair, so the cut-out hairline has no hard edge
    h = next(q for q in pcs if np.isscalar(q.cls) and q.cls == HAIR); hq = h.scalp if hasattr(h, 'scalp') else slice(None); bc = np.random.default_rng(1).dirichlet([1, 1, 1], 24); hp = np.einsum('sk,fkj->fsj', bc, h.v[h.f[hq]]).reshape(-1, 3)
    ha = bilinear(h.tex[..., 3:], np.einsum('sk,fkj->fsj', bc, h.t[h.ft[hq]]).reshape(-1, 2))[:, 0]; hp = hp[ha > .5]; idx = np.where(p[:, 1] > H['hy'] - .02)[0]
    d = cKDTree(hp).query(p[idx], distance_upper_bound=.02)[0]; k = np.clip(1 - np.maximum(d - .002, 0) / .008, 0, 1) ** 1.5 * .8; c[idx] = c[idx] * (1 - k[:, None]) + np.array([.03, .022, .017]) * k[:, None]
    if P.get('tights'):
        z = p[:, 1] < .95; c[z] = c[z] * .03 + .006; a[z] = A_KEEP
    return c, a
