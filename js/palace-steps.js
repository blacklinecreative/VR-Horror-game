// Every kind of thing there is to do in the palace. A step is made with (game, step) and has update(dt, t, hands), press(action),
// dispose() and `over`. Nothing here is ever placed where the player would have to reach over furniture or touch a wall.
import * as THREE from 'three';
import { dist } from './geom.js';
import { ART } from './art.js';
import { COLOURS } from './dragon.js';
import { face, Shade, SPELLS } from './magic.js';
import { texture } from './models.js';
import { crown } from './people.js';
import { FIGURES, NAMES, POTIONS, RIDDLES, RUNES } from './palace-data.js';
import { Dusty, INGREDIENTS } from './palace-props.js';
import { Chest, Desk, HEARTS, HeartStand, nameOf, Plinth, Scales } from './palace-craft.js';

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

/** Finding the wand: the very first thing. It lies on a velvet cushion. */
class TakeWand extends Step {
  constructor(G, s) { super(G, s); const { S } = this, f = S.front(0.95), pl = this.stand = new Plinth(G, [f[0], f[2]], { high: 0.94 }), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, pl.yaw + 1.1, 0)), p = [pl.x, pl.up + 0.016, pl.z]; G.wandAt = { p, q }; this.it = G.hands.add({ g: new THREE.Group(), p, half: 0.016, r: 0.15, lay: false, kind: 'wand', grip: 'wand', title: 'A wand', line: 'Hold the trigger to take it', shine: 5, sound: 'sparkle', take: () => { this.got = true; } }); }
  update() { const { G, S } = this; if (G.wandAt) { G.wandAt.p = this.it.p; } if (!this.got) return; const c = this.it.p; G.hands.remove(this.it); G.wandAt = null; G.save.wand = true; G.keep(); G.app.input.pulse(0.9, 260); S.sparks.emit(c, 90, { colour: [1, 0.8, 0.4], speed: 1, size: 0.05 }); S.play('wake', null, { gain: 0.5 }); G.linger(this.stand); this.stand = null; this.done(); }
  dispose() { super.dispose(); if (this.it.state !== 'gone') this.G.hands.remove(this.it); this.G.wandAt = null; this.stand?.dispose(); }
}

const WHAT = {
  statue: { spell: 'light', hold: 2.2 },
  candle: { title: 'Candle', spell: 'light', hold: 0.9, model: 'wooden_candlestick', size: 0.3, y: [1.05, 1.85], sound: 'fire', after: (st, o) => { const q = o.g.position, top = o.g.userData.half?.[1] || 0.15; st.S.lamps.push(o.lamp = [q.x, q.y + top + 0.022, q.z, 0.05]); } },
  burner: { title: 'Lamp', spell: 'fire', hold: 1.3, model: 'vintage_oil_lamp', size: 0.26, rest: 'plinth', y: [1.05, 1.6], sound: 'fire', after: (st, o) => { const q = o.g.position; st.S.lamps.push(o.lamp = [q.x, q.y + 0.05, q.z, 0.07]); } },
  book: { title: 'Runaway book', spell: 'lift', hold: 1.5, model: 'book_encyclopedia_set_01', size: 0.24, y: [1.1, 1.95], move: 0.55, sound: 'page', gone: true }, plant: { title: 'Withered plant', spell: 'mend', hold: 1.9, model: 'potted_plant_04', size: 0.36, rest: 'floor', y: [0.95, 1.5], sound: 'sparkle', tint: [0.42, 0.28, 0.14] }, clock: { title: 'Stopped clock', spell: 'mend', hold: 1.7, model: 'mantel_clock_01', size: 0.28, rest: 'plinth', y: [1.1, 1.8], sound: 'tick' },
  butterfly: { title: 'Butterfly', spell: 'light', hold: 1.1, make: (st) => st.G.props.butterfly(pick([[1, 0.55, 0.1], [0.25, 0.55, 1], [0.95, 0.85, 0.2], [0.85, 0.3, 0.75], [0.3, 0.85, 0.55]])), y: [1, 1.9], move: 0.32, r: 0.09, flap: true, sound: 'glass' }, star: { title: 'Fallen star', spell: 'lift', hold: 1.3, orb: [0.75, 0.88, 1], y: [0.9, 2.1], move: 0.75, r: 0.09, sound: 'glass', gone: true }, wisp: { title: 'Ember wisp', spell: 'frost', hold: 1.4, orb: [1, 0.3, 0.06], y: [1, 1.9], move: 0.4, r: 0.1, sound: 'frost', gone: true, sparks: [1, 0.35, 0.08] },
};
/** Point at things and hold: lighting, mending, catching, counting. */
class AimAt extends Step {
  constructor(G, s) {
    super(G, s); const w = this.w = WHAT[s.what], { S } = this; this.left = s.n; this.list = [];
    if (s.what === 'statue') { const a = G.actor('orsin'); a.stand(null, 1); this.aim({ p: () => a.chest(), r: 0.3, title: 'Grey as stone', line: 'hold the trigger', hold: w.hold, colour: SPELLS.light.colour, run: () => { a.warm(); S.play('sparkle', a.chest()); S.play('wake', a.chest(), { gain: 0.4 }); this.done(); } }); return; }
    const down = w.rest ? G.rest(s.n, { plinth: w.rest === 'plinth', apart: 0.55, min: 0.8 }) : null, at = down ? down.map((k) => [k.p[0], k.p[2]]) : S.spots(s.n, { gap: w.move ? 0.45 : 0.4, furniture: false, apart: 0.7 }); this.stands = (down || []).map((k) => k.stand).filter(Boolean); at.forEach((p, i) => {
      let y = rand(...w.y); const o = { p: [p[0], y, p[1]], to: null, seed: i * 1.7, wild: s.wild || 1 }; o.g = this.put(w.model ? S.things.make(w.model, w.size, { tint: w.tint, own: !!w.tint }) : w.make ? w.make(this) : new THREE.Group(), p, y); o.g.rotation.y = Math.random() * 6; if (down) { y = down[i].p[1] + (o.g.userData.half?.[1] || 0.14); o.p[1] = y; o.rest = true; o.g.rotation.y = Math.atan2(S.p[0] - p[0], S.p[1] - p[1]); S.shine(o.g.userData.materials || [], p, y); } if (w.orb) S.orbs.list.push(o.orb = [p[0], y, p[1], 0.05, ...w.orb]);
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
      const y = o.p[1] + (o.rest ? 0 : Math.sin(t * 1.4 + o.seed) * 0.03); o.g.position.set(o.p[0], y, o.p[2]); if (o.lamp) { o.lamp[1] = y + (o.g.userData.half?.[1] || 0.1) * (w === WHAT.burner ? 0.35 : 1) + 0.022; } if (o.orb) { o.orb[0] = o.p[0]; o.orb[1] = y; o.orb[2] = o.p[2]; o.orb[3] = 0.05 * (1 - (o.fly || 0) * 0.6); } if (this.step.what === 'book') o.g.rotation.z = Math.sin(t * 9 + o.seed) * 0.16; if (w.flap) o.g.userData.wings.forEach((k) => { k.rotation.z = (o.ok ? 0.5 + 0.4 * Math.sin(t * 3) : 0.55 + 0.75 * Math.sin(t * 15 + o.seed)) * k.scale.x; });
      if (o.ok && o.heal && Math.random() < dt * 3) S.sparks.emit(o.p, 1, { colour: [0.5, 1, 0.5], speed: 0.1, spread: 0.12, size: 0.025, fall: -0.1 });
    }
    if (this.end && t > this.end) this.done();
  }
  dispose() { super.dispose(); for (const k of this.stands || []) k.dispose(); for (const o of this.list || []) { if (o.orb) this.S.orbs.list = this.S.orbs.list.filter((k) => k !== o.orb); if (o.lamp) this.S.lamps = this.S.lamps.filter((k) => k !== o.lamp); } }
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
  hide() { const { S, G } = this, far = G.rest(6, { min: 1 }).sort((a, b) => dist([b.p[0], b.p[2]], S.p) - dist([a.p[0], a.p[2]], S.p)), w = this.where = pick(far.slice(0, 3)); this.at = [w.p[0], w.p[1] + 0.05, w.p[2]]; this.found = 0; this.it = null; }
  /** It was lying there all along, only nobody could see it. */
  make() { const { S, G } = this, k = this.step.what; S.sparks.emit(this.at, 60, { colour: [1, 0.85, 0.5], speed: 0.6 }); S.play('sparkle', this.at); G.app.input.pulse(0.7, 120); this.it = G.lay(k, this.where, { line: 'Pick it up', shine: 6, room: this.room, take: () => { this.got = true; S.play('harp', this.at, { rate: 1.5 }); } }); }
  update(dt) {
    const { S, G } = this; if (this.it) { if (this.got) { this.got = false; if (--this.left) this.hide(); else this.done(); } else if (this.it.state === 'gone') this.hide(); return; }
    if (!S.ray) return; const v = this.at.map((k, i) => k - S.ray.o[i]), L = Math.hypot(...v), a = Math.acos(Math.max(-1, Math.min(1, v.reduce((n, k, i) => n + k * S.ray.d[i], 0) / L))), heat = Math.max(0, 1 - a / 1.5) ** 1.6; this.tick -= dt; if (this.tick <= 0) { this.tick = 0.9 - 0.82 * heat; S.play('tick', null, { gain: 0.15 + 0.4 * heat, rate: 0.7 + heat * 0.9 }); G.app.input.pulse(0.08 + 0.5 * heat * heat, 18); }
    this.found = a < 0.16 + 0.06 / Math.max(0.5, L) && S.open(S.p, mix([this.at[0], this.at[2]], S.p, 0.15)) ? this.found + dt : Math.max(0, this.found - dt); if (this.found > 0.55) this.make();
  }
  dispose() { super.dispose(); if (this.it && this.it.state === 'rest' && !this.it.touched) this.G.hands.remove(this.it); }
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

/** A dish at the alchemy stand, with its steps in order. */
class Brew extends Step {
  constructor(G, s) { super(G, s); this.table = 'alchemy'; const kinds = Object.keys(INGREDIENTS); this.recipe = s.recipe || Array.from({ length: s.random }, () => pick(kinds)); this.set(); }
  set() { const { G, S, step: s } = this, st = this.st = G.table('alchemy'); st.dish({ recipe: this.recipe, name: s.name, done: () => { if (s.recipe) G.lay('cake', { p: st.to([-0.155, st.T, 0.16]) }, { line: 'Take the cake' }); this.end = S.t + 1.5; } }); }
  update(dt, t) { if (this.st.gone) { if (this.G.stage.entry.look !== 'kitchen') return; this.set(); } if (this.end && t > this.end) this.done(); }
  dispose() { super.dispose(); if (!this.over && !this.st.gone) this.st.order = null; }
}
/** Brewing one potion the story asks for. What is missing is put into the satchel first. */
class Make extends Step {
  constructor(G, s) { super(G, s); this.table = 'alchemy'; const { save } = G, k = s.what; if (!save.known.includes(k)) save.known.push(k); G.brewed = null; this.set(); }
  set() { const st = this.st = this.G.table('alchemy'), known = Object.keys(POTIONS).filter((k) => this.G.save.known.includes(k)); this.fill(); st.page = known.indexOf(this.step.what); st.read(); }
  /** Enough for one try, always. */
  fill() { const { G, st } = this, { bag } = G.save; let gift = false; for (const k of POTIONS[this.step.what].of) { if ((bag[k] || 0) > 0 || st.mix.includes(k) || G.hands.items.some((i) => i.kind === k && i.touched)) continue; bag[k] = 1; gift = true; } if (gift) { G.keep(); st.stock(); } }
  update(dt, t) { const { G } = this; if (this.st.gone) { if (G.stage.entry.look !== 'kitchen') return; this.set(); } if (G.brewed === this.step.what) { this.end = this.end || t + 1.6; if (t > this.end) this.done(); return; } if (t > (this.look || 0)) { this.look = t + 1.5; this.fill(); } }
}
/** Pouring a potion over something. */
class Use extends Step {
  constructor(G, s) {
    super(G, s); const { S } = this; G.need(s.what); if (s.on === 'egg') { const n = this.nest = G.nestPlace(); this.at = [n.x, n.up + 0.16, n.z]; this.g = this.put(G.props.egg(), [n.x, n.z], n.up + 0.13); S.shine(G.props.all, [n.x, n.z], 1.1); } else { const c = S.front(1.3, -0.05); this.at = c; this.pic = new Framed(this, 'pitcher', c); this.pic.d.u.uDone.value = 1; }
    this.slot = G.hands.place({ p: this.at, r: s.on === 'egg' ? 0.2 : 0.42, title: s.on === 'egg' ? 'The dragon egg' : 'The Queen in the picture', line: 'Let go to pour', takes: (it) => it.kind === s.what, put: (it) => { G.hands.remove(it); this.pour = S.t; this.slot.live = false; this.flask = this.put(G.props.flask(s.what, POTIONS[s.what].colour), [this.at[0], this.at[2]], this.at[1] + 0.24); S.play('splash', this.at); } });
  }
  update(dt, t) {
    const { S, G, step: s, at } = this, c = POTIONS[s.what].colour; if (!this.pour) { if (t > (this.look || 0)) { this.look = t + 6; G.need(s.what); if (this.asked && !G.hands.items.some((i) => i.kind === s.what)) G.tell('It is in the satchel at your hip. Reach in, or point at it.', 4); this.asked = true; } if (this.pic && Math.random() < dt * 8) S.sparks.emit([at[0] + rand(-0.3, 0.3), at[1] + rand(-0.3, 0.3), at[2]], 1, { colour: [1, 0.85, 0.6], speed: 0.05, size: 0.025 }); return; }
    const k = t - this.pour; if (this.flask) { this.flask.position.set(at[0] + 0.07, at[1] + 0.24, at[2]); this.flask.rotation.z = Math.min(1, k * 2.2) * 2.1; if (k > 0.4) S.sparks.emit([at[0], at[1] + 0.2, at[2]], 3, { colour: c, speed: 0.08, v: [0, -0.7, 0], size: 0.035, life: 0.4, fall: 2 }); S.sound.keep('hum', 0.08, 1.5); if (k > 1.9) { this.take(this.flask); this.flask = null; S.sparks.emit(at, 150, { colour: c, speed: 1.1, size: 0.05, spread: 0.2 }); S.play('wake', at, { gain: 0.5 }); G.app.input.pulse(0.8, 200); } } if (k > 2.6) this.done();
  }
  dispose() { super.dispose(); this.G.hands.unplace(this.slot); this.pic?.dispose(); if (this.nest && !this.over) this.nest.dispose(); else if (this.nest) this.G.linger(this.nest); }
}
/** Picking what grows here until there is enough of it. */
class Gather extends Step {
  constructor(G, s) { super(G, s); this.from = s.new ? { ...G.save.bag } : {}; this.look = 0; }
  got(k) { return Math.min(this.step.need[k], (this.G.save.bag[k] || 0) - (this.from[k] || 0)); }
  update(dt, t) { const { G, S, step: s } = this, ks = Object.keys(s.need), left = ks.reduce((a, k) => a + s.need[k] - this.got(k), 0); if (left <= 0) return this.done(); if (this.was !== undefined && left < this.was) G.later = { at: t + 1.2, text: ks.filter((k) => this.got(k) < s.need[k]).map((k) => `${s.need[k] - this.got(k)} more ${nameOf(k)}`).join(', ') }; this.was = left; if (t < this.look) return; this.look = t + 2; for (const k of ks) { const here = G.hands.items.filter((i) => i.kind === k && i.room === S.room && i.state !== 'slot').length, want = s.need[k] - this.got(k) - here; if (want > 0) for (const w of G.rest(want, { min: 0.8 })) G.sprout(k, w); } }
}
/** Something that lies there and has to be picked up. */
class Fetch extends Step {
  constructor(G, s) { super(G, s); const { S } = this, st = s.where === 'desk' && G.left?.T && !G.left.lost && G.left.room === S.room ? G.left : null; this.it = G.lay(s.what, st ? { p: st.to([0, st.T, -0.16]) } : null, { shine: 5, line: 'Pick it up', take: () => { this.got = this.S.t; } }); this.room = S.room; }
  update(dt, t) { if (this.got) { if (t > this.got + 0.5) this.done(); } else if (this.it.state === 'gone') { this.it = this.G.lay(this.step.what, null, { shine: 5, take: () => { this.got = this.S.t; } }); } }
  dispose() { super.dispose(); if (this.it.stand) { this.it.stand.dispose(); this.it.stand = null; } if (!this.over && !this.it.touched) this.G.hands.remove(this.it); }
}
/** Handing something to somebody. */
class Give extends Step {
  constructor(G, s) { super(G, s); G.need(s.what); this.a = s.who === 'dragon' ? null : G.actor(s.who); this.a?.stand(null); G.gave = null; if (this.a) this.slot = G.hands.place({ p: () => this.palm(), r: 0.26, title: this.a.name || G.voice(s.who).name, line: `Give the ${nameOf(s.what).replace(/^(The|A|An) /, '')}`, takes: (it) => it.kind === s.what, put: (it) => { G.hands.remove(it); this.end = this.S.t + 1.1; this.slot.live = false; const c = this.palm(); this.S.sparks.emit(c, 80, { colour: [1, 0.8, 0.45], speed: 0.7 }); this.S.play('sparkle', c); this.S.play('done', null, { gain: 0.5 }); if (s.what === 'crown') { G.crowned = true; G.save.bag.crown = 0; } } }); }
  palm() { const { a, S } = this, c = a.chest(); if (!a.person) return c; const v = [S.p[0] - c[0], S.p[1] - c[2]], L = Math.hypot(...v) || 1; return [c[0] + v[0] / L * 0.3, 1.12, c[2] + v[1] / L * 0.3]; }
  update(dt, t) { const { G, step: s } = this; this.a?.stand(null); if (this.end) { if (t > this.end) this.done(); return; } if (!this.a && G.gave === s.what) { this.end = t + 1; return; } if (t > (this.look || 0)) { this.look = t + 6; G.need(s.what); if (this.asked && !G.hands.items.some((i) => i.kind === s.what)) G.tell('It is in the satchel at your hip. Reach in, or point at it.', 4); this.asked = true; } }
  dispose() { super.dispose(); if (this.slot) this.G.hands.unplace(this.slot); }
}
/** The heart of the hall goes back where it belongs, and the hall comes to life. */
class Heart extends Step {
  constructor(G, s) { super(G, s); G.linger(null); this.lay(); this.stand = new HeartStand(G, s.hall, (it) => { this.stand.mine.push(it); this.end = this.S.t + 3.2; G.heart(s.hall); this.S.sparks.emit(it.p, 200, { colour: HEARTS[s.hall], speed: 1.6, size: 0.055, life: 1.8 }); }); }
  lay() { const { G, S, step: s } = this, g = G.props.heartstone(s.hall, HEARTS[s.hall]); g.quaternion.identity(); this.it = G.lay('heart', null, { g, title: 'A heartstone', line: `The heart of the ${G.hallName(s.hall)}`, r: 0.09, shine: 9, stash: undefined }); S.sparks.emit(this.it.p, 70, { colour: HEARTS[s.hall], speed: 0.6 }); S.play('sparkle', this.it.p); }
  update(dt, t) { this.stand.update(dt, t); if (this.end) { if (t > this.end) this.done(); return; } if (this.it.state === 'gone') this.lay(); if (this.it.state === 'held' && !this.told) { this.told = true; this.it.stand?.dispose(); this.it.stand = null; this.G.tell('It is warm, and it beats. Set it in the golden claw.', 4); } if (this.it.state === 'held') { this.beat = (this.beat || 0) - dt; if (this.beat < 0) { this.beat = 0.95; this.S.play('boom', this.it.p, { gain: 0.16, rate: 1.7 }); this.G.app.input.pulse(0.35, 60); } } }
  dispose() { super.dispose(); this.it.stand?.dispose(); if (this.over) this.G.linger(this.stand); else { this.G.hands.remove(this.it); this.stand.dispose(); } }
}
const SETS = { books: { verse: 'Night, then day, then a wish', first: 'The desk says: "The one that lights your sleep. The one that wakes you. The one you wish on."', things: [{ kind: 'moon', c: [0.16, 0.25, 0.75], title: 'The Book of the Moon' }, { kind: 'sun', c: [0.85, 0.2, 0.1], title: 'The Book of the Sun' }, { kind: 'star', c: [0.12, 0.5, 0.3], title: 'The Book of the Star' }] } };
/** Things that only make sense in one order. */
class Order extends Step {
  constructor(G, s) { super(G, s); G.linger(null); const O = SETS[s.set], { S } = this; this.O = O; this.desk = new Desk(G, { things: O.things, verse: O.verse, done: () => { this.end = S.t + 1.6; } }); this.books = O.things.map((k) => k); const at = G.rest(O.things.length, { plinth: false, apart: 0.4 }); shuffled(O.things).forEach((k, i) => this.book(k, at[i])); G.later = { at: S.t + 5, text: O.first }; this.say = S.t + 24; }
  book(k, w) { const g = this.G.props.tome(k.kind, k.c); this.desk.item({ g, kind: k.kind, title: k.title, grip: 'pinch', half: 0.0235, lie: [-Math.PI / 2, 0, 0], turn: Math.random() * 6.28, p: [w.p[0], w.p[1] + 0.0235, w.p[2]], r: 0.11, wide: 0.1, sound: 'page', at: [-0.02, -0.06, -0.03] }); }
  update(dt, t) { const { G, O } = this; if (this.end) { if (t > this.end) this.done(); return; } for (const k of O.things) if (!G.hands.items.some((i) => i.kind === k.kind)) this.book(k, G.rest(1)[0]); if (t > this.say) { this.say = t + 26; G.tell(O.first, 8); } }
  dispose() { super.dispose(); if (this.over) this.G.linger(this.desk); else this.desk.dispose(); }
}
class Weigh extends Step {
  constructor(G, s) { super(G, s); G.linger(null); this.st = new Scales(G, { left: s.left, weights: s.weights, done: () => { this.end = this.S.t + 2; G.tell(`Exactly ${s.left}!`, 3); } }); }
  update(dt, t) { this.st.update(dt, t); if (this.end && t > this.end) this.done(); }
  dispose() { super.dispose(); this.st.dispose(); }
}
/** Unlocking a chest and taking what is in it. */
class Unlock extends Step {
  constructor(G, s) {
    super(G, s); G.linger(null); const { S } = this; G.need('key'); this.st = new Chest(G, { inside: (p, st) => { const lay = (k, dx, more) => { const o = G.thing(k), q = st.to([dx, 0.075, 0]), it = G.hands.add({ ...o, ...more, lay: false, turn: st.yaw, p: [q[0], q[1] + o.half, q[2]] }); st.mine.push(it); return it; }; if (s.loot === 'crown') this.it = lay('crown', 0, { title: 'A piece of the Crown', line: 'Take it', shine: 8, stash: () => {}, take: () => { G.save.crown = s.part; G.keep(); S.play('fanfare', null, { gain: 0.5 }); this.end = S.t + 1; } }); else { G.reward({ gold: 90 }); [-0.16, 0, 0.16].forEach((x, i) => lay(i === 1 && G.save.dragon ? 'plum' : pick(Object.keys(INGREDIENTS)), x)); this.end = S.t + 4; } void p; } });
  }
  update(dt, t) { const { G } = this; this.st.update(dt, t); if (this.end) { if (t > this.end) this.done(); return; } if (!this.st.way && t > (this.look || 0)) { this.look = t + 6; G.need('key'); if (this.asked && !G.hands.items.some((i) => i.kind === 'key')) G.tell('The key is in the satchel at your hip. Reach in, or point at it.', 4); this.asked = true; } if (this.it?.state === 'gone') { G.save.crown = this.step.part; this.done(); } }
  dispose() { super.dispose(); if (this.over) this.G.linger(this.st); else this.st.dispose(); if (this.over) this.G.save.bag.key = 0; }
}
/** A jewel for the wand. */
class Fit extends Step {
  constructor(G, s) { super(G, s); const { S } = this; this.slot = { p: () => G.tip(), slow: 2.4, put: (it) => { G.hands.remove(it); G.save.items[s.gem] = 1; G.keep(); const c = G.tip(); S.sparks.emit(c, 120, { colour: [1, 0.15, 0.2], speed: 0.9 }); S.play('wake', c, { gain: 0.6 }); G.app.input.pulse(0.9, 250); G.tell('Your wand is stronger now.', 4); this.end = S.t + 1.6; } }; this.lay(); }
  lay() { this.it = this.G.lay(this.step.gem, null, { shine: 6, line: 'Pick it up', stash: undefined, let: (it) => { it.state = 'glide'; it.go = 0; it.from = [...it.p]; it.goalAt = this.slot; return true; } }); }
  update(dt, t) { if (this.it.state === 'held') { this.S.hint = { p: this.it.p, up: 0.1, title: 'A ruby', line: 'Let go: it knows where it belongs' }; const c = this.G.tip(); if (this.G.hands.wandIn && d3(this.it.p, c) < 0.09) this.G.hands.release(this.it.to); } if (this.end) { if (t > this.end) this.done(); } else if (this.it.state === 'gone') this.lay(); }
  dispose() { super.dispose(); this.it.stand?.dispose(); if (!this.over) this.G.hands.remove(this.it); }
}
class Plant extends Step {
  constructor(G, s) { super(G, s); this.table = 'potting'; G.table('potting'); this.from = G.picked || 0; if (!Object.keys(INGREDIENTS).some((k) => G.save.bag[k] > 0)) G.bag('green'); }
  update() { if ((this.G.picked || 0) > this.from) this.done(); }
}

class Hatch extends Step {
  constructor(G, s) { super(G, s); const { S } = this, n = this.nest = G.nestPlace(), c = this.at = [n.x, n.up + 0.13, n.z]; this.g = this.put(G.props.egg(), [c[0], c[2]], c[1]); S.shine(G.props.all, [c[0], c[2]], c[1]); G.tell('It is moving! Keep it warm with Fire. Hold the trigger.', 7); this.said = 0; this.aim({ p: () => this.at, r: 0.17, title: 'The dragon egg', line: 'Fire', hold: 7, colour: SPELLS.fire.colour, spell: 'fire', keep: true, on: (dt, part) => { this.part = Math.max(this.part || 0, part); this.busy = S.t; }, run: () => this.out() }); }
  dispose() { super.dispose(); this.nest.dispose(); }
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
  constructor(G, s) { super(G, s); this.lay(); }
  lay() { const { S, G, step: s } = this; this.it = G.lay('crown', G.rest(1, { plinth: true, floor: true })[0], { title: ['First piece', 'Second piece', 'Last piece'][s.part - 1], line: 'The Crown of Hours', shine: 9, stash: () => { if (s.part === 3) G.save.bag.crown = 1; }, take: () => { G.save.crown = s.part; G.keep(); S.play('fanfare', null, { gain: 0.5 }); S.sparks.emit(this.it.p, 90, { colour: [1, 0.8, 0.3], speed: 1.2 }); this.end = S.t + 0.8; } }); }
  update(dt, t) { if (this.end) { if (t > this.end) this.done(); } else if (this.it.state === 'gone') this.lay(); }
  dispose() { super.dispose(); this.it.stand?.dispose(); if (!this.over) this.G.hands.remove(this.it); }
}

/** A painting in a gold frame, in front of the player. */
class Framed {
  constructor(step, name, c) { const { S, G } = step; this.step = step; this.d = new Dusty(S.lit.white, ART[name].a); texture(S.app.renderer, `art/${name}.webp`).then((t) => { this.pic = t; this.d.u.map.value = t; }).catch(() => {}); const g = this.g = this.d.group; step.put(g, [c[0], c[2]], c[1]); face(g, [S.eye[0], c[1], S.eye[2]]); const f = goldFrame(G); f.scale.set(this.d.w + 0.03, this.d.h + 0.03, 1); g.add(f); S.adopt(f); S.shine(G.props.all, [c[0], c[2]], c[1]); }
  dispose() { this.step.take(this.g); this.d.dispose(); this.pic?.dispose(); }
}
const goldFrame = (G) => G.props.shape('frame', (s) => { const p = 1; for (const [a, b] of [[[-p, -p], [p, -p]], [[p, -p], [p, p]], [[p, p], [-p, p]], [[-p, p], [-p, -p]]]) { s.tube('gold', [a[0] * 0.5, a[1] * 0.5, 0], [b[0] * 0.5, b[1] * 0.5, 0], 0.03, 0.03, { seg: 8 }); s.tube('gold', [a[0] * 0.53, a[1] * 0.53, 0.01], [b[0] * 0.53, b[1] * 0.53, 0.01], 0.014, 0.014, { seg: 6 }); } });
class Paint extends Step {
  constructor(G, s) { super(G, s); this.queue = s.random ? shuffled(Object.keys(ART)).slice(0, s.random) : [...s.art]; this.next(); }
  next() {
    const { S, G } = this, name = this.queue.shift(); this.name = name; this.d?.dispose(); if (this.g) this.take(this.g); const pic = S.lit.white, d = this.d = new Dusty(pic, ART[name].a); texture(S.app.renderer, `art/${name}.webp`).then((t) => { this.pic = t; d.u.map.value = t; }).catch(() => {}); const c = S.front(1.3, -0.05); this.c = c; const g = d.group; this.put(g, [c[0], c[2]], c[1]); face(g, [S.eye[0], c[1], S.eye[2]]); this.g = g;
    this.frame = this.frame || goldFrame(G); this.frame.scale.set(d.w + 0.03, d.h + 0.03, 1); g.add(this.frame); S.adopt(this.frame); S.shine(G.props.all, [c[0], c[2]], c[1]); this.q = g.quaternion.clone().invert(); this.n = new THREE.Vector3(0, 0, 1).applyQuaternion(g.quaternion); this.fin = 0;
  }
  update(dt, t, { held }) {
    const { S, d } = this; if (this.fin) { d.u.uDone.value = Math.min(1, d.u.uDone.value + dt * 0.8); if (t > this.fin) { if (this.queue.length) this.next(); else { if (this.step.queen) this.S.sparks.emit(this.c, 120, { colour: [1, 0.8, 0.5], speed: 1.4 }); this.done(); } } return; }
    if (!held || !S.ray || !this.pic) return; const D = V(S.ray.d), k = D.dot(this.n); if (Math.abs(k) < 0.05) return; const u = V(this.c).sub(V(S.ray.o)).dot(this.n) / k; if (u < 0) return; const p = V(S.ray.o).addScaledVector(D, u), l = p.clone().sub(V(this.c)).applyQuaternion(this.q), x = l.x / d.w + 0.5, y = l.y / d.h + 0.5; if (x < -0.05 || x > 1.05 || y < -0.05 || y > 1.05) return; S.sound.keep('hum', 0.05, 1.5); if (Math.random() < dt * 40) S.sparks.emit(p.toArray(), 1, { colour: [0.5, 0.44, 0.34], speed: 0.2, spread: 0.05, size: 0.03, fall: 0.6 }); this.G.app.input.pulse(0.1, 12); this.wait = (this.wait || 0) + dt; if (this.wait < 0.03) return; const n = d.brush(x, y); this.wait = 0; if (n > 0.86) { this.fin = t + (this.step.queen ? 2.2 : 3.4); S.play('done', null, { gain: 0.6 }); this.G.tell(ART[this.name].t.split(',').slice(0, -1).join(','), 4.5); }
  }
  dispose() { super.dispose(); this.d?.dispose(); this.pic?.dispose(); }
}

class Wake extends Step { constructor(G, s) { super(G, s); G.wake(s.hall, s.grand, s.all); this.end = this.S.t + (s.grand ? 7 : 5); } update(dt, t) { if (t > this.end) this.done(); } get lost() { return false; } }
class Grey extends Step { constructor(G, s) { super(G, s); G.sleep(s.hall); this.S.play('grey', null, { gain: 0.8 }); this.done(); } }

// ---------- duels ----------

const EYES = { plain: [0.85, 0.92, 1], pale: [0.25, 0.55, 1], ember: [1, 0.25, 0.08] }, WEAK = { plain: null, pale: 'fire', ember: 'frost' };
/** Shades that keep their distance, glow before they strike, and can always be stopped by standing still behind a shield. */
class Duel extends Step {
  constructor(G, s) { super(G, s); this.waves = s.random ? [[{ kind: 'plain' }, { kind: pick(['plain', 'pale']) }], [{ kind: 'pale' }, { kind: G.save.spells.includes('frost') ? 'ember' : 'plain' }]] : s.waves; this.w = -1; this.foes = []; this.bolts = []; G.hearts = G.maxHearts + (G.save.tonic || 0); if (G.save.tonic) { G.save.tonic = 0; G.keep(); } G.fighting = this; this.pause = this.S.t + 1.4; this.calm = Math.max(0.55, 1 - 0.12 * (G.losses || 0)); G.showHearts(); }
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

export const KINDS = { wand: TakeWand, aim: AimAt, talk: Talk, read: Read, go: Go, rune: Trace, stars: Trace, seek: Seek, cat: Cat, path: Path, melody: Melody, brew: Brew, make: Make, use: Use, gather: Gather, fetch: Fetch, give: Give, heart: Heart, order: Order, weigh: Weigh, chest: Unlock, fit: Fit, plant: Plant, hatch: Hatch, choose: Choose, riddle: Riddle, mirrors: Mirrors, crown: CrownPiece, paint: Paint, wake: Wake, grey: Grey, duel: Duel, block: Block, clash: Clash };
