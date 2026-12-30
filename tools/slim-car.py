import bpy, sys, math, numpy as np
from mathutils import Matrix, Vector
src, out = sys.argv[sys.argv.index('--') + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)

DROP = {'coat', 'Material', 'logo', 'license'}
# Share of faces kept per material
KEEP = {'paint': .05, 'plastic': .05, 'silver': .06, 'rubber': .16, 'full_black': .15, 'Material.001': .06,
        'window': .14, 'glass': .3, 'lights': .15, 'tex_shiny': .3}
parts = {}
for o in [o for o in bpy.data.objects if o.type == 'MESH']:
    mat = o.data.materials[0].name if o.data.materials else ''
    if mat in DROP: continue
    line, p = [], o
    while p: line.append(p.name); p = p.parent
    tag = ' '.join(line)
    wheel = None
    if 'Cylinder.000' in tag: wheel = 'rear'
    if 'Cylinder.001' in tag: wheel = 'front'
    o.data.transform(o.matrix_world)
    o.parent = None; o.matrix_world = Matrix()
    m = o.data
    import bmesh
    bm = bmesh.new(); bm.from_mesh(m)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0004)
    bm.to_mesh(m); bm.free()
    if m.has_custom_normals:
        bpy.context.view_layer.objects.active = o
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    if mat != 'tex_shiny':
        while m.uv_layers: m.uv_layers.remove(m.uv_layers[0])
    if mat == 'tex_shiny' and 'Plane.001' in tag:
        m.materials[0] = m.materials[0].copy(); m.materials[0].name = 'tail'
    parts[o.name] = (o, mat, wheel)

def pts(o):
    a = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', a); return a.reshape(-1, 3)

# Straighten the front wheels: find each tyre's axle direction and turn it to x.
front = [o for o, m, w in parts.values() if w == 'front']
tyre = pts(next(o for o, m, w in parts.values() if w == 'front' and m == 'rubber'))
mid = {s: (lambda q: (q.min(0) + q.max(0)) / 2)(tyre[tyre[:, 0] * s > 0]) for s in (-1, 1)}
mean_y = (mid[-1][1] + mid[1][1]) / 2
for side in (-1, 1):
    t = tyre[tyre[:, 0] * side > 0]; c = t.mean(0)
    ev, vec = np.linalg.eigh(np.cov((t - c).T))
    ax = vec[:, 0] * np.sign(vec[0, 0])
    ang = math.atan2(ax[1], ax[0]); print('front wheel', side, 'turned', round(math.degrees(ang), 1), 'spread', ev.round(4))
    R = Matrix.Translation(Vector((c[0], mean_y, c[2]))) @ Matrix.Rotation(-ang, 4, 'Z') @ Matrix.Translation(-Vector(c))
    for o in front:
        for v in o.data.vertices:
            if v.co.x * side > 0: v.co = R @ v.co

for side in (-1, 1):
    t = pts(next(o for o in front if parts[o.name][1] == 'rubber')); t = t[t[:, 0] * side > 0]
    ax = np.linalg.eigh(np.cov((t - t.mean(0)).T))[1][:, 0]
    print('after', side, round(math.degrees(math.atan2(ax[1], ax[0]) % math.pi), 1), 'height tilt', ax[2].round(3), 'extent', np.ptp(t, axis=0).round(3))
before = after = 0
groups = {}
for o, mat, wheel in parts.values():
    before += len(o.data.polygons)
    d = o.modifiers.new('d', 'DECIMATE'); d.ratio = max(KEEP.get(mat, .2), min(1, 60 / max(1, len(o.data.polygons)))); d.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier='d')
    o.data.shade_smooth(); o.data.set_sharp_from_angle(angle=math.radians(38))
    after += len(o.data.polygons)
    # Calipers do not spin with the wheel
    g = 'body' if not wheel or mat == 'Material.001' else 'wheels_' + wheel
    groups.setdefault(g, []).append(o)

allp = np.vstack([pts(o) for o, _, _ in parts.values()])
lo, hi = allp.min(0), allp.max(0); print('size', (hi - lo).round(2), 'faces', before, '->', after)
# Centre on the road, 4.6 m long, front towards game negative z (Blender +y)
s = 4.6 / (hi[1] - lo[1])
frontIsPlus = np.mean([pts(o)[:, 1].mean() for o in front]) > (lo[1] + hi[1]) / 2
M = Matrix.Rotation(0 if frontIsPlus else math.pi, 4, 'Z') @ Matrix.Scale(s, 4) @ Matrix.Translation(Vector((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2])))
for g, obs in groups.items():
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.data.transform(M); o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1: bpy.ops.object.join()
    o = obs[0]; o.name = g; o.data.name = g
    if g != 'body':
        rub = [i for i, m in enumerate(o.data.materials) if m.name == 'rubber'][0]
        idx = {v for p in o.data.polygons if p.material_index == rub for v in p.vertices}
        q = np.array([o.data.vertices[i].co for i in idx]); c = Vector((0, (q[:, 1].min() + q[:, 1].max()) / 2, (q[:, 2].min() + q[:, 2].max()) / 2))
        o.data.transform(Matrix.Translation(-c)); o.location = c; print(g, 'axle', c, 'radius', (q[:, 2].max() - q[:, 2].min()) / 2)
    print(g, len(o.data.polygons), [m.name for m in o.data.materials])
for m in bpy.data.materials:
    if not m.node_tree: continue
    for n in [n for n in m.node_tree.nodes if n.type == 'TEX_IMAGE']:
        if m.name not in ('tex_shiny', 'tail'): m.node_tree.nodes.remove(n)
        elif n.image and n.image.size[0] > 512: n.image.scale(512, 512)
for o in list(bpy.data.objects):
    if o.type != 'MESH' or o.name not in groups: bpy.data.objects.remove(o)
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_image_format='WEBP', export_image_quality=80, export_tangents=False, export_animations=False)
