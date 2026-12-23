// Works out how much light reaches a point in a room: lamps and windows with soft shadows, darker corners, and light bouncing
// off the walls. Done once while a room is being built and stored in its surfaces. Pure maths.
import { closestOnSegment, distToOutline, pointInPoly } from './geom.js';

const AROUND = [0, 1, 2, 3, 4, 5, 6].map((i) => { const a = i * 2.4, z = 1 - (i + 0.5) / 7 * 0.86, r = Math.sqrt(1 - z * z); return [Math.cos(a) * r, Math.sin(a) * r, z]; });
const WOBBLE = [[0.7, 0.3, 0.5], [-0.8, -0.2, 0.4], [0.1, 0.6, -0.9], [0.2, -0.7, 0.1]];

export class Bake {
  /** lights: { p, c: [r, g, b], size, dir?, cone? }. sky / ground: light from above and below. */
  constructor(room, height, lights, sky, ground) { this.outline = room.corners; this.height = height; this.lights = lights; this.sky = sky; this.ground = ground; this.boxes = []; this.memo = new Map(); }
  /** Something that throws a shadow: a box on the floor plan with a bottom and a top. */
  block(center, angle, length, depth, y0, y1) { this.boxes.push({ x: center[0], z: center[1], c: Math.cos(angle), s: Math.sin(angle), hx: length / 2 - 0.015, hz: depth / 2 - 0.015, y0, y1: y1 - 0.015, r: Math.hypot(length, depth) / 2 }); }
  blocked(x, y, z, dx, dy, dz, far) {
    for (const b of this.boxes) {
      const ox = x - b.x, oz = z - b.z, t = Math.max(0, Math.min(far, -(ox * dx + oz * dz) / (dx * dx + dz * dz + 1e-9))), mx = ox + dx * t, mz = oz + dz * t; if (mx * mx + mz * mz > b.r * b.r) continue;
      const px = ox * b.c + oz * b.s, pz = -ox * b.s + oz * b.c, vx = dx * b.c + dz * b.s, vz = -dx * b.s + dz * b.c; let lo = 0.012, hi = far;
      const slab = (o, d, a, c) => { if (Math.abs(d) < 1e-7) { if (o < a || o > c) hi = -1; return; } let p = (a - o) / d, q = (c - o) / d; if (p > q) [p, q] = [q, p]; if (p > lo) lo = p; if (q < hi) hi = q; };
      slab(px, vx, -b.hx, b.hx); if (hi > lo) slab(pz, vz, -b.hz, b.hz); if (hi > lo) slab(y, dy, b.y0, b.y1); if (hi > lo) return true;
    }
    return false;
  }
  /** Light arriving at a point that faces along n. */
  at(x, y, z, nx, ny, nz, quick = false) {
    const key = quick ? -1 : Math.round((x + 60) * 50) + Math.round(y * 50 + 40) * 8192 + Math.round((z + 60) * 50) * 8388608 + (Math.round(nx * 3 + 3) + Math.round(ny * 3 + 3) * 7 + Math.round(nz * 3 + 3) * 49) * 68719476736;
    if (!quick) { const m = this.memo.get(key); if (m) return m; }
    let open = 1; const px = x + nx * 0.02, py = y + ny * 0.02, pz = z + nz * 0.02;
    if (!quick) { // how much of the room this point can see
      const ux = Math.abs(ny) > 0.9 ? 1 : 0, uy = Math.abs(ny) > 0.9 ? 0 : 1, tx = uy * nz, ty = -ux * nz, tz = ux * ny - uy * nx, l = Math.hypot(tx, ty, tz) || 1, ax = tx / l, ay = ty / l, az = tz / l, bx = ny * az - nz * ay, by = nz * ax - nx * az, bz = nx * ay - ny * ax; let hit = 0;
      for (const d of AROUND) { const vx = ax * d[0] + bx * d[1] + nx * d[2], vy = ay * d[0] + by * d[1] + ny * d[2], vz = az * d[0] + bz * d[1] + nz * d[2]; if (this.blocked(px, py, pz, vx, vy, vz, 0.9)) hit++; }
      open = 1 - 0.8 * hit / AROUND.length;
    }
    const out = Math.abs(ny) > 0.7 ? 0.02 : 0.22, q = [x + nx * out, z + nz * out], edge = distToOutline(q, this.outline); open *= 0.55 + 0.45 * Math.min(1, edge / (Math.abs(ny) > 0.7 ? 0.45 : 0.22)); if (Math.abs(ny) < 0.7) open *= 0.62 + 0.38 * Math.min(1, Math.min(y / 0.35, (this.height - y) / 0.5));
    const up = ny * 0.5 + 0.5, c = [0, 1, 2].map((k) => (this.ground[k] + (this.sky[k] - this.ground[k]) * up) * open);
    for (const L of this.lights) {
      const vx = L.p[0] - px, vy = L.p[1] - py, vz = L.p[2] - pz, d2 = vx * vx + vy * vy + vz * vz, d = Math.sqrt(d2) || 1, face = (vx * nx + vy * ny + vz * nz) / d; if (face <= 0) continue;
      let k = face / (d2 + 0.35); if (L.dir) { const a = -(vx * L.dir[0] + vy * L.dir[1] + vz * L.dir[2]) / d; if (L.cone) { const t = Math.min(1, (a - L.cone) / (1 - L.cone) * 1.7); if (t <= 0) continue; k *= t * t * (3 - 2 * t); } else { if (a <= 0) continue; k *= a; } }
      if (k * (L.c[0] + L.c[1] + L.c[2]) < 0.004) continue;
      let seen = 0; const n = quick ? 1 : 4, size = quick ? 0 : L.size ?? 0.15; for (let i = 0; i < n; i++) { const w = WOBBLE[i], jx = vx + w[0] * size, jy = vy + w[1] * size, jz = vz + w[2] * size, j = Math.hypot(jx, jy, jz); if (!this.blocked(px, py, pz, jx / j, jy / j, jz / j, j - 0.05)) seen++; }
      if (seen) for (let i = 0; i < 3; i++) c[i] += L.c[i] * k * seen / n;
    }
    if (!quick) this.memo.set(key, c); return c;
  }
  /** Light for something that moves: from above, from below, and the strongest side. */
  probe(p, y) {
    const a = this.at(p[0], y, p[1], 0, 1, 0, true), b = this.at(p[0], y, p[1], 0, -1, 0, true); let best = null, sum = -1; for (let i = 0; i < 6; i++) { const t = i / 6 * 6.2832, d = [Math.cos(t) * 0.9, 0.436, Math.sin(t) * 0.9], c = this.at(p[0], y, p[1], ...d, true), s = c[0] + c[1] + c[2]; if (s > sum) { sum = s; best = [c, d]; } }
    return { up: a, down: b, side: best[0].map((v, i) => Math.max(0, v - (a[i] + b[i]) / 2)), dir: best[1] };
  }
}

/** The part of any outline inside a convex cell, for cutting floors into small pieces. */
export function clipTo(poly, x0, z0, x1, z1) {
  let out = poly; for (const [k, v, s] of [[0, x0, 1], [0, x1, -1], [1, z0, 1], [1, z1, -1]]) {
    const next = []; out.forEach((p, i) => { const q = out[(i + 1) % out.length], a = (p[k] - v) * s, b = (q[k] - v) * s; if (a >= 0) next.push(p); if ((a >= 0) !== (b >= 0)) { const t = a / (a - b); next.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } }); out = next; if (out.length < 3) return [];
  } return out;
}
export const nearWall = (p, segs) => segs.reduce((d, [a, b]) => Math.min(d, closestOnSegment(p, a, b).d), Infinity);
export const inside = pointInPoly;
