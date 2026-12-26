// Moving with the thumbstick on the battlefield, on top of walking for real. The field slides and turns under your real room; the room itself,
// its walls and its furniture stay exactly where they are, so every warning about them goes on working.
import { applyRigid, compose, identity, invert } from './geom.js';

const dead = (x) => (Math.abs(x) < 0.18 ? 0 : (x - Math.sign(x) * 0.18) / 0.82), STEP = Math.PI / 6;

export class Roam {
  constructor() { this.clear(); }
  /** d: from the house into the field. */
  clear() { this.d = identity(); this.v = [0, 0]; this.ready = true; this.pace = 0; }
  /** From the field into the headset's own frame. align: from the house into that frame. */
  frame(align) { return compose(align, invert(this.d)); }
  /** From the field back into the house, for things that belong to the real room. */
  home(p) { return applyRigid(invert(this.d), p); }
  /** move: the stick, [right, back]. eye, look: [x, z] in the field. mid, reach: how far it takes you. block: [x, z, r], nobody is pushed out of them, but the stick does not take you in. Returns how fast it goes. */
  step(dt, move, eye, look, { mid, reach, block = [] }) {
    const x = dead(move[0]), y = -dead(move[1]), l = Math.hypot(...look) || 1, f = [look[0] / l, look[1] / l], k = Math.min(1, dt * 9), size = Math.max(1, Math.hypot(x, y)), go = y > 0 ? 2.2 : 1.5, side = 1.6;
    for (const i of [0, 1]) { const want = (f[i] * y * go + (i ? f[0] : -f[1]) * x * side) / size; this.v[i] += (want - this.v[i]) * k; } if (!x && !y && Math.hypot(...this.v) < 0.02) this.v = [0, 0];
    let [a, b] = this.v; const stop = (px, pz, inside) => { const dx = eye[0] - px, dz = eye[1] - pz, d = Math.hypot(dx, dz) || 1e-6, out = (a * dx + b * dz) / d; if (inside ? out > 0 : out < 0) { a -= out * dx / d; b -= out * dz / d; } };
    for (const [px, pz, r] of block) if (Math.hypot(eye[0] - px, eye[1] - pz) < r) stop(px, pz, false); if (Math.hypot(eye[0] - mid[0], eye[1] - mid[1]) > reach) stop(...mid, true); this.d = { ...this.d, x: this.d.x + a * dt, z: this.d.z + b * dt }; return this.pace = Math.hypot(a, b);
  }
  /** One flick of the other stick turns you on the spot by 30 degrees. Returns by how much, or 0. */
  turn(x, eye) {
    if (Math.abs(x) < 0.4) this.ready = true; if (Math.abs(x) < 0.72 || !this.ready) return 0; this.ready = false; const w = -Math.sign(x) * STEP, c = Math.cos(w), s = Math.sin(w), [ex, ez] = eye; this.d = compose({ x: ex - c * ex - s * ez, y: 0, z: ez + s * ex - c * ez, yaw: w }, this.d); return w;
  }
}
