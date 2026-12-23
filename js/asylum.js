// Turns the house map into the asylum. Real things are always covered by something at least as big.
import * as THREE from 'three';
import { area, boundingBox, centroid, closestOnSegment, dist, distToOutline, lerp2, pointInPoly } from './geom.js';
import { CHAIR_OUT, doorOnRoom, furnitureParts, roomById, roomCenter, roomGraph, tableChairs, themeOf, wallPieces, WITH_BACK } from './house.js';
import { MARKS, rng } from './textures.js';

const WALL_TILE = 2.4; // metres of wall or floor covered by one texture
const add = (p, u, k) => [p[0] + u[0] * k, p[1] + u[1] * k];

/** Collects triangles per material, so each room ends up as a handful of draw calls. */
class Batch {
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
      if (caps) for (const [e, s] of [[A, -1], [B, 1]]) this.quad(key, [P(e, 0), P(e, 1), e.toArray(), e.toArray()], d.clone().multiplyScalar(s).toArray(), [[0, 0], [r, 0], [0, r], [0, r]], t);
    }
  }
  /** Sheet hanging down in folds from one long edge. `f` is the furniture frame, `s` which side it hangs on. */
  drape(key, f, ang, x0, x1, z, y, drop, s, r, tint = 1) {
    const n = Math.max(8, Math.round((x1 - x0) / 0.05)), a = r() * 6, b = 14 + r() * 8, c = Math.cos(ang), q = Math.sin(ang), rows = [0, 0.15, 0.55, 1];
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
      for (const p of down === up ? [a, c, b] : [a, b, c]) { s.pos.push(p[0], y, p[1]); s.nor.push(0, up ? 1 : -1, 0); s.uv.push(p[0] * scale, p[1] * scale); s.col.push(tint, tint, tint); }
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
  /** Black that fades out: stands in for baked corner and contact shadows. */
  shade(p, n, alpha) { this.quad('shade', p, n, [[0, 0], [0, 0], [0, 0], [0, 0]], [0, 0, 0], alpha); }
  mark(name, center, right, up, w, h, n, tint = 1) {
    const i = MARKS[name], u = (i % 4) / 4, v = 1 - (Math.floor(i / 4) + 1) / 4;
    const at = (x, y) => center.map((c, k) => c + right[k] * x * w / 2 + up[k] * y * h / 2 + n[k] * 0.006);
    this.quad('marks', [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)], n, [[u, v], [u + 0.25, v], [u + 0.25, v + 0.25], [u, v + 0.25]], [tint, tint, tint]);
  }
}

/** Local frame on a piece of furniture: x along its length, z across it. */
const frameOf = (c, a) => (x, y, z) => [c[0] + x * Math.cos(a) - z * Math.sin(a), y, c[1] + x * Math.sin(a) + z * Math.cos(a)];

function contactShadow(b, box) {
  const f = frameOf(box.center, box.angle), X = box.length / 2, Z = box.depth / 2, m = 0.22, y = 0.006, up = [0, 1, 0];
  b.shade([f(-X, y, -Z), f(X, y, -Z), f(X, y, Z), f(-X, y, Z)], up, [0.75, 0.75, 0.75, 0.75]);
  for (const [p, q, P, Q] of [[[-X, -Z], [X, -Z], [-X - m, -Z - m], [X + m, -Z - m]], [[X, Z], [-X, Z], [X + m, Z + m], [-X - m, Z + m]], [[X, -Z], [X, Z], [X + m, -Z - m], [X + m, Z + m]], [[-X, Z], [-X, -Z], [-X - m, Z + m], [-X - m, -Z - m]]])
    b.shade([f(p[0], y, p[1]), f(q[0], y, q[1]), f(Q[0], y, Q[1]), f(P[0], y, P[1])], up, [0.7, 0.7, 0, 0]);
}

function gurney(b, box, h, back, room, r) {
  const n = box.depth > 1.2 ? 2 : 1, D = box.depth / n, L = box.length, A = box.angle;
  // Pillow goes at the headboard, or at the end nearest a wall.
  const ends = [-1, 1].map((s) => frameOf(box.center, A)(s * L / 2, 0, 0)).map((p) => [p[0], p[2]]);
  const k = back ? centroid(back.points) : null, score = ends.map((e) => (k ? dist(e, k) : distToOutline(e, room.corners)));
  const head = score[0] < score[1] ? -1 : 1;
  for (let i = 0; i < n; i++) {
    const c2 = frameOf(box.center, A)(0, 0, (i - (n - 1) / 2) * D), c = [c2[0], c2[2]], f = frameOf(c, A), Z = D / 2 - 0.03, X = L / 2 - 0.03;
    const m = Math.min(0.14, h * 0.4);
    b.soft('leather', f(0, h - m / 2, 0), [L, m, D - 0.02], A, 1, 0.035);
    b.soft('cloth', f(-head * L * 0.12, h - m / 2 + 0.008, 0), [L * 0.7, m, D - 0.008], A, 1, 0.035); // sheet pulled over most of it
    b.soft('cloth', f(head * (L / 2 - 0.24), h + 0.03, 0), [0.36, 0.1, D * 0.66], A, 1.15, 0.05, 1.7);
    for (const s of [-1, 1]) if (h - m > 0.3) b.drape('cloth', f, A, -head * L * 0.12 - L * 0.34, -head * L * 0.12 + L * 0.34, s * (D / 2 - 0.006), h - 0.03, Math.min(h * 0.45, 0.16 + r() * 0.16), s, r, 0.95);
    b.box('metal', f(0, h - m - 0.03, 0), [L, 0.05, D - 0.02], A, 0.6);
    for (const x of [-1, 1]) for (const z of [-1, 1]) { b.tube('metal', f(x * X, 0.06, z * Z), f(x * X, h - m, z * Z), 0.017, 0.8); const w = f(x * X, 0.045, z * Z), k = 0.014; b.tube('leather', [w[0] + Math.sin(A) * k, w[1], w[2] - Math.cos(A) * k], [w[0] - Math.sin(A) * k, w[1], w[2] + Math.cos(A) * k], 0.045, 0.5, 12, true); }
    if (h > 0.45) b.box('metal', f(0, 0.2, 0), [L - 0.1, 0.02, D - 0.1], A, 0.5);
    for (const z of [-1, 1]) { b.tube('metal', f(-X * 0.55, h + 0.16, z * Z), f(X * 0.55, h + 0.16, z * Z), 0.011); for (const x of [-0.55, 0, 0.55]) b.tube('metal', f(x * X, h - m, z * Z), f(x * X, h + 0.16, z * Z), 0.009, 1, 4); }
    for (const x of [-0.05, 0.27]) b.soft('leather', f(-head * L * x, h - m / 2 + 0.012, 0), [0.055, m + 0.012, D + 0.012], A, 0.75, 0.03, 3);
    const stain = r() < 0.6 ? 'pool' : 'hand', w = stain === 'pool' ? Math.min(0.7, D * 0.85) : 0.36; b.mark(stain, f(-head * L * 0.1, h + 0.01, 0), [Math.cos(A), 0, Math.sin(A)], [-Math.sin(A), 0, Math.cos(A)], w, w, [0, 1, 0]);
    // Drip stand inside the footprint at the head end
    const pole = f(head * X, 0, Z), top = h + 0.95; b.tube('metal', [pole[0], h - m, pole[2]], [pole[0], top, pole[2]], 0.01, 0.9);
    b.soft('leather', [pole[0], top - 0.16, pole[2]], [0.035, 0.2, 0.12], A, 1.3, 0.016, 2); b.tube('leather', [pole[0], top - 0.26, pole[2]], f(head * X * 0.9, h, Z * 0.7), 0.004, 0.8, 5); b.box('metal', [pole[0], top, pole[2]], [0.02, 0.02, 0.2], A, 0.9);
  }
  if (back) headrail(b, back);
}
function headrail(b, back) {
  const k = boundingBox(back.points), f = frameOf(k.center, k.angle), X = k.length / 2 - 0.02;
  b.tube('metal', f(-X, back.height, 0), f(X, back.height, 0), 0.018); const n = Math.max(2, Math.round(k.length / 0.14));
  for (let i = 0; i <= n; i++) b.tube('metal', f(-X + 2 * X * i / n, 0.1, 0), f(-X + 2 * X * i / n, back.height, 0), 0.01, 0.8, 5);
}

function operatingTable(b, box, h, back, room, r) {
  const f = frameOf(box.center, box.angle), A = box.angle, L = box.length, D = box.depth;
  b.box('metal', f(0, h - 0.03, 0), [L, 0.06, D], A, 1.05);
  for (const z of [-1, 1]) b.box('metal', f(0, h + 0.012, z * (D / 2 - 0.015)), [L, 0.025, 0.03], A, 1.2);
  for (const x of [-1, 1]) b.box('metal', f(x * (L / 2 - 0.015), h + 0.012, 0), [0.03, 0.025, D], A, 1.2);
  const n = L > 2.2 ? 2 : 1;
  for (let i = 0; i < n; i++) { const x = n > 1 ? (i - 0.5) * L * 0.55 : 0; b.box('metal', f(x, (h - 0.06) / 2 + 0.03, 0), [Math.min(0.5, L * 0.3), h - 0.12, D * 0.42], A, 0.55); b.box('metal', f(x, 0.03, 0), [Math.min(0.9, L * 0.6), 0.06, D * 0.7], A, 0.4); }
  const R = [Math.cos(A), 0, Math.sin(A)], U = [-Math.sin(A), 0, Math.cos(A)], s = Math.min(D * 0.9, 1);
  b.mark('splatter', f(-L * 0.12, h + 0.002, 0), R, U, s * 1.3, s, [0, 1, 0]);
  if (L > 1) for (const x of [-0.28, 0.2]) b.box('metal', f(L * x, h - 0.026, 0), [0.05, 0.066, D + 0.006], A, 0.2);
  // Tray of instruments
  const t = [L * 0.36, h, D * 0.18]; b.box('metal', f(t[0], h + 0.012, t[2]), [Math.min(0.3, L * 0.24), 0.018, Math.min(0.2, D * 0.4)], A, 0.75);
  for (let i = 0; i < 5; i++) b.box('metal', f(t[0] - 0.08 + i * 0.04, h + 0.026, t[2] + (r() - 0.5) * 0.02), [0.008, 0.007, 0.12], A + (r() - 0.5) * 0.5, 1.5);
}

function bench(b, box, h, back, room, r) {
  const f = frameOf(box.center, box.angle), A = box.angle, L = box.length, D = box.depth, slats = Math.max(3, Math.round(D / 0.16)), w = D / slats;
  for (let i = 0; i < slats; i++) b.box('wood', f(0, h - 0.025, -D / 2 + w * (i + 0.5)), [L, 0.05, w - 0.018], A, 0.75 + r() * 0.4);
  const legs = Math.max(2, Math.round(L / 0.9) + 1);
  for (let i = 0; i < legs; i++) { const x = -L / 2 + 0.08 + (L - 0.16) * i / (legs - 1); b.box('metal', f(x, (h - 0.05) / 2, 0), [0.05, h - 0.05, D - 0.08], A, 0.45); }
  const c = L * (0.3 + r() * 0.2); b.soft('leather', f((L - c) / 2 - 0.05, h + 0.02, 0), [c, 0.08, D * 0.9], A, 1.1, 0.035);
  b.mark('splatter', f(-L * 0.2, h + 0.002, 0), [Math.cos(A), 0, Math.sin(A)], [-Math.sin(A), 0, Math.cos(A)], D * 0.8, D * 0.8, [0, 1, 0], 0.6);
  if (back) slatBack(b, back, h, r);
}
function slatBack(b, back, h, r) {
  const k = boundingBox(back.points), f = frameOf(k.center, k.angle), H = back.height - h, n = Math.max(2, Math.round(H / 0.13));
  for (let i = 0; i < n; i++) b.box('wood', f(0, h + H * (i + 0.5) / n, 0), [k.length, H / n - 0.02, Math.min(0.04, k.depth)], k.angle, 0.7 + r() * 0.4);
  for (const x of [-1, 1]) b.box('metal', f(x * (k.length / 2 - 0.05), back.height / 2, 0), [0.045, back.height, k.depth], k.angle, 0.45);
}

function restraintChair(b, box, h, back, room, r) {
  const f = frameOf(box.center, box.angle), A = box.angle, L = box.length, D = box.depth;
  b.box('wood', f(0, h - 0.035, 0), [L, 0.07, D], A, 0.9); b.soft('leather', f(0, h + 0.005, 0), [L * 0.86, 0.05, D * 0.86], A, 1.15, 0.022);
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.box('wood', f(x * (L / 2 - 0.03), (h - 0.07) / 2, z * (D / 2 - 0.03)), [0.055, h - 0.07, 0.055], A, 0.7);
  if (!back) return;
  slatBack(b, back, h, r);
  // Arm rests with straps, on the two sides next to the back
  const k = boundingBox(back.points), g = frameOf(k.center, k.angle), into = Math.sign((box.center[0] - k.center[0]) * -Math.sin(k.angle) + (box.center[1] - k.center[1]) * Math.cos(k.angle)) || 1;
  const reach = Math.min(L, D) * 0.75, top = h + Math.min(0.22, (back.height - h) * 0.55);
  for (const x of [-1, 1]) {
    b.box('wood', g(x * (k.length / 2 - 0.03), top, into * (reach / 2)), [0.06, 0.035, reach], k.angle, 0.85);
    b.box('wood', g(x * (k.length / 2 - 0.03), (h + top) / 2, into * (reach - 0.04)), [0.04, top - h, 0.04], k.angle, 0.7);
    b.soft('leather', g(x * (k.length / 2 - 0.03), top + 0.003, into * reach * 0.7), [0.085, 0.056, 0.05], k.angle, 0.8, 0.015, 3);
  }
}

function cabinet(b, box, h, back, room, r) {
  const f = frameOf(box.center, box.angle), A = box.angle, L = box.length, D = box.depth;
  if (h > 1.15) { // steel cabinets with vented doors
    b.box('metal', f(0, h / 2, 0), [L, h, D], A, 0.62); const n = Math.max(1, Math.round(L / 0.5)), w = L / n;
    for (const z of [-1, 1]) for (let i = 0; i < n; i++) {
      const x = -L / 2 + w * (i + 0.5); b.box('metal', f(x, h / 2 + 0.03, z * (D / 2 + 0.004)), [w - 0.03, h - 0.12, 0.012], A, 0.78 + r() * 0.25);
      for (let k = 0; k < 4; k++) b.box('metal', f(x, h - 0.22 - k * 0.045, z * (D / 2 + 0.012)), [w * 0.5, 0.012, 0.008], A, 0.15);
      b.box('metal', f(x + w * 0.34, h * 0.52, z * (D / 2 + 0.018)), [0.02, 0.13, 0.02], A, 0.3);
    }
    return;
  }
  const n = Math.max(1, Math.min(4, Math.round(L / Math.max(D, 0.4)))), w = L / n;
  for (let i = 0; i < n; i++) {
    const x = -L / 2 + w * (i + 0.5), t = 0.75 + r() * 0.35; b.box('wood', f(x, h / 2, 0), [w - 0.012, h, D], A, t, 2);
    for (const z of [-1, 1]) { for (const y of [0.05, h - 0.05]) b.box('wood', f(x, y, z * (D / 2 + 0.006)), [w - 0.012, 0.09, 0.02], A, t * 0.7); for (const e of [-1, 1]) b.box('wood', f(x + e * (w / 2 - 0.05), h / 2, z * (D / 2 + 0.006)), [0.08, h, 0.022], A, t * 0.7); }
  }
}

/** Turns a box so that local +z is its front: the side with the most open floor before it. */
function facing(box, room, longOnly = false) {
  const { center: c, angle: a, length: L, depth: D } = box, sides = [[a, L, D], [a + Math.PI, L, D]];
  if (!longOnly || L < D * 1.15) sides.push([a + Math.PI / 2, D, L], [a - Math.PI / 2, D, L]);
  let best = null, score = -Infinity;
  for (const [A, w, d] of sides) {
    const p = frameOf(c, A)(0, 0, d / 2 + 0.3), q = [p[0], p[2]], s = pointInPoly(q, room.corners) ? distToOutline(q, room.corners) : -1;
    if (s > score + 0.02) { score = s; best = { A, w, d, f: frameOf(c, A), right: [Math.cos(A), 0, Math.sin(A)], n: [-Math.sin(A), 0, Math.cos(A)] }; }
  }
  return best;
}

/** Bare waiting-room bench: planks on iron legs, no padding. */
function plankBench(b, box, h, back, room, r) {
  const f = frameOf(box.center, box.angle), A = box.angle, L = box.length, D = box.depth, n = Math.max(2, Math.round(D / 0.14)), w = D / n, legs = Math.max(2, Math.round(L / 1.1) + 1);
  for (let i = 0; i < n; i++) b.box('wood', f(0, h - 0.025, -D / 2 + w * (i + 0.5)), [L, 0.05, w - 0.01], A, 0.7 + r() * 0.35);
  for (let i = 0; i < legs; i++) {
    const x = -L / 2 + 0.1 + (L - 0.2) * i / (legs - 1);
    for (const z of [-1, 1]) b.tube('metal', f(x, 0, z * (D / 2 - 0.04)), f(x, h - 0.05, z * (D / 2 - 0.06)), 0.02, 0.6);
    b.tube('metal', f(x, 0.14, -D / 2 + 0.05), f(x, 0.14, D / 2 - 0.05), 0.014, 0.6); b.box('metal', f(x, h - 0.06, 0), [0.05, 0.02, D - 0.04], A, 0.5);
  }
  b.mark(r() < 0.5 ? 'scratch' : 'hand', f((r() - 0.5) * L * 0.5, h + 0.002, 0), [Math.cos(A), 0, Math.sin(A)], [-Math.sin(A), 0, Math.cos(A)], Math.min(0.34, D * 0.9), Math.min(0.34, D * 0.9), [0, 1, 0]);
  if (back) slatBack(b, back, h, r);
}

/** Fridge: a mortuary cold cabinet with square hatches and lever handles. */
function coldCabinet(b, box, h, back, room, r) {
  const { A, w, d, f, right, n } = facing(box, room), rows = Math.max(1, Math.round(h / 0.6)), cols = Math.max(1, Math.round(w / 0.75)), H = (h - 0.12) / rows, W = w / cols;
  b.box('metal', f(0, h / 2, 0), [w, h, d], A, 0.95); b.box('metal', f(0, 0.05, d / 2 + 0.002), [w - 0.02, 0.1, 0.006], A, 0.15);
  for (let i = 0; i < rows; i++) for (let k = 0; k < cols; k++) {
    const x = -w / 2 + W * (k + 0.5), y = 0.1 + H * (i + 0.5), hx = x + W * 0.33;
    b.box('leather', f(x, y, d / 2 + 0.004), [W - 0.035, H - 0.03, 0.01], A, 0.3); b.soft('metal', f(x, y, d / 2 + 0.014), [W - 0.06, H - 0.055, 0.034], A, 1.15, 0.014);
    b.tube('metal', f(hx, y - 0.02, d / 2 + 0.028), f(hx, y - 0.02, d / 2 + 0.05), 0.016, 0.8, 10, true); b.box('metal', f(hx - 0.05, y - 0.02, d / 2 + 0.054), [0.15, 0.024, 0.014], A, 0.6);
    for (const e of [-1, 1]) b.tube('metal', f(x - W / 2 + 0.03, y + e * H * 0.28 - 0.03, d / 2 + 0.028), f(x - W / 2 + 0.03, y + e * H * 0.28 + 0.03, d / 2 + 0.028), 0.009, 0.7, 6, true);
    if (r() < 0.55) b.mark(r() < 0.5 ? 'hand' : 'drips', f(x - W * 0.08, y - H * 0.05, d / 2 + 0.032), right.map((v) => -v), [0, 1, 0], Math.min(0.32, H * 0.75), Math.min(0.32, H * 0.75), n);
  }
}

/** Garbage can: a dented clinical-waste bin with a rag hanging out. */
function wasteBin(b, box, h, back, room, r) {
  const { A, w, d, f, n, right } = facing(box, room), lid = Math.min(0.05, h * 0.12);
  b.soft('metal', f(0, (h - lid) / 2, 0), [w, h - lid, d], A, 0.8, Math.min(w, d) * 0.12); b.soft('metal', f(0, h - lid / 2, 0), [w + 0.02, lid, d + 0.02], A, 1.05, 0.018);
  b.box('metal', f(0, (h - lid) * 0.12, d / 2 + 0.02), [w * 0.3, 0.02, 0.05], A, 0.4);
  if (w > 0.16) b.drape('cloth', f, A, -w * 0.3, w * 0.12, d / 2 + 0.012, h - lid * 0.8, h * 0.35, 1, r, 0.85);
  b.mark('splatter', f(w * 0.12, h * 0.42, d / 2 + 0.004), right.map((v) => -v), [0, 1, 0], w * 0.7, w * 0.7, n);
}

/** Dresser: a patient's chest of drawers, one drawer not quite shut. */
function drawers(b, box, h, back, room, r) {
  const { A, w, d, f, right, n } = facing(box, room, true), rows = Math.max(2, Math.min(6, Math.round(h / 0.24))), cols = w > 1.1 ? 2 : 1, H = (h - 0.13) / rows, W = (w - 0.04) / cols, open = Math.floor(r() * rows * cols);
  b.box('wood', f(0, (h - 0.03) / 2, 0), [w, h - 0.03, d], A, 0.6); b.box('wood', f(0, h - 0.015, 0), [w + 0.02, 0.03, d + 0.02], A, 0.85);
  for (let i = 0; i < rows * cols; i++) {
    const x = (i % cols - (cols - 1) / 2) * W, y = 0.09 + H * (Math.floor(i / cols) + 0.5), out = i === open ? 0.03 : 0.012, skew = i === open ? 0.03 : 0;
    b.box('leather', f(x, y, d / 2 + 0.001), [W - 0.012, H - 0.008, 0.004], A, 0.08); b.box('wood', f(x, y, d / 2 + out / 2), [W - 0.03, H - 0.025, out + 0.006], A + skew, 0.8 + r() * 0.3);
    if (r() < 0.12) continue; // a missing handle
    for (const e of [-1, 1]) b.tube('metal', f(x + e * 0.045, y, d / 2 + out), f(x + e * 0.045, y, d / 2 + out + 0.024), 0.005, 0.8, 6); b.tube('metal', f(x - 0.055, y, d / 2 + out + 0.024), f(x + 0.055, y, d / 2 + out + 0.024), 0.007, 0.9, 6, true);
  }
  b.mark('paper', f(-w * 0.2, h + 0.003, 0), right, n.map((v) => -v), 0.3, 0.3, [0, 1, 0]); b.mark('mould', f(w * 0.22, h + 0.002, 0), right, n, Math.min(0.5, d), Math.min(0.5, d), [0, 1, 0]);
}

/** Piano: a ruined upright. Mapped by its keys plus a back, or as one tall block with the keys on a ledge. */
function piano(b, box, h, back, room, r) {
  let v = facing(box, room, true);
  if (back) { // the keys always face away from the tall part
    const k = centroid(back.points), z = (k[0] - box.center[0]) * v.n[0] + (k[1] - box.center[1]) * v.n[2]; if (z > 0.02) { const A = v.A + Math.PI; v = { ...v, A, f: frameOf(box.center, A), right: v.right.map((q) => -q), n: v.n.map((q) => -q) }; }
  }
  const { A, w, d, f, right, n } = v, ledge = back ? 0 : 0.13, y = back ? h : Math.min(0.72, h * 0.62), z = back ? d / 2 - 0.085 : d / 2 + ledge / 2;
  b.box('wood', f(0, h / 2, 0), [w, h, d], A, 0.42);
  if (!back) {
    b.box('wood', f(0, h + 0.012, 0), [w + 0.02, 0.024, d + 0.02], A, 0.5); b.box('wood', f(0, y - 0.035, z), [w, 0.07, ledge], A, 0.5);
    for (const e of [-1, 1]) { b.box('wood', f(e * (w / 2 - 0.03), y + 0.02, z), [0.06, 0.1, ledge], A, 0.5); b.box('wood', f(e * (w / 2 - 0.04), (y - 0.07) / 2, d / 2 + 0.05), [0.06, y - 0.07, 0.07], A, 0.45); }
    for (const e of [-1, 1]) b.box('wood', f(e * w * 0.24, (y + h) / 2 + 0.05, d / 2 + 0.004), [w * 0.42, (h - y) * 0.6, 0.012], A, 0.62);
  }
  const span = w - 0.14, count = Math.max(8, Math.round(span / 0.0235)), k = span / count;
  b.box('leather', f(0, y + 0.002, z), [span, 0.006, 0.12], A, 0.06);
  for (let i = 0; i < count; i++) {
    if (r() < 0.05) continue; // missing key
    const x = -span / 2 + k * (i + 0.5), down = r() < 0.08 ? 0.006 : 0; b.box('cloth', f(x, y + 0.008 - down, z), [k - 0.0025, 0.014, 0.115], A, 1.15 + r() * 0.2);
    if ([0, 1, 3, 4, 5].includes(i % 7) && i < count - 1 && r() > 0.05) b.box('leather', f(x + k / 2, y + 0.02 - down, z - 0.02), [k * 0.5, 0.016, 0.07], A, 0.12);
  }
  b.mark('splatter', f(w * 0.18, y + 0.03, z), right, n, 0.3, 0.16, [0, 1, 0]);
  if (back) {
    const q = boundingBox(back.points), g = frameOf(q.center, q.angle); b.prism('wood', back.points, 0, back.height, 0.45); b.box('wood', g(0, back.height + 0.012, 0), [q.length + 0.02, 0.024, q.depth + 0.02], q.angle, 0.5);
  }
}

/** Chair pushed in under a table: only its back shows, standing just outside the table edge. */
function tuckedChair(b, c, tableH, r) {
  const f = frameOf(c.edge, c.angle), A = c.angle, w = c.w, H = c.height, out = CHAIR_OUT, seat = Math.min(0.45, tableH - 0.2), t = 0.7 + r() * 0.3, X = w / 2 - 0.022;
  for (const x of [-1, 1]) { b.box('wood', f(x * X, H / 2, out - 0.022), [0.044, H, 0.044], A, t); if (seat > 0.1) b.box('wood', f(x * X, seat / 2, -c.reach + 0.04), [0.04, seat, 0.04], A, t * 0.8); }
  if (seat > 0.1) { b.box('wood', f(0, seat - 0.03, (out - c.reach) / 2), [w, 0.045, c.reach + out - 0.03], A, t * 0.9); b.soft('leather', f(0, seat + 0.005, (out - 0.05 - c.reach) / 2), [w - 0.04, 0.045, c.reach + out - 0.08], A, 1, 0.02); }
  const low = seat + 0.1, n = Math.max(2, Math.round((H - low) / 0.13)), step = (H - low) / n;
  for (let i = 0; i < n; i++) if (i === n - 1 || r() > 0.1) b.box('wood', f(0, low + step * (i + 0.5), out - 0.024), [w - 0.05, step - 0.025, 0.022], A + (r() - 0.5) * 0.02, t * (0.85 + r() * 0.3));
}

const MAKERS = { bed: gurney, table: operatingTable, couch: bench, chair: restraintChair, bench: plankBench, fridge: coldCabinet, 'garbage can': wasteBin, dresser: drawers, piano, other: cabinet };

/** Heavy steel door drawn flat on a plane: `at` = middle of its bottom edge, `u` along it, `n` out of it. */
function doorLeaf(b, at, u, n, w, h, r) {
  const A = Math.atan2(u[1], u[0]), p = (x, y, z) => [at[0] + u[0] * x + n[0] * z, y, at[1] + u[1] * x + n[1] * z];
  b.box('metal', p(0, h / 2 + 0.01, 0), [w, h, 0.05], A, 0.55);
  for (const z of [-1, 1]) {
    for (const y of [0.18, h * 0.5, h - 0.12]) b.box('metal', p(0, y, z * 0.03), [w - 0.04, 0.09, 0.02], A, 0.4);
    b.box('metal', p(0, h * 0.75, z * 0.027), [Math.min(0.34, w * 0.5), 0.26, 0.012], A, 0.05);
    for (const x of [-0.09, 0, 0.09]) b.box('metal', p(x, h * 0.75, z * 0.038), [0.016, 0.27, 0.014], A, 0.9);
    b.tube('metal', p(w * 0.38, h * 0.4, z * 0.075), p(w * 0.38, h * 0.52, z * 0.075), 0.012, 1.1, 8, true); for (const y of [0.4, 0.52]) b.box('metal', p(w * 0.38, h * y, z * 0.05), [0.03, 0.03, 0.05], A, 0.8);
    b.tube('metal', p(w * 0.38, h * 0.36, z * 0.02), p(w * 0.38, h * 0.36, z * 0.036), 0.026, 0.9, 12, true); b.tube('leather', p(w * 0.38, h * 0.36, z * 0.03), p(w * 0.38, h * 0.36, z * 0.038), 0.008, 0.1, 6, true);
    for (const y of [0.18, h * 0.5, h - 0.12]) for (let i = 0; i < 5; i++) { const x = (i / 4 - 0.5) * (w - 0.12); b.tube('metal', p(x, y, z * 0.03), p(x, y, z * 0.045), 0.009, 1, 6, true); }
    const nn = [n[0] * z, 0, n[1] * z];
    if (r() < 0.6) b.mark(['hand', 'scratch', 'tally'][Math.floor(r() * 3)], p(-w * 0.1, h * 0.58, z * 0.045), [u[0] * z, 0, u[1] * z], [0, 1, 0], 0.3, 0.3, nn);
  }
}

export class Asylum {
  constructor(surfaces) {
    this.surfaces = surfaces;
    this.root = new THREE.Group(); this.rooms = new Map(); this.key = null;
    this.lamp = new THREE.PointLight(0xdde3cb, 0, 7, 1.6); this.root.add(this.lamp);
    this.ambient = new THREE.HemisphereLight(0x9fb0b8, 0x6a6054, 0.3); this.root.add(this.ambient); // faint, so nothing is ever pure black
    this.lampRoom = null; this.level = 0; this.flick = 1; this.nextFlick = 0;
  }

  /** Rebuilds only when something visible changed, so saving an anchor does not cause a hitch. */
  build(house) {
    const key = JSON.stringify([house.rooms.map(({ anchor, ref, ...r }) => r), house.doorways, house.furniture, house.hazards]);
    if (key === this.key) return;
    this.key = null; // only counts as built once every room has worked
    for (const { group } of this.rooms.values()) { group.traverse((o) => o.geometry?.dispose()); this.root.remove(group); }
    this.rooms.clear(); this.house = house;
    const graph = roomGraph(house), mats = this.surfaces.mats;
    for (const room of house.rooms) {
      const b = new Batch(), lamp = this.buildRoom(b, house, room, rng(room.id)), group = new THREE.Group();
      for (const [k, s] of Object.entries(b.sets)) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(s.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(s.nor, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(s.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(s.col, s.rgba ? 4 : 3));
        const m = new THREE.Mesh(g, mats[k]); m.renderOrder = k === 'shade' ? 1 : k === 'marks' ? 2 : 0;
        m.castShadow = !['shade', 'marks', 'glow'].includes(k); m.receiveShadow = !['shade', 'glow'].includes(k); group.add(m);
      }
      // Draw this room when the player is in it, next door, or one further (seen through two doorways).
      const seen = new Set([room.id]); for (let i = 0; i < 2; i++) for (const id of [...seen]) for (const e of graph[id]) seen.add(e.to);
      this.root.add(group); this.rooms.set(room.id, { group, lamp, seen });
    }
    this.key = key;
  }

  buildRoom(b, house, room, r) {
    const theme = themeOf(room), H = room.height, C = room.corners, mid = roomCenter(room), items = house.furniture.filter((f) => f.room === room.id);
    b.flat(`floor:${theme}`, C, 0, true, 1, theme === 'corridor' ? 1 / WALL_TILE : 1 / 1.6); b.flat('ceiling', C, H, false, 0.8, 1 / WALL_TILE);
    const free = []; let run = 0;
    for (const w of wallPieces(house, room)) {
      const L = dist(w.a, w.b), u = [(w.b[0] - w.a[0]) / L, (w.b[1] - w.a[1]) / L]; let n = [-u[1], u[0]];
      const t = lerp2(w.a, w.b, 0.5); if (!pointInPoly(add(t, n, 0.02), C)) n = [-n[0], -n[1]];
      const N = [n[0], 0, n[1]], U = (p) => (run + dist(w.a, p)) / WALL_TILE;
      const wall = (p, q, y0, y1) => {
        const P = [[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]];
        b.quad(`wall:${theme}`, P, N, [[U(p), y0 / H], [U(q), y0 / H], [U(q), y1 / H], [U(p), y1 / H]], [0.95, 0.95, 0.95]);
      };
      const strip = (p, q, y0, y1, a0, a1) => b.shade([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]].map((k) => [k[0] + n[0] * 0.004, k[1], k[2] + n[1] * 0.004]), N, [a0, a0, a1, a1]);
      for (const [p, q] of w.solid) {
        const len = dist(p, q); if (len < 0.01) continue;
        wall(p, q, 0, H); strip(p, q, 0, 0.5, 0.6, 0); strip(p, q, H - 0.6, H, 0, 0.7);
        const c = lerp2(p, q, 0.5); b.box(theme === 'operating' ? 'metal' : 'wood', [c[0] + n[0] * 0.01, 0.06, c[1] + n[1] * 0.01], [len, 0.12, 0.02], Math.atan2(u[1], u[0]), 0.5);
        b.shade([p, q, add(q, n, 0.45), add(p, n, 0.45)].map((k) => [k[0], 0.005, k[1]]), [0, 1, 0], [0.6, 0.6, 0, 0]);
        b.shade([p, q, add(q, n, 0.5), add(p, n, 0.5)].map((k) => [k[0], H - 0.005, k[1]]), [0, -1, 0], [0.7, 0.7, 0, 0]);
        free.push({ p, q, len, u, n });
      }
      // Dark upright corners
      for (const [c, s] of [[w.a, 1], [w.b, -1]]) { const e = add(c, u, s * Math.min(0.4, L / 2)), o = (k, y) => [k[0] + n[0] * 0.005, y, k[1] + n[1] * 0.005]; if (w.solid.some(([p, q]) => dist(p, c) < 0.01 || dist(q, c) < 0.01)) b.shade([o(c, 0), o(e, 0), o(e, H), o(c, H)], N, [0.5, 0, 0, 0.5]); }
      for (const { door, a, b: z } of w.openings) {
        if (H > door.height) { wall(a, z, door.height, H); strip(a, z, Math.max(door.height, H - 0.6), H, 0, 0.7); }
        const width = dist(a, z), m = lerp2(a, z, 0.5), A = Math.atan2(u[1], u[0]), hh = Math.min(H, door.height);
        for (const [k, s] of [[a, -1], [z, 1]]) { const c = add(add(k, u, s * 0.05), n, 0.02); b.box('metal', [c[0], hh / 2, c[1]], [0.1, hh, 0.05], A, 0.45); }
        const top = add(m, n, 0.02); b.box('metal', [top[0], hh + 0.05, top[1]], [width + 0.2, 0.1, 0.05], A, 0.45);
        if (!door.rooms[1]) doorLeaf(b, add(m, n, -0.03), u, n, width, hh - 0.02, r);
      }
      // Pipes under the ceiling
      const P = add(w.a, n, 0.09), Q = add(w.b, n, 0.09);
      if (theme !== 'ward') { b.tube('metal', [P[0], H - 0.14, P[1]], [Q[0], H - 0.14, Q[1]], 0.035, 0.5); b.tube('metal', [P[0], H - 0.23, P[1]], [Q[0], H - 0.23, Q[1]], 0.018, 0.7); }
      run += L;
    }
    for (const d of house.doorways) if (d.rooms[0] === room.id && d.rooms[1]) this.passage(b, house, d, r);
    this.dressWalls(b, room, theme, free, items, r); this.rot(b, room, free, r);
    for (const f of items) {
      // One odd shape must never take the whole asylum down: it falls back to a plain solid block.
      try { this.furnish(b, house, room, f, r); }
      catch (e) { console.error('Furniture fell back to a block:', f.type, e); for (const k of furnitureParts(f)) b.prism('wood', k.points, 0, k.height, 0.7); }
    }
    for (const h of house.hazards.filter((k) => (k.room || house.rooms[0].id) === room.id)) this.barricade(b, h, H);
    this.papers(b, house, room, r);
    // Lamp over the operating table if there is one, otherwise in the middle
    const table = theme === 'operating' && items.find((f) => f.type === 'table'), at = table ? centroid(table.points) : mid;
    const A = boundingBox(C).angle;
    b.box('metal', [at[0], H - 0.05, at[1]], theme === 'corridor' ? [1.2, 0.06, 0.16] : [0.42, 0.06, 0.42], A, 0.5);
    b.box('glow', [at[0], H - 0.095, at[1]], theme === 'corridor' ? [1.1, 0.03, 0.09] : [0.32, 0.03, 0.32], A, 1);
    return new THREE.Vector3(at[0], H - 0.35, at[1]);
  }

  furnish(b, house, room, f, r) {
    const [body, back] = furnitureParts(f), box = boundingBox(body.points);
    contactShadow(b, box);
    // L-shaped couches and other odd outlines keep their exact shape, so they never block real floor.
    if (area(body.points) < 0.85 * box.length * box.depth) {
      const soft = f.type === 'bed' || f.type === 'couch', steel = ['table', 'fridge', 'garbage can'].includes(f.type) ? 'metal' : 'wood'; b.prism(steel, body.points, 0, body.height, 0.75, soft ? 'cloth' : steel);
      if (back) b.prism('wood', back.points, 0, back.height, 0.7);
    } else {
      MAKERS[f.type](b, box, body.height, back, room, r);
      if (back && !WITH_BACK.includes(f.type)) b.prism('wood', back.points, 0, back.height, 0.7); // never leave a real back uncovered
    }
    for (const c of tableChairs(house, f)) tuckedChair(b, c, f.height, r);
  }

  passage(b, house, d, r) {
    const [ra, rb] = d.rooms.map((id) => roomById(house, id)), p = doorOnRoom(d, ra), q = doorOnRoom(d, rb); if (!p || !q) return;
    const swap = dist(p.a, q.a) > dist(p.a, q.b), qa = swap ? q.b : q.a, qb = swap ? q.a : q.b, h = d.height;
    const side = (s, e, o) => { const L = dist(s, e); if (L < 0.005) return; const k = lerp2(s, e, 0.5), v = [o[0] - k[0], o[1] - k[1]], l = Math.hypot(...v) || 1; b.quad('metal', [[s[0], 0, s[1]], [e[0], 0, e[1]], [e[0], h, e[1]], [s[0], h, s[1]]], [v[0] / l, 0, v[1] / l], [[0, 0], [L, 0], [L, h], [0, h]], [0.5, 0.5, 0.5]); };
    side(p.a, qa, lerp2(p.b, qb, 0.5)); side(p.b, qb, lerp2(p.a, qa, 0.5));
    const quad = [p.a, p.b, qb, qa];
    if (area(quad) > 0.001) { b.flat('metal', quad, 0.001, true, 0.5, 1); b.flat('metal', quad, h, false, 0.35, 1); }
    // The door itself stands open, flat against whichever wall beside the opening is free.
    const w = dist(p.a, p.b);
    for (const [room, hit] of [[ra, p], [rb, q]]) {
      const piece = wallPieces(house, room)[hit.wall], u = [(piece.b[0] - piece.a[0]) / dist(piece.a, piece.b), (piece.b[1] - piece.a[1]) / dist(piece.a, piece.b)];
      let n = [-u[1], u[0]]; if (!pointInPoly(add(lerp2(hit.a, hit.b, 0.5), n, 0.05), room.corners)) n = [-n[0], -n[1]];
      const lo = dist(hit.a, piece.a) < dist(hit.b, piece.a) ? hit.a : hit.b, hi = lo === hit.a ? hit.b : hit.a;
      for (const [edge, s] of [[lo, -1], [hi, 1]]) {
        const c = add(edge, u, s * (w / 2 + 0.12)), ends = [add(edge, u, s * 0.05), add(edge, u, s * (w + 0.14))];
        const onWall = piece.solid.some(([a, z]) => ends.every((e) => closestOnSegment(e, a, z).d < 0.02));
        const busy = [...house.furniture, ...house.hazards].some((f) => [0, 0.25, 0.5, 0.75, 1].some((t) => { const k = add(lerp2(...ends, t), n, 0.1); return pointInPoly(k, f.points) || distToOutline(k, f.points) < 0.12; }));
        if (onWall && !busy) return doorLeaf(b, add(c, n, 0.07), u, n, w, h - 0.04, r);
      }
    }
  }

  dressWalls(b, room, theme, free, items, r) {
    const busy = (p) => items.some((f) => pointInPoly(p, f.points) || distToOutline(p, f.points) < 0.25);
    const marks = ['look', 'help', 'tally', 'hand', 'hole', 'splatter', 'paper', 'log', 'scratch', 'sees', 'mould'];
    let fixtures = 0;
    for (const { p, q, len, u, n } of free) {
      const A = Math.atan2(u[1], u[0]), N = [n[0], 0, n[1]];
      // `right` as seen by someone facing the wall, so writing is never mirrored
      const right = [n[1], 0, -n[0]];
      const c = lerp2(p, q, 0.5), fixture = len >= 1.6 && fixtures < 3 && !busy(add(c, n, 0.1));
      for (let x = 0.7 + r() * 0.5; x < len - 0.6; x += 1.1 + r() * 1.3) {
        if (fixture && theme !== 'ward' && Math.abs(x - len / 2) < 0.75) continue; // keep clear of the wall box
        const c = add(p, u, x), k = marks[Math.floor(r() * marks.length)], s = k === 'paper' || k === 'log' ? 0.34 : k === 'hand' || k === 'scratch' ? 0.38 : 0.5 + r() * 0.4;
        b.mark(k, [c[0], 1.15 + r() * 0.65, c[1]], right, [0, 1, 0], s, s, N);
      }
      if (!fixture) continue;
      fixtures++;
      if (theme === 'ward') { // cast-iron radiator
        for (let i = 0; i < 9; i++) { const k = add(add(c, u, (i - 4) * 0.085), n, 0.055); b.soft('metal', [k[0], 0.4, k[1]], [0.07, 0.56, 0.08], A, 0.8, 0.028); }
        const s = add(add(c, u, -0.42), n, 0.05), e = add(add(c, u, 0.42), n, 0.05); b.tube('metal', [s[0], 0.18, s[1]], [e[0], 0.18, e[1]], 0.02, 0.5);
      } else if (theme === 'operating') { // instrument cupboard
        const k = add(c, n, 0.06); b.box('metal', [k[0], 1.6, k[1]], [0.8, 0.6, 0.12], A, 0.8);
        for (const e of [-0.2, 0.2]) { const g = add(add(c, u, e), n, 0.124); b.box('metal', [g[0], 1.6, g[1]], [0.34, 0.5, 0.008], A, 0.12); }
      } else { // fuse box with conduit
        const k = add(c, n, 0.05); b.box('metal', [k[0], 1.55, k[1]], [0.36, 0.5, 0.1], A, 0.7); b.tube('metal', [k[0], 1.8, k[1]], [k[0], room.height - 0.14, k[1]], 0.014, 0.6);
      }
    }
  }

  /** Damp, cobwebs, loose cable and crumbled plaster. Only on surfaces, above head height, or tight against a wall. */
  rot(b, room, free, r) {
    const H = room.height;
    for (const { p, q, len, u, n } of free) {
      const N = [n[0], 0, n[1]], right = [n[1], 0, -n[0]], left = [-n[1], 0, n[0]], uRight = u[0] * right[0] + u[1] * right[2] > 0;
      if (len > 0.7) for (const [c, k, dir] of [[p, 1, uRight ? right : left], [q, -1, uRight ? left : right]]) {
        if (r() < 0.55) { const s = Math.min(0.75, len * 0.45) * (0.6 + r() * 0.4), m = add(c, u, k * s / 2); b.mark('web', [m[0] + n[0] * 0.012, H - s / 2, m[1] + n[1] * 0.012], dir, [0, 1, 0], s, s, N); }
      }
      for (let x = 0.5 + r(); x < len - 0.5; x += 1.6 + r() * 2) { const s = 0.7 + r() * 0.5, m = add(p, u, x), low = r() < 0.4; b.mark(low ? 'mould' : 'drips', [m[0], low ? s * 0.45 : H - s / 2, m[1]], right, [0, 1, 0], s, s, N); }
      for (let i = Math.round(len * 5); i > 0; i--) {
        const s = 0.008 + r() ** 3 * 0.035, k = add(add(p, u, 0.06 + r() * (len - 0.12)), n, 0.03 + r() ** 2 * 0.09), t = 0.5 + r() * 0.6;
        b.box('ceiling', [k[0], s * 0.3, k[1]], [s * (1 + r()), s * 0.6, s], r() * 3, t, 4);
      }
      if (len > 1.5 && H > 2.3 && r() < 0.5) { // cut cable hanging from the ceiling
        let k = add(add(p, u, 0.3 + r() * (len - 0.6)), n, 0.1 + r() * 0.15), y = H; const drop = Math.min(H - 2.1, 0.5);
        for (let i = 0; i < 5; i++) { const e = [k[0] + (r() - 0.5) * 0.05, k[1] + (r() - 0.5) * 0.05]; b.tube('leather', [k[0], y, k[1]], [e[0], y - drop / 5, e[1]], 0.005, 0.25, 5); k = e; y -= drop / 5; }
      }
    }
  }

  barricade(b, h, H) {
    b.prism('wood', h.points, 0, H, 0.6);
    const mid = centroid(h.points);
    h.points.forEach((p, i) => {
      const q = h.points[(i + 1) % h.points.length], L = dist(p, q); if (L < 0.5) return;
      const c = lerp2(p, q, 0.5); let n = [-(q[1] - p[1]) / L, (q[0] - p[0]) / L]; if ((mid[0] - c[0]) * n[0] + (mid[1] - c[1]) * n[1] > 0) n = [-n[0], -n[1]];
      const A = Math.atan2(q[1] - p[1], q[0] - p[0]);
      for (const y of [0.5, 1.05, 1.95]) { const k = add(c, n, 0.015); b.box('wood', [k[0], y, k[1]], [L, 0.16, 0.03], A, 0.95); }
      b.mark('keepout', [c[0] + n[0] * 0.03, 1.5, c[1] + n[1] * 0.03], [n[1], 0, -n[0]], [0, 1, 0], 0.6, 0.6, [n[0], 0, n[1]]);
    });
  }

  /** Loose patient files. Flat on the floor: nothing here ever looks like something to step over. */
  papers(b, house, room, r) {
    const xs = room.corners.map((p) => p[0]), zs = room.corners.map((p) => p[1]), solid = [...house.furniture, ...house.hazards];
    for (let i = 0, made = 0; i < 40 && made < 7; i++) {
      const p = [Math.min(...xs) + r() * (Math.max(...xs) - Math.min(...xs)), Math.min(...zs) + r() * (Math.max(...zs) - Math.min(...zs))];
      if (!pointInPoly(p, room.corners) || distToOutline(p, room.corners) < 0.25 || solid.some((f) => pointInPoly(p, f.points) || distToOutline(p, f.points) < 0.2)) continue;
      const a = r() * 6.28, k = ['paper', 'drag', 'log', 'pool', 'paper', 'splatter', 'log'][made++], s = k === 'paper' || k === 'log' ? 0.34 : k === 'drag' ? 1.1 : 0.7;
      b.mark(k, [p[0], 0.004, p[1]], [Math.cos(a), 0, Math.sin(a)], [Math.sin(a), 0, -Math.cos(a)], s, s, [0, 1, 0], 0.85);
    }
  }

  update(seconds, dt, roomId, torch = 0) {
    for (const { group, seen } of this.rooms.values()) group.visible = seen.has(roomId);
    // One real light, moved to the lamp of the room the player is in. It fades out before it moves.
    const want = roomId === this.lampRoom ? 1 : 0;
    this.level += (want - this.level) * Math.min(1, dt * 5);
    if (!want && this.level < 0.05 && this.rooms.has(roomId)) { this.lampRoom = roomId; this.lamp.position.copy(this.rooms.get(roomId).lamp); }
    if (seconds > this.nextFlick) { const bad = Math.random() < 0.18; this.flick = bad ? 0.1 + Math.random() * 0.4 : 0.85 + Math.random() * 0.15; this.nextFlick = seconds + (bad ? 0.04 + Math.random() * 0.09 : 0.1 + Math.random() * 1.6); }
    this.lamp.intensity = 6 * this.level * this.flick;
    this.ambient.intensity = 0.42 + 0.35 * torch + 0.25 * this.level * this.flick; // stands in for light bouncing off the walls
    if (this.mats) this.mats.glow.color.setRGB(0.8, 0.88, 0.7).multiplyScalar(0.15 + 0.85 * this.level * this.flick);
  }
}

/** Torch in the pointing hand, with real shadows when detail is high, and dust drifting through its beam. */
export class Flashlight {
  constructor(surfaces) {
    this.surfaces = surfaces;
    this.group = new THREE.Group(); this.on = true; this.level = 1; this.next = 0;
    const l = this.light = new THREE.SpotLight(0xfff0d8, 0, 11, 0.5, 0.6, 1.5); l.position.set(0, 0, -0.06); l.target.position.set(0, 0, -2);
    l.castShadow = true; l.shadow.mapSize.set(1024, 1024); l.shadow.camera.near = 0.12; l.shadow.bias = -0.0015; l.shadow.normalBias = 0.01; l.shadow.radius = 2.5;
    const metal = new THREE.MeshLambertMaterial({ color: 0x3a3d3c }), body = new THREE.CylinderGeometry(0.016, 0.016, 0.13, 14), cone = new THREE.CylinderGeometry(0.017, 0.027, 0.045, 18);
    body.rotateX(Math.PI / 2); body.translate(0, 0, 0.05); cone.rotateX(Math.PI / 2); cone.translate(0, 0, -0.035);
    this.lens = new THREE.Mesh(new THREE.CircleGeometry(0.024, 16).rotateY(Math.PI).translate(0, 0, -0.058), new THREE.MeshBasicMaterial({ color: 0xfff6dc, fog: false }));
    this.group.add(l, l.target, new THREE.Mesh(body, metal), new THREE.Mesh(cone, metal), this.lens);
    this.dust = dust();
  }
  /** 2 = shadows and dust, 1 = no shadows, 0 = plain. */
  setDetail(n) { this.detail = n; this.light.castShadow = n > 1; this.dusty = n > 0; }
  update(seconds, head) {
    if (seconds > this.next) { const dip = Math.random() < 0.12; this.level = dip ? 0.2 + Math.random() * 0.5 : 0.93 + Math.random() * 0.07; this.next = seconds + (dip ? 0.03 + Math.random() * 0.08 : 0.15 + Math.random() * 3); }
    const cookie = this.light.castShadow ? this.surfaces.beam : null; // three only uses the beam picture together with shadows
    if (this.light.map !== cookie) this.light.map = cookie;
    this.light.intensity = this.on ? (cookie ? 54 : 30) * this.level : 0; this.lens.visible = this.on;
    const d = this.dust, u = d.material.uniforms; d.visible = this.on && this.dusty && this.group.visible;
    if (d.visible) { u.time.value = seconds % 10000; u.head.value.set(...head); u.from.value.copy(this.group.position); u.dir.value.set(0, 0, -1).applyQuaternion(this.group.quaternion); u.level.value = this.level; }
  }
}

function dust(n = 260) {
  const r = rng('dust'), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, () => r() * 3), 3));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, head: { value: new THREE.Vector3() }, from: { value: new THREE.Vector3() }, dir: { value: new THREE.Vector3(0, 0, -1) }, level: { value: 1 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float time, level; uniform vec3 head, from, dir; varying float glow;
      void main() {
        vec3 p = position + vec3( sin( time * 0.11 + position.y * 5.0 ), -time * 0.018, cos( time * 0.09 + position.x * 4.0 ) ) * vec3( 0.12, 1.0, 0.12 );
        p = head + mod( p - head, 3.0 ) - 1.5; // the same small cloud follows the player around
        vec3 d = p - from; float l = length( d );
        glow = level * smoothstep( 0.87, 0.97, dot( d / l, dir ) ) * smoothstep( 0.1, 0.4, l ) / ( 0.6 + l * l );
        vec4 mv = viewMatrix * vec4( p, 1.0 ); gl_Position = projectionMatrix * mv;
        gl_PointSize = glow < 0.01 ? 0.0 : clamp( projectionMatrix[1][1] * 2.6 / -mv.z, 1.5, 7.0 );
      }`,
    fragmentShader: `varying float glow; void main() { float a = smoothstep( 0.5, 0.0, length( gl_PointCoord - 0.5 ) ); gl_FragColor = vec4( vec3( 1.0, 0.93, 0.8 ) * a * min( glow, 1.0 ) * 0.42, 0.0 ); }`,
  }));
  m.frustumCulled = false; m.renderOrder = 5; m.visible = false;
  return m;
}
