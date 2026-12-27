// What every single soldier does who is not in your squad: he looks for somebody to fight, runs at him, slows down before he gets there,
// and goes back to his friends when nobody is left. Those who are after you spread out around you and wait for an opening.
import { rootOf, rowsAt } from './duel-army.js';
import { odds } from './duel-ranks.js';

const R = Math.random, turn = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (x, a, b) => Math.max(a, Math.min(b, x)), far = (m, x, z) => Math.hypot(m.x - x, m.z - z);
/** Who can fight whom: there is a recording for these. */
const MATCH = { 'board board': 'board', 'pike board': 'pike', 'long long': 'long', 'axe long': 'axe' };
export const kit = (m) => ['board', 'long', 'pike', 'axe'][m.kit.n];
export const bout = (a, b) => (MATCH[`${a} ${b}`] ? [MATCH[`${a} ${b}`], false] : MATCH[`${b} ${a}`] ? [MATCH[`${b} ${a}`], true] : null);
/** Can he be fought right now? */
export const fit = (m) => !m.gone && !m.pair && !m.above && !m.bears && !m.chief && (m.state === 'free' || m.state === 'squad');
/** Seen from the player: how close those come who have not been let in yet, and how many are after him at once. */
export const REACH = 4.4, MOST = 6;

export class Troops {
  constructor(G) { this.G = G; }
  begin() { this.t = 0; this.prey = []; this.you = null; this.youT = 0; this.anchor = null; this.tier = 0; this.fell = [0, 0]; }
  /** One more. post: where he stands, near the banner at base; home: the flow that leads there. hot: he comes for you from wherever he is. */
  add(side, k, p, { post = null, base = null, home = null, hot = false, wear = null, yaw = 0 } = {}) { const m = this.G.army.man(side, k, p, yaw, wear); m.state = 'free'; m.post = post; m.base = base; m.home = home; m.hot = hot; m.think = R() * 0.6; m.off = [(R() < 0.5 ? -1 : 1) * (2.6 + 10 * R()), -4 + 7.5 * R()]; m.near = REACH + 1.5 * R(); m.idle = 2 + 6 * R(); return m; }

  step(dt) {
    const { G } = this, A = G.army, e = G.eye; this.t += dt; if (A.out) { for (const m of A.men) if (m.state === 'free' && !m.above) A.move(m, 0, 0, dt); return; } const men = A.men.filter((m) => m.state === 'free'); for (const m of A.men) m.marks = 0; for (const m of A.men) if (m.foe) m.foe.marks++; this.prey = men.filter((m) => m.prey);
    if ((this.youT -= dt) < 0) { this.youT = 0.5; this.you = A.ground.flow('you', e.x, e.z, 48); } const lead = [e.x, e.z], w = this.anchor ||= [...lead], k = 1 - Math.exp(-dt * 0.9); for (const i of [0, 1]) w[i] += (lead[i] - w[i]) * k; // they follow you, but not on your heels
    for (const m of men) { if ((m.think -= dt) < 0) { m.think = 0.35 + R() * 0.5; this.choose(m); } if (m.foe) this.meet(m, dt); else if (m.prey) this.stalk(m, dt); else this.stand(m, dt); }
  }

  /** Who is worth running at. Everybody would rather have somebody nobody else is fighting yet. */
  choose(m) {
    const { G } = this, A = G.army, e = G.eye, hunt = m.hot ? 60 : m.side ? 13 : 12; let best = null, least = 1e9; if (m.foe && !fit(m.foe)) m.foe = null; for (const o of A.men) { if (o.side === m.side || !fit(o) || !bout(kit(m), kit(o))) continue; const d = far(m, o.x, o.z); if (d > hunt || (o.squad && d > 9)) continue; const own = m.foe === o, c = d + 2.8 * (o.marks - (own ? 1 : 0)) - (own ? 2 : 0); if (c < least) { least = c; best = o; } }
    if (best && best !== m.foe && !A.ground.sees(m.x, m.z, best.x, best.z)) best = null; let you = false; if (m.side && !G.over && !G.hero.dead) { const d = far(m, e.x, e.z), after = this.prey.length - (m.prey ? 1 : 0), all = m.hot ? 60 : 18; if ((after < MOST || m.chief) && d < all && d * 0.85 + after * 0.9 - (m.prey ? 2.5 : 0) - (m.chief ? 99 : 0) < (best ? least : 1e9) && (m.prey || m.hot || d < 7 || A.ground.sees(m.x, m.z, e.x, e.z))) you = true; }
    if (you && !m.prey) { m.a = Math.atan2(m.x - e.x, m.z - e.z); m.side1 = R() < 0.5 ? -1 : 1; m.brake = 0; m.feint = 2 + R() * 5; if (far(m, e.x, e.z) > 7 && R() < 0.6) G.shouts.cry(m); this.prey.push(m); } m.prey = you; m.foe = you ? null : best; if (best && !you && best.state === 'free' && !best.foe && !best.prey) best.foe = m;
  }
  /** Runs at somebody of the other side. */
  meet(m, dt) {
    const A = this.G.army, o = m.foe; if (!fit(o)) { m.foe = null; m.think = 0.1; A.move(m, 0, 0, dt); return; } const d = far(m, o.x, o.z); if (d < 2.15) { this.lock(m, o); return; } if (d > 5 && !m.cried) { m.cried = true; if (R() < 0.3) this.G.shouts.cry(m); } const v = d > 4.2 ? 3.1 : 1.7; A.walk(m, o.x, o.z, dt, v, { face: d < 4.2 ? Math.atan2(o.x - m.x, o.z - m.z) : null });
  }
  /** Nobody near: guards his banner, or keeps up with you. */
  stand(m, dt) {
    const { G } = this, A = G.army; let p = m.post, flow = m.home || null, out = 1.3; if (!m.side) { const c = Math.cos(A.face), s = Math.sin(A.face), g = A.ground, [x, z] = this.anchor; for (const k of [1, 0.6, 0.3, 0.12]) { p = [x + (m.off[0] * c + m.off[1] * s) * k, z + (-m.off[0] * s + m.off[1] * c) * k]; if (g.room(...p) > 0.6) break; } flow = this.you; } if (!p) { A.move(m, 0, 0, dt); return; }
    const d = far(m, ...p); out = m.off2 ? 0.5 : 1.3; m.off2 = d > out; if (m.off2) { const far1 = d > 6; A.walk(m, ...p, dt, far1 ? 2.9 : d > 2.6 ? 1.7 : 1.15, { flow: far1 ? flow : null }); return; }
    if ((m.idle -= dt) < 0) { m.idle = 3 + 8 * R(); if (m.side && m.base) { const a = R() * 6.28, r = 1.6 + 4.6 * R(), q = [m.base[0] + Math.sin(a) * r, m.base[1] + Math.cos(a) * r]; if (R() < 0.35 && A.ground.room(...q) > 0.6) m.post = q; } else m.off = [m.off[0] + (R() - 0.5) * 2, clamp(m.off[1] + (R() - 0.5) * 2, -4.5, 4)]; m.gaze = (R() - 0.5) * 1.3; } const e = G.eye, look = m.side ? Math.atan2(e.x - m.x, e.z - m.z) : A.face; A.move(m, 0, 0, dt, look + (m.gaze || 0));
  }
  /** He wants you. He runs, slows down just out of reach, and then he and the others work their way round you until one of them is let in (see Battle.call). */
  stalk(m, dt) {
    const { G } = this, A = G.army, e = G.eye, dx = e.x - m.x, dz = e.z - m.z, d = Math.hypot(dx, dz) || 1e-3, face = Math.atan2(dx, dz); if (d > m.near + 3.4) { m.brake = 0; A.walk(m, e.x, e.z, dt, d > 8 ? 3.15 : 2.7, { flow: this.you }); m.a = Math.atan2(-dx, -dz); return; }
    if (!m.brake) { m.brake = 0.4 + R() * 1.1; if (R() < 0.35) G.shouts.say('taunt', m); } m.brake = Math.max(0.01, m.brake - dt); // now he sees who that is
    const own = Math.atan2(-dx, -dz); let push = 0; for (const o of this.prey) if (o !== m && o.a !== undefined && far(o, e.x, e.z) < 9) { const q = turn(own - Math.atan2(o.x - e.x, o.z - e.z)); if (Math.abs(q) < 0.75) push += Math.sign(q || m.side1) * (0.75 - Math.abs(q)) * 1.8; } for (const f of G.foes) if (!f.dead) { const q = turn(own - Math.atan2(f.at[0] - e.x, f.at[1] - e.z)); if (Math.abs(q) < 0.6) push += Math.sign(q || m.side1) * (0.6 - Math.abs(q)) * 1.6; }
    // The bold ones try to get round behind you, the others stay where you can see them
    const ahead = turn(own - Math.atan2(G.look.x, G.look.z)), goal = m.wild > 0.72 ? m.side1 * 2.3 : m.side1 * 0.55, drift = clamp(goal - ahead, -1, 1) * 0.30, go = Math.sin(this.t * (0.55 + 0.5 * m.wild) + m.wild * 50) > -0.35 ? 1 : 0; let r = m.near + 0.25 * Math.sin(this.t * 0.8 + m.wild * 30); m.feint -= dt; if (m.feint < 0) { r -= 1.0; if (m.feint < -0.8) { m.feint = 3.5 + R() * 6; if (R() < 0.5) G.shouts.say('taunt', m, { gain: 0.8 }); } }
    const u = [dx / d, dz / d], along = clamp((push + drift * go) * 1.1, -1.25, 1.25) * (m.brake > 0.02 ? 0.3 : 1), err = d - r, on = clamp(err * 1.5, -1.7, m.brake > 0.02 ? 0.5 : 1.35) * (Math.abs(err) < 0.22 ? 0 : 1); A.move(m, u[0] * on - u[1] * along, u[1] * on + u[0] * along, dt, face, 6);
  }

  // ---------- man against man ----------

  /** Two who have found each other. */
  lock(m, o) {
    const A = this.G.army, B = bout(kit(m), kit(o)); if (!B) { m.foe = null; return; } const [clip, swap] = B, men = swap ? [o, m] : [m, o], [a, b] = men.map((_, i) => rootOf(A.A, ...rowsAt(A.A, `${clip}${'ab'[i]}`, 0))), yaw = turn(Math.atan2(men[0].x - men[1].x, men[0].z - men[1].z) - Math.atan2(a[0] - b[0], a[1] - b[1])), c = Math.cos(yaw), s = Math.sin(yaw), cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2, mid = A.ground.push([(m.x + o.x) / 2, (m.z + o.z) / 2], 1.0), at = [mid[0] - cx * c - cz * s, mid[1] + cx * s - cz * c];
    const P = { at, yaw, clip, t: 0, till: 5 + R() * 11, men, own: this, on: 0 }; men.forEach((q, i) => { q.state = 'fight'; q.pair = P; q.foe = null; q.prey = false; q.v = [0, 0]; q.cried = false; A.play(q, `${clip}${'ab'[i]}`, 0); }); A.pairs.push(P); return P;
  }
  /** Who of the two goes down. Your men do better near you, and the side that is short of men holds out longer: the front stands until you move it. */
  decide(P) {
    const { G } = this, A = G.army, Q = G.squad, m = P.men.find((o) => !o.side), o = P.men.find((q) => q.side), near = m.d < 9, p = m.squad ? odds(Q.led ? Q.order : 'follow', { level: this.tier, near, fresh: Q.fresh > 0 }) : clamp(0.52 - 0.02 * this.tier + (near ? 0.10 : 0) + (this.lean || 0), 0.25, 0.8), wins = R() < p, won = wins ? m : o, lost = wins ? o : m; this.part(P); this.fell[lost.side]++;
    if (R() < 0.2 && !lost.squad) { A.flee(lost, 0, G.battle.home(lost.side)); A.on('flee', lost.x, lost.z); } else A.fall(lost); won.gore = Math.min(0.6, (won.gore || 0) + (A.blood ? 0.12 : 0)); if (m.squad) Q.result(m, wins); if (wins && near && R() < 0.4) G.shouts.say('praise', m, { wait: 0.3 });
  }
  /** They let go of each other. */
  part(P) { const A = this.G.army; P.over = true; for (const m of P.men) { m.pair = m.foe = null; m.state = m.squad ? 'squad' : 'free'; m.think = 0.4 + R() * 0.7; m.v = [0, 0]; A.play(m, m.kit.idle, R() * 3); } }
}
