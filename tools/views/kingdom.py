"""The kingdom below the palace. python kingdom.py OUT_FOLDER [width] [samples] [day,dawn,night]"""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

PLAIN, TR, TZ = -235., 24., -17. # the plain; the edge and height of the palace terrace
SKY = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'sky')
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
RIVER = np.array([[2600, 5200], [1900, 3600], [1250, 2300], [900, 1400], [640, 760], [560, 250], [640, -260], [560, -800], [250, -1350], [-60, -1900], [-260, -2700], [-420, -3600]], float)
_t = np.linspace(0, len(RIVER) - 1, 500); from scipy.interpolate import CubicSpline
RIV = CubicSpline(np.arange(len(RIVER)), RIVER)(_t)
from scipy.spatial import cKDTree
_tree = cKDTree(RIV)
# Rings of the city: from, to, height at the inner and outer edge
RINGS = [(38, 112, -48, -78), (128, 250, -112, -144), (262, 440, -176, -206), (452, 930, -224, PLAIN)]
WALLS = [(118, -80, -112, 9, 12), (256, -146, -176, 10, 18), (446, -208, -226, 11, 26), (940, PLAIN, PLAIN, 13, 44)]


def river(x, y): return _tree.query(np.stack([np.ravel(x), np.ravel(y)], -1))[0].reshape(np.shape(x))
def sea(x, y): return smooth(-2300, -2700, y + 500 * noise(x, y, 1900, 40) + 130 * noise(x, y, 420, 41) - .12 * np.abs(x)) # 1 = open water


def ground(x, y):
    x, y = np.asarray(x, float), np.asarray(y, float); r = np.hypot(x, y); az = np.arctan2(x, y)
    h = PLAIN + smooth(900, 2600, r) * (26 * fbm(x, y, 900, 4, 3) + 10) + smooth(1500, 4200, r) * 60 * np.maximum(0, fbm(x, y, 2100, 4, 9))
    # Castle hills
    for cx, cy, R0, H in HILLS: d = np.hypot(x - cx, y - cy); h = h + H * np.exp(-(d / R0) ** 2 * 1.2) * (1 + .12 * noise(x, y, 90, 21))
    # Mountains: highest in the north and west, low hills in the east, open to the sea in the south
    face = .5 + .5 * np.cos(az + .45); face = face ** 1.5; far = smooth(2900, 7600, r + 900 * noise(x, y, 2600, 30)); k = np.maximum(0, fbm(x, y, 4200, 7, 11, True)); h = h + far * (160 + 3300 * k ** 2.1 * (.10 + .95 * face)) * (.12 + .88 * face)
    s = sea(x, y); h = h * (1 - s) + (PLAIN - 22) * s
    v = river(x, y); w = 34 + 26 * smooth(-600, -2600, y); h = h - (1 - smooth(w * .75, w * 1.35, v)) * (h - PLAIN + 9) * (1 - s)
    # The rock the palace stands on
    c = np.full(r.shape, np.nan); inside = r < 945
    if inside.any():
        rr = np.interp(r, [0, TR + .4, TR + 1.2, 33, 38, 112, 116, 124, 128, 250, 254, 258, 262, 440, 444, 448, 452, 930, 945], [TZ, TZ, -36, -45, -48, -78, -80, -110, -112, -144, -146, -174, -176, -206, -208, -223, -224, PLAIN + .3, PLAIN + .3]); rock = ((r > TR + 1) & (r < 38)) | ((r > 112) & (r < 128)) | ((r > 250) & (r < 262)); rr = rr + rock * 1.6 * noise(x, y, 5, 5)
        cut = 1 - smooth(w * .75, w * 1.2, v); rr = rr - (r > 452) * cut * 9; h = np.where(inside, rr, h)
    return h


HILLS = [(-1500, 1650, 330, 210), (1750, -1150, 300, 150), (-1900, -1000, 260, 120), (1350, 2900, 420, 260)]
GATES = np.array([.35, 1.9, 3.35, 5.0])


def mix0(a, b, k): return a + (b - a) * np.clip(k, 0, 1)[..., None]


def terrace(x, y):
    """The palace garden right below the windows: lawns cut by gravel walks around a pool."""
    r, t = np.hypot(x, y), np.arctan2(x, y); u = np.abs((t / (np.pi / 5) + 10.5) % 1 - .5) * np.pi / 5 * r; walk = (u < .9) | (r > TR - 1.9) | (r < TR - 8.2); return np.where(walk[..., None], np.array([.36, .31, .24]) * (1 + .1 * noise(x, y, 1.3, 90)[..., None]), np.array([.055, .10, .022]) * (1 + .25 * noise(x, y, 3.1, 91)[..., None] + .12 * (np.floor(r / 1.4) % 2)[..., None]))


def build():
    stone, wall, roof, lead, gold, tree, water, field, boat, land = [Mesh() for _ in range(10)]
    # ---- land ----
    rows = np.concatenate([np.linspace(0, 40, 160), np.linspace(41, 130, 80), np.linspace(131.5, 460, 150), np.geomspace(463, 15000, 420)]); n = 1100; t = np.linspace(0, 2 * np.pi, n + 1); X, Y = rows[:, None] * np.sin(t), rows[:, None] * np.cos(t); H = ground(X, Y); r = np.hypot(X, Y)
    e = 6 + r * .004; slope = np.hypot(ground(X + e, Y) - H, ground(X, Y + e) - H) / e; up = H - PLAIN; g = noise(X, Y, 160, 50) * .5 + noise(X, Y, 38, 51) * .5
    C = np.array([.115, .165, .045]) * (1 + .3 * g[..., None]); pine = np.array([.045, .085, .035]); rockc = np.array([.30, .28, .25]) * (1 + .25 * noise(X, Y, 60, 52)[..., None]); snow = np.array([.86, .89, .95]); street = mix0(np.array([.17, .15, .125]) * (1 + .2 * g[..., None]), np.array([.07, .10, .03]), smooth(-.05, .25, noise(X, Y, 34, 77)) * smooth(300, 200, r) * smooth(TR, TR + 2, r)); street = np.where((r < TR + .6)[..., None], terrace(X, Y), street)
    mix = lambda a, b, k: a + (b - a) * np.clip(k, 0, 1)[..., None]
    # Fields: a patchwork of strips
    fx, fy = X + 60 * noise(X, Y, 700, 60), Y + 60 * noise(X, Y, 700, 61); a = np.floor(fx / 210) * 1.7 + np.floor(fy / 260) * 2.9; ca, sa = np.cos(a), np.sin(a); strip = np.floor((fx * ca + fy * sa) / 58); k = np.abs(np.sin(strip * 12.9898 + np.floor(fx / 210) * 78.2 + np.floor(fy / 260) * 37.7) * 43758.5) % 1; crops = np.array([[.36, .28, .08], [.17, .24, .05], [.46, .37, .13], [.10, .17, .04], [.25, .17, .08], [.30, .33, .10]])[(k * 6).astype(int) % 6]
    C = mix(C, crops, smooth(1010, 1060, r) * (1 - smooth(3400, 4300, r)) * (slope < .16) * (noise(X, Y, 900, 62) > -.42) * (up < 60)); C = mix(C, pine, smooth(35, 140, up) * smooth(1800, 2600, r) * .9); C = mix(C, rockc, smooth(.55, .95, slope) + smooth(520, 900, up)); C = mix(C, snow, smooth(620, 900, up + 160 * noise(X, Y, 500, 63)) * (1 - smooth(1.1, 1.7, slope)))
    C = np.where((r < 940)[..., None], street, C); C = np.where((((r > TR + .6) & (r < 38)) | ((r > 112) & (r < 128)) | ((r > 250) & (r < 262)) | ((r > 440) & (r < 452)))[..., None], rockc * .9, C); shore = np.maximum(smooth(92, 60, river(X, Y)), (sea(X, Y) > .01) * 1.); C = mix(C, np.array([.30, .25, .16]), (np.abs(up + 3) < 5) * (r > 950) * shore * .8)
    q = lambda M: (M[:-1, :-1] + M[1:, 1:]) / 2; k = int(np.searchsorted(rows, TR + .75)); NEAR['land'].grid(np.stack([X, Y, H], -1)[:k], q(C[:k]).reshape(-1, 3), np.stack([X, Y], -1)[:k] / 3.); land.grid(np.stack([X, Y, H - .4 * (r < TR + .7)], -1), q(C).reshape(-1, 3), np.stack([X, Y], -1) / 3.) # the terrace is a layer of its own
    o = 16000; water.quads([[(-o, -o, PLAIN - 4.5), (o, -o, PLAIN - 4.5), (o, o, PLAIN - 4.5), (-o, o, PLAIN - 4.5)]], np.zeros((4, 2)), (.012, .035, .05))
    # ---- houses along the rings ----
    P = []
    for r0, r1, _, _ in RINGS:
        rr = r0 + 5.5
        while rr < r1 - 5:
            for side in (-1, 1): # back to back, a street on either side
                R0 = rr + side * 4.9; n = int(2 * np.pi * R0 / 8.4); th = (np.arange(n) + R.random(n) * .22) * 2 * np.pi / n; gate = np.min(np.abs((th[:, None] - GATES + np.pi) % (2 * np.pi) - np.pi), 1) * R0; small = np.min(np.abs((th[:, None] - np.arange(0, 2 * np.pi, np.pi / max(4, round(R0 / 28)))[None] + np.pi) % (2 * np.pi) - np.pi), 1) * R0; ok = (gate > 11) & (small > 4.2) & (R.random(n) > .05); P.append(np.stack([th[ok], np.full(ok.sum(), R0), np.full(ok.sum(), side)], -1))
            rr += 27.5
    P = np.concatenate(P); th, R0 = P[:, 0], P[:, 1] + R.normal(0, .5, len(P)); x, y = R0 * np.sin(th), R0 * np.cos(th); ok = river(x, y) > 52
    for sx, sy, sr in SQUARES: ok &= np.hypot(x - sx, y - sy) > sr
    x, y, th, R0 = x[ok], y[ok], th[ok], R0[ok]; n = len(x); rich = R0 < 260; w = R.uniform(6.6, 9.6, n); d = R.uniform(7.8, 9.8, n); h = R.choice([5.6, 8.4, 11.2], n, p=[.3, .5, .2]) * R.uniform(.92, 1.1, n) + rich * 1.6; z = np.minimum(ground(x + 4 * np.sin(th), y + 4 * np.cos(th)), ground(x, y)) - 1.5; a = -th + R.normal(0, .035, n); turn = R.random(n) < .3; a = a + turn * np.pi / 2
    plaster = np.array([[.72, .66, .54], [.78, .74, .66], [.62, .52, .38], [.70, .58, .44], [.58, .56, .52], [.74, .62, .50]])[R.integers(0, 6, n)] * R.uniform(.8, 1.1, (n, 1)); tiles = np.array([[.42, .13, .06], [.48, .18, .08], [.36, .11, .06], [.30, .13, .09], [.13, .16, .22], [.40, .20, .10]])[R.choice(6, n, p=[.28, .26, .18, .1, .08, .1])] * R.uniform(.75, 1.15, (n, 1)); dist = noise(x, y, 170, 80) + .5 * noise(x, y, 60, 81); brown = np.array([[.27, .17, .11], [.22, .15, .11], [.33, .22, .13], [.19, .18, .18], [.36, .19, .11]])[R.integers(0, 5, n)] * R.uniform(.7, 1.2, (n, 1)); slate = np.array([[.12, .15, .19], [.16, .18, .20], [.10, .13, .18]])[R.integers(0, 3, n)] * R.uniform(.75, 1.2, (n, 1)); k = dist + R.normal(0, .3, n); tiles = np.where((k > .32)[:, None], slate, np.where((k < -.12)[:, None], brown, tiles)); tiles[rich] = np.where(R.random((rich.sum(), 1)) < .6, np.array([[.115, .165, .235]]), tiles[rich]) * R.uniform(.85, 1.1, (rich.sum(), 1))
    global HOUSES; HOUSES = cKDTree(np.stack([x, y], -1))
    off = np.stack([R.integers(0, 16, n), R.integers(0, 16, n)], -1).astype(float); wall.boxes(x, y, z, w, d, h + 1.5, a, plaster, top=False, off=off); rh = R.uniform(3.2, 5.2, n) + rich * .8; roof.gables(x, y, z + h + 1.5, w, d, rh, a, tiles); wall.quads(*ends(x, y, z + h + 1.5, w, d, rh, a, off), np.repeat(plaster, 2, 0))
    k = R.random(n) < .7; stone.boxes(x[k] + 1.6 * np.cos(a[k]), y[k] + 1.6 * np.sin(a[k]), z[k] + h[k] + 2, .9, .9, rh[k] + 1.1, a[k], (.33, .24, .19)); print('houses', n)
    k = R.random(n) < .16; roof.gables(x[k] - 1.6 * np.cos(a[k]) + 2 * np.sin(a[k]), y[k] - 1.6 * np.sin(a[k]) - 2 * np.cos(a[k]), z[k] + h[k] + 3.2, 2.2, 2.4, 1.3, a[k] + np.pi / 2, tiles[k] * .9)
    # ---- walls and towers ----
    pale = np.array([.56, .52, .45])
    for rad, zi, zo, wh, count in WALLS:
        n = int(rad * 2 * np.pi / 5); t = (np.arange(n) + .5) * 2 * np.pi / n; gap = np.min(np.abs((t[:, None] - GATES + np.pi) % (2 * np.pi) - np.pi), 1) * rad; dry = river(rad * np.sin(t), rad * np.cos(t)) > 40; k = (gap > 5) & dry; t = t[k]; base = min(zi, zo) - 3; top = max(zi, zo) + wh * .55
        stone.boxes(rad * np.sin(t), rad * np.cos(t), base, 5.15, 3.2, top - base, -t, pale * R.uniform(.92, 1.05, (len(t), 1)), 1 / 4.); m = np.concatenate([t + s * 2 * np.pi / n * .25 for s in (-1, 1)]); stone.boxes((rad + 1.3) * np.sin(m), (rad + 1.3) * np.cos(m), top, 1.35, .6, 1.5, -m, pale * .96, 1 / 4.)
        t = np.arange(count) * 2 * np.pi / count + .11; t = np.concatenate([t, GATES - 9.5 / rad, GATES + 9.5 / rad]); dry = river(rad * np.sin(t), rad * np.cos(t)) > 46; t = t[dry]; T = 4.6 if rad > 200 else 3.6; tx, ty = rad * np.sin(t), rad * np.cos(t); stone.turned(tx, ty, base, [(T * 1.12, 0), (T, 4), (T, top - base + 5), (T * 1.22, top - base + 6.2), (T * 1.22, top - base + 8.4), (T * .9, top - base + 8.4)], pale, 14, 1 / 4.); roof.turned(tx, ty, top + 8.2, [(T * 1.32, 0), (T * .62, 4.6), (0.02, 11.5)], (.105, .16, .235), 14); gold.turned(tx, ty, top + 19.4, [(.02, 0), (.3, .4), (.05, .9), (.03, 3)], (.9, .62, .2), 6)
        gx, gy = rad * np.sin(GATES), rad * np.cos(GATES); stone.boxes(gx, gy, top - 1.5, 15, 5.4, 6.5, -GATES, pale, 1 / 4.); roof.gables(gx, gy, top + 5, 15, 5.4, 5, -GATES, (.105, .16, .235))
    # ---- great buildings ----
    for i, (sx, sy, sr) in enumerate(SQUARES):
        z = float(ground(sx, sy)); a = math.atan2(-sx, sy) * 1 + (0 if i % 2 else .3); f = lambda u, v: (sx + u * math.cos(a) - v * math.sin(a), sy + u * math.sin(a) + v * math.cos(a)); cream = np.array([.70, .65, .56]); blue = (.10, .165, .25); green = (.17, .36, .30)
        if i in (0, 3): # a cathedral
            s = 1.25 if i == 0 else .9; L = lambda *q: [k * s for k in q]
            for (u, v, w, d, h) in [(0, 0, 66, 15, 27), (8, 0, 14, 44, 27), (0, 0, 60, 29, 13)]: p = f(u * s, v * s); wall.boxes(*p, z - 2, w * s, d * s, h * s, a, cream, 1 / 4.); roof.gables(*p, z - 2 + h * s, w * s, d * s, (12 if h > 20 else 5) * s, a if w > d else a + math.pi / 2, blue) if w > d else roof.gables(*p, z - 2 + h * s, d * s, w * s, 12 * s, a + math.pi / 2, blue)
            for v in (-9, 9): p = f(-34 * s, v * s); stone.boxes(*p, z - 2, 10 * s, 10 * s, 52 * s, a, cream, 1 / 4.); roof.turned(*p, z - 2 + 52 * s, [(6.4 * s, 0), (3 * s, 9 * s), (.05, 32 * s)], blue, 8, turn=a + math.pi / 8); gold.turned(*p, z + 82 * s, [(.05, 0), (.7, .8), (.1, 1.8), (.05, 5)], (.9, .62, .2), 8)
            p = f(8 * s, 0); stone.turned(*p, z + 22 * s, [(6 * s, 0), (6 * s, 18 * s), (7 * s, 19 * s)], cream, 8, 1 / 4.); roof.turned(*p, z + 41 * s, [(7 * s, 0), (2.6 * s, 10 * s), (.05, 36 * s)], blue, 8); gold.turned(*p, z + 76 * s, [(.05, 0), (1, 1), (.1, 2.4), (.05, 7)], (.9, .62, .2), 8)
            for u in np.arange(-24, 30, 7.): 
                for v in (-16.5, 16.5): p = f(u * s, v * s); stone.boxes(*p, z - 2, 1.6 * s, 4 * s, 18 * s, a, cream * .95, 1 / 4.); stone.turned(*p, z + 16 * s, [(1. * s, 0), (.03, 6 * s)], cream, 4)
        elif i in (1, 5): # a domed hall
            wall.boxes(*f(0, 0), z - 2, 46, 46, 17, a, cream, 1 / 4.); stone.boxes(*f(0, 0), z + 15, 48, 48, 1.6, a, cream * 1.05, 1 / 4.); stone.turned(*f(0, 0), z + 16, [(16, 0), (16, 11), (17.4, 12)], cream, 24, 1 / 4.); D = [(17 * math.cos(q), 12 + 17 * 1.12 * math.sin(q)) for q in np.linspace(0, 1.45, 9)]; roof.turned(*f(0, 0), z + 16, D, green if i == 1 else (.75, .52, .18), 32); stone.turned(*f(0, 0), z + 46, [(2.4, 0), (2.4, 5), (2.9, 5.6)], cream, 10, 1 / 4.); gold.turned(*f(0, 0), z + 51.6, [(2.9, 0), (1.6, 2.4), (.1, 4), (.06, 8)], (.9, .62, .2), 10)
            for u in (-19, 19):
                for v in (-19, 19): stone.turned(*f(u, v), z + 16, [(3, 0), (3, 13), (3.6, 13.6)], cream, 10, 1 / 4.); roof.turned(*f(u, v), z + 29.6, [(3.6, 0), (2.7, 2.6), (.05, 5.4)], green if i == 1 else (.75, .52, .18), 12)
        else: # market hall with a clock tower
            wall.boxes(*f(4, 0), z - 2, 44, 16, 15, a, cream * .95, 1 / 4.); roof.gables(*f(4, 0), z + 13, 44, 16, 11, a, (.36, .12, .06)); stone.boxes(*f(-20, 0), z - 2, 10, 10, 46, a, cream, 1 / 4.); stone.boxes(*f(-20, 0), z + 44, 12.5, 12.5, 6, a, cream, 1 / 4.); roof.turned(*f(-20, 0), z + 50, [(8.6, 0), (3.4, 7), (.05, 22)], blue, 4, turn=a + math.pi / 4); gold.turned(*f(-20, 0), z + 71, [(.05, 0), (.7, .8), (.05, 4)], (.9, .62, .2), 8)
    # Slim towers all over the city
    n = 62; t, q = R.random(n) * 6.283, 60 + 860 * R.random(n) ** .8; tx, ty = q * np.sin(t), q * np.cos(t); k = river(tx, ty) > 60
    for x0, y0, r0 in zip(tx[k], ty[k], q[k]): z0 = float(ground(x0, y0)) - 2; hh = R.uniform(20, 38); T = R.uniform(2.2, 3.6); stone.turned(x0, y0, z0, [(T, 0), (T, hh), (T * 1.3, hh + 1), (T * 1.3, hh + 3.4)], (.68, .62, .52), 12, 1 / 4.); roof.turned(x0, y0, z0 + hh + 3.4, [(T * 1.5, 0), (T * .6, T * 1.9), (.03, T * 5)], [(.10, .165, .25), (.36, .13, .07), (.17, .36, .30)][R.integers(0, 3)], 12)
    # ---- castles on the hills ----
    for i, (cx, cy, R1, _) in enumerate(HILLS):
        s = [2.1, 1.7, 1.5, 2.4][i]; z = float(ground(cx, cy)); t = np.arange(8) * math.pi / 4; T = np.stack([cx + 44 * s * np.cos(t), cy + 44 * s * np.sin(t)], -1); stone.turned(T[:, 0], T[:, 1], z - 24, [(6 * s, 0), (5.4 * s, 24 + 17 * s), (6.6 * s, 24 + 18.5 * s), (6.6 * s, 24 + 21.5 * s)], pale, 14, 1 / 4.); roof.turned(T[:, 0], T[:, 1], z + 21.5 * s, [(7.4 * s, 0), (.05, 17 * s)], (.12, .17, .28), 14)
        for j in range(8): a0, b0 = T[j], T[(j + 1) % 8]; m = (a0 + b0) / 2; stone.boxes(*m, z - 24, np.hypot(*(b0 - a0)), 4 * s, 24 + 13 * s, math.atan2(*(b0 - a0)[::-1]), pale, 1 / 4.)
        for u, v, w, h in [(0, 0, 22, 44), (15, 9, 12, 60), (-14, 11, 11, 52), (4, -17, 9, 66), (-12, -12, 16, 34)]: wall.boxes(cx + u * s, cy + v * s, z - 3, w * s, w * s, h * s, .3, pale * 1.05, 1 / 4.); roof.turned(cx + u * s, cy + v * s, z - 3 + h * s, [(w * .82 * s, 0), (.05, w * 1.7 * s)], (.12, .17, .28), 4, turn=.3 + math.pi / 4)
    # ---- villages, windmills, bridges, ships ----
    V = []
    for i in range(34):
        q, t = R.uniform(1150, 3900), R.random() * 6.283; vx, vy = q * math.sin(t), q * math.cos(t)
        if ground(vx, vy) > PLAIN + 75 or river(np.array([vx]), np.array([vy]))[0] < 90 or sea(vx, vy) > .02: continue
        n = R.integers(14, 42); V.append(np.stack([vx + R.normal(0, 48, n), vy + R.normal(0, 34, n)], -1)); z = float(ground(vx, vy)); stone.boxes(vx, vy, z - 2, 7, 7, 24, t, (.6, .56, .5), 1 / 4.); roof.turned(vx, vy, z + 22, [(5.6, 0), (.05, 15)], (.12, .16, .24), 4, turn=t + .785); wall.boxes(vx + 12 * math.cos(t), vy + 12 * math.sin(t), z - 2, 20, 9, 11, t, (.6, .56, .5), 1 / 4.); roof.gables(vx + 12 * math.cos(t), vy + 12 * math.sin(t), z + 9, 20, 9, 6, t, (.12, .16, .24))
    V = np.concatenate(V); V = V[(sea(V[:, 0], V[:, 1]) < .01) & (river(V[:, 0], V[:, 1]) > 60)]; n = len(V); z = ground(V[:, 0], V[:, 1]) - 1; a = R.random(n) * 3.14; w, d, h = R.uniform(9, 14, n), R.uniform(7, 9, n), R.uniform(4, 6, n); c = plaster[:n] if n <= len(plaster) else np.tile(plaster, (n // len(plaster) + 1, 1))[:n]; wall.boxes(V[:, 0], V[:, 1], z, w, d, h, a, c, top=False); roof.gables(V[:, 0], V[:, 1], z + h, w, d, 5, a, tiles[:n]); wall.quads(*ends(V[:, 0], V[:, 1], z + h, w, d, np.full(n, 5.), a, np.zeros((n, 2))), np.repeat(c, 2, 0))
    for bx, by in [(560, 250), (640, -260), (566, -790), (900, 1400), (255, -1345)]:
        j = _tree.query([bx, by])[1]; dx, dy = RIV[j + 1] - RIV[j - 1]; a = math.atan2(dy, dx) + math.pi / 2; c, s = RIV[j], 98
        stone.boxes(*c, PLAIN + 1.2, s, 9, 2.6, a, pale, 1 / 4.); 
        for e in (-1, 1): stone.boxes(c[0] - e * 4.2 * math.sin(a), c[1] + e * 4.2 * math.cos(a), PLAIN + 3.8, s, .7, 1.2, a, pale, 1 / 4.)
        for u in np.linspace(-s / 2 + 8, s / 2 - 8, 6): stone.boxes(c[0] + u * math.cos(a), c[1] + u * math.sin(a), PLAIN - 14, 4.4, 11, 15.5, a, pale * .9, 1 / 4.)
    n = 46; t = R.random(n * 6); bx, by = R.uniform(-3200, 2600, n * 6), R.uniform(-6400, -2300, n * 6); k = np.where(sea(bx, by) > .98)[0][:n]
    for x0, y0 in zip(bx[k], by[k]): ship(boat, x0, y0, PLAIN - 4.5, R.uniform(.8, 1.7), R.random() * 6.28)
    for j in R.integers(200, 440, 16): ship(boat, RIV[j][0] + R.uniform(-12, 12), RIV[j][1], PLAIN - 4.5, .6, math.atan2(*(RIV[j + 1] - RIV[j - 1])[::-1]))
    for i in range(14):
        q, t = R.uniform(1000, 2600), R.random() * 6.283; mx, my = q * math.sin(t), q * math.cos(t); z = float(ground(mx, my))
        if river(np.array([mx]), np.array([my]))[0] < 70 or sea(mx, my) > .01: continue
        wall.turned(mx, my, z - 1, [(5, 0), (3.6, 13)], (.8, .77, .7), 12); roof.turned(mx, my, z + 12, [(4.3, 0), (.05, 5)], (.25, .16, .1), 12)
        for b in range(4): g = b * math.pi / 2 + .5; ux, uz = math.cos(g), math.sin(g); p = np.array([mx, my - 5, z + 13]); u, v = np.array([ux, 0, uz]), np.array([-uz, 0, ux]); boat.quads([[p + v * .2, p + u * 12 + v * .2, p + u * 12 + v * 2, p + v * 2]], np.zeros((4, 2)), (.75, .68, .55))
    # ---- trees ----
    n = 210000; q = np.exp(R.uniform(math.log(950), math.log(6200), n)); t = R.random(n) * 6.283; x, y = q * np.sin(t), q * np.cos(t); h = ground(x, y); up = h - PLAIN; wood = noise(x, y, 420, 70) + .6 * noise(x, y, 130, 71) + smooth(20, 120, up) * .9; k = (wood > .32) & (up > 2) & (up < 640) & (sea(x, y) < .01) & (river(x, y) > 58); x, y, h, q = x[k], y[k], h[k], q[k]; s = R.uniform(.75, 1.35, len(x)) * (1 + q / 5200)
    for cx, cy, R1, _ in HILLS: k = np.hypot(x - cx, y - cy) > 130; x, y, h, s = x[k], y[k], h[k], s[k]
    TREES.append(np.stack([x, y, h, s * 1.15, np.where(h - PLAIN > 60, 3, 0)], -1)); print('trees', len(x))
    # Gardens and street trees in the city
    n = 15000; q, t = np.sqrt(R.uniform(40 ** 2, 925 ** 2, n)), R.random(n) * 6.283; x, y = q * np.sin(t), q * np.cos(t); wall_ = np.min([np.abs(q - k) for k in (37, 120, 256, 446)], 0) > 7; k = (river(x, y) > 48) & (noise(x, y, 60, 75) > .02) & wall_; k &= HOUSES.query(np.stack([x, y], -1))[0] > 5.4; TREES.append(np.stack([x[k], y[k], ground(x[k], y[k]) - .4, R.uniform(.8, 1.35, k.sum()), np.where(R.random(k.sum()) < .15, 2, 0)], -1))
    garden(*[NEAR[k] for k in ('stone', 'roof', 'gold', 'water', 'tree')])
    return stone, wall, roof, lead, gold, tree, water, field, boat, land


TREES, HOUSES, LAMP, FLAMES, SHRUBS, NEAR = [], None, Mesh(), [], [], {k: Mesh() for k in ('stone', 'roof', 'gold', 'water', 'tree', 'land')} # NEAR: what stands on the terrace, painted on a second layer


def garden(stone, roof, gold, water, hedge):
    """What stands on the terrace: a balustrade, five slim towers on the rim, box hedges, pools and statues on plinths."""
    pale, z = np.array([.62, .58, .50]), TZ; n = round(TR * 7.6); t = (np.arange(n) + .5) * 2 * np.pi / n; rad = TR - .1; X, Y = rad * np.sin(t), rad * np.cos(t); stone.boxes(X, Y, z, .86, .42, .22, -t, pale); stone.boxes(X, Y, z + .98, .86, .40, .16, -t, pale)
    t = (np.arange(n * 2) + .5) * np.pi / n; stone.turned(rad * np.sin(t), rad * np.cos(t), z + .2, [(.07, 0), (.12, .2), (.05, .5), (.09, .78)], pale, 7); t = np.arange(30) * 2 * np.pi / 30; stone.boxes(rad * np.sin(t), rad * np.cos(t), z, .62, .62, 1.32, -t, pale); stone.turned(rad * np.sin(t), rad * np.cos(t), z + 1.32, [(.2, 0), (.12, .12), (.34, .5), (.38, .62), (.3, .64)], pale * 1.05, 12)
    for k in range(10): # lanterns on the inner walk
        a = k * math.pi / 5 + .24; x, y = (TR - 2.2) * math.sin(a), (TR - 2.2) * math.cos(a); stone.turned(x, y, z, [(.16, 0), (.07, .3), (.05, 2.2), (.12, 2.3)], (.05, .05, .055), 8); LAMP.turned(x, y, z + 2.32, [(.08, 0), (.2, .12), (.2, .42), (.05, .52)], (.5, .47, .4), 10); stone.turned(x, y, z + 2.8, [(.26, 0), (.03, .22)], (.05, .05, .055), 8); FLAMES.append((x, y, z + 2.95))
    n = round(TR * 4.3); t = (np.arange(n) + .5) * 2 * np.pi / n; stone.boxes((TR + .7) * np.sin(t), (TR + .7) * np.cos(t), -52, 1.5, 1.4, 52 + TZ - .1, -t, pale * .82, 1 / 4.)
    for a in (.62, 1.9, 3.3, 4.45, 5.6):
        x, y = (TR + 1.2) * math.sin(a), (TR + 1.2) * math.cos(a); top = -8.4; stone.turned(x, y, -54, [(2.4, 0), (1.75, 6), (1.75, 54 + top - 1.4), (2.15, 54 + top - .4), (2.15, 54 + top + .9), (1.9, 54 + top + .9)], pale, 28, 1 / 4.); roof.turned(x, y, top + .8, [(2.4, 0), (1.75, 1.3), (.75, 4.6), (.04, 8.4)], (.105, .16, .235), 28); gold.turned(x, y, top + 9.1, [(.04, 0), (.18, .25), (.04, .6), (.02, 1.9)], (.9, .62, .2), 10)
        for k in range(6): b = a + k * math.pi / 3; LAMP.boxes(x + 1.72 * math.sin(b), y + 1.72 * math.cos(b), top - 5, .4, .2, 1.4, -b, (.05, .055, .07))
    for k in range(10): # hedges around the lawns, with a small tree or a fountain in every one
        a = (k + .5) * math.pi / 5; m, w = TR - 5.1, 5.9
        for e in (-1, 1): off = e * (m * math.pi / 10 - 1.35); x, y = m * math.sin(a) + off * math.cos(a), m * math.cos(a) - off * math.sin(a); H_ = np.arange(-w / 2 + .2, w / 2, .36); hx, hy = x + H_ * math.sin(a + e * math.pi / 10), y + H_ * math.cos(a + e * math.pi / 10); hedge.boxes(x, y, z, .55, w, .62, -a - e * math.pi / 10, (.022, .05, .014), .9); SHRUBS.append(np.stack([hx, hy, 0 * hx + z + .32, 0 * hx + .15, 0 * hx + 5], -1))
        x, y = m * math.sin(a), m * math.cos(a)
        if k % 2: stone.turned(x, y, z, [(1.7, 0), (1.7, .5), (1.5, .55), (1.5, .3)], pale, 32); water.quads([[(x - 1.1, y - 1.1, z + .36), (x + 1.1, y - 1.1, z + .36), (x + 1.1, y + 1.1, z + .36), (x - 1.1, y + 1.1, z + .36)]], np.zeros((4, 2)), (.02, .05, .06)); stone.turned(x, y, z, [(.4, 0), (.22, .5), (.18, 1.3), (.8, 1.7), (.85, 1.8), (.15, 1.76), (.12, 2.4), (.4, 2.6), (.05, 2.75)], pale, 20)
        else: SHRUBS.append(np.array([[x, y, z, .72, k % 4 / 2 * 2]]))


def forest():
    """Real scanned trees on every point: broad ones, a young one, and firs."""
    kinds = [scanned('island_tree_01', 'island_tree_01_LOD1')['island_tree_01_LOD1'], scanned('tree_small_02', 'tree_small_02_LOD1')['tree_small_02_LOD1'], scanned('island_tree_02', 'island_tree_02_LOD1')['island_tree_02_LOD1']]; f = scanned('fir_sapling_medium', 'fir_sapling_medium_a_LOD1', 'fir_sapling_medium_b_LOD1'); kinds += [f['fir_sapling_medium_a_LOD1'], f['fir_sapling_medium_b_LOD1'], scanned('island_tree_02', 'island_tree_02_LOD1')['island_tree_02_LOD1']]
    out = []
    for name, T in (('trees', TREES), ('shrubs', SHRUBS)): out.append(plant(name, kinds, np.concatenate(T)))
    return out[1]


def plant(name, kinds, T):
    big = np.array([1.75, 1.7, 2.1, 1.35, 1.1, 1.])[T[:, 4].astype(int)]; k = T[:, 4].astype(int); k = np.where((k == 0) & (R.random(len(T)) < .4), 2, k); return strew(name, kinds, T[:, :3], T[:, 3] * big, R.random(len(T)) * 6.283, k)


def ends(x, y, z, w, d, h, a, off):
    ca, sa = np.cos(a), np.sin(a); out, uv = [], []
    for s in (-1, 1): at = lambda v, t: np.stack([x + s * w / 2 * ca - v * d / 2 * sa, y + s * w / 2 * sa + v * d / 2 * ca, z + t * h], -1); out.append(np.stack([at(-s, 0), at(s, 0), at(0, 1), at(0, 1)], 1)); o = np.zeros(len(x)); U = np.round(d / 3); uv.append(np.stack([np.stack([o, o], -1), np.stack([U, o], -1), np.stack([U / 2, o + 1.2], -1), np.stack([U / 2, o + 1.2], -1)], 1) + off[:, None])
    return np.stack(out, 1).reshape(-1, 4, 3), np.stack(uv, 1).reshape(-1, 4, 2)


def blobs(m, x, y, z, s, c):
    """Trees: a lumpy crown of eight sides and three rows, rather round or rather pointed."""
    n = len(x); g = 6; t = np.arange(g + 1) * 2 * np.pi / g; tall = R.random(n) < .45; prof = np.where(tall[:, None, None], np.array([[.9, .8], [2.7, 2.4], [1.7, 7], [.02, 12.5]]), np.array([[1.4, 1.6], [3.7, 4], [3.1, 7.2], [.05, 9.4]])) * s[:, None, None]; j = R.uniform(.82, 1.18, (n, 4, g)); j = np.concatenate([j, j[:, :, :1]], 2)
    P = np.stack([x[:, None, None] + prof[:, :, :1] * j * np.cos(t), y[:, None, None] + prof[:, :, :1] * j * np.sin(t), z[:, None, None] + prof[:, :, 1:] * np.ones(g + 1)], -1)
    for i in range(3): m.quads(np.stack([P[:, i, :-1], P[:, i, 1:], P[:, i + 1, 1:], P[:, i + 1, :-1]], 2).reshape(-1, 4, 3), np.zeros((4, 2)), np.repeat(c * [.7, 1, 1.25][i], g, 0))


def ship(m, x, y, z, s, a):
    ca, sa = math.cos(a), math.sin(a); at = lambda u, v, h: (x + (u * ca - v * sa) * s, y + (u * sa + v * ca) * s, z + h * s); wood, sail = (.16, .09, .05), (.82, .78, .68)
    for v in (-1, 1): m.quads([[at(-12, 3 * v, 5), at(9, 3.4 * v, 4), at(8, 2 * v, 0), at(-11, 2 * v, 0)], [at(9, 3.4 * v, 4), at(17, 0, 5.5), at(14, 0, 0), at(8, 2 * v, 0)]], np.zeros((4, 2)), wood)
    m.quads([[at(-12, -3, 5), at(-12, 3, 5), at(-11, 2, 0), at(-11, -2, 0)], [at(-12, -3, 4.4), at(9, -3.4, 3.6), at(9, 3.4, 3.6), at(-12, 3, 4.4)]], np.zeros((4, 2)), wood)
    for u, h, w in [(-6, 20, 6), (3, 25, 7.5), (11, 17, 5)]: m.quads([[at(u - .2, 0, 3), at(u + .2, 0, 3), at(u + .2, 0, h + 2), at(u - .2, 0, h + 2)], [at(u, -w, 7), at(u, w, 7), at(u + 1.6, w * .8, h * .6), at(u + 1.6, -w * .8, h * .6)], [at(u, -w * .75, h * .62), at(u, w * .75, h * .62), at(u + 1, w * .5, h), at(u + 1, -w * .5, h)]], np.zeros((4, 2)), sail)


SQUARES = [(-205 * math.sin(1.05) - 8, 330 * math.cos(1.05) + 12, 47), (330, 118, 42), (120, -330, 36), (-560, -330, 44), (-330, 560, 38), (395, 560, 42), (-90, 185, 26), (170, 60, 24)]


def faces():
    """Pictures: a wall with windows and timber, what glows in it at night, roof tiles and stone blocks. One window bay is 3 m wide and 3 m high."""
    n = 48; G = 16; A = np.ones((G * n, G * n, 3), np.float32) * .95; E = np.zeros_like(A); rr = np.random.default_rng(3); v, u = np.mgrid[0:n, 0:n] / n; v = 1 - v
    for j in range(G):
        for i in range(G):
            c = A[j * n:(j + 1) * n, i * n:(i + 1) * n]; e = E[j * n:(j + 1) * n, i * n:(i + 1) * n]; w0, w1, h0, h1 = .31, .69, .3, .8; fr = (u > w0 - .06) & (u < w1 + .06) & (v > h0 - .08) & (v < h1 + .05); gl = (u > w0) & (u < w1) & (v > h0) & (v < h1) & (np.abs(u - .5) > .018) & (np.abs(v - .57) > .015); sh = ((u > .12) & (u < .25) | (u > .75) & (u < .88)) & (v > h0) & (v < h1)
            c[(v < .05)] *= .45; kind = i % 4
            if (i // 4 + j // 5) % 2: beam = (np.abs(u - .04) < .035) | (np.abs(v - .94) < .035) | (np.abs((u - .5) * 1.4 - (v - .5)) < .035) * (np.abs(u - .5) > .27); c[beam] = [.22, .14, .09]
            c[fr] = [.82, .78, .7]; c[gl] = [.05, .06, .08]; c[sh] = [[.28, .36, .30], [.30, .22, .16], [.24, .30, .42], [.5, .46, .4]][(i // 4) % 4] if kind != 3 else c[sh]
            if rr.random() < .42: e[gl] = np.array([1, .58, .22]) * rr.uniform(.35, 1.2)
    t = 128; y, x = np.mgrid[0:t, 0:t] / t; row = np.floor(y * 8); k = (y * 8) % 1; cu = np.abs(((x * 8 + (row % 2) * .5) % 1) - .5) * 2; T = (.62 + .5 * k) * (1 - .35 * (cu > .86)); T = np.repeat(T[..., None], 3, 2)
    row = np.floor(y * 6); q = np.random.default_rng(5).random((6, 8)); X = (x * 4 + (row % 2) * .5); B = .8 + .3 * q[row.astype(int), np.floor(X).astype(int) % 4]; B = B * np.where((np.abs((X % 1) - .5) > .47) | (np.abs((y * 6) % 1 - .5) > .45), .62, 1); B = np.repeat(B[..., None], 3, 2)
    return A, E, T.astype(np.float32), B.astype(np.float32)


def main(out, width=1536, samples=16, times=('day', 'dawn', 'night')):
    bpy.ops.wm.read_factory_settings(use_empty=True); from PIL import Image; os.makedirs(out, exist_ok=True); M = build(); A, E, T, B = faces(); pa, pe, pt, pb = picture('walls', A), picture('glow', E), picture('tiles', T), picture('blocks', B)
    mats = [material('stone', image=linear_picture('blocks', photo('castle_brick_07')), bump=.5, gain=2, scale=1.4), material('wall', image=pa, scale=1 / 16., glow=(pe, 1, 1)), material('roof', .7, image=linear_picture('tiles', photo('clay_roof_tiles_02')), scale=1 / 4., bump=.6, gain=2), material('lead'), material('gold', .25, metal=1.), material('tree', .9, noisy=.35, noisy_size=.4, spec=.1), material('water', .06, noisy=0, spec=.5), material('field'), material('boat'), material('land', .95, image=linear_picture('soil', photo('leafy_grass', 0)), bump=.3, gain=2, noisy=.3, noisy_size=.09, spec=.15)]
    for m, t, n in zip(M, mats, ['stone', 'wall', 'roof', 'lead', 'gold', 'tree', 'water', 'field', 'boat', 'land']): m.make(n, t, smooth=n == 'land')
    mats_of = dict(zip(['stone', 'wall', 'roof', 'lead', 'gold', 'tree', 'water', 'field', 'boat', 'land'], mats)); close = [v.make('near_' + k, mats_of[k], smooth=k == 'land') for k, v in NEAR.items()]
    lit = material('lamp', .3, noisy=0); close.append(LAMP.make('lamp', lit)); P_ = lit.node_tree.nodes['Principled BSDF']; P_.inputs['Emission Color'].default_value = (1, .56, .22, 1); lit['glows'] = 1; mats.append(lit); flames = []
    for f in FLAMES: l = bpy.data.lights.new('flame', 'POINT'); l.color = (1, .58, .26); l.shadow_soft_size = .15; o = bpy.data.objects.new('flame', l); o.location = f; bpy.context.scene.collection.objects.link(o); flames.append(l)
    w = mats[6].node_tree; b = w.nodes.new('ShaderNodeBump'); b.inputs['Strength'].default_value = .25; b.inputs['Distance'].default_value = 1.; nn = w.nodes.new('ShaderNodeTexNoise'); nn.inputs['Scale'].default_value = .06; nn.inputs['Detail'].default_value = 6; g = w.nodes.new('ShaderNodeNewGeometry'); w.links.new(g.outputs['Position'], nn.inputs['Vector']); w.links.new(nn.outputs[0], b.inputs['Height']); w.links.new(b.outputs[0], w.nodes['Principled BSDF'].inputs['Normal'])
    close.append(forest()); close = [o for o in close if o]; studio(width, -70, 30, samples)
    # u: where the sun stands in the game's sky picture; high: degrees above the horizon
    for name, (u, high, colour, power, sky, glow) in {'day': (.6, 46, (1, .93, .82), 4.6, 1.0, 0), 'dawn': (.625, 13, (1, .60, .34), 4.4, .75, .5), 'night': (.13, 38, (.62, .74, 1), .30, .7, 3.6)}.items():
        if name not in times: continue
        im = np.asarray(Image.open(f'{SKY}/high_{name}.webp').convert('RGB')).astype(np.float32) / 255; im = np.where(im < .04045, im / 12.92, ((im + .055) / 1.055) ** 2.4); H, W = im.shape[:2]; im[505:] = im[495:500].mean((0, 1)) * .35
        # The game looks its sky up by atan(z, x), Blender by its own rule; game x = Blender x, game z = - Blender y
        j, i = np.mgrid[0:256, 0:512]; bu = (i + .5) / 512; az = -(bu - .5) * 2 * np.pi; gx, gz = np.cos(az), -np.sin(az); gu = (np.arctan2(gz, gx) / (2 * np.pi)) % 1; S = im[(j + .5).astype(int) * 4, (gu * W).astype(int) % W]; world(S, sky)
        e, q = math.radians(high), 2 * math.pi * u; L = sun((math.cos(q) * math.cos(e), -math.sin(q) * math.cos(e), math.sin(e)), colour, power, .8)
        for m in mats:
            if m.get('glows'): m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = glow
        for l in flames: l.energy = {'day': 0, 'dawn': 12, 'night': 55}[name]
        for layer in ('', 'near_'): # first the kingdom as if the terrace were not there, then the terrace alone; both still light and shade each other
            for o in bpy.context.scene.objects:
                if o.type == 'MESH': o.visible_camera = (o in close) == bool(layer)
            bpy.context.scene.render.resolution_percentage = 88 if layer else 100; shoot(f'{out}/kingdom_{layer}{name}.exr')
        bpy.data.objects.remove(L); print('done', name, flush=True)


if __name__ == '__main__': a = sys.argv; main(a[1], int(a[2]) if len(a) > 2 else 1536, int(a[3]) if len(a) > 3 else 16, a[4].split(',') if len(a) > 4 else ('day', 'dawn', 'night'))
