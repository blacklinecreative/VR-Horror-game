// Builds geometry by hand: collects triangles per material, so a whole room ends up as a handful of draw calls.
import * as THREE from 'three';
import { add, centroid, dist, lerp2, pointInPoly } from './geom.js';
import { MARKS } from './textures.js';

/** Collects triangles per material, so each room ends up as a handful of draw calls. */
export class Batch {
  constructor() { this.sets = {}; }
  quad(key, p, n, uv, col, alpha = null) {
    const s = this.sets[key] = this.sets[key] || { pos: [], nor: [], uv: [], col: [], rgba: !!alpha };
    const a = p[1].map((v, i) => v - p[0][i]), b = p[2].map((v, i) => v - p[0][i]);
    const smooth = Array.isArray(n[0]), m = smooth ? n[0].map((v, i) => v + n[1][i] + n[2][i]) : n; // one normal, or one per corner
    const face = (a[1] * b[2] - a[2] * b[1]) * m[0] + (a[2] * b[0] - a[0] * b[2]) * m[1] + (a[0] * b[1] - a[1] * b[0]) * m[2];
    for (const i of face >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) {
      s.pos.push(...p[i]); s.nor.push(...(smooth ? n[i] : n)); s.uv.push(...uv[i]);
      const c = Array.isArray(col[0]) ? col[i] : col;
      s.col.push(...c); if (alpha) s.col.push(alpha[i]);
    }
  }
  /** Box: centre, size along its own axes, and its direction on the floor. */
  box(key, [cx, cy, cz], [sx, sy, sz], ang = 0, tint = 1, scale = 1) {
    const c = Math.cos(ang), s = Math.sin(ang), at = (x, y, z) => [cx + x * c - z * s, cy + y, cz + x * s + z * c];
    const X = sx / 2, Y = sy / 2, Z = sz / 2, shade = (y) => tint * (0.62 + 0.38 * Math.min(1, Math.max(0, (cy + y) / 0.9)));
    const lo = [shade(-Y), shade(-Y), shade(-Y)], hi = [shade(Y), shade(Y), shade(Y)], k = scale;
    const side = (p, q, n, w) => this.quad(key, [at(p[0], -Y, p[1]), at(q[0], -Y, q[1]), at(q[0], Y, q[1]), at(p[0], Y, p[1])], [n[0] * c - n[1] * s, 0, n[0] * s + n[1] * c], [[0, 0], [w * k, 0], [w * k, sy * k], [0, sy * k]], [lo, lo, hi, hi]);
    side([-X, -Z], [X, -Z], [0, -1], sx); side([X, Z], [-X, Z], [0, 1], sx); side([X, -Z], [X, Z], [1, 0], sz); side([-X, Z], [-X, -Z], [-1, 0], sz);
    const uv = [[0, 0], [sx * k, 0], [sx * k, sz * k], [0, sz * k]];
    this.quad(key, [at(-X, Y, -Z), at(X, Y, -Z), at(X, Y, Z), at(-X, Y, Z)], [0, 1, 0], uv, hi);
    if (cy - Y > 0.02) this.quad(key, [at(-X, -Y, -Z), at(X, -Y, -Z), at(X, -Y, Z), at(-X, -Y, Z)], [0, -1, 0], uv, lo);
  }
  /** Box with rounded edges, for anything padded. */
  soft(key, [cx, cy, cz], size, ang = 0, tint = 1, r = 0.03, scale = 1) {
    const c = Math.cos(ang), s = Math.sin(ang), half = size.map((v) => v / 2); r = Math.min(r, ...half.map((v) => v * 0.98));
    const cuts = half.map((h) => [-h, -h + r * 0.3, -h + r, h - r, h - r * 0.3, h]);
    const point = (p) => {
      const inner = p.map((v, i) => Math.max(-half[i] + r, Math.min(half[i] - r, v))), d = p.map((v, i) => v - inner[i]), l = Math.hypot(...d) || 1;
      const n = d.map((v) => v / l), q = inner.map((v, i) => v + n[i] * r), t = tint * (0.62 + 0.38 * Math.min(1, Math.max(0, (cy + q[1]) / 0.9)));
      return { p: [cx + q[0] * c - q[2] * s, cy + q[1], cz + q[0] * s + q[2] * c], n: [n[0] * c - n[2] * s, n[1], n[0] * s + n[2] * c], c: [t, t, t] };
    };
    for (const axis of [0, 1, 2]) for (const side of [-1, 1]) {
      if (axis === 1 && side < 0) continue; // undersides are never seen
      const [u, v] = [0, 1, 2].filter((k) => k !== axis);
      for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
        const at = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => { const k = []; k[axis] = side * half[axis]; k[u] = cuts[u][a]; k[v] = cuts[v][b]; return k; }), g = at.map(point);
        this.quad(key, g.map((k) => k.p), g.map((k) => k.n), at.map((k) => [k[u] * scale, k[v] * scale]), g.map((k) => k.c));
      }
    }
  }
  tube(key, a, b, r, tint = 1, seg = 8, caps = false) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length(); d.normalize();
    const u = new THREE.Vector3(Math.abs(d.y) > 0.9 ? 1 : 0, Math.abs(d.y) > 0.9 ? 0 : 1, 0).cross(d).normalize(), v = d.clone().cross(u), t = [tint, tint, tint];
    for (let i = 0; i < seg; i++) {
      const o = [i, i + 1].map((k) => u.clone().multiplyScalar(Math.cos(k / seg * 6.2832)).addScaledVector(v, Math.sin(k / seg * 6.2832)));
      const n = o.map((k) => k.toArray()), P = (base, k) => base.clone().addScaledVector(o[k], r).toArray(), w = 6.2832 * r / seg;
      this.quad(key, [P(A, 0), P(A, 1), P(B, 1), P(B, 0)], [n[0], n[1], n[1], n[0]], [[i * w, 0], [i * w + w, 0], [i * w + w, L], [i * w, L]], t);
      if (caps) for (const [e, s] of [[A, -1], [B, 1]]) this.quad(key, [P(e, 0), P(e, 1), e.toArray(), e.toArray()], d.clone().multiplyScalar(s).toArray(), [...[i, i + 1].map((k) => [Math.cos(k / seg * 6.2832) * r, Math.sin(k / seg * 6.2832) * r]), [0, 0], [0, 0]], t);
    }
  }
  /** Sheet hanging down in folds from one long edge. `f` is the furniture frame, `s` which side it hangs on. */
  drape(key, f, ang, x0, x1, z, y, drop, s, r, tint = 1) {
    const n = Math.max(8, Math.round((x1 - x0) / 0.05)), a = r * 6, b = 14 + (r * 7 % 1) * 8, c = Math.cos(ang), q = Math.sin(ang), rows = [0, 0.15, 0.55, 1];
    const at = (i, k) => {
      const x = x0 + (x1 - x0) * i / n, w = rows[k], wave = Math.sin(x * b + a) * 0.6 + Math.sin(x * b * 2.3 + a * 2) * 0.4, nx = -s * Math.cos(x * b + a) * 0.55 * w, l = Math.hypot(nx, 1);
      const t = tint * (1 - 0.45 * w) * (0.82 + 0.18 * wave * w);
      return { p: f(x, y - drop * w * (0.86 + 0.14 * Math.sin(x * 5 + a)), z + s * (0.004 + w * 0.012 + w * 0.011 * wave)), n: [(nx * c - s * q) / l, 0, (nx * q + s * c) / l], uv: [x, w * drop], c: [t, t, t] };
    };
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const g = [at(i, k), at(i + 1, k), at(i + 1, k + 1), at(i, k + 1)]; this.quad(key, g.map((e) => e.p), g.map((e) => e.n), g.map((e) => e.uv), g.map((e) => e.c)); }
  }
  flat(key, poly, y, up, tint, scale) {
    const s = this.sets[key] = this.sets[key] || { pos: [], nor: [], uv: [], col: [], rgba: false };
    for (const t of THREE.ShapeUtils.triangulateShape(poly.map((p) => new THREE.Vector2(...p)), [])) {
      const [a, b, c] = t.map((i) => poly[i]), down = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0;
      for (const p of down === up ? [a, c, b] : [a, b, c]) { s.pos.push(p[0], y, p[1]); s.nor.push(0, up ? 1 : -1, 0); s.uv.push(p[0] * scale, p[1] * scale); s.col.push(...(Array.isArray(tint) ? tint : [tint, tint, tint])); }
    }
  }
  /** Upright solid from any floor shape. */
  prism(key, poly, y0, y1, tint = 1, topKey = key) {
    const mid = centroid(poly);
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length], L = dist(p, q); if (L < 0.005) return;
      let n = [-(q[1] - p[1]) / L, (q[0] - p[0]) / L]; const t = lerp2(p, q, 0.5);
      if (pointInPoly(add(t, n, 0.01), poly) || (!pointInPoly(add(t, n, -0.01), poly) && (mid[0] - t[0]) * n[0] + (mid[1] - t[1]) * n[1] > 0)) n = [-n[0], -n[1]];
      const lo = [tint * 0.6, tint * 0.6, tint * 0.6], hi = [tint, tint, tint];
      this.quad(key, [[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]], [n[0], 0, n[1]], [[0, y0], [L, y0], [L, y1], [0, y1]], [lo, lo, hi, hi]);
    });
    this.flat(topKey, poly, y1, true, tint, 1);
  }
  sign(i, center, right, w, n) {
    const u = (i % 4) / 4, v = 1 - (Math.floor(i / 4) + 1) / 4, at = (x, y) => center.map((c, k) => c + right[k] * x * w / 2 + (k === 1 ? y * w / 4 : 0) + n[k] * 0.012);
    this.quad('signs', [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)], n, [[u, v], [u + 0.25, v], [u + 0.25, v + 0.25], [u, v + 0.25]], [0.9, 0.9, 0.9]);
  }
  /** Black that fades out: stands in for baked corner and contact shadows. */
  shade(p, n, alpha) { this.quad('shade', p, n, [[0, 0], [0, 0], [0, 0], [0, 0]], [0, 0, 0], alpha); }
  mark(name, center, right, up, w, h, n, tint = 1) {
    const i = MARKS[name], u = (i % 4) / 4, v = 1 - (Math.floor(i / 4) + 1) / 4;
    const at = (x, y) => center.map((c, k) => c + right[k] * x * w / 2 + up[k] * y * h / 2 + n[k] * 0.006);
    this.quad('marks', [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)], n, [[u, v], [u + 0.25, v], [u + 0.25, v + 0.25], [u, v + 0.25]], [tint, tint, tint]);
  }
}

/** One finished mesh from everything collected for a material. */
export function* meshSteps(b, mats) {
  for (const [k, s] of Object.entries(b.sets)) {
    const g = new THREE.BufferGeometry();
    for (const [name, list, size] of [['position', s.pos, 3], ['normal', s.nor, 3], ['uv', s.uv, 2], ['color', s.col, s.rgba ? 4 : 3]]) { g.setAttribute(name, new THREE.Float32BufferAttribute(list, size)); yield; }
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mats[k]); m.renderOrder = k === 'shade' ? 1 : k === 'marks' ? 2 : 0;
    m.castShadow = !['shade', 'marks', 'glow', 'signs'].includes(k); m.receiveShadow = !['shade', 'glow'].includes(k); yield m;
  }
}
export function meshes(b, mats) { const g = new THREE.Group(); for (const m of meshSteps(b, mats)) if (m) g.add(m); return g; }
