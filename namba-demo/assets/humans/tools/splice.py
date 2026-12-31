#!/usr/bin/env python3
"""Puts one person (all three LODs) from one people_*.glb into another, everybody else byte for byte as they are.
  python -I splice.py <shipped.glb> <new.glb> <name> <out.glb>"""
import json, struct, sys
def load(p):
    d = open(p, 'rb').read(); n = struct.unpack('<I', d[12:16])[0]; return json.loads(d[20:20 + n]), d[28 + n:]
(a, ab), (b, bb), name, out = load(sys.argv[1]), load(sys.argv[2]), sys.argv[3], sys.argv[4]
views, accs, buf, seen = [], [], bytearray(), {}
def take(j, bin_, i, tag):
    if (tag, i) in seen: return seen[tag, i]
    c = dict(j['accessors'][i]); v = dict(j['bufferViews'][c['bufferView']]); o = v.get('byteOffset', 0)
    while len(buf) % 4: buf.append(0)
    data = bin_[o:o + v['byteLength']]; v['byteOffset'] = len(buf); buf.extend(data); views.append(v); c['bufferView'] = len(views) - 1; accs.append(c); seen[tag, i] = len(accs) - 1; return len(accs) - 1
mine = lambda n: n == name or n.startswith(name + '_lod'); new = {m['name']: m for m in b['meshes']}; ext = {n['name']: n['extras'] for n in b['nodes'] if 'mesh' in n}
for k, m in enumerate(a['meshes']):
    j, bi, t = (b, bb, 'b') if mine(m['name']) else (a, ab, 'a'); m = json.loads(json.dumps(new[m['name']] if t == 'b' else m))
    for p in m['primitives']: p['attributes'] = {s: take(j, bi, i, t) for s, i in p['attributes'].items()}; p['indices'] = take(j, bi, p['indices'], t)
    a['meshes'][k] = m
for n in a['nodes']:
    if 'mesh' in n and mine(n['name']): n['extras'] = ext[n['name']]
for s in a['skins']: s['inverseBindMatrices'] = take(a, ab, s['inverseBindMatrices'], 'a')
for c in a['animations']:
    for s in c['samplers']: s['input'] = take(a, ab, s['input'], 'a'); s['output'] = take(a, ab, s['output'], 'a')
a['accessors'], a['bufferViews'] = accs, views
while len(buf) % 4: buf.append(0)
a['buffers'] = [dict(byteLength=len(buf))]; js = json.dumps(a, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
open(out, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(buf)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(buf), 0x004E4942) + bytes(buf)); print(out, 28 + len(js) + len(buf), 'bytes')
