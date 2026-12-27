// The battle: a row of banners, men who hold them, men who fight for them, and you among them (duel-war.js has the rules, duel-troops.js
// what every soldier does). Only the few who are close enough to hit you are whole opponents (duel-foe.js). Their bodies are made
// before it begins and used again, because making one takes longer than a frame. Everybody else belongs to the Army.
import { Fighter, WEAR } from './duel-body.js';
import { armed, LEVELS, TITANS } from './duel-moves.js';
import { Troops } from './duel-troops.js';
import { CHAPTERS, Front, RING } from './duel-war.js';

const RED = [0.27, 0.020, 0.022], ROOM = 170000, R = Math.random, far = (m, x, z) => Math.hypot(m.x - x, m.z - z); // so many triangles of whole opponents at most
const KIT = { board: ['sword', 'mace'], long: ['longsword'], axe: ['axe'], pike: ['spear', 'halberd'] }, KITS = ['board', 'long', 'pike', 'axe'];
/** Somebody between a plain man-at-arms and opponent k. */
export function blend(k, t) { const a = LEVELS[0], b = LEVELS[k], o = { ...b }; for (const n in b) { if (typeof b[n] === 'number') o[n] = (a[n] ?? (n === 'clot' ? 1 : 0)) + (b[n] - (a[n] ?? (n === 'clot' ? 1 : 0))) * t; else if (Array.isArray(b[n]) && typeof b[n][0] === 'number') o[n] = b[n].map((x, i) => a[n][i] + (x - a[n][i]) * t); } o.limb = Math.round(o.limb); o.chain = Math.max(1, Math.round(o.chain)); o.warn = t < 0.2 ? 1 : 0; return o; }
/** How somebody of the enemy fights once he stands before you. elite: he looks like a knight from afar. */
export function soldier(B, elite) { const [k, t] = elite ? B.elite : B.grunt, L = blend(k, t), wear = elite && t > 0.3 ? 'sergeant' : 'soldier'; return { ...L, id: 'soldier', name: wear === 'sergeant' ? 'Sergeant' : 'Man-at-arms', wear, health: L.health * (elite ? 0.62 : 0.70), second: false, steel: wear === 'sergeant' ? L.steel * 0.7 : 0, look: { ...LEVELS[k].look, cloth: RED, steel: LEVELS[wear === 'sergeant' ? 1 : 0].look.steel } }; }
/** And their best man. */
export function captain(B) { const [k, t] = B.chief; return { ...blend(k, t), id: LEVELS[k].id, second: k > 1, look: { ...LEVELS[k].look, cloth: k === 3 ? LEVELS[3].look.cloth : RED } }; }
/** Which of the light soldiers looks like him until he is close. */
export const kitOf = (id) => ({ sword: 'board', mace: 'board', axe: 'axe', spear: 'pike', halberd: 'pike' }[id] || 'long');
const FRIENDS = 15, KIND = () => { const r = R(); return r < 0.58 ? 'board' : r < 0.74 ? 'pike' : r < 0.9 ? 'long' : 'axe'; };

export class Battle {
  constructor(G) { this.G = G; this.pool = []; this.on = false; this.troops = new Troops(G); this.making = []; this.points = []; }
  get plan() { return CHAPTERS[this.G.chapter]; }
  /** Is it still being fought? */
  get more() { return this.on && !this.front.won; }

  /** Everything begins while the picture is still white. from: the first banner that is not yours yet. */
  begin(from = 0) {
    const { G } = this, A = G.army, B = this.plan, S = G.place.set, M = this.ground = S.ground; this.on = true; this.front = new Front(B, from); this.started = false; this.wait = 0; this.sinking = null; this.pairT = 0; this.n = 0; this.mine = this.captains = 0; this.taken = 0; this.reT = 9; this.usT = 6; this.say = 0; this.chief = null; this.chiefAt = 0; this.spoke = 0; this.free(); G.shouts.clear(); this.troops.begin(); this.troops.tier = B.tier; A.begin(M.out(0, 0), G.face, M);
    const boss = captain(B), need = [...Array(3).fill('soldier'), ...(soldier(B, true).wear === 'sergeant' ? ['sergeant', 'sergeant'] : ['soldier']), G.shard ? 'shards' : boss.wear]; this.making = []; const have = this.pool.map((b) => b.wearing); for (const w of need) { const i = have.indexOf(w); if (i >= 0) have.splice(i, 1); else this.making.push(w); } for (const w of have) { const i = this.pool.findIndex((b) => b.wearing === w); this.pool[i].dispose(); this.pool.splice(i, 1); }
    this.points = S.points.map((p, i) => { const at = M.out(...p); return { at, flow: M.flow(`p${i}`, ...at) }; }); this.rear = { at: M.out(...S.rear) }; this.rear.flow = M.flow('rear', ...this.rear.at); this.camp = { at: M.out(...S.start) }; this.camp.flow = M.flow('camp', ...this.camp.at);
    // Those who hold the banners, those who came with you, and those for whom it is over already
    this.front.list.forEach((P) => { if (P.mine) return; for (let i = 0; i < P.men; i++) { const a = i * 2.4 + R(), r = 1.6 + 4.6 * Math.sqrt((i + 0.5) / P.men); this.guard(P.i, M.push([this.points[P.i].at[0] + Math.sin(a) * r, this.points[P.i].at[1] + Math.cos(a) * r], 0.6)); } });
    const e = this.spawn(from); for (let i = 0; i < FRIENDS; i++) { const m = this.friend(this.near(e, 3.2 + 6 * R(), i)); m.off = [(i % 2 ? 1 : -1) * (2.4 + 0.75 * i), -2.5 + 5 * R()]; }
    for (const [x, y, z] of S.wall || []) { const p = M.out(x, z), m = A.man(1, R() < 0.5 ? 'pike' : 'board', p, G.face + Math.PI + (R() - 0.5) * 0.5); m.y = y; m.above = true; }
    const ends = [e, ...this.points.map((p) => p.at)]; for (let i = 0; i < 26; i++) { const k = Math.floor(R() * (ends.length - 1)), t = R(), p = M.push([ends[k][0] + (ends[k + 1][0] - ends[k][0]) * t + (R() - 0.5) * 16, ends[k][1] + (ends[k + 1][1] - ends[k][1]) * t + (R() - 0.5) * 9], 0.8); if (Math.hypot(p[0] - e[0], p[1] - e[1]) < 3 || M.room(...p) < 0.5) continue; const m = A.man(i % 3 === 1 ? 1 : 0, 'long', p, R() * 6.28); if (i < 13) { m.state = 'dead'; m.till = Infinity; m.gore = A.blood ? 0.62 : 0; A.play(m, R() < 0.6 ? 'fallBack' : 'fallOn', 9); } else A.hurt(m, ['wound', 'crawl', 'wound', 'hunch'][i % 4], i % 4 === 1 ? 40 + 40 * R() : Infinity); if (i > 12 && i % 4 === 0) A.tend(m); }
    G.squad.begin(e);
  }
  /** Where you begin: by your camp, or by the last banner you took. */
  spawn(from) { return from ? this.points[from - 1].at : this.camp.at; }
  near(e, r, i = 0) { const { G } = this, a = G.face + Math.PI + (i % 2 ? 1 : -1) * (0.35 + 1.25 * R()); return this.ground.push([e[0] + Math.sin(a) * r, e[1] + Math.cos(a) * r], 0.6); }
  guard(i, p, hot = false) { const { G } = this, B = this.points[i], a = R() * 6.28, r = 1.6 + 4.4 * R(), m = this.troops.add(1, KIND(), p, { post: this.ground.push([B.at[0] + Math.sin(a) * r, B.at[1] + Math.cos(a) * r], 0.6), base: B.at, home: B.flow, hot, wear: R() < this.plan.share ? 'knight' : 'soldier', yaw: G.face + Math.PI + (R() - 0.5) }); m.point = i; return m; }
  friend(p) { return this.troops.add(0, KIND(), p, { yaw: this.G.face }); }
  make(wear) { const C = this.G.C, b = new Fighter(C.renderer, C.data, C.shared, { wear: WEAR[wear] }); b.clean(); b.wearing = wear; b.busy = false; this.pool.push(b); }
  /** A body for him, as good as new, or null when all of that kind are still in use. */
  body(wear) { const b = this.pool.find((o) => !o.busy && o.wearing === wear); if (b) b.busy = true; return b || null; }
  free() { for (const b of this.pool) b.busy = false; }
  /** Where somebody runs who has had enough: theirs to the next banner, where he pulls himself together; yours back to the camp. */
  home(side) {
    if (!side) return { ...this.camp }; const i = this.front.i + 1, next = this.points[i]; return next ? { ...next, then: (m) => { m.state = 'free'; m.to = null; m.point = i; m.base = next.at; m.home = next.flow; m.post = this.ground.push([next.at[0] + 6 * (R() - 0.5), next.at[1] + 6 * (R() - 0.5)], 0.6); m.hot = false; } } : { ...this.rear };
  }

  // ---------- each frame ----------

  step(dt, live) {
    if (!this.on) return; const { G } = this; if (this.making.length) { this.make(this.making.shift()); return; } if (!this.started) { this.started = true; G.vision.fadeTo = 0; return; }
    this.away(dt); this.troops.step(dt); if (G.over) return; this.wait -= dt; this.fronts(dt); if (G.over) return; this.reserves(dt); this.call(dt, live);
    // Now and then a second one does not wait for his turn
    if ((this.pairT -= dt) < 0) { this.pairT = 2 + R() * 2; const other = live.filter((f) => f !== G.turnOf && !f.entering && f.gap < 3.8); G.turn2 = other.length && R() < this.plan.twice ? other[Math.floor(R() * other.length)] : null; }
    const lead = G.turnOf, two = G.turn2; if (!lead?.strike) this.led = false; else if (!this.led && two && two !== lead && !two.dead && lead.strike.phase === 0) { this.led = true; const B = two.brain; if (B.state === 'guard' && B.shock <= 0) { B.wait = 0.1 + R() * 0.3; B.near = 1.4; B.calm = Math.max(B.calm || 0, 0.4); B.held = 2; } }
  }
  /** Who stands by the banner, and what comes of it. */
  fronts(dt) {
    const { G } = this, F = this.front, P = F.now, at = this.points[P.i].at, e = G.eye; let ours = 0, theirs = 0, held = 0; for (const m of G.army.men) { if (m.above || /dead|hurt|tend|flee/.test(m.state)) continue; const d = far(m, ...at); if (d < RING + 0.6) { if (m.side) theirs++; else ours++; } if (m.side && d < 13) held++; } for (const f of G.foes) if (!f.dead) { const d = Math.hypot(f.at[0] - at[0], f.at[1] - at[1]); if (d < RING + 0.6) theirs++; if (d < 13) held++; }
    this.held = held; this.ours = ours; this.theirs = theirs; const you = Math.hypot(e.x - at[0], e.z - at[1]), here = you < RING; if (you < 15) this.chiefAt += dt; if (P.last && !F.boss && !this.chief && this.chiefAt > 4 && (held < P.men * 0.55 || P.k > 0.4 || this.chiefAt > 45)) this.send();
    const what = F.step(dt, { you: here, ours, theirs }); if (what === 'taken') return this.took(P); if (what !== this.state && (this.spoke -= dt) < 0) { this.state = what; if (what === 'rising') { this.spoke = 4; G.tell('The banner is coming down. Hold on!', 2.4, '#9fc4ff'); G.shouts.say('advance', G.shouts.friend(14), { n: 2 }); } else if (what === 'contested') { this.spoke = 5; G.tell(`${theirs} of them still fight for it`, 2.4, '#ffb08a'); } }
    if (P.last && !F.boss && here && P.k > 0.85 && this.spoke < 0) { this.spoke = 6; G.tell(`${this.chief ? 'Beat their best man first' : 'Their best man is coming'}`, 3, '#ffb08a'); } if (P.i && you > 24 && (this.say -= dt) < 0) { this.say = 26 + 14 * R(); G.shouts.say('advance', G.shouts.friend(16), { n: this.G.place.now === 'city' ? 5 : R() < 0.5 ? 0 : 1, gain: 1.2 }); }
  }
  /** A banner is yours. */
  took(P) {
    const { G } = this, F = this.front, A = G.army, at = this.points[P.i].at; this.taken++; this.state = null; this.spoke = 4; G.save.mark = F.won ? null : { chapter: G.chapter, from: P.i + 1 }; G.keep(); G.hero.health = Math.min(100, G.hero.health + 45); G.play('horn', null, { gain: 0.8, rate: 1.12, must: true }); G.play(G.place.now === 'city' ? 'bell' : 'cheer', [at[0], 6, at[1]], { gain: 0.9, must: true }); G.buzz(0.8, 220, true); G.shouts.taken(at); if (F.won) return G.end(true);
    for (const m of A.men) if (m.side && !m.above && m.point === P.i && /free|fight/.test(m.state)) { if (m.pair) this.troops.part(m.pair); A.flee(m, R() * 0.9, this.home1(P.i + 1)); } G.tell(`${P.name} is yours. ${F.back > 0 ? 'They will want it back!' : `On to: ${F.now.name}`}`, 4.5, '#ffd98a'); this.reT = F.back > 0 ? 5 : 11; this.counter = F.back > 0;
  }
  home1(i) { const was = this.front.i; this.front.i = i - 1; const h = this.home(1); this.front.i = was; return h; }
  /** More of them come from behind the banner, and more of yours from behind you. Nobody appears where you can see it happen. */
  reserves(dt) {
    const { G } = this, F = this.front, P = F.now, A = G.army, e = G.eye; if ((this.reT -= dt) < 0) {
      this.reT = 6 + 4 * R(); const here = A.men.filter((m) => m.side && !m.above && /free|fight/.test(m.state) && (m.point === P.i || m.hot)).length, back = this.counter && F.back > 0; if (back && !this.told) { this.told = true; G.shouts.say('counter', G.shouts.friend(16), { force: true, gain: 1.2 }); G.tell('They are coming back. Hold them!', 3.5, '#ffb08a'); G.play('horn', null, { gain: 0.5, rate: 0.8 }); } if (!back) { this.counter = this.told = false; }
      const from = (back ? this.points[P.i] : this.points[P.i + 1] || this.rear).at; if ((back || here < P.men * 0.8) && Math.hypot(from[0] - e.x, from[1] - e.z) > 15 && A.men.length < 190) { const n = F.draw(back ? 4 : 2 + Math.floor(R() * 2)); for (let i = 0; i < n; i++) this.guard(P.i, this.ground.push([from[0] + 5 * (R() - 0.5), from[1] + 5 * (R() - 0.5)], 0.6), back || R() < 0.45); if (n) G.around('charge', ...from); }
    }
    if ((this.usT -= dt) < 0) { this.usT = 5 + 3 * R(); const n = A.men.filter((m) => !m.side && !m.squad && /free|fight/.test(m.state)).length; if (n < FRIENDS && A.men.length < 190) { const p = this.behind(); if (p) for (let i = 0; i < Math.min(3, FRIENDS - n); i++) this.friend(this.ground.push([p[0] + 3 * (R() - 0.5), p[1] + 3 * (R() - 0.5)], 0.6)); } const enemy = A.men.filter((m) => m.side && !m.above && m.d < 22 && /free|fight/.test(m.state)).length, ours = A.men.filter((m) => !m.side && m.d < 22 && /free|fight|squad/.test(m.state)).length; this.troops.lean = Math.max(-0.18, Math.min(0.18, (enemy - ours) * 0.025)); }
  }
  /** Somewhere on the way you came, out of sight. */
  behind() { const { G } = this, e = G.eye, F = this.camp.flow; let best = null; for (let i = 0; i < 14; i++) { const a = Math.atan2(-G.look.x, -G.look.z) + (R() - 0.5) * 2.4, r = 15 + 9 * R(), p = [e.x + Math.sin(a) * r, e.z + Math.cos(a) * r]; if (this.ground.room(...p) < 0.6) continue; const d = this.ground.far(F, ...p); if (d < 1e8 && (!best || d < best.d)) best = { p, d }; } return best?.p || null; }
  /** Their best man goes for you himself. */
  send() { const { G } = this, P = this.front.now, at = this.points[P.i].at, e = G.eye, from = Math.hypot(this.rear.at[0] - e.x, this.rear.at[1] - e.z) < 26 ? this.rear : this.points[P.i], id = this.chiefArm = G.arm(0, true), m = this.troops.add(1, kitOf(id), this.ground.push([...from.at], 0.6), { post: at, base: at, hot: true, wear: 'knight', yaw: G.face + Math.PI }); m.chief = true; m.pace = 0.8; m.near = 5; m.size = 1.06; this.chief = m; G.play('horn', null, { gain: 0.8, rate: 0.85, must: true }); G.tell(`Their best man: ${G.shard ? TITANS[this.plan.tier].name : captain(this.plan).name}`, 4, '#ffb08a'); G.shouts.captain(m); }

  // ---------- eye to eye ----------

  /** Who of those around you is let in next, and who is close enough to be fought whether it is his turn or not. */
  call(dt, live) {
    const { G } = this, A = G.army, e = G.eye, up = this.plan.up - (this.mine < 3 && !this.front.i ? 1 : 0) - (G.squad.walled ? 1 : 0); for (const f of live) if (!f.entering && !f.strike && !f.chief && f !== G.stab?.f && !f.pinned) { if (f.gap > 9 && f.health > f.mostHealth * 0.75) { this.leave(f); return; } if (f.gap > 13) { this.leave(f, true); return; } }
    let best = null, least = 1e9; for (const m of A.men) { if (m.side !== 1 || m.above || m.wait1 > this.troops.t || !/free|fight/.test(m.state)) continue; const d = m.d; if (d > 7.2) continue; const close = d < 2.7, turn = m.prey && m.brake > 0 && m.brake <= 0.011 && live.length < Math.max(1, up) && this.wait <= 0, big = m.chief && m.prey && d < 6.8 && live.length < 2; if (!(big || turn || (close && live.length < Math.max(2, up + 1)))) continue; const c = d - (m.chief ? 9 : 0) + (m.pair ? 1.5 : 0); if (c < least) { least = c; best = m; } } if (best) this.meet(best);
  }
  /** One of the light soldiers becomes a whole opponent, right where he stands. */
  meet(m) {
    const { G } = this, B = this.plan, shard = m.chief && G.shard ? TITANS[B.tier] : null, L = m.chief ? captain(B) : soldier(B, m.wear === 'knight'), wear = shard ? 'shards' : L.wear, body = this.body(wear); if (!body) { this.make1room(wear); m.wait1 = this.troops.t + 0.5; return false; } let friend = null; if (m.pair) { friend = m.pair.men.find((o) => o !== m); this.troops.part(m.pair); }
    const list = KIT[KITS[m.kit.n]], id = m.chief ? this.chiefArm : list[Math.floor(R() * list.length)], yaw = Math.atan2(G.eye.x - m.x, G.eye.z - m.z), f = G.enlist(++this.n, L, id, [m.x, m.z], yaw, shard && { ...shard }, body); f.entering = G.hero.W?.bow ? 3.6 : 2.6 + R() * 0.5; f.hurry = 1.75; f.v = [...m.v]; f.chief = !!m.chief; f.greets = f.chief; f.light = { kit: ['board', 'long', 'pike', 'axe'][m.kit.n], wear: m.wear, post: m.post, base: m.base, home: m.home, point: m.point, dye: m.dye }; if (m.hp < (m.wear === 'knight' ? 2 : 1)) f.health *= 0.7; m.gone = true; for (const o of G.army.men) if (o.foe === m) o.foe = null; this.wait = 1.0 + R() * 1.8; if (f.chief) this.chief = f; else G.shouts.comes(f); if (friend) G.squad.rescued(friend); return true;
  }
  /** You have gone away from him. He runs after you with the others; if he is badly hurt he has had enough. */
  leave(f, done = false) { const { G } = this, o = f.light, hurt = f.health < f.mostHealth * 0.75 || f.knee || !f.arm.r || !f.arm.l, at = [...f.at], yaw = f.yaw; if (hurt && !done) return; G.dismiss(f); const m = this.troops.add(1, o.kit, at, { ...o, hot: !hurt, yaw }); m.point = o.point; m.dye = o.dye; m.v = [...f.v]; if (hurt) { m.gore = G.army.blood ? 0.5 : 0; G.army.flee(m, 0, this.home(1)); this.count(f); } }
  /** One of yours. */
  count(f) { const { G } = this, H = G.hero; if (f.chief) { this.captains++; this.front.boss = true; this.chief = null; for (const m of G.army.men) if (m.side && m.state === 'free' && m.d < 25 && R() < 0.45) G.army.flee(m, R() * 1.5, { ...this.rear }); G.tell('Their best man has fallen. Take the banner!', 4, '#ffd98a'); G.shouts.beaten(); } else { this.mine++; G.shouts.beaten(); } if (!H.dead) H.health = Math.min(100, H.health + (f.chief ? 25 : this.plan.heal)); }
  fell(f) { if (f.counted) return; f.counted = true; this.count(f); }
  /** Your blade has found somebody who never got a turn. dir: where it was going. hard: 0 to 1. */
  struck(m, dir, hard) {
    const { G } = this, A = G.army, H = G.hero; if (m.pair) { const friend = m.pair.men.find((o) => o !== m); this.troops.part(m.pair); if (!friend.side) G.squad.rescued(friend); } m.gore = Math.max(m.gore, A.blood ? 0.35 + 0.3 * hard : 0); m.hp -= 0.45 + 0.9 * hard; m.v[0] += dir[0] * (1.2 + 1.8 * hard); m.v[1] += dir[1] * (1.2 + 1.8 * hard); if (m.hp > 0) { m.stun = 0.8; m.foe = null; m.think = 0.7; return false; } A.fall(m, dir); this.mine++; G.stats.kills = (G.stats.kills || 0) + 1; if (!H.dead) H.health = Math.min(100, H.health + this.plan.heal * 0.6); G.shouts.beaten(); return true;
  }

  // ---------- the fallen ----------

  /** May this body be taken away? Not while a blade is in it. */
  spare(f) { const G = this.G; return f.dead && f.thud && !f.pinned && !(f.chief && f.lain < 12) && G.stab?.f !== f && !G.hero.touch.list.some((c) => c.body === f.body); }
  make1room(wear) { if (this.sinking) return; const f = this.G.foes.find((o) => this.spare(o) && o.body.wearing === wear); if (f) this.sinking = f; }
  /** The oldest of the fallen makes way when there are too many, or when you have left him behind: at once when you are not looking, otherwise he sinks into the mud. */
  away(dt) {
    const G = this.G; if (!this.sinking && !G.over) { const load = G.foes.reduce((a, f) => a + f.body.tris, 0), dead = G.foes.filter((f) => f.dead); if (load > ROOM || dead.length > 3) this.sinking = dead.find((f) => this.spare(f) && f.lain > 5) || null; this.sinking ||= dead.find((f) => this.spare(f) && f.lain > 5 && Math.hypot(f.at[0] - G.eye.x, f.at[1] - G.eye.z) > 14) || null; } for (const f of G.foes) if (f.dead) f.lain = (f.lain || 0) + dt; const f = this.sinking; if (!f) return;
    if (!this.spare(f) || G.over) { if (!f.sunk) { this.sinking = null; return; } } const x = f.at[0] - G.eye.x, z = f.at[1] - G.eye.z, d = Math.hypot(x, z) || 1, seen = (x * G.look.x + z * G.look.z) / d > 0.25; f.sunk = (f.sunk || 0) + dt * 0.22; if (f.sunk > 0.62 || !seen || d > 20) { G.dismiss(f); this.sinking = null; }
  }
  /** Drawn a little lower every frame. */
  lower() { const f = this.sinking; if (!f?.sunk) return; f.body.group.position.y -= f.sunk; f.weapon.position.y = Math.min(f.weapon.position.y, 0.05 - f.sunk * 0.5); if (f.shield) f.shield.position.y = Math.min(f.shield.position.y, 0.1 - f.sunk * 0.5); }
  /** It is won: whoever still stands before you lets go and runs. */
  rout() { const { G } = this; for (const f of [...G.foes]) if (f.light && !f.dead && !f.pinned && f !== G.stab?.f) { const o = f.light, at = [...f.at], yaw = f.yaw; G.dismiss(f); this.troops.add(1, o.kit, at, { ...o, yaw }); } G.army.rout({ ...this.rear }); }
  end() { this.on = false; this.G.squad?.end(); this.making = []; this.sinking = null; this.chief = null; }
  dispose() { this.end(); for (const b of this.pool) b.dispose(); this.pool = []; }
}
