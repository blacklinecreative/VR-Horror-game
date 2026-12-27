// The battle: two armies around you, and out of the enemy's one after another comes for you. Only the few who are close enough to
// be hit are whole opponents (see duel-foe.js); everybody else belongs to the Army. Their bodies are made before it begins and used
// again, because making one takes longer than a frame.
import { Fighter, WEAR } from './duel-body.js';
import { armed, LEVELS, TITANS } from './duel-moves.js';

const RED = [0.27, 0.020, 0.022], ROOM = 170000; // so many triangles of whole opponents at most
/** men: how many come for you. up: how many at the same time. twice: how often two of them strike at once. heal: what each one you beat gives you back. grunt, elite, chief: how good they are, from a plain man-at-arms (0) to the full opponent of that kind (1). share: how many are elite. */
export const BATTLES = [
  { name: 'The raiding party', land: 'field', men: 10, up: 2, twice: 0.35, heal: 12, grunt: [1, 0], elite: [1, 0.14], share: 0.2, chief: [1, 0.45], line: 'They come one after another, sometimes two at once. Their captain comes last.' },
  { name: 'The red company', land: 'pass', men: 13, up: 2, twice: 0.7, heal: 9, grunt: [1, 0.18], elite: [1, 0.44], share: 0.3, chief: [1, 0.95], line: 'Trained men, and sergeants among them. Watch both sides.' },
  { name: 'The iron host', land: 'village', men: 16, up: 3, twice: 0.85, heal: 7, grunt: [1, 0.30], elite: [1, 0.64], share: 0.4, chief: [2, 0.9], line: 'Three at a time, and a knight leads them.' },
  { name: 'The black legion', land: 'siege', men: 20, up: 3, twice: 1, heal: 5, grunt: [1, 0.46], elite: [1, 0.80], share: 0.45, chief: [3, 0.92], line: 'Nobody has walked away from this one. The Black Champion waits behind them.' },
];
/** Somebody between a plain man-at-arms and opponent k. */
export function blend(k, t) { const a = LEVELS[0], b = LEVELS[k], o = { ...b }; for (const n in b) { if (typeof b[n] === 'number') o[n] = (a[n] ?? (n === 'clot' ? 1 : 0)) + (b[n] - (a[n] ?? (n === 'clot' ? 1 : 0))) * t; else if (Array.isArray(b[n]) && typeof b[n][0] === 'number') o[n] = b[n].map((x, i) => a[n][i] + (x - a[n][i]) * t); } o.limb = Math.round(o.limb); o.chain = Math.max(1, Math.round(o.chain)); o.warn = t < 0.2 ? 1 : 0; return o; }
/** Everybody who is going to come, in order; the captain last. */
export function muster(n, random = Math.random) {
  const B = BATTLES[n], list = []; for (let i = 0; i < B.men - 1; i++) { const best = i > 1 && random() < B.share, [k, t] = best ? B.elite : B.grunt, L = blend(k, t), wear = best && t > 0.3 ? 'sergeant' : 'soldier'; list.push({ L: { ...L, id: 'soldier', name: wear === 'sergeant' ? 'Sergeant' : 'Man-at-arms', wear, health: L.health * (best ? 0.62 : 0.70), second: false, steel: wear === 'sergeant' ? L.steel * 0.7 : 0, look: { ...LEVELS[k].look, cloth: RED, steel: LEVELS[wear === 'sergeant' ? 1 : 0].look.steel } }, elite: best }); }
  const [k, t] = B.chief; list.push({ L: { ...blend(k, t), id: LEVELS[k].id, second: k > 1, look: { ...LEVELS[k].look, cloth: k === 3 ? LEVELS[3].look.cloth : RED } }, chief: true }); return list;
}
/** Which of the light soldiers looks like him until he is close. */
export const kitOf = (id) => ({ sword: 'board', mace: 'board', axe: 'axe', spear: 'pike', halberd: 'pike' }[id] || 'long');

export class Battle {
  constructor(G) { this.G = G; this.pool = []; this.on = false; }
  get plan() { return BATTLES[this.G.save.level]; }
  /** Is anybody still going to come? */
  get more() { return this.on && (this.making.length > 0 || this.orders.length > 0 || this.coming > 0); }
  get down() { return this.fallen; }

  /** Everything begins while the picture is still white. */
  begin() {
    const G = this.G; this.on = true; this.orders = muster(G.save.level); this.total = this.orders.length; this.coming = 0; this.fallen = 0; this.started = false; this.wait = 0; this.sinking = null; this.pairT = 0; this.side = 0; this.free(); this.G.shouts.clear(); const chief = this.orders[this.total - 1], need = [...Array(3).fill('soldier'), ...(this.orders.some((o) => o.L.wear === 'sergeant' && !o.chief) ? ['sergeant', 'sergeant'] : ['soldier']), G.shard ? 'shards' : chief.L.wear === 'sergeant' ? 'sergeant' : chief.L.wear];
    this.making = []; const have = this.pool.map((b) => b.wearing); for (const w of need) { const i = have.indexOf(w); if (i >= 0) have.splice(i, 1); else this.making.push(w); } for (const w of have) { const i = this.pool.findIndex((b) => b.wearing === w); this.pool[i].dispose(); this.pool.splice(i, 1); } G.army.gather(G.marker.p, G.face, [0, -0.8, 0.8], true, G.place.set.wall); this.mine = this.theirs = this.shared = 0; G.army.meet = (P) => this.meet(P); G.squad.begin();
  }
  make(wear) { const C = this.G.C, b = new Fighter(C.renderer, C.data, C.shared, { wear: WEAR[wear] }); b.clean(); b.wearing = wear; b.busy = false; this.pool.push(b); }
  /** A body for him, as good as new, or null when all of that kind are still in use. */
  body(wear) { const b = this.pool.find((o) => !o.busy && o.wearing === wear); if (b) b.busy = true; return b || null; }
  free() { for (const b of this.pool) b.busy = false; }

  step(dt, live) {
    if (!this.on) return; const G = this.G; if (this.making.length) { this.make(this.making.shift()); return; }
    if (!this.started) { this.started = true; G.vision.fadeTo = 0; for (let i = 0; i < Math.min(2, this.plan.up); i++) this.next(i ? 9.5 : 7.4); this.wait = 5; return; }
    this.away(dt); if (G.over) return; this.wait -= dt; const up = this.plan.up - (this.fallen < 3 ? 1 : 0) - (G.squad.walled ? 1 : 0), here = live.length + this.coming; if (this.orders.length && this.wait <= 0 && here < Math.max(1, up)) { if (!this.orders[0].chief || !here) { if (this.next()) this.wait = 1.6 + Math.random() * 2.2; } }
    // Now and then a second one does not wait for his turn
    if ((this.pairT -= dt) < 0) { this.pairT = 2 + Math.random() * 2; const other = live.filter((f) => f !== G.turnOf && !f.entering && f.gap < 3.8); G.turn2 = other.length && Math.random() < this.plan.twice ? other[Math.floor(Math.random() * other.length)] : null; }
    const lead = G.turnOf, two = G.turn2; if (!lead?.strike) this.led = false; else if (!this.led && two && two !== lead && !two.dead && lead.strike.phase === 0) { this.led = true; const B = two.brain; if (B.state === 'guard' && B.shock <= 0) { B.wait = 0.1 + Math.random() * 0.3; B.near = 1.4; B.calm = Math.max(B.calm || 0, 0.4); B.held = 2; } }
  }
  /** The next one leaves the ranks. */
  next(r = 16) {
    const G = this.G, o = this.orders[0], shard = o.chief && G.shard ? TITANS[G.save.level] : null, wear = shard ? 'shards' : o.L.wear, body = this.body(wear); if (!body) { this.make1room(wear); return false; } this.orders.shift(); const lanes = G.army.lanes, lane = o.chief ? lanes[0] : lanes[this.side++ % lanes.length], id = o.chief ? G.arm(0, true) : armed(false, G.foes.filter((f) => !f.dead).map((f) => f.id)); this.coming++;
    G.army.send(lane, kitOf(id), /shards|knight|champion|sergeant/.test(wear) ? 'knight' : 'soldier', (m) => { this.coming--; if (!this.on || G.phase !== 'fight') return true; const f = G.enlist(this.total - this.orders.length, o.L, id, [m.x, m.z], m.yaw, shard && { ...shard }, body); f.entering = G.hero.W?.bow ? 3.6 : 2.7 + Math.random() * 0.5; f.greets = !!o.chief; f.chief = !!o.chief; if (o.chief) G.shouts.captain(f); else G.shouts.comes(f); if (o.chief) { G.play('horn', null, { gain: 0.8, rate: 0.85, must: true }); G.tell(`Their captain: ${shard ? shard.name : o.L.name}`, 4, '#ffb08a'); } return true; }, r); return true;
  }
  /** Your men have beaten somebody who would have come for you. Not all of them: most are still yours. */
  helped() { if (!this.on || this.orders.length < 2 || this.shared >= this.total * 0.35) return; const i = this.orders.findIndex((o) => !o.chief); if (i < 0) return; this.orders.splice(i, 1); this.shared++; this.fallen++; this.G.tell(`Your men took one. ${this.total - this.fallen} left`, 2, '#9fc4ff'); }
  /** You walk up to two who are fighting, and take the enemy on yourself. Returns whether there is one more who can. */
  meet(P) {
    const G = this.G, live = G.foes.filter((f) => !f.dead).length; if (!this.on || G.over || G.hero.dead || live + this.coming > this.plan.up || !this.orders.length || this.orders[0].chief) return false; const o = this.orders[0], body = this.body(o.L.wear); if (!body) { this.make1room(o.L.wear); return false; } this.orders.shift();
    const foe = P.men.find((m) => m.side === 1), friend = P.men.find((m) => m !== foe), KIT = { board: ['sword', 'mace'], long: ['longsword'], axe: ['axe'], pike: ['spear', 'halberd'] }, name = ['board', 'long', 'pike', 'axe'][foe.kit.n], id = KIT[name][Math.floor(Math.random() * KIT[name].length)], yaw = Math.atan2(G.eye.x - foe.x, G.eye.z - foe.z), f = G.enlist(this.total - this.orders.length, o.L, id, [foe.x, foe.z], yaw, null, body); f.entering = 3.2; f.took = true; foe.gone = true; foe.pair = friend.pair = null; if (!friend.squad) G.army.rest(friend); G.squad.rescued(friend); this.wait = Math.max(this.wait, 2.5); return true;
  }
  fell(f) { if (f.counted) return; f.counted = true; this.fallen++; if (!f.chief) this.mine++; const G = this.G, H = G.hero; G.shouts.beaten(); if (!H.dead) H.health = Math.min(100, H.health + (f.chief ? 0 : this.plan.heal)); const n = this.total - this.fallen; if (n === 1 && !G.over) G.tell('Only their captain is left.', 3.5, '#ffd98a'); else if (n > 1 && (n % 5 === 0 || n < 4)) G.tell(`${n} left`, 2, '#ffd98a'); }

  // ---------- the fallen ----------

  /** May this body be taken away? Not while a blade is in it. */
  spare(f) { const G = this.G; return f.dead && f.thud && !f.pinned && !f.chief && G.stab?.f !== f && !G.hero.touch.list.some((c) => c.body === f.body); }
  make1room(wear) { if (this.sinking) return; const f = this.G.foes.find((o) => this.spare(o) && o.body.wearing === wear); if (f) this.sinking = f; }
  /** The oldest of the fallen makes way when there are too many: at once when you are not looking, otherwise he sinks into the mud. */
  away(dt) {
    const G = this.G; if (!this.sinking && !G.over) { const load = G.foes.reduce((a, f) => a + f.body.tris, 0), dead = G.foes.filter((f) => f.dead); if (load > ROOM || dead.length > 3) this.sinking = dead.find((f) => this.spare(f) && f.lain > 5) || null; } for (const f of G.foes) if (f.dead) f.lain = (f.lain || 0) + dt; const f = this.sinking; if (!f) return;
    if (!this.spare(f) || G.over) { if (!f.sunk) { this.sinking = null; return; } } const x = f.at[0] - G.eye.x, z = f.at[1] - G.eye.z, d = Math.hypot(x, z) || 1, seen = (x * G.look.x + z * G.look.z) / d > 0.25; f.sunk = (f.sunk || 0) + dt * 0.22; if (f.sunk > 0.62 || !seen) { G.dismiss(f); this.sinking = null; }
  }
  /** Drawn a little lower every frame. */
  lower() { const f = this.sinking; if (!f?.sunk) return; f.body.group.position.y -= f.sunk; f.weapon.position.y = Math.min(f.weapon.position.y, 0.05 - f.sunk * 0.5); if (f.shield) f.shield.position.y = Math.min(f.shield.position.y, 0.1 - f.sunk * 0.5); }
  end() { this.on = false; this.G.squad?.end(); this.orders = []; this.making = []; this.coming = 0; this.sinking = null; }
  dispose() { this.end(); for (const b of this.pool) b.dispose(); this.pool = []; }
}
