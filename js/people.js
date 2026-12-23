// People with a skeleton that is moved by arithmetic instead of recordings: they walk, look about, talk and point.
import * as THREE from 'three';
import { Shell } from './shell.js';

const even = { at: () => [1, 1, 1] };
/** Small loose things (hats, crystals, tools) built from the same shapes as the halls. `materials` should be probe materials. */
export function solid(materials, build) { const s = new Shell(even), g = new THREE.Group(); build(s); for (const m of s.finish(materials)) if (m) g.add(m); return g; }
/** Gives something that moves the light of the place it is in. */
export function lightUp(materials, l, k = 1) { for (const m of materials) { const u = m.uniforms; if (!u.uUp) continue; u.uUp.value.fromArray(l.up).multiplyScalar(k); u.uDown.value.fromArray(l.down).multiplyScalar(k); u.uSide.value.fromArray(l.side).multiplyScalar(k); u.uSideDir.value.fromArray(l.dir); } }
const turnTo = (a, b, k) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + d * k; };
export { turnTo };

/** The skeleton of a .bin model as three.js bones, plus one skinned mesh per part. */
export function rig(entry, group, swap = null) {
  const bones = entry.bones.map((b) => { const o = new THREE.Bone(); o.name = b.name; return o; }), by = {};
  entry.bones.forEach((b, i) => { const p = entry.bones[b.parent]; bones[i].position.set(...b.at.map((v, k) => v - (p ? p.at[k] : 0))); if (p) bones[b.parent].add(bones[i]); else group.add(bones[i]); by[b.name] = bones[i]; bones[i].userData.rest = bones[i].position.clone(); });
  group.updateMatrixWorld(true); const sk = new THREE.Skeleton(bones), inv = new THREE.Matrix4().copy(group.matrixWorld).invert(), meshes = [];
  sk.boneInverses.forEach((m, i) => m.copy(new THREE.Matrix4().multiplyMatrices(inv, bones[i].matrixWorld).invert()));
  for (const p of entry.parts) { const g = p.geometry; if (!g.attributes.color) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(p.n * 3).fill(1), 3)); const m = new THREE.SkinnedMesh(g, swap ? swap(p) : p.material); m.frustumCulled = false; m.bindMode = 'attached'; m.bind(sk, new THREE.Matrix4()); m.userData.keep = true; group.add(m); meshes.push(m); }
  return { by, meshes, materials: meshes.map((m) => m.material) };
}

export class Person {
  /** kit: { lit, lib } from Scenery. */
  constructor(kit, name, { scale = 1, hat = null } = {}) {
    this.kit = kit; this.group = new THREE.Group(); this.group.scale.setScalar(scale); this.yaw = 0; this.phase = Math.random() * 6; this.look = [0, 0]; this.speed = 0; this.talk = 0; this.mood = 0; this.arm = 0; this.name = name; this.sleep = 0;
    this.entry = kit.lib.models.get(name); this.loading = this.entry.loading.then(() => { if (!this.entry.ready) return; const r = rig(this.entry, this.group, (p) => kit.lit.copy(p.material)); this.b = r.by; this.materials = r.materials; this.meshes = r.meshes; if (hat) { const h = hat(this, kit); h.traverse((o) => { if (o.material?.uniforms) this.materials.push(o.material); }); this.b.head.add(h); } this.ready = true; for (let i = 0; i < 12; i++) this.update(0.2, i * 0.2); });
  }
  put(p, yaw = this.yaw) { this.group.position.set(p[0], p[2] ?? 0, p[1]); this.yaw = yaw; this.group.rotation.y = yaw; }
  light(l, k = 1) { if (this.ready) lightUp(this.materials, l, k); }
  /** look: [yaw, pitch] of the head against the body. moved: metres walked since the last frame. */
  update(dt, seconds, { moved = 0, look = [0, 0], talking = false, arm = 0, alert = 0, down = 0 } = {}) {
    if (!this.ready) return; const { b } = this, s = dt ? moved / dt : 0, ease = Math.min(1, dt * 6); this.speed += (s - this.speed) * ease; this.phase += moved * 4.3; this.talk += ((talking ? 1 : 0) - this.talk) * ease; this.arm += (arm - this.arm) * ease; this.mood += (alert - this.mood) * ease; this.sleep += (down - this.sleep) * Math.min(1, dt * 3);
    for (const i of [0, 1]) this.look[i] += (Math.max(i ? -0.7 : -1.25, Math.min(i ? 0.6 : 1.25, look[i])) - this.look[i]) * Math.min(1, dt * 4.5);
    const w = Math.min(1, this.speed / 0.7), p = this.phase, S = Math.sin(p), C = Math.cos(p), breath = Math.sin(seconds * 1.7), T = this.talk, sway = Math.sin(seconds * 0.6);
    b.pelvis.position.copy(b.pelvis.userData.rest); b.pelvis.position.y += -0.012 * w + Math.abs(C) * 0.026 * w - this.sleep * 0.52; b.pelvis.position.x += sway * 0.008 * (1 - w); b.pelvis.rotation.set(0.03 * w + this.sleep * 0.1, S * 0.09 * w, C * 0.03 * w);
    b.spine_01.rotation.set(0.02 * w, -S * 0.05 * w, 0); b.spine_02.rotation.set(breath * 0.008 + 0.05 * this.mood + this.sleep * 0.25, -S * 0.06 * w + this.look[0] * 0.12, 0); b.spine_03.rotation.set(breath * 0.012 + this.sleep * 0.3, this.look[0] * 0.13, 0); b.neck_01.rotation.set(this.look[1] * 0.35 + this.sleep * 0.35, this.look[0] * 0.3, 0);
    b.head.rotation.set(this.look[1] * 0.6 + T * Math.sin(seconds * 5.1) * 0.04 + this.sleep * 0.3, this.look[0] * 0.45 + T * Math.sin(seconds * 2.3) * 0.05, T * Math.sin(seconds * 3.1) * 0.03);
    const bend = (k) => Math.max(0, Math.sin(k)); // knees bend while the foot is in the air
    for (const [e, q] of [['l', p], ['r', p + Math.PI]]) {
      const m = e === 'l' ? 1 : -1, sw = Math.sin(q); b[`thigh_${e}`].rotation.set(-sw * 0.44 * w - this.sleep * 1.35, 0, m * (-0.075 + this.sleep * 0.1)); b[`calf_${e}`].rotation.set(0.08 * w + bend(q + 1.15) * 0.75 * w + this.sleep * 1.6, 0, 0); b[`foot_${e}`].rotation.set(-0.05 * w - Math.cos(q) * 0.16 * w - this.sleep * 0.2, 0, m * 0.06);
      const up = e === 'r' ? this.arm : 0, chat = T * (e === 'r' ? 1 : 0.55), g = Math.sin(seconds * (e === 'r' ? 2.1 : 1.7) + (e === 'r' ? 0 : 2));
      b[`clavicle_${e}`].rotation.set(0, 0, 0); b[`upperarm_${e}`].rotation.set(sw * 0.42 * w - chat * (0.35 + 0.16 * g) - up * 1.45, m * -0.1, m * (-0.62 + breath * 0.008 + up * 0.35 + chat * 0.12), 'ZXY'); b[`lowerarm_${e}`].rotation.set(-0.22 - 0.2 * w - Math.max(0, -sw) * 0.25 * w - chat * (0.95 + 0.28 * g) + up * 0.1, m * -0.25 * chat, m * -0.12); b[`hand_${e}`].rotation.set(-0.08 - chat * 0.2 * g, 0, 0);
    }
    this.group.rotation.y = this.yaw;
  }
  /** Turns and walks one frame along the floor. Returns the distance left. */
  walk(dt, to, speed) { const g = this.group.position, dx = to[0] - g.x, dz = to[1] - g.z, d = Math.hypot(dx, dz); if (d < 0.02) return 0; const want = Math.atan2(dx, dz); this.yaw = turnTo(this.yaw, want, Math.min(1, dt * 5)); const off = Math.abs(((want - this.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI), go = Math.min(d, speed * dt * Math.max(0, 1 - off / 1.2)); g.x += dx / d * go; g.z += dz / d * go; this.moved = go; return d - go; }
  /** Where the eyes are and which way they look, in the house frame. */
  get eyes() { const g = this.group.position; return { p: [g.x, g.z], yaw: this.yaw + this.look[0] * 1.0 }; }
  dispose() { for (const m of this.meshes || []) m.skeleton.dispose(); }
}

/** A peaked cap. */
export const cap = (badge) => (who, { lit }) => { const cloth = lit.material({ probe: true, tint: [0.035, 0.04, 0.06], gloss: 0.3 }), shine = lit.material({ probe: true, tint: [0.02, 0.02, 0.025], gloss: 0.85 }), gold = lit.material({ probe: true, map: lit.metal, tint: badge, gloss: 0.8 }), H = who.entry.bones.find((b) => b.name === 'head').at, top = who.entry.size[1] + who.entry.lo[1];
  const g = solid({ cloth, shine, gold }, (s) => { s.lathe('cloth', [0, 0, 0], [[0.098, -0.05], [0.1, 0], [0.142, 0.045], [0.146, 0.058], [0.13, 0.074], [0.06, 0.084], [0.001, 0.086]], { seg: 20, sz: 1.16 }); s.lathe('shine', [0, 0, 0], [[0.101, -0.046], [0.103, -0.012]], { seg: 20, sz: 1.17 }); s.lathe('shine', [0, -0.052, 0.045], [[0.1, 0.012], [0.128, -0.006], [0.129, -0.002], [0.1, 0.018]], { seg: 12, from: 0.08, to: 0.42, sz: 1.2 }); s.ball('gold', [0, 0.022, 0.132], 0.017, { sz: 0.4 }); });
  g.position.set(0, top - H[1] - 0.045, 0.012 - H[2] + 0.02); g.rotation.x = -0.06; return g; };
/** A crown with points and jewels. */
export const crown = (who, { lit }) => { const gold = lit.material({ probe: true, map: lit.metal, tint: [1, 0.72, 0.28], gloss: 0.85 }), ruby = lit.material({ probe: true, tint: [0.7, 0.02, 0.06], gloss: 1 }); const H = who?.entry?.bones.find((b) => b.name === 'head').at, top = who?.entry ? who.entry.size[1] + who.entry.lo[1] : 0;
  const g = solid({ gold, ruby }, (s) => { const R = 0.086; s.lathe('gold', [0, 0, 0], [[R, 0], [R + 0.006, 0.004], [R + 0.006, 0.014], [R, 0.018], [R, 0.034], [R + 0.005, 0.038], [R + 0.003, 0.044], [R - 0.006, 0.044], [R - 0.006, 0]], { seg: 28, sz: 1.1 }); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283, at = (r, y) => [Math.cos(a) * r, y, Math.sin(a) * r * 1.1], h = i % 2 ? 0.03 : 0.055; s.tube('gold', at(R, 0.04), at(R + 0.012, 0.044 + h), 0.013, 0.003, { seg: 6 }); s.ball(i % 2 ? 'gold' : 'ruby', at(R + 0.013, 0.05 + h), i % 2 ? 0.006 : 0.009); s.ball('ruby', at(R + 0.004, 0.026), 0.0075); } });
  if (H) { g.position.set(0, top - H[1] - 0.062, -H[2] + 0.005); g.rotation.x = -0.1; } return g; };
/** A tall wizard's hat and a long white beard. */
export const wizard = (who, { lit: L, spell }) => { const lit = { metal: L.metal, material: (o) => L.material({ ...o, spell }) }; const felt = lit.material({ probe: true, tint: [0.075, 0.035, 0.16], gloss: 0.25, double: true }), gold = lit.material({ probe: true, map: lit.metal, tint: [1, 0.74, 0.32], gloss: 0.75 }), hair = lit.material({ probe: true, tint: [0.72, 0.71, 0.68], gloss: 0.35, double: true }), H = who.entry.bones.find((b) => b.name === 'head').at, top = who.entry.size[1] + who.entry.lo[1];
  const g = solid({ felt, gold, hair }, (s) => { const y = top - H[1] - 0.075, z = 0.01 - H[2] + 0.012; s.lathe('felt', [0, y, z], [[0.22, -0.018], [0.2, -0.004], [0.112, 0.004], [0.104, 0.03], [0.084, 0.13], [0.058, 0.23]], { seg: 22, sz: 1.12 }); s.lathe('gold', [0, y, z], [[0.112, 0.006], [0.115, 0.012], [0.111, 0.034], [0.106, 0.034]], { seg: 22, sz: 1.12 }); s.tube('felt', [0, y + 0.225, z], [0.02, y + 0.33, z - 0.045], 0.06, 0.03, { seg: 14 }); s.tube('felt', [0.02, y + 0.325, z - 0.045], [0.055, y + 0.37, z - 0.12], 0.031, 0.004, { seg: 12 });
    const c = [0, top - H[1] - 0.235, 0.075 - H[2] + 0.015]; for (let i = 0; i < 34; i++) { const t = (i / 33 - 0.5) * 2, r = ((i * 7919) % 97) / 97, x = t * 0.062, L = 0.2 + 0.13 * (1 - t * t) + r * 0.05, a = [c[0] + x, c[1] + Math.abs(t) * 0.055 - 0.004, c[2] - t * t * 0.045], m = [c[0] + x * 0.95, a[1] - L * 0.5, a[2] + 0.035 - Math.abs(t) * 0.01], e = [c[0] + x * 0.22 + (r - 0.5) * 0.03, a[1] - L, a[2] + 0.02 + (r - 0.5) * 0.02]; s.tube('hair', a, m, 0.011, 0.0125, { seg: 5, tint: 0.85 + r * 0.3 }); s.tube('hair', m, e, 0.0125, 0.002, { seg: 5, tint: 0.8 + r * 0.3 }); } for (const e of [-1, 1]) for (let i = 0; i < 4; i++) s.tube('hair', [e * 0.004, c[1] + 0.036 + i * 0.003, c[2] + 0.012], [e * (0.05 + i * 0.006), c[1] + 0.012 - i * 0.012, c[2] - 0.004], 0.009, 0.003, { seg: 5 }); });
  return g; };
