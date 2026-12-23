import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../js/geom.js';
import fs from 'node:fs';
import * as H from '../js/house.js';
import * as S from '../js/safety.js';
import * as V from '../js/sight.js';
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
test('an L-shaped couch touched in order keeps its inner corner', () => {
  const L = [[0, 0], [2.1, 0], [2.1, 2.2], [1.2, 2.2], [1.2, 1], [0, 1]];
  assert.deepEqual(G.footprint(L), L); near(G.area(G.footprint([...L].reverse())), 3.18);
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
test('one touch adds a chair back, on the right side and with the right thickness', () => {
  const h = sampleHouse(), room = h.rooms[0];
  const { item } = H.addFurniture(h, room, [[0, 0.45, 0], [0.5, 0.45, 0.1], [0.4, 0.45, 0.6], [-0.1, 0.45, 0.5]], 'chair');
  assert.deepEqual(item.points.length, 4);
  assert.match(H.setBack(item, [0.2, 0.46, 0.1]).error, /TOP/);
  assert.match(H.setBack(item, [3, 1, 3]).error, /away/);
  const a = [0, 0], n = [-0.1 / Math.hypot(0.5, 0.1), 0.5 / Math.hypot(0.5, 0.1)]; // into the seat from side a-b
  H.setBack(item, [a[0] + 0.25 + n[0] * 0.08, 0.9, a[1] + 0.05 + n[1] * 0.08]);
  const back = H.furnitureParts(item)[1];
  near(back.height, 0.9); near(G.area(back.points), Math.hypot(0.5, 0.1) * 0.08);
  assert.ok(back.points.every((p) => G.pointInPoly(p, item.points) || G.distToOutline(p, item.points) < 0.02));
  assert.deepEqual(H.parseHouse(JSON.parse(JSON.stringify(h))), h);
});
test('every script is versioned together, so an update never mixes old and new files', () => {
  const root = new URL('../', import.meta.url), html = fs.readFileSync(new URL('index.html', root), 'utf8');
  const map = JSON.parse(html.match(/<script type="importmap">([^]*?)<\/script>/)[1]).imports;
  const v = html.match(/js\/main\.js\?v=(\d+)/)[1];
  for (const f of fs.readdirSync(new URL('js/', root)).filter((k) => k !== 'main.js')) assert.equal(map[`./js/${f}`], `./js/${f}?v=${v}`);
});
test('clearance: middle of the room, near a wall, on the couch, in a doorway, outside', () => {
  const h = sampleHouse(), s = S.safetyShape(h), at = (x, z) => S.clearance(s, [x, z]);
  near(at(0, -0.5).d, 1.5);
  near(at(1, -1.7).d, 0.3);
  assert.equal(at(-2, 0).d, 0); assert.equal(at(-2, 0).outside, false);
  near(at(2.56, 0).d, 0.45, 0.01);            // between the rooms, halfway through the door
  assert.equal(at(-4, 0).outside, true);
  assert.equal(at(3.3, -1.5).hazard, 0);      // the stairs
});
test('walls only bring the real room back when almost touched; hazards much sooner', () => {
  assert.deepEqual([1, 0.38, 0.24, 0.185, 0.13, 0].map((d) => +S.revealFor({ d }).toFixed(3)), [0, 0, 0, 0.5, 1, 1]);
  assert.deepEqual([0.5, 0.375, 0.25].map((hazard) => S.revealFor({ d: 2, hazard })), [0, 0.5, 1]);
});
test('walking through the middle of a 60 cm doorway never starts the fade', () => {
  const h = H.emptyHouse(), a = H.setRoom(h, [[0, 0], [3, 0], [3, 3], [0, 3]]).room ?? h.rooms[0]; H.setRoom(h, [[3.12, 0], [6, 0], [6, 3], [3.12, 3]]);
  H.addDoorway(h, a, [3, 1.2], [3, 1.8]); const s = S.safetyShape(h);
  for (let x = 2; x < 4.2; x += 0.02) assert.equal(S.revealFor(S.clearance(s, [x, 1.5])), 0, `x ${x}`);
});
test('an unlinked doorway is a shut door, not a way out', () => {
  const h = sampleHouse(); H.addDoorway(h, h.rooms[0], [-0.5, -2], [0.4, -2]);
  near(S.clearance(S.safetyShape(h), [0, -1.8]).d, 0.2);
});
test('themes come from the name or shape, and a chosen one is kept', () => {
  const h = sampleHouse();
  assert.deepEqual(h.rooms.map(H.themeOf), ['ward', 'corridor', 'ward']);
  h.rooms[0].theme = 'operating';
  assert.equal(H.themeOf(H.parseHouse(JSON.parse(JSON.stringify(h))).rooms[0]), 'operating');
});
test('bounding box of a turned table', () => {
  const b = G.boundingBox([[0, 0], [2, 1], [1.5, 2], [-0.5, 1]].map((p) => p));
  near(b.length, Math.hypot(2, 1)); near(b.depth, Math.hypot(0.5, 1)); near(b.center[0], 0.75); near(b.center[1], 1);
});

test('rooms of the same kind get their own number, and a foyer looks like a corridor', () => {
  for (const n of ['Foyer', 'Living room', 'Den', 'Sitting room', 'Dining room', 'Kitchen', 'Bedroom', 'Bathroom', 'Hallway']) assert.ok(H.ROOM_NAMES.includes(n), n);
  const h = { rooms: [{ name: 'Bedroom' }, { name: 'Bedroom 2' }, { name: 'Den' }] };
  assert.equal(H.freeName(h, 'Bedroom'), 'Bedroom 3');
  assert.equal(H.freeName(h, 'Bedroom', h.rooms[0]), 'Bedroom');
  assert.equal(H.freeName(h, 'Foyer'), 'Foyer');
  assert.equal(H.themeOf({ name: 'Foyer', corners: [[0, 0], [3, 0], [3, 3], [0, 3]] }), 'corridor');
});

test('every furniture type survives a backup, and unknown ones become other', () => {
  const h = sampleHouse(), f = h.furniture[0];
  for (const t of ['bench', 'fridge', 'garbage can', 'dresser', 'piano', ...H.FURNITURE]) { f.type = t; assert.equal(H.parseHouse(JSON.parse(JSON.stringify(h))).furniture[0].type, t); }
  f.type = 'spaceship'; assert.equal(H.parseHouse(JSON.parse(JSON.stringify(h))).furniture[0].type, 'other');
});

test('a dining table gets four chairs a side and one at each end, a few inches out and up', () => {
  const h = H.emptyHouse(), room = H.setRoom(h, [[0, 0], [6, 0], [6, 5], [0, 5]]).room ?? h.rooms[0];
  const { item } = H.addFurniture(h, room, [[2, 0.75, 2], [4, 0.75, 2], [4, 0.75, 3], [2, 0.75, 3]], 'table');
  assert.equal(H.tableChairs(h, item).length, 0);
  room.name = 'Dining room'; const c = H.tableChairs(h, item);
  assert.equal(c.length, 10); assert.ok(c.every((k) => Math.abs(k.height - 0.9) < 1e-9));
  const xs = c.flatMap((k) => k.points.map((p) => p[0])), zs = c.flatMap((k) => k.points.map((p) => p[1]));
  assert.ok(Math.abs(Math.min(...xs) - 1.9) < 1e-6 && Math.abs(Math.max(...xs) - 4.1) < 1e-6 && Math.abs(Math.min(...zs) - 1.9) < 1e-6 && Math.abs(Math.max(...zs) - 3.1) < 1e-6);
  assert.equal(c.filter((k) => k.points.every((p) => p[1] <= 2 + 1e-6)).length, 4);
  H.addFurniture(h, room, [[2, 0.45, 1.6], [2.5, 0.45, 1.6], [2.5, 0.45, 2.1], [2, 0.45, 2.1]], 'chair'); // one mapped by hand
  assert.equal(H.tableChairs(h, item).length, 9);
  item.chairs = false; assert.equal(H.tableChairs(h, item).length, 0);
  assert.equal(H.parseHouse(JSON.parse(JSON.stringify(h))).furniture[0].chairs, false);
});

test('furniture only triggers the real-room fade when asked to; walls and hazards always do', () => {
  const h = sampleHouse(), f = h.furniture.find((k) => k.type === 'table'), p = f.points.reduce((s, q) => [s[0] + q[0] / f.points.length, s[1] + q[1] / f.points.length], [0, 0]);
  assert.equal(S.clearance(S.safetyShape(h), p).d, 0);
  const calm = S.safetyShape(h, { furniture: false }); assert.ok(S.clearance(calm, p).d > 0.3);
  assert.equal(calm.furniture.length, 0); assert.equal(calm.hazards.length, h.hazards.length); assert.ok(calm.walls.length > 4);
});

test('a room called hidden can never be seen: checked with 60,000 straight lines of sight', () => {
  const h = sampleHouse(); H.setRoom(h, [[8.3, -2], [11, -2], [11, 5], [8.3, 5]]); H.addDoorway(h, h.rooms[2], [8.2, 3.2], [8.2, 4]);
  const ports = V.portalsOf(h), shape = S.safetyShape(h, { furniture: false });
  const cross = (p, q, a, b) => { const o = (u, v, w) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]); return o(p, q, a) * o(p, q, b) < 0 && o(a, b, p) * o(a, b, q) < 0; };
  let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const inside = (room) => { const xs = room.corners.map((p) => p[0]), zs = room.corners.map((p) => p[1]); for (;;) { const p = [Math.min(...xs) + r() * (Math.max(...xs) - Math.min(...xs)), Math.min(...zs) + r() * (Math.max(...zs) - Math.min(...zs))]; if (G.pointInPoly(p, room.corners)) return p; } };
  let open = 0, hidden = 0;
  for (let i = 0; i < 600; i++) {
    const from = h.rooms[i % h.rooms.length], p = inside(from), seen = V.sightLines(ports, p, from.id);
    hidden += h.rooms.length - seen.size;
    for (let k = 0; k < 100; k++) {
      const to = h.rooms[k % h.rooms.length], q = inside(to); if (to === from || shape.walls.some(([a, b]) => cross(p, q, a, b))) continue;
      if (![0.1, 0.3, 0.5, 0.7, 0.9].every((t) => { const m = G.lerp2(p, q, t); return [...shape.rooms, ...shape.passages].some((s) => G.pointInPoly(m, s)); })) continue;
      open++; assert.ok(seen.has(to.id), `${from.name} ${p} sees ${to.name} ${q}`);
      assert.ok(V.facing(seen.get(to.id), [q[0] - p[0], q[1] - p[1]], 0.01), 'and in the right direction');
    }
  }
  assert.ok(open > 300, `${open} open lines`); assert.ok(hidden > 200, `${hidden} hidden rooms`);
});
