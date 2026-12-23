"""Packs Poly Haven surfaces for the palace and the museum.  Usage: python bake_surfaces.py SOURCE_DIR OUT_DIR
NAME_c.webp = colour (metal in alpha: 255 = not metal, 128 = metal), NAME_n.webp = bumps (red, green) and shine (blue)."""
import os, sys
import numpy as np
from PIL import Image, ImageFilter

SRC, OUT = sys.argv[1:3]; os.makedirs(OUT, exist_ok=True)
N = 1024
load = lambda n, k, s=N: np.asarray(Image.open(f'{SRC}/{n}_{k}.jpg').convert('RGB').resize((s, s), Image.LANCZOS), np.float32) / 255
rgb = lambda h: np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)], np.float32)
lum = lambda c: (c @ np.array([.3, .59, .11], np.float32))[..., None]


def save(name, c, n, gloss, metal=None, size=N, q=82):
    c = np.clip(c, 0, 1) * 255; im = c if metal is None else np.dstack([c, 255 - metal * 127])
    Image.fromarray(im.astype(np.uint8)).resize((size, size), Image.LANCZOS).save(f'{OUT}/{name}_c.webp', quality=q, method=6, exact=True)
    Image.fromarray((np.clip(np.dstack([n[..., :2], np.clip(gloss, 0, 1)]), 0, 1) * 255).astype(np.uint8)).resize((size, size), Image.LANCZOS).save(f'{OUT}/{name}_n.webp', quality=86, method=6)


def surf(src, name, tint=None, keep=0.0, gloss=lambda g: g, gain=1.0, size=N, sat=1.0):
    """tint: recolours by brightness, `keep` = how much of the original colour stays."""
    c = load(src, 'Diffuse') * (.4 + .6 * load(src, 'AO')[..., :1]); g = 1 - load(src, 'Rough')[..., 0]
    if tint: t = lum(c) / max(.05, float(lum(c).mean())) * rgb(tint); c = t * (1 - keep) + c * keep
    c = lum(c) + (c - lum(c)) * sat; save(name, c * gain, load(src, 'nor_gl'), gloss(g), size=size)


def cracks(seed, count, sharp):
    """Veins for marble: thin ridges of folded noise."""
    r = np.random.default_rng(seed); f = np.fft.fftfreq(N) * N; k = np.hypot(*np.meshgrid(f, f)); out = np.zeros((N, N), np.float32)
    def noise(lo, hi, p): v = np.fft.ifft2(np.fft.fft2(r.normal(size=(N, N))) * np.where((k >= lo) & (k <= hi), 1 / np.maximum(k, 1) ** p, 0)).real; return (v / v.std()).astype(np.float32)
    for i in range(count):
        v = noise(1, 40, 1.9); w = np.abs(v + .12 * noise(8, 120, 1.4)); out = np.maximum(out, np.exp(-w * sharp * (1 + i)) * (1 - i * .22) * np.clip(.55 + .5 * noise(1, 5, 1.5), 0, 1))
    return out, noise(1, 60, 1.7)


def marble(name, base, dark, vein, seed, amount, gold=False):
    v, cloud = cracks(seed, 3, 26); c = rgb(base) + (rgb(dark) - rgb(base)) * np.clip(.5 + .3 * cloud, 0, 1)[..., None] * .8
    c = c + (rgb(vein) - c) * (np.clip(v * amount, 0, 1))[..., None]; n = np.full((N, N, 3), .5, np.float32); save(name, c, n, .93 - v * .1, np.where(v * amount > .55, 1., 0.) if gold else None)
    return c


def tiles(name, a, b, count, grout, gloss=.92):
    """A chequered floor cut from two marbles, each tile with its own piece of stone and a fine bevel."""
    s = N // count; c = np.zeros((N, N, 3), np.float32); n = np.full((N, N, 3), .5, np.float32); g = np.full((N, N), gloss, np.float32); r = np.random.default_rng(3); e = np.minimum(np.arange(s), np.arange(s)[::-1]); E = np.minimum(*np.meshgrid(e, e))
    for i in range(count):
        for j in range(count):
            src = (a if (i + j) % 2 else b); y, x = r.integers(0, N - s, 2); t = np.rot90(src[y:y + s, x:x + s], r.integers(4)) * r.uniform(.93, 1.05); m = (E < 2)[..., None]; c[i * s:(i + 1) * s, j * s:(j + 1) * s] = np.where(m, rgb(grout), t); g[i * s:(i + 1) * s, j * s:(j + 1) * s] = np.where(E < 2, .3, gloss)
            lean = np.zeros((s, s, 2), np.float32); w = 5; ax = np.arange(s); lean[..., 0] = np.where(ax < w, -.25, np.where(ax >= s - w, .25, 0)); lean[..., 1] = np.where(ax < w, .25, np.where(ax >= s - w, -.25, 0))[:, None]; n[i * s:(i + 1) * s, j * s:(j + 1) * s, :2] += lean * .5
    save(name, c, n, g)


def height_to_normal(h, k): return np.dstack([.5 - (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k, .5 + (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k, np.ones_like(h)])


def damask(name, ground, raised, gloss_ground, gloss_raised, metal=False):
    """Woven wall silk with a palmette pattern, drawn once and repeated half a step over, like the real cloth."""
    from PIL import ImageDraw
    S = N * 2; W, H = S // 2, S; im = Image.new('L', (S, S), 0); d = ImageDraw.Draw(im); t = np.linspace(0, 1, 40)
    def leaf(cx, cy, a, L, w, bend=0.0, fill=255):
        ax = a + bend * t; dx = np.cumsum(np.cos(ax)) / 40 * L; dy = np.cumsum(np.sin(ax)) / 40 * L; h = w * np.sin(np.pi * t ** .8) ** 1.1; nx, ny = -np.sin(ax), np.cos(ax)
        for sx in (1, -1): d.polygon([(cx + sx * (x + n * k), cy - (y + m * k)) for x, y, n, m, k in zip(dx, dy, nx, ny, h)] + [(cx + sx * (x - n * k), cy - (y - m * k)) for x, y, n, m, k in zip(dx[::-1], dy[::-1], nx[::-1], ny[::-1], h[::-1])], fill=fill)
    def motif(cx, cy):
        q = W / 100
        for a, L, w, b in [(90, 40, 6.5, 0), (62, 38, 5.6, .5), (36, 33, 5, .8), (8, 27, 4.4, 1.1), (-22, 22, 3.8, 1.3)]: leaf(cx, cy, np.radians(a), L * q, w * q, b); leaf(cx, cy, np.radians(a), L * q * .72, w * q * .3, b, 0)
        for a, L, w, b in [(-60, 34, 4.4, 1.6), (-84, 46, 4, 1.0)]: leaf(cx, cy - 4 * q, np.radians(a), L * q, w * q, b)
        d.ellipse([cx - 4 * q, cy - 4 * q, cx + 4 * q, cy + 4 * q], fill=0); d.ellipse([cx - 2.6 * q, cy - 2.6 * q, cx + 2.6 * q, cy + 2.6 * q], fill=255)
        y = np.linspace(-1, 1, 90); w = np.cos(y * np.pi / 2) ** .8 * 47 * q  # the pointed frame around it
        for sx in (1, -1): d.line([(cx + sx * a, cy + b * 98 * q) for a, b in zip(w, y)], fill=255, width=int(2.4 * q)); d.line([(cx + sx * max(0, a - 4.5 * q), cy + b * 90 * q) for a, b in zip(w, y)], fill=190, width=int(.9 * q))
        for k in (-1, 1): d.ellipse([cx - 3.2 * q, cy + k * 76 * q - 5 * q, cx + 3.2 * q, cy + k * 76 * q + 5 * q], fill=255)
    for cx in (0, W, 2 * W):
        for cy in (0, H, 2 * H): motif(cx, cy)
    for cx in (W / 2, W * 1.5): motif(cx, H / 2)
    t2 = np.asarray(im.resize((N, N), Image.LANCZOS).filter(ImageFilter.GaussianBlur(.7)), np.float32) / 255; n = load('velour_velvet' if metal else 'crepe_satin', 'nor_gl'); e = height_to_normal(t2, .55); n[..., :2] = np.clip(.5 + (n[..., :2] - .5) * .7 + (e[..., :2] - .5), 0, 1); r = np.random.default_rng(2); weave = 1 + .05 * r.normal(size=(N, N, 1)).astype(np.float32)
    save(name, (rgb(ground) + (rgb(raised) - rgb(ground)) * t2[..., None]) * weave, n, gloss_ground + (gloss_raised - gloss_ground) * t2, t2 if metal else None)


white = marble('marble_white', '#efeae2', '#d9d3ca', '#8d8883', 1, .8); black = marble('marble_black', '#15151a', '#23232b', '#cfc8ba', 2, .85); green = marble('marble_green', '#12382d', '#1f5744', '#a9c6b0', 5, .7); red = marble('marble_red', '#5e1c1a', '#7c2f28', '#e2c1ac', 8, .7); marble('marble_blue', '#101c3f', '#1c3064', '#d9b45c', 11, 1.1, gold=True)
tiles('floor_royal', white, black, 4, '#4b463e'); tiles('floor_ruby', white, red, 4, '#4b3a34'); tiles('floor_jade', white, green, 4, '#37443d')
surf('herringbone_parquet', 'parquet', gloss=lambda g: g * .4 + .5, gain=.95); surf('diagonal_parquet', 'parquet_dark', '#4a2513', .35, lambda g: g * .4 + .5)
surf('old_mosaic_floor', 'mosaic', gloss=lambda g: g * .6 + .25); surf('castle_brick_07', 'castle', gloss=lambda g: g * .7); surf('monastery_stone_floor', 'flagstone', gloss=lambda g: g * .8 + .15)
surf('black_walnut_veneer_01', 'walnut', '#5a3118', .12, gloss=lambda g: g * .3 + .52, gain=1.25); surf('plastered_wall_04', 'plaster', '#d8d2c6', .1, lambda g: g * .4 + .08); surf('velour_velvet', 'velvet_red', '#7d0f18', 0, lambda g: g * .3 + .12); surf('brown_leather', 'leather', gloss=lambda g: g * .7 + .2)
surf('metal_plate_02', 'steel', '#8d949c', 0, lambda g: g * .5 + .35); surf('concrete_floor_02', 'concrete', gloss=lambda g: g * .6 + .1); surf('large_floor_tiles_02', 'floor_plain', gloss=lambda g: g * .4 + .4); surf('grey_cartago_02', 'slate', '#3c3f46', .1, lambda g: g * .4 + .45); surf('leaves_forest_ground', 'leaves'); surf('floral_jacquard', 'jacquard', gloss=lambda g: g * .4 + .15); surf('dirty_carpet', 'carpet', '#5d1019', 0, lambda g: g * .1)
damask('silk_red', '#5a0b12', '#a8772d', .2, .62, True); damask('silk_blue', '#12204e', '#6d86b8', .22, .55); damask('silk_green', '#123a2c', '#3f7a58', .22, .55); damask('silk_plum', '#2c1240', '#b58a3e', .2, .62, True); damask('silk_ivory', '#d8cbb0', '#f3ead4', .22, .6)
g = load('brushed', 'Diffuse') if os.path.exists(f'{SRC}/brushed_Diffuse.jpg') else None; r = np.random.default_rng(4); f = np.fft.fftfreq(N) * N; k = np.hypot(*np.meshgrid(f, f))
cl = lambda lo, hi, p: (lambda v: v / v.std())(np.fft.ifft2(np.fft.fft2(r.normal(size=(N, N))) * np.where((k >= lo) & (k <= hi), 1 / np.maximum(k, 1) ** p, 0)).real).astype(np.float32)
worn = cl(1, 90, 1.5); h = cl(4, 200, 1.6) * .5; save('gold', rgb('#ffc45e') * (1 + .05 * worn[..., None]) , height_to_normal(h, .10), .74 + .07 * worn, np.ones((N, N), np.float32), 512)
save('brass', rgb('#c79a4a') * (1 + .09 * worn[..., None]), height_to_normal(h, .07), .62 + .08 * worn, np.ones((N, N), np.float32), 512)
print('done', len(os.listdir(OUT)))
