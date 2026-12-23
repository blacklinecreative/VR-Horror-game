import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dist, pointInPoly } from '../js/geom.js';
import { contract, ITEMS, JOBS, LOOT, SHOP, WHO } from '../js/heist-data.js';
import { sampleHouse } from '../js/sample-house.js';
import { buildNav } from '../js/paths.js';
import { safetyShape } from '../js/safety.js';
import { blockers, Camera, CATCH, CHASE, cone, crowd, fences, gates, Guard, Laser, LEVELS, mounts, Paths, rounds, sees, Spot } from '../js/security.js';

const read = (f) => readFileSync(new URL(`../js/${f}`, import.meta.url), 'utf8');
const kinds = [...read('heist-steps.js').match(/export const KINDS = \{([^}]*)\}/)[1].matchAll(/(\w+):/g)].map((m) => m[1]);
const looks = [...read('museum-look.js').matchAll(/^ {2}(\w+): \{/gm)].map((m) => m[1]);
/** The same dice every time. */
const dice = (s = 7) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const house = sampleHouse(), nav = buildNav(house), shape = safetyShape(house), block = blockers(house, shape.walls), segs = block.above(1.6), paths = new Paths(nav), wall = [[[-5, 2], [5, 2]]];
const check = (job) => {
  assert.ok(job.floors.length && job.end.every(([who, text]) => WHO[who] && text));
  job.floors.forEach((f, i) => {
    for (const l of f.looks) assert.ok(looks.includes(l), `${job.name}: no room called ${l}`);
    for (const s of f.steps) { assert.ok(kinds.includes(s.do), s.do); if (s.item) assert.ok(ITEMS[s.item], s.item); for (const [who] of s.lines || []) assert.ok(WHO[who], who); }
    assert.equal(f.steps.at(-1).do, i === job.floors.length - 1 ? 'exit' : 'lift', `${job.name} floor ${i + 1} must end at the lift`);
  });
};

test('every heist can be finished: known rooms, steps, things and people', () => { JOBS.forEach(check); assert.equal(new Set(JOBS.map((j) => j.id)).size, JOBS.length); });
test('odd jobs are always whole jobs', () => { for (let i = 0; i < 300; i++) check(contract(i % 12, dice(i + 1))); });
test('loot and gear are worth whole dollars', () => { for (const l of LOOT) assert.ok(l.value > 0); for (const i of SHOP) assert.ok(Number.isInteger(i.cost * 1.5) && i.max > 0); });
test('the red shape stops at walls and nobody sees through them', () => {
  for (const [, z] of cone(wall, [0, 0], 0, 0.6, 5)) assert.ok(z <= 2.0001);
  assert.ok(sees(wall, [0, 0], 0, 0.6, 5, [0, 1.5]) > 0); assert.equal(sees(wall, [0, 0], 0, 0.6, 5, [0, 3]), 0); assert.equal(sees(wall, [0, 0], Math.PI, 0.6, 5, [0, 1.5]), 0); assert.equal(sees([], [0, 0], 0, 0.6, 5, [0, 6]), 0);
});
test('ducking behind furniture hides you, standing does not', () => { assert.ok(block.above(0.7).length > block.above(1.6).length); });
test('guards never move faster than a walk or come closer than arm\'s length', () => {
  for (const level of LEVELS) for (let s = 1; s < 5; s++) {
    const g = new Guard(paths, rounds(nav, house, 1, dice(s))[0], level, dice(s)), you = nav.nodes.find((n) => n.cost === 1).p; let news = null;
    for (let i = 0; i < 3000 && news !== 'caught'; i++) { const was = [...g.p]; if (i === 900) g.alert(you); news = g.update(1 / 30, { p: you, eye: 1.6, loud: false, hidden: false }, segs); assert.ok(dist(was, g.p) * 30 <= CHASE * 1.1 + 0.01, `${dist(was, g.p) * 30} m/s`); if (g.mode === 'chase') assert.ok(dist(g.p, you) > CATCH - 0.1); assert.ok(Number.isFinite(g.eyeYaw)); }
  }
});
test('a hidden player is never noticed', () => { const g = new Guard(paths, rounds(nav, house, 1, dice())[0], LEVELS[3], dice()); for (let i = 0; i < 2000; i++) assert.ok(!['hey', 'caught'].includes(g.update(1 / 30, { p: g.p.map((v) => v + 0.9), eye: 1.6, hidden: true }, segs))); });
test('lasers rest long enough to walk through at every level', () => {
  for (const level of LEVELS) { const l = new Laser('gate', [0, 0], [1, 0], level); let rest = 0, best = 0, on = false; for (let t = 0; t < 30; t += 0.05) { l.update(0.05, t); if (l.touches([0.5, 0], 1.6)) { on = true; rest = 0; } else best = Math.max(best, rest += 0.05); } assert.ok(on && best > 2.5, `${level.name}: ${best}`); }
  const l = new Laser('gate', [0, 0], [1, 0], LEVELS[0]); l.cut = true; l.update(0.1, 0.5); assert.ok(!l.touches([0.5, 0], 1.6));
});
test('cameras and spotlights only call when you stay in view', () => {
  const at = mounts(house)[0], cam = new Camera(at, LEVELS[1], dice()), spot = new Spot(paths, house.rooms[0].id, LEVELS[1], dice()); let rang = false;
  for (let t = 0; t < 40; t += 1 / 30) { assert.equal(cam.update(1 / 30, t, { p: [99, 99] }, segs), null); assert.equal(spot.update(1 / 30, { p: [99, 99] }), null); }
  for (let t = 0; t < 5; t += 1 / 30) rang = spot.update(1 / 30, { p: [...spot.p] }) === 'alarm' || rang; assert.ok(rang);
});
test('gates stand in doorways and fences inside rooms', () => {
  assert.equal(gates(house).length, house.doorways.filter((d) => d.rooms.every(Boolean)).length);
  for (const f of fences(house, block.above(1))) { const r = house.rooms.find((k) => k.id === f.room); assert.ok(pointInPoly([(f.a[0] + f.b[0]) / 2, (f.a[1] + f.b[1]) / 2], r.corners)); }
  assert.ok(crowd(nav, house) <= 3);
});
