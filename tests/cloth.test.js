import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { blow, KIND } from '../js/duel-moves.js';
const read = (f) => fs.readFileSync(new URL(`../js/${f}`, import.meta.url), 'utf8');
const edge = { kind: 'edge', from: 0.2, to: 1 }, point = { kind: 'point', from: 1, to: 1 };

test('free cloth gives way to a slow blade, and is cut by a quick one', async () => {
  const src = read('duel-cloth.js').match(/export function parts\([\s\S]*?\n/)[0].replace('export ', ''); const parts = new Function(`const clamp = (x, a, b) => Math.max(a, Math.min(b, x)); ${src}; return parts;`)();
  assert.equal(parts({ kind: 'edge', speed: 1, align: 1 }), false); assert.equal(parts({ kind: 'edge', speed: 7, align: 0.9 }), true); assert.equal(parts({ kind: 'edge', speed: 7, align: 0.1 }), false, 'the flat of the blade only pushes it');
  assert.equal(parts({ kind: 'point', speed: 0.5, thrust: true }), false); assert.equal(parts({ kind: 'point', speed: 2.5, thrust: true }), true); assert.equal(parts({ kind: 'blunt', speed: 12 }), false, 'a hammer cuts nothing');
});
test('mail stops a cut that would open cloth, until its rings have burst', () => {
  const hit = { heft: 1.3, part: edge, speed: 7, slide: 2, align: 0.95, bone: 'spine_02' }; assert.equal(blow({ ...hit, kind: KIND.CLOTH }).through, true); assert.equal(blow({ ...hit, kind: KIND.MAIL }).through, false); assert.equal(blow({ ...hit, kind: KIND.MAIL, worn: 1 }).through, true);
  assert.equal(blow({ ...hit, part: point, speed: 5, kind: KIND.MAIL }).through, true, 'a good thrust splits the rings'); assert.equal(blow({ ...hit, part: point, speed: 5, kind: KIND.PLATE }).through, false, 'and slides off plate');
});
test('there is no flesh in cloth that only hangs over somebody', () => {
  const b = read('duel-body.js'); assert.match(b, /if \( ! eye && vKind < 4\.5 && ! over \) \{/); assert.match(b, /p\.kind !== HAIR && !LOOSE\.has\(p\.name\)/, 'and the blade does not take it for the man');
});
