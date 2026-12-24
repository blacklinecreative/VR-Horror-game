"""Views from a palace above the clouds, and painted ceilings.

python3 -I tools/bake_heights.py <folder>
The folder holds day.png, dawn.png, night.png (a sea of clouds seen from above, transparent where the sky goes, made with
tools/clouds.html) and <Met object id>.jpg for each ceiling. The skies themselves are the photographs already in assets/sky.
"""
import sys
import numpy as np
from PIL import Image

A = __file__.rsplit('/tools/', 1)[0] + '/assets/'
F = sys.argv[1].rstrip('/') + '/'
W, H = 2048, 1024
Image.MAX_IMAGE_PIXELS = None


def sky(src, clouds, out, low, haze, k, gain=1.0):
    """low: how many degrees of hills and trees to leave out above the horizon of the photograph."""
    s = np.asarray(Image.open(f'{A}sky/{src}.webp').convert('RGB').resize((W, H)), float) / 255
    el = 90 - (np.arange(H) + 0.5) * 180 / H; up = np.clip(el, 0, 90); src_el = low + up * (90 - low) / 90; y = (90 - src_el) * H / 180 - 0.5
    y0 = np.clip(np.floor(y).astype(int), 0, H - 2); f = (y - y0)[:, None, None]; img = (s[y0] * (1 - f) + s[y0 + 1] * f) * gain
    h = np.exp(-up / k)[:, None, None]; img = img * (1 - h * 0.9) + np.array(haze) * h * 0.9
    c = np.asarray(Image.open(f'{F}{clouds}.png').convert('RGBA'), float) / 255; n = c.shape[0]; full = np.zeros((H, W, 4)); full[H - n:] = c
    a = full[..., 3:]; img = img * (1 - a) + full[..., :3] * a
    # the left and right edges must meet: fade one into the other
    m = 90; t = (np.linspace(0, 1, m) ** 2 * (3 - 2 * np.linspace(0, 1, m)))[None, :, None]; j = img.copy(); j[:, W - m:] = img[:, W - m:] * (1 - t * 0.5) + img[:, m - 1::-1][:, :m] * t * 0.5; j[:, :m] = img[:, :m] * (1 - t[:, ::-1] * 0.5) + img[:, W - m:][:, ::-1] * t[:, ::-1] * 0.5
    Image.fromarray((np.clip(j, 0, 1) * 255 + 0.5).astype('uint8')).save(f'{A}sky/{out}.webp', quality=84, method=6)


sky('garden', 'day', 'high_day', 24, [0.72, 0.82, 0.92], 5)
sky('dawn', 'dawn', 'high_dawn', 12, [0.9, 0.79, 0.76], 7)
sky('night', 'night', 'high_night', 3, [0.07, 0.075, 0.17], 5, 1.25)

# Ceilings: left, top, right, bottom as parts of the photograph. The oval ones get their corners filled in the game by plaster.
for name, id, box, w in [('ceiling_planets', 437790, (0.035, 0.03, 0.965, 0.97), 1024), ('ceiling_spain', 437791, (0.035, 0.018, 0.965, 0.985), 900), ('ceiling_aurora', 438026, (0.035, 0.02, 0.985, 0.97), 900), ('ceiling_glory', 437798, (0.055, 0.075, 0.945, 0.925), 1024)]:
    i = Image.open(f'{F}{id}.jpg').convert('RGB'); a, b = i.size; i = i.crop((int(box[0] * a), int(box[1] * b), int(box[2] * a), int(box[3] * b))); r = i.size[1] / i.size[0]; print(name, round(1 / r, 3))
    i.resize((w, round(w * r)), Image.LANCZOS).save(f'{A}art/{name}.webp', quality=82, method=6)
