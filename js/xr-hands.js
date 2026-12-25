// Real hands, as the headset sees them: 25 points each. This file turns them into the same things a controller gives: where the hand
// is, how it is turned, and what it is doing (pinching, making a fist, holding up a flat palm). Only sums, so it can be tested.

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(a[0], a[1], a[2]), unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], clamp = (x, a, b) => Math.max(a, Math.min(b, x));
/** The order in which the headset lists them. */
export const JOINTS = ['wrist', ...['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip'], ...['index', 'middle', 'ring', 'pinky'].flatMap((f) => ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].map((k) => `${f}-finger-${k}`))];
/** The wrist of the glove, measured from the middle of its fist, and how long its palm is from there to the middle knuckle. */
export const WRIST = [0.0363, 0.0866, -0.0029], PALM = 0.102;

/** A turn from three directions at right angles: [x, y, z, w]. */
export function turnOf(X, Y, Z) {
  const t = X[0] + Y[1] + Z[2]; if (t > 0) { const s = Math.sqrt(t + 1) * 2; return [(Y[2] - Z[1]) / s, (Z[0] - X[2]) / s, (X[1] - Y[0]) / s, s / 4]; }
  if (X[0] > Y[1] && X[0] > Z[2]) { const s = Math.sqrt(1 + X[0] - Y[1] - Z[2]) * 2; return [s / 4, (Y[0] + X[1]) / s, (Z[0] + X[2]) / s, (Y[2] - Z[1]) / s]; }
  if (Y[1] > Z[2]) { const s = Math.sqrt(1 + Y[1] - X[0] - Z[2]) * 2; return [(Y[0] + X[1]) / s, s / 4, (Z[1] + Y[2]) / s, (Z[0] - X[2]) / s]; }
  const s = Math.sqrt(1 + Z[2] - X[0] - Y[1]) * 2; return [(Z[0] + X[2]) / s, (Z[1] + Y[2]) / s, s / 4, (X[1] - Y[0]) / s];
}

/**
 * j: 25 points [x, y, z] in the order of JOINTS. The fingers of the glove point along -Y, its thumb side is -Z.
 * Returns { p: middle of the fist, q, X, Y, Z, size, palm: which way the palm faces, along: which way the fingers point, pinch: metres
 * between thumb and first finger, straight: how straight each finger is (1) or curled up (about 0.4), bones: { index: [d, d, d], ... } }.
 */
export function readHand(j, side) {
  const w = j[0], k = [6, 11, 16, 21].map((i) => j[i]), f = unit(sub(k[1], w)); let u = sub(k[0], k[3]); u = unit(sub(u, f.map((x) => x * dot(u, f)))); const Y = f.map((x) => -x), Z = u.map((x) => -x), X = cross(Y, Z), m = side === 'left' || side === 'l' ? -1 : 1, size = clamp(len(sub(k[1], w)) / PALM, 0.75, 1.2);
  const p = [0, 1, 2].map((i) => w[i] - (X[i] * WRIST[0] * m + Y[i] * WRIST[1] + Z[i] * WRIST[2]) * size), chain = (a) => [0, 1, 2].map((i) => unit(sub(j[a + i + 1], j[a + i]))), straight = [6, 11, 16, 21].map((a) => { const L = len(sub(j[a + 1], j[a])) + len(sub(j[a + 2], j[a + 1])) + len(sub(j[a + 3], j[a + 2])); return len(sub(j[a + 3], j[a])) / (L || 1); });
  return { p, q: turnOf(X, Y, Z), X, Y, Z, size, along: f, palm: X.map((x) => -x * m), pinch: len(sub(j[4], j[9])) / size, straight, bones: { thumb: chain(1), index: chain(6), middle: chain(11), ring: chain(16), pinky: chain(21) } };
}

/** What a hand is doing. Every gesture starts late and ends late, so nothing flickers when a hand trembles. */
export class Grasp {
  constructor() { this.pinch = this.fist = this.stop = false; this.since = 0; this.wait = 0; }
  /** r: from readHand. ahead: which way the head looks. */
  step(r, ahead, dt) {
    const [, b, c, d] = r.straight, curl = (r.straight[0] + b + c + d) / 4, others = (b + c + d) / 3;
    this.fist = this.fist ? curl < 0.76 : curl < 0.62 && r.straight[0] < 0.7;
    this.pinch = !this.fist && (this.pinch ? r.pinch < 0.042 : r.pinch < 0.021 && others > 0.5);
    const flat = Math.min(...r.straight), up = r.along[1], away = dot(r.palm, ahead), want = !this.fist && !this.pinch && (this.stop ? flat > 0.8 && up > 0.3 && away > 0.2 : flat > 0.88 && up > 0.6 && away > 0.5 && r.pinch > 0.05);
    this.wait = want === this.stop ? 0 : this.wait + dt; if (this.wait > (want ? 0.05 : 0.12)) { this.stop = want; this.wait = 0; } return this;
  }
}

/** Signs made with both hands, for what a controller has buttons for. hands: [{ r: readHand, j: points }, ...]. Returns 'room', 'menu' or null, once per sign. */
export class Signs {
  constructor() { this.t = { room: 0, menu: 0 }; this.done = { room: false, menu: false }; }
  step(hands, head, dt) {
    let out = null; const see = { room: hands.length === 2 && hands.every(({ j }) => len(sub(j[11], head)) < 0.21) && len(sub(hands[0].j[11], hands[1].j[11])) < 0.2, menu: hands.length === 2 && [[0, 1], [1, 0]].some(([a, b]) => len(sub(hands[a].j[9], hands[b].j[0])) < 0.035 && hands[a].r.straight[0] > 0.8 && hands[a].r.straight[2] < 0.75) };
    for (const k of ['room', 'menu']) { this.t[k] = see[k] ? this.t[k] + dt : 0; if (!see[k]) this.done[k] = false; else if (!this.done[k] && this.t[k] > (k === 'room' ? 0.25 : 0.4)) { this.done[k] = true; out = out || k; } } return out;
  }
}
