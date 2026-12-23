// Every kind of thing there is to do on a job. A step is made with (game, step) and has update(dt, t, hands), press(action),
// dispose() and `over`. `goal` is where to walk. Nothing needs a reach over furniture, a crouch or a quick move.
import * as THREE from 'three';
import { dist } from './geom.js';
import { face } from './magic.js';
import { ITEMS } from './heist-data.js';

const V = (p) => new THREE.Vector3(...p), rand = (a, b) => a + Math.random() * (b - a), pick = (a) => a[Math.floor(Math.random() * a.length)], BLUE = [0.35, 0.8, 1], GREEN = [0.35, 1, 0.5], RED = [1, 0.2, 0.12];
const shuffled = (a) => a.map((v) => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);

class Step {
  constructor(G, step) { this.G = G; this.S = G.stage; this.step = step; this.over = false; this.mine = []; this.aims = []; this.spots = []; this.goal = null; this.level = G.level; this.hard = G.hard; }
  /** Puts something in the building, lit like the room it is in. */
  put(g, room, p, y, turn = 0) { g.position.set(p[0], y, p[1]); g.rotation.y = turn; g.userData.air = this.S.halls.rooms.get(room)?.air; g.userData.room = room; this.S.adopt(g); this.S.set.add(g); this.mine.push(g); this.shine(g, p, y); return g; }
  shine(g, p, y) { const m = new Set(); g.traverse((o) => { if (o.material?.uniforms?.uUp) m.add(o.material); }); this.S.shine([...m], p, Math.max(0.6, y), 1.15); }
  /** Against the wall of a place, or on a stand when there is no wall. */
  mount(g, spot, out = 0) { if (spot.kind === 'wall') return this.put(g, spot.room, [spot.p[0] + spot.n[0] * out, spot.p[1] + spot.n[1] * out], spot.y, Math.atan2(spot.n[0], spot.n[1])); const f = [spot.stand[0] - spot.p[0], spot.stand[1] - spot.p[1]], turn = Math.atan2(f[0], f[1]); this.put(this.G.gear.panel(), spot.room, spot.p, 0, turn); return this.put(g, spot.room, [spot.p[0] + Math.sin(turn) * 0.02, spot.p[1] + Math.cos(turn) * 0.02], 1.32, turn); }
  spot(s) { this.spots.push(s); return s; }
  wall(o) { return this.spot(this.G.places.wall(o) || this.G.places.floor()); }
  aim(t) { const a = this.S.add({ reach: 2, colour: BLUE, ...t }); a.hold /= this.G.quick; this.aims.push(a); return a; }
  take(g) { this.S.set.remove(g); this.mine = this.mine.filter((k) => k !== g); }
  at(g, x = 0, y = 0, z = 0) { return V([x, y, z]).applyQuaternion(g.quaternion).add(g.position).toArray(); }
  near(d = 2) { return !!this.goal && this.S.room === this.goal.room && dist(this.S.p, this.goal.look || this.goal.p) < d; }
  done() { this.over = true; }
  update() {} press() { return false; }
  get lost() { return this.mine.some((g) => g.userData.room && !this.S.halls.rooms.has(g.userData.room)); }
  dispose() { for (const g of this.mine) { this.S.set.remove(g); g.userData.free?.(); } for (const a of this.aims) this.S.remove(a); for (const s of this.spots) s.done = true; this.mine = []; this.S.lines.set([]); }
  /** Something precious is taken: it flies into the bag. */
  bag(g, key) { const S = this.S, p = g.position.toArray(), it = ITEMS[key]; this.take(g); S.sparks.emit(p, 60, { colour: [1, 0.82, 0.4], speed: 0.7, size: 0.035, goal: () => this.G.tip() }); S.play('coin', null, { gain: 0.6 }); S.play('done', null, { gain: 0.45 }); this.G.app.input.pulse(0.8, 200); if (it) { this.G.prize = key; S.tell(`${it.name} is yours`, 4, '#ffd98a'); } }
}

/** Somebody talks in your ear. Nobody notices you while they do. */
class Talk extends Step { constructor(G, s) { super(G, s); this.t = 0; G.say(s.lines); if (s.calm) G.calmDown(); } update(dt) { this.t += dt; this.G.hush = 0.5; if (!this.S.speech.busy && this.t > 0.5) this.done(); } press() { return this.S.speech.next(this.S.t); } }

/** Walk to a marker. */
class Walk extends Step {
  constructor(G, s) { super(G, s); const p = this.spot(G.places.floor({ gap: 0.4 })); this.goal = { room: p.room, p: p.p }; const m = this.ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.26, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x59ccff, transparent: true, opacity: 0.8, depthWrite: false, fog: false })); m.userData.free = () => { m.geometry.dispose(); m.material.dispose(); }; this.put(m, p.room, p.p, 0.02); }
  update(dt, t) { this.ring.scale.setScalar(1 + 0.12 * Math.sin(t * 3)); if (Math.random() < dt * 14) { const a = Math.random() * 6.28; this.S.sparks.emit([this.goal.p[0] + Math.cos(a) * 0.23, 0.05, this.goal.p[1] + Math.sin(a) * 0.23], 1, { colour: BLUE, v: [0, 0.5, 0], speed: 0.03, size: 0.03, life: 1.3 }); } if (this.near(0.55)) { this.S.play('done', null, { gain: 0.35 }); this.done(); } }
}

const WIRES = [['red', [1, 0.12, 0.08]], ['blue', [0.2, 0.45, 1]], ['yellow', [1, 0.8, 0.1]], ['grn', [0.2, 0.9, 0.3]], ['top', [1, 1, 1]]], WORDS = { red: 'red', blue: 'blue', yellow: 'yellow', grn: 'green', top: 'white' };
/** Cut the wires in the order in which they flash. */
class Power extends Step {
  constructor(G, s) {
    super(G, s); const p = this.wall({ high: 1.1 }), { S } = this; this.goal = { room: p.room, p: p.stand, look: p.p }; const g = this.box = this.mount(G.gear.fuses(), p, 0.004); void S; this.swing = 0;
    this.n = [3, 4, 4, 5][this.hard]; this.openIt = this.aim({ p: () => this.at(g, 0, 0, 0.14), r: 0.2, title: 'Power box', line: 'hold to open', hold: 0.8, run: () => this.start() }); this.state = 'shut';
  }
  start() {
    const { G, S, box } = this; S.play('clunk', this.at(box), { gain: 0.6 }); this.wires = shuffled(WIRES).slice(0, this.n).map(([k, colour], i) => { const x = (i - (this.n - 1) / 2) * 0.078, bend = rand(-0.02, 0.02), one = G.gear.build((b) => { const P = Array.from({ length: 9 }, (_, j) => [x + Math.sin(j / 8 * 3.14) * bend, 0.14 - j / 8 * 0.28, 0.1 + Math.sin(j / 8 * 3.14) * 0.03]); for (let j = 0; j < 8; j++) b.tube(k, P[j], P[j + 1], 0.0085, 0.0085, { seg: 8 }); }), cut = G.gear.build((b) => { b.tube(k, [x, 0.14, 0.1], [x + 0.012, 0.035, 0.125], 0.0085, 0.0085, { seg: 8, caps: true }); b.tube(k, [x, -0.14, 0.1], [x - 0.014, -0.045, 0.13], 0.0085, 0.0085, { seg: 8, caps: true }); b.tube('brass', [x + 0.012, 0.035, 0.125], [x + 0.013, 0.023, 0.128], 0.004, 0.003, { seg: 6 }); }); cut.visible = false; box.add(one, cut); return { k, colour, x, one, cut, off: false }; });
    S.adopt(box); this.shine(box, this.goal.p, 1.4); for (const w of this.wires) w.aim = this.aim({ p: () => this.at(box, w.x, 0, 0.13), r: 0.03, title: `${WORDS[w.k][0].toUpperCase()}${WORDS[w.k].slice(1)} wire`, line: 'trigger: cut', tap: true, colour: w.colour }); this.plan();
  }
  plan() { this.order = shuffled(this.wires); this.i = 0; this.show(); const names = this.order.map((w) => WORDS[w.k]).join(', then '); if (this.hard < 1) { this.S.tell(`Cut ${names}.`, 9); this.G.extra = names.replace(/, then /g, ' > '); } else this.S.tell('Watch the wires flash. Cut them in the same order.', 6); }
  show() { this.state = 'show'; this.time = -0.7; }
  update(dt, t) {
    const { S, box } = this; if (this.state === 'shut') return; this.swing = Math.min(1, this.swing + dt * 1.6); box.userData.door.rotation.y = -2.2 * this.swing * (2 - this.swing); const list = [], spark = (w, k) => { const a = this.at(box, w.x, 0.135, 0.125), b = this.at(box, w.x, -0.135, 0.125); list.push([a, b, 0.016, w.colour.map((v) => v * 0.55 * k)], [a, b, 0.007, w.colour.map((v) => v * k)]); };
    if (this.state === 'show') { this.time += dt; const beat = [0.95, 0.8, 0.65, 0.55][this.hard], k = Math.floor(this.time / beat), f = this.time / beat - k; if (this.time >= 0 && k < this.order.length && f < 0.7) { spark(this.order[k], 1); if (this.said !== k) { this.said = k; S.play('beep', this.at(box), { gain: 0.35, rate: 0.7 + k * 0.12 }); } } if (k >= this.order.length) { this.state = 'cut'; this.said = -1; this.idle = 0; } }
    else if (this.state === 'cut') { this.idle += dt; const w = this.wires.find((k) => k.aim === S.best); if (w && !w.off) spark(w, 0.35 + 0.1 * Math.sin(t * 9)); if (this.idle > 9 && this.i === 0) this.show(); }
    else if (this.state === 'fin') { this.time += dt; if (Math.random() < dt * 26) S.sparks.emit(this.at(box, rand(-0.15, 0.15), 0.05, 0.12), 3, { colour: [0.7, 0.85, 1], speed: 0.9, fall: 3, size: 0.018, life: 0.5 }); if (this.time > 1.1) this.done(); } S.lines.set(list);
  }
  press() {
    if (this.state !== 'cut') return false; const { S, G } = this, w = this.wires.find((k) => k.aim === S.best && !k.off); if (!w) return false; const right = this.order[this.i] === w; this.idle = 0; S.sparks.emit(this.at(this.box, w.x, 0, 0.13), 26, { colour: [0.8, 0.9, 1], speed: 1, fall: 3.5, size: 0.016, life: 0.5 }); G.app.input.pulse(0.7, 60);
    if (!right) { S.play('deny', null, { gain: 0.5 }); for (const k of this.wires) { k.off = false; k.one.visible = true; k.cut.visible = false; k.aim.live = true; } this.bad = (this.bad || 0) + 1; if (this.bad >= (this.hard ? 2 : 3)) { this.bad = 0; G.alarm('Wrong wire!'); } else S.tell('Wrong wire. The box resets itself. Watch again.', 5); this.show(); return true; }
    S.play('click', null, { gain: 0.6 }); w.off = true; w.one.visible = false; w.cut.visible = true; w.aim.live = false; if (++this.i === this.order.length) { this.state = 'fin'; this.time = 0; G.extra = ''; S.play('zap', this.at(this.box), { gain: 0.7 }); G.lasersOff(); } return true;
  }
  dispose() { super.dispose(); this.G.extra = ''; }
}

const NTH = ['First', 'Second', 'Third', 'Fourth'];
/** Notes with numbers, and then a keypad. */
class Code extends Step {
  constructor(G, s) {
    super(G, s); const { S } = this, n = this.n = this.hard > 1 ? 4 : 3; this.code = Array.from({ length: n }, () => Math.floor(Math.random() * 10)); this.known = this.code.map(() => null); this.notes = []; const paper = ['#ffe36e', '#ffb3c7', '#a8e6ff', '#c8f59a'];
    for (let i = 0; i < n; i++) { const p = this.spot(G.places.wall({ y: rand(1.3, 1.5), high: 1.2 }) || G.places.floor()), g = this.mount(G.gear.note(`${i + 1}: ${this.code[i]}`, paper[i]), p, 0.012), o = { p, g }; o.goal = { room: p.room, p: p.stand, look: p.p }; o.aim = this.aim({ p: () => g.position.toArray(), r: 0.12, title: 'A note', line: 'hold to read', hold: 0.6, reach: 2.4, run: () => { o.read = true; this.known[i] = this.code[i]; S.play('page', null, { gain: 0.7 }); this.show(); S.tell(`${NTH[i]} number: ${this.code[i]}`, 5); if (this.notes.every((k) => k.read)) this.pad(); } }); this.notes.push(o); }
    this.show();
  }
  show(text = this.known.map((v) => v ?? '_').join(' ')) { this.G.extra = `Code  ${text}`; }
  pad() { const { S, G } = this, p = this.wall(); this.padSpot = p; const g = this.box = this.mount(G.gear.keypad(), p, 0.012); this.goal = { room: p.room, p: p.stand, look: p.p }; this.say = 'Now find the keypad and type the code.'; this.later = 5; this.aim({ p: () => g.position.toArray(), r: 0.16, title: 'Keypad', line: 'hold to type', hold: 0.5, keep: true, run: () => this.type() }); }
  type() { const { S, G } = this, keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Clear', '0', 'Close']; let typed = ''; const text = () => typed.padEnd(this.n, '_').split('').join('  '); S.ask({ title: 'Code', text: text(), options: keys, cols: 3, row: 104, big: 84, size: 0.7, far: 0.95, pick: (i) => { const k = keys[i]; if (k === 'Close') return false; if (k === 'Clear') { typed = ''; S.board.set(text()); return true; } typed += k; S.play('beep', null, { gain: 0.4, rate: 0.8 + 0.05 * +k }); if (typed.length < this.n) { S.board.set(text()); return true; } if (typed === this.code.join('')) { S.play('unlock', null, { gain: 0.7 }); this.show('correct'); this.fin = 0.8; return false; } typed = ''; S.play('deny', null, { gain: 0.5 }); this.bad = (this.bad || 0) + 1; if (this.bad >= 3) { this.bad = 0; G.alarm('Three wrong codes!'); return false; } S.board.set(text(), 'Wrong'); return true; } }); }
  update(dt) { if (this.later > 0) { this.later -= dt; if (this.later <= 0) this.S.tell(this.say, 6); } if (this.fin) { this.fin -= dt; if (this.fin <= 0) this.done(); return; } if (!this.padSpot) { let best = null, d = Infinity; for (const o of this.notes) { if (o.read) continue; const k = this.G.way(o.goal); if (k < d) { d = k; best = o; } } this.goal = best?.goal || null; this.target = best?.aim; } else if (this.S.board.open && dist(this.S.p, this.padSpot.p) > 2.3) this.S.board.close(); }
  dispose() { super.dispose(); this.G.extra = ''; this.S.board.close(); }
}

/** Stop the needle inside the green. */
class Hack extends Step {
  constructor(G, s) { super(G, s); const p = this.wall(), g = this.box = this.mount(G.gear.terminal(), p, 0.01); this.goal = { room: p.room, p: p.stand, look: p.p }; this.u = g.userData.u; this.need = [3, 4, 5, 6][this.hard]; this.u.uAll.value = this.need; this.n = 0; this.x = 0; this.speed = [0.5, 0.62, 0.74, 0.86][this.hard]; this.zone(); this.t0 = 0; this.main = this.aim({ p: () => this.at(g, 0, 0, 0.07), r: 0.2, title: 'Terminal', line: 'hold to start', hold: 0.8, reach: 2, run: () => { this.on = true; this.S.play('beep', null, { gain: 0.5 }); this.S.tell('Trigger when the needle is in the green.', 5); this.main = this.aim({ p: () => this.at(g, 0, 0, 0.07), r: 0.24, tap: true, plain: true, title: '' }); } }); }
  zone() { this.w = [0.26, 0.21, 0.17, 0.14][this.hard]; let a; do a = rand(0.15, 0.85); while (Math.abs(a - (this.a ?? -1)) < 0.2); this.a = a; }
  update(dt, t) { const u = this.u; this.t0 += dt * this.speed * (1 + 0.06 * this.n); this.x = Math.abs((this.t0 % 2) - 1); u.uX.value = this.x; u.uA.value += (this.a - u.uA.value) * Math.min(1, dt * 12); u.uW.value = this.w; u.uN.value = this.n; u.uT.value = t; u.uBad.value = Math.max(0, u.uBad.value - dt * 2); u.uOn.value += ((this.on ? 0.7 : 0.3 + 0.05 * Math.sin(t * 4)) - u.uOn.value) * Math.min(1, dt * 5); if (this.fin) { this.fin -= dt; if (this.fin <= 0) this.done(); } }
  get hit() { return Math.abs(this.x - this.a) < this.w / 2; }
  press() { const { S, G } = this; if (!this.on || this.fin || S.best !== this.main) return false; if (this.hit) { this.n++; S.play('beep', null, { gain: 0.5, rate: 1 + this.n * 0.1 }); G.app.input.pulse(0.5, 50); if (this.n >= this.need) { this.fin = 0.7; S.play('done', null, { gain: 0.5 }); G.camsOff(); } else this.zone(); } else { this.u.uBad.value = 1; this.n = Math.max(0, this.n - 1); S.play('deny', null, { gain: 0.45 }); G.app.input.pulse(0.9, 120); if (++this.miss >= [99, 5, 4, 3][this.hard]) { this.miss = 0; G.alarm('The terminal noticed you!'); } } return true; }
  miss = 0;
}

/** How far the controller is rolled to one side. */
export function roll(m) { const e = m.elements, r = [e[0], e[1], e[2]], u = [e[4], e[5], e[6]]; return Math.atan2(r[1], u[1]); }
/** A safe: turn the wrist, listen, feel. The dial follows the hand, so turning left brings up higher numbers. */
class Safe extends Step {
  constructor(G, s) { super(G, s); const p = this.wall({ y: 1.38, high: 1.1 }), g = this.box = this.mount(G.gear.safe(), p, 0.005); this.goal = { room: p.room, p: p.stand, look: p.p }; this.n = [2, 3, 3, 4][this.hard]; this.num = 0; this.i = 0; this.open = 0; this.nums = []; let last = 0; for (let i = 0; i < this.n; i++) { let k; do k = Math.floor(rand(3, 37)); while (Math.abs(k - last) < 7); this.nums.push(k); last = k; } this.grab = this.aim({ p: () => this.at(g, -0.02, 0.02, 0.12), r: 0.2, title: 'Safe', line: 'hold and turn your wrist', hold: 1e9, reach: 1.9 }); this.stay = 0; this.lit = []; }
  /** How close the dial is to the right number: 1 is on it. */
  get close() { return Math.max(0, 1 - Math.abs(this.num - this.nums[this.i]) / 8); }
  update(dt, t, { held, inp }) {
    const { S, G, box } = this, U = box.userData; for (let i = 0; i < this.i; i++) S.orbs.list.push([...this.at(box, -0.09 + i * 0.06, 0.225, 0.09), 0.01, 0.2, 1, 0.4]);
    if (this.i >= this.n) { this.open = Math.min(1, this.open + dt * 0.9); const k = this.open * this.open * (3 - 2 * this.open); U.door.rotation.y = -k * 1.75; if (this.open >= 1 && !this.ready) { this.ready = true; if (this.step.item) { const it = this.item = this.put(G.gear.item(this.step.item), this.goal.room, this.at(box, 0, 0, 0.05).filter((_, i) => i !== 1), box.position.y - 0.06, box.rotation.y); this.aim({ p: () => it.position.toArray(), r: 0.16, title: ITEMS[this.step.item].name, line: 'hold to take', hold: 1, run: () => { this.bag(it, this.step.item); this.done(); } }); } else { S.play('coin', null, { gain: 0.5 }); S.tell('A key! That opens the way down.', 4); this.done(); } } return; }
    const using = held && (S.best === this.grab || (this.using && this.near(2.1))), a = S.app.desktop ? inp.yaw * 2.2 : roll(inp.point.matrix); if (using && this.using) { let d = a - this.was; d = Math.atan2(Math.sin(d), Math.cos(d)); const old = Math.round(this.num); this.num = Math.max(0, Math.min(39, this.num + d * 9.5)); const now = Math.round(this.num); if (now !== old) { const c = this.close, on = now === this.nums[this.i]; S.play(on ? 'clunk' : 'tick', this.at(box), { gain: on ? 0.9 : 0.12 + 0.35 * c, rate: on ? 1 : 0.8 + 0.5 * c }); G.app.input.pulse(on ? 1 : 0.08 + 0.35 * c, on ? 90 : 14); } } this.was = a; this.using = using; if (using) G.quiet = 0.3;
    U.dial.rotation.z = this.num / 40 * Math.PI * 2; const on = using && Math.round(this.num) === this.nums[this.i]; this.stay = on ? this.stay + dt : 0; if (this.stay > 0.55) { this.stay = 0; this.i++; S.play('unlock', this.at(box), { gain: 0.5 }); S.sparks.emit(this.at(box, -0.02, 0.02, 0.12), 20, { colour: GREEN, speed: 0.4, size: 0.025 }); if (this.i < this.n) S.tell(`${this.i} of ${this.n}. ${this.nums[this.i] > this.num ? 'The next one is higher.' : 'The next one is lower.'}`, 4); else { this.grab.live = false; S.play('creak', this.at(box), { gain: 0.4, delay: 0.3 }); } }
    this.grab.title = `Safe: ${Math.round(this.num)}`; this.grab.line = using ? on ? 'there! hold still' : this.close > 0.6 ? 'very close...' : 'left: higher, right: lower' : 'hold and turn your wrist';
  }
}

/** Something on a stand with a cushion. */
class OnStand extends Step {
  display(cased) { const { G } = this, p = this.spot(G.places.floor()), turn = Math.atan2(p.stand[0] - p.p[0], p.stand[1] - p.p[1]), h = this.h = 0.98; this.goal = { room: p.room, p: p.stand, look: p.p }; this.c = p.p; this.put(G.gear.stand(h, cased ? 0.4 : 0.34), p.room, p.p, 0, turn); const key = this.step.item; if (key) { this.put(G.gear.cushion(cased ? 0.27 : 0.25), p.room, p.p, h, turn); const g = G.gear.item(key), low = g.userData.low; this.item = this.put(g, p.room, p.p, h + 0.045 + (low ? 0 : g.userData.half[1]), turn); } this.turn = turn; return p; }
}
/** Take it slowly: the pad under it feels every wobble. */
class Steady extends OnStand {
  constructor(G, s) { super(G, s); this.display(); const it = this.item, y = it.position.y; this.t = this.aim({ p: () => it.position.toArray(), r: 0.08, title: ITEMS[s.item].name, line: 'hold and keep pointing', hold: [2.6, 3.4, 4.2, 5][this.hard], run: () => { this.bag(it, s.item); this.done(); } }); this.y = y; this.slips = 0; }
  update(dt, t, { held }) { const { S, G } = this, on = held && S.best === this.t; this.item.position.y = this.y + 0.16 * this.t.part; this.item.rotation.y = this.turn + (this.item.userData.half[0] > 0.3 ? 0 : t * 0.25); if (this.was && !on && this.t.part > 0.25) { this.slips++; S.play('rattle', this.item.position.toArray(), { gain: 0.5 }); G.app.input.pulse(0.8, 100); if (this.hard && this.slips > 2) { this.slips = 0; G.alarm('The pressure pad felt that!'); } else S.tell('Careful! The pad wobbles. Keep holding and pointing.', 4); } if (on && Math.floor(this.t.part * 12) !== this.k) { this.k = Math.floor(this.t.part * 12); S.play('tick', null, { gain: 0.25, rate: 0.8 + this.t.part * 0.6 }); G.app.input.pulse(0.12, 12); } this.was = on; }
}
/** Cut a round hole in the glass. */
class Glass extends OnStand {
  constructor(G, s) {
    super(G, s); this.display(true); const { S } = this, room = this.goal.room, w = 0.4, H = 0.4; this.case = this.put(G.gear.case(w, H), room, this.c, this.h, this.turn); this.case.children[0].onBeforeRender = S.lit.bind(() => S.halls.rooms.get(room)?.air || S.air); if (!s.item) { const b = G.gear.build((k) => { k.lathe('steel', [0, 0, 0], [[0.075, 0], [0.075, 0.03], [0.06, 0.04], [0.001, 0.04]], { seg: 24 }); }); this.put(b, room, this.c, this.h, this.turn); this.item = this.put(G.gear.build((k) => { k.lathe('lens', [0, 0, 0], [[0.05, 0], [0.05, 0.03], [0.042, 0.042], [0.001, 0.046]], { seg: 24 }); }), room, this.c, this.h + 0.035, this.turn); }
    this.r = 0.12; this.a = 0; this.n = V([Math.sin(this.turn), 0, Math.cos(this.turn)]); this.mid = [this.c[0] + this.n.x * (w / 2 + 0.004), this.h + 0.2, this.c[1] + this.n.z * (w / 2 + 0.004)]; this.right = [Math.cos(this.turn), 0, -Math.sin(this.turn)]; this.speed = [1.25, 1.05, 0.95, 0.85][this.hard]; this.slips = 0;
  }
  ring(a, r = this.r) { return [0, 1, 2].map((i) => this.mid[i] + this.right[i] * Math.sin(a) * r + (i === 1 ? Math.cos(a) * r : 0)); }
  hit() { const { ray } = this.S; if (!ray) return null; const d = V(ray.d), k = d.dot(this.n); if (k > -0.05) return null; const t = V(this.mid).sub(V(ray.o)).dot(this.n) / k; return t > 0 && t < 2.2 ? V(ray.o).addScaledVector(d, t).toArray() : null; }
  update(dt, t, { held }) {
    const { S, G } = this, near = this.near(2.1), list = [], TAU = Math.PI * 2; if (this.hole) { this.piece.t += dt; const g = this.piece.g; g.position.y -= dt * this.piece.t * 1.2; g.rotation.x += dt * 1.5; if (g.position.y < this.h - 0.4) g.visible = false; }
    if (!this.hole) {
      const p = near ? this.hit() : null, next = this.ring(this.a + 0.12), off = p ? Math.hypot(...p.map((v, i) => v - next[i])) : 9, cutting = held && off < 0.055; if (cutting) { this.a += dt * this.speed * G.quick; S.sound.keep('cut', 0.16, 0.95 + 0.1 * Math.sin(t * 5)); G.app.input.pulse(0.18, 20); if (Math.random() < dt * 40) S.sparks.emit(next, 1, { colour: [0.8, 0.95, 1], speed: 0.4, fall: 2, size: 0.012, life: 0.4 }); this.on = true; } else if (this.on && this.a > 0.3 && held && off > 0.075 && p) { this.on = false; this.slips++; S.play('scrape', this.mid, { gain: 0.35 }); if (this.hard && this.slips > 3) { this.slips = 0; G.alarm('The glass screeched!'); } else S.tell('Slowly. Follow the light round.', 3); }
      const N = 28; for (let i = 0; i < N; i++) { const a = i / N * TAU, b = (i + 1) / N * TAU, done = b <= this.a; list.push([this.ring(a), this.ring(b), done ? 0.0028 : 0.0011, done ? [0.9, 1, 1] : [0.1, 0.35, 0.5]]); } S.orbs.list.push([...next, 0.013 + 0.003 * Math.sin(t * 8), ...(cutting ? GREEN : BLUE)]); this.next = next; if (p && !cutting) list.push([p, [p[0], p[1] + 0.006, p[2]], 0.004, [1, 1, 1]]);
      if (this.a >= TAU) { this.hole = true; const m = new THREE.Mesh(new THREE.CircleGeometry(this.r, 32), new THREE.MeshBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.25, side: THREE.DoubleSide, fog: false })); m.userData.free = () => { m.geometry.dispose(); m.material.dispose(); }; this.put(m, this.goal.room, [this.mid[0], this.mid[2]], this.mid[1], this.turn); this.piece = { g: m, t: 0 }; S.play('glass', this.mid, { gain: 0.7 }); const key = this.step.item; this.take2 = this.aim({ p: () => this.item.position.toArray(), r: 0.13, title: key ? ITEMS[key].name : 'Switch', line: key ? 'hold to take' : 'hold to press', hold: 1, run: () => { if (key) this.bag(this.item, key); else { S.play('clunk', this.item.position.toArray(), { gain: 0.8 }); G.lasersOff(true); } this.done(); } }); }
    } else { const N = 28; for (let i = 0; i < N; i++) list.push([this.ring(i / N * TAU), this.ring((i + 1) / N * TAU), 0.0022, [0.5, 0.7, 0.8]]); if (this.item && this.step.item) this.item.rotation.y = this.turn + t * 0.4; } S.lines.set(list);
  }
}
/** A cage of upright beams that rest now and then. */
class Cage extends OnStand {
  constructor(G, s) { super(G, s); this.display(); const L = this.level; this.t = -1; this.onFor = L.on * 0.95; this.offFor = L.off * 0.8; this.ring = this.put(G.gear.build((k) => { k.lathe('dark', [0, 0, 0], [[0.3, 0], [0.3, 0.02], [0.24, 0.02]], { seg: 32 }); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283; k.ball('lens', [Math.cos(a) * 0.27, 0.022, Math.sin(a) * 0.27], 0.009, { seg: 6 }); } }), this.goal.room, this.c, this.h - 0.02, 0); this.y = this.item.position.y; this.hand = this.aim({ p: () => this.item.position.toArray(), r: 0.13, title: ITEMS[s.item].name, line: '', hold: [2, 2.6, 3.2, 3.8][this.hard], run: () => { this.bag(this.item, s.item); this.done(); } }); }
  get beams() { const T = this.onFor + this.offFor, k = ((this.t % T) + T) % T; return k < this.onFor ? { on: 1, left: this.onFor - k } : { on: 0, left: T - k }; }
  update(dt, t, { held }) {
    this.t += dt; const { S, G } = this, b = this.beams, soon = !b.on && b.left < 0.9, list = [], part = this.hand.part; this.item.rotation.y = t * 0.5; this.item.position.y = this.y + 0.1 * part; const k = b.on ? 1 : soon ? (Math.sin(t * 38) > 0.1 ? 0.16 : 0) : 0; if (k) for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283, x = this.c[0] + Math.cos(a) * 0.27, z = this.c[1] + Math.sin(a) * 0.27, A = [x, this.h, z], B = [x, this.h + 0.62, z]; list.push([A, B, 0.0065, [0.8 * k, 0.06 * k, 0.03 * k]], [A, B, 0.013, [0.25 * k, 0.02 * k, 0.01 * k]]); } S.lines.set(list);
    const on = held && S.best === this.hand; if (b.on !== this.last) { this.last = b.on; if (this.near(3)) S.play('beep', this.item.position.toArray(), { gain: 0.35, rate: b.on ? 0.6 : 1.2 }); } this.hand.line = b.on ? 'wait...' : soon ? 'let go!' : 'now! hold'; if (b.on) this.hand.part = this.saved || 0; else { if (!on && this.saved) this.hand.part = Math.max(this.hand.part, this.saved); this.saved = this.hand.part; }
    this.grace = b.on && on ? (this.grace || 0) + dt : 0; if (this.grace > 0.35) { this.grace = -1; G.alarm('Your hand was in the beams!'); this.saved = this.hand.part = 0; }
  }
}

/** One of them is real. */
class Scan extends Step {
  constructor(G, s) { super(G, s); const n = Math.min([3, 4, 5, 5][this.hard], 2 + G.places.roomsWith().length); this.left = n; this.list = []; for (let i = 0; i < n; i++) { const p = this.spot(G.places.floor({ near: 1.1 })), turn = Math.atan2(p.stand[0] - p.p[0], p.stand[1] - p.p[1]), h = 1.32; this.put(G.gear.easel(h), p.room, p.p, 0, turn); const g = this.put(G.gear.painting('selfvangogh', 0.44), p.room, [p.p[0] + Math.sin(turn) * 0.05, p.p[1] + Math.cos(turn) * 0.05], h, turn); g.rotation.order = 'YXZ'; g.rotation.x = -0.1; const o = { p, g, goal: { room: p.room, p: p.stand, look: p.p } }; o.aim = this.aim({ p: () => g.position.toArray(), r: 0.2, title: 'Painting', line: 'hold to scan', hold: 1.5, reach: 2.3, on: (dt, k) => { const y = 0.26 - 0.52 * k; S0.lines.set([[this.at(g, -0.2, y, 0.04), this.at(g, 0.2, y, 0.04), 0.004, [0.3, 0.9, 1]]]); S0.sound.keep('hum', 0.08, 1.6); }, run: () => this.scan(o) }); const S0 = this.S; this.list.push(o); } }
  scan(o) { const { S, G } = this, real = this.left < this.list.length && Math.random() < 1 / this.left; this.left--; o.done = true; S.lines.set([]); if (real || !this.left) { S.play('done', null, { gain: 0.5 }); S.tell('Real paint, real cracks. This is the one!', 4, '#9dffb0'); this.found = o; for (const k of this.list) k.aim.live = false; this.aim({ p: () => o.g.position.toArray(), r: 0.2, title: 'The real one', line: 'hold to take', hold: 1.2, colour: GREEN, run: () => { this.bag(o.g, 'painting'); this.done(); } }); } else { S.play('deny', null, { gain: 0.35 }); S.tell(`A copy. ${this.left} left.`, 3); o.stamp = true; } }
  update() { const o = this.found || this.list.filter((k) => !k.done).map((k) => [this.G.way(k.goal), k]).sort((a, b) => a[0] - b[0])[0]?.[1]; this.goal = o?.goal; for (const k of this.list) if (k.stamp) this.S.orbs.list.push([...this.at(k.g, 0, 0.3, 0.04), 0.012, ...RED]); }
}

/** A key card from a belt, or from a table when nobody is on duty. */
class Card extends Step {
  constructor(G, s) { super(G, s); const { S } = this; this.guards = G.guards; if (!this.guards.length) { const p = this.spot(G.places.top() || G.places.floor()), up = p.kind === 'top'; if (!up) this.put(G.gear.stand(0.98, 0.3), p.room, p.p, 0); const g = this.put(G.gear.card(), p.room, p.p, (up ? p.y : 0.98) + 0.012, Math.random() * 3); g.rotation.set(-Math.PI / 2, 0, Math.random() * 3); this.goal = { room: p.room, p: p.stand, look: p.p }; S.tell('Nobody on duty here, but somebody left a key card lying about. Find it.', 6); this.aim({ p: () => g.position.toArray(), r: 0.13, title: 'Key card', line: 'hold to take', hold: 0.8, run: () => { this.got(g.position.toArray()); } }); return; }
    this.cards = this.guards.map((o) => { const g = G.gear.card(); S.adopt(g); S.set.add(g); this.mine.push(g); const aim = this.aim({ p: () => o.view.belt(), r: 0.14, title: 'Key card', line: '', hold: 1.4, reach: 2.1, run: () => { o.brain.curious([...o.brain.p], 1); this.got(o.view.belt()); } }); return { o, g, aim }; }); }
  got(p) { const { S } = this; S.play('coin', null, { gain: 0.6 }); S.play('done', null, { gain: 0.4 }); S.sparks.emit(p, 30, { colour: BLUE, speed: 0.6, size: 0.03, goal: () => this.G.tip() }); S.tell('Got the card. They felt nothing.', 4); this.done(); }
  update(dt) { if (!this.cards) return; let best = null, d = Infinity; for (const { o, g, aim } of this.cards) { const b = o.brain, q = o.view.belt(), v = [this.S.p[0] - b.p[0], this.S.p[1] - b.p[1]], L = Math.hypot(...v) || 1, behind = !b.awake || (v[0] * Math.sin(b.yaw) + v[1] * Math.cos(b.yaw)) / L < 0.25; g.position.set(...q); g.rotation.set(0, b.yaw + Math.PI, 0); g.visible = o.view.group.visible && b.awake || !b.awake; if (!b.awake) g.position.y = 0.75; g.userData.air = o.view.group.userData.air; aim.live = b.mode !== 'chase' && behind; aim.line = 'hold to lift it'; const w = dist(b.p, this.S.p); if (w < d) { d = w; best = o; } } this.prey = best; this.goal = null; if (best) { const b = best.brain, back = [b.p[0] - Math.sin(b.yaw) * 1.05, b.p[1] - Math.cos(b.yaw) * 1.05]; this.goal = { room: this.S.roomOf(b.p) && [...this.S.halls.rooms.entries()].find(([, e]) => e === this.S.roomOf(b.p))?.[0], p: back, look: b.p, soft: true }; if (!this.goal.room) this.goal = null; } }
}

/** The lift: to the next floor, or out. */
class Lift extends Step {
  constructor(G, s) { super(G, s); const p = G.places.lift; this.goal = { room: p.room, p: p.stand, look: p.p }; G.liftView.userData.say?.(s.do === 'exit' ? 'EXIT' : 'LIFT', '#58ff9a'); this.t = this.aim({ p: () => [p.p[0] + (p.n?.[0] || 0) * 0.12, 1.15, p.p[1] + (p.n?.[1] || 0) * 0.12], r: 0.27, title: s.do === 'exit' ? 'The way out' : 'Lift', line: 'hold the trigger', hold: 0.9, reach: 2.4, colour: GREEN, run: () => { this.open = 0.001; this.S.play('beep', null, { gain: 0.5, rate: 0.75 }); this.S.play('clunk', [p.p[0], 1, p.p[1]], { gain: 0.6 }); } }); }
  update(dt) { const { G } = this, chased = G.guards.some((o) => o.brain.mode === 'chase'); this.t.live = !chased; this.t.line = 'hold the trigger'; if (chased && this.near(1.6) && G.clock > (this.told || 0)) { this.told = G.clock + 6; this.S.tell('Not with a guard behind you. Lose them first.', 4); } if (this.open) { G.hush = 0.5; this.open = Math.min(1, this.open + dt * 0.8); G.liftView.userData.set?.(this.open); if (this.open >= 1) this.done(); } }
}

export const KINDS = { talk: Talk, walk: Walk, power: Power, code: Code, hack: Hack, safe: Safe, steady: Steady, glass: Glass, cage: Cage, scan: Scan, card: Card, lift: Lift, exit: Lift };
export { face };
