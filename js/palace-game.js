// The Endless Palace: the story, side quests, spells, the dragon, gold and what is remembered between visits.
import * as THREE from 'three';
import { dist } from './geom.js';
import { Beam, Label, SPELLS, Wand } from './magic.js';
import { COLOURS, Dragon, STAGES } from './dragon.js';
import * as LOOK from './palace-look.js';
import { CAST } from './palace-cast.js';
import { ASKERS, ERRANDS, FEATHERS, GROWS, POTIONS, SHOP, SIDE, STORY, WHO, WRITERS } from './palace-data.js';
import { Alchemy, HEARTS, nameOf, Plinth, Potting, Satchel, Wrist } from './palace-craft.js';
import { TILT, Hands } from './palace-hands.js';
import { INGREDIENTS, Props, Shield } from './palace-props.js';
import { KINDS } from './palace-steps.js';
import { crown } from './people.js';
import { Siege } from './palace-siege.js';
import { Stage } from './stage.js';

const WAND_TILT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 4), WAND_IN = [-0.012, -0.012, -0.022];
const KEY = 'palace.save', pick = (a) => a[Math.floor(Math.random() * a.length)], fresh = () => ({ v: 2, wand: false, lit: false, dim: false, bag: {}, known: [], orders: [], pots: [], told: 0, tonic: 0, chapter: 0, step: 0, side: null, done: [], spells: [], awake: [], gold: 0, feathers: 0, dragon: null, crown: 0, items: {}, errands: 0, time: 0, lean: 0, siege: { best: 0, hall: 0, runs: 0 } });
const EXTRA = ['keeper', 'queen', 'dragon', 'wooden_candlestick', 'vintage_pocket_watch', 'concrete_cat_statue', 'hollow'], ALONE = ['wand', 'go', 'wake', 'grey', 'read', 'choose', 'riddle'];
export const load = () => { try { const s = JSON.parse(localStorage.getItem(KEY)); if (s?.v === 2) return { ...fresh(), ...s }; if (s?.v === 1) return older(s); } catch { /* start again */ } return fresh(); };
/** A story begun before things could be held: the chapter starts over, everything else stays. */
export const older = (s) => { const chapter = s.dragon && s.chapter === 3 ? 4 : s.chapter, halls = STORY.slice(0, Math.min(9, chapter)).map((c) => c.hall); return { ...fresh(), ...s, v: 2, chapter, step: 0, side: null, lit: chapter > 0, awake: [...new Set([...s.awake.filter((k) => k !== STORY[chapter]?.hall || chapter > 8), ...halls])], known: chapter > 3 ? ['broth'] : [], bag: chapter > 0 ? { gold: 1, red: 1, blue: 1 } : {} }; };
/** The sounds of each hall: loops, and a clock. */
const ROOMS = { throne: { hearth: 0.3 }, library: { hearth: 0.5, clock: 1 }, garden: { garden: 0.8 }, kitchen: { stew: 0.55, hearth: 0.45 }, observatory: { night: 0.8 }, ballroom: { hearth: 0.25 }, armoury: { hearth: 0.55 }, treasury: { wind: 0.25 }, gallery: { wind: 0.3, clock: 1 } };
let bright = false; /* The Siege is in full colour */ const greyness = (s, look) => (bright ? 0 : !s.lit ? 1 : s.dim && look === 'throne' ? 0.55 : 0), box = new THREE.Box3(), lying = new THREE.Quaternion();
/** 0 to 3, and how far along to the next. */
export const stageOf = (grow) => { const at = [0, 5, 11, 18]; let k = 0; while (k < 3 && grow >= at[k + 1]) k++; return { k, part: k < 3 ? (grow - at[k]) / (at[k + 1] - at[k]) : 1, left: k < 3 ? at[k + 1] - grow : 0 }; };

export class Game {
  constructor(app) {
    this.id = 'palace'; this.name = 'the palace'; this.title = 'Endless Palace'; this.app = app; this.fog = null; this.needsModels = true; this.save = load(); this.halls = LOOK.HALLS; this.clock = 0; this.step = null; this.queue = []; this.spell = 'light'; this.energy = 1; this.hearts = 5; this.waking = []; this.fade = 0; this.fadeTo = 0; this.cast = {}; this.voices = {}; this.found = []; this.scatterAt = 6; this.idle = 0;
    const S = this.stage = new Stage(app, { ...LOOK, EXTRA }, { first: (room) => this.firstLook(room), choose: (id, e) => this.nextLook(id, e), asleep: (look) => greyness(this.save, look) }, { spell: true, voices: true }); this.world = S.halls;
    this.wandLight = new Beam(); this.king2 = new Beam(); this.hud = new Label(); this.shield = new Shield(); this.veil = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffe0a0, transparent: true, opacity: 0, depthTest: false, side: THREE.BackSide, fog: false })); this.veil.renderOrder = 860; this.veil.visible = false; S.set.add(this.king2.mesh, this.hud.mesh, this.shield.mesh, this.veil);
    this.wand = null; this.herbAt = {}; this.benchAt = {}; app.input.apart = 'wand'; app.input.fingers = true; this.siege = null; this.hands = new Hands(this); this.satchel = new Satchel(this); this.wrist = new Wrist(this); this.holder = new THREE.Group(); this.extras = [this.holder, ...S.cards]; app.sound.ambience(0); app.sound.record(true, 'palace');
  }

  // ---------- what the app asks ----------

  get loaded() { return this.stage.loaded; }
  get chapter() { return STORY[this.save.chapter]; }
  get summary() { if (this.siege) return `The Siege\nHall ${this.siege.hall}   ${this.siege.score} points\nBest: ${this.save.siege?.best || 0}`; const s = this.save, side = SIDE.find((k) => k.id === s.side?.id); return `${side ? `Side quest: ${side.name}` : this.chapter ? `Chapter ${s.chapter + 1}: ${this.chapter.name}` : 'The palace is awake'}\n${this.step?.step?.text || (this.step ? 'Follow the golden sparks.' : 'Look for a letter.')}\nGold ${s.gold}   Halls ${s.awake.length} of 9   Feathers ${s.feathers} of ${FEATHERS}${s.dragon ? `\n${s.dragon.name}: ${STAGES[stageOf(s.dragon.grow).k][0]}` : ''}`; }
  setDetail(n) { this.detail = n; }
  fresh() {}
  resume() { if (this.siege) return; this.stage.speech.clear(); if (this.step?.constructor === KINDS.talk) { this.step.dispose(); this.step = null; } }
  buttons(b) { if (this.siege) return [b('End the siege', () => { this.endSiege(); this.app.go('ready'); }), b(`Hand angle: ${this.save.lean || 0}`, () => this.tiltOn())]; return [b('Quest log', () => this.app.go('log')), b('Merchant', () => this.app.go('shop'))]; }
  dispose() { this.app.sound.record(false); this.app.input.apart = false; this.app.input.fingers = false; this.siege?.dispose(); bright = false; this.step?.dispose(); this.hands.dispose(); for (const a of Object.values(this.cast)) a.dispose(); this.stage.dispose(); }
  tell(...a) { this.stage.tell(...a); }
  /** Some hold their controllers steeper than others. */
  tiltOn() { const at = [0, 10, 20, 30, -30, -20, -10], k = at.indexOf(this.save.lean || 0); this.save.lean = at[(k + 1) % at.length]; this.hands.leanBy(this.save.lean); this.keep(); this.app.dirty = true; }
  /** The fast way to play: waves of monsters, blessings and bosses. The story waits meanwhile. */
  startSiege() { this.endSiege(); this.step?.dispose(); this.step = null; this.asking = false; this.going = null; this.fadeTo = 0; this.clearUp(); this.stage.board.close(); this.stage.speech.clear(); this.stage.beam.hide(); this.king2.hide(); for (const a of Object.values(this.cast)) a.hide?.(false); bright = true; for (const e of this.stage.halls.rooms.values()) e.air.grey = 0; this.siege = this.fighting = new Siege(this); this.stage.adopt(this.siege.root); }
  endSiege() { if (!this.siege) return; this.siege.dispose(); this.siege = this.fighting = null; this.asking = false; this.going = null; this.fadeTo = 0; bright = false; this.stage.board.close(); this.hold = this.clock + 1.5; }
  keep() { try { localStorage.setItem(KEY, JSON.stringify(this.save)); } catch { /* the story still works, it just will not be remembered */ } }

  screen(s, b, { map, home }) {
    const { app, save } = this, back = () => app.play();
    if (s.name === 'ready') {
      const pct = Math.round(this.stage.part * 100), begun = save.wand, best = save.siege?.best, wait = b(`Building the palace: ${pct}%`, () => {}); return { title: 'Endless Palace', text: `THE SIEGE: portals open in your walls. Throw fire with both hands, tear shields away, fling monsters into each other, and pick a new power after every hall.${best ? ` Best: ${best} points, hall ${save.siege.hall}.` : ''}\nTHE STORY: a quiet adventure with quests, potions and a dragon.${begun && this.chapter ? ` You are in chapter ${save.chapter + 1} of ${STORY.length}.` : ''}\nTrigger: fire. Grip: grab or shield. Or put the controllers down and use your bare hands: pinch, fist, flat palm.\nNever run or lunge. B or Y, or both hands over your eyes: real room.`, map,
        buttons: [...(this.loaded ? [this.siege ? b('Back to the siege', back, 'main') : b('The Siege', () => { this.startSiege(); back(); }, 'main'), b(begun ? 'Continue the story' : 'The story', () => { this.endSiege(); back(); })] : [wait]), b(`Hand angle: ${save.lean || 0}`, () => this.tiltOn()), b('Merchant', () => app.go('shop')), ...(begun ? [b('Start the story over', () => app.go('over'))] : []), b('Back', home)] };
    }
    if (s.name === 'over') return { title: 'Start over?', text: 'This forgets your story, your dragon and your gold. It cannot be undone.', buttons: [b('Keep my palace', () => app.go('ready'), 'main'), b('Start over', () => { this.reset(); app.go('ready'); }, 'danger')] };
    if (s.name === 'log') {
      const open = SIDE.filter((k) => k.after <= save.chapter && !save.done.includes(k.id)), next = SIDE.find((k) => k.after > save.chapter); return { title: 'Quest log', text: `${this.chapter ? `Story: chapter ${save.chapter + 1} of ${STORY.length}, ${this.chapter.name}` : 'Story: finished'}\nSide quests done: ${save.done.length} of ${SIDE.length}\nErrands done: ${save.errands}\nGolden feathers: ${save.feathers} of ${FEATHERS}\n${open.length ? 'Pick what to do now:' : next ? 'New letters arrive as the story goes on.' : ''}`,
        buttons: [b(this.chapter ? `Story: ${this.chapter.name}` : 'An errand', () => { this.pursue(null); back(); }, 'main'), ...open.slice(0, 7).map((k) => b(k.name, () => { this.pursue(k.id); back(); })), b('Back to the palace', back)] };
    }
    if (s.name === 'shop') return { title: `Merchant   ${save.gold} gold`, text: SHOP.map((i) => `${i.name}: ${i.line}`).join('\n'), buttons: [...SHOP.map((i) => { const n = save.items[i.id] || 0, sold = i.max && n >= i.max, no = (i.id === 'treat' || i.id === 'crownhat') && !save.dragon; return b(sold ? `${i.name}: sold out` : no ? `${i.name}: needs a dragon` : `${i.name}: ${i.cost}`, () => { if (sold || no) return; if (save.gold < i.cost) return app.say(`That costs ${i.cost} gold. You have ${save.gold}.`, 'info', 3000); save.gold -= i.cost; if (i.id === 'treat') this.bag('plum'); else if (i.id === 'crate') for (let k = 0; k < 4; k++) this.bag(pick(Object.keys(INGREDIENTS))); else save.items[i.id] = n + 1; this.wear(); this.keep(); app.sound.play('coin'); app.say(`${i.name} bought.`); }, save.gold >= i.cost && !sold && !no ? 'main' : undefined); }), b('Back', () => app.go('ready'))] };
    return null;
  }
  reset() { this.step?.dispose(); this.step = null; this.clearUp(); this.herbAt = {}; this.stage.board.close(); this.stage.speech.clear(); this.save = fresh(); this.keep(); for (const a of Object.values(this.cast)) a.hide?.(false); if (this.dragon) this.dragon.group.visible = false; this.isFree = false; this.crowned = false; this.stage.halls.clear(); this.stage.ready = null; for (const f of [...this.found]) this.lose(f); }

  // ---------- which hall is where ----------

  hallName(k) { return LOOK.HALLS[k]?.name || 'next hall'; }
  get wanted() { const s = this.goal; return s && !ALONE.includes(s.do) ? this.hallOf() : s?.do === 'go' && s.hall !== 'any' ? s.hall : null; }
  hallOf() { const side = this.sideNow; const h = side ? side.hall : this.chapter?.hall; return h && h !== 'any' ? h : null; }
  get sideNow() { const s = this.save.side; return s ? s.errand ? s.errand : SIDE.find((k) => k.id === s.id) : null; }
  /** The step of the story, side quest or errand that comes next. */
  get goal() { const s = this.save, side = this.sideNow; if (side) return (side.steps || [side.step])[s.side.step] || null; return this.chapter?.steps[s.step] || null; }
  firstLook(room) { const need = this.hallOf() || pick(Object.keys(LOOK.HALLS)), here = this.app.here()?.id || this.app.house.rooms[0].id; if (room.id === here) return need; const taken = [need, ...[...this.stage.halls.rooms.values()].map((e) => e.look)], left = Object.keys(LOOK.HALLS).filter((k) => !taken.includes(k)); return pick(left.length ? left : Object.keys(LOOK.HALLS)); }
  nextLook(id, e) {
    const S = this.stage, looks = [...S.halls.rooms.values()].map((k) => k.look), want = this.step instanceof KINDS.go ? this.step.wants : null; if (id === S.room || (this.step && this.step.room === id && !(this.step instanceof KINDS.go))) return null; if (want && !looks.includes(want)) return want; if (e.look === want) return null;
    const left = Object.keys(LOOK.HALLS).filter((k) => !looks.includes(k)), awake = left.filter((k) => this.save.awake.includes(k)); return pick(awake.length && Math.random() < 0.6 ? awake : left.length ? left : Object.keys(LOOK.HALLS).filter((k) => k !== e.look));
  }
  travel(look) { this.stage.halls.order(this.stage.room, look); this.going = look; this.fadeTo = 0.25; this.stage.play('wake', null, { gain: 0.5, rate: 0.8 }); }
  /** A golden wave through a hall. all: through every hall. The colours come back behind it, if they were gone. */
  wake(look, grand, all = false) { const S = this.stage, { save } = this; if (all) save.lit = true; if (grand) save.dim = false; this.keep(); for (const e of S.halls.rooms.values()) if (all || e.look === look) { e.air.wake.set(S.p[0], 1.1, S.p[1], 0.02); this.waking.push(e.air); } S.play('wake', null, { gain: 1 }); S.play('fanfare', null, { gain: 0.5, delay: 0.9 }); S.play('choir', null, { gain: 0.35, delay: 0.4 }); S.sparks.emit(S.front(0.8, -0.3), 160, { colour: [1, 0.78, 0.35], speed: 1.8, size: 0.05, life: 1.8 }); this.app.input.pulse(0.8, 300); S.tell(grand ? 'The palace is awake.' : all ? 'The colours are back!' : `The heart of the ${this.hallName(look)} is beating again`, 5); this.party = grand ? this.clock + 14 : 0; if (this.dragon) this.dragon.joy = 4; }
  /** The Grey King takes some of the colour out of his hall. Every step against him brings it back. */
  sleep(look) { this.save.dim = true; this.keep(); void look; }
  /** The heart of a hall is back in its stand. */
  heart(hall) { const { save } = this; if (!save.awake.includes(hall)) save.awake.push(hall); this.wake(hall); this.herbAt = {}; const more = { kitchen: 'The alchemy stand is open.', garden: 'The potting bench is open.' }[hall]; if (more) this.later = { at: this.clock + 5, text: more }; }

  // ---------- things and where they are ----------

  /** Everything that can be carried: how it looks, how it is held, and what happens when it is let go. */
  thing(k) {
    const { props: P, stage: S, save } = this, o = { kind: k, title: nameOf(k), r: 0.06 }, stash = save.chapter > 0 ? () => this.bag(k) : undefined, low = (g, lie) => { lying.identity(); if (lie) lying.setFromEuler(new THREE.Euler(...lie)); g.quaternion.copy(lying); g.updateMatrixWorld(true); const y = -box.setFromObject(g).min.y; g.quaternion.identity(); return Math.max(0.004, y); };
    if (INGREDIENTS[k]) { const g = P.ingredient(k); return { ...o, g, half: g.userData.low, grip: k === 'green' || k === 'white' ? 'pinch' : 'round', stash, sound: { gold: 'clunk', white: 'glass', blue: 'clunk' }[k] || 'page' }; }
    if (POTIONS[k]) { const p = POTIONS[k]; return { ...o, g: P.flask(k, p.colour), half: 0.052, grip: 'round', sound: 'glass', stash, potion: p, held: (it, h, dt, t) => this.holdPotion(it, h, dt, t), let: (it, h) => this.letPotion(it, h) }; }
    const make = { plum: () => [P.plum(), null, 'pinch', 'Candied plum'], key: () => [P.key(), [-Math.PI / 2, 0, 0.6], 'pinch', 'A golden key', 'coin'], letter: () => [P.letter(), [-Math.PI / 2, 0, 0.2], 'pinch', 'A letter', 'page'], feather: () => [P.feather(), [-Math.PI / 2, 0, 0.7], 'pinch', 'Golden feather', 'sparkle'], egg: () => [P.egg(), null, 'round', 'A warm egg', 'clunk'], watch: () => [S.things.make('vintage_pocket_watch', 0.1), null, 'pinch', "Orsin's watch", 'tick'], cake: () => [P.cake(), null, 'round', 'Birthday Cake', 'page'], crown: () => { const g = new THREE.Group(), c = crown(null, { lit: S.lit }); g.add(c); g.userData.materials = []; c.traverse((m) => { if (m.material) g.userData.materials.push(m.material); }); return [g, null, 'round', 'The Crown of Hours', 'bell']; }, ruby: () => [P.gem([1, 0.08, 0.14]), [0, 0, 1.25], 'pinch', 'A ruby', 'glass'], heart: () => [P.heartstone('throne', HEARTS.throne), [0, 0, 1.35], 'round', 'A heartstone', 'glass'] }[k]();
    const [g, lie, grip, title, sound] = make; return { ...o, g, lie, grip, title, sound: sound || 'clunk', half: low(g, lie), r: k === 'egg' ? 0.1 : k === 'cake' ? 0.085 : k === 'crown' ? 0.09 : 0.06, stash };
  }
  herb(k) { const { g, ...o } = this.thing(k); void g; return o; }
  potion(k) { return this.thing(k); }
  /** Into the satchel. */
  bag(k, n = 1) { const { save } = this, S = this.stage; save.bag[k] = (save.bag[k] || 0) + n; this.keep(); S.play('page', this.satchel.at || null, { gain: 0.5, rate: 0.8 }); S.play('coin', null, { gain: 0.12, rate: 1.4 }); if (!(this.step instanceof KINDS.talk)) S.tell(`${nameOf(k)}  x${save.bag[k]}`, 1.8); this.hands.stocked = true; if (this.bench instanceof Alchemy) { this.bench.stock(); } }
  /** Makes sure that something the story needs is somewhere: in a hand, in this hall or in the satchel. */
  need(k) { const S = this.stage; if (this.hands.items.some((i) => i.kind === k && (i.state === 'held' || i.room === S.room)) || this.save.bag[k] > 0) return; this.save.bag[k] = 1; this.keep(); }
  /** Places where something can lie: real furniture first, then a plinth or the floor. [{ p: [x, y, z], stand }] */
  rest(n, { plinth = false, floor = false, min = 0.7, max = 3.6, apart = 0.34 } = {}) {
    const S = this.stage, out = [], far = (p) => dist([p[0], p[2]], S.p), taken = this.hands.items.filter((i) => i.state === 'rest').map((i) => i.p); if (!floor) for (const p of S.shelves()) { if (out.length >= n) break; if (far(p) < min || far(p) > max || [...out.map((o) => o.p), ...taken].some((q) => dist([q[0], q[2]], [p[0], p[2]]) < apart)) continue; out.push({ p }); }
    if (out.length < n) for (const q of S.spots(n - out.length, { gap: 0.36, min: Math.max(0.85, min), max: Math.min(3.2, max), apart: 0.5, avoid: out.map((o) => [o.p[0], o.p[2]]) })) { if (plinth) { const stand = new Plinth(this, q); out.push({ p: [q[0], stand.up, q[1]], stand }); } else out.push({ p: [q[0], 0, q[1]] }); } return out;
  }
  /** Puts something down somewhere in this hall. Returns it, with .stand when it needed one. */
  lay(k, where, more = {}) { const w = where || this.rest(1, { plinth: true })[0], o = this.thing(k), it = this.hands.add({ ...o, turn: Math.random() * 6.28, ...more, p: [w.p[0], w.p[1] + o.half, w.p[2]] }); it.stand = w.stand; return it; }
  /** The plinth where the egg lies, the same one for the whole of its adventure. */
  nestPlace() { const S = this.stage, n = this.nestAt; this.linger(null); if (!n || n.room !== S.room || n.look !== S.entry.look || dist(n.at, S.p) < 0.5) { const f = S.spots(6, { gap: 0.42, min: 0.95, max: 2 })[0]; this.nestAt = { room: S.room, look: S.entry.look, at: f }; } return new Plinth(this, this.nestAt.at, { high: 0.86 }); }
  /** Leaves a piece of furniture standing for as long as the player stays. */
  linger(st) { this.left?.dispose(); this.left = st; if (st) st.leftAt = this.clock; }
  clearUp() { this.linger(null); this.bench?.dispose(); this.bench = null; this.hands.clear(); this.satchel.fan = []; this.mouthSlot = null; this.found = []; }
  /** The table that belongs in this hall, made when it is needed. */
  table(kind) { const S = this.stage, key = `${S.room}:${S.entry.look}`; if (this.bench && this.bench.kind === kind && !this.bench.lost && this.bench.room === S.room) return this.bench; this.bench?.dispose(); this.bench = new { alchemy: Alchemy, potting: Potting }[kind](this, this.benchAt[key]); this.bench.kind = kind; this.benchAt[key] = { at: [this.bench.x, this.bench.z], yaw: this.bench.yaw }; return this.bench; }
  tables(dt, t) {
    const S = this.stage, { save } = this, look = S.entry.look, st = this.step, no = this.fighting || this.going || st instanceof KINDS.stars || st instanceof KINDS.path || st instanceof KINDS.mirrors, want = st?.table || (!no && save.awake.includes(look) && { kitchen: 'alchemy', garden: 'potting' }[look]) || null;
    if (this.bench && (this.bench.lost || this.bench.room !== S.room || (!want && no))) { this.bench.dispose(); this.bench = null; } if (S.room !== this.wasIn) { this.wasIn = S.room; this.cameIn = t; } if (want && !this.bench && (st?.table || t - this.cameIn > 1.2) && !this.asking) this.table(want); this.bench?.update(dt, t); if (this.bench) this.bench.group.visible = dist([this.bench.x, this.bench.z], S.p) > 0.24;
    if (this.left) { this.left.update(dt, t); if (this.left.lost || this.left.room !== S.room || (t - this.left.leftAt > 50 && !this.hands.items.some((i) => this.left.mine.includes(i) && i.state === 'rest'))) this.linger(null); }
    const d = this.dragon; if (d && !this.mouthSlot) this.mouthSlot = this.hands.place({ p: () => (d.group.visible ? d.mouth.toArray() : null), r: 0.16, title: save.dragon.name, line: 'Let go to feed', takes: (it) => ['plum', 'broth', 'hue', 'cake'].includes(it.kind), put: (it) => this.eat(it) });
    if (save.awake.includes('kitchen') && save.known.length && save.orders.length < 3 && t > (this.orderAt || (this.orderAt = t + 25))) { this.orderAt = t + 80 + Math.random() * 60; const free = ASKERS.filter(([w]) => !save.orders.some((o) => o.who === w)), [who] = pick(free), kind = pick(save.known); save.orders.push({ who, kind, gold: POTIONS[kind].worth + Math.floor(Math.random() * 12) }); this.keep(); if (!st || st instanceof KINDS.go) S.tell(`${who} would like some ${nameOf(kind)}. The kitchen pays.`, 4); this.bench?.read?.(); }
  }
  orderFor(kind) { return this.save.orders.find((o) => o.kind === kind); }
  deliver(kind, p) { const { save } = this, S = this.stage, o = this.orderFor(kind); if (!o) return; save.orders.splice(save.orders.indexOf(o), 1); save.sold = (save.sold || 0) + 1; S.sparks.emit(p, 90, { colour: POTIONS[kind].colour, speed: 0.7, v: [0, 0.9, 0] }); S.play('sparkle', p); this.reward({ gold: o.gold }); S.tell(ASKERS.find(([w]) => w === o.who)?.[1] || 'Delivered!', 5); this.keep(); }
  /** What the dragon does with what it is given. */
  eat(it) { const S = this.stage, k = it.kind, p = it.p; this.hands.remove(it); S.sparks.emit(p, 40, { colour: [1, 0.5, 0.6], speed: 0.5 }); this.gave = k; if (k === 'hue') { const keys = Object.keys(COLOURS); this.asking = true; S.ask({ title: 'Which colour?', options: keys.map((c) => COLOURS[c].name), size: 0.7, pick: (i) => { this.asking = false; this.save.dragon.colour = keys[i]; this.dragon.dye(keys[i]); this.dragon.joy = 3; S.play('chirp', null, { gain: 0.7 }); this.keep(); } }); return; } this.feed(); if (k === 'broth') this.feed(); if (k === 'broth') S.play('fire', p, { gain: 0.6 }); this.keep(); }

  // ---------- potions ----------

  holdPotion(it, h, dt, t) { const S = this.stage, m = [S.eye[0], S.eye[1] - 0.1, S.eye[2]], near = Math.hypot(...it.p.map((v, i) => v - m[i])) < 0.2; it.age = (it.age || 0) + dt; if (it.potion.how === 'drink' && it.age < 3.5) S.hint = { p: [it.p[0], it.p[1] + 0.14, it.p[2]], title: it.title, line: 'Bring it to your mouth to drink' }; else if (it.potion.how === 'toss' && this.fighting) S.hint = { p: [it.p[0], it.p[1] + 0.14, it.p[2]], title: it.title, line: 'Point at a shade and let go' }; it.sip = near ? (it.sip || 0) + dt : 0; if (it.sip > 0.45) this.drink(it); void h; void t; }
  drink(it) {
    const S = this.stage, k = it.kind, { save } = this; if (POTIONS[k].how !== 'drink') { if (!it.warned) { it.warned = true; S.tell('That one is not for drinking.', 3); } return; } this.hands.remove(it); S.play('bubble', null, { gain: 0.8, rate: 1.4 }); S.play('sparkle', null, { delay: 0.3 }); S.sparks.emit(S.front(0.5, -0.15), 90, { colour: POTIONS[k].colour, speed: 0.8 }); this.app.input.pulse(0.6, 200);
    if (k === 'tonic') { if (this.fighting) this.hearts = Math.min(this.maxHearts + 2, this.hearts + 2); else save.tonic = 2; S.tell(this.fighting ? 'Two hearts back!' : 'Two more hearts in your next duel.', 4); } if (k === 'ember') { this.ember = this.clock + 120; S.tell('Your fingers tingle. Every spell is much stronger.', 4); } if (k === 'sight') { this.sight = this.clock + 90; S.tell('Follow the blue sparks to hidden things.', 4); } if (k === 'fizz') { this.fizz = this.clock + 60; S.speech.squeak = 1.7; S.tell('Everything is funnier now. Go and talk to somebody.', 4); if (this.dragon) this.dragon.joy = 5; } this.keep();
  }
  letPotion(it, h) {
    const S = this.stage; if (it.kind !== 'mist' || !this.fighting?.foes) return false; const foes = this.fighting.foes.filter((f) => f.on); if (!foes.length) return false; const near = foes.map((f) => { const c = S.where(f.aim), v = c.map((x, i) => x - h.ray.o[i]); return [v.reduce((a, x, i) => a + x * h.ray.d[i], 0) / Math.hypot(...v), c]; }).sort((a, b) => b[0] - a[0])[0]; if (near[0] < 0.6) return false;
    it.state = 'float'; it.lay = false; it.go = 0; it.from = [...it.p]; it.float = (i, dt) => { i.go += dt * 2; const k = Math.min(1, i.go); i.p = i.p.map((v, j) => i.from[j] + (near[1][j] - i.from[j]) * k); i.p[1] += Math.sin(Math.PI * k) * 0.3; if (k >= 1) { this.hands.remove(i); S.play('glass', near[1], { rate: 0.7 }); S.play('grey', near[1], { gain: 0.4, rate: 1.7 }); for (const f of foes) { f.sh.ice = 9; f.charge = 0; S.sparks.emit(S.where(f.aim), 60, { colour: POTIONS.mist.colour, speed: 0.5, size: 0.1, life: 2 }); } S.tell('Fast asleep!', 2.5); } }; return true;
  }
  goalText() { const s = this.step; return s?.step?.text || (s instanceof KINDS.go ? s.any ? 'Walk to another hall. Follow the golden sparks.' : `Find the ${this.hallName(s.step.hall)}. Follow the golden sparks.` : s instanceof KINDS.talk ? 'Listen. Pull the trigger for the next line.' : s ? 'Look around you.' : 'Look for a letter.'); }

  // ---------- quests ----------

  pursue(id) { this.step?.dispose(); this.step = null; this.save.side = id ? { id, step: 0 } : this.chapter ? null : this.newErrand(); this.keep(); }
  newErrand() { const list = ERRANDS.filter((e) => e.name !== this.lastErrand), e = pick(list); this.lastErrand = e.name; return { errand: { ...e, steps: [e.step], gold: 30 + Math.floor(Math.random() * 25), end: 'Done!' }, step: 0 }; }
  start(step) { const S = this.stage; S.lines.set([]); this.step = new KINDS[step.do](this, step); }
  begin() {
    const S = this.stage, goal = this.goal; if (!goal) return; const need = this.hallOf(); if (this.save.step === 0 && !this.save.side && this.titled !== this.save.chapter) { this.titled = this.save.chapter; S.tell(`Chapter ${this.save.chapter + 1}: ${this.chapter.name}`, 4, '#ffd98a'); S.play('page', null, { gain: 0.5 }); this.hold = this.clock + 2.6; return; }
    if (need && !ALONE.includes(goal.do) && S.entry.look !== need) { this.detour = true; return this.start({ do: 'go', hall: need }); } this.detour = false; this.start(goal);
  }
  finished() {
    const { save } = this, st = this.step, S = this.stage; st.dispose(); this.step = null; if (st.step.learn && !save.known.includes(st.step.learn)) { save.known.push(st.step.learn); this.later = { at: this.clock + 1.5, text: `Recipe written down: ${nameOf(st.step.learn)}` }; } if (this.detour) { this.detour = false; return; } const r = st.step.reward; if (r) this.reward(r);
    if (save.side) { save.side.step++; const side = this.sideNow, n = (side.steps || [side.step]).length; if (save.side.step >= n) { save.side = null; if (side.id) save.done.push(side.id); else save.errands++; this.reward({ gold: side.gold, plums: side.plums }); S.play('fanfare', null, { gain: 0.35 }); S.tell(side.end || 'Done!', 6); this.hold = this.clock + 4; } }
    else if (++save.step >= this.chapter.steps.length) { save.step = 0; save.chapter++; this.hold = this.clock + 3; if (save.chapter >= STORY.length) S.tell('The story is finished, but the palace is not. Letters will keep coming.', 8); } this.keep();
  }
  reward({ gold = 0, grow = 0, plums = 0 }) { const { save } = this, S = this.stage; if (gold) { save.gold += gold; for (let i = 0; i < Math.min(5, 1 + gold / 20); i++) S.play('coin', null, { gain: 0.4, delay: 0.3 + i * 0.12 }); S.sparks.emit(S.front(0.8, 0.1), 40, { colour: [1, 0.75, 0.2], speed: 0.8, fall: 2.4, size: 0.04 }); this.later = { at: this.clock + 0.6, text: `+${gold} gold` }; } if (save.dragon) { save.dragon.grow += grow * 3; if (plums) this.bag('plum', plums); } }
  /** Lost a duel: nothing is lost but the round. */
  fail(text) { const S = this.stage; this.step.dispose(); this.step = null; S.tell(text, 5); S.play('grey', null, { gain: 0.8 }); this.fade = 0.9; this.veil.material.color.set(0x565b66); this.hold = this.clock + 4; }
  learn(spell) { const { save } = this; if (!save.spells.includes(spell)) save.spells.push(spell); if (['light', 'fire', 'frost'].includes(spell)) this.spell = spell; this.stage.tell(`You learned ${SPELLS[spell].name}`, 4, '#e6d4ff'); this.app.input.pulse(0.8, 200); this.keep(); }
  /** For testing: finishes whatever is being done right now. */
  skip() { if (this.step) this.step.over = true; }

  // ---------- people, dragon ----------

  actor(who) { return this.cast[who] = this.cast[who] || CAST[who](this); }
  voice(who) { return this.voices[who] = this.voices[who] || { id: who, ...WHO[who], at: () => { const a = this.cast[who === 'grey' && this.isFree ? 'aldric' : who]; return a?.on ? this.stage.ref(a.mouth()) : null; } }; }
  freed() { this.isFree = true; const k = this.actor('grey'), a = this.actor('aldric'), S = this.stage; k.hide(); this.voices.grey = { ...this.voice('grey'), id: 'aldric', name: 'Aldric', voice: 0.9 }; a.stand('arrive'); }
  hatch(at) { this.makeDragon(); this.dragon.p.set(...at); this.dragon.size = 0.05; this.dragon.joy = 3; }
  makeDragon() { if (this.dragon) return; const S = this.stage, d = this.dragon = new Dragon({ lit: S.lit, lib: S.lib }); S.set.add(d.group); d.dye(this.save.dragon.colour); d.p.set(S.p[0] + S.ahead[0] * 1.6, 1.8, S.p[1] + S.ahead[1] * 1.6); d.loading.then(() => { S.adopt(d.group); this.wear(); }); this.pet = S.add({ p: () => [d.p.x, d.p.y + 0.22 * d.size, d.p.z], r: 0.12, title: '', line: 'Pet', hold: 0.7, low: true, pet: true, keep: true, plain: true, colour: [1, 0.6, 0.75], run: () => { d.joy = 2.4; S.play('purr', [d.p.x, d.p.y, d.p.z], { rate: 1.5 - 0.4 * d.size }); S.sparks.emit([d.p.x, d.p.y + 0.3, d.p.z], 24, { colour: [1, 0.4, 0.6], speed: 0.4, size: 0.05, fall: -0.5 }); this.app.input.pulse(0.3, 200); } }); }
  wear() { if (!this.save.items.crownhat || !this.dragon?.ready || this.hat) return; const h = this.hat = crown(null, { lit: this.stage.lit }); h.scale.setScalar(0.62); h.position.set(0, 0.105, 0.01); this.dragon.b.head.add(h); this.stage.adopt(h); }
  feed() { const { save } = this; if (!save.dragon) return; const was = stageOf(save.dragon.grow).k; save.dragon.grow++; const now = stageOf(save.dragon.grow).k; if (this.dragon) { this.dragon.bite = 0.9; this.dragon.joy = 2; } this.stage.play('chirp', null, { gain: 0.5, rate: 1.25 - 0.2 * now }); if (now > was) this.later = { at: this.clock + 1.5, text: `${save.dragon.name} grew: ${STAGES[now][0]}!`, sound: 'roar' }; }
  moveDragon(dt, t) {
    const S = this.stage, { save } = this; if (!save.dragon) return; this.makeDragon(); const d = this.dragon; d.group.visible = d.ready && !!save.dragon; const g = stageOf(save.dragon.grow), size = STAGES[g.k][1] + (g.k < 3 ? (STAGES[g.k + 1][1] - STAGES[g.k][1]) * 0.6 * g.part : 0); this.pet.title = save.dragon.name; this.pet.r = 0.1 + 0.08 * size; this.pet.live = !this.fighting;
    if (!this.perchTo || t > this.perchTo || (this.sit && (S.room !== this.sit.room || dist([this.sit.p[0], this.sit.p[2]], S.p) > 3.6))) { this.sit = null; const list = S.house.furniture.filter((f) => f.room === S.room && f.height > 0.3 && f.height < 1.3).map((f) => { const c = f.points.reduce((a, p) => [a[0] + p[0] / f.points.length, a[1] + p[1] / f.points.length], [0, 0]); return { room: S.room, p: [c[0], f.height + 0.01, c[1]] }; }).filter((q) => { const L = dist([q.p[0], q.p[2]], S.p); return L > 0.8 && L < 3.2; }); if (list.length && !this.fighting && Math.random() < 0.55) this.sit = pick(list); this.perchTo = t + 9 + Math.random() * 12; }
    if (!this.hover || t > this.hoverTo || dist([this.hover[0], this.hover[2]], S.p) > 2.1 || dist([this.hover[0], this.hover[2]], S.p) < 0.75) { this.hoverTo = t + 4 + Math.random() * 4; let best = null; for (const a of [0.75, -0.75, 1.2, -1.2, 0.4, -0.4, 2, -2]) { const c = Math.cos(a), s = Math.sin(a), u = [S.ahead[0] * c - S.ahead[1] * s, S.ahead[0] * s + S.ahead[1] * c], k = [S.p[0] + u[0] * 1.35, S.p[1] + u[1] * 1.35], far = [S.p[0] + u[0] * 1.8, S.p[1] + u[1] * 1.8]; if (S.open(S.p, far) && (!best || Math.random() < 0.3)) best = k; } best = best || [S.p[0] + S.ahead[0], S.p[1] + S.ahead[1]]; this.hover = [best[0], Math.max(0.9, S.eye[1] - 0.25 + Math.random() * 0.25 - 0.3 * size), best[1]]; }
    const treat = this.hands.holding('plum') || this.hands.holding('cake') || this.hands.holding('broth') || this.hands.holding('hue'); if (treat && !this.fighting) { this.sit = null; const v = [treat.p[0] - S.p[0], treat.p[2] - S.p[1]], L = Math.hypot(...v) || 1; this.hover = [S.p[0] + v[0] / L * (L + 0.42), treat.p[1] - 0.12, S.p[1] + v[1] / L * (L + 0.42)]; this.hoverTo = t + 1; } const target = treat ? treat.p : S.best && S.best !== this.pet && S.targets.includes(S.best) ? S.where(S.best) : S.eye; d.update(dt, t, { goal: this.sit ? this.sit.p : this.hover, look: target, sit: !!this.sit, size }); if (!this.dragonLit || t > this.dragonLit) { this.dragonLit = t + 0.4; if (d.ready) S.shine(d.materials, [d.p.x, d.p.z], d.p.y, 1.1); } if (d.air > 0.5 && Math.floor(d.flap / 6.283) !== this.beat) { this.beat = Math.floor(d.flap / 6.283); S.play('flap', [d.p.x, d.p.y, d.p.z], { gain: 0.1 + 0.12 * size, rate: 1.5 - 0.5 * size }); }
    if (Math.random() < dt * 0.05 && !this.fighting) { S.play('chirp', [d.p.x, d.p.y, d.p.z], { gain: 0.4, rate: 1.3 - 0.35 * size }); d.joy = 1; }
    if (this.fighting) { this.breathAt = this.breathAt || t + 6; const foe = this.fighting.foes?.find((f) => f.on); if (foe && t > this.breathAt) { this.breathAt = t + 10 - 3 * size; d.bite = 0.9; this.breath = { until: t + 0.7, foe }; S.play('fire', [d.p.x, d.p.y, d.p.z]); S.play('roar', [d.p.x, d.p.y, d.p.z], { gain: 0.5, rate: 1.9 - 0.7 * size }); } if (this.breath && t < this.breath.until) { const m = d.mouth.toArray(), c = S.where(this.breath.foe.aim), v = c.map((k, i) => (k - m[i]) * 1.5); S.sparks.emit(m, 5, { colour: [1, 0.45, 0.1], v, speed: 0.25, size: 0.09, life: 0.6 }); this.fighting.hurt(this.breath.foe, dt * 1.3 * (0.6 + size)); } }
  }

  // ---------- things to find ----------

  lose(f) { this.hands.remove(f.it); f.it.stand?.dispose(); const i = this.found.indexOf(f); if (i >= 0) this.found.splice(i, 1); }
  /** Leaves something lying about. It is always on a table, on the floor or on a plinth. */
  leave(kind, take, more = {}) { const S = this.stage, w = this.rest(1, { plinth: kind === 'letter' })[0], f = { kind, look: S.entry.look, room: S.room }; f.it = this.lay(kind, w, { shine: 3, ...more, take: () => { S.sparks.emit(f.it.p, 40, { colour: [1, 0.8, 0.35], speed: 0.6 }); f.it.stand?.dispose(); f.it.stand = null; this.found = this.found.filter((k) => k !== f); take(f.it); } }); this.found.push(f); S.play('sparkle', f.it.p, { gain: 0.35 }); }
  scatter(dt, t) {
    const S = this.stage, { save } = this, st = this.step; for (const f of [...this.found]) if (f.it.state === 'gone' || S.halls.rooms.get(f.room)?.look !== f.look) this.lose(f);
    if (this.sight > t && Math.random() < dt * 26) { const list = [...this.hands.items.filter((i) => i.state === 'rest').map((i) => i.p), ...(st instanceof KINDS.seek && !st.it ? [st.at] : [])]; if (list.length) { const g = pick(list), k = Math.random(); S.sparks.emit(S.eye.map((v, i) => v - (i === 1 ? 0.35 : 0) + (g[i] - v + (i === 1 ? 0.35 : 0)) * k), 1, { colour: [0.4, 0.75, 1], speed: 0.03, size: 0.03, life: 1 }); } }
    if (this.fizz) { if (t > this.fizz) { this.fizz = 0; S.speech.squeak = 1; } else if (Math.random() < dt * 14) { const p = S.front(0.7, -0.4 + Math.random() * 0.4); S.sparks.emit(p, 1, { colour: [0, 2, 4].map((k) => 0.6 + 0.4 * Math.sin(t * 3 + k)), speed: 0.2, size: 0.05, spread: 0.5, fall: -0.4, life: 1.4 }); } }
    if (!save.wand || !save.lit || this.fighting || this.going) return; const free = !st || st instanceof KINDS.go, look = S.entry.look, key = `${S.room}:${look}`;
    // What grows here grows back, a little at a time
    if (save.chapter > 0 && t > (this.herbAt[key] ?? 0) && t - (this.cameIn || 0) > 0.6) { const first = this.herbAt[key] === undefined, here = this.hands.items.filter((i) => i.herb && i.state === 'rest' && i.room === S.room).length; this.herbAt[key] = t + 55 + Math.random() * 30; if (here < 3) for (const w of this.rest(first ? 3 - here : 1, { min: 0.8 })) this.sprout(pick(GROWS[look] || ['gold']), w); }
    if (free && !save.side && !this.found.some((f) => f.kind === 'letter') && t > (this.mailAt || 0)) { const s = SIDE.find((k) => k.after <= save.chapter && !save.done.includes(k.id) && k.id !== this.declined); if (s || !this.chapter) { this.mailAt = t + 3; if (st ? t - st.since > 1.5 : true) this.leave('letter', () => this.mail(s), { title: s ? `Letter from ${s.from}` : 'An errand', line: s ? 'A side quest' : 'Little job, little gold', stash: undefined, let: (it) => { S.sparks.emit(it.p, 30, { colour: [1, 0.85, 0.5], speed: 0.4 }); this.hands.remove(it); return true; } }); } }
    if (t < this.scatterAt || !save.awake.length || st instanceof KINDS.mirrors || st instanceof KINDS.stars) return; this.scatterAt = t + (save.items.feather ? 26 : 48) + Math.random() * 30; if (this.found.filter((f) => f.kind !== 'letter').length > 1) return;
    if (save.dragon && Math.random() < 0.45) this.leave('plum', () => { if (!save.plumTold) { save.plumTold = 1; S.tell(`Hold it out to ${save.dragon.name}, and let go. Or keep it in your satchel.`, 6); } }, { line: `${save.dragon.name} loves these` }); else if (save.feathers < FEATHERS) this.leave('feather', () => {}, { line: `${save.feathers + 1} of ${FEATHERS}`, stash: () => { save.feathers++; save.gold += 8; S.play('coin'); S.play('harp', null, { rate: 1.5, gain: 0.5 }); this.keep(); if (save.feathers === FEATHERS) { this.reward({ gold: 300 }); S.tell('All twenty golden feathers! The palace gives you 300 gold.', 6); } else S.tell(`Golden feather ${save.feathers} of ${FEATHERS}`, 2.5); } });
  }
  sprout(k, w) { const it = this.lay(k, w, { herb: true, line: 'Hold the trigger to take it', shine: 1.6 }); return it; }
  mail(s) { const S = this.stage, e = s || this.newErrand(); if (!s) { this.step?.dispose(); this.step = null; this.save.side = e; S.tell(`Errand: ${e.errand.name}`, 4); this.hold = this.clock + 1.5; return this.keep(); } this.asking = true; S.recite(WRITERS[s.from], s.text); S.ask({ title: s.name, text: `${s.text}\n${s.from}`, options: [`Accept  (${s.gold} gold)`, 'Not now'], big: 42, pick: (i) => { this.asking = false; S.recite(); if (i === 0) { this.pursue(s.id); S.play('done', null, { gain: 0.5 }); } else { this.declined = s.id; this.mailAt = this.clock + 60; } } }); }

  // ---------- fighting ----------

  get power() { return (1 + 0.25 * (this.save.items.power || 0) + (this.save.items.ruby ? 0.15 : 0)) * (this.ember > this.clock ? 1.6 : 1); }
  get maxHearts() { return 5 + (this.save.items.heart || 0); }
  showHearts() {}
  blocked() { const S = this.stage; this.shield.u.uHit.value = 1; S.play('block', null, { gain: 0.8 }); this.app.input.pulse(0.9, 140); this.energy = Math.min(1, this.energy + 0.15); }
  tip() { return this.wand ? this.app.toHouse(this.wand.tip().toArray()) : this.stage.eye; }

  // ---------- controls ----------

  action(a) {
    const S = this.stage; if (!this.running) return; if (this.siege) { if (a === 'trigger' && S.board.press()) this.app.input.pulse(0.4, 40); return; } if (a === 'trigger') { if (S.board.press()) return void this.app.input.pulse(0.4, 40); if (this.step?.press(a)) return; }
    if (a === 'undo') { const it = this.hands.h.main.item || this.hands.h.off.item; if (it?.potion?.how === 'drink') return void this.drink(it); }
    if (a === 'undo') { const known = ['light', 'fire', 'frost'].filter((k) => this.save.spells.includes(k)); if (this.fighting && known.length > 1) { this.spell = known[(known.indexOf(this.spell) + 1) % known.length]; S.play('cast', null, { gain: 0.35, rate: 1.2 }); this.app.input.pulse(0.3, 40); } else if (this.step) S.tell(this.goalText(), 6); else S.tell('Look for a letter lying about.', 4); }
  }

  frame({ dt, seconds, wall, world, running, inp, shown }) {
    const { app, save } = this, S = this.stage; this.running = running; if (app.screen.name === 'ready') { try { S.prepare(app.house); } catch (e) { console.error(e); app.fault = e.message; app.buildWorld(); } const p = Math.round(S.part * 100); if (p !== this.shownPart) { this.shownPart = p; app.dirty = true; } }
    if (running) { this.clock += dt; save.time += dt; } const t = this.clock; this.holder.visible = false; S.frame(dt, t, inp, world); if (!world || !S.halls.finished) { S.words(dt, t, false); return; }
    if (!this.wand && S.scenery.loaded) { this.wand = new Wand({ lit: S.lit, lib: S.lib }); this.props = new Props(S.lit, S.lib); this.holder.add(this.wand.group); S.adopt(this.wand.group); this.hands.dress(); this.pouchAim = S.add({ p: () => this.satchel.mouth(), r: 0.12, title: 'Satchel', line: 'Open', plain: true, low: true, hold: 0.12, keep: true, live: false, run: () => { this.hands.busy = true; if (this.satchel.fan.length) this.satchel.close(); else this.satchel.open(); } }); }
    if (save.items.ruby && !this.gem) { this.gem = this.props.gem([1, 0.08, 0.14]); this.gem.scale.setScalar(0.62); this.gem.position.set(0, 0, 0.083); this.gem.rotation.x = -Math.PI / 2; this.wand.group.add(this.gem); S.adopt(this.gem); }
    if (!this.wandLit || t > this.wandLit) { this.wandLit = t + 0.4; S.shine(this.wand.materials, S.p, 1.2); }
    for (const a of [...this.waking]) { a.wake.w += dt * 2.3; if (a.wake.w > 13) { a.grey = 0; a.wake.w = 0; this.waking.splice(this.waking.indexOf(a), 1); } }
    const c = this.chapter; for (const e of S.halls.rooms.values()) if (!e.air.wake.w && !this.waking.includes(e.air)) { const want = greyness(save, e.look) * (save.dim && c ? 1 - 0.8 * save.step / c.steps.length : 1); if (Math.abs(want - e.air.grey) > 0.002) e.air.grey += (want - e.air.grey) * Math.min(1, dt); }
    S.hint = null; const talk = this.step instanceof KINDS.talk; this.hands.update(dt, t, inp, running && !talk && !S.board.open && !this.going && !this.siege); this.satchel.update(dt); if (this.siege) this.hands.pouch.visible = false; if (this.pouchAim) this.pouchAim.live = this.satchel.on && !this.fighting && !this.hands.h.main.item; if (this.siege) this.wrist.mesh.visible = false; else this.wrist.update(dt); this.holdWand(inp, t, dt);
    if (running) this.play(dt, t, inp); S.words(dt, t, shown && running);
    const v = this.veil; v.position.set(...S.eye); this.fade += (this.fadeTo - this.fade) * Math.min(1, dt * 2.6); v.material.opacity = this.fade; v.visible = this.fade > 0.01; if (this.fade < 0.02) v.material.color.set(0xffe0a0);
    app.sound.ambience(0); if (running) { this.air(t); if (!this.siege) this.music(dt, t); }
  }

  /** The wand lies across the palm, between thumb and first finger, and points where the player points. */
  holdWand(inp, t, dt) {
    const S = this.stage, g = this.wand.group, h = this.hands.wandIn; this.holder.visible = true; if (this.wandAt) { const w = this.wandAt; g.position.set(...S.ref(w.p)); g.quaternion.copy(w.q).premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.app.align.yaw)); if (Math.random() < dt * 20) S.sparks.emit(w.p, 1, { colour: [1, 0.8, 0.4], speed: 0.1, spread: 0.14, size: 0.03, fall: -0.1 }); return; }
    if (!h || !this.save.wand) { this.holder.visible = false; return; } const H = inp.hands[h.k], q = new THREE.Quaternion(); if (h.k === 'main' && inp.point.ok) inp.point.matrix.decompose(new THREE.Vector3(), q, new THREE.Vector3()); else q.copy(H.q).multiply(WAND_TILT); const m = h.side === 'l' ? -1 : 1; g.quaternion.copy(q); g.position.copy(H.p).add(new THREE.Vector3(WAND_IN[0] * m, WAND_IN[1], WAND_IN[2]).applyQuaternion(H.bare ? H.q : H.q.clone().multiply(TILT).multiply(this.hands.lean))); void t;
  }
  play(dt, t, inp) {
    const S = this.stage, { save, app } = this;
    if (this.going) { if (S.halls.ordered) { this.fadeTo = 1; if (this.fade > 0.94) { const old = S.room; S.halls.swap(); this.going = null; this.fadeTo = 0; S.nextSight = 0; for (const f of [...this.found]) if (f.room === old) this.lose(f); this.linger(null); this.bench?.dispose(); this.bench = null; for (const it of [...this.hands.items]) if (it.room === old && it.state !== 'held') this.hands.remove(it); this.herbAt = {}; for (const a of Object.values(this.cast)) if (a.room === old) a.hide(false); S.play('done', null, { gain: 0.4 }); } } else if (!S.halls.job) { this.going = null; this.fadeTo = 0; } if (Math.random() < dt * 60) { const a = Math.random() * 6.28; S.sparks.emit([S.p[0] + Math.cos(a) * 0.9, 0.1, S.p[1] + Math.sin(a) * 0.9], 1, { colour: [1, 0.8, 0.4], v: [-Math.sin(a) * 0.9, 1, Math.cos(a) * 0.9], speed: 0.1, size: 0.05, life: 1.6 }); } }
    if (this.siege) { S.aim(dt, false, false); this.shielding = false; this.hud.update(dt, null, '', '', S.eye); if (inp.flat && S.board.open) this.wand.group.visible = false; this.siege.update(dt, t, inp); this.moveDragon(dt, t); return; }
    if (this.step?.lost) { this.step.dispose(); this.step = null; } if (!this.step && !this.asking && !this.going && t > (this.hold || 0)) this.begin(); if (this.later && t > this.later.at) { S.tell(this.later.text, 3); if (this.later.sound) S.play(this.later.sound, null, { gain: 0.7 }); this.later = null; }
    const talk = this.step instanceof KINDS.talk, has = save.spells.includes('shield'); this.shielding = has && inp.squeezed && !this.tired && !!S.ray; if (this.shielding) { this.energy -= dt / (4 + 1.5 * (save.items.ward || 0)); if (this.energy <= 0) this.tired = true; S.sound.keep('hum', 0.12, 0.7); } else this.energy = Math.min(1, this.energy + dt / 3); if (this.tired && this.energy > 0.35) this.tired = false; this.shield.update(dt, t, this.shielding, this.tip(), S.ray?.d || [0, 0, -1], Math.max(0, this.energy));
    const hold = inp.held && !this.shielding && !talk && !this.hands.busy, hit = S.aim(dt, hold, !talk && !this.going), best = S.best, rainbow = save.items.rainbow && !this.fighting ? [0, 2, 4].map((k) => 0.6 + 0.4 * Math.sin(t * 2 + k)) : null, colour = this.fighting ? SPELLS[this.spell].colour : hit?.colour || best?.colour || rainbow || SPELLS.light.colour; this.wand.update(dt, colour, hit || this.clash || (this.step instanceof KINDS.paint && hold) ? 1 : best ? 0.35 : 0.08);
    const end = !this.wandAt && this.hands.wandIn && !(hit?.item) && hit !== this.pouchAim && (this.clash || (hit && S.where(hit))); if (end) { const tip = this.tip(); S.beam.set(tip, end, colour, t, 0.018 + 0.02 * (hit?.part || 0) + (this.clash ? 0.02 : 0)); if (Math.random() < dt * 50) S.sparks.emit(end, 1, { colour, speed: 0.4, spread: 0.06, size: 0.03, life: 0.5 }); S.sound.keep('hum', 0.16, 1 + 0.7 * (hit?.part || 0)); app.input.pulse(0.14 + 0.3 * (hit?.part || 0), 16); if (!this.casting) S.play('cast', null, { gain: 0.3 }); this.casting = true; } else { S.beam.hide(); this.casting = false; }
    this.step?.update(dt, t, inp); if (this.step?.over) this.finished(); for (const [who, a] of Object.entries(this.cast)) a.update(dt, t, S.speech.talking(this.voice(who === 'aldric' ? 'grey' : who), t)); if (this.crowned && !this.queenHat && this.cast.isolde?.person.ready) { this.queenHat = true; const p = this.cast.isolde.person, c = crown(p, { lit: S.lit }); p.b.head.add(c); c.traverse((o) => { if (o.material) p.materials.push(o.material); }); S.adopt(c, this.cast.isolde.air); }
    this.moveDragon(dt, t); this.tables(dt, t); this.scatter(dt, t);
    if (this.fighting) { const p = this.tip(), n = this.hearts; this.hud.update(dt, [p[0], p[1] + 0.13, p[2]], '♥'.repeat(Math.max(0, n)) + '♡'.repeat(Math.max(0, this.maxHearts - n)), `${SPELLS[this.spell].name}${save.spells.filter((k) => ['light', 'fire', 'frost'].includes(k)).length > 1 ? '   (A changes)' : ''}`, S.eye); } else this.hud.update(dt, null, '', '', S.eye);
    if (this.hitAt && t - this.hitAt < 0.8) { this.veil.material.color.set(0x4c5260); this.fade = Math.max(this.fade, 0.55 * (1 - (t - this.hitAt) / 0.8)); }
    if (this.party > t && Math.random() < dt * 2.2) { const [q] = S.spots(1, { furniture: false, min: 1.3, max: 4, gap: 0.3 }); const c = pick([[1, 0.4, 0.3], [1, 0.8, 0.3], [0.4, 0.7, 1], [0.6, 1, 0.5], [0.9, 0.5, 1]]); S.sparks.emit([q[0], 2 + Math.random() * 0.5, q[1]], 90, { colour: c, speed: 1.8, size: 0.05, life: 1.5, fall: 1 }); S.play('boom', [q[0], 2.2, q[1]], { gain: 0.35, rate: 1.8 }); S.play('sparkle', [q[0], 2.2, q[1]], { gain: 0.4 }); }
  }

  /** What a hall sounds like when nobody makes a sound. A sleeping one has only the wind in it. */
  air(t) {
    const S = this.stage, look = S.entry?.look, grey = greyness(this.save, look) > 0.5, here = grey ? { wind: 0.5 } : ROOMS[look] || {}, soft = S.speech.voice && S.speech.now ? 0.55 : 1; for (const k of ['garden', 'hearth', 'stew', 'night', 'wind']) this.app.sound.layer(k, (here[k] || 0) * soft, { lag: 2.5 });
    if (here.clock && t > (this.tock || 0)) { this.tock = t + 1; S.play('tick', null, { gain: 0.11 * soft }); }
  }

  /** Quiet music made up as it goes: a few notes from the chord of the moment. */
  music(dt, t) {
    this.tune = (this.tune || 0) - dt; if (this.tune > 0) return; const S = this.stage, grey = S.air?.grey > 0.8 && !S.air.wake.w, fight = !!this.fighting; if (this.step instanceof KINDS.melody || this.step?.step?.dance) { this.tune = 1; return; } this.bar = (this.bar || 0) + 1; const chords = grey || fight ? [[1, 1.2, 1.5], [0.89, 1.122, 1.335], [0.794, 1, 1.189], [0.75, 0.944, 1.122]] : [[1, 1.25, 1.5], [0.841, 1.06, 1.26], [0.667, 0.841, 1], [0.75, 0.944, 1.122]], c = chords[Math.floor(this.bar / (fight ? 8 : 12)) % 4], key = grey ? 0.79 : { garden: 1.12, observatory: 0.94, ballroom: 1.06, kitchen: 1.19 }[S.entry?.look] || 1;
    if (fight) { this.tune = 0.21; if (this.bar % 2 === 0) S.play('pizz', null, { gain: 0.13, rate: c[(this.bar / 2) % 3] * key }); if (this.bar % 8 === 0) S.play('boom', null, { gain: 0.09, rate: 1.4 }); return; } this.tune = grey ? 0.7 : 0.42; if (this.bar % 12 === 0 && !grey) S.play('choir', null, { gain: 0.05, rate: c[0] * key * 0.75 }); if (Math.random() < (grey ? 0.22 : 0.5)) S.play(grey ? 'glass' : 'harp', null, { gain: grey ? 0.05 : 0.075, rate: pick(c) * key * pick(grey ? [0.5, 1] : [1, 2]) });
  }
}
