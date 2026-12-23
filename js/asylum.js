// Turns the house map into the asylum. Real things are always covered by something at least as big.
import * as THREE from 'three';
import { area, boundingBox, centroid, closestOnSegment, dist, distToOutline, lerp2, pointInPoly } from './geom.js';
import { doorOnRoom, furnitureParts, roomById, roomCenter, roomGraph, themeOf, wallPieces } from './house.js';
import { MARKS, makeMarks, makeTextures, rng } from './textures.js';

const WALL_TILE = 2.4; // metres of wall or floor covered by one texture
const add = (p, u, k) => [p[0] + u[0] * k, p[1] + u[1] * k];

/** Collects triangles per material, so each room ends up as a handful of draw calls. */
class Batch {
  constructor() { this.sets = {}; }
  quad(key, p, n, uv, col, alpha = null) {
    const s = this.sets[key] = this.sets[key] || { pos: [], nor: [], uv: [], col: [], rgba: !!alpha };
    const a = p[1].map((v, i) => v - p[0][i]), b = p[2].map((v, i) => v - p[0][i]);
    const face = (a[1] * b[2] - a[2] * b[1]) * n[0] + (a[2] * b[0] - a[0] * b[2]) * n[1] + (a[0] * b[1] - a[1] * b[0]) * n[2];
    for (const i of face >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) {
      s.pos.push(...p[i]); s.nor.push(...n); s.uv.push(...uv[i]);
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
  tube(key, a, b, r, tint = 1, seg = 6) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length(); d.normalize();
    const u = new THREE.Vector3(Math.abs(d.y) > 0.9 ? 1 : 0, Math.abs(d.y) > 0.9 ? 0 : 1, 0).cross(d).normalize(), v = d.clone().cross(u);
    for (let i = 0; i < seg; i++) {
      const o = [i, i + 1].map((k) => u.clone().multiplyScalar(Math.cos(k / seg * 6.2832)).addScaledVector(v, Math.sin(k / seg * 6.2832)));
      const n = o[0].clone().add(o[1]).normalize(), P = (base, k) => base.clone().addScaledVector(o[k], r).toArray();
      this.quad(key, [P(A, 0), P(A, 1), P(B, 1), P(B, 0)], n.toArray(), [[0, 0], [0.1, 0], [0.1, L], [0, L]], [tint, tint, tint]);
    }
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
    const i = MARKS[name], u = (i % 4) / 4, v = 1 - (Math.floor(i / 4) + 1) / 2;
    const at = (x, y) => center.map((c, k) => c + right[k] * x * w / 2 + up[k] * y * h / 2 + n[k] * 0.006);
    this.quad('marks', [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)], n, [[u, v], [u + 0.25, v], [u + 0.25, v + 0.5], [u, v + 0.5]], [tint, tint, tint]);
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
    b.box('cloth', f(0, h - m / 2, 0), [L, m, D - 0.02], A, 0.95);
    b.box('cloth', f(head * (L / 2 - 0.24), h + 0.03, 0), [0.36, 0.08, D * 0.66], A, 1.15);
    b.box('metal', f(0, h - m - 0.03, 0), [L, 0.05, D - 0.02], A, 0.6);
    for (const x of [-1, 1]) for (const z of [-1, 1]) { b.tube('metal', f(x * X, 0.06, z * Z), f(x * X, h - m, z * Z), 0.017, 0.8); b.box('metal', f(x * X, 0.05, z * Z), [0.09, 0.09, 0.03], A, 0.35); }
    if (h > 0.45) b.box('metal', f(0, 0.2, 0), [L - 0.1, 0.02, D - 0.1], A, 0.5);
    for (const z of [-1, 1]) { b.tube('metal', f(-X * 0.55, h + 0.16, z * Z), f(X * 0.55, h + 0.16, z * Z), 0.011); for (const x of [-0.55, 0, 0.55]) b.tube('metal', f(x * X, h - m, z * Z), f(x * X, h + 0.16, z * Z), 0.009, 1, 4); }
    for (const x of [-0.05, 0.27]) b.box('metal', f(-head * L * x, h - m / 2 + 0.004, 0), [0.055, m + 0.012, D + 0.004], A, 0.22);
    b.mark(r() < 0.5 ? 'splatter' : 'hand', f(-head * L * 0.1, h + 0.004, 0), [Math.cos(A), 0, Math.sin(A)], [-Math.sin(A), 0, Math.cos(A)], 0.6, Math.min(0.6, D * 0.8), [0, 1, 0]);
    // Drip stand inside the footprint at the head end
    const pole = f(head * X, 0, Z), top = h + 0.95; b.tube('metal', [pole[0], h - m, pole[2]], [pole[0], top, pole[2]], 0.01, 0.9);
    b.box('cloth', [pole[0], top - 0.16, pole[2]], [0.03, 0.2, 0.12], A, 0.8); b.box('metal', [pole[0], top, pole[2]], [0.02, 0.02, 0.2], A, 0.9);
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
  const c = L * (0.3 + r() * 0.2); b.box('cloth', f((L - c) / 2 - 0.05, h + 0.025, 0), [c, 0.07, D * 0.86], A, 0.6);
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
  b.box('wood', f(0, h - 0.035, 0), [L, 0.07, D], A, 0.9); b.box('cloth', f(0, h + 0.012, 0), [L * 0.8, 0.03, D * 0.8], A, 0.55);
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.box('wood', f(x * (L / 2 - 0.03), (h - 0.07) / 2, z * (D / 2 - 0.03)), [0.055, h - 0.07, 0.055], A, 0.7);
  if (!back) return;
  slatBack(b, back, h, r);
  // Arm rests with straps, on the two sides next to the back
  const k = boundingBox(back.points), g = frameOf(k.center, k.angle), into = Math.sign((box.center[0] - k.center[0]) * -Math.sin(k.angle) + (box.center[1] - k.center[1]) * Math.cos(k.angle)) || 1;
  const reach = Math.min(L, D) * 0.75, top = h + Math.min(0.22, (back.height - h) * 0.55);
  for (const x of [-1, 1]) {
    b.box('wood', g(x * (k.length / 2 - 0.03), top, into * (reach / 2)), [0.06, 0.035, reach], k.angle, 0.85);
    b.box('wood', g(x * (k.length / 2 - 0.03), (h + top) / 2, into * (reach - 0.04)), [0.04, top - h, 0.04], k.angle, 0.7);
    b.box('metal', g(x * (k.length / 2 - 0.03), top + 0.003, into * reach * 0.7), [0.075, 0.05, 0.05], k.angle, 0.2);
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
const MAKERS = { bed: gurney, table: operatingTable, couch: bench, chair: restraintChair, other: cabinet };

/** Heavy steel door drawn flat on a plane: `at` = middle of its bottom edge, `u` along it, `n` out of it. */
function doorLeaf(b, at, u, n, w, h, r) {
  const A = Math.atan2(u[1], u[0]), p = (x, y, z) => [at[0] + u[0] * x + n[0] * z, y, at[1] + u[1] * x + n[1] * z];
  b.box('metal', p(0, h / 2 + 0.01, 0), [w, h, 0.05], A, 0.55);
  for (const z of [-1, 1]) {
    for (const y of [0.18, h * 0.5, h - 0.12]) b.box('metal', p(0, y, z * 0.03), [w - 0.04, 0.09, 0.02], A, 0.4);
    b.box('metal', p(0, h * 0.75, z * 0.027), [Math.min(0.34, w * 0.5), 0.26, 0.012], A, 0.05);
    for (const x of [-0.09, 0, 0.09]) b.box('metal', p(x, h * 0.75, z * 0.038), [0.016, 0.27, 0.014], A, 0.9);
    b.box('metal', p(w * 0.38, h * 0.46, z * 0.055), [0.03, 0.2, 0.04], A, 0.95);
    const nn = [n[0] * z, 0, n[1] * z];
    if (r() < 0.6) b.mark(r() < 0.5 ? 'hand' : 'tally', p(-w * 0.1, h * 0.58, z * 0.045), [u[0] * z, 0, u[1] * z], [0, 1, 0], 0.3, 0.3, nn);
  }
}

export class Asylum {
  constructor() {
    this.root = new THREE.Group(); this.rooms = new Map(); this.key = null;
    this.lamp = new THREE.PointLight(0xcfe0b8, 0, 7, 1.6); this.root.add(this.lamp);
    this.root.add(new THREE.HemisphereLight(0x9fb3a6, 0x3b3428, 0.4)); // faint, so nothing is ever pure black
    this.lampRoom = null; this.level = 0; this.flick = 1; this.nextFlick = 0;
  }

  materials() {
    if (this.mats) return this.mats;
    this.mats = Object.fromEntries(Object.entries(makeTextures()).map(([k, map]) => [k, new THREE.MeshLambertMaterial({ map, vertexColors: true })]));
    this.mats.marks = new THREE.MeshLambertMaterial({ map: makeMarks(), vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.mats.shade = new THREE.MeshBasicMaterial({ color: 0x000000, vertexColors: true, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    this.mats.glow = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
    return this.mats;
  }

  /** Rebuilds only when something visible changed, so saving an anchor does not cause a hitch. */
  build(house) {
    const key = JSON.stringify([house.rooms.map(({ anchor, ref, ...r }) => r), house.doorways, house.furniture, house.hazards]);
    if (key === this.key) return;
    this.key = key;
    for (const { group } of this.rooms.values()) { group.traverse((o) => o.geometry?.dispose()); this.root.remove(group); }
    this.rooms.clear(); this.house = house;
    const graph = roomGraph(house), mats = this.materials();
    for (const room of house.rooms) {
      const b = new Batch(), lamp = this.buildRoom(b, house, room, rng(room.id)), group = new THREE.Group();
      for (const [k, s] of Object.entries(b.sets)) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(s.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(s.nor, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(s.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(s.col, s.rgba ? 4 : 3));
        const m = new THREE.Mesh(g, mats[k]); m.renderOrder = k === 'shade' ? 1 : k === 'marks' ? 2 : 0; group.add(m);
      }
      // Draw this room when the player is in it, next door, or one further (seen through two doorways).
      const seen = new Set([room.id]); for (let i = 0; i < 2; i++) for (const id of [...seen]) for (const e of graph[id]) seen.add(e.to);
      this.root.add(group); this.rooms.set(room.id, { group, lamp, seen });
    }
  }

  buildRoom(b, house, room, r) {
    const theme = themeOf(room), H = room.height, C = room.corners, mid = roomCenter(room), items = house.furniture.filter((f) => f.room === room.id);
    b.flat(`floor:${theme}`, C, 0, true, 0.9, 1 / WALL_TILE); b.flat('ceiling', C, H, false, 0.8, 1 / WALL_TILE);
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
    this.dressWalls(b, room, theme, free, items, r);
    for (const f of items) {
      const [body, back] = furnitureParts(f), box = boundingBox(body.points);
      contactShadow(b, box);
      // L-shaped couches and other odd outlines keep their exact shape, so they never block real floor.
      if (area(body.points) < 0.85 * box.length * box.depth) {
        const soft = f.type === 'bed' || f.type === 'couch'; b.prism(f.type === 'table' ? 'metal' : 'wood', body.points, 0, body.height, 0.75, soft ? 'cloth' : f.type === 'table' ? 'metal' : 'wood');
        if (back) b.prism('wood', back.points, 0, back.height, 0.7);
      } else MAKERS[f.type](b, box, body.height, back, room, r);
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
    const marks = ['look', 'help', 'tally', 'hand', 'hole', 'splatter', 'paper'];
    let fixtures = 0;
    for (const { p, q, len, u, n } of free) {
      const A = Math.atan2(u[1], u[0]), N = [n[0], 0, n[1]];
      // `right` as seen by someone facing the wall, so writing is never mirrored
      const right = [n[1], 0, -n[0]];
      const c = lerp2(p, q, 0.5), fixture = len >= 1.6 && fixtures < 3 && !busy(add(c, n, 0.1));
      for (let x = 0.7 + r() * 0.5; x < len - 0.6; x += 1.1 + r() * 1.3) {
        if (fixture && theme !== 'ward' && Math.abs(x - len / 2) < 0.75) continue; // keep clear of the wall box
        const c = add(p, u, x), k = marks[Math.floor(r() * marks.length)], s = k === 'paper' ? 0.3 : 0.45 + r() * 0.35;
        b.mark(k, [c[0], 1.15 + r() * 0.65, c[1]], right, [0, 1, 0], s, s, N);
      }
      if (!fixture) continue;
      fixtures++;
      if (theme === 'ward') { // cast-iron radiator
        for (let i = 0; i < 9; i++) { const k = add(add(c, u, (i - 4) * 0.085), n, 0.055); b.box('metal', [k[0], 0.4, k[1]], [0.055, 0.56, 0.08], A, 0.6); }
        const s = add(add(c, u, -0.42), n, 0.05), e = add(add(c, u, 0.42), n, 0.05); b.tube('metal', [s[0], 0.18, s[1]], [e[0], 0.18, e[1]], 0.02, 0.5);
      } else if (theme === 'operating') { // instrument cupboard
        const k = add(c, n, 0.06); b.box('metal', [k[0], 1.6, k[1]], [0.8, 0.6, 0.12], A, 0.8);
        for (const e of [-0.2, 0.2]) { const g = add(add(c, u, e), n, 0.124); b.box('metal', [g[0], 1.6, g[1]], [0.34, 0.5, 0.008], A, 0.12); }
      } else { // fuse box with conduit
        const k = add(c, n, 0.05); b.box('metal', [k[0], 1.55, k[1]], [0.36, 0.5, 0.1], A, 0.7); b.tube('metal', [k[0], 1.8, k[1]], [k[0], room.height - 0.14, k[1]], 0.014, 0.6);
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
    for (let i = 0, made = 0; i < 40 && made < 6; i++) {
      const p = [Math.min(...xs) + r() * (Math.max(...xs) - Math.min(...xs)), Math.min(...zs) + r() * (Math.max(...zs) - Math.min(...zs))];
      if (!pointInPoly(p, room.corners) || distToOutline(p, room.corners) < 0.25 || solid.some((f) => pointInPoly(p, f.points) || distToOutline(p, f.points) < 0.2)) continue;
      const a = r() * 6.28, k = made++ < 4 ? 'paper' : 'splatter', s = k === 'paper' ? 0.32 : 0.7;
      b.mark(k, [p[0], 0.004, p[1]], [Math.cos(a), 0, Math.sin(a)], [Math.sin(a), 0, -Math.cos(a)], s, s, [0, 1, 0], 0.85);
    }
  }

  update(seconds, dt, roomId) {
    for (const { group, seen } of this.rooms.values()) group.visible = seen.has(roomId);
    // One real light, moved to the lamp of the room the player is in. It fades out before it moves.
    const want = roomId === this.lampRoom ? 1 : 0;
    this.level += (want - this.level) * Math.min(1, dt * 5);
    if (!want && this.level < 0.05 && this.rooms.has(roomId)) { this.lampRoom = roomId; this.lamp.position.copy(this.rooms.get(roomId).lamp); }
    if (seconds > this.nextFlick) { const bad = Math.random() < 0.18; this.flick = bad ? 0.1 + Math.random() * 0.4 : 0.85 + Math.random() * 0.15; this.nextFlick = seconds + (bad ? 0.04 + Math.random() * 0.09 : 0.1 + Math.random() * 1.6); }
    this.lamp.intensity = 5 * this.level * this.flick;
    if (this.mats) this.mats.glow.color.setRGB(0.8, 0.88, 0.7).multiplyScalar(0.15 + 0.85 * this.level * this.flick);
  }
}

/** Torch in the pointing hand. */
export class Flashlight {
  constructor() {
    this.group = new THREE.Group(); this.on = true; this.level = 1; this.next = 0;
    this.light = new THREE.SpotLight(0xfff0d0, 0, 11, 0.44, 0.65, 1.5); this.light.position.set(0, 0, -0.06); this.light.target.position.set(0, 0, -2);
    const metal = new THREE.MeshLambertMaterial({ color: 0x3a3d3c }), body = new THREE.CylinderGeometry(0.016, 0.016, 0.13, 10), cone = new THREE.CylinderGeometry(0.017, 0.027, 0.045, 12);
    body.rotateX(Math.PI / 2); body.translate(0, 0, 0.05); cone.rotateX(Math.PI / 2); cone.translate(0, 0, -0.035);
    this.lens = new THREE.Mesh(new THREE.CircleGeometry(0.024, 12).rotateY(Math.PI).translate(0, 0, -0.058), new THREE.MeshBasicMaterial({ color: 0xfff6dc, fog: false }));
    this.group.add(this.light, this.light.target, new THREE.Mesh(body, metal), new THREE.Mesh(cone, metal), this.lens);
  }
  update(seconds) {
    if (seconds > this.next) { const dip = Math.random() < 0.12; this.level = dip ? 0.2 + Math.random() * 0.5 : 0.93 + Math.random() * 0.07; this.next = seconds + (dip ? 0.03 + Math.random() * 0.08 : 0.15 + Math.random() * 3); }
    this.light.intensity = this.on ? 26 * this.level : 0; this.lens.visible = this.on;
  }
}
