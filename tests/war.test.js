import test from 'node:test';
import assert from 'node:assert/strict';
import { Ground } from '../js/duel-ground.js';
import { CHAPTERS, Front } from '../js/duel-war.js';
import { Roam } from '../js/duel-roam.js';

const street = () => new Ground({ areas: [[-4, 0, 4, 20], [-4, 14, 20, 20]], solids: [[0, 8, 1.2], [2, 17, 2, 2, 0.4]] });
test('the ground knows how much room there is, and puts nobody into a wall', () => {
  const G = street(); G.put([3, -2], 0.7); assert.ok(G.room(...G.out(-2.5, 5)) > 1.3); assert.ok(G.room(...G.out(6, 5)) < 0); assert.ok(G.room(...G.out(0, 8)) < 0);
  for (let i = 0; i < 200; i++) { const p = G.push(G.out(-3.9 + 7.8 * (i * 0.618 % 1), 0.2 + 19.6 * (i * 0.317 % 1)), 0.35); assert.ok(G.room(...p) > 0.28, `${G.into(...p)}: ${G.room(...p)}`); }
  const [x, z] = G.into(...G.out(1.25, 7.5)); assert.ok(Math.abs(x - 1.25) < 1e-9 && Math.abs(z - 7.5) < 1e-9);
});
test('somebody who cannot see you finds the way round the corner', () => {
  const G = street(); G.put([1, 1], -1.1); const goal = G.out(18, 17), p = G.out(-3, 2); assert.equal(G.sees(...p, ...goal), false); const F = G.flow('you', ...goal); assert.equal(G.flow('you', ...goal), F); let n = 0; for (; n < 600 && Math.hypot(p[0] - goal[0], p[1] - goal[1]) > 0.5; n++) { const w = G.way(F, ...p, ...goal); p[0] += w[0] * 0.08; p[1] += w[1] * 0.08; G.push(p); } assert.ok(n < 480, `${n} steps, ended at ${G.into(...p)}`); assert.ok(G.far(F, ...G.out(0, 1)) > G.far(F, ...G.out(0, 12)));
});
test('the stick takes you anywhere, along walls and round corners, but not through them', () => {
  const G = street(), R = new Roam(); G.put([0, 0], 0); let eye = [0, 2]; const go = (move, look, n, o = {}) => { for (let i = 0; i < n; i++) { const { x, z } = R.d; R.step(1 / 72, move, eye, look, { ground: G, ...o }); eye = [eye[0] + R.d.x - x, eye[1] + R.d.z - z]; assert.ok(G.room(...eye) > 0.2, `${eye}`); } };
  go([0, -1], [1, 0.4], 150); assert.ok(eye[1] > 3.2, 'slides along the wall'); go([0, -1], [-0.55, 1], 200); go([0, -1], [0.4, 1], 330); go([0, -1], [1, 0], 700); assert.ok(eye[0] > 15, `${eye}`);
  const walk = new Roam(), run = new Roam(); for (let i = 0; i < 100; i++) { walk.step(1 / 72, [0, -1], [0, 0], [0, 1]); run.step(1 / 72, [0, -1], [0, 0], [0, 1], { run: true }); } assert.ok(walk.pace > 2.2 && walk.pace < 2.6 && run.pace > 3.5 && run.pace < 4.2);
});
test('a banner comes down while you stand by it, and not while they are too many', () => {
  const F = new Front(CHAPTERS[0]); for (let i = 0; i < 100; i++) F.step(0.1, { you: true, theirs: 6 }); assert.equal(F.now.k, 0); for (let i = 0; i < 60; i++) F.step(0.1, { you: true, ours: 3 }); const k = F.now.k; assert.ok(k > 0.4 && k < 0.8); assert.equal(F.step(0.1, { you: false, ours: 9 }), null); assert.equal(F.now.k, k); F.step(1, { you: false, theirs: 3 }); assert.ok(F.now.k < k);
  let e = null; for (let i = 0; i < 200 && e !== 'taken'; i++) e = F.step(0.1, { you: true, ours: 3 }); assert.equal(e, 'taken'); assert.equal(F.i, 1); assert.equal(F.held, 1); assert.equal(F.won, false);
});
test('the last banner waits for their best man, and then the battle is won', () => {
  const F = new Front(CHAPTERS[4], 2); assert.equal(F.held, 2); for (let i = 0; i < 400; i++) assert.notEqual(F.step(0.1, { you: true, ours: 6 }), 'taken'); F.boss = true; let e = null; for (let i = 0; i < 200 && e !== 'taken'; i++) e = F.step(0.1, { you: true }); assert.equal(e, 'taken'); assert.ok(F.won);
});
test('reserves run out', () => { const F = new Front(CHAPTERS[1]); const n = F.now.force; assert.equal(F.draw(5), 5); assert.equal(F.draw(99), n - 5); assert.equal(F.draw(3), 0); });
test('every chapter is complete and gets harder', () => { let was = -1; for (const c of CHAPTERS) { assert.ok(c.points.length > 1 && c.win && c.line && c.tier >= was); was = c.tier; for (const p of c.points) assert.ok(p.name && p.men > 5 && p.more > 5); } });
