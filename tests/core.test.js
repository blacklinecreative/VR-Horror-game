import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../js/geom.js';
import * as H from '../js/house.js';
import { sampleHouse } from '../js/sample-house.js';

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
const T = { x: 1.3, y: 0.02, z: -2.4, yaw: 2.1 };
const move = (t, p) => { const q = G.applyRigid(t, [p[0], 0, p[1]]); return [q[0], q[2]]; };

test('compose and invert undo each other', () => {
  const i = G.compose(T, G.invert(T));
  for (const k of ['x', 'y', 'z', 'yaw']) near(i[k], 0);
});
test('two corners recover the exact alignment, even turned past 90 degrees', () => {
  const f = G.fitRigid([[0, 0], [4, 0.3]].map((h) => ({ h, r: move(T, h) })), 0.02);
  for (const k of ['x', 'y', 'z', 'yaw']) near(f[k], T[k]);
});
test('a recenter keeps points in the same real place', () => {
  const align = { x: 0.4, y: 0, z: 1, yaw: 0.7 }, p = [2, 0.5, -1];
  const after = G.compose(G.invert(T), align);          // T = new origin seen from the old one
  const real = G.applyRigid(T, G.applyRigid(after, p));
  G.applyRigid(align, p).forEach((v, i) => near(v, real[i]));
});
test('footprints from 2, 3 and 4 touches', () => {
  near(G.area(G.footprint([[0, 0], [2, 1]], 0)), 2);
  near(G.area(G.footprint([[0, 0], [2, 1]], Math.PI)), 2);
  near(G.area(G.footprint([[0, 0], [2, 1], [2, 0]])), 2); // out of order
  near(G.area(G.footprint([[0, 0], [2, 1], [2, 0], [0, 1]])), 2);
});
test('sample house links all three rooms', () => {
  const h = sampleHouse(), g = H.roomGraph(h);
  assert.deepEqual(h.rooms.map((r) => g[r.id].length), [1, 2, 1]);
  assert.ok(h.doorways.every((d) => d.rooms[0] && d.rooms[1]));
  assert.deepEqual(H.parseHouse(JSON.parse(JSON.stringify(h))), h);
});
test('walls have a gap exactly where the doorway is', () => {
  const h = sampleHouse();
  const w = H.wallPieces(h, h.rooms[0]).find((k) => k.openings.length);
  near(G.dist(w.openings[0].a, w.openings[0].b), 0.9);
  near(w.solid.reduce((s, [a, b]) => s + G.dist(a, b), 0), 4 - 0.9);
});
test('marking the same doorway from the far side does not duplicate it', () => {
  const h = sampleHouse();
  assert.equal(H.addDoorway(h, h.rooms[1], [2.62, 0.45], [2.62, -0.45]).merged, true);
  assert.equal(h.doorways.length, 2);
});
test('redo keeps doorways, delete unlinks them', () => {
  const h = sampleHouse(), [a, b] = h.rooms;
  H.setRoom(h, [[-2.6, -2], [2.5, -2], [2.5, 2.1], [-2.6, 2]], a.id);
  assert.ok(h.doorways[0].rooms.includes(a.id));
  H.deleteRoom(h, a.id);
  assert.deepEqual(h.doorways[0].rooms, [b.id, null]);
  assert.equal(h.furniture.length, 2);
});
test('bad outlines and bad files are refused', () => {
  assert.match(H.checkCorners([[0, 0], [3, 3], [3, 0], [0, 3]]), /cross/);
  assert.throws(() => H.parseHouse({ hello: 1 }));
  assert.throws(() => H.parseHouse({ version: 1, rooms: [{ id: 'r1', corners: [[0, 0], [1, null], [1, 1]] }] }));
});
