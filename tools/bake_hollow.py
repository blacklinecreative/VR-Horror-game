"""Bakes the empty suits of armour of the palace from the fighter of the duel: plates only, far fewer triangles, every plate fixed to one bone, so that it can fall apart.
Usage: python bake_hollow.py ASSETS/models   (needs bpy, numpy and PIL)"""
import json, struct, sys
import bpy, numpy as np
from PIL import Image

PLATES = {'bascinet': 900, 'visor': 520, 'gorget': 260, 'cuirass': 1000, 'fauld': 460, 'spikes': 260,
          **{f'{k}_{s}': n for s in 'lr' for k, n in dict(pauldron=430, rerebrace=140, couter=200, vambrace=190, gauntlet=620, cuisse=190, poleyn=210, greave=190, sabaton=260, tasset=120).items()}}
OWNER = {'bascinet': 'head', 'visor': 'head', 'gorget': 'neck_01', 'cuirass': 'spine_03', 'spikes': None, 'fauld': 'pelvis',
         **{f'{k}_{s}': f'{b}_{s}' for s in 'lr' for k, b in dict(pauldron='upperarm', rerebrace='upperarm', couter='lowerarm', vambrace='lowerarm', gauntlet='hand', cuisse='thigh', poleyn='calf', greave='calf', sabaton='foot', tasset='thigh').items()}}

def main(d):
    raw = open(f'{d}/knight.bin', 'rb').read(); n = struct.unpack('<I', raw[:4])[0]; H = json.loads(raw[4:4 + n]); get = lambda k, T: np.frombuffer(raw, T, H[k][1], 4 + n + H[k][0]); N = H['n']
    pos = np.array(H['lo']) + get('pos', np.uint16).reshape(N, 3) / 65535 * np.array(H['size']); uv = get('uv', np.uint16).reshape(N, 2) / 65535; idx = get('idx', np.uint16); skin = get('skin', np.uint8).reshape(N, 4); wei = get('wei', np.uint8).reshape(N, 4); shade = get('col', np.uint8)
    bones = H['bones']; names = [b['name'] for b in bones]; P, U, B, C, F = [], [], [], [], []; at = 0
    for p in H['pieces']:
        if p['name'] not in PLATES: continue
        tri = idx[p['start']:p['start'] + p['count']].reshape(-1, 3); used, inv = np.unique(tri, return_inverse=True); inv = inv.reshape(-1, 3)
        # plates are welded by place first, so that the seams of the picture do not tear open; the picture coordinates live on the corners
        q, weld = np.unique(np.round(pos[used], 5), axis=0, return_inverse=True); weld = weld.reshape(-1); f = weld[inv]; ok = (f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2]); f, corner = f[ok], tri[ok]
        me = bpy.data.meshes.new(p['name']); me.from_pydata([tuple(v) for v in q], [], [tuple(map(int, t)) for t in f]); lay = me.uv_layers.new(name='uv'); lay.data.foreach_set('uv', uv[corner[: len(me.polygons)]].reshape(-1)); sh = me.attributes.new('sh', 'FLOAT', 'POINT'); s = np.zeros(len(q)); c = np.zeros(len(q)); np.add.at(s, weld, shade[used] / 255.); np.add.at(c, weld, 1); sh.data.foreach_set('value', s / c)
        o = bpy.data.objects.new(p['name'], me); bpy.context.collection.objects.link(o); bpy.context.view_layer.objects.active = o; m = o.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, PLATES[p['name']] / max(1, len(f))); m.use_collapse_triangulate = True
        e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); e.calc_loop_triangles(); co = np.array([v.co[:] for v in e.vertices]); sv = np.array([a.value for a in e.attributes['sh'].data]); L = e.uv_layers['uv'].data
        if OWNER[p['name']]: own = np.full(len(co), names.index(OWNER[p['name']]))
        else: own = np.array([skin[used][np.argmin(((pos[used] - v) ** 2).sum(1))][np.argmax(wei[used][np.argmin(((pos[used] - v) ** 2).sum(1))])] for v in co]); side = np.array([v[0] for v in co]); own = np.where(np.abs(side) < 0.16, names.index('head'), np.where(side > 0, names.index('upperarm_l'), names.index('upperarm_r')))  # the tip of the visor lies among the shoulder plates
        # smooth where the plate is smooth, sharp where it bends by more than 50 degrees
        T = np.array([t.vertices[:] for t in e.loop_triangles]); K = np.array([t.loops[:] for t in e.loop_triangles]); fn = np.cross(co[T[:, 1]] - co[T[:, 0]], co[T[:, 2]] - co[T[:, 0]]); ar = np.linalg.norm(fn, axis=1, keepdims=True); un = fn / np.maximum(ar, 1e-12); by = [[] for _ in co]; [by[v].append(i) for i, t in enumerate(T) for v in t]
        seen = {}
        for i, (t, k) in enumerate(zip(T, K)):
            face = []
            for v, l in zip(t, k):
                nn = sum(fn[j] for j in by[v] if un[j] @ un[i] > 0.64); nn = nn / max(1e-12, np.linalg.norm(nn)); w = L[int(l)].uv; key = (int(v), round(w[0], 4), round(w[1], 4), *(np.round(nn, 1) + 0.))
                if key not in seen: seen[key] = at; at += 1; P.append((*co[v], *nn)); U.append(tuple(w)); B.append(int(own[v])); C.append(sv[v])
                face.append(seen[key])
            F.append(face)
    P = np.array(P); U = np.array(U); F = np.array(F); lo, hi = P[:, :3].min(0), P[:, :3].max(0); n = len(P); assert n < 65536
    out = b''; part = {'pic': 'hollow_0', 'n': n, 'i': F.size, 'uv0': [0, 0], 'uvs': [1, 1], 'double': True}
    def put(k, a):
        nonlocal out
        while len(out) % 4: out += b'\0'
        part[k] = len(out); out += a.tobytes()
    q = np.zeros((n, 4), np.uint16); q[:, :3] = np.round((P[:, :3] - lo) / (hi - lo) * 65535); put('pos', q); q = np.zeros((n, 4), np.int8); q[:, :3] = np.round(P[:, 3:] * 127); put('nor', q); put('uv', np.round(np.clip(U, 0, 1) * 65535).astype(np.uint16)); put('idx', F.astype(np.uint16)); s = np.zeros((n, 4), np.uint8); s[:, 0] = B; put('skin', s); s = np.zeros((n, 4), np.uint8); s[:, 0] = 255; put('weight', s); put('col', np.round(np.array(C) * 255).astype(np.uint8))
    head = json.dumps({'lo': lo.tolist(), 'size': (hi - lo).tolist(), 'parts': [part], 'bones': bones, 'grips': H['grips']}).encode(); head += b' ' * (-len(head) % 4); open(f'{d}/hollow.bin', 'wb').write(struct.pack('<I', len(head)) + head + out)
    for k in 'cn': Image.open(f'{d}/knight_{k}.webp').resize((1024, 1024), Image.LANCZOS).save(f'{d}/hollow_0_{k}.webp', quality=82 if k == 'c' else 88, method=6, exact=True)
    print(n, 'points', len(F), 'triangles', len(head) + len(out), 'bytes')

main(sys.argv[1])
