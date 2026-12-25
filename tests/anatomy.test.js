import test from 'node:test';
import assert from 'node:assert/strict';
import { Blood, opened, ORGANS, VESSELS } from '../js/duel-anatomy.js';

const ids = (x) => [...x.vessels, ...x.organs].map((o) => o.id);
/** Seconds until he cannot go on, with these leaks. */
const lasts = (tough, ...flows) => { const b = new Blood(tough); for (const f of flows) b.leak(f, false); let t = 0; while (b.carries > 0 && t < 300) { b.step(1 / 60); t += 1 / 60; } return t; };

test('a stab finds what lies behind the skin', () => {
  assert.ok(ids(opened([0.026, 1.475, 0.20], [1, 0, 0], [0, 0, -1], 0.024, 0.13)).includes('heart'));
  assert.ok(ids(opened([-0.09, 1.52, 0.19], [1, 0, 0], [0, 0, -1], 0.024, 0.10)).includes('lung_r'));
  assert.ok(ids(opened([0, 1.2, 0.18], [1, 0, 0], [0, 0, -1], 0.024, 0.08)).includes('guts'));
  assert.deepEqual(ids(opened([0.026, 1.475, 0.20], [1, 0, 0], [0, 0, -1], 0.024, 0.03)), [], 'a scratch over the heart is only a scratch');
});
test('a deep cut into the front of the thigh opens the artery, a shallow one or one on the outside does not', () => {
  assert.ok(ids(opened([0.08, 0.95, 0.147], [1, 0, 0], [0, 0, -1], 0.08, 0.05)).includes('femoral_l'));
  assert.deepEqual(ids(opened([0.08, 0.95, 0.147], [1, 0, 0], [0, 0, -1], 0.05, 0.008)), []);
  assert.deepEqual(ids(opened([0.232, 0.8, 0.04], [0, 0, 1], [-1, 0, 0], 0.07, 0.04)), []);
});
test('left and right are mirror images', () => { for (const v of VESSELS.filter((o) => o.side === 'l')) { const r = VESSELS.find((o) => o.id === v.id.replace(/_l$/, '_r')); v.line.forEach((p, i) => assert.deepEqual([-p[0], p[1], p[2]], r.line[i])); } });
test('nobody dies of a scratch, a neck is quicker than a thigh, a thigh quicker than a wrist, and the hard ones last longer', () => {
  const of = (id) => VESSELS.find((v) => v.id === id).flow, neck = lasts(0.4, of('carotid_l')), thigh = lasts(0.4, of('femoral_l')), wrist = lasts(0.4, of('radial_l')); assert.ok(neck < thigh && thigh < wrist, `${neck} ${thigh} ${wrist}`); assert.ok(neck > 5 && neck < 15, `${neck}`); assert.ok(thigh > 15 && thigh < 40, `${thigh}`); assert.ok(lasts(0.92, of('femoral_l')) > thigh);
  const b = new Blood(0); b.leak(0.02); for (let i = 0; i < 60 * 300; i++) b.step(1 / 60); assert.ok(b.carries > 0, 'a small wound closes');
});
test('the heart beats faster and weaker as the blood runs out, and stops when he is dead', () => { const b = new Blood(0); b.step(0.01); const calm = b.heart; b.leak(0.05, false); for (let i = 0; i < 500; i++) b.step(1 / 60); assert.ok(b.heart > calm && b.pressure < 1 && b.shock > 0); b.step(0.01, true); assert.equal(b.heart, 0); assert.equal(b.pulse, 0); });
test('every organ lies inside the trunk', () => { for (const o of ORGANS) { assert.ok(o.at[1] > 1.05 && o.at[1] < 1.66, o.id); assert.ok(Math.abs(o.at[0]) + o.r[0] < 0.2, o.id); } });
