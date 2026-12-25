"""Pictures of the people watching the duel: 12 people in 8 poses, four of them sitting.
Usage: python bake_crowd.py OUT_DIR WORK_DIR   (Blender as a module with the MPFB add-on, see bake_people.py; FROM, TO: which people)
Writes crowd_c.webp (colours without any light, only the shade in the folds; clothes are grey so that the game can dye them)
and crowd_n.webp (red, green: which way the surface looks; blue: 0 skin and hair, half: first dye, full: second dye). People are MakeHuman's (CC0)."""
import math, os, sys
OUT, WORK = sys.argv[1:3]; sys.argv = sys.argv[:1] + ['/tmp']; import bpy, addon_utils
from mathutils import Matrix, Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bake_people import H, T, D, folder, race
import numpy as np
from PIL import Image

W, HH, TALL, N, K = 144, 216, 2.40, 12, 8; robe, dress, work = 'clothes/maciekg_wizard_robe', 'clothes/punkduck_medieval_dress', 'clothes/male_worksuit01'
cm, cf, om, am, af, yf = 'middleage_caucasian_male', 'middleage_caucasian_female', 'old_caucasian_male', 'young_african_male', 'young_asian_female', 'young_caucasian_female'; em = 'middleage_african_male'
# man, age, muscle, weight, height, race, skin, clothes, hair, on the head, over the shoulders
P = [(1, .50, .6, .60, .55, race(.1, .8, .1), cm, robe, 'hair/short02', None, 'mantle'), (0, .45, .4, .50, .50, race(.1, .8, .1), cf, dress, None, 'veil', None), (1, .92, .4, .50, .50, race(.1, .85, .05), om, robe, 'hair/long01', None, 'cloak'), (0, .40, .4, .40, .45, race(.8, .1, .1), af, dress, 'hair/ponytail01', None, 'mantle'),
     (1, .45, .8, .75, .62, race(0, .1, .9), am, robe, None, None, None), (0, .55, .5, .70, .50, race(.1, .3, .6), yf, dress, 'hair/bob01', None, 'mantle'), (1, .60, .5, .85, .52, race(0, .1, .9), em, robe, None, 'cap', 'mantle'), (1, .45, .6, .50, .58, race(.3, .6, .1), cm, work, 'hair/short03', None, 'cloak'),
     (1, .70, .5, .80, .50, race(.1, .8, .1), cm, robe, None, 'coif', None), (0, .75, .4, .65, .44, race(.1, .8, .1), cf, dress, None, 'veil', 'cloak'), (1, .40, .7, .50, .60, race(.4, .5, .1), cm, work, 'hair/short04', None, 'mantle'), (0, .42, .5, .45, .54, race(.1, .5, .4), yf, dress, 'hair/braid01', None, None)]


def turn(rig, bone, axis, deg):
    b = rig.pose.bones[bone]; M = rig.matrix_world @ b.matrix; h = M.translation.copy(); R = Matrix.Translation(h) @ Matrix.Rotation(math.radians(deg), 4, axis) @ Matrix.Translation(-h); b.matrix = rig.matrix_world.inverted() @ R @ M; bpy.context.view_layer.update()


def layer(me, rig, name, keep, out):
    """Cloth that lies on the body: the skin itself, where keep(x, y, z) says so, a little further out."""
    dg = bpy.context.evaluated_depsgraph_get(); shown = [(m, m.show_viewport) for m in me.modifiers]
    for m, _ in shown: m.show_viewport = False
    bpy.context.view_layer.update(); e = me.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); co = [me.matrix_world @ v.co for v in e.vertices]; no = [v.normal.copy() for v in e.vertices]; faces = [tuple(p.vertices) for p in e.polygons if all(v < 13380 for v in p.vertices)]
    for m, s in shown: m.show_viewport = s
    faces = [f for f in faces if all(keep(*co[v]) for v in f)]; used = sorted({v for f in faces for v in f}); at = {v: i for i, v in enumerate(used)}
    g = bpy.data.meshes.new(name); g.from_pydata([co[v] + no[v] * out(*co[v]) for v in used], [], [tuple(at[v] for v in f) for f in faces]); o = bpy.data.objects.new(name, g); bpy.context.scene.collection.objects.link(o)
    for p in g.polygons: p.use_smooth = True
    for b in rig.data.bones:
        G = me.vertex_groups.get(b.name)
        if not G: continue
        q = o.vertex_groups.new(name=b.name)
        for v in used:
            for x in me.data.vertices[v].groups:
                if x.group == G.index and x.weight > 0: q.add([at[v]], x.weight, 'REPLACE')
    s = o.modifiers.new('s', 'SMOOTH'); s.iterations = 6; s.factor = .5; t = o.modifiers.new('t', 'SOLIDIFY'); t.thickness = .012; t.offset = 1; a = o.modifiers.new('a', 'ARMATURE'); a.object = rig
    m = bpy.data.materials.new(name); m.use_nodes = True; m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.36, .36, .36, 1); m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 1; g.materials.append(m); return o


def one(i):
    g, age, mus, wei, tall, rc, skin, wear, hair, hat, over = P[i]; bpy.ops.wm.read_factory_settings(use_empty=True); addon_utils.enable('bl_ext.user_default.mpfb', default_set=True); macro = T.get_default_macro_info_dict(); macro.update(gender=float(g), age=age, muscle=mus, weight=wei, height=tall, proportions=.55, race=rc)
    me = H.create_human(mask_helpers=True, detailed_helpers=True, extra_vertex_groups=True, feet_on_ground=True, scale=.1, macro_detail_dict=macro); rig = H.add_builtin_rig(me, 'game_engine', import_weights=True); H.set_character_skin(f'{D}/skins/{skin}/{skin}.mhmat', me, skin_type='GAMEENGINE', material_instances=False)
    for w in [wear, hair, 'eyes/' + ('high-poly' if os.path.isdir(f'{D}/eyes/high-poly') else 'low-poly')]:
        if w: H.add_mhclo_asset(folder(w), me, asset_type={'h': 'Hair', 'e': 'Eyes'}.get(w[0], 'Clothes'), subdiv_levels=0, material_type='GAMEENGINE')
    bpy.context.view_layer.update(); J = lambda n: rig.matrix_world @ rig.data.bones[n].head_local; neck, head, arm, low = J('neck_01'), J('head'), J('upperarm_l'), J('lowerarm_l'); second = set()
    if hat: # front is -y
        face = lambda x, y, z: z > head.z + (.035 if hat != 'cap' else .10) or y > head.y + .012 or (hat != 'cap' and abs(x) > .066 and z < head.z + .06); low0 = {'cap': head.z + .085, 'coif': head.z - .035, 'veil': neck.z - .055}[hat]; brow = head.z + {'cap': .105, 'coif': .125, 'veil': .115}[hat]
        o = layer(me, rig, 'hat', lambda x, y, z: z > low0 and face(x, y, z) and (y > head.y - .035 or z > brow or (hat == 'veil' and z < head.z - .045)) and abs(x) < .22, lambda x, y, z: .010 + (.018 * max(0, min(1, (head.z + .02 - z) * 9)) if hat == 'veil' else 0)); second.add(o.name)
    if over: end = arm.lerp(low, .55 if over == 'cloak' else .30); o = layer(me, rig, 'over', lambda x, y, z: neck.z - (.62 if over == 'cloak' else .24) < z < neck.z + .015 and abs(x) < end.x and (over != 'cloak' or y > neck.y - .02 or z > neck.z - .16 or abs(x) > arm.x - .03), lambda x, y, z: .030 + .05 * max(0, neck.z - z)); second.add(o.name)
    S = bpy.context.scene; S.render.engine = 'CYCLES'; S.cycles.device = 'CPU'; S.cycles.use_denoising = False; S.render.resolution_x, S.render.resolution_y = W * 2, HH * 2; S.render.film_transparent = True; w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 1
    c = bpy.data.objects.new('c', bpy.data.cameras.new('c')); c.data.type = 'ORTHO'; c.data.ortho_scale = TALL; S.collection.objects.link(c); S.camera = c; up = math.radians(9); c.rotation_euler = (math.pi / 2 + up, 0, 0)
    X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1)); hip = J('pelvis').z; rnd = np.random.default_rng(i)
    meshes = [o for o in S.objects if o.type == 'MESH']; plain = {}
    # clothes become grey; and a second set of materials that shows where each spot looks and which dye it takes
    for o in meshes:
        for j, sl in enumerate(o.material_slots):
            m = sl.material; n = (m.name + o.name).lower(); cloth = o.name in second or any(k in n for k in ('robe', 'dress', 'worksuit')); nt = m.node_tree; p = next((q for q in nt.nodes if q.type == 'BSDF_PRINCIPLED'), None)
            if cloth and p and o.name not in second and p.inputs['Base Color'].links:
                s = p.inputs['Base Color'].links[0].from_socket; bw = nt.nodes.new('ShaderNodeRGBToBW'); mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs[2].default_value = .9; mr.inputs[3].default_value = .22; mr.inputs[4].default_value = .42; nt.links.new(s, bw.inputs[0]); nt.links.new(bw.outputs[0], mr.inputs[0]); nt.links.new(mr.outputs[0], p.inputs['Base Color'])
            if p:
                for k in ('Specular IOR Level', 'Metallic'): 
                    if k in p.inputs and not p.inputs[k].links: p.inputs[k].default_value = 0
            f = bpy.data.materials.new('n'); f.use_nodes = True; t = f.node_tree; t.nodes.clear(); a = t.nodes.new('ShaderNodeOutputMaterial'); e = t.nodes.new('ShaderNodeEmission'); geo = t.nodes.new('ShaderNodeNewGeometry'); v = t.nodes.new('ShaderNodeVectorTransform'); v.vector_type = 'NORMAL'; v.convert_from = 'WORLD'; v.convert_to = 'CAMERA'; q = t.nodes.new('ShaderNodeSeparateXYZ'); r = t.nodes.new('ShaderNodeCombineColor'); t.links.new(geo.outputs['Normal'], v.inputs[0]); t.links.new(v.outputs[0], q.inputs[0])
            for ax in (0, 1): h = t.nodes.new('ShaderNodeMath'); h.operation = 'MULTIPLY_ADD'; h.inputs[1].default_value = h.inputs[2].default_value = .5; t.links.new(q.outputs[ax], h.inputs[0]); t.links.new(h.outputs[0], r.inputs[ax])
            r.inputs[2].default_value = 0 if not cloth else 1 if o.name in second else .5; t.links.new(r.outputs[0], e.inputs[0]); back = e.outputs[0]
            al = p.inputs['Alpha'].links if p else None
            if al: # hair is cut out of its picture
                src = al[0].from_node; im = t.nodes.new('ShaderNodeTexImage'); im.image = getattr(src, 'image', None)
                if im.image: tr = t.nodes.new('ShaderNodeBsdfTransparent'); mx = t.nodes.new('ShaderNodeMixShader'); t.links.new(im.outputs['Alpha'], mx.inputs[0]); t.links.new(tr.outputs[0], mx.inputs[1]); t.links.new(e.outputs[0], mx.inputs[2]); back = mx.outputs[0]
            t.links.new(back, a.inputs[0]); plain[o.name, j] = (m, f)
    for k in range(K):
        for b in rig.pose.bones: b.matrix_basis = Matrix.Identity(4)
        bpy.context.view_layer.update(); sit = k < 4; j = lambda s: float(rnd.uniform(-s, s))
        if sit:
            lean = [2, 30, 12, 6][k]; turn(rig, 'spine_01', X, lean * .5); turn(rig, 'spine_03', X, lean * .5)
            for s, m in (('l', 1), ('r', -1)): turn(rig, 'thigh_' + s, X, -84); turn(rig, 'thigh_' + s, Z, m * (3 + j(5))); turn(rig, 'calf_' + s, X, 84 + j(12))
        else:
            for s, m in (('l', 1), ('r', -1)): turn(rig, 'thigh_' + s, Y, -m * (1 + j(3)))
            turn(rig, 'spine_02', Z, j(14)); turn(rig, 'spine_01', X, 6)
        if k == 3: turn(rig, 'spine_02', Z, 24 * (1 if i % 2 else -1)); turn(rig, 'head', Z, 34 * (1 if i % 2 else -1))
        for s, m in (('l', 1), ('r', -1)):
            A = lambda bone, ax, d: turn(rig, f'{bone}_{s}', ax, d); fist = m == (1 if i % 2 else -1)
            if k in (0, 3): A('upperarm', Y, m * 40); A('upperarm', X, -26 + j(6)); A('lowerarm', X, -34 + j(8)); A('lowerarm', Z, -m * (10 + j(10)))
            elif k == 1: A('upperarm', Y, m * 34); A('upperarm', X, -34); A('lowerarm', X, -48); A('lowerarm', Z, -m * 34)
            elif k in (2, 6): A('upperarm', Y, m * 34); A('upperarm', X, -30 - 14 * (k == 6)); A('lowerarm', X, -72); A('lowerarm', Z, -m * 40)
            elif k == 4: (A('upperarm', Y, -m * (100 + j(10))), A('lowerarm', Y, -m * (20 + j(12))), A('upperarm', X, -14)) if fist else (A('upperarm', Y, m * 38), A('lowerarm', X, -50 + j(20)))
            elif k == 5: A('upperarm', Y, -m * (98 + j(12))); A('lowerarm', Y, -m * (26 + j(16))); A('upperarm', X, -10 + j(8))
            else: A('upperarm', Y, m * 18); A('upperarm', X, -52); A('lowerarm', X, -78); A('lowerarm', Z, -m * 30) # hands at the mouth, shouting
        turn(rig, 'head', X, [8, -14, 4, 4, -4, -8, 2, -6][k] + j(4)); turn(rig, 'head', Z, j(9)); floor = hip - .50 if sit else 0
        aim = Vector((0, 0, floor + TALL / 2 - .02)); c.location = aim + Vector((0, -math.cos(up), -math.sin(up))) * 6
        for turned in (0, 1):
            for o in meshes:
                for q, sl in enumerate(o.material_slots): sl.material = plain[o.name, q][turned]
            S.view_settings.view_transform = 'Raw' if turned else 'Standard'; S.cycles.samples = 12 if turned else 40; S.render.filepath = f"{WORK}/{'n' if turned else 'c'}{i}_{k}.png"; bpy.ops.render.render(write_still=True)
    print('MADE', i, flush=True)


if __name__ == '__main__':
    os.makedirs(WORK, exist_ok=True)
    for i in range(int(os.environ.get('FROM', 0)), int(os.environ.get('TO', N))): one(i)
    if all(os.path.exists(f'{WORK}/n{i}_{k}.png') for i in range(N) for k in range(K)):
        for t in 'cn':
            S = Image.new('RGBA', (W * N, HH * K))
            for i in range(N):
                for k in range(K):
                    a = np.asarray(Image.open(f'{WORK}/{t}{i}_{k}.png').convert('RGBA')).astype(np.float32) / 255; a[..., :3] *= a[..., 3:]; a = a.reshape(HH, 2, W, 2, 4).mean((1, 3)); rgb = a[..., :3] / np.maximum(a[..., 3:], 1e-3); al = a[..., 3]
                    for _ in range(4): # colours go on a little past the edge, so that nothing dark leaks in
                        m = (al > .02).astype(np.float32); s = sum(np.roll(rgb * m[..., None], d, (0, 1)) for d in ((0, 1), (0, -1), (1, 0), (-1, 0))); q = sum(np.roll(m, d, (0, 1)) for d in ((0, 1), (0, -1), (1, 0), (-1, 0))); f = (m < .5) & (q > 0); rgb[f] = s[f] / q[f][..., None]; al = np.where(f, .021, al)
                    S.paste(Image.fromarray((np.dstack([rgb, a[..., 3:]]).clip(0, 1) * 255 + .5).astype(np.uint8), 'RGBA'), (i * W, k * HH))
            (S if t == 'c' else S.convert('RGB')).save(f'{OUT}/crowd_{t}.webp', quality=86 if t == 'c' else 80, method=6, exact=True); print('SHEET', S.size, os.path.getsize(f'{OUT}/crowd_{t}.webp'))
