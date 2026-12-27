// What steel does to flesh: cuts that gape open, and a blade that goes in, stays in, and has to be pulled out again.
import * as THREE from 'three';
import { KIND, placeOf } from './duel-moves.js';

const V3 = THREE.Vector3, UP = new V3(0, 1, 0), clamp = (x, a, b) => Math.max(a, Math.min(b, x)), R = Math.random, Q = new THREE.Quaternion(), ZERO = new V3();

/** Wounds do not appear finished: the skin parts first, then the edges draw back. */
export class Wounds {
  constructor() { this.list = []; }
  clear() { this.list.length = 0; }
  /** Opens a wound in somebody. long, gap: half its length and half its width, wall: its depth, in metres. */
  open(body, rest, along, into, long, gap, quick = 9, wall = 0.034, bone = -1) { const w = body.pierce(rest, along, into, long * 0.7, 0.0008, wall * 0.5, bone), o = { body, w, long, gap, wall, quick }; w.o = o; this.list.push(o); return o; }
  /** A cut into the same place goes deeper into the wound that is there. Returns how deep it is now, against the thickness of the limb (0 when it is not a limb). */
  hack(body, bone, rest, along, into, long, gap, wall) {
    const limb = body.limb(bone, rest), most = limb ? limb.r * 1.7 : 0.05, old = limb && body.holes.filter((w) => w && w.bone === bone && w.o && !w.o.held && w.into.dot(into) > 0.1 && Math.abs(w.rest.clone().sub(rest).dot(limb.n)) < 0.075).sort((a, b) => b.o.wall - a.o.wall)[0]; let o;
    if (old) { o = old.o; const shift = rest.clone().sub(old.rest); shift.addScaledVector(old.into, -shift.dot(old.into)); old.rest.addScaledVector(shift, 0.25); o.wall = Math.min(most, o.wall + wall * 0.8); o.gap = Math.min(0.034, o.gap + gap * 0.6); o.long = Math.max(o.long, long, Math.min(0.13, o.wall * 1.5)); o.quick = 16; if (!this.list.includes(o)) this.list.push(o); } else o = this.open(body, rest, along, into, limb ? Math.max(long, limb.r * 0.95, Math.min(0.13, wall * 1.6)) : long, gap, 16, Math.min(most, wall), bone);
    this.last = o; return limb ? o.wall / limb.r : 0;
  }
  step(dt) { for (let i = this.list.length - 1; i >= 0; i--) { const o = this.list[i], k = 1 - Math.exp(-dt * o.quick); o.w.long += (o.long - o.w.long) * k; o.w.gap += (o.gap - o.w.gap) * k; o.w.wall += (o.wall - o.w.wall) * k; o.body.cutOpen(o.w); if (!o.held && Math.abs(o.gap - o.w.gap) < 5e-5 && Math.abs(o.long - o.w.long) < 2e-4 && Math.abs(o.wall - o.w.wall) < 2e-4) this.list.splice(i, 1); } }
}

const VITAL = [[/head/, 0.075], [/neck/, 0.05]]; // everywhere else it depends on what lies behind the skin (see duel-anatomy)

/** My blade is inside somebody. It can only slide along itself, through the hole it made: in, or out again. */
export class Stab {
  /** h: where the point went in (see Fighter.trace). */
  constructor(game, f, h) {
    const H = game.hero, b = f.body, into = b.dirRest(h.bone, H.dir), big = game.shard; this.game = game; this.f = f; this.bone = h.bone; this.name = h.name; this.rest = h.rest.clone(); this.normal = h.normal.clone(); this.into = into.clone(); this.depth = this.deepest = 0; this.t = 0; this.at = new V3(); this.n = new V3(); this.strain = 0; this.worth = placeOf(h.name).worth; this.live = true;
    if (into.dot(h.normal) > -0.25) into.addScaledVector(h.normal, -0.6).normalize(); this.along = b.dirRest(h.bone, H.edge); this.long = big ? 0.034 : 0.024; this.hole = game.wounds.open(b, h.rest, this.along, into, this.long, big ? 0.0058 : 0.0046, 22); this.hole.held = true; f.pinned = this; H.stab = this; H.touch.clear();
    // Where it would come out again on the other side, and whether there is steel in the way
    const E = b.toWorld(h.bone, h.rest), back = b.trace(E.clone().addScaledVector(H.dir, 0.62), E.clone().addScaledVector(H.dir, 0.03)); this.exit = back ? { ...back, d: b.toWorld(back.bone, back.rest).distanceTo(E) } : null; this.most = this.exit && back.kind === KIND.PLATE ? this.exit.d - 0.015 : 9;
    // And the cape that hangs behind him
    if (this.exit && b.hangs) { const c = b.sheet(E.clone().addScaledVector(H.dir, this.exit.d), E.clone().addScaledVector(H.dir, this.exit.d + 0.3)); if (c) this.veil = { ...c, d: this.exit.d + c.t * 0.3 }; }
  }
  /** Keeps the blade in its hole. Called by the Hero once his hand has moved. */
  hold(H, dt) {
    const E = this.f.body.toWorld(this.bone, this.rest, this.at), to = E.clone().sub(H.main.p), L = to.length(), dir = new V3(0, 1, 0).applyQuaternion(H.swing.q); if (L < 0.05) return; to.divideScalar(L); this.bent = Math.acos(clamp(H.aimed.dot(to), -1, 1));
    if (dir.dot(to) > -0.2) { H.swing.q.premultiply(Q.setFromUnitVectors(dir, to)).normalize(); H.swing.w.multiplyScalar(0.3); }
    this.speed = (H.W.length - L + H.slip - this.depth) / Math.max(dt, 0.004); this.depth = H.W.length - L + H.slip;
  }
  step(dt) {
    const { game: G, f } = this, H = G.hero, body = f.body, gore = G.gore; this.t += dt; if (f.gone || !H.W || body.isOff(this.bone, this.rest)) return this.leave(false);
    if (!f.dead) { f.brain.state = 'stunned'; f.brain.t = 0; f.brain.stun = Math.max(f.brain.stun || 0, 0.7); f.ache = 1; }
    const most = Math.min(this.most, H.W.length - 0.16), over = this.depth - most; if (over > 0) { f.at[0] += H.dir.x * over * 0.6; f.at[1] += H.dir.z * over * 0.6; } // up to the hilt, or against his backplate: from here on you push the whole man
    const more = Math.min(this.depth, most) - this.deepest; if (more > 0) {
      const was = this.deepest; this.deepest += more; if (!f.dead) { const n = Math.min(more * 230 * Math.min(1.6, this.worth), Math.max(0, f.L.most * 1.4 - (this.took || 0))); this.took = (this.took || 0) + n; f.health -= n; } if (this.exit && was < this.exit.d + 0.012 && this.deepest >= this.exit.d + 0.012 && this.most > 1) this.through();
      if (this.veil && this.most > 1) { const x = this.deepest - this.veil.d; if (x > 0.05) { const r = body.rip(this.veil.rest, this.along, this.veil.into, 0.024, 0.005); r.wide = r.gap; G.play('rip', this.veil.at, { gain: 0.5 }); this.veil = null; body.poke(ZERO, UP, 0); } else if (x > 0) body.poke(body.in(this.veil.at.clone()), body.in(this.veil.at.clone().add(H.dir)).sub(body.in(this.veil.at.clone())).normalize(), x); }
      const vital = VITAL.find(([r]) => r.test(this.name)); if (vital && this.deepest > vital[1] && G.save.rules === 'real' && f.may(this.name)) f.health = Math.min(f.health, 0); if (!f.dead && this.deepest > (this.probed || 0.025) + 0.012) { this.probed = this.deepest; if (G.opens(f, { name: this.name, bone: this.bone, normal: this.normal }, { rest: this.rest, along: this.along, into: this.into, long: this.long, wall: this.deepest }, this.found ||= new Set()) && G.save.rules === 'real') f.health = Math.min(f.health, 0); }
    }
    const v = Math.abs(this.speed); if (v > 0.12 && G.t > (this.wetAt || 0)) { this.wetAt = G.t + 0.22; G.flesh(this.at, { gain: clamp(0.18 + v * 0.25, 0.2, 0.7), rate: 0.8 + 0.2 * R() }); } if (v > 0.05 && G.t > (this.feltAt || 0)) { this.feltAt = G.t + 0.03; G.buzz(clamp(0.12 + v * 0.35, 0, 0.8), 28); }
    G.wet(H.weapon, 1, H.W.length - this.deepest);
    // Blood wells up around the blade, and runs down
    body.dirWorld(this.bone, this.normal, this.n); if (gore.blood && R() < dt * (14 + 60 * Math.min(1, v))) gore.drop(this.at, this.n.clone().multiplyScalar(0.25 + 0.6 * R()).add(new V3((R() - 0.5) * 0.3, 0.1, (R() - 0.5) * 0.3)), 0.003 + 0.005 * R() ** 2);
    if (gore.blood && this.t > (this.runAt ?? 0.12) && (this.runs = this.runs || 0) < 4) { this.runAt = this.t + 0.4; this.runs++; const d = body.dirRest(this.bone, new V3(0, -1, 0)); body.paint(2, this.rest, d, this.normal.clone().negate(), d, [0.03], 0.05 + 0.07 * this.runs, 3 + this.runs); }
    // Wrenched to the side: it tears him open
    const pull = clamp((this.bent - 0.35) / 0.5, 0, 1); this.strain = pull > 0 ? this.strain + dt * pull : Math.max(0, this.strain - dt); this.hole.long = Math.max(this.hole.long, this.long + 0.03 * pull); this.hole.gap = Math.max(this.hole.gap, 0.005 + 0.006 * pull); if (pull > 0.2) G.buzz(0.2 + 0.5 * pull, 30); if (this.strain > 0.3 && this.deepest > 0.03) return this.rip();
    if (this.depth <= 0.002 || H.dir.dot(this.n) > 0.2) return this.leave(true);
    if (!f.dead && f.health <= 0) { if (!this.fatal) { this.fatal = this.t; f.doomed = true; G.play(/head|neck/.test(this.name) ? 'pain' : 'death', f.head, { gain: 0.8, rate: 0.85 }); G.crowd(1.6); } f.kick.buckle[0] = Math.min(0.8, f.kick.buckle[0] + dt * 1.4); if (this.t - this.fatal > 1.7) return this.leave(false); } // he hangs on the blade until you pull it out, or until his legs give way
  }
  /** The point comes out of his back. */
  through() { const G = this.game, { body } = this.f, x = this.exit, n = body.dirWorld(x.bone, x.normal), at = body.toWorld(x.bone, x.rest); G.wounds.open(body, x.rest, this.along, x.normal.clone().negate(), this.long * 0.9, 0.005, 25); body.paint(3, x.rest, this.along, x.normal.clone().negate(), body.dirRest(x.bone, new V3(0, -1, 0)), [0.10], 0, R() * 90); G.gore.spray(at, n, 40, 2.6, 0.35); G.gore.wound(body, x.bone, x.rest, x.normal, 0.7); if (!G.gore.blood) G.gore.crumble(at, n, 14, 1.8); G.flesh(at, { gain: 0.9, rate: 0.9 }); G.buzz(0.8, 90, true); }
  rip() {
    const G = this.game, H = G.hero, { f } = this, side = H.aimed.clone().sub(H.dir); side.addScaledVector(this.n, -side.dot(this.n)); if (side.lengthSq() > 1e-4) side.normalize(); else side.copy(H.edge); const al = f.body.dirRest(this.bone, side); this.hole.w.along.copy(al).addScaledVector(this.hole.w.into, -al.dot(this.hole.w.into)).normalize(); this.hole.long = this.long + 0.05; this.hole.gap = 0.013; f.lose(24 * Math.min(1.6, this.worth)); G.gore.spray(this.at, side.addScaledVector(this.n, 0.6).normalize(), 60, 2.8, 0.4); this.leave(true);
  }
  /** out: the player has pulled it free; otherwise he slides off it. */
  leave(out) {
    if (!this.live) return; this.live = false; const G = this.game, H = G.hero, { f } = this, { body } = f, k = clamp(this.deepest / 0.16, 0.25, 1); if (H.stab === this) H.stab = null; f.pinned = null; G.stab = null; this.hole.held = false; H.touch.clear(); G.cool = 0.28; G.slicing = 0.4; if (f.gone || !H.W) return;
    if (!body.isOff(this.bone, this.rest)) {
      const n = body.dirWorld(this.bone, this.normal), at = body.toWorld(this.bone, this.rest), down = body.dirRest(this.bone, new V3(0, -1, 0)), into = this.normal.clone().negate(), throat = /head|neck/.test(this.name) ? 1 : 0; this.hole.gap = Math.max(this.hole.gap, 0.0065 + 0.0035 * k); this.hole.quick = 6;
      G.gore.spray(at, n.clone().addScaledVector(UP, 0.25), Math.round(34 + 70 * k), 1.8 + 1.6 * k, 0.32); G.gore.wound(body, this.bone, this.rest, this.normal, 0.7 + 1.0 * k, 0.3 + 0.5 * throat); body.paint(3, this.rest, this.along, into, down, [0.07 + 0.06 * k], 0, R() * 90); if (!G.gore.blood) G.gore.crumble(at, n, 18, 2); G.flesh(at, { gain: 1, rate: 1.05 }); if (out) { G.gore.fling(H.b.clone().addScaledVector(H.dir, -this.deepest), H.b, H.tipV.clone().multiplyScalar(0.7).addScaledVector(n, 1.2), Math.round(10 + 26 * k)); G.buzz(0.7, 90, true); }
    }
    if (f.dead) { if (G.after && G.over) G.after.t = Math.max(G.after.t, 6); return; } const dir = H.dir.clone(); if (f.health <= 0 || f.doomed) { f.doomed = false; G.slay(f, dir, f.bled ? 'bleed' : 'fall'); return; } f.bleed = Math.min(6, f.bleed + (1.2 + 2 * k) * Math.min(1, f.L.most / 50)); G.rises(f); f.flinch(dir.negate(), 0.35, this.name); f.brain.state = 'stunned'; f.brain.t = 0; f.brain.stun = 0.9; G.play('pain', f.head, { gain: 0.9, rate: 0.84 });
  }
}
