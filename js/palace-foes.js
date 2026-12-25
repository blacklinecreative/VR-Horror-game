// The enemies of The Siege: hollow knights that come apart, shades, wyverns, embers and three bosses. Each one knows how it moves and
// when it strikes; the siege decides who may strike, what hits and what happens then.
import * as THREE from 'three';
import { Dragon } from './dragon.js';
import { lightUp, rig, turnTo } from './people.js';
import { Shade } from './magic.js';
import { BALL, GLOW, Pieces } from './siege-fx.js';
import { clearLine, nearest } from './paths.js';

const V3 = THREE.Vector3, Q4 = THREE.Quaternion, clamp = (x, a, b) => Math.max(a, Math.min(b, x)), rand = (a, b) => a + Math.random() * (b - a), UP = new V3(0, 1, 0);
export const HUES = { fire: [1, 0.42, 0.08], cold: [0.25, 0.55, 1], grey: [0.55, 0.62, 0.95], poison: [0.75, 0.2, 1] };

/** What all of them share. p: where they are, [x, y, z]. at(): the middle of the body. */
class Foe {
  constructor(W, kind, hp) { this.W = W; this.S = W.S; this.kind = kind; this.hp = this.full = hp; this.p = [0, 0, 0]; this.v = [0, 0, 0]; this.on = false; this.out = 0; this.hit = 0; this.cold = 0; this.burn = 0; this.wait = 0; this.r = 0.24; this.kick = [0, 0]; this.aim = { p: () => this.at() }; this.hue = HUES.grey; }
  at() { return this.p; }
  get slow() { return this.cold > 0 ? this.W.power.chill : 1; }
  /** How far from the player, along the floor. */
  get far() { return Math.hypot(this.p[0] - this.S.p[0], this.p[2] - this.S.p[1]); }
  face(dt, k = 5) { const w = Math.atan2(this.S.p[0] - this.p[0], this.S.p[1] - this.p[2]); this.yaw = turnTo(this.yaw ?? w, w, Math.min(1, dt * k)); }
  struck() { this.hit = 1; }
  tick(dt) { this.hit = Math.max(0, this.hit - dt * 5); this.cold = Math.max(0, this.cold - dt); }
  light() {}
  die() {}
  remove() {}
}

const REST = ['head', 'upperarm_l', 'lowerarm_l', 'hand_l', 'upperarm_r', 'lowerarm_r', 'hand_r', 'thigh_l', 'calf_l', 'foot_l', 'thigh_r', 'calf_r', 'foot_r', 'spine_03', 'pelvis'];
/** r: right hand, d: where the hammer points, l: how far along the shaft the left hand is, yaw and lean of the body. In metres, as if he were 2.1 m tall. */
const POSE = {
  carry: { r: [-0.24, 1.02, 0.34], d: [0.52, 0.72, 0.30], l: 0.34, yaw: 0, lean: 0.04, low: 0 },
  high: { r: [0.02, 1.80, 0.34], d: [0.06, 0.52, -0.85], l: -0.17, yaw: 0, lean: -0.16, low: 0.02 },
  down: { r: [-0.02, 0.92, 0.62], d: [0, -0.34, 0.94], l: -0.17, yaw: 0, lean: 0.42, low: 0.14 },
  side: { r: [-0.50, 1.22, 0.02], d: [-0.62, 0.42, -0.66], l: 0.20, yaw: -0.62, lean: 0.02, low: 0.06 },
  across: { r: [0.22, 1.10, 0.56], d: [0.92, 0.02, 0.38], l: -0.15, yaw: 0.66, lean: 0.16, low: 0.08 },
  reel: { r: [-0.52, 1.10, 0.10], d: [-0.4, 0.75, 0.5], l: 0.34, yaw: -0.3, lean: -0.26, low: 0.08 },
  guard: { r: [-0.40, 1.02, 0.28], d: [-0.10, 0.80, 0.58], l: 0, yaw: 0.25, lean: 0.06, low: 0.05 },
  throw: { r: [-0.36, 1.92, -0.02], d: [0, 0.8, -0.6], l: 0, yaw: -0.4, lean: -0.1, low: 0 },
};

/** An empty suit of armour with a cold fire inside. */
export class Hollow extends Foe {
  constructor(W, kind, hp, size = 0.86) {
    super(W, kind, hp); this.size = size; this.floor = true; this.r = 0.27 * size; this.group = new THREE.Group(); this.group.scale.setScalar(size); this.group.visible = false; this.hue = kind === 'colossus' ? HUES.fire : HUES.cold; const S = this.S, e = S.lib.models.get('hollow'), k = rig(e, this.group, (p) => S.lit.copy(p.material)); this.b = k.by; this.meshes = k.meshes; this.mats = k.materials; for (const m of this.mats) m.uniforms.uGloss && (m.uniforms.uGloss.value = 0.62);
    if (kind === 'colossus') for (const m of this.mats) m.uniforms.uTint?.value.set(0.40, 0.33, 0.31); this.home = Object.fromEntries(REST.map((n) => [n, this.b[n].parent])); this.e = e; const G = e.grips, at = Object.fromEntries(e.bones.map((b) => [b.name, new V3(...b.at)])); this.R = { up: {}, low: {}, grip: {}, axis: {} }; for (const s of ['l', 'r']) { this.R.up[s] = at[`lowerarm_${s}`].clone().sub(at[`upperarm_${s}`]); this.R.low[s] = at[`hand_${s}`].clone().sub(at[`lowerarm_${s}`]); this.R.grip[s] = new V3(...G[s].grip).sub(at[`hand_${s}`]); this.R.axis[s] = new V3(...G[s].axis).normalize(); }
    const Y = this.R.axis.r.clone(), X = new V3(...G.r.along).addScaledVector(Y, -Y.dot(new V3(...G.r.along))).normalize(), Z = X.clone().cross(Y); this.arm = S.things.make('ornate_war_hammer', kind === 'guard' ? 0.86 : 1.18, { own: true }); const hold = this.holdArm = new THREE.Group(); hold.add(this.arm); this.arm.position.set(0, (kind === 'guard' ? 0.86 : 1.18) * 0.30, 0); hold.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z)); hold.position.copy(this.R.grip.r); this.b.hand_r.add(hold); this.mats.push(...(this.arm.userData.materials || []));
    if (kind === 'guard') { this.shield = S.things.make('kite_shield', 1.06, { own: true }); this.b.hand_l.add(this.shield); this.mats.push(...(this.shield.userData.materials || [])); this.shield.position.copy(this.R.grip.l); this.guarded = true; }
    this.now = JSON.parse(JSON.stringify(POSE[kind === 'guard' ? 'guard' : 'carry'])); this.phase = Math.random() * 6; this.speed = 0; S.set.add(this.group); S.adopt(this.group); this.state = 'walk'; this.k = 0; this.hurtSum = 0;
  }
  /** The armour cut along its joints, so that pieces fly without rubber between them. Made once for all of them. */
  static split(e) {
    if (e.pieces) return e.pieces; const g = e.parts[0].geometry.index ? e.parts[0].geometry.toNonIndexed() : e.parts[0].geometry.clone(), I = g.attributes.skinIndex, Wt = g.attributes.skinWeight, own = e.bones.map((b, i) => { let k = i; while (k >= 0 && !REST.includes(e.bones[k].name)) k = e.bones[k].parent; return k < 0 ? 0 : k; }); for (let i = 0; i < I.count; i += 3) { const sum = {}; for (let j = i; j < i + 3; j++) for (let c = 0; c < 4; c++) { const b = own[I.getComponent(j, c)]; sum[b] = (sum[b] || 0) + Wt.getComponent(j, c); } const best = +Object.entries(sum).sort((a, b) => b[1] - a[1])[0][0]; for (let j = i; j < i + 3; j++) { I.setXYZW(j, best, 0, 0, 0); Wt.setXYZW(j, 1, 0, 0, 0); } } return (e.pieces = g);
  }
  at() { const m = this.W.tmp; this.b.spine_03.getWorldPosition(m); this.S.set.worldToLocal(m); return m.toArray(); }
  headAt() { const m = this.W.tmp; this.b.head.getWorldPosition(m); this.S.set.worldToLocal(m); return m.toArray(); }
  place(p, yaw) { this.p = [p[0], 0, p[1]]; this.yaw = yaw; this.on = true; this.group.visible = true; this.out = 0; }
  struck(n, d) { super.struck(n); this.hurtSum += n; this.push = clamp((this.push || 0) + n * 0.10, 0, 0.5); if (d) { this.kick[0] += d[0] * n * 0.22; this.kick[1] += d[2] * n * 0.22; } const limit = this.kind === 'colossus' ? 7 : 1.7; if (this.hurtSum > limit && (this.state === 'wind' || Math.random() < 0.5) && this.state !== 'reel') { this.state = 'reel'; this.k = 0; this.hurtSum = 0; } }
  /** Somebody pulled the shield out of its hands. */
  disarm() { this.guarded = false; const g = this.shield; this.S.set.attach(g); this.shield = null; this.state = 'reel'; this.k = 0; this.kind2 = 'knight'; return g; }
  update(dt, t) {
    this.tick(dt); this.hurtSum = Math.max(0, this.hurtSum - dt * 1.1); if (this.pieces) { for (const h of this.pieces.update(dt)) { const w = h.b.getWorldPosition(this.W.tmp); this.S.set.worldToLocal(w); if (Math.random() < 0.6) this.S.play('clunk', w.toArray(), { gain: Math.min(0.5, 0.16 * Math.abs(h.v.length() * 2 + 0.6)), rate: rand(0.8, 1.7) }); } if (this.pieces.over) this.gone = true; return; }
    const W = this.W, S = this.S, big = this.kind === 'colossus', d = this.far, reach = 1.62 * (big ? 1.25 : 1), s = dt * this.slow; let moved = 0; this.out = Math.min(1, this.out + dt * 1.6); this.k += s;
    for (const i of [0, 1]) { this.p[i * 2] += this.kick[i] * dt * 3; this.kick[i] *= Math.exp(-dt * 5); }
    const see = S.open([this.p[0], this.p[2]], S.p); if (this.state === 'walk') {
      this.face(s, 4); let to = null; if (!see || d > reach) to = see && !W.blockedBy([this.p[0], this.p[2]], S.p) ? S.p : W.wayTo([this.p[0], this.p[2]]); else if (d < 1.15) to = [this.p[0] * 2 - S.p[0], this.p[2] * 2 - S.p[1]];
      for (const o of W.foes) if (o !== this && o.floor && o.on) { const x = this.p[0] - o.p[0], z = this.p[2] - o.p[2], L = Math.hypot(x, z) || 1; if (L < 1) { this.p[0] += x / L * s * 0.5; this.p[2] += z / L * s * 0.5; } }
      if (to) { const x = to[0] - this.p[0], z = to[1] - this.p[2], L = Math.hypot(x, z) || 1, v = (big ? 0.62 : 0.8) * s * (d < 1.15 ? 0.5 : 1); this.p[0] += x / L * Math.min(v, L); this.p[2] += z / L * Math.min(v, L); moved = v * (d < 1.15 ? -1 : 1); }
      if (this.out >= 1 && see && d < reach + 0.15 && W.may(this)) { this.state = 'wind'; this.k = 0; this.swing = Math.random() < (big ? 0.65 : 0.5) ? 'high' : 'side'; S.play('whoosh', this.at(), { gain: 0.35, rate: 0.6 }); } else if (big && this.out >= 1 && see && t > (this.throwAt ||= t + 3) && W.may(this)) { this.state = 'lob'; this.k = 0; this.threw = 0; }
    }
    let want = POSE[this.guarded ? 'guard' : 'carry'], quick = 7; const wind = (big ? 1.05 : 0.85) / W.pace;
    if (this.state === 'wind') { this.face(s, 3); want = POSE[this.swing]; quick = 6; if (this.k > wind) { this.state = 'blow'; this.k = 0; this.done = false; S.play('whoosh', this.at(), { gain: 0.9, rate: 0.75 }); } }
    else if (this.state === 'blow') { want = POSE[this.swing === 'high' ? 'down' : 'across']; quick = 17; if (this.k > 0.17 && !this.done) { this.done = true; W.slam(this, this.swing, this.head()); } if (this.k > 0.55) { this.state = 'back'; this.k = 0; } }
    else if (this.state === 'back') { quick = 4.5; if (this.k > (big ? 0.7 : 0.5)) { this.state = 'walk'; W.rested(this); } }
    else if (this.state === 'reel') { want = POSE.reel; quick = 9; if (this.k > (big ? 0.9 : 0.75)) { this.state = 'walk'; W.rested(this); } }
    else if (this.state === 'lob') { this.face(s, 4); want = this.k < 0.75 ? POSE.throw : POSE.down; quick = this.k < 0.75 ? 6 : 15; if (this.k > 0.85 && !this.threw) { this.threw = 1; W.rocks(this); } if (this.k > 1.5) { this.state = 'walk'; this.throwAt = t + rand(2.8, 4.6) / W.pace; W.rested(this); } }
    this.p = S.inside(this.p, this.p, W.room); this.pose(s, t, want, quick, moved); this.glow(t);
  }
  /** The end of the hammer, or of the outstretched arm. */
  head() { const w = this.holdArm.localToWorld(new V3(0, 0.72, 0)); this.S.set.worldToLocal(w); return w.toArray(); }
  pose(dt, t, want, quick, moved) {
    const { b, now: N, group: g } = this, k = 1 - Math.exp(-dt * quick); for (const c of ['r', 'd']) for (let i = 0; i < 3; i++) N[c][i] += (want[c][i] - N[c][i]) * k; for (const c of ['l', 'yaw', 'lean', 'low']) N[c] += (want[c] - N[c]) * k; this.push = Math.max(0, (this.push || 0) - dt * 1.6); this.speed += ((dt ? moved / dt : 0) - this.speed) * Math.min(1, dt * 6); this.phase += moved * 4.2 / this.size;
    const w = Math.min(1, Math.abs(this.speed) / 0.6), p = this.phase, S1 = Math.sin(p), C = Math.cos(p), br = Math.sin(t * 1.5 + this.full); g.position.set(this.p[0], 0, this.p[2]); g.rotation.set(0, this.yaw, 0); b.pelvis.position.copy(b.pelvis.userData.rest); b.pelvis.position.y += -N.low + Math.abs(C) * 0.03 * w - 0.015; b.pelvis.rotation.set(N.lean * 0.3, S1 * 0.08 * w + N.yaw * 0.25, C * 0.03 * w); const back = -this.push * 0.55; b.spine_01.rotation.set(N.lean * 0.22 + back * 0.3, N.yaw * 0.22, 0); b.spine_02.rotation.set(N.lean * 0.24 + br * 0.01 + back * 0.4, N.yaw * 0.25, 0); b.spine_03.rotation.set(N.lean * 0.24 + br * 0.012 + back * 0.4, N.yaw * 0.28, 0); b.neck_01.rotation.set(-N.lean * 0.4 - back, -N.yaw * 0.5, 0); b.head.rotation.set(-N.lean * 0.4 + 0.08 - back * 0.5, -N.yaw * 0.5, 0.05 * Math.sin(t * 0.7 + this.full));
    for (const [e, q, m] of [['l', p, 1], ['r', p + Math.PI, -1]]) { const sw = Math.sin(q), kn = N.low * 2.2; b[`thigh_${e}`].rotation.set(-sw * 0.42 * w - kn - N.lean * 0.3, 0, m * 0.03); b[`calf_${e}`].rotation.set(0.06 * w + Math.max(0, Math.sin(q + 1.15)) * 0.72 * w + kn * 1.9, 0, 0); b[`foot_${e}`].rotation.set(-0.05 * w - Math.cos(q) * 0.14 * w - kn * 0.9, 0, 0); }
    if (b.cape_1) { b.cape_1.rotation.x = 0.08 + 0.16 * w + 0.03 * Math.sin(t * 1.7 + this.full) + N.lean * 0.3; b.cape_2.rotation.x = 0.06 + 0.14 * w * Math.sin(p * 1.3) + 0.03 * Math.sin(t * 2.1); }
    g.updateMatrixWorld(true); const D = new V3(...N.d).normalize(), R = new V3(...N.r), wd = D.clone().transformDirection(g.matrixWorld), L = this.guarded ? new V3(0.36, 1.18 + 0.02 * br, 0.46) : R.clone().addScaledVector(D, N.l); this.reach('r', g.localToWorld(R), wd); this.reach('l', g.localToWorld(L), this.guarded ? new V3(-0.5, 0.35, 0.79).transformDirection(g.matrixWorld) : wd);
    if (this.guarded && this.shield) { const q = g.getWorldQuaternion(new Q4()).multiply(new Q4().setFromAxisAngle(UP, -0.18)), pq = b.hand_l.getWorldQuaternion(new Q4()).invert(); this.shield.quaternion.copy(pq.multiply(q)); this.shield.position.copy(this.R.grip.l).add(new V3(0, 0.0, 0.10).applyQuaternion(this.shield.quaternion)); }
  }
  /** Puts a hand at a place, with the elbow hanging outwards. dir: where the shaft in it points. */
  reach(s, to, dir) {
    const { b, R, size } = this, m = s === 'l' ? 1 : -1, up = b[`upperarm_${s}`], lo = b[`lowerarm_${s}`], ha = b[`hand_${s}`], G = this.group.getWorldQuaternion(new Q4()), A = up.getWorldPosition(new V3()), P = up.parent.getWorldQuaternion(new Q4()), grip = R.grip[s].clone().applyQuaternion(G).multiplyScalar(size * 0.8), T = to.clone().sub(grip), d = T.sub(A), a = R.up[s].length() * size, c = R.low[s].length() * size, L = clamp(d.length(), Math.abs(a - c) + 0.03, (a + c) * 0.985); d.normalize(); const pole = new V3(m * 0.75, -0.6, -0.35).applyQuaternion(G); pole.addScaledVector(d, -pole.dot(d)).normalize();
    const cos = clamp((a * a + L * L - c * c) / (2 * a * L), -1, 1), e = d.clone().multiplyScalar(cos * a).addScaledVector(pole, Math.sqrt(1 - cos * cos) * a), u1 = e.clone().normalize(), u2 = d.clone().multiplyScalar(L).sub(e).normalize(), q = new Q4(), q1 = q.setFromUnitVectors(R.up[s].clone().normalize().applyQuaternion(G), u1).multiply(G).clone(), q2 = new Q4().setFromUnitVectors(R.low[s].clone().normalize().applyQuaternion(q1), u2).multiply(q1), q3 = new Q4().setFromUnitVectors(R.axis[s].clone().applyQuaternion(q2), dir).multiply(q2); up.quaternion.copy(P.invert().multiply(q1)); lo.quaternion.copy(q1.clone().invert().multiply(q2)); ha.quaternion.copy(q2.clone().invert().multiply(q3));
  }
  /** The fire inside: behind the visor, and hotter just before a blow. */
  glow(t) { const F = this.W.fire, h = this.headAt(), f = [Math.sin(this.yaw), Math.cos(this.yaw)], z = this.size, k = 0.75 + 0.15 * Math.sin(t * 9 + this.full) + (this.state === 'wind' || this.state === 'lob' ? 0.9 : 0), c = this.state === 'wind' || this.state === 'lob' ? HUES.fire : this.hue; F.add(GLOW, [h[0] + f[0] * 0.10 * z, h[1] + 0.085 * z, h[2] + f[1] * 0.10 * z], 0.15 * z, c, k, [0, 0, 0]); if (this.kind === 'colossus') { const c = this.at(); F.add(GLOW, [c[0] + f[0] * 0.18 * z, c[1], c[2] + f[1] * 0.18 * z], 0.42 * z, HUES.fire, 0.55 + 0.2 * Math.sin(t * 3), [0, 0, 0]); } if (this.state === 'wind' || this.state === 'blow') F.add(GLOW, this.head(), 0.34, HUES.fire, 0.55 + this.k * 0.4); for (const m of this.mats) if (m.uniforms.uGlow) { m.uniforms.uGlow.value = this.hit * 0.6 + (this.kind === 'colossus' ? 0.5 + 0.25 * Math.sin(t * 2.3) + 1.2 * (1 - this.hp / this.full) : 0); m.uniforms.uGlowCol?.value.set(1, 0.5, 0.15); } }
  light() { lightUp(this.mats, (this.S.roomOf([this.p[0], this.p[2]]) || this.S.entry).probe([this.p[0], this.p[2]], 1.2), 1.25); }
  die(push) { const S = this.S, m = this.meshes[0], g = Hollow.split(this.e), M = this.broken = new THREE.SkinnedMesh(g, m.material); M.frustumCulled = false; M.bindMode = 'attached'; M.bind(m.skeleton, new THREE.Matrix4()); M.userData.keep = true; M.onBeforeRender = m.onBeforeRender; m.visible = false; this.group.add(M); this.group.updateMatrixWorld(true); for (const k of this.mats) if (k.uniforms.uGlow) k.uniforms.uGlow.value = 0; this.on = false; const y = this.yaw, c = Math.cos(y), s = Math.sin(y), local = [push[0] * c - push[2] * s, push[1], push[0] * s + push[2] * c]; this.pieces = new Pieces(this.group, REST.map((n) => this.b[n]), local, this.size); S.play('clunk', this.p, { gain: 0.9, rate: 0.7 }); S.play('clunk', this.p, { gain: 0.7, rate: 1.1, delay: 0.06 }); }
  remove() { this.S.set.remove(this.group); if (this.shield) this.shield.removeFromParent(); this.meshes[0].skeleton.dispose(); for (const m of this.mats) m.dispose(); }
}

const ALONG = [new V3(0.4215, -0.4805, 0.769).normalize(), new V3(-0.4215, -0.4805, 0.769).normalize()];
/** Single plates of the armour, moved so that they turn round their own joint. */
function plate(e, bone) {
  const key = `only_${bone}`; if (e[key]) return e[key]; const g = e.parts[0].geometry, k = e.bones.findIndex((b) => b.name === bone), at = e.bones[k].at, S = g.attributes.skinIndex, ix = g.index, keep = []; for (let i = 0; i < ix.count; i += 3) if (S.getX(ix.getX(i)) === k) keep.push(ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)); const o = new THREE.BufferGeometry(); for (const n of ['position', 'normal', 'uv', 'color']) if (g.attributes[n]) o.setAttribute(n, g.attributes[n].clone()); o.setIndex(keep); const out = o.toNonIndexed(); /* normal and picture are whole numbers in the file: the matrix may only touch the place */ const P = out.attributes.position, Q = new Float32Array(P.count * 3); for (let i = 0; i < P.count; i++) { Q[i * 3] = P.getX(i) - at[0]; Q[i * 3 + 1] = P.getY(i) - at[1]; Q[i * 3 + 2] = P.getZ(i) - at[2]; } out.setAttribute('position', new THREE.BufferAttribute(Q, 3)); return (e[key] = out);
}

/** A cloak with nobody in it, under a crowned helmet, with two gauntlets that belong to nobody either. Drifts from place to place and throws grey fire. */
export class Ghost extends Foe {
  constructor(W, kind, hp) { super(W, kind, hp); this.king = kind === 'king'; this.sh = new Shade(this.king); this.size = this.king ? 1.75 : 1; this.S.set.add(this.sh.group); this.r = 0.24 * this.size; this.hue = this.king ? HUES.poison : HUES.grey; if (this.king) { }
    const S = this.S, e = S.lib.models.get('hollow'), G = this.sh.group, m = this.mat = S.lit.copy(e.parts[0].material); m.uniforms.uTint.value.set(...(this.king ? [1, 0.72, 0.34] : [0.42, 0.44, 0.58])); m.uniforms.uGloss.value = 0.7; const put = (b, z) => { const o = new THREE.Mesh(plate(e, b), m); o.userData.keep = true; o.scale.setScalar(z); G.add(o); return o; }; this.helm = put('head', 0.86); this.gl = put('hand_l', 0.86); this.gr = put('hand_r', 0.86); S.adopt(G); this.sh.eye.visible = false; this.next = 0; this.volley = 0; }
  at() { return [this.p[0], this.p[1] + 0.72 * this.size, this.p[2]]; }
  place(p) { this.p = [p[0], this.king ? 0.1 : 0.55, p[1]]; this.on = true; this.sh.show = 0; }
  goal() { const S = this.S, [q] = S.spots(1, { room: this.W.room, gap: this.king ? 0.6 : 0.45, furniture: false, from: S.p, min: this.king ? 1.7 : 1.45, max: 3.8 }); return [q[0], this.king ? 0.1 : rand(0.4, 0.85), q[1]]; }
  update(dt, t) {
    this.tick(dt); const { sh, W, S } = this, s = dt * this.slow; if (!this.on) { sh.update(dt, t, -1.8, S.eye); if (sh.show <= 0) this.gone = true; return; } this.out = Math.min(1, this.out + dt * 1.8);
    if (!this.held) { if (!this.to || Math.hypot(...this.p.map((v, i) => v - this.to[i])) < 0.12) { this.to = this.goal(); } const L = Math.hypot(...this.p.map((v, i) => v - this.to[i])) || 1, v = (this.charge ? 0.25 : this.king ? 0.55 : 0.75) * s; this.p = this.p.map((x, i) => x + (this.to[i] - x) / L * Math.min(L, v)); for (const i of [0, 1]) { this.p[i * 2] += this.kick[i] * dt * 3; this.kick[i] *= Math.exp(-dt * 5); } if (this.far < 1.1) { const x = this.p[0] - S.p[0], z = this.p[2] - S.p[1], L2 = Math.hypot(x, z) || 1; this.p[0] += x / L2 * dt; this.p[2] += z / L2 * dt; } this.p = S.inside(this.p, this.p, W.room);
      if (this.out >= 1 && !this.charge && W.may(this)) { this.charge = 0.001; S.play('hum', this.at(), { gain: 0.35, rate: 2.2 }); }
      if (this.charge) { this.charge += s / ((this.king ? 0.75 : 0.9) / W.pace); if (this.charge >= 1) { this.volley = this.king ? 3 + (this.hp < this.full * 0.5 ? 2 : 0) : W.hall > 4 && Math.random() < 0.4 ? 2 : 1; this.charge = 0; this.next = 0; this.fan = 0; W.rested(this); } }
      if (this.volley > 0 && (this.next -= s) <= 0) { this.volley--; this.next = this.king ? 0.2 : 0.3; W.shoot(this, this.hand(), { speed: this.king ? 2.9 : 2.5, curve: this.king ? (this.fan++ % 2 ? 1 : -1) * 1.1 : 0, hue: this.hue }); }
      if (this.king && t > (this.jump ||= t + 6)) { this.jump = t + rand(5, 8) * (0.5 + this.hp / this.full); W.vanish(this); } } else this.charge = 0;
    if (this.charge) W.fire.add(BALL, this.hand(), 0.05 + 0.11 * this.charge, this.hue, 1, [0, 0, 0]);
    sh.p = [this.p[0], this.p[1] + Math.sin(t * 1.6 + this.full) * 0.04, this.p[2]]; sh.hurt = Math.max(sh.hurt, this.hit); sh.ice = 0; sh.fire = this.charge || 0; sh.update(dt, t, 1.4, S.eye); if (this.held) sh.group.rotation.z = Math.sin(t * 13) * 0.25; else sh.group.rotation.z *= 0.9; 
    { const c = this.charge || 0, b = Math.sin(t * 1.9 + this.full), up = c * 0.16, G = [this.gl, this.gr], solid = sh.show > 0.35; this.helm.visible = solid; this.helm.position.set(0, 0.74 + 0.006 * b, 0.0); this.helm.rotation.set(0.10 - c * 0.18, 0.05 * Math.sin(t * 0.8), 0); G.forEach((o, i) => { const m = i ? -1 : 1; o.visible = solid; o.position.set(m * (0.30 - c * 0.08), 0.46 + up + 0.02 * Math.sin(t * 2.2 + i * 2), 0.14 + c * 0.14); o.quaternion.setFromUnitVectors(ALONG[i], W.tmp.set(m * (0.10 - 0.45 * c), -0.45 + 1.0 * c + 0.1 * b, 0.9).normalize()); }); if (solid) { const y = sh.group.rotation.y, h = [this.p[0] + Math.sin(y) * 0.13 * this.size, sh.p[1] + (0.74 + 0.105) * this.size, this.p[2] + Math.cos(y) * 0.13 * this.size]; W.fire.add(GLOW, h, 0.13 * this.size, this.hue, 0.8 + 0.2 * b + c, [0, 0, 0]); } this.mat.uniforms.uGlow.value = this.hit * 0.8; this.mat.uniforms.uGlowCol?.value.set(1, 0.5, 0.2); }
  }
  hand() { const a = this.at(), y = Math.atan2(this.S.eye[0] - a[0], this.S.eye[2] - a[2]), z = this.size; return [a[0] + Math.sin(y) * 0.26 * z + Math.cos(y) * 0.2 * z, a[1] - 0.06, a[2] + Math.cos(y) * 0.26 * z - Math.sin(y) * 0.2 * z]; }
  light() { this.S.shine([this.mat], [this.p[0], this.p[2]], 1.4, 1.35); }
  die() { this.on = false; for (const o of [this.helm, this.gl, this.gr]) o.visible = false; }
  remove() { this.S.set.remove(this.sh.group); for (const o of [this.helm, this.gl, this.gr]) this.sh.group.remove(o); this.mat.dispose(); this.sh.dispose(); }
}

/** A dragon that belongs to nobody. */
export class Wyvern extends Foe {
  constructor(W, kind, hp) { super(W, kind, hp); this.boss = kind === 'drake'; this.size = this.boss ? 1.25 : 0.58; this.d = new Dragon(this.S); this.d.dye(this.boss ? 'shadow' : Math.random() < 0.5 ? 'ember' : 'shadow'); this.d.size = this.size * 0.3; this.S.set.add(this.d.group); this.S.adopt(this.d.group); this.d.loading.then(() => this.S.adopt(this.d.group)); this.r = 0.2 * this.size + 0.1; this.hue = this.boss ? HUES.poison : HUES.fire; }
  at() { const d = this.d; return [d.p.x, d.p.y + 0.24 * this.size, d.p.z]; }
  place(p, yaw) { this.p = [p[0], 1.3, p[1]]; this.d.p.set(...this.p); this.d.yaw = yaw; this.d.group.visible = true; this.on = true; }
  goal() { const S = this.S, [q] = S.spots(1, { room: this.W.room, gap: this.boss ? 0.8 : 0.5, furniture: false, from: S.p, min: this.boss ? 1.9 : 1.5, max: 4 }); return [q[0], clamp(S.eye[1] + rand(-0.5, 0.25) - 0.24 * this.size, 0.7, (S.entry?.height || 2.4) - 0.5 * this.size - 0.2), q[1]]; }
  update(dt, t) {
    this.tick(dt); const { d, W, S } = this, s = dt * this.slow; if (!this.on) { this.fallV = (this.fallV || 0) + 7 * dt; d.p.y -= this.fallV * dt; d.group.position.copy(d.p); d.group.rotation.z += dt * 5; d.group.rotation.x += dt * 2; d.group.scale.setScalar(Math.max(0.01, d.group.scale.x - dt * this.size * 1.1)); W.fire.add(BALL, d.p.toArray(), 0.22 * this.size + 0.08, this.hue, 0.8, [0, -1, 0]); if (d.p.y < 0.05 || d.group.scale.x < 0.03) { if (!this.landed) { this.landed = true; W.blast(d.p.toArray(), 0.5 * this.size + 0.15, this.hue); } this.gone = true; d.group.visible = false; } return; }
    this.out = Math.min(1, this.out + dt * 1.4); if (this.held) { this.d.p.set(...this.p); d.v.set(0, 0, 0); } else if (!this.to || t > this.toAt) { this.to = this.goal(); this.toAt = t + rand(1.4, 2.8) / this.slow; }
    d.update(s, t, { goal: this.held ? this.p : this.to, look: S.eye, size: this.size }); this.p = d.p.toArray(); if (this.out < 1) d.size += (this.size - d.size) * Math.min(1, dt * 4); for (const i of [0, 1]) { d.p[i ? 'z' : 'x'] += this.kick[i] * dt * 2; this.kick[i] *= Math.exp(-dt * 5); }
    if (Math.floor(d.flap / 6.283) !== this.beat) { this.beat = Math.floor(d.flap / 6.283); S.play('flap', this.p, { gain: this.boss ? 0.5 : 0.2, rate: this.boss ? 0.6 : 1.1 }); }
    if (!this.held && this.out >= 1 && !this.charge && W.may(this)) { this.charge = 0.001; this.kindOf = this.boss && Math.random() < 0.45 ? 'breath' : 'ball'; S.play('roar', this.p, { gain: this.boss ? 0.9 : 0.4, rate: this.boss ? 0.7 : 1.6 }); }
    if (this.charge) { this.charge += s / ((this.boss ? 0.95 : 0.8) / W.pace); d.bite = 0.4; W.fire.add(BALL, d.mouth.toArray(), 0.04 + 0.10 * Math.min(1, this.charge) * (this.boss ? 1.7 : 1), this.hue, 1, [0, 0, 0]); if (this.charge >= 1) { this.charge = 0; W.rested(this); if (this.kindOf === 'breath') { this.breath = t + 1.5; S.play('fire', this.p, { gain: 1, rate: 0.7 }); } else { this.volley = this.boss ? 3 : 1; this.next = 0; } } }
    if (this.volley > 0 && (this.next -= s) <= 0) { this.volley--; this.next = 0.28; d.bite = 0.3; W.shoot(this, d.mouth.toArray(), { speed: 3, r: this.boss ? 0.14 : 0.1, hue: this.hue, curve: this.boss ? rand(-0.8, 0.8) : 0 }); }
    if (t < (this.breath || 0)) { d.bite = 0.4; W.breathe(this, d.mouth.toArray(), dt); }
    for (const m of d.materials || []) if (m.uniforms.uGlow) { m.uniforms.uGlow.value = this.hit * 0.8; m.uniforms.uGlowCol?.value.set(1, 0.5, 0.2); }
  }
  light() { if (this.d.ready) this.S.shine(this.d.materials, [this.p[0], this.p[2]], this.p[1], 1.25); }
  die(push) { this.on = false; this.fallV = -1; void push; }
  remove() { this.S.set.remove(this.d.group); for (const m of this.d.materials || []) m.dispose(); }
}

/** A coal with a mind of its own. It flies at the player and bursts; a slap puts it out. */
export class Ember extends Foe {
  constructor(W, kind, hp) { super(W, kind, hp); this.r = 0.11; this.hue = HUES.fire; this.a = Math.random() * 6.28; this.turn = Math.random() < 0.5 ? 1 : -1; this.small = true; }
  place(p) { this.p = [p[0], rand(0.9, 1.5), p[1]]; this.on = true; this.age = 0; this.rush = rand(1.6, 4.2); }
  update(dt, t) {
    this.tick(dt); if (!this.on) { this.gone = true; return; } const { S, W } = this, s = dt * this.slow; this.age += s; this.out = Math.min(1, this.out + dt * 2); if (this.held) { W.fire.add(BALL, this.p, 0.09, HUES.cold, 1, [0, 0, 0]); return; }
    const E = [S.eye[0], S.eye[1] - 0.12, S.eye[2]], go = this.age > this.rush; this.a += s * this.turn * 1.3; const R = go ? 0 : 1.35 + 0.25 * Math.sin(this.age * 2 + this.full), g = go ? E : [S.p[0] + Math.cos(this.a) * R, E[1] - 0.1 + 0.25 * Math.sin(this.age * 2.3 + this.a), S.p[1] + Math.sin(this.a) * R], L = Math.hypot(...g.map((v, i) => v - this.p[i])) || 1, sp = go ? 1.45 : 1.25; this.v = this.v.map((v, i) => v + ((g[i] - this.p[i]) / L * sp - v) * Math.min(1, s * 3.2)); const was = [...this.p]; this.p = this.p.map((x, i) => x + this.v[i] * s); if (!go) this.p = S.inside(this.p, was, W.room);
    W.fire.add(BALL, this.p, 0.085 + 0.012 * Math.sin(t * 17 + this.a), this.hue, 1, this.v.map((x) => x * 1.6)); if (Math.random() < dt * 14) S.sparks.emit(this.p, 1, { colour: [1, 0.5, 0.15], speed: 0.15, size: 0.03, life: 0.6 }); if (go && L < 0.24) { W.wound(this); W.fell(this, null, true); } if (this.age > 14) W.fell(this, null, true);
  }
  die() { this.on = false; }
}

/** Free of walls and of furniture. */
export const straight = (S, a, b) => clearLine(S.shape.walls, a, b);
export const nodeOf = (S, p, room) => nearest(S.nav, p, room);
