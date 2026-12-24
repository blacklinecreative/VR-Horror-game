import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inTheWay } from '../js/geom.js';
import { ERRANDS, SIDE, STORY, SHOP, RUNES, FIGURES, RIDDLES } from '../js/palace-data.js';

const read = (f) => readFileSync(new URL(`../js/${f}`, import.meta.url), 'utf8');
const kinds = [...read('palace-steps.js').match(/export const KINDS = \{([^}]*)\}/)[1].matchAll(/(\w+):/g)].map((m) => m[1]);
const halls = ['throne', 'library', 'garden', 'kitchen', 'observatory', 'armoury', 'ballroom', 'treasury', 'gallery', 'any'];
const steps = [...STORY.flatMap((c) => c.steps), ...SIDE.flatMap((s) => s.steps), ...ERRANDS.map((e) => e.step)];

test('every palace step is something the game knows how to do', () => {
  for (const s of steps) assert.ok(kinds.includes(s.do), `unknown step ${s.do}`);
});
test('every hall that a quest needs exists', () => {
  for (const q of [...STORY, ...SIDE, ...ERRANDS]) if (q.hall) assert.ok(halls.includes(q.hall), q.hall);
  for (const s of steps) if (s.hall) assert.ok(halls.includes(s.hall), s.hall);
});
test('signs and star pictures only join points they have', () => {
  for (const r of Object.values(RUNES)) for (const q of r) assert.ok(q.every((v) => v >= 0 && v <= 1));
  for (const F of Object.values(FIGURES)) for (const i of F.path) assert.ok(F.at[i], 'missing point');
});
test('a spell is always taught before the story needs it', () => {
  const known = new Set(), need = { book: 'lift', plant: 'mend', burner: 'fire', wisp: 'frost', candle: 'light' };
  for (const s of STORY.flatMap((c) => c.steps)) { if (s.do === 'rune') known.add(s.spell); if (s.do === 'aim' && need[s.what]) assert.ok(known.has(need[s.what]), `${s.what} before ${need[s.what]}`); if (s.do === 'duel') assert.ok(known.has('shield')); }
});
test('riddles have one right answer and the shop sells for whole gold', () => {
  for (const r of Object.values(RIDDLES).flat()) if (r.options) assert.ok(r.options[r.right ?? 0]);
  for (const i of SHOP) assert.ok(Number.isInteger(i.cost) && i.cost > 0);
  assert.equal(new Set(SIDE.map((s) => s.id)).size, SIDE.length);
});
test('nobody stands in front of or right behind a sign that is being drawn', () => {
  const me = [0, 0], sign = [0, -1.15];
  for (const p of [[0, -0.8], [0.1, -1.3], [-0.3, -2], [0.4, -1.15]]) assert.ok(inTheWay(sign, me, p), `${p} blocks it`);
  for (const p of [[1.1, -1.2], [-0.9, -1.8], [0, 1.2], [0.2, -4]]) assert.ok(!inTheWay(sign, me, p), `${p} is fine`);
  assert.ok(!inTheWay(null, me, [0, -1]));
});
