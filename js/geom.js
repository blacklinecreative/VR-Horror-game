// Pure 2D/rigid-transform maths. No Three.js here so it can be unit-tested in Node.
// Floor points are [x, z] in metres. A "rigid" is {x, y, z, yaw}: rotate about +Y, then translate.
// Yaw follows Three.js: x' = cos*x + sin*z,  z' = -sin*x + cos*z.

export const identity = () => ({ x: 0, y: 0, z: 0, yaw: 0 });

export function wrapAngle(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

export function applyRigid(t, p) {
  const c = Math.cos(t.yaw), s = Math.sin(t.yaw);
  return [c * p[0] + s * p[2] + t.x, p[1] + t.y, -s * p[0] + c * p[2] + t.z];
}

/** a after b: applyRigid(compose(a, b), p) === applyRigid(a, applyRigid(b, p)) */
export function compose(a, b) {
  const [x, y, z] = applyRigid(a, [b.x, b.y, b.z]);
  return { x, y, z, yaw: wrapAngle(a.yaw + b.yaw) };
}

export function invert(t) {
  const [x, y, z] = applyRigid({ x: 0, y: 0, z: 0, yaw: -t.yaw }, [-t.x, -t.y, -t.z]);
  return { x, y, z, yaw: wrapAngle(-t.yaw) };
}

/** Heading of a quaternion around +Y (tilt is dropped: floors stay level). */
export function yawOf(q) {
  return Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.x * q.x + q.y * q.y));
}

/** Least-squares yaw + translation taking h points onto r points. pairs: [{h:[x,z], r:[x,z], w?}] */
export function fitRigid(pairs, y = 0) {
  let W = 0, hx = 0, hz = 0, rx = 0, rz = 0;
  for (const { h, r, w = 1 } of pairs) {
    W += w; hx += w * h[0]; hz += w * h[1]; rx += w * r[0]; rz += w * r[1];
  }
  hx /= W; hz /= W; rx /= W; rz /= W;
  let C = 0, S = 0;
  for (const { h, r, w = 1 } of pairs) {
    const ax = h[0] - hx, az = h[1] - hz, bx = r[0] - rx, bz = r[1] - rz;
    C += w * (ax * bx + az * bz);
    S += w * (az * bx - ax * bz);
  }
  const yaw = Math.atan2(S, C);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return { x: rx - (c * hx + s * hz), y, z: rz - (-s * hx + c * hz), yaw };
}

export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const add = (p, u, k) => [p[0] + u[0] * k, p[1] + u[1] * k];
export const lerp2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

export function signedArea(poly) {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}
export const area = (poly) => Math.abs(signedArea(poly));

export function centroid(poly) {
  const A = signedArea(poly);
  if (Math.abs(A) < 1e-6) {
    const n = poly.length;
    return [poly.reduce((s, p) => s + p[0], 0) / n, poly.reduce((s, p) => s + p[1], 0) / n];
  }
  let x = 0, z = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const f = a[0] * b[1] - b[0] * a[1];
    x += (a[0] + b[0]) * f; z += (a[1] + b[1]) * f;
  }
  return [x / (6 * A), z / (6 * A)];
}

export function pointInPoly(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) &&
        p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

/** Closest point on segment ab: {p, t (0..1), d} */
export function closestOnSegment(p, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const L2 = dx * dx + dz * dz;
  const t = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L2)) : 0;
  const q = [a[0] + dx * t, a[1] + dz * t];
  return { p: q, t, d: dist(p, q) };
}

/** Distance from p to the outline of a polygon. */
export function distToOutline(p, poly) {
  let d = Infinity;
  for (let i = 0; i < poly.length; i++) d = Math.min(d, closestOnSegment(p, poly[i], poly[(i + 1) % poly.length]).d);
  return d;
}

function segmentsCross(a, b, c, d) {
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}

export function selfIntersects(poly) {
  const n = poly.length;
  for (let i = 0; i < n; i++)
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segmentsCross(poly[i], poly[(i + 1) % n], poly[j], poly[(j + 1) % n])) return true;
    }
  return false;
}

/** Direction (radians) of the wall nearest to p. */
export function nearestWallAngle(p, poly) {
  let best = Infinity, ang = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const { d } = closestOnSegment(p, a, b);
    if (d < best && dist(a, b) > 0.3) { best = d; ang = Math.atan2(b[1] - a[1], b[0] - a[0]); }
  }
  return ang;
}

/**
 * Footprint from touched corners:
 *  2 points = opposite corners of a box turned to match the nearest wall
 *  3 points = three corners in a row, the 4th is worked out
 *  4+       = used as touched; if that crosses itself, sorted around the middle
 */
export function footprint(pts, wallAngle = 0) {
  if (pts.length === 2) {
    const c = Math.cos(wallAngle), s = Math.sin(wallAngle);
    const [a, b] = pts;
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const u = dx * c + dz * s, v = -dx * s + dz * c;
    return [a, [a[0] + u * c, a[1] + u * s], b, [a[0] - v * s, a[1] + v * c]].map((p) => [...p]);
  }
  if (pts.length === 3) {
    // The right-angle corner is opposite the longest side, whatever order they were touched in.
    const d = [dist(pts[1], pts[2]), dist(pts[0], pts[2]), dist(pts[0], pts[1])];
    const k = d.indexOf(Math.max(...d));
    const q = pts[k], a = pts[(k + 1) % 3], b = pts[(k + 2) % 3];
    return [[...a], [...q], [...b], [a[0] + b[0] - q[0], a[1] + b[1] - q[1]]];
  }
  if (!selfIntersects(pts)) return pts.map((p) => [...p]); // touched in order, so an L-shape stays an L
  const m = [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
  return pts.map((p) => [...p]).sort((p, q) =>
    Math.atan2(p[1] - m[1], p[0] - m[0]) - Math.atan2(q[1] - m[1], q[0] - m[0]));
}

/** Smallest box around a shape: middle, length, depth and the direction of its long side. */
export function boundingBox(poly) {
  let best = null;
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length], a = Math.atan2(q[1] - p[1], q[0] - p[0]), c = Math.cos(a), s = Math.sin(a);
    const u = poly.map((k) => k[0] * c + k[1] * s), v = poly.map((k) => -k[0] * s + k[1] * c);
    const u0 = Math.min(...u), u1 = Math.max(...u), v0 = Math.min(...v), v1 = Math.max(...v), size = (u1 - u0) * (v1 - v0);
    if (best && size >= best.size - 1e-9) return;
    const mu = (u0 + u1) / 2, mv = (v0 + v1) / 2, flip = v1 - v0 > u1 - u0;
    best = { size, center: [mu * c - mv * s, mu * s + mv * c], angle: flip ? a + Math.PI / 2 : a, length: Math.max(u1 - u0, v1 - v0), depth: Math.min(u1 - u0, v1 - v0) };
  });
  return best;
}

/** Thin box along a line, for glass doors or a stair edge touched with two points. */
export function strip(a, b, width = 0.3) {
  const L = dist(a, b) || 1, nx = (-(b[1] - a[1]) / L) * width / 2, nz = ((b[0] - a[0]) / L) * width / 2;
  return [[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]];
}

export function rng(seed) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}

/** Is somebody at p in the way of a sign that is drawn in the air? The way runs from the player to a good step behind the sign. */
export function inTheWay(sign, from, p, room = 0.62) { if (!sign || !p) return false; const d = [sign[0] - from[0], sign[1] - from[1]], L = Math.hypot(...d) || 1, u = [d[0] / L, d[1] / L], v = [p[0] - from[0], p[1] - from[1]], k = Math.max(0, Math.min(L + 1.6, v[0] * u[0] + v[1] * u[1])); return Math.hypot(v[0] - u[0] * k, v[1] - u[1] * k) < room; }
