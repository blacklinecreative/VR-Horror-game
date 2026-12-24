// What waits above the lamps of the asylum. Everything here hangs or stands higher than anybody can reach.
import { add, dist, distToOutline, pointInPoly } from './geom.js';

const at3 = (p, y) => [p[0], y, p[1]];
/** A flat shape on a wall that needs no light: panes, moonlight, shapes behind glass. pts: [along, height]. */
function pane(b, W, pts, off, col) { const c = pts.map(() => col); b.quad('glow', pts.map(([x, y]) => at3(add(add(W.w.a, W.u, x), W.n, off), y)), [W.n[0], 0, W.n[1]], pts.map(() => [0, 0]), c); }
const on = (W, x, off) => add(add(W.w.a, W.u, x), W.n, off), turnOf = (W) => Math.atan2(W.u[1], W.u[0]);
function bars(b, W, x, y0, y1, w, n, t = 0.35) { for (let i = 1; i < n; i++) { const p = on(W, x - w / 2 + w * i / n, 0.035); b.tube('metal', at3(p, y0), at3(p, y1), 0.011, t, 6); } }
function rim(b, W, x, y0, y1, w, key = 'metal', t = 0.35) { const A = turnOf(W); for (const y of [y0, y1]) b.box(key, at3(on(W, x, 0.03), y), [w + 0.14, 0.08, 0.07], A, t); for (const s of [-1, 1]) b.box(key, at3(on(W, x + s * (w / 2 + 0.035), 0.03), (y0 + y1) / 2), [0.07, y1 - y0, 0.07], A, t); }
/** Someone standing behind glass, only an outline. */
function figure(b, W, x, y, h, col, lean, from = 0) { // from: leave out everything below this part of the body
  const L = [[0, 0.15], [0.35, 0.15], [0.62, 0.195], [0.74, 0.205], [0.79, 0.185], [0.825, 0.115], [0.845, 0.055], [0.87, 0.052], [0.89, 0.072], [0.925, 0.083], [0.96, 0.074], [0.985, 0.048], [1, 0.012]], haze = col.map((v) => v * 4.5);
  for (const [grow, c, o] of [[0.02, haze, 0.012], [0, col, 0.016]]) for (let i = 0; i < L.length - 1; i++) { if (L[i][0] < from) continue; const [y0, w0] = L[i], [y1, w1] = L[i + 1], e = (k) => x + lean * k * h, up = i === L.length - 2 ? grow : 0, a = (w0 + grow) * h, z = (w1 + grow) * h; pane(b, W, [[e(y0) - a, y + y0 * h], [e(y0) + a, y + y0 * h], [e(y1) + z, y + (y1 + up) * h], [e(y1) - z, y + (y1 + up) * h]], o, c); }
}

const PARTS = {
  /** Tall barred windows with a sick moon behind them. */
  windows(b, W) { const { L, H, T, r } = W, y0 = H + 0.35, y1 = T - 0.45; if (L < 1.1 || y1 - y0 < 0.7) return; const n = Math.max(1, Math.floor(L / 1.9)); for (let i = 0; i < n; i++) { const x = L * (i + 0.5) / n, w = 0.72, q = 0.5 + r() * 0.5, lo = [0.05 * q, 0.075 * q, 0.1 * q], hi = [0.11 * q, 0.16 * q, 0.2 * q]; const k = [[x - w / 2, y0], [x + w / 2, y0], [x + w / 2, y1], [x - w / 2, y1]]; b.quad('glow', k.map(([a, y]) => at3(on(W, a, 0.008), y)), [W.n[0], 0, W.n[1]], k.map(() => [0, 0]), [lo, lo, hi, hi]); if (r() < 0.16) figure(b, W, x + (r() - 0.5) * 0.2, y0, Math.min(1.5, y1 - y0) * 0.82, [0.008, 0.01, 0.013], (r() - 0.5) * 0.1); rim(b, W, x, y0, y1, w); bars(b, W, x, y0, y1, w, 6); for (const f of [0.33, 0.67]) b.box('metal', at3(on(W, x, 0.03), y0 + (y1 - y0) * f), [w, 0.03, 0.03], turnOf(W), 0.35); } },
  /** A viewing gallery round the theatre. The seats were for students. Some never left. */
  watchers(b, W) {
    const { L, H, T, r } = W, y0 = H + 0.75, y1 = Math.min(T - 0.5, y0 + 1.35), A = turnOf(W); if (L < 1.2) return; const n = Math.max(1, Math.round((L - 0.3) / 1.05)), w = (L - 0.3) / n;
    for (let i = 0; i < n; i++) { const x = 0.15 + w * (i + 0.5), q = 0.6 + r() * 0.5, lo = [0.034 * q, 0.047 * q, 0.036 * q], hi = [0.008 * q, 0.013 * q, 0.012 * q], k = [[x - w / 2, y0], [x + w / 2, y0], [x + w / 2, y1], [x - w / 2, y1]]; b.quad('glow', k.map(([a, y]) => at3(on(W, a, 0.008), y)), [W.n[0], 0, W.n[1]], k.map(() => [0, 0]), [lo, lo, hi, hi]); if (r() < 0.45) figure(b, W, x + (r() - 0.5) * 0.35, y0, (y1 - y0) * (0.72 + r() * 0.2), [0.004, 0.005, 0.005], (r() - 0.5) * 0.12); b.box('metal', at3(on(W, x - w / 2, 0.03), (y0 + y1) / 2), [0.06, y1 - y0, 0.06], A, 0.4); }
    for (const y of [y0 - 0.05, y1 + 0.05]) b.box('metal', at3(on(W, L / 2, 0.05), y), [L, 0.1, 0.12], A, 0.4); b.tube('metal', at3(on(W, 0.05, 0.16), y0 - 0.02), at3(on(W, L - 0.05, 0.16), y0 - 0.02), 0.022, 0.6);
  },
  cables(b, W) { const { L, H, T } = W, A = turnOf(W); for (const [y, R] of [[H + 0.35, 0.05], [H + 0.5, 0.03], [T - 0.2, 0.06]]) if (y < T - 0.1) b.tube('metal', at3(on(W, 0, 0.1), y), at3(on(W, L, 0.1), y), R, 0.35, 8); for (let x = 0.6; x < L - 0.3; x += 1.8) b.box('metal', at3(on(W, x, 0.07), H + 0.42), [0.05, 0.36, 0.14], A, 0.3); },
  /** Cold drawers, all the way up. More than any town should need. */
  hatches(b, W) {
    const { L, H, T, r, dusk } = W, A = turnOf(W), nx = Math.floor((L - 0.2) / 0.78), y0 = H + 0.12, ny = Math.floor((T - 0.25 - y0) / 0.6); if (nx < 1) return; const w = (L - 0.2) / nx;
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const x = 0.1 + w * (i + 0.5), y = y0 + 0.6 * (j + 0.5), t = dusk(y) * (0.75 + r() * 0.3); if (r() < 0.07) { b.box('leather', at3(on(W, x, 0.012), y), [w - 0.05, 0.54, 0.02], A, 0.05); continue; } b.box('metal', at3(on(W, x, 0.02), y), [w - 0.05, 0.54, 0.04], A, t); b.box('metal', at3(on(W, x + w * 0.3, 0.055), y), [0.15, 0.026, 0.03], A, t * 0.5); }
  },
  pipework(b, W) {
    const { L, H, T, r } = W; for (const f of [0.22, 0.5, 0.82]) { const y = H + (T - H) * f, R = 0.05 + r() * 0.1; b.tube('metal', at3(on(W, 0, R + 0.06), y), at3(on(W, L, R + 0.06), y), R, 0.42, 10); for (let x = 0.5 + r(); x < L; x += 1.7) b.tube('metal', at3(on(W, x, R + 0.06), y), at3(on(W, x + 0.09, R + 0.06), y), R + 0.022, 0.3, 10, true); }
    for (let x = 0.45 + r() * 0.8; x < L - 0.3; x += 1.1 + r() * 1.6) { const R = 0.035 + r() * 0.05; b.tube('metal', at3(on(W, x, R + 0.02), H - 0.2), at3(on(W, x, R + 0.02), T), R, 0.4, 8); if (r() < 0.5) { const y = H + 0.4 + r() * Math.min(1.5, T - H - 0.6), p = on(W, x, R * 2 + 0.04), q = add(p, W.n, 0.05); b.tube('metal', at3(p, y), at3(q, y), 0.012, 0.6, 6); b.tube('metal', at3(q, y), at3(add(q, W.n, 0.012), y), 0.09, 0.55, 12, true); } }
  },
  /** One slit of grey light at the very top of the shaft. */
  slit(b, W) { const { L, T, r } = W; if (L < 1 || r() < 0.45) return; const x = L / 2, w = 0.5, y0 = T - 0.95, y1 = T - 0.5; pane(b, W, [[x - w / 2, y0], [x + w / 2, y0], [x + w / 2, y1], [x - w / 2, y1]], 0.008, [0.2, 0.25, 0.28]); if (r() < 0.4) figure(b, W, x, y0 - 0.62 * 1.1, 1.1, [0.01, 0.012, 0.014], 0, 0.62); rim(b, W, x, y0, y1, w); bars(b, W, x, y0, y1, w, 5); },
  /** Patient files on shelves nobody can get to any more. */
  files(b, W) { const { L, H, T, r, dusk } = W, A = turnOf(W); if (L < 1) return; for (let y = H + 0.12; y < T - 0.35; y += 0.4) { b.box('wood', at3(on(W, L / 2, 0.09), y), [L - 0.04, 0.03, 0.18], A, dusk(y) * 0.55); for (let x = 0.08; x < L - 0.15;) { const w = 0.12 + r() * 0.3, h = 0.24 + r() * 0.09; if (r() > 0.2) b.box(['leather', 'cloth', 'wood'][Math.floor(r() * 3)], at3(on(W, x + w / 2, 0.08), y + 0.015 + h / 2), [w - 0.01, h, 0.14], A + (r() - 0.5) * 0.04, dusk(y) * (0.45 + r() * 0.4), 3); x += w; } } },

  /** Two small lights, close together, in a dark corner of the ceiling. */
  eyes(b, X) { const { C, T, r, at } = X; if (r() > 0.4) return; const c = C[Math.floor(r() * C.length)], d = dist(c, at) || 1, v = [(at[0] - c[0]) / d, (at[1] - c[1]) / d], p = add(c, v, 0.24), y = T - 0.42; if (!pointInPoly(p, C)) return; const side = [-v[1], v[0]], k = 0.55; b.soft('leather', at3(add(p, v, -0.08), y + 0.02), [0.2, 0.24, 0.2], 0, 0.05, 0.09); for (const s of [-1, 1]) b.box('glow', at3(add(add(p, side, s * 0.033), v, 0.03), y + 0.02), [0.012, 0.012, 0.012], Math.atan2(side[1], side[0]), k); },
  /** Grated walkways, slack chains and hooks. */
  catwalk(b, X) {
    const { C, box, H, T, r, at } = X, c = Math.cos(box.angle), q = Math.sin(box.angle), P = (x, z) => [box.center[0] + x * c - z * q, box.center[1] + x * q + z * c], y = Math.min(T - 1.3, H + 1.9), z = box.depth * 0.22 * (r() < 0.5 ? -1 : 1), half = box.length / 2;
    if (y > H + 0.3 && C.every((k) => { const e = [k[0] - box.center[0], k[1] - box.center[1]]; return Math.abs(Math.abs(e[0] * c + e[1] * q) - half) < 0.1; })) { for (const s of [-0.3, 0.3]) { b.tube('metal', at3(P(-half, z + s), y), at3(P(half, z + s), y), 0.03, 0.35, 6); b.tube('metal', at3(P(-half, z + s), y + 0.95), at3(P(half, z + s), y + 0.95), 0.016, 0.35, 6); } const n = Math.round(box.length / 0.13); for (let i = 1; i < n; i++) { const x = -half + box.length * i / n; b.box('metal', at3(P(x, z), y), [0.02, 0.03, 0.6], box.angle, 0.32); if (i % 9 === 0) for (const s of [-0.3, 0.3]) b.tube('metal', at3(P(x, z + s), y), at3(P(x, z + s), y + 0.95), 0.012, 0.35, 5); } }
    for (let i = 0; i < 5; i++) { const p = P((r() - 0.5) * box.length * 0.8, (r() - 0.5) * box.depth * 0.8); if (!pointInPoly(p, C) || distToOutline(p, C) < 0.2 || dist(p, at) < 0.4) continue; const lo = 2.5 + r() * 1.4; for (let k = lo; k < Math.min(T - 0.05, lo + 1.6); k += 0.07) { const f = Math.round((k - lo) / 0.07) % 2; b.box('metal', at3(p, k), f ? [0.034, 0.075, 0.01] : [0.01, 0.075, 0.034], 0.4, 0.4); } b.tube('metal', at3(p, Math.min(T - 0.1, lo + 1.5)), at3(p, T), 0.012, 0.3, 5); b.tube('metal', at3(p, lo - 0.09), at3(add(p, [1, 0], 0.05), lo - 0.03), 0.01, 0.5, 5); b.tube('metal', at3(p, lo - 0.09), at3(p, lo + 0.02), 0.01, 0.5, 5); }
  },
  /** Rag dolls, all hung by their feet, all facing the middle of the room. */
  dolls(b, X) {
    const { C, box, T, r, at } = X, c = Math.cos(box.angle), q = Math.sin(box.angle); let made = 0; const n = Math.min(9, 3 + Math.round(box.length * box.depth / 4));
    for (let i = 0; i < 40 && made < n; i++) { const x = (r() - 0.5) * box.length, z = (r() - 0.5) * box.depth, p = [box.center[0] + x * c - z * q, box.center[1] + x * q + z * c]; if (!pointInPoly(p, C) || distToOutline(p, C) < 0.25 || dist(p, at) < 0.5) continue; made++; const y = 2.62 + r() * 0.9, A = Math.atan2(at[1] - p[1], at[0] - p[0]) + Math.PI / 2, s = 0.8 + r() * 0.35, t = 0.4 + r() * 0.35, u = [Math.cos(A), Math.sin(A)], f = [-u[1], u[0]], g = (a, h, o = 0) => at3(add(add(p, u, a * s), f, -o * s), y + h * s); if (y + 0.5 > T) continue;
      b.tube('leather', g(0, 0.44), at3(p, T), 0.0035, 0.4, 4); b.soft('cloth', g(0, 0.02), [0.13 * s, 0.14 * s, 0.12 * s], A, t * 1.25, 0.05); b.soft(r() < 0.5 ? 'cloth' : 'leather', g(0, 0.17), [0.12 * s, 0.18 * s, 0.08 * s], A, t, 0.03); for (const e of [-1, 1]) { b.tube('cloth', g(e * 0.03, 0.25), g(e * 0.018, 0.44), 0.017 * s, t, 6, true); b.tube('cloth', g(e * 0.06, 0.13), g(e * (0.09 + r() * 0.04), -0.04), 0.013 * s, t, 6, true); b.box('leather', g(e * 0.028, 0.02, 0.062), [0.018 * s, 0.018 * s, 0.006], A, 0.05); }
    }
  },
};

export function overhead(b, kind, X) { if (kind) PARTS[kind](b, X); if (kind === 'dolls' || kind === 'catwalk') PARTS.eyes(b, X); }
