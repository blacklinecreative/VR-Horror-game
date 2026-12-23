// The player's dragon: hatches small, grows with treats and quests, follows on the wing, perches on furniture and helps out.
import * as THREE from 'three';
import { lightUp, rig, turnTo } from './people.js';

export const COLOURS = { emerald: { name: 'Emerald', scales: [0.05, 0.3, 0.14], belly: [0.72, 0.55, 0.26], wing: [0.42, 0.1, 0.08] }, sapphire: { name: 'Sapphire', scales: [0.045, 0.13, 0.42], belly: [0.62, 0.66, 0.72], wing: [0.24, 0.1, 0.36] }, ember: { name: 'Ember', scales: [0.42, 0.06, 0.03], belly: [0.8, 0.52, 0.18], wing: [0.5, 0.24, 0.03] }, moon: { name: 'Moonlight', scales: [0.52, 0.52, 0.58], belly: [0.7, 0.64, 0.58], wing: [0.16, 0.2, 0.42] }, shadow: { name: 'Midnight', scales: [0.03, 0.025, 0.05], belly: [0.3, 0.2, 0.36], wing: [0.3, 0.02, 0.12] } };
export const STAGES = [['Hatchling', 0.42], ['Youngster', 0.62], ['Drake', 0.85], ['Great dragon', 1.12]];

export class Dragon {
  constructor(kit) {
    this.group = new THREE.Group(); this.group.visible = false; this.p = new THREE.Vector3(0, 1.4, 0); this.v = new THREE.Vector3(); this.yaw = 0; this.pitch = 0; this.air = 1; this.flap = 0; this.size = 0.4; this.joy = 0; this.bite = 0; this.head = [0, 0]; this.roll = 0;
    this.entry = kit.lib.models.get('dragon'); this.loading = this.entry.loading.then(() => { if (!this.entry.ready) return; const r = rig(this.entry, this.group, (p) => kit.lit.copy(p.material)); this.b = r.by; this.materials = r.materials; this.parts = Object.fromEntries(this.entry.parts.map((p, i) => [p.name, r.materials[i]])); this.parts.horn?.uniforms.uTint.value.set(0.66, 0.58, 0.44); for (const m of r.materials) m.uniforms.uGloss.value = 0.55; if (this.parts.eye) this.parts.eye.uniforms.uGloss.value = 1; this.ready = true; if (this.colour) this.dye(this.colour); });
  }
  dye(name) { this.colour = name; if (!this.ready) return; const c = COLOURS[name] || COLOURS.emerald; for (const k of ['scales', 'belly', 'wing']) this.parts[k]?.uniforms.uTint.value.set(...c[k]); }
  light(l) { if (this.ready) lightUp(this.materials, l, 1.1); }
  /** goal: where to be; look: what to look at (both [x, y, z]); sit: the goal is a place to land. */
  update(dt, seconds, { goal, look, sit = false, size = this.size }) {
    if (!this.ready) return; this.size += (size - this.size) * Math.min(1, dt * 0.8); this.group.scale.setScalar(this.size); const G = new THREE.Vector3(...goal), d = G.distanceTo(this.p), land = sit && d < 0.06; this.air += ((land ? 0 : 1) - this.air) * Math.min(1, dt * 5);
    const want = G.clone().sub(this.p).multiplyScalar(sit && d < 0.6 ? 2.4 : 1.5); if (want.length() > 1.5) want.setLength(1.5); this.v.lerp(want, Math.min(1, dt * 2.6)); this.p.addScaledVector(this.v, dt); if (land) this.p.lerp(G, Math.min(1, dt * 6));
    const flat = Math.hypot(this.v.x, this.v.z), L = [look[0] - this.p.x, look[1] - this.p.y - 0.35 * this.size, look[2] - this.p.z], to = flat > 0.35 && !land ? Math.atan2(this.v.x, this.v.z) : Math.atan2(L[0], L[2]); const old = this.yaw; this.yaw = turnTo(this.yaw, to, Math.min(1, dt * (land ? 1.4 : 3))); this.roll += (Math.max(-0.5, Math.min(0.5, (old - this.yaw) / Math.max(dt, 0.005) * 0.25)) * this.air - this.roll) * Math.min(1, dt * 5);
    const hy = Math.max(-1, Math.min(1, ((Math.atan2(L[0], L[2]) - this.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI)), hp = -Math.max(-0.9, Math.min(0.9, Math.atan2(L[1], Math.hypot(L[0], L[2])))); this.head[0] += (hy - this.head[0]) * Math.min(1, dt * 5); this.head[1] += (hp - this.head[1]) * Math.min(1, dt * 5);
    this.joy = Math.max(0, this.joy - dt); this.bite = Math.max(0, this.bite - dt); const { b } = this, a = this.air, s = Math.sin, J = Math.min(1, this.joy); this.flap += dt * (7.5 + this.v.y * 5 + 3 * J) * (0.35 + 0.65 * a); const f = s(this.flap), g = s(this.flap - 0.9), t = seconds;
    this.group.position.copy(this.p); this.group.position.y += a * f * -0.018 + 0.012 * J * Math.abs(s(t * 9)); this.group.rotation.set(a * Math.min(0.25, flat * 0.16), this.yaw + J * a * 0.25 * s(t * 5), this.roll, 'YXZ');
    for (const [e, m] of [['l', 1], ['r', -1]]) { // folded when sitting, beating when flying
      b[`wing1${e}`].rotation.set(0, m * (0.95 * (1 - a)), m * (a * (f * 0.75 + 0.12) + (1 - a) * (0.35 + 0.02 * s(t * 1.6)))); b[`wing2${e}`].rotation.set(0, m * 1.15 * (1 - a), m * (a * (g * 0.5 - 0.1) - (1 - a) * 0.5)); b[`wing3${e}`].rotation.set(0, m * 0.9 * (1 - a), m * a * g * 0.35);
      b[`arm1${e}`].rotation.set(0.7 * a, 0, 0); b[`arm2${e}`].rotation.set(-0.9 * a, 0, 0); b[`arm3${e}`].rotation.set(0.6 * a, 0, 0); b[`leg1${e}`].rotation.set(0.85 * a, 0, 0); b[`leg2${e}`].rotation.set(0.35 * a, 0, 0); b[`leg3${e}`].rotation.set(0.8 * a, 0, 0);
    }
    b.hips.position.copy(b.hips.userData.rest); b.hips.position.y += (1 - a) * 0.004 * s(t * 1.6); b.spine.rotation.x = -0.05 * a; b.chest.rotation.x = 0.03 * s(t * 1.6) * (1 - a); const N = this.head; b.neck1.rotation.set(N[1] * 0.25 + 0.1 * a, N[0] * 0.3, 0); b.neck2.rotation.set(N[1] * 0.3 + 0.04 * s(t * 1.1), N[0] * 0.35, 0); b.head.rotation.set(N[1] * 0.45, N[0] * 0.35, 0.18 * s(t * 0.7) * (1 - J) + 0.25 * J * s(t * 8)); b.jaw.rotation.x = this.bite > 0 ? 0.55 * Math.min(1, this.bite * 4) : 0.05 + 0.03 * s(t * 1.6);
    for (let i = 1; i < 5; i++) b[`tail${i}`].rotation.set(0.05 * a * s(this.flap - i * 0.7) + 0.05 * (1 - a), 0.16 * s(t * (1.4 + 3 * J) - i * 0.6) * (1 + J), 0);
  }
  /** The mouth, for fire and food. */
  get mouth() { return new THREE.Vector3(0, 0.39, 0.42).multiplyScalar(this.size).applyEuler(this.group.rotation).add(this.group.position); }
}
