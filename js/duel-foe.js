// The opponent's body: where he stands, how he holds and swings his weapon, how he takes a hit and how he goes down.
import * as THREE from 'three';
import { Fighter, WEAR } from './duel-body.js';
import { Brain, GUARDS, parry, Plate, slerp, Strike, STRIKES, target, vec, WEAPONS } from './duel-moves.js';

const V3 = THREE.Vector3, E = new THREE.Euler(0, 0, 0, 'YXZ'), { mix, unit, clamp, smooth, add, sub, len } = vec, turn = (a) => Math.atan2(Math.sin(a), Math.cos(a)), arr = (v) => [v.x, v.y, v.z];
export const WALK = 1.05; // metres a second: nobody runs in this game

export class Foe {
  constructor(C, level, weapon, at, yaw, shard = null) {
    this.C = C; this.L = level; this.id = weapon; this.W = WEAPONS[weapon]; this.body = new Fighter(C.renderer, C.data, C.shared, { wear: WEAR[shard ? 'shards' : level.wear], size: level.size, ...(shard || level).look }); this.body.clean(); this.shard = shard; this.plate = shard ? new Plate(shard.plate) : null; this.wounds = {}; this.brain = new Brain(level, weapon); this.at = [...at]; this.v = [0, 0]; this.yaw = yaw; this.health = level.health; this.dead = false; this.t = Math.random() * 9; this.jolt = [0, 0]; this.joltV = [0, 0]; this.bob = 0; this.cape = 0.1; this.capeV = 0;
    this.weapon = C.gear.weapon(weapon, shard?.blade || 0); this.shield = this.W.shield ? C.gear.shield(level.id === 'champion' ? [0.5, 0.28, 0.28] : [0.85, 0.85, 0.9]) : null; C.root.add(this.body.group, this.weapon, ...(this.shield ? [this.shield] : [])); const G = GUARDS[this.brain.guard]; this.m = { hand: [...G.hand], dir: unit(G.dir), edge: [0, 0, 1], twist: G.twist, lean: G.lean }; this.off = { p: [0.22, 1.2, 0.36], n: [0.2, 0, 1] };
    this.scale = level.size; this.feet = { l: this.foot(1), r: this.foot(-1) }; this.grip = new V3(); this.tip = new V3(); this.was = { grip: new V3(), tip: new V3() }; this.arm = { r: true, l: true }; this.swing = 0; this.struck = true; this.pose(0); this.was.grip.copy(this.grip); this.was.tip.copy(this.tip); this.head = new V3(0, 1.8, 0);
  }
  get forward() { return [Math.sin(this.yaw), Math.cos(this.yaw)]; }
  spot(s) { const [fx, fz] = this.forward, side = 0.16 * this.scale, ahead = (s > 0 ? 0.20 : -0.22) * this.scale; return [this.at[0] + fz * side * s + fx * ahead, this.at[1] - fx * side * s + fz * ahead]; }
  foot(s) { const p = this.spot(s); return { s, p, from: p, to: p, yaw: this.yaw + (s > 0 ? 0.15 : -0.75), y: 0, t: 1 }; }
  /** From the house into his own space, as numbers. */
  local(p) { const v = this.body.in(new V3(...(p.isVector3 ? arr(p) : p))); return arr(v); }

  /** S: { player: { p, head, chest, hip, reach, blade: { a, b, v } or null, threat }, turn, room(angle) } in the house frame. */
  update(dt, S) {
    this.t += dt; const P = S.player, dx = P.p[0] - this.at[0], dz = P.p[1] - this.at[1], gap = Math.hypot(dx, dz) || 1e-3, m = this.m; this.gap = gap; if (this.dead) return this.collapse(dt); if (this.entering) return this.enter(dt, S);
    const want = this.brain.step(dt, { gap, reach: P.reach, threat: P.threat && gap < P.reach + 1.1 ? P.threat : null, turn: S.turn && gap < 3.2, open: P.open }); if (!this.arm.r) want.act = 'stunned';
    // Legs: hold the distance, circle, and always stay where the player has room in front
    this.yaw += clamp(turn(Math.atan2(dx, dz) - this.yaw), -2.6 * dt, 2.6 * dt); const u = [dx / gap, dz / gap], push = clamp((gap - want.want) * 2.4, -0.85, 1), stay = Math.abs(gap - want.want) < 0.06 ? 0 : push, a = Math.atan2(-u[0], -u[1]), best = S.room?.(a, this) || 0, side = clamp(best * 1.6 + (S.crowd || 0), -0.7, 0.7) + want.orbit * 0.22, lunge = this.strike?.phase === 1 ? 0.35 : 0, slow = want.act === 'stunned' ? 0.5 : 1; let g = [u[0] * (stay * WALK * slow + lunge) + u[1] * -side * WALK * 0.62, u[1] * (stay * WALK * slow + lunge) + u[0] * side * WALK * 0.62]; const sp = Math.hypot(...g); if (sp > WALK) g = g.map((x) => x * WALK / sp); const k = 1 - Math.exp(-dt * 5); this.v = [this.v[0] + (g[0] - this.v[0]) * k, this.v[1] + (g[1] - this.v[1]) * k]; this.at[0] += this.v[0] * dt; this.at[1] += this.v[1] * dt;
    if (gap < 0.85) { this.at[0] -= u[0] * (0.85 - gap) * Math.min(1, dt * 6); this.at[1] -= u[1] * (0.85 - gap) * Math.min(1, dt * 6); } this.steps(dt);
    // Arms
    if (want.begin) this.begin(want, P); const T = this.targets(P); let to, rate = 7;
    if (this.strike) {
      const K = this.strike; K.s += dt; if (K.feint && K.s > K.t[0] * 0.7) { const n = new Strike(K.feint, this.W, { ...m }, target(this.S(K.feint).aim, T, this.S(K.feint).travel), [K.t[0] * 0.75, K.t[1], K.t[2]]); n.s = 0; this.strike = n; } else if (K.s < K.t[0] * 0.92) K.aimAt(target(K.S.aim, T, K.S.travel));
      const N = this.strike, q = N.at(N.s); if (q.phase === 1 && N.phase !== 1) { this.swing++; this.struck = false; this.C.on('swing', this); } N.phase = q.phase; if (q.phase === 2) this.struck = true; Object.assign(m, { hand: q.hand, dir: q.dir, edge: q.edge, twist: q.twist, lean: q.lean }); if (N.s >= N.total) { this.strike = null; this.struck = true; this.brain.finished(); }
      if (want.act === 'stunned') { this.strike = null; this.struck = true; }
    } else {
      if (want.act === 'parry' && P.blade) { const A = this.local(P.blade.a), B = this.local(P.blade.b), v = P.blade.v, c = Math.cos(this.yaw), s = Math.sin(this.yaw), lv = [v[0] * c - v[2] * s, v[1], v[0] * s + v[2] * c]; if (this.W.shield && this.arm.l) { this.off.to = parry(this.W, A, B, lv, true); to = GUARDS.shield; rate = 9; } else { to = { ...parry(this.W, A, B, lv), twist: clamp(-B[0] * 0.6, -0.5, 0.5), lean: 0.02 }; rate = 13 + 18 * this.L.block; } }
      else if (want.act === 'stunned') { const G = GUARDS.hurt; to = { ...G, hand: [G.hand[0], G.hand[1] + 0.02 * Math.sin(this.t * 5), G.hand[2]] }; rate = 6; } else { const name = want.guard || this.brain.guard, G = GUARDS[this.W.gap && !this.arm.l && !this.W.lead ? (name === 'roof' || name === 'ox' ? 'oneHigh' : 'one') : name]; to = { ...G, hand: [G.hand[0] + 0.012 * Math.sin(this.t * 1.7), G.hand[1] + 0.016 * Math.sin(this.t * 2.3), G.hand[2]] }; rate = 6; }
      const q = 1 - Math.exp(-dt * rate); m.hand = mix(m.hand, to.hand, q); m.dir = slerp(m.dir, unit(to.dir), q); m.edge = unit(mix(m.edge, to.edge || [0, -0.3, 1], q)); m.twist += (to.twist - m.twist) * q; m.lean += (to.lean - m.lean) * q;
    }
    this.pose(dt, P);
  }
  S(id) { return new Strike(id, this.W, this.m, [0, 1.4, 1], [1, 1, 1]).S; }
  targets(P) { return { head: this.local(P.head), chest: this.local(P.chest), hip: this.local(P.hip) }; }
  begin(want, P) { if (this.boards > 1 && Math.random() < 0.6 + 0.3 * this.L.block) { want.begin = STRIKES[want.begin].thrust || this.W.lead ? 'thrustLow' : 'leg'; want.feint = null; } const T = this.targets(P), S0 = this.S(want.begin); this.strike = new Strike(want.begin, this.W, { ...this.m }, target(S0.aim, T, S0.travel), want.times); this.strike.s = 0; this.strike.phase = 0; this.strike.feint = want.feint; this.C.on('wind', this); }
  /** His blow met steel: he is thrown back a little. */
  blocked(hard) { if (this.strike) { const v = this.strike.S.travel || [0, 0, -1]; this.m.hand = add(this.m.hand, v, -0.05); this.m.dir = unit(add(this.m.dir, v, -0.35)); this.strike = null; } this.struck = true; this.brain.stopped(hard); this.shake([-(this.m.hand[0]) * 0.4, -0.5 * hard]); }
  shake([x, z]) { this.joltV[0] += x * 3.2; this.joltV[1] += z * 3.2; }
  /** Gives way when he is hit. dir: the way the blow went, in the house frame. */
  flinch(dir, hard) { const c = Math.cos(this.yaw), s = Math.sin(this.yaw), x = dir.x * c - dir.z * s, z = dir.x * s + dir.z * c; this.shake([-x * hard, z * hard]); this.v[0] += dir.x * hard * 0.5; this.v[1] += dir.z * hard * 0.5; if (hard > 0.28 && this.strike && this.strike.phase !== 1) { this.strike = null; this.struck = true; } this.brain.hurt(hard); if (this.brain.state === 'stunned') { this.strike = null; this.struck = true; } }

  steps(dt) {
    const moving = Math.hypot(...this.v), all = [this.feet.l, this.feet.r]; for (const f of all) { const w = this.spot(f.s), aim = [w[0] + this.v[0] * 0.22, w[1] + this.v[1] * 0.22]; if (f.t < 1) { f.t = Math.min(1, f.t + dt / (moving > 0.6 ? 0.26 : 0.32)); const k = smooth(f.t); f.to = [f.to[0] + (aim[0] - f.to[0]) * Math.min(1, dt * 8), f.to[1] + (aim[1] - f.to[1]) * Math.min(1, dt * 8)]; f.p = [f.from[0] + (f.to[0] - f.from[0]) * k, f.from[1] + (f.to[1] - f.from[1]) * k]; f.y = Math.sin(Math.PI * f.t) * 0.075; const goal = this.yaw + (f.s > 0 ? 0.15 : -0.75); f.yaw += turn(goal - f.yaw) * Math.min(1, dt * 10); if (f.t === 1) { f.y = 0; this.C.on('step', this, f); } } }
    const other = (f) => (f === this.feet.l ? this.feet.r : this.feet.l), far = all.map((f) => { const w = this.spot(f.s); return Math.hypot(w[0] - f.p[0], w[1] - f.p[1]) + Math.abs(turn(this.yaw + (f.s > 0 ? 0.15 : -0.75) - f.yaw)) * 0.12; }), i = far[0] > far[1] ? 0 : 1, f = all[i]; if (far[i] > 0.13 && f.t >= 1 && other(f).t >= 0.72) { f.from = f.p; f.to = this.spot(f.s); f.t = 0; }
  }
  pose(dt, P) {
    const { m, body } = this, o = body.o, S = this.scale, D = body.data, hipY = D.rest[D.index.pelvis].y; body.at.set(this.at[0], 0, this.at[1]); body.yaw = this.yaw;
    for (const i of [0, 1]) { this.joltV[i] += (-this.jolt[i] * 130 - this.joltV[i] * 13) * dt; this.jolt[i] = clamp(this.jolt[i] + this.joltV[i] * dt, -0.7, 0.7); } const lift = Math.max(this.feet.l.y, this.feet.r.y), lean = m.lean + this.jolt[1], fwd = this.strike?.phase === 1 ? 0.07 : 0; o.hips.set(this.jolt[0] * 0.10, hipY - 0.075 - 0.02 * Math.sin(this.t * 2.1) + lift * 0.25 - Math.abs(m.lean) * 0.12, -0.02 + fwd + this.jolt[1] * 0.10); o.hipsQ.setFromEuler(E.set(lean * 0.3, m.twist * 0.5, this.jolt[0] * 0.25)); o.chestQ.setFromEuler(E.set(lean + 0.03 * Math.sin(this.t * 2.1), m.twist, this.jolt[0] * 0.8));
    const look = P ? this.local(P.head) : [0, 1.7, 2]; o.headQ.setFromEuler(E.set(clamp(-Math.atan2(look[1] - 1.9, Math.max(0.5, look[2])), -0.35, 0.45) + 0.05 + this.jolt[1] * 0.5, clamp(Math.atan2(look[0], Math.max(0.3, look[2])), -0.7, 0.7) + this.jolt[0] * 0.3, this.jolt[0] * 0.5));
    for (const s of ['l', 'r']) { const f = this.feet[s], v = body.in(new V3(f.p[0], f.y, f.p[1])); o.feet[s] = { p: v, yaw: f.yaw - this.yaw, pitch: f.t < 1 ? 0.35 * Math.sin(Math.PI * f.t) : 0 }; } this.hands(o);
    const sp = this.v[0] * this.forward[0] + this.v[1] * this.forward[1], want = 0.10 + clamp(sp, -0.2, 1) * 0.42 + 0.05 * Math.sin(this.t * 2.6); this.capeV += ((want - this.cape) * 22 - this.capeV * 3.4) * dt; this.cape += this.capeV * dt; o.capeQ ||= [new THREE.Quaternion(), new THREE.Quaternion()]; o.capeQ[0].setFromEuler(E.set(Math.max(0.02, this.cape), m.twist * 0.75, 0)); o.capeQ[1].setFromEuler(E.set(Math.max(0.04, this.cape * 1.7), m.twist * 0.5, 0.05 * Math.sin(this.t * 1.9)));
    body.solve(); this.hold(); this.head = body.bone('head', this.head);
  }
  hands(o) {
    const { m, W } = this, d = new V3(...m.dir), e = new V3(...m.edge); if (Math.abs(d.dot(e)) > 0.97) e.set(0, 1, 0.2); const p = new V3(...m.hand); o.hands.r = this.arm.r ? { p, d, e } : null;
    if (W.shield) { const w = this.off.to || { p: [0.20 + m.twist * 0.05, 1.24, 0.40], n: unit([0.18, 0.05, 1]) }, k = this.off.to ? 0.30 : 0.10; this.off.p = mix(this.off.p, w.p, k); this.off.n = unit(mix(this.off.n, w.n, k)); this.off.to = null; const n = new V3(...this.off.n), up = new V3(0.25, 1, 0).addScaledVector(n, -n.dot(new V3(0.25, 1, 0))).normalize(); o.hands.l = this.arm.l ? { p: new V3(...this.off.p).addScaledVector(n, -0.045), d: up, e: n } : null; }
    else if (W.gap && this.arm.l) { const sh = this.body.pose.p[this.body.data.index.upperarm_l]; let g = W.gap; const q = new V3(); for (; g > 0.14; g -= 0.04) { q.copy(p).addScaledVector(d, W.lead ? g : -g); if (q.distanceTo(sh) < 0.56) break; } o.hands.l = { p: q.clone(), d, e }; } else o.hands.l = null;
  }
  /** Puts the weapon where the hand really is. */
  hold() {
    const { body, W } = this, h = body.o.hands, src = this.arm.r ? h.r : null; if (this.dropped) return; if (src) { const p = body.out(src.at.clone()), d = src.d.clone().applyAxisAngle(UP, this.yaw), e = src.e.clone().addScaledVector(src.d, -src.e.dot(src.d)).normalize().applyAxisAngle(UP, this.yaw), z = e.clone().cross(d); this.weapon.position.copy(p); this.weapon.quaternion.setFromRotationMatrix(M.makeBasis(e, d, z)); this.grip.copy(p); this.tip.copy(p).addScaledVector(d, W.length); this.dir = d; }
    if (this.shield && h.l && this.arm.l) { const n = h.l.e.clone().applyAxisAngle(UP, this.yaw), u = h.l.d.clone().applyAxisAngle(UP, this.yaw); this.shield.position.copy(body.out(h.l.at.clone())).addScaledVector(n, 0.075); this.shield.quaternion.setFromRotationMatrix(M.makeBasis(u.clone().cross(n), u, n)); this.shield.normal = n; }
  }
  /** Steps out of the gate and walks up. */
  enter(dt, S) { const P = S.player, dx = P.p[0] - this.at[0], dz = P.p[1] - this.at[1], gap = Math.hypot(dx, dz); this.yaw = Math.atan2(dx, dz); if (gap < this.entering) { this.entering = 0; this.v = [0, 0]; return; } this.v = [dx / gap * WALK, dz / gap * WALK]; this.at[0] += this.v[0] * dt; this.at[1] += this.v[1] * dt; this.steps(dt); const to = GUARDS[this.brain.style.guards[0]], q = 1 - Math.exp(-dt * 4), m = this.m; m.hand = mix(m.hand, add(to.hand, [0, -0.10, 0]), q); m.dir = slerp(m.dir, unit(to.dir), q); m.twist += (to.twist * 0.5 - m.twist) * q; m.lean += (0.04 - m.lean) * q; this.pose(dt, P); }

  /** Lets go of what he holds. */
  drop(which, v = new V3()) { const o = which === 'shield' ? this.shield : this.weapon; if (!o || o.loose) return; o.loose = true; const y = new V3(0, 1, 0).applyQuaternion(o.quaternion), a = which === 'shield' ? o.position.clone().addScaledVector(y, -0.4) : o.position.clone().addScaledVector(y, -this.W.tail), b = which === 'shield' ? o.position.clone().addScaledVector(y, 0.4) : o.position.clone().addScaledVector(y, this.W.length); this.C.gore.toss(o, a, b, v.clone().add(new V3((Math.random() - 0.5), 0.8, (Math.random() - 0.5))), new V3(Math.random() * 5 - 2.5, Math.random() * 3, Math.random() * 5 - 2.5), { r: 0.02, land: () => this.C.on('clatter', this, o) }); if (which !== 'shield') this.dropped = true; }
  /** dir: which way he falls, in the house frame. */
  kill(dir, how = 'fall') { if (this.dead) return; this.dead = true; this.strike = null; this.struck = true; const c = Math.cos(this.yaw), s = Math.sin(this.yaw); this.fallTo = Math.atan2(dir.x * c - dir.z * s, dir.x * s + dir.z * c); if (how === 'kneel' || Math.random() < 0.4) this.fallTo *= 0.4; this.d = 0; this.how = how; this.last = { hips: this.body.o.hips.clone(), hq: this.body.o.hipsQ.clone(), cq: this.body.o.chestQ.clone(), dq: this.body.o.headQ.clone(), l: this.body.o.hands.l?.at?.clone() || null, r: this.body.o.hands.r?.at?.clone() || null }; this.hv = { l: new V3(), r: new V3() }; this.drop('weapon'); if (this.shield) this.drop('shield'); }
  collapse(dt) {
    const { body } = this, o = body.o, L = this.last; this.d += dt; const t = this.d; if (t > 3.2) return; const knees = smooth(t / 0.55), over = clamp((t - 0.42) / 0.62, 0, 1), k = over * over * (1 + 0.0 * over), settle = t > 1.04 ? Math.exp(-(t - 1.04) * 7) * Math.sin((t - 1.04) * 22) * 0.05 : 0, ax = new V3(Math.cos(this.fallTo), 0, -Math.sin(this.fallTo)), way = new V3(Math.sin(this.fallTo), 0, Math.cos(this.fallTo)), hip = L.hips.y, Q = new THREE.Quaternion().setFromAxisAngle(ax, (Math.PI / 2 - 0.06) * k - settle), bend = new THREE.Quaternion().setFromAxisAngle(ax, 0.32 * knees * (1 - k) + 0.05 * k), y = hip * (1 - 0.52 * knees) * (1 - k) + 0.17 * k + settle;
    o.hips.set(L.hips.x, y, L.hips.z).addScaledVector(way, 0.16 * knees + 0.42 * k); o.hipsQ.copy(Q).multiply(L.hq); o.chestQ.copy(Q).multiply(bend).multiply(L.cq); o.headQ.copy(Q).multiply(new THREE.Quaternion().setFromAxisAngle(ax, 0.42 * knees * (1 - k * 1.2))).multiply(L.dq);
    for (const s of ['l', 'r']) { const f = o.feet[s], b = this.fallTo; f.p.y = 0.05 * k; if (Math.abs(b) < 1.2) { f.p.z -= dt * 0.65 * (t < 0.55 ? 0.7 : 0) + dt * 0.3 * k * (t < 1.1 ? 1 : 0); f.pitch = 1.25 * smooth(t / 0.6); f.p.y = 0.10 * knees; } else { f.p.z += dt * 0.45 * (t < 1.04 ? 1 : 0); f.pitch = -0.6 * k; } const h = this.arm[s] && L[s]; if (h) { const v = this.hv[s]; v.y -= 6.5 * dt; v.multiplyScalar(Math.exp(-dt * 3)); h.addScaledVector(v, dt); const sh = body.pose.p[body.data.index[`upperarm_${s}`]], q = h.clone().sub(sh), l = q.length(), most = 0.56; if (l > most) { q.multiplyScalar(most / l); h.copy(sh).add(q); v.multiplyScalar(0.8); } if (h.y < 0.05) { h.y = 0.05; v.multiplyScalar(0.4); } const dd = new V3(s === 'l' ? -0.7 : 0.7, 0.25, 0.6).normalize(); o.hands[s] = { p: h, d: dd, e: null }; } else o.hands[s] = null; }
    o.capeQ[0].copy(o.chestQ); o.capeQ[1].copy(o.chestQ); body.solve(); if (t > 1.0 && !this.thud) { this.thud = true; this.C.on('thud', this); }
  }
  dispose() { this.body.gone = true; this.C.root.remove(this.body.group, this.weapon); if (this.shield) this.C.root.remove(this.shield); this.body.dispose(); }
}
const UP = new V3(0, 1, 0), M = new THREE.Matrix4();
