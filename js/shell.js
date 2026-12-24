// Builds the fixed parts of a hall: walls, floors, mouldings, columns and curtains. Every corner stores the light that
// reaches it (js/light.js), so the finished room costs almost nothing to draw.
import * as THREE from 'three';
import { add, dist } from './geom.js';
import { clipTo } from './light.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = (v) => Math.hypot(v[0], v[1], v[2]) || 1;
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export class Shell {
  constructor(bake) { this.bake = bake; this.sets = {}; }
  set(key) { return this.sets[key] = this.sets[key] || { pos: [], nor: [], uv: [], col: [], idx: [] }; }
  point(s, x, y, z, n, u, v, tint = 1, quick = false, lit = null) {
    const c = lit || this.bake.at(x, y, z, n[0], n[1], n[2], quick); s.pos.push(x, y, z); s.nor.push(n[0], n[1], n[2]); s.uv.push(u, v);
    if (typeof tint === 'number') s.col.push(c[0] * tint, c[1] * tint, c[2] * tint); else s.col.push(c[0] * tint[0], c[1] * tint[1], c[2] * tint[2]); return s.pos.length / 3 - 1;
  }
  tri(s, a, b, c, n) { // the side that faces along n is the front
    const P = (i) => s.pos.slice(i * 3, i * 3 + 3), p = P(a), f = cross(sub(P(b), p), sub(P(c), p)); if (f[0] * n[0] + f[1] * n[1] + f[2] * n[2] >= 0) s.idx.push(a, b, c); else s.idx.push(a, c, b);
  }
  /** A flat sheet from corner o along U and V, cut into small squares so light and shadow show on it. */
  sheet(key, o, U, V, n, { step = 0.25, uv = null, scale = 1, tint = 1, quick = false, u0 = 0, v0 = 0 } = {}) {
    const s = this.set(key), lu = len(U), lv = len(V), nu = Math.max(1, Math.round(lu / step)), nv = Math.max(1, Math.round(lv / step)), at = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const a = i / nu, b = j / nv; at.push(this.point(s, o[0] + U[0] * a + V[0] * b, o[1] + U[1] * a + V[1] * b, o[2] + U[2] * a + V[2] * b, n, uv ? uv[0] + (uv[2] - uv[0]) * a : u0 + lu * a * scale, uv ? uv[1] + (uv[3] - uv[1]) * b : v0 + lv * b * scale, tint, quick)); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * (nu + 1) + i; this.tri(s, at[k], at[k + 1], at[k + nu + 2], n); this.tri(s, at[k], at[k + nu + 2], at[k + nu + 1], n); }
  }
  wall(key, p, q, y0, y1, n, o = {}) { if (y1 - y0 > 0.004 && dist(p, q) > 0.004) this.sheet(key, [p[0], y0, p[1]], [q[0] - p[0], 0, q[1] - p[1]], [0, y1 - y0, 0], [n[0], 0, n[1]], { v0: y0 * (o.scale ?? 1), ...o }); }
  /** Floor or ceiling of any shape. */
  *floor(key, poly, y, up, { step = 0.25, scale = 1, tint = 1, angle = 0, map = null, quick = false } = {}) {
    const s = this.set(key), xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]), x0 = Math.min(...xs), z0 = Math.min(...zs), n = [0, up ? 1 : -1, 0], c = Math.cos(angle) * scale, k = Math.sin(angle) * scale, seen = new Map();
    const put = (p) => { const id = `${Math.round(p[0] * 500)},${Math.round(p[1] * 500)}`; if (!seen.has(id)) seen.set(id, this.point(s, p[0], y, p[1], n, ...(map ? map(p) : [p[0] * c + p[1] * k, -p[0] * k + p[1] * c]), tint, quick)); return seen.get(id); };
    for (let x = x0; x < Math.max(...xs) - 1e-4; x += step) {
      for (let z = z0; z < Math.max(...zs) - 1e-4; z += step) { const cell = clipTo(poly, x, z, x + step, z + step); if (cell.length < 3) continue; if (cell.length === 4 || cell.length === 3) { const a = cell.map(put); this.tri(s, a[0], a[1], a[2], n); if (a[3] !== undefined) this.tri(s, a[0], a[2], a[3], n); } else for (const t of THREE.ShapeUtils.triangulateShape(cell.map((p) => new THREE.Vector2(...p)), [])) this.tri(s, ...t.map((i) => put(cell[i])), n); }
      yield;
    }
  }
  /** A moulding: a cross-section [[out, side], ...] (side rising) pulled along a line. m0 / m1 mitre its ends. */
  mold(key, P, Q, n, side, prof, { m0 = 0, m1 = 0, scale = 1, tint = 1, step = 0.45, quick = true } = {}) {
    const s = this.set(key), D = sub(Q, P), L = len(D), d = D.map((v) => v / L), k = Math.max(1, Math.round(L / step)); let run = 0;
    for (let i = 0; i + 1 < prof.length; i++) {
      const [o0, s0] = prof[i], [o1, s1] = prof[i + 1], h = Math.hypot(o1 - o0, s1 - s0); if (h < 1e-5) continue; const N = [0, 1, 2].map((a) => (n[a] * (s1 - s0) - side[a] * (o1 - o0)) / h), rows = [];
      for (const [o, t, v] of [[o0, s0, run], [o1, s1, run + h]]) for (let j = 0; j <= k; j++) { const a = m0 * o + (L - m0 * o - m1 * o) * j / k; rows.push(this.point(s, ...[0, 1, 2].map((e) => P[e] + d[e] * a + n[e] * o + side[e] * t), N, a * scale, v * scale, tint, quick)); }
      for (let j = 0; j < k; j++) { this.tri(s, rows[j], rows[j + 1], rows[j + k + 2], N); this.tri(s, rows[j], rows[j + k + 2], rows[j + k + 1], N); } run += h;
    }
  }
  /** Rectangular moulding on a wall. c = centre, right / up = directions. The outer edge measures w by h. */
  frame(key, c, right, up, w, h, n, prof, o = {}) {
    const at = (x, y) => c.map((v, i) => v + right[i] * x * w / 2 + up[i] * y * h / 2), neg = (v) => v.map((k) => -k), flip = prof.map(([a, b]) => [a, b]); // side points inwards
    const one = (P, Q, side) => { const D = sub(Q, P), L = len(D), d = D.map((v) => v / L), s = this.set(key), k = Math.max(1, Math.round(L / 0.6)); let run = 0; for (let i = 0; i + 1 < flip.length; i++) { const [o0, s0] = flip[i], [o1, s1] = flip[i + 1], g = Math.hypot(o1 - o0, s1 - s0); if (g < 1e-5) continue; const N = [0, 1, 2].map((a) => (n[a] * (s1 - s0) - side[a] * (o1 - o0)) / g), rows = []; for (const [e, t, v] of [[o0, s0, run], [o1, s1, run + g]]) for (let j = 0; j <= k; j++) { const a = t + (L - 2 * t) * j / k; rows.push(this.point(s, ...[0, 1, 2].map((q) => P[q] + d[q] * a + n[q] * e + side[q] * t), N, a * (o.scale ?? 1), v * (o.scale ?? 1), o.tint ?? 1, true)); } for (let j = 0; j < k; j++) { this.tri(s, rows[j], rows[j + 1], rows[j + k + 2], N); this.tri(s, rows[j], rows[j + k + 2], rows[j + k + 1], N); } run += g; } };
    one(at(-1, -1), at(1, -1), up); one(at(-1, 1), at(1, 1), neg(up)); one(at(-1, -1), at(-1, 1), right); one(at(1, -1), at(1, 1), neg(right));
  }
  box(key, [cx, cy, cz], [sx, sy, sz], ang = 0, { tint = 1, scale = 1, step = 0.5, quick = true, bottom = cy - sy / 2 > 0.03 } = {}) {
    const c = Math.cos(ang), k = Math.sin(ang), at = (x, y, z) => [cx + x * c - z * k, cy + y, cz + x * k + z * c], X = sx / 2, Y = sy / 2, Z = sz / 2, o = { tint, scale, step, quick }, r = [c, 0, k], f = [-k, 0, c], neg = (v) => v.map((q) => -q), mul = (v, q) => v.map((e) => e * q), up = [0, sy, 0];
    this.sheet(key, at(-X, -Y, Z), mul(r, sx), up, f, o); this.sheet(key, at(-X, -Y, -Z), mul(r, sx), up, neg(f), o); this.sheet(key, at(X, -Y, -Z), mul(f, sz), up, r, o); this.sheet(key, at(-X, -Y, -Z), mul(f, sz), up, neg(r), o);
    this.sheet(key, at(-X, Y, -Z), mul(r, sx), mul(f, sz), [0, 1, 0], o); if (bottom) this.sheet(key, at(-X, -Y, -Z), mul(r, sx), mul(f, sz), [0, -1, 0], o);
  }
  /** Turned on a lathe: [[radius, height], ...] from the bottom up. `half`: only the side facing that way (against a wall). */
  lathe(key, [cx, cy, cz], prof, { seg = 16, tint = 1, scale = 1, sx = 1, sz = 1, turn = 0, quick = true, from = 0, to = 1 } = {}) {
    const s = this.set(key), rows = []; let run = 0, prev = null; const R = Math.max(...prof.map((p) => p[0]));
    prof.forEach(([r, y], i) => {
      const a = prof[Math.max(0, i - 1)], b = prof[Math.min(prof.length - 1, i + 1)], h = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nr = (b[1] - a[1]) / h, ny = -(b[0] - a[0]) / h; if (prev) run += Math.hypot(r - prev[0], y - prev[1]); prev = [r, y]; const row = [];
      for (let j = 0; j <= seg; j++) { const t = turn + (from + (to - from) * j / seg) * 6.28319, x = Math.cos(t), z = Math.sin(t); row.push(this.point(s, cx + x * r * sx, cy + y, cz + z * r * sz, [x * nr, ny, z * nr], (from + (to - from) * j / seg) * 6.28 * R * scale, run * scale, tint, quick)); } rows.push(row);
    });
    for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < seg; j++) { const [a, b, c, d] = [rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]], n = [0, 1, 2].map((k) => s.nor[a * 3 + k] + s.nor[b * 3 + k] + s.nor[c * 3 + k] + s.nor[d * 3 + k]); if (prof[i][0] > 1e-4) this.tri(s, a, b, c, n); if (prof[i + 1][0] > 1e-4) this.tri(s, a, c, d, n); }
  }
  tube(key, A, B, r0, r1 = r0, { seg = 8, tint = 1, scale = 1, caps = false } = {}) {
    const s = this.set(key), D = sub(B, A), L = len(D), d = D.map((v) => v / L), h = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], x = cross(h, d), lx = len(x), u = x.map((v) => v / lx), v = cross(d, u), rows = [[], []];
    for (let j = 0; j <= seg; j++) { const t = j / seg * 6.28319, n = u.map((k, i) => k * Math.cos(t) + v[i] * Math.sin(t)); [[A, r0, 0], [B, r1, L]].forEach(([e, r, w], i) => rows[i].push(this.point(s, ...e.map((k, q) => k + n[q] * r), n, t * r0 * scale, w * scale, tint, true))); }
    for (let j = 0; j < seg; j++) { const n = [0, 1, 2].map((k) => s.nor[rows[0][j] * 3 + k] + s.nor[rows[0][j + 1] * 3 + k]); this.tri(s, rows[0][j], rows[0][j + 1], rows[1][j + 1], n); this.tri(s, rows[0][j], rows[1][j + 1], rows[1][j], n); }
    if (caps) for (const [e, r, k] of [[A, r0, -1], [B, r1, 1]]) { const n = d.map((q) => q * k), m = this.point(s, ...e, n, 0, 0, tint, true), ring = []; for (let j = 0; j <= seg; j++) { const t = j / seg * 6.28319; ring.push(this.point(s, ...e.map((q, i) => q + (u[i] * Math.cos(t) + v[i] * Math.sin(t)) * r), n, Math.cos(t) * r * scale, Math.sin(t) * r * scale, tint, true)); } for (let j = 0; j < seg; j++) this.tri(s, m, ring[j], ring[j + 1], n); }
  }
  ball(key, c, r, o = {}) { const p = []; for (let i = 0; i <= 8; i++) { const a = -Math.PI / 2 + Math.PI * i / 8; p.push([Math.max(0, Math.cos(a) * r), Math.sin(a) * r]); } this.lathe(key, c, p, { seg: 12, ...o }); }
  /** Cloth hanging in folds. p = one end on the wall, u = along, n = out of the wall. `gather` pulls the middle in, like a tied curtain. */
  cloth(key, p, u, n, w, y0, y1, { folds = w / 0.11, depth = 0.05, off = 0.06, gather = 0, tie = 0.4, tint = 1, scale = 1, sag = 0 } = {}) {
    const s = this.set(key), nu = Math.max(6, Math.round(folds * 8)), nv = gather ? 10 : 5, at = [], flip = -u[1] * n[0] + u[0] * n[1] < 0, pos = (a, b) => { const y = y0 + (y1 - y0) * b, g = gather ? 1 - gather * Math.exp(-(((b - tie) / 0.22) ** 2)) : 1, x = gather < 0 ? w * (1 - (1 - a) * g) : w * a * g, f = Math.sin(a * folds * 6.283) * depth * (gather ? 0.7 + 0.3 * b : 0.55 + 0.45 * (1 - b)) * g + Math.sin(a * folds * 14.1 + b * 3) * depth * 0.18; return [p[0] + u[0] * x + n[0] * (off + f), y - sag * Math.sin(Math.PI * a), p[1] + u[1] * x + n[1] * (off + f)]; };
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const a = i / nu, b = j / nv, P = pos(a, b), t = sub(pos(Math.min(1, a + 0.004), b), pos(Math.max(0, a - 0.004), b)), v = sub(pos(a, Math.min(1, b + 0.01)), pos(a, Math.max(0, b - 0.01))); let N = cross(t, v); const l = len(N); N = N.map((k) => k / l); if (flip) N = N.map((k) => -k); const deep = 0.6 + 0.4 * (Math.sin(a * folds * 6.283) * 0.5 + 0.5); at.push(this.point(s, ...P, N, a * w * 1.4 * scale, P[1] * scale, typeof tint === 'number' ? tint * deep : tint.map((k) => k * deep), true)); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * (nu + 1) + i, N = [n[0], 0.01, n[1]]; this.tri(s, at[k], at[k + 1], at[k + nu + 2], N); this.tri(s, at[k], at[k + nu + 2], at[k + nu + 1], N); }
  }
  /** Cushions and mattresses: a box with rounded edges. */
  soft(key, [cx, cy, cz], size, ang = 0, { tint = 1, r = 0.05, scale = 1 } = {}) {
    const s = this.set(key), c = Math.cos(ang), q = Math.sin(ang), half = size.map((v) => v / 2); r = Math.min(r, ...half.map((v) => v * 0.98)); const cuts = half.map((h) => [-h, -h + r * 0.3, -h + r, h - r, h - r * 0.3, h]);
    for (const axis of [0, 1, 2]) for (const side of [-1, 1]) {
      if (axis === 1 && side < 0) continue; const [u, v] = [0, 1, 2].filter((k) => k !== axis), at = [], face = [0, 0, 0]; face[axis] = side;
      for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) { const p = []; p[axis] = side * half[axis]; p[u] = cuts[u][i]; p[v] = cuts[v][j]; const inner = p.map((e, k) => Math.max(-half[k] + r, Math.min(half[k] - r, e))), d = p.map((e, k) => e - inner[k]), l = len(d), n = d.map((e) => e / l), w = inner.map((e, k) => e + n[k] * r); at.push(this.point(s, cx + w[0] * c - w[2] * q, cy + w[1], cz + w[0] * q + w[2] * c, [n[0] * c - n[2] * q, n[1], n[0] * q + n[2] * c], p[u] * scale, p[v] * scale, tint, true)); }
      const F = [face[0] * c - face[2] * q, face[1], face[0] * q + face[2] * c]; for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) { const k = j * 6 + i; this.tri(s, at[k], at[k + 1], at[k + 7], F); this.tri(s, at[k], at[k + 7], at[k + 6], F); }
    }
  }
  /** One mesh per material. */
  *finish(materials) {
    for (const [k, s] of Object.entries(this.sets)) {
      if (!materials[k]) throw new Error(`no material ${k}`); const g = new THREE.BufferGeometry(); for (const [name, list, size] of [['position', s.pos, 3], ['normal', s.nor, 3], ['uv', s.uv, 2], ['color', s.col, 3]]) { g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list), size)); yield; }
      g.setIndex(new THREE.BufferAttribute(s.pos.length > 196600 ? new Uint32Array(s.idx) : new Uint16Array(s.idx), 1)); g.computeBoundingSphere(); const m = new THREE.Mesh(g, materials[k]); m.name = k; yield m;
    }
  }
}

/** How much a moulding of depth 1 is cut back where two walls meet (0 = square end). */
export function mitre(a, corner, b, inward = true) {
  const u = [a[0] - corner[0], a[1] - corner[1]], v = [b[0] - corner[0], b[1] - corner[1]], c = (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v) || 1), t = Math.sqrt(Math.max(0, (1 + c) / Math.max(1e-3, 1 - c))); return inward ? t : -t;
}
export { add };
