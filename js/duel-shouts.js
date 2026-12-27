// Everything that is shouted on the battlefield, by somebody who has a reason to and from the place where he stands.
// The recordings are made by tools/bake_shouts.py.
const rnd = (a, b) => a + Math.random() * (b - a), pick = (l) => l[Math.floor(Math.random() * l.length)];
/** Where a point lies from the way you look: 0 ahead, positive to the right, up to PI behind. */
export function bearing(look, dx, dz) { const f = look[0] * dx + look[1] * dz, r = -look[1] * dx + look[0] * dz; return Math.atan2(r, f); }
/** Which warning fits somebody who comes from there. Numbers of the recordings, or null when you can see him yourself. */
export function warning(a) { const d = Math.abs(a); return d > 2.2 ? pick([0, 1]) : d > 0.85 ? (a < 0 ? 2 : 3) : null; }
/** Seconds before the same kind of thing is shouted again. */
const REST = { order: 6, volley: 5, charge: 4, taunt: 4.5, help: 5, faint: 6, warn: 6, praise: 9, worry: 14, captain: 3, rout: 0.5, glory: 1.0, loss: 8, aye: 2, thanks: 3, recruit: 6, promote: 5, thin: 12 };

export class Shouts {
  /** G: the game. It has army, foes, eye, look and app.sound. */
  constructor(G) { this.G = G; this.clear(); }
  clear() { this.t = 0; this.last = {}; this.later = []; this.next = 1.5; this.busy = 0; this.foe = 4; }
  /** Somebody at [x, z] shouts. n: exactly this recording. wait: seconds from now. force: even when that kind has just been heard. Returns whether it is said. */
  say(kind, at, { n = null, gain = 1, y = 1.62, wait = 0, force = false } = {}) {
    if (!at || (!force && this.t < (this.last[kind] ?? -99) + REST[kind])) return false; this.last[kind] = this.t + wait; if (wait) { this.later.push({ t: this.t + wait, run: () => this.voice(kind, at, n, gain, y) }); return true; } this.voice(kind, at, n, gain, y); return true;
  }
  voice(kind, at, n, gain, y) {
    const { G } = this, S = G.app.sound, own = n === null ? null : S.takes?.all?.[kind]?.[n], p = Array.isArray(at) ? at : [at.x, at.z], d = Math.hypot(p[0] - G.eye.x, p[1] - G.eye.z); if (kind === 'faint' && d > 9) return;
    S.play(own || kind, G.ref([p[0], y, p[1]]), { d: Math.max(0.8, d * 0.42), gain: gain * 1.25, rate: rnd(0.93, 1.07), must: true }); this.busy = this.t + 0.9;
  }
  /** One of the army who can shout. side: 0 yours, 1 theirs. */
  man(side, ok = (m) => /fight|wait|join|stand|squad/.test(m.state), most = 16) { const l = this.G.army.men.filter((m) => m.side === side && m.d < most && ok(m)); return l.length ? pick(l) : null; }
  friend(most = 13) { return this.man(0, undefined, most); }

  // ---------- what happens ----------

  /** From the army: what, where. */
  army(what, x, z) {
    if (what === 'fall' && Math.random() < 0.4) this.say('loss', this.friend(), { wait: rnd(0.4, 0.9) });
    if (what === 'volley') { this.say('volley', [x, z], { n: 0, gain: 1.6 }); const f = this.friend(9); if (f) this.later.push({ t: this.t + 1.3, run: () => this.voice('volley', f, pick([1, 2]), 1, 1.62) }); }
    if (what === 'charge' && Math.random() < 0.6) this.say('charge', [x, z]);
  }
  /** One of them comes for you. */
  comes(f) { const G = this.G, dx = f.at[0] - G.eye.x, dz = f.at[1] - G.eye.z, n = warning(bearing([G.look.x, G.look.z], dx, dz)); if (n !== null) this.say('warn', this.friend(11), { n, gain: 1.15 }); else if (Math.random() < 0.7) this.say('taunt', f.at); else this.say('warn', this.friend(11), { n: 4 }); f.warned = this.t; }
  beaten() { if (Math.random() < 0.55) this.say('praise', this.friend(11), { wait: rnd(0.5, 1.1) }); }
  captain(f) { this.say('captain', this.man(1) || f.at, { n: 0, force: true, gain: 1.2 }); this.say('captain', this.friend(), { n: 1, wait: 2.6, force: true, gain: 1.2 }); }
  /** They run, and your side sees it. */
  won() { this.later = []; for (let i = 0; i < 7; i++) this.later.push({ t: this.t + 0.5 + i * rnd(0.75, 1.05), run: () => { const m = this.man(1, (o) => o.state === 'flee', 24); if (m) this.voice('rout', m, null, 1.15, 1.62); } }); [2, 1, 0, 3].forEach((n, i) => this.later.push({ t: this.t + 2.0 + i * 1.9, run: () => { const m = this.man(0, undefined, 18); if (m) this.voice('glory', m, n, 1.2, 1.62); } })); this.next = this.t + 11; }
  lost() { this.later = []; this.say('loss', this.friend(), { n: 1, wait: 0.7, force: true }); }

  step(dt, over) {
    const { G } = this; this.t += dt; if (this.later.length) { const due = this.later.filter((l) => l.t <= this.t); if (due.length) { this.later = this.later.filter((l) => l.t > this.t); for (const l of due) l.run(); } }
    if (!over) {
      const live = G.foes.filter((f) => !f.dead && f.gap < 5.5); if ((this.foe -= dt) < 0 && live.length) { this.foe = rnd(5, 9); if (this.t > this.busy) this.say('taunt', pick(live).at, { gain: 0.8 }); }
      // Somebody has got round behind you
      for (const f of live) if (f.gap < 3.6 && this.t - (f.warned ?? -9) > 7) { const n = warning(bearing([G.look.x, G.look.z], f.at[0] - G.eye.x, f.at[1] - G.eye.z)); if (n !== null && this.say('warn', this.friend(11), { n, gain: 1.2 })) f.warned = this.t; }
      if (G.hero.health < 38 && !G.hero.dead) this.say('worry', this.friend(10));
    }
    if (this.t < this.next || this.t < this.busy) return; this.next = this.t + rnd(1.6, 3.8); const hurt = G.army.men.filter((m) => m.state === 'hurt' && m.d < 17), r = Math.random();
    if (r < 0.40 && hurt.length) { const m = hurt.reduce((a, b) => (a.d + rnd(0, 6) < b.d + rnd(0, 6) ? a : b)); this.say(m.d < 7 && Math.random() < 0.5 ? 'faint' : 'help', m, { y: /hunch/.test(m.clip) ? 1.1 : 0.4 }); } else if (over) return; else if (r < 0.75) this.say('order', this.man(Math.random() < 0.6 ? 0 : 1, undefined, 19), { gain: 1.2 }); else if (r < 0.88) this.say('charge', this.man(Math.random() < 0.5 ? 0 : 1)); else this.say('loss', this.friend(), { n: 2 });
  }
}
