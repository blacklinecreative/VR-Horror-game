// One round in the asylum: feeds the director, then turns what it decides into pictures, sounds and vibration.
import * as THREE from 'three';
import { Director } from './director.js';
import { FILES, Goal } from './goal.js';
import { Note } from './note.js';
import { Props } from './props.js';
import { applyRigid } from './geom.js';
import { HealthBar } from './torch.js';
import { Monster } from './monster.js';
import { Score } from './score.js';

export class Round {
  constructor(app, { surfaces, world }) {
    this.app = app; this.monster = new Monster(surfaces); this.health = new HealthBar(); world.root.add(this.monster.group);
    this.shadow = shadow(); this.rope = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 6), new THREE.MeshPhongMaterial({ color: 0x2b2926, specular: 0x222222 })); this.rope.visible = false; world.root.add(this.shadow, this.rope); this.props = new Props(surfaces, world.root); this.note = new Note(); this.extras = [this.health.mesh, ...this.note.meshes]; this.goal = null; this.now = 0; this.slide = null; this.dim = 1; this.key = null; this.director = null; this.swing = 0; this.flash = 0; this.score = new Score(app.sound);
  }

  /** A fresh start: full health, full battery, nothing in the house yet. */
  start(house) { const { places } = this.app.asylum; this.director = new Director(house, Math.random, places.nav); this.goal = new Goal(house, places, this.director); if (this.built !== places) { this.props.build(places); this.built = places; } this.score.reset(); this.note.close(); this.said = false; this.key = this.app.asylum.key; this.monster.hide(); this.shadow.visible = false; this.slide = null; this.dim = 1; const t = this.app.torch; t.battery.charge = 1; t.battery.flat = false; t.on = true; }
  /** Carries on after a pause; starts again only when there is no round for this map. */
  resume(house) { if (!this.director || this.key !== this.app.asylum.key || this.director.dead) this.start(house); this.grace = 1.5; }

  /** Runs only while the asylum is fully showing. Returns 'dead' or 'won' when the round is over. */
  update(dt, seconds) {
    const { app, director: d } = this, inp = app.input, h = inp.head.elements, turn = (x, z) => { const a = app.toHouse([app.headRef[0] + x, 0, app.headRef[2] + z]), o = app.toHouse([app.headRef[0], 0, app.headRef[2]]); return [a[0] - o[0], a[2] - o[2]]; };
    const l = turn(-h[8], -h[10]), eye = app.toHouse(app.headRef); this.grace = Math.max(0, (this.grace || 0) - dt);
    const e = { p: [eye[0], eye[2]], y: eye[1], look: [l[0], -h[9], l[1]], room: app.here()?.id, torch: null, aim: null }; this.now = seconds; this.eye = e;
    if (inp.point.ok) { const o = app.toHouse(inp.point.origin.toArray()), v = turn(inp.point.dir.x, inp.point.dir.z); e.aim = { p: [o[0], o[2]], y: o[1], dir: [v[0], inp.point.dir.y, v[1]] }; if (app.torch.on) e.torch = e.aim; }
    if (this.note.reading) { if (Math.hypot(e.p[0] - this.from[0], e.p[1] - this.from[1]) > 0.8) this.closePage(); this.draw(dt, seconds, d); return null; } // everything waits while reading
    if (!this.said) { this.said = true; this.note.say(this.goal.vents.length ? 'Find the patient files. They lead to the key.' : 'Find the files, then the key.', 7, seconds); }
    if (app.torch.drain(dt) === 'died') { app.sound.play('dying', null, { gain: 0.35 }); app.sound.play('flicker', null, { gain: 0.8 }); inp.pulse(0.5, 160); app.dirty = true; }
    if (!this.grace) { for (const x of d.update(dt, e)) this.happen(x, d); for (const x of this.goal.update(dt, e)) this.happen(x, d); this.touchOff(dt); }
    const R = app.asylum.rooms.get(e.room), lamp = R && [R.lamp.x, R.lamp.z]; if (this.cornerOf !== e.room) { this.cornerOf = e.room; const C = this.director.house.rooms.find((k) => k.id === e.room)?.corners, far = C && [...C].sort((a, b) => Math.hypot(b[0] - e.p[0], b[1] - e.p[1]) - Math.hypot(a[0] - e.p[0], a[1] - e.p[1]))[0]; this.corner = far && lamp ? [far[0] + (lamp[0] - far[0]) * 0.2, far[1] + (lamp[1] - far[1]) * 0.2] : null; }
    this.score.update(dt, { d, e, room: e.room, look: R?.look, lamp: lamp ? this.place(lamp, R.lamp.y) : null, corner: this.corner, key: !!this.goal.key, at: (p, y) => this.place(p, y) }); app.sound.ambience((0.12 + 0.2 * d.tension) * (this.score.quiet > 0 ? 0 : 1));
    const t = this.goal.focus?.target; this.held = t ? 0.6 : Math.max(0, (this.held || 0) - dt); this.aiming = this.held > 0; // the tag would cover what is being aimed at
    this.draw(dt, seconds, d); return this.goal.won ? 'won' : d.dead ? 'dead' : null;
  }

  closePage() { this.note.close(); this.grace = 1; this.app.sound.play('page', null, { gain: 0.5 }); this.score.swell(0.5); if (this.goal.key) this.note.say('The key is on the floor. Listen for it.', 6, this.now); }
  /** A soft buzz that quickens while something is being sealed or picked up; a tremble when a vent nearby is about to give. */
  touchOff(dt) {
    const { input } = this.app, { focus: f, active: a } = this.goal; this.buzz = (this.buzz || 0) - dt; if (this.buzz > 0) return;
    if (f) { input.pulse(0.15 + 0.35 * f.part, 40); this.buzz = 0.3 - 0.2 * f.part; } else if (a && a.left < 8 && a.room === this.eye.room) { input.pulse(0.45, 60); input.pulse(0.45, 60, 'menu'); this.buzz = 0.5; }
  }
  roomName(id) { return this.director.house.rooms.find((r) => r.id === id)?.name || 'next room'; }
  get summary() { const g = this.goal; return `Files found: ${g.read} of ${FILES}. Vents sealed: ${g.sealed}.`; }

  /** Sound position in headset space. */
  place(p, y = 1.2) { return applyRigid(this.app.align, [p[0], y, p[1]]); }

  happen(x, d) {
    const { sound, input } = this.app, at = (name, y, o = {}) => sound.play(name, this.place(x.p, y), { d: x.d, doors: x.doors, ...o }), both = (k, ms) => { input.pulse(k, ms); input.pulse(k, ms, 'menu'); };
    switch (x.type) {
      case 'step': at('step', 0.1, { gain: 0.8, rate: 0.9 + Math.random() * 0.2 }); break;
      case 'breath': at(x.d < 2.7 && !x.doors ? 'near' : 'breath', 1.6, { gain: x.d < 2.7 ? 1 : 0.95, rate: 0.88 + Math.random() * 0.1 }); if (x.d < 1.9 && !x.doors) both(0.18, 90); break; // close behind: a faint tremble in the hands
      case 'noise': { if (d.prop || this.score.quiet > 0) break; const n = this.score.far(this.app.asylum.rooms.get(x.room)?.look) || x.name; at(n, n === 'steps' ? 0.1 : n === 'pipes' ? 2.4 : 1.1, { gain: 1, rate: 0.93 + Math.random() * 0.12 }); break; } // while a fright waits, the house is silent
      case 'creak': at('creak', 1, { gain: 0.6, rate: 0.85 + Math.random() * 0.25 }); break;
      case 'shadow': this.slide = { a: x.a, b: x.b, to: x.to, t: 0 }; sound.play('whisper', this.place(x.a), { gain: 0.35, d: 2, rate: 0.8 }); break;
      case 'drain': sound.play('whisper', this.place(x.p, 1.6), { gain: 0.7, d: 1.4 }); both(0.3, 120); break;
      case 'scare': if (x.kind === 'hang') { sound.play('chain', this.place(x.p, 2), { gain: 1, must: true }); this.swing = 1; } else sound.play('scream', this.place(x.p, 1.7), { gain: x.kind === 'monster' ? 0.95 : 0.7, must: true }); sound.play('sting', null, { gain: 0.8, must: true }); this.score.shock(x.kind === 'hang' ? 4 : 3); both(0.9, 350); break;
      case 'hit': sound.play('scream', this.place(x.p, 1.6), { gain: 0.95, must: true }); sound.play('hurt', null, { gain: 0.9, must: true }); sound.play('sting', null, { gain: 0.5, must: true }); this.score.shock(); both(1, 500); this.flash = 1; break;
      case 'flee': at('flee', 1.6, { d: 1.6, gain: 1, must: true }); this.score.shock(2); both(0.4, 200); break;
      case 'alarm': this.note.say(x.first ? 'A vent is rattling. Find it, stand about 3 feet away and aim at it for 3 seconds.' : `Vent rattling: ${this.roomName(x.room)}`, x.first ? 9 : 5, this.now, '#ffcf8a'); break;
      case 'rattle': at('rattle', x.y, { gain: x.late ? 1 : 0.75, rate: (x.late ? 1.12 : 0.95) + Math.random() * 0.1 }); break;
      case 'nail': sound.play('nail', this.place(x.p, x.y), { gain: 0.7, d: 1, rate: 0.94 + x.n * 0.05 }); input.pulse(0.7, 60); break;
      case 'sealed': this.note.say(x.close ? 'Sealed. Just in time.' : 'Sealed', 3, this.now); both(x.close ? 1 : 0.7, x.close ? 260 : 140); break;
      case 'burst': at('burst', x.y, { gain: 1, must: true }); both(x.here ? 1 : 0.5, 300); this.note.say(`Something got in: ${this.roomName(x.room)}`, 5, this.now, '#ff9a86'); break;
      case 'jingle': at('jingle', 0.05, { gain: 0.5 }); break;
      case 'rustle': at('rustle', x.y, { gain: 0.45 }); break;
      case 'page': sound.play('page', this.place(x.p, x.y), { gain: 0.7, d: 0.8 }); input.pulse(0.6, 80); this.from = [...this.eye.p]; this.note.page(x.text, `File ${x.n} of ${x.of}. Pull the trigger to put it away.`); break;
      case 'key': sound.play('jingle', null, { gain: 1 }); both(0.8, 300); break;
      case 'vanish': sound.play('flicker', this.eye.room && this.app.asylum.rooms.get(this.eye.room) ? this.place([this.app.asylum.rooms.get(this.eye.room).lamp.x, this.app.asylum.rooms.get(this.eye.room).lamp.z], 2.3) : null, { gain: 0.9, d: 1.5 }); break;
    }
  }

  draw(dt, seconds, d) {
    const { app } = this, t = d.prop || d.monster, m = this.monster, e = this.eye;
    if (e) this.props.update(this.goal, dt, seconds, [e.p[0], e.y, e.p[1]], (p, y) => { const T = e.torch; if (!T) return 0; const v = [p[0] - T.p[0], y - T.y, p[1] - T.p[1]], l = Math.hypot(...v) || 1, c = (v[0] * T.dir[0] + v[1] * T.dir[1] + v[2] * T.dir[2]) / l; return Math.max(0, Math.min(1, (c - 0.86) / 0.08)) * Math.max(0, 1 - l / 7); }, (id) => !!app.asylum.rooms.get(id)?.group.visible);
    this.dim += ((d.dark > 0 ? 0 : 1) - this.dim) * Math.min(1, dt * (d.dark > 0 ? 30 : 5)); app.asylum.dim = app.torch.dim = this.dim; // one smooth dip, never a strobe
    if (!t || (t.kind === 'hang' && !m.poses.hang)) m.hide();
    else {
      m.show(t.pose, t.p, t.dir, t.pose === 'hang' ? t.height : 0);
      if (t.pose === 'hang') { if (t.sprung) { t.fall = Math.min(1, (t.fall || 0) + dt * 5); this.swing *= Math.exp(-dt * 0.9); m.group.rotation.x = 0.13 * this.swing * Math.sin(seconds * 4.2); m.group.rotation.z = 0.07 * this.swing * Math.sin(seconds * 3.3); } m.group.position.y = t.height + 0.55 * (1 - (t.fall || 0) ** 2); }
    }
    const top = t?.kind === 'hang' ? app.asylum.topAt(t.p) : 0, y = m.group.position.y, long = top - y; this.rope.visible = !!top && m.group.visible && long > 0.05; if (this.rope.visible) { this.rope.position.set(t.p[0], y + long / 2, t.p[1]); this.rope.scale.y = long; } // up into the dark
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
    if (this.director) this.health.update(dt, seconds, this.app.headRef, [-h[8], -h[9], -h[10]], this.director.health, show && !this.aiming); this.note.update(dt, seconds, this.app.headRef, [-h[8], -h[9], -h[10]], show);
    if (!this.app.world.visible) for (const m of [this.health.mesh, ...this.note.meshes]) { m.visible = false; m.material.opacity = 0; } // the real room appears at once, with nothing left over it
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
