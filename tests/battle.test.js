import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { applyRigid, invert } from '../js/geom.js';
import { Roam } from '../js/duel-roam.js';

const near = (a, b, e = 1e-9) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < e, `${a} is not ${b}`));

test('the stick carries you over the field, and the real room stays where it is', () => {
  const R = new Roam(), align = { x: 0.4, y: 0.1, z: -0.7, yaw: 0.6 }, room = [1.2, 0, -0.5], o = {}, before = applyRigid(align, room); let eye = [0, 0];
  for (let i = 0; i < 144; i++) { R.step(1 / 72, [0, -1], eye, [0, 1], o); const p = applyRigid(R.d, [0, 1.6, 0]); eye = [p[0], p[2]]; } assert.ok(eye[1] > 3.4 && eye[1] < 4.5 && Math.abs(eye[0]) < 1e-9, `${eye}`);
  // Something in the house: into the field and out again it is where it was
  near(applyRigid(R.frame(align), applyRigid(R.d, room)), before);
  const w = R.turn(1, eye); assert.ok(Math.abs(w + Math.PI / 6) < 1e-9); assert.equal(R.turn(1, eye), 0); R.turn(0, eye); assert.ok(R.turn(-1, eye) > 0);
  const p = applyRigid(R.d, [0, 1.6, 0]); near([p[0], p[2]], eye, 1e-6); near(applyRigid(R.frame(align), applyRigid(R.d, room)), before); near(R.home(applyRigid(R.d, room)), room);
});
test('pushing the stick to the right goes to the right of where you look', () => { const R = new Roam(); for (let i = 0; i < 72; i++) R.step(1 / 72, [1, 0], [0, 0], [0, -1], {}); assert.ok(R.d.x > 1 && Math.abs(R.d.z) < 1e-6); });
test('the stick stops at a wall and in front of a man, and lets you back', async () => {
  const { Ground } = await import('../js/duel-ground.js'), ground = new Ground({ areas: [[-5, -5, 5, 5]], solids: [] }); ground.put([0, 0], 0); const R = new Roam(), o = { ground }; R.v = [0, 2]; R.step(1 / 72, [0, -1], [0, 4.9], [0, 1], o); assert.ok(R.d.z <= 1e-9); R.clear(); R.v = [0, -2]; R.step(1 / 72, [0, -1], [0, 4.9], [0, -1], o); assert.ok(R.d.z < 0);
  R.clear(); R.v = [0, 2]; R.step(1 / 72, [0, -1], [0, 0], [0, 1], { ...o, block: [[0, 0.8, 0.95]] }); assert.ok(Math.abs(R.d.z) < 1e-9); assert.equal(R.step(1, [0.1, 0.1], [0, 0], [0, 1], o) >= 0, true);
});
test('the recorded movements of the army are whole', async () => {
  globalThis.document ??= undefined; const src = fs.readFileSync(new URL('../js/duel-army.js', import.meta.url), 'utf8'); assert.match(src, /export function readArmy/);
  const b = fs.readFileSync(new URL('../assets/models/army.bin', import.meta.url)); assert.ok(b.length > 2e5 && b.length < 1.2e6);
});
test('only the battlefield can be crossed with the stick', () => { const g = fs.readFileSync(new URL('../js/duel-game.js', import.meta.url), 'utf8'); assert.match(g, /on = running && this\.war && this\.phase === 'fight'/); for (const f of ['asylum', 'heist', 'palace']) for (const n of fs.readdirSync(new URL('../js/', import.meta.url)).filter((x) => x.startsWith(f))) assert.doesNotMatch(fs.readFileSync(new URL(`../js/${n}`, import.meta.url), 'utf8'), /duel-roam/); void invert; });
test('a shout of warning fits where the enemy comes from', async () => {
  const src = fs.readFileSync(new URL('../js/duel-shouts.js', import.meta.url), 'utf8'), { bearing, warning } = await import('../js/duel-shouts.js'); void src;
  const N = [0, -1]; assert.ok(Math.abs(bearing(N, 0, -3)) < 1e-9); assert.ok(bearing(N, 3, 0) > 1.5); assert.ok(bearing(N, -3, 0) < -1.5); assert.ok(Math.abs(bearing(N, 0.01, 3)) > 3);
  assert.equal(warning(0.2), null); assert.equal(warning(-1.5), 2); assert.equal(warning(1.5), 3); assert.ok([0, 1].includes(warning(3)));
  // The recordings in that order
  const py = fs.readFileSync(new URL('../tools/bake_shouts.py', import.meta.url), 'utf8').match(/'warn': \[(.*)\]/)[1]; const said = [...py.matchAll(/"([^"]+)"/g)].map((m) => m[1]); assert.match(said[0], /Behind/); assert.match(said[2], /left/); assert.match(said[3], /right/); assert.match(said[4], /Here they come/);
});
test('there is a recording for everything the soldiers say', async () => {
  const { DUEL } = await import('../js/sound-list.js'), py = fs.readFileSync(new URL('../tools/bake_shouts.py', import.meta.url), 'utf8').split('LINES = {')[1].split('\n}\n')[0]; let n = 0;
  for (const l of py.split('\n').filter((x) => /^\s+'/.test(x))) { const k = l.match(/'(\w+)'/)[1], many = [...l.matchAll(/\(\d, "/g)].length; assert.equal(DUEL[k], many, k); n += many; } assert.ok(n >= 60);
});
test('the left stick moves you, whichever hand holds the sword, and the crates stay out of the battlefield', () => {
  const x = fs.readFileSync(new URL('../js/input-xr.js', import.meta.url), 'utf8'), p = fs.readFileSync(new URL('../js/duel-place.js', import.meta.url), 'utf8'); assert.match(x, /if \(src\.handedness === 'left'\) { this\.move = /); assert.match(p, /open = this\.open; for \(const m of this\.crates \|\| \[\]\) m\.visible = !open/);
});
