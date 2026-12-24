// Everything above the first storey of a hall: upper walls with windows or balconies, and a vault, a dome or a painted ceiling.
// The walls always rise straight up from the real ones, so what can be touched stays exactly where it is.
import { add, area, boundingBox, centroid, dist, lerp2 } from './geom.js';
import { bookwall, PROFILE, wrapDir } from './halls.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), UP = [0, 1, 0];
/** Can every wall be seen from the middle? Only then does a vault close over the room. */
function round(C, m) { const way = Math.sign(C.reduce((t, a, i) => { const b = C[(i + 1) % C.length]; return t + a[0] * b[1] - b[0] * a[1]; }, 0)); return C.every((a, i) => { const b = C[(i + 1) % C.length], L = dist(a, b) || 1; return ((b[0] - a[0]) * (m[1] - a[1]) - (b[1] - a[1]) * (m[0] - a[0])) * way / L > 0.12; }); }

/** How high a hall goes. st.tall: { up, vault, inset (1 = closes in a point), ... }. T: where the vault begins. top: the highest point. */
export function planHeights(st, C, H) {
  const K = st.tall; if (!K) return { on: false, T: H, top: H }; const box = boundingBox(C), slim = Math.min(box.length, box.depth), size = clamp(0.72 + area(C) / 45, 0.76, 1.12), T = H + K.up * size, mid = centroid(C), closes = round(C, mid), vault = closes ? Math.min(K.vault * size, slim * 0.8 + 0.5) : 0; return { on: true, K, T, vault, closes, mid, top: T + vault, slim };
}

export const Heights = {
  /** Light for the upper storey, planned before anything is drawn. */
  upperLights(X) {
    const { high, H, lights, st } = X; if (!high.on) return; const { K, T, mid, top } = high, k = K.light || [3.2, 2.7, 2.1]; lights.push({ p: [mid[0], H + (top - H) * 0.5, mid[1]], c: k, size: 0.9 });
    if (K.upper?.includes('window')) { const day = st.daylight || [1.5, 1.6, 1.7]; for (const w of [...X.walls].sort((a, b) => b.L - a.L).slice(0, 2)) { const p = add(lerp2(w.a, w.b, 0.5), w.n, 0.3); lights.push({ p: [p[0], (H + T) / 2, p[1]], dir: [w.n[0] * 0.86, -0.5, w.n[1] * 0.86], c: day.map((v) => v * 2.4), size: 0.8 }); } }
  },

  *upper(X) {
    const { s, st, H, T, walls, high } = X, { K } = high, gilt = st.trim || 'gold', wall = K.wall || st.wall, scale = K.wallScale || st.wallScale || 0.8, tint = K.wallTint || st.wallTint || 1, P = (p, y) => [p[0], y, p[1]];
    for (const w of walls) {
      const N = [w.n[0], 0, w.n[1]], m = { m0: w.m[0], m1: w.m[1] }; s.wall(wall, w.a, w.b, H, T, w.n, { scale, tint, step: 0.5, quick: true, v0: H * scale }); yield;
      if (st.noCrown) s.mold(st.base || 'slate', P(w.a, T), P(w.b, T), N, UP, [[0, -0.16], [0.05, -0.13], [0.09, -0.05], [0.09, 0.03], [0, 0.03]], m); else { s.mold(st.crown || 'plaster', P(w.a, T), P(w.b, T), N, UP, PROFILE.crown, m); s.mold(gilt, P(add(w.a, w.n, 0.052), T - 0.17), P(add(w.b, w.n, 0.052), T - 0.17), N, UP, PROFILE.thin, m); }
      if (K.gallery) yield* this.balcony(X, w); if (w.L < 0.75) continue;
      const n = Math.max(1, Math.round(w.L / (K.bay || 1.45))), W = w.L / n, list = K.upper || ['field'];
      for (let i = 0; i < n; i++) { const b = { w, W, c: add(w.a, w.u, W * (i + 0.5)), i: Math.min(i, n - 1 - i) }, kind = list[b.i % list.length], y0 = H + (K.gallery ? 0.16 : 0.42), y1 = T - 0.42; if (y1 - y0 > 0.5) { UPPER[kind](this, X, b, y0, y1); yield; } if (st.pilasters && i && y1 - y0 > 0.8) { this.pilaster(X, add(w.a, w.u, W * i), w, st.pilasters, H + 0.02, T); yield; } }
    }
    yield* this.vault(X);
  },

  /** A walkway along the wall with a railing, far above anybody's reach. */
  *balcony(X, w) {
    const { s, st, H, high } = X, D = Math.min(0.62, high.slim * 0.2), N = [w.n[0], 0, w.n[1]], key = high.K.gallery, gilt = st.trim || 'gold', m = { m0: w.m[0], m1: w.m[1] }, P = (p, y) => [p[0], y, p[1]];
    s.mold(key, P(w.a, H), P(w.b, H), N, UP, [[0.012, -0.3], [0.05, -0.27], [0.07, -0.14], [D - 0.05, -0.1], [D, -0.08], [D, 0.05], [D - 0.05, 0.06], [0, 0.06]], m); s.mold(gilt, P(add(w.a, w.n, D), H - 0.05), P(add(w.b, w.n, D), H - 0.05), N, UP, PROFILE.thin, m); yield;
    const R = D - 0.06, a = add(w.a, w.u, w.m[0] * R), L = w.L - (w.m[0] + w.m[1]) * R; if (L < 0.2) return; const at = (x, y) => { const p = add(add(a, w.u, x), w.n, R); return [p[0], y, p[1]]; }, n = Math.max(2, Math.round(L / 0.2));
    for (let i = 0; i < n; i++) { s.lathe(gilt, at(L * (i + 0.5) / n, H + 0.06), [[0.022, 0], [0.012, 0.05], [0.03, 0.2], [0.024, 0.3], [0.01, 0.48], [0.016, 0.72], [0.022, 0.78]], { seg: 6 }); if (i % 6 === 5) yield; }
    s.mold(key, P(add(w.a, w.n, R - 0.04), H + 0.84), P(add(w.b, w.n, R - 0.04), H + 0.84), N, UP, [[0, -0.01], [0.07, -0.01], [0.085, 0.02], [0.07, 0.05], [0, 0.06], [-0.01, 0.02], [0, -0.01]], { m0: w.m[0], m1: w.m[1] });
    for (let x = 0.5; x < w.L - 0.3; x += 1.45) { const c = add(w.a, w.u, x), A = Math.atan2(w.u[1], w.u[0]); for (let k = 0; k < 4; k++) { const d = D * (0.85 - k * 0.2), q = add(c, w.n, d / 2); s.box(key, [q[0], H - 0.15 - k * 0.075, q[1]], [0.1, 0.08, d], A, { bottom: true }); } } yield;
  },

  /** Closes the room: strips curve in from every wall to a panel in the middle, or to a single point. */
  *vault(X) {
    const { s, st, C, T, high } = X, { K, vault: h, closes, mid } = high, box = boundingBox(C), F = K.inset ?? 0.42, glass = K.glass, key = glass ? `view:${glass}` : K.key || st.ceiling || 'plaster', tint = K.tint || st.ceilingTint || 1, gilt = st.trim || 'gold', rib = K.rib || gilt; if (glass) X.air.sky = glass;
    if (!closes) { if (glass) this.skylight({ ...X, H: T }, box); else yield* s.floor(key, C, T, false, { scale: 0.4, angle: box.angle, step: 0.6, tint, quick: true }); return; }
    const rows = F > 0.9 ? 9 : 6, ring = (p, j) => { const f = Math.PI / 2 * j / rows, q = lerp2(p, mid, F * (1 - Math.cos(f)) * (F > 0.9 ? 0.985 : 1)); return [q[0], T + h * Math.sin(f), q[1]]; }, set = s.set(key);
    for (const w of X.walls) {
      const k = glass ? Math.max(1, Math.round(w.L / 0.9)) : Math.max(1, Math.round(w.L / 0.5)), at = []; for (let j = 0; j <= rows; j++) { const f = Math.PI / 2 * j / rows, n = [w.n[0] * Math.cos(f), -Math.sin(f), w.n[1] * Math.cos(f)]; for (let i = 0; i <= k; i++) { const p = ring(lerp2(w.a, w.b, i / k), j); at.push(s.point(set, ...p, n, w.L * i / k * 0.5, j / rows * (h + 0.5) * 0.7, tint, true)); } }
      for (let j = 0; j < rows; j++) for (let i = 0; i < k; i++) { const e = j * (k + 1) + i, n = [w.n[0], -0.6, w.n[1]]; s.tri(set, at[e], at[e + 1], at[e + k + 2], n); s.tri(set, at[e], at[e + k + 2], at[e + k + 1], n); } yield;
      const n = Math.max(1, Math.round(w.L / (glass ? 0.9 : K.bay || 1.45))); for (let i = 0; i < n; i++) { const p = lerp2(w.a, w.b, i / n), r = i ? 0.02 : 0.034; for (let j = 0; j < rows; j++) s.tube(rib, ring(p, j), ring(p, j + 1), r, r, { seg: 6 }); }
      if (glass || K.rings) for (let j = 1; j < rows; j += 2) s.tube(rib, ring(w.a, j), ring(w.b, j), 0.016, 0.016, { seg: 5 }); yield;
    }
    const top = T + h; if (F > 0.9) { s.lathe(gilt, [mid[0], top - 0.1, mid[1]], [[0.001, -0.2], [0.05, -0.16], [0.03, -0.08], [0.12, 0], [0.2, 0.08], [0.2, 0.12]], { seg: 16 }); return; }
    const I = C.map((p) => lerp2(p, mid, F)), ib = boundingBox(I), c = Math.cos(ib.angle), q = Math.sin(ib.angle), loc = (p) => [(p[0] - ib.center[0]) * c + (p[1] - ib.center[1]) * q, -(p[0] - ib.center[0]) * q + (p[1] - ib.center[1]) * c];
    if (K.fresco) { // the painting fills the panel, turned so that its long side follows the room's
      const [name, a] = K.fresco, k = `art:${name}`; this.need(k); const turn = (a < 1) === (ib.length > ib.depth), W = turn ? ib.depth : ib.length, D = turn ? ib.length : ib.depth, e = Math.max(W / a, D), u = W / (e * a), v = D / e; yield* s.floor(k, I, top, false, { step: 0.5, quick: true, tint: K.paint || 1.15, map: (p) => { const [x, z] = loc(p); return turn ? [0.5 - z / W * u, 0.5 + x / D * v] : [0.5 + x / W * u, 0.5 + z / D * v]; } });
    } else if (K.lantern) { for (const g = s.floor(`view:${K.lantern}`, I, top + 0.3, false, { step: 9 }); !g.next().done;); X.air.sky = K.lantern; for (const [i, p] of I.entries()) { const e = I[(i + 1) % I.length], L = dist(p, e); if (L < 0.05) continue; let n = [-(e[1] - p[1]) / L, (e[0] - p[0]) / L]; const m = lerp2(p, e, 0.5); if ((mid[0] - m[0]) * n[0] + (mid[1] - m[1]) * n[1] < 0) n = [-n[0], -n[1]]; s.wall('plaster', p, e, top, top + 0.3, n, { step: 0.6, quick: true, tint }); }
      const R = (x, z) => [ib.center[0] + x * c - z * q, ib.center[1] + x * q + z * c], nx = Math.max(2, Math.round(ib.length / 0.6)), nz = Math.max(2, Math.round(ib.depth / 0.6)); for (let i = 1; i < nx; i++) { const p = R(ib.length * (i / nx - 0.5), 0); s.box(rib, [p[0], top + 0.26, p[1]], [0.03, 0.05, ib.depth], ib.angle, { bottom: true, step: 2 }); } for (let i = 1; i < nz; i++) { const p = R(0, ib.depth * (i / nz - 0.5)); s.box(rib, [p[0], top + 0.26, p[1]], [ib.length, 0.05, 0.03], ib.angle, { bottom: true, step: 2 }); }
    } else yield* s.floor(K.key || st.ceiling || 'plaster', I, top, false, { scale: 0.4, angle: ib.angle, step: 0.5, tint, quick: true });
    yield; I.forEach((p, i) => { const e = I[(i + 1) % I.length]; s.tube(gilt, [p[0], top - 0.01, p[1]], [e[0], top - 0.01, e[1]], 0.05, 0.05, { seg: 8 }); const a = lerp2(p, mid, 0.07), b = lerp2(e, mid, 0.07); s.tube(gilt, [a[0], top, a[1]], [b[0], top, b[1]], 0.018, 0.018, { seg: 6 }); });
    if (!K.fresco && !K.lantern) s.lathe(gilt, [mid[0], top - 0.05, mid[1]], [[0.001, -0.08], [0.05, -0.06], [0.08, 0], [0.2, 0.02], [0.24, 0.05]], { seg: 16 });
  },
};

/** What can fill a stretch of upper wall. b: { w, c, W }. */
const UPPER = {
  field: (H, X, b, y0, y1) => X.s.frame(X.st.panels || X.st.trim || 'gold', [b.c[0], (y0 + y1) / 2, b.c[1]], wrapDir(b.w.n), UP, b.W - 0.3, y1 - y0, [b.w.n[0], 0, b.w.n[1]], PROFILE.thin),
  /** Tall, with a round head and the sky behind it. */
  window: (H, X, b, y0, y1) => {
    const { s, st } = X, { w, c } = b, R = wrapDir(w.n), N = [w.n[0], 0, w.n[1]], W = Math.min(1.25, b.W - 0.42), r = W / 2; if (W < 0.35 || y1 - y0 < W) return UPPER.field(H, X, b, y0, y1); const ys = y1 - r, at = (x, y, o) => [c[0] + R[0] * x + N[0] * o, y, c[1] + R[2] * x + N[2] * o], key = st.windowKey || 'marble_white', view = `view:${st.view || 'garden'}`, A = Math.atan2(R[2], R[0]), set = s.set(view), n = 10;
    s.sheet(view, at(-r, y0, 0.006), R.map((v) => v * W), [0, ys - y0, 0], N, { step: 9 }); const m = s.point(set, ...at(0, ys, 0.006), N, 0, 0, 1, true), rim = []; for (let i = 0; i <= n; i++) { const a = Math.PI * i / n; rim.push(s.point(set, ...at(Math.cos(a) * r, ys + Math.sin(a) * r, 0.006), N, 0, 0, 1, true)); } for (let i = 0; i < n; i++) s.tri(set, m, rim[i], rim[i + 1], N);
    for (let i = 0; i < n; i++) { const p = (k, q) => at(Math.cos(Math.PI * k / n) * q, ys + Math.sin(Math.PI * k / n) * q, 0.03); s.tube(key, p(i, r + 0.04), p(i + 1, r + 0.04), 0.05, 0.05, { seg: 7, scale: 2 }); s.tube(key, p(i, r * 0.5), p(i + 1, r * 0.5), 0.012, 0.012, { seg: 4 }); } for (let i = 1; i < 6; i++) { const a = Math.PI * i / 6; s.tube(key, at(Math.cos(a) * r * 0.5, ys + Math.sin(a) * r * 0.5, 0.02), at(Math.cos(a) * r, ys + Math.sin(a) * r, 0.02), 0.012, 0.012, { seg: 4 }); }
    for (const e of [-1, 1]) s.tube(key, at(e * (r + 0.04), y0, 0.03), at(e * (r + 0.04), ys, 0.03), 0.05, 0.05, { seg: 7, scale: 2 }); s.box(key, at(0, y0 - 0.04, 0.06), [W + 0.3, 0.08, 0.14], A, { bottom: true }); s.box(key, at(0, ys, 0.02), [W, 0.045, 0.035], A, { bottom: true, step: 1 }); for (const x of [-W / 6, W / 6]) s.box(key, at(x, (y0 + ys) / 2, 0.018), [0.022, ys - y0, 0.03], A, { step: 2 }); const k = Math.max(1, Math.round((ys - y0) / 0.55)); for (let i = 1; i < k; i++) s.box(key, at(0, y0 + (ys - y0) * i / k, 0.016), [W, 0.022, 0.026], A, { step: 2, bottom: true });
    s.lathe(st.trim || 'gold', at(0, y1 + 0.03, 0.07), [[0.001, -0.1], [0.05, -0.07], [0.075, 0], [0.05, 0.07], [0.001, 0.1]], { seg: 10 });
  },
  banner: (H, X, b, y0, y1) => { const { s, st } = X, { w, c } = b, x = Math.min(0.85, b.W - 0.35), p = add(c, w.u, -x / 2), g = st.trim || 'gold', k = st.banner || st.curtains || st.cloth || 'velvet_red'; if (x < 0.25) return; s.cloth(k, p, w.u, w.n, x, y0 - 0.1, y1, { folds: 2.4, depth: 0.03, off: 0.06 }); s.cloth(g, p, w.u, w.n, x, y0 - 0.17, y0 - 0.1, { folds: 2.4, depth: 0.03, off: 0.061, scale: 3 }); const at = (q) => { const e = add(add(p, w.u, q), w.n, 0.08); return [e[0], y1, e[1]]; }; s.tube(g, at(-0.08), at(x + 0.08), 0.024); for (const q of [-0.1, x + 0.1]) s.ball(g, at(q), 0.045); },
  books: (H, X, b, y0, y1) => bookwall(X, { ...b, W: b.W - 0.16 }, y0, y1 - 0.02),
  art: (H, X, b, y0, y1) => H.painting(X, [b.c[0], (y0 + y1) / 2, b.c[1]], wrapDir(b.w.n), b.w.n, b.W - 0.35, y1 - y0 - 0.15),
  boxes: (H, X, b, y0, y1) => { const { s, r } = X, { w, c } = b, W = b.W - 0.1, R = wrapDir(w.n), A = Math.atan2(R[2], R[0]), nx = Math.max(2, Math.round(W / 0.42)), ny = Math.max(1, Math.round((y1 - y0) / 0.3)), bw = W / nx, bh = (y1 - y0) / ny; for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const x = -W / 2 + bw * (i + 0.5); s.box('steel', [c[0] + R[0] * x + w.n[0] * 0.025, y0 + bh * (j + 0.5), c[1] + R[2] * x + w.n[1] * 0.025], [bw - 0.014, bh - 0.014, 0.05], A, { tint: 0.8 + r() * 0.35, step: 1, scale: 1.4 }); } },
  bars: (H, X, b, y0, y1) => { const { s } = X, { w, c } = b, R = wrapDir(w.n), W = Math.min(0.9, b.W - 0.4), h = Math.min(0.8, y1 - y0), y = y1 - h / 2, at = (x, k, o) => [c[0] + R[0] * x + w.n[0] * o, k, c[1] + R[2] * x + w.n[1] * o]; if (W < 0.3) return; s.sheet(`view:${X.st.view || 'garden'}`, at(-W / 2, y - h / 2, 0.006), R.map((v) => v * W), [0, h, 0], [w.n[0], 0, w.n[1]], { step: 9 }); s.frame(X.st.base || 'slate', at(0, y, 0), R, UP, W + 0.2, h + 0.2, [w.n[0], 0, w.n[1]], PROFILE.door); for (let i = 0; i < 6; i++) s.tube(X.st.base || 'slate', at(W * ((i + 0.5) / 6 - 0.5), y - h / 2, 0.03), at(W * ((i + 0.5) / 6 - 0.5), y + h / 2, 0.03), 0.012, 0.012, { seg: 6 }); },
};
