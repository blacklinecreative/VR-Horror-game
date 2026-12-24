import test from 'node:test';
import assert from 'node:assert/strict';
import { boundingBox, rng } from '../js/geom.js';
import { overhead } from '../js/overhead.js';

const REACH = 2.3; // a tall adult holding a controller up, standing flat on the floor
class Recorder {
  constructor() { this.low = Infinity; this.high = -Infinity; this.n = 0; this.bad = 0; }
  see(y) { this.n++; if (!Number.isFinite(y)) this.bad++; this.low = Math.min(this.low, y); this.high = Math.max(this.high, y); }
  quad(k, pts) { pts.forEach((p) => this.see(p[1])); }
  box(k, c, s) { this.see(c[1] - s[1] / 2); this.see(c[1] + s[1] / 2); }
  soft(k, c, s) { this.box(k, c, s); }
  tube(k, a, b) { this.see(a[1]); this.see(b[1]); }
}

test('nothing above the asylum lamps hangs within reach', () => {
  const rooms = [[[0, 0], [4, 0], [4, 5], [0, 5]], [[0, 0], [1.1, 0], [1.1, 3], [0, 3]], [[0, 0], [6, 0], [6, 3], [3, 3], [3, 6], [0, 6]]];
  for (const C of rooms) for (const kind of ['eyes', 'catwalk', 'dolls']) for (let seed = 0; seed < 40; seed++) {
    const b = new Recorder(), box = boundingBox(C); overhead(b, kind, { box, C, at: [C[2][0] / 2, 1], H: 2.44, T: 4 + seed % 4, r: rng(`${kind}${seed}`), room: {}, dusk: () => 0.5 });
    assert.equal(b.bad, 0); if (b.n) { assert.ok(b.low >= REACH, `${kind} hangs at ${b.low}`); assert.ok(b.high <= 4 + seed % 4 + 0.05, `${kind} pokes through the ceiling`); }
  }
});

test('what is on the upper walls starts above the real ceiling and ends below the new one', () => {
  for (const kind of ['windows', 'watchers', 'cables', 'hatches', 'pipework', 'slit', 'files']) for (const L of [0.3, 1.3, 4.7]) for (let seed = 0; seed < 25; seed++) {
    const T = 3.4 + seed % 5, b = new Recorder(); overhead(b, kind, { w: { a: [0, 0], b: [L, 0] }, L, u: [1, 0], n: [0, 1], H: 2.44, T, r: rng(`${kind}${seed}${L}`), dusk: () => 0.5 });
    assert.equal(b.bad, 0); if (b.n) { assert.ok(b.low >= 2.44 - 0.25, `${kind} starts at ${b.low}`); assert.ok(b.high <= T + 0.05, `${kind} ends at ${b.high} under ${T}`); }
  }
});
