// Where anybody can walk on a battlefield, and which way round the houses. A map says which areas are open and what stands in them;
// from that comes a grid that knows how far the nearest obstacle is, so asking costs next to nothing, however many men ask.
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), HALF = 0.5;

/** How deep a point is inside an open area: [x0, z0, x1, z1] or [x, z, r]. */
const inside = (s, x, z) => (s.length === 3 ? s[2] - Math.hypot(x - s[0], z - s[1]) : Math.min(x - s[0], s[2] - x, z - s[1], s[3] - z));
/** How far it is to something solid: [x, z, r], or a box [x, z, width, depth, yaw]. */
function outside(s, x, z) { if (s.length === 3) return Math.hypot(x - s[0], z - s[1]) - s[2]; const dx = x - s[0], dz = z - s[1], c = Math.cos(s[4] || 0), n = Math.sin(s[4] || 0), a = Math.abs(dx * c - dz * n) - s[2] / 2, b = Math.abs(dx * n + dz * c) - s[3] / 2; return a > 0 && b > 0 ? Math.hypot(a, b) : Math.max(a, b); }

export class Ground {
  /** areas: where one may go. solids: what stands in the way. All of it in the frame of the map. */
  constructor({ areas, solids = [] }) {
    const X = areas.flatMap((s) => (s.length === 3 ? [s[0] - s[2], s[0] + s[2]] : [s[0], s[2]])), Z = areas.flatMap((s) => (s.length === 3 ? [s[1] - s[2], s[1] + s[2]] : [s[1], s[3]])); this.x0 = Math.min(...X) - 1; this.z0 = Math.min(...Z) - 1; this.w = Math.ceil((Math.max(...X) + 1 - this.x0) / HALF) + 1; this.h = Math.ceil((Math.max(...Z) + 1 - this.z0) / HALF) + 1; this.d = new Float32Array(this.w * this.h);
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) { const x = this.x0 + i * HALF, z = this.z0 + j * HALF; let d = -9; for (const s of areas) d = Math.max(d, inside(s, x, z)); if (d > -1) for (const s of solids) d = Math.min(d, outside(s, x, z)); this.d[j * this.w + i] = d; }
    this.W = Math.ceil(this.w / 2); this.H = Math.ceil(this.h / 2); this.walk = new Uint8Array(this.W * this.H); for (let j = 0; j < this.H; j++) for (let i = 0; i < this.W; i++) this.walk[j * this.W + i] = this.at(this.x0 + i, this.z0 + j) > 0.42 ? 1 : 0; this.put([0, 0], 0); this.flows = new Map();
  }
  /** Where the map lies in the field. */
  put(mid, yaw) { this.mid = [...mid]; this.c = Math.cos(yaw); this.s = Math.sin(yaw); this.yaw = yaw; }
  into(x, z) { const a = x - this.mid[0], b = z - this.mid[1]; return [a * this.c - b * this.s, a * this.s + b * this.c]; }
  out(x, z) { return [this.mid[0] + x * this.c + z * this.s, this.mid[1] - x * this.s + z * this.c]; }
  /** Room around a point, in the frame of the map. Less than nothing: he is inside something. */
  at(x, z) { const u = clamp((x - this.x0) / HALF, 0, this.w - 1.001), v = clamp((z - this.z0) / HALF, 0, this.h - 1.001), i = u | 0, j = v | 0, f = u - i, g = v - j, D = this.d, k = j * this.w + i; return (D[k] * (1 - f) + D[k + 1] * f) * (1 - g) + (D[k + this.w] * (1 - f) + D[k + this.w + 1] * f) * g; }
  room(x, z) { return this.at(...this.into(x, z)); }
  /** Which way is out, in the field. */
  away(x, z) { const [a, b] = this.into(x, z), e = 0.3; let gx = this.at(a + e, b) - this.at(a - e, b), gz = this.at(a, b + e) - this.at(a, b - e); const l = Math.hypot(gx, gz); if (l < 1e-5) return [0, 0]; gx /= l; gz /= l; return [gx * this.c + gz * this.s, -gx * this.s + gz * this.c]; }
  /** Somebody of radius r who stands in a wall is moved out of it. Changes and returns p. */
  push(p, r = 0.35) { for (let i = 0; i < 4; i++) { const d = this.room(p[0], p[1]); if (d >= r) break; const [x, z] = this.away(p[0], p[1]); if (!x && !z) break; const k = Math.min(1.2, r - d + 0.01); p[0] += x * k; p[1] += z * k; } return p; }
  /** Is the way from one point to another free? */
  sees(ax, az, bx, bz, r = 0.35) { const L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / 0.6); for (let i = 1; i < n; i++) if (this.room(ax + (bx - ax) * i / n, az + (bz - az) * i / n) < r) return false; return true; }

  // ---------- the way round things ----------

  cell(x, z) { const [a, b] = this.into(x, z), i = clamp(Math.round(a - this.x0), 0, this.W - 1), j = clamp(Math.round(b - this.z0), 0, this.H - 1); if (this.walk[j * this.W + i]) return j * this.W + i; for (let r = 1; r < 7; r++) for (let q = -r; q <= r; q++) for (const [u, v] of [[q, -r], [q, r], [-r, q], [r, q]]) { const I = i + u, J = j + v; if (I >= 0 && J >= 0 && I < this.W && J < this.H && this.walk[J * this.W + I]) return J * this.W + I; } return j * this.W + i; }
  /** How far every spot is from one place, on foot. Kept under a name, and only counted again when the place has moved by a cell. */
  flow(name, x, z, most = 1e9) {
    const at = this.cell(x, z); let F = this.flows.get(name); if (F && F.at === at) return F; if (!F) this.flows.set(name, F = { d: new Float32Array(this.W * this.H) }); F.at = at; const { d } = F, W = this.W, H = this.H; d.fill(1e9); d[at] = 0; const Q = [at]; // near enough to a real distance: straight steps first, then the slanting ones, and again wherever that made it shorter
    for (let q = 0; q < Q.length; q++) { const c = Q[q]; if (d[c] > most) continue; const i = c % W, j = (c / W) | 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { if (!u && !v) continue; const I = i + u, J = j + v; if (I < 0 || J < 0 || I >= W || J >= H) continue; const n = J * W + I; if (!this.walk[n] || (u && v && !(this.walk[j * W + I] && this.walk[J * W + i]))) continue; const e = d[c] + (u && v ? 1.414 : 1); if (e < d[n] - 1e-3) { d[n] = e; Q.push(n); } } } return F;
  }
  far(F, x, z) { return F.d[this.cell(x, z)]; }
  /** Which way to go from here, as a direction in the field: straight on when the goal can be seen, otherwise along the flow. */
  way(F, x, z, gx, gz) {
    const dx = gx - x, dz = gz - z, L = Math.hypot(dx, dz) || 1e-6; if (L < 2 || this.sees(x, z, gx, gz)) return [dx / L, dz / L]; const c = this.cell(x, z), W = this.W, i = c % W, j = (c / W) | 0; let best = F.d[c], to = c; for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) { const I = i + u, J = j + v; if (I < 0 || J < 0 || I >= W || J >= this.H) continue; const n = J * W + I, e = F.d[n]; if (e < best - 0.01 && (Math.max(Math.abs(u), Math.abs(v)) < 2 || this.walk[(j + Math.sign(v)) * W + i + Math.sign(u)])) { best = e; to = n; } }
    const [px, pz] = this.out(this.x0 + (to % W), this.z0 + ((to / W) | 0)), ex = px - x, ez = pz - z, l = Math.hypot(ex, ez) || 1; return [ex / l, ez / l];
  }
}
