// The Duel: pick a weapon among the clouds, pick who you fight, then fight in the arena until one of you is dead.
// Enchanted plate cracks further with every blow, and bursts. The opponents under it are living stone: no blood, only chips and dust.
import * as THREE from 'three';
import { loadBody, PIECES, uniforms } from './duel-body.js';
import { Foe } from './duel-foe.js';
import { Armoury, BLADES } from './duel-gear.js';
import { Gore } from './duel-gore.js';
import { Hero, Halo, Trail } from './duel-hands.js';
import { ARROW, between, blow, KIND, LEVELS, meet, SECTIONS, TITANS, WEAPONS } from './duel-moves.js';
import { Place } from './duel-place.js';
import { Bar, Line, Status, Vision } from './duel-view.js';
import { distToOutline, pointInPoly } from './geom.js';
import { Label } from './magic.js';
import { grab, parse, texture } from './models.js';
import { clearance, safetyShape } from './safety.js';

const V3 = THREE.Vector3, UP = new V3(0, 1, 0), KEY = 'duel.save', fresh = () => ({ v: 1, armour: 'shard', rules: 'real', place: 'arena', level: 0, foes: 1, tilt: 0, wins: {} }), pick = (a) => a[Math.floor(Math.random() * a.length)], arr = (v) => [v.x, v.y, v.z], clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const load = () => { try { const s = JSON.parse(localStorage.getItem(KEY)); if (s?.v === 1) return { ...fresh(), ...s, wins: { ...s.wins } }; } catch { /* start again */ } return fresh(); };
const STEEL = ['sword', 'longsword', 'spear', 'halberd', 'lance', 'bow'], THEIRS = ['sword', 'longsword', 'spear', 'halberd', 'longsword', 'sword'], PALE = [0.80, 0.84, 0.88], EMBER = [1, 0.52, 0.16], RED = [0.6, 0.02, 0.02], CLASH = 0.095;
const DUST = { arena: [0.60, 0.50, 0.37], pit: [0.085, 0.062, 0.048] };
const SKIES = ['high_day', 'high_night', 'high_dawn'], SETS = ['sand', 'stone', 'blocks', 'wood', 'dirt'];

/** How far it is to the nearest real wall, piece of furniture or danger in one direction. */
export function room(shape, p, a, most = 3) { const d = [Math.sin(a), Math.cos(a)]; let best = most; const test = (A, B) => { const ex = B[0] - A[0], ez = B[1] - A[1], den = d[0] * ez - d[1] * ex; if (Math.abs(den) < 1e-9) return; const wx = A[0] - p[0], wz = A[1] - p[1], t = (wx * ez - wz * ex) / den, u = (wx * d[1] - wz * d[0]) / den; if (t > 0 && u >= 0 && u <= 1) best = Math.min(best, t); }; for (const [A, B] of shape.walls) test(A, B); for (const s of [...shape.furniture, ...shape.hazards]) s.forEach((A, i) => test(A, s[(i + 1) % s.length])); return best; }
/** The most open spot of a room: where to stand for a fight. */
export function openSpot(house, shape, r) { const xs = r.corners.map((c) => c[0]), zs = r.corners.map((c) => c[1]); let best = null; for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.12) for (let z = Math.min(...zs); z <= Math.max(...zs); z += 0.12) { const p = [x, z]; if (!pointInPoly(p, r.corners)) continue; const c = clearance(shape, p), d = Math.min(c.d, c.hazard, distToOutline(p, r.corners)); if (!best || d > best.d + 1e-6) best = { p, d }; } return best || { p: r.corners[0], d: 0 }; }

const AMBER = [1, 0.42, 0.08]; // the colour of a blow that is on its way
export class Game {
  constructor(app) {
    this.app = app; this.id = 'duel'; this.name = 'The Duel'; this.title = 'The Duel'; this.needsModels = true; this.save = load(); this.fog = null; this.t = 0; this.detail = 2; this.done = 0; this.total = 1; this.failed = false; this.foes = []; this.items = []; this.phase = null; this.slow = 0; this.cheer = 0;
    this.root = new THREE.Group(); this.world = { root: this.root, key: null, build: (h) => this.build(h) }; this.vision = new Vision(); this.line = new Line(); this.status = new Status(); this.extras = [this.vision.mesh, this.line.card.mesh, this.status.card.mesh]; app.sound.ambience(0); app.sound.record(true, 'duel'); this.fetch();
  }

  // ---------- loading ----------

  get loaded() { return !!this.ready; }
  async fetch() {
    const R = this.app.renderer, jobs = [], T = (f, o) => { this.total++; const j = texture(R, f, o).then((t) => { this.done++; this.app.dirty = true; return t; }); jobs.push(j); return j; }, px = (a) => { const t = new THREE.DataTexture(new Uint8Array(a), 1, 1); t.needsUpdate = true; return t; };
    try {
      const pics = { white: px([255, 255, 255, 255]), flat: px([128, 128, 120, 255]), skies: {} }, two = async (k, a, b) => { pics[k] = await Promise.all([T(a, { repeat: true }), T(b, { repeat: true, color: false })]); };
      const body = loadBody(() => grab('models/knight.bin', 'arrayBuffer'), () => Promise.all([T('models/knight_c.webp'), T('models/knight_n.webp', { color: false })])), kite = grab('models/kite_shield.bin', 'arrayBuffer').then((b) => Promise.all(parse(b).parts.map(async (p, i) => ({ geometry: p.geometry, map: await T(`models/kite_shield_${i}_c.webp`), bumps: await T(`models/kite_shield_${i}_n.webp`, { color: false }) }))));
      await Promise.all([...SETS.map((n) => two(n, `surfaces/arena_${n}_c.webp`, `surfaces/arena_${n}_n.webp`)), two('marble', 'surfaces/marble_white_c.webp', 'surfaces/marble_white_n.webp'), T('models/crowd.webp').then((t) => { pics.crowd = t; }), ...SKIES.map((k) => T(`sky/${k}.webp`).then((t) => { pics.skies[k] = t; }))]);
      const [data, shields] = await Promise.all([body, kite]); if (this.gone) return; this.pics = pics; const U = this.U = uniforms(); U.uToHouse = { value: new THREE.Matrix4() }; this.gear = new Armoury(U, shields); this.gore = new Gore(U); this.place = new Place(R, U, pics); this.root.add(this.place.root, this.gore.root);
      this.C = { renderer: R, data, shared: U, gear: this.gear, root: this.root, gore: this.gore, on: (e, who, x) => this.on(e, who, x) }; this.hero = new Hero(this.C); this.label = new Label(); this.root.add(this.label.mesh); this.orb = orb(); this.ring = ring(); this.root.add(this.orb, this.ring); this.ready = true; this.app.dirty = true;
    } catch (e) { console.error(e); this.failed = true; this.app.dirty = true; }
  }

  // ---------- what the app asks ----------

  get level() { return LEVELS[this.save.level]; }
  get shard() { return this.save.armour === 'shard'; }
  get foeName() { return this.shard ? TITANS[this.save.level].name : this.level.name; }
  get summary() { return this.phase === 'fight' ? `${this.foes.filter((f) => !f.dead).length} of ${this.foes.length} still standing\nBlows landed ${this.stats.hits}   Blocked ${this.stats.blocks}` : 'Take a weapon, then touch the light.'; }
  setDetail(n) { this.detail = n; }
  buttons(b) { return [b('Back to the clouds', () => { this.heaven(); this.app.menuOpen = false; }), b('End the duel', () => { this.quit(); this.app.go('ready'); }, 'danger')]; }
  fresh() { this.quit(); }
  keep() { try { localStorage.setItem(KEY, JSON.stringify(this.save)); } catch { /* it still works, it just will not be remembered */ } }
  build(house) { this.house = house; this.shape = safetyShape(house); this.world.key = JSON.stringify([house.rooms, house.furniture, house.hazards, house.doorways]); if (this.ready) this.place.furnish(house, this.shape); }
  resume() { if (!this.phase) this.starting = true; }
  screen(s, b, { map, home }) {
    const { app, save } = this, set = (f) => () => { f(); this.keep(); app.dirty = true; }, next = (k, list) => set(() => { save[k] = list[(list.indexOf(save[k]) + 1) % list.length]; });
    if (s.name === 'ready') {
      const wins = save.wins[`${save.armour}${save.level}`] || 0, L = this.level;
      return { title: 'The Duel', text: `${this.foeName}${wins ? ` (beaten ${wins === 1 ? 'once' : `${wins} times`})` : ''}: ${L.line}\n${save.rules === 'real' ? 'Realistic: no health bars. Your opponents are living stone in real armour: a good cut breaks an arm or a head clean off. If yours is hit, it goes numb.' : 'Health bars: nothing breaks off until the health is gone.'}\nStand in the most open part of your room, with an arm and a sword of space around you.`, map, buttons: [this.ready ? b('Begin', () => { this.heavenNext = true; app.play(); }, 'main') : b(this.failed ? 'It did not load. Try again' : `Building the arena: ${Math.round(100 * this.done / this.total)}%`, () => { if (this.failed) { this.failed = false; this.done = 0; this.total = 1; this.fetch(); } }),
        b(`Opponent: ${this.foeName}`, set(() => { save.level = (save.level + 1) % LEVELS.length; })), b(this.shard ? 'Titan blades and enchanted plate' : 'Knights: steel weapons', next('armour', ['shard', 'steel'])), b(`Rules: ${save.rules === 'real' ? 'realistic' : 'health bars'}`, next('rules', ['real', 'bars'])), b(`Blade angle: ${save.tilt ? `${save.tilt}° forward` : 'straight'}`, next('tilt', [0, 10, 20, 30])), b(`Place: ${save.place === 'arena' ? 'great arena' : 'fighting pit'}`, next('place', ['arena', 'pit'])), b(`Enemies: ${save.foes}`, next('foes', [1, 2, 3])), b('How it works', () => app.go('help')), b('Back', home)] };
    }
    if (s.name === 'help') return { title: 'How it works', text: 'Hold the controller like a sword handle and swing. Put your other hand below the first for a two-handed grip: it is faster and stronger. Hold the grip button and it stays there, however you turn it.\nWhen his blade glows orange, a blow is coming from that side. Hold your blade in its way.\nThen it is your turn: hit him right after his blow, before he steps back out. The first opponent only attacks. The better ones block, so strike several times in a row to break their guard.\nEnchanted plate: every hit cracks it further, and after about three on the same piece it bursts. Burst the helm, then go for the neck.\nBow: reach over your shoulder, hold the trigger, put the arrow on the string, pull back, let go.\nNever lunge or run. He comes to you.\nX: menu. B or Y: real room.', buttons: [b('Got it', () => app.go('ready'), 'main')] };
    if (s.name === 'won' || s.name === 'lost') { const r = this.result; return { title: s.name === 'won' ? pick2(r, ['Victory', 'The crowd is yours']) : 'You have fallen', text: `${s.name === 'won' ? `${r.name} is beaten.` : `${r.name} stands over you while the arena roars. This is your real room, and you are fine.`}\nIt took ${Math.floor(r.time / 60)} min ${Math.floor(r.time % 60)} s. Blows landed: ${r.hits}. Blocked: ${r.blocks}. Taken: ${r.taken}.${r.burst ? ` Plates shattered: ${r.burst}.` : ''}`, big: true, buttons: [...(s.name === 'won' && save.level < LEVELS.length - 1 ? [b('Next opponent', () => { save.level++; this.keep(); this.again = true; app.play(); }, 'main')] : []), b('Fight again', () => { this.again = true; app.play(); }, s.name === 'lost' || save.level === LEVELS.length - 1 ? 'main' : undefined), b('Choose another weapon', () => { this.heavenNext = true; app.play(); }), b('Change the duel', () => app.go('ready'))] }; }
    return null;
  }
  quit() { this.clearFoes(); this.clearItems(); if (this.ready) { this.gore.clear(); this.hero.lay(); this.hero.leave(); this.orb.visible = this.ring.visible = false; } this.phase = null; this.starting = false; this.app.sound.muffle(); this.vision.red = this.vision.crack = this.vision.fade = this.vision.fadeTo = 0; this.after = null; for (const k of ['crowd', 'windhigh']) this.app.sound.layer(k, 0); }
  clearFoes() { for (const f of this.foes) { f.dispose(); f.bar?.dispose(); f.trail?.dispose(); if (f.halo) { this.root.remove(f.halo.mesh); f.halo.dispose(); } if (f.bar) this.root.remove(f.bar.mesh); if (f.trail) this.root.remove(f.trail.mesh); } this.foes = []; }
  clearItems() { for (const i of this.items) this.root.remove(i.mesh); this.items = []; }
  dispose() { this.gone = true; this.quit(); this.app.sound.record(false); if (this.ready) { this.hero.dispose(); this.gore.dispose(); this.place.dispose(); this.gear.dispose(); this.C.data.map.dispose(); this.C.data.bumps.dispose(); for (const v of Object.values(this.pics)) for (const t of [v].flat()) if (t.isTexture) t.dispose(); else for (const k of Object.values(t)) k.dispose?.(); } this.vision.dispose(); }

  // ---------- small helpers ----------

  ref(p) { const { align: a } = this.app, c = Math.cos(a.yaw), s = Math.sin(a.yaw); return [a.x + c * p[0] + s * p[2], a.y + p[1], a.z - s * p[0] + c * p[2]]; }
  play(name, at = null, o = {}) { const p = at && (at.isVector3 ? arr(at) : at), e = this.eye; return this.app.sound.play(name, p && this.ref(p), { d: p && e ? Math.hypot(p[0] - e.x, p[1] - e.y, p[2] - e.z) : 0, rate: 0.94 + Math.random() * 0.12, ...o }); }
  tell(text, s, c) { this.line.say(this.t, text, s, c); }
  buzz(k, ms, both = false) { const I = this.app.input; I.pulse(k, ms, 'main'); if (both || this.hero.both) I.pulse(k * 0.8, ms, 'menu'); }
  get marker() { return this.spot || (this.spot = openSpot(this.house, this.shape, this.app.here() || this.house.rooms[0])); }

  /** What a body or a weapon reports. */
  on(e, who, x) {
    const h = this.hero; if (e === 'swing') this.play('swing', who.tip, { gain: 0.8, rate: who.W.heft > 2 ? 0.8 : 1 }); else if (e === 'swish') this.play('swing', h.b, { gain: clamp(x / 11, 0.25, 1), rate: clamp(0.72 + x * 0.035, 0.8, 1.25) }); else if (e === 'step') this.tread(who, x); else if (e === 'breath') this.breathes(who, x); else if (e === 'greet') { this.loud = 0; this.hushed = this.t + 1.7; } else if (e === 'greeted') { this.crowd(1.2); this.play('drum', null, { gain: 0.8 }); } else if (e === 'clatter') this.play('clash', x.position, { gain: 0.35, rate: 0.8 }); else if (e === 'thud') { const p = [who.at[0], 0.2, who.at[1]]; this.play('fall', p, { gain: 1 }); this.play('crash', p, { gain: 0.8 }); if (DUST[this.place.now]) for (let i = 0; i < 5; i++) this.gore.dust(new V3(p[0] + (Math.random() - 0.5) * 1.2, 0.05, p[2] + (Math.random() - 0.5) * 1.2), 3, DUST[this.place.now], 0.8, 0.34, 0.26, 2.2); if (who !== this.hero) this.gore.crumble(new V3(p[0], 0.25, p[2]), UP, 16, 1.4, 1.3); }
    else if (e === 'wind') { if (Math.random() < 0.5) this.play('effort', who.head, { gain: 0.6, rate: 0.85 }); } else if (e === 'now') { /* the blade flares up: now it comes */ who.flare = 1; this.buzz(0.22, 30); } else if (e === 'hold') this.app.input.pulse(0.45, 45, 'menu'); else if (e === 'quiver') this.app.input.pulse(0.25, 25, 'main'); else if (e === 'draw') { this.play('quiver', h.main.p, { gain: 0.5 }); this.app.input.pulse(0.5, 40, 'main'); } else if (e === 'nock') this.app.input.pulse(0.6, 30, 'main'); else if (e === 'pull') { if (x > 0.06 && Math.random() < 0.3) this.play('bend', h.p, { gain: 0.35 }); this.app.input.pulse(0.15 + x * 0.7, 12, 'main'); } else if (e === 'loose') { this.play('loose', h.p, { gain: 0.9 }); this.app.input.pulse(0.9, 45, 'menu'); this.app.input.pulse(0.4, 30, 'main'); } else if (e === 'stuck') this.play('stick', x.p, { gain: 0.5 });
  }

  /** A step in the sand: the sound, the print it leaves and what it throws up. */
  tread(who, f) {
    const mine = who === this.hero, at = [f.p[0], 0.05, f.p[1]], ground = DUST[this.place.now], steel = who.plate || /knight|champion/.test(who.L?.wear || (mine && !this.shard ? 'knight' : '')); if (this.phase !== 'fight') return; if (ground) { this.gore.ground.foot(f.p, f.yaw, mine ? 0.95 : 1.02); this.gore.dust(new V3(...at), mine ? 1 : 3, ground, 0.32, 0.13, 0.17); }
    this.play('sand', at, { gain: mine ? 0.3 : 0.55 }); if (steel) this.play('rattle', [at[0], 0.7, at[2]], { gain: mine ? 0.12 : 0.34 });
  }
  /** Breath: his is heard when he tires, mine inside the helm. On a cold night both can be seen. */
  breathes(who, way) {
    if (this.phase !== 'fight' || this.over) return; const mine = who === this.hero, k = who.breath.k || 0; if (way === 'out' && this.place.now === 'pit') { const p = mine ? this.eye.clone().add(new V3(this.look.x * 0.16, -0.12, this.look.z * 0.16)) : who.head.clone(), d = mine ? this.look : new V3(who.forward[0], 0, who.forward[1]); if (!mine) p.addScaledVector(d, 0.17); for (let i = 0; i < 4; i++) this.gore.puff(p, new V3(d.x * (0.5 + 0.15 * i), 0.02 + 0.05 * Math.random(), d.z * (0.5 + 0.15 * i)), 0.07 + 0.03 * i, [0.13, 0.14, 0.17], 1.1 + 0.3 * i, mine ? 0.05 : 0.11, 1.6); }
    if (mine) { if (k > 0.10) this.play(way === 'in' ? 'inhale' : 'exhale', null, { own: true, gain: (0.05 + 0.34 * k) * (this.helmed ? 1 : 0.6), rate: 0.95 + 0.12 * k }); } else if (way === 'out' && k > 0.32 && who.gap < 4 && !who.dead) this.play('pant', who.head, { gain: 0.12 + 0.5 * (k - 0.3), rate: 0.86 + 0.06 * Math.random() });
  }
  /** Is there still a helm over the player's ears? */
  get helmed() { const H = this.hero; return this.phase === 'fight' && (H.plate ? H.plate.left.helm > 0 : true); }
  /** What the ears and hands get from all this. */
  senses(dt) {
    const H = this.hero, I = this.app.input; this.daze = Math.max(0, (this.daze || 0) - dt / 2.4); this.app.sound.muffle(this.phase === 'fight' ? (this.helmed ? 6200 : 19000) ** (1 - this.daze) * 420 ** this.daze : 20000); if (this.phase !== 'fight' || H.dead) return;
    const e = H.breath.step(dt, 1 - H.health / 100); if (e) this.breathes(H, e); const fast = H.W && !H.W.bow ? H.speed : 0; if (fast > 3) H.breath.effort((fast - 3) * dt * 0.022); if (this.t > (this.windAt || 0) && fast > 4.2) { this.windAt = this.t + 0.045; I.pulse(clamp((fast - 4) * 0.017, 0.02, 0.17), 16, 'main'); } // the air against the blade
    if (H.health < 42 && !this.over && this.t > (this.heartAt || 0)) { this.heartAt = this.t + 0.62 + H.health * 0.009; this.play('heart', null, { own: true, gain: 0.25 + (42 - H.health) * 0.012, rate: 1 }); I.pulse(0.22, 40, 'main'); I.pulse(0.22, 40, 'menu'); }
  }

  // ---------- the clouds: choosing ----------

  heaven() {
    this.clearFoes(); this.clearItems(); this.gore.clear(); this.phase = 'heaven'; this.after = null; this.spot = null; const m = this.marker.p, H = this.hero; H.lay(); H.arrive(this.shard); H.dead = false; this.vision.red = this.vision.crack = 0; this.place.show('heaven', m, 0); this.place.real.visible = true; this.vision.colour(1, 1, 1); this.vision.fade = 1; this.vision.fadeTo = 0;
    let face = 0, far = -1; for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, d = room(this.shape, m, a) + 0.4 * Math.min(room(this.shape, m, a + 0.6), room(this.shape, m, a - 0.6)); if (d > far) { far = d; face = a; } } this.face = face;
    const list = this.shard ? BLADES.map((B, i) => ({ id: 'shard', blade: i, name: B.name, line: B.line })) : STEEL.map((id) => ({ id, blade: 0, name: WEAPONS[id].name, line: WEAPONS[id].line })); list.forEach((it, i) => { const a = face + (i - (list.length - 1) / 2) * 0.46, W = WEAPONS[it.id], r = clamp(room(this.shape, m, a) - 0.12, 0.5, 0.78); it.mesh = this.gear.weapon(it.id, it.blade); it.a = a; it.at = new V3(m[0] + Math.sin(a) * r, 1.02 - (W.length - W.tail - 1.0) * 0.32 + (it.id === 'bow' ? 0.15 : 0), m[1] + Math.cos(a) * r); it.i = i; this.root.add(it.mesh); }); this.items = list; this.showFoe(); this.tell(this.shard ? 'Choose your titan blade' : 'Choose your weapon', 5);
  }
  /** The one you picked stands there to be looked at. */
  showFoe() { this.clearFoes(); const m = this.marker.p, a = this.face; const f = new Foe(this.C, this.level, this.shard ? 'shard' : THEIRS[this.save.level], [m[0] + Math.sin(a) * 2.35, m[1] + Math.cos(a) * 2.35], a + Math.PI, this.shard ? TITANS[this.save.level] : null); this.foes = [f]; }
  heavenFrame(dt, hands) {
    const H = this.hero, m = this.marker.p, f = this.foes[0]; if (f) { f.t += dt; f.pose(dt, this.target()); } const far = Math.hypot(this.eye.x - m[0], this.eye.z - m[1]); this.ring.visible = true; this.ring.position.set(m[0], 0.02, m[1]); this.ring.material.uniforms.uT.value = this.t; this.ring.material.uniforms.uA.value = far > 0.45 ? 1 : 0.35;
    let best = null, near = 0.30; const R = this.ray, use = hands.main.ok ? hands.main : null; for (const it of this.items) { it.mesh.visible = !(H.W && H.id === it.id && H.blade === it.blade); const W = WEAPONS[it.id], y = it.at.y + 0.02 * Math.sin(this.t * 1.3 + it.i), spin = it.a + Math.PI + 0.28 * Math.sin(this.t * 0.5 + it.i); it.mesh.position.set(it.at.x, y, it.at.z); it.mesh.rotation.set(0, spin, 0); it.mesh.material.uniforms.uTime.value = this.t; it.mesh.material.uniforms.uGlow.value += ((this.hot === it ? 1 : 0) - it.mesh.material.uniforms.uGlow.value) * Math.min(1, dt * 9); if (!it.mesh.visible) continue; let d = 9; if (use) { const q = between(arr(use.p), arr(use.p), [it.at.x, y - 0.1, it.at.z], [it.at.x, y + W.length * 0.6, it.at.z]); d = q.d; } if (R) { const q = between(R.o, R.o.map((v, i) => v + R.d[i] * 2.2), [it.at.x, y - 0.2, it.at.z], [it.at.x, y + W.length * 0.8, it.at.z]); d = Math.min(d, q.d + 0.17); } if (d < near) { near = d; best = it; } }
    if (best !== this.hot) { this.hot = best; if (best) this.app.input.pulse(0.2, 15); } const o = this.orb, a = this.face, ready = !!H.W; o.visible = ready; let on = false; if (ready) { const r = clamp(room(this.shape, m, a) - 0.1, 0.45, 0.62); o.position.set(m[0] + Math.sin(a) * r, 1.02 + 0.015 * Math.sin(this.t * 2), m[1] + Math.cos(a) * r); o.material.uniforms.uT.value = this.t; const touch = [hands.main, hands.off].some((h) => h.ok && h.p.distanceTo(o.position) < 0.16); on = touch; if (!best && R) on ||= between(R.o, R.o.map((v, i) => v + R.d[i] * 2.5), arr(o.position), arr(o.position)).d < 0.12 && hands.main.trigger && !this.wasTrigger; if (on && H.form >= 1 && far < 1.1) { this.play('chime', o.position, { gain: 0.8 }); this.buzz(0.6, 120, true); this.travel(); } }
    const lab = best || (ready ? { at: o.position, name: this.foeName, line: far > 1.1 ? 'Step into the ring of light first' : 'Touch the light to fight', up: 0.22 } : null); this.label.update(dt, lab ? [lab.at.x, lab.up ? lab.at.y + lab.up : 1.62, lab.at.z] : null, lab?.name, lab?.line, arr(this.eye)); this.wasTrigger = hands.main.trigger;
  }
  action(a) { if (this.phase === 'heaven') { if (a === 'trigger' && this.hot) { const it = this.hot, H = this.hero; H.take(it.id, it.blade); this.play(it.id === 'shard' ? 'summon' : 'draw', it.at, { gain: 0.9 }); this.buzz(0.7, 160, true); if (it.id === 'shard') for (let i = 0; i < 3; i++) this.gore.light(it.at.clone().add(new V3(0, 0.3 * i, 0)), 9, it.mesh.glow, 0.4, 0.16); if (it.id === 'bow') this.tell('Bow in your other hand. Reach over your shoulder for an arrow and hold the trigger.', 8); else if (WEAPONS[it.id].hands === 2) this.tell('Swing it. Put your other hand under the first to hold it with both.', 6); } if (a === 'undo') { this.save.level = (this.save.level + 1) % LEVELS.length; this.keep(); this.showFoe(); this.tell(this.foeName, 3); } } }

  // ---------- into the arena ----------

  travel() { if (this.after) return; this.vision.colour(1, 1, 1); this.vision.fadeTo = 1; this.after = { t: 0.75, run: () => this.arena() }; }
  arena() {
    const S = this.save, H = this.hero, m = this.marker.p, n = S.foes, W = H.W ? [H.id, H.blade] : [this.shard ? 'shard' : 'longsword', 0]; this.clearFoes(); this.clearItems(); this.gore.clear(); this.orb.visible = this.ring.visible = false; H.lay(); H.arrive(this.shard, BLADES[W[1]].glow); H.take(...W); H.form = 1; this.place.show(S.place, m, this.face); this.phase = 'fight'; this.daze = 0; this.hurtAt = -9; H.touch.clear(); H.breath.work = 0; this.petals = 0; this.stats = { hits: 0, blocks: 0, taken: 0, burst: 0, time: 0 }; this.hush = 0; this.turnOf = null; this.turnT = 0; this.over = 0; const gate = Math.min(this.place.set.gate - 0.6, 6.2);
    for (let i = 0; i < n; i++) { const L = this.shard ? { ...TITANS[S.level] } : null; if (L && i) { L.blade = (L.blade + i * 2) % BLADES.length; } const a = this.face + (i ? (i % 2 ? 0.55 : -0.55) : 0), f = new Foe(this.C, this.level, this.shard ? 'shard' : i || S.level < 2 ? pick(THEIRS) : THEIRS[S.level], [m[0] + Math.sin(a) * gate, m[1] + Math.cos(a) * gate], a + Math.PI, L); f.entering = H.W.bow ? 3.6 : 2.8; f.at0 = i; f.greets = !i && !H.W.bow; if (S.rules === 'bars') { f.bar = new Bar(); this.root.add(f.bar.mesh); } f.trail = new Trail(20); f.trail.clear(this.shard ? f.weapon.glow : [0.62, 0.60, 0.56]); this.root.add(f.trail.mesh); f.halo = new Halo(); this.root.add(f.halo.mesh); if (this.shard) { f.mostHealth = f.health = 100; } else f.mostHealth = f.health; this.foes.push(f); }
    this.vision.fadeTo = 0; this.after = null; this.play('horn', null, { gain: 0.8, rate: 1, must: true }); this.crowd(1.6); this.tell(n > 1 ? `${n} opponents. To the death.` : `${this.foeName}. To the death.`, 4.5); this.cool = 0;
  }
  crowd(v) { this.place.crowd.cheer(v); this.loud = Math.max(this.loud || 0, v); if (v >= 0.8 && this.t > (this.roarAt || 0)) { this.roarAt = this.t + 2.2; this.play('cheer', null, { gain: Math.min(1, 0.45 + v * 0.3), rate: 1 }); } }

  /** The player the way an opponent sees him. */
  target() { const H = this.hero, e = this.eye, low = e.y * 0.78; return { p: [e.x, e.z], head: [e.x, e.y - 0.05, e.z], chest: H.chest ? arr(H.chest) : [e.x, low, e.z], hip: H.hip ? arr(H.hip) : [e.x, e.y * 0.56, e.z], reach: H.W ? (H.W.bow ? 1.2 : H.W.reach) : 0.6, len: H.W ? (H.W.bow ? 1.2 : H.W.length) : 0.6, blade: H.a && H.W ? { a: arr(H.a), b: arr(H.b), v: arr(H.tipV || new V3()) } : null, threat: null, open: H.idle < 0.45 }; }

  // ---------- each frame ----------

  frame({ dt, wall, world, running, inp, shown }) {
    const { app } = this, S = app.sound; if (!this.ready || !this.house) { this.vision.mesh.visible = false; return; } if (!world || !app.playing) { this.vision.mesh.visible = false; this.line.card.mesh.visible = this.status.card.mesh.visible = false; return; } if (running) this.t += Math.min(dt, 0.05);
    const yaw = -app.align.yaw, turn = new THREE.Quaternion().setFromAxisAngle(UP, yaw), m = inp.head.elements; this.eye = new V3(...app.toHouse(app.headRef)); const look = new V3(-m[8], 0, -m[10]); if (look.lengthSq() < 0.05) look.set(-m[4] * Math.sign(m[9] || 1) * -1, 0, -m[6] * Math.sign(m[9] || 1) * -1); look.applyQuaternion(turn).normalize(); this.look = look;
    app.world.updateMatrixWorld(); this.U.uToHouse.value.copy(app.world.matrixWorld).invert(); this.gear.from.value.copy(app.world.matrixWorld); if (inp.point.ok) { const d = inp.point.dir.clone().applyQuaternion(turn); this.ray = { o: app.toHouse(inp.point.origin.toArray()), d: arr(d) }; } else this.ray = null;
    if (this.heavenNext || (this.starting && !this.again)) { this.heavenNext = this.starting = this.again = false; this.heaven(); } else if (this.again) { this.again = this.starting = false; if (!this.hero.W) this.heaven(); else this.arena(); }
    const hand = (h) => (h.ok ? { ok: true, p: new V3(...app.toHouse(arr(h.p))), q: h.q.clone().premultiply(turn), trigger: h.trigger, grip: h.grip, side: h.side } : { ok: false }), hands = { main: hand(inp.hands.main), off: hand(inp.hands.off) };
    if (running) { this.slow = Math.max(0, this.slow - dt); const k = this.slow > 0 ? 0.28 : 1, h = Math.min(dt, 0.05); this.step(h, h * k, hands); if (this.after && (this.after.t -= dt) <= 0) { const r = this.after.run; this.after = null; r(); } }
    const near = [this.eye, hands.main.p, hands.off.p].map((v) => (v ? arr(v) : [0, -9, 0])); this.place.update(running ? dt : 0, near); this.vision.update(dt, inp.head); const show = shown && running; this.line.update(dt, this.t, app.headRef, [-m[8], -m[9], -m[10]], show); const bars = this.save.rules === 'bars'; if (this.phase === 'fight' && (this.shard || bars)) this.status.draw(this.hero.plate, bars ? this.hero.health : null, this.hero.look?.glow || [0.4, 0.7, 1]); const down = -m[9] < -0.5; this.status.card.want = show && this.phase === 'fight' && !this.over && (bars || (this.shard && down)) ? 0.92 : 0; /* your own armour: when it is hit, or when you look down at yourself */ this.status.card.follow(dt, app.headRef, [-m[8], -m[9], -m[10]]);
    const arena = this.phase === 'fight'; this.loud = Math.max(0, (this.loud || 0) - dt * 0.4); S.layer('crowd', arena ? (this.t < (this.hushed || 0) ? 0.4 : 1) * (this.save.place === 'arena' ? 0.34 : 0.22) + 0.35 * Math.min(1, this.loud) : 0, { lag: 0.8 }); if (arena && !this.over && running) this.drum(); S.layer('windhigh', this.phase === 'heaven' ? 0.4 : 0, { lag: 2 });
  }
  /** War drums under the fight. They get quicker when somebody is close to death. */
  drum() { const weak = this.hero.health < 45 || this.foes.some((f) => !f.dead && f.health < f.mostHealth * 0.6), P = weak ? [0, 0.5, 1, 1.5, 2, 2.75, 3, 3.5] : [0, 1.5, 2, 3.5], beat = weak ? 0.46 : 0.58; if (!(this.beatAt > this.t - 1)) { this.beatAt = this.t + 0.4; this.beatN = 0; } if (this.t < this.beatAt) return; const i = this.beatN % P.length; this.play('drum', null, { gain: i ? 0.42 : 0.75, rate: i % 2 ? 1.06 : 0.92 }); const next = P[(i + 1) % P.length] || 4; this.beatAt += (next - P[i]) * beat; this.beatN++; }
  step(real, dt, hands) {
    const H = this.hero; H.tilt = (this.save.tilt || 0) * Math.PI / 180; H.update(real, this.eye, this.look, hands); if (H.W && this.phase) { for (const w of [H.weapon]) w.material.uniforms.uTime.value = this.t; } if (H.body) H.body.material.uniforms.uTime.value = this.t;
    for (const f of this.foes) { f.body.material.uniforms.uTime.value = this.t; f.weapon.material.uniforms.uTime.value = this.t; f.body.material.uniforms.uFlash.value *= Math.exp(-dt * 7); }
    if (this.phase === 'heaven') this.heavenFrame(real, hands); else if (this.phase === 'fight') { this.label.update(real, null, null, null, arr(this.eye)); this.fight(real, dt); this.weather(dt); } this.senses(real); this.gore.update(dt);
  }
  /** Dust the wind carries over the sand, and petals from the seats for the one who is left. */
  weather(dt) {
    const c = DUST[this.place.now]; if (this.place.now === 'arena' && Math.random() < dt * 1.1) { const a = Math.random() * 6.28, r = 2.5 + Math.random() * 6; this.gore.puff(new V3(this.eye.x + Math.sin(a) * r, 0.18, this.eye.z + Math.cos(a) * r), new V3(1.5, 0.05, 0.6), 0.7 + Math.random() * 0.8, c, 3.4, 0.05, 1.5); }
    if (this.petals > 0) { this.petals -= dt; if (Math.random() < dt * 16) { const a = Math.random() * 6.28, r = 0.5 + Math.random() * 2.4; this.gore.petal(new V3(this.eye.x + Math.sin(a) * r, 3 + Math.random() * 0.8, this.eye.z + Math.cos(a) * r), Math.random() < 0.75 ? [0.42, 0.018, 0.035] : [0.75, 0.66, 0.56]); } }
  }
  fight(real, dt) {
    const H = this.hero, S = this.stats, live = this.foes.filter((f) => !f.dead), P = this.target(); if (!this.over) S.time += real; this.cool = Math.max(0, (this.cool || 0) - real);
    // Whose turn it is to attack when there are several
    this.turnT -= dt; if (!live.includes(this.turnOf) || (this.turnT <= 0 && !this.turnOf.strike)) { const others = live.filter((f) => f !== this.turnOf && !f.entering); this.turnOf = others.length ? pick(others) : live[0] || null; this.turnT = 3.6 + Math.random() * 2; if (this.turnOf) this.turnOf.brain.wait = Math.min(this.turnOf.brain.wait, 0.3 + Math.random() * 0.5); }
    const speed = H.speed || 0; for (const f of this.foes) {
      const T = { ...P }; if (speed > 2.6 && H.W && !H.W.bow && !f.dead) { const c = f.body.at, tip = H.b, d = Math.hypot(tip.x - c.x, tip.z - c.z), to = (c.x - tip.x) * H.tipV.x + (c.z - tip.z) * H.tipV.z; if (d < 1.35 + f.L.block && Math.hypot(H.p.x - c.x, H.p.z - c.z) < H.W.length + 0.55 && (to > 0 || d < 0.5 + f.L.block * 0.6)) T.threat = { id: H.cutId, eta: Math.max(0, (d - 0.3) / speed) }; }
      if (f.bleed && !f.dead && !this.over) { f.health -= f.bleed * dt; f.bleed *= Math.exp(-dt * 0.07); if (f.health <= 0) { this.slay(f, new V3(f.forward[0], 0, f.forward[1])); continue; } } let crowd = 0; for (const o of live) if (o !== f) { const a = Math.atan2(f.at[0] - P.p[0], f.at[1] - P.p[1]), b = Math.atan2(o.at[0] - P.p[0], o.at[1] - P.p[1]), d = Math.atan2(Math.sin(a - b), Math.cos(a - b)); if (Math.abs(d) < 1.1) crowd += Math.sign(d || (f.at0 > o.at0 ? 1 : -1)) * (1.1 - Math.abs(d)); }
      f.update(dt, { player: T, turn: !H.dead && !this.over && f === this.turnOf, crowd, room: (a) => this.open(a) }); if (f.trail) f.trail.step(dt, f.grip.clone().lerp(f.tip, 0.3), f.tip, f.dead ? 0 : clamp((f.tip.distanceTo(f.was.tip) / Math.max(dt, 1e-3) - 3.5) / 9, 0, 1)); if (f.halo) { f.flare = (f.flare || 0) * Math.exp(-dt * 9); const w = Math.min(1.35, f.glow * 0.8 + f.flare * 0.55), own = this.shard ? f.weapon.glow : [0.6, 0.6, 0.6], base = this.shard ? 0.13 : 0.07; f.halo.set(f.grip, f.tip, this.eye, [0, 1, 2].map((i) => own[i] + (AMBER[i] - own[i]) * Math.min(1, w * 1.6)), f.dead || f.dropped || f.entering ? 0 : base + (0.95 - base) * w); } if (f.bar) { f.bar.mesh.visible = !f.dead; f.bar.update(dt, f.health / f.mostHealth, f.head.clone().add(new V3(0, 0.44, 0)), this.eye); }
    }
    if (!H.dead) { for (const f of live) if (!f.entering) this.theirs(f, dt); if (H.W && !H.W.bow) { this.mine([...live, ...this.foes.filter((f) => f.kneels)], real); this.touching(live, real); this.grind(real); } if (H.W?.bow) H.fly(dt, (a, from, to) => this.arrow(a, from, to)); } for (const f of this.foes) { f.was.grip.copy(f.grip); f.was.tip.copy(f.tip); }
    if (this.save.rules === 'bars') this.vision.red = H.health <= 12 ? 1 : H.health < 30 ? 0.25 : 0; else this.vision.red = H.health < 40 ? (40 - H.health) / 40 : 0; if (H.dead) this.vision.red = 1; this.vision.crack = H.plate && !this.over && H.plate.left.helm > 0 ? 0.85 * (1 - H.plate.left.helm / H.plate.full.helm) : 0; // when it bursts there is no helm left to look through
    if (!this.over && (H.dead || !live.length)) this.end(!H.dead);
  }
  /** Which way round the player an opponent should drift so that there is real floor behind him. */
  open(a) { const p = [this.eye.x, this.eye.z], d = (x) => room(this.shape, p, x, 2.4), here = d(a); if (here > 1.7) return 0; const l = Math.min(d(a + 0.45), d(a + 0.9)), r = Math.min(d(a - 0.45), d(a - 0.9)); return Math.max(l, r) < here + 0.1 ? 0 : clamp((l - r) * 0.8, -0.6, 0.6); }
  end(won) { const S = this.stats, s = this.save; this.over = 1; this.result = { ...S, won, name: this.foes.length > 1 ? `All ${this.foes.length}` : this.foeName }; if (this.foes.length > 1) this.result.name = won ? 'Every one of them' : this.foeName; if (won) { const k = `${s.armour}${s.level}`; s.wins[k] = (s.wins[k] || 0) + 1; this.keep(); this.crowd(3); if (this.place.now === 'arena') this.petals = 5; this.play('horn', null, { gain: 0.6, delay: 1.2, rate: 1 }); this.tell('Victory', 4, '#ffd98a'); } else { this.crowd(1.2); this.play('boo', null, { gain: 0.5, delay: 0.6, rate: 1 }); this.vision.colour(0.10, 0, 0); this.vision.fadeTo = 0.82; } this.after = { t: won ? 6.5 : 3.4, run: () => { this.phase = null; this.clearFoes(); this.gore.clear(); this.vision.fade = this.vision.fadeTo = 0; this.vision.red = 0; this.app.go(won ? 'won' : 'lost'); this.app.menuOpen = true; if (won) this.cheer = performance.now() + 5000; } }; }

  // ---------- blades meeting ----------

  clash(at, dir, hard, light = null) { this.gore.sparks(at, dir, 10 + Math.round(16 * hard)); if (light) this.gore.light(at, 4, light, 0.5, 0.09); this.play('clash', at, { gain: 0.55 + 0.45 * hard }); this.buzz(0.55 + 0.45 * hard, 60 + 60 * hard); }
  /** From now on the two weapons cannot pass through each other, until one of them is taken away. */
  bind(f) {
    const H = this.hero, a = H.a0 || H.a, b = H.b0 || H.b, q = between(arr(a), arr(b), arr(f.was.grip), arr(f.was.tip)), side = new V3(...q.x).sub(new V3(...q.y)); if (side.length() < 0.004) side.copy(this.eye).sub(f.head); const n = H.dir.clone().cross(f.tip.clone().sub(f.grip).normalize()); if (n.length() < 0.15) n.copy(side); if (n.dot(side) < 0) n.negate(); const c = H.touch.blade(f, n.normalize()); H.settle(); return c;
  }
  /** Slow contact, without a blow: a blade that is laid against his, or against his armour. */
  touching(live, dt) {
    const H = this.hero; if (!H.main?.ok || !H.dir || H.form < 1) return; this.slicing = Math.max(0, (this.slicing || 0) - dt);
    for (const f of live) {
      if (f.entering || Math.hypot(H.p.x - f.body.at.x, H.p.z - f.body.at.z) > H.W.length + 1.3) continue; if (f.arm.r && !f.dropped && !H.touch.bound(f) && !(f.beaten > this.t)) { const q = this.cross(H.a0 || H.a, H.b0 || H.b, H.a, H.b, f.was.grip, f.was.tip, f.grip, f.tip, 0.024); if (q && q.t > 0.04 && q.s > 0.04) { this.bind(f); if (this.t > (this.tickAt || 0)) { this.tickAt = this.t + 0.3; this.play('clash', q.x, { gain: 0.10 + 0.03 * Math.min(6, H.speed), rate: 1.15 }); this.buzz(0.3, 25); } } }
      if (this.slicing > 0 || H.touch.list.some((c) => c.body === f.body)) continue; for (const s of H.samples) { const h = f.body.trace(s.was.clone().add(f.moved), s.now); if (!h) continue; H.touch.body(f.body, h.bone, h.rest, h.normal, s.l); H.swing.drag(0.2); if (this.t > (this.tickAt || 0)) { this.tickAt = this.t + 0.3; this.play(h.kind === KIND.PLATE ? 'plate' : 'stick', f.body.toWorld(h.bone, h.rest), { gain: 0.16, rate: 1.2 }); this.buzz(0.3, 30); } break; }
    }
  }
  /** Steel that slides along steel: you hear it, see it and feel it, and whoever pushes harder opens the other's guard. */
  grind(dt) {
    const H = this.hero, I = this.app.input, G = this.gore, ground = DUST[this.place.now]; let most = 0, at = null; for (const c of H.gone || []) if (c.slipped) { if (c.foe) c.foe.beaten = this.t + 0.35; else this.slicing = 0.4; }
    for (const c of H.touch.list) {
      const k = clamp((c.slide - 0.25) / 2.2, 0, 1) * (0.35 + 0.65 * c.press) * (c.foe || H.samples.length ? 1 : 0); if (k > most) { most = k; at = c.where; } if (Math.random() < k * dt * 70) G.sparks(c.where, c.n, 1 + Math.round(2 * k), 1.8); if (c.press > 0.05 && this.t > (this.pressAt || 0)) { this.pressAt = this.t + 0.05; this.buzz(0.05 + 0.22 * c.press + 0.4 * k, 26); } if (!c.foe) continue; if (this.shard && Math.random() < c.press * dt * 14) G.light(c.where, 1, H.weapon.glow, 0.3, 0.08); H.breath.effort(c.press * dt * 0.10); c.foe.breath.effort(c.press * dt * 0.12);
      if (c.foe.push(c.n.clone().negate(), c.press * (H.both ? 1 : 0.6), dt) > 0.72 && !c.foe.strike) { c.done = true; c.foe.brain.stun = 0.55; c.foe.brain.state = 'stunned'; c.foe.brain.t = 0; this.play('clash', c.where, { gain: 0.4, rate: 0.85 }); this.crowd(0.6); } else if (c.t > 1.0 && c.foe === this.turnOf && c.foe.brain.state === 'guard') c.foe.brain.wait = Math.min(c.foe.brain.wait, 0.05); // he does not stand there leaning on it for ever
    }
    if (most > 0.12 && this.t > (this.grindAt || 0)) { this.grindAt = this.t + 0.16 + 0.1 * Math.random(); this.play('grind', at, { gain: 0.15 + 0.5 * most, rate: 0.9 + 0.25 * most }); }
    // The point in the ground. A titan blade goes in as if the stone were not there; steel only scratches it.
    const under = H.touch.floored > 0 || H.b.y < 0; if (!under || H.p.y < 0.05) { G.ground.lift(); return; } const z = H.touch.floored > 0 ? H.b : H.p.clone().lerp(H.b, clamp(H.p.y / Math.max(0.01, H.p.y - H.b.y), 0, 1)); if (ground ? G.ground.drag(z.x, z.z, this.shard ? 0.055 : 0.035) : H.speed > 0.6) { const v = clamp(H.speed / 5, 0.1, 1); if (ground) G.dust(new V3(z.x, 0.03, z.z), 1 + Math.round(3 * v), ground, 0.3 + v, 0.13, 0.2); else G.sparks(new V3(z.x, 0.02, z.z), UP, 1 + Math.round(2 * v), 1.6); if (this.shard) G.light(new V3(z.x, 0.04, z.z), 1, H.weapon.glow, 0.2, 0.07); this.buzz(0.12 + 0.35 * v, 30); if (this.t > (this.digAt || 0)) { this.digAt = this.t + 0.2; this.play(ground ? 'dig' : 'grind', z, { gain: 0.2 + 0.5 * v }); } }
  }
  /** Did two weapons touch during this frame? Both move, so it looks at the steps in between too. */
  cross(a0, b0, a1, b1, c0, d0, c1, d1, near) { const n = Math.min(12, Math.max(1, Math.ceil(Math.max(b0.distanceTo(b1), d0.distanceTo(d1)) / (near * 1.4)))), L = (p, q, k) => [p.x + (q.x - p.x) * k, p.y + (q.y - p.y) * k, p.z + (q.z - p.z) * k]; for (let i = 1; i <= n; i++) { const k = i / n, q = between(L(a0, a1, k), L(b0, b1, k), L(c0, c1, k), L(d0, d1, k)); if (q.d < near) return { ...q, k }; } return null; }
  /** His blow: against my blade, my shield, or me. */
  theirs(f, dt) {
    if (!f.strike?.phase || f.struck || !f.arm.r) return; const H = this.hero, d0 = f.was.tip, d1 = f.tip, v = d1.clone().sub(d0).divideScalar(Math.max(dt, 1e-3)), light = this.shard ? f.weapon.glow : null; if (v.length() > 90 || v.length() < (f.strike.S.thrust ? 0.7 : 2.2)) return; // a thrust is slow and still goes in
    if (H.W && H.main?.ok && H.a) { const q = this.cross(f.was.grip, d0, f.grip, d1, H.a0 || H.a, H.b0 || H.b, H.a, H.b, CLASH); if (q && q.s > 0.12) { const hard = clamp(v.length() / 9, 0.3, 1), at = new V3(...q.x); this.stats.blocks++; H.swing.bounce(0.2, 0.05); H.swing.w.addScaledVector(H.dir.clone().cross(v.clone().normalize()), 3 * hard); this.bind(f); f.blocked(hard); H.breath.effort(0.05); this.clash(at, v.clone().negate().normalize(), hard, light); this.crowd(0.5); return; } }
    for (const k of [0.33, 0.67, 1]) {
      const g = f.was.grip.clone().lerp(f.grip, k), t = d0.clone().lerp(d1, k);
      if (H.shield?.visible && H.shieldN) { // the blade has to run into the board itself: over the rim or below it, it gets through
        const c = H.shield.position, n = H.shieldN, a = g.clone().sub(c), b = t.clone().sub(c), da = a.dot(n), db = b.dot(n); if (da > 0 && db < 0.06) { const p = a.lerp(b, clamp((da - 0.03) / Math.max(1e-6, da - db), 0, 1)), up = p.dot(H.shieldU), side = p.addScaledVector(n, -p.dot(n)).addScaledVector(H.shieldU, -up).length(); if ((side / 0.29) ** 2 + (up / 0.46) ** 2 < 1) { const hard = clamp(v.length() / 9, 0.3, 1), at = c.clone().add(p).addScaledVector(H.shieldU, up); this.stats.blocks++; f.blocked(hard * 0.8); f.boards = (f.boards || 0) + 1; this.splinter(f, at, n, hard); this.gore.sparks(at, n, 8); this.play('shield', at, { gain: 0.9 }); this.app.input.pulse(0.9, 110, 'menu'); this.crowd(0.5); return; } }
      }
    }
    // Me: from the hilt outward, the first thing the blade runs into
    const head = this.eye, q = this.cross(f.was.grip, d0, f.grip, d1, head, head, head, head, 0.135); let hit = null; if (q) hit = { head: true, name: 'head', world: new V3(...q.x), kind: KIND.PLATE }; else for (const part of f.W.parts) for (const l of part.kind === 'point' ? [part.to] : [0.95, 0.7, 0.45, 0.2].map((k) => part.from + (part.to - part.from) * k)) { const k = l / f.W.length, a = f.was.grip.clone().lerp(d0, k), b = f.grip.clone().lerp(d1, k), h = H.body.trace(a, b); if (h) { hit = { ...h, part, world: H.body.toWorld(h.bone, h.rest) }; break; } } if (!hit) return; f.struck = true; this.hurt(f, hit, v);
  }
  /** Wood does not last for ever: every blow it takes tells, and in the end it splits. */
  splinter(f, at, n, hard) { const H = this.hero, was = H.board; H.board -= 0.03 + 0.05 * hard * f.W.heft; this.gore.burst(at, n, 5 + Math.round(6 * hard), [0.42, 0.28, 0.16], [0, 0, 0], 0.05); if (H.board <= 0) { this.gore.burst(at, n, 46, [0.42, 0.28, 0.16], [0, 0, 0], 0.3); H.C.root.remove(H.shield); H.shield = null; this.play('shield', at, { gain: 1, rate: 0.7 }); this.app.input.pulse(1, 260, 'menu'); this.tell('Your shield is split. Parry with the blade!', 3, '#ff9a8a'); this.crowd(1.4); } else if (was > 0.35 && H.board <= 0.35) this.tell('Your shield is splitting!', 2.5, '#ffcf8a'); }
  hurt(f, h, v) {
    f.boards = 0; const H = this.hero, real = this.save.rules === 'real', L = f.L, part = h.part || f.W.parts[0], n = h.head ? v.clone().negate().normalize() : H.body.dirWorld(h.bone, h.normal), speed = clamp(v.length(), 5, 11); this.stats.taken++; this.hurtAt = this.t; H.breath.effort(0.14); if (h.head || /head|neck/.test(h.name)) { this.daze = 1; this.app.sound.ringing(0.02, 2.8); } const s = this.look, side = [clamp((h.world.x - this.eye.x) * -s.z + (h.world.z - this.eye.z) * s.x, -1, 1) * 3, clamp((h.world.y - this.eye.y) * 1.5, -1, 1)]; this.app.input.pulse(1, 160, 'main'); this.app.input.pulse(1, 160, 'menu');
    if (H.plate?.has(h.name)) { const r = H.plate.hit(h.name, f.W.heft * speed * speed * 0.5 * L.hurt); this.crackle(H, h, r, n, h.world, H.look, side); if (r.state !== 'shatter') f.stops(); if (r.state === 'shatter') this.tell(`Your ${SECTIONS[r.section].toLowerCase()} is gone. Guard it!`, 3, '#ff9a8a'); this.crowd(0.5); return; }
    const wound = H.wounds[h.name] || 0, b = blow({ heft: f.W.heft, part, speed, slide: 2, align: 0.95, kind: H.plate ? KIND.CLOTH : h.head ? KIND.PLATE : h.kind, bone: h.name, wound }), dmg = H.plate ? clamp(b.damage * 0.5 * L.hurt, 24, 60) : clamp(b.damage * 0.45 * L.hurt, 5, 34); H.health -= dmg; H.wounds[h.name] = Math.min(1, wound + b.cut * 0.6); this.vision.flash(RED, 0.45 + dmg / 90, side); if (!b.through) f.stops(); this.play('plate', h.world, { gain: 0.9 }); this.play('hurt', null, { gain: 0.65 }); this.crowd(0.8);
    if (!h.head) { this.mark(H.body, h, b, v, n, h.world); const arm = /arm|hand/.test(h.name), side1 = h.name.slice(-1); if (arm && b.sever && (real || H.health <= 0) && H.arm[side1] && Math.random() < 0.8) this.maim(side1); }
    if (H.health <= 0) this.die();
  }
  /** One of the player's own arms: nothing comes off, but it hangs there and will not fight any more. */
  maim(s) { const H = this.hero; H.arm[s] = false; H.body.o.sway = [0, 0]; H.health = Math.min(H.health, 50); this.play('hurt', null, { gain: 0.8 }); this.vision.flash([0.75, 0.8, 0.9], 1); H.fresh = true; if (!H.arm.l && !H.arm.r) H.health = 0; else { this.tell('Your arm is numb. Fight with the other one!', 4, '#cfd6e0'); if (H.W?.shield && H.shield) { this.root.remove(H.shield); H.shield = null; } } }
  die() { const H = this.hero; if (H.dead) return; H.dead = true; H.health = 0; this.slow = 0.9; this.play('hurt', null, { gain: 0.9, rate: 0.8 }); this.vision.flash(RED, 1); }

  /** My blade against them: their weapon, their shield, then plate, mail and flesh. */
  mine(live, dt) {
    const H = this.hero; if (!H.main?.ok || !H.dir || H.form < 1 || this.cool > 0) return;
    for (const f of live) {
      const c = f.body.at; if (Math.hypot(H.p.x - c.x, H.p.z - c.z) > H.W.length + 1.1) continue; if (H.speed > 1.8 && f.arm.r && !f.dropped && f.strike?.phase !== 1 && !H.touch.bound(f) && !(f.beaten > this.t)) { const q = this.cross(H.a0 || H.a, H.b0 || H.b, H.a, H.b, f.was.grip, f.was.tip, f.grip, f.tip, f.brain.state === 'parry' ? 0.12 + 0.04 * f.L.block : 0.06); if (q && q.t > 0.04) { const hard = clamp(H.speed / 9, 0.2, 1);
        // A sword that is only held there, and not set against the blow, is knocked aside, and the swing goes on
        if (f.brain.state !== 'parry' && f.brain.state !== 'riposte' && H.speed > 3.6 + 5 * f.L.block) { f.beaten = this.t + 0.3; f.knock(H.tipV, hard); H.swing.w.multiplyScalar(0.9); this.clash(new V3(...q.x), H.tipV.clone().normalize(), hard * 0.7, this.shard ? H.weapon.glow : null); }
        else {
        this.cool = 0.16; H.landed = true; this.stats.stopped = (this.stats.stopped || 0) + 1; H.swing.bounce(0.22, 0.08); this.bind(f); f.breath.effort(0.07); this.clash(new V3(...q.x), new V3(...q.y).sub(new V3(...q.x)).normalize().negate(), hard, this.shard ? H.weapon.glow : null); f.shake([0, -0.25 * hard]); if (f.brain.state === 'parry') f.brain.blocked(); return; } } }
      let best = null; for (const s of H.samples) {
        const old = s.was.clone().add(f.moved), sp = s.now.distanceTo(old) / Math.max(dt, 0.004); if (sp < 0.9) continue; if (f.shield && f.arm.l && !f.shield.loose && f.shield.normal) { const n = f.shield.normal, a = s.was.clone().sub(f.shield.position).dot(n), b = s.now.clone().sub(f.shield.position).dot(n); if (a > 0 && b <= 0.02) { const p = s.was.clone().lerp(s.now, clamp(a / (a - b || 1), 0, 1)).sub(f.shield.position); p.addScaledVector(n, -p.dot(n)); if (p.length() < (f.brain.state === 'parry' ? 0.44 : 0.36)) { this.stats.stopped = (this.stats.stopped || 0) + 1; this.cool = 0.2; H.landed = true; H.swing.bounce(0.25, 0.08); this.play('shield', s.now, { gain: 0.9 }); this.gore.sparks(s.now, n, 7); this.buzz(0.9, 90); f.shake([0, -0.3]); f.brain.blocked(); return; } } }
        const h = f.body.trace(old, s.now, best?.h); if (h && h !== best?.h) best = { h, s }; }
      best = this.neck(f, best) || best; if (!best) continue; const { h } = best, v = H.at(best.s.l).addScaledVector(f.moved, -1 / Math.max(dt, 0.004)); let s = best.s; if (s.part.kind === 'point' && Math.abs(v.dot(H.dir)) < 0.6 * v.length()) s = { l: s.l, part: H.W.parts.find((p) => p.kind === 'edge') || H.W.parts.find((p) => p.kind === 'blunt') || s.part }; // the last hand's breadth of a blade cuts too, when it is swung and not pushed
      const b = f.body, n = b.dirWorld(h.bone, h.normal), at = b.toWorld(h.bone, h.rest), k = meet(arr(v), arr(n), arr(H.dir), arr(H.edge), s.part.kind); if (k.speed < 1.2) continue; this.cool = 0.2; H.landed = true; this.stats.hits++; this.strikeFoe(f, h, { heft: H.W.heft * (H.both ? 1.15 : 1), part: s.part, l: s.l, ...k }, v, n, at); return;
    }
  }
  /** Head and neck are small and quick to miss between two frames, so the whole blade is followed past them, not just points on it. */
  neck(f, best) {
    const H = this.hero, D = f.body.data, I = D.index, up = new V3(0, 0.17, 0.02), was = f.moved, at = (v) => v.clone().sub(was); if (best && /head|neck/.test(best.h.name) && !f.plate) best = null; if (f.body.isOff(I.head, D.rest[I.head].clone().add(up))) return null;
    const n1 = f.body.bone('neck_01'), t1 = f.body.toWorld(I.head, D.rest[I.head].clone().add(up)), n0 = at(n1), t0 = at(t1), a0 = H.a0 || H.a, b0 = H.b0 || H.b, moved = Math.max(H.b.distanceTo(b0), H.a.distanceTo(a0)); if (moved < 0.004) return null; let q = this.cross(a0, b0, H.a, H.b, n0, t0, n1, t1, 0.115); if (!q && best && /clavicle|upperarm|spine_03/.test(best.h.name) && H.speed > 3) { const s = 0.055; q = this.cross(H.a, H.b, H.a.clone().addScaledVector(H.at(H.W.parry[0]), s), H.b.clone().addScaledVector(H.tipV, s), n1, t1, n1, t1, 0.10); if (q) q.k = 0; } /* over the shoulder on its way to the neck: that was meant for the neck */ if (!q || (best && best.h.t < q.k - 0.45 && !/clavicle|spine_03|head|neck/.test(best.h.name))) return null;
    const l = H.W.parry[0] + q.s * (H.W.length - H.W.parry[0]), part = H.W.parts.find((p) => l >= p.from && l <= p.to) || (l > H.W.length - 0.1 ? H.W.parts[0] : null); if (!part) return null; const low = q.t < 0.52, seg = new V3(...q.y), P = new V3(...q.x), go = H.at(l).normalize(); let h = null;
    // The spot on the skin (or steel) where it went in: feel for it along the way the blade is going
    for (const [dl, dh] of [[0, 0], [0.04, 0], [-0.04, 0], [0, 0.03], [0, -0.03], [0.08, 0], [-0.08, 0]]) { const m = seg.clone().addScaledVector(H.dir, dl).addScaledVector(UP, dh), g = f.body.trace(m.clone().addScaledVector(go, -0.3), m.addScaledVector(go, 0.05)); if (g && /head|neck|spine_03|clavicle/.test(g.name) && (!h || /head|neck/.test(g.name))) { h = g; if (/head|neck/.test(g.name)) break; } }
    if (!h) { const bone = low ? I.neck_01 : I.head, out = P.clone().sub(seg); if (out.length() < 0.01) out.copy(go).negate(); out.normalize(); h = { bone, rest: f.body.toRest(bone, seg.clone().addScaledVector(out, low ? 0.06 : 0.10)), normal: f.body.dirRest(bone, out), kind: f.plate ? KIND.SKIN : low ? KIND.MAIL : KIND.PLATE, who: f.body }; }
    return { h: { ...h, t: q.k, name: low ? 'neck_01' : 'head' }, s: { part, l } };
  }
  strikeFoe(f, h, k, v, n, at, arrow = false) {
    const H = this.hero, dir = v.clone().normalize(), real = this.save.rules === 'real', top = /head|neck/.test(h.name), edge = k.part.kind === 'edge'; f.brain.wait = Math.min(f.brain.wait, 0.8);
    if (f.plate?.has(h.name) && !f.kneels) { const hard = k.heft * k.speed * k.speed * 0.5 * (0.45 + 0.55 * k.align), r = f.plate.hit(h.name, hard); H.swing.bounce(0.18, 0.07); if (!arrow && r.state !== 'shatter') { H.touch.body(f.body, h.bone, h.rest, h.normal, k.l); H.settle(); } this.crackle(f, h, r, n, at, f.shard.look); if (r.state === 'shatter' && r.section === 'helm') this.tell('His helm has burst. Now the neck!', 2.6, '#ffd98a'); f.flinch(dir, r.state === 'shatter' ? 0.7 : clamp(hard / 130, 0.05, 0.26), h.name); this.buzz(clamp(0.4 + hard / 70, 0, 1), r.state === 'shatter' ? 200 : 80); this.crowd(r.state === 'shatter' ? 1.6 : 0.35); return; }
    const wound = f.wounds[h.name] || 0, kind = f.plate ? Math.min(h.kind, KIND.CLOTH) : h.kind, b = blow({ ...k, kind, bone: h.name, wound }), bare = !!f.plate && !arrow && H.id === 'shard' && k.speed > 2; f.wounds[h.name] = Math.min(1, wound + b.cut * 0.55);
    if (bare) { b.through = true; b.cut = Math.max(b.cut, top ? 1 : 0.7); if (top) b.neck = true; else if (/arm|hand|thigh|calf|foot/.test(h.name) && edge) b.sever = true; } // nothing a titan blade meets under broken plate can stop it
    if (h.name === 'neck_01' && kind === KIND.PLATE && edge && b.hard > 24 && f.body.strip(['gorget'])) { this.gore.burst(at, n, 7, [0.6, 0.6, 0.64], [0.1, 0.08, 0.05], 0.06); this.tell('His collar is off. Again, at the neck!', 2.4, '#ffd98a'); }
    if (f.plate && !b.neck) b.damage = Math.min(b.damage, 62); this.mark(f.body, h, b, v, n, at); f.health -= b.damage; if (kind === KIND.PLATE && !b.through) { if (!arrow) { H.swing.bounce(0.18, 0.07); H.touch.body(f.body, h.bone, h.rest, h.normal, k.l); H.settle(); } this.gore.sparks(at, n, 6 + Math.round(b.dent * 16)); this.play('plate', at, { gain: 0.5 + b.dent * 0.5 }); }
    else { if (!arrow) { H.swing.drag(b.neck ? 0.85 : 0.6); this.slicing = 0.4; } this.ails(f, h.name, b); this.breaks(at, { gain: 0.6 + 0.4 * Math.min(1, b.cut) }); if (b.damage > 9 && !b.neck && Math.random() < 0.7) this.play('pain', f.head, { gain: 0.8, rate: 0.82 + Math.random() * 0.1 }); }
    f.body.material.uniforms.uFlash.value = real ? 0 : 0.8; this.buzz(clamp(0.35 + b.hard / 60, 0, 1), 60 + b.stagger * 80); if (!f.dead) f.flinch(dir, clamp(b.stagger, 0.05, 1), h.name); this.crowd(clamp(b.damage / 25, 0, 1.6));
    const end = f.kneels && (top || /spine|clavicle/.test(h.name)), core = bare && /spine/.test(h.name) && k.speed > 5, fatal = f.health <= 0 || end || (real && (b.neck || core)); // through the spine or the neck: that is the end of anybody
    if (top && !arrow && edge && (b.neck || (fatal && k.speed > 3)) && (real || fatal)) { if (this.chop(f, f.body.data.index.neck_01, h.name === 'neck_01' ? h.rest : f.body.data.rest[f.body.data.index.neck_01].clone().lerp(f.body.data.rest[f.body.data.index.head], 0.6), v)) { this.slay(f, dir, 'behead'); return; } }
    if (b.sever && !top && (real || fatal)) { if (!/thigh|calf|foot/.test(h.name) || fatal) this.chop(f, h.bone, h.rest, v); } if (fatal) this.slay(f, dir);
  }
  /** Beaten: he goes down on his knees and waits. You may end it, or leave him there. */
  kneel(f) { if (f.dead) return; f.health = Math.max(0, f.health); f.kill(new V3(f.forward[0], 0, f.forward[1]), 'kneel'); this.stats.kills = (this.stats.kills || 0) + 1; this.crowd(2.2); if (!this.foes.some((o) => !o.dead)) this.tell('He is beaten.', 3, '#ffd98a'); }
  /** A crack does not end with the blow: legs give, arms sink, and he goes on crumbling. */
  ails(f, name, b) { if (b.cut < 0.06) return; const s = name.slice(-1), k = Math.min(1, b.cut); if (/thigh|calf|foot/.test(name)) f.limp[s] = Math.min(1, f.limp[s] + 0.35 + 0.6 * k); else if (/arm|hand|clavicle/.test(name) && s === 'r') f.weak = Math.min(1, f.weak + 0.3 + 0.5 * k); if (this.save.rules === 'real') f.bleed = Math.min(5, f.bleed + 0.4 + 1.3 * k); }
  chop(f, bone, rest, v) {
    const cut = f.body.sever(bone, rest); if (!cut) return null; this.root.add(cut.group); const name = f.body.data.bones[bone].name, head = /neck|head/.test(name), fast = clamp(v.length(), 3, 12), go = v.clone().normalize(), up = f.body.dirWorld(bone, cut.cut.n), out = go.clone().multiplyScalar(head ? 0.55 + 0.13 * fast : 1.3), spin = new V3(Math.random() * 8 - 4, 3, Math.random() * 8 - 4);
    if (head) { out.y = 1.15 + 0.10 * fast + Math.max(0, go.y); spin.copy(UP).cross(go); if (spin.length() < 0.2) spin.set(1, 0, 0); spin.normalize().multiplyScalar(3.5 + 0.55 * fast).add(new V3(0, (Math.random() - 0.5) * 5, 0)); } else out.y = 1.4; // the blade takes the head along: it goes the way of the cut and turns over its own edge
    this.gore.toss(cut.group, cut.from, cut.tip, out, spin, { r: head ? 0.1 : 0.055, land: (l) => { this.breaks(l.p, { gain: 0.8, rate: 0.85 }); this.gore.crumble(l.p, UP, 7, 1.2); } }); this.gore.crumble(cut.from, go.clone().add(up.multiplyScalar(0.5)), head ? 34 : 24, 2.4, 1.3); this.crowd(2); this.breaks(cut.from, { gain: 1, rate: 0.8, must: true });
    const s = name.slice(-1); if (/arm|hand|clavicle/.test(name)) { f.arm[s] = false; if (s === 'r') { f.drop('weapon', out.clone().multiplyScalar(0.4)); f.strike = null; } else if (f.shield) f.drop('shield'); f.health -= 32; this.play('pain', f.head, { gain: 0.9, rate: 0.8 }); f.brain.stun = 1.4; f.brain.state = 'stunned'; if (!f.arm.r) this.kneel(f); } return cut;
  }
  /** how: see Foe.kill. */
  slay(f, dir, how = 'fall') { if (f.kneels) { f.finish(dir); if (this.after) this.after.t = Math.max(this.after.t, 4.5); return; } if (f.dead) return; f.health = 0; if (how !== 'behead') this.play('death', f.head, { gain: 1, rate: 0.88 }); f.kill(dir, how); if (!this.foes.some((o) => !o.dead)) this.slow = how === 'behead' ? 1.3 : 0.9; this.crowd(2.4); this.stats.kills = (this.stats.kills || 0) + 1; }

  /** Enchanted plate that was hit: the cracks spread further with every blow, until the piece bursts. who: a Foe or the Hero. */
  crackle(who, h, r, n, at, look, side = null) {
    const { gore } = this, more = 1 - r.left, mine = who === this.hero, body = who.body; if (r.state === 'glance') { gore.sparks(at, n, 8); this.play('plate', at, { gain: 0.5 }); if (mine) this.vision.flash(PALE, 0.15, side); return; }
    if (r.state === 'shatter') { body.strip(PIECES[r.section]); gore.burst(at, n, 34, look.steel, EMBER, 0.13); this.play('shatter', at, { gain: 1, must: true }); this.stats.burst += mine ? 0 : 1; if (mine) this.vision.flash(PALE, 0.95, side); return; }
    gore.sparks(at, n, 14); gore.burst(at, n, 2 + Math.round(9 * more), look.steel, EMBER, 0.05, false); this.play('plate', at, { gain: 0.7 }); this.play('crack', at, { gain: 0.4 + more * 0.6, rate: 1.15 - more * 0.3 }); if (h.rest) { body.paint(4, h.rest, UP, h.normal.clone().negate(), new V3(0, -1, 0), [0.09 + 0.22 * more, 0.34 + 0.50 * more], 0, Math.random() * 40); } if (mine) this.vision.flash(PALE, 0.3 + 0.4 * more, side);
  }
  /** Stone giving way: a deep crack, and rubble behind it. */
  breaks(at, { gain = 1, rate = 1, must = false } = {}) { this.play('crack', at, { gain, rate: rate * 0.72, must }); this.play('dig', at, { gain: gain * 0.8, rate: rate * 0.9 }); }
  /** What the blow leaves behind on steel, cloth and stone. */
  mark(body, h, b, v, n, at) {
    const into = h.normal.clone().negate(), along = body.dirRest(h.bone, this.hero.dir && body !== this.hero.body ? this.hero.dir : UP), down = body.dirRest(h.bone, new V3(0, -1, 0)), seed = Math.random() * 90; if (b.dent > 0.04) body.paint(0, h.rest, along, into, down, [0.02 + 0.05 * b.dent, 0.008 + 0.010 * b.dent, 0.03 + 0.05 * b.dent, 0.25 + 0.75 * b.dent], 0, seed);
    if (b.through || b.cut > 0.05) { const c = Math.min(1, b.cut); body.paint(1, h.rest, along, into, down, [0.03 + 0.07 * c, 0.004 + 0.010 * c], 0, seed); if (body !== this.hero.body) this.gore.crumble(at, n.clone().addScaledVector(v.clone().normalize(), 0.5).normalize(), Math.round(5 + 13 * c), 1.4 + 1.2 * c); }
  }
  /** An arrow in the air. */
  arrow(a, from, to) {
    for (const f of this.foes) { if (f.dead || Math.hypot(to.x - f.body.at.x, to.z - f.body.at.z) > 1.6) continue; const h = f.body.trace(from, to); if (!h) continue; const n = f.body.dirWorld(h.bone, h.normal), at = f.body.toWorld(h.bone, h.rest), sp = a.v.length(); this.stats.hits++; const before = f.health; this.strikeFoe(f, h, { heft: ARROW.heft, part: ARROW.parts[0], speed: sp, slide: 0, align: clamp(-a.v.clone().normalize().dot(n) * 1.3, 0.2, 1) }, a.v, n, at, true); if (before - f.health > 6) { const bone = f.body.bones[h.bone]; a.o.position.copy(at).addScaledVector(a.v.clone().normalize(), -ARROW.length + 0.09); a.o.quaternion.setFromUnitVectors(UP, a.v.clone().normalize()); a.o.updateMatrixWorld(); hang(bone, a.o, this.root); } else { a.o.visible = false; this.gore.sparks(at, n, 6); } this.play('stick', at, { gain: 0.9 }); return true; } return false;
  }
}
/** Hangs something on a bone without moving it. */
function hang(bone, o, root) { root.updateMatrixWorld(true); bone.attach(o); }
const pick2 = (r, a) => a[r.hits % a.length];

function orb() { const m = new THREE.Mesh(new THREE.SphereGeometry(0.085, 32, 20), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: { value: 0 } }, vertexShader: 'varying vec3 vN, vV; void main() { vec4 w = modelMatrix * vec4( position, 1.0 ); vN = normalize( mat3( modelMatrix ) * normal ); vV = normalize( cameraPosition - w.xyz ); gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: 'varying vec3 vN, vV; uniform float uT; void main() { float f = 1.0 - abs( dot( normalize( vN ), normalize( vV ) ) ); float s = 0.5 + 0.5 * sin( uT * 2.4 + vN.y * 9.0 + sin( vN.x * 7.0 + uT ) * 2.0 ); vec3 c = mix( vec3( 1.0, 0.78, 0.36 ), vec3( 1.0, 0.97, 0.86 ), pow( 1.0 - f, 2.0 ) + 0.25 * s ); gl_FragColor = vec4( c, 0.55 + 0.45 * pow( 1.0 - f, 1.5 ) + 0.4 * pow( f, 4.0 ) ); }' })); m.renderOrder = 20; m.visible = false; return m; }
function ring() { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: { value: 0 }, uA: { value: 1 } }, vertexShader: 'varying vec2 v; void main() { v = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }', fragmentShader: 'varying vec2 v; uniform float uT, uA; void main() { float r = length( v ); float a = smoothstep( 0.10, 0.0, abs( r - 0.82 ) ) + 0.25 * smoothstep( 0.82, 0.3, r ) * ( 0.6 + 0.4 * sin( uT * 2.0 ) ); if ( r > 1.0 ) discard; gl_FragColor = vec4( 1.0, 0.80, 0.40, a * uA ); }' })); m.renderOrder = 4; m.visible = false; return m; }
