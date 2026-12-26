import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { applyRigid, invert } from '../js/geom.js';
import { Roam } from '../js/duel-roam.js';

const near = (a, b, e = 1e-9) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < e, `${a} is not ${b}`));

test('the stick carries you over the field, and the real room stays where it is', () => {
  const R = new Roam(), align = { x: 0.4, y: 0.1, z: -0.7, yaw: 0.6 }, room = [1.2, 0, -0.5], o = { mid: [0, 0], reach: 10 }, before = applyRigid(align, room); let eye = [0, 0];
  for (let i = 0; i < 144; i++) { R.step(1 / 72, [0, -1], eye, [0, 1], o); const p = applyRigid(R.d, [0, 1.6, 0]); eye = [p[0], p[2]]; } assert.ok(eye[1] > 3.4 && eye[1] < 4.5 && Math.abs(eye[0]) < 1e-9, `${eye}`);
  // Something in the house: into the field and out again it is where it was
  near(applyRigid(R.frame(align), applyRigid(R.d, room)), before);
  const w = R.turn(1, eye); assert.ok(Math.abs(w + Math.PI / 6) < 1e-9); assert.equal(R.turn(1, eye), 0); R.turn(0, eye); assert.ok(R.turn(-1, eye) > 0);
  const p = applyRigid(R.d, [0, 1.6, 0]); near([p[0], p[2]], eye, 1e-6); near(applyRigid(R.frame(align), applyRigid(R.d, room)), before); near(R.home(applyRigid(R.d, room)), room);
});
test('pushing the stick to the right goes to the right of where you look', () => { const R = new Roam(); for (let i = 0; i < 72; i++) R.step(1 / 72, [1, 0], [0, 0], [0, -1], { mid: [0, 0], reach: 10 }); assert.ok(R.d.x > 1 && Math.abs(R.d.z) < 1e-6); });
test('the stick stops at the edge of the field and in front of a man, and lets you back', () => {
  const R = new Roam(), o = { mid: [0, 0], reach: 5 }; R.v = [0, 2]; R.step(1 / 72, [0, -1], [0, 6], [0, 1], o); assert.ok(R.d.z <= 1e-9); R.clear(); R.v = [0, -2]; R.step(1 / 72, [0, -1], [0, 6], [0, -1], o); assert.ok(R.d.z < 0);
  R.clear(); R.v = [0, 2]; R.step(1 / 72, [0, -1], [0, 0], [0, 1], { ...o, block: [[0, 0.8, 0.95]] }); assert.ok(Math.abs(R.d.z) < 1e-9); assert.equal(R.step(1, [0.1, 0.1], [0, 0], [0, 1], o) >= 0, true);
});
test('the recorded movements of the army are whole', async () => {
  globalThis.document ??= undefined; const src = fs.readFileSync(new URL('../js/duel-army.js', import.meta.url), 'utf8'); assert.match(src, /export function readArmy/);
  const b = fs.readFileSync(new URL('../assets/models/army.bin', import.meta.url)); assert.ok(b.length > 2e5 && b.length < 1.2e6);
});
test('only the battlefield can be crossed with the stick', () => { const g = fs.readFileSync(new URL('../js/duel-game.js', import.meta.url), 'utf8'); assert.match(g, /on = running && this\.war && this\.phase === 'fight'/); for (const f of ['asylum', 'heist', 'palace']) for (const n of fs.readdirSync(new URL('../js/', import.meta.url)).filter((x) => x.startsWith(f))) assert.doesNotMatch(fs.readFileSync(new URL(`../js/${n}`, import.meta.url), 'utf8'), /duel-roam/); void invert; });
