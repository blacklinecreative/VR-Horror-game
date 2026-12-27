import test from 'node:test';
import assert from 'node:assert/strict';
import { RANKS, honour, odds, orderFrom, rankOf, slots } from '../js/duel-ranks.js';

const total = (l) => l.reduce((a, [, n]) => a + n, 0);

test('honour makes you a leader of 5, then 12, then 15 men', () => {
  assert.equal(rankOf(0), 0); assert.equal(rankOf(RANKS[2].at - 1), 1); assert.equal(rankOf(RANKS[2].at), 2); assert.equal(rankOf(1e6), RANKS.length - 1);
  assert.deepEqual(RANKS.map((r) => r.men), [0, 0, 5, 12, 15]);
  for (let i = 1; i < RANKS.length; i++) { assert.ok(RANKS[i].at > RANKS[i - 1].at); for (const o of RANKS[i - 1].orders) assert.ok(RANKS[i].orders.includes(o)); }
});
test('the sword says which order, and only what the rank allows', () => {
  const all = RANKS[4].orders, few = RANKS[2].orders; assert.equal(orderFrom(1, all), 'follow'); assert.equal(orderFrom(0.6, all), 'archers'); assert.equal(orderFrom(0, all), 'charge'); assert.equal(orderFrom(-0.9, all), 'hold');
  for (let y = -1; y <= 1; y += 0.05) { assert.ok(few.includes(orderFrom(y, few))); assert.equal(orderFrom(y, []), null); }
});
test('nobody stands within reach of your sword, or inside a neighbour', () => {
  for (const kind of ['follow', 'hold']) for (const n of [5, 8, 12, 15]) { const s = slots(kind, n); assert.equal(s.length, n); s.forEach((a, i) => { assert.ok(Math.hypot(...a) > 1.75, `${kind} ${n} ${a}`); s.forEach((b, j) => { if (j > i) assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.8, `${kind} ${n}: ${i} and ${j}`); }); }); }
});
test('a lost battle still earns honour, a won one more', () => {
  const lost = honour({ level: 1, kills: 4 }), won = honour({ level: 1, kills: 4, won: true, captain: true, squad: 6, alive: 5 }); assert.ok(total(lost) > 0); assert.ok(total(won) > 2 * total(lost)); assert.deepEqual(honour({}), []);
});
test('a shield wall is safest, and men fight better near you', () => {
  assert.ok(odds('hold') > odds('charge')); assert.ok(odds('charge', { near: true }) > odds('charge')); for (const level of [0, 1, 2, 3]) { const p = odds('follow', { level }); assert.ok(p > 0.45 && p < 0.93); }
});
