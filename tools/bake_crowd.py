"""Pictures of the people watching the duel: 8 people, each calm, shouting with one fist up, and with both arms up.
Usage: python bake_crowd.py OUT.webp WORK_DIR [first last]   (Blender as a module with the MPFB add-on, see bake_people.py)
Clothes are grey so that the game can dye them; people are MakeHuman's (CC0)."""
import math, os, sys
OUT, WORK = sys.argv[1:3]; sys.argv = sys.argv[:1] + ['/tmp']; import bpy, addon_utils
from mathutils import Matrix, Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bake_people import H, T, D, folder, race
import numpy as np
from PIL import Image

W, HH = 160, 224; robe, dress = 'clothes/maciekg_wizard_robe', 'clothes/punkduck_medieval_dress'
P = [(1, .5, .6, .6, race(.1, .8, .1), 'middleage_caucasian_male', robe, 'hair/short02'), (0, .45, .4, .5, race(.1, .8, .1), 'middleage_caucasian_female', dress, 'hair/braid01'), (1, .9, .4, .5, race(.1, .85, .05), 'old_caucasian_male', robe, 'hair/long01'), (0, .4, .4, .4, race(.8, .1, .1), 'young_asian_female', dress, 'hair/ponytail01'),
     (1, .45, .8, .8, race(0, .1, .9), 'young_african_male', robe, None), (0, .55, .5, .7, race(.1, .3, .6), 'young_caucasian_female', dress, 'hair/bob01'), (1, .6, .5, .8, race(0, .1, .9), 'middleage_african_male', robe, 'hair/short04'), (1, .45, .6, .5, race(.3, .6, .1), 'middleage_caucasian_male', robe, 'hair/short03')]


def turn(rig, bone, axis, deg):
    b = rig.pose.bones[bone]; M = rig.matrix_world @ b.matrix; h = M.translation.copy(); R = Matrix.Translation(h) @ Matrix.Rotation(math.radians(deg), 4, axis) @ Matrix.Translation(-h); b.matrix = rig.matrix_world.inverted() @ R @ M; bpy.context.view_layer.update()


def one(i):
    g, age, mus, wei, rc, skin, wear, hair = P[i]; bpy.ops.wm.read_factory_settings(use_empty=True); addon_utils.enable('bl_ext.user_default.mpfb', default_set=True); macro = T.get_default_macro_info_dict(); macro.update(gender=float(g), age=age, muscle=mus, weight=wei, height=.55, proportions=.6, race=rc)
    me = H.create_human(mask_helpers=True, detailed_helpers=True, extra_vertex_groups=True, feet_on_ground=True, scale=.1, macro_detail_dict=macro); rig = H.add_builtin_rig(me, 'game_engine', import_weights=True); H.set_character_skin(f'{D}/skins/{skin}/{skin}.mhmat', me, skin_type='GAMEENGINE', material_instances=False)
    for w in [wear, hair, 'eyes/' + ('high-poly' if os.path.isdir(f'{D}/eyes/high-poly') else 'low-poly')]:
        if w: H.add_mhclo_asset(folder(w), me, asset_type={'h': 'Hair', 'e': 'Eyes'}.get(w[0], 'Clothes'), subdiv_levels=0, material_type='GAMEENGINE')
    for m in bpy.data.materials:
        if not m.node_tree or not any(k in m.name.lower() for k in ('robe', 'dress')): continue
        p = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None); L = p.inputs['Base Color'].links
        if L: s = L[0].from_socket; bw = m.node_tree.nodes.new('ShaderNodeRGBToBW'); mr = m.node_tree.nodes.new('ShaderNodeMapRange'); mr.inputs[2].default_value = 1; mr.inputs[3].default_value = .35; mr.inputs[4].default_value = .75; m.node_tree.links.new(s, bw.inputs[0]); m.node_tree.links.new(bw.outputs[0], mr.inputs[0]); m.node_tree.links.new(mr.outputs[0], p.inputs['Base Color'])
    S = bpy.context.scene; S.render.engine = 'CYCLES'; S.cycles.samples = 24; S.cycles.use_denoising = False; S.render.resolution_x, S.render.resolution_y = W * 2, HH * 2; S.render.film_transparent = True; S.view_settings.view_transform = 'Standard'; w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .55
    l = bpy.data.objects.new('k', bpy.data.lights.new('k', 'SUN')); l.data.energy = 1.5; l.data.angle = .5; l.rotation_euler = (.75, .15, 0); S.collection.objects.link(l); top = max((me.matrix_world @ v.co).z for v in me.data.vertices); c = bpy.data.objects.new('c', bpy.data.cameras.new('c')); c.data.type = 'ORTHO'; c.data.ortho_scale = 1.68; c.location = (0, -6, top - .62 + .84 - .02 - .0); c.location.z = top + .50 - .84; c.rotation_euler = (math.pi / 2, 0, 0); S.collection.objects.link(c); S.camera = c
    X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1)); mid = [(0, 42, 12), (0, 42, 12)]
    for k in range(3):
        for b in rig.pose.bones: b.matrix_basis = Matrix.Identity(4)
        bpy.context.view_layer.update()
        for s, m in (('l', 1), ('r', -1)):
            up = k == 2 or (k == 1 and m == (1 if i % 2 else -1))
            if up: turn(rig, 'upperarm_' + s, Y, -m * (102 + 8 * (i % 3))); turn(rig, 'lowerarm_' + s, Y, -m * (18 + 8 * (i % 4))); turn(rig, 'upperarm_' + s, X, 12)
            else: turn(rig, 'upperarm_' + s, Y, m * 36); turn(rig, 'lowerarm_' + s, X, -95 if i % 3 else -40); turn(rig, 'lowerarm_' + s, Z, -m * 28)
        turn(rig, 'head', X, -8 if k == 2 else 6); S.render.filepath = f'{WORK}/c{i}_{k}.png'; bpy.ops.render.render(write_still=True)
    print('MADE', i, round(top, 2), flush=True)


a, b = int(os.environ.get('FROM', 0)), int(os.environ.get('TO', 8))
for i in range(a, b): one(i)
if all(os.path.exists(f'{WORK}/c{i}_{k}.png') for i in range(8) for k in range(3)):
    S = Image.new('RGBA', (W * 8, HH * 3))
    for i in range(8):
        for k in range(3): S.paste(Image.open(f'{WORK}/c{i}_{k}.png').resize((W, HH), Image.LANCZOS), (i * W, k * HH))
    S.save(OUT, quality=88, method=6, exact=True); print('SHEET', S.size, os.path.getsize(OUT))
