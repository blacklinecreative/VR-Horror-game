// Loads what a world needs to draw its halls: surfaces, scanned models, skies and paintings.
import * as THREE from 'three';
import { Library, texture } from './models.js';
import { Lit, Mirror } from './lit.js';

export class Scenery {
  constructor(renderer, { surfaces, models, skies, spell }) {
    this.renderer = renderer; this.lit = new Lit(); this.lib = new Library(renderer, this.lit); this.mirror = new Mirror(128); this.spell = spell; const { lit, lib } = this, m = this.materials = {};
    for (const [k, [file, o]] of Object.entries(surfaces)) m[k] = lib.surface(k, file, { spell, ...o });
    m.wax = lit.material({ gloss: 0.4, spell }); m.glass = lit.material({ map: lit.metal, tint: [0.93, 0.95, 0.95], gloss: 1, spell }); m.leaves = lib.surface('leaves', 'leaves', { cutout: true, spell, gloss: 0.5 });
    for (const [k, o] of Object.entries(skies)) { const v = m[`view:${k}`] = lit.view(lit.white, { ...o, spell }); lib.task(async () => { const t = lib.keep(await texture(renderer, `sky/${k}.webp`, { repeat: true, sharp: 1 })); t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true; v.uniforms.map.value = t; }, k); }
    for (const n of models) lib.model(n, { spell });
    this.picture = (name) => { const t = lit.material({ gloss: 0.55, spell, tint: [0.4, 0.36, 0.3] }); texture(renderer, `art/${name}.webp`).then((p) => { lib.keep(p); t.uniforms.map.value = p; t.uniforms.uTint.value.set(1, 1, 1); }).catch(() => {}); return t; };
  }
  /** Hands the shared parts to a set of halls. */
  give(halls) { halls.materials = this.materials; halls.picture = this.picture; return halls; }
  get loaded() { return this.lib.loaded; }
  get part() { return this.lib.part; }
  dispose() { this.lib.dispose(); this.lit.dispose(); }
}
