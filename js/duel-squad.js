// Your men, or the sergeant's as long as you are not one. They keep their formation, step out of it to meet whoever comes for them,
// and go back. How two of them fight is up to the Troops (duel-troops.js). They belong to the Army (duel-army.js), so they cost next to nothing.
import * as THREE from 'three';
import { flag, pole } from './duel-field.js';
import { Kit } from './duel-place.js';
import { bout, fit, kit } from './duel-troops.js';
import { ORDERS, orderFrom, rankOf, RANKS, slots } from './duel-ranks.js';

const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (x, a, b) => Math.max(a, Math.min(b, x)), R = Math.random, far = (m, x, z) => Math.hypot(m.x - x, m.z - z), pick = (l) => l[Math.floor(R() * l.length)];
export class Squad {
  constructor(G) { this.G = G; this.on = false; this.men = []; }
  get rank() { return RANKS[rankOf(this.G.save.honour || 0)]; }
  /** Do they listen to you? */
  get led() { return this.rank.men > 0; }
  get alive() { return this.men.filter((m) => !/dead|hurt/.test(m.state) && !m.gone); }

  /** You stand behind locked shields: one less gets through to you. */
  get walled() { const e = this.G.eye; return this.on && this.led && this.order === 'hold' && this.alive.length > 2 && Math.hypot(e.x - this.at[0], e.z - this.at[1]) < 2.6; }

  /** at: where they gather. */
  begin(at) {
    const { G } = this, A = G.army, mid = at, r = this.rank; this.on = true; this.t = 0; this.size = r.men || 8; this.kills = this.lost = this.saved = this.banner = 0; this.men = []; this.order = this.led ? 'follow' : 'hold'; this.at = [...mid]; this.yaw = G.face; this.wave = 9; this.fresh = 0; this.bows = 0; this.spare = Math.ceil(this.size / 3); this.back = 28; this.flight = null; this.think = 20; this.goal = null; this.turning = false;
    const S = slots(this.order, this.size); for (let i = 0; i < this.size; i++) { const [x, z] = this.place(S[i]), m = A.man(0, i % 5 === 3 || i % 5 === 4 ? 'pike' : 'board', [x, z], this.yaw, !i || R() < 0.15 ? 'knight' : 'soldier'); this.join(m, i); } if (!this.flag) { const k = new Kit(); pole(k, 'wood', [0, 0, 0], [0.03, 3.9, 0], 0.024, 0.016, { col: 1.2 }); flag(k, [0.03, 3.85, 0], 0, 1.25, 0.95, [0.07, 0.14, 0.46], [1.25, 1.15, 0.95]); k.box('gold', [0.03, 3.9, 0], [0.07, 0.15, 0.07], { col: [0.8, 0.52, 0.16] }); this.flag = new THREE.Group(); this.flag.add(...k.meshes(G.place.mats)); G.root.add(this.flag); } this.flag.visible = true;
  }
  join(m, i) { m.squad = true; m.slot = i; m.state = 'squad'; this.men.push(m); return m; }
  end() { this.on = false; this.men = []; if (this.flag) this.flag.visible = false; }
  place([x, z], at = this.at, yaw = this.yaw) { const c = Math.cos(yaw), s = Math.sin(yaw); return [at[0] + x * c + z * s, at[1] - x * s + z * c]; }

  // ---------- orders ----------

  /** What the sword would mean now, and where: { order, at }. dir: where it points. */
  reads(dir, eye, look) { const o = orderFrom(dir.y, this.rank.orders); if (!o) return null; let x = dir.x, z = dir.z; const l = Math.hypot(x, z); if (l < 0.35) { x = look.x; z = look.z; } else { x /= l; z /= l; } const d = o === 'archers' ? 14 : o === 'charge' ? 11 : 0; return { order: o, at: [eye.x + x * d, eye.z + z * d], yaw: Math.atan2(x, z) }; }
  /** Why it cannot be done now, or null. */
  barred(o) { return o === 'archers' && this.bows > 0 ? `They are drawing. ${Math.ceil(this.bows)} seconds` : o !== 'archers' && !this.alive.length ? 'None of them is left' : null; }
  give({ order, at, yaw }) {
    const { G } = this, S = G.shouts, why = this.barred(order); if (why) { G.tell(why, 2); return false; } G.play('horn', null, { gain: order === 'archers' ? 0.25 : 0.38, rate: { follow: 1.25, charge: 1.05, hold: 0.9, archers: 1.4 }[order] }); G.buzz(0.6, 90, true);
    if (order === 'archers') { this.bows = 32; this.flight = { t: 2.5, at }; const e = G.eye, b = [e.x - Math.sin(yaw) * 17, e.z - Math.cos(yaw) * 17]; G.place.air.shoot(b, at); S.say('volley', b, { n: 0, gain: 1.5, force: true }); return true; }
    this.order = order; const m = this.near(); if (order === 'follow') { S.say('order', m, { n: 6, force: true }); this.goal = null; for (const o of this.alive) if (o.foe && !o.pair && far(o, G.eye.x, G.eye.z) > 7) this.free(o); }
    if (order === 'hold') { this.at = [at[0], at[1]]; this.yaw = yaw; S.say('order', m, { n: 2, force: true }); G.play('stick', [at[0], 1, at[1]], { gain: 0.7, rate: 0.7, delay: 0.7 }); }
    if (order === 'charge') { this.goal = at; this.fresh = 9; this.sent = this.t; S.say('charge', m, { force: true, gain: 1.2 }); this.meet(at, 11); } S.say('aye', this.near(m), { wait: 0.9, force: true }); return true;
  }
  near(not = null) { const e = this.G.eye, l = this.alive.filter((m) => m !== not); return l.sort((a, b) => far(a, e.x, e.z) - far(b, e.x, e.z))[0] || null; }

  // ---------- the fight ----------

  /** Whoever has nobody takes the nearest enemy who is no further than r from this place. */
  meet(at, r) {
    const A = this.G.army; let sent = 0; for (const m of this.alive) { if (m.state !== 'squad' || m.foe || m.bears) continue; let best = null, least = 1e9; for (const o of A.men) { if (o.side !== 1 || !fit(o) || !bout(kit(m), kit(o)) || far(o, ...at) > r) continue; const d = far(o, m.x, m.z) + 3 * o.marks; if (d < least) { least = d; best = o; } } if (!best) continue; best.marks++; m.foe = best; sent++; } return sent;
  }
  free(m) { m.foe = null; }
  /** One of them has beaten his man, or not. */
  result(m, wins) { const { G } = this; if (wins) { this.kills++; return; } this.lost++; G.shouts.say('thin', this.near(m), { n: this.alive.length < this.size * 0.4 ? 0 : 1, wait: 0.5 }); }
  /** You have taken an opponent off somebody's hands. */
  rescued(m) { this.saved++; this.G.shouts.say('thanks', m, { wait: 0.4, force: true }); }

  step(dt) {
    if (!this.on) return; const { G } = this, A = G.army, e = G.eye, over = !!G.over; this.t += dt; this.fresh = Math.max(0, this.fresh - dt); this.bows = Math.max(0, this.bows - dt); const men = this.alive, moving = G.roam.pace || 0;
    if (this.flight && (this.flight.t -= dt) < 0) { const [x, z] = this.flight.at, hit = A.men.filter((m) => m.side === 1 && !m.above && /free|fight/.test(m.state) && !m.chief && far(m, x, z) < 6.5).sort((a, b) => far(a, x, z) - far(b, x, z)).slice(0, 5); for (const m of hit) { if (m.pair) G.battle.troops.part(m.pair); A.fall(m); this.kills++; } for (const f of G.foes) if (!f.dead && f.gap > 4 && Math.hypot(f.at[0] - x, f.at[1] - z) < 5) { f.health -= 32; G.play('pain', f.head, { gain: 0.7 }); G.flesh(f.head); } G.play('stick', [x, 0.6, z], { gain: 0.8 }); if (hit.length) G.tell(`${hit.length} down`, 2, '#ffd98a'); this.flight = null; }
    // Where the formation is: around you, or, as long as you follow the sergeant, between you and the next banner
    if (over || this.led) { if (over || this.order !== 'hold') { this.at = [e.x, e.z]; const off = turn(Math.atan2(G.look.x, G.look.z) - this.yaw); if (Math.abs(off) > (moving > 0.4 ? 0.35 : 1.0)) this.turning = true; if (this.turning) { this.yaw += clamp(off, -dt * 1.6, dt * 1.6); if (Math.abs(off) < 0.12) this.turning = false; } } } else this.lead(dt, men);
    if (this.order === 'charge' && !over && this.t - this.sent > 5 && !men.some((m) => m.foe || m.pair)) { this.order = this.led ? 'follow' : 'hold'; this.goal = null; if (this.led) G.shouts.say('order', this.near(), { n: 4 }); }
    // Whoever comes too close to them is met
    if (!over && (this.wave -= dt) < 0) { this.wave = 0.7; for (const m of men) if (m.state === 'squad' && !m.foe && !m.bears) this.pickFor(m, this.order === 'hold' && this.led ? 3.2 : 6.5); if (!this.led && far({ x: e.x, z: e.z }, ...this.at) < 7 && (this.by = (this.by || 0) + 0.7) > 16) { this.by = 0; this.banner++; if (this.banner === 1) G.tell('Good. Stay by the banner', 2.5, '#9fc4ff'); } }
    if (!over && this.spare > 0 && this.lost > 0 && men.length < this.size && (this.back -= dt) < 0) { const p = G.battle.behind(); this.back = 20; if (p) { this.spare--; const used = new Set(men.map((m) => m.slot)); let i = 0; while (used.has(i)) i++; this.men = this.men.filter((m) => men.includes(m)); this.join(A.man(0, i % 5 === 3 || i % 5 === 4 ? 'pike' : 'board', p, this.yaw), i); } }
    const S = slots(this.order === 'hold' && this.led ? 'hold' : 'follow', this.size), bearer = men.filter((m) => m.state === 'squad').sort((a, b) => b.slot - a.slot)[0]; for (const m of men) m.bears = false; if (bearer && men.length > 2) bearer.bears = true;
    for (const m of men) if (m.state === 'squad') this.go(m, S[m.slot] || [0, -4], dt, over); this.show(dt, men);
  }
  pickFor(m, r) { let best = null, least = r; for (const o of this.G.army.men) { if (o.side !== 1 || !fit(o) || !bout(kit(m), kit(o))) continue; const d = far(o, m.x, m.z) + 2.2 * o.marks; if (d < least) { least = d; best = o; } } if (best) { best.marks++; m.foe = best; } }
  /** One of them, who is not fighting just now. */
  go(m, slot, dt, over) {
    const { G } = this, A = G.army, T = G.battle.troops; if (m.foe && (over || !fit(m.foe) || (this.order === 'follow' && far(m, ...this.at) > 13))) m.foe = null; const o = m.foe; if (o) { const d = far(o, m.x, m.z); if (d < 2.15) { T.lock(m, o); return; } A.walk(m, o.x, o.z, dt, d > 4.2 ? 3.1 : 1.6, { face: d < 4.2 ? Math.atan2(o.x - m.x, o.z - m.z) : null }); return; }
    let p = this.place(slot), face = this.yaw + slot[0] * (this.order === 'hold' ? 0.03 : 0.07), least = 9; if (this.order === 'charge' && this.goal && this.t - this.sent < 5) p = this.place([slot[0] * 0.8, 0], this.goal, this.yaw); p = A.ground.push([...p], 0.5); const d = far(m, ...p); m.off2 = d > (m.off2 ? 0.16 : 0.5);
    for (const q of A.men) if (q.side === 1 && !q.above && /free|fight/.test(q.state)) { const k = far(q, m.x, m.z); if (k < least) { least = k; face = Math.atan2(q.x - m.x, q.z - m.z); } } for (const f of G.foes) if (!f.dead) { const k = far(m, ...f.at); if (k < least) { least = k; face = Math.atan2(f.at[0] - m.x, f.at[1] - m.z); } }
    if (m.off2) A.walk(m, ...p, dt, this.order === 'charge' ? 3.3 : d > 4 ? 3.1 : d > 1.3 ? 2.3 : 1.3, { flow: d > 7 ? T.you : null, face: d < 1.6 ? face : null, slow: 0.5 }); else A.move(m, 0, 0, dt, face);
  }
  /** As long as you are nobody, the sergeant decides: he goes on towards the banner, a little ahead of you, and charges when he is close. */
  lead(dt, men) {
    const { G } = this, F = G.battle.front, P = G.battle.points[F.i], e = G.eye, dx = P.at[0] - e.x, dz = P.at[1] - e.z, d = Math.hypot(dx, dz) || 1, k = Math.min(3.2, d * 0.5), w = d > 5 ? G.army.ground.way(P.flow, e.x, e.z, ...P.at) : [dx / d, dz / d], to = [e.x + w[0] * k, e.z + w[1] * k], v = 1 - Math.exp(-dt * 1.1); for (const i of [0, 1]) this.at[i] += (to[i] - this.at[i]) * v; this.yaw += clamp(turn(Math.atan2(w[0], w[1]) - this.yaw), -dt * 1.2, dt * 1.2);
    if ((this.think -= dt) > 0 || this.order === 'charge') return; const s = this.near(); this.think = 16 + R() * 9; if (d < 20) { this.order = 'charge'; this.sent = this.t; this.fresh = 9; this.goal = [e.x + w[0] * Math.min(d, 11), e.z + w[1] * Math.min(d, 11)]; G.shouts.say('charge', s, { force: true }); this.meet(this.goal, 11); G.tell('The sergeant orders a charge', 2.5, '#9fc4ff'); } else G.shouts.say(R() < 0.5 ? 'recruit' : 'advance', s, { n: pick([0, 1, 2]), force: true }); void men;
  }
  show(dt, men) { const b = men.find((m) => m.bears) || men[0]; if (!this.flag) return; this.flag.visible = !!b; if (!b) return; const x = b.x + Math.cos(b.yaw) * 0.32, z = b.z - Math.sin(b.yaw) * 0.32, k = Math.min(1, dt * 8); this.flag.position.x += (x - this.flag.position.x) * k; this.flag.position.z += (z - this.flag.position.z) * k; this.flag.rotation.set(0.035 * Math.sin(this.t * 1.3), 0.5 + 0.16 * Math.sin(this.t * 0.9), 0.04 * Math.sin(this.t * 1.1 + 1)); }
  dispose() { this.end(); if (this.flag) { this.G.root.remove(this.flag); this.flag.traverse((o) => o.geometry?.dispose()); this.flag = null; } }
}
export { ORDERS };
