# Makes a car file smaller without changing how it looks: python tools/slim_glb.py car.glb
# Takes out colours per corner and texture coordinates that no material uses, and stores normals in 16 bits instead of 32.
import json, struct, sys, numpy as np

def slim(path):
    b = open(path, 'rb').read(); n = struct.unpack_from('<I', b, 12)[0]; g = json.loads(b[20:20 + n]); data = b[28 + n:]
    A, V = g['accessors'], g['bufferViews']; made = {}
    textured = lambda m: any('exture' in k for k in list(m) + list(m.get('pbrMetallicRoughness', {})))
    raw = lambda v: data[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]
    views, accessors, out = [], [], bytearray()
    def view(part, **more):
        out.extend(b'\0' * (-len(out) % 4)); views.append({'buffer': 0, 'byteOffset': len(out), 'byteLength': len(part), **more}); out.extend(part); return len(views) - 1
    def take(i, normal=False):
        if i in made: return made[i]
        a = dict(A[i]); v = V[a['bufferView']]; assert not a.get('byteOffset') and 'byteStride' not in v and 'sparse' not in a
        part, more = raw(v), {k: v[k] for k in ('target',) if k in v}
        if normal and a['componentType'] == 5126:
            q = np.frombuffer(part, '<f4').reshape(-1, 3); s = np.zeros((len(q), 4), '<i2'); s[:, :3] = np.round(q.clip(-1, 1) * 32767)
            part = s.tobytes(); more['byteStride'] = 8; a.update(componentType=5122, normalized=True); a.pop('min', 0); a.pop('max', 0)
        a['bufferView'] = view(part, **more); accessors.append(a); made[i] = len(accessors) - 1; return made[i]
    for m in g['meshes']:
        for p in m['primitives']:
            keep = {'POSITION', 'NORMAL'} | ({'TEXCOORD_0'} if textured(g['materials'][p['material']]) else set())
            p['attributes'] = {k: take(i, k == 'NORMAL') for k, i in p['attributes'].items() if k in keep}
            p['indices'] = take(p['indices'])
    for im in g.get('images', []): im['bufferView'] = view(raw(V[im['bufferView']]))
    out.extend(b'\0' * (-len(out) % 4)); g.update(accessors=accessors, bufferViews=views, buffers=[{'byteLength': len(out)}])
    used = set(g.get('extensionsUsed', [])) | {'KHR_mesh_quantization'}; g['extensionsUsed'] = sorted(used); g['extensionsRequired'] = sorted(set(g.get('extensionsRequired', [])) | {'KHR_mesh_quantization'})
    j = json.dumps(g, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
    with open(path, 'wb') as f: f.write(struct.pack('<4sIIII', b'glTF', 2, 28 + len(j) + len(out), len(j), 0x4E4F534A) + j + struct.pack('<II', len(out), 0x004E4942) + out)
    return len(b), 28 + len(j) + len(out)

if __name__ == '__main__':
    for p in sys.argv[1:]: print(p, *slim(p))
