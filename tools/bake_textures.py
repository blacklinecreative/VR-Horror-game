"""Blends CC0 Poly Haven surfaces into the asylum's textures.  Usage: bake_textures.py SOURCE_DIR OUT_DIR
Each surface gets two files:  NAME_c.jpg = colour,  NAME_n.jpg = bumps (red, green) + wetness/shine (blue)."""
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

SRC, OUT = sys.argv[1], sys.argv[2]
N = 1024


def load(name, kind, rot=0, shift=(0, 0), size=N):
    im = Image.open(f'{SRC}/{name}_{kind}.jpg').convert('RGB')
    if im.size[0] != im.size[1] and im.size[1] < 900:  # half-height source: stack it
        two = Image.new('RGB', (im.size[0], im.size[1] * 2)); two.paste(im, (0, 0)); two.paste(im, (0, im.size[1])); im = two
    a = np.asarray(im.resize((size, size), Image.LANCZOS), np.float32) / 255
    return np.roll(np.rot90(a, rot), shift, (0, 1))


def surf(name, rot=0, shift=(0, 0)):
    c = load(name, 'Diffuse', rot, shift) * (0.45 + 0.55 * load(name, 'AO', rot, shift)[..., :1])
    n = load(name, 'nor_gl', rot, shift)[..., :2] * 2 - 1
    for _ in range(rot % 4):  # turning the picture turns the bump directions too
        n = np.stack([-n[..., 1], n[..., 0]], -1)
    return c, n, 1 - load(name, 'Rough', rot, shift)[..., 0]


def noise(seed, lo, hi, power=1.6):
    """Seamless cloudy noise, 0 to 1, with detail between `lo` and `hi` cycles per tile."""
    r = np.random.default_rng(seed); f = np.fft.fftfreq(N) * N
    k = np.hypot(*np.meshgrid(f, f)); amp = np.where((k >= lo) & (k <= hi), 1 / np.maximum(k, 1) ** power, 0)
    v = np.fft.ifft2(np.fft.fft2(r.normal(size=(N, N))) * amp).real
    rank = np.argsort(np.argsort(v.ravel())).reshape(N, N) / (N * N)  # flat histogram: a threshold of .2 covers 20%
    return rank.astype(np.float32)


smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
mix = lambda a, b, t: a + (b - a) * (t[..., None] if a.ndim == 3 and t.ndim == 2 else t)
rgb = lambda h: np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)], np.float32)
Y, X = np.mgrid[0:N, 0:N].astype(np.float32) / N  # Y = 0 at the ceiling


def slope(h, k):
    return np.stack([(np.roll(h, 1, 1) - np.roll(h, -1, 1)) * k, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k], -1)


def tint(c, col, keep=0.25):
    """Repaint a surface: keeps its light and dark, swaps its hue."""
    l = c.mean(-1, keepdims=True); l = l / l.mean()
    return np.clip(l * rgb(col), 0, 1) * (1 - keep) + np.clip(c, 0, 1) * keep


def streaks(seed, dens, length):
    r = np.random.default_rng(seed); a = np.zeros((N, N), np.float32)
    for _ in range(dens):
        x, y, w, L = r.integers(N), int(r.beta(0.7, 2.2) * N * 0.8), r.integers(3, 16), int(length * N * r.uniform(0.2, 1))
        fall = np.linspace(1, 0, L) ** 1.4 * r.uniform(0.2, 0.9); rows = (np.arange(L) + y); rows = rows[rows < N]
        prof = np.exp(-np.linspace(-2, 2, w) ** 2); wob = (np.cumsum(r.normal(size=L)) * 0.12).astype(int)
        for i, row in enumerate(rows): cols = (x + wob[i] + np.arange(w)) % N; a[row, cols] = np.maximum(a[row, cols], fall[i] * prof)
    return np.asarray(Image.fromarray((a * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.6)), np.float32) / 255


def save(name, c, n, gloss, size=N, q=84):
    n = np.clip(n, -0.95, 0.95) * 0.5 + 0.5
    Image.fromarray((np.clip(c, 0, 1) * 255).astype(np.uint8)).resize((size, size), Image.LANCZOS).save(f'{OUT}/{name}_c.jpg', quality=q, optimize=True)
    Image.fromarray((np.clip(np.dstack([n, gloss]), 0, 1) * 255).astype(np.uint8)).resize((size, size), Image.LANCZOS).save(f'{OUT}/{name}_n.jpg', quality=82, subsampling=0, optimize=True)


def grime(c, n, g, seed, wall=True, amount=1.0):
    big, fine = noise(seed, 1, 14), noise(seed + 1, 6, 160, 1.1)
    d = smooth(0.45, 1, big) * 0.55 * amount + smooth(0.6, 1, fine) * 0.25 * amount
    if wall:
        d += smooth(0.8, 1.02, Y + (big - 0.5) * 0.12) * 0.75 + smooth(0.2, 0, Y + (big - 0.5) * 0.12) * 0.45
        s = streaks(seed + 2, 90, 0.7); c = mix(c, c * rgb('#5e4526'), s * 0.85); g = g * (1 - s * 0.3) + s * 0.25
    d = np.clip(d, 0, 0.92); return mix(c, c * rgb('#3c3626'), d), n, g * (1 - d * 0.7)


def painted_wall(name, upper, lower, seed, shift):
    plaster, pn, pg = surf('rough_plaster_broken', 0, shift); plaster = tint(plaster, '#8d8573', 0.45)
    paint, an, ag = surf('painted_plaster_wall', 0, shift)
    split = 0.52; below = smooth(split - 0.002, split + 0.002, Y)
    col = mix(tint(paint, upper, 0.1), tint(paint, lower, 0.05), below)
    # Paint has flaked where cloudy noise is high; more at the bottom and top where damp gets in.
    m = noise(seed, 2, 90, 1.35); damp = 0.10 * smooth(0.75, 1, Y) + 0.10 * smooth(0.25, 0, Y)
    bare = smooth(0.83, 0.845, m + damp); curl = smooth(0.79, 0.835, m + damp) * (1 - bare)
    under = smooth(0.91, 0.93, m + damp)  # older coat of paint showing around the bare plaster
    base = mix(tint(paint, '#7d8a78', 0.1), plaster, under)
    c = mix(col, base, bare); c = c * (1 + 0.22 * curl[..., None])
    h = -bare * 1.0 - under * 0.6 + curl * 0.5
    crack = np.abs(noise(seed + 9, 2, 40, 1.8) - 0.5); crack = smooth(0.006, 0.001, crack) * smooth(0.45, 0.7, noise(seed + 10, 1, 5))
    c = c * (1 - 0.7 * crack[..., None]); h = h - crack * 0.8
    n = an * 0.7 + pn * under[..., None] * 0.9 + slope(h, 0.55)
    g = mix(0.30 + ag * 0.25 + below * 0.22, pg * 0.2, bare)
    edge = smooth(split - 0.012, split - 0.008, Y) * smooth(split + 0.012, split + 0.008, Y)  # painted dividing line
    c = mix(c, c * 0.35, edge * (1 - bare)); c, n, g = grime(c, n, g, seed + 3); save(name, c, n, g)


painted_wall('wall_ward', '#b0ab97', '#5f7368', 11, (0, 0))
painted_wall('wall_corridor', '#a09a8a', '#525e68', 47, (300, 410))

# Operating room: glazed tile with some knocked off
c, n, g = surf('long_white_tiles', 1); c = tint(c, '#b3bcae', 0.35)
plaster, pn, _ = surf('damaged_concrete_floor'); pick = np.random.default_rng(5)
rows, cols = 40, 10; gone = pick.random((rows, cols)) < 0.05
for _ in range(5):
    y, x = pick.integers(rows), pick.integers(cols)
    for _ in range(9): gone[(y + pick.integers(-3, 4)) % rows, (x + pick.integers(-1, 2)) % cols] = True
gone = np.asarray(Image.fromarray((gone * 255).astype(np.uint8)).resize((N, N), Image.NEAREST), np.float32) / 255
c = mix(c, tint(plaster, '#6d6656', 0.4), gone); n = mix(n, pn, gone) + slope(-gone, 0.8); g = mix(np.clip(g * 0.5 + 0.45, 0, 1), g * 0.1, gone)
crack = smooth(0.005, 0.001, np.abs(noise(77, 2, 40, 1.8) - 0.5)) * smooth(0.5, 0.7, noise(78, 1, 5)); c *= 1 - 0.75 * crack[..., None]
c, n, g = grime(c, n, g, 81, amount=1.1); save('wall_operating', c, n, g)


def wet(c, n, g, seed, cover):
    p = smooth(1 - cover, 1 - cover + 0.06, noise(seed, 1, 9, 2.2)); return c * (1 - 0.45 * p[..., None]), n * (1 - 0.9 * p[..., None]), mix(g, np.ones_like(g), p)


c, n, g = surf('floor_tiles_06'); c = c * np.where(c.mean(-1, keepdims=True) < 0.46, rgb('#8fa695'), rgb('#e4dcc0')); c, n, g = grime(c, n, 0.25 + g * 0.45, 21, False, 1.3); save('floor_ward', *wet(c, n, g, 22, 0.13))
c, n, g = surf('worn_tile_floor'); c = tint(c * 1.35, '#74786f', 0.4); c, n, g = grime(c, n, 0.2 + g * 0.5, 31, False); save('floor_operating', *wet(c, n, g, 32, 0.2))
c, n, g = surf('damaged_concrete_floor'); c = tint(c * 1.3, '#6b685e', 0.45); c, n, g = grime(c, n, g * 0.4, 41, False, 0.8); save('floor_corridor', *wet(c, n, g, 42, 0.18))

# Suspended ceiling: 60 cm panels, some stained, some fallen
c, n, g = surf('ceiling_interior'); c = tint(c, '#a29d8a', 0.2); r = np.random.default_rng(3); h = np.zeros((N, N), np.float32); P = N // 4
for i in range(4):
    for j in range(4):
        s = np.s_[i * P:(i + 1) * P, j * P:(j + 1) * P]; c[s] *= r.uniform(0.8, 1.08)
        if (i, j) in ((1, 2), (3, 0)): c[s] *= 0.06; n[s] = 0
d = np.minimum(np.minimum(X * 4 % 1, 1 - X * 4 % 1), np.minimum(Y * 4 % 1, 1 - Y * 4 % 1)) / 4 * 2.4  # metres to nearest bar
bar = smooth(0.017, 0.013, d); c = mix(c, np.ones_like(c) * rgb('#77766c'), bar); h += bar * 1.2
t = noise(91, 1, 9, 2.0); ring = np.exp(-((t - 0.8) / 0.02) ** 2); c = mix(c, c * rgb('#6d4a20'), np.clip(ring * 0.9 + smooth(0.8, 0.95, t) * 0.55, 0, 1) * (1 - bar * 0.5))
c, n, g = grime(c, n * 0.3 + slope(h, 0.5), g * 0.25 + bar * 0.3, 92, False); save('ceiling', c, n, g)

# Hospital enamel over rust
paint, an, _ = surf('green_metal_rust'); rust, rn, _ = surf('rusty_metal_04'); m = noise(61, 2, 120, 1.35)
bare = smooth(0.74, 0.76, m); c = mix(tint(paint, '#8c988c', 0.15), rust * rgb('#c9a184'), bare); halo = smooth(0.6, 0.75, m) * (1 - bare)
c = mix(c, c * rgb('#8a5a34'), halo * 0.8); c, n, g = grime(c, an + rn * bare[..., None] + slope(-bare, 0.4), mix(np.full((N, N), 0.72, np.float32), np.full((N, N), 0.22, np.float32), bare), 62, False, 0.7); save('metal', c, n, g)

c, n, g = surf('weathered_planks', 1); c = tint(c * 1.2, '#5f5348', 0.3); c, n, g = grime(c, n * 1.2, g * 0.5, 71, False, 0.9); save('wood', c, n, g)
c, n, g = surf('denim_fabric_05'); fold = noise(55, 1, 10, 2.4); c = tint(c, '#a89f82', 0.1); s = noise(56, 1, 12, 1.9)
c = mix(c, c * rgb('#6b4a26'), smooth(0.62, 0.9, s) * 0.85); c = mix(c, c * rgb('#4a1c14'), smooth(0.95, 0.985, noise(57, 1, 14, 1.8)) * 0.9); c, n, g = grime(c, n * 0.8 + slope(fold, 5), g * 0, 58, False, 0.6); save('cloth', c, n, g, 512)
c, n, g = surf('brown_leather'); c = tint(c, '#3a2c23', 0.25); tear = smooth(0.975, 0.985, noise(65, 5, 200, 1.1)); c = mix(c, np.ones_like(c) * rgb('#5c5342'), tear); c, n, g = grime(c, n + slope(-tear, 0.8), mix(np.full((N, N), 0.5, np.float32), np.zeros((N, N), np.float32), tear), 66, False, 0.8); save('leather', c, n, g, 512)

# Boiler room: sweating brick
c, n, g = surf('worn_brick_wall'); c = tint(c, '#7a5a4a', 0.55); m = smooth(0.8, 0.9, noise(131, 2, 60, 1.5)); c = mix(c, tint(surf('painted_plaster_wall')[0], '#8f897a', 0.1), m * 0.8)
c, n, g = grime(c, n * 1.1, g * 0.5 + 0.05, 132, amount=1.2); save('wall_brick', c, n, g)

# Padded cell: stitched canvas pads, 30 cm each
c, n, g = surf('denim_fabric_05'); c = tint(c, '#b3a88c', 0.1); u, v = X * 8 % 1, Y * 8 % 1; e = np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v))
puff = (np.sin(np.pi * u) * np.sin(np.pi * v)) ** 0.4; wr = noise(141, 4, 60, 1.7); q = np.hypot(np.minimum(u, 1 - u), np.minimum(v, 1 - v))
c = c * (0.3 + 0.7 * smooth(0, 0.1, e))[..., None] * (0.75 + 0.25 * puff)[..., None]; c = mix(c, np.ones_like(c) * rgb('#4a4030'), smooth(0.075, 0.06, q))
c = mix(c, c * rgb('#6b4a26'), smooth(0.7, 0.95, noise(142, 1, 14, 1.8)) * 0.8); rip = smooth(0.955, 0.962, noise(143, 2, 50, 1.5)); c = mix(c, np.ones_like(c) * rgb('#5a5138') * (0.6 + 0.4 * wr[..., None]), rip)
c, n, g = grime(c, n * 0.6 + slope(puff, 9) + slope(wr * (0.4 + 0.6 * smooth(0.3, 0, e)), 3) + slope(-rip, 0.7), np.full((N, N), 0.12, np.float32), 144); save('wall_padded', c, n, g)

# Director's office: rotting wallpaper over dark panelling
paint, an, _ = surf('painted_plaster_wall'); plaster, pn, _ = surf('rough_plaster_broken'); k = 2 * np.pi
d = np.cos(k * 8 * X) * np.cos(k * 6 * Y) + 0.45 * np.cos(k * 16 * X + 2 * np.sin(k * 6 * Y)) + 0.3 * np.cos(k * 24 * Y) * np.cos(k * 8 * X); motif = smooth(0.35, 0.5, d) - 0.6 * smooth(0.95, 1.1, d)
c = mix(tint(paint, '#6e3f38', 0.05), tint(paint, '#9a7a55', 0.05), motif * 0.7); m = noise(151, 2, 60, 1.5) + 0.08 * smooth(0.3, 0, Y); torn = smooth(0.86, 0.865, m); curl = smooth(0.835, 0.86, m) * (1 - torn)
c = mix(c, tint(plaster, '#837a66', 0.4), torn) * (1 + 0.35 * curl[..., None]); n = an * 0.5 + pn * torn[..., None] + slope(curl * 0.8 - torn * 0.6, 0.6); g = np.full((N, N), 0.18, np.float32)
w, wn, wg = surf('dark_wooden_planks', 1); w = tint(w * 1.2, '#4a352a', 0.4); split = 0.6; low = smooth(split - 0.002, split + 0.002, Y); c = mix(c, w, low); n = mix(n, wn, low); g = mix(g, 0.25 + wg * 0.4, low)
rail = smooth(split - 0.02, split - 0.016, Y) * smooth(split + 0.02, split + 0.016, Y); c = mix(c, tint(w, '#33231b', 0.3), rail); n = n + slope(rail, 0.8); c, n, g = grime(c, n, g, 152); save('wall_office', c, n, g)

# The patient's skin: leather grain, bloodless, veined and bruised
_, n, g = surf('brown_leather'); c = np.ones((N, N, 3), np.float32) * rgb('#b9ada0'); m = noise(161, 2, 40, 1.6); c = mix(c, np.ones_like(c) * rgb('#8d8a93'), smooth(0.45, 0.95, m) * 0.7); c = mix(c, np.ones_like(c) * rgb('#7c4a45'), smooth(0.8, 1, noise(162, 3, 60, 1.6)) * 0.6)
q = noise(163, 3, 22, 1.7) + 0.06 * noise(164, 10, 90, 1.4); vein = smooth(0.02, 0.0, np.abs(q - 0.52)) * smooth(0.35, 0.7, noise(165, 2, 12)); c = mix(c, np.ones_like(c) * rgb('#4d5468'), vein * 0.6)
spot = smooth(0.94, 0.97, noise(166, 20, 200, 1.0)); c = mix(c, np.ones_like(c) * rgb('#4a2f28'), spot * 0.6); c = c * (0.8 + 0.4 * noise(167, 8, 300, 1.0))[..., None]
save('skin', np.clip(c, 0, 1), n * 0.8 + slope(vein, 0.35) + slope(spot, 0.3) + slope(noise(168, 6, 60, 1.6), 1.2), np.clip(0.42 + 0.2 * m - 0.2 * spot, 0, 1), 512)

# ---------- marks: 4 x 4 sheet of see-through decals ----------
C = 512; r = np.random.default_rng(8)
cells = []
v1, v2 = noise(101, 3, 200, 1.2)[:C, :C], noise(102, 1, 30, 1.6)[:C, :C]
def shape(draw, blur=1.2, ragged=0.35):
    im = Image.new('L', (C, C), 0); draw(ImageDraw.Draw(im)); a = np.asarray(im.filter(ImageFilter.GaussianBlur(blur)), np.float32) / 255
    return smooth(0.35, 0.6, a * (1 + ragged) - v1 * ragged)
def ink(a, col, vary=0.35): return np.dstack([np.ones((C, C, 1)) * rgb(col) * (1 - vary * v2[..., None]), a])
def blob(d, x, y, R, f=255):
    p = [(x + np.cos(t) * R * r.uniform(0.82, 1.15), y + np.sin(t) * R * r.uniform(0.82, 1.15)) for t in np.linspace(0, 6.283, 22)[:-1]]; d.polygon(p, fill=f)
BLOOD = '#2e0705'
def hand(d):
    blob(d, 256, 236, 62); blob(d, 236, 262, 46); blob(d, 284, 262, 44)
    for x0, y0, x1, y1, w in ((208, 200, 172, 92, 27), (240, 186, 228, 56, 28), (272, 186, 282, 58, 28), (302, 204, 332, 96, 25), (204, 268, 126, 214, 28)):
        d.line((x0, y0, x1, y1), fill=255, width=w); d.ellipse((x1 - w * .55, y1 - w * .6, x1 + w * .55, y1 + w * .6), fill=255)
def drip(d, n, y0, lo, hi, x0=200, x1=310):
    for _ in range(n): x, L, w = r.integers(x0, x1), r.integers(lo, hi), r.integers(3, 8); d.line((x, y0, x + r.integers(-4, 5), y0 + L), fill=235, width=int(w)); d.ellipse((x - w, y0 + L - w, x + w, y0 + L + w), fill=255)
a = shape(lambda d: (hand(d), drip(d, 6, 270, 60, 210)), 1.5, 0.55); cells.append(ink(a * 0.92, BLOOD))
def splat(d):
    for _ in range(170):
        t, q = r.uniform(0, 6.283), r.random() ** 1.7 * 225; R = max(1.5, (1 - q / 235) * 40 * r.random()); x, y = 256 + np.cos(t) * q, 256 + np.sin(t) * q; blob(d, x, y, R)
        if q > 90: d.line((x, y, x + np.cos(t) * R * 5, y + np.sin(t) * R * 5), fill=255, width=max(1, int(R * .7)))
cells.append(ink(shape(splat, 1.4, 0.25) * 0.95, BLOOD))
def tally(d):
    for row in range(4):
        for k in range(4):
            x, y = 40 + k * 116 + r.integers(-6, 7), 44 + row * 112 + r.integers(-6, 7)
            for i in range(4): d.line((x + i * 19 + r.integers(-3, 4), y + r.integers(-5, 6), x + i * 19 + r.integers(-4, 5), y + 72 + r.integers(-8, 9)), fill=255, width=4)
            d.line((x - 14, y + 58, x + 74, y + 12), fill=255, width=4)
cells.append(ink(shape(tally, 0.9, 0.5) * 0.85, '#16140f'))
F = {'A': '0,2 .5,0 1,2|.2,1.3 .8,1.3', 'D': '0,0 0,2 .6,1.9 1,1.4 1,.6 .6,.1 0,0', 'E': '1,0 0,0 0,2 1,2|0,1 .8,1', 'H': '0,0 0,2|1,0 1,2|0,1 1,1', 'K': '0,0 0,2|1,0 0,1.1 1,2', 'L': '0,0 0,2 1,2', 'N': '0,2 0,0 1,2 1,0', 'O': '.5,0 .05,.6 .05,1.4 .5,2 .95,1.4 .95,.6 .5,0', 'P': '0,2 0,0 .9,.1 1,.6 .8,1 0,1.1', 'S': '1,.2 .5,0 .05,.4 .3,.9 .9,1.2 .9,1.8 .4,2 0,1.7', 'T': '0,0 1,0|.5,0 .5,2', 'U': '0,0 0,1.6 .5,2 1,1.6 1,0', 'W': '0,0 .25,2 .5,.8 .75,2 1,0', 'Y': '0,0 .5,1 1,0|.5,1 .5,2', "'": '.4,0 .35,.4', 'G': '1,.3 .5,0 .05,.6 .05,1.4 .5,2 1,1.7 1,1.1 .6,1.1', 'I': '.5,0 .5,2', 'B': '0,0 0,2 .8,1.8 .9,1.3 0,1 .8,.7 .8,.2 0,0', 'R': '0,2 0,0 .9,.2 .9,.8 0,1.1 1,2'}
def words(lines, w, passes=1):
    def go(d):
        H = min(150, 440 / len(lines)); top = 256 - H * len(lines) / 2
        for li, t in enumerate(lines):
            adv = min(98, 450 / len(t)); x = 256 - adv * len(t) / 2
            for ch in t:
                ox, oy = r.integers(-5, 6), r.integers(-8, 9)
                for st in F.get(ch, '').split('|'):
                    if not st: continue
                    p = [tuple(map(float, q.split(','))) for q in st.split()]
                    for _ in range(passes):
                        q = [(x + ox + a * adv * .7 + r.integers(-3, 4), top + oy + li * H + H * .12 + b * H * .36 + r.integers(-3, 4)) for a, b in p]; d.line(q, fill=255, width=w, joint='curve')
                        for e in q: d.ellipse((e[0] - w / 2, e[1] - w / 2, e[0] + w / 2, e[1] + w / 2), fill=255)
                x += adv
    return go
def bloody(lines):
    g = words(lines, 17); return lambda d: (g(d), drip(d, 9, 300, 30, 150, 60, 450))
cells.append(ink(shape(bloody(['HELP', 'US']), 1.8, 0.5) * 0.93, BLOOD))
cells.append(ink(shape(words(["DON'T", 'LOOK', 'AWAY'], 5, 4), 0.8, 0.55) * 0.9, '#12100c'))
MONO = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'
def paper(title, rows, photo):
    im = Image.new('RGBA', (C, C), (0, 0, 0, 0)); p = Image.new('RGBA', (330, 440), (188, 178, 148, 255)); d = ImageDraw.Draw(p)
    try: big, small = ImageFont.truetype(MONO, 19), ImageFont.truetype(MONO, 12)
    except OSError: big = small = ImageFont.load_default()
    d.text((22, 20), title, fill=(38, 34, 28), font=big); d.line((22, 48, 308, 48), fill=(50, 44, 36), width=2)
    if photo: d.rectangle((226, 60, 306, 160), fill=(66, 62, 54)); d.ellipse((248, 76, 284, 122), fill=(120, 112, 98)); d.rectangle((238, 124, 294, 160), fill=(98, 92, 80)); d.line((240, 92, 292, 100), fill=(20, 18, 14), width=12)
    for i, t in enumerate(rows):
        d.text((22, 62 + i * 21), t, fill=(48, 43, 36), font=small)
    a = np.asarray(p, np.float32).copy() / 255; s = v2[:440, :330, None]; a[..., :3] = mix(a[..., :3], a[..., :3] * rgb('#8a6032'), smooth(0.5, 1, s[..., 0]) * 0.8) * (0.8 + 0.2 * v1[:440, :330, None])
    im.paste(Image.fromarray((a * 255).astype(np.uint8)).rotate(r.uniform(-9, 9), expand=True, resample=Image.BICUBIC), (75, 22)); return np.asarray(im, np.float32) / 255
cells.append(paper('PATIENT RECORD', ['NAME: ██████ ██', 'WARD: 3', 'ADMITTED: 04 NOV', '', 'Does not sleep.', 'Will not close', 'his eyes.', '', 'Says it only walks when no', 'one is looking at it.', '', 'Night staff refuse to enter', 'the room without a lamp.', '', 'RECOMMEND: transfer.', '', 'DENIED'], True))
def hole(d): blob(d, 256, 256, 120); [blob(d, 256 + r.integers(-90, 91), 256 + r.integers(-90, 91), r.integers(30, 75)) for _ in range(7)]
a = shape(hole, 5, 0.6); rim = np.clip(np.asarray(Image.fromarray((a * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(9)), np.float32) / 255 * 1.8, 0, 1)
cell = ink(np.maximum(a, rim * 0.6), '#5d5444'); cell[..., :3] = mix(cell[..., :3], np.ones((C, C, 3)) * rgb('#070605'), smooth(0.4, 0.9, np.asarray(Image.fromarray((a * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(12)), np.float32) / 255)); cells.append(cell)
def board(d): d.rectangle((24, 84, 488, 428), fill=255)
a = shape(board, 0.8, 0.02); c1 = ink(a, '#a59a70', 0.5); t = shape(lambda d: (d.rectangle((40, 100, 472, 412), outline=255, width=11), words(['KEEP', 'OUT'], 20)(d)), 1, 0.45); c1[..., :3] = mix(c1[..., :3], np.ones((C, C, 3)) * rgb('#5f1610'), t); c1[..., :3] *= (1 - 0.6 * smooth(0.6, 1, v2))[..., None]; cells.append(c1)
def web(d):
    A = [i / 7 * 1.5708 for i in range(8)]
    for t in A: d.line((0, 0, np.cos(t) * r.uniform(330, 500), np.sin(t) * r.uniform(330, 500)), fill=150, width=2)
    for R in range(40, 430, 26):
        p = []
        for i in range(8):
            q = R * r.uniform(0.94, 1.05); p.append((np.cos(A[i]) * q, np.sin(A[i]) * q))
            if i < 7: m = (A[i] + A[i + 1]) / 2; p.append((np.cos(m) * q * .88, np.sin(m) * q * .88))
        d.line(p, fill=110, width=1)
im = Image.new('L', (C, C), 0); web(ImageDraw.Draw(im)); a = np.asarray(im.filter(ImageFilter.GaussianBlur(0.8)), np.float32) / 255; hz = np.clip(1 - np.hypot(*np.mgrid[0:C, 0:C]) / 420, 0, 1) * 0.28 * v1
cells.append(ink(np.clip(a * 0.8 + hz, 0, 0.75), '#a9a798', 0.2))
def pool(d): [blob(d, 256 + r.integers(-80, 81), 256 + r.integers(-60, 61), r.integers(50, 110)) for _ in range(8)]
cells.append(ink(shape(pool, 6, 0.3) * 0.94, '#1c0403', 0.3))
def scr(d):
    for k in range(4): x = 150 + k * 52; p = [(x + i * 6 + r.integers(-2, 3), 60 + i * 38) for i in range(11)]; d.line(p, fill=255, width=9 - k % 2 * 3)
a = shape(scr, 1.2, 0.6); cells.append(ink(a * 0.9, '#1a1712'))
def drag(d): [d.line([(20, 256 + k * 9 + r.integers(-8, 9)), (180, 240 + k * 10), (360, 262 + k * 9), (498, 250 + k * 8 + r.integers(-20, 21))], fill=int(r.integers(120, 256)), width=int(r.integers(5, 15))) for k in range(-7, 8)]
cells.append(ink(shape(drag, 2.5, 0.75) * 0.85, BLOOD))
cells.append(paper('NIGHT LOG', ['01:10  Lamp out in corridor.', '01:25  Lamp back on.', '01:26  It is closer.', '01:40  Shone the light on it.', '01:41  It stopped.', '01:55  Batteries failing.', '02:03  Heard the vents.', '02:04  DO NOT BLINK', '', '02:04  DO NOT BLINK', '', '02:0'], False))
q = np.hypot(*(np.mgrid[0:C, 0:C] / C - 0.5)) * 2; m = noise(111, 3, 220, 1.35)[:C, :C]  # mould: a dense heart breaking up into specks
cells.append(ink(smooth(0.45, 0.75, m + 0.42 * (1 - q) - 0.12) * smooth(1, 0.75, q) * 0.82, '#15180f', 0.4))
cells.append(ink(shape(words(['IT', 'SEES'], 15), 1.8, 0.6) * 0.92, BLOOD)); cells.append(ink(shape(lambda d: drip(d, 26, 6, 80, 470, 20, 490), 2, 0.4) * 0.8, '#3a2410'))
sheet = np.zeros((4 * C, 4 * C, 4), np.float32)
for i, cell in enumerate(cells): sheet[i // 4 * C:(i // 4 + 1) * C, i % 4 * C:(i % 4 + 1) * C] = cell
for k in range(4): sheet[k * C:k * C + 3, :, 3] = sheet[(k + 1) * C - 3:(k + 1) * C, :, 3] = 0; sheet[:, k * C:k * C + 3, 3] = sheet[:, (k + 1) * C - 3:(k + 1) * C, 3] = 0
Image.fromarray((np.clip(sheet, 0, 1) * 255).astype(np.uint8)).resize((1536, 1536), Image.LANCZOS).save(f'{OUT}/marks.webp', quality=80, exact=True)

# Flashlight beam: hot centre, soft rings, dirty lens
q = np.hypot(X - 0.5, Y - 0.5) * 2; b = 0.62 * smooth(0.98, 0.72, q) * (0.55 + 0.45 * smooth(0.95, 0.2, q)) + 0.5 * np.exp(-(q / 0.27) ** 2) + 0.09 * np.exp(-((q - 0.55) / 0.05) ** 2) + 0.07 * np.exp(-((q - 0.86) / 0.03) ** 2)
b *= 0.86 + 0.14 * noise(7, 2, 30, 1.7); Image.fromarray((np.clip(b, 0, 1)[..., None] * rgb('#fff3da') * 255).astype(np.uint8)).resize((256, 256), Image.LANCZOS).save(f'{OUT}/beam.jpg', quality=90)
