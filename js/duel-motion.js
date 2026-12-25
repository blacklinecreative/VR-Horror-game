// How an opponent's arms move. Nothing here ever stands still and then starts: every position has a speed, and the speed carries on
// from the guard into the wind-up, over the top into the cut, through the target and round into the next guard.
import { clear, inside, knuckles, round, slerp, solid, vec } from './duel-moves.js';

const { add, sub, dot, len, unit, cross, clamp } = vec, scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

// ---------- turning, as quaternions [x, y, z, w] ----------
const mul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const turned = (q, v) => { const t = scale(cross(q, v), 2); return add(add(v, t, q[3]), cross(q, t)); };
/** The turn from one pair of directions (along the weapon, and its edge) to another, as an axis times an angle. */
function between(d0, e0, d1, e1) {
  const M = (d, e) => { const x = unit(add(e, d, -dot(e, d))); return [x, d, cross(x, d)]; }, a = M(d0, e0), b = M(d1, e1), m = [0, 1, 2].map((i) => [0, 1, 2].map((j) => b[0][i] * a[0][j] + b[1][i] * a[1][j] + b[2][i] * a[2][j])), tr = m[0][0] + m[1][1] + m[2][2]; let q;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; q = [(m[2][1] - m[1][2]) / s, (m[0][2] - m[2][0]) / s, (m[1][0] - m[0][1]) / s, s / 4]; } else { const i = m[0][0] > m[1][1] && m[0][0] > m[2][2] ? 0 : m[1][1] > m[2][2] ? 1 : 2, j = (i + 1) % 3, k = (i + 2) % 3, s = Math.sqrt(Math.max(1e-9, 1 + m[i][i] - m[j][j] - m[k][k])) * 2; q = [0, 0, 0, (m[k][j] - m[j][k]) / s]; q[i] = s / 4; q[j] = (m[j][i] + m[i][j]) / s; q[k] = (m[k][i] + m[i][k]) / s; }
  if (q[3] < 0) q = q.map((x) => -x); const s = Math.hypot(q[0], q[1], q[2]); return s < 1e-7 ? [0, 0, 0] : scale(q, 2 * Math.atan2(s, q[3]) / s);
}

/** One number that goes after another without ever jumping: neither its place nor its speed. */
export class Soft {
  constructor(x = 0) { this.x = x; this.v = 0; }
  to(dt, goal, w) { const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n; for (let i = 0; i < n; i++) { this.v += ((goal - this.x) * w * w - 2 * w * this.v) * h; this.x += this.v * h; } return this.x; }
}

/** Arms, weapon and chest with momentum. hand: where the main hand is. dir and edge: how the weapon lies. twist and lean: of the chest. */
export class Motion {
  constructor(g, weapon = null) { this.weapon = weapon; this.sink = 0; this.hand = [...g.hand]; this.dir = unit(g.dir); this.edge = this.square(g.edge || [0, -0.3, 1]); this.twist = g.twist; this.lean = g.lean; this.v = [0, 0, 0]; this.w = [0, 0, 0]; this.tv = this.lv = 0; }
  square(e) { const x = add(e, this.dir, -dot(e, this.dir)); return len(x) > 0.05 ? unit(x) : unit(cross(this.dir, Math.abs(this.dir[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0])); }
  /** How fast the direction of the weapon changes. */
  get dv() { return cross(this.w, this.dir); }
  /** The shape of his own body as he stands now. */
  body(p = null) { return !p && this.flesh ? this.flesh : solid({ twist: (p || this).twist, lean: (p || this).lean, sink: this.sink }); }
  /** Goes after a pose. pace: how quickly, in radians a second. Without an edge the wrist stays straight. most: top speeds of hand and weapon. The weapon never passes through his own body: it goes round, and slides along it where it has to. */
  follow(dt, to, pace, most = [3.4, 13]) {
    this.give = null;    const n = Math.max(1, Math.ceil(dt * 150)), h = dt / n, W = this.weapon; let goal = { hand: to.hand, dir: unit(to.dir) }, body = null;
    if (W) { body = this.body(); goal = clear(W, goal.hand, goal.dir, this.body(to)); const way = round(W, this, goal, body); if (way) { goal = { hand: way.hand, dir: way.dir }; pace *= 1.15; } }
    { const k = 1 - Math.exp(-dt * (pace > 12 ? 34 : 14)), g = this.goal || { hand: add(this.hand, this.v, 0.03), dir: this.dir }; goal = this.goal = { hand: add(g.hand, sub(goal.hand, g.hand), k), dir: slerp(g.dir, goal.dir, k) }; } // what he wants can change at once, an arm cannot
    const d = goal.dir, K = pace * pace, C = 2 * pace * 0.95, limit = (a, top) => { const l = len(a); return l > top ? scale(a, top / l) : a; }; let e = to.edge || knuckles(goal.hand, d, to.twist);
    for (let i = 0; i < n; i++) {
      this.v = add(this.v, limit(add(scale(sub(goal.hand, this.hand), K), this.v, -C), 75), h); let l = len(this.v); if (l > most[0]) this.v = scale(this.v, 1 - (1 - most[0] / l) * Math.min(1, h * 30)); this.hand = add(this.hand, this.v, h);
      let r = between(this.dir, this.edge, d, e); if (len(add(e, d, -dot(e, d))) < 0.1) r = between(this.dir, this.edge, d, this.edge); const a = len(r); if (a > 1.4) r = scale(r, 1.4 / a); // a long way round is not a reason to hurry
      this.w = add(this.w, limit(add(scale(r, K), this.w, -C), 340), h); l = len(this.w); if (l > most[1]) this.w = scale(this.w, 1 - (1 - most[1] / l) * Math.min(1, h * 30)); this.spin(h); if (W) this.keepOut(body);
      this.tv += ((to.twist - this.twist) * K * 0.6 - this.tv * C * 0.77) * h; this.twist += this.tv * h; this.lv += ((to.lean - this.lean) * K * 0.6 - this.lv * C * 0.77) * h; this.lean += this.lv * h;
    }
  }
  /** Where the weapon touches his own body it is pushed off, and loses the speed that took it there. */
  keepOut(body) {
    if (inside(this.weapon, this.hand, this.dir, body) <= 0) return; const q = clear(this.weapon, this.hand, this.dir, body, 0.004), dh = sub(q.hand, this.hand), l = len(dh); if (l > 1e-6) { const u = scale(dh, 1 / l), v = dot(this.v, u); if (v < 0) this.v = add(this.v, u, -v); } const t = cross(this.dir, q.dir), a = len(t); if (a > 1e-6) { const u = scale(t, 1 / a), w = dot(this.w, u); if (w < 0) this.w = add(this.w, u, -w); } this.hand = q.hand; this.dir = q.dir; this.edge = this.square(this.edge);
  }
  spin(h) { const l = len(this.w); if (l < 1e-6) return; const a = l * h / 2, s = Math.sin(a) / l, q = [this.w[0] * s, this.w[1] * s, this.w[2] * s, Math.cos(a)]; this.dir = unit(turned(q, this.dir)); this.edge = this.square(turned(q, this.edge)); }
  /** Goes exactly where a strike says, and remembers how fast that was. ahead: where the strike will be in the next moments. If it would brush his own body there, he gives way in good time and not at the last moment. */
  ride(dt, p, ahead = []) {
    this.goal = null; if (this.weapon) { const S = this.give ||= { hand: [0, 0, 0], dir: [0, 0, 0], vh: [0, 0, 0], vd: [0, 0, 0] }, body = this.body(); let H = [0, 0, 0], D = [0, 0, 0]; for (const x of [p, ...ahead]) { const u = unit(x.dir), c = clear(this.weapon, x.hand, u, body, 0.03), h = sub(c.hand, x.hand), d = sub(c.dir, u); if (len(h) + len(d) > len(H) + len(D)) { H = h; D = d; } }
      const n = Math.max(1, Math.ceil(dt * 150)), h = dt / n, w = 32; for (let i = 0; i < n; i++) { S.vh = add(S.vh, add(scale(sub(H, S.hand), w * w), S.vh, -2 * w), h); S.hand = add(S.hand, S.vh, h); S.vd = add(S.vd, add(scale(sub(D, S.dir), w * w), S.vd, -2 * w), h); S.dir = add(S.dir, S.vd, h); } p = { ...p, hand: add(p.hand, S.hand), dir: add(unit(p.dir), S.dir) }; }
    const h = Math.max(dt, 1e-4), dir = unit(p.dir), was = this.dir, e0 = this.edge; this.v = scale(sub(p.hand, this.hand), 1 / h); this.tv = (p.twist - this.twist) / h; this.lv = (p.lean - this.lean) / h; this.hand = [...p.hand]; this.dir = dir; this.edge = this.square(p.edge); this.w = scale(between(was, e0, this.dir, this.edge), 1 / h); this.twist = p.twist; this.lean = p.lean; }
  /** Steel stops it: it springs back the way it came. */
  recoil(k = 0.3, push = null, most = 6) { this.w = scale(this.w, -k); this.v = scale(this.v, -k * 0.6); const l = len(this.w); if (l > most) this.w = scale(this.w, most / l); const s = len(this.v); if (s > 1.4) this.v = scale(this.v, 1.4 / s); this.tv *= -0.2; this.lv *= -0.2; if (push) this.v = add(this.v, push); }
}

/** A guard that is alive: the point draws small circles, now and then it reaches out to test the other one. t: seconds, id: makes everybody different. */
export function alive(G, t, id = 0, probe = 0) {
  const a = 0.115 + 0.05 * Math.sin(t * 0.37 + id), s = t * 2.1 + id * 1.7, side = unit(cross(G.dir, [0.02, 1, 0.05])), up = unit(cross(side, G.dir)), d = unit(add(add(add(unit(G.dir), side, a * Math.sin(s)), up, a * 0.8 * Math.cos(s * 0.93 + 0.4)), [0, -0.12, 0.25], probe));
  return { hand: add(add(G.hand, [0.026 * Math.sin(s * 0.5 + id), 0.020 * Math.sin(s * 0.93 + 1.2), 0.022 * Math.cos(s * 0.61)]), [0.05, 0, 0.13], probe), dir: d, edge: null, twist: G.twist + 0.06 * Math.sin(s * 0.47) + 0.14 * probe, lean: G.lean + 0.018 * Math.sin(s * 0.8) + 0.05 * probe };
}
export { slerp, clamp };
