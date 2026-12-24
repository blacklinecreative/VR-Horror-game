"""Shared parts for the scenery outside the windows: a mesh builder, noise and the panorama camera. Runs inside Blender (pip install bpy)."""
import math, os
import bpy
import numpy as np
from scipy.ndimage import map_coordinates

R = np.random.default_rng(7)
_grids = {}


def noise(x, y, size, seed=0):
    """Smooth random hills, -1 to 1, `size` metres across."""
    if seed not in _grids: g = np.random.default_rng(1000 + seed).random((256, 256)) * 2 - 1; _grids[seed] = np.pad(g, ((0, 4), (0, 4)), 'wrap')
    x, y = np.broadcast_arrays(np.asarray(x, float) / size, np.asarray(y, float) / size); return map_coordinates(_grids[seed], [(y % 256).ravel(), (x % 256).ravel()], order=1 if x.size > 4e6 else 3, mode='nearest', prefilter=False).reshape(x.shape) * 1.5


def fbm(x, y, size, n=5, seed=0, ridge=False):
    t, a, s = 0, 1, 0
    for i in range(n): k = noise(x + i * 71.3, y - i * 37.7, size / 2 ** i, seed + i); t = t + a * ((1 - np.abs(k) * 1.6) if ridge else k); s += a; a *= .5
    return t / s


class Mesh:
    """Collects quads and triangles for one material. Every face carries a colour and texture coordinates."""
    def __init__(self): self.v, self.f, self.uv, self.c, self.n = [], [], [], [], 0
    def quads(self, P, uv, c):
        """P: (n, 4, 3), uv: (n, 4, 2), c: (n, 3) or (3,)."""
        P = np.asarray(P, float).reshape(-1, 4, 3); k = len(P); self.v.append(P.reshape(-1, 3)); self.f.append(np.arange(k * 4).reshape(-1, 4) + self.n); self.n += k * 4; self.uv.append(np.broadcast_to(np.asarray(uv, float), (k, 4, 2)).reshape(-1, 2)); self.c.append(np.repeat(np.broadcast_to(np.asarray(c, float), (k, 3)), 4, 0))
    def make(self, name, mat, smooth=False):
        if not self.n: return None
        v, f, uv, c = np.concatenate(self.v), np.concatenate(self.f), np.concatenate(self.uv), np.concatenate(self.c); m = bpy.data.meshes.new(name); m.vertices.add(len(v)); m.vertices.foreach_set('co', v.ravel()); m.loops.add(f.size); m.loops.foreach_set('vertex_index', f.ravel().astype(np.int32)); m.polygons.add(len(f)); m.polygons.foreach_set('loop_start', np.arange(0, f.size, 4, dtype=np.int32)); m.polygons.foreach_set('loop_total', np.full(len(f), 4, np.int32))
        m.update(calc_edges=True); m.uv_layers.new(name='uv').data.foreach_set('uv', uv[f.ravel()].ravel()); a = m.color_attributes.new('col', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.c_[c, np.ones(len(c))].ravel()); m.materials.append(mat)
        if smooth: m.polygons.foreach_set('use_smooth', np.ones(len(f), bool))
        o = bpy.data.objects.new(name, m); bpy.context.scene.collection.objects.link(o); return o

    def grid(self, P, c, uv=None):
        """A sheet of (rows, columns, 3) points, with shared look but separate corners."""
        P = np.asarray(P, float); q = np.stack([P[:-1, :-1], P[:-1, 1:], P[1:, 1:], P[1:, :-1]], 2).reshape(-1, 4, 3); self.quads(q, np.zeros((4, 2)) if uv is None else np.stack([uv[:-1, :-1], uv[:-1, 1:], uv[1:, 1:], uv[1:, :-1]], 2).reshape(-1, 4, 2), c)
    def boxes(self, x, y, z, w, d, h, a, c, uvs=1 / 3., top=True, off=None):
        """Many upright boxes: centre x, y, foot z, width, depth, height, turn. Walls only unless `top`."""
        x, y, z, w, d, h, a = [np.atleast_1d(np.asarray(k, float)) for k in np.broadcast_arrays(x, y, z, w, d, h, a)]; ca, sa = np.cos(a), np.sin(a); n = len(x); off = np.zeros((n, 2)) if off is None else off; c = np.broadcast_to(np.asarray(c, float), (n, 3))
        at = lambda u, v, t: np.stack([x + u * w / 2 * ca - v * d / 2 * sa, y + u * w / 2 * sa + v * d / 2 * ca, z + t * h], -1)
        for (u0, v0), (u1, v1), L in [((-1, -1), (1, -1), w), ((1, -1), (1, 1), d), ((1, 1), (-1, 1), w), ((-1, 1), (-1, -1), d)]:
            U = np.maximum(1, np.round(L * uvs)); V = np.maximum(1, np.round(h * uvs)) if uvs < 1 else h * uvs; o = np.zeros(n); self.quads(np.stack([at(u0, v0, 0), at(u1, v1, 0), at(u1, v1, 1), at(u0, v0, 1)], 1), np.stack([np.stack([o, o], -1), np.stack([U, o], -1), np.stack([U, V], -1), np.stack([o, V], -1)], 1) + off[:, None], c)
        if top: self.quads(np.stack([at(-1, -1, 1), at(1, -1, 1), at(1, 1, 1), at(-1, 1, 1)], 1), np.array([[0, 0], [1, 0], [1, 1], [0, 1]]), c)
    def gables(self, x, y, z, w, d, h, a, c, over=.5, hip=0.):
        """Pitched roofs over boxes; the ridge runs along the width."""
        x, y, z, w, d, h, a = [np.atleast_1d(np.asarray(k, float)) for k in np.broadcast_arrays(x, y, z, w, d, h, a)]; ca, sa = np.cos(a), np.sin(a); W, D = w / 2 + over * .6, d / 2 + over; at = lambda u, v, t: np.stack([x + u * W * ca - v * D * sa, y + u * W * sa + v * D * ca, z + t * h - (np.abs(v) > .5) * over * h / D * .5], -1); s = np.hypot(D, h); n = len(x); o = np.zeros(n); r = 1 - hip
        uv = np.stack([np.stack([o, o], -1), np.stack([2 * W, o], -1), np.stack([2 * W * (1 - hip / 2), s], -1), np.stack([2 * W * hip / 2, s], -1)], 1); self.quads(np.stack([at(-1, -1, 0), at(1, -1, 0), at(r, 0, 1), at(-r, 0, 1)], 1), uv, c); self.quads(np.stack([at(1, 1, 0), at(-1, 1, 0), at(-r, 0, 1), at(r, 0, 1)], 1), uv, c)
        t = np.stack([np.stack([o, o], -1), np.stack([2 * D, o], -1), np.stack([D, s], -1), np.stack([D, s], -1)], 1); self.quads(np.stack([at(1, -1, 0), at(1, 1, 0), at(r, 0, 1), at(r, 0, 1)], 1), t, c); self.quads(np.stack([at(-1, 1, 0), at(-1, -1, 0), at(-r, 0, 1), at(-r, 0, 1)], 1), t, c)
    def turned(self, x, y, z, prof, c, seg=16, uvs=1 / 3., turn=0):
        """Something round: [(radius, height), ...] from the bottom up, at one or many places."""
        x, y, z = [np.atleast_1d(np.asarray(k, float)) for k in np.broadcast_arrays(x, y, z)]; t = np.linspace(0, 2 * np.pi, seg + 1) + turn; run = 0; c = np.asarray(c, float)
        for (r0, h0), (r1, h1) in zip(prof[:-1], prof[1:]):
            s = math.hypot(r1 - r0, h1 - h0); P = np.stack([np.stack([x[:, None] + np.cos(q) * r, y[:, None] + np.sin(q) * r, np.broadcast_to(z[:, None] + h, (len(x), seg))], -1) for q, r, h in [(t[:-1], r0, h0), (t[1:], r0, h0), (t[1:], r1, h1), (t[:-1], r1, h1)]], 2)
            U = max(1, round(2 * np.pi * max(r0, r1) * uvs)) / seg; k = np.arange(seg); uv = np.stack([np.stack([k * U, k * 0 + run], -1), np.stack([(k + 1) * U, k * 0 + run], -1), np.stack([(k + 1) * U, k * 0 + run + s * uvs], -1), np.stack([k * U, k * 0 + run + s * uvs], -1)], 1); run += s * uvs
            self.quads(P.reshape(-1, 4, 3), np.tile(uv, (len(x), 1, 1)), c if c.ndim == 1 else np.repeat(c, seg, 0))


# ---------- materials ----------

def picture(name, a):
    """A texture from numbers: (rows, columns, 3) in 0-1, top row first."""
    a = np.asarray(a, np.float32); i = bpy.data.images.new(name, a.shape[1], a.shape[0], float_buffer=False); i.pixels.foreach_set(np.dstack([a[::-1], np.ones(a.shape[:2], np.float32)]).ravel()); i.pack(); return i


def material(name, rough=.85, image=None, glow=None, bump=0, scale=1., noisy=.12, noisy_size=.35, spec=.3, metal=0., gain=1.):
    """Colour attribute x picture x a little noise. glow: a picture of what shines at night."""
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; N, L = t.nodes, t.links; p = N['Principled BSDF']; p.inputs['Roughness'].default_value = rough; p.inputs['Metallic'].default_value = metal; p.inputs['Specular IOR Level'].default_value = spec
    col = N.new('ShaderNodeAttribute'); col.attribute_name = 'col'; out = col.outputs['Color']
    def mul(a, b): k = N.new('ShaderNodeMix'); k.data_type = 'RGBA'; k.blend_type = 'MULTIPLY'; k.inputs['Factor'].default_value = 1; L.new(a, k.inputs['A']); L.new(b, k.inputs['B']); return k.outputs['Result']
    if image is not None: uv = N.new('ShaderNodeUVMap'); uv.uv_map = 'uv'; i = N.new('ShaderNodeTexImage'); i.image = image; mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (scale, scale, 1); L.new(uv.outputs[0], mp.inputs[0]); L.new(mp.outputs[0], i.inputs[0]); out = mul(out, i.outputs[0])
    if noisy: g = N.new('ShaderNodeNewGeometry'); n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = noisy_size; n.inputs['Detail'].default_value = 5; L.new(g.outputs['Position'], n.inputs['Vector']); r = N.new('ShaderNodeMapRange'); r.inputs[1].default_value = .3; r.inputs[2].default_value = .7; r.inputs[3].default_value = (1 - noisy) * gain; r.inputs[4].default_value = (1 + noisy) * gain; L.new(n.outputs[0], r.inputs[0]); out = mul(out, r.outputs[0])
    L.new(out, p.inputs['Base Color'])
    if bump and image is not None: b = N.new('ShaderNodeBump'); b.inputs['Strength'].default_value = bump; b.inputs['Distance'].default_value = .15; L.new(i.outputs[0], b.inputs['Height']); L.new(b.outputs[0], p.inputs['Normal'])
    if glow is not None: j = N.new('ShaderNodeTexImage'); j.image = glow[0]; mp2 = N.new('ShaderNodeMapping'); mp2.inputs['Scale'].default_value = (scale / glow[1], scale / glow[2], 1); L.new(uv.outputs[0], mp2.inputs[0]); L.new(mp2.outputs[0], j.inputs[0]); L.new(j.outputs[0], p.inputs['Emission Color']); p.inputs['Emission Strength'].default_value = 0; m['glows'] = 1
    return m


# ---------- looking ----------

def studio(width, low, high, samples, at=(0, 0, 0)):
    s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = samples; s.cycles.use_denoising = True; s.cycles.max_bounces = 5; s.cycles.use_adaptive_sampling = True; s.cycles.adaptive_threshold = .03; s.render.film_transparent = True; s.cycles.sample_clamp_indirect = 4; s.render.threads_mode = 'AUTO'
    c = bpy.data.cameras.new('eye'); o = bpy.data.objects.new('eye', c); s.collection.objects.link(o); s.camera = o; o.location = at; o.rotation_euler = (math.pi / 2, 0, 0); c.type = 'PANO'; c.panorama_type = 'EQUIRECTANGULAR'; c.latitude_min = math.radians(low); c.latitude_max = math.radians(high); c.clip_end = 1e5; c.clip_start = .05
    s.render.resolution_x = width; s.render.resolution_y = round(width * (high - low) / 360); s.render.resolution_percentage = 100; s.view_layers[0].use_pass_z = True; s.render.use_persistent_data = True


def shoot(path):
    """Renders and returns (colour in real light values, alpha, distance), top row first."""
    s = bpy.context.scene; s.render.image_settings.media_type = 'MULTI_LAYER_IMAGE'; s.render.image_settings.file_format = 'OPEN_EXR_MULTILAYER'; s.render.image_settings.color_depth = '32'; s.render.image_settings.exr_codec = 'ZIP'; s.render.filepath = path; bpy.ops.render.render(write_still=True)


def world(sky, power=1.):
    """Lights everything with a sky picture (rows, columns, 3 in real light values), laid out like the panorama."""
    h, w = sky.shape[:2]; i = bpy.data.images.new('sky', w, h, float_buffer=True); i.colorspace_settings.name = 'Linear Rec.709'; i.pixels.foreach_set(np.dstack([sky[::-1], np.ones((h, w))]).astype(np.float32).ravel()); i.pack(); W = bpy.data.worlds.new('w'); bpy.context.scene.world = W; W.use_nodes = True; N, L = W.node_tree.nodes, W.node_tree.links
    t = N.new('ShaderNodeTexEnvironment'); t.image = i; m = N.new('ShaderNodeMapping'); m.inputs['Rotation'].default_value = (0, 0, 0); g = N.new('ShaderNodeTexCoord'); L.new(g.outputs['Generated'], m.inputs[0]); L.new(m.outputs[0], t.inputs[0]); b = N['Background']; L.new(t.outputs[0], b.inputs[0]); b.inputs[1].default_value = power


def sun(direction, colour, power, size=.6):
    from mathutils import Vector
    l = bpy.data.lights.new('sun', 'SUN'); l.energy = power; l.color = colour; l.angle = math.radians(size); o = bpy.data.objects.new('sun', l); bpy.context.scene.collection.objects.link(o); o.rotation_euler = Vector(direction).to_track_quat('Z', 'Y').to_euler(); return o


# ---------- scanned things from Poly Haven (CC0), fetched beforehand into PH ----------

PH = os.environ.get('PH', 'ph')


def photo(name, keep=.35, size=1024):
    """A scanned surface as a picture that multiplies: its own average becomes 0.8, with only some of its colour."""
    from PIL import Image
    a = np.asarray(Image.open(f'{PH}/t/{name}_Diffuse.jpg').convert('RGB').resize((size, size))).astype(np.float32) / 255; a = np.where(a < .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4); g = a.mean(2, keepdims=True); a = g * (1 - keep) + a / a.mean((0, 1)) * g.mean() * keep; return np.clip(a / a.mean() * .62, 0, 1.6)


def linear_picture(name, a): i = picture(name, np.clip(a / 1.6, 0, 1)); i.colorspace_settings.name = 'Non-Color'; return i


def scanned(model, *names):
    """Objects out of a downloaded .blend, not yet in the scene."""
    with bpy.data.libraries.load(f'{PH}/m/{model}/{model}.blend', link=False) as (a, b): b.objects = [n for n in a.objects if n in names or not names]
    return {o.name.split('.')[0]: o for o in b.objects if o}


def strew(name, kinds, P, scale, turn, pick, **more):
    """Puts copies of objects on points. They share their geometry, so forests are cheap."""
    c = bpy.data.collections.new(name + '_kinds')
    for i, o in enumerate(kinds): o.name = f'{name}_{i:02d}'; o.location = (0, 0, 0); c.objects.link(o)
    m = bpy.data.meshes.new(name); m.vertices.add(len(P)); m.vertices.foreach_set('co', np.asarray(P, np.float32).ravel())
    for k, t, v in [('size', 'FLOAT', scale), ('turn', 'FLOAT', turn), ('pick', 'INT', pick)] + [(k, 'FLOAT', v) for k, v in more.items()]: m.attributes.new(k, t, 'POINT').data.foreach_set('value', np.broadcast_to(v, len(P)).astype(np.int32 if t == 'INT' else np.float32))
    o = bpy.data.objects.new(name, m); bpy.context.scene.collection.objects.link(o); g = bpy.data.node_groups.new(name, 'GeometryNodeTree'); g.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry'); g.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry'); N, L = g.nodes, g.links
    i, u, q, col = N.new('NodeGroupInput'), N.new('NodeGroupOutput'), N.new('GeometryNodeInstanceOnPoints'), N.new('GeometryNodeCollectionInfo'); col.inputs['Collection'].default_value = c; col.inputs['Separate Children'].default_value = True; col.inputs['Reset Children'].default_value = True; q.inputs['Pick Instance'].default_value = True
    def attr(k, t): n = N.new('GeometryNodeInputNamedAttribute'); n.data_type = t; n.inputs['Name'].default_value = k; return next(s for s in n.outputs if s.enabled and s.name == 'Attribute')
    pts = N.new('GeometryNodeMeshToPoints'); L.new(i.outputs[0], pts.inputs[0]); L.new(pts.outputs[0], q.inputs['Points']); L.new(col.outputs[0], q.inputs['Instance']); L.new(attr('pick', 'INT'), q.inputs['Instance Index']); r = N.new('ShaderNodeCombineXYZ'); L.new(attr('turn', 'FLOAT'), r.inputs['Z']); L.new(r.outputs[0], q.inputs['Rotation']); L.new(attr('size', 'FLOAT'), q.inputs['Scale']); L.new(q.outputs[0], u.inputs[0]); o.modifiers.new('strew', 'NODES').node_group = g; return o
