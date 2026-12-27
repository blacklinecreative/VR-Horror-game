import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../js/geom.js';
import fs from 'node:fs';
import * as H from '../js/house.js';
import * as S from '../js/safety.js';
import * as V from '../js/sight.js';
import * as P from '../js/paths.js';
import * as Y from '../js/synth.js';
import { Director } from '../js/director.js';
import { FILES, Goal, SEAL } from '../js/goal.js';
import { FAR, placesOf } from '../js/places.js';
import { Battery } from '../js/battery.js';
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

// ---------- stage 3 ----------
const stage = () => { let s = 11; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
const still = (p, room, look = [0, 0, -1], torch = null) => ({ p, y: 1.6, look, room, torch });

test('paths reach every room, only through doorways', () => {
  const h = sampleHouse(), nav = P.buildNav(h), walls = S.safetyShape(h).walls, from = P.nearest(nav, [0, 0], h.rooms[0].id), m = P.field(nav, from);
  for (const r of h.rooms) assert.ok(nav.byRoom.get(r.id).filter((k) => Number.isFinite(m.d[k])).length > 10, r.name);
  nav.links.forEach((l, a) => l.forEach(([b]) => assert.ok(P.clearLine(walls, nav.nodes[a].p, nav.nodes[b].p), 'no step crosses a wall')));
  for (const n of nav.nodes) assert.ok(!h.furniture.some((f) => G.pointInPoly(n.p, f.points)));
});
test('the monster never moves while seen or lit, never goes through a wall, never faster than a walk', () => {
  const h = sampleHouse(), r = stage(), d = new Director(h, r), walls = S.safetyShape(h, { furniture: false }).walls; let yaw = 0, spin = 0, moved = 0, frozen = 0, hits = 0, caught = 0, rooms = new Set();
  const p = [0, 0]; let room = h.rooms[0].id;
  for (let i = 0; i < 72 * 60 * 12; i++) {
    if (i % 200 === 0) spin = (r() - 0.5) * 2.4; yaw += spin / 72; const e = still(p, room, [-Math.sin(yaw), 0, -Math.cos(yaw)], i % 3000 < 1500 ? { p, y: 1.3, dir: [-Math.sin(yaw), 0, -Math.cos(yaw)] } : null);
    d.health = 100; const m = d.monster, was = m && [...m.p], seen = m && d.map && (d.sees(e, m.p) || d.lights(e, m.p)), ev = d.update(1 / 72, e);
    if (m && d.monster === m) { const go = G.dist(was, m.p); if (seen) { assert.equal(go, 0, 'moved while watched'); frozen++; } if (go) { moved += go; assert.ok(go <= 0.851 / 72, `pace ${go * 72}`); assert.ok(P.clearLine(walls, was, m.p)); } const k = H.roomAt(h, m.p); if (k) rooms.add(k.id); }
    for (const x of ev) { if (x.type === 'hit') hits++; if (x.type === 'scare') caught++; }
  }
  assert.ok(moved > 20 && frozen > 500 && hits + caught > 3, JSON.stringify({ moved, frozen, hits, caught })); assert.ok(rooms.size >= 2);
});
test('nothing sudden happens near a wall, furniture or a hazard, or in a doorway', () => {
  const h = sampleHouse(), full = S.safetyShape(h); let sudden = 0, drained = 0;
  for (const [p, room] of [[[0, 0], 0], [[2.2, 0], 0], [[2.56, 0], 0], [[-1.2, 1.4], 0], [[3.3, 1], 1], [[3.3, 3.6], 1], [[4.9, 2.4], 2], [[7.4, 3.6], 2], [[0.6, -0.9], 0]]) {
    const r = stage(), d = new Director(h, r); let yaw = 0;
    for (let i = 0; i < 30 * 60 * 8; i++) {
      if (i % 90 === 0) yaw += (r() - 0.5) * 4; const ev = d.update(1 / 30, still(p, h.rooms[room].id, [-Math.sin(yaw), 0, -Math.cos(yaw)])); if (d.dead) d.dead = !(d.health = 100);
      for (const x of ev) { if (x.type === 'drain') drained++; if (x.type === 'scare' || x.type === 'hit') { sudden++; const c = S.clearance(full, p); assert.ok(c.d >= 1 && c.hazard >= 1, `${x.type} at ${p}: ${c.d}`); for (const o of d.openings) assert.ok(P.toSegment(p, o) >= 1, 'in a doorway'); } }
    }
  }
  assert.ok(sudden > 5, `${sudden}`); assert.ok(drained > 0);
});
test('holding the light on it for four seconds drives it away; standing blind gets you caught', () => {
  const h = sampleHouse(), d = new Director(h, stage()), go = (n, e) => { const out = []; for (let i = 0; i < n * 30; i++) out.push(...d.update(1 / 30, e).map((x) => x.type)); return out; };
  const e = still([0, 0], h.rooms[0].id); go(1, e); d.mode = 'stalk'; d.monster = { p: [0, -1.7], node: P.nearest(d.nav, [0, -1.7], h.rooms[0].id), to: -1, pose: 'stand', dir: [0, 1] }; d.monster.p = [0.9, -1.75];
  const look = [0.46, 0, -0.89]; assert.ok(go(4.2, still([0, 0.2], h.rooms[0].id, look, { p: [0, 0.2], y: 1.3, dir: look })).includes('flee'));
  const all = go(600, still([0, 0], h.rooms[0].id, [0, 0, -1])); assert.ok(all.includes('hit')); assert.ok(d.dead && d.health === 0);
});
test('battery: runs out, stays out until it has rested, then works again', () => {
  const b = new Battery(); let t = 0, died = 0; while (!died && t < 1000) { died = b.use(0.1, true) === 'died' ? 1 : 0; t += 0.1; }
  near(t, 150, 1); b.use(5, true); assert.ok(b.flat); for (let i = 0; i < 100; i++) b.use(0.2, false); assert.ok(!b.flat && b.charge > 0.2 && b.charge < 0.5);
});
test('every sound is clean: right length, no clipping, no silence', () => {
  for (const n of Y.NAMES) { const a = Y.synth(n); let m = 0; for (const v of a) { assert.ok(Number.isFinite(v), n); m = Math.max(m, Math.abs(v)); } assert.ok(m > 0.3 && m <= 0.9, `${n} ${m}`); assert.ok(a.length > 1000); }
});
test('home screen: every world has its pictures, and only finished worlds can be played', async () => {
  const { MODES, modeOf } = await import('../js/modes.js');
  assert.deepEqual(MODES.filter((m) => m.ready).map((m) => m.id), ['asylum', 'palace', 'heist', 'duel']);
  assert.equal(modeOf('no such world').id, 'asylum'); assert.equal(modeOf(null).id, 'asylum');
  for (const m of MODES) for (const f of [`${m.id}.webp`, `${m.id}_s.webp`]) assert.ok(fs.existsSync(new URL(`../assets/modes/${f}`, import.meta.url)), f);
});

// ---------- stage 4 ----------
const aimAt = (p, y, q, qy) => { const v = [q[0] - p[0], qy - y, q[1] - p[1]], l = Math.hypot(...v); return { p, y, dir: v.map((k) => k / l) }; };
const newRound = (random = stage(), h = sampleHouse()) => { const places = placesOf(h), d = new Director(h, random, places.nav); return { h, places, d, g: new Goal(h, places, d, random) }; };
/** One step of a whole game for someone standing at p, aiming at t. */
const tick = ({ d, g }, dt, p, room, t = null, look = [0, 0, -1]) => { const e = { p, y: 1.6, look, room, torch: null, aim: t && aimAt(p, 1.1, t.p, t.y) }; return [...d.update(dt, e), ...g.update(dt, e)]; };

test('vents, files and keys: every one has a safe place to stand, in plain view, about a metre away', () => {
  const { h, places, d } = newRound(), full = S.safetyShape(h);
  assert.ok(new Set(places.vents.map((v) => v.room)).size === h.rooms.length, 'a vent in every room'); assert.ok(new Set(places.keys.map((v) => v.room)).size === h.rooms.length); assert.ok(places.pages.length >= 4);
  for (const s of [...places.vents, ...places.pages, ...places.keys]) {
    const p = places.nav.nodes[s.stand].p, c = S.clearance(full, p); assert.ok(c.d >= 0.3 && c.hazard >= 0.55 && !c.outside); assert.equal(S.revealFor(c), 0);
    assert.ok(G.dist(p, s.p) <= FAR); assert.ok(d.clear(p, s.n ? G.add(s.p, s.n, 0.05) : s.p)); assert.equal(H.roomAt(h, p).id, s.room);
  }
  for (const k of places.keys) { assert.ok(!h.furniture.some((f) => G.pointInPoly(k.p, f.points)) && !h.hazards.some((f) => G.pointInPoly(k.p, f.points))); assert.ok(!d.openings.some((o) => P.toSegment(k.p, o) < 0.35)); }
  const wall = [...places.vents, ...places.pages]; wall.forEach((a, i) => wall.slice(i + 1).forEach((b) => assert.ok(G.dist(a.p, b.p) > 0.7 || a.room !== b.room)));
  assert.deepEqual(placesOf(h).vents, places.vents, 'the same every time, because the walls are built around them');
});
test('a vent is sealed by aiming at it for three seconds from close by, not from afar', () => {
  const k = newRound(), room = k.h.rooms[0].id; tick(k, 0.1, [0, 0], room);
  const v = k.g.active = k.g.vents.find((o) => o.room === room), p = k.places.nav.nodes[v.stand].p; Object.assign(v, { state: 'loud', left: 40, total: 40 });
  const far = G.add(v.p, v.n, 2.2); for (let i = 0; i < 50; i++) tick(k, 0.1, far, room, v); assert.equal(v.done, 0, 'too far');
  for (let i = 0; i < 20; i++) tick(k, 0.1, p, room, v); assert.ok(v.done > 1.9 && v.state === 'loud'); for (let i = 0; i < 10; i++) tick(k, 0.1, p, room); assert.ok(v.done < 1.6, 'slips back when you look away');
  const seen = []; let t = 0; while (v.state === 'loud' && t < 9) { seen.push(...tick(k, 1 / 72, p, room, v)); t += 1 / 72; } near(t, SEAL - 1.4, 0.1);
  assert.ok(seen.some((x) => x.type === 'sealed') && seen.some((x) => x.type === 'nail' && x.n === 3)); assert.equal(k.g.active, null); assert.equal(k.g.sealed, 1); assert.equal(k.d.leaks, 0);
});
test('an ignored vent lets something in, but never suddenly next to a player who is not standing clear', () => {
  for (const [p, r, wait] of [[[-0.6, 1.5], 0, true], [[0, 0], 0, false], [[3.3, 3], 1, false]]) {
    const k = newRound(), room = k.h.rooms[r].id; tick(k, 0.1, p, room); const v = k.g.active = k.g.vents.find((o) => o.room === k.h.rooms[0].id); Object.assign(v, { state: 'loud', left: 5, total: 40 }); k.d.wait = 999; const seen = [];
    for (let i = 0; i < 100; i++) seen.push(...tick(k, 0.1, p, room)); const burst = seen.some((x) => x.type === 'burst');
    assert.equal(burst, !wait, `${p}`); if (burst) { assert.equal(k.d.leaks, 1); assert.ok(k.d.mode === 'stalk' || k.d.wait <= 4 || k.d.mode === 'scare' || seen.some((x) => x.type === 'hit' || x.type === 'scare')); }
  }
});
test('files lead from room to room, the last one says where the key is, and picking it up wins', () => {
  for (let s = 1; s < 40; s++) {
    let q = s * 131; const k = newRound(() => (q = (q * 16807) % 2147483647) / 2147483647); let room = k.h.rooms[0].id, text = ''; tick(k, 0.1, [0, 0], room); assert.equal(k.g.key, null);
    for (let n = 1; n <= FILES; n++) {
      const t = k.g.page, p = k.places.nav.nodes[t.stand].p; assert.notEqual(t.room, room, 'always another room'); room = t.room; const seen = []; for (let i = 0; i < 9; i++) seen.push(...tick(k, 0.1, p, room, t));
      const got = seen.find((x) => x.type === 'page'); assert.equal(got?.n, n); text = got.text;
    }
    const { key } = k.g; assert.notEqual(key.room, room); assert.ok(text.includes(H.roomById(k.h, key.room).name)); k.d.monster = null; k.d.mode = 'away'; k.d.wait = 99;
    const p = k.places.nav.nodes[key.stand].p, seen = []; for (let i = 0; i < 14; i++) seen.push(...tick(k, 0.1, p, key.room, key)); assert.ok(seen.some((x) => x.type === 'key') && k.g.won); assert.deepEqual(k.g.update(0.1, still(p, key.room)), []);
  }
});

test('every recording is there, given away freely, and credited', async () => {
  const { TAKES, LOOPS, DUEL, DUEL_LOOPS, PALACE, PALACE_LOOPS } = await import('../js/sound-list.js'), { ROOMS, FAR } = await import('../js/score.js'), src = JSON.parse(fs.readFileSync(new URL('../tools/sounds.json', import.meta.url))), credits = fs.readFileSync(new URL('../SOUNDS.md', import.meta.url), 'utf8');
  const there = new Set(fs.readdirSync(new URL('../assets/sound/', import.meta.url))), need = [...Object.entries(TAKES).flatMap(([n, k]) => Array.from({ length: k }, (_, i) => `${n}${i + 1}.ogg`)), ...Object.keys(LOOPS).map((n) => `${n}.ogg`), ...Object.entries(DUEL).flatMap(([n, k]) => Array.from({ length: k }, (_, i) => `duel_${n}${i + 1}.ogg`)), ...Object.keys(DUEL_LOOPS).map((n) => `duel_${n}.ogg`), ...Object.entries(PALACE).flatMap(([n, k]) => Array.from({ length: k }, (_, i) => `palace_${n}${i + 1}.ogg`)), ...Object.keys(PALACE_LOOPS).map((n) => `palace_${n}.ogg`)];
  for (const f of need) assert.ok(there.delete(f), f); assert.equal(there.size, 0, `not used: ${[...there]}`);
  for (const [id, s] of Object.entries(src)) assert.equal(s.license, 'CC0-1.0', id); for (const m of credits.matchAll(/sounds\/(\d+)\//g)) assert.ok(src[m[1]]);
  for (const l of Object.values(ROOMS)) for (const [n] of l) assert.ok(LOOPS[n], n); for (const l of Object.values(FAR)) for (const n of l) assert.ok(TAKES[n], n);
  const looks = fs.readFileSync(new URL('../js/asylum.js', import.meta.url), 'utf8').match(/^  (\w+): \{ above/gm).map((l) => l.trim().split(':')[0]); for (const k of looks) assert.ok(ROOMS[k] && FAR[k], k);
});

test('the music follows the monster, and goes quiet before and after a fright', async () => {
  const { mix, Score } = await import('../js/score.js'), away = { mode: 'away', armed: false, d: 99, tension: 0.5, key: false, quiet: 0 }, sum = (m) => m.bed + m.hunt + m.dread + m.close;
  const calm = mix(away), far = mix({ ...away, mode: 'stalk', d: 8 }), near = mix({ ...away, mode: 'stalk', d: 1.2 }); assert.equal(calm.dread, 0); assert.equal(calm.close, 0); assert.ok(far.dread > 0 && far.close === 0); assert.ok(near.dread > far.dread && near.close > 0.35);
  assert.ok(sum(mix({ ...away, armed: true })) < 0.15); assert.equal(sum(mix({ ...away, quiet: 1 })), 0); assert.ok(mix({ ...away, key: true }).hunt > 0.3); for (const m of [calm, far, near]) assert.ok(sum(m) < 1.8);
  // The rising sound begins behind the player and stops the moment they turn round; nobody whispers while something is near or near a wall
  const log = [], sound = { play: (n) => { log.push(n); return { stop: () => log.push(`stop ${n}`) }; }, layer() {} }, s = new Score(sound, () => 0.4), d = { mode: 'stalk', monster: { p: [0, 1], node: 0 }, open: () => true, patience: 1, limit: 5, tension: 0, safe: true }, e = { p: [0, 0], y: 1.6, look: [0, 0, -1], room: 'a' }, o = { d, e, room: 'a', look: 'ward', lamp: [0, 2, 0], at: (p, y) => [p[0], y, p[1]] };
  s.time = 500; s.update(0.1, o); assert.ok(log.includes('rise') && log.includes('swell')); assert.ok(!log.includes('words')); d.patience = 0; s.update(0.1, o); assert.ok(log.includes('stop rise'));
  d.mode = 'away'; d.monster = null; d.safe = false; s.update(3, o); assert.ok(!log.includes('words')); d.safe = true; s.update(3, o); assert.ok(log.includes('words'));
});
test('the backup file carries the rooms and the progress in the games', async () => {
  const { Store, progress, putProgress, readProgress } = await import('../js/storage.js'), kept = new Map(), before = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) } });
  try {
    kept.set('palace.save', '{"v":2,"chapter":5,"dragon":{"name":"Pickle"}}'); kept.set('asylum.best', '412.5'); kept.set('heist.save', '{broken'); kept.set('other', '{"v":1}'); const p = progress(); assert.deepEqual(Object.keys(p), ['palace.save', 'asylum.best']);
    const file = (o) => { const t = JSON.stringify(o); return { size: t.length, text: async () => t }; }, h = H.parseHouse(sampleHouse()), got = await new Store('t').importFile(file({ ...h, progress: p })); assert.deepEqual(got.house, h); assert.ok(!('progress' in got.house)); kept.clear(); assert.ok(putProgress(got.progress)); assert.deepEqual(progress(), p);
    assert.deepEqual((await new Store('t').importFile(file(h))).progress, {}, 'older files still work'); assert.deepEqual(readProgress({ progress: { 'palace.save': [1], 'duel.save': 'x', evil: { v: 1 }, 'asylum.best': 'a', 'heist.save': { v: 1 } } }), { 'heist.save': { v: 1 } });
  } finally { if (before === undefined) delete globalThis.localStorage; else Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: before }); }
});
test('the map has spare copies, and a broken or lost one comes back', async () => {
  const { Store, salvage, worth } = await import('../js/storage.js'), kept = new Map(), before = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) } });
  try {
    const h = sampleHouse(), s = new Store('t'); assert.equal(s.load().rooms.length, 0); assert.ok(s.save(h)); assert.deepEqual(new Store('t').load(), H.parseHouse(h));
    kept.delete('t'); const b = new Store('t'); assert.equal(b.load().rooms.length, h.rooms.length, 'lost: the spare is used'); assert.ok(b.found);
    s.save(H.emptyHouse()); assert.equal(new Store('t').load().rooms.length, 0, 'emptied on purpose stays empty'); assert.equal((await new Store('t').rescue()).rooms.length, h.rooms.length, 'but it can be brought back');
    const hurt = JSON.parse(JSON.stringify(h)); hurt.rooms[1].corners = null; hurt.furniture.push({ id: '!!' }); const got = salvage(hurt); assert.equal(got.rooms.length, h.rooms.length - 1); assert.equal(got.furniture.length, h.furniture.length); assert.ok(worth(got) < worth(h));
    kept.clear(); kept.set('t', JSON.stringify(hurt)); assert.equal(new Store('t').load().rooms.length, h.rooms.length - 1, 'a damaged map keeps its good rooms'); assert.ok(kept.has('t.damaged'));
  } finally { Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: before }); }
});
test('enchanted plate: a scar, cracks, and it bursts at about the third blow on the same piece', async () => {
  const { Plate, SECTIONS, sectionOf, TITANS, LEVELS } = await import('../js/duel-moves.js'), p = new Plate(1), seen = [];
  while (p.has('spine_03')) seen.push(p.hit('spine_03', 70)); assert.ok(seen.length >= 2 && seen.length <= 5, String(seen.length)); assert.equal(seen.at(-1).state, 'shatter'); assert.ok(seen.every((r, i) => !i || r.left < seen[i - 1].left)); assert.ok(p.has('head') && p.has('hand_l'), 'only that piece is gone');
  assert.ok(SECTIONS[sectionOf('calf_r')]); assert.equal(TITANS.length, LEVELS.length); for (const [id] of Object.entries(SECTIONS)) assert.ok(p.full[id] > 0);
});
test('better swordsmen see sooner, block more and rest less; nobody attacks out of turn', async () => {
  const { Brain, LEVELS } = await import('../js/duel-moves.js'); for (let i = 1; i < LEVELS.length; i++) { const a = LEVELS[i - 1], b = LEVELS[i]; assert.ok(b.see < a.see && b.block > a.block && b.rest < a.rest && b.wind < a.wind); }
  const run = (turn) => { let n = 0, r = 7; const b = new Brain(LEVELS[2], 'longsword', () => (r = (r * 16807) % 2147483647) / 2147483647); for (let t = 0; t < 40; t += 1 / 72) { const w = b.step(1 / 72, { gap: 1.5, reach: 0.9, threat: null, turn, open: false }); if (w.begin) { n++; b.finished(); } assert.ok(w.want > 0.8 && w.want < 2.6); } return n; }; assert.ok(run(true) > 8); assert.equal(run(false), 0);
});
test('fast blades cannot pass through each other', async () => {
  const { between } = await import('../js/duel-moves.js'); const q = between([0, 0, 0], [0, 1, 0], [-0.5, 0.5, 0.05], [0.5, 0.5, 0.05]); assert.ok(Math.abs(q.d - 0.05) < 1e-9 && Math.abs(q.s - 0.5) < 1e-9 && Math.abs(q.t - 0.5) < 1e-9);
  assert.match(fs.readFileSync(new URL('../js/duel-game.js', import.meta.url), 'utf8'), /cross\(a0, b0, a1, b1/);
});
test('every cut and thrust of an opponent goes through somebody who just stands there', async () => {
  const { STRIKES, Strike, target, WEAPONS, between } = await import('../js/duel-moves.js'), gap = 1.48, body = { head: [0, 1.6, gap], chest: [0, 1.25, gap], hip: [0, 0.95, gap] };
  for (const [id, S] of Object.entries(STRIKES)) for (const k of ['longsword', 'shard']) {
    const w = WEAPONS[k], n = new Strike(id, w, { hand: [...S.start.hand], dir: [...S.start.dir], twist: 0, lean: 0 }, target(S.aim, body, S.travel), [0.5, 0.2, 0.3]); let best = 9;
    for (let s = 0.5; s < 0.5 + 0.2 + 0.3 * (S.thrust ? 0.12 : 0.5); s += 0.002) { const q = n.at(s), l = Math.hypot(...q.dir), tip = q.hand.map((v, i) => v + q.dir[i] / l * w.length); best = Math.min(best, between(q.hand, tip, [0, 0.4, gap], [0, 1.68, gap]).d); }
    assert.ok(best < 0.2, `${id} with the ${k} misses by ${best.toFixed(2)} m`);
  }
});
test('a swing never freezes: it is always on its way, and flows into the next one', async () => {
  const { STRIKES, Strike, GUARDS, STYLES, WEAPONS, after, vec } = await import('../js/duel-moves.js'), { Motion, alive } = await import('../js/duel-motion.js'), L = 1.46, tip = (q) => vec.add(q.hand, q.dir, L);
  for (const g of ['plough', 'roof', 'roofLeft', 'ox']) for (const id of Object.keys(STRIKES)) { const m = new Motion(GUARDS[g]), S = new Strike(id, WEAPONS.shard, { hand: m.hand, dir: m.dir, edge: m.edge, twist: m.twist, lean: m.lean }, [0, 1.6, 1.5], [0.6, 0.34, 0.42]); let was = tip(S.at(0)), v0 = null, still = 0; for (let t = 0.01; t < S.total; t += 0.01) { const p = tip(S.at(t)), v = vec.sub(p, was).map((x) => x * 100); if (vec.len(v) < 0.12 && t > 0.1 && t < 0.94) still++; if (v0) assert.ok(vec.len(vec.sub(v, v0)) < 3.2, `${id} from ${g} jerks at ${t.toFixed(2)}`); v0 = v; was = p; } assert.ok(still <= 2, `${id} from ${g} stands still for ${still} hundredths`); }
  // Taken over in the middle of a movement: the speed goes on
  const m = new Motion(GUARDS.roof); for (let i = 0; i < 12; i++) m.follow(1 / 72, GUARDS.ploughLeft, 6); const S = new Strike('wrath', WEAPONS.shard, { hand: [...m.hand], dir: [...m.dir], edge: [...m.edge], twist: m.twist, lean: m.lean }, [0, 1.6, 1.5], [0.6, 0.34, 0.42], { hand: m.v, dir: m.dv, twist: m.tv, lean: m.lv }), v = vec.sub(S.at(0.002).hand, S.at(0).hand).map((x) => x * 500); assert.ok(vec.len(vec.sub(v, m.v)) < 0.25 && vec.len(m.v) > 0.2);
  for (const id of STYLES.shard.strikes) for (const n of after(id, STYLES.shard.strikes)) assert.notEqual(n, id); assert.ok(after('wrath', STYLES.shard.strikes).every((k) => STRIKES[k].start.hand[0] > -0.3)); // ends on the left, goes on from the left
  // A guard breathes, and the point is never on the ground in front of him
  let far = 0, old = null; for (let t = 0; t < 4; t += 0.05) { const a = alive(GUARDS.plough, t); if (old) far += vec.len(vec.sub(tip(a), old)); old = tip(a); } assert.ok(far > 0.6); for (const s of ['shard', 'longsword', 'sword']) for (const g of STYLES[s].guards) assert.ok(GUARDS[g].dir[1] > -0.2, g); assert.ok(GUARDS.hurt.dir[1] > 0.3);
});
test('a block is a movement: the sword has to get there in time, or the blow lands', async () => {
  const { Brain, LEVELS, foresee, parry, WEAPONS, vec } = await import('../js/duel-moves.js'), dt = 1 / 72; let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647, calm = { gap: 1.6, reach: 0.9, threat: null, turn: false, open: false };
  for (let i = 1; i < LEVELS.length; i++) { const a = LEVELS[i - 1], b = LEVELS[i]; assert.ok(b.hands[0] > a.hands[0] && b.hands[1] > a.hands[1] && b.warn < a.warn + 1e-9 && b.wait[1] < a.wait[1]); } assert.equal(LEVELS[0].warn, 1); assert.ok(LEVELS[2].warn === 0 && LEVELS[3].warn === 0, 'the good ones give nothing away');
  // Nothing is decided by dice: a blade that misses him is let go by, one that comes at him is met on its own line
  assert.equal(foresee([0.4, 1.3, 1.4], [1.6, 1.3, 1.4], [0, 0, 0], [0, 0, 6], {}), null); const hit = foresee([0.2, 1.3, 1.3], [1.4, 1.5, 0.9], [0, 0, 0], [-9, 0, -3], {}); assert.ok(hit && hit.t > 0 && hit.t < 0.4); const g = parry(WEAPONS.shard, hit.a, hit.b, hit.v, { hand: [0, 1.1, 0.3], dir: [0, 1, 0] }, {}); assert.ok(vec.len(g.hand) > 0.5 && Math.abs(vec.len(g.dir) - 1) < 1e-6);
  for (const L of LEVELS) { const b = new Brain(L, 'shard', rnd); let n = 0; while (!b.blocked() && n < 20) n++; if (L.id === 'soldier') assert.ok(n >= 2 && n <= 6); else assert.ok(n >= 9 && n <= 16, 'mindless hacking hardly ever breaks a good guard'); assert.equal(b.state, 'stunned'); for (let t = 0; t < 0.6; t += dt) assert.equal(b.step(dt, { ...calm, threat: { id: 9, eta: 0.1 } }).act, 'stunned'); } // his guard is broken: now he is open
  assert.doesNotMatch(fs.readFileSync(new URL('../js/duel-moves.js', import.meta.url), 'utf8'), /ward\(|this\.will/);
});
test('the champion does not swing into a flurry, and answers the moment he has turned a blade', async () => {
  const { Brain, LEVELS } = await import('../js/duel-moves.js'), dt = 1 / 72, champ = LEVELS[3], see = { gap: 1.7, reach: 0.9, threat: null, turn: true, open: false }; assert.ok(champ.wary > LEVELS[2].wary && champ.wind >= 0.45, 'heavy and sure, not hectic');
  let r = 11; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647, b = new Brain(champ, 'longsword', rnd); b.wait = 0; for (let t = 0; t < 0.5; t += dt) assert.notEqual(b.step(dt, { ...see, threat: { id: 1, eta: 0.2 } }).act, 'attack'); // you are swinging: he guards
  let soon = 0; for (let i = 0; i < 40; i++) { const c = new Brain(champ, 'longsword', rnd); c.blocked(); for (let t = 0; t < 0.25; t += dt) if (c.step(dt, see).begin) { soon++; break; } } assert.ok(soon >= 38);
});
test('blood can be switched off, and the blade cuts to its very end', async () => {
  const read = (f) => fs.readFileSync(new URL(`../js/${f}`, import.meta.url), 'utf8'), src = read('duel-game.js'), gore = read('duel-gore.js'); for (const k of ['spray', 'fling', 'stain', 'wound']) assert.match(gore, new RegExp(`  ${k}\\([^)]*\\) \\{ if \\(!this\\.blood\\) return`), k); assert.match(src, /this\.gore\.blood = !!S\.blood/); assert.match(read('duel-foe.js'), /stone: !C\.save\.blood/); assert.match(src, /next\('blood', \[true, false\]\)/);
  assert.match(src, /s\.part\.kind === 'point' && Math\.abs\(v\.dot\(H\.dir\)\)/); assert.doesNotMatch(src, /\/\/[^\n]*this\.status\.card\.follow/);
});
test('two hands on the handle: only the trigger holds, letting go frees that hand at once, or passes the sword on', () => {
  const src = fs.readFileSync(new URL('../js/duel-hands.js', import.meta.url), 'utf8'); assert.match(src, /if \(!tight\(off\)\) \{ this\.both = false;/); assert.match(src, /!tight\(main\) && \(this\.firm/); assert.match(fs.readFileSync(new URL('../js/duel-game.js', import.meta.url), 'utf8'), /hold both triggers and let go/);
});
test('opponents never run', async () => { const src = fs.readFileSync(new URL('../js/duel-foe.js', import.meta.url), 'utf8'); assert.ok(+src.match(/WALK = ([\d.]+)/)[1] <= 1.1); });

test('after a corner check no other room pulls the map away again', async () => {
  const { Anchors, disagreement } = await import('../js/anchors.js');
  const at = (x, y, z, yaw = 0) => ({ x, y, z, yaw }), room = (id, pose) => ({ id, anchor: { handle: id, pose } });
  // Where the headset sees them now, against where the old map had them: off by a hand to the side and a little down
  const house = { rooms: [room('a', at(0, 1, 0)), room('b', at(4, 1, 0)), room('c', at(8, 1, 0))] }, A = new Anchors(), head = [0.5, 1.6, 0.5];
  A.items.set('a', { pose: at(0, 1, 0) }); A.items.set('b', { pose: at(4.2, 0.9, 0.1) }); A.items.set('c', { pose: null });
  const touched = at(0.02, 0, 0.01, 0.01); assert.ok(disagreement(touched, A.estimate(house, head), head).d > 0.015, 'the old anchors do pull');
  A.rebase(house, touched); let e = disagreement(touched, A.estimate(house, head), head); assert.ok(e.d < 1e-6 && e.yaw < 1e-6, 'the touched corners win');
  // A room that was out of sight then turns up with its old position: it follows the map, the map does not follow it
  A.items.get('c').pose = at(8.3, 0.8, 0.2); e = disagreement(touched, A.estimate(house, [8, 1.6, 0]), [8, 1.6, 0]); assert.ok(e.d < 1e-6);
  assert.equal(A.refresh(house, touched), true); assert.equal(A.refresh(house, touched), false); e = disagreement(touched, A.estimate(house, [8, 1.6, 0]), [8, 1.6, 0]); assert.ok(e.d < 1e-6);
  // An anchor that never turned up is still known as old after the map was saved and loaded
  const h = H.parseHouse(JSON.parse(JSON.stringify(sampleHouse()))); h.rooms[0].anchor = { handle: 'x', pose: at(1, 1, 1), stale: true }; assert.equal(H.parseHouse(JSON.parse(JSON.stringify(h))).rooms[0].anchor.stale, true);
});

test('duel: he keeps his distance, keeps attacking, and nothing about him jumps', async () => {
  const { Brain, LEVELS, WEAPONS } = await import('../js/duel-moves.js'), { Soft } = await import('../js/duel-motion.js'), dt = 1 / 72; let r = 11; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (const w of ['shard', 'longsword', 'sword', 'spear', 'halberd', 'greatsword', 'axe', 'mace']) for (const L of LEVELS) {
    const b = new Brain(L, w, rnd), len = WEAPONS[w].length, hit = b.distance({ len }); assert.ok(hit >= 1.5 && hit <= 2.3); if (w === 'shard') assert.ok(hit > 1.9); let gap = 3, away = 0, blows = 0, act = 0;
    for (let t = 0; t < 60; t += dt) { const o = b.step(dt, { gap, len, threat: null, turn: true, open: false }); gap += Math.max(-1.05 * dt, Math.min(0.62 * dt, o.want - gap)); assert.ok(gap > hit - 0.1); if (gap > hit + 0.35) away += dt; if (o.begin) { blows++; assert.ok(o.times[0] >= 0.3, 'time to see it coming'); act = o.times[0] + o.times[1] + o.times[2]; } if (b.state === 'attack' && (act -= dt) <= 0) b.finished(); }
    assert.ok(blows >= 10 && blows <= 60, `${w} ${L.id} ${blows}`); assert.ok(away > 0.8, `${w} ${L.id}: out of reach between two exchanges, ${away.toFixed(1)} s`);
  }
  const s = new Soft(); let x = 0, v = 0; for (let i = 0; i < 300; i++) { const y = s.to(dt, i % 100 < 50 ? 1 : 0, 14), u = (y - x) / dt; assert.ok(Math.abs(u - v) < 2.6); assert.ok(y > -0.01 && y < 1.01); x = y; v = u; }
});

test('the opponent never moves his sword through his own body', async () => {
  const { COVERS, GUARDS, WEAPONS, inside, parry, solid } = await import('../js/duel-moves.js'), { Motion } = await import('../js/duel-motion.js'); let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (const id of ['shard', 'longsword', 'sword']) for (let n = 0; n < 60; n++) {
    const W = WEAPONS[id], names = Object.keys(GUARDS).filter((k) => /plough|roof|ox|long|shield/.test(k)), m = new Motion(GUARDS[names[n % names.length]], W), y = 0.4 + rnd() * 1.4, x = rnd() * 1.6 - 0.8, side = rnd() < 0.5 ? 1 : -1, a = [x, 1.2, 1.3], b = [x * 0.3, y, 0.3]; let deep = 0, fast = 0;
    const g = parry(W, a, b, [side * 6, rnd() * 8 - 4, 0], m, {}); assert.ok(g.hand.every(Number.isFinite) && Math.abs(Math.hypot(...g.dir) - 1) < 1e-6); if (y < 0.7) assert.ok(g.hand[1] < 1.35, `low blow, hands at ${g.hand[1]}`);
    for (let i = 0; i < 50; i++) { const was = m.hand; m.follow(1 / 72, i < 30 ? g : GUARDS[names[(n + 1) % names.length]], 20, [5, 18]); if (i > 3) deep = Math.max(deep, inside(W, m.hand, m.dir, solid(m, 0.9))); fast = Math.max(fast, Math.hypot(...m.hand.map((v, k) => v - was[k])) * 72); }
    assert.ok(deep < 0.05, `${id} ${n}: ${deep.toFixed(3)} m inside himself`); assert.ok(fast < 9, `${id}: hand at ${fast.toFixed(1)} m/s`);
  }
  assert.ok(Object.keys(COVERS).length >= 4);
});

test('the best opponents take many blows, and nobody carries the same thing twice', async () => {
  const { ARMS, armed, blow, KIND, LEVELS, Plate, STRIKES, STYLES, WEAPONS } = await import('../js/duel-moves.js');
  for (let i = 1; i < LEVELS.length; i++) { const a = LEVELS[i - 1], b = LEVELS[i]; assert.ok(b.health / b.most > a.health / a.most + 0.5 && b.maim < a.maim && b.steel > a.steel && b.limb >= a.limb); }
  const L = LEVELS[3]; assert.ok(L.health / L.most > 10 && L.second && L.limb >= 2, 'one swing never ends the champion'); assert.ok(LEVELS[0].health <= LEVELS[0].most, 'a man-at-arms can fall to a single blow');
  for (const all of Object.values(ARMS)) for (const id of all) { assert.ok(WEAPONS[id] && STYLES[id], id); for (const s of STYLES[id].strikes) assert.ok(STRIKES[s], s); }
  for (const titan of [true, false]) { const seen = new Set(); for (let i = 0; i < 200; i++) { const id = armed(titan, ['sword']); assert.notEqual(id, 'sword'); seen.add(id); } assert.ok(seen.size >= 6); }
  const hit = (id, part) => blow({ heft: WEAPONS[id].heft, part: WEAPONS[id].parts[part], speed: 9, align: 1, kind: KIND.PLATE, bone: 'spine_03' }); assert.ok(hit('mace', 0).dent > hit('sword', 0).dent && hit('mace', 0).cut === 0);
  const p = new Plate(L.steel); let n = 0; while (p.has('thigh_l') && n < 20) { p.hit('thigh_l', 60 * 0.6); n++; } assert.ok(n >= 3 && n <= 7, `${n} blows for a leg plate`);
});

test('the good opponents go through with their blows, mostly with swords', async () => {
  const { Brain, LEVELS, armed, ARMS } = await import('../js/duel-moves.js'), dt = 1 / 72; let r = 11; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  // The other one keeps hacking at him without a pause: how many blows does he finish in a minute?
  const blows = (L) => { const b = new Brain(L, 'longsword', rnd); let left = 0, wind = 0, n = 0, t = 0; for (let i = 0; i < 72 * 60; i++) { t += dt; const near = t % 0.9 < 0.35, o = b.step(dt, { gap: 1.9, reach: 1.5, len: 1.4, threat: near ? { id: Math.floor(t / 0.9), eta: 0.35 - (t % 0.9) } : null, turn: true, open: false, winding: left > 0.8, drawn: false, left: Math.max(0, left - 0.4) }); if (o.begin) { left = o.times[0] + o.times[1] + o.times[2]; wind = 1; } if (o.act !== 'attack') wind = 0; if (wind && (left -= dt) <= 0) { n++; wind = 0; b.finished(); } if (near && b.state === 'parry' && t % 0.9 > 0.33) b.blocked(); } return n; }, all = LEVELS.map(blows);
  assert.ok(all[3] > 25 && all[3] > all[0] && all[2] > all[0], all.join()); for (let i = 1; i < 4; i++) assert.ok(LEVELS[i].bite > LEVELS[i - 1].bite && LEVELS[i].nerve > LEVELS[i - 1].nerve && LEVELS[i].poise > LEVELS[i - 1].poise);
  for (const titan of [true, false]) { let odd = 0; for (let i = 0; i < 600; i++) odd += ARMS.odd.includes(armed(titan, [], rnd)); assert.ok(odd > 50 && odd < 170, `${odd}`); }
});

/** A made-up right hand: fingers bent by `curl` (0 to 1), thumb and first finger `gap` metres apart, turned by m (three directions: out of the palm, along the fingers, to the thumb). */
function madeHand({ curl = 0, gap = 0.09, palm = [0, 0, -1], along = [0, 1, 0], at = [0, 1.3, -0.4], left = false }) {
  const side = [along[1] * palm[2] - along[2] * palm[1], along[2] * palm[0] - along[0] * palm[2], along[0] * palm[1] - along[1] * palm[0]].map((x) => (left ? -x : x)), P = (a, b, c) => at.map((x, i) => x + along[i] * a + palm[i] * b + side[i] * c), j = [P(0, 0, 0)]; j.push(P(0.03, 0.02, 0.03), P(0.06, 0.03, 0.045), P(0.08, 0.035, 0.05), null);
  [0.03, 0.01, -0.01, -0.03].forEach((c, f) => { let a = 0.1, b = 0, t = 0; j.push(P(0.03, 0, c * 0.6), P(a, b, c)); for (const L of [0.042, 0.026, 0.02]) { t += curl * 1.45; a += Math.cos(t) * L; b += Math.sin(t) * L; j.push(P(a, b, c)); } void f; }); const tip = j[9]; j[4] = tip.map((x, i) => x - side[i] * -gap * 0.2 - along[i] * gap * 0.98); return j;
}
test('bare hands do what controllers do', async () => {
  const { Grasp, readHand, Signs, turnOf } = await import('../js/xr-hands.js'), ahead = [0, 0, -1], dt = 1 / 72, hold = (g, o, n = 20) => { let out; for (let i = 0; i < n; i++) out = g.step(readHand(madeHand(o), o.left ? 'left' : 'right'), ahead, dt); return { pinch: out.pinch, fist: out.fist, stop: out.stop }; };
  for (const left of [false, true]) {
    const r = readHand(madeHand({ left }), left ? 'left' : 'right'); assert.ok(r.palm[2] < -0.95 && r.along[1] > 0.95, `palm ${r.palm} along ${r.along}`); assert.ok(Math.abs(Math.hypot(...r.q) - 1) < 1e-6 && Math.min(...r.straight) > 0.98);
    const g = new Grasp(); assert.deepEqual(hold(g, { left }), { pinch: false, fist: false, stop: true }, 'a flat palm held up is a shield'); assert.deepEqual(hold(g, { left, curl: 1 }), { pinch: false, fist: true, stop: false }, 'a fist grabs'); assert.deepEqual(hold(g, { left, curl: 0.3, gap: 0.008, along: [0, 0.2, -0.98], palm: [0, -0.98, -0.2] }), { pinch: true, fist: false, stop: false }, 'a pinch is the trigger'); assert.equal(hold(g, { left, curl: 0.3, gap: 0.03, along: [0, 0.2, -0.98], palm: [0, -0.98, -0.2] }).pinch, true, 'a pinch does not flicker'); assert.equal(hold(g, { left, curl: 0.3, gap: 0.08, along: [0, 0.2, -0.98], palm: [0, -0.98, -0.2] }).pinch, false);
    assert.equal(hold(new Grasp(), { left, palm: [0, 0, 1] }).stop, false, 'the back of the hand is no shield');
  }
  const s = new Signs(), eyes = [0, 1.6, 0], both = (x) => [madeHand({ at: [x, 1.52, -0.08], palm: [0, 0, 1] }), madeHand({ at: [-x, 1.52, -0.08], palm: [0, 0, 1], left: true })].map((j, i) => ({ j, r: readHand(j, i ? 'left' : 'right') })); let n = 0; for (let i = 0; i < 40; i++) n += s.step(both(0.04), eyes, dt) === 'room'; assert.equal(n, 1, 'hands over the eyes: the real room, once'); for (let i = 0; i < 40; i++) assert.equal(s.step(both(0.4), eyes, dt), null); void turnOf;
});

test('the siege grows, never floods a small room and always offers something new', async () => {
  const { BLESSINGS, BOSSES, isBoss, KINDS, offer, pickOut, purse, stats, tough, waves, worth } = await import('../js/palace-powers.js'); let r = 5; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647, cost = (h, a) => { let c = 0; for (let i = 0; i < 40; i++) c += waves(h, a, rnd).flat().reduce((s, k) => s + (KINDS[k]?.cost || 0), 0); return c / 40; };
  for (let h = 1; h <= 40; h++) for (const a of [4, 9, 16, 40]) { const w = waves(h, a, rnd); assert.ok(w.length && w.every((k) => k.length)); if (isBoss(h)) { assert.ok(BOSSES.some((b) => b.id === w[0][0])); continue; } for (const k of w) { const big = k.filter((x) => KINDS[x].floor).length; assert.ok(big <= (a < 9 ? 1 : a < 18 ? 2 : 3) && k.length <= Math.max(2, Math.round(a / 3.2)) + 3, `${h} ${a} ${k}`); assert.ok(k.every((x) => KINDS[x].from <= Math.max(h, 1))); } }
  assert.ok(cost(9, 25) > cost(5, 25) && cost(5, 25) > cost(2, 25) && tough(9) > tough(2)); const have = {}; for (let i = 0; i < 60; i++) { const o = offer(have, rnd); assert.equal(new Set(o.map((b) => b.id)).size, o.length); for (const b of o) assert.ok((have[b.id] || 0) < b.max); if (!o.length) break; have[o[0].id] = (have[o[0].id] || 0) + 1; } assert.equal(offer(have).length, 0, 'every blessing can run out');
  const none = stats(), all = stats(have); assert.ok(all.damage > none.damage && all.charge < none.charge && all.balls === 3 && all.ward > none.ward && all.chill < 1 && all.chill > 0.2 && BLESSINGS.length > 12); assert.ok(worth(100, 5) > worth(100, 1) && purse(9000) === 100);
  const list = [{ at: [0.3, 1.5, -3], r: 0.2 }, { at: [2, 1.5, -3], r: 0.2 }]; assert.equal(pickOut([0, 1.5, 0], [0, 0, -1], list), list[0]); assert.equal(pickOut([0, 1.5, 0], [0, 0, 1], list), null);
});

test('his own sword never goes through his own shield', async () => {
  const { apart, Board, frame, HOLDS, open, rim, swept } = await import('../js/duel-shield.js'), { STRIKES, STYLES, Strike, WEAPONS, GUARDS, vec } = await import('../js/duel-moves.js'), { add, unit, len, sub } = vec;
  assert.ok(rim(0, 0) < -0.15 && rim(0.4, 0) > 0.1 && rim(0, 0.6) > 0.05);
  const F = frame([0.2, 1.2, 0.4], [0, 0, 1], 0); assert.equal(apart(F, [0.2, 1.2, 0], [0.2, 1.2, 1]), 0); assert.ok(Math.abs(apart(F, [0.1, 1, 0.5], [0.3, 1.3, 0.5]) - 0.1) < 1e-6);
  assert.ok(swept(F, [0.1, 1.2, 0.3], [0.3, 1.2, 0.3], F, [0.1, 1.2, 0.5], [0.3, 1.2, 0.5]) && !swept(F, [0.9, 1.2, 0.3], [1.3, 1.2, 0.3], F, [0.9, 1.2, 0.5], [1.3, 1.2, 0.5]));
  let bad = 0, all = 0; for (const w of ['sword', 'axe', 'mace']) for (const id of STYLES[w].strikes) {
    const W = WEAPONS[w], G = GUARDS.shield, B = new Board(), N = new Strike(id, W, { hand: G.hand, dir: unit(G.dir), twist: G.twist, lean: G.lean }, id === 'leg' ? [0, 0.75, 1.5] : [0, 1.55, 1.5], [0.8, 0.36, 0.46]), lines = (q) => { const d = unit(q.dir); return [[add(q.hand, d, -W.tail), add(q.hand, d, W.length)]]; }; let v = 0, was = [...B.p];
    for (let s = 0; s < N.total; s += 1 / 72) { B.step(1 / 72, open(id, N.t, s), 13, [0, 0.03, 0.06, 0.1, 0.15, 0.21].map((t) => ({ t, lines: lines(N.at(Math.min(s + t, N.total))) }))); B.yield(lines(N.at(s))); all++; for (const [a, b] of lines(N.at(s))) if (apart(B.frame(), a, b, 14) === 0) bad++; v = Math.max(v, len(sub(B.p, was)) * 72); was = [...B.p]; assert.ok(B.p.every(Number.isFinite)); }
    assert.ok(v < 14, `${w} ${id} ${v}`); }
  assert.ok(bad / all < 0.01, `${bad} of ${all}`);
  const B = new Board(); for (let i = 0; i < 72; i++) B.step(1 / 72, HOLDS.guard, 8); const at = [...B.p]; B.hit([0.1, 0.2], [0, -0.3, -1], 1); let most = 0; for (let i = 0; i < 144; i++) { B.step(1 / 72, HOLDS.guard, 8); most = Math.max(most, len(sub(B.p, at))); } assert.ok(most > 0.03 && len(sub(B.p, at)) < 0.01);
});

test('the armour fits whoever is in the headset, and a crouch or a stretch does not change it', async () => {
  const { Height } = await import('../js/duel-moves.js'); const dt = 1 / 72; let now = 1e5; const run = (h, y, s) => { for (let t = 0; t < s; t += dt) h.step(dt, y + 0.01 * Math.sin(t * 5), now += dt * 1000); return h.at; }, near = (a, b, d = 0.03) => assert.ok(Math.abs(a - b) < d, `${a} is not ${b}`);
  for (const y of [1.40, 1.56, 1.80]) near(run(new Height(), y, 3), y); // small, 5'6", tall
  const h = new Height(); run(h, 1.95, 0.4); near(run(h, 1.56, 6), 1.56); // the headset was still held up while it was put on
  run(h, 1.56, 40); near(run(h, 1.10, 6), 1.56); near(run(h, 1.75, 1.2), 1.56); near(run(h, 1.56, 5), 1.56); // down on one knee, then a stretch
  now += 9000; near(run(h, 1.80, 1.5), 1.80); // taken off, and somebody taller puts it on
  near(run(h, 1.40, 75), 1.40, 0.05); // handed over without the game noticing
});

test('after a win the fight stays open, with a card by the hand that never blocks the view of a swing', () => {
  const g = fs.readFileSync(new URL('../js/duel-game.js', import.meta.url), 'utf8'), a = fs.readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
  assert.doesNotMatch(g, /go\('won'\)|'won' : 'lost'/); assert.match(g, /if \(won\) this\.cardAt/); for (const k of ['Play again', 'Choose another weapon', 'Menu']) assert.ok(g.includes(`b('${k}'`), k); assert.ok(g.includes("'Next opponent'") && g.includes('`Onward: ${'));
  assert.match(a, /const running = world && this\.reveal < 0\.05 && !this\.menuOpen && inp\.hasHead;/); assert.match(a, /card && this\.shown < 0\.7\) \? null/);
});
