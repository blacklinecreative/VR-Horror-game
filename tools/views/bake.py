"""The finished pictures for the windows. python bake.py FOLDER_WITH_RENDERS [name ...] -> assets/views/NAME.webp and its depth
A picture is the whole world around the building: the lowest 5 % is straight down (-90 to -70 degrees), the next 80 % the render (-70 to 30), the rest the sky.
NAME_near.webp is the terrace of the palace on a layer of its own (-70 to 10 degrees), so what stands behind a tower is there when you step aside.
The depth picture holds 1000 / metres in 12 bits: the high byte in red, the rest in green."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom
import develop as D

OUT = os.path.join(D.HERE, '..', '..', 'assets', 'views'); SETS = dict(day=('kingdom', 'day', 4608), dawn=('kingdom', 'dawn', 4608), night=('kingdom', 'night', 4608), street=('street', 'night', 5120))


def bake(folder, name):
    scene, time, w = SETS[name]; h = round(w * 100 / 360 / .8 / 32) * 32; im, z, above = D.develop(folder, time, scene, up=round(h * .15)); mid = h - round(h * .15) - round(h * .05); W0 = im.shape[1]
    fit = lambda a, hh: np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype('uint8')).resize((w, hh), Image.LANCZOS)); im = fit(im, mid); above = fit(above, round(h * .15)); n = round(h * .05); last = im[-4:].mean(0); down = np.stack([gaussian_filter(np.concatenate([last] * 3), (2 + 260 * (i / n) ** 1.5, 0))[w:2 * w] for i in range(n)])
    pic = np.concatenate([above, im, np.clip(down, 0, 255).astype('uint8')]); os.makedirs(OUT, exist_ok=True); Image.fromarray(pic).save(f'{OUT}/{name}.webp', quality=86, method=6); print(name, pic.shape, os.path.getsize(f'{OUT}/{name}.webp') // 1024, 'KB')
    if name in ('day', 'street'): distance(z, 'kingdom' if scene == 'kingdom' else 'street')
    if scene == 'kingdom':
        c, a, z = D.close(folder, time, scene); w = min(4096, w); h = round(w * 80 / 360 / 16) * 16; im = Image.fromarray((np.dstack([np.clip(c, 0, 1), a]) * 255 + .5).astype('uint8')); rgb, al = im.convert('RGB').resize((w, h), Image.LANCZOS), im.getchannel('A').resize((w, h), Image.LANCZOS); rgb.putalpha(al)
        f = f'{OUT}/{name}_near.webp'; rgb.save(f, quality=84, method=6, exact=True); print(f, rgb.size, os.path.getsize(f) // 1024, 'KB')
        if name == 'day': distance(z, 'terrace')


def distance(z, name):
    """The nearest of every little square, so a tower takes its own edge along."""
    k = max(1, round(z.shape[1] / 2048)); H, W = z.shape[0] // k, z.shape[1] // k; q = z[:H * k, :W * k].reshape(H, k, W, k).min((1, 3)); i = np.clip(1000 / np.maximum(q, 4), 0, 250); i[q > 5e4] = 0; v = (np.round(i * 16) * 16).astype(np.uint16)
    f = f'{OUT}/{name}_far.webp'; Image.fromarray(np.stack([v >> 8, v & 255, v * 0], -1).astype('uint8')).save(f, lossless=True, quality=100, method=6, exact=True); print(f, (W, H), os.path.getsize(f) // 1024, 'KB, nearest', q.min())


if __name__ == '__main__': [bake(sys.argv[1], n) for n in (sys.argv[2:] or SETS)]
