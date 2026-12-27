// Moving with the thumbstick on the battlefield, on top of walking for real. The field slides and turns under your real room; the room itself,
// its walls and its furniture stay exactly where they are, so every warning about them goes on working.
import { applyRigid, compose, identity, invert } from './geom.js';

const dead = (x) => (Math.abs(x) < 0.18 ? 0 : (x - Math.sign(x) * 0.18) / 0.82), STEP = Math.PI / 6;

export class Roam {
  constructor() { this.clear(); }
  /** d: from the house into the field. */
  clear() { this.d = identity(); this.v = [0, 0]; this.now = [0, 0]; this.ready = true; this.pace = 0; }
  /** From the field into the headset's own frame. align: from the house into that frame. */
  frame(align) { return compose(align, invert(this.d)); }
  /** From the field back into the house, for things that belong to the real room. */
  home(p) { return applyRigid(invert(this.d), p); }
  /** move: the stick, [right, back]. eye, look: [x, z] in the field. ground: where one can go (duel-ground.js); along a wall you slide. block: [x, z, r], men: nobody is pushed out of them, but the stick does not take you in. run: the stick is pressed down. beat: -1 to 1, how far on a step is: nobody walks as evenly as a trolley. Returns how fast it goes. */
  step(dt, move, eye, look, { ground = null, block = [], run = false, beat = 0 } = {}) {
    const x = dead(move[0]), y = -dead(move[1]), l = Math.hypot(...look) || 1, f = [look[0] / l, look[1] / l], size = Math.max(1, Math.hypot(x, y)), fast = run && y > 0.3, go = y > 0 ? (fast ? 3.9 : 2.4) : 1.6, side = fast ? 2.4 : 1.8, k = Math.min(1, dt * (x || y ? 5.5 : 8));
    for (const i of [0, 1]) { const want = (f[i] * y * go + (i ? f[0] : -f[1]) * x * side) / size; this.v[i] += (want - this.v[i]) * k; } if (!x && !y && Math.hypot(...this.v) < 0.02) this.v = [0, 0];
    const surge = 1 + 0.09 * beat; let a = this.v[0] * surge, b = this.v[1] * surge; const stop = (dx, dz) => { const out = a * dx + b * dz; if (out < 0) { a -= out * dx; b -= out * dz; } };
    for (const [px, pz, r] of block) { const dx = eye[0] - px, dz = eye[1] - pz, d = Math.hypot(dx, dz) || 1e-6; if (d < r) stop(dx / d, dz / d); } if (ground) for (let i = 0; i < 2; i++) if (ground.room(eye[0] + a * dt * 3, eye[1] + b * dt * 3) < 0.32) stop(...ground.away(eye[0] + a * dt * 3, eye[1] + b * dt * 3));
    if (Math.hypot(a, b) < 0.4 * Math.hypot(...this.v)) this.v = [a, b]; this.d = { ...this.d, x: this.d.x + a * dt, z: this.d.z + b * dt }; this.now = [a, b]; return this.pace = Math.hypot(a, b);
  }
  /** One flick of the other stick turns you on the spot by 30 degrees. Returns by how much, or 0. */
  turn(x, eye) {
    if (Math.abs(x) < 0.4) this.ready = true; if (Math.abs(x) < 0.72 || !this.ready) return 0; this.ready = false; const w = -Math.sign(x) * STEP, c = Math.cos(w), s = Math.sin(w), [ex, ez] = eye; this.d = compose({ x: ex - c * ex - s * ez, y: 0, z: ez + s * ex - c * ez, yaw: w }, this.d); return w;
  }
}
