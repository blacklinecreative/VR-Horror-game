import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../js/scan.js';
import * as H from '../js/house.js';
import { applyRigid, area, compose, dist, invert } from '../js/geom.js';
import { sampleHouse } from '../js/sample-house.js';

const flat = (label, pts, y) => ({ label, flat: true, pts: pts.map(([x, z]) => [x, y, z]) });
const wall = (label, a, b, lo, hi) => ({ label, flat: false, pts: [[a[0], lo, a[1]], [b[0], lo, b[1]], [b[0], hi, b[1]], [a[0], hi, a[1]]] });
const box = (label, x0, z0, x1, z1, lo, hi) => ({ label, pts: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].flatMap(([x, z]) => [[x, lo, z], [x, hi, z]]) });
/** What a headset would report for a mapped house, moved to wherever the headset thinks the middle is. */
function scanOf(house, T, { rect = false } = {}) {
  const at = ([x, y, z]) => applyRigid(T, [x, y, z]), surf = [], solid = [];
  for (const r of house.rooms) {
    const n = r.corners.length, xs = r.corners.map((p) => p[0]), zs = r.corners.map((p) => p[1]), floor = rect ? [[Math.min(...xs), Math.min(...zs)], [Math.max(...xs), Math.min(...zs)], [Math.max(...xs), Math.max(...zs)], [Math.min(...xs), Math.max(...zs)]] : r.corners;
    surf.push(flat('floor', [...floor, floor[0]], 0), flat('ceiling', floor, r.height));
    r.corners.forEach((p, i) => surf.push(wall('wall', p, r.corners[(i + 1) % n], 0, r.height)));
    for (const d of house.doorways) { const s = d.rooms.includes(r.id) && H.doorOnRoom(d, r); if (s) surf.push(wall('door', s.a, s.b, 0, 2.03)); }
  }
  for (const f of house.furniture) { const xs = f.points.map((p) => p[0]), zs = f.points.map((p) => p[1]); solid.push(box({ dresser: 'storage' }[f.type] || f.type, Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), 0, f.back?.height ?? f.height)); }
  const move = (s) => ({ ...s, pts: s.pts.map(at) }); return [surf.map(move), solid.map(move)];
}
const T = { x: 1.3, y: -0.04, z: -2.1, yaw: 2.2 }, same = (a, b, e = 0.03) => a.length === b.length && a.every((p) => b.some((q) => dist(p, q) < e));

test('a scan of three rooms becomes the same map that touching corners makes', () => {
  const real = sampleHouse(), rooms = S.roomsFrom(...scanOf(real, T)); assert.equal(rooms.length, 3);
  const h = H.emptyHouse(), done = S.merge(h, S.toHouse(rooms, T)); assert.equal(done.added.length, 3);
  real.rooms.forEach((r, i) => { assert.ok(same(r.corners, h.rooms[i].corners), r.name); assert.ok(Math.abs(r.height - h.rooms[i].height) < 0.02); });
  assert.equal(h.doorways.length, 2, 'a door seen from both rooms is one doorway'); assert.ok(h.doorways.every((d) => d.rooms[0] && d.rooms[1]));
  assert.deepEqual(h.furniture.map((f) => f.type).sort(), real.furniture.map((f) => f.type).sort());
  const couch = h.furniture.find((f) => f.type === 'couch'); assert.ok(couch.back && couch.back.height > couch.height + 0.2 && couch.height > 0.35);
  const p = couch.points, m = [(p[couch.back.edge][0] + p[(couch.back.edge + 1) % 4][0]) / 2]; assert.ok(m[0] < -2.3, 'the back is on the wall side');
  assert.ok(h.rooms.some((r) => r.name === 'Living room') && h.rooms.some((r) => r.name === 'Bedroom') && h.rooms.some((r) => r.name === 'Hallway'));
  const back = H.parseHouse(JSON.parse(JSON.stringify(h))); assert.deepEqual(back.furniture, h.furniture); assert.ok(back.rooms.every((r) => r.scan) && back.doorways.every((d) => d.scan));
});

test('an L-shaped room is right even when the headset gives its floor as a rectangle', () => {
  const h = H.emptyHouse(), L = H.setRoom(h, [[0, 0], [4, 0], [4, 4], [2, 4], [2, 2.5], [0, 2.5]]), [r] = S.roomsFrom(...scanOf(h, T, { rect: true }));
  assert.equal(r.corners.length, 6); assert.ok(Math.abs(area(r.corners) - area(L.corners)) < 0.05);
});

test('scanning again adds nothing twice and keeps what was marked by hand', () => {
  const real = sampleHouse(), seen = () => S.toHouse(S.roomsFrom(...scanOf(real, T)), T), h = H.emptyHouse(); S.merge(h, seen());
  const count = () => [h.rooms.length, h.doorways.length, h.furniture.length, h.hazards.length], before = count();
  assert.equal(S.merge(h, seen()).added.length, 0); assert.deepEqual(count(), before);
  h.rooms[0].name = 'Den'; H.addHazard(h, h.rooms[0], [[0, 0, 0], [1, 0, 1]], 'glass'); const bed = h.furniture.find((f) => f.type === 'bed'); delete bed.scan; bed.type = 'bench'; const ids = h.rooms.map((r) => r.id);
  const done = S.merge(h, seen(), true); assert.equal(done.redone.length, 3); assert.deepEqual(h.rooms.map((r) => r.id), ids); assert.equal(h.rooms[0].name, 'Den'); assert.equal(h.hazards.length, 1);
  assert.deepEqual(count(), [before[0], before[1], before[2], 1]); assert.equal(h.furniture.filter((f) => f.type === 'bed').length, 0, 'changed by hand stays changed');
  const mine = sampleHouse(), hand = JSON.stringify(mine); S.merge(mine, S.toHouse(S.roomsFrom(...scanOf(real, T)), T)); assert.equal(JSON.stringify(mine), hand, 'a map made by hand is not touched');
});

test('the scan tells where the player is, without touching corners, however the headset is turned', () => {
  const real = sampleHouse(); let turned = 0;
  for (let k = 0; k < 24; k++) {
    const M = { x: Math.sin(k) * 3, y: 0.02, z: Math.cos(k * 2) * 3, yaw: k * 0.53 - 3 }, rooms = S.roomsFrom(...scanOf(real, M));
    const off = (f) => Math.max(...real.rooms.flatMap((r) => r.corners.map((p) => { const a = applyRigid(f, [p[0], 0, p[1]]), b = applyRigid(M, [p[0], 0, p[1]]); return Math.hypot(a[0] - b[0], a[2] - b[2]); })));
    const all = S.locate(real, rooms); assert.ok(all && off(all.fit) < 0.05, `turn ${k}`); assert.ok(all.sure);
    for (let i = 0; i < 3; i++) { const one = S.locate(real, [rooms[i]]); assert.ok(one, `room ${i}`); assert.ok(off(one.fit) < 0.12 || one.flipped && off(one.flipped) < 0.12); if (off(one.fit) >= 0.12) turned++; }
  }
  assert.equal(turned, 0, 'doors settle which way round a plain rectangle lies');
  // An empty rectangle fits two ways: both are offered
  const h = H.emptyHouse(); H.setRoom(h, [[0, 0], [4, 0], [4, 3], [0, 3]]); const l = S.locate(h, S.roomsFrom(...scanOf(h, T))); assert.ok(!l.sure && l.flipped); assert.ok(Math.abs(Math.abs(compose(invert(l.fit), l.flipped).yaw) - Math.PI) < 0.02);
  const other = H.emptyHouse(); H.setRoom(other, [[0, 0], [6, 0], [6, 3], [0, 3]]); assert.equal(S.locate(other, S.roomsFrom(...scanOf(h, T))), null, 'a different room is never taken for this one');
});

test('hand-mapped corners a few centimetres off still line up with the scan', () => {
  const real = sampleHouse(), mine = structuredClone(real); mine.rooms.forEach((r, i) => r.corners.forEach((p, k) => { p[0] += Math.sin(i * 7 + k * 3) * 0.04; p[1] += Math.cos(i * 5 + k) * 0.04; }));
  const f = S.locate(mine, S.roomsFrom(...scanOf(real, T))); assert.ok(f); const a = applyRigid(f.fit, [0, 0, 0]), b = applyRigid(T, [0, 0, 0]); assert.ok(Math.hypot(a[0] - b[0], a[2] - b[2]) < 0.08);
});

test('things that are not in the way are left out, and nameless surfaces still work', () => {
  const floor = [[0, 0], [5, 0], [5, 4], [0, 4]], s = [flat('floor', floor, 0), flat('table', [[1, 1], [2, 1], [2, 1.8], [1, 1.8]], 0.74)];
  const [r] = S.roomsFrom(s, [box('table', 1, 1, 2, 1.8, 0, 0.75), box('wall art', 0, 1, 0.05, 2, 1.2, 1.8), box('lamp', 2, 2, 2.4, 2.4, 1.8, 2.3), box('screen', 4.9, 1, 5, 2.4, 1, 1.8), box('plant', 4, 3, 4.4, 3.4, 0, 1.1), box('global mesh', 0, 0, 5, 4, 0, 2.5)]);
  assert.deepEqual(r.things.map((t) => t.type), ['table', 'other'], 'one table, not two; the plant is solid');
  assert.equal(r.height, H.DEFAULT_CEILING);
  const [q] = S.roomsFrom([flat('', floor, 0.01), flat('', [[1, 1], [2, 1], [2, 2], [1, 2]], 0.7)]); assert.ok(q && Math.abs(area(q.corners) - 20) < 0.01); assert.equal(S.roomsFrom([], []).length, 0);
});
