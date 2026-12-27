// The player in a duel: a body in armour that follows the headset and both hands, and a weapon with real weight.
// The grip is always exactly where the controller is. The blade behind it has to be brought round, and it stops where it hits.
import * as THREE from 'three';
import { Fighter, WEAR } from './duel-body.js';
import { Height, ARROW, Plate, WEAPONS } from './duel-moves.js';
import { Breath, Contacts } from './duel-touch.js';

const V3 = THREE.Vector3, Q4 = THREE.Quaternion, UP = new V3(0, 1, 0), M = new THREE.Matrix4(), clamp = (x, a, b) => Math.max(a, Math.min(b, x)), turn = (a) => Math.atan2(Math.sin(a), Math.cos(a)), frame = (e, d) => { const x = e.clone().addScaledVector(d, -e.dot(d)).normalize(); return new Q4().setFromRotationMatrix(M.makeBasis(x, d, x.clone().cross(d))); };
const OPEN = ['bascinet', 'visor', 'cape', 'spikes', 'greathelm', 'head', 'eyes', 'brows', 'hair']; // never in front of the player's own eyes
/** What the player wears against each kind of opponent. */
const MINE = { shard: { wear: 'shards', cloth: [0.05, 0.06, 0.10], steel: [0.42, 0.47, 0.56], trim: [0.85, 0.72, 0.42] }, steel: { wear: 'knight', cloth: [0.06, 0.09, 0.18], steel: [0.62, 0.64, 0.70], trim: [0.8, 0.62, 0.34] } };

/** Part of the way from one direction to another, along the arc between them. */
const bend = (a, b, k) => { const q = new Q4().setFromUnitVectors(a, b); return a.clone().applyQuaternion(new Q4().slerp(q, k)).normalize(); };

/** A thing that turns after the hand like something with weight: a spring on its direction. */
export class Swing {
  constructor() { this.q = new Q4(); this.w = new V3(); this.weak = 0; this.grip = 1; this.most = 22; }
  /** speed: how quickly it follows, in radians a second. A steady swing is followed without falling behind; only a sudden change shows the weight. */
  step(dt, to, speed) {
    this.weak = Math.max(0, this.weak - dt); this.grip = this.weak > 0 ? Math.min(this.grip, 0.12) : Math.min(1, this.grip + dt / 0.26); /* after a clash the hand takes the blade back smoothly, not with a jerk */ const firm = this.grip * this.grip * (3 - 2 * this.grip), k = speed * (0.22 + 0.78 * firm), n = Math.max(1, Math.ceil(dt * 300)), h = dt / n, r = new Q4(), a = new V3(), lead = new V3();
    const T = this.to ||= to.clone(), own = this.own ||= new V3(); r.copy(T).invert().premultiply(to); if (r.w < 0) r.set(-r.x, -r.y, -r.z, -r.w); { const s = Math.hypot(r.x, r.y, r.z), t = 2 * Math.atan2(s, r.w); lead.set(r.x, r.y, r.z).multiplyScalar(s > 1e-6 ? t / s / Math.max(dt, 0.004) : 0); if (lead.length() > 24) lead.setLength(24); own.lerp(lead, 0.6); T.copy(to); } lead.copy(own).multiplyScalar(firm * clamp(speed / 60, 0.2, 0.9));
    for (let i = 0; i < n; i++) { r.copy(this.q).invert().premultiply(to); if (r.w < 0) r.set(-r.x, -r.y, -r.z, -r.w); const s = Math.hypot(r.x, r.y, r.z), t = 2 * Math.atan2(s, r.w); a.set(r.x, r.y, r.z).multiplyScalar(s > 1e-6 ? t / s : 2); this.w.addScaledVector(a, k * k * h).sub(lead).multiplyScalar(Math.exp(-1.7 * k * h)).add(lead); const l = this.w.length(); if (l > this.most) this.w.multiplyScalar(this.most / l); if (l > 1e-5) this.q.premultiply(r.setFromAxisAngle(a.copy(this.w).divideScalar(l), Math.min(l, 60) * h)).normalize(); }
  }
  /** It ran into steel: it springs back, and for a moment the hand has little say. */
  bounce(k = 0.3, seconds = 0.15) { this.w.multiplyScalar(-k); this.weak = seconds; }
  drag(k = 0.55) { this.w.multiplyScalar(k); this.grip = Math.min(this.grip, 0.45); }
}

export class Hero {
  /** C: the same things a Foe gets. */
  constructor(C) { this.C = C; this.swing = new Swing(); this.touch = new Contacts(); this.breath = new Breath(0.24); this.p = new V3(); this.v = new V3(); this.head = new V3(0, 1.6, 0); this.stand = 0; this.yaw = 0; this.arm = { l: true, r: true }; this.health = 100; this.wounds = {}; this.samples = []; this.arrows = []; this.feet = null; this.side = 'r'; this.fresh = true; this.speed = 0; this.cutId = 0; this.idle = 9; this.shake = 0; this.swapped = false; this.slip = 0; this.way = -1; this.ease = null; this.stab = null; }

  /** Puts armour on. shard: the enchanted plate. */
  arrive(shard, glow = [0.4, 0.7, 1]) { this.leave(); const L = shard ? { ...MINE.shard, glow } : MINE.steel; this.look = L; this.plate = shard ? new Plate(1.15) : null; this.body = new Fighter(this.C.renderer, this.C.data, this.C.shared, { ...L, near: true, wear: WEAR[L.wear].filter((k) => !OPEN.includes(k)) }); this.body.clean(); this.body.material.uniforms.uNear.value = 0.27; this.C.root.add(this.body.group); this.health = 100; this.wounds = {}; this.arm = { l: true, r: true }; this.feet = null; this.dead = false; }
  leave() { if (!this.body) return; this.body.gone = true; this.C.root.remove(this.body.group); this.body.dispose(); this.body = null; }
  take(id, blade = 0) {
    this.lay(); this.touch.clear(); this.id = id; this.blade = blade; const W = this.W = WEAPONS[id]; this.weapon = this.C.gear.weapon(id, blade); this.C.root.add(this.weapon); this.board = 1; if (W.shield) { this.shield = this.C.gear.shield([0.55, 0.62, 0.85]); this.C.root.add(this.shield); }
    this.form = id === 'shard' ? 0 : 1; this.samples = []; for (const part of W.parts) { const n = part.kind === 'point' ? 1 : Math.max(2, Math.round((part.to - part.from) / 0.17)); for (let i = 0; i < n; i++) this.samples.push({ part, l: part.kind === 'point' ? part.to : part.from + (part.to - part.from) * (i + 0.5) / n, was: new V3(), now: new V3() }); } this.samples.sort((a, b) => b.l - a.l); this.fresh = true; this.both = false; if (id === 'shard') { this.trail ||= new Trail(); this.C.root.add(this.trail.mesh); this.trail.clear(this.weapon.glow); }
  }
  lay() { for (const k of ['weapon', 'shield']) if (this[k]) { this.C.root.remove(this[k]); this[k] = null; } if (this.trail) this.C.root.remove(this.trail.mesh); if (this.hand) this.C.root.remove(this.hand); this.hand = null; for (const a of this.arrows) this.C.root.remove(a.o); this.arrows = []; this.W = null; this.id = null; this.both = false; this.stab = null; this.slip = 0; this.ease = null; }

  /** Is this hand closed around something? */
  static holds(h) { return !!(h?.ok && (h.trigger || h.grip)); }
  /** hands: { main, off } in the house frame, each { ok, p, q, trigger, side } or not ok. */
  update(dt, head, look, hands) {
    this.head.copy(head); { /* the neck, not the eyes: whoever looks down at himself has not crouched */ const k = (this.stand || 1.6) / 1.7, N = this.nod || { up: UP, on: look }; this.neck = head.clone().addScaledVector(N.on, -0.085 * k).addScaledVector(N.up, -0.11 * k); this.level = this.neck.y + 0.11 * k; this.stand = (this.tall ||= new Height()).step(dt, this.level); } let { main, off } = hands; if (this.swapped) [main, off] = [off, main]; if (main.ok && !this.arm[main.side]) [main, off] = [off, main]; if (off.ok && !this.arm[off.side]) off = { ok: false }; this.main = main; this.off = off;
    if (this.W) { if (this.W.bow) this.archery(dt, main, off); else this.wield(dt, main, off); } if (this.body) this.wear(dt, look); this.idle += dt; this.shake = Math.max(0, this.shake - dt * 3);
  }
  wield(dt, main, off) {
    const { W, swing } = this; if (!main.ok) return; const tip = this.tilt || 0, d = new V3(0, -Math.sin(tip), -Math.cos(tip)).applyQuaternion(main.q), e = new V3(0, -Math.cos(tip), Math.sin(tip)).applyQuaternion(main.q); this.side = main.side;
    // The second hand holds only for as long as its trigger (or grip button) is pressed. Hold with both and let go with either one, and the weapon is in the other
    const two = W.hands === 2 || (W.shield && !this.shield), lo = -(W.tail - 0.02), hi = W.lead ? 0.95 : 0.04, tight = Hero.holds; if (this.fresh) { this.slip = 0; this.ease = null; this.both = false; } this.swapT = (this.swapT ?? 9) + dt;
    if (two && off.ok) {
      const a = off.p.clone().sub(main.p), L = a.length(), now = new V3(0, 1, 0).applyQuaternion(swing.q);
      if (!this.both) {
        if (this.swapT < 0.22 && !tight(main) && !tight(off)) { this.swapT = 9; return this.pass(dt, main, off); } // both hands opened, one a blink after the other: it stays where it was
        const l = a.dot(now), side = a.clone().addScaledVector(now, -l).length(), at = l - this.slip; if (tight(off) && this.swapT > 0.05 && side < 0.11 + 0.2 * Math.abs(l) && Math.abs(l) > 0.035 && at > lo - 0.16 && at < hi + 0.12) { this.both = true; this.firm = false; this.way = Math.sign(l); this.grab(main); this.C.on('hold', this); }
      } else {
        if (tight(main)) this.firm = true; if (!tight(off)) { this.both = false; this.grab(main); } else if (!tight(main) && (this.firm || L > hi - lo + 0.25)) { this.swapT = 0; return this.pass(dt, main, off); } else if (L > hi - lo + 0.45) { this.both = false; this.grab(main); }
      }
      // Two hands make a line, and that line is the weapon. Close together they say little, and then the wrist decides
      if (this.both) { const dir = a.divideScalar(L || 1).multiplyScalar(this.way), say = clamp((L - 0.045) / 0.09, 0, 1) * clamp((dir.dot(d) + 1) / 0.35, 0, 1); if (say > 0.002) d.copy(bend(d, dir, say)); const at = clamp(-this.slip, this.way < 0 ? Math.min(lo + L, hi) : lo, this.way < 0 ? hi : Math.max(lo, hi - L)); this.slip += (-at - this.slip) * (1 - Math.exp(-dt * 10)); }
    } else this.both = false; if (!this.both) this.slip *= Math.exp(-dt * (W.lead ? 1.3 : 2.5));
    const to = frame(e, d), speed = W.swing[this.both ? 1 : 0]; if (this.ease) { /* a hand that comes or goes never makes the blade jump */ this.ease.t += dt / 0.2; if (this.ease.t >= 1) this.ease = null; else { const k = this.ease.t; to.slerp(main.q.clone().multiply(this.ease.q), 1 - k * k * (3 - 2 * k)); } } this.goal = to.clone(); swing.most = 27 - 3 * W.heft; if (this.fresh) { swing.q.copy(to); swing.w.set(0, 0, 0); swing.to = swing.own = null; this.p.copy(main.p); this.touch.clear(); } const was0 = this.p.clone(); swing.step(dt, to, speed); this.p.copy(main.p).addScaledVector(UP.clone().applyQuaternion(swing.q), this.slip); this.v.lerp(this.p.clone().sub(was0).divideScalar(Math.max(dt, 0.004)), 0.65); this.aimed = new V3(0, 1, 0).applyQuaternion(to); this.gone = this.touch.hold(this, dt, this.id !== 'shard' && !this.stab); this.stab?.hold(this, dt); if (this.slip) this.p.copy(main.p).addScaledVector(UP.clone().applyQuaternion(swing.q), this.slip);
    this.lie(); for (const s of this.samples) { s.was.copy(s.now); s.now.copy(this.p).addScaledVector(this.dir, s.l); if (this.fresh) s.was.copy(s.now); }
    this.a0 = this.fresh ? null : this.a; this.b0 = this.fresh ? null : this.b; this.a = this.p.clone().addScaledVector(this.dir, W.parry[0]); this.b = this.p.clone().addScaledVector(this.dir, W.length); this.tipV = this.at(W.length); const was = this.speed; this.speed = this.tipV.length(); if (this.speed > 3 && was <= 3) { this.cutId++; this.landed = false; this.C.on('swish', this, this.speed); } if (was > 3 && this.speed <= 3) this.idle = this.landed ? 9 : 0; this.fresh = false;
    if (this.form < 1) { this.form = Math.min(1, this.form + dt / 1.1); this.weapon.material.uniforms.uForm.value = this.form; } this.trail?.step(dt, this.p.clone().addScaledVector(this.dir, 0.35), this.b, this.id === 'shard' ? clamp((this.speed - 3.5) / 9, 0, 1) : 0);
    if (this.shield) { this.shield.visible = off.ok; if (off.ok) { const n = new V3(0, -1, 0).applyQuaternion(off.q), u = new V3(0, 0, -1).applyQuaternion(off.q), k = 1 - Math.exp(-dt * 26); this.shieldN = (this.shieldN || n.clone()).lerp(n, k).normalize(); this.shieldU = (this.shieldU || u.clone()).lerp(u, k); this.shieldU.addScaledVector(this.shieldN, -this.shieldU.dot(this.shieldN)).normalize(); this.shield.position.copy(off.p).addScaledVector(this.shieldN, 0.075); this.shield.quaternion.setFromRotationMatrix(M.makeBasis(this.shieldU.clone().cross(this.shieldN), this.shieldU, this.shieldN)); this.shield.normal = this.shieldN; } }
  }
  /** The grip changes: from here the blade turns over into its new line, instead of jumping there. */
  grab(main) { const q = this.goal || this.swing.q; this.ease = { q: main.q.clone().invert().multiply(q), t: 0 }; }
  /** The weapon goes over into the other hand, exactly where that hand is holding it. */
  pass(dt, main, off) {
    this.swapped = !this.swapped; this.both = false; const now = UP.clone().applyQuaternion(this.swing.q); this.slip = clamp(this.p.clone().sub(off.p).dot(now), -1, 1); this.grab(off); this.swing.to = this.swing.own = null; this.main = off; this.off = main; this.C.on('hold', this); this.C.on('pass', this); this.wield(dt, off, main);
  }
  lie() { const { swing } = this; this.dir = new V3(0, 1, 0).applyQuaternion(swing.q); this.edge = new V3(1, 0, 0).applyQuaternion(swing.q); this.weapon.position.copy(this.p); this.weapon.quaternion.copy(swing.q); }
  /** It has just met something: it stops there at once, and is not seen inside it first. */
  settle() { this.touch.hold(this, 0, this.id !== 'shard'); this.lie(); for (const s of this.samples) s.now.copy(this.p).addScaledVector(this.dir, s.l); this.a = this.p.clone().addScaledVector(this.dir, this.W.parry[0]); this.b = this.p.clone().addScaledVector(this.dir, this.W.length); }
  /** How fast the weapon moves `l` metres from the grip. */
  at(l) { return this.swing.w.clone().cross(this.dir.clone().multiplyScalar(l)).add(this.v); }

  // ---------- the bow: an arrow from over the shoulder, onto the string, pull, let go ----------

  archery(dt, main, off) {
    if (!off.ok) { [main, off] = [off, main]; if (!off.ok) return; } const up = new V3(0, 0, -1).applyQuaternion(off.q), fwd = new V3(0, -1, 0).applyQuaternion(off.q), held = main.ok && main.trigger, pulling = this.nocked && held; this.side = main.side || 'r';
    if (pulling) { const f = off.p.clone().sub(main.p), L = f.length(); if (L > 0.16) fwd.copy(f.divideScalar(L)); up.addScaledVector(fwd, -up.dot(fwd)).normalize(); } const x = up.clone().cross(fwd).normalize(), q = new Q4().setFromRotationMatrix(M.makeBasis(x, x.clone().cross(fwd).negate(), fwd)); if (this.fresh) this.swing.q.copy(q); this.swing.q.slerp(q, 1 - Math.exp(-dt * 34)); this.p.copy(off.p); this.weapon.position.copy(off.p); this.weapon.quaternion.copy(this.swing.q); this.dir = new V3(0, 1, 0).applyQuaternion(this.swing.q); const F = new V3(0, 0, 1).applyQuaternion(this.swing.q); this.a = off.p.clone().addScaledVector(this.dir, -0.6); this.b = off.p.clone().addScaledVector(this.dir, 0.6); this.speed = 0; this.tipV = new V3(); this.fresh = false;
    if (main.ok) {
      const rel = main.p.clone().sub(this.head), back = -(rel.x * Math.sin(this.yaw) + rel.z * Math.cos(this.yaw)), reach = back > -0.05 && rel.y > -0.34 && rel.length() < 0.6; if (reach && !this.hand && !this.over) this.C.on('quiver', this); this.over = reach;
      if (held && !this.gripWas && reach && !this.hand) { this.hand = this.C.gear.weapon('arrow'); this.C.root.add(this.hand); this.C.on('draw', this); } this.gripWas = held;
    }
    if (this.hand) {
      const string = off.p.clone().addScaledVector(F, -0.12); if (!this.nocked && main.ok && held && main.p.distanceTo(string) < 0.15) { this.nocked = true; this.pull = 0; this.C.on('nock', this); }
      if (this.nocked && held) { const L = clamp(main.p.distanceTo(off.p), 0.12, 0.74), was = this.pull; this.pull = L - 0.12; if (Math.floor(this.pull * 22) !== Math.floor(was * 22)) this.C.on('pull', this, this.pull); this.lay2(off.p.clone().addScaledVector(F, -L), F); this.C.gear.pull(this.weapon, new V3(0, 0, -L)); }
      else if (this.nocked) { this.C.gear.pull(this.weapon, null); this.nocked = false; if (this.pull > 0.13) { const k = Math.min(1, this.pull / 0.52), a = { o: this.hand, p: this.hand.position.clone(), v: F.clone().multiplyScalar(ARROW.speed * (0.35 + 0.65 * k)), t: 0, live: true }; this.arrows.push(a); if (this.arrows.length > 16) { const old = this.arrows.shift(); old.o.parent?.remove(old.o); } this.hand = null; this.C.on('loose', this, k); } }
      else if (main.ok && held) { const d = new V3(0, 0, -1).applyQuaternion(main.q), f = new V3(0, -1, 0).applyQuaternion(main.q); this.lay2(main.p.clone().addScaledVector(d, -0.02), d.lerp(f, 0.35).normalize()); } else { this.C.root.remove(this.hand); this.hand = null; }
    }
  }
  lay2(p, d) { this.hand.position.copy(p); this.hand.quaternion.setFromUnitVectors(UP, d); }
  /** Moves the arrows that are in the air. hit(arrow, from, to) returns true when one has stuck in something. */
  fly(dt, hit) { for (const a of this.arrows) { if (!a.live) continue; a.t += dt; a.v.y -= 9.8 * dt; const d = a.v.clone().normalize(), from = a.p.clone().addScaledVector(d, ARROW.length * 0.6), next = a.p.clone().addScaledVector(a.v, dt), to = next.clone().addScaledVector(d, ARROW.length); if (hit(a, from, to)) { a.live = false; continue; } a.p.copy(next); if (to.y < 0.01) { a.live = false; this.C.on('stuck', this, a); } if (a.t > 4) { a.live = false; a.o.visible = false; } a.o.position.copy(a.p); a.o.quaternion.setFromUnitVectors(UP, d); } }

  // ---------- the body ----------

  wear(dt, look) {
    const { body, head, neck } = this, size = clamp(this.stand / 1.93, 0.67, 1.08), D = this.C.data, to = Math.atan2(look.x, look.z), h = this.W && this.main?.ok ? this.main.p.clone().sub(head) : null, lean = h && Math.hypot(h.x, h.z) > 0.25 ? clamp(turn(Math.atan2(h.x, h.z) - to) + (this.side === 'r' ? 0.35 : -0.35), -0.5, 0.5) * 0.4 : 0; if (this.feet === null) this.yaw = to; this.yaw += turn(to + lean - this.yaw) * Math.min(1, dt * 7);
    const f = [Math.sin(this.yaw), Math.cos(this.yaw)], o = body.o, down = clamp((this.stand - this.level) / size - 0.015, -0.03, 0.62), peek = clamp((-(this.nod?.on.y || 0) - 0.5) / 0.35, 0, 1), back = (0.065 + Math.max(0, down) * 0.22 + 0.17 * peek) * size; /* look down, and the breastplate gives way so that you can see your own feet */ body.size = size; body.yaw = this.yaw; body.at.set(neck.x - f[0] * back, 0, neck.z - f[1] * back); o.hips.set(0, D.rest[D.index.pelvis].y - 0.03 - down * 0.86, -down * 0.18); o.hipsQ.setFromEuler(new THREE.Euler(down * 0.35, 0, 0)); o.chestQ.setFromEuler(new THREE.Euler(0.04 + down * 0.9 - 0.24 * peek, 0, 0)); o.headQ.copy(o.chestQ);
    const ahead = 0.28 * peek * size, spot = (s) => [body.at.x + f[1] * 0.13 * s * size + f[0] * (0.05 * s * size + ahead), body.at.z - f[0] * 0.13 * s * size + f[1] * (0.05 * s * size + ahead)]; this.feet ||= { l: { s: 1, p: spot(1), t: 1, yaw: this.yaw }, r: { s: -1, p: spot(-1), t: 1, yaw: this.yaw } };
    // Real steps, whether your own legs carry you or the stick does: one foot stands while the other swings to where you will be when it lands
    const F2 = this.feet, was = this.wasAt || [body.at.x, body.at.z], mine = dt > 0 ? [(body.at.x - was[0]) / dt, (body.at.z - was[1]) / dt] : [0, 0]; this.wasAt = [body.at.x, body.at.z]; this.vel ||= [0, 0]; const go = this.going ? Math.hypot(...this.going) : 0; for (const i of [0, 1]) this.vel[i] += ((go > 0.15 ? this.going[i] : clamp(mine[i], -2, 2)) - this.vel[i]) * Math.min(1, dt * 9); const V = this.vel, sp = Math.hypot(...V), T = clamp(0.47 - 0.045 * sp, 0.29, 0.44), walks = go > 0.5; let next = null; for (const [k, other] of [['l', 'r'], ['r', 'l']]) { const F = F2[k], w = spot(F.s), far = Math.hypot(w[0] - F.p[0], w[1] - F.p[1]) + (walks ? 0 : Math.abs(turn(this.yaw - F.yaw)) * 0.15), late = Math.hypot(w[0] - F.p[0], w[1] - F.p[1]) > 1.6; if (late) { F.p = [...w]; F.t = 1; } F.far = far; F.free = F.t >= 1 && F2[other].t >= (walks ? (sp > 3 ? 0.88 : 0.97) : 0.6); } for (const k of ['l', 'r']) if (F2[k].free && F2[k].far > (walks ? 0.10 : 0.14) && (!next || F2[k].far > F2[next].far) && !(walks && this.lastFoot === k && F2[k].far < 0.5)) next = k; if (next) { const F = F2[next]; F.t = 0; F.from = [...F.p]; this.lastFoot = next; }
    let beat = 0, lift = 0; for (const k of ['l', 'r']) {
      const F = F2[k]; if (F.t < 1) { F.t = Math.min(1, F.t + dt / (walks ? T : 0.24)); const w = spot(F.s), q = F.t * F.t * (3 - 2 * F.t), on = walks ? T * (1 - F.t) + T * 0.46 : 0; F.p = [F.from[0] + (w[0] + V[0] * on - F.from[0]) * q, F.from[1] + (w[1] + V[1] * on - F.from[1]) * q]; F.yaw += turn(this.yaw - F.yaw) * Math.min(1, dt * 12); if (walks) { beat = Math.cos(F.t * Math.PI * 2) * -1; lift = Math.sin(F.t * Math.PI) - 0.5; } if (F.t === 1) this.C.on('step', this, F); }
      const air = F.t < 1 ? Math.sin(Math.PI * F.t) : 0, w = spot(F.s), trail = walks ? ((w[0] - F.p[0]) * V[0] + (w[1] - F.p[1]) * V[1]) / (sp || 1) : 0, heel = walks && F.t >= 1 ? clamp((trail - 0.12) / 0.4, 0, 1) : 0, y = air * (walks ? 0.07 + 0.035 * Math.min(4, sp) : 0.06) + heel * 0.06; /* the heel comes up behind you, the toes point up before they land */ o.feet[k] = { p: body.in(new V3(F.p[0], y, F.p[1])), yaw: turn(F.yaw - this.yaw) + F.s * (walks ? 0.06 : 0.16), pitch: heel * 0.55 + (F.t < 1 && walks ? 0.75 * (1 - F.t) ** 2 - 0.30 * Math.sin(Math.PI * F.t) * F.t : 0) }; }
    const ease = Math.min(1, dt * 14), much = walks ? Math.min(1, sp / 2.4) : 0; this.beat = (this.beat || 0) + (beat * much - (this.beat || 0)) * ease; this.lift = (this.lift || 0) + (lift * much * (sp > 3 ? 0.026 : 0.017) - (this.lift || 0)) * ease; if (much > 0.05) { o.hips.y -= 0.022 * much; o.hips.x += 0.018 * much * ((F2.l.t < 1 ? -1 : 1) * (1 - Math.abs(lift))); }
    const local = (v) => v.clone().applyAxisAngle(UP, -this.yaw), put = (H, d, e) => ({ p: body.in(H.p.clone()), d: local(d), e: local(e) }); o.hands.l = o.hands.r = null; const own = (H) => [new V3(0, 0, -1).applyQuaternion(H.q), new V3(0, -1, 0).applyQuaternion(H.q)];
    const { main, off } = this; if (main?.ok) { const [d, e] = own(main); o.hands[main.side] = this.dir && this.W && !this.W.bow ? put(main, this.dir, this.edge) : put(main, d, e); } if (off?.ok) { const [d, e] = own(off); if (this.both && this.W && !this.W.bow) { const l = off.p.clone().sub(this.p).dot(this.dir), at = this.p.clone().addScaledVector(this.dir, (() => { const me = -this.slip, x = clamp(l, -(this.W.tail - 0.02), this.W.lead ? 0.95 : 0.04); return Math.abs(x - me) < 0.085 ? me + this.way * 0.085 : x; })()); o.hands[off.side] = put({ p: at }, this.dir, this.edge); } else o.hands[off.side] = put(off, d, e); }
    for (const s of ['l', 'r']) if (!this.arm[s]) o.hands[s] = null; body.solve(); this.chest = body.bone('spine_03', this.chest || new V3()); this.hip = body.bone('pelvis', this.hip || new V3());
  }
  dispose() { this.lay(); this.leave(); this.trail?.dispose(); }
}

/** The arc of light that a titan blade leaves in the air: brightest just inside the point, fading out to both sides and with time. */
export class Trail {
  constructor(n = 16) {
    this.n = n; this.list = []; const g = new THREE.BufferGeometry(), idx = []; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 9), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(n * 3), 1).setUsage(THREE.DynamicDrawUsage)); for (let i = 0; i < n - 1; i++) for (const k of [0, 1]) { const a = i * 3 + k; idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); } g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { uLight: { value: new V3(0.4, 0.7, 1) } }, vertexShader: 'attribute float glow; varying float vG; void main() { vG = glow; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }', fragmentShader: 'varying float vG; uniform vec3 uLight; void main() { gl_FragColor = vec4( uLight * vG * vG, 1.0 ); }' })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 13; this.mesh.visible = false;
  }
  clear(glow) { this.list.length = 0; if (glow) this.mesh.material.uniforms.uLight.value.set(...glow); this.mesh.visible = false; }
  step(dt, a, b, k) { for (const s of this.list) s.k *= Math.exp(-dt * 13); this.list.unshift({ a: a.clone(), b: b.clone(), m: a.clone().lerp(b, 0.8), k }); if (this.list.length > this.n) this.list.pop(); const P = this.mesh.geometry.attributes.position, G = this.mesh.geometry.attributes.glow; let top = 0; for (let i = 0; i < this.n; i++) { const s = this.list[Math.min(i, this.list.length - 1)], f = 1 - i / (this.n - 1); [s.a, s.m, s.b].forEach((v, j) => { P.setXYZ(i * 3 + j, v.x, v.y, v.z); G.setX(i * 3 + j, j === 1 ? s.k * f * 0.6 : 0); }); top = Math.max(top, s.k); } P.needsUpdate = G.needsUpdate = true; this.mesh.visible = top > 0.02; }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

/** Light round an opponent's blade, always turned towards you, so that you can see it even when it points straight at your eyes. It swells while he draws back: that is the warning. */
export class Halo {
  constructor() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.Float32BufferAttribute([-1, 0, 1, 0, -1, 1, 1, 1], 2)); g.setIndex([0, 1, 2, 1, 3, 2]);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uTone: { value: new V3() }, uK: { value: 0 } }, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }', fragmentShader: 'varying vec2 vUv; uniform vec3 uTone; uniform float uK; void main() { float x = abs( vUv.x ), y = vUv.y, k = ( pow( 1.0 - x, 2.0 ) * 0.75 + smoothstep( 0.30, 0.0, x ) * 0.45 ) * smoothstep( 0.0, 0.10, y ) * smoothstep( 1.0, 0.93, y ) * uK; gl_FragColor = vec4( uTone * k, k * 0.55 ); }' })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 12; this.mesh.visible = false;
  }
  /** a, b: grip and point; eye: yours; k: how strong. */
  set(a, b, eye, tone, k) { this.mesh.visible = k > 0.02; if (!this.mesh.visible) return; const d = b.clone().sub(a), side = d.clone().cross(eye.clone().sub(a)), l = side.length(); if (l < 1e-4) return; side.multiplyScalar((0.055 + 0.075 * k) / l); const e = b.clone().addScaledVector(d, 0.05), P = this.mesh.geometry.attributes.position; [a.clone().sub(side), a.clone().add(side), e.clone().sub(side), e.clone().add(side)].forEach((v, i) => P.setXYZ(i, v.x, v.y, v.z)); P.needsUpdate = true; this.mesh.material.uniforms.uTone.value.set(...tone); this.mesh.material.uniforms.uK.value = k; }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
