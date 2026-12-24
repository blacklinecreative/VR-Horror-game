"""Dresses the fighter of the duel: every plate, quilt and strap is shaped from measurements of the body underneath.
Usage: python bake_fighter.py BODY.npz OUT_DIR name   (BODY.npz comes from bake_body.py). Writes name.bin, name_c.webp and name_n.webp."""
import math, os, sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, gaussian_filter1d, zoom
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import json, struct

BONES = 'pelvis spine_01 spine_02 spine_03 neck_01 head clavicle_l upperarm_l lowerarm_l hand_l clavicle_r upperarm_r lowerarm_r hand_r thigh_l calf_l foot_l thigh_r calf_r foot_r cape_1 cape_2'.split()
SKIN, CLOTH, LEATHER, MAIL, PLATE, HAIR = range(6)
SIZE = 2048
rng = np.random.default_rng(4); unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9); smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)); bell = lambda x, w: np.exp(-(np.asarray(x) / w) ** 2)


class Body:
    def __init__(self, path):
        d = np.load(path, allow_pickle=True); self.d = d; self.co = d['body_co']; names = list(d['body_names']); W = np.zeros((len(self.co), len(BONES)), np.float32); heads = dict(zip(d['bones'], d['heads'])); tails = dict(zip(d['bones'], d['tails'])); self.at = {b: np.array(heads[b]) for b in BONES if b in heads}; self.at['cape_1'] = self.at['spine_03'] * [0, 0, 1] + [0, self.at['neck_01'][1] - .10, -.16]; self.at['cape_2'] = self.at['cape_1'] - [0, .62, .03]
        near = lambda b: b if b in BONES else ('hand_' + b[-1] if any(k in b for k in ('thumb', 'index', 'middle', 'ring', 'pinky')) else 'foot_' + b[-1] if 'ball' in b else None)
        for i, n in enumerate(names):
            b = near(n) if n in heads else None
            if b: W[:, BONES.index(b)] += d['body_w'][:, i]
        self.w = W / np.maximum(W.sum(1, keepdims=True), 1e-6); self.known = W.sum(1) > 1e-3; self.main = np.where(self.known, self.w.argmax(1), -1); self.tree = cKDTree(self.co[self.known]); self.kw = self.w[self.known]; self.at['ball_l'], self.at['ball_r'] = heads.get('ball_l'), heads.get('ball_r'); self.tip = tails; p = dict(zip(d['bones'], d['parents'])); self.parent = {}
        for b in BONES:
            if b not in p: self.parent[b] = BONES.index('spine_03' if b == 'cape_1' else 'cape_1'); continue
            q = p[b]
            while q and q not in BONES: q = p[q]
            self.parent[b] = BONES.index(q) if q else -1
    def of(self, *bones, least=.25): k = [BONES.index(b) for b in bones]; return self.co[self.known & (self.w[:, k].sum(1) > least)]
    def weights(self, P, k=8):
        d, i = self.tree.query(P, k); g = 1 / (d + .008) ** 2; return (self.kw[i] * (g / g.sum(1, keepdims=True))[..., None]).sum(1)


class Atlas:
    """One picture sheet. Every piece gets its own place, so damage can be painted on it while playing."""
    def __init__(self): self.c = np.full((SIZE, SIZE, 4), 90, np.uint8); self.c[..., 3] = 255; self.n = np.full((SIZE, SIZE, 3), 128, np.uint8); self.n[..., 2] = 60; self.asked = []; self.used = 0
    def ask(self, w, h, paint): self.asked.append((w, h, paint)); return len(self.asked) - 1
    def pack(self, k):
        """Rows of pieces, tallest first; the short ones fill the space beside the tall ones."""
        pad, sky, out = 4, [(0, 0, SIZE)], {}
        for i in sorted(range(len(self.asked)), key=lambda i: -self.asked[i][1]):
            w, h = max(8, int(self.asked[i][0] * k)), max(8, int(self.asked[i][1] * k)); W, H = w + pad, h + pad; best = None
            for j in range(len(sky)): # lowest place along the skyline
                x = sky[j][0]; y = 0; left = W; q = j
                if x + W > SIZE: continue
                while left > 0: y = max(y, sky[q][1]); left -= sky[q][2] if q > j else sky[q][2]; q += 1
                if best is None or (y, x) < best[:2]: best = (y, x)
            if best is None or best[0] + H > SIZE: return None
            y, x = best; out[i] = (x + pad // 2, y + pad // 2, w, h); new = []
            for a, t, l in sky:
                if a < x: new.append((a, t, min(l, x - a)))
                if a + l > x + W: s = max(a, x + W); new.append((s, t, a + l - s))
            new.append((x, y + H, W)); sky = sorted(new)
        return out
    def finish(self):
        k = 1600.
        while (box := self.pack(k)) is None: k *= .985
        self.box = box; self.k = k
        for i, (w, h, paint) in enumerate(self.asked): paint(box[i])
        return k
    def put(self, box, colour, high, gloss, metal=None, step=1.):
        """colour 0-1, high: metres of relief, step: metres per pixel (across, down)."""
        x, y, w, h = box; st = step if isinstance(step, tuple) else (step, step); gx = np.gradient(high, axis=1) / st[0]; gy = np.gradient(high, axis=0) / st[1]; l = np.sqrt(1 + gx * gx + gy * gy); a = np.ones((h, w)) * 1. if metal is None else 1 - np.clip(metal, 0, 1) * .5
        C = np.dstack([np.clip(colour, 0, 1) * 255, a * 255]); N = np.dstack([(-gx / l * .5 + .5) * 255, (gy / l * .5 + .5) * 255, np.clip(gloss, 0, 1) * 255]); Y0, Y1, X0, X1 = max(0, y - 2), min(SIZE, y + h + 2), max(0, x - 2), min(SIZE, x + w + 2); e = lambda q: np.pad(q, ((y - Y0, Y1 - y - h), (x - X0, X1 - x - w), (0, 0)), 'edge'); self.c[Y0:Y1, X0:X1] = e(C).round().astype(np.uint8); self.n[Y0:Y1, X0:X1] = e(N).round().astype(np.uint8)


def grain(h, w, cells, seed=0, octaves=5):
    """Cloudy noise, about -1 to 1. cells: how many blobs across."""
    r = np.random.default_rng(seed); out, a, s = np.zeros((h, w)), 1., 0.
    for i in range(octaves): ny, nx = max(2, int(cells * h / w * 2 ** i)) + 3, max(2, int(cells * 2 ** i)) + 3; g = r.random((ny, nx)) * 2 - 1; out += a * zoom(g, ((h + 2) / (ny - 3) + 0., (w + 2) / (nx - 3) + 0.), order=1 if i > 2 else 3)[:h, :w] if nx < w else 0; s += a; a *= .55
    return out / s * 1.6


def scratches(h, w, n, seed, longest=.12):
    from PIL import ImageDraw
    r = np.random.default_rng(seed); im = Image.new('L', (w, h)); d = ImageDraw.Draw(im)
    for _ in range(n): x, y, a, l = r.random() * w, r.random() * h, r.normal(0, .8) + (r.random() < .3) * 1.5, r.random() ** 2 * longest * SIZE * .5 + 4; d.line([x, y, x + math.cos(a) * l, y + math.sin(a) * l], fill=int(r.uniform(60, 255)), width=1)
    return gaussian_filter(np.asarray(im, float) / 255, .45)


# ---------- what things are made of ----------

def steel(h, w, step, seed, tone=(.50, .505, .52), rim=(1, 1, 1, 1), rivets=None, ridges=None, band=None, holes=None, slit=None):
    """rim: which edges (top, bottom, left, right) have a rolled border. Coordinates in metres on the plate."""
    Y, X = np.mgrid[0:h, 0:w].astype(float); X = (X + .5) * step[0]; Y = (Y + .5) * step[1]; L, H = w * step[0], h * step[1]; big, fine = grain(h, w, 5, seed), grain(h, w, 40, seed + 1, 4); s = scratches(h, w, int(w * h / 1500), seed + 2); high = big * .00035 + fine * .00005 - s * .00006; edge = np.full((h, w), 9.)
    for on, d in zip(rim, (Y, H - Y, X, L - X)):
        if on: high += .0016 * np.exp(-((d - .0035) / .0028) ** 2); high -= .0005 * np.exp(-((d - .0085) / .0016) ** 2); edge = np.minimum(edge, d)
    dirt = .35 * np.exp(-((edge - .009) / .003) ** 2)
    if ridges is not None: high += ridges(X, Y)
    worn = np.exp(-((edge - .0035) / .0035) ** 2); c = np.ones((h, w, 3)) * tone * (1 + .13 * big + .08 * fine)[..., None]; c = c * (1 + .35 * s + .55 * worn)[..., None]; g = .66 + .09 * big - .05 * fine - .16 * s; spots = np.clip(grain(h, w, 22, seed + 5) - .72, 0, 1) * 2.4 + dirt * np.clip(grain(h, w, 30, seed + 6) + .5, 0, 1); c = c * (1 - .55 * spots[..., None]) + np.array([.20, .11, .06]) * (.5 * spots)[..., None]; g -= .35 * spots; m = np.ones((h, w)) - spots * .7
    if band is not None: k = band(X, Y); lace = .5 + .5 * np.sin(X * 420) * np.sin(Y * 420 + np.sin(X * 210) * 2.); c = c * (1 - k[..., None]) + np.array([.80, .58, .25]) * (.62 + .5 * lace)[..., None] * k[..., None]; high += k * (lace - .5) * .0003
    for x, y in (rivets or []): r = np.hypot(X - x, Y - y); high += .0016 * np.sqrt(np.clip(1 - (r / .0042) ** 2, 0, 1)); c *= (1 - .5 * np.exp(-((r - .0052) / .0012) ** 2))[..., None]
    for x, y, r0 in (holes or []): r = np.hypot(X - x, Y - y); k = smooth(r0 + .0006, r0 - .0004, r); c = c * (1 - k[..., None]) + .006 * k[..., None]; g = g * (1 - k); m = m * (1 - k); high += .0006 * np.exp(-((r - r0 - .001) / .0012) ** 2)
    if slit is not None: k, lip = slit(X, Y); c = c * (1 - k[..., None]) + .004 * k[..., None]; g = g * (1 - k); m = m * (1 - k); high += lip
    return c, high, g, m


def quilt(h, w, step, seed, tone, channel=.045, across=0.):
    """Padded cloth sewn in vertical channels."""
    Y, X = np.mgrid[0:h, 0:w].astype(float); X = (X + .5) * step[0]; Y = (Y + .5) * step[1]; n = max(1, round(w * step[0] / channel)); k = X / (w * step[0]) * n; k = k + .02 * grain(h, w, 14, seed); f = np.abs(((k + .5) % 1) - .5) * 2; f = 1 - f; puff = np.sqrt(np.clip(1 - np.abs(((k) % 1) * 2 - 1) ** 2.2, 0, 1)); seam = np.exp(-(((k + .5) % 1 - .5) / .045) ** 2); wr = grain(h, w, 26, seed + 1); pull = np.sin(Y * 260 + 9 * grain(h, w, 9, seed + 2)) * seam_near(k)
    high = puff * .0062 + wr * .0010 + pull * .0006; weave = (np.sin(X * 2 * np.pi / .0021) * np.sin(Y * 2 * np.pi / .0021)); high += weave * .00005; stitch = seam * (np.sin(Y * 2 * np.pi / .006) > -.2)
    if across: q = np.exp(-((((Y / across) + .5) % 1 - .5) * across / .0025) ** 2); high -= q * .003; seam = np.maximum(seam, q)
    c = np.ones((h, w, 3)) * tone * (.80 + .25 * puff + .12 * wr + .05 * weave)[..., None]; c *= (1 - .45 * seam)[..., None]; c = c * (1 - .25 * stitch[..., None]) + np.array([.55, .5, .4]) * .25 * stitch[..., None] * .5; stain = np.clip(grain(h, w, 6, seed + 3) - .15, 0, 1); c *= (1 - .32 * stain)[..., None]; return c, high, .16 + .05 * wr, np.zeros((h, w))


def seam_near(k): return np.exp(-(((k + .5) % 1 - .5) / .16) ** 2)


def woven(h, w, step, seed, tone, folds=.0012):
    Y, X = np.mgrid[0:h, 0:w].astype(float); X = (X + .5) * step[0]; Y = (Y + .5) * step[1]; wr = grain(h, w, 8, seed); f2 = grain(h, w, 30, seed + 1); rib = np.sin(X * 2 * np.pi / .0032); c = np.ones((h, w, 3)) * tone * (1 + .16 * wr + .10 * f2 + .08 * rib)[..., None]; return c, wr * folds + rib * .00008 + f2 * .0003, .15 + 0 * wr, np.zeros((h, w))


def drape(h, w, step, seed, fold=.15, edge=True):
    """Heavy wool, worn thin at the hem, with a woven border."""
    Y, X = np.mgrid[0:h, 0:w].astype(float); X = (X + .5) * step[0]; Y = (Y + .5) * step[1]; L, H = w * step[0], h * step[1]; wob = grain(h, w, 4, seed); f = np.sin(X / fold * 2 * np.pi + wob * 1.6 + 2 * np.sin(Y * 3)); big, fine, dust = grain(h, w, 7, seed + 1), grain(h, w, 60, seed + 2, 3), np.clip(grain(h, w, 11, seed + 3) + smooth(.65, 1, Y / H) * 1.2 - .85, 0, 1); weave = np.sin(X * 2 * np.pi / .0026) * np.sin(Y * 2 * np.pi / .0026)
    c = np.ones((h, w, 3)) * .62 * (1 + .16 * f + .05 * big + .08 * fine + .07 * weave)[..., None]; high = f * .006 + big * .002 + fine * .0004 + weave * .00006; d = np.minimum(np.minimum(X, L - X), H - Y)
    if edge: k = ((d > .012) & (d < .034)).astype(float); lace = (np.sin((X + Y) * 330) * np.sin((X - Y) * 330) > 0) * .5 + .5; c = c * (1 - k[..., None]) + np.array([.95, .72, .36]) * (.55 * lace)[..., None] * k[..., None]; high += k * .0006
    c = c * (1 - .55 * dust[..., None]) + np.array([.42, .33, .24]) * (.35 * dust)[..., None]; return c, high, .12 + 0 * f, np.zeros((h, w))


def hide(h, w, step, seed, tone, folds=.001, stitches=None):
    a, b, f = grain(h, w, 6, seed), grain(h, w, 34, seed + 1), grain(h, w, 150, seed + 2, 2); s = scratches(h, w, int(w * h / 2500), seed + 3); c = np.ones((h, w, 3)) * tone * (1 + .22 * a + .16 * b + .10 * f)[..., None]; c += (.10 * s)[..., None] * np.array([1, .8, .6]); high = a * folds + b * folds * .35 + f * .00008; g = .38 + .1 * b - .08 * s
    if stitches: Y, X = np.mgrid[0:h, 0:w].astype(float); X = (X + .5) * step[0]; Y = (Y + .5) * step[1]; k = stitches(X, Y); high -= k * .0008; c *= (1 - .35 * k)[..., None]
    return c, high, g, np.zeros((h, w))


def rings(h, w, step, seed, tone=(.40, .40, .42), pitch=.0082):
    """Chain mail: rows of linked rings."""
    Y, X = np.mgrid[0:h, 0:w].astype(float); X = (X + .5) * step[0] / pitch; Y = (Y + .5) * step[1] / (pitch * .62); high = np.zeros((h, w)) - 1.; 
    for k in (0, 1):
        row = np.floor(Y / 2 + k * .5) * 2 - k; fx = X + (k * .5); u = (fx % 1) - .5; v = (Y - row - .5 - .5) / 2 * 1.24; r = np.hypot(u, v * 1.0); ring = np.sqrt(np.clip(1 - ((r - .42) / .15) ** 2, 0, 1)); tilt = u * (1 if k else -1) * .55; high = np.maximum(high, np.where(ring > 0, ring + tilt, -1))
    m = high > -.9; H = np.where(m, high, -.6); big = grain(h, w, 7, seed); c = np.ones((h, w, 3)) * tone * (.35 + .75 * np.clip(H + .4, 0, 1.3))[..., None] * (1 + .15 * big)[..., None]; c[~m] = [.035, .03, .028]; rust = np.clip(grain(h, w, 18, seed + 1) - .45, 0, 1); c = c * (1 - .5 * rust[..., None]) + np.array([.22, .11, .05]) * (.35 * rust)[..., None]; return c, H * .0012, np.where(m, .58, .05), np.where(m, 1. - rust * .6, 0)


# ---------- shapes ----------

class Maker:
    def __init__(self, body): self.b = body; self.atlas = Atlas(); self.parts = []; self.seed = 10
    def tube(self, points, path, front, angles, ts, pad, reach=.05, seam=.09):
        """Rings along a path. points: skin to measure. angles: turn from `front`; ts: 0-1 along the path. Returns (rows, columns, 3) and the axis."""
        path = np.asarray(path, float); seg = np.linalg.norm(np.diff(path, axis=0), axis=1); run = np.r_[0, np.cumsum(seg)] / seg.sum(); C = np.stack([np.interp(ts, run, path[:, k]) for k in range(3)], -1); f = np.linspace(-.3, 1.3, 161); A = np.stack([np.interp(np.clip(f, 0, 1), run, path[:, k]) for k in range(3)], -1); d0, d1 = path[1] - path[0], path[-1] - path[-2]; A = A + np.minimum(f, 0)[:, None] * unit(d0) * seg.sum() + np.maximum(f - 1, 0)[:, None] * unit(d1) * seg.sum(); C = np.stack([np.interp(ts, f, A[:, k]) for k in range(3)], -1); D = unit(gaussian_filter1d(np.gradient(A, axis=0), 6, axis=0)); D = unit(np.stack([np.interp(ts, f, D[:, k]) for k in range(3)], -1)); F = unit(front - (D @ front)[:, None] * D); S = np.cross(D, F)
        ts = np.asarray(ts, float); n = len(ts); j = np.argmin(((points[:, None] - A[None]) ** 2).sum(-1), 1); Dj = unit(np.gradient(A, axis=0))[j]; Fj = unit(front - (Dj @ front)[:, None] * Dj); Sj = np.cross(Dj, Fj); q = points - A[j]; a = np.arctan2((q * Sj).sum(1), (q * Fj).sum(1)); r = np.hypot((q * Sj).sum(1), (q * Fj).sum(1)); L = seg.sum(); t = f[j]
        dt = (ts[:, None] - t[None]) * L; out = np.zeros((n, len(angles)))
        for i, g in enumerate(angles): da = np.abs((a - g + np.pi) % (2 * np.pi) - np.pi); k = np.exp(-(dt / reach) ** 2 * 3 - (da / (seam * 2.6)) ** 2) + 1e-9 * np.exp(-(dt / .3) ** 2 - da ** 2) + 1e-30; out[:, i] = (k * r[None]).sum(1) / k.sum(1)
        R = out + (pad(ts[:, None], np.asarray(angles)[None]) if callable(pad) else pad); P = C[:, None] + R[..., None] * (np.cos(angles)[None, :, None] * F[:, None] + np.sin(angles)[None, :, None] * S[:, None]); return P, C
    def add(self, name, P, kind, paint, bone=None, density=1., lip=.0025, closed=False, keep=None, ends=(1, 1, 1, 1), out=None, weigh=None, tint=(1, 1, 1), flip=False):
        """A sheet of points becomes a plate: its own part of the picture, a rim with thickness, and a bone to hang from."""
        rows, cols = P.shape[:2]; du = np.linalg.norm(np.diff(P, axis=1), axis=-1).mean(0); dv = np.linalg.norm(np.diff(P, axis=0), axis=-1).mean(1); W, H = du.sum(), dv.sum(); self.seed += 7; seed = self.seed
        def draw(box): st = (W / box[2], H / box[3]); self.atlas.put(box, *paint(box[3], box[2], st, seed), st)
        slot = self.atlas.ask(W * density, H * density, draw); U = np.r_[0, np.cumsum(du)] / W; V = np.r_[0, np.cumsum(dv)] / H; uv = np.stack(np.meshgrid(U, V), -1); idx = np.arange(rows * cols).reshape(rows, cols); q = np.stack([idx[:-1, :-1], idx[:-1, 1:], idx[1:, 1:], idx[1:, :-1]], -1); q = q[keep] if keep is not None else q.reshape(-1, 4); N = np.zeros((rows * cols, 3)); p = P.reshape(-1, 3); fn = np.cross(p[q[:, 1]] - p[q[:, 0]], p[q[:, 3]] - p[q[:, 0]]) + np.cross(p[q[:, 3]] - p[q[:, 2]], p[q[:, 1]] - p[q[:, 2]]); mid = p[q].mean(1); axis = out if out is not None else P.mean((0, 1))
        s = np.sign((fn * (mid - (axis if np.ndim(axis) == 1 else axis[q[:, 0] // cols]))).sum()) * (-1 if flip else 1); [np.add.at(N, q[:, i], fn * s) for i in range(4)]; N = N.reshape(rows, cols, 3)
        if closed: N[:, 0] = N[:, -1] = N[:, 0] + N[:, -1]
        N = unit(N.reshape(-1, 3)); q = q if s > 0 else q[:, ::-1]; pos, nor, U2 = [p], [N], [uv.reshape(-1, 2)]; tri = [q[:, [0, 1, 2]], q[:, [0, 2, 3]]]; n = len(p)
        if lip: # an inward edge, so that a plate looks as thick as it is
            e = {}
            for a, b in np.concatenate([q[:, [0, 1]], q[:, [1, 2]], q[:, [2, 3]], q[:, [3, 0]]]): e[(a, b)] = 1
            seam = {(r * cols): r * cols + cols - 1 for r in range(rows)} if closed else {}; ed = [(a, b) for a, b in e if (b, a) not in e and not (closed and (a % cols in (0, cols - 1)) and (b % cols in (0, cols - 1)) and abs(a - b) == cols)]
            if ed: ed = np.array(ed); A, B = ed[:, 0], ed[:, 1]; m = len(ed); en = unit(np.cross(p[B] - p[A], N[A])); pos += [p[A], p[B], p[B] - N[B] * lip * 2, p[A] - N[A] * lip * 2]; nor += [en] * 4; U2 += [uv.reshape(-1, 2)[A], uv.reshape(-1, 2)[B], uv.reshape(-1, 2)[B], uv.reshape(-1, 2)[A]]; o = n + np.arange(m); tri += [np.stack([o + m, o, o + 3 * m], -1), np.stack([o + m, o + 3 * m, o + 2 * m], -1)]
        pos = np.concatenate(pos); self.push(name, pos, np.concatenate(nor), np.concatenate(U2), np.concatenate(tri), kind, self.hang(pos, bone, weigh), slot, tint)
    def hang(self, pos, bone, weigh):
        if weigh is not None: return weigh(pos)
        if bone is None: return self.b.weights(pos)
        W = np.zeros((len(pos), len(BONES)))
        for b, k in ({bone: 1.} if isinstance(bone, str) else bone).items(): W[:, BONES.index(b)] = k
        return W
    def push(self, name, pos, nor, uv, tri, kind, w, slot, tint=(1, 1, 1)): used, inv = np.unique(tri, return_inverse=True); self.parts.append(dict(name=name, pos=pos[used], nor=nor[used], uv=uv[used], tri=inv.reshape(-1, 3), kind=kind, slot=slot, w=w[used], col=np.broadcast_to(np.asarray(tint, float), (len(used), 3)).copy()))


FULL = lambda n: np.linspace(-np.pi, np.pi, n + 1)
FRONT = np.array([0, 0, 1.])


def dress(path):
    b = Body(path); M = Maker(b); at = b.at; d = b.d
    # ---- skin: the head, arms and hands keep their own picture ----
    def flesh(key, name, box_m, tri_keep, bones, kind, density=1., tone=None, push=0., gloss=.42, alpha=False, crop=None):
        co, vi, uv, tri = d[key + '_co'], d[key + '_vi'], d[key + '_uv'], d[key + '_tri']; tri = tri[tri_keep] if tri_keep is not None else tri; im = Image.open(str(d[key + '_img'][0])).convert('RGBA'); L = tri.ravel(); u = uv[L]; lo, hi = (u.min(0), u.max(0)) if crop is None else crop; W, H = im.size
        def draw(box):
            X, Y, w, h = box; pic = im.crop((int(lo[0] * W), int((1 - hi[1]) * H), int(math.ceil(hi[0] * W)), int(math.ceil((1 - lo[1]) * H)))).resize((w, h), Image.LANCZOS); a = np.asarray(pic).astype(float) / 255; c = a[..., :3]
            if tone is not None: g = c.mean(-1, keepdims=True); c = np.asarray(tone) * (.55 + .45 * g / max(.02, g[a[..., 3] > .3].mean()))
            lum = c.mean(-1); high = (gaussian_filter(lum, .7) - gaussian_filter(lum, 5)) * (.0035 if kind == SKIN else .004); M.atlas.put(box, c, high, np.full((h, w), gloss) - .1 * (lum - lum.mean()), None, .0006)
            if alpha: M.atlas.c[Y:Y + h, X:X + w, 3] = np.where(a[..., 3] > .42, 255, 0)
        slot = M.atlas.ask(box_m[0], box_m[0] * box_m[1], draw); V = vi[L]; P = co[V]; key2 = np.column_stack([V, np.round(u * 4096)]); _, first, inv = np.unique(key2, axis=0, return_index=True, return_inverse=True); T = inv.reshape(-1, 3); vv = V[first]; fn = np.cross(co[vi[tri[:, 1]]] - co[vi[tri[:, 0]]], co[vi[tri[:, 2]]] - co[vi[tri[:, 0]]]); N = np.zeros_like(co); [np.add.at(N, vi[tri[:, i]], fn) for i in range(3)]; N = unit(N); uu = (u[first] - lo) / (hi - lo); Q = np.column_stack([uu[:, 0], 1 - uu[:, 1]]); w8 = b.w[vv] if key == 'body' else b.weights(co[vv]) if bones is None else M.hang(co[vv], bones, None); M.push(name, co[vv] + N[vv] * push, N[vv], Q, T, kind, w8, slot)
    mt = b.main[d['body_vi'][d['body_tri']]]; col = lambda *n: np.isin(mt, [BONES.index(x) for x in n]).any(1); allin = lambda *n: np.isin(mt, [BONES.index(x) for x in n]).all(1); by = d['body_co'][d['body_vi'][d['body_tri']]].mean(1)
    head = allin('head', 'neck_01', 'spine_03', 'clavicle_l', 'clavicle_r') & (by[:, 1] > at['neck_01'][1] - .055) & (np.abs(by[:, 0]) < .20 - .11 * smooth(at['neck_01'][1] - .07, at['neck_01'][1] - .03, by[:, 1]))
    for s in 'lr':
        sx = 1 if s == 'l' else -1; arm = allin('upperarm_' + s, 'lowerarm_' + s, 'clavicle_' + s, 'spine_03', 'hand_' + s) & (by[:, 0] * sx > .13); hand = col('hand_' + s) & (np.linalg.norm(by - at['hand_' + s], axis=1) < .25) & ((by - at['hand_' + s]) @ unit(at['hand_' + s] - at['lowerarm_' + s]) > -.02)
        M.hands = getattr(M, 'hands', {}); M.hands[s] = hand; flesh('body', 'glove_' + s, (.10, 1.1), hand, None, LEATHER, tone=(.055, .045, .04), push=.0022, gloss=.36)
    flesh('body', 'head', (.30, 1.0), head, None, SKIN); flesh('eyes', 'eyes', (.03, 1.), None, 'head', SKIN, gloss=.95); flesh('hair', 'hair', (.10, 1.), None, 'head', HAIR, alpha=True, gloss=.35); flesh('brows', 'brows', (.04, .5), None, 'head', HAIR, alpha=True, tone=(.17, .115, .08))
    flesh('shoes', 'shoes', (.12, 1.), None, None, LEATHER, tone=(.05, .038, .03), gloss=.4)
    # ---- padded coat, hose and boots ----
    torso = b.of('spine_01', 'spine_02', 'spine_03', 'pelvis', 'clavicle_l', 'clavicle_r', least=.5); hips = b.of('pelvis', 'thigh_l', 'thigh_r'); trunk = np.concatenate([torso, hips]); neck = at['neck_01'][1]; mid = lambda y: np.array([0, y, np.interp(y, [.8, at['pelvis'][1], at['spine_02'][1], neck - .30, neck - .11, neck + .08], [.02, .01, -.0, .005, -.005, .02])]); crotch = at['thigh_l'][1] - .09; top = neck + .012
    line = [mid(y) for y in np.linspace(crotch - .16, top, 24)]; y0, y1 = crotch - .16, top; ty = lambda y: (y - y0) / (y1 - y0)
    def coat(t, a): y = y0 + t * (y1 - y0); skirt = smooth(at['spine_01'][1] + .02, y0, y); return .016 + .052 * skirt + .012 * skirt * np.sin(a * 9) - .0 * t
    P, C = M.tube(trunk, line, FRONT, FULL(40), np.r_[np.linspace(0, ty(neck - .2), 20), np.linspace(ty(neck - .2), 1, 10)[1:]], coat, reach=.06, seam=.13); yy = P[..., 1]; side = np.abs(P[..., 0]); lim = np.interp(yy, [neck - .25, neck - .15, neck], [.34, .20, .085]); k = np.minimum(1, lim / np.maximum(side, 1e-6)); P[..., 0] *= k; collar = yy > neck - .03; P[..., 2] = np.where(collar, C[:, None, 2] + (P[..., 2] - C[:, None, 2]) * .96, P[..., 2])
    def swing(pos): W = b.weights(pos, 10); y = pos[:, 1]; k = smooth(at['pelvis'][1] + .02, y0, y); L = smooth(-.10, .10, pos[:, 0]); S = np.zeros_like(W); S[:, BONES.index('pelvis')] = 1 - k * .72; S[:, BONES.index('thigh_l')] = k * .72 * L; S[:, BONES.index('thigh_r')] = k * .72 * (1 - L); low = smooth(at['pelvis'][1] + .10, at['pelvis'][1], y)[:, None]; W = W * (1 - low) + S * low; W[:, [BONES.index(q) for q in ('upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r', 'clavicle_l', 'clavicle_r')]] *= .3; W[:, 3] += 1e-4; return W / W.sum(1, keepdims=True)
    M.add('coat', P, CLOTH, lambda h, w, s, q: quilt(h, w, s, q, (.62, .60, .57)), closed=True, weigh=swing, lip=.004, out=C, density=.72)
    P2, C2 = P.copy(), C; ax_ = C[:, None] * [0, 1, 1]; dirn = P2 - ax_; dirn[..., 1] = 0; up_part = P2[..., 1] > at['pelvis'][1] - .04; keepm = up_part[:-1, :-1]
    M.add('hauberk', P2 + unit(dirn) * .009, MAIL, lambda h, w, s, q: rings(h, w, s, q), closed=True, weigh=swing, lip=.0015, keep=keepm, out=C, density=.8)
    wy0 = at['pelvis'][1] + .02; Ls = [mid(y) for y in np.linspace(wy0, neck - .02, 20)]; Q, Cq = M.tube(torso[(np.abs(torso[:, 0]) < .23)], Ls, FRONT, FULL(40), np.linspace(0, 1, 20), lambda t, a: .040 + .012 * np.clip(np.cos(a), 0, 1) * bell(t - .62, .3) + .006 * np.sin(a * 11) * (1 - t), reach=.07, seam=.22); yy = Q[..., 1]; lim = np.interp(yy, [neck - .29, neck - .19, neck - .13, neck], [.36, .26, .225, .11]); Q[..., 0] *= np.minimum(1, lim / np.maximum(np.abs(Q[..., 0]), 1e-6)); qm = (Q[:-1, :-1] + Q[1:, 1:]) / 2; hole = (np.abs(qm[..., 0]) > .165) & (np.hypot((qm[..., 1] - at['upperarm_l'][1]) * .95, qm[..., 2] - at['upperarm_l'][2]) < .095); M.add('surcoat', Q[::-1], CLOTH, lambda h, w, s, q: drape(h, w, s, q, .12, False), {'spine_03': .75, 'spine_01': .25}, closed=True, keep=~hole[::-1], out=Cq[::-1], lip=.003, density=.8)
    for s in 'lr':
        sx = 1 if s == 'l' else -1; up, lo, ha = at['upperarm_' + s], at['lowerarm_' + s], at['hand_' + s]; th, ca, fo = at['thigh_' + s], at['calf_' + s], at['foot_' + s]; arm = b.of('upperarm_' + s, 'lowerarm_' + s, 'clavicle_' + s, least=.4); arm = arm[(arm - up) @ unit(lo - up) > -.01]; fore = b.of('lowerarm_' + s, least=.4); leg = b.of('thigh_' + s, 'calf_' + s, least=.5); shin = b.of('calf_' + s, least=.5); path = [up, lo, ha]; La, Lb = np.linalg.norm(lo - up), np.linalg.norm(ha - lo); ea = La / (La + Lb); out_ = np.array([sx, 0, 0.]); back = unit(np.cross(unit(lo - up), unit(ha - lo))) # not used for shape
        P, C = M.tube(arm, path, FRONT, FULL(18), np.linspace(-.02, .965, 26), lambda t, a: .0125 + .003 * np.sin(t * 60), reach=.035, seam=.16); M.add('sleeve_' + s, P, CLOTH, lambda h, w, q, e: quilt(h, w, q, e, (.62, .60, .57), .036), closed=True, lip=.003, out=C, density=.72); P, C = M.tube(arm, path, FRONT, FULL(18), np.linspace(-.03, .93, 24), lambda t, a: .0215 + .010 * smooth(.6, .9, t) + .004 * np.sin(t * 40 + a), reach=.035, seam=.16); M.add('mailsleeve_' + s, P, MAIL, lambda h, w, q, e: rings(h, w, q, e), closed=True, lip=.0015, out=C, density=.8)
        LP = [th + [0, .02, 0], ca, fo]; P, C = M.tube(leg, LP, FRONT, FULL(18), np.linspace(.0, .97, 24), .005, reach=.05, seam=.16); M.add('hose_' + s, P, CLOTH, lambda h, w, q, e: woven(h, w, q, e, (.10, .10, .105)), closed=True, lip=0, out=C, density=.5)
        kn = np.linalg.norm(ca - LP[0]) / (np.linalg.norm(ca - LP[0]) + np.linalg.norm(fo - ca)); P, C = M.tube(shin, LP, FRONT, FULL(18), np.linspace(kn + .13, 1.075, 13), lambda t, a: .010 + .012 * smooth(.95, 1.07, t) + .006 * smooth(kn + .17, kn + .13, t) + .0025 * np.sin(t * 120 + a), reach=.05, seam=.16); M.add('boot_' + s, P, LEATHER, lambda h, w, q, e: hide(h, w, q, e, (.06, .045, .036), .0022), closed=True, lip=.003, out=C, density=.6)
        # ---- plate for the arm ----
        ang = FULL(20); gold = lambda w0: (lambda X, Y: ((Y < w0) & (Y > .012)).astype(float) * 1.)
        P, C = M.tube(arm, path, FRONT, ang, np.linspace(ea * .30, ea * .80, 9), .021, reach=.05, seam=.3); M.add('rerebrace_' + s, P, PLATE, lambda h, w, q, e: steel(h, w, q, e, rim=(1, 1, 0, 0), rivets=[(x, y) for x in (.03, .16, .29) for y in (.018, h * q[1] - .018)]), 'upperarm_' + s, closed=True, out=C)
        P, C = M.tube(fore, path, FRONT, ang, np.linspace(ea + (1 - ea) * .20, ea + (1 - ea) * .86, 11), lambda t, a: .017 + .005 * smooth(ea + (1 - ea) * .80, ea + (1 - ea) * .86, t), reach=.05, seam=.3); M.add('vambrace_' + s, P, PLATE, lambda h, w, q, e: steel(h, w, q, e, rim=(1, 1, 0, 0), ridges=lambda X, Y: .0016 * bell(((X / .055) % 1 - .5) * .055, .003) * smooth(.02, .05, Y), rivets=[(x, h * q[1] - .02) for x in np.arange(.02, .3, .04)]), 'lowerarm_' + s, closed=True, out=C)
        # The elbow cup covers the point of the elbow and the outside; the inside of the joint stays open
        el = lo; din = unit(unit(ha - lo) + unit(up - lo)); point = -din; ax = unit(ha - up); sd = np.cross(ax, point); g, v = np.meshgrid(np.linspace(-1.75, 1.75, 17), np.linspace(-1, 1, 11)); r = .058 + .010 * bell(g, .5) * bell(v, .5); fan = .030 * smooth(1.0, 1.75, g * (np.dot(sd, out_) > 0) + -g * (np.dot(sd, out_) <= 0)) * np.cos(v * 1.2); P = el + ax * (v * .072 * (1 - .25 * np.abs(g) / 1.75))[..., None] + ((r + fan) * np.cos(v * .85))[..., None] * (np.cos(g)[..., None] * point + np.sin(g)[..., None] * sd); M.add('couter_' + s, P, PLATE, lambda h, w, q, e: steel(h, w, q, e, ridges=lambda X, Y: .002 * bell(Y - h * q[1] / 2, .004) + .0012 * bell(np.abs(Y - h * q[1] / 2) - .022, .003), rivets=[(.02, .02), (w * q[0] - .02, .02), (.02, h * q[1] - .02), (w * q[0] - .02, h * q[1] - .02)]), {'upperarm_' + s: .45, 'lowerarm_' + s: .55}, out=el)
        # The shoulder: overlapping bands over the top and outside, open in the armpit
        sh = up + np.array([-.012 * sx, .004, 0]); ad = unit(lo - up); f = unit(FRONT - ad * (FRONT @ ad)); u_ = unit(np.cross(f, ad) * 1.); u_ = u_ * np.sign(u_[1] + 1e-9)
        lift = unit(u_ + np.array([sx * .35, 0, 0]))
        for i, (v0, v1, r0, r1, wb) in enumerate([(-.115, .055, .112, .160, .30), (.034, .092, .162, .154, .55), (.072, .130, .155, .143, .75), (.110, .168, .144, .128, .92), (.150, .205, .124, .108, 1.)]):
            g, v = np.meshgrid(np.linspace(-2.05, 2.05, 23), np.linspace(0, 1, 11 if i == 0 else 4)); r = r0 + (r1 - r0) * np.sin(v * 1.35) / np.sin(1.35) if i == 0 else r0 + (r1 - r0) * v; r = r * (1 + .06 * bell(g, .5)) * (1 + .10 * smooth(.7, 1.6, np.abs(g)) * (i == 0)); collar = .034 * smooth(.30, 0, v) * np.cos(g).clip(0) ** .6 * (i == 0); P = sh + ad * (v0 + (v1 - v0) * v - collar * .15)[..., None] + (r + collar)[..., None] * (np.cos(g)[..., None] * u_ + np.sin(g)[..., None] * f); w0 = 0
            M.add('pauldron_' + s, P, PLATE, lambda h, w, q, e, i=i: steel(h, w, q, e, rivets=[(x, h * q[1] - .013) for x in np.linspace(.03, w * q[0] - .03, 7)], band=(lambda X, Y: ((Y > h * q[1] - .034) & (Y < h * q[1] - .024)).astype(float)) if i in (0, 4) else None, ridges=(lambda X, Y: .0045 * bell(X - w * q[0] / 2, .006) + .0022 * bell(np.abs(X - w * q[0] / 2) - .05, .004) + .0022 * bell(np.abs(X - w * q[0] / 2) - .10, .004)) if i == 0 else (lambda X, Y: .003 * bell(X - w * q[0] / 2, .005))), {'clavicle_' + s: 1 - wb, 'upperarm_' + s: wb}, out=sh - u_ * .02)
        # Gauntlet: a flared cuff, a plate on the back of the hand and one across the knuckles
        P, C = M.tube(b.of('lowerarm_' + s, 'hand_' + s, least=.5), [lo, ha], FRONT, ang, np.linspace(.50, 1.02, 9), lambda t, a: .013 + .044 * smooth(.95, .50, t) ** 1.3, reach=.04, seam=.3); M.add('gauntlet_' + s, P, PLATE, lambda h, w, q, e: steel(h, w, q, e, rim=(1, 1, 0, 0), ridges=lambda X, Y: .0012 * bell(((X / .03) % 1 - .5) * .03, .002), rivets=[(x, .016) for x in np.arange(.02, .5, .045)]), {'lowerarm_' + s: .5, 'hand_' + s: .5}, closed=True, out=C)
        G, axis, along, palm = d['grip_' + s], unit(d['axis_' + s]), unit(d['along_' + s]), unit(d['palm_' + s]); K = b.of('hand_' + s, least=.6); rel = K - ha; back = palm if ((rel @ palm) > 0).mean() < .5 else -palm; hx, hy, hz = rel @ along, rel @ axis, rel @ back
        def shell(x0, x1, n, pad, half): # drapes a sheet over the back of the hand
            g, v = np.meshgrid(np.linspace(-half, half, 9), np.linspace(x0, x1, n)); z = np.zeros_like(g)
            for i in np.ndindex(g.shape): k = np.exp(-((hx - v[i]) / .012) ** 2 - ((hy - g[i]) / .012) ** 2) * (hz > -.02); z[i] = (np.where(k > .05, hz, -9)).max()
            z = np.where(z < -5, np.nan, z); m = np.nanmedian(z, 1, keepdims=True); z = np.where(np.isnan(z), m - .012, z); z = gaussian_filter(z, (1, 1.2)); return ha + v[..., None] * along + g[..., None] * axis + (z + pad - .10 * g ** 2 / .05)[..., None] * back
        M.add('gauntlet_' + s, shell(.005, .098, 8, .009, .046), PLATE, lambda h, w, q, e: steel(h, w, q, e, ridges=lambda X, Y: .0016 * bell(((X / (w * q[0] / 4)) % 1 - .5) * w * q[0] / 4, .003), rivets=[(.012, .015), (w * q[0] - .012, .015)]), 'hand_' + s, out=ha - back * .05)
        # every finger wears its own row of small plates: the outside of the hand, pushed out and cut into bands
        co, vi, tri = d['body_co'], d['body_vi'], d['body_tri']; T = vi[tri[M.hands[s]]]; mids = co[T].mean(1); nn = np.zeros_like(co); fn = np.cross(co[T[:, 1]] - co[T[:, 0]], co[T[:, 2]] - co[T[:, 0]]); [np.add.at(nn, T[:, i], fn) for i in range(3)]; nn = unit(nn); fn = unit(fn); outw = unit(mids - G - ((mids - G) @ axis)[:, None] * axis); names_ = list(d['body_names']); th = sum(d['body_w'][:, names_.index(f'thumb_0{k}_{s}')] for k in (2, 3))[T].mean(1) > .5; okf = ((fn * outw).sum(1) > np.where(th, .12, .30)) & (np.abs((mids - G) @ axis) < np.where(th, .1, .062)) & ((((mids - ha) @ along) > .07) | th); T = T[okf]
        if len(T): V, inv = np.unique(T, return_inverse=True); rel2 = co[V] - G; an = np.arctan2(rel2 @ back, rel2 @ along); u1 = (rel2 @ axis + .07) / .17; v1 = (an + 3.0) / 4.9; saw = (np.mod(an / .42, 1)) * .0035; pos = co[V] + nn[V] * (.0045 + saw)[:, None]; seed = M.seed = M.seed + 7; st = (.14 / 150, .20 / 200); slot = M.atlas.ask(.14, .2, lambda box, seed=seed: M.atlas.put(box, *steel(box[3], box[2], (.17 / box[2], .25 / box[3]), seed, rim=(0, 0, 0, 0), ridges=lambda X, Y: -.0016 * bell(((Y / .022) % 1 - .5) * .022, .0016) - .0014 * bell(((X / .0235 + .5) % 1 - .5) * .0235, .0016)), (.17 / box[2], .25 / box[3]))); M.push('gauntlet_' + s, pos, nn[V], np.column_stack([u1, v1]).clip(0, 1), inv.reshape(-1, 3), PLATE, M.hang(pos, 'hand_' + s, None), slot)
        # ---- plate for the leg ----
        fa = np.linspace(-1.95, 1.95, 17); ringsv = np.linspace; P, C = M.tube(leg, LP, unit(FRONT + out_ * .35), fa, np.linspace(kn * .27, kn * .87, 10), .017, reach=.06, seam=.3); M.add('cuisse_' + s, P, PLATE, lambda h, w, q, e: steel(h, w, q, e, ridges=lambda X, Y: .002 * bell(X - w * q[0] / 2, .004), rivets=[(x, .018) for x in np.arange(.03, .4, .06)]), 'thigh_' + s, out=C)
        g, v = np.meshgrid(np.linspace(-1.65, 1.65, 17), np.linspace(-1, 1, 11)); down = unit(fo - LP[0]); fr = unit(FRONT - down * (FRONT @ down)); sd = np.cross(down, fr); kr = np.percentile(np.abs((shin - ca) @ fr)[np.abs((shin - ca) @ down) < .05], 90); r = kr + .020 + .010 * bell(g, .45) * bell(v, .5); fan = .034 * smooth(.95, 1.65, g * np.sign(sd @ out_)) * np.cos(v * 1.25); P = ca + down * (v * .088 * (1 - .3 * np.abs(g) / 1.65))[..., None] + ((r + fan) * np.cos(v * .7))[..., None] * (np.cos(g)[..., None] * fr + np.sin(g)[..., None] * sd); M.add('poleyn_' + s, P, PLATE, lambda h, w, q, e: steel(h, w, q, e, ridges=lambda X, Y: .0022 * bell(Y - h * q[1] / 2, .004) + .0012 * bell(np.abs(Y - h * q[1] / 2) - .026, .003), rivets=[(.025, h * q[1] / 2), (w * q[0] - .025, h * q[1] / 2)]), {'thigh_' + s: .5, 'calf_' + s: .5}, out=ca)
        P, C = M.tube(shin, LP, FRONT, ang, np.linspace(kn + (1 - kn) * .20, kn + (1 - kn) * .95, 12), lambda t, a: .0195 + .004 * bell(a, .12) + .006 * smooth(kn + (1 - kn) * .88, kn + (1 - kn) * .95, t), reach=.05, seam=.25); M.add('greave_' + s, P, PLATE, lambda h, w, q, e: steel(h, w, q, e, rim=(1, 1, 0, 0), rivets=[(x, h * q[1] - .018) for x in np.arange(.03, .36, .055)]), 'calf_' + s, closed=True, out=C)
        sho = d['shoes_co']; sho = sho[sho[:, 0] * sx > 0]; toe = sho[:, 2].max(); heel = fo[2]; cx = sho[:, 0].mean()
        for i in range(5): z0, z1 = heel + (toe - heel) * (.02 + i * .19), heel + (toe - heel) * (.02 + i * .19 + .235); g, v = np.meshgrid(np.linspace(-1.5, 1.5, 11), np.linspace(z0, z1, 3)); near = lambda z: sho[np.abs(sho[:, 2] - z) < .022]; hi = np.array([[near(z)[:, 1].max() for z in r_] for r_ in v]); wd = np.array([[np.ptp(near(z)[:, 0]) / 2 for z in r_] for r_ in v]); cc = np.array([[near(z)[:, 0].mean() for z in r_] for r_ in v]); hi = np.minimum(hi, .125 + .0 * v); P = np.stack([cc + (wd + .007) * np.sin(g) / 1., .018 + (hi - .012 + .006 * (1 - i * .1)) * np.clip(np.cos(g), .02, 1) ** .55, v + 0 * g], -1); M.add('sabaton_' + s, P, PLATE, lambda h, w, q, e: steel(h, w, q, e, rim=(1, 1, 1, 1)), 'foot_' + s, out=np.array([cx, .0, (z0 + z1) / 2]))
    # ---- the body armour ----
    wy = at['spine_02'][1] - .03; cy = neck - .025; L2 = [mid(y) for y in np.linspace(wy, cy, 20)]
    def bulge(t, a): y = wy + t * (cy - wy); f = np.cos(a); return .030 + .030 * np.clip(f, 0, 1) ** 1.3 * bell(y - neck + .30, .13) + .016 * bell(a, .16) * smooth(cy, cy - .10, y) + .010 * smooth(wy + .03, wy, y) - .004 * smooth(neck - .44, neck - .54, y)
    P, C = M.tube(torso[(np.abs(torso[:, 0]) < .23)], L2, FRONT, FULL(44), np.linspace(0, 1, 24), bulge, reach=.07, seam=.22); yy = P[..., 1]; lim = np.interp(yy, [neck - .29, neck - .19, neck - .13, neck], [.36, .235, .19, .10]); P[..., 0] *= np.minimum(1, lim / np.maximum(np.abs(P[..., 0]), 1e-6)); qm = (P[:-1, :-1] + P[1:, 1:]) / 2; hole = (np.abs(qm[..., 0]) > .16) & (np.hypot((qm[..., 1] - at['upperarm_l'][1]) * .95, qm[..., 2] - at['upperarm_l'][2]) < .092); LX = lambda h, w, q: w * q[0]
    def breast(h, w, q, e): X0 = w * q[0] / 2; T = h * q[1]; return steel(h, w, q, e, rim=(1, 1, 0, 0), ridges=lambda X, Y: sum(.0016 * bell(np.abs(X - X0) - (o + .35 * o * smooth(0, T, Y) * 0 + o * .9 * smooth(T * .85, T * .1, Y)), .0035) for o in (.022, .040, .058)) * smooth(T * .02, T * .12, Y), rivets=[(X0 + i * .045, T - .016) for i in range(-5, 6)] + [(X0 + i * .3, T * .55) for i in (-1, 1)], band=lambda X, Y: ((Y > T - .044) & (Y < T - .026)).astype(float) * (np.abs(X - X0) < .27))
    M.add('cuirass', P[::-1], PLATE, breast, {'spine_03': .8, 'spine_02': .2}, closed=True, keep=~hole[::-1], out=C[::-1])
    fy0 = at['pelvis'][1] - .10; L3 = [mid(y) for y in np.linspace(fy0, wy + .035, 12)]
    for i in range(4): t0, t1 = [(.72, 1.), (.47, .77), (.23, .53), (0., .29)][i]; P, C = M.tube(trunk, L3, FRONT, FULL(40), np.linspace(t0, t1, 4), lambda t, a, i=i: .030 + .017 * (i + (t1 - t) / (t1 - t0) * .7), reach=.06, seam=.22); M.add('fauld', P[::-1], PLATE, lambda h, w, q, e: steel(h, w, q, e, rim=(1, 1, 0, 0), rivets=[(x, .012) for x in np.arange(.03, w * q[0], .085)]), {'pelvis': 1. if i else .7, **({} if i else {'spine_01': .3})}, closed=True, out=C[::-1])
    P, C = M.tube(trunk, L3, FRONT, FULL(36), np.linspace(.80, .93, 3), .046, reach=.06, seam=.22); M.add('belt', P[::-1], LEATHER, lambda h, w, q, e: hide(h, w, q, e, (.075, .045, .03), .0004, lambda X, Y: (np.abs(np.minimum(Y, h * q[1] - Y) - .005) < .0008) & (np.sin(X * 1100) > 0)), {'pelvis': .7, 'spine_01': .3}, closed=True, out=C[::-1])
    P, C = M.tube(trunk, L3, FRONT, np.linspace(-.115, .115, 5), np.linspace(.76, .97, 4), .053, reach=.06, seam=.22); M.add('belt', P[::-1], PLATE, lambda h, w, q, e: steel(h, w, q, e, tone=(.78, .58, .28), ridges=lambda X, Y: -.002 * ((np.abs(X - w * q[0] / 2) < w * q[0] * .3) & (np.abs(Y - h * q[1] / 2) < h * q[1] * .28))), {'pelvis': .7, 'spine_01': .3}, out=C.mean(0))
    for s in 'lr': # plates that hang over the thighs
        sx = 1 if s == 'l' else -1; P, C = M.tube(trunk, L3, FRONT, sx * np.linspace(.42, 1.45, 9), np.linspace(-.52, .10, 8), lambda t, a: .084 + .012 * smooth(.1, -.5, t), reach=.08, seam=.25); M.add('tasset_' + s, P[::-1], PLATE, lambda h, w, q, e: steel(h, w, q, e, ridges=lambda X, Y: .002 * bell(X - w * q[0] / 2, .004), rivets=[(.025, .02), (w * q[0] - .025, .02)]), {'pelvis': .45, 'thigh_' + s: .55}, out=C.mean(0))
    # ---- mail around the neck, a mail skirt, and helmets ----
    hp = d['body_co'][b.known & (b.main == BONES.index('head'))]; hc = np.array([0, (hp[:, 1].min() + hp[:, 1].max()) / 2, (hp[:, 2].min() + hp[:, 2].max()) / 2]); ht = hp[:, 1].max(); chin = at['neck_01'][1] + .085; hw = np.abs(hp[hp[:, 1] > ht - .12][:, 0]).max(); hz = np.ptp(hp[hp[:, 1] > ht - .10][:, 2]) / 2; zc = hp[hp[:, 1] > ht - .10][:, 2].mean() - .002
    def cape(P0): W = np.zeros((len(P0), len(BONES))); k = smooth(neck - .03, chin, P0[:, 1]); W[:, 5] = k * .75; W[:, 4] = k * .25 + (1 - k) * .25; W[:, 3] = (1 - k) * .75; return W
    a = FULL(32); P = np.zeros((12, 33, 3))
    for i, t in enumerate(np.linspace(0, 1, 12)): y = np.interp(t, [0, .45, .75, 1], [chin + .055, neck + .015, neck - .035, neck - .095]); wx = np.interp(t, [0, .3, .5, .75, 1], [hw + .010, .088, .100, .172, .215]); wz = np.interp(t, [0, .3, .5, .75, 1], [hz + .008, .098, .108, .138, .160]); z0 = np.interp(t, [0, .4, 1], [zc, at['neck_01'][2] + .012, at['neck_01'][2] - .006]); P[i] = np.stack([wx * np.sin(a), y - .03 * np.abs(np.sin(a)) ** 2 * smooth(.6, 1, t) + 0 * a, z0 + wz * np.cos(a)], -1)
    M.add('mail', P, MAIL, lambda h, w, s, e: rings(h, w, s, e), closed=True, weigh=cape, lip=.0015, out=P.mean(1))
    # A plated collar that swallows the neck
    a = FULL(36); P = np.zeros((9, 37, 3))
    for i, t in enumerate(np.linspace(0, 1, 9)): y = np.interp(t, [0, .5, 1], [neck + .085, neck + .02, neck - .075]); wx = np.interp(t, [0, .5, .75, 1], [.106, .112, .150, .205]); wz = np.interp(t, [0, .5, .75, 1], [.118, .122, .145, .172]); P[i] = np.stack([wx * np.sin(a), y + .030 * np.cos(a) * (1 - t) - .035 * t * np.cos(a) + 0 * a, at['neck_01'][2] + .004 + wz * np.cos(a)], -1)
    M.add('gorget', P, PLATE, lambda h, w, s, e: steel(h, w, s, e, rim=(1, 1, 0, 0), ridges=lambda X, Y: .003 * bell(X - w * s[0] / 2, .005) + .0025 * bell(Y - h * s[1] * .42, .004), rivets=[(x, h * s[1] - .015) for x in np.arange(.02, w * s[0], .05)], band=lambda X, Y: ((Y > .014) & (Y < .024)).astype(float)), {'spine_03': .7, 'neck_01': .3}, closed=True, out=P.mean(1))
    P, C = M.tube(trunk, line, FRONT, FULL(36), np.linspace(-.02, ty(at['pelvis'][1] + .07), 9), lambda t, g: coat(t, g) + .007, reach=.06, seam=.13); M.add('mailskirt', P[::-1], MAIL, lambda h, w, s, e: rings(h, w, s, e), closed=True, weigh=swing, lip=.0015, out=C[::-1], density=.8)
    def fit(prof, pad): # never tighter than the head inside
        out = []
        for y, w, dz, c in prof:
            k = hp[np.abs(hp[:, 1] - y) < .014]
            if len(k) > 4 and w > .03: lo, hi = min(c - dz, k[:, 2].min() - pad), max(c + dz, min(k[:, 2].max(), hp[np.abs(hp[:, 1] - brow - .03) < .012][:, 2].max()) + pad); c, dz, w = (lo + hi) / 2, (hi - lo) / 2, max(w, np.abs(k[:, 0]).max() + pad if y > brow - .02 else w)
            out.append((y, w, dz, c))
        return out
    def skull(n, m, prof, sz=1.): # prof: [(height above the brow line, half width, half depth, centre z)] from bottom to top
        prof = np.array(prof); t = np.linspace(0, 1, m); k = np.linspace(0, 1, len(prof)); from scipy.interpolate import PchipInterpolator as I; q = I(k, prof)(t); a = FULL(n); return np.stack([q[:, 1:2] * np.sin(a), q[:, 0:1] + 0 * a, q[:, 3:4] + q[:, 2:3] * np.cos(a)], -1), a
    brow = ht - .105; A_, B_ = hw + .010, hz + .012; at0 = lambda dy: np.array([0, brow + dy, zc]); oval = lambda g, A, B: 1 / np.sqrt((np.sin(g) / A) ** 2 + (np.cos(g) / B) ** 2)
    P, a = skull(36, 22, fit([(brow - .125, A_ - .012, B_ - .010, zc), (brow - .05, A_ - .001, B_, zc), (brow + .01, A_, B_, zc - .001), (brow + .06, A_ - .010, B_ - .012, zc - .008), (brow + .105, A_ - .036, B_ - .045, zc - .024), (brow + .145, .026, .032, zc - .046), (brow + .178, .001, .001, zc - .060)], .008)); q = (P[:-1, :-1] + P[1:, 1:]) / 2; am = (a[:-1] + a[1:]) / 2; face = (np.abs(am)[None] < .86) & (q[..., 1] < brow + .022)
    M.add('bascinet', P[::-1], PLATE, lambda h, w, s, e: steel(h, w, s, e, rim=(0, 1, 0, 0), ridges=lambda X, Y: .005 * bell(X - w * s[0] / 2, .005) * (Y < h * s[1] * .75) + .0018 * bell(np.abs(X - w * s[0] / 2) - .035, .003) * (Y < h * s[1] * .55), rivets=[(x, h * s[1] - .014) for x in np.arange(.02, w * s[0], .032)]), 'head', closed=True, keep=~face[::-1], out=at0(0), density=1.1)
    # The face plate: a hard keel down the middle, a narrow slit that slants down to the nose, and a long jaw
    def visor(h, w, s, e):
        X0, T = w * s[0] / 2, h * s[1]; sy = T * .215
        def slit(X, Y): x = np.abs(X - X0); y = Y - (sy + .012 - .17 * x); hh = .0036 + .040 * np.clip(x, 0, .075); k = smooth(hh + .0008, hh - .0004, np.abs(y)) * smooth(.080, .077, x) * smooth(.008, .011, x); return k, .0026 * np.exp(-((np.abs(y) - hh - .0035) / .0024) ** 2) * smooth(.09, .08, x) * smooth(.004, .010, x)
        cuts = lambda X, Y: sum(smooth(.0022, .0014, np.abs(np.abs(X - X0) - (.018 + i * .0125))) * smooth(.030 - i * .003, .027 - i * .003, np.abs(Y - T * (.60 - i * .018))) for i in range(5))
        c, high, g, m = steel(h, w, s, e, slit=slit, rivets=[(.018, T * .16), (w * s[0] - .018, T * .16), (.018, T * .5), (w * s[0] - .018, T * .5)]); Y, X = np.mgrid[0:h, 0:w].astype(float); k = np.clip(cuts((X + .5) * s[0], (Y + .5) * s[1]), 0, 1); return c * (1 - k[..., None]) + .004 * k[..., None], high - .0008 * k, g * (1 - k), m * (1 - k)
    g, v = np.meshgrid(np.linspace(-1.28, 1.28, 29), np.linspace(0, 1, 21)); ag = np.abs(g); y = brow + .040 - .215 * v + .018 * smooth(.6, 1, v) * ag; keel = .046 * np.exp(-ag / .42) * np.interp(v, [0, .15, .5, .8, 1], [.12, .45, 1, .8, .45]); R = oval(g, A_ + .009, B_ + .010) * (1 - .24 * smooth(.45, 1, v) * (1 - .3 * np.cos(g).clip(0))) + keel; M.add('visor', np.stack([R * np.sin(g), y, zc + R * np.cos(g)], -1), PLATE, visor, 'head', out=at0(-.05) - [0, 0, .02], density=1.35)
    # The great helm: a tall iron barrel, flat on top, with a riveted cross over the face
    def barrel(h, w, s, e):
        X0, T = w * s[0] / 2, h * s[1]; sy = T * .40
        def slit(X, Y): x = np.abs(X - X0); y = Y - (sy + .006 - .10 * x); k = smooth(.0048, .0038, np.abs(y)) * smooth(.082, .078, x) * smooth(.010, .013, x); return k, .0010 * np.exp(-((np.abs(y) - .008) / .003) ** 2) * smooth(.09, .08, x)
        cross = lambda X, Y: np.maximum((np.abs(X - X0) < .013 + .010 * smooth(T * .8, T, Y)) * (Y > T * .02), (np.abs(Y - (sy + .006 - .10 * np.abs(X - X0))) < .017) * (np.abs(X - X0) < .125)).astype(float)
        return steel(h, w, s, e, tone=(.40, .40, .41), rim=(1, 1, 0, 0), slit=slit, ridges=lambda X, Y: .0022 * gaussian_filter(cross(X, Y), 1.2) + .002 * bell(Y - T * .30, .003), holes=[(X0 + sg * (.030 + i * .012), T * (.62 + j * .07), .0024) for sg in (-1, 1) for i in range(4) for j in range(4)], rivets=[(X0, T * f_) for f_ in (.1, .22, .55, .7, .85, .95)] + [(X0 + sg * x, sy + .006 - .10 * x) for sg in (-1, 1) for x in (.10, .118)] + [(x, T - .014) for x in np.arange(.02, w * s[0], .04)])
    g = FULL(36); rows = [(-.158, -.006, .030), (-.11, -.002, .024), (-.05, .006, .014), (.000, .010, .008), (.035, .010, .005), (.066, .004, .000), (.094, -.008, -.006)]; P = np.stack([np.stack([oval(g, A_ + a1, B_ + a1) * np.sin(g) + 0, brow + dy - .018 * np.cos(g) * smooth(-.09, -.165, dy) + 0 * g, zc + (oval(g, A_ + a1, B_ + a1) + b1 * np.exp(-np.abs(g) / .4)) * np.cos(g)], -1) for dy, a1, b1 in rows[::-1]]); fine = np.linspace(0, len(rows) - 1, 19); P = np.stack([(P[int(min(f_, len(rows) - 2))] * (1 - (f_ - int(min(f_, len(rows) - 2)))) + P[int(min(f_, len(rows) - 2)) + 1] * (f_ - int(min(f_, len(rows) - 2)))) for f_ in fine]); M.add('greathelm', P, PLATE, barrel, 'head', closed=True, out=at0(0), density=1.1)
    top0 = P[0]; c0 = top0.mean(0) + [0, .022, 0]; M.add('greathelm', np.stack([c0 + (top0 - c0) * k + [0, .010 * (1 - k ** 2) * 0, 0] for k in (.02, .35, .7, .92, 1.)]), PLATE, lambda h, w, s, e: steel(h, w, s, e, tone=(.40, .40, .41), rim=(0, 0, 0, 0), rivets=[(x, h * s[1] - .008) for x in np.arange(.02, w * s[0], .03)]), 'head', closed=True, lip=0, out=at0(0))
    # Spikes around the brow of a champion
    for i in range(9): t = (i - 4) * .42; bx = oval(np.array(t), A_ + .004, B_ + .004); up_ = .10 + .055 * math.cos(t); c = at0(.045) + [bx * math.sin(t), -.012 * abs(t), bx * math.cos(t)]; dr = np.array([math.sin(t), 0, math.cos(t)]); sd = np.array([math.cos(t), 0, -math.sin(t)]); g, v = np.meshgrid(np.linspace(-np.pi, np.pi, 7), np.linspace(0, 1, 6)); r_ = .013 * (1 - v) ** .8 + .0006; P = c + np.stack([v * 0, v * up_, v * 0], -1) + (dr * .018) * (v ** 1.6 * 1.)[..., None] + (np.cos(g) * r_ * 1.35)[..., None] * sd + (np.sin(g) * r_ * .8)[..., None] * dr; M.add('spikes', P, PLATE, lambda h, w, s, e: steel(h, w, s, e, rim=(0, 0, 0, 0)), 'head', closed=True, lip=0, out=P.mean(1), density=.6)
    # ---- long cloth: a tabard front and back, and a cape
    cloth = lambda fold, edge: (lambda h, w, s, e: drape(h, w, s, e, fold, edge)); belt_y = at['pelvis'][1] + .06; knee = at['calf_l'][1]
    for sg in (1, -1):
        u, v = np.meshgrid(np.linspace(-1, 1, 11), np.linspace(0, 1, 16)); hh = belt_y - (knee - .16 + .05 * np.abs(u)); y = belt_y - v * hh; wd = .115 + .055 * v; near = np.interp(y, [knee, at['thigh_l'][1] - .1, at['pelvis'][1], belt_y + .05], [.175, .255, .268, .215]) if sg > 0 else np.interp(y, [knee, at['thigh_l'][1], belt_y + .05], [.165, .262, .235]); z = near + .010 * np.sin(u * 7) * v - .02 * u ** 2; P = np.stack([u * wd, y, mid(belt_y)[2] + sg * z], -1)
        def tab(pos, sg=sg): W = np.zeros((len(pos), len(BONES))); k = smooth(at['pelvis'][1], knee, pos[:, 1]) * .8; l = smooth(-.12, .12, pos[:, 0]); W[:, 0] = 1 - k; W[:, BONES.index('thigh_l')] = k * l; W[:, BONES.index('thigh_r')] = k * (1 - l); return W
        M.add('tabard', P, CLOTH, cloth(.16, True), out=np.array([0, belt_y - .3, 0]), weigh=tab, lip=.002, density=.8)
    u, v = np.meshgrid(np.linspace(-1, 1, 17), np.linspace(0, 1, 22)); y0_ = neck - .045; low = .30; y = y0_ - v * (y0_ - low) - .05 * u ** 2 * smooth(.25, 0, v); wd = .20 + .20 * smooth(0, .35, v) + .10 * v; z = -.150 - .045 * smooth(0, .3, v) - .06 * v + .055 * u ** 2 * (1 - .35 * v) + .016 * np.sin(u * 13) * smooth(.05, .4, v); P = np.stack([u * wd, y, z], -1); c1, c2 = at['cape_1'][1], at['cape_2'][1]
    def hangc(pos): W = np.zeros((len(pos), len(BONES))); a_ = smooth(c1 + .02, c1 - .28, pos[:, 1]); b_ = smooth(c2 + .22, c2 - .22, pos[:, 1]); W[:, 3] = 1 - a_; W[:, BONES.index('cape_1')] = a_ * (1 - b_); W[:, BONES.index('cape_2')] = a_ * b_; return W
    M.add('cape', P, CLOTH, cloth(.11, True), out=np.array([0, 1.1, .3]), weigh=hangc, lip=.002, density=.55)
    k = M.atlas.finish()
    for p in M.parts: x, y, w, h = M.atlas.box[p['slot']]; p['uv'] = np.column_stack([(x + .5 + p['uv'][:, 0] * (w - 1)) / SIZE, 1 - (y + .5 + p['uv'][:, 1] * (h - 1)) / SIZE])
    return b, M


def shade(M, b):
    """How much open sky every point sees when fully dressed: darkens the gaps between plates."""
    P = np.concatenate([p['pos'] for p in M.parts if p['kind'] in (PLATE, CLOTH, LEATHER)]); t = cKDTree(P[::3])
    for p in M.parts:
        o = p['pos'] + p['nor'] * .035; near = np.array([len(x) for x in t.query_ball_point(o, .03)]); n0 = np.median(near) + 1; k = 1 - .45 * np.clip(near / (n0 * 2.2), 0, 1)
        if p['name'].startswith(('coat', 'sleeve', 'hose', 'arm', 'tabard')): d, i = t.query(p['pos'] + p['nor'] * .02, 1); k = k * .92
        p['col'] *= k[:, None]


def main(path, out, name):
    b, M = dress(path); shade(M, b); parts = {}; at = 0; pieces = []; pos, nor, uv, idx, kind, skin, wei, col = [], [], [], [], [], [], [], []
    for p in sorted(M.parts, key=lambda q: q['name']):
        n = sum(len(t) for t in idx) * 3; top = np.argsort(-p['w'], 1)[:, :4]; val = np.take_along_axis(p['w'], top, 1); val = val / val.sum(1, keepdims=True); q = np.floor(val * 255); q[:, 0] += 255 - q.sum(1); pos.append(p['pos']); nor.append(p['nor']); uv.append(p['uv']); idx.append(p['tri'] + at); kind.append(np.full(len(p['pos']), p['kind'])); skin.append(top); wei.append(q); col.append(p['col'][:, 0]); m = len(p['tri']) * 3
        if pieces and pieces[-1]['name'] == p['name']: pieces[-1]['count'] += m
        else: pieces.append({'name': p['name'], 'start': n, 'count': m, 'kind': int(p['kind'])})
        at += len(p['pos'])
    J = {k: np.concatenate(v) for k, v in dict(pos=pos, nor=nor, uv=uv, idx=idx, kind=kind, skin=skin, wei=wei, col=col).items()}; assert at < 65536, at; lo, hi = J['pos'].min(0), J['pos'].max(0); body = b''; head = {'n': at, 'lo': lo.tolist(), 'size': (hi - lo).tolist(), 'pieces': pieces}
    def put(key, a):
        nonlocal body; head[key] = [len(body), int(a.size)]; raw = a.tobytes(); body += raw + b'\0' * (-len(raw) % 4)
    put('pos', np.round((J['pos'] - lo) / (hi - lo) * 65535).astype(np.uint16)); put('uv', np.round(np.clip(J['uv'], 0, 1) * 65535).astype(np.uint16)); put('idx', J['idx'].astype(np.uint16)); put('nor', np.round(J['nor'] * 127).astype(np.int8)); put('skin', J['skin'].astype(np.uint8)); put('wei', J['wei'].astype(np.uint8)); put('kind', J['kind'].astype(np.uint8)); put('col', np.round(np.clip(J['col'], 0, 1) * 255).astype(np.uint8))
    f = lambda v: [round(float(x), 4) for x in v]; head['bones'] = [{'name': n, 'parent': b.parent[n], 'at': f(b.at[n])} for n in BONES]; head['grips'] = {s: {k: f(b.d[k + '_' + s]) for k in ('grip', 'axis', 'along', 'palm')} for s in 'lr'}; head['balls'] = {s: f(b.at['ball_' + s]) for s in 'lr' if b.at['ball_' + s] is not None}
    raw = json.dumps(head, separators=(',', ':')).encode(); raw += b' ' * (-len(raw) % 4); open(f'{out}/{name}.bin', 'wb').write(struct.pack('<I', len(raw)) + raw + body); Image.fromarray(M.atlas.c).save(f'{out}/{name}_c.webp', quality=88, method=4, exact=True); Image.fromarray(M.atlas.n).save(f'{out}/{name}_n.webp', quality=88, method=4); print(name, 'corners', at, 'triangles', len(J['idx']), 'pixels per metre', round(M.atlas.k)); print([(p['name'], p['count'] // 3) for p in pieces])


if __name__ == '__main__': main(*sys.argv[1:4])
