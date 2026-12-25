// The shield arm. A shield is a real board: his own sword has to go round it, so the board opens for a cut, comes back behind it,
// and is never where the blade is or is about to be. Pure numbers, in the fighter's own space (+z ahead, +y up, +x to his left).
import { vec } from './duel-moves.js';

const { add, sub, dot, len, unit, cross, mix, clamp } = vec;

/** The outline of the board, right half from the top down: [x, y]. The left half is the same. */
export const RIM = [[0, 0.53], [0.20, 0.46], [0.257, 0.40], [0.245, 0.10], [0.205, -0.15], [0.18, -0.29], [0.075, -0.46], [0, -0.53]];
/** How much the model is scaled to become that board. */
export const BOARD = [0.95, 0.72, 0.95];
const EDGE = RIM.slice(1).map((b, i) => { const a = RIM[i], d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...d); return { a, d: [d[0] / l, d[1] / l], l, n: [-d[1] / l, d[0] / l] }; });
/** How far a point on the plane of the board is outside its rim; less than 0 inside. */
export function rim(x, y) { x = Math.abs(x); let deep = -9, out = 9; for (const e of EDGE) { const px = x - e.a[0], py = y - e.a[1], s = px * e.n[0] + py * e.n[1], t = clamp(px * e.d[0] + py * e.d[1], 0, e.l); deep = Math.max(deep, s); out = Math.min(out, Math.hypot(px - e.d[0] * t, py - e.d[1] * t)); } return deep <= 0 ? deep : out; }

/** A board somewhere: its middle, and its three directions (right, up, front). roll: how far the top leans to his left. */
export function frame(p, n, roll = 0.2) { const f = unit(n), up = [Math.sin(roll), Math.cos(roll), 0], u = unit(add(up, f, -dot(up, f))); return { p, n: f, u, r: cross(u, f) }; }
const into = (F, q) => { const d = sub(q, F.p); return [dot(d, F.r), dot(d, F.u), dot(d, F.n)]; };
/** How far a straight thing from a to b stays away from the board; 0 when it goes through it. */
export function apart(F, a, b, steps = 9) {
  const A = into(F, a), B = into(F, b); if ((A[2] > 0) !== (B[2] > 0)) { const k = A[2] / (A[2] - B[2]); if (rim(A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k) < 0) return 0; }
  let d = 9; for (let i = 0; i <= steps; i++) { const k = i / steps, x = A[0] + (B[0] - A[0]) * k, y = A[1] + (B[1] - A[1]) * k, z = A[2] + (B[2] - A[2]) * k; d = Math.min(d, Math.hypot(Math.max(0, rim(x, y)), z)); } return d;
}
/** Did a straight thing go through the board on its way from (a0, b0) to (a1, b1), while the board itself went from F0 to F1? */
export function swept(F0, a0, b0, F1, a1, b1, steps = 9) {
  const A0 = into(F0, a0), B0 = into(F0, b0), A1 = into(F1, a1), B1 = into(F1, b1); for (let i = 0; i <= steps; i++) { const k = i / steps, p = mix(A0, B0, k), q = mix(A1, B1, k); if ((p[2] > 0) === (q[2] > 0)) continue; const w = p[2] / (p[2] - q[2]); if (rim(p[0] + (q[0] - p[0]) * w, p[1] + (q[1] - p[1]) * w) < 0) return true; } return false;
}

/** Where the board belongs. During a cut the chest turns, and the shield arm swings the other way: it opens like a door, and shuts again behind the sword. */
const P = (p, n, roll = 0.2) => ({ p, n, roll });
export const HOLDS = {
  guard: P([0.23, 1.14, 0.45], [0.32, 0.06, 1]), high: P([0.17, 1.22, 0.49], [0.14, 0.10, 1], 0.12), hurt: P([0.36, 1.02, 0.27], [0.55, -0.05, 0.85], 0.42), rest: P([0.34, 1.00, 0.24], [0.70, 0.02, 0.75], 0.30),
};
export const OPENS = {
  wrath: [P([0.15, 1.24, 0.51], [0.10, 0.10, 1], 0.1), P([0.44, 1.20, 0.22], [0.86, 0.08, 0.55], 0.35), P([0.47, 1.28, 0.14], [0.94, 0.15, 0.35], 0.45)],
  crown: [P([0.18, 1.18, 0.50], [0.16, 0.05, 1], 0.1), P([0.41, 1.14, 0.25], [0.78, 0.05, 0.65], 0.3), P([0.43, 1.16, 0.21], [0.85, 0.05, 0.55], 0.35)],
  middle: [P([0.14, 1.24, 0.51], [0.08, 0.08, 1], 0.1), P([0.48, 1.22, 0.10], [0.95, 0.05, 0.30], 0.4), P([0.50, 1.24, 0.02], [0.99, 0.10, 0.12], 0.5)],
  wrathLeft: [P([0.20, 1.00, 0.47], [0.22, -0.04, 1], 0.1), P([0.34, 1.00, 0.28], [0.55, 0, 0.85], 0.25), P([0.28, 1.12, 0.35], [0.40, 0.05, 0.95], 0.2)],
  leg: [P([0.12, 1.40, 0.50], [0.02, 0.18, 1], 0.05), P([0.32, 1.50, 0.30], [0.45, 0.32, 0.85], 0.3), P([0.36, 1.48, 0.26], [0.55, 0.30, 0.8], 0.35)],
  thrust: [P([0.13, 1.20, 0.51], [0.06, 0.06, 1], 0.1), P([0.40, 1.18, 0.24], [0.78, 0.05, 0.62], 0.3), P([0.36, 1.18, 0.29], [0.62, 0.05, 0.78], 0.25)],
  under: [P([0.16, 1.24, 0.50], [0.12, 0.10, 1], 0.1), P([0.43, 1.02, 0.22], [0.88, 0, 0.5], 0.3), P([0.45, 1.00, 0.18], [0.92, 0, 0.4], 0.3)],
};
OPENS.thrustLow = OPENS.thrust; OPENS.across = OPENS.wrath;
/** The place of the board in the middle of a strike. t: its three times, s: seconds since it began. */
export function open(id, t, s) {
  const [a, b, c] = OPENS[id] || OPENS.wrath, soft = (x) => vec.smooth(x), blend = (x, y, k) => ({ p: mix(x.p, y.p, k), n: unit(mix(x.n, y.n, k)), roll: x.roll + (y.roll - x.roll) * k }), turn = t[0] * 0.72;
  if (s < turn) return a; if (s < t[0] + t[1] * 0.8) return blend(a, b, soft((s - turn) / (t[0] + t[1] * 0.8 - turn))); if (s < t[0] + t[1] + t[2] * 0.4) return blend(b, c, soft((s - t[0] - t[1] * 0.8) / (t[1] * 0.2 + t[2] * 0.4))); return blend(c, HOLDS.guard, soft((s - t[0] - t[1] - t[2] * 0.4) / (t[2] * 0.6)) * 0.6);
}

// Ways round, when the place he wants is in the way of his own sword: aside, down, up, back to the body, and turned away
const WAYS = []; for (const [x, y, z, turn] of [[0.10, 0, -0.04, 0.35], [0.20, 0, -0.10, 0.8], [0.28, 0, -0.22, 1.2], [0, -0.14, 0, 0], [0, -0.26, -0.03, 0], [0.12, -0.16, -0.05, 0.4], [0.20, -0.24, -0.12, 0.8], [0, 0.14, 0, 0], [0.08, 0.26, -0.05, 0.2], [0.18, 0.22, -0.12, 0.7], [0, 0, -0.10, 0], [0, 0, 0.09, 0], [0.05, -0.10, -0.12, 0], [0.24, 0.10, -0.24, 1.3], [0.24, -0.12, -0.24, 1.3], [-0.08, 0, 0.06, -0.3]]) WAYS.push({ x, y, z, turn });
const turned = (n, a) => { const c = Math.cos(a), s = Math.sin(a); return [n[0] * c + n[2] * s, n[1], n[2] * c - n[0] * s]; };

/** The board in his hand: it has weight. It is carried from place to place and never jumps, and a blow throws it back. */
export class Board {
  constructor(at = HOLDS.guard) { this.p = [...at.p]; this.n = unit(at.n); this.roll = at.roll; this.v = [0, 0, 0]; this.w = [0, 0, 0]; this.rv = 0; this.goal = at; this.stuck = 0; }
  frame() { return frame(this.p, this.n, this.roll); }
  /** Something hits it. at: where from its middle [right, up], push: how the blow goes, hard: 0 to 1. */
  hit(at, push, hard) { const F = this.frame(), d = unit(push); this.v = add(this.v, d, 2.0 * hard); const lever = clamp(at[0] / 0.25, -1, 1), top = clamp(at[1] / 0.5, -1, 1); this.w = add(add(this.w, F.r, 7 * hard * -lever * dot(d, F.n) * -1), F.u, 7 * hard * top * dot(d, F.n)); this.rv += 5 * hard * lever * (d[1] < 0 ? -1 : 1); }
  /** Where it will be in t seconds if he goes for g. */
  ahead(g, w, t) { const e = Math.exp(-w * t), k = (x, v, y) => { const d = x - y; return y + (d + (v + w * d) * t) * e; }; return frame(this.p.map((x, i) => k(x, this.v[i], g.p[i])), this.n.map((x, i) => k(x, this.w[i], g.n[i])), k(this.roll, this.rv, g.roll)); }
  /** How much of a goal is in the way. path: [{ t, lines: [[a, b], ...] }], the sword and the arm that holds it in the next moments. body: his own thick parts. */
  trouble(g, w, path, body) {
    let bad = 0, F0 = null, was = null; for (const s of path) { const F = this.ahead(g, w, s.t); for (const [i, [a, b]] of s.lines.entries()) { const d = apart(F, a, b, 7), room = i ? 0.05 : 0.055; if (d < room) bad += (room - d) / room + (d === 0 ? 1.5 : 0); if (was && swept(F0, was[i][0], was[i][1], F, a, b, 7)) bad += 2; } F0 = F; was = s.lines; }
    const F = frame(g.p, g.n, g.roll); for (const k of body) { const d = apart(F, k.a, k.b, 4) - k.r * 0.9; if (d < 0) bad += Math.min(1.5, -d * 14); } return bad;
  }
  /** w: how quickly he moves it. shoulder: where his left arm begins. */
  step(dt, want, w, path = [], body = [], shoulder = [0.19, 1.48, 0]) {
    const reach = (g) => { const h = add(g.p, g.n, -0.075), d = sub(h, shoulder), l = len(d), k = clamp(l, 0.33, 0.48); return l === k ? g : { ...g, p: add(add(shoulder, d, k / Math.max(l, 1e-3)), g.n, 0.075) }; }, first = reach({ p: want.p, n: unit(want.n), roll: want.roll ?? 0.2 }); let best = first, cost = this.trouble(first, w, path, body);
    if (cost > 0.01) { cost = cost * 10 + len(sub(first.p, this.goal.p)) * 0.6; for (const o of WAYS) { const g = reach({ p: add(first.p, [o.x, o.y, o.z]), n: unit(turned(first.n, o.turn)), roll: first.roll }), c = this.trouble(g, w, path, body) * 10 + Math.hypot(o.x, o.y, o.z) + Math.abs(o.turn) * 0.12 + len(sub(g.p, this.goal.p)) * 0.6; if (c < cost) { cost = c; best = g; } } } this.goal = best;
    const n = Math.max(1, Math.ceil(dt * 150)), h = dt / n; for (let i = 0; i < n; i++) { this.v = add(this.v, add(sub(best.p, this.p).map((x) => x * w * w), this.v, -2 * w), h); const l = len(this.v); if (l > 3.2) this.v = this.v.map((x) => x * 3.2 / l); this.p = add(this.p, this.v, h); this.w = add(this.w, add(sub(best.n, this.n).map((x) => x * w * w), this.w, -2 * w), h); this.n = add(this.n, this.w, h); this.rv += ((best.roll - this.roll) * w * w - 2 * w * this.rv) * h; this.roll += this.rv * h; } this.n = unit(this.n);
  }
  /** The last word: whatever happened, the board gives way to the steel. was: board and lines a moment ago. Returns how far it was pushed. */
  yield(lines, room = 0.02) {
    let pushed = 0; for (let k = 0; k < 4; k++) { const F = this.frame(); let worst = null; for (const [a, b] of lines) { const d = apart(F, a, b, 12); if (d < room && (!worst || d < worst.d)) worst = { a, b, d }; } if (!worst) break;
      let best = null; for (const u of [F.r, F.r.map((x) => -x), F.n, F.n.map((x) => -x), F.u.map((x) => -x), F.u]) for (const s of [0.01, 0.025, 0.05, 0.09, 0.14]) { if (best && s >= best.s) break; if (apart({ ...F, p: add(F.p, u, s) }, worst.a, worst.b, 12) >= room) { best = { u, s }; break; } } if (!best) { this.stuck++; break; }
      this.p = add(this.p, best.u, best.s); const v = dot(this.v, best.u); if (v < 0) this.v = add(this.v, best.u, -v); pushed += best.s; } return pushed;
  }
}
