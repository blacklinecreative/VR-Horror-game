// Everyone you meet in the palace: where they stand, where they look and when they leave.
import * as THREE from 'three';
import { dist, inTheWay } from './geom.js';
import { crown, Person, turnTo, wizard } from './people.js';
import { Shade } from './magic.js';

const clamp = (v, k) => Math.max(-k, Math.min(k, v)), wrapA = (a) => ((a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
/** The best free place to stand: ahead of the player, at talking distance, in the open. */
function place(S, G, me, min = 1.2, max = 2.3) { const list = S.spots(S.sign ? 26 : 10, { gap: 0.42, apart: 0.25, min, max }); const others = Object.values(G.cast).filter((a) => a !== me && a.on).map((a) => [a.p[0], a.p[2]]); return list.map((p) => { const d = [p[0] - S.p[0], p[1] - S.p[1]], L = Math.hypot(...d) || 1; return [(d[0] * S.ahead[0] + d[1] * S.ahead[1]) / L - Math.abs(L - 1.6) * 0.3 - (L < 0.8 ? 1 : 0) - (others.some((o) => dist(o, p) < 0.75) ? 2 : 0) - (inTheWay(S.sign, S.p, p, 0.75) ? 9 : 0), p]; }).sort((a, b) => b[0] - a[0])[0][1]; }

export class Walker {
  constructor(G, model, options = {}) { this.G = G; this.S = G.stage; this.person = new Person({ lit: this.S.lit, lib: this.S.lib, spell: true }, model, options); this.group = this.person.group; this.group.visible = false; this.S.set.add(this.group); this.air = { grey: 0, wake: new THREE.Vector4(0, 0, 0, 0) }; this.on = false; this.grey = 0; this.body = 1; }
  stand(how = null, grey = 0) {
    const { S } = this; if (this.on && this.room === S.room && dist(this.p2, S.p) < 3.4 && !how) { this.kept = S.t; return; } this.room = S.room; this.p2 = place(S, this.G, this); this.person.put([this.p2[0], this.p2[1], 0], Math.atan2(S.p[0] - this.p2[0], S.p[1] - this.p2[1])); this.on = true; this.kept = S.t; this.grey = grey; this.wakeAt = 0; if (!grey) { S.sparks.emit([this.p2[0], 1, this.p2[1]], how ? 140 : 50, { colour: [0.95, 0.8, 0.5], spread: 0.6, speed: 0.4, size: 0.04, life: 1.3 }); S.play('sparkle', this.chest(), { gain: 0.4 }); }
  }
  get p() { return [this.p2?.[0] || 0, 0, this.p2?.[1] || 0]; }
  chest() { return [this.p[0], 1.28, this.p[2]]; }
  mouth() { return [this.p[0], 1.6, this.p[2]]; }
  warm() { this.wakeAt = 0.01; }
  hide(puff = true) { if (this.on && puff) this.S.sparks.emit(this.chest(), 50, { colour: [0.95, 0.8, 0.5], spread: 0.5, speed: 0.5 }); this.on = false; }
  update(dt, t, talking) {
    const { S } = this; this.group.visible = this.on && this.person.ready && S.halls.rooms.get(this.room)?.group.visible !== false; if (!this.on) return; if (!S.halls.rooms.has(this.room)) { this.on = false; return; }
    if (this.wakeAt) { this.wakeAt += dt * 1.1; if (this.wakeAt > 2.6) { this.wakeAt = 0; this.grey = 0; } } const d = dist(this.p2, S.p), facing = [this.p2[0] - S.p[0], this.p2[1] - S.p[1]], seen = (facing[0] * S.ahead[0] + facing[1] * S.ahead[1]) / (d || 1); if (talking) this.kept = t; if (S.sign && !this.grey && t > (this.moved || 0) && inTheWay(S.sign, S.p, this.p2)) { this.moved = t + 1.2; this.hide(); this.stand('move'); if (inTheWay(S.sign, S.p, this.p2)) this.hide(false); return; } if (!this.grey && t - this.kept > 9 && (seen < 0.1 || S.room !== this.room)) return this.hide(false); if (d < 0.62 && !this.grey) { this.hide(); this.stand('move'); return; }
    const want = Math.atan2(S.p[0] - this.p2[0], S.p[1] - this.p2[1]), off = wrapA(want - this.person.yaw); if (Math.abs(off) > 0.75) this.turning = true; if (Math.abs(off) < 0.08) this.turning = false; if (this.turning && !this.grey) this.person.yaw = turnTo(this.person.yaw, want, Math.min(1, dt * 1.8));
    if (!this.lit || t > this.lit) { this.lit = t + 0.5; const m = this.person.materials; if (m) S.shine(m, this.p2, 1.4); } const base = S.halls.rooms.get(this.room).air; Object.assign(this.air, { env: base.env, lo: base.lo, hi: base.hi, at: base.at, lamp: base.lamp, power: 1, grey: this.grey }); this.air.wake.set(this.p2[0], 1.3, this.p2[1], this.wakeAt || 0); if (this.group.userData.air !== this.air || this.meshes !== this.person.meshes) { this.group.userData.air = this.air; this.meshes = this.person.meshes; S.adopt(this.group, this.air); }
    if (this.grey && !this.wakeAt) { if (!this.posed) { for (let i = 0; i < 20; i++) this.person.update(0.2, 3, {}); this.posed = true; } return; } this.person.update(dt, t, { look: [clamp(wrapA(want - this.person.yaw), 1.2), clamp((1.62 - S.eye[1]) * 0.5, 0.35)], talking });
  }
  dispose() { this.person.dispose(); }
}
/** Things that talk: a kettle, a shield, a music box. */
export class Talker {
  constructor(G, model, size) { this.G = G; this.S = G.stage; this.model = model; this.size = size; this.on = false; this.p = [0, 1.3, 0]; }
  stand() { const { S } = this; if (this.on && this.room === S.room && dist([this.p[0], this.p[2]], S.p) < 3) { this.kept = S.t; return; } if (!this.group) { this.group = S.things.make(this.model, this.size); S.adopt(this.group); S.set.add(this.group); } const q = S.front(1.35, -0.12); this.p = q; this.room = S.room; this.on = true; this.kept = S.t; S.shine(this.group.userData.materials || [], [q[0], q[2]], q[1]); S.sparks.emit(q, 60, { colour: [1, 0.85, 0.5], spread: 0.3 }); S.play('sparkle', q, { gain: 0.4 }); }
  chest() { return [...this.p]; } mouth() { return this.p; } hide() { this.on = false; }
  update(dt, t, talking) { if (!this.group) return; const { S } = this, g = this.group; g.visible = this.on; if (!this.on) return; if (talking) this.kept = t; if (S.room !== this.room || t - this.kept > 14) { this.on = false; S.sparks.emit(this.p, 40, { colour: [1, 0.85, 0.5], spread: 0.3 }); return; } if (S.sign && inTheWay(S.sign, S.p, [this.p[0], this.p[2]], 0.6)) { const u = [S.sign[0] - S.p[0], S.sign[1] - S.p[1]], L = Math.hypot(...u) || 1, e = this.side = this.side || (S.open(S.p, [S.sign[0] - u[1] / L * 0.7, S.sign[1] + u[0] / L * 0.7]) ? 1 : -1); this.p = [this.p[0] - u[1] / L * e * dt * 0.9, this.p[1], this.p[2] + u[0] / L * e * dt * 0.9]; } const k = talking ? 1 : 0; g.position.set(this.p[0], this.p[1] + Math.sin(t * 1.3) * 0.03 + k * Math.abs(Math.sin(t * 9)) * 0.018, this.p[2]); g.rotation.set(0, Math.atan2(S.p[0] - this.p[0], S.p[1] - this.p[2]) + Math.sin(t * 0.8) * 0.1, k * Math.sin(t * 11) * 0.07); }
  dispose() {}
}
/** The Grey King: a cloak, a crown and nobody inside. */
export class King {
  constructor(G) { this.G = G; this.S = G.stage; this.on = false; this.p = [0, 0, 0]; }
  stand() { const { S } = this; if (!this.shade) { this.shade = new Shade(true); const c = crown(null, { lit: S.lit }); c.scale.setScalar(0.95); c.position.set(0, 0.905, 0); c.traverse((o) => { if (o.material) o.material.uniforms.uTint.value.multiplyScalar(0.45); }); this.shade.group.add(c); S.adopt(c); S.set.add(this.shade.group); } if (this.on && this.room === S.room) return; const q = place(S, this.G, this, 1.7, 3); this.p = [q[0], 0, q[1]]; this.on = true; this.room = S.room; this.shade.show = 0; S.play('grey', null, { gain: 0.9 }); }
  chest() { return [this.p[0], 1.25, this.p[2]]; } mouth() { return [this.p[0], 1.5, this.p[2]]; } hide() { this.on = false; }
  update(dt, t) { if (!this.shade || this.G.fighting) return; this.shade.p = [this.p[0], this.p[1] + Math.sin(t) * 0.04, this.p[2]]; this.shade.update(dt, t, this.on ? 0.6 : -0.8, this.S.eye); this.shade.group.visible = this.shade.show > 0.01; if (this.shade.show > 0 && Math.random() < dt * 20) this.S.sparks.emit([this.p[0], 0.5, this.p[2]], 1, { colour: [0.3, 0.34, 0.45], spread: 0.5, speed: 0.1, size: 0.06, fall: -0.3, life: 1.5 }); }
  dispose() { this.shade?.dispose(); }
}
export const CAST = { orsin: (G) => new Walker(G, 'keeper', { hat: wizard }), isolde: (G) => new Walker(G, 'queen'), aldric: (G) => new Walker(G, 'keeper', { hat: crown }), kettle: (G) => new Talker(G, 'brass_pot_01', 0.34), bramble: (G) => new Talker(G, 'kite_shield', 0.62), box: (G) => new Talker(G, 'treasure_chest', 0.32), grey: (G) => new King(G) };
