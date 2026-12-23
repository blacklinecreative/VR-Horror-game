"""Sculpts the dragon, with a skeleton, into dragon.bin.  Usage: python bake_dragon.py OUT_DIR
Needs numpy, scikit-image, fast-simplification and Pillow. Everything is original."""
import sys
import numpy as np
from PIL import Image
from skimage.measure import marching_cubes
import fast_simplification

sys.path.insert(0, __file__.rsplit('/', 1)[0])
from bake_models import write

V = lambda *a: np.array(a, np.float32); OUT = sys.argv[1]
def smin(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h)
def cone(p, a, b, ra, rb): ab = b - a; t = np.clip((p - a) @ ab / (ab @ ab), 0, 1); return np.linalg.norm(p - a - t[:, None] * ab, axis=1) - (ra + (rb - ra) * t)
def ell(p, c, r): q = p - c; a = np.linalg.norm(q / r, axis=1); return a * (a - 1) / np.maximum(np.linalg.norm(q / (r * r), axis=1), 1e-6)
def chain(p, pts, k=.02):
    d = None
    for (a, ra), (b, rb) in zip(pts, pts[1:]): e = cone(p, a, b, ra, rb); d = e if d is None else smin(d, e, k)
    return d
M = lambda v: v * V(-1, 1, 1)

BACK = [(V(0, .19, -.14), .058), (V(0, .195, -.04), .067), (V(0, .21, .07), .064), (V(0, .245, .135), .048), (V(0, .30, .185), .037), (V(0, .355, .215), .034), (V(0, .40, .24), .036)]
TAIL = [(V(0, .19, -.14), .056), (V(0, .175, -.23), .040), (V(0, .145, -.33), .029), (V(0, .125, -.43), .020), (V(0, .13, -.53), .013), (V(0, .165, -.61), .008)]
FRONT = [V(.045, .19, .095), V(.068, .115, .065), V(.066, .045, .095), V(.066, .02, .125)]; HIND = [V(.045, .175, -.12), V(.078, .115, -.055), V(.074, .05, -.125), V(.074, .02, -.09)]
SH, EL, WR = V(.04, .262, .075), V(.15, .355, .0), V(.27, .41, .075); TIPS = [V(.46, .37, .0), V(.43, .25, -.13), V(.32, .19, -.20)]; ROOT = V(.045, .222, -.10)


def skin(p):
    s = np.column_stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]]); d = smin(chain(p, BACK, .03), chain(p, TAIL, .02), .03); d = smin(d, ell(p, V(0, .165, .0), V(.055, .05, .13)), .04)
    # Head: round skull, short broad snout, brows, cheeks, eye sockets, mouth line
    h = ell(p, V(0, .418, .275), V(.055, .048, .058)); h = smin(h, cone(p, V(0, .405, .30), V(0, .39, .378), .036, .027), .022); h = smin(h, ell(s, V(.017, .404, .39), V(.012, .009, .012)), .01); h = smin(h, cone(s, V(.022, .452, .315), V(.05, .446, .268), .010, .012), .012); h = smin(h, ell(s, V(.04, .392, .275), V(.022, .024, .03)), .018)
    j = cone(p, V(0, .378, .27), V(0, .366, .365), .027, .017); h = np.minimum(smin(h, j, .004), h); h = np.maximum(h, -(np.linalg.norm(s - V(.0405, .428, .306), axis=1) - .0175)); h = np.maximum(h, -ell(s, V(.012, .407, .403), V(.004, .003, .006)))
    d = smin(d, h, .018)
    for pts, r in ((FRONT, (.036, .023, .016, .018)), (HIND, (.046, .030, .016, .018))):
        d = smin(d, chain(s, list(zip(pts, r)), .015), .022)
        for a in (-.55, 0, .55): f = pts[3]; d = smin(d, cone(s, f, f + V(np.sin(a) * .032, -.006, np.cos(a) * .032), .012, .008), .008)
    d = smin(d, cone(s, SH, EL, .017, .011), .015); d = smin(d, cone(s, EL, WR, .011, .008), .008)
    for t in TIPS: d = smin(d, cone(s, WR, t, .0065, .0022), .004)
    fr = cone(s, V(.05, .418, .245), V(.092, .44, .20), .012, .004); return smin(d, np.maximum(fr, -1), .01)


def horn(p):
    s = np.column_stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]]); d = np.minimum(cone(s, V(.026, .452, .262), V(.04, .495, .215), .012, .008), cone(s, V(.04, .495, .215), V(.044, .528, .185), .008, .0015))
    for pts in (FRONT, HIND):
        for a in (-.55, 0, .55): f = pts[3]; e = f + V(np.sin(a) * .034, -.006, np.cos(a) * .034); d = np.minimum(d, cone(s, e, e + V(np.sin(a) * .013, -.008, np.cos(a) * .013), .0055, .001))
    line = BACK[::-1] + TAIL[1:]; P = np.array([q for q, _ in line]); R = np.array([r for _, r in line]); L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    for x in np.arange(.03, L[-1], .034):
        q = V(*[np.interp(x, L, P[:, k]) for k in range(3)]); g = V(*[np.interp(x + .01, L, P[:, k]) for k in range(3)]) - q; r = np.interp(x, L, R); g /= np.linalg.norm(g); up = V(0, -g[2], g[1]); up = up if up[1] > 0 or abs(g[1]) > .9 else -up; up /= np.linalg.norm(up); size = .55 + .45 * np.sin(min(1, x / .3) * np.pi / 2); b = q + up * (r * .9)
        d = np.minimum(d, cone(p, b, b + up * .024 * size + g * .014 * size, .0075 * size, .001))
    return d


def mesh(f, lo, hi, step, tris):
    ax = [np.arange(a, b, step) for a, b in zip(lo, hi)]; g = np.empty([len(a) for a in ax], np.float32); Z = np.stack(np.meshgrid(ax[1], ax[2], indexing='ij'), -1).reshape(-1, 2).astype(np.float32)
    for i, x in enumerate(ax[0]): g[i] = f(np.column_stack([np.full(len(Z), x, np.float32), Z])).reshape(g.shape[1:])
    v, t, *_ = marching_cubes(g, 0, spacing=(step,) * 3); v = (v + np.array(lo)).astype(np.float32); t = t[:, ::-1]
    if len(t) > tris: v, t = fast_simplification.simplify(v, t.astype(np.int32), 1 - tris / len(t))
    e = .0015; n = np.stack([f(v + e * a) - f(v - e * a) for a in np.eye(3, dtype=np.float32)], 1); return v, n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6), t


BONES = [('hips', None, V(0, .19, -.12)), ('spine', 'hips', V(0, .195, -.02)), ('chest', 'spine', V(0, .215, .08)), ('neck1', 'chest', V(0, .25, .14)), ('neck2', 'neck1', V(0, .31, .19)), ('head', 'neck2', V(0, .385, .23)), ('jaw', 'head', V(0, .385, .265)),
         ('tail1', 'hips', V(0, .19, -.18)), ('tail2', 'tail1', V(0, .16, -.28)), ('tail3', 'tail2', V(0, .135, -.38)), ('tail4', 'tail3', V(0, .127, -.48))]
for s, k in (('l', 1), ('r', -1)):
    q = lambda v: v * V(k, 1, 1)
    BONES += [('wing1' + s, 'chest', q(SH)), ('wing2' + s, 'wing1' + s, q(EL)), ('wing3' + s, 'wing2' + s, q(WR)), ('arm1' + s, 'chest', q(FRONT[0])), ('arm2' + s, 'arm1' + s, q(FRONT[1])), ('arm3' + s, 'arm2' + s, q(FRONT[2])), ('leg1' + s, 'hips', q(HIND[0])), ('leg2' + s, 'leg1' + s, q(HIND[1])), ('leg3' + s, 'leg2' + s, q(HIND[2]))]
NAMES = [b[0] for b in BONES]; AT = {b[0]: b[2] for b in BONES}
SEG = {'hips': [(V(0, .19, -.17), V(0, .19, -.09), .06)], 'spine': [(V(0, .195, -.06), V(0, .20, .03), .066)], 'chest': [(V(0, .21, .05), V(0, .24, .12), .06)], 'neck1': [(V(0, .25, .14), V(0, .30, .185), .04)], 'neck2': [(V(0, .31, .19), V(0, .37, .222), .035)], 'head': [(V(0, .42, .25), V(0, .405, .385), .045)], 'jaw': [(V(0, .368, .29), V(0, .362, .365), .016)], 'tail1': [(TAIL[0][0] + V(0, 0, -.05), TAIL[1][0] + V(0, -.01, -.04), .042)], 'tail2': [(V(0, .16, -.28), V(0, .137, -.37), .03)], 'tail3': [(V(0, .135, -.38), V(0, .126, -.47), .02)], 'tail4': [(V(0, .127, -.48), V(0, .165, -.62), .012)]}
for s, k in (('l', 1), ('r', -1)):
    q = lambda v: v * V(k, 1, 1); SEG |= {'wing1' + s: [(q(SH), q(EL), .014)], 'wing2' + s: [(q(EL), q(WR), .01)], 'wing3' + s: [(q(WR), q(t), .004) for t in TIPS]}
    for n, P, r in (('arm', FRONT, (.034, .02, .018)), ('leg', HIND, (.044, .024, .018))): SEG |= {f'{n}{i + 1}{s}': [(q(P[i]), q(P[i + 1]), r[i])] for i in range(3)}


def bind(v, soft=.012):
    D = np.stack([np.min([cone(v, a, b, r, r) for a, b, r in SEG[n]], 0) for n in NAMES], 1); W = np.exp(-(D - D.min(1, keepdims=True)) / soft)
    for i, n in enumerate(NAMES):  # nothing on one side follows the other side
        if n[-1] in 'lr' and n[-2].isdigit(): W[(v[:, 0] * (1 if n[-1] == 'l' else -1)) < -.004, i] = 0
    top = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, top, 1); w /= w.sum(1, keepdims=True); return top, np.round(w * 255)


def boxed(v, n, t, tile, shade):
    """Flat projections along the main direction of each triangle: no stretched scales anywhere."""
    f = np.abs(n[t].sum(1)).argmax(1); pos, nor, uv, idx, src = [], [], [], [], []; base = 0
    for k, (a, b) in enumerate([(2, 1), (0, 2), (0, 1)]):
        q = t[f == k]; u, i = np.unique(q, return_inverse=True); pos.append(v[u]); nor.append(n[u]); uv.append(v[u][:, [a, b]] / tile); idx.append(i.ravel() + base); src.append(u); base += len(u)
    v, n = np.concatenate(pos), np.concatenate(nor); top, w = bind(v); return {'pos': v, 'nor': n, 'uv': np.concatenate(uv), 'idx': np.concatenate(idx), 'skin': top, 'weight': w, 'col': np.clip(shade(v, n), 0, 1)}


ao = lambda v, n: np.clip(.5 + .5 * (skin(v + n * .02) / .02), .25, 1)
def split(v, n, t, keep): return v, n, t[keep]
v, n, t = mesh(skin, (-.48, -.002, -.64), (.48, .48, .42), .0045, 15000); c = v[t].mean(1); m = n[t].mean(1)
# Belly plates: the underside of the body, neck and tail
under = (np.abs(c[:, 0]) < .036) & (m[:, 1] * np.where(c[:, 2] > .13, .35, 1) - np.where(c[:, 2] > .13, m[:, 2] * .9, 0) < -.35) & (c[:, 1] > .075) & (c[:, 2] < .30)
body = boxed(*split(v, n, t, ~under), .075, lambda p, q: ao(p, q)); belly = boxed(*split(v, n, t, under), .075, lambda p, q: ao(p, q)); belly['uv'] = belly['pos'][:, [0, 2]] / .075
hv, hn, ht = mesh(horn, (-.12, -.002, -.64), (.12, .54, .42), .0034, 3200); horns = boxed(hv, hn, ht, .06, lambda p, q: np.clip(.5 + (p[:, 1] - .2) * 1.2, .4, 1) * np.clip(ao(p, q) + .3, 0, 1))
# Wing skin, stretched between the fingers, with a scalloped edge
P, U, I, B = [], [], [], []
for s, k in (('l', 1), ('r', -1)):
    q = lambda a: a * V(k, 1, 1); rows = [(WR, TIPS[0]), (WR, TIPS[1]), (WR, TIPS[2]), (EL, (ROOT + TIPS[2]) / 2 + V(-.03, .02, -.01)), (SH, ROOT)]; g = 8; h = 9
    for r, ((a0, a1), (b0, b1)) in enumerate(zip(rows, rows[1:])):
        o = len(P)
        for i in range(g + 1):
            for j in range(h + 1): x, y = i / g, j / h * (1 - .17 * np.sin(np.pi * i / g)); p = (a0 + (a1 - a0) * y) * (1 - x) + (b0 + (b1 - b0) * y) * x; p = p + V(0, -.016 * np.sin(np.pi * x) * np.sin(np.pi * y * .9), 0); P.append(q(p)); U.append([(r + x) * .5, y * .9])
        for i in range(g):
            for j in range(h): a = o + i * (h + 1) + j; I += [[a, a + 1, a + h + 2], [a, a + h + 2, a + h + 1]]
P, U, I = np.array(P, np.float32), np.array(U, np.float32), np.array(I); fn = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]); nn = np.zeros_like(P); [np.add.at(nn, I[:, i], fn) for i in range(3)]; nn /= np.linalg.norm(nn, axis=1, keepdims=True); flip = nn[:, 1] < 0; nn[flip] *= -1
top, w = bind(P, .03); wing = {'pos': P, 'nor': nn, 'uv': U, 'idx': I.ravel(), 'skin': top, 'weight': w, 'col': np.full(len(P), 1.), 'double': True}
# Eyes: proper balls; the picture is wrapped so the slit looks forward and out
E = []
for k in (1, -1):
    c = V(.0405 * k, .428, .306); ax = V(.72 * k, .1, .69); ax /= np.linalg.norm(ax); x = np.cross(V(0, 1, 0), ax); x /= np.linalg.norm(x); y = np.cross(ax, x); a, b = np.meshgrid(np.linspace(0, 1.75, 9), np.linspace(0, 2 * np.pi, 19), indexing='ij'); d = np.sin(a)[..., None] * (np.cos(b)[..., None] * x + np.sin(b)[..., None] * y) + np.cos(a)[..., None] * ax
    o = sum(len(e[0]) for e in E); i, j = np.meshgrid(range(8), range(18), indexing='ij'); q = o + i * 19 + j; E.append((c + d.reshape(-1, 3) * .0168, d.reshape(-1, 3), np.column_stack([(.5 + a * .27 * np.cos(b)).ravel(), (.5 + a * .27 * np.sin(b)).ravel()]), np.stack([q, q + 19, q + 20, q, q + 20, q + 1], -1).ravel()))
p = np.concatenate([e[0] for e in E]); eyes = {'pos': p, 'nor': np.concatenate([e[1] for e in E]), 'uv': np.clip(np.concatenate([e[2] for e in E]), .01, .99), 'idx': np.concatenate([e[3] for e in E]), 'skin': np.tile([NAMES.index('head'), 0, 0, 0], (len(p), 1)), 'weight': np.tile([255, 0, 0, 0], (len(p), 1)), 'col': np.ones(len(p))}
parts = []
for name, q in (('scales', body), ('belly', belly), ('horn', horns), ('wing', wing), ('eye', eyes)): q['name'] = name; q['pic'] = 'dragon_' + name; parts.append(q)
write(f'{OUT}/dragon.bin', parts, {'bones': [{'name': a, 'parent': NAMES.index(b) if b else -1, 'at': [round(float(x), 4) for x in p]} for a, b, p in BONES]})
print('tris', [(q['name'], len(q['idx']) // 3) for q in parts])

# Pictures: overlapping scales, belly plates, horn, wing skin, eye
S = 512; yy, xx = np.mgrid[0:S, 0:S] / S; r = np.random.default_rng(1)
def bumps(h, k): return np.dstack([.5 - (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k, .5 + (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k])
def out(name, c, h, k, g): Image.fromarray((np.clip(c, 0, 1) * 255).astype(np.uint8)).save(f'{OUT}/dragon_{name}_c.webp', quality=88, method=6); Image.fromarray((np.clip(np.dstack([bumps(h, k), g if np.ndim(g) else np.full((S, S), g)]), 0, 1) * 255).astype(np.uint8)).save(f'{OUT}/dragon_{name}_n.webp', quality=88, method=6)
R = 12; H = np.full((S, S), -1.); T = np.zeros((S, S)); tone = r.uniform(.72, 1.08, (R * 2, R))
for row in range(-1, R * 2 + 2):
    for col in range(-1, R + 1):
        cx, cy = (col + .5 + (row % 2) * .5) / R, (row + .5) / (R * 2); dx = (xx - cx + .5) % 1 - .5 if False else xx - cx; dy = yy - cy; q = np.sqrt((dx * R / .56) ** 2 + (np.maximum(dy, 0) * R / .72) ** 2 + (np.minimum(dy, 0) * R / 1.1) ** 2); h = (1 - q ** 2.4) * .5 + dy * R * .5; m = (q < 1) & (h > H); H[m] = h[m]; T[m] = tone[row % (R * 2), col % R]
H = np.clip(H, -.5, 1); g = np.clip(H + .5, 0, 1); out('scales', np.dstack([T * (.35 + .75 * g)] * 3), H, 2.6, .35 + .4 * g)
b = np.abs((yy * 5) % 1 - .5) * 2; h = np.sqrt(np.clip(1 - b ** 6, 0, 1)); out('belly', np.dstack([.92 * (.45 + .55 * h) * (1 - .06 * r.random((S, S)))] * 3), h, 1.6, .45 * h + .1)
z = np.sin(yy * 2 * np.pi * 14 + np.sin(xx * 2 * np.pi * 2) * .6); out('horn', np.dstack([.86 + .10 * z, .80 + .10 * z, .66 + .09 * z]), z * .5, .35, .55)
vein = np.zeros((S, S))
for _ in range(16):
    x, y, a = r.random(), 0., np.pi / 2 + r.normal() * .2
    for i in range(130): x = (x + np.cos(a) * .008) % 1; y += np.sin(a) * .008; a += r.normal() * .13; a += (np.pi / 2 - a) * .08; w = .006 * (1 - i / 150); vein = np.maximum(vein, np.exp(-(((xx - x + .5) % 1 - .5) ** 2 + (yy - y) ** 2) / (w * w)))
out('wing', np.dstack([1 - .42 * vein, .92 - .5 * vein, .88 - .5 * vein]) * (.7 + .3 * yy[..., None]), vein, 1.3, .38)
d = np.hypot(xx - .5, yy - .5); a = np.arctan2(yy - .5, xx - .5); iris = np.clip(1 - d / .27, 0, 1); f = .75 + .25 * np.sin(a * 46 + np.sin(a * 13) * 2); c = np.dstack([1.0 * f, (.42 + .5 * iris) * f, .08 + .1 * iris]); c = np.where((d > .255)[..., None], V(.10, .05, .03), c); slit = np.abs(xx - .5) < .035 * np.sqrt(np.clip(1 - ((yy - .5) / .21) ** 2, 0, 1)); c = np.where(slit[..., None], .01, c); c = np.where((np.hypot(xx - .42, yy - .4) < .032)[..., None], 1., c); out('eye', c, np.zeros((S, S)), 0, .97)
