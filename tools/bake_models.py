"""Turns downloaded glTF models into small files for the headset.  Usage: python bake_models.py SRC_DIR OUT_DIR name:triangles[:texture_size] ...
Needs Blender as a Python module (pip install bpy), numpy and Pillow. SRC_DIR/name/name.gltf is read, OUT_DIR/name.bin and its pictures are written.
name.bin: a JSON header (4 bytes of length first), then per part: positions (16 bit), normals (8 bit), uvs (16 bit), triangles (16 bit).
name_K_c.webp = colour, with metal in alpha (255 = not metal, 128 = metal).  name_K_n.webp = bumps (red, green) and shine (blue)."""
import json, os, struct, sys
import bpy
import numpy as np
from PIL import Image


def image(node_img):
    return Image.open(bpy.path.abspath(node_img.filepath)).convert('RGB') if node_img and node_img.filepath else None


def source(sock):
    """The picture (and channel) that feeds a shader socket."""
    ch = None
    while sock and sock.is_linked:
        n = sock.links[0].from_node; s = sock.links[0].from_socket.name
        if n.type == 'TEX_IMAGE': return n.image, ch
        if n.type in ('SEPARATE_COLOR', 'SEPRGB'): ch = {'Red': 0, 'Green': 1, 'Blue': 2}[s]
        pick = next((i for i in n.inputs if i.is_linked and i.type in ('RGBA', 'VALUE', 'VECTOR')), None)
        if pick is None: return None, None
        sock = pick
    return None, None


def textures(mat, path, size):
    p = next((n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None) if mat and mat.node_tree else None
    base, _ = source(p.inputs['Base Color']) if p else (None, None); nor, _ = source(p.inputs['Normal']) if p else (None, None)
    (ro, rc), (me, mc) = (source(p.inputs['Roughness']), source(p.inputs['Metallic'])) if p else ((None, None), (None, None))
    fit = lambda im: np.asarray(im.resize((size, size), Image.LANCZOS), np.uint8)
    flat = lambda sock, d: np.full((size, size), int(255 * (float(p.inputs[sock].default_value) if p else d)), np.uint8)
    c = fit(image(base)) if base else np.tile((np.array(p.inputs['Base Color'].default_value[:3] if p else (.5,) * 3) ** (1 / 2.2) * 255).astype(np.uint8), (size, size, 1))
    rough = fit(image(ro))[..., rc if rc is not None else 1] if ro else flat('Roughness', .6)
    metal = fit(image(me))[..., mc if mc is not None else 2] if me else flat('Metallic', 0)
    n = fit(image(nor)) if nor else np.tile(np.array([128, 128, 255], np.uint8), (size, size, 1))
    a = 255 - (metal // 2)
    Image.fromarray(np.dstack([c, a]) if metal.max() > 40 else c).save(path + '_c.webp', quality=84, method=6, exact=True)
    Image.fromarray(np.dstack([n[..., 0], n[..., 1], 255 - rough])).save(path + '_n.webp', quality=88, method=6)
    return bool(metal.max() > 40)


def write(path, parts, extra=None):
    """parts: dicts with pos (n,3), nor, uv, idx and anything else for the header."""
    head, body, at = [], b'', 0
    lo = np.min([p['pos'].min(0) for p in parts], 0); hi = np.max([p['pos'].max(0) for p in parts], 0); span = np.maximum(hi - lo, 1e-6)
    def put(a):
        nonlocal body; o = len(body); raw = a.tobytes(); body += raw + b'\0' * (-len(raw) % 4); return o
    for p in parts:
        uv0 = p['uv'].min(0); uvs = np.maximum(p['uv'].max(0) - uv0, 1e-6); n = len(p['pos'])
        q = np.zeros((n, 4), np.uint16); q[:, :3] = np.round((p['pos'] - lo) / span * 65535)
        m = np.zeros((n, 4), np.int8); m[:, :3] = np.round(np.clip(p['nor'], -1, 1) * 127)
        h = {k: v for k, v in p.items() if k not in ('pos', 'nor', 'uv', 'idx', 'skin', 'weight', 'col')}
        h |= {'n': n, 'i': int(p['idx'].size), 'uv0': uv0.tolist(), 'uvs': uvs.tolist(), 'pos': put(q), 'nor': put(m), 'uv': put(np.round((p['uv'] - uv0) / uvs * 65535).astype(np.uint16)), 'idx': put(p['idx'].astype(np.uint16))}
        if 'skin' in p: h |= {'skin': put(p['skin'].astype(np.uint8)), 'weight': put(p['weight'].astype(np.uint8))}
        if 'col' in p: h['col'] = put(np.round(np.asarray(p['col']) * 255).astype(np.uint8))
        head.append(h)
    j = json.dumps({'lo': lo.tolist(), 'size': span.tolist(), 'parts': head, **(extra or {})}, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
    open(path, 'wb').write(struct.pack('<I', len(j)) + j + body)


def corners(me, only):
    """Splits a mesh into unique (vertex, normal, uv) corners. Blender is z-up; the game is y-up."""
    me.calc_loop_triangles(); L = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', L)
    co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    no = np.empty(len(me.loops) * 3, np.float32); me.corner_normals.foreach_get('vector', no); no = no.reshape(-1, 3)
    uv = np.zeros(len(me.loops) * 2, np.float32)
    if me.uv_layers.active: me.uv_layers.active.uv.foreach_get('vector', uv)
    uv = uv.reshape(-1, 2); t = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('loops', t); mi = np.empty(len(me.loop_triangles), np.int32); me.loop_triangles.foreach_get('material_index', mi)
    t = t.reshape(-1, 3)[mi == only].ravel()
    if not len(t): return None
    key = np.column_stack([L[t], np.round(no[t] * 60).astype(np.int32), np.round(uv[t] * 4096).astype(np.int32)]); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); k = t[first]
    yup = lambda v: np.column_stack([v[:, 0], v[:, 2], -v[:, 1]])
    return {'pos': yup(co[L[k]]), 'nor': yup(no[k]), 'uv': uv[k], 'idx': inv.ravel()}, L[k]


def bake(src, out, name, tris, size):
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=f'{src}/{name}/{name}.gltf')
    obs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]; bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    for o in obs:
        if o.data.shape_keys: o.shape_key_clear()
    if len(obs) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    o.data.calc_loop_triangles(); was = len(o.data.loop_triangles)
    if was > tris:
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-5); bpy.ops.object.mode_set(mode='OBJECT')
        m = o.modifiers.new('d', 'DECIMATE'); m.ratio = tris / was; m.use_collapse_triangulate = True; bpy.ops.object.modifier_apply(modifier='d')
    parts = []
    for i, mat in enumerate(o.data.materials or [None]):
        c = corners(o.data, i)
        if c is None: continue
        metal = textures(mat, f'{out}/{name}_{len(parts)}', size); clear = bool(mat and mat.name.lower().find('glass') >= 0)
        parts.append({**c[0], 'metal': metal, **({'glass': True} if clear else {})})
    write(f'{out}/{name}.bin', parts); return was, sum(p['idx'].size // 3 for p in parts), len(parts)


if __name__ == '__main__':
    src, out = sys.argv[1:3]; os.makedirs(out, exist_ok=True)
    for a in sys.argv[3:]:
        n, t, *s = a.split(':')
        try: print(n, *bake(src, out, n, int(t), int(s[0]) if s else 512), flush=True)
        except Exception as e: print('FAILED', n, repr(e), flush=True)
