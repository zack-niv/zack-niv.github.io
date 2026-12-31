# (part of build.py) quantised GLB per rig + webp atlases
class Glb:
    def __init__(s): s.bin = bytearray(); s.j = dict(asset=dict(version='2.0', generator='namba people build.py'), extensionsUsed=['KHR_mesh_quantization'], extensionsRequired=['KHR_mesh_quantization'], bufferViews=[], accessors=[], nodes=[], meshes=[], skins=[], animations=[], scenes=[], scene=0)
    def acc(s, a, ctype, type_, normalized=False, target=None, mm=False):
        a = np.asarray(a); d = a.dtype.itemsize; n = a.shape[1] if a.ndim > 1 else 1; stride = (n * d + 3) // 4 * 4 if target == 34962 else n * d
        buf = np.zeros((len(a), stride), np.uint8); buf[:, :n * d] = np.frombuffer(a.tobytes(), np.uint8).reshape(len(a), -1)
        while len(s.bin) % 4: s.bin.append(0)
        bv = dict(buffer=0, byteOffset=len(s.bin), byteLength=buf.size)
        if target: bv['target'] = target
        if target == 34962: bv['byteStride'] = stride
        s.bin += buf.tobytes(); s.j['bufferViews'].append(bv); q = dict(bufferView=len(s.j['bufferViews']) - 1, componentType=ctype, count=len(a), type=type_)
        if normalized: q['normalized'] = True
        if mm: q['min'] = np.atleast_1d(a.min(0)).tolist(); q['max'] = np.atleast_1d(a.max(0)).tolist()
        s.j['accessors'].append(q); return len(s.j['accessors']) - 1
    def save(s, p):
        s.j['buffers'] = [dict(byteLength=len(s.bin))]; js = json.dumps(s.j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4); s.bin += b'\0' * (-len(s.bin) % 4)
        open(p, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(s.bin)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(s.bin), 0x004E4942) + bytes(s.bin))
i16 = lambda x: np.clip(np.round(np.asarray(x) * 32767), -32767, 32767).astype('<i2')
TN = ['keep', 'skin', 'hair', 'top', 'bottom', 'shoes', 'inner']; ROUGH = [.45, .56, .5, .88, .9, .5, .85]
SHAPE_MAX = .02   # m: the face shapes are stored as int8 of this
MID = .92   # positions are stored as int16 around (0, MID, 0)
def top4(W):
    i = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, i, 1); w = np.where(w < .02, 0, w); w /= w.sum(1, keepdims=True); q = np.floor(w * 255).astype(int); q[:, 0] += 255 - q.sum(1); return np.where(q > 0, i, 0).astype(np.uint8), q.astype(np.uint8)
def write_rig(g, rig, people):
    B = Glb(); j = B.j; names = rig.names; clips = rig.clips(); n0 = 1; j['nodes'].append(dict(name='CharacterArmature', children=[n0]))
    ts, q0, p0 = clips['Idle_Neutral']
    for n in names:
        t = p0[n][0] if n in p0 else rig.off[n]; nd = dict(name=n, translation=[round(float(x), 6) for x in t], rotation=[round(float(x), 6) for x in q0[n][0]]); ch = [n0 + names.index(c) for c in names if rig.parent[c] == n]
        if ch: nd['children'] = ch
        j['nodes'].append(nd)
    ibm = np.linalg.inv(rig.bind()).transpose(0, 2, 1).reshape(-1, 16).astype('<f4'); j['skins'] = [dict(joints=[n0 + i for i in range(len(names))], skeleton=n0, inverseBindMatrices=B.acc(ibm, 5126, 'MAT4'))]
    roots = [0]
    for m in people:
        mats = [dict(name=TN[i], tint=i, gain=[round(float(x), 4) for x in m['mats'].get(i, [1, 1, 1])], rough=ROUGH[i]) for i in range(7)]
        for L, suf in zip(m['lods'], ('', '_lod', '_lod2')):
            F = L['F']; used, inv = np.unique(F.ravel(), return_inverse=True); F = inv.reshape(-1, 3)   # vertices in first-use order would be nicer for the cache; the meshes are small
            ji, jw = top4(L['W'][used]); at = {'POSITION': B.acc(i16(L['V'][used] - [0, MID, 0]), 5122, 'VEC3', True, 34962, True), 'NORMAL': B.acc(np.round(L['N'][used] * 127).astype(np.int8), 5120, 'VEC3', True, 34962),
                'TEXCOORD_0': B.acc(np.clip(np.round(L['AT'][used] * 65535), 0, 65535).astype('<u2'), 5123, 'VEC2', True, 34962), 'JOINTS_0': B.acc(ji, 5121, 'VEC4', False, 34962), 'WEIGHTS_0': B.acc(jw, 5121, 'VEC4', True, 34962), '_MAT': B.acc(np.stack([L['CL'][used], L['PT'][used]], 1).astype(np.uint8), 5121, 'VEC2', False, 34962)}
            if 'D' in L:
                for i, n in enumerate(('_SMILE', '_LID')): at[n] = B.acc(np.round(np.clip(L['D'][used][:, i] / SHAPE_MAX, -1, 1) * 127).astype(np.int8), 5120, 'VEC3', True, 34962)
            assert len(used) < 65536; j['meshes'].append(dict(name=m['name'] + suf, primitives=[dict(attributes=at, indices=B.acc(F.ravel().astype('<u2'), 5123, 'SCALAR', target=34963))]))
            j['nodes'].append(dict(name=m['name'] + suf, mesh=len(j['meshes']) - 1, skin=0, extras=dict(mats=mats, mid=MID, atlas=m['name'].lower(), **(dict(eye=[round(float(x), 5) for x in m['eye']], shape=SHAPE_MAX) if 'D' in L else {})))); roots.append(len(j['nodes']) - 1)
    for c, (ts, q, p) in clips.items():
        ch, sm = [], []; ta = B.acc(ts.astype('<f4'), 5126, 'SCALAR', mm=True); t1 = B.acc(ts[:1].astype('<f4'), 5126, 'SCALAR', mm=True)
        def tr(n, path, v, *a):
            const = np.ptp(v, axis=0).max() < 1e-4; sm.append(dict(input=t1 if const else ta, output=B.acc(v[:1] if const else v, *a), interpolation='LINEAR')); ch.append(dict(sampler=len(sm) - 1, target=dict(node=n0 + names.index(n), path=path)))
        for n in names: tr(n, 'rotation', i16(q[n] / np.linalg.norm(q[n], axis=1, keepdims=True)), 5122, 'VEC4', True)
        for n in p: tr(n, 'translation', p[n].astype('<f4'), 5126, 'VEC3')
        j['animations'].append(dict(name=c, channels=ch, samplers=sm))
    j['scenes'] = [dict(nodes=roots, extras=dict(textured=1, height=STATURE, cap=[round(float(x), 4) for x in np.max([m['cap'] for m in people], 0)]))]; B.save(f'{A.out}/people_{g}.glb'); log('wrote', g, os.path.getsize(f'{A.out}/people_{g}.glb'), 'bytes; leg reach overshoot %.3f' % rig.over)
def main():
    import pickle
    for g in A.rigs:
        old = G.Rig(f'{A.old}/humans_{g}.glb'); names = [n for n in old.names if not n.startswith('PT')]; H = {}
        for n, P in PEOPLE.items():
            if P['g'] == g: H[n] = load_person(dict(P, name=n), names)
        J = {b: np.mean([h['J'][b] for h in H.values()], 0) for b in next(iter(H.values()))['J']}
        for b in list(J):   # symmetric joints
            if b.endswith('L'): r = J[b[:-1] + 'R']; m = (J[b] + r * [-1, 1, 1]) / 2; J[b] = m; J[b[:-1] + 'R'] = m * [-1, 1, 1]
            elif not b.endswith('R'): J[b] = J[b] * [0, 1, 1]
        rig = NewRig(old, J, g); log(g, {k: v.round(3).tolist() for k, v in J.items() if k in ('Head', 'UpperArmL', 'LowerArmL', 'WristL', 'UpperLegL', 'LowerLegL', 'FootL', 'Hips', 'Chest', 'Neck')})
        out = []
        for n, h in H.items():
            c = f'{A.work}/{n}.pkl'
            if A.only and n not in A.only.split(',') and os.path.exists(c): out.append(pickle.load(open(c, 'rb'))); continue
            m = build(n, h, rig, old); pickle.dump(m, open(c, 'wb')); out.append(m)
            im = Image.fromarray((np.clip(m['atlas'], 0, 1) * 255 + .5).astype(np.uint8), 'RGBA')
            for s in (A.res, A.res // 2):
                k = im if s == A.res else Image.fromarray(np.dstack([srgb(boxdown(lin(m['atlas'][..., :3]), 2)), boxdown(m['atlas'][..., 3:], 2)]).clip(0, 1).__mul__(255).round().astype(np.uint8), 'RGBA')
                k.save(f'{A.out}/{n.lower()}_{s}.webp', quality=88, alpha_quality=80, method=6, exact=True)
                if A.png: os.makedirs(A.png, exist_ok=True); k.save(f'{A.png}/{n.lower()}_{s}.png')
        write_rig(g, rig, out)
