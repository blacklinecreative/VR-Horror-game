"""Makes the people in the palace and the museum with MakeHuman (its people are CC0).  Usage: python bake_people.py OUT_DIR name ...
Needs Blender as a Python module with the MPFB add-on and its asset packs installed. Writes name.bin (with a skeleton) and one picture sheet."""
import io, contextlib, os, sys
import bpy
import addon_utils
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bake_models import corners, write
addon_utils.enable('bl_ext.user_default.mpfb', default_set=True)
from bl_ext.user_default.mpfb.services.humanservice import HumanService as H
from bl_ext.user_default.mpfb.services.targetservice import TargetService as T
from bl_ext.user_default.mpfb.services.locationservice import LocationService as L

D = L.get_user_data(); race = lambda a, b, c: {'asian': a, 'caucasian': b, 'african': c}
# name: body, skin, [(folder, part, picture size, triangles)], sheet layout is worked out below
PEOPLE = {
    'guard': (dict(gender=1., age=.62, muscle=.68, weight=.6, height=.62, proportions=.6, race=race(.1, .8, .1)), 'middleage_caucasian_male', ['clothes/toigo_male_suit_tie_and_jacket', 'clothes/shoes02', 'hair/short02']),
    'chief': (dict(gender=1., age=.6, muscle=.8, weight=.7, height=.7, proportions=.55, race=race(.0, .1, .9)), 'middleage_african_male', ['clothes/toigo_male_double-breasted_suit', 'clothes/shoes02']),
    'keeper': (dict(gender=1., age=.92, muscle=.4, weight=.45, height=.6, proportions=.6, race=race(.1, .85, .05)), 'old_caucasian_male', ['clothes/maciekg_wizard_robe', 'clothes/shoes02', 'hair/long01']),
    'queen': (dict(gender=0., age=.55, muscle=.45, weight=.45, height=.6, proportions=.8, race=race(.3, .5, .2)), 'middleage_caucasian_female', ['clothes/punkduck_medieval_dress', 'hair/braid01']),
}
BONES = 'pelvis spine_01 spine_02 spine_03 neck_01 head clavicle_l upperarm_l lowerarm_l hand_l clavicle_r upperarm_r lowerarm_r hand_r thigh_l calf_l foot_l thigh_r calf_r foot_r'.split()

# part: (colour, how much of the brightness pattern stays)
DYE = {'guard': {'shoes': ((22, 21, 21), .3)}, 'chief': {'shoes': ((24, 18, 15), .3)}, 'keeper': {'clothes': ((58, 34, 92), .35), 'shoes': ((30, 24, 20), .3), 'hair': ((222, 220, 214), .5), 'eyebrows': ((200, 198, 192), .4)}, 'queen': {'hair': ((120, 62, 30), .8)}}


def recolour(c, dye, keep):
    g = c[..., :3].astype(np.float32).mean(-1, keepdims=True); m = max(1., float(g[c[..., 3] > 60].mean())); c[..., :3] = np.clip(np.array(dye) * (1 + (g / m - 1) * keep), 0, 255); return c


def folder(p):
    d = os.path.join(D, p); return next(os.path.join(d, f) for f in sorted(os.listdir(d)) if f.endswith('.mhclo'))


def picture(mat, size):
    from bake_models import source
    p = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED') if any(n.type == 'BSDF_PRINCIPLED' for n in mat.node_tree.nodes) else None
    texs = [n.image for n in mat.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image]
    base = source(p.inputs['Base Color'])[0] if p else None; nor = source(p.inputs['Normal'])[0] if p else None
    base = base or next((i for i in texs if not any(k in i.filepath.lower() for k in ('norm', 'spec', 'bump'))), None); nor = nor or next((i for i in texs if 'norm' in i.filepath.lower()), None)
    op = lambda i, mode: Image.open(bpy.path.abspath(i.filepath)).convert(mode).resize((size, size), Image.LANCZOS) if i else None
    return op(base, 'RGBA') or Image.new('RGBA', (size, size), (120, 110, 100, 255)), op(nor, 'RGB') or Image.new('RGB', (size, size), (128, 128, 255))


def person(out, name):
    body, skin, wear = PEOPLE[name]; bpy.ops.wm.read_factory_settings(use_empty=True); addon_utils.enable('bl_ext.user_default.mpfb', default_set=True)
    macro = T.get_default_macro_info_dict(); macro.update({k: v for k, v in body.items() if k in macro}); me = H.create_human(mask_helpers=True, detailed_helpers=False, extra_vertex_groups=True, feet_on_ground=True, scale=0.1, macro_detail_dict=macro)
    rig = H.add_builtin_rig(me, 'game_engine', import_weights=True)
    H.set_character_skin(os.path.join(D, 'skins', skin, skin + '.mhmat'), me, skin_type='GAMEENGINE', material_instances=False)
    for w in wear: H.add_mhclo_asset(folder(w), me, asset_type='Hair' if w.startswith('hair') else 'Clothes', subdiv_levels=0, material_type='GAMEENGINE')
    eyes = [f for f in ('eyes/high-poly', 'eyes/low-poly') if os.path.isdir(os.path.join(D, f))]
    if eyes: H.add_mhclo_asset(folder(eyes[-1]), me, asset_type='Eyes', subdiv_levels=0, material_type='GAMEENGINE')
    brows = os.path.join(D, 'eyebrows')
    if os.path.isdir(brows): H.add_mhclo_asset(folder('eyebrows/' + ('eyebrow010' if 'eyebrow010' in os.listdir(brows) else sorted(os.listdir(brows))[0])), me, asset_type='Eyebrows', subdiv_levels=0, material_type='GAMEENGINE')
    bpy.context.view_layer.update(); bones = {b.name: b for b in rig.data.bones}; at = lambda n: rig.matrix_world @ bones[n].head_local
    parts = []; budget = {'body': 4200, 'clothes': 5200, 'shoes': 700, 'hair': 1800, 'eyes': 300, 'eyebrows': 120}
    for o in [o for o in bpy.context.scene.objects if o.type == 'MESH']:
        kind = 'body' if o == me else next((k for k in ('eyebrow', 'hair', 'eyes', 'shoes') if k in str(o.data.materials[0].name if o.data.materials else '').lower() or k in o.name.lower() or any(k == x.split('/')[0] and x.split('/')[1] in o.name for x in wear)), 'clothes'); kind = 'eyebrows' if kind == 'eyebrow' else kind
        if 'high-poly' in o.name or 'low-poly' in o.name: kind = 'eyes'
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        groups = [g.name for g in o.vertex_groups]
        for m in list(o.modifiers):
            if m.type == 'ARMATURE': o.modifiers.remove(m)
        dg = bpy.context.evaluated_depsgraph_get(); data = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg); q = bpy.data.objects.new(kind, data); bpy.context.scene.collection.objects.link(q); q.matrix_world = o.matrix_world
        for g in groups: q.vertex_groups.new(name=g) if g not in q.vertex_groups else None
        data.calc_loop_triangles(); n = len(data.loop_triangles); lim = budget[kind]
        if n > lim:
            bpy.ops.object.select_all(action='DESELECT'); q.select_set(True); bpy.context.view_layer.objects.active = q; m = q.modifiers.new('d', 'DECIMATE'); m.ratio = lim / n; m.use_collapse_triangulate = True; bpy.ops.object.modifier_apply(modifier='d')
        parts.append((kind, q, o.data.materials[0] if o.data.materials else None, n))
    # One 1024 sheet: clothes on the left half, skin top right, the rest below it
    cell = {'clothes': (0, 0, 640), 'body': (640, 0, 384), 'hair': (640, 384, 256), 'shoes': (896, 384, 128), 'eyes': (896, 512, 128), 'eyebrows': (640, 640, 128)}
    S = 1024; sheet = np.zeros((S, S, 4), np.uint8); bump = np.full((S, S, 3), 128, np.uint8); bump[..., 2] = 60; geo = []; order = list(dict.fromkeys(k for k, *_ in parts)); gloss = {'clothes': 22, 'body': 70, 'hair': 80, 'shoes': 150, 'eyes': 235, 'eyebrows': 30}
    for kind, q, mat, n in parts:
        x, y, s = cell[kind]
        if mat: c, m = picture(mat, s); c = np.asarray(c).copy(); c = recolour(c, *DYE[name][kind]) if kind in DYE.get(name, {}) else c; sheet[y:y + s, x:x + s] = c; bump[y:y + s, x:x + s, :2] = np.asarray(m)[..., :2]; bump[y:y + s, x:x + s, 2] = gloss[kind]
        if kind in ('clothes', 'body', 'shoes', 'eyes'): sheet[y:y + s, x:x + s, 3] = 255
        q.data.transform(q.matrix_world); names = {g.index: g.name for g in q.vertex_groups}
        W = np.zeros((len(q.data.vertices), len(BONES)), np.float32)
        near = lambda b: b if b in BONES else ('hand_' + b[-1] if any(k in b for k in ('thumb', 'index', 'middle', 'ring', 'pinky', 'hand')) and b[-2:] in ('_l', '_r') else 'foot_' + b[-1] if 'ball' in b else 'head' if b in ('eye', 'jaw') else None)
        for v in q.data.vertices:
            for g in v.groups:
                b = near(names.get(g.group, ''))
                if b: W[v.index, BONES.index(b)] += g.weight
        lost = W.sum(1) < 1e-4; W[lost, BONES.index('head' if kind in ('hair', 'eyes', 'eyebrows') else 'spine_03')] = 1; W /= W.sum(1, keepdims=True)
        for i in range(max(1, len(q.data.materials))):
            r = corners(q.data, i)
            if r is None: continue
            p, src = r; uv = np.clip(p['uv'], 0.002, .998); p['uv'] = np.column_stack([(x + uv[:, 0] * s) / S, 1 - (y + (1 - uv[:, 1]) * s) / S]); w = W[src]; top = np.argsort(-w, 1)[:, :4]; val = np.take_along_axis(w, top, 1); val /= val.sum(1, keepdims=True); p['skin'] = top; p['weight'] = np.round(val * 255); geo.append(p)
    base = 0; one = {k: [] for k in geo[0]}
    for p in geo:
        for k in one: one[k].append(p[k] + base if k == 'idx' else p[k])
        base += len(p['pos'])
    one = {k: np.concatenate(v) for k, v in one.items()}; yup = lambda v: [round(float(v.x), 4), round(float(v.z), 4), round(float(-v.y), 4)]
    skel = [{'name': b, 'parent': BONES.index(next((a.name for a in bones[b].parent_recursive if a.name in BONES), b)) if any(a.name in BONES for a in bones[b].parent_recursive) else -1, 'at': yup(at(b))} for b in BONES]
    one['pic'] = name + '_0'; one['cutout'] = True; write(f'{out}/{name}.bin', [one], {'bones': skel})
    Image.fromarray(sheet).save(f'{out}/{name}_0_c.webp', quality=86, method=6, exact=True); Image.fromarray(bump).save(f'{out}/{name}_0_n.webp', quality=86, method=6)
    print('MADE', name, 'verts', base, 'tris', len(one['idx']) // 3, [(k, n) for k, _, _, n in parts], 'tall', round(float(one['pos'][:, 1].max()), 2), flush=True)


for n in sys.argv[2:]:
    try: person(sys.argv[1], n)
    except Exception as e:
        import traceback; print('FAILED', n); traceback.print_exc()
