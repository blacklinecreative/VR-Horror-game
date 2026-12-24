"""Turns a render into the picture the game uses: air between the eye and the mountains, sky, glow around lights, and tones."""
import os, sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom

LOW, HIGH = -75., 30.
HERE = os.path.dirname(os.path.abspath(__file__)); SKY = os.path.join(HERE, '..', '..', 'assets', 'sky')
to_light = lambda c: np.where(c < .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
to_screen = lambda c: np.where(c < .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-6) ** (1 / 2.4) - .055)


def read(path):
    import OpenEXR
    with OpenEXR.File(path) as f:
        K = {k: v.pixels for p in f.parts for k, v in p.channels.items()}
    rgba = next(v for k, v in K.items() if 'Combined' in k); z = next(v for k, v in K.items() if 'Depth' in k or k.endswith('.Z')); z = z[..., 0] if z.ndim == 3 else z
    return rgba[..., :3].astype(np.float32), rgba[..., 3].astype(np.float32), z.astype(np.float32)


def angles(h, w): return LOW + (HIGH - LOW) * (1 - (np.arange(h) + .5) / h), ((np.arange(w) + .5) / w - .5) * 2 * np.pi # height above the horizon in degrees; turn from the game's -z towards +x


def sky(name, h, w, dim=1.):
    im = to_light(np.asarray(Image.open(f'{SKY}/{name}.webp').convert('RGB')).astype(np.float32) / 255); H, W = im.shape[:2]; m = im[H // 2 - 24:H // 2 - 15].mean(0); m = gaussian_filter(np.concatenate([m] * 3), (60, 0))[W:2 * W]; k = np.clip((np.arange(H) - (H // 2 - 40)) / 26, 0, 1)[:, None, None]; im = im * (1 - k) + m * k # nothing from below its horizon
    el, az = angles(h, w); gx, gz = np.sin(az), -np.cos(az); u = (np.arctan2(gz, gx) / (2 * np.pi)) % 1 * W - .5; v = (.5 - el / 180) * H - .5; v = np.clip(v, 0, H - 1.001)
    i0, j0 = np.floor(u).astype(int), np.floor(v).astype(int); f, g = (u - i0)[None, :, None], (v - j0)[:, None, None]; P = lambda j, i: im[j][:, i % W]; return ((P(j0, i0) * (1 - f) + P(j0, i0 + 1) * f) * (1 - g) + (P(j0 + 1, i0) * (1 - f) + P(j0 + 1, i0 + 1) * f) * g) * dim


def tone(c, k): c = c * k; return np.clip(c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14), 0, 1) # a film curve


LOOK = { # exposure, haze: how far one sees and its colour at the horizon and towards the light, share of the sky's own colour
    'day': dict(k=.62, far=9500, low=900, tint=(.62, .76, .92), light=(1, .95, .85), u=.6, bloom=.03), 'dawn': dict(k=.86, far=5200, low=650, tint=(.74, .55, .55), light=(1.3, .82, .5), u=.625, bloom=.05), 'night': dict(k=2.3, far=7000, low=900, tint=(.018, .026, .07), light=(.05, .06, .12), u=.13, bloom=.16),
}


def develop(folder, name, wide=None):
    c, a, z = read(f'{folder}/kingdom_{name}.exr'); L = LOOK[name]; h, w = a.shape; S = sky(f'high_{name}', h, w, {'day': 1.05, 'dawn': 1, 'night': 1.15}[name]); el, az = angles(h, w); a3 = np.clip(a, 0, 1)[..., None]
    c = tone(c / np.maximum(a3, 1e-3) if False else c, L['k']); z = np.where(a > .01, np.minimum(z, 6e4), 6e4)
    # Air: thicker low down over the plain, lit from the side of the sun
    y = z * np.sin(np.radians(el))[:, None]; thick = 1 - np.exp(-z / L['far'] - .55 * np.exp(-np.maximum(0, y + 150) / 120) * z / L['low'] / 6); q = 2 * np.pi * L['u']; toward = np.clip(np.sin(az) * np.cos(q) + -np.cos(az) * np.sin(q), 0, 1) ** 3
    H = S[np.searchsorted(-el, -1.2)][None].mean(1, keepdims=True); haze = .45 * H + .55 * (np.array(L['tint']) * (1 - toward[:, None]) + np.array(L['light']) * toward[:, None])[None]
    c = c + (haze * a3 - c) * thick[..., None]; c = c + S * (1 - a3)
    if L['bloom']: b = np.maximum(c - (.55 if name != 'night' else .22), 0); c = c + L['bloom'] * sum(gaussian_filter(b, (s * w / 6144, s * w / 6144, 0), mode=('nearest', 'wrap', 'nearest')) * g for s, g in ((3, 1.6), (10, 1.), (34, .6)))
    return np.clip(to_screen(np.clip(c, 0, 1)), 0, 1), z


if __name__ == '__main__': im, z = develop(sys.argv[1], sys.argv[2]); Image.fromarray((im * 255).astype('uint8')).save(sys.argv[3])
