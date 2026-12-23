"""Sculpts the patient and the hanging body, one still pose each, into assets/monster.bin.  Usage: bake_monster.py OUT_DIR
Needs numpy, scikit-image and fast-simplification. Everything is original; nothing is downloaded.
File: a JSON header (4 bytes of length first), then for each pose and material: positions, normals, uvs, colours, triangles."""
import json, struct, sys
from multiprocessing import Pool
import numpy as np
from skimage.measure import marching_cubes
import fast_simplification

V = lambda *a: np.array(a, np.float32)
norm = lambda v: v / max(1e-9, np.linalg.norm(v))
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h)


cut = lambda a, b, k: -smin(-a, b, k)  # carve b out of a


def cone(p, a, b, ra, rb):
    ab = b - a; t = np.clip((p - a) @ ab / (ab @ ab), 0, 1); return np.linalg.norm(p - a - t[:, None] * ab, axis=1) - (ra + (rb - ra) * t)


def ell(p, c, r):
    q = p - c; a = np.linalg.norm(q / r, axis=1); b = np.linalg.norm(q / (r * r), axis=1); return a * (a - 1) / np.maximum(b, 1e-6)


def chain(p, pts, k=0.02):
    d = None
    for (a, ra), (b, rb) in zip(pts, pts[1:]): e = cone(p, a, b, ra, rb); d = e if d is None else smin(d, e, k)
    return d


def turn(pitch, yaw, roll):
    a, b, c = np.radians([pitch, yaw, roll]); ca, sa, cb, sb, cc, sc = np.cos(a), np.sin(a), np.cos(b), np.sin(b), np.cos(c), np.sin(c)
    return (np.array([[cb, 0, sb], [0, 1, 0], [-sb, 0, cb]]) @ np.array([[1, 0, 0], [0, ca, -sa], [0, sa, ca]]) @ np.array([[cc, -sc, 0], [sc, cc, 0], [0, 0, 1]])).astype(np.float32)


# ---------- head: looks along +z, middle of the skull at the origin

def head(q, gape):
    m = -0.062 - 0.02 * gape; s = q * V(1, 1, 1); s[:, 0] = np.abs(s[:, 0])  # mirrored
    d = ell(q, V(0, 0.035, -0.012), V(0.074, 0.093, 0.096)); d = smin(d, ell(q, V(0, -0.03, 0.03), V(0.052, 0.07, 0.055)), 0.03)
    d = smin(d, cone(s, V(0.052, -0.035, 0.0), V(0.02, m - 0.05, 0.058), 0.016, 0.016), 0.022)  # jaw bone
    d = smin(d, cone(q, V(-0.014, m - 0.053, 0.06), V(0.014, m - 0.053, 0.06), 0.015, 0.015), 0.018)  # chin
    d = smin(d, cone(s, V(0.03, -0.012, 0.078), V(0.062, 0.004, 0.035), 0.013, 0.01), 0.014)  # cheekbone
    d = smin(d, cone(s, V(0.008, 0.036, 0.083), V(0.05, 0.038, 0.058), 0.011, 0.009), 0.014)  # brow
    d = smin(d, cone(q, V(0, 0.028, 0.083), V(0, -0.012, 0.098), 0.006, 0.009), 0.01)  # nose
    d = cut(d, ell(s, V(0.066, 0.045, 0.035), V(0.012, 0.03, 0.03)), 0.02)  # hollow temples
    d = cut(d, ell(s, V(0.06, -0.045, 0.05), V(0.017, 0.028, 0.03)), 0.025)  # sunken cheeks
    d = cut(d, ell(s, V(0.031, 0.01, 0.092), V(0.021, 0.0175, 0.034)), 0.006)  # eye sockets
    d = smin(d, ell(s, V(0.031, 0.009, 0.066), V(0.0125, 0.0125, 0.0125)), 0.002)
    d = cut(d, ell(s, V(0.0065, -0.02, 0.102), V(0.004, 0.006, 0.01)), 0.003)
    d = cut(d, ell(q, V(0, m, 0.08), V(0.03, 0.022 + 0.022 * gape, 0.045)), 0.005)  # mouth
    d = cut(d, cone(s, V(0.024, m + 0.004, 0.088), V(0.058, m + 0.036, 0.052), 0.005, 0.0015), 0.004)  # torn corners
    for i in range(5):  # teeth
        x = 0.0035 + i * 0.0052; z = 0.083 - 9 * x * x; h = 0.022 + 0.022 * gape; e = np.sqrt(max(0, 1 - (x / 0.03) ** 2)) * h
        for y, k in ((m + e - 0.001, -1), (m - e + 0.001, 1)): d = np.minimum(d, cone(s, V(x, y, z), V(x, y + k * (0.011 + 0.003 * (i % 2)), z + 0.001), 0.003, 0.0014))
    ear = cut(ell(s, V(0.077, 0.0, -0.008), V(0.007, 0.028, 0.017)), ell(s, V(0.084, 0.002, -0.004), V(0.006, 0.017, 0.01)), 0.004)
    d = smin(d, ear, 0.006)
    return d + 0.0012 * np.sin(q[:, 0] * 160 + 3 * np.sin(q[:, 1] * 70)) * np.sin(q[:, 1] * 130 + q[:, 2] * 90)


def hollow(q, gape):
    """How dark and how raw the face is here."""
    m = -0.062 - 0.02 * gape; s = q.copy(); s[:, 0] = np.abs(s[:, 0])
    eye = ell(s, V(0.031, 0.01, 0.084), V(0.023, 0.02, 0.03)); mouth = ell(q, V(0, m, 0.074), V(0.031, 0.022 + 0.022 * gape, 0.05)); tear = cone(s, V(0.024, m + 0.004, 0.088), V(0.058, m + 0.036, 0.052), 0.007, 0.004)
    tooth = np.zeros(len(q)); h = 0.022 + 0.022 * gape
    for y, k in ((m + h, -1), (m - h, 1)): tooth = np.maximum(tooth, sm(0.016, 0.01, np.abs(q[:, 1] - y - k * 0.006)) * sm(0.0765, 0.0785, q[:, 2] + 9 * q[:, 0] ** 2) * (np.abs(q[:, 0]) < 0.027))
    dark = np.maximum(sm(0.004, -0.006, eye), sm(0.0005, -0.004, mouth) * (1 - tooth * 0.75)); raw = np.maximum(sm(0.022, 0.0, np.minimum(mouth, tear)), 0.6 * sm(0.014, 0.0, eye))
    return dark, raw


# ---------- hands

def hand(p, w, d, n, curl, side, L=1.0):
    """w wrist, d where the fingers point, n out of the palm, side = where the thumb is."""
    d = norm(d); n = norm(n - d * (n @ d)); s = np.cross(d, n) * side; a = w + d * 0.02; b = w + d * 0.085; r = cone(p, a, b, 0.021, 0.019)
    for i in range(4):
        x = (i - 1.5) * 0.0195; k = w + d * (0.088 - 0.006 * abs(i - 1.2)) + s * x; r = smin(r, cone(p, w + d * 0.015 + s * x * 0.5, k, 0.012, 0.0105), 0.012)
        v = norm(d + s * x * 4); l = [0.05, 0.036, 0.034] if i in (1, 2) else [0.043, 0.031, 0.031]; R = [0.0098, 0.0086, 0.0074, 0.0018]
        for j in range(3):
            c = curl * (0.5 + 0.35 * j + 0.12 * i); u = v * np.cos(c) + n * np.sin(c); e = k + norm(u) * l[j] * L; r = smin(r, cone(p, k, e, R[j], R[j + 1]), 0.006); r = smin(r, np.linalg.norm(p - k, axis=1) - R[j] * 1.13, 0.004); k = e
    k = w + d * 0.03 - s * 0.022; v = norm(d * 0.6 - s * 0.8 + n * 0.4)
    for l, ra, rb in ((0.045, 0.0125, 0.0095), (0.036, 0.0095, 0.0075), (0.03, 0.0075, 0.0018)): e = k + v * l; r = smin(r, cone(p, k, e, ra, rb), 0.008); k = e; v = norm(v + d * 0.35 + n * 0.25 * curl)
    return r


# ---------- body

def body(p, J):
    P, C, N, H = J['pelvis'], J['chest'], J['neck'], J['head']; R = J['R']; up = norm(C - P); fwd = norm(R @ V(0, 0, 1) * V(1, 0, 1)); left = norm(np.cross(up, fwd)); fwd = np.cross(left, up)
    loc = lambda c: (p - c) @ np.stack([left, up, fwd], 1)  # p in the ribcage's own directions
    q = loc(C); d = ell(q, V(0, 0, 0), V(0.145, 0.19, 0.098)); d = d + 0.0045 * np.sin(q[:, 1] * 165 + np.abs(q[:, 0]) * 38) * sm(0.13, 0.05, np.abs(q[:, 1] + 0.03)) * sm(0.02, 0.05, np.abs(q[:, 0]))  # ribs
    d = smin(d, chain(p, [(P, 0.085), ((P + C) / 2 - fwd * 0.012, 0.066), (C, 0.085)], 0.05), 0.05); d = smin(d, ell(loc(P), V(0, 0, 0), V(0.135, 0.085, 0.088)), 0.05)
    d = smin(d, chain(p, [(C + up * 0.12 - fwd * 0.03, 0.06), (N, 0.043), (H + R @ V(0, -0.03, -0.035), 0.045)], 0.03), 0.045)
    for i in range(9): c = P + (N - P) * (i + 1.5) / 10 - fwd * (0.082 if i < 7 else 0.05); d = smin(d, np.linalg.norm(p - c, axis=1) - 0.012, 0.022)  # spine
    for s in (-1, 1):
        S, E, W = J['shoulder'][s], J['elbow'][s], J['wrist'][s]; mid = lambda a, b, t: a + (b - a) * t
        d = smin(d, chain(p, [(C + up * 0.13 + left * s * 0.05 - fwd * 0.03, 0.05), (S, 0.047)]), 0.04); d = smin(d, chain(p, [(S, 0.046), (mid(S, E, 0.35), 0.035), (E, 0.026), (mid(E, W, 0.25), 0.031), (W, 0.0185)], 0.015), 0.03)
        d = smin(d, np.linalg.norm(p - E, axis=1) - 0.03, 0.012); d = smin(d, cone(p, C + up * 0.155 + fwd * 0.07 + left * s * 0.012, S + fwd * 0.03 + up * 0.012, 0.011, 0.012), 0.014)  # elbow, collarbone
        d = smin(d, cone(p, C + up * 0.15 + fwd * 0.07 + left * s * 0.012, H + R @ V(s * 0.05, -0.05, -0.02), 0.009, 0.012), 0.014)  # neck tendon
        A, K, F = J['hip'][s], J['knee'][s], J['ankle'][s]; d = smin(d, chain(p, [(A, 0.074), (mid(A, K, 0.45), 0.054), (K, 0.04), (mid(K, F, 0.28), 0.043), (F, 0.024)], 0.02), 0.04); d = smin(d, np.linalg.norm(p - K - norm(A - K + F - K + V(0, 0, 1e-3)) * -0.012, axis=1) - 0.037, 0.015)
        t = J['toe'][s]; toe = F * V(1, 0, 1) + V(0, 0.022, 0) + t * 0.13; heel = F * V(1, 0, 1) + V(0, 0.026, 0) - t * 0.045; d = smin(d, cone(p, F, heel, 0.024, 0.024), 0.02); d = smin(d, cone(p, F, toe, 0.028, 0.02), 0.02); x = np.cross(V(0, 1, 0), t)
        for i in range(5): d = smin(d, cone(p, toe + x * (i - 2) * 0.016 - t * 0.02, toe + x * (i - 2) * 0.019 + t * (0.045 - 0.004 * abs(i - 2)) - V(0, 0.009, 0), 0.011, 0.0065), 0.008)
    return d


def gown(p, J):
    """Two fields: the outside of the gown, and where it is torn away (positive = gone)."""
    P, C, N = J['pelvis'], J['chest'], J['neck']; K = (J['knee'][-1] + J['knee'][1]) / 2; up = norm(C - P); fwd = norm(J['R'] @ V(0, 0, 1) * V(1, 0, 1)); left = norm(np.cross(up, fwd)); fwd = np.cross(left, up)
    q = (p - C) @ np.stack([left, up, fwd], 1); t = ell(q, V(0, -0.03, 0), V(0.172, 0.25, 0.124)); hem = K * V(1, 1, 1) + (P - K) * 0.1; ax = hem - P; La = np.linalg.norm(ax); h = (p - P) @ ax / La; gone = np.full(len(p), -1, np.float32)
    for s in (1, -1):
        S = J['shoulder'][s]; u = J['elbow'][s] - S; L = np.linalg.norm(u); a = (p - S) @ u / L; t = smin(t, np.maximum(chain(p, [(C + up * 0.1 + left * s * 0.08, 0.085), (S, 0.066), (S + u * 0.75, 0.07)], 0.03), a - L * 0.7), 0.045)
        r = np.linalg.norm(p - S - np.clip(a, 0, L)[:, None] * u / L, axis=1); w = np.arctan2(p[:, 2] - S[2], p[:, 0] - S[0]); gone = np.maximum(gone, np.where((r < 0.1) & (np.abs(q[:, 0]) > 0.17), a - L * 0.5 - 0.02 * np.sin(w * 5) - 0.012 * np.sin(w * 13), -1))
        t = smin(t, np.maximum(chain(p, [(J['hip'][s] + V(0, 0.04, 0), 0.098), (J['hip'][s] + (J['knee'][s] - J['hip'][s]) * 1.05, 0.085)]), -(h + 0.1)), 0.09)
    hh = np.clip(h, 0, La * 1.2); c = p - P - hh[:, None] * ax / La; an = np.arctan2(c[:, 0], c[:, 2]); t = smin(t, np.maximum(np.linalg.norm(c * V(0.86, 1, 1.08), axis=1) - (0.135 + 0.06 * hh / La), h - La * 1.15), 0.07)
    low = sm(-0.1, 0.4, h); f = np.sin(an * 9 + 1.7 * np.sin(p[:, 1] * 6)) * 0.6 + np.sin(an * 17 + p[:, 1] * 9) * 0.3; t = t - 0.017 * low * f + 0.005 * np.sin(p[:, 1] * 44 + p[:, 0] * 30 + 2 * np.sin(an * 3)) * sm(0.3, 0, np.abs(h))
    gone = np.maximum(gone, h - La * 0.93 - 0.05 * np.sin(an * 5 + 1) - 0.035 * np.sin(an * 13) - 0.02 * np.sin(an * 29 + 2)); gone = np.maximum(gone, 0.102 + 0.008 * np.sin(an * 7) - np.linalg.norm((p - N - fwd * 0.045) * V(0.85, 1, 1), axis=1))
    rip = np.linalg.norm((q - V(0.075, 0.02, 0.11)) * V(1.5, 0.75, 0.8), axis=1) - 0.07 - 0.012 * np.sin(q[:, 1] * 80) - 0.008 * np.sin(q[:, 0] * 130); return t, np.maximum(gone, -rip)


def person(pel, che, nec, hea, rot, sho, elb, wri, kne, ank, fingers, palm, curl, gape, toes=((0.15, 1), (-0.15, 1))):
    two = lambda a: {1: V(*a[0]), -1: V(*a[1])}; J = dict(pelvis=V(*pel), chest=V(*che), neck=V(*nec), head=V(*hea), R=turn(*rot), shoulder=two(sho), elbow=two(elb), wrist=two(wri), knee=two(kne), ankle=two(ank))
    J['hip'] = {s: J['pelvis'] + V(s * 0.082, -0.035, 0) for s in (1, -1)}; J['toe'] = {s: norm(V(toes[i][0], 0, toes[i][1])) for i, s in enumerate((1, -1))}
    F, G = two(fingers), two(palm); hd = lambda p: head((p - J['head']) @ J['R'], gape); hands = [lambda p, s=s: hand(p, J['wrist'][s], F[s], G[s], curl, s, 1.25) for s in (1, -1)]
    skin = [(lambda p: body(p, J), 0.0085, 3600), (hd, 0.0033, 3400)] + [(h, 0.0036, 1150) for h in hands]
    eyes = [(J['head'] + J['R'] @ V(s * 0.031, 0.009, 0.0785)).tolist() for s in (1, -1)]
    return J, skin, [(lambda p: gown(p, J)[0], 0.0085, 1700, lambda p: gown(p, J)[1])], gape, eyes


POSES = {
    'stand': lambda: person((0, 1.0, 0), (0, 1.38, 0.0), (0, 1.585, 0.05), (0.035, 1.735, 0.115), (14, 0, -17), ((0.18, 1.535, 0.02), (-0.18, 1.5, 0.03)), ((0.235, 1.19, -0.03), (-0.24, 1.15, 0.0)), ((0.235, 0.86, 0.08), (-0.235, 0.82, 0.1)),
                            ((0.1, 0.53, 0.05), (-0.115, 0.52, 0.07)), ((0.115, 0.075, -0.03), (-0.13, 0.075, 0.02)), ((0.02, -1, 0.15), (-0.02, -1, 0.2)), ((-0.8, 0, -0.5), (0.8, 0, -0.5)), 0.32, 0.35),
    'step': lambda: person((0, 0.97, 0), (0.02, 1.34, 0.08), (0.02, 1.53, 0.16), (-0.01, 1.66, 0.26), (8, 0, 20), ((0.19, 1.48, 0.07), (-0.16, 1.47, 0.15)), ((0.27, 1.16, -0.05), (-0.25, 1.2, 0.33)), ((0.28, 0.83, 0.06), (-0.17, 1.12, 0.64)),
                           ((0.1, 0.55, 0.22), (-0.1, 0.5, -0.02)), ((0.11, 0.075, 0.2), (-0.12, 0.13, -0.36)), ((0, -1, 0.3), (0.1, -0.1, 1)), ((-0.7, 0, -0.6), (0.2, -1, 0)), 0.42, 0.6),
    'reach': lambda: person((0, 0.98, -0.04), (0, 1.35, 0.07), (0, 1.55, 0.17), (0, 1.675, 0.285), (-4, 0, 9), ((0.19, 1.5, 0.13), (-0.19, 1.5, 0.13)), ((0.29, 1.32, 0.38), (-0.28, 1.36, 0.4)), ((0.18, 1.48, 0.66), (-0.16, 1.54, 0.67)),
                            ((0.11, 0.55, 0.12), (-0.11, 0.52, 0.02)), ((0.13, 0.075, 0.1), (-0.13, 0.09, -0.2)), ((-0.1, 0.35, 1), (0.1, 0.25, 1)), ((-0.1, -1, 0.3), (0.1, -1, 0.3)), 0.55, 1.0),
    'peek': lambda: person((-0.06, 0.99, 0), (0.05, 1.36, 0.02), (0.15, 1.545, 0.07), (0.235, 1.67, 0.14), (8, -8, -42), ((0.23, 1.475, 0.04), (-0.11, 1.53, 0.03)), ((0.42, 1.24, 0.12), (-0.2, 1.2, -0.03)), ((0.36, 1.53, 0.26), (-0.17, 0.87, 0.09)),
                           ((0.05, 0.53, 0.07), (-0.15, 0.52, 0.04)), ((0.05, 0.075, 0.0), (-0.18, 0.075, -0.04)), ((-0.15, 1, 0.1), (0, -1, 0.15)), ((0.1, 0, 1), (0.8, 0, -0.5)), 0.5, 0.45),
}


def hanging():
    """Someone wrapped in sheets, hung by the feet. Origin at the ceiling hook, body straight down."""
    def wrap(p):
        a = np.arctan2(p[:, 0], p[:, 2]); d = chain(p, [(V(0, -0.42, 0), 0.05), (V(0, -0.62, 0), 0.075), (V(0, -0.98, 0), 0.115), (V(0, -1.2, 0), 0.14), (V(0, -1.45, 0), 0.125), (V(0, -1.66, 0), 0.165)], 0.06); d = smin(d, ell(p, V(0, -1.86, 0.01), V(0.105, 0.14, 0.115)), 0.045)
        d = d + 0.007 * np.sin(p[:, 1] * 38 + 2.2 * np.sin(a * 2 + p[:, 1] * 5)) + 0.004 * np.sin(p[:, 1] * 95 + a * 3)
        for y in (-0.5, -0.88, -1.3, -1.74): d = d + 0.022 * np.exp(-((p[:, 1] - y - 0.02 * np.sin(a)) / 0.016) ** 2)
        return d
    def arms(p):
        d = None
        for s in (1, -1): e = chain(p, [(V(s * 0.16, -1.66, 0), 0.042), (V(s * 0.23, -1.9, 0.03), 0.028), (V(s * 0.21, -2.0, 0.05), 0.029), (V(s * 0.19, -2.18, 0.08), 0.0185)], 0.015); d = e if d is None else np.minimum(d, e)
        return d
    hands = [lambda p, s=s: hand(p, V(s * 0.19, -2.18, 0.08), V(-s * 0.05, -1, 0.1), V(-s, 0, 0.2), 0.35, s, 1.1) for s in (1, -1)]
    def chainy(p):
        k = np.clip(np.round(-p[:, 1] / 0.034), 0, 13); y = p[:, 1] + k * 0.034; odd = k % 2 == 1; a, b = np.where(odd, p[:, 0], p[:, 2]), np.where(odd, p[:, 2], p[:, 0]); return np.hypot(np.hypot(a, y - np.clip(y, -0.012, 0.012)) - 0.011, b) - 0.0042
    return None, [(arms, 0.0065, 700)] + [(h, 0.0036, 900) for h in hands], [(wrap, 0.0085, 2400), (chainy, 0.0025, 900)], 0, []


def mesh(f, step, tris, gone=None):
    lo, hi = V(-0.75, -2.5, -0.6), V(0.75, 2.05, 1.05); g = [np.arange(lo[i], hi[i], 0.04, np.float32) for i in range(3)]; c = np.stack(np.meshgrid(*g, indexing='ij'), -1).reshape(-1, 3); near = c[np.abs(f(c)) < 0.07]; lo, hi = near.min(0) - 0.045, near.max(0) + 0.045
    n = np.ceil((hi - lo) / step).astype(int) + 1; ax = [lo[i] + np.arange(n[i], dtype=np.float32) * step for i in range(3)]; vol = np.empty(n, np.float32)
    for i in range(0, n[0], 12): b = np.stack(np.meshgrid(ax[0][i:i + 12], ax[1], ax[2], indexing='ij'), -1); vol[i:i + 12] = f(b.reshape(-1, 3)).reshape(b.shape[:3])
    v, t, _, _ = marching_cubes(vol, 0, spacing=(step,) * 3); v = (v + lo).astype(np.float32); t = t.astype(np.int32)
    if gone: t = t[(gone(v) < 0)[t].all(1)]; keep, t = np.unique(t, return_inverse=True); v = v[keep]; t = t.reshape(-1, 3).astype(np.int32)
    for agg in (3, 5, 7, 8):
        if len(t) > tris * 1.1: v, t = fast_simplification.simplify(v, t, target_count=tris, agg=agg)
    return v, t


def gradient(f, v, e=0.0025):
    g = np.stack([f(v + V(*(e if k == i else 0 for k in range(3)))) - f(v - V(*(e if k == i else 0 for k in range(3)))) for i in range(3)], 1); return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)


def bake(name):
    J, skin, cloth, gape, eyes = hanging() if name == 'hang' else POSES[name](); every = lambda p: np.min([f(p) if not g else np.maximum(f(p), g[0](p)) for f, _, _, *g in skin + cloth], 0); out = {}
    for mat, parts in (('skin', skin), ('cloth', cloth)):
        P, N, U, C, T, base = [], [], [], [], [], 0
        for i, (f, step, tris, *gone) in enumerate(parts):
            v, t = mesh(f, step, tris, *gone); n = gradient(f, v); a = v[t]; face = np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]); flip = (face * n[t].sum(1)).sum(1) < 0; t[flip] = t[flip][:, ::-1]
            ao = np.ones(len(v))
            for h, w in ((0.012, 0.3), (0.04, 0.35), (0.1, 0.35)): ao -= w * np.clip(1 - every(v + n * h) / h, 0, 1)
            c = np.repeat((0.18 + 0.82 * np.clip(ao, 0, 1))[:, None], 3, 1); wave = lambda k, s: 0.5 + 0.5 * np.sin(v[:, 0] * k + s) * np.sin(v[:, 1] * k * 1.3 + 2 * s) * np.sin(v[:, 2] * k * 0.9 + s * 3)
            if mat == 'skin':
                if J is not None:
                    if i == 1: dark, raw = hollow((v - J['head']) @ J['R'], gape); c *= (1 - raw[:, None] * (1 - V(0.75, 0.32, 0.28))) * (1 - 0.97 * dark[:, None])
                    ends = np.min([np.linalg.norm(v - J['wrist'][s], axis=1) for s in (1, -1)], 0); k = sm(0.09, 0.2, ends) if i > 1 else 0 * ends
                    k = np.maximum(k, sm(0.3, 0.02, v[:, 1]) * 0.7); c *= 1 - k[:, None] * (1 - V(0.42, 0.33, 0.33))
                else: c *= V(0.8, 0.78, 0.85) * (1 - (sm(-2.15, -2.4, v[:, 1]) * 0.6)[:, None])
                c *= 1 - 0.25 * wave(17, 1.0)[:, None] * V(0.6, 1, 1)
            else:
                if J is not None:
                    blood = sm(0.45, 0.75, wave(9, 2.0) + 0.5 * sm(0.25, 0.0, np.abs(v[:, 1] - J['chest'][1]))) * (n[:, 2] > -0.2); low = sm(0.95, 0.45, v[:, 1])
                else: blood = sm(-1.6, -1.95, v[:, 1]) * sm(0.35, 0.6, wave(11, 1.0) + 0.3); low = 0 * blood
                if J is None and i == 1: c *= 0.25
                c *= (1 - 0.72 * blood[:, None] * (1 - V(0.5, 0.12, 0.1))) * (1 - 0.45 * low[:, None])
            if gone:  # an open garment: add its inside
                m = len(v); v, n, c, t = np.concatenate([v - n * 0.0005, v - n * 0.004]), np.concatenate([n, -n]), np.concatenate([c, c * 0.45]), np.concatenate([t, t[:, ::-1] + m])
            a = v[t]; c = c * (0.7 if mat == 'skin' else 0.5)
            # Texture pinned from whichever side each triangle faces; corners shared between sides are doubled
            side = np.abs(np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0])).argmax(1); key = t.astype(np.int64) * 3 + side[:, None]; uniq, idx = np.unique(key.ravel(), return_inverse=True); vi, s = uniq // 3, uniq % 3
            uv = np.where((s == 0)[:, None], v[vi][:, [2, 1]], np.where((s == 1)[:, None], v[vi][:, [0, 2]], v[vi][:, [0, 1]]))
            P.append(v[vi]); N.append(n[vi]); U.append(uv * (2.6 if mat == 'skin' else 1.3) + i * 0.37); C.append(c[vi]); T.append(idx.reshape(-1, 3) + base); base += len(vi)
        out[mat] = [np.concatenate(k) for k in (P, N, U, C, T)]
    return name, out, eyes


if __name__ == '__main__':
    names = [*POSES, 'hang']; head_, blob = [], b''
    with Pool(4) as pool: done = pool.map(bake, names, chunksize=1)
    for name, out, eyes in done:
        e = {'name': name, 'eyes': [[round(float(k), 4) for k in p] for p in eyes], 'parts': []}
        for mat, (P, N, U, C, T) in out.items():
            assert len(P) < 65536; e['parts'].append({'mat': mat, 'verts': len(P), 'tris': len(T), 'at': len(blob)})
            for a in (np.round(P * 10000).astype('<i2'), np.round(U * 4000).astype('<i2'), np.concatenate([np.round(N * 127).astype(np.int8), np.zeros((len(N), 1), np.int8)], 1), np.concatenate([np.round(np.clip(C, 0, 1) * 255).astype(np.uint8), np.full((len(C), 1), 255, np.uint8)], 1), T.astype('<u2')): blob += a.tobytes()
            blob += b'\0' * (-len(blob) % 4)
        head_.append(e); print(name, [(k['mat'], k['verts'], k['tris']) for k in e['parts']])
    h = json.dumps(head_, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4); open(f'{sys.argv[1]}/monster.bin', 'wb').write(struct.pack('<I', len(h)) + h + blob); print(4 + len(h) + len(blob), 'bytes')
