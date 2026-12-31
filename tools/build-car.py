# Turns a downloaded car into two game models.
# blender -b --python tools/build-car.py -- <name> <source.glb> <assets/cars folder>
#   <name>.glb   what the player drives: body and four wheels, up to 90,000 faces, shaded like the source
#   <name>.far   light version for traffic: one mesh with colours, about 8,000 faces. Only for looking at from a distance
import bpy, bmesh, sys, os, re, math, struct, json, time, numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
name, src, out = sys.argv[sys.argv.index('--') + 1:][:3]
T0 = time.time()

FERRARI = dict(front=-1, wheel=r'3DWheel|Wheel1A_3D|Combined_Wheels', caliper=r'Calliper',
    kinds=[(r'Paint|phong[12]', 'paint'), (r'WindowInside|LicensePlate|ManufacturerPlate|SeatBelt|LightEmissive', 'drop'), (r'Window', 'glass'), (r'Light', 'lamp'), (r'Wheel', 'rim'),
           (r'Calliper', 'caliper'), (r'Carbon|Coloured|SpecularTint', 'gloss'), (r'Badge', 'badge')])
CARS = {
    '599xx': {**FERRARI, 'length': 4.70},
    '812comp': {**FERRARI, 'length': 4.70, 'color': {'paint': (0.014, 0.07, 0.05)}},
    'purosangue': {**FERRARI, 'length': 4.97},
    'fortuner': dict(length=4.80, keep=450000, faces=78000, far=5000, tyres=2, front=-1, wheel=r'Group00[5678]\b', lensBelow=0.66, color={'paint': (0.46, 0.46, 0.45), 'tail': (0.5, 0.01, 0.01), 'lens': (0.5, 0.5, 0.5)},
        kinds=[(r'^carpaint', 'paint'), (r'_int$|^leather|^seat|_egg$|^stitch|^decal_int|^glass_decal|^Material_(28|25|166|167)$', 'drop'), (r'^r_tailight|^r_glass', 'tail'), (r'^windows_glass|^Material_8$', 'glass'), (r'^ind', 'lamp'), (r'^chrome', 'chrome'), (r'^material$', 'rim'), (r'^tire', 'rubber')]),
    'punch': dict(length=3.83, front=-1, tyre=r'^EXT_TYRE_SIDE|^EXT_TRYE_GRIP', rims=r'SHINY_BLACK|TYRE_RIM|PLASTIC_2|PIANO', color={'paint': (0.012, 0.12, 0.42), 'tail': (0.45, 0.01, 0.01)},
        kinds=[(r'^INT_|DEFOGGER|NUMBER_?PLATE|TAILLIGHT_GLASS|TAILLIGHT_DETAIL$|ORVM', 'drop'), (r'^EXT_COLORBODY$', 'paint'), (r'^EXT_COLORBODY_2', 'gloss'), (r'WINDOW_GLASS', 'glass'), (r'DRL_GLASS|FOGLIGHT_GLASS', 'lens'), (r'RED_|_RED|STOP|LIGHT_GUIDE', 'tail'), (r'_GLOW', 'lamp'), (r'CHROME|MIRROR', 'chrome'), (r'TYRE_RIM', 'rim'), (r'TYRE|TRYE', 'rubber'), (r'PIANO|SHINY', 'gloss')]),
    'sf26': dict(length=5.45, front=-1, wheel=None, wheelMat=r'^tyre|wheel_hub|^discs', big=1024, kinds=[(r'^tyre', 'rubber'), (r'wheel_hub|^discs', 'part'), (r'paints', 'paint'), (r'decals|^numbers', 'decal'), (r'rear_light', 'lamp'), (r'CLEARLED|CLARED|plastic_int|kers|lcd|black_s|_sw|chrome_ao', 'drop'), (r'mirrorl$', 'chrome'), (r'^glass$', 'drop')]),
}
from cars_import import MORE
CARS.update(MORE)
car = CARS[name]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)

def pixels(img, limit=256):
    im = img.copy(); w, h = im.size
    if max(w, h) > limit: im.scale(max(1, w * limit // max(w, h)), max(1, h * limit // max(w, h)))
    a = np.array(im.pixels[:], np.float32).reshape(im.size[1], im.size[0], 4); bpy.data.images.remove(im); return a

# What each material is, and its colour. A texture that is one flat colour becomes just that colour.
info = {}
for m in list(bpy.data.materials):
    if not m.node_tree: continue
    b = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not b: continue
    col, img = list(b.inputs['Base Color'].default_value)[:3], None
    todo, seen = [l.from_node for l in b.inputs['Base Color'].links], set()
    while todo:
        n = todo.pop()
        if n in seen: continue
        seen.add(n)
        if n.type == 'TEX_IMAGE' and n.image: img = n.image
        if n.type in ('MIX', 'MIX_RGB'):
            for i in n.inputs:
                if i.type == 'RGBA' and not i.is_linked and min(i.default_value[:3]) < 0.999: col = [c * k for c, k in zip([1, 1, 1], i.default_value[:3])]
        todo += [l.from_node for i in n.inputs for l in i.links]
    if any(b.inputs['Base Color'].links) and col == list(b.inputs['Base Color'].default_value)[:3]: col = [1, 1, 1]
    kind = next((k for r, k in car['kinds'] if re.search(r, m.name)), 'part')
    px = pixels(img) if img else None
    if px is not None:
        solid = px[px[..., 3] > 0.5][:, :3] if (px[..., 3] > 0.5).any() else px[..., :3].reshape(-1, 3)
        if solid.std(0).max() < 0.035 and kind not in ('decal', 'lamp'):
            c = solid.mean(0); c = np.where(c < 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4); col = [float(a * k) for a, k in zip(col, c)]; img = px = None
    if kind in car.get('color', {}) and m.name.find('phong') < 0: col = list(car['color'][kind]); img = px = None
    if m.name in car.get('tint', {}): col = list(car['tint'][m.name]); img = px = None
    info[m.name] = dict(kind=kind, color=col, img=img, px=px, rough=b.inputs['Roughness'].default_value, metal=b.inputs['Metallic'].default_value)

def tagline(o):
    t = []
    while o: t.append(o.name); o = o.parent
    return ' '.join(t)

objs = [o for o in bpy.data.objects if o.type == 'MESH' and len(o.data.polygons)]
tags = {o: tagline(o) for o in objs}
if car.get('without'): objs = [o for o in objs if not re.search(car['without'], tags[o])]
world = {o: o.matrix_world.copy() for o in objs}
mat_of = lambda o: o.data.materials[0].name if o.data.materials and o.data.materials[0] else ''
assert all(len(set(o.data.materials)) < 2 for o in objs), 'a part with two materials'
lo, hi = np.full(3, 1e9), np.full(3, -1e9)
def co(me):
    a = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', a); return a.reshape(-1, 3)
SIDE = Matrix.Rotation(math.radians({'+x': 90, '-x': -90}.get(car['front'], 0)), 4, 'Z') # cars that lie along x
FRONT = car['front'] if car['front'] in (1, -1) else 1
if car.get('mirror'): # one door stands open: it goes, and the closed one from the other side takes its place
    good, bad = car['mirror']
    for o in [o for o in objs if re.search(bad, tags[o])]: objs.remove(o); bpy.data.objects.remove(o)
    body = np.vstack([co(o.data) @ np.array(world[o].to_3x3()).T + np.array(world[o].translation) for o in objs if not re.search(good, tags[o])])
    axis = 1 if str(car['front'])[-1] == 'x' else 0; mid = (body[:, axis].min() + body[:, axis].max()) / 2; F = Matrix.Identity(4); F[axis][axis] = -1; F[axis][3] = 2 * mid
    for o in [o for o in objs if re.search(good, tags[o])]:
        q = o.copy(); q.data = o.data.copy(); bpy.context.scene.collection.objects.link(q); q.data.transform(F @ world[o]); q.data.flip_normals(); objs.append(q); tags[q] = tags[o]; world[q] = Matrix()
for o in objs:
    if o.data.users > 1: o.data = o.data.copy()
    o.parent = None; o.matrix_world = Matrix(); o.data.transform(SIDE @ world[o])
    if name in MORE and (world[o].determinant() < 0) != bool(car.get('flip') and re.search(car['flip'], tags[o])): o.data.flip_normals() # a mirrored part would show its inner side
    p = co(o.data)
    if name in MORE and info.get(mat_of(o), {}).get('kind') == 'drop': continue # a shadow on the floor is no part of the car
    lo = np.minimum(lo, p.min(0)); hi = np.maximum(hi, p.max(0))
S = car['length'] / (hi[1] - lo[1])
M = Matrix.Rotation(math.pi if FRONT < 0 else 0, 4, 'Z') @ Matrix.Scale(S, 4) @ Matrix.Translation(Vector((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2])))
H = (hi[2] - lo[2]) * S
groups, before = {}, 0
for o in objs: o.data.transform(M)
# Some cars have no separate wheels. Then `tyre` names the tyres, and every face inside one of the four tyres belongs to that wheel.
zones = []
if car.get('tyre'):
    c = np.vstack([co(o.data) for o in objs if re.search(car['tyre'], mat_of(o)) or re.search(car['tyre'], tags[o])]); c = c[c[:, 1] > c[:, 1].min() + car.get('spare', -1) * car['length']]
    mx = (c[:, 0].min() + c[:, 0].max()) / 2 if name in MORE else 0
    for sx in (-1, 1):
        for sy in (-1, 1):
            q = c[(np.sign(c[:, 0] - mx) == sx) & (np.sign(c[:, 1]) == sy)]; mid = (q.min(0) + q.max(0)) / 2; R = np.eye(3)
            if name in MORE: # a wheel that was left turned or tilted is put straight: its axle is the direction in which the tyre is thinnest
                axle = np.linalg.eigh(np.cov((q - q.mean(0)).T))[1][:, 0]; axle = axle * np.sign(axle[0]); off = math.degrees(math.acos(min(1, axle[0])))
                if 1.5 < off < 50: R = np.array(Vector(axle.tolist()).rotation_difference(Vector((1, 0, 0))).to_matrix()); print('straightened by', round(off, 1), 'degrees')
                q = (q - mid) @ R.T; mid = mid + R.T @ ((q.min(0) + q.max(0)) / 2); q = q - (q.min(0) + q.max(0)) / 2
            else: q = q - mid
            zones.append((mid, R, (q[:, 2].max() - q[:, 2].min()) / 2 * 1.006, q[:, 0].max() + 0.03))
    if name in MORE: # both wheels of an axle go to the same distance from the nose and from the middle
        goal = [np.array([mx + sx * (abs(zones[i][0][0] - mx) + abs(zones[i + 2][0][0] - mx)) / 2, (zones[i][0][1] + zones[i + 2][0][1]) / 2, zones[i + (sx > 0) * 2][0][2]]) for sx in (-1, 1) for i in (0, 1)]
    else: goal = [z[0] for z in zones]
    ground = [z[0][2] - z[2] / 1.006 for z in zones]; print('wheels', [[z[0].round(3).tolist(), round(float(z[2]), 3), round(float(z[3]), 3)] for z in zones])
    def turning(o):
        c = co(o.data); at = np.zeros(len(c), bool); first = np.empty(len(o.data.polygons), np.int32); o.data.polygons.foreach_get('loop_start', first); v = np.empty(len(o.data.loops), np.int32); o.data.loops.foreach_get('vertex_index', v)
        new, faces = c.copy(), np.zeros(len(first), bool)
        for (mid, R, r, half), low, to in zip(zones, ground, goal):
            p = (c - mid) @ R.T; at = (np.hypot(p[:, 1], p[:, 2]) < r) & (np.abs(p[:, 0]) < half); f = np.logical_and.reduceat(at[v], first)
            if name in MORE and f.any(): lift = np.array([0, 0, np.mean(ground) - low]); u = v[np.repeat(f, np.diff(np.append(first, len(v))))]; new[u] = p[u] + to + lift
            faces |= f
        return faces, new
    def put(o, c): o.data.vertices.foreach_set('co', c.astype(np.float32).ravel()); o.data.update()
    for o in list(objs):
        mat = mat_of(o)
        if info.get(mat, {}).get('kind') == 'drop': continue
        k = info.get(mat, {}).get('kind')
        if name in MORE and (k == 'paint' and not re.search(car['tyre'], mat) or not (k in ('rubber', 'rim', 'badge', 'chrome', 'caliper') or re.search(car['tyre'], mat) or re.search(car['tyre'], tags[o]) or re.search(car.get('rims', '^$'), mat) or re.search('(?i)dis[ck]|brake|rotor|hub', mat + tags[o]))): continue # no bodywork in the wheels
        fixed = bool(car.get('caliper') and re.search(car['caliper'], tags[o] + mat)); t, new = turning(o)
        if not t.any(): continue
        if fixed: # a caliper steers but does not spin
            if name in MORE: put(o, new)
            continue
        if not t.all():
            q = o.copy(); q.data = o.data.copy(); bpy.context.scene.collection.objects.link(q); tags[q] = tags[o]; objs.append(q)
            if name in MORE: put(q, new)
            for w, gone in ((o, t), (q, ~t)):
                bm = bmesh.new(); bm.from_mesh(w.data); bm.faces.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.nonzero(gone)[0]], context='FACES'); bm.to_mesh(w.data); bm.free()
            o = q
        elif name in MORE: put(o, new)
        tags[o] += ' in_a_wheel'
    if name in MORE:
        for o in objs: o.data.transform(Matrix.Translation((-mx, 0, -float(np.mean(ground)))))
for o in objs:
    mat = mat_of(o)
    i = info.get(mat, dict(kind='part')); before += len(o.data.polygons)
    if i['kind'] == 'drop': continue
    wheel = tags[o].endswith(' in_a_wheel') or bool((car.get('wheel') and re.search(car['wheel'], tags[o])) or (car.get('wheelMat') and re.search(car['wheelMat'], mat)))
    if wheel and car.get('caliper') and re.search(car['caliper'], tags[o] + mat): wheel = False
    groups.setdefault((mat, wheel), []).append(o)
# Fewer faces give wrong shading: panels look dented. So each corner takes its normal from the same spot on the source.
def source_shape(me):
    me.calc_loop_triangles(); n = len(me.loop_triangles); f = np.empty(n * 3, np.int32); l = np.empty(n * 3, np.int32); nor = np.empty(len(me.loops) * 3, np.float32)
    me.loop_triangles.foreach_get('vertices', f); me.loop_triangles.foreach_get('loops', l); me.corner_normals.foreach_get('vector', nor)
    c, f = co(me), f.reshape(-1, 3); return BVHTree.FromPolygons(c.tolist(), f.tolist(), epsilon=0), c[f], nor.reshape(-1, 3)[l.reshape(-1, 3)]
def shade_like(me, shape, angle):
    me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(angle))
    tree, tri, nor = shape; own = np.empty(len(me.loops) * 3, np.float32); me.corner_normals.foreach_get('vector', own); own = own.reshape(-1, 3); out = own.copy(); kept = 0
    c = [Vector(v) for v in co(me).tolist()]; reach = 12 / len(tri) ** 0.5 / 10 # a dense source needs only a short look around
    for p in me.polygons:
        mid, fn = p.center, p.normal
        for l, v in zip(p.loop_indices, p.vertices):
            at = c[v].lerp(mid, 0.04); best, score = None, 0.5 # a normal more than 60 degrees off belongs to another face
            hit = tree.find_nearest(at)
            near = [hit] if hit[0] is not None and Vector(nor[hit[2]].mean(0).tolist()).normalized().dot(fn) > 0.8 else [hit] + sorted(tree.find_nearest_range(at, max(0.004, min(0.012, reach))), key=lambda h: h[3])[:16]
            for spot, _, i, d in near:
                if spot is None: continue
                a, b, e = tri[i]; q = np.array(spot, np.float32); ab, ae, aq = b - a, e - a, q - a; d00, d01, d11, d20, d21 = ab @ ab, ab @ ae, ae @ ae, aq @ ab, aq @ ae; den = d00 * d11 - d01 * d01
                if den < 1e-18: continue
                y = (d11 * d20 - d01 * d21) / den; z = (d00 * d21 - d01 * d20) / den; m = nor[i][0] * (1 - y - z) + nor[i][1] * y + nor[i][2] * z; k = float(np.linalg.norm(m))
                if k < 1e-6: continue
                m = m / k; s = float(m @ np.array(fn)) - d * 20
                if s > score: best, score = m, s
            if best is None: kept += 1
            else: out[l] = best
    me.normals_split_custom_set(out.tolist()); return kept / max(1, len(out))

parts = []
for (mat, wheel), obs in groups.items():
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1: bpy.ops.object.join()
    o = obs[0]; me = o.data
    shape = source_shape(me)
    if me.has_custom_normals: bpy.ops.mesh.customdata_custom_splitnormals_clear()
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0003); bmesh.ops.triangulate(bm, faces=bm.faces); bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS'); bm.to_mesh(me); bm.free()
    parts.append(dict(o=o, mat=mat, wheel=wheel, shape=shape, **info.get(mat, dict(kind='part', color=[.1, .1, .1], img=None, px=None, rough=.6, metal=0))))
    if wheel and car.get('rims') and re.search(car['rims'], mat): parts[-1]['kind'] = 'rim'
    if wheel and car.get('split') and re.search(car['tyre'], mat): # tyre and rim share one picture with lettering: the outer ring becomes plain rubber
        c = np.array([f.center[:] for f in me.polygons]); mids = np.array(goal) - [mx, 0, np.mean([z[0][2] for z in zones]) - np.mean([z[2] / 1.006 for z in zones])]; r = np.min([np.hypot(c[:, 1] - m[1], c[:, 2] - m[2]) + 9 * (np.sign(c[:, 0]) != np.sign(m[0])) for m in mids], 0); outer = r > car['split'] * zones[0][2]
        q = o.copy(); q.data = me.copy(); bpy.context.scene.collection.objects.link(q)
        for w, gone in ((o, outer), (q, ~outer)):
            bm = bmesh.new(); bm.from_mesh(w.data); bm.faces.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.nonzero(gone)[0]], context='FACES'); bm.to_mesh(w.data); bm.free()
        parts[-1]['kind'] = 'rim'; parts.append({**parts[-1], 'o': q, 'kind': 'rubber', 'color': [.012, .012, .012], 'img': None, 'px': None, 'rough': .85})

def shrink(o, ratio):
    if ratio >= 0.98 or len(o.data.polygons) < (150 if name in MORE else 24): return
    d = o.modifiers.new('d', 'DECIMATE'); d.ratio = ratio; d.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='d')
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS'); bm.to_mesh(o.data); bm.free() # tiny pieces shrink to loose points
total = lambda ps: sum(len(p['o'].data.polygons) for p in ps)
first = total(parts)
for p in parts: shrink(p['o'], car.get('keep', 1e9) / first)

# Lamp covers share their material with the windows on some cars: low loose pieces are lamp covers.
if car.get('lensBelow'):
    for p in [p for p in parts if p['kind'] == 'glass']:
        o = p['o']; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.mesh.separate(type='LOOSE'); pieces = list(bpy.context.selected_objects); low = [q for q in pieces if co(q.data)[:, 2].mean() < car['lensBelow'] * H]; high = [q for q in pieces if q not in low]; parts.remove(p)
        red = [q for q in low if car.get('rearRed') and co(q.data)[:, 1].mean() < 0]; low = [q for q in low if q not in red]
        for kind, list_ in (('lens', low), ('tail', red), ('glass', high)):
            if not list_: continue
            bpy.ops.object.select_all(action='DESELECT')
            for q in list_: q.select_set(True)
            bpy.context.view_layer.objects.active = list_[0]
            if len(list_) > 1: bpy.ops.object.join()
            parts.append({**p, 'o': list_[0], 'kind': kind, **(dict(color=list(car['rearRed']), img=None, px=None) if kind == 'tail' else {})})

# Drop every face that cannot be seen from outside
V, F, own, base = [], [], [], 0
for k, p in enumerate(parts):
    me = p['o'].data; c = co(me); f = np.empty(len(me.polygons) * 3, np.int32); me.polygons.foreach_get('vertices', f); f = f.reshape(-1, 3); p['c'], p['f'] = c, f
    if p['kind'] in ('lens', 'decal'): continue
    V.append(c); F.append(f + base); base += len(c)
V, F = np.vstack(V), np.vstack(F)
tree = BVHTree.FromPolygons(V.tolist(), F.tolist(), epsilon=0)
dirs = []
for i in range(46):
    z = 1 - 1.32 * (i + .5) / 46; r = math.sqrt(1 - z * z); a = i * 2.39996; dirs.append(Vector((r * math.cos(a), r * math.sin(a), z)))
cast = tree.ray_cast
def seen(v0, v1, v2):
    n = (v1 - v0).cross(v2 - v0); n = n.normalized() if n.length > 0 else Vector((0, 0, 1)); mid = (v0 + v1 + v2) / 3
    order = sorted(dirs, key=lambda d: -abs(d.dot(n)))[:18]
    for s in (mid, mid.lerp(v0, .75), mid.lerp(v1, .75), mid.lerp(v2, .75)) if (v1 - v0).length > 0.06 else (mid,):
        for d in order:
            if cast(s + n * (0.0015 if d.dot(n) > 0 else -0.0015) + d * 0.001, d)[0] is None: return True
    return False
for p in parts:
    if p['kind'] in ('lens', 'decal') or p['wheel']: continue
    c = [Vector(v) for v in p['c'].tolist()]; keep = np.array([seen(c[a], c[b], c[d]) for a, b, d in p['f'].tolist()], bool)
    bm = bmesh.new(); bm.from_mesh(p['o'].data); bm.faces.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.nonzero(~keep)[0]], context='FACES'); bm.to_mesh(p['o'].data); bm.free()
parts = [p for p in parts if len(p['o'].data.polygons)]
culled = total(parts); W = {'paint': 1.5, 'lamp': 1.0, 'glass': 3.0 if name in MORE else 1.0, 'rubber': car.get('tyres', 1.6 if name in MORE else .7), 'rim': .9, 'decal': 1.3, 'part': .8}
def weight(p): return next((v for r, v in car.get('more', {}).items() if re.search(r, p['mat'])), W.get(p['kind'], 1)) # more: materials that need more faces than others
goal = car.get('faces', 60000 if name in MORE else 90000)
for turn in range(3 if name in MORE else 1): # small parts keep all their faces, so the others may need a second turn
    k = goal / sum(len(p['o'].data.polygons) * weight(p) for p in parts) if turn == 0 else k * goal / total(parts) if total(parts) > goal * 1.08 else None
    if k is None: break
    for p in parts: shrink(p['o'], min(1, k * weight(p) if turn == 0 else goal / total(parts)))
print(name, 'faces', before, '->', first, '-> seen', culled, '->', total(parts), 'size', ((hi - lo) * S).round(2), f'{time.time() - T0:.0f}s')

# Lamps at the back light up when braking
for p in [p for p in parts if p['kind'] == 'lamp']:
    me = p['o'].data; mid = np.array([f.center.y for f in me.polygons]); back = mid < 0
    if back.all(): p['kind'] = 'tail'
    elif back.any():
        q = p['o'].copy(); q.data = me.copy(); bpy.context.scene.collection.objects.link(q)
        for o, gone in ((p['o'], back), (q, ~back)):
            bm = bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.nonzero(gone)[0]], context='FACES'); bm.to_mesh(o.data); bm.free()
        parts.append({**p, 'o': q, 'kind': 'tail', **(dict(color=list(car['color']['tail'])) if name in MORE and not p['img'] and 'tail' in car.get('color', {}) else {})})

for p in [p for p in parts if p['kind'] == 'tail' and name in MORE and not p['wheel']]: # and red glass at the front is an amber marker
    me = p['o'].data; ahead = np.array([f.center.y for f in me.polygons]) > 0
    if not ahead.any(): continue
    q = p['o'].copy(); q.data = me.copy(); bpy.context.scene.collection.objects.link(q); amber = dict(kind='gloss', color=[.75, .2, .01], img=None, px=None)
    if ahead.all(): p.update(amber); continue
    for o, gone in ((p['o'], ahead), (q, ~ahead)):
        bm = bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.nonzero(gone)[0]], context='FACES'); bm.to_mesh(o.data); bm.free()
    parts.append({**p, 'o': q, **amber})

mats = {}
def material(p):
    key = (p['kind'], p['img'].name if p['img'] else tuple(round(c, 3) for c in p['color']), round(p['rough'], 1))
    if key not in mats:
        m = bpy.data.materials.new(f"{p['kind']}~{len(mats)}"); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = (*p['color'], 1); b.inputs['Roughness'].default_value = p['rough']; b.inputs['Metallic'].default_value = p['metal']
        if p['img']:
            side = car.get('big', 512) if p['kind'] in ('paint', 'decal') else 512
            a = pixels(p['img'], side)
            for image, x0, y0, x1, y1 in car.get('erase', []): # lettering that has to go: the colours left and right of it close over the gap
                if p['img'].name.split('.')[0] != image: continue
                w, h = a.shape[1], a.shape[0]; l, r = int(x0 * w), int(x1 * w); rows = slice(h - int(y1 * h), h - int(y0 * h)); f = np.linspace(0, 1, r - l)[None, :, None]; a[rows, l:r] = a[rows, l - 1:l] * (1 - f) + a[rows, r:r + 1] * f
            n = bpy.data.images.new(p['img'].name + ' small', a.shape[1], a.shape[0], alpha=True); n.pixels.foreach_set(a.ravel()); n.pack()
            t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = n; m.node_tree.links.new(t.outputs['Color'], b.inputs['Base Color'])
            if p['kind'] == 'decal': m.node_tree.links.new(t.outputs['Alpha'], b.inputs['Alpha'])
        mats[key] = m
    return mats[key]

# Light version for traffic: one colour per face, all in one mesh
SURF = {'paint': 8, 'glass': 10, 'lens': 10, 'rubber': 9, 'rim': 7, 'chrome': 7}
fp, fn, fc, fs = [], [], [], []
def crumbs(o, size): # loose bits smaller than this are not seen from far away
    bm = bmesh.new(); bm.from_mesh(o.data); seen_, gone = set(), []
    for v in bm.verts:
        if v in seen_: continue
        todo, isle = [v], []; seen_.add(v)
        while todo:
            a = todo.pop(); isle.append(a)
            for e in a.link_edges:
                b = e.other_vert(a)
                if b not in seen_: seen_.add(b); todo.append(b)
        c = np.array([a.co[:] for a in isle])
        if np.linalg.norm(c.max(0) - c.min(0)) < size: gone += isle
    bmesh.ops.delete(bm, geom=gone, context='VERTS'); bm.to_mesh(o.data); bm.free()
fk = car.get('far', 7000) / sum(len(p['o'].data.polygons) * W.get(p['kind'], 1) for p in parts if p['kind'] not in ('lens', 'badge', 'decal'))
light = []
for p in parts:
    if p['kind'] in ('lens', 'badge', 'decal'): continue
    q = p['o'].copy(); q.data = p['o'].data.copy(); bpy.context.scene.collection.objects.link(q)
    if name in MORE: crumbs(q, 0.12)
    light.append((p, q))
if name in MORE:
    far = sum(len(q.data.polygons) for _, q in light)
    for turn in range(8):
        if far <= car.get('far', 7500): break
        for p, q in light: shrink(q, min(1, max(.15, car.get('far', 7500) / far * W.get(p['kind'], 1) / 1.1)))
        far = sum(len(q.data.polygons) for _, q in light)
        if far > car.get('far', 7500) and turn > 1:
            for _, q in light: crumbs(q, 0.12 + 0.05 * turn)
            far = sum(len(q.data.polygons) for _, q in light)
for p, q in light:
    if name not in MORE: shrink(q, min(1, fk * W.get(p['kind'], 1)))
    if not len(q.data.polygons): continue
    me = q.data; shade_like(me, p['shape'], 40)
    nor = me.corner_normals; uv = me.uv_layers.active
    for f in me.polygons:
        col = p['color']
        if p['px'] is not None and uv:
            u = sum((uv.data[l].uv for l in f.loop_indices), Vector((0, 0))) / 3; h, w = p['px'].shape[:2]; c = p['px'][int((u.y % 1) * h) % h, int((u.x % 1) * w) % w, :3]
            col = [float((v / 12.92 if v < .04045 else ((v + .055) / 1.055) ** 2.4) * k) for v, k in zip(c, p['color'])]
        s = SURF.get(p['kind'], 0)
        if p['kind'] in ('glass',): col = (.006, .009, .012)
        if p['kind'] == 'tail' and col[0] < .3 and col[0] > col[1] * 1.6: col = (.45, .02, .015)
        for l in f.loop_indices:
            v = me.vertices[me.loops[l].vertex_index].co; n = nor[l].vector
            fp.append((v.x, v.z, -v.y)); fn.append((n.x, n.z, -n.y)); fc.append(col); fs.append(s)
    bpy.data.objects.remove(q)
A = np.concatenate([np.round(np.array(fp) * 4000).clip(-32767, 32767).astype('<i2').view(np.uint8).reshape(-1, 6), np.round(np.array(fn) * 127).astype(np.int8).view(np.uint8), np.round(np.sqrt(np.clip(np.array(fc), 0, 1)) * 255).astype(np.uint8), np.array(fs, np.uint8)[:, None]], 1)
U, ix = np.unique(A, axis=0, return_inverse=True); ix = ix.reshape(-1)
assert len(U) < 65536
pad = lambda b: b + b'\0' * (-len(b) % 4)
with open(f'{out}/{name}.far', 'wb') as f:
    f.write(struct.pack('<II', len(U), len(ix)))
    for a in (U[:, :6], U[:, 6:9], U[:, 9:12], U[:, 12:13]): f.write(pad(a.tobytes()))
    f.write(ix.astype('<u2').tobytes())
print('far', len(ix) // 3, 'faces', len(U), 'points')

# Body and four wheels, each wheel around its own middle
for p in parts:
    me = p['o'].data; m = material(p); me.materials.clear(); me.materials.append(m); off = shade_like(me, p['shape'], 35)
    if off > 0.05: print('own shading', p['kind'], p['mat'], f'{off:.0%}')
    keep = me.uv_layers.active.name if p['img'] and me.uv_layers.active else None
    for n in [u.name for u in me.uv_layers if u.name != keep]: me.uv_layers.remove(me.uv_layers[n])
    if keep: me.uv_layers[0].name = 'UVMap'
final = {'body': [p['o'] for p in parts if not p['wheel']]}
for p in [p for p in parts if p['wheel']]:
    me = p['o'].data; c = np.array([f.center[:2] for f in me.polygons]); corner = (c[:, 1] > 0) * 2 + (c[:, 0] > 0)
    for i, tag in enumerate(('rear_left', 'rear_right', 'front_left', 'front_right')):
        if not (corner == i).any(): continue
        q = p['o'].copy(); q.data = me.copy(); bpy.context.scene.collection.objects.link(q)
        bm = bmesh.new(); bm.from_mesh(q.data); bm.faces.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[bm.faces[j] for j in np.nonzero(corner != i)[0]], context='FACES'); bm.to_mesh(q.data); bm.free()
        final.setdefault('wheel_' + tag, []).append(q)
    bpy.data.objects.remove(p['o'])
facts = {}
for g, obs in final.items():
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1: bpy.ops.object.join()
    o = obs[0]; o.name = o.data.name = g
    if g != 'body':
        used = np.empty(len(o.data.loops), np.int32); o.data.loops.foreach_get('vertex_index', used); c = co(o.data)[np.unique(used)]; a, b = c.min(0), c.max(0); mid = Vector(((a + b) / 2).tolist()); o.data.transform(Matrix.Translation(-mid)); o.location = mid
        facts[g] = dict(at=[round(v, 3) for v in mid], radius=round(float(b[2] - a[2]) / 2, 3), width=round(float(b[0] - a[0]), 3))
for o in list(bpy.data.objects):
    if o.name not in final: bpy.data.objects.remove(o)
print(json.dumps(facts))
print('materials', {m.name: [round(c, 2) for c in m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value[:3]] + ([next(n.image.name for n in m.node_tree.nodes if n.type == 'TEX_IMAGE')] if any(n.type == 'TEX_IMAGE' for n in m.node_tree.nodes) else []) for m in mats.values()})
bpy.ops.export_scene.gltf(filepath=f'{out}/{name}.glb', export_format='GLB', export_image_format='WEBP', export_image_quality=82, export_tangents=False, export_animations=False, export_yup=True)
from slim_glb import slim; print('bytes', slim(f'{out}/{name}.glb'))
print(f'done {time.time() - T0:.0f}s')
