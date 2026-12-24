// Every kind of thing there is to do in the palace. A step is made with (game, step) and has update(dt, t, hands), press(action),
// dispose() and `over`. Nothing here is ever placed where the player would have to reach over furniture or touch a wall.
import * as THREE from 'three';
import { dist } from './geom.js';
import { ART } from './art.js';
import { COLOURS } from './dragon.js';
import { face, Shade, SPELLS } from './magic.js';
import { texture } from './models.js';
import { crown } from './people.js';
import { FIGURES, NAMES, RIDDLES, RUNES } from './palace-data.js';
import { Dusty, INGREDIENTS } from './palace-props.js';

const V = (p) => new THREE.Vector3(...p), pick = (a) => a[Math.floor(Math.random() * a.length)], mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), rand = (a, b) => a + Math.random() * (b - a);
const shuffled = (a) => a.map((v) => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);

class Step {
  constructor(G, step) { this.G = G; this.S = G.stage; this.step = step; this.over = false; this.mine = []; this.aims = []; this.room = this.S.room; if (step.text && step.do !== 'read') G.tell(step.text); }
  /** Puts something in the hall, lit like everything else in it. */
  put(g, p, y) { g.position.set(p[0], y, p[1]); this.S.adopt(g); this.S.set.add(g); this.mine.push(g); if (g.userData.materials) this.S.shine(g.userData.materials, p, y); g.userData.air = this.S.halls.rooms.get(this.room)?.air; return g; }
  aim(t) { const a = this.S.add(t); this.aims.push(a); return a; }
  take(g) { this.S.set.remove(g); this.mine = this.mine.filter((k) => k !== g); }
  done() { this.over = true; }
  update() {} press() { return false; }
  /** The hall this is happening in went away (a new map, or a swap): the step starts again. */
  get lost() { return !this.S.halls.rooms.has(this.room); }
  dispose() { for (const g of this.mine) this.S.set.remove(g); for (const a of this.aims) this.S.remove(a); this.mine = []; }
}

/** Finding the wand: the very first thing. */
class TakeWand extends Step {
  constructor(G, s) { super(G, s); const p = this.S.front(0.9, -0.15); this.at = p; G.wandAt = { p, spin: 0 }; this.aim({ p: () => this.at, r: 0.16, title: 'A wand', line: 'hold the trigger', hold: 0.9, run: () => { G.wandAt = null; G.save.wand = true; G.keep(); this.S.sparks.emit(p, 60, { colour: [1, 0.8, 0.4], speed: 1, size: 0.05 }); this.S.play('wake', null, { gain: 0.5 }); this.done(); } }); }
}

const WHAT = {
  statue: { spell: 'light', hold: 2.2 },
  candle: { title: 'Candle', spell: 'light', hold: 0.9, model: 'wooden_candlestick', size: 0.3, y: [1.05, 1.85], sound: 'fire', after: (st, o) => { const q = o.g.position, top = o.g.userData.half?.[1] || 0.15; st.S.lamps.push(o.lamp = [q.x, q.y + top + 0.022, q.z, 0.05]); } },
  burner: { title: 'Lamp', spell: 'fire', hold: 1.3, model: 'vintage_oil_lamp', size: 0.26, y: [1.05, 1.6], sound: 'fire', after: (st, o) => { const q = o.g.position; st.S.lamps.push(o.lamp = [q.x, q.y + 0.05, q.z, 0.07]); } },
  book: { title: 'Runaway book', spell: 'lift', hold: 1.5, model: 'book_encyclopedia_set_01', size: 0.24, y: [1.1, 1.95], move: 0.55, sound: 'page', gone: true }, plant: { title: 'Withered plant', spell: 'mend', hold: 1.9, model: 'potted_plant_04', size: 0.34, y: [0.95, 1.5], sound: 'sparkle', tint: [0.42, 0.28, 0.14] }, clock: { title: 'Stopped clock', spell: 'mend', hold: 1.7, model: 'mantel_clock_01', size: 0.28, y: [1.1, 1.8], sound: 'tick' },
  butterfly: { title: 'Butterfly', spell: 'light', hold: 1.1, make: (st) => st.G.props.butterfly(pick([[1, 0.55, 0.1], [0.25, 0.55, 1], [0.95, 0.85, 0.2], [0.85, 0.3, 0.75], [0.3, 0.85, 0.55]])), y: [1, 1.9], move: 0.32, r: 0.09, flap: true, sound: 'glass' }, star: { title: 'Fallen star', spell: 'lift', hold: 1.3, orb: [0.75, 0.88, 1], y: [0.9, 2.1], move: 0.75, r: 0.09, sound: 'glass', gone: true }, wisp: { title: 'Ember wisp', spell: 'frost', hold: 1.4, orb: [1, 0.3, 0.06], y: [1, 1.9], move: 0.4, r: 0.1, sound: 'frost', gone: true, sparks: [1, 0.35, 0.08] },
};
/** Point at things and hold: lighting, mending, catching, counting. */
class AimAt extends Step {
  constructor(G, s) {
    super(G, s); const w = this.w = WHAT[s.what], { S } = this; this.left = s.n; this.list = [];
    if (s.what === 'statue') { const a = G.actor('orsin'); a.stand(null, 1); this.aim({ p: () => a.chest(), r: 0.3, title: 'Grey as stone', line: 'hold the trigger', hold: w.hold, colour: SPELLS.light.colour, run: () => { a.warm(); S.play('sparkle', a.chest()); S.play('wake', a.chest(), { gain: 0.4 }); this.done(); } }); return; }
    const at = S.spots(s.n, { gap: w.move ? 0.45 : 0.4, furniture: false, apart: 0.7 }); at.forEach((p, i) => {
      const y = rand(...w.y), o = { p: [p[0], y, p[1]], to: null, seed: i * 1.7, wild: s.wild || 1 }; o.g = this.put(w.model ? S.things.make(w.model, w.size, { tint: w.tint, own: !!w.tint }) : w.make ? w.make(this) : new THREE.Group(), p, y); o.g.rotation.y = Math.random() * 6; if (w.orb) S.orbs.list.push(o.orb = [p[0], y, p[1], 0.05, ...w.orb]);
      o.aim = this.aim({ p: () => o.p, r: w.r || 0.14, title: w.title, line: `${SPELLS[w.spell].name}`, hold: w.hold / G.power, colour: SPELLS[w.spell].colour, spell: w.spell, run: () => this.got(o) }); this.list.push(o);
    });
  }
  got(o) {
    const { S, w, G } = this; this.left--; o.ok = true; S.sparks.emit(o.p, 34, { colour: SPELLS[w.spell].colour, speed: 0.8, size: 0.045 }); S.play(w.sound, o.p, { gain: 0.7, rate: rand(0.95, 1.1) }); S.play('bell', o.p, { gain: 0.35, rate: 1 + (this.step.n - this.left) * 0.09 }); G.app.input.pulse(0.6, 60); w.after?.(this, o); if (w.tint) o.g.userData.materials.forEach((m) => { o.heal = m; m.uniforms.uTint.value.set(1, 1, 1); });
    if (!this.left) { this.end = S.t + 0.9; } else G.tell(`${this.left} left`, 1.6);
  }
  update(dt, t) {
    const { S, w } = this; if (this.step.what === 'statue') return;
    for (const o of this.list) {
      if (o.ok && w.gone) { o.fly = (o.fly || 0) + dt; o.p = [o.p[0], o.p[1] + dt * (0.6 + o.fly * 3), o.p[2]]; if (o.fly > 1.1) { this.take(o.g); if (o.orb) { S.orbs.list = S.orbs.list.filter((k) => k !== o.orb); o.orb = null; } } }
      else if (w.move && !o.ok) { // wander from place to place, quicker while being caught
        if (!o.to || d3(o.p, o.to) < 0.12) { const [q] = S.spots(1, { room: this.room, from: [o.p[0], o.p[2]], min: 0.5, max: 2.6, furniture: false, seen: true }); o.to = [q[0], rand(...w.y), q[1]]; } const was = [...o.p], L = d3(o.p, o.to) || 1, v = w.move * o.wild * (o.aim.part > 0.02 ? 1.25 - o.aim.part * 0.9 : 0.8) * dt; o.p = o.p.map((k, i) => k + (o.to[i] - k) / L * Math.min(L, v)); const near = [o.p[0] - S.eye[0], o.p[2] - S.eye[2]], nd = Math.hypot(...near) || 1; if (nd < 0.95) { o.p[0] += near[0] / nd * dt * 1.2; o.p[2] += near[1] / nd * dt * 1.2; if (nd < 0.6) o.to = null; } o.p = S.inside(o.p, was, this.room); if (o.to) o.yaw = Math.atan2(o.to[0] - o.p[0], o.to[2] - o.p[2]); let a = (o.yaw - o.g.rotation.y) % 6.2832; if (a > 3.1416) a -= 6.2832; if (a < -3.1416) a += 6.2832; o.g.rotation.y += a * Math.min(1, dt * 3);
        if (w.sparks && Math.random() < dt * 14) S.sparks.emit(o.p, 1, { colour: w.sparks, speed: 0.12, size: 0.03, life: 0.7, fall: -0.4 }); }
      const y = o.p[1] + Math.sin(t * 1.4 + o.seed) * 0.03; o.g.position.set(o.p[0], y, o.p[2]); if (o.lamp) { o.lamp[1] = y + (o.g.userData.half?.[1] || 0.1) * (w === WHAT.burner ? 0.35 : 1) + 0.022; } if (o.orb) { o.orb[0] = o.p[0]; o.orb[1] = y; o.orb[2] = o.p[2]; o.orb[3] = 0.05 * (1 - (o.fly || 0) * 0.6); } if (this.step.what === 'book') o.g.rotation.z = Math.sin(t * 9 + o.seed) * 0.16; if (w.flap) o.g.userData.wings.forEach((k) => { k.rotation.z = (o.ok ? 0.5 + 0.4 * Math.sin(t * 3) : 0.55 + 0.75 * Math.sin(t * 15 + o.seed)) * k.scale.x; });
      if (o.ok && o.heal && Math.random() < dt * 3) S.sparks.emit(o.p, 1, { colour: [0.5, 1, 0.5], speed: 0.1, spread: 0.12, size: 0.025, fall: -0.1 });
    }
    if (this.end && t > this.end) this.done();
  }
  dispose() { super.dispose(); for (const o of this.list || []) { if (o.orb) this.S.orbs.list = this.S.orbs.list.filter((k) => k !== o.orb); if (o.lamp) this.S.lamps = this.S.lamps.filter((k) => k !== o.lamp); } }
}

class Talk extends Step {
  constructor(G, s) { super(G, s); this.end = 0; const a = this.a = G.actor(s.boss ? 'grey' : s.who); if (s.freed) { G.freed(); } if (s.crowned) G.crowned = true; if (!s.boss) a.stand(s.arrive ? 'arrive' : null); else if (!s.freed) a.stand(null); for (const [w] of s.lines) if (w !== s.who && (w === 'orsin' || w === 'isolde')) G.actor(w).stand(null); this.S.speech.clear(); this.S.speech.say(s.lines.map(([w, t]) => [G.voice(w), t]), true, () => { this.done(); }); }
  press(a) { return a === 'trigger' && this.S.speech.next(this.S.t); }
  dispose() { super.dispose(); if (!this.over) this.S.speech.clear(); }
}
class Read extends Step { constructor(G, s) { super(G, s); this.S.ask({ title: s.title, text: s.text, options: ['Fold it up'], size: 0.86, pick: () => { this.done(); } }); this.S.recite('aldric', s.text); } dispose() { super.dispose(); this.S.board.close(); this.S.recite(); } }

/** Getting to the right hall: through the house when there is somewhere to walk, otherwise with the Wayfinder. */
class Go extends Step {
  constructor(G, s) { super(G, s); this.since = this.S.t; this.start = this.S.room; this.from = this.S.entry?.look; this.any = s.hall === 'any'; if (!this.here()) G.tell(this.any ? 'Walk to another hall. Follow the golden sparks.' : `Find the ${G.hallName(s.hall)}. Follow the golden sparks.`, 7); }
  get wants() { return this.any ? null : this.step.hall; }
  dispose() { super.dispose(); this.S.halls.urgent = false; }
  here() { const e = this.S.entry; return !!e && (this.any ? this.S.room !== this.start || this.moved : e.look === this.step.hall); }
  get lost() { return false; }
  update(dt, t) {
    const { S, G } = this; if (G.fade > 0.3) return; if (this.here()) { this.inside = (this.inside || 0) + dt; if (this.inside > 0.5) this.done(); return; } this.inside = 0;
    let goal = null; for (const [id, e] of S.halls.rooms) { if (id === S.room || (!this.any && e.look !== this.step.hall)) continue; const r = S.route({ room: id, entry: e }); if (r && (!goal || r.d < goal.d)) goal = { room: id, entry: e, d: r.d }; }
    if (!this.any) S.halls.hurry(this.step.hall); if (goal) { S.trail(dt, goal); this.waited = 0; } else this.waited = (this.waited || 0) + dt;
    const alone = S.house.rooms.length < 2 || ![...S.halls.rooms.keys()].some((id) => id !== S.room && S.route({ room: id, entry: S.halls.rooms.get(id) }));
    if (!this.orb && (alone || this.waited > 14 || t - this.since > 45)) this.offer();
    if (this.orb) { const p = this.orbAt; this.orb.position.y = p[1] + Math.sin(t * 1.3) * 0.03; this.orb.rotation.y = t * 0.6; if (Math.random() < dt * 8) S.sparks.emit(p, 1, { colour: [1, 0.8, 0.4], speed: 0.08, spread: 0.14, size: 0.025, life: 1.3, fall: -0.08 }); if (S.room !== this.orbRoom) { this.take(this.orb); this.orb = null; S.remove(this.orbAim); this.waited = 0; this.since = t; } }
  }
  /** The Keeper's compass turns the hall you are standing in into the one you need. */
  offer() { const { S, G } = this, p = S.front(1.05, -0.2); this.orbAt = p; this.orbRoom = S.room; this.orb = this.put(S.things.make('seadogs_compass', 0.2), [p[0], p[2]], p[1]); const look = this.any ? pick(Object.keys(G.halls).filter((k) => k !== S.entry.look && G.save.awake.includes(k))) || 'throne' : this.step.hall; this.orbAim = this.aim({ p: () => this.orbAt, r: 0.14, title: 'The Wayfinder', line: `Travel to the ${G.hallName(look)}`, hold: 1.2, run: () => { this.take(this.orb); this.orb = null; this.moved = this.any; G.travel(look); } }); G.tell('No door leads there. Use the Wayfinder: hold the trigger on the compass.', 7); }
}

/** Drawing in the air: runes and constellations. */
class Trace extends Step {
  constructor(G, s) {
    super(G, s); const { S } = this, rune = s.do === 'rune', F = rune ? { at: RUNES[s.spell], path: RUNES[s.spell].map((_, i) => i), name: SPELLS[s.spell].name } : FIGURES[s.which]; this.rune = rune; this.F = F; const far = rune ? 1.15 : 1.75, c = this.c = S.front(far, rune ? -0.02 : 0.12), D = dist([c[0], c[2]], S.p), w = rune ? 0.62 : 1.35 * Math.min(1, D / 1.6), h = rune ? 0.62 : w * 0.78, holder = new THREE.Object3D(); holder.position.set(...c); face(holder, [S.eye[0], c[1], S.eye[2]]); this.q = holder.quaternion.clone(); this.n = new THREE.Vector3(0, 0, 1).applyQuaternion(this.q); S.sign = [c[0], c[2]]; // everyone steps out of the way of it
    this.at = F.at.map(([x, y]) => V([(x - 0.5) * w, (y - 0.5) * h, 0]).applyQuaternion(this.q).add(V(c)).toArray()); this.colour = rune ? SPELLS[s.spell].colour : [0.7, 0.85, 1]; this.i = 0; this.demo = rune ? 1.6 : 0.6 * F.path.length + 1; this.full = this.demo; this.idle = 0; this.orbs = this.at.map((p) => { const o = [...p, 0.028, ...this.colour]; S.orbs.list.push(o); return o; });
    if (rune) G.tell(`The sign for ${F.name}. Hold the trigger and draw through the lights in order.`, 8, '#e6d4ff'); this.tip = null;
  }
  hit() { const { ray } = this.S; if (!ray) return null; const d = V(ray.d), k = d.dot(this.n); if (Math.abs(k) < 0.05) return null; const t = V(this.c).sub(V(ray.o)).dot(this.n) / k; return t > 0 && t < 6 ? V(ray.o).addScaledVector(d, t).toArray() : null; }
  update(dt, t, { held }) {
    const { S, G, F } = this, P = F.path, near = this.rune ? 0.075 : 0.13, C = this.colour, lines = []; if (this.fin) { this.fin += dt; const k = Math.min(1, this.fin); for (let i = 1; i < P.length; i++) lines.push([this.at[P[i - 1]], this.at[P[i]], 0.005 + 0.006 * Math.sin(Math.PI * k), C.map((v) => v * (1.4 - k * 0.4))]); S.lines.set(lines); if (this.fin > 1.5) this.done(); return; }
    if (this.demo > 0) { this.demo -= dt; const part = (1 - this.demo / this.full) * (P.length - 1) * 1.15; for (let i = 1; i < P.length; i++) { const k = Math.min(1, part - i + 1); if (k > 0) lines.push([this.at[P[i - 1]], mix(this.at[P[i - 1]], this.at[P[i]], k), 0.004, C.map((v) => v * 0.7)]); } S.lines.set(lines); return; }
    const p = this.hit(); this.idle += dt; const on = held && p; if (!on) this.drag = false; else if (d3(p, this.at[P[this.i]]) < near * 1.3) this.drag = true;
    if (this.drag && this.i + 1 < P.length && d3(p, this.at[P[this.i + 1]]) < near) { this.i++; this.idle = 0; S.sparks.emit(this.at[P[this.i]], 14, { colour: C, speed: 0.4, size: 0.03 }); S.play(this.rune ? 'glass' : 'bell', this.at[P[this.i]], { gain: 0.5, rate: [1, 1.125, 1.25, 1.5, 1.667, 2, 2.25, 2.5, 3][this.i % 9] }); G.app.input.pulse(0.5, 40); if (this.i === P.length - 1) { this.fin = 0.01; S.play('done', null, { gain: 0.6 }); this.at.forEach((q) => S.sparks.emit(q, 12, { colour: C, speed: 0.6, size: 0.04 })); if (this.rune) G.learn(this.step.spell); else G.tell(`${F.name}!`, 3); return; } }
    if (this.drag && Math.random() < dt * 30) S.sparks.emit(p, 1, { colour: C, speed: 0.05, spread: 0.01, size: 0.025, life: 0.6 });
    for (let i = 1; i < P.length; i++) if (i <= this.i) lines.push([this.at[P[i - 1]], this.at[P[i]], 0.0055, C]); else if (this.rune) lines.push([this.at[P[i - 1]], this.at[P[i]], 0.0014, C.map((v) => v * 0.3)]); if (this.drag) lines.push([this.at[P[this.i]], p, 0.004, C]); else if (p) lines.push([p, [p[0], p[1] + 0.012, p[2]], 0.006, [1, 1, 1]]);
    S.lines.set(lines); const next = P[Math.min(P.length - 1, this.drag ? this.i + 1 : this.i)]; this.orbs.forEach((o, i) => { const hint = i === next && (this.rune || !this.drag || this.idle > 4); o[3] = 0.028 * (hint ? 1.6 + 0.5 * Math.sin(t * 6) : 1); });
  }
  dispose() { super.dispose(); this.S.sign = null; this.S.lines.set([]); this.S.orbs.list = this.S.orbs.list.filter((o) => !this.orbs.includes(o)); }
}

/** Sweeping the wand for something hidden. It ticks like a Geiger counter that has been told a joke. */
class Seek extends Step {
  constructor(G, s) { super(G, s); this.left = s.n; this.tick = 0; this.hide(); }
  hide() { const { S } = this, pages = [...S.halls.places.pages, ...S.halls.places.keys].filter((p) => p.room === this.room && dist(p.p, S.p) > 0.9), k = pages.length ? pick(pages) : null, p = k ? [k.p[0] + (k.n?.[0] || 0) * 0.14, k.p[1] + (k.n?.[1] || 0) * 0.14] : S.spots(1, { room: this.room })[0]; this.at = [p[0], k ? Math.max(0.25, k.y) : 1.1, p[1]]; this.found = 0; this.g = null; this.warm = 0; }
  make() { const { S, G } = this, w = this.step.what; const g = w === 'egg' ? G.props.egg() : w === 'letter' ? G.props.letter() : S.things.make('vintage_pocket_watch', 0.12); this.g = this.put(g, [this.at[0], this.at[2]], this.at[1]); if (G.props.all) S.shine(G.props.all, [this.at[0], this.at[2]], 1.2); S.sparks.emit(this.at, 40, { colour: [1, 0.85, 0.5], speed: 0.6 }); S.play('sparkle', this.at); this.aim({ p: () => this.at, r: 0.13, title: { egg: 'A warm egg', letter: 'A letter', watch: 'A pocket watch' }[w], line: 'Lift', hold: 1.1, colour: SPELLS.lift.colour, spell: 'lift', run: () => { this.gone = 0.01; S.play('harp', this.at, { rate: 1.5 }); G.app.input.pulse(0.7, 80); } }); }
  update(dt, t) {
    const { S, G } = this; if (this.gone) { this.gone += dt * 1.2; const h = S.ray ? S.ray.o : S.eye; this.g.position.set(...mix(this.at, h, Math.min(1, this.gone) ** 2)); this.g.scale.setScalar(Math.max(0.01, 1 - this.gone)); if (this.gone >= 1) { this.gone = 0; this.take(this.g); if (--this.left) this.hide(); else this.done(); } return; }
    if (this.g) { this.g.position.y = this.at[1] + Math.sin(t * 2) * 0.02; this.g.rotation.y = t; return; }
    if (!S.ray) return; const v = this.at.map((k, i) => k - S.ray.o[i]), L = Math.hypot(...v), a = Math.acos(Math.max(-1, Math.min(1, v.reduce((n, k, i) => n + k * S.ray.d[i], 0) / L))), heat = Math.max(0, 1 - a / 1.5) ** 1.6; this.warm = heat; this.tick -= dt; if (this.tick <= 0) { this.tick = 0.9 - 0.82 * heat; S.play('tick', null, { gain: 0.15 + 0.4 * heat, rate: 0.7 + heat * 0.9 }); G.app.input.pulse(0.08 + 0.5 * heat * heat, 18); }
    this.found = a < 0.14 + 0.05 / Math.max(0.5, L) && S.open(S.p, mix([this.at[0], this.at[2]], S.p, 0.15)) ? this.found + dt : Math.max(0, this.found - dt); if (this.found > 0.55) this.make();
  }
}
/** The stone cat. It only moves when nobody looks. */
class Cat extends Step {
  constructor(G, s) { super(G, s); this.left = s.n; this.g = this.put(this.S.things.make('concrete_cat_statue', 0.42), [0, 0], 0); this.hop(); this.aim({ p: () => [this.p[0], 0.22, this.p[1]], r: 0.2, title: 'The stone cat', line: 'hold still...', hold: 0.9, keep: true, run: (a) => this.got(a) }); }
  hop() { const { S } = this; this.room = S.room; const back = S.spots(8, { room: S.room, gap: 0.32, min: 1 }); back.sort((a, b) => this.seen(a) - this.seen(b)); this.p = back[0]; this.g.position.set(this.p[0], this.g.userData.half?.[1] || 0.2, this.p[1]); this.g.rotation.y = Math.atan2(S.p[0] - this.p[0], S.p[1] - this.p[1]); S.shine(this.g.userData.materials || [], this.p, 0.3); this.met = false; }
  seen(p) { const { S } = this, d = [p[0] - S.p[0], p[1] - S.p[1]], L = Math.hypot(...d) || 1; return (d[0] * S.ahead[0] + d[1] * S.ahead[1]) / L; }
  got() { this.left--; this.S.play('purr', [this.p[0], 0.2, this.p[1]]); this.S.sparks.emit([this.p[0], 0.4, this.p[1]], 20, { colour: [1, 0.8, 0.5] }); if (!this.left) return this.done(); this.G.tell(['It definitely moved. Look away.', 'One more. Look away...', 'Two left. Look away.'][this.left === 1 ? 1 : this.left === 2 ? 2 : 0], 4); this.away = true; this.aims[0].live = false; }
  update() { if (this.away && this.seen(this.p) < 0.25) { this.away = false; this.hop(); this.aims[0].live = true; this.S.play('page', [this.p[0], 0.2, this.p[1]], { gain: 0.3 }); } }
}

/** Lights on the floor to step on. */
class Path extends Step {
  constructor(G, s) { super(G, s); this.i = 0; this.next(); this.beat = 0; }
  next() { const { S } = this, from = this.cur || S.p, list = S.spots(6, { room: this.room, gap: 0.42, from, min: 0.65, max: 1.7, apart: 0.2 }).filter((p) => dist(p, from) > 0.4); const ok = list.find((p) => [0.25, 0.5, 0.75].every((t) => S.gap([from[0] + (p[0] - from[0]) * t, from[1] + (p[1] - from[1]) * t]) > 0.2)) || list[0] || S.spots(1, { room: this.room, gap: 0.3, min: 0.5 })[0]; this.cur = ok; }
  update(dt, t) {
    const { S, G } = this, p = this.cur, r = 0.2 + 0.02 * Math.sin(t * 5), C = this.step.dance ? [1, 0.55, 0.85] : [0.5, 1, 0.6], lines = [], n = 18; for (const k of [1, 0.62]) for (let i = 0; i < n; i++) { const a = i / n * 6.2832 + t * (k === 1 ? 0.5 : -0.8), b = a + 6.2832 / n * 0.8; lines.push([[p[0] + Math.cos(a) * r * k, 0.015, p[1] + Math.sin(a) * r * k], [p[0] + Math.cos(b) * r * k, 0.015, p[1] + Math.sin(b) * r * k], 0.005, C]); } S.lines.set(lines); if (Math.random() < dt * 22) { const a = Math.random() * 6.28; S.sparks.emit([p[0] + Math.cos(a) * r, 0.03, p[1] + Math.sin(a) * r], 1, { colour: C, speed: 0.03, spread: 0.01, size: 0.028, life: 1.3, fall: -0.3 }); }
    if (this.step.dance) { this.beat += dt; if (this.beat > 0.62) { this.beat = 0; this.bar = ((this.bar || 0) + 1) % 3; S.play(this.bar ? 'pizz' : 'harp', null, { gain: this.bar ? 0.16 : 0.24, rate: this.bar ? [1.5, 2, 1.68][this.i % 3] : [1, 1.33, 1.12][this.i % 3] }); } }
    if (dist(S.p, p) < 0.3) { this.i++; S.sparks.emit([p[0], 0.1, p[1]], 34, { colour: C, speed: 0.6, v: [0, 1, 0], fall: 0.6 }); S.play('harp', [p[0], 0.3, p[1]], { rate: [1, 1.125, 1.25, 1.5, 1.667, 2][this.i % 6], gain: 0.7 }); G.app.input.pulse(0.4, 50); if (this.i >= this.step.n) { S.play('done', null, { gain: 0.6 }); this.done(); } else this.next(); }
  }
  dispose() { super.dispose(); this.S.lines.set([]); }
}

const TONES = [[1, [1, 0.25, 0.25]], [1.125, [1, 0.7, 0.15]], [1.25, [0.3, 0.95, 0.4]], [1.5, [0.25, 0.6, 1]], [1.667, [0.8, 0.35, 1]]];
class Melody extends Step {
  constructor(G, s) {
    super(G, s); const { S } = this; this.tune = Array.from({ length: s.start + s.rounds - 1 }, (_, i) => 0); for (let i = 0, k = Math.floor(Math.random() * 5); i < this.tune.length; i++) { this.tune[i] = k; k = (k + pick([1, 1, 2, 3, 4])) % 5; } this.round = 0; this.bells = TONES.map(([rate, c], i) => { const a = (i - 2) * 0.36, base = S.front(1.35, -0.12), dx = base[0] - S.p[0], dz = base[2] - S.p[1], cs = Math.cos(a), sn = Math.sin(a); let q = [S.p[0] + dx * cs - dz * sn, S.p[1] + dx * sn + dz * cs]; for (let k = 0; k < 8 && !S.open(S.p, [q[0] + (q[0] - S.p[0]) * 0.1, q[1] + (q[1] - S.p[1]) * 0.1]); k++) q = [q[0] + (S.p[0] - q[0]) * 0.12, q[1] + (S.p[1] - q[1]) * 0.12]; const y = base[1] + 0.05 * Math.cos(a * 3), g = this.put(G.props.bell(c), q, y), b = { g, c, rate, p: [q[0], y, q[1]], ring: 0 }; S.shine([g.userData.glow, G.props.m.gold], q, y); b.aim = this.aim({ p: b.p, r: 0.1, title: '', tap: true, colour: c }); return b; }); this.play(1.2);
  }
  get length() { return this.step.start + this.round; }
  play(wait = 0.8) { this.listen = true; this.i = -1; this.at = this.S.t + wait; this.input = 0; }
  strike(b, gain = 0.8) { b.ring = 1; this.S.play('glass', b.p, { rate: b.rate, gain }); this.S.sparks.emit(b.p, 8, { colour: b.c, speed: 0.3, size: 0.03 }); }
  update(dt, t) { for (const b of this.bells) { b.ring = Math.max(0, b.ring - dt * 1.5); b.g.userData.glow.uniforms.uGlow.value = 0.12 + b.ring * 1.6; b.g.rotation.z = Math.sin(t * 16) * 0.12 * b.ring; } if (this.fin) { if (t > this.fin) this.done(); return; } if (this.listen && t > this.at) { if (++this.i >= this.length) { this.listen = false; this.G.tell('Your turn', 1.6); } else { this.strike(this.bells[this.tune[this.i]]); this.at = t + 0.62; } } }
  press(a) {
    if (a !== 'trigger' || this.listen || this.fin) return false; const b = this.bells.find((k) => k.aim === this.S.best); if (!b) return false; this.strike(b); this.G.app.input.pulse(0.4, 40); if (this.bells[this.tune[this.input]] !== b) { this.S.play('wrong', null, { gain: 0.4 }); this.G.tell('Not quite. Listen again.', 2.4); this.play(1.3); return true; }
    if (++this.input >= this.length) { this.round++; if (this.round >= this.step.rounds) { this.fin = this.S.t + 1.2; this.S.play('done', null, { gain: 0.7, delay: 0.4 }); } else { this.G.tell(['Lovely.', 'Yes! Longer now.', 'That is the one!'][this.round % 3], 2); this.play(1.5); } } return true;
  }
}

class Brew extends Step {
  constructor(G, s) {
    super(G, s); const { S } = this, kinds = Object.keys(INGREDIENTS); this.recipe = s.recipe || Array.from({ length: s.random }, () => pick(kinds)); this.i = 0; this.words = this.recipe.map((k) => INGREDIENTS[k][0]); const c = S.front(1.25, 0), p = [c[0], c[2]], y = this.y = S.solids.some((q) => q.length && S.gap(p) < 0.1) ? 1.25 : 0.82; this.pot = this.put(G.props.cauldron(), p, y); this.at = [p[0], y + 0.08, p[1]]; S.shine([...G.props.all, G.props.soup], p, 1); this.bottles = [];
    const need = [...new Set([...this.recipe, ...shuffled(kinds)])].slice(0, 5); S.spots(need.length, { gap: 0.4, furniture: false, apart: 0.55, min: 0.8, max: 3, avoid: [p] }).forEach((q, i) => { const kind = need[i], h = rand(1.1, 1.65), home = [q[0], h, q[1]], b = { kind, home, p: [...home], g: this.put(G.props.bottle(kind), q, h) }; b.aim = this.aim({ p: () => b.p, r: 0.1, title: INGREDIENTS[kind][0], line: 'Lift', hold: 0.35, colour: INGREDIENTS[kind][1], spell: 'lift', keep: true, run: () => { if (!this.carry) { this.carry = b; b.aim.live = false; S.play('bubble', b.p, { gain: 0.4 }); } } }); this.bottles.push(b); });
    this.look = this.aim({ p: this.at, r: 0.24, title: s.name, line: this.words.join(', '), tap: true, low: true, colour: [0.5, 1, 0.6] }); S.ask({ title: s.name, text: `${this.words.map((w, i) => `${i + 1}. ${w}`).join('\n')}\nIn that order, says the book. Then stir.`, options: ['Got it'], pick: () => {} });
  }
  update(dt, t, { held }) {
    const { S, G } = this, soup = G.props.soup.uniforms; this.pot.position.y = this.y + Math.sin(t * 1.1) * 0.01; if (Math.random() < dt * 5) S.sparks.emit([this.at[0] + rand(-0.1, 0.1), this.at[1], this.at[2] + rand(-0.1, 0.1)], 1, { colour: soup.uGlowCol.value.toArray().map((v) => v * 0.3), speed: 0.03, size: 0.05, life: 1.2, fall: -0.35 }); this.bub = (this.bub || 0) - dt; if (this.bub < 0) { this.bub = rand(1.4, 2.6); S.play('bubble', this.at, { gain: 0.3 }); }
    for (const b of this.bottles) { if (b === this.carry) { if (S.ray) { const q = S.ray.o.map((v, i) => v + S.ray.d[i] * 0.85); b.p = mix(b.p, q, Math.min(1, dt * 10)); } } else if (b.drop) { b.drop += dt * 2.2; const k = Math.min(1, b.drop); b.p = mix(b.from, this.at, k); b.p[1] += Math.sin(Math.PI * k) * 0.22; if (k >= 1) this.into(b); } else b.p = mix(b.p, b.home, Math.min(1, dt * 3)); b.g.position.set(b.p[0], b.p[1] + Math.sin(t * 1.5 + b.home[0] * 9) * 0.02, b.p[2]); b.g.rotation.z = b.drop ? b.drop * 2.4 : 0.1 * Math.sin(t + b.home[2]); b.g.rotation.y = t * 0.4; }
    if (this.carry && !held) { const b = this.carry; this.carry = null; b.aim.live = true; const r = S.ray, v = r && this.at.map((k, i) => k - r.o[i]), along = v && v.reduce((n, k, i) => n + k * r.d[i], 0), off = v && Math.hypot(...v.map((k, i) => k - r.d[i] * along)); if (d3(b.p, this.at) < 0.45 || (along > 0 && off < 0.32)) { b.drop = 0.01; b.from = [...b.p]; b.aim.live = false; } }
  }
  into(b) {
    const { S, G } = this; b.drop = 0; b.p = [b.home[0], b.home[1] + 0.3, b.home[2]]; b.aim.live = true; const c = INGREDIENTS[b.kind][1]; S.play('splash', this.at); S.sparks.emit(this.at, 40, { colour: c, speed: 0.7, v: [0, 1.1, 0], fall: 2, size: 0.04 }); G.app.input.pulse(0.6, 70); const soup = G.props.soup.uniforms;
    if (b.kind !== this.recipe[this.i]) { this.i = 0; S.play('wrong', this.at); S.sparks.emit(this.at, 60, { colour: [0.25, 0.25, 0.28], speed: 0.5, v: [0, 0.8, 0], size: 0.12, life: 1.6 }); soup.uGlowCol.value.set(0.4, 0.4, 0.4); G.tell(`Poof! Start again: ${this.words.join(', ')}.`, 5); return; }
    this.i++; soup.uGlowCol.value.set(...c).multiplyScalar(2); if (this.i === this.recipe.length) { S.remove(this.look); this.bottles.forEach((k) => { S.remove(k.aim); }); G.tell('Now stir. Hold the trigger on the cauldron.', 5); this.aim({ p: this.at, r: 0.24, title: 'Stir', line: '', hold: 3.2, colour: [1, 0.85, 0.4], on: (dt) => { if (Math.random() < dt * 40) { const a = S.t * 6; S.sparks.emit([this.at[0] + Math.cos(a) * 0.12, this.at[1], this.at[2] + Math.sin(a) * 0.12], 1, { colour: [1, 0.85, 0.4], speed: 0.1, v: [0, 0.5, 0], size: 0.04 }); } }, run: () => { S.play('done', null, { gain: 0.7 }); S.sparks.emit(this.at, 110, { colour: [1, 0.8, 0.4], speed: 1.4, v: [0, 1.4, 0], fall: 1.6, size: 0.05 }); G.tell(`${this.step.name}. It smells of adventure.`, 4); this.done(); } }); } else G.tell(`Good. ${this.i} of ${this.recipe.length}`, 2);
  }
}

class Hatch extends Step {
  constructor(G, s) { super(G, s); const { S } = this, c = S.front(1.05, -0.22); this.at = c; this.g = this.put(G.props.egg(), [c[0], c[2]], c[1]); S.shine(G.props.all, [c[0], c[2]], c[1]); G.tell('Warm the egg with Fire. Hold the trigger. Keep going!', 7); this.said = 0; this.aim({ p: () => this.at, r: 0.17, title: 'The dragon egg', line: 'Fire', hold: 7, colour: SPELLS.fire.colour, spell: 'fire', keep: true, on: (dt, part) => { this.part = Math.max(this.part || 0, part); this.busy = S.t; }, run: () => this.out() }); }
  update(dt, t) { const p = this.part || 0, u = this.g.userData.glow.uniforms; this.aims[0].part = Math.max(this.aims[0].part, p - 0.02); u.uGlowCol.value.set(1, 0.4, 0.1); u.uGlow.value = p * p * 2.2 * (0.8 + 0.2 * Math.sin(t * 7)); this.g.rotation.z = Math.sin(t * 24) * 0.09 * p * (Math.sin(t * 2.3) > 0 ? 1 : 0.1); if (Math.floor(p * 5) > this.said) { this.said = Math.floor(p * 5); this.S.play('crack', this.at); this.S.play(this.said > 2 ? 'chirp' : 'crack', this.at, { gain: 0.6, rate: 1.3 }); this.S.sparks.emit(this.at, 20, { colour: [1, 0.6, 0.2], speed: 0.6 }); this.G.app.input.pulse(0.7, 90); } }
  out() { const { S, G } = this; this.g.userData.glow.uniforms.uGlow.value = 0; S.play('crack', this.at, { gain: 1 }); S.play('chirp', this.at, { rate: 1.2, delay: 0.25 }); S.sparks.emit(this.at, 160, { colour: [1, 0.7, 0.3], speed: 1.8, size: 0.05, fall: 1 }); G.save.dragon = { colour: 'emerald', name: 'Little one', grow: 0 }; G.hatch(this.at); G.keep(); this.done(); }
}
class Choose extends Step {
  constructor(G, s) { super(G, s); const colour = s.set === 'colour', keys = colour ? Object.keys(COLOURS) : NAMES; this.keys = keys; this.colour = colour; this.S.ask({ title: colour ? 'What colour is it?' : 'It needs a name', text: colour ? 'Its scales are still soft. Point, and it changes.' : '', options: colour ? keys.map((k) => COLOURS[k].name) : keys, cols: colour ? 1 : 2, size: 0.7, pick: (i) => { G.save.dragon[s.set] = keys[i]; G.dragon.dye(G.save.dragon.colour); G.dragon.joy = 2; this.S.play('chirp', null, { gain: 0.7 }); if (!colour) G.tell(`Welcome to the world, ${keys[i]}.`, 5); G.keep(); this.done(); } }); }
  update() { const h = this.S.board.hover; if (this.colour && h >= 0) this.G.dragon.dye(this.keys[h]); }
  dispose() { super.dispose(); this.S.board.close(); }
}
class Riddle extends Step {
  constructor(G, s) { super(G, s); this.list = s.which ? [RIDDLES[s.which]] : shuffled(RIDDLES.list).slice(0, s.n); this.i = 0; this.ask(); }
  ask() { const r = this.list[this.i]; this.S.recite(this.step.which ? 'lock' : 'portrait', r.ask); this.S.ask({ title: 'A riddle', text: r.ask, options: r.options, pick: (i) => { if (i !== r.right) { this.S.play('wrong'); this.S.board.set(`${r.ask}\nNo. Try again.`); return true; } this.S.play('done', null, { gain: 0.6 }); this.next = this.S.t + 0.9; this.G.tell('Correct!', 2); } }); }
  update(dt, t) { if (this.next && t > this.next) { this.next = 0; if (++this.i < this.list.length) this.ask(); else this.done(); } }
  dispose() { super.dispose(); this.S.board.close(); this.S.recite(); }
}

/** Turning mirrors until the light reaches the heart stone. */
class Mirrors extends Step {
  constructor(G, s) {
    super(G, s); const { S } = this, want = s.n + 2; let best = null; for (let k = 0; k < 14; k++) { const q = S.spots(want, { gap: 0.4, furniture: false, apart: 0.75, min: 0.85, max: 4 }); let bad = 0; for (let i = 1; i < q.length; i++) { if (!S.open(q[i - 1], q[i])) bad += 3; if (dist(q[i - 1], q[i]) < 0.6) bad++; } if (!best || bad < best.bad) best = { q, bad }; if (!bad) break; }
    this.nodes = best.q.map((p, i) => ({ p: [p[0], rand(1.05, 1.75), p[1]], i })); const N = this.nodes, last = want - 1; this.last = last; S.shine([...G.props.all, ...(G.props.ruby ? [G.props.ruby] : [])], best.q[1], 1.4);
    N.forEach((n, i) => { n.g = this.put(i === 0 ? G.props.lantern() : i === last ? G.props.heart() : G.props.mirror(), [n.p[0], n.p[2]], n.p[1]); if (i > 0 && i < last) { const others = shuffled(N.map((_, k) => k).filter((k) => k !== i && k !== i + 1 && k !== 0 && k !== last && S.open([n.p[0], n.p[2]], [N[k].p[0], N[k].p[2]]))).slice(0, 2); n.to = [i + 1, ...others.map((k) => k)]; for (let k = n.to.length; k < 4; k++) { const a = Math.random() * 6.283; n.to.push([n.p[0] + Math.cos(a) * 0.9, n.p[1] + rand(-0.5, 0.5), n.p[2] + Math.sin(a) * 0.9]); } n.to = shuffled(n.to); n.k = Math.floor(Math.random() * n.to.length); if (n.to[n.k] === i + 1) n.k = (n.k + 1) % n.to.length; n.aim = this.aim({ p: n.p, r: 0.15, title: 'Mirror', line: 'hold to turn', hold: 0.45, keep: true, colour: [1, 0.9, 0.6], run: () => { n.k = (n.k + 1) % n.to.length; S.play('clunk', n.p, { gain: 0.35, rate: 1.8 }); G.app.input.pulse(0.4, 40); } }); } });
  }
  update(dt, t) {
    const { S, nodes: N } = this, lines = [], seen = new Set([0]); let at = N[1], from = N[0].p, win = false; lines.push([N[0].p, N[1].p, 0.006, [1, 0.8, 0.4]]); for (const n of N) n.lit = null;
    while (at && !seen.has(at.i)) { seen.add(at.i); if (at.i === this.last) { win = true; break; } const o = at.to[at.k], q = Array.isArray(o) ? o : N[o].p; at.lit = { from, to: q }; lines.push([at.p, q, 0.006, Array.isArray(o) ? [0.5, 0.36, 0.16] : [1, 0.8, 0.4]]); if (Math.random() < dt * 8) S.sparks.emit(mix(at.p, q, Math.random()), 1, { colour: [1, 0.8, 0.4], speed: 0.03, spread: 0.01, size: 0.02 }); from = at.p; at = Array.isArray(o) ? null : N[o]; } S.lines.set(lines);
    for (const n of N) if (n.to) { const o = n.to[n.k], q = V(Array.isArray(o) ? o : N[o].p), p = V(n.p), a = q.sub(p).normalize(), b = V(n.lit ? n.lit.from : N[Math.max(0, n.i - 1)].p).sub(p).normalize(), nrm = a.add(b); if (nrm.length() < 0.05) nrm.set(0, 1, 0.01); const h = new THREE.Object3D(); h.position.copy(p); face(h, p.clone().add(nrm).toArray()); n.g.quaternion.slerp(h.quaternion, Math.min(1, dt * 7)); }
    N[0].g.rotation.y = t; const e = N[this.last].g; e.rotation.y = t * 0.8; this.G.props.ruby.uniforms.uGlow.value = win ? 3 + Math.sin(t * 9) : 0.35; if (win && !this.fin) { this.fin = t + 1.7; S.play('done', null, { gain: 0.7 }); S.play('sparkle', N[this.last].p); S.sparks.emit(N[this.last].p, 80, { colour: [1, 0.3, 0.3], speed: 1.2 }); this.aims.forEach((a) => { a.live = false; }); } if (this.fin && t > this.fin) this.done();
  }
  dispose() { super.dispose(); this.S.lines.set([]); }
}

class CrownPiece extends Step {
  constructor(G, s) { super(G, s); const { S } = this, c = S.front(1.1, -0.1), gold = crown(null, { lit: S.lit }); gold.scale.setScalar(1.15); this.at = c; this.g = this.put(gold, [c[0], c[2]], c[1]); const mats = []; gold.traverse((o) => { if (o.material) mats.push(o.material); }); S.shine(mats, [c[0], c[2]], c[1]); this.aim({ p: () => this.at, r: 0.15, title: ['First piece', 'Second piece', 'Last piece'][s.part - 1], line: 'The Crown of Hours', hold: 1.4, colour: SPELLS.lift.colour, spell: 'lift', run: () => { G.save.crown = s.part; G.keep(); S.play('fanfare', null, { gain: 0.5 }); S.sparks.emit(c, 90, { colour: [1, 0.8, 0.3], speed: 1.2 }); this.done(); } }); }
  update(dt, t) { this.g.rotation.y = t * 0.8; this.g.position.y = this.at[1] + Math.sin(t * 1.6) * 0.03; if (Math.random() < dt * 14) this.S.sparks.emit(this.at, 1, { colour: [1, 0.8, 0.35], speed: 0.1, spread: 0.16, size: 0.025, fall: -0.1 }); }
}

class Paint extends Step {
  constructor(G, s) { super(G, s); this.queue = s.random ? shuffled(Object.keys(ART)).slice(0, s.random) : [...s.art]; this.next(); }
  next() {
    const { S, G } = this, name = this.queue.shift(); this.name = name; this.d?.dispose(); if (this.g) this.take(this.g); const pic = S.lit.white, d = this.d = new Dusty(pic, ART[name].a); texture(S.app.renderer, `art/${name}.webp`).then((t) => { this.pic = t; d.u.map.value = t; }).catch(() => {}); const c = S.front(1.3, -0.05); this.c = c; const g = d.group; this.put(g, [c[0], c[2]], c[1]); face(g, [S.eye[0], c[1], S.eye[2]]); this.g = g;
    const frame = S.lib.models.get('fancy_picture_frame_01'); if (!this.frame) { this.frame = G.props.shape('frame', (s) => { const p = 1; for (const [a, b] of [[[-p, -p], [p, -p]], [[p, -p], [p, p]], [[p, p], [-p, p]], [[-p, p], [-p, -p]]]) { s.tube('gold', [a[0] * 0.5, a[1] * 0.5, 0], [b[0] * 0.5, b[1] * 0.5, 0], 0.03, 0.03, { seg: 8 }); s.tube('gold', [a[0] * 0.53, a[1] * 0.53, 0.01], [b[0] * 0.53, b[1] * 0.53, 0.01], 0.014, 0.014, { seg: 6 }); } }); void frame; } this.frame.scale.set(d.w + 0.03, d.h + 0.03, 1); g.add(this.frame); S.adopt(this.frame); S.shine(G.props.all, [c[0], c[2]], c[1]); this.q = g.quaternion.clone().invert(); this.n = new THREE.Vector3(0, 0, 1).applyQuaternion(g.quaternion); this.fin = 0;
  }
  update(dt, t, { held }) {
    const { S, d } = this; if (this.fin) { d.u.uDone.value = Math.min(1, d.u.uDone.value + dt * 0.8); if (t > this.fin) { if (this.queue.length) this.next(); else { if (this.step.queen) this.S.sparks.emit(this.c, 120, { colour: [1, 0.8, 0.5], speed: 1.4 }); this.done(); } } return; }
    if (!held || !S.ray || !this.pic) return; const D = V(S.ray.d), k = D.dot(this.n); if (Math.abs(k) < 0.05) return; const u = V(this.c).sub(V(S.ray.o)).dot(this.n) / k; if (u < 0) return; const p = V(S.ray.o).addScaledVector(D, u), l = p.clone().sub(V(this.c)).applyQuaternion(this.q), x = l.x / d.w + 0.5, y = l.y / d.h + 0.5; if (x < -0.05 || x > 1.05 || y < -0.05 || y > 1.05) return; S.sound.keep('hum', 0.05, 1.5); if (Math.random() < dt * 40) S.sparks.emit(p.toArray(), 1, { colour: [0.5, 0.44, 0.34], speed: 0.2, spread: 0.05, size: 0.03, fall: 0.6 }); this.G.app.input.pulse(0.1, 12); this.wait = (this.wait || 0) + dt; if (this.wait < 0.03) return; const n = d.brush(x, y); this.wait = 0; if (n > 0.86) { this.fin = t + (this.step.queen ? 2.2 : 3.4); S.play('done', null, { gain: 0.6 }); this.G.tell(ART[this.name].t.split(',').slice(0, -1).join(','), 4.5); }
  }
  dispose() { super.dispose(); this.d?.dispose(); this.pic?.dispose(); }
}

class Wake extends Step { constructor(G, s) { super(G, s); G.wake(s.hall, s.grand); this.end = this.S.t + (s.grand ? 7 : 5); } update(dt, t) { if (t > this.end) this.done(); } get lost() { return false; } }
class Grey extends Step { constructor(G, s) { super(G, s); G.sleep(s.hall); this.S.play('grey', null, { gain: 0.8 }); this.done(); } }

// ---------- duels ----------

const EYES = { plain: [0.85, 0.92, 1], pale: [0.25, 0.55, 1], ember: [1, 0.25, 0.08] }, WEAK = { plain: null, pale: 'fire', ember: 'frost' };
/** Shades that keep their distance, glow before they strike, and can always be stopped by standing still behind a shield. */
class Duel extends Step {
  constructor(G, s) { super(G, s); this.waves = s.random ? [[{ kind: 'plain' }, { kind: pick(['plain', 'pale']) }], [{ kind: 'pale' }, { kind: G.save.spells.includes('frost') ? 'ember' : 'plain' }]] : s.waves; this.w = -1; this.foes = []; this.bolts = []; G.hearts = G.maxHearts; G.fighting = this; this.pause = this.S.t + 1.4; this.calm = Math.max(0.55, 1 - 0.12 * (G.losses || 0)); G.showHearts(); }
  spawn() {
    const { S, G } = this; this.w++; const list = this.waves[this.w]; S.play('grey', null, { gain: 0.7 }); S.spots(list.length, { gap: 0.5, furniture: false, apart: 1, min: 1.5, max: 3.6 }).forEach((p, i) => {
      const o = list[i], king = o.kind === 'king', sh = king ? G.actor('grey').shade : new Shade(), f = { ...o, king, sh, hp: (o.hp || 2.2) * this.calm, p: [p[0], king ? 0 : 0.62, p[1]], to: null, ready: S.t + rand(2.2, 4.5) + i * 1.1, look: king ? 'plain' : o.kind, on: true }; f.full = f.hp; if (king) f.p = [...G.actor('grey').p]; else S.set.add(sh.group); sh.show = king ? 1 : 0; f.aim = this.aim({ p: () => [f.p[0], f.p[1] + (king ? 1.25 : 0.72), f.p[2]], r: king ? 0.34 : 0.24, title: '', hold: 1e9, colour: [1, 0.8, 0.4], on: (dt) => this.strike(f, dt) }); this.foes.push(f);
    });
  }
  strike(f, dt) { const { G, S } = this, spell = G.spell, weak = WEAK[f.look], k = !weak ? (spell === 'light' ? 1.15 : 1) : weak === spell ? 1.5 : 0.16; f.aim.colour = SPELLS[spell].colour; f.hp -= dt * k * G.power; f.sh.hurt = Math.min(1, f.sh.hurt + dt * (k > 0.5 ? 6 : 1.5)); if (spell === 'frost' && k > 1) f.sh.ice = 0.4; f.aim.part = 0; f.show = 1 - f.hp / f.full; if (k < 0.5 && S.t > (this.nag || 0)) { this.nag = S.t + 5; G.tell(`It shrugs off ${SPELLS[spell].name}. Press A for another spell.`, 3); } if (f.hp <= 0 && f.on) this.down(f); }
  hurt(f, n) { if (!f.on) return; f.hp -= n; f.sh.hurt = 1; if (f.hp <= 0) this.down(f); }
  down(f) { const { S } = this; f.on = false; S.remove(f.aim); const c = this.S.where(f.aim); S.sparks.emit(c, f.king ? 200 : 90, { colour: [1, 0.85, 0.5], speed: 1.2, v: [0, 0.6, 0], size: 0.05, life: 1.6 }); S.play('boom', c, { gain: 0.5, rate: 1.4 }); S.play('sparkle', c); this.G.app.input.pulse(0.8, 120); }
  shoot(f) { const c = this.S.where(f.aim); this.bolts.push({ p: c, f, v: 1.5, age: 0 }); this.S.play('zap', c, { gain: 0.6, rate: 0.7 }); }
  update(dt, t) {
    const { S, G, bolts } = this; for (const f of this.foes) { const { sh } = f;
      if (f.shift && f.on && t > (f.turnAt || (f.turnAt = t + 7))) { f.turnAt = t + 8; f.look = f.look === 'pale' ? 'ember' : 'pale'; if (f.look === 'ember' && !G.save.spells.includes('frost')) f.look = 'pale'; S.play('grey', f.p, { gain: 0.5, rate: 1.4 }); }
      if (f.on && sh.ice <= 0) { if (!f.to || d3(f.p, f.to) < 0.1) { const [q] = S.spots(1, { room: this.room, gap: 0.5, furniture: false, from: S.p, min: 1.4, max: 3.4 }); f.to = [q[0], f.king ? 0 : rand(0.45, 0.8), q[1]]; } const L = d3(f.p, f.to) || 1, v = (f.king ? 0.22 : 0.36) * dt; f.p = f.p.map((k, i) => k + (f.to[i] - k) / L * Math.min(L, v));
        const near = dist([f.p[0], f.p[2]], S.p); if (near < 1.1) { const a = [f.p[0] - S.p[0], f.p[2] - S.p[1]], n = Math.hypot(...a) || 1; f.p[0] += a[0] / n * dt * 0.6; f.p[2] += a[1] / n * dt * 0.6; }
        if (t > f.ready && G.running) { f.charge = (f.charge || 0) + dt / (1.5 / Math.min(1.25, 1 / this.calm)); if (!f.told) { f.told = true; S.play('hum', this.S.where(f.aim), { gain: 0.3, rate: 2.2 }); } if (f.charge > 1) { f.charge = 0; f.told = false; this.shoot(f); if (f.king && Math.random() < 0.45) f.again = t + 0.55; f.ready = t + rand(3.2, 5.4) / (f.king ? 1.35 : 1) + this.foes.filter((k) => k.on).length * 0.5; } } if (f.again && t > f.again) { f.again = 0; this.shoot(f); } }
      sh.p = [f.p[0], f.p[1] + Math.sin(t * 1.3 + f.full) * 0.05, f.p[2]]; sh.fire = 0; sh.update(dt, t, f.on ? 0.9 : f.king ? 0 : -1.3, S.eye); const c = f.charge || 0, e = EYES[f.look]; sh.eye.color.setRGB(...e.map((v) => v * (0.8 + c * 1.2))); sh.group.children[1]?.scale.setScalar(1 + c * 1.1); sh.group.children[2]?.scale.setScalar(1 + c * 1.1); if (c > 0.05 && Math.random() < dt * 40) { const o = this.S.where(f.aim); S.sparks.emit(o, 1, { colour: e.map((v) => v * 0.8), speed: 0.4, spread: 0.35, size: 0.04, life: 0.5, goal: o }); } }
    const chest = [S.eye[0], S.eye[1] - 0.2, S.eye[2]]; for (const b of [...bolts]) { b.age += dt; const to = b.back ? this.S.where(b.f.aim) : chest, L = d3(b.p, to) || 1, step = Math.min(L, (b.back ? 4 : b.v) * dt); b.p = b.p.map((k, i) => k + (to[i] - k) / L * step); S.sparks.emit(b.p, 2, { colour: b.back ? [0.7, 0.55, 1] : [0.42, 0.48, 0.62], speed: 0.12, spread: 0.05, size: 0.075, life: 0.45 }); if (b.back) { if (L < 0.15 || !b.f.on) { bolts.splice(bolts.indexOf(b), 1); this.hurt(b.f, 0.8); } continue; } if (L < 0.62 && G.shielding) { b.back = true; b.f.on || bolts.splice(bolts.indexOf(b), 1); G.blocked(); continue; } if (L < 0.22) { bolts.splice(bolts.indexOf(b), 1); this.ouch(); } }
    if (this.over) return; if (!this.foes.some((f) => f.on) && t > this.pause) { if (this.foes.length && !this.cleared) { this.cleared = true; this.pause = t + 1.5; bolts.length = 0; if (this.w + 1 >= this.waves.length) S.play('done', null, { gain: 0.6 }); return; } this.cleared = false; this.sweep(); if (this.w + 1 < this.waves.length) this.spawn(); else { G.losses = 0; this.done(); } }
  }
  ouch() { const { G, S } = this; G.hearts--; G.hitAt = S.t; S.play('boom', null, { gain: 0.7 }); G.app.input.pulse(1, 260); G.showHearts(); if (G.hearts <= 0) { G.losses = (G.losses || 0) + 1; G.fail('The Grey pushes you back. Take a breath, and try again.'); } }
  sweep() { for (const f of this.foes) { this.S.remove(f.aim); if (!f.king) { this.S.set.remove(f.sh.group); f.sh.dispose(); } else this.G.actor('grey').p = [...f.p]; } this.foes = []; }
  dispose() { this.sweep(); super.dispose(); if (this.G.fighting === this) this.G.fighting = null; this.G.showHearts(); }
}
/** Shield practice. */
class Block extends Step {
  constructor(G, s) { super(G, s); this.left = s.n; this.wait = this.S.t + 2.5; this.bolt = null; G.actor('bramble').stand(null); }
  update(dt, t) { const { S, G } = this, a = G.actor('bramble'); if (!this.bolt && t > this.wait) { this.bolt = { p: a.chest() }; S.play('zap', this.bolt.p, { gain: 0.5 }); } const b = this.bolt; if (!b) return; const to = [S.eye[0], S.eye[1] - 0.2, S.eye[2]], L = d3(b.p, to); b.p = b.p.map((k, i) => k + (to[i] - k) / L * Math.min(L, dt * 1.05)); S.sparks.emit(b.p, 2, { colour: [1, 0.75, 0.35], speed: 0.1, spread: 0.04, size: 0.07, life: 0.4 }); if (L < 0.62 && G.shielding) { this.bolt = null; this.wait = t + 1.3; G.blocked(); if (!--this.left) this.done(); else G.tell(['Last one!', 'Two more.', 'Three more.'][this.left - 1] || 'Good!', 1.6); } else if (L < 0.2) { this.bolt = null; this.wait = t + 1.6; S.play('wrong'); G.tell('Hold the grip to raise the shield.', 3); } }
}
class Clash extends Step {
  constructor(G, s) { super(G, s); this.m = 0.3; const a = this.a = G.actor('grey'); this.push = this.S.t + 3; this.aim({ p: () => a.chest(), r: 0.5, title: '', hold: 1e9, keep: true, colour: SPELLS.light.colour }); }
  update(dt, t, { held }) { const { S, G, a } = this, k = held && S.best === this.aims[0]; if (t > this.push) { this.push = t + rand(1.8, 2.8); this.m -= 0.1; S.play('zap', a.chest(), { rate: 0.5 }); G.app.input.pulse(0.9, 200); } this.m = Math.max(0.08, Math.min(1, this.m + dt * (k ? 0.13 : -0.12))); const tip = G.tip(), c = a.chest(), m = mix(tip, c, this.m); if (k) { G.clash = m; S.sound.keep('hum', 0.3, 1 + this.m); G.app.input.pulse(0.3 + 0.4 * this.m, 20); } else G.clash = null; this.beam2 = true; G.king2.set(c, m, [0.5, 0.56, 0.7], t, 0.035, 1.6); S.sparks.emit(m, 5, { colour: [1, 0.85, 0.6], speed: 1.1, size: 0.05, life: 0.5 }); a.shade.hurt = this.m * 0.7; if (this.m >= 1) { G.clash = null; G.king2.hide(); S.sparks.emit(c, 260, { colour: [1, 0.85, 0.5], speed: 2, size: 0.06, life: 2 }); S.play('boom', c); S.play('wake', null, { gain: 0.7 }); this.done(); } }
  dispose() { super.dispose(); this.G.clash = null; this.G.king2.hide(); }
}

export const KINDS = { wand: TakeWand, aim: AimAt, talk: Talk, read: Read, go: Go, rune: Trace, stars: Trace, seek: Seek, cat: Cat, path: Path, melody: Melody, brew: Brew, hatch: Hatch, choose: Choose, riddle: Riddle, mirrors: Mirrors, crown: CrownPiece, paint: Paint, wake: Wake, grey: Grey, duel: Duel, block: Block, clash: Clash };
