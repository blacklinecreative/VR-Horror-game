import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inTheWay } from '../js/geom.js';
import { ERRANDS, GROWS, POTIONS, SIDE, STORY, SHOP, RUNES, FIGURES, RIDDLES, nearestTo, potionOf } from '../js/palace-data.js';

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
test('no two potions share a recipe, and each can be made from what grows here', () => {
  const grown = new Set(Object.values(GROWS).flat());
  for (const [k, P] of Object.entries(POTIONS)) {
    assert.equal(potionOf([...P.of].reverse()), k, `${k} is hidden behind another recipe`);
    for (const q of P.of) assert.ok(grown.has(q), `${q} grows nowhere`);
    assert.equal(nearestTo(P.of).right, P.of.length);
  }
  assert.equal(potionOf(['red']), null);
});
test('every weighing puzzle can be solved, and never with one weight alone', () => {
  const puzzles = steps.filter((s) => s.do === 'weigh'); assert.ok(puzzles.length > 1);
  for (const { left, weights } of puzzles) {
    // Each weight goes next to the lion, into the other pan, or stays on the table
    const ways = (i, d) => (i === weights.length ? +(d === left) : ways(i + 1, d) + ways(i + 1, d + weights[i]) + ways(i + 1, d - weights[i]));
    assert.ok(ways(0, 0) > 0, `${left} from ${weights}`); assert.ok(!weights.includes(left));
  }
});
test('whatever a quest wants used was made or found before', () => {
  for (const { steps: list } of [...STORY, ...SIDE]) {
    const have = new Set();
    for (const s of list) {
      if (s.do === 'make' || s.do === 'fetch' || s.do === 'seek') have.add(s.what);
      if (s.do === 'use' && POTIONS[s.what]) assert.ok(have.has(s.what), `${s.what} is used before it is made`);
    }
  }
});
test('every hall of the story gets its heart back once', () => {
  const hearts = STORY.flatMap((c) => c.steps).filter((s) => s.do === 'heart').map((s) => s.hall);
  assert.equal(new Set(hearts).size, hearts.length); assert.equal(hearts.length, 9);
});

test('everything that is said has a voice', async () => {
  const { script, WHO } = await import('../js/palace-data.js'), { clipOf } = await import('../js/spoken.js'), { VOICES } = await import('../js/voice-list.js'), fs = await import('node:fs'), files = new Set(fs.readdirSync(new URL('../assets/voice/', import.meta.url)));
  const ids = new Map(script().map(([w, t]) => [clipOf(w, t), [w, t]])); assert.ok(ids.size > 90);
  for (const [id, [w, t]] of ids) { assert.ok(VOICES[id] > 0.6, `${w}: ${t}`); assert.ok(files.delete(`${id}.ogg`), id); const pace = t.length / VOICES[id]; assert.ok(pace > 5 && pace < 25, `${w} takes ${VOICES[id]} s for: ${t}`); }
  assert.equal(files.size, 0, `not used: ${[...files]}`); assert.equal(Object.keys(VOICES).length, ids.size); assert.ok(WHO.orsin);
});
