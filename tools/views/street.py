"""The dark streets around the museum, seen from its first floor. python street.py OUT_FOLDER [width] [samples] [night]
Everything scanned (fronts, lamps, bins, trees, asphalt) is from Poly Haven (CC0)."""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
from mathutils import Vector

G = -6.3 # the pavement below the eye
COLS = [(-196.5, -151.5), (-133.5, -88.5), (-76.5, -31.5), (-13.5, 13.5), (31.5, 76.5), (88.5, 133.5), (151.5, 196.5)] # blocks; streets of 18 m (12 m far out) between them
KIT = 'modular_urban_apartments_facade'
PUT = {}


def put(piece, x, y, z, turn, tint=0., lit=0., size=1.): PUT.setdefault(piece, []).append((x, y, z, turn, size, tint, lit))


def front(x0, y0, x1, y1, floors, tint, style, shops):
    """One house front between two corners, in bays of three metres. The street is on the right hand going from 0 to 1."""
    L = math.hypot(x1 - x0, y1 - y0); n = round(L / 3); ux, uy = (x1 - x0) / L, (y1 - y0) / L; turn = math.atan2(uy, ux); door = R.integers(0, n)
    for i in range(n):
        x, y = x0 + ux * 3 * (i + 1), y0 + uy * 3 * (i + 1); z = G + .15; put('base_standard_01', x, y, z, turn, tint); z += .75
        for f in range(floors):
            row = '01' if f == 0 else '03' if f == floors - 1 and style != 1 else '02'; lit = float(R.random() < (.28 if f else .5)) * R.uniform(.35, 1.)
            if f == 0 and i == door: put('wall_door_centered_large_01', x, y, z, turn, tint); put('door_centered_large_01', x, y, z, turn, tint, .8)
            else: k = ['large', 'small', 'double'][style] if (i + style) % 3 or style == 0 else 'double'; put(f'wall_window_centered_{k}_{row}', x, y, z, turn, tint); put(f'window_centered_{k}_{row}', x, y, z, turn, tint, lit)
            z += 3
            if f == 0: put('dado_standard_standard_01', x, y, z - .02, turn, tint); z += .5
            if f == floors - 2: put('cornice_standard_standard_01', x, y, z, turn, tint); z += .2
        put('crown_standard_standard_01', x, y, z, turn, tint); z += .75
    return z


def block(m, x0, x1, y0, y1):
    """Houses around a block, each with its own height, colour and windows."""
    top = {}
    for side, (a, b) in enumerate([((x0, y0), (x1, y0)), ((x1, y0), (x1, y1)), ((x1, y1), (x0, y1)), ((x0, y1), (x0, y0))]): # south, east, north, west: the street is outside
        L = math.hypot(b[0] - a[0], b[1] - a[1]); cuts = [0]
        while cuts[-1] < L - .1: c = cuts[-1] + 3 * R.integers(3, 6); cuts.append(L if c > L - 8 else c)
        for p, q in zip(cuts[:-1], cuts[1:]):
            e = lambda t: (a[0] + (b[0] - a[0]) * t / L, a[1] + (b[1] - a[1]) * t / L); f = int(R.integers(4, 7)); s, t = e(p), e(q); h = front(*s, *t, f, R.random(), int(R.integers(0, 3)), False); c = ((s[0] + t[0]) / 2, (s[1] + t[1]) / 2); ang = math.atan2(b[1] - a[1], b[0] - a[0]); D = 11.; nx, ny = -math.sin(ang), math.cos(ang)
            i0, i1 = .6 * (p == 0), .6 * (q == L); mid = (i0 - i1) / 2; bx, by = c[0] + math.cos(ang) * mid, c[1] + math.sin(ang) * mid # the corners stay clear of the windows round the corner
            m['brick'].boxes(bx + nx * (D / 2 + .6), by + ny * (D / 2 + .6), G, q - p - .04 - i0 - i1, D, h - G - .35, ang, np.array([.20, .09, .065]) * R.uniform(.5, 1.1), 1 / 2.)
            if f < 6 and R.random() < .8: # things on the roof
                rx, ry, rz = c[0] + nx * R.uniform(3, 7), c[1] + ny * R.uniform(3, 7), h - .35
                if R.random() < .5:
                    for u in (-1.1, 1.1):
                        for v in (-1.1, 1.1): m['iron'].boxes(rx + u, ry + v, rz, .16, .16, 3.2, 0, (.05, .05, .05))
                    m['iron'].boxes(rx, ry, rz + 3.1, 3, 3, .16, 0, (.05, .05, .05)); m['wood'].turned(rx, ry, rz + 3.25, [(1.55, 0), (1.5, 3.1)], (.13, .085, .055), 22); m['iron'].turned(rx, ry, rz + 6.35, [(1.75, 0), (.05, 1.3)], (.07, .06, .055), 22)
                else: m['brick'].boxes(rx, ry, rz, 2.6, 2.6, 2.7, ang, (.16, .09, .07), 1 / 2.); m['iron'].turned(rx + 2.4, ry, rz, [(.3, 0), (.3, 1.4), (.5, 1.5), (.5, 1.8), (.05, 1.95)], (.2, .2, .2), 10)
    m['flat'].boxes((x0 + x1) / 2, (y0 + y1) / 2, G, x1 - x0 - 22.6, y1 - y0 - 22.6, 6, 0, (.05, .05, .05))


def neon(text, x, y, z, turn, colour, size=1., down=False, power=14.):
    """Glowing letters on a dark box, standing out from a wall."""
    m = bpy.data.materials.new('neon ' + text); m.use_nodes = True; p = m.node_tree.nodes['Principled BSDF']; p.inputs['Base Color'].default_value = (0, 0, 0, 1); p.inputs['Emission Color'].default_value = (*colour, 1); p.inputs['Emission Strength'].default_value = power; box = bpy.data.materials.new('box'); box.use_nodes = True; box.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.02, .02, .025, 1)
    n = len(text); w, h = (size * 1.25, size * 1.12 * n + .3) if down else (size * .82 * n + .4, size * 1.35); bpy.ops.mesh.primitive_cube_add(size=1); o = bpy.context.object; o.scale = (w, .26, h); o.location = (x, y, z); o.rotation_euler = (0, 0, turn); o.data.materials.append(box)
    for side in (0, 1):
        for i, c in enumerate(text if down else [text]):
            t = bpy.data.curves.new('t', 'FONT'); t.body = c; t.size = size * 1.15; t.align_x = 'CENTER'; t.align_y = 'CENTER'; t.bevel_depth = .02 * size; t.fill_mode = 'NONE'; t.materials.append(m); q = bpy.data.objects.new('t', t); bpy.context.scene.collection.objects.link(q); a = turn + side * math.pi; q.location = (x + .16 * math.sin(a), y - .16 * math.cos(a), z + ((n - 1) / 2 - i) * size * 1.12 if down else z); q.rotation_euler = (math.pi / 2, 0, a)
    l = bpy.data.lights.new('neon', 'POINT'); l.color = colour; l.energy = 60 * size * power / 14; l.shadow_soft_size = .8; q = bpy.data.objects.new('neon', l); q.location = (x + 1.5 * math.sin(turn), y - 1.5 * math.cos(turn), z - .3); bpy.context.scene.collection.objects.link(q)


def glassy(m):
    """Windows: dark mirrors, or a lit room behind a blind."""
    t = m.node_tree; N, L = t.nodes, t.links; N.clear(); out = N.new('ShaderNodeOutputMaterial'); p = N.new('ShaderNodeBsdfPrincipled'); L.new(p.outputs[0], out.inputs[0]); p.inputs['Base Color'].default_value = (.012, .014, .018, 1); p.inputs['Roughness'].default_value = .05
    a = N.new('ShaderNodeAttribute'); a.attribute_type = 'INSTANCER'; a.attribute_name = 'lit'; c = N.new('ShaderNodeTexCoord'); s = N.new('ShaderNodeSeparateXYZ'); L.new(c.outputs['Object'], s.inputs[0]); r = N.new('ShaderNodeMapRange'); L.new(s.outputs[2], r.inputs[0]); r.inputs[1].default_value = .4; r.inputs[2].default_value = 2.6; r.inputs[3].default_value = .25; r.inputs[4].default_value = 1.5
    k = N.new('ShaderNodeMath'); k.operation = 'MULTIPLY'; L.new(a.outputs['Fac'], k.inputs[0]); L.new(r.outputs[0], k.inputs[1]); w = N.new('ShaderNodeTexNoise'); w.inputs['Scale'].default_value = 2.2; L.new(c.outputs['Object'], w.inputs['Vector']); q = N.new('ShaderNodeMath'); q.operation = 'MULTIPLY'; L.new(k.outputs[0], q.inputs[0]); L.new(w.outputs[0], q.inputs[1]); g = N.new('ShaderNodeMath'); g.operation = 'MULTIPLY'; g.inputs[1].default_value = 2.4; L.new(q.outputs[0], g.inputs[0]); L.new(g.outputs[0], p.inputs['Emission Strength'])
    ramp = N.new('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].color = (1, .42, .13, 1); ramp.color_ramp.elements[1].color = (1, .78, .50, 1); L.new(a.outputs['Fac'], ramp.inputs[0]); L.new(ramp.outputs[0], p.inputs['Emission Color'])


def tinted(m):
    """The plaster of each house gets a colour of its own."""
    t = m.node_tree; N, L = t.nodes, t.links; p = next(n for n in N if n.type == 'BSDF_PRINCIPLED'); l = p.inputs['Base Color'].links
    if not l: return
    a = N.new('ShaderNodeAttribute'); a.attribute_type = 'INSTANCER'; a.attribute_name = 'tint'; r = N.new('ShaderNodeValToRGB'); e = r.color_ramp.elements; e[0].color = (.62, .30, .22, 1); e[1].color = (.95, .92, .84, 1); r.color_ramp.interpolation = 'CONSTANT'
    for at, c in ((.18, (.88, .76, .58, 1)), (.36, (.42, .46, .52, 1)), (.54, (.55, .36, .27, 1)), (.72, (.50, .56, .52, 1))): e.new(at).color = c
    k = N.new('ShaderNodeMix'); k.data_type = 'RGBA'; k.blend_type = 'MULTIPLY'; k.inputs['Factor'].default_value = 1; L.new(a.outputs['Fac'], r.inputs[0]); h = N.new('ShaderNodeHueSaturation'); h.inputs['Saturation'].default_value = .22; h.inputs['Value'].default_value = 1.15; L.new(l[0].from_socket, h.inputs['Color']); L.new(h.outputs[0], k.inputs['A']); L.new(r.outputs[0], k.inputs['B']); L.new(k.outputs['Result'], p.inputs['Base Color'])


def shining(m): N = m.node_tree.nodes; N.clear(); e, o = N.new('ShaderNodeEmission'), N.new('ShaderNodeOutputMaterial'); e.inputs[0].default_value = (1, .62, .30, 1); e.inputs[1].default_value = 9; m.node_tree.links.new(e.outputs[0], o.inputs[0])


def surface(name, tex, size, wet=0., dark=1.):
    """A flat scanned surface laid out in metres; wet leaves puddles that mirror the lamps."""
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; N, L = t.nodes, t.links; p = N['Principled BSDF']; g = N.new('ShaderNodeNewGeometry'); mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1 / size,) * 3; L.new(g.outputs['Position'], mp.inputs[0])
    def im(k, data): i = N.new('ShaderNodeTexImage'); f = next(f'{PH}/t/{tex}_{k}.{e}' for e in ('jpg', 'png') if os.path.exists(f'{PH}/t/{tex}_{k}.{e}')); i.image = bpy.data.images.load(os.path.abspath(f)); i.image.colorspace_settings.name = 'Non-Color' if data else 'sRGB'; L.new(mp.outputs[0], i.inputs[0]); return i.outputs[0]
    n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = .16; n.inputs['Detail'].default_value = 6; L.new(g.outputs['Position'], n.inputs['Vector']); r = N.new('ShaderNodeMapRange'); r.inputs[1].default_value = .47; r.inputs[2].default_value = .58; r.inputs[3].default_value = 1; r.inputs[4].default_value = 1 - wet; L.new(n.outputs[0], r.inputs[0]) # 1 dry, less = wet
    c = N.new('ShaderNodeMix'); c.data_type = 'RGBA'; c.blend_type = 'MULTIPLY'; c.inputs['Factor'].default_value = 1; L.new(im('Diffuse', False), c.inputs['A']); d = N.new('ShaderNodeMapRange'); d.inputs[3].default_value = .45 * dark; d.inputs[4].default_value = .8 * dark; L.new(r.outputs[0], d.inputs[0]); L.new(d.outputs[0], c.inputs['B']); L.new(c.outputs['Result'], p.inputs['Base Color'])
    q = N.new('ShaderNodeMath'); q.operation = 'MULTIPLY'; L.new(im('Rough', True), q.inputs[0]); e = N.new('ShaderNodeMapRange'); e.inputs[3].default_value = .06; e.inputs[4].default_value = .62 if wet else 1; L.new(r.outputs[0], e.inputs[0]); L.new(e.outputs[0], q.inputs[1]); L.new(q.outputs[0], p.inputs['Roughness'])
    b = N.new('ShaderNodeNormalMap'); L.new(im('nor_gl', True), b.inputs['Color']); L.new(r.outputs[0], b.inputs['Strength']); L.new(b.outputs[0], p.inputs['Normal']); return m


def streets(m):
    far = 420; m['road'].quads([[(-far, -far, G), (far, -far, G), (far, far, G), (-far, far, G)]], np.zeros((4, 2)), (1, 1, 1))
    for cx in COLS:
        for cy in COLS: m['walk'].boxes((cx[0] + cx[1]) / 2, (cy[0] + cy[1]) / 2, G, cx[1] - cx[0] + 7.4, cy[1] - cy[0] + 7.4, .15, 0, (1, 1, 1)); m['kerb'].boxes((cx[0] + cx[1]) / 2, (cy[0] + cy[1]) / 2, G, cx[1] - cx[0] + 7.7, cy[1] - cy[0] + 7.7, .14, 0, (.34, .33, .31))
    paint, z = (.62, .60, .55), G + .006; L = lambda x0, y0, x1, y1: m['paint'].quads([[(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)]], np.zeros((4, 2)), paint)
    for k in (-22.5, 22.5):
        for a in np.arange(-190, 190, 6.):
            if min(abs(a + 1.5 - q) for q in (-22.5, 22.5, -82.5, 82.5, -142, 142)) > 10: L(k - .07, a, k + .07, a + 3); L(a, k - .07, a + 3, k + .07)
        for q in (-22.5, 22.5): # crossings
            for e in (-1, 1):
                for i in range(9): u = -4.6 + i * 1.1; L(k + u, q + e * 7.2 - 1.3, k + u + .55, q + e * 7.2 + 1.3); L(q + e * 7.2 - 1.3, k + u, q + e * 7.2 + 1.3, k + u + .55)


def light(x, y, z, colour, power, kind='SPOT', aim=(0, 0, -1), size=.18, angle=150): l = bpy.data.lights.new('lamp', kind); l.color = colour; l.energy = power; l.shadow_soft_size = size; o = bpy.data.objects.new('lamp', l); o.location = (x, y, z); bpy.context.scene.collection.objects.link(o); (setattr(l, 'spot_size', math.radians(angle)), setattr(l, 'spot_blend', .7), setattr(o, 'rotation_euler', Vector(aim).to_track_quat('-Z', 'Y').to_euler())) if kind == 'SPOT' else None; return o


def furniture():
    """Lamps along the far pavements, trees, benches, bins and a few cars asleep under their covers."""
    S = []
    for k in (-1, 1):
        for a in (-108, -92, -72, -54, -36, -9, 9, 36, 54, 72, 92, 108): S += [(k * 28.7, a, 0 if k > 0 else math.pi), (a, k * 28.7, math.pi / 2 if k > 0 else -math.pi / 2)]
        for a in (-60, -44, 44, 60, 100, -100): S += [(k * 16.3, a, math.pi if k > 0 else 0), (a, k * 16.3, -math.pi / 2 if k > 0 else math.pi / 2)]
    for i, (x, y, t) in enumerate(S):
        put('street_lamp_01', x, y, G + .15, t, size=1.35); warm = (1, .66, .38) if i % 5 else (.80, .90, 1)
        if i % 11 != 7: light(x, y, G + LAMP_H * 1.35 - .35, warm, 1150, 'POINT', size=.22)
    for x, y, t in [(26.2, -5, 1.57), (26.3, 5.4, -1.57), (-26.2, 1.5, 1.57), (-26.3, -44, 1.57), (4, 26.2, 0), (-8, 26.3, 3.14), (9.5, -26.2, 0), (-3, -26.3, 3.14), (44, 26.3, 0), (52, -26.2, 0), (-48, 26.2, 3.14), (26.2, 48, 1.57), (18.9, -39, 1.57), (-18.8, 41, -1.57)]: put('covered_car', x, y, G, t + R.normal(0, .03))
    for x, y in [(30, 1), (-29.6, 9.6), (3, 29.8), (-4, -29.8), (13, -29.7), (30, -13)]: [put('trashbag', x + R.normal(0, .5), y + R.normal(0, .5), G + .15, R.random() * 6.28, size=R.uniform(.9, 1.3)) for _ in range(4)]
    for x, y in [(27.9, 12), (-27.9, -11), (-12, 27.9), (12, -27.9), (17, 15.5)]: put('fire_hydrant', x, y, G + .15, 0)
    for x, y in [(29, -18.6 + 9), (-29, 4.5), (-3, 29), (4.5, -29), (0, 29), (29, 0), (-29, -4.5), (-54, 29), (54, 29), (29, 63), (-29, -63), (63, -29)]: put('tree', x, y, G + .1, R.random() * 6.28, size=R.uniform(1.05, 1.4))


def skyline(m):
    """Tall towers far away, more lights than walls."""
    n = 260; t = R.random(n) * 6.283; r = R.uniform(260, 1500, n) ; h = R.gamma(2.2, 22, n) * (.55 + .9 * np.clip(np.cos(t - .7), 0, 1)) + 26; w = R.uniform(18, 40, n); d = R.uniform(18, 40, n); off = np.stack([R.integers(0, 16, n), R.integers(0, 16, n)], -1).astype(float); c = np.array([.05, .055, .065]) * R.uniform(.6, 1.4, (n, 1)); m['tower'].boxes(r * np.sin(t), r * np.cos(t), G, w, d, h, R.integers(0, 2, n) * 0 + R.normal(0, .02, n), c, 1 / 3.6, off=off)
    k = h > 95; m['red'].boxes((r * np.sin(t))[k], (r * np.cos(t))[k], G + h[k], .7, .7, 1.2, 0, (1, .05, .02))


def grid():
    n = 24; A = np.zeros((16 * n, 16 * n, 3), np.float32) + .6; E = np.zeros_like(A); q = np.random.default_rng(4); v, u = np.mgrid[0:n, 0:n] / n
    for j in range(16):
        dark = q.random() < .25
        for i in range(16):
            g = (u > .16) & (u < .84) & (v > .22) & (v < .8); A[j * n:(j + 1) * n, i * n:(i + 1) * n][g] = .12
            if q.random() < (.05 if dark else .34): E[j * n:(j + 1) * n, i * n:(i + 1) * n][g] = np.array([[1, .66, .34], [1, .82, .58], [.7, .85, 1]][q.choice(3, p=[.55, .3, .15])]) * q.uniform(.2, 1.)
    return A, E


LAMP_H = 5.


def main(out, width=1536, samples=16, times=('night',)):
    global LAMP_H
    bpy.ops.wm.read_factory_settings(use_empty=True); os.makedirs(out, exist_ok=True); m = {k: Mesh() for k in ('road', 'walk', 'kerb', 'paint', 'brick', 'iron', 'wood', 'flat', 'tower', 'red')}
    for i, cx in enumerate(COLS):
        for j, cy in enumerate(COLS):
            if (i, j) != (3, 3) and abs(i - 3) + abs(j - 3) < 5: block(m, *cx, *cy)
    streets(m); skyline(m)
    lamp = scanned('street_lamp_01'); lamp = max(lamp.values(), key=lambda o: o.dimensions.z if o.type == 'MESH' else 0); LAMP_H = lamp.dimensions.z; print('lamp', lamp.name, [round(v, 2) for v in lamp.dimensions], [x.name for x in lamp.data.materials]); furniture()
    kinds = scanned(KIT); kinds['street_lamp_01'] = lamp; one = lambda n: max((o for o in scanned(n).values() if o.type == 'MESH'), key=lambda o: len(o.data.polygons))
    for n in ('covered_car', 'trashbag', 'fire_hydrant'): kinds[n] = one(n)
    kinds['tree'] = scanned('island_tree_01', 'island_tree_01_LOD1')['island_tree_01_LOD1']; seen = set()
    for k, P in PUT.items():
        P = np.array(P); o = kinds[k]
        for mat in o.data.materials:
            if mat and mat.name not in seen: seen.add(mat.name); (glassy if 'glass' in mat.name else tinted if 'plaster' in mat.name or 'trim' in mat.name else shining if 'lamp_01_' in mat.name else (lambda q: None))(mat)
        o_ = strew('put_' + k, [o], P[:, :3], P[:, 4], P[:, 3], 0, tint=P[:, 5], lit=P[:, 6]); o_.visible_shadow = k != 'street_lamp_01'
    print('pieces', sum(map(len, PUT.values())), sorted(seen))
    A, E = grid(); pa, pe = picture('grid', A), picture('gridlit', E); mats = dict(road=surface('road', 'asphalt_02', 4, .96, .8), walk=surface('walk', 'pavement_02', 2.2, .75, .7), kerb=material('kerb'), paint=material('paint', .55, noisy=.45, noisy_size=1.5), brick=material('brick', image=linear_picture('bricks', photo('large_red_bricks', 0)), gain=2, bump=.4), iron=material('iron', .5), wood=material('wood', .8, noisy=.4, noisy_size=3), flat=material('flat'), tower=material('tower', .35, image=pa, scale=1 / 16., glow=(pe, 1, 1)), red=material('red'))
    for k, v in m.items(): v.make(k, mats[k])
    mats['tower'].node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = 1.6; q = mats['red'].node_tree.nodes['Principled BSDF']; q.inputs['Emission Color'].default_value = (1, .04, .02, 1); q.inputs['Emission Strength'].default_value = 30
    neon('HOTEL', 30.2, 9, G + 11, math.pi / 2 + math.pi / 2, (1, .10, .07), 1.5, True); neon('BAR', -30.3, -6, G + 4.6, 0, (.15, .55, 1), 1.1, True); neon('OPEN 24H', -4.5, 31.1, G + 4.1, 0, (1, .28, .12), .75); neon('JAZZ', 7.5, -30.2, G + 7.4, math.pi / 2, (.75, .18, 1), 1.15, True); neon('LAUNDRY', 45, 31.1, G + 4.1, 0, (.2, .9, .75), .7); neon('PAWN', -31.1, 44, G + 4.2, -math.pi / 2, (1, .75, .15), .8); neon('CINEMA', 30.2, -46, G + 9, 0, (1, .25, .45), 1.4, True)
    sky = np.zeros((64, 128, 3)); el = np.linspace(90, -90, 64)[:, None, None]; sky[:] = np.where(el > 0, np.array([.012, .017, .034]) + np.array([.055, .035, .022]) * np.exp(-np.maximum(el, 0) / 16), 0); world(sky, 1.); sun((.5, .35, .8), (.50, .66, 1), .07, 1.)
    studio(width, -70, 30, samples); bpy.context.scene.cycles.sample_clamp_indirect = 2; bpy.context.scene.cycles.max_bounces = 4; shoot(f'{out}/street_night.exr'); print('done night', flush=True)


if __name__ == '__main__': a = sys.argv; main(a[1], int(a[2]) if len(a) > 2 else 1536, int(a[3]) if len(a) > 3 else 16)
