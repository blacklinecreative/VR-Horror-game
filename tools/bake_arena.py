"""Ground, stone and timber of the arena, from Poly Haven scans (CC0).  Usage: python bake_arena.py SOURCE_DIR OUT_DIR
NAME_c.webp = colour, NAME_n.webp = bumps (red, green) and shine (blue)."""
import sys
import numpy as np
from PIL import Image
SRC, OUT = sys.argv[1:3]; N = 1024
load = lambda n, k: np.asarray(Image.open(f'{SRC}/{n}_{k}.jpg').convert('RGB').resize((N, N), Image.LANCZOS), np.float32) / 255
for src, name, gain, sat, tint in [('coast_sand_01', 'arena_sand', 1.05, .8, (1.03, .97, .88)), ('large_sandstone_blocks', 'arena_stone', 1.1, .8, (1.02, 1, .95)), ('medieval_blocks_03', 'arena_blocks', 1., .7, (1, 1, 1)), ('medieval_wood', 'arena_wood', 1., .9, (1, 1, 1)), ('dirt_floor', 'arena_dirt', .9, .85, (1, .96, .9))]:
    c = load(src, 'Diffuse') * (.45 + .55 * load(src, 'AO')[..., :1]); g = c @ np.array([.3, .59, .11], np.float32); c = (g[..., None] + (c - g[..., None]) * sat) * gain * np.array(tint, np.float32); n = load(src, 'nor_gl').copy(); n[..., 2] = (1 - load(src, 'Rough')[..., 0]) * .7
    print(name, c.mean((0, 1)).round(3)); Image.fromarray((np.clip(c, 0, 1) * 255).astype(np.uint8)).save(f'{OUT}/{name}_c.webp', quality=80, method=6); Image.fromarray((np.clip(n, 0, 1) * 255).astype(np.uint8)).save(f'{OUT}/{name}_n.webp', quality=82, method=6)
