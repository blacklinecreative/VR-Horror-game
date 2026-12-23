// One round in the asylum: feeds the director, then turns what it decides into pictures, sounds and vibration.
import * as THREE from 'three';
import { Director } from './director.js';
import { applyRigid } from './geom.js';
import { HealthBar } from './torch.js';
import { Monster } from './monster.js';

export class Round {
  constructor(app) {
    this.app = app; this.monster = new Monster(app.surfaces); this.health = new HealthBar(); app.asylum.root.add(this.monster.group); app.scene.add(this.health.mesh);
    this.shadow = shadow(); app.asylum.root.add(this.shadow); this.slide = null; this.dim = 1; this.key = null; this.director = null; this.swing = 0; this.flash = 0;
  }

  /** A fresh start: full health, full battery, nothing in the house yet. */
  start(house) { this.director = new Director(house); this.key = this.app.asylum.key; this.monster.hide(); this.shadow.visible = false; this.slide = null; this.dim = 1; const t = this.app.torch; t.battery.charge = 1; t.battery.flat = false; t.on = true; }
  /** Carries on after a pause; starts again only when there is no round for this map. */
  resume(house) { if (!this.director || this.key !== this.app.asylum.key || this.director.dead) this.start(house); this.grace = 1.5; }

  /** Runs only while the asylum is fully showing. Returns true when the player has run out of health. */
  update(dt, seconds) {
    const { app, director: d } = this, inp = app.input, h = inp.head.elements, turn = (x, z) => { const a = app.toHouse([app.headRef[0] + x, 0, app.headRef[2] + z]), o = app.toHouse([app.headRef[0], 0, app.headRef[2]]); return [a[0] - o[0], a[2] - o[2]]; };
    const l = turn(-h[8], -h[10]), eye = app.toHouse(app.headRef); this.grace = Math.max(0, (this.grace || 0) - dt);
    const e = { p: [eye[0], eye[2]], y: eye[1], look: [l[0], -h[9], l[1]], room: app.here()?.id, torch: null };
    if (app.torch.on && inp.point.ok) { const o = app.toHouse(inp.point.origin.toArray()), v = turn(inp.point.dir.x, inp.point.dir.z); e.torch = { p: [o[0], o[2]], y: o[1], dir: [v[0], inp.point.dir.y, v[1]] }; }
    if (app.torch.drain(dt) === 'died') { app.sound.play('dying', null, { gain: 0.5 }); inp.pulse(0.5, 160); app.dirty = true; }
    if (!this.grace) for (const x of d.update(dt, e)) this.happen(x, d);
    app.sound.ambience(0.25 + 0.4 * d.tension);
    this.draw(dt, seconds, d); return d.dead;
  }

  /** Sound position in headset space. */
  place(p, y = 1.2) { return applyRigid(this.app.align, [p[0], y, p[1]]); }

  happen(x, d) {
    const { sound, input } = this.app, at = (name, y, o = {}) => sound.play(name, this.place(x.p, y), { d: x.d, doors: x.doors, ...o }), both = (k, ms) => { input.pulse(k, ms); input.pulse(k, ms, 'menu'); };
    switch (x.type) {
      case 'step': at('step', 0.1, { gain: 0.8, rate: 0.9 + Math.random() * 0.2 }); break;
      case 'breath': at('breath', 1.6, { gain: 0.75, rate: 0.92 + Math.random() * 0.12 }); if (x.d < 1.9 && !x.doors) both(0.18, 90); break; // close behind: a faint tremble in the hands
      case 'noise': at(x.name, x.name === 'steps' ? 0.1 : 1, { gain: x.name === 'whisper' ? 0.8 : 0.6, rate: 0.9 + Math.random() * 0.2 }); break;
      case 'creak': at('creak', 1, { gain: 0.5, rate: 0.85 + Math.random() * 0.3 }); break;
      case 'shadow': this.slide = { a: x.a, b: x.b, to: x.to, t: 0 }; sound.play('whisper', this.place(x.a), { gain: 0.35, d: 2, rate: 0.8 }); break;
      case 'drain': sound.play('whisper', this.place(x.p, 1.6), { gain: 0.7, d: 1.4 }); both(0.3, 120); break;
      case 'scare': if (x.kind === 'hang') { sound.play('chain', this.place(x.p, 2), { gain: 1 }); this.swing = 1; } else sound.play('scream', this.place(x.p, 1.7), { gain: x.kind === 'monster' ? 0.95 : 0.6 }); sound.play('sting', null, { gain: 0.75 }); both(0.9, 350); break;
      case 'hit': sound.play('scream', this.place(x.p, 1.6), { gain: 0.95 }); sound.play('hurt', null, { gain: 0.9 }); both(1, 500); this.flash = 1; break;
      case 'flee': at('moan', 1.6, { d: 2, gain: 0.9 }); both(0.4, 200); break;
      case 'vanish': sound.play('dying', null, { gain: 0.25, rate: 0.7 }); break;
    }
  }

  draw(dt, seconds, d) {
    const { app } = this, t = d.prop || d.monster, m = this.monster;
    this.dim += ((d.dark > 0 ? 0 : 1) - this.dim) * Math.min(1, dt * (d.dark > 0 ? 30 : 5)); app.asylum.dim = app.torch.dim = this.dim; // one smooth dip, never a strobe
    if (!t || (t.kind === 'hang' && !m.poses.hang)) m.hide();
    else {
      m.show(t.pose, t.p, t.dir, t.pose === 'hang' ? t.height : 0);
      if (t.pose === 'hang') { if (t.sprung) { t.fall = Math.min(1, (t.fall || 0) + dt * 5); this.swing *= Math.exp(-dt * 0.9); m.group.rotation.x = 0.13 * this.swing * Math.sin(seconds * 4.2); m.group.rotation.z = 0.07 * this.swing * Math.sin(seconds * 3.3); } m.group.position.y = t.height + 0.55 * (1 - (t.fall || 0) ** 2); }
    }
    const s = this.slide; this.shadow.visible = !!s;
    if (s) {
      s.t += dt / 2.4; if (s.t >= 1) { this.slide = null; this.shadow.visible = false; return; }
      const u = [s.b[0] - s.a[0], s.b[1] - s.a[1]], L = Math.hypot(...u) || 1; let n = [-u[1] / L, u[0] / L]; if ((s.to[0] - s.a[0]) * n[0] + (s.to[1] - s.a[1]) * n[1] < 0) n = [-n[0], -n[1]];
      this.shadow.position.set(s.a[0] + u[0] * s.t + n[0] * 0.02, 1.0, s.a[1] + u[1] * s.t + n[1] * 0.02); this.shadow.rotation.y = Math.atan2(n[0], n[1]); this.shadow.scale.x = u[0] * n[1] - u[1] * n[0] > 0 ? 1 : -1; this.shadow.material.opacity = 0.8 * Math.sin(s.t * Math.PI) ** 0.6;
    }
  }

  /** Every frame, also while paused. */
  strip(dt, seconds, show) {
    const h = this.app.input.head.elements; this.flash = Math.max(0, this.flash - dt * 1.4);
    if (this.director) this.health.update(dt, seconds, this.app.headRef, [-h[8], -h[9], -h[10]], this.director.health, show);
  }
}

/** Somebody's shadow, sliding along a wall. */
function shadow() {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 256; const g = cv.getContext('2d'); g.filter = 'blur(5px)'; g.fillStyle = g.strokeStyle = '#000'; g.lineCap = 'round';
  g.beginPath(); g.ellipse(74, 40, 13, 18, 0.35, 0, 7); g.fill(); g.beginPath(); g.moveTo(66, 58); g.quadraticCurveTo(38, 70, 42, 150); g.lineTo(80, 150); g.quadraticCurveTo(88, 80, 66, 58); g.fill();
  const limb = (w, ...p) => { g.lineWidth = w; g.beginPath(); g.moveTo(...p[0]); for (const k of p.slice(1)) g.lineTo(...k); g.stroke(); };
  limb(9, [74, 76], [98, 112], [104, 158]); limb(5, [104, 158], [110, 178]); limb(5, [104, 158], [101, 180]); limb(9, [50, 78], [34, 118], [44, 162]); limb(5, [44, 162], [40, 182]); limb(13, [68, 148], [82, 196], [74, 246]); limb(13, [52, 148], [42, 198], [22, 242]);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 2.0), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide })); m.renderOrder = 3; m.visible = false; return m;
}
