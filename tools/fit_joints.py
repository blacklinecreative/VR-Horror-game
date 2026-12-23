"""Puts every joint of a person where the skin blends from one bone to the next.  Usage: python fit_joints.py name.bin ...  (run after bake_people.py)"""
import json, struct, sys
import numpy as np

for f in sys.argv[1:]:
    b = open(f, 'rb').read(); k = struct.unpack('<I', b[:4])[0]; h = json.loads(b[4:4 + k]); p = h['parts'][0]; at = 4 + k; n = p['n']; B = h['bones']
    P = np.frombuffer(b, np.uint16, n * 4, at + p['pos']).reshape(-1, 4)[:, :3] / 65535 * np.array(h['size']) + np.array(h['lo'])
    S = np.frombuffer(b, np.uint8, n * 4, at + p['skin']).reshape(-1, 4); w = np.frombuffer(b, np.uint8, n * 4, at + p['weight']).reshape(-1, 4) / 255
    W = np.zeros((n, len(B))); [np.add.at(W, (np.arange(n), S[:, i]), w[:, i]) for i in range(4)]
    name = {x['name']: i for i, x in enumerate(B)}; J = {}
    for i, x in enumerate(B):
        if x['parent'] < 0: continue
        m = np.minimum(W[:, i], W[:, x['parent']]); m[m < .12] = 0
        if m.sum() > .5: # middle of the ring of skin around the joint, not its average, so uneven triangles do not pull it aside
            q = P[m > 0]; J[x['name']] = np.array([np.average(P[:, 0], weights=m ** 2 + 1e-12), np.average(P[:, 1], weights=m ** 2 + 1e-12), (np.percentile(q[:, 2], 8) + np.percentile(q[:, 2], 92)) / 2])
    hip = (J['thigh_l'] + J['thigh_r']) / 2; foot = (J['foot_l'][1] + J['foot_r'][1]) / 2; old = {x['name']: np.array(x['at']) for x in B}
    s = (hip[1] - foot) / (old['thigh_l'][1] - old['foot_l'][1]) if 'foot_l' in J else 1; move = lambda v: (v - old['thigh_l'] * [0, 1, 1]) * s + hip * [0, 1, 0] # the unfitted skeleton, scaled, for joints without a ring
    for x in B:
        a, g = x['name'], move(old[x['name']]); j = J.get(a)
        if a in ('pelvis', 'spine_01', 'spine_02', 'spine_03', 'clavicle_l', 'clavicle_r') or j is None: j = g
        if a == 'neck_01' or a == 'head': j = np.array([0, j[1], g[2]])
        x['at'] = [round(float(v), 4) for v in j]
    for a in ('thigh', 'calf', 'foot', 'upperarm', 'lowerarm', 'hand'): # the same on both sides
        l, r = B[name[a + '_l']], B[name[a + '_r']]; m = [(l['at'][0] - r['at'][0]) / 2, (l['at'][1] + r['at'][1]) / 2, (l['at'][2] + r['at'][2]) / 2]; l['at'] = [round(v, 4) for v in m]; r['at'] = [round(-m[0], 4), round(m[1], 4), round(m[2], 4)]
    head = json.dumps(h, separators=(',', ':')).encode(); head += b' ' * (-(4 + len(head)) % 4); open(f, 'wb').write(struct.pack('<I', len(head)) + head + b[at:]); print(f, {x['name']: x['at'] for x in B if x['name'][-2:] != '_r'})
