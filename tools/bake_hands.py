"""Makes the player's right hand for the palace from a MakeHuman person (CC0), with all its finger joints.  Usage: python bake_hands.py OUT_DIR
Needs Blender as a Python module with the MPFB add-on. The hand is written the way a VR controller holds it: the origin in the middle of the
fist, x out of the back of the hand, -y towards the fingertips, -z towards the thumb."""
import os, sys
import bpy, addon_utils
import numpy as np
from mathutils import Matrix, Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bake_models import corners, write
addon_utils.enable('bl_ext.user_default.mpfb', default_set=True)
from bl_ext.user_default.mpfb.services.humanservice import HumanService as H
from bl_ext.user_default.mpfb.services.targetservice import TargetService as T

BONES = ['hand_r'] + [f'{f}_0{i}_r' for f in ('thumb', 'index', 'middle', 'ring', 'pinky') for i in (1, 2, 3)]
body = dict(gender=.75, age=.5, muscle=.55, weight=.42, height=.55, proportions=.8, race={'asian': .34, 'caucasian': .33, 'african': .33})
bpy.ops.wm.read_factory_settings(use_empty=True); addon_utils.enable('bl_ext.user_default.mpfb', default_set=True)
macro = T.get_default_macro_info_dict(); macro.update(body); me = H.create_human(mask_helpers=True, detailed_helpers=False, extra_vertex_groups=True, feet_on_ground=True, scale=.1, macro_detail_dict=macro)
rig = H.add_builtin_rig(me, 'game_engine', import_weights=True); bpy.context.view_layer.update()
names = {g.index: g.name for g in me.vertex_groups}; P = lambda n: rig.matrix_world @ rig.data.bones[n + '_r'].head_local
for m in list(me.modifiers):
    if m.type == 'ARMATURE': me.modifiers.remove(m)
s = me.modifiers.new('s', 'SUBSURF'); s.levels = s.render_levels = 1; dec = me.modifiers.new('d', 'DECIMATE'); dec.ratio = .5
data = bpy.data.meshes.new_from_object(me.evaluated_get(bpy.context.evaluated_depsgraph_get()), preserve_all_data_layers=True, depsgraph=bpy.context.evaluated_depsgraph_get()); W = np.zeros((len(data.vertices), len(BONES)), np.float32); arm = np.zeros(len(data.vertices))
for v in data.vertices:
    for g in v.groups:
        n = names.get(g.group, '')
        if n in BONES: W[v.index, BONES.index(n)] += g.weight
        elif n == 'lowerarm_r': arm[v.index] += g.weight
local = np.array([v.co[:] for v in data.vertices]); off = []
for n in BONES[1:]:  # the skeleton is not moved along when the feet are put on the ground: the skin of each finger bone says by how much
    i = np.where(W[:, BONES.index(n)] > .75)[0]; q = rig.data.bones[n]; off.append((local[i].min(0) + local[i].max(0)) / 2 - np.array((q.head_local + q.tail_local) / 2)) if len(i) > 5 else None
print('skin minus bones', np.round(off, 3).tolist()); lift = Vector(np.median(off, 0).tolist())
P = lambda n: rig.data.bones[n + '_r'].head_local + lift
hand, mid, idx, pin = P('hand'), P('middle_01'), P('index_01'), P('pinky_01'); along = (mid - hand).normalized(); across = idx - pin; across = (across - along * across.dot(along)).normalized(); back = along.cross(across); back = back if back.dot(P('thumb_03') - P('index_01')) < 0 else -back
co = np.array([data.vertices[i].co @ me.matrix_world.transposed().to_3x3() + me.matrix_world.translation for i in range(len(data.vertices))]); up = (co - np.array(hand)) @ np.array(along)
near = np.linalg.norm(co - np.array(hand), axis=1) < .3; keep = near & (up > -.022) & ((W.sum(1) + arm) > .5); W[:, 0] += arm
centre = (idx + pin) / 2 * .5 + mid * .5 - along * .012 - back * .034   # where a handle lies in a closed fist
A = np.array([list(back), list(-along), list(-across)]); to = lambda p: (np.asarray(p, float) - np.array(centre)) @ A.T
import bmesh
b = bmesh.new(); b.from_mesh(data); b.verts.ensure_lookup_table(); bmesh.ops.delete(b, geom=[v for v in b.verts if not keep[v.index]], context='VERTS'); left = [i for i in range(len(keep)) if keep[i]]; b.to_mesh(data); b.free(); W = W[left]
data.transform(me.matrix_world); yz = Matrix(((1, 0, 0), (0, 0, 1), (0, -1, 0)))  # corners() turns z-up into y-up; undone here so that the axes above are the ones written
R = Matrix([list(r) for r in A.tolist()]); M = (yz.transposed() @ R).to_4x4() @ Matrix.Translation(-centre); data.transform(M)
if (yz.transposed() @ R).determinant() < 0: data.flip_normals(); print('mirrored!')
for pl in data.polygons: pl.use_smooth = True; pl.material_index = 0
r, src = corners(data, 0); w = W[src]; w /= np.maximum(w.sum(1, keepdims=True), 1e-6); top = np.argsort(-w, 1)[:, :4]; val = np.take_along_axis(w, top, 1); val /= val.sum(1, keepdims=True); r['skin'] = top; r['weight'] = np.round(val * 255)
skel = []
for n in BONES:
    p = rig.data.bones[n]; q = next((BONES.index(a.name) for a in p.parent_recursive if a.name in BONES), -1); skel.append({'name': n[:-2], 'parent': q, 'at': [round(float(x), 5) for x in to(p.head_local + lift)]})
tips = {n: [round(float(x), 4) for x in to(rig.data.bones[n + '_03_r'].tail_local + lift)] for n in ('thumb', 'index', 'middle', 'ring', 'pinky')}
r['uv'] = r['uv'] - r['uv'].min(0); r['uv'] = np.column_stack([r['uv'][:, 0], r['uv'][:, 1]]); size = np.linalg.norm(np.ptp(r['pos'], axis=0)) / np.linalg.norm(np.ptp(r['uv'], axis=0)); r['uv'] = r['uv'] * size * 6
write(f'{sys.argv[1]}/hand.bin', [r], {'bones': skel, 'tips': tips}); print('hand', len(r['pos']), 'verts', len(r['idx']) // 3, 'triangles', r['pos'].min(0), r['pos'].max(0)); print(skel); print(tips, 'uv', size)
