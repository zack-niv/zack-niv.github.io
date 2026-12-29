"""python photos.py <dir with props_col.png, props_nrm.png> <props.bin> <out dir> <shot|all>: product photographs of our own scanned bread and shoes (Blender Cycles), used on the shop's printed signs (print.html)."""
import bpy, sys, gzip, struct, json, math, random, os
import numpy as np
TEX, BIN, OUT, WHAT = sys.argv[1:5]; os.makedirs(OUT, exist_ok=True)
raw = gzip.open(BIN).read(); n = struct.unpack('<I', raw[:4])[0]; META = json.loads(raw[4:4 + n]); B = 4 + n
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.use_denoising = True; sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'
def mat(name, rough=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; b = t.nodes['Principled BSDF']; return m, t, b
bm, t, b = mat('bread'); c = t.nodes.new('ShaderNodeTexImage'); c.image = bpy.data.images.load(f'{TEX}/props_col.png'); t.links.new(c.outputs[0], b.inputs['Base Color'])
k = t.nodes.new('ShaderNodeTexImage'); k.image = bpy.data.images.load(f'{TEX}/props_nrm.png'); k.image.colorspace_settings.name = 'Non-Color'; s = t.nodes.new('ShaderNodeSeparateColor'); t.links.new(k.outputs[0], s.inputs[0]); t.links.new(s.outputs[2], b.inputs['Roughness'])
bp = t.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = .35; bp.inputs['Distance'].default_value = .002; t.links.new(c.outputs[0], bp.inputs['Height']); t.links.new(bp.outputs[0], b.inputs['Normal'])
b.inputs['Subsurface Weight'].default_value = .12; b.inputs['Subsurface Radius'].default_value = (.01, .006, .003); b.inputs['Subsurface Scale'].default_value = .3
MESH = {}
def mesh(nm):
    if nm in MESH: return MESH[nm]
    M = META[nm]; nv, ni, op, on, ou, oi = M['lod'][0]; g = lambda d, k, o: np.frombuffer(raw, d, k, B + o); lo, hi = np.array(M['lo']), np.array(M['hi'])
    P = lo + g('<u2', nv * 3, op).reshape(-1, 3) / 65535 * (hi - lo); U = g('<u2', nv * 2, ou).reshape(-1, 2) / 65535; I = g('<u2', ni, oi).reshape(-1, 3)
    m = bpy.data.meshes.new(nm); m.from_pydata(np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1).tolist(), [], I.tolist()); uv = m.uv_layers.new()
    uv.data.foreach_set('uv', np.stack([U[I.ravel(), 0], 1 - U[I.ravel(), 1]], 1).ravel()); m.polygons.foreach_set('use_smooth', [True] * len(I)); m.materials.append(bm); m.update(); MESH[nm] = m; return m
def put(nm, x, y, z=0, r=0, tilt=(0, 0), s=1, sub=0):
    o = bpy.data.objects.new(nm, mesh(nm)); sc.collection.objects.link(o); o.location = (x, y, z); o.rotation_euler = (tilt[0], tilt[1], r); o.scale = (s,) * 3; return o
def plain(col, rough, x0, x1, y0, y1, z, wall=False, grain=0):
    m, t, b = mat('p'); b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough
    if grain:
        w = t.nodes.new('ShaderNodeTexNoise'); w.inputs['Scale'].default_value = 6; w.inputs['Detail'].default_value = 10; mp = t.nodes.new('ShaderNodeMapping'); tc = t.nodes.new('ShaderNodeTexCoord'); mp.inputs['Scale'].default_value = (1, 14, 1)
        t.links.new(tc.outputs['Object'], mp.inputs[0]); t.links.new(mp.outputs[0], w.inputs['Vector']); r = t.nodes.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = .3; r.color_ramp.elements[1].position = .7
        r.color_ramp.elements[0].color = (*[c * .45 for c in col], 1); r.color_ramp.elements[1].color = (*[min(1, c * 1.3) for c in col], 1); t.links.new(w.outputs[0], r.inputs[0]); t.links.new(r.outputs[0], b.inputs['Base Color'])
    v = [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)] if not wall else [(x0, y0, z), (x1, y0, z), (x1, y0, y1), (x0, y0, y1)]
    q = bpy.data.meshes.new('q'); q.from_pydata(v, [], [(0, 1, 2, 3)]); q.materials.append(m); sc.collection.objects.link(bpy.data.objects.new('q', q))
def light(loc, at, size, w, col=(1, 1, 1)):
    d = bpy.data.lights.new('l', 'AREA'); d.size = size; d.energy = w; d.color = col; o = bpy.data.objects.new('l', d); sc.collection.objects.link(o); o.location = loc
    import mathutils; o.rotation_euler = (mathutils.Vector(at) - mathutils.Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
def cam(loc, at, lens, f=0, foc=None):
    import mathutils; d = bpy.data.cameras.new('c'); d.lens = lens; o = bpy.data.objects.new('c', d); sc.collection.objects.link(o); o.location = loc; v = mathutils.Vector(at) - mathutils.Vector(loc); o.rotation_euler = v.to_track_quat('-Z', 'Y').to_euler(); d.clip_start = .01
    if f: d.dof.use_dof = True; d.dof.aperture_fstop = f; d.dof.focus_distance = foc or v.length
    sc.camera = o
def world(c, s): sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True; g = sc.world.node_tree.nodes['Background']; g.inputs[0].default_value = (*c, 1); g.inputs[1].default_value = s
def clear():
    for o in list(sc.collection.objects): bpy.data.objects.remove(o)
def shoot(nm, w, h, spp=96, clearbg=False):
    sc.render.resolution_x, sc.render.resolution_y = w, h; sc.cycles.samples = spp; sc.render.film_transparent = clearbg; sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA' if clearbg else 'RGB'; sc.render.filepath = f'{OUT}/{nm}.png'; bpy.ops.render.render(write_still=True); clear()
def melon():      # the photographs get a finely displaced melon pan (same crust as the game's)
    import pathlib; m, t, b = mat('melon'); c = t.nodes.new('ShaderNodeTexImage'); c.image = bpy.data.images.load(f'{TEX}/melon_c.png'); t.links.new(c.outputs[0], b.inputs['Base Color']); b.inputs['Roughness'].default_value = .55; b.inputs['Subsurface Weight'].default_value = .15; b.inputs['Subsurface Radius'].default_value = (.01, .006, .003); b.inputs['Subsurface Scale'].default_value = .3
    im = bpy.data.images.load(f'{TEX}/melon_h.png'); im.colorspace_settings.name = 'Non-Color'; n = im.size[0]; H = np.array(im.pixels[:], np.float32).reshape(n, n, 4)[..., 0]
    prof = np.array([(.0001, .052), (.012, .0517), (.024, .05), (.036, .0465), (.046, .04), (.0535, .031), (.0572, .021), (.056, .01), (.049, .0015), (.0001, 0)]); arc = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(prof, axis=0).T))]); arc /= arc[-1]
    q = np.linspace(0, 1, 160); from_ = lambda k: np.interp(q, arc, prof[:, k]); ker = np.hanning(15); ker /= ker.sum(); sm = lambda v: np.convolve(np.pad(v, 7, mode='edge'), ker, 'valid'); r, y = sm(from_(0)), sm(from_(1)); r[0] = .0001
    a = np.linspace(0, 2 * np.pi, 257); nr, ny = -np.gradient(y), np.gradient(r); l = np.hypot(nr, ny); nr, ny = nr / l, ny / l; U = .5 + .49 * q[:, None] * np.cos(a); V = .5 + .49 * q[:, None] * np.sin(a)
    h = (H[((1 - V) * (n - 1)).astype(int), (U * (n - 1)).astype(int)] - .5) * .0062 * np.clip((.72 - q) * 6, 0, 1)[:, None]; w = 1 + .02 * np.sin(a * 3 + 1); X = (r[:, None] + nr[:, None] * h) * np.cos(a) * w; Y = (r[:, None] + nr[:, None] * h) * np.sin(a) * w; Z = y[:, None] + ny[:, None] * h
    i = (np.arange(159)[:, None] * 257 + np.arange(256)).ravel(); I = np.stack([i, i + 257, i + 258, i + 1], 1); me = bpy.data.meshes.new('mh'); me.from_pydata(np.stack([X, Y, Z], -1).reshape(-1, 3).tolist(), [], I.tolist())
    uv = me.uv_layers.new(); uv.data.foreach_set('uv', np.stack([U, V], -1).reshape(-1, 2)[I.ravel()].ravel()); me.polygons.foreach_set('use_smooth', [True] * len(I)); me.materials.append(m); me.update(); return me
MESH['melonpan'] = melon()
rnd = random.Random(5); J = lambda a: (rnd.random() - .5) * a
def hero():
    world((1, .9, .78), .25); plain((.16, .075, .03), .45, -2, 2, -1, 1.2, 0, grain=1); plain((.32, .17, .07), .9, -3, 3, 1.1, 2, 0, wall=True)
    for j in range(5):
        for i in range(9): put('melonpan', .06 + i * .118 + j * .03 + J(.01) - .12, .05 + j * .11 + J(.01), 0, rnd.random() * 6, s=1.02)
    for i in range(5): put('melonpan', .2 + i * .125 + J(.02), .17 + J(.02), .05, rnd.random() * 6, (J(.35), J(.35)), 1.03)
    put('melonpan', .12, -.075, .012, 1, (-.55, .1), 1.05); put('melonpan', -.12, .22, 0, 2)
    light((-.7, -.3, .75), (.2, .1, 0), .5, 13, (1, .86, .68)); light((1.1, .9, .7), (.3, .2, 0), .6, 12, (1, .8, .58)); cam((.16, -.72, .34), (.2, .1, .035), 62, 3.2, .80); shoot('hero', 1024, 384, 64)
def crois():
    world((1, .92, .82), .3); plain((.5, .33, .19), .5, -2, 2, -1, 1.5, 0, grain=1); plain((.75, .62, .47), .9, -3, 3, 1.4, 2, 0, wall=True)
    for j in range(5):
        for i in range(3): put('croissant', -.2 + i * .19 + (j % 2) * .06 + J(.02), j * .1 + J(.01), 0, .25 + J(.3), s=1)
    for i in range(2): put('croissant', -.08 + i * .19, .12 + i * .06, .052, -.3 + J(.6), (.1, 0))
    put('baguette', -.2, .55, 0, .2); put('baguette', .16, .6, 0, -.15); put('campagne', .02, .72, 0, 1.2)
    light((-.7, .3, .8), (0, .2, 0), .5, 15, (1, .93, .82)); light((.8, -.4, .6), (0, .1, 0), .9, 5); cam((0, -.55, .62), (0, .2, .03), 60, 4); shoot('crois', 384, 480)
def shoku():
    world((1, .95, .88), .45); plain((.62, .46, .3), .5, -2, 2, -1, 1.5, 0, grain=1); plain((.42, .55, .5), .9, -3, 3, .9, 2, 0, wall=True)
    for i, (x, y, r) in enumerate(((-.09, .1, .5), (.09, .16, .62), (-.02, .36, .4))): put('shokupan', x, y, 0, r + 1.5)
    put('jam', .17, -.02, 0, 2.4); put('milkroll', -.14, -.07, 0, .4); put('oatroll', -.03, -.1, 0, 1, s=1.2)
    light((-.7, -.2, .7), (0, .1, .05), .4, 11, (1, .94, .85)); light((.9, 0, .6), (0, .1, 0), .8, 4); cam((.02, -.75, .3), (.02, .1, .085), 62, 4); shoot('shoku', 384, 480)
# --- the shoe shop's pictures: painted studio corners, one idea each ---
SM = {}
def shoe(nm, x, y, z=0, r=0, tint=(1, 1, 1), tilt=(0, 0)):
    k = tuple(tint)
    if k not in SM:
        m, t, b = mat('shoe'); c = t.nodes.new('ShaderNodeTexImage'); c.image = bpy.data.images.load(f'{TEX}/props_col.png', check_existing=True); x_ = t.nodes.new('ShaderNodeMix'); x_.data_type = 'RGBA'; x_.blend_type = 'MULTIPLY'; x_.inputs[0].default_value = 1; x_.inputs[7].default_value = (*tint, 1)
        t.links.new(c.outputs[0], x_.inputs[6]); t.links.new(x_.outputs[2], b.inputs['Base Color']); n = t.nodes.new('ShaderNodeTexImage'); n.image = bpy.data.images.load(f'{TEX}/props_nrm.png', check_existing=True); n.image.colorspace_settings.name = 'Non-Color'; s = t.nodes.new('ShaderNodeSeparateColor'); t.links.new(n.outputs[0], s.inputs[0]); t.links.new(s.outputs[2], b.inputs['Roughness']); SM[k] = m
    o = bpy.data.objects.new(nm, mesh(nm)); sc.collection.objects.link(o); o.location = (x, y, z); o.rotation_euler = (tilt[0], tilt[1], r); o.material_slots[0].link = 'OBJECT'; o.material_slots[0].material = SM[k]; return o
def block(x0, x1, y0, y1, z1, col):
    m, t, b = mat('b'); b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = .85
    v = [(x, y, z) for z in (0, z1) for y in (y0, y1) for x in (x0, x1)]; q = bpy.data.meshes.new('b'); q.from_pydata(v, [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]); q.materials.append(m); sc.collection.objects.link(bpy.data.objects.new('b', q))
def studio(col, wall): plain(col, .8, -3, 3, -2, 1.6, 0); plain(wall, .9, -3, 3, 1.0, 3, 0, wall=True); world((1, .97, .93), .45); light((-.9, -.7, 1.2), (.1, .1, 0), .35, 22, (1, .95, .88)); light((1.3, -.2, .8), (.1, .1, 0), .9, 7, (.85, .92, 1))
BROWN, TAN, BLACK, WINE, NUDE, NAVY, OLIVE, YEL = (.34, .15, .07), (.62, .36, .17), (.055, .05, .05), (.3, .05, .06), (.95, .72, .6), (.05, .09, .22), (.2, .25, .1), (1.15, .72, .07)
def shhero():
    c = (.72, .19, .09); studio(c, c); block(.02, .42, .1, .5, .09, (.8, .24, .12)); block(.36, .8, .22, .6, .19, (.66, .16, .07)); block(.78, 1.12, .1, .5, .06, (.8, .24, .12))
    shoe('shoe_white', .2, .22, .09, -.5); shoe('shoe_white', .24, .38, .09, -.35); shoe('boot', .54, .33, .19, -.55, TAN); shoe('boot', .62, .46, .19, -.4, TAN); shoe('loafer', .93, .22, .06, -.75, BLACK); shoe('loafer', .97, .36, .06, -.55, BLACK)
    shoe('canvas', .5, .06, 0, -.35); shoe('canvas', .66, .13, 0, -.2); cam((.26, -2.1, .72), (.24, .2, .165), 56, 8); shoot('shhero', 1024, 384, 64)
def shcanvas():
    c = (.9, .52, .06); studio(c, c); block(-.14, .16, .02, .3, .12, (.95, .6, .1)); shoe('canvas', .0, .1, .12, -.7); shoe('canvas', .03, .24, .12, -.45); shoe('canvas_white', -.07, -.13, 0, .5); shoe('canvas_white', .08, -.17, 0, .25); cam((0, -1.25, .6), (0, .02, .165), 62, 8); shoot('shcanvas', 264, 352, 64)
def shleather():
    c = (.035, .085, .06); studio(c, (.03, .07, .05)); block(-.17, .17, .02, .34, .1, (.2, .1, .045)); shoe('loafer', -.01, .1, .1, -.75, BROWN); shoe('loafer', .03, .24, .1, -.5, BROWN); shoe('boot', -.08, -.16, 0, .5, BLACK); shoe('boot', .09, -.17, 0, .2, BLACK); light((.2, 1, .9), (0, 0, .1), .4, 9); cam((0, -1.3, .56), (0, .02, .185), 60, 8); shoot('shleather', 264, 352, 64)
def shrain():
    c = (.33, .5, .62); studio(c, c); shoe('rubber_boot', -.1, .05, 0, -1.0, YEL); shoe('rubber_boot', .03, .11, 0, -.8, YEL); shoe('rubber_boot', .13, -.13, 0, -2.2, NAVY); cam((0, -1.75, .6), (0, .02, .265), 58, 8); shoot('shrain', 264, 352, 64)
KINDS = ['melonpan', 'croissant', 'hamburger_buns', 'pretzelbun', 'campagne', 'bagel', 'milkroll', 'oatroll', 'baguette', 'applepie', 'poppyroll', 'shokupan', 'currypan']
def cut():
    for k in KINDS:
        M = META[k]; h = M['hi'][1]; L = max(M['hi'][0] - M['lo'][0], M['hi'][2] - M['lo'][2]) * (1.25 if k == 'shokupan' else 1); world((1, .97, .93), .5); put(k, 0, 0, 0, 1.1 if k == 'shokupan' else .5 if k in ('croissant', 'baguette', 'hamburger_buns') else .3)
        light((-3 * L, -1 * L, 4 * L), (0, 0, 0), 2 * L, 420 * L * L, (1, .95, .88)); light((3 * L, 1 * L, 2 * L), (0, 0, 0), 3 * L, 120 * L * L); cam((0, -3 * L, 2.3 * L), (0, 0, h * .45), 106); shoot('cut_' + k, 256, 192, 48, True)
for f in (hero, crois, shoku, cut, shhero, shcanvas, shleather, shrain):
    if WHAT in ('all', f.__name__): f()
