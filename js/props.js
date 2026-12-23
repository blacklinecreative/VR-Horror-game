// The things a round is about: vents, patient files and the key. Only draws them; js/goal.js decides what they do.
import * as THREE from 'three';
import { Batch, meshes } from './batch.js';
import { rng } from './geom.js';
import { HIGH } from './places.js';

const W = 0.56, H = 0.4, X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
const tinted = (b, key, rgb) => { const c = b.sets[key].col; for (let i = 0; i < c.length; i++) c[i] *= rgb[i % 3]; };
const finer = (b, k) => { for (const [key, s] of Object.entries(b.sets)) if (key !== 'marks') for (let i = 0; i < s.uv.length; i++) s.uv[i] *= k; };

function halo() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), f = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  f.addColorStop(0, 'rgba(255,255,255,1)'); f.addColorStop(0.18, 'rgba(255,240,205,.5)'); f.addColorStop(1, 'rgba(255,230,180,0)'); g.fillStyle = f; g.fillRect(0, 0, 64, 64);
  g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(31, 6, 2, 52); g.fillRect(6, 31, 52, 2); return new THREE.CanvasTexture(c);
}
function stare() { // two eyes far back in the dark
  const c = document.createElement('canvas'); c.width = 128; c.height = 64; const g = c.getContext('2d');
  for (const x of [43, 85]) { const f = g.createRadialGradient(x, 32, 0, x, 32, 15); f.addColorStop(0, 'rgba(255,238,200,1)'); f.addColorStop(0.22, 'rgba(230,120,60,.75)'); f.addColorStop(1, 'rgba(120,20,8,0)'); g.fillStyle = f; g.fillRect(x - 16, 16, 32, 32); g.fillStyle = '#120202'; g.beginPath(); g.arc(x, 32, 2.6, 0, 7); g.fill(); }
  return new THREE.CanvasTexture(c);
}

function vent(mats, r) {
  const g = new THREE.Group(), hole = new Batch(), grille = new Batch(), planks = [];
  hole.box('leather', [0, 0, 0.004], [W - 0.05, H - 0.05, 0.006], 0, 0.02); hole.mark('drips', [r() * 0.2 - 0.1, -H * 0.62, 0.004], X, Y, 0.5, 0.42, Z); hole.mark('scratch', [0.3, 0.05, 0.004], X, Y, 0.34, 0.34, Z);
  for (const y of [-1, 1]) grille.box('metal', [0, y * (H / 2 - 0.02), 0.018], [W, 0.04, 0.034], 0, 1); for (const x of [-1, 1]) grille.box('metal', [x * (W / 2 - 0.02), 0, 0.018], [0.04, H - 0.08, 0.034], 0, 1);
  for (let i = 0; i < 8; i++) { const y = -H / 2 + 0.065 + i * (H - 0.13) / 7; grille.box('metal', [0, y, 0.02], [W - 0.08, 0.017, 0.022], (r() - 0.5) * 0.05, 0.75 + r() * 0.3); }
  for (const x of [-1, 1]) for (const y of [-1, 1]) grille.tube('metal', [x * (W / 2 - 0.02), y * (H / 2 - 0.02), 0.034], [x * (W / 2 - 0.02), y * (H / 2 - 0.02), 0.041], 0.009, 1.3, 8, true);
  finer(grille, 3); g.add(meshes(hole, mats)); g.grille = meshes(grille, mats); g.add(g.grille);
  for (let i = 0; i < 3; i++) { const b = new Batch(); b.box('wood', [0, 0, 0], [W + 0.14 + r() * 0.08, 0.085, 0.022], 0, 0.85 + r() * 0.3, 2); for (const x of [-1, 1]) for (const y of [-0.018, 0.018]) b.tube('wood', [x * (W / 2 - 0.01), y, 0.011], [x * (W / 2 - 0.01), y, 0.016], 0.006, 0.3, 7, true); const m = meshes(b, mats); m.home = [0, 0.115 - i * 0.115, 0.058 + (i % 2) * 0.004]; m.rotation.z = (i % 2 ? 1 : -1) * (0.05 + r() * 0.1); m.position.set(...m.home); m.visible = false; planks.push(m); g.add(m); }
  g.planks = planks; return g;
}
/** A clipboard with a patient's file on it, hanging from a nail. */
function file(mats) {
  const b = new Batch(); b.box('wood', [0, 0, 0.012], [0.25, 0.35, 0.012], 0, 0.95, 3); b.box('cloth', [0, -0.012, 0.0205], [0.215, 0.295, 0.004], 0, 1.75, 2); b.box('metal', [0, 0.158, 0.026], [0.1, 0.03, 0.016], 0, 1.1); b.tube('metal', [0, 0.2, 0], [0, 0.2, 0.03], 0.004, 1.2, 6, true); b.tube('metal', [0, 0.2, 0.02], [0, 0.165, 0.024], 0.002, 1, 5);
  b.mark('paper', [0, -0.012, 0.024], X, Y, 0.27, 0.32, Z, 1.1); b.mark('splatter', [0.05, -0.08, 0.026], X, Y, 0.16, 0.16, Z); return meshes(b, mats);
}
/** A heavy brass key with a red tag, lying on the floor. */
function brassKey(mats) {
  const b = new Batch(), ring = 0.034, y = 0.008;
  for (let i = 0; i < 18; i++) { const a = i / 18 * 6.2832, c = (i + 1) / 18 * 6.2832; b.tube('metal', [-0.075 + Math.cos(a) * ring, y, Math.sin(a) * ring], [-0.075 + Math.cos(c) * ring, y, Math.sin(c) * ring], 0.0065, 1.5, 8); }
  b.tube('metal', [-0.043, y, 0], [0.095, y, 0], 0.0062, 1.5, 10, true); for (const x of [-0.036, 0.055]) b.tube('metal', [x, y, 0], [x + 0.008, y, 0], 0.0095, 1.5, 10, true);
  for (const [x, l] of [[0.066, 0.034], [0.077, 0.025], [0.088, 0.036]]) b.box('metal', [x, y, l / 2], [0.0075, 0.007, l], 0, 1.7);
  finer(b, 5); tinted(b, 'metal', [1.35, 0.9, 0.36]); b.box('leather', [-0.14, 0.004, 0.02], [0.075, 0.004, 0.04], 0.5, 1.6); tinted(b, 'leather', [2.4, 0.35, 0.3]); return meshes(b, mats);
}

export class Props {
  constructor(surfaces, root) {
    this.mats = surfaces.mats; this.root = root; this.group = new THREE.Group(); root.add(this.group); this.vents = []; this.key = brassKey(this.mats); this.file = file(this.mats);
    this.glint = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); this.glint.renderOrder = 6;
    this.eyes = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.13), new THREE.MeshBasicMaterial({ map: stare(), transparent: true, depthWrite: false, fog: false })); this.eyes.renderOrder = 4;
    // Fills up around whatever is being aimed at
    this.dial = new THREE.Mesh(new THREE.RingGeometry(0.88, 1, 48, 1), new THREE.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: 0.9, depthTest: false, fog: false, side: THREE.DoubleSide })); this.dial.renderOrder = 860;
    this.group.add(this.key, this.file, this.glint, this.eyes, this.dial);
  }
  /** Vents belong to the map; files and key move with the round. */
  build(places) { for (const v of this.vents) { v.traverse((o) => o.geometry?.dispose()); this.group.remove(v); } this.vents = places.vents.map((v, i) => { const g = vent(this.mats, rng(`vent${i}`)); g.position.set(v.p[0], v.y, v.p[1]); g.rotation.y = Math.atan2(v.n[0], v.n[1]); this.group.add(g); return g; }); }

  /** `light(p, y)` = how strongly the torch shines on a point; `seen(room)` = could be in view. */
  update(goal, dt, seconds, eye, light, seen) {
    goal.vents.forEach((v, i) => {
      const g = this.vents[i]; if (!(g.visible = seen(v.room))) return; const m = g.grille, open = v.state === 'open', near = v.state === 'loud' ? 0.3 + 0.7 * (1 - Math.max(0, v.left) / v.total) : 0, k = near * Math.max(0, Math.sin(seconds * 3.1) + 0.55) * (v.done ? 0.35 : 1);
      if (open) { m.position.set(0.05, v.y === HIGH ? -0.24 : -0.13, 0.06); m.rotation.set(0.25, 0, -0.62); } else { m.position.set((Math.random() - 0.5) * 0.012 * k, (Math.random() - 0.5) * 0.012 * k, Math.random() * 0.012 * k); m.rotation.set(0, 0, (Math.random() - 0.5) * 0.045 * k); }
      const nails = v.state === 'nailed' || v.state === 'shut' && v.rest ? 3 : Math.floor(v.done + 1e-6); g.planks.forEach((p, n) => { p.visible = v.state === 'nailed' || n < nails; const t = p.visible ? p.t = Math.min(1, (p.t || 0) + dt * 9) : p.t = 0; p.position.set(p.home[0], p.home[1], p.home[2] + 0.09 * (1 - t)); });
    });
    const a = goal.active; this.eyes.visible = !!a && seen(a.room) && a.left < a.total * 0.6; if (this.eyes.visible) { this.eyes.position.set(a.p[0] + a.n[0] * 0.012, a.y + 0.02, a.p[1] + a.n[1] * 0.012); this.eyes.rotation.y = Math.atan2(a.n[0], a.n[1]); this.eyes.material.opacity = (seconds % 4.7 < 0.16 ? 0 : 1) * Math.min(1, 1.2 * (1 - a.left / (a.total * 0.6))); }
    const k = goal.key, p = goal.page, t = k || p; this.key.visible = !!k && !goal.won && seen(k.room); if (k) { this.key.position.set(k.p[0], 0, k.p[1]); this.key.rotation.y = k.turn; }
    this.file.visible = !!p && seen(p.room); if (p) { this.file.position.set(p.p[0], p.y, p.p[1]); this.file.rotation.y = Math.atan2(p.n[0], p.n[1]); this.file.rotation.z = 0.05 * Math.sin(seconds * 0.7); }
    const shine = t && !goal.won && seen(t.room) ? light(t.p, t.y) : 0; this.glint.visible = shine > 0.02;
    if (shine) { this.glint.position.set(t.p[0] + (t.n ? t.n[0] * 0.05 : 0), t.y + (k ? 0.03 : 0.15), t.p[1] + (t.n ? t.n[1] * 0.05 : 0)); const w = 0.5 + 0.5 * Math.sin(seconds * 2.3) ** 8; this.glint.material.opacity = shine * w * 0.9; this.glint.scale.setScalar(0.1 + 0.16 * w); this.glint.material.rotation = seconds * 0.2; }
    const f = goal.focus; this.dial.visible = !!f; if (f) { const s = f.target; this.dial.position.set(s.p[0] + (s.n ? s.n[0] * 0.08 : 0), s.y + (s.n ? 0 : 0.03), s.p[1] + (s.n ? s.n[1] * 0.08 : 0)); this.dial.scale.setScalar(s.total !== undefined || s.state ? 0.38 : s.n ? 0.25 : 0.15); this.dial.lookAt(this.root.localToWorld(new THREE.Vector3(...eye))); this.dial.geometry.setDrawRange(0, Math.max(1, Math.round(f.part * 48)) * 6); }
  }
}
