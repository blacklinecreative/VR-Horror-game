"""The face under the helmet: gives the head of the duel's fighter its own large picture, a harder shape, and three expressions.
Usage: python bake_face.py knight.bin SOURCES OUT_DIR
SOURCES holds MakeHuman's own files (all CC0): base.obj, targets/, skins/, hair/, eyebrows/, eyes/. Writes face.bin, face_c.webp and face_n.webp."""
import gzip, json, math, os, struct, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, gaussian_filter
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
SIZE = 2048; rng = np.random.default_rng(11); unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))
# Where each part lies on the picture, in pixels (x, y, w, h), and which part of the source picture goes there (u0, v0, u1, v1)
HEAD, NECK, MOUTH, SOCKET = (8, 16, 1078, 2016), (1110, 6, 906, 424), (1110, 1890, 230, 150), (1360, 1890, 120, 150)
HAIR, EYES, BROWS = (1104, 440, 936, 1040), (1110, 1500, 376, 376), (1500, 1500, 540, 280)
SRC = {0: (.636, .144, .999, .823), 1: (.752, .008, .930, .140), 2: (.228, .836, .533, .979), 3: (.008, .543, .081, .637), 4: (.082, .543, .155, .637)}
SHAPE = {'head/head-rectangular': .45, 'head/head-fat-decr': .25, 'head/head-age-incr': .55, 'chin/chin-width-incr': .35, 'chin/chin-prominent-incr': .25, 'chin/chin-bones-incr': .5, 'cheek/l-cheek-bones-incr': .45, 'cheek/r-cheek-bones-incr': .45, 'cheek/l-cheek-volume-decr': .35, 'cheek/r-cheek-volume-decr': .35, 'nose/nose-hump-incr': .35, 'nose/nose-width2-incr': .2, 'nose/nose-scale-depth-decr': .15,
         'eyebrows/eyebrows-trans-down': .45, 'eyebrows/eyebrows-trans-forward': .35, 'eyebrows/eyebrows-angle-down': .25, 'mouth/mouth-upperlip-volume-decr': .45, 'mouth/mouth-lowerlip-volume-decr': .35, 'mouth/mouth-scale-horiz-incr': .15, 'mouth/mouth-angles-down': .15, 'mouth/mouth-laugh-lines-in': .4, 'eyes/l-eye-bag-incr': .35, 'eyes/r-eye-bag-incr': .35, 'asym/asym-mouth-1-l': .10, 'asym/asym-brown-1-l': .12}
U = 'expression/units/caucasian/'
MOODS = [{U + 'eye-left-closure': 1., U + 'eye-right-closure': 1.},
         {U + 'eyebrows-left-down': 1., U + 'eyebrows-right-down': 1., U + 'eye-left-slit': .30, U + 'eye-right-slit': .30, U + 'nose-compression': .35, U + 'nose-left-elevation': .35, U + 'nose-right-elevation': .35, U + 'mouth-compression': .55},
         {U + 'mouth-open': .62, U + 'mouth-retraction': .75, U + 'mouth-upward-retraction': .25, U + 'eyebrows-left-down': .55, U + 'eyebrows-right-down': .55, U + 'eyebrows-left-inner-up': .5, U + 'eyebrows-right-inner-up': .5, U + 'eye-left-slit': .5, U + 'eye-right-slit': .5, U + 'neck-platysma': .7}]


def main(knight, src, out):
    raw = open(knight, 'rb').read(); n = struct.unpack('<I', raw[:4])[0]; H = json.loads(raw[4:4 + n]); get = lambda k, T: np.frombuffer(raw, T, H[k][1], 4 + n + H[k][0]); N = H['n']
    pos = np.array(H['lo']) + get('pos', np.uint16).reshape(N, 3) / 65535 * np.array(H['size']); uv = get('uv', np.uint16).reshape(N, 2) / 65535.; idx = get('idx', np.uint16).astype(int); nor = get('nor', np.int8).reshape(N, 3) / 127.
    part = {}
    for q in H['pieces']:
        if q['name'] in ('head', 'eyes', 'hair', 'brows'): t = idx[q['start']:q['start'] + q['count']]; part[q['name']] = (t.min(), t.max() + 1, t.reshape(-1, 3) - t.min())
    v, vt, faces = [], [], []; g = None
    for l in open(f'{src}/base.obj'):
        s = l.split()
        if not s: continue
        if s[0] == 'v': v.append([float(x) for x in s[1:4]])
        elif s[0] == 'vt': vt.append([float(x) for x in s[1:3]])
        elif s[0] == 'g': g = s[1]
        elif s[0] == 'f' and g == 'body': faces += [tuple(int(k) - 1 for k in x.split('/')[:2]) for x in s[1:]]
    v, vt = np.array(v), np.array(vt); pairs = np.unique(np.array(faces), axis=0); a, b, T = part['head']; P, Q = pos[a:b].copy(), uv[a:b]
    # Which corner of the original is which corner of ours: first by shape, then by the place on the picture
    B = v[np.unique(pairs[:, 0])]; face = P[:, 1] > 1.86; hb = B[B[:, 1] > 6]; M = np.zeros((4, 3)); M[:3] = np.eye(3) * .105; M[3] = [0, P[:, 1].max() - .105 * hb[:, 1].max(), P[:, 2].max() - .105 * hb[:, 2].max()]
    for it in range(120):
        d, i = cKDTree(np.c_[B, np.ones(len(B))] @ M).query(P[face]); w = d <= np.quantile(d, .85); X = np.c_[B[i[w]], np.ones(w.sum())]
        if it < 60:
            for k in range(3): M[[k, 3], k] = np.linalg.lstsq(X[:, [k, 3]], P[face][w][:, k], rcond=None)[0]
        else: M = np.linalg.lstsq(X, P[face][w], rcond=None)[0]
    S, TX = v[pairs[:, 0]], vt[pairs[:, 1]]; d, i = cKDTree(np.c_[S, np.ones(len(S))] @ M).query(P[face]); A = np.c_[Q[:, 0], -Q[:, 1]]; K = np.zeros((2, 2)); w = d < .004
    for it in range(60):
        for k in (0, 1): K[k] = np.linalg.lstsq(np.c_[A[face][w, k], np.ones(w.sum())], TX[i[w], k], rcond=None)[0]
        pr = A * K[:, 0] + K[:, 1]; r = np.linalg.norm(pr[face] - TX[i], axis=1); w = (d < .006) & (r <= np.quantile(r[d < .006], .8))
    far, j = cKDTree(TX).query(pr); assert far.max() < .002, far.max(); VT, own = TX[j], pairs[j, 0]; print('matched', len(own), 'corners, off by', far.max().round(4), 'of the picture')
    # ---- shape and expressions ----
    def move(mix):
        D = np.zeros_like(v)
        for f, k in mix.items():
            for l in gzip.open(f'{src}/targets/{f}.target.gz', 'rt'):
                s = l.split()
                if len(s) == 4 and s[0][0] != '#': D[int(s[0])] += k * np.array([float(x) for x in s[1:]])
        return D[own] * np.diag(M[:3])
    neck = smooth(1.80, 1.87, P[:, 1])[:, None]; moods = [move(m) * neck for m in MOODS]; P += move(SHAPE) * neck
    def normals(P, T, same): N_ = np.zeros((same.max() + 1, 3)); f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); [np.add.at(N_, same[T[:, k]], f) for k in range(3)]; return unit(N_[same])
    _, same = np.unique(own, return_inverse=True); Nn = normals(P, T, same); old = normals(pos[a:b], T, same); flip = np.sign((old * nor[a:b]).sum(1).mean()); Nn = unit(unit(nor[a:b]) + (Nn - old) * flip) if False else Nn * flip
    # ---- where everything lies on the new picture ----
    isl = connected_components(coo_matrix((np.ones(len(T) * 2), (np.r_[T[:, 0], T[:, 1]], np.r_[T[:, 1], T[:, 2]])), (len(P),) * 2), False)[1]; UV = np.zeros((len(P), 2)); boxes = {}
    for k in range(isl.max() + 1): m = isl == k; c = VT[m].mean(0); s = min(SRC, key=lambda z: abs((SRC[z][0] + SRC[z][2]) / 2 - c[0]) + abs((SRC[z][1] + SRC[z][3]) / 2 - c[1])); box = {0: HEAD, 1: MOUTH, 2: NECK}.get(s, SOCKET); q = SRC[s]; UV[m] = np.c_[box[0] + (VT[m][:, 0] - q[0]) / (q[2] - q[0]) * box[2], box[1] + (q[3] - VT[m][:, 1]) / (q[3] - q[1]) * box[3]]; boxes[s] = box
    cut = lambda im, q, box: im.crop((q[0] * im.width, (1 - q[3]) * im.height, q[2] * im.width, (1 - q[1]) * im.height)).resize(box[2:], Image.LANCZOS)
    skin = lambda n_: Image.open(next(os.path.join(f'{src}/skins/{n_}', x) for x in os.listdir(f'{src}/skins/{n_}') if x.endswith('.png'))).convert('RGB')
    old_, mid = skin('old_caucasian_male'), skin('middleage_caucasian_male'); C = np.zeros((SIZE, SIZE, 4), np.float32); C[..., :3] = .45; C[..., 3] = 1; high = np.zeros((SIZE, SIZE), np.float32); gloss = np.full((SIZE, SIZE), .40, np.float32); f = lambda im: np.asarray(im).astype(np.float32) / 255
    for s, box in boxes.items(): x, y, w, h = box; o, m = f(cut(old_, SRC[s], box)), f(cut(mid, SRC[s], box)); C[y:y + h, x:x + w, :3] = (m * .42 + o * .58) if s != 1 else m * [.42, .22, .22]
    # Maps of place and direction, so that beard, dirt and scars can be put where they belong
    where = np.full((SIZE, SIZE, 3), np.nan, np.float32); t2 = UV[T]
    for q, p3 in zip(t2, P[T]):
        x0, y0 = np.floor(q.min(0)).astype(int); x1, y1 = np.ceil(q.max(0)).astype(int); X, Y = np.meshgrid(np.arange(x0, x1 + 1) + .5, np.arange(y0, y1 + 1) + .5); de = (q[1, 1] - q[2, 1]) * (q[0, 0] - q[2, 0]) + (q[2, 0] - q[1, 0]) * (q[0, 1] - q[2, 1])
        if abs(de) < 1e-9: continue
        l0 = ((q[1, 1] - q[2, 1]) * (X - q[2, 0]) + (q[2, 0] - q[1, 0]) * (Y - q[2, 1])) / de; l1 = ((q[2, 1] - q[0, 1]) * (X - q[2, 0]) + (q[0, 0] - q[2, 0]) * (Y - q[2, 1])) / de; ok = (l0 >= -.01) & (l1 >= -.01) & (l0 + l1 <= 1.01); yy, xx = np.nonzero(ok); W = np.stack([l0[ok], l1[ok], 1 - l0[ok] - l1[ok]], 1) @ p3; yy += y0; xx += x0; k = (yy >= 0) & (yy < SIZE) & (xx >= 0) & (xx < SIZE); where[yy[k], xx[k]] = W[k]
    known = ~np.isnan(where[..., 0]); near = distance_transform_edt(~known, return_distances=False, return_indices=True); full = where[near[0], near[1]]; px, py, pz = full[..., 0], full[..., 1], full[..., 2]; x, y, w, h = HEAD; inside = np.zeros((SIZE, SIZE), bool); inside[max(0, y - 16):y + h, 0:x + w + 8] = True; onneck = np.zeros_like(inside); onneck[0:434, 1104:] = True
    for q in (inside, onneck): bleed = q & ~known; C[bleed] = C[near[0][bleed], near[1][bleed]]
    eye = pos[part['eyes'][0]:part['eyes'][1]]; ey, ez = eye[:, 1].mean(), eye[:, 2].max(); ex = np.abs(eye[:, 0]).mean(); lips = P[(np.abs(P[:, 0]) < .004) & (P[:, 1] < ey - .045) & (P[:, 1] > ey - .09)]; my = ey - .0655; chin = P[(np.abs(P[:, 0]) < .01) & (P[:, 2] > ez - .035)][:, 1].min(); print('eyes', ey.round(3), ex.round(3), 'mouth', my.round(3), 'chin', chin.round(3), 'front', P[:, 2].max().round(3))
    skinny = (inside | onneck)
    # A man who has lived outside: darker and redder where sun and wind reach, uneven all over
    L = C[..., :3].mean(-1); red = np.exp(-(((np.abs(px) - .034) / .020) ** 2 + ((py - ey + .034) / .018) ** 2)) + 1.1 * np.exp(-((px / .013) ** 2 + ((py - ey + .036) / .014) ** 2)) * (pz > ez); cloud = gaussian_filter(rng.standard_normal((SIZE, SIZE)), 26); cloud /= cloud.std(); fine = gaussian_filter(rng.standard_normal((SIZE, SIZE)), 7); fine /= fine.std()
    tan = np.array([.735, .705, .685]) * (1 + .035 * cloud[..., None] * [1, .8, .7] + .025 * fine[..., None] * [.6, 1, 1]); T_ = C[..., :3] * tan; T_ *= 1 - (red * .11)[..., None] * [.15, 1, 1]; T_ = T_ + (T_ - gaussian_filter(T_, (9, 9, 0))) * .55; C[..., :3] = np.where(skinny[..., None], T_, C[..., :3])
    # The neck comes from another part of the photograph: bring it to the colour of the head where the two meet
    seam = {}
    for k_, (q, o_) in enumerate(zip(UV, own)): seam.setdefault(o_, {})[2 if q[0] > 1104 else 0] = q
    seam = [z for z in seam.values() if len(z) == 2 and z[2][1] < 434]; blur = gaussian_filter(C[..., :3], (7, 7, 0)); at_ = lambda q: blur[np.clip(q[:, 1].astype(int), 0, SIZE - 1), np.clip(q[:, 0].astype(int), 0, SIZE - 1)]; e0, e2 = np.array([z[0] for z in seam]), np.array([z[2] for z in seam]); print('seam', len(seam)); C[..., :3] = np.where(onneck[..., None], C[..., :3] * np.median(at_(e0) / np.maximum(at_(e2), .02), 0), C[..., :3])
    grey = np.exp(-(((np.abs(px) - ex) / .017) ** 2 + ((py - ey + .012) / .010) ** 2)) * (pz > .1); C[..., :3] *= 1 - (.16 * grey * skinny)[..., None] * [.7, 1, .85]
    # ---- beard: every hair is drawn, growing the way beards grow ----
    jaw = smooth(ey - .040, ey - .058, py + np.abs(px) * .10) * smooth(ey - .150, ey - .128, py) * smooth(-.005, .035, pz); lip = np.exp(-((px / .031) ** 6 + ((py - my - .0165) / .0085) ** 4)) * (pz > .1); mouth = np.exp(-((px / .027) ** 4 + ((py - my) / .0095) ** 4)) * (pz > .1); chops = smooth(.052, .064, np.abs(px)) * smooth(ey - .052, ey - .030, py) * smooth(ey + .012, ey - .012, py) * smooth(-.005, .010, pz) * smooth(.075, .045, pz); beard = np.clip(np.maximum(np.maximum(jaw, lip), chops * .8) * (1 - np.clip(mouth * 1.5, 0, 1)) * (.82 + .18 * np.clip(cloud, -1, 1)), 0, 1) * inside * known; beard *= 1 - .6 * np.exp(-(((np.abs(px) - .040) / .014) ** 2 + ((py - my - .012) / .012) ** 2))
    C[..., :3] = C[..., :3] * (1 - .30 * gaussian_filter(beard, 3)[..., None] * [.95, .9, .8]); dx, dy = np.gradient(gaussian_filter(py, 5))[::-1]; ln = np.hypot(dx, dy) + 1e-9; dx, dy = -dx / ln, -dy / ln; yy, xx = np.nonzero(beard > .05); pick = rng.choice(len(yy), 30000, replace=True); K2 = 2; hairs = Image.new('L', (SIZE * K2 // 2 + 200, SIZE * K2)); dr = ImageDraw.Draw(hairs)
    for k in pick:
        X, Y = xx[k], yy[k]
        if rng.random() > beard[Y, X]: continue
        an = rng.normal(0, .45) + .35 * np.sign(px[Y, X]) * 0; c, s = math.cos(an), math.sin(an); ux, uy = dx[Y, X] * c - dy[Y, X] * s, dx[Y, X] * s + dy[Y, X] * c; l = rng.uniform(5, 13) * (.7 + .5 * beard[Y, X]); X, Y = X + rng.random(), Y + rng.random(); dr.line([(X * K2, Y * K2), ((X + ux * l * .6) * K2, (Y + uy * l * .6) * K2), ((X + ux * l + rng.normal(0, 1)) * K2, (Y + uy * l + rng.normal(0, 1)) * K2)], fill=int(rng.uniform(110, 235)), width=2)
    hairs = f(hairs.resize((hairs.width // K2, SIZE), Image.LANCZOS)); q = np.zeros((SIZE, SIZE), np.float32); q[:, :hairs.shape[1]] = hairs; hairs = q; tint = np.array([.085, .060, .045]); C[..., :3] = C[..., :3] * (1 - hairs[..., None] * .86) + tint * hairs[..., None] * .86
    # ---- a scar over the brow and down the cheek, and a nick in the lip ----
    for (p0, p1, r, k) in [((-.0445, ey + .036), (-.036, ey - .044), .00115, 1.), ((.012, my + .016), (.0085, my + .002), .0008, .8), ((.050, ey - .058), (.064, ey - .040), .0009, .6)]:
        a0, a1 = np.array(p0), np.array(p1); s = np.clip(((px - a0[0]) * (a1 - a0)[0] + (py - a0[1]) * (a1 - a0)[1]) / ((a1 - a0) ** 2).sum(), 0, 1); d = np.hypot(px - a0[0] - s * (a1 - a0)[0] + .0012 * np.sin(s * 9), py - a0[1] - s * (a1 - a0)[1]); w_ = r * (.55 + .8 * np.sin(np.clip(s, .02, .98) * math.pi)) * (1 + .25 * fine); front = (pz > .06) & inside; line = np.exp(-(d / w_) ** 2) * front * k; rim = np.exp(-((d - 2.1 * w_) / w_) ** 2) * front * k; C[..., :3] = C[..., :3] * (1 - .75 * line[..., None]) + np.array([.80, .60, .54]) * .75 * line[..., None]; C[..., :3] *= 1 - .22 * rim[..., None] * [.4, 1, 1]; high -= (.00045 * line - .00016 * rim).astype(np.float32); gloss += .12 * line.astype(np.float32); hairs *= 1 - line
    # ---- relief: wrinkles and pores out of the photograph, pores of its own, hair standing out ----
    L = C[..., :3].mean(-1) + hairs * .25; mm = .60 / 1000 * .5; pores = gaussian_filter(rng.standard_normal((SIZE, SIZE)), 1.3); pores /= pores.std(); pores = -np.clip(pores - .6, 0, 2); oily = np.exp(-((px / .022) ** 2)) * (pz > .13) + red * .6; photo = (1 - .35 * smooth(ey + .028, ey + .045, py)) * (1 - .72 * smooth(.035, .07, py - ey + .6 * np.maximum(0, .11 - pz))); relief = (gaussian_filter(L, .8) - gaussian_filter(L, 6)) * .0036 * photo + (gaussian_filter(L, 4) - gaussian_filter(L, 22)) * .0018 * photo + pores * .000050 * (1 + 1.2 * np.clip(oily, 0, 1)) + hairs * .00028
    high += np.where(skinny, relief, 0).astype(np.float32); gloss = np.where(skinny, gloss + .05 * np.clip(oily, 0, 1) + .22 * np.clip(mouth, 0, 1) - .14 * hairs + .03 * pores - .05 * beard, gloss)
    scalp = smooth(.06, .10, py - ey - .03 + .5 * np.maximum(0, .10 - pz)) * inside; gloss -= .08 * scalp.astype(np.float32)
    # ---- hair, brows and eyes in full size ----
    def sheet(file, q, box, tone=None, alpha=None):
        x, y, w, h = box; im = cut(Image.open(file).convert('RGBA'), q, box); z = f(im).copy(); al = z[..., 3]
        if alpha is not None:
            solid = al > .35; nn = distance_transform_edt(~solid, return_distances=False, return_indices=True); z[..., :3] = z[..., :3][nn[0], nn[1]]; al = np.clip(al * alpha, 0, 1)
        if tone is not None: g = z[..., :3].mean(-1, keepdims=True); m_ = g[al > .3].mean(); z[..., :3] = np.array(tone) * np.clip(g / m_, 0, 3.2) ** 1.15
        C[y:y + h, x:x + w, :3] = z[..., :3]; C[y:y + h, x:x + w, 3] = al; g = z[..., :3].mean(-1); return (gaussian_filter(g, .7) - gaussian_filter(g, 4)), (slice(y, y + h), slice(x, x + w))
    ob = lambda p_: (lambda t: (*t.min(0), *t.max(0)))(np.array([[float(x) for x in l.split()[1:3]] for l in open(p_) if l.startswith('vt ')])); files = {'hair': (f'{src}/hair/short02/short02', '_diffuse.png', HAIR), 'brows': (f'{src}/eyebrows/eyebrow010/eyebrow010', '.png', BROWS), 'eyes': (f'{src}/eyes/low-poly/low-poly', None, EYES)}; new = {'head': (P, Nn, UV)}
    for k, (p_, ext, box) in files.items():
        a1, b1, t1 = part[k]; q = ob(p_ + '.obj'); u = uv[a1:b1]; u = (u - u.min(0)) / (u.max(0) - u.min(0)); p1 = pos[a1:b1].copy(); D0, i0 = cKDTree(pos[a:b]).query(p1, 6); w0 = 1 / (D0 + .002) ** 2; w0 /= w0.sum(1, keepdims=True); shift = ((P - pos[a:b])[i0] * w0[..., None]).sum(1)
        if k == 'hair': skinp = (pos[a:b][i0] * w0[..., None]).sum(1); p1 = skinp + (p1 - skinp) * np.array([.62, .55, .60]) # cropped close, the way it is worn under a helmet
        if k != 'eyes': p1 += shift
        if k == 'brows': p1[:, 2] += .0006
        new[k] = (p1, None, np.c_[box[0] + u[:, 0] * box[2], box[1] + (1 - u[:, 1]) * box[3]])
        if k == 'eyes': rel, s = sheet(f'{src}/eyes/materials/grey_eye.png', q, box); C[s][..., :3] *= [.86, .83, .80]; gloss[s] = .97
        elif k == 'hair': rel, s = sheet(p_ + ext, q, box, (.150, .102, .070), 1.25); z = C[s][..., :3]; z += (z - gaussian_filter(z, (3, 3, 0))) * 1.6; z *= (1 + .16 * np.clip(cloud[s], -2, 2))[..., None]; high[s] += rel * .010; gloss[s] = .22
        else: rel, s = sheet(p_ + ext, q, box, (.075, .052, .038), 2.4); high[s] += rel * .003; gloss[s] = .30
    # ---- out ----
    gx, gy = np.gradient(high, axis=1) / mm, np.gradient(high, axis=0) / mm; l = np.sqrt(1 + gx * gx + gy * gy); Nm = np.dstack([-gx / l * .5 + .5, gy / l * .5 + .5, np.clip(gloss, 0, 1)]); Image.fromarray((np.clip(C, 0, 1) * 255).round().astype(np.uint8)).save(f'{out}/face_c.webp', quality=86, method=5, exact=True); Image.fromarray((Nm * 255).round().astype(np.uint8)).save(f'{out}/face_n.webp', quality=82, method=5)
    head, body = {'from': [], 'reach': []}, b''; cols = {k: [] for k in ('pos', 'nor', 'uv', 'm0', 'm1', 'm2')}
    big = [float(np.abs(m).max()) for m in moods]; head['reach'] = [round(x, 5) for x in big]
    for k in ('head', 'eyes', 'hair', 'brows'):
        a1, b1, t1 = part[k]; p1, n1, u1 = new[k]; n1 = n1 if n1 is not None else nor[a1:b1]; ms = moods if k == 'head' else [np.zeros_like(p1)] * 3
        if k == 'brows': D0, i0 = cKDTree(P).query(p1, 5); w0 = 1 / (D0 + .001) ** 2; w0 /= w0.sum(1, keepdims=True); ms = [(m[i0] * w0[..., None]).sum(1) for m in moods]
        head['from'].append([k, int(a1), int(b1 - a1)]); cols['pos'].append(p1); cols['nor'].append(n1); cols['uv'].append(np.c_[u1[:, 0] / SIZE, 1 - u1[:, 1] / SIZE]); [cols[f'm{j}'].append(ms[j] / big[j]) for j in range(3)]
    for k, z in cols.items(): z = np.concatenate(z); z = z.astype(np.float32) if k == 'pos' else np.round(np.clip(z, 0, 1) * 65535).astype(np.uint16) if k == 'uv' else np.round(z * 127).astype(np.int8); head[k] = [len(body), int(z.size)]; r = z.tobytes(); body += r + b'\0' * (-len(r) % 4)
    head['skin'] = [round(HEAD[0] / SIZE, 5), round(HEAD[1] / SIZE, 5), round(HEAD[2] / SIZE, 5), round(HEAD[3] / SIZE, 5)]; r = json.dumps(head, separators=(',', ':')).encode(); r += b' ' * (-len(r) % 4); open(f'{out}/face.bin', 'wb').write(struct.pack('<I', len(r)) + r + body); print('bytes', len(body), 'reach', big)


if __name__ == '__main__': main(*sys.argv[1:4])
