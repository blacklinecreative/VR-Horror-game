import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const js = (f) => readFileSync(new URL(`../js/${f}`, import.meta.url), 'utf8'), has = (f) => existsSync(new URL(`../assets/${f}`, import.meta.url));
for (const file of ['palace-look.js', 'museum-look.js']) test(`every window in ${file} looks out on something that is there`, () => {
  const s = js(file), list = s.match(/export const SKIES = \{(.*)\};/)[1], names = [...list.matchAll(/(\w+): \{([^}]*)\}/g)].map((m) => [m[1], m[2]]); assert.ok(names.length);
  for (const [k, o] of names) {
    const far = o.match(/far: '(\w+)'/)?.[1], near = o.match(/near: '(\w+)'/)?.[1]; assert.ok(has(`${far ? 'views' : 'sky'}/${k}.webp`), `picture of ${k}`);
    if (far) assert.ok(has(`views/${far}_far.webp`), `distances of ${k}`); if (near) assert.ok(has(`views/${k}_near.webp`) && has(`views/${near}_far.webp`), `near layer of ${k}`);
  }
  const used = new Set([...s.replace(list, '').matchAll(/\b(?:view|open|lantern|glass): '(\w+)'/g)].map((m) => m[1])); if (file === 'palace-look.js') used.add('day');
  for (const u of used) assert.ok(names.some(([k]) => k === u), `${u} is used but never loaded`);
});
