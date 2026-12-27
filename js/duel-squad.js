// Your men, or the sergeant's as long as you are not one. They keep their formation, step out of it to meet whoever comes for them,
// and go back. They belong to the Army (duel-army.js), so they cost next to nothing.
import * as THREE from 'three';
import { flag, pole } from './duel-field.js';
import { rootOf, rowsAt } from './duel-army.js';
import { Kit } from './duel-place.js';
import { odds, ORDERS, orderFrom, rankOf, RANKS, slots } from './duel-ranks.js';

const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (x, a, b) => Math.max(a, Math.min(b, x)), R = Math.random, far = (m, x, z) => Math.hypot(m.x - x, m.z - z), pick = (l) => l[Math.floor(R() * l.length)];
/** Who can fight whom: there is a recording for these. */
const MATCH = { 'board board': 'board', 'pike board': 'pike', 'long long': 'long', 'axe long': 'axe' }, HOST = [14, 22, 30, 38], AWAY = 6.1;
const kit = (m) => ['board', 'long', 'pike', 'axe'][m.kit.n];
export const bout = (a, b) => (MATCH[`${a} ${b}`] ? [MATCH[`${a} ${b}`], false] : MATCH[`${b} ${a}`] ? [MATCH[`${b} ${a}`], true] : null);

export class Squad {
  constructor(G) { this.G = G; this.on = false; this.men = []; }
  get rank() { return RANKS[rankOf(this.G.save.honour || 0)]; }
  /** Do they listen to you? */
  get led() { return this.rank.men > 0; }
  get alive() { return this.men.filter((m) => !/dead|hurt/.test(m.state) && !m.gone); }

  /** You stand behind locked shields: one less gets through to you. */
  get walled() { const e = this.G.eye; return this.on && this.led && this.order === 'hold' && this.alive.length > 2 && Math.hypot(e.x - this.at[0], e.z - this.at[1]) < 2.6; }

  begin() {
    const { G } = this, A = G.army, mid = G.marker.p, r = this.rank; this.on = true; this.t = 0; this.level = G.save.level; this.host = HOST[this.level]; this.size = r.men || 8; this.kills = this.lost = this.saved = this.banner = 0; this.men = []; this.order = this.led ? 'follow' : 'hold'; this.at = [...mid]; this.yaw = G.face; this.wave = 9; this.fresh = 0; this.bows = 0; this.spare = Math.ceil(this.size / 3); this.back = 28; this.flight = null; this.think = 20; this.goal = null;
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
    if (order === 'archers') { this.bows = 32; this.flight = { t: 2.5, at }; const b = G.army.spot(Math.PI, 17); G.place.air.shoot(b, at); S.say('volley', b, { n: 0, gain: 1.5, force: true }); return true; }
    this.order = order; const m = this.near(); if (order === 'follow') { S.say('order', m, { n: 6, force: true }); this.goal = null; for (const o of this.alive) if (o.foe && !o.pair && far(o, G.eye.x, G.eye.z) > 7) this.free(o); }
    if (order === 'hold') { this.at = [at[0], at[1]]; this.yaw = yaw; S.say('order', m, { n: 2, force: true }); G.play('stick', [at[0], 1, at[1]], { gain: 0.7, rate: 0.7, delay: 0.7 }); }
    if (order === 'charge') { this.goal = at; this.fresh = 9; this.sent = this.t; S.say('charge', m, { force: true, gain: 1.2 }); this.meet(this.alive.filter((o) => o.state === 'squad' && !o.foe).length, at); } S.say('aye', this.near(m), { wait: 0.9, force: true }); return true;
  }
  near(not = null) { const e = this.G.eye, l = this.alive.filter((m) => m !== not); return l.sort((a, b) => far(a, e.x, e.z) - far(b, e.x, e.z))[0] || null; }

  // ---------- the fight ----------

  /** n of the enemies leave their ranks, each for one of the men who has nobody. at: the ones closest to this place. */
  meet(n, at = null) {
    const A = this.G.army, free = this.alive.filter((m) => m.state === 'squad' && !m.foe && !m.bears); let sent = 0; for (const m of free) { if (sent >= n || this.host <= 0) break; let best = null, least = 1e9; for (const o of A.men) { if (o.side !== 1 || o.state !== 'stand' || o.above || !bout(kit(m), kit(o))) continue; const d = far(o, m.x, m.z) + (at ? far(o, ...at) : 0) + R() * 3; if (d < least) { least = d; best = o; } } if (!best) break; best.state = 'raid'; best.foe = m; m.foe = best; this.host--; sent++; } if (sent) this.G.around('charge', ...A.spot(0, 18)); return sent;
  }
  free(m) { if (m.foe) { if (m.foe.state === 'raid') { m.foe.foe = null; } m.foe = null; } }
  /** Two who have found each other. */
  lock(m, o) {
    const A = this.G.army, [clip, swap] = bout(kit(m), kit(o)), men = swap ? [o, m] : [m, o], [a, b] = men.map((_, i) => rootOf(A.A, ...rowsAt(A.A, `${clip}${'ab'[i]}`, 0))), yaw = turn(Math.atan2(men[0].x - men[1].x, men[0].z - men[1].z) - Math.atan2(a[0] - b[0], a[1] - b[1])), c = Math.cos(yaw), s = Math.sin(yaw), cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2, at = [(m.x + o.x) / 2 - cx * c - cz * s, (m.z + o.z) / 2 + cx * s - cz * c];
    const P = { at, home: [...at], yaw, clip, t: 0, till: 6 + R() * 9, men, own: this, on: 0 }; men.forEach((q, i) => { q.state = 'fight'; q.pair = P; A.play(q, `${clip}${'ab'[i]}`, 0); }); A.pairs.push(P); m.foe = o.foe = null;
  }
  /** Who of the two goes down. Asked by the Army when their time is up. */
  decide(P) {
    const { G } = this, A = G.army, m = P.men.find((o) => o.squad), o = P.men.find((q) => q !== m), wins = R() < odds(this.led ? this.order : 'follow', { level: this.level, near: far(m, G.eye.x, G.eye.z) < 9, fresh: this.fresh > 0 }); m.pair = o.pair = null;
    if (wins) { this.won(o); if (R() < 0.3) { A.flee(o); A.on('flee', o.x, o.z); } else A.fall(o); m.state = 'squad'; A.play(m, m.kit.idle, 0); m.gore = Math.min(0.6, (m.gore || 0) + (A.blood ? 0.12 : 0)); }
    else { this.lost++; A.fall(m); G.shouts.say('thin', this.near(m), { n: this.alive.length < this.size * 0.4 ? 0 : 1, wait: 0.5 }); const next = this.alive.find((q) => q.state === 'squad' && !q.foe && !q.bears && bout(kit(q), kit(o))); if (next && !A.out) { o.state = 'raid'; o.foe = next; next.foe = o; } else { o.state = 'flee'; A.flee(o, 0.5); } }
  }
  won() { this.kills++; if (this.kills % 2 === 0) this.G.battle.helped(); }
  /** You have taken an opponent off somebody's hands. */
  rescued(m) { this.saved++; this.G.shouts.say('thanks', m, { wait: 0.4, force: true }); if (m.squad) { m.state = 'squad'; m.foe = null; } }

  step(dt) {
    if (!this.on) return; const { G } = this, A = G.army, e = G.eye, over = !!G.over; this.t += dt; this.fresh = Math.max(0, this.fresh - dt); this.bows = Math.max(0, this.bows - dt); const men = this.alive, moving = G.roam.pace || 0;
    if (this.flight && (this.flight.t -= dt) < 0) { const [x, z] = this.flight.at, hit = A.men.filter((m) => m.side === 1 && !m.above && /stand|raid|come/.test(m.state) && m.state !== 'come' && far(m, x, z) < 6.5).sort((a, b) => far(a, x, z) - far(b, x, z)).slice(0, 5); for (const m of hit) { if (m.foe) { m.foe.foe = null; m.foe = null; } A.fall(m); this.host = Math.max(0, this.host - 1); this.won(); } for (const f of G.foes) if (!f.dead && f.gap > 4 && Math.hypot(f.at[0] - x, f.at[1] - z) < 5) { f.health -= 32; G.play('pain', f.head, { gain: 0.7 }); G.flesh(f.head); } G.play('stick', [x, 0.6, z], { gain: 0.8 }); if (hit.length) G.tell(`${hit.length} down`, 2, '#ffd98a'); this.flight = null; }
    // Where the formation is
    if (over || this.order === 'follow' || (this.order === 'charge' && this.led)) { if (over || this.led) { this.at = [e.x, e.z]; const off = turn(Math.atan2(G.look.x, G.look.z) - this.yaw); if (Math.abs(off) > (moving > 0.4 ? 0.35 : 1.0)) this.turning = true; if (this.turning) { this.yaw += clamp(off, -dt * 1.6, dt * 1.6); if (Math.abs(off) < 0.12) this.turning = false; } } }
    if (this.order === 'charge' && !over && this.t - this.sent > 5 && !men.some((m) => m.foe || m.pair)) { this.order = this.led ? 'follow' : 'hold'; this.goal = null; if (this.led) G.shouts.say('order', this.near(), { n: 4 }); }
    // Somebody comes for them, again and again
    if (!over && (this.wave -= dt) < 0) { this.wave = 11 + R() * 8 - this.level; const n = Math.max(1, Math.round((0.25 + 0.20 * R() + 0.05 * this.level) * men.length)); this.meet(n); if (!this.led && far({ x: e.x, z: e.z }, ...this.at) < 6) { this.banner++; if (this.banner === 1) G.tell('Good. Stay by the banner', 2.5, '#9fc4ff'); } }
    if (!over && this.spare > 0 && this.lost > 0 && men.length < this.size && (this.back -= dt) < 0) { this.back = 24; this.spare--; const used = new Set(men.map((m) => m.slot)); let i = 0; while (used.has(i)) i++; const p = A.spot(Math.PI + (R() - 0.5) * 0.5, 16); this.men = this.men.filter((m) => men.includes(m)); this.join(A.man(0, i % 5 === 3 || i % 5 === 4 ? 'pike' : 'board', p, this.yaw), i); }
    if (!this.led && !over) this.lead(dt);
    const S = slots(this.order === 'hold' ? 'hold' : 'follow', this.size), bearer = men.filter((m) => m.state === 'squad').sort((a, b) => b.slot - a.slot)[0]; for (const m of men) m.bears = false; if (bearer && men.length > 2) bearer.bears = true;
    for (const m of men) if (m.state === 'squad') this.go(m, S[m.slot] || [0, -4], dt, men);
    for (const o of A.men) if (o.state === 'raid') { const m = o.foe; if (!m || m.gone || m.foe !== o) { const n = men.find((q) => q.state === 'squad' && !q.foe && !q.bears && bout(kit(q), kit(o))); if (n) { o.foe = n; n.foe = o; } else A.flee(o); continue; } const d = far(o, m.x, m.z), you = far(o, e.x, e.z); if (d < 2.1) { this.lock(m, o); continue; } if (you < AWAY + 0.4 && d > 0.1) { o.yaw += clamp(turn(Math.atan2(m.x - o.x, m.z - o.z) - o.yaw), -dt * 4, dt * 4); if (o.clip !== o.kit.idle) A.play(o, o.kit.idle, R() * 3); o.rate = 1; if (you < AWAY) { o.x += (o.x - e.x) / you * dt * 1.6; o.z += (o.z - e.z) / you * dt * 1.6; } } else A.walk(o, m.x, m.z, dt, d > 6 ? 3.2 : 1.6); }
    this.show(dt, men);
  }
  /** One of them, who is not fighting just now. */
  go(m, slot, dt, men) {
    const { G } = this, A = G.army, e = G.eye; let [x, z] = this.place(slot), quick = 1.5; const o = m.foe; if (o) { x = o.x; z = o.z; quick = 3.1; const d = far(o, m.x, m.z); if (d > 9 && this.order !== 'charge') { [x, z] = this.place(slot); quick = 1.5; } } else if (this.order === 'charge' && this.goal && this.t - this.sent < 5) { const a = this.place([slot[0] * 0.8, 0], this.goal, this.yaw); [x, z] = a; quick = 3.2; }
    let vx = 0, vz = 0; for (const q of men) if (q !== m) { const dx = m.x - q.x, dz = m.z - q.z, d = Math.hypot(dx, dz) || 0.01; if (d < 0.8) { vx += dx / d * (0.8 - d); vz += dz / d * (0.8 - d); } } for (const P of A.pairs) if (P.men.indexOf(m) < 0) { const dx = m.x - P.at[0], dz = m.z - P.at[1], d = Math.hypot(dx, dz) || 0.01; if (d < 1.9) { vx += dx / d * (1.9 - d); vz += dz / d * (1.9 - d); } } for (const f of G.foes) if (!f.dead) { const dx = m.x - f.at[0], dz = m.z - f.at[1], d = Math.hypot(dx, dz) || 0.01; if (d < 1.7) { vx += dx / d * (1.7 - d); vz += dz / d * (1.7 - d); } }
    { const dx = m.x - e.x, dz = m.z - e.z, d = Math.hypot(dx, dz) || 0.01; if (d < 1.75) { vx += dx / d * (1.75 - d) * 2; vz += dz / d * (1.75 - d) * 2; } } // never in the way of your sword
    m.x += vx * Math.min(1, dt * 3); m.z += vz * Math.min(1, dt * 3); const d = far(m, x, z); m.goes = m.goes ? d > 0.12 : d > 0.45; if (m.goes) { A.walk(m, x, z, dt, o ? (d > 4 ? quick : 1.6) : d > 1.3 ? Math.max(quick, 2.7) : 1.4); return; }
    if (m.clip !== m.kit.idle) A.play(m, m.kit.idle, R() * 3); m.rate = 1; let want = this.yaw + slot[0] * (this.order === 'hold' ? 0.03 : 0.07), least = 8; for (const q of A.men) if (q.state === 'raid' || q.state === 'come') { const k = far(q, m.x, m.z); if (k < least) { least = k; want = Math.atan2(q.x - m.x, q.z - m.z); } } for (const f of G.foes) if (!f.dead) { const k = far(m, ...f.at); if (k < least) { least = k; want = Math.atan2(f.at[0] - m.x, f.at[1] - m.z); } } m.yaw += clamp(turn(want - m.yaw), -dt * 3, dt * 3);
  }
  /** As long as you are nobody, the sergeant decides. */
  lead(dt) {
    const { G } = this, A = G.army; if ((this.think -= dt) > 0) return; const s = this.near(); if (this.order === 'hold') { this.think = 15; this.order = 'charge'; this.sent = this.t; this.fresh = 9; this.goal = A.spot((R() - 0.5) * 0.7, 11); G.shouts.say('charge', s, { force: true }); this.meet(Math.ceil(this.alive.length / 2), this.goal); G.tell('The sergeant orders a charge', 2.5, '#9fc4ff'); }
    else { this.think = 24 + R() * 8; this.order = 'hold'; this.at = A.spot(R() * 6.28, 2.5); this.yaw = A.face + (R() - 0.5) * 0.4; G.shouts.say('recruit', s, { n: pick([0, 1, 2]), force: true }); }
  }
  show(dt, men) { const b = men.find((m) => m.bears) || men[0]; if (!this.flag) return; this.flag.visible = !!b; if (!b) return; const x = b.x + Math.cos(b.yaw) * 0.32, z = b.z - Math.sin(b.yaw) * 0.32, k = Math.min(1, dt * 8); this.flag.position.x += (x - this.flag.position.x) * k; this.flag.position.z += (z - this.flag.position.z) * k; this.flag.rotation.set(0.035 * Math.sin(this.t * 1.3), 0.5 + 0.16 * Math.sin(this.t * 0.9), 0.04 * Math.sin(this.t * 1.1 + 1)); }
  dispose() { this.end(); if (this.flag) { this.G.root.remove(this.flag); this.flag.traverse((o) => o.geometry?.dispose()); this.flag = null; } }
}
export { ORDERS };
