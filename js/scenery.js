// Loads what a world needs to draw its halls: surfaces, scanned models, skies and paintings.
import * as THREE from 'three';
import { Library, distances, texture } from './models.js';
import { Lit, Mirror } from './lit.js';

/** Sixteen pictures from security cameras, drawn once. */
function monitors() {
  const c = document.createElement('canvas'), n = 128; c.width = c.height = n * 4; const g = c.getContext('2d');
  for (let i = 0; i < 16; i++) {
    const x = (i % 4) * n, y = Math.floor(i / 4) * n, R = (k) => { const s = Math.sin(i * 91.7 + k * 47.3) * 9973; return s - Math.floor(s); }; g.save(); g.beginPath(); g.rect(x, y, n, n); g.clip(); g.translate(x, y); g.fillStyle = '#0d1b22'; g.fillRect(0, 0, n, n);
    const vx = 30 + R(1) * 68, vy = 34 + R(2) * 24, w = 16 + R(3) * 16, h = w * 0.75, P = [[vx - w, vy - h], [vx + w, vy - h], [vx + w, vy + h], [vx - w, vy + h]], O = [[-20, -20], [n + 20, -20], [n + 20, n + 20], [-20, n + 20]];
    ['#1d3440', '#26434f', '#345a66', '#2b4c59'].forEach((f, k) => { const a = P[k], b = P[(k + 1) % 4], d = O[(k + 1) % 4], e = O[k]; g.fillStyle = f; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.lineTo(...d); g.lineTo(...e); g.fill(); }); g.fillStyle = '#182b34'; g.fillRect(vx - w, vy - h, w * 2, h * 2);
    for (let k = 0; k < 3; k++) { const px = 12 + R(9 + k) * 96, s = 9 + R(20 + k) * 15, py = vy + h + s * 1.6; g.fillStyle = '#7fb4bd'; g.fillRect(px - s * 0.3, py - s * 2.4, s * 0.6, s * 1.2); g.fillStyle = '#4c7f8a'; g.fillRect(px - s * 0.4, py - s * 1.2, s * 0.8, s * 1.2); }
    for (let k = 0; k < n; k += 3) { g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(0, k, n, 1); } for (let k = 0; k < 160; k++) { g.fillStyle = `rgba(200,240,250,${R(50 + k) * 0.16})`; g.fillRect(R(300 + k) * n, R(700 + k) * n, 2, 1); }
    g.fillStyle = '#bfeef5'; g.font = '700 9px monospace'; g.fillText(`CAM ${String(i + 1).padStart(2, '0')}`, 7, 14); g.fillStyle = '#ff4a3c'; g.beginPath(); g.arc(n - 12, 11, 3, 0, 7); g.fill(); g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class Scenery {
  constructor(renderer, { surfaces, models, skies, painted = [], spell }) {
    this.renderer = renderer; this.lit = new Lit(); this.lib = new Library(renderer, this.lit); this.mirror = new Mirror(128); this.spell = spell; const { lit, lib } = this, m = this.materials = {};
    for (const [k, [file, o]] of Object.entries(surfaces)) m[k] = lib.surface(k, file, { spell, ...o });
    m.tube = lit.material({ gloss: 0.4, tint: [0.9, 0.96, 1] }); m.tube.uniforms.uGlow.value = 2.4; m.siren = lit.material({ gloss: 1, tint: [0.7, 0.02, 0.02] }); m.siren.uniforms.uGlowCol.value.set(1, 0.05, 0.03); m.screen = lit.material({ map: monitors(), gloss: 0.85 }); m.screen.uniforms.uGlow.value = 1.3; m.wax = lit.material({ gloss: 0.4, spell }); m.glass = lit.material({ map: lit.metal, tint: [0.93, 0.95, 0.95], gloss: 1, spell }); m.leaves = lib.surface('leaves', 'leaves', { cutout: true, spell, gloss: 0.5 });
    for (const [k, o] of Object.entries(skies)) { const v = m[`view:${k}`] = lit.view(lit.white, { ...o, spell }); lib.task(async () => { const t = lib.keep(await texture(renderer, `${o.far ? 'views' : 'sky'}/${k}.webp`, { repeat: true, sharp: o.far ? 2 : 1 })); t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true; v.uniforms.map.value = t; }, k); }
    for (const [k, o] of Object.entries(skies)) if (o.near) { m[`view:${k}`].uniforms.uNear.value = lit.clear; lib.task(async () => { const t = lib.keep(await texture(renderer, `views/${k}_near.webp`, { repeat: true, sharp: 2 })); t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true; m[`view:${k}`].uniforms.uNear.value = t; }, `${k}_near`); }
    for (const [key, u] of [['far', 'uFar'], ['near', 'uFarNear']]) for (const f of new Set(Object.values(skies).map((o) => o[key]).filter(Boolean))) lib.task(async () => { const t = lib.keep(await distances(`views/${f}_far.webp`)); for (const [k, o] of Object.entries(skies)) if (o[key] === f) m[`view:${k}`].uniforms[u].value = t; }, f);
    for (const n of models) lib.model(n, { spell });
    for (const n of painted) { const t = m[`art:${n}`] = lit.material({ gloss: 0.3, spell }); lib.task(async () => { t.uniforms.map.value = lib.keep(await texture(renderer, `art/${n}.webp`)); }, n); }
    this.picture = (name) => { const t = lit.material({ gloss: 0.55, spell, tint: [0.1, 0.08, 0.06] }); texture(renderer, `art/${name}.webp`).then((p) => { lib.keep(p); t.uniforms.map.value = p; t.uniforms.uTint.value.set(1, 1, 1); }).catch(() => {}); return t; };
  }
  /** Hands the shared parts to a set of halls. */
  give(halls) { halls.materials = this.materials; halls.picture = this.picture; return halls; }
  get loaded() { return this.lib.loaded; }
  get part() { return this.lib.part; }
  dispose() { this.lib.dispose(); this.lit.dispose(); }
}
