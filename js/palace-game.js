// The Endless Palace: the story, side quests, spells, the dragon, gold and what is remembered between visits.
import * as THREE from 'three';
import { dist } from './geom.js';
import { Beam, Label, SPELLS, Wand } from './magic.js';
import { Dragon, STAGES } from './dragon.js';
import * as LOOK from './palace-look.js';
import { CAST } from './palace-cast.js';
import { ERRANDS, FEATHERS, SHOP, SIDE, STORY, WHO, WRITERS } from './palace-data.js';
import { Props, Shield } from './palace-props.js';
import { KINDS } from './palace-steps.js';
import { crown } from './people.js';
import { Stage } from './stage.js';

const KEY = 'palace.save', pick = (a) => a[Math.floor(Math.random() * a.length)], fresh = () => ({ v: 1, wand: false, chapter: 0, step: 0, side: null, done: [], spells: [], awake: [], gold: 0, feathers: 0, dragon: null, crown: 0, items: {}, errands: 0, time: 0 });
const EXTRA = ['keeper', 'queen', 'dragon', 'wooden_candlestick', 'vintage_pocket_watch', 'concrete_cat_statue'], ALONE = ['wand', 'go', 'wake', 'grey', 'read', 'choose', 'riddle'];
export const load = () => { try { const s = JSON.parse(localStorage.getItem(KEY)); if (s?.v === 1) return { ...fresh(), ...s }; } catch { /* start again */ } return fresh(); };
/** 0 to 3, and how far along to the next. */
export const stageOf = (grow) => { const at = [0, 5, 11, 18]; let k = 0; while (k < 3 && grow >= at[k + 1]) k++; return { k, part: k < 3 ? (grow - at[k]) / (at[k + 1] - at[k]) : 1, left: k < 3 ? at[k + 1] - grow : 0 }; };

export class Game {
  constructor(app) {
    this.id = 'palace'; this.name = 'the palace'; this.title = 'Endless Palace'; this.app = app; this.fog = null; this.needsModels = true; this.save = load(); this.halls = LOOK.HALLS; this.clock = 0; this.step = null; this.queue = []; this.spell = 'light'; this.energy = 1; this.hearts = 5; this.waking = []; this.fade = 0; this.fadeTo = 0; this.cast = {}; this.voices = {}; this.found = []; this.scatterAt = 6; this.idle = 0;
    const S = this.stage = new Stage(app, { ...LOOK, EXTRA }, { first: (room) => this.firstLook(room), choose: (id, e) => this.nextLook(id, e), asleep: (look) => !this.save.awake.includes(look) }, { spell: true, voices: true }); this.world = S.halls;
    this.wandLight = new Beam(); this.king2 = new Beam(); this.hud = new Label(); this.shield = new Shield(); this.veil = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffe0a0, transparent: true, opacity: 0, depthTest: false, side: THREE.BackSide, fog: false })); this.veil.renderOrder = 860; this.veil.visible = false; S.set.add(this.king2.mesh, this.hud.mesh, this.shield.mesh, this.veil);
    this.wand = null; this.holder = new THREE.Group(); this.extras = [this.holder, ...S.cards]; app.sound.ambience(0);
  }

  // ---------- what the app asks ----------

  get loaded() { return this.stage.loaded; }
  get chapter() { return STORY[this.save.chapter]; }
  get summary() { const s = this.save, side = SIDE.find((k) => k.id === s.side?.id); return `${side ? `Side quest: ${side.name}` : this.chapter ? `Chapter ${s.chapter + 1}: ${this.chapter.name}` : 'The palace is awake'}\n${this.step?.step?.text || (this.step ? 'Follow the golden sparks.' : 'Look for floating letters.')}\nGold ${s.gold}   Halls ${s.awake.length} of 9   Feathers ${s.feathers} of ${FEATHERS}${s.dragon ? `\n${s.dragon.name}: ${STAGES[stageOf(s.dragon.grow).k][0]}` : ''}`; }
  setDetail(n) { this.detail = n; }
  fresh() {}
  resume() { this.stage.speech.clear(); if (this.step?.constructor === KINDS.talk) { this.step.dispose(); this.step = null; } }
  buttons(b) { return [b('Quest log', () => this.app.go('log')), b('Merchant', () => this.app.go('shop'))]; }
  dispose() { this.step?.dispose(); for (const a of Object.values(this.cast)) a.dispose(); this.stage.dispose(); }
  tell(...a) { this.stage.tell(...a); }
  keep() { try { localStorage.setItem(KEY, JSON.stringify(this.save)); } catch { /* the story still works, it just will not be remembered */ } }

  screen(s, b, { map, home }) {
    const { app, save } = this, back = () => app.play();
    if (s.name === 'ready') {
      const pct = Math.round(this.stage.part * 100), begun = save.wand; return { title: 'Endless Palace', text: `${begun ? this.chapter ? `Chapter ${save.chapter + 1} of ${STORY.length}: ${this.chapter.name}. ${save.gold} gold.` : `The story is finished. ${save.gold} gold, ${SIDE.length - save.done.length} side quests left.` : 'The palace has gone grey. Wake it up, one hall at a time.'}\nTrigger (hold): cast. Grip: shield. A: change spell, or hear what to do next. X: quests and shop. B or Y: real room.\nWalk slowly and never reach past furniture.`, map,
        buttons: [this.loaded ? b(begun ? 'Continue' : 'Enter the palace', back, 'main') : b(`Building the palace: ${pct}%`, () => {}), ...(begun ? [b('Start the story over', () => app.go('over'))] : []), b('Back', home)] };
    }
    if (s.name === 'over') return { title: 'Start over?', text: 'This forgets your story, your dragon and your gold. It cannot be undone.', buttons: [b('Keep my palace', () => app.go('ready'), 'main'), b('Start over', () => { this.reset(); app.go('ready'); }, 'danger')] };
    if (s.name === 'log') {
      const open = SIDE.filter((k) => k.after <= save.chapter && !save.done.includes(k.id)), next = SIDE.find((k) => k.after > save.chapter); return { title: 'Quest log', text: `${this.chapter ? `Story: chapter ${save.chapter + 1} of ${STORY.length}, ${this.chapter.name}` : 'Story: finished'}\nSide quests done: ${save.done.length} of ${SIDE.length}\nErrands done: ${save.errands}\nGolden feathers: ${save.feathers} of ${FEATHERS}\n${open.length ? 'Pick what to do now:' : next ? 'New letters arrive as the story goes on.' : ''}`,
        buttons: [b(this.chapter ? `Story: ${this.chapter.name}` : 'An errand', () => { this.pursue(null); back(); }, 'main'), ...open.slice(0, 7).map((k) => b(k.name, () => { this.pursue(k.id); back(); })), b('Back to the palace', back)] };
    }
    if (s.name === 'shop') return { title: `Merchant   ${save.gold} gold`, text: SHOP.map((i) => `${i.name}: ${i.line}`).join('\n'), buttons: [...SHOP.map((i) => { const n = save.items[i.id] || 0, sold = i.max && n >= i.max, no = (i.id === 'treat' || i.id === 'crownhat') && !save.dragon; return b(sold ? `${i.name}: sold out` : no ? `${i.name}: needs a dragon` : `${i.name}: ${i.cost}`, () => { if (sold || no) return; if (save.gold < i.cost) return app.say(`That costs ${i.cost} gold. You have ${save.gold}.`, 'info', 3000); save.gold -= i.cost; if (i.id === 'treat') this.feed(); else save.items[i.id] = n + 1; this.wear(); this.keep(); app.sound.play('coin'); app.say(`${i.name} bought.`); }, save.gold >= i.cost && !sold && !no ? 'main' : undefined); }), b('Back to the palace', back)] };
    return null;
  }
  reset() { this.step?.dispose(); this.step = null; this.stage.board.close(); this.stage.speech.clear(); this.save = fresh(); this.keep(); for (const a of Object.values(this.cast)) a.hide?.(false); if (this.dragon) this.dragon.group.visible = false; this.isFree = false; this.crowned = false; this.stage.halls.clear(); this.stage.ready = null; for (const f of [...this.found]) this.lose(f); }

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
  wake(look, grand) { const S = this.stage, { save } = this; if (!save.awake.includes(look)) save.awake.push(look); this.keep(); for (const e of S.halls.rooms.values()) if (e.air.grey && (e.look === look)) { e.air.wake.set(S.p[0], 1.1, S.p[1], 0.02); this.waking.push(e.air); } S.play('wake', null, { gain: 1 }); S.play('fanfare', null, { gain: 0.5, delay: 0.9 }); S.play('choir', null, { gain: 0.35, delay: 0.4 }); S.sparks.emit(S.front(0.8, -0.3), 160, { colour: [1, 0.78, 0.35], speed: 1.8, size: 0.05, life: 1.8 }); this.app.input.pulse(0.8, 300); S.tell(grand ? 'The palace is awake.' : `The ${this.hallName(look)} is awake`, 5); this.party = grand ? this.clock + 14 : 0; if (this.dragon) this.dragon.joy = 4; }
  sleep(look) { this.save.awake = this.save.awake.filter((k) => k !== look); for (const e of this.stage.halls.rooms.values()) if (e.look === look) { e.air.grey = 1; e.air.wake.w = 0; } }

  // ---------- quests ----------

  pursue(id) { this.step?.dispose(); this.step = null; this.save.side = id ? { id, step: 0 } : this.chapter ? null : this.newErrand(); this.keep(); }
  newErrand() { const list = ERRANDS.filter((e) => e.name !== this.lastErrand), e = pick(list); this.lastErrand = e.name; return { errand: { ...e, steps: [e.step], gold: 30 + Math.floor(Math.random() * 25), end: 'Done!' }, step: 0 }; }
  start(step) { const S = this.stage; S.lines.set([]); this.step = new KINDS[step.do](this, step); }
  begin() {
    const S = this.stage, goal = this.goal; if (!goal) return; const need = this.hallOf(); if (this.save.step === 0 && !this.save.side && this.titled !== this.save.chapter) { this.titled = this.save.chapter; S.tell(`Chapter ${this.save.chapter + 1}: ${this.chapter.name}`, 4, '#ffd98a'); S.play('page', null, { gain: 0.5 }); this.hold = this.clock + 2.6; return; }
    if (need && !ALONE.includes(goal.do) && S.entry.look !== need) { this.detour = true; return this.start({ do: 'go', hall: need }); } this.detour = false; this.start(goal);
  }
  finished() {
    const { save } = this, st = this.step, S = this.stage; st.dispose(); this.step = null; if (this.detour) { this.detour = false; return; } const r = st.step.reward; if (r) this.reward(r);
    if (save.side) { save.side.step++; const side = this.sideNow, n = (side.steps || [side.step]).length; if (save.side.step >= n) { save.side = null; if (side.id) save.done.push(side.id); else save.errands++; this.reward({ gold: side.gold, treats: side.treats }); S.play('fanfare', null, { gain: 0.35 }); S.tell(side.end || 'Done!', 6); this.hold = this.clock + 4; } }
    else if (++save.step >= this.chapter.steps.length) { save.step = 0; save.chapter++; this.hold = this.clock + 3; if (save.chapter >= STORY.length) S.tell('The story is finished, but the palace is not. Letters will keep coming.', 8); } this.keep();
  }
  reward({ gold = 0, grow = 0, treats = 0 }) { const { save } = this, S = this.stage; if (gold) { save.gold += gold; for (let i = 0; i < Math.min(5, 1 + gold / 20); i++) S.play('coin', null, { gain: 0.4, delay: 0.3 + i * 0.12 }); S.sparks.emit(S.front(0.8, 0.1), 40, { colour: [1, 0.75, 0.2], speed: 0.8, fall: 2.4, size: 0.04 }); this.later = { at: this.clock + 0.6, text: `+${gold} gold` }; } if (save.dragon) { save.dragon.grow += grow * 3; for (let i = 0; i < treats; i++) this.feed(); } }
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
  makeDragon() { if (this.dragon) return; const S = this.stage, d = this.dragon = new Dragon({ lit: S.lit, lib: S.lib }); S.set.add(d.group); d.dye(this.save.dragon.colour); d.p.set(S.p[0] + S.ahead[0] * 1.6, 1.8, S.p[1] + S.ahead[1] * 1.6); d.loading.then(() => { S.adopt(d.group); this.wear(); }); this.pet = S.add({ p: () => [d.p.x, d.p.y + 0.22 * d.size, d.p.z], r: 0.12, title: '', line: 'Pet', hold: 0.7, low: true, keep: true, plain: true, colour: [1, 0.6, 0.75], run: () => { d.joy = 2.4; S.play('purr', [d.p.x, d.p.y, d.p.z], { rate: 1.5 - 0.4 * d.size }); S.sparks.emit([d.p.x, d.p.y + 0.3, d.p.z], 24, { colour: [1, 0.4, 0.6], speed: 0.4, size: 0.05, fall: -0.5 }); this.app.input.pulse(0.3, 200); } }); }
  wear() { if (!this.save.items.crownhat || !this.dragon?.ready || this.hat) return; const h = this.hat = crown(null, { lit: this.stage.lit }); h.scale.setScalar(0.62); h.position.set(0, 0.105, 0.01); this.dragon.b.head.add(h); this.stage.adopt(h); }
  feed() { const { save } = this; if (!save.dragon) return; const was = stageOf(save.dragon.grow).k; save.dragon.grow++; const now = stageOf(save.dragon.grow).k; if (this.dragon) { this.dragon.bite = 0.9; this.dragon.joy = 2; } this.stage.play('chirp', null, { gain: 0.5, rate: 1.25 - 0.2 * now }); if (now > was) this.later = { at: this.clock + 1.5, text: `${save.dragon.name} grew: ${STAGES[now][0]}!`, sound: 'roar' }; }
  moveDragon(dt, t) {
    const S = this.stage, { save } = this; if (!save.dragon) return; this.makeDragon(); const d = this.dragon; d.group.visible = d.ready && !!save.dragon; const g = stageOf(save.dragon.grow), size = STAGES[g.k][1] + (g.k < 3 ? (STAGES[g.k + 1][1] - STAGES[g.k][1]) * 0.6 * g.part : 0); this.pet.title = save.dragon.name; this.pet.r = 0.1 + 0.08 * size; this.pet.live = !this.fighting;
    if (!this.perchTo || t > this.perchTo || (this.sit && (S.room !== this.sit.room || dist([this.sit.p[0], this.sit.p[2]], S.p) > 3.6))) { this.sit = null; const list = S.house.furniture.filter((f) => f.room === S.room && f.height > 0.3 && f.height < 1.3).map((f) => { const c = f.points.reduce((a, p) => [a[0] + p[0] / f.points.length, a[1] + p[1] / f.points.length], [0, 0]); return { room: S.room, p: [c[0], f.height + 0.01, c[1]] }; }).filter((q) => { const L = dist([q.p[0], q.p[2]], S.p); return L > 0.8 && L < 3.2; }); if (list.length && !this.fighting && Math.random() < 0.55) this.sit = pick(list); this.perchTo = t + 9 + Math.random() * 12; }
    if (!this.hover || t > this.hoverTo || dist([this.hover[0], this.hover[2]], S.p) > 2.1 || dist([this.hover[0], this.hover[2]], S.p) < 0.75) { this.hoverTo = t + 4 + Math.random() * 4; let best = null; for (const a of [0.75, -0.75, 1.2, -1.2, 0.4, -0.4, 2, -2]) { const c = Math.cos(a), s = Math.sin(a), u = [S.ahead[0] * c - S.ahead[1] * s, S.ahead[0] * s + S.ahead[1] * c], k = [S.p[0] + u[0] * 1.35, S.p[1] + u[1] * 1.35], far = [S.p[0] + u[0] * 1.8, S.p[1] + u[1] * 1.8]; if (S.open(S.p, far) && (!best || Math.random() < 0.3)) best = k; } best = best || [S.p[0] + S.ahead[0], S.p[1] + S.ahead[1]]; this.hover = [best[0], Math.max(0.9, S.eye[1] - 0.25 + Math.random() * 0.25 - 0.3 * size), best[1]]; }
    const target = S.best && S.best !== this.pet && S.targets.includes(S.best) ? S.where(S.best) : S.eye; d.update(dt, t, { goal: this.sit ? this.sit.p : this.hover, look: target, sit: !!this.sit, size }); if (!this.dragonLit || t > this.dragonLit) { this.dragonLit = t + 0.4; if (d.ready) S.shine(d.materials, [d.p.x, d.p.z], d.p.y, 1.1); } if (d.air > 0.5 && Math.floor(d.flap / 6.283) !== this.beat) { this.beat = Math.floor(d.flap / 6.283); S.play('flap', [d.p.x, d.p.y, d.p.z], { gain: 0.1 + 0.12 * size, rate: 1.5 - 0.5 * size }); }
    if (Math.random() < dt * 0.05 && !this.fighting) { S.play('chirp', [d.p.x, d.p.y, d.p.z], { gain: 0.4, rate: 1.3 - 0.35 * size }); d.joy = 1; }
    if (this.fighting) { this.breathAt = this.breathAt || t + 6; const foe = this.fighting.foes?.find((f) => f.on); if (foe && t > this.breathAt) { this.breathAt = t + 10 - 3 * size; d.bite = 0.9; this.breath = { until: t + 0.7, foe }; S.play('fire', [d.p.x, d.p.y, d.p.z]); S.play('roar', [d.p.x, d.p.y, d.p.z], { gain: 0.5, rate: 1.9 - 0.7 * size }); } if (this.breath && t < this.breath.until) { const m = d.mouth.toArray(), c = S.where(this.breath.foe.aim), v = c.map((k, i) => (k - m[i]) * 1.5); S.sparks.emit(m, 5, { colour: [1, 0.45, 0.1], v, speed: 0.25, size: 0.09, life: 0.6 }); this.fighting.hurt(this.breath.foe, dt * 1.3 * (0.6 + size)); } }
  }

  // ---------- things to find ----------

  lose(f) { const S = this.stage; S.set.remove(f.g); S.remove(f.aim); this.found.splice(this.found.indexOf(f), 1); }
  leave(kind, g, o) { const S = this.stage, [q] = S.spots(1, { gap: 0.4, furniture: false, min: 1.1, max: 3.4 }), y = 1.1 + Math.random() * 0.75, f = { kind, g, room: S.room, p: [q[0], y, q[1]], look: S.entry.look }; g.position.set(...f.p); S.adopt(g); S.set.add(g); S.shine(this.props.all, q, y); f.aim = S.add({ p: () => f.p, r: 0.12, low: true, hold: 0.6, colour: [1, 0.8, 0.35], ...o, run: () => { S.sparks.emit(f.p, 50, { colour: [1, 0.8, 0.35], speed: 0.8, goal: () => this.tip() }); this.lose(f); o.run(); } }); this.found.push(f); S.play('sparkle', f.p, { gain: 0.35 }); }
  scatter(dt, t) {
    const S = this.stage, { save } = this; for (const f of [...this.found]) { if (!S.halls.rooms.has(f.room) || S.halls.rooms.get(f.room).look !== f.look) { this.lose(f); continue; } f.g.visible = S.halls.rooms.get(f.room).group.visible; f.g.position.y = f.p[1] + Math.sin(t * 1.5 + f.p[0] * 5) * 0.03; if (f.kind === 'letter') f.g.lookAt(S.set.localToWorld(new THREE.Vector3(...S.eye))); else f.g.rotation.y = t * 0.8; if (Math.random() < dt * 5) S.sparks.emit(f.p, 1, { colour: [1, 0.8, 0.4], speed: 0.06, spread: 0.1, size: 0.022, life: 1.2, fall: -0.1 }); }
    if (!save.wand || this.fighting) return; const free = !this.step || this.step instanceof KINDS.go;
    if (free && !save.side && !this.found.some((f) => f.kind === 'letter') && t > (this.mailAt || 0)) { const s = SIDE.find((k) => k.after <= save.chapter && !save.done.includes(k.id) && k.id !== this.declined); if (s || !this.chapter) { this.mailAt = t + 3; if (this.step ? t - this.step.since > 1.5 : true) this.leave('letter', this.props.letter(), { title: s ? `Letter from ${s.from}` : 'An errand', line: s ? 'A side quest' : 'Little job, little gold', run: () => this.mail(s) }); } }
    if (t < this.scatterAt || !save.awake.length || this.step instanceof KINDS.mirrors || this.step instanceof KINDS.stars) return; this.scatterAt = t + (save.items.feather ? 26 : 48) + Math.random() * 30; if (this.found.filter((f) => f.kind !== 'letter').length > 1) return;
    if (save.dragon && Math.random() < 0.45) this.leave('plum', this.props.plum(), { title: 'Candied plum', line: `for ${save.dragon.name}`, run: () => { this.feed(); this.keep(); } }); else if (save.feathers < FEATHERS) this.leave('feather', this.props.feather(), { title: 'Golden feather', line: `${save.feathers + 1} of ${FEATHERS}`, run: () => { save.feathers++; save.gold += 8; S.play('coin'); S.play('harp', null, { rate: 1.5, gain: 0.5 }); this.keep(); if (save.feathers === FEATHERS) { this.reward({ gold: 300 }); S.tell('All twenty golden feathers! The palace gives you 300 gold.', 6); } } });
  }
  mail(s) { const S = this.stage, e = s || this.newErrand(); if (!s) { this.step?.dispose(); this.step = null; this.save.side = e; S.tell(`Errand: ${e.errand.name}`, 4); this.hold = this.clock + 1.5; return this.keep(); } this.asking = true; S.recite(WRITERS[s.from], s.text); S.ask({ title: s.name, text: `${s.text}\n${s.from}`, options: [`Accept  (${s.gold} gold)`, 'Not now'], big: 42, pick: (i) => { this.asking = false; S.recite(); if (i === 0) { this.pursue(s.id); S.play('done', null, { gain: 0.5 }); } else { this.declined = s.id; this.mailAt = this.clock + 60; } } }); }

  // ---------- fighting ----------

  get power() { return 1 + 0.25 * (this.save.items.power || 0); }
  get maxHearts() { return 5 + (this.save.items.heart || 0); }
  showHearts() {}
  blocked() { const S = this.stage; this.shield.u.uHit.value = 1; S.play('block', null, { gain: 0.8 }); this.app.input.pulse(0.9, 140); this.energy = Math.min(1, this.energy + 0.15); }
  tip() { return this.wand ? this.app.toHouse(this.wand.tip().toArray()) : this.stage.eye; }

  // ---------- controls ----------

  action(a) {
    const S = this.stage; if (!this.running) return; if (a === 'trigger') { if (S.board.press()) return void this.app.input.pulse(0.4, 40); if (this.step?.press(a)) return; }
    if (a === 'undo') { const known = ['light', 'fire', 'frost'].filter((k) => this.save.spells.includes(k)); if (this.fighting && known.length > 1) { this.spell = known[(known.indexOf(this.spell) + 1) % known.length]; S.play('cast', null, { gain: 0.35, rate: 1.2 }); this.app.input.pulse(0.3, 40); } else if (this.step) S.tell(this.step.step?.text || (this.step instanceof KINDS.go ? this.step.any ? 'Walk to another hall. Follow the golden sparks.' : `Find the ${this.hallName(this.step.step.hall)}. Follow the golden sparks.` : this.step.constructor === KINDS.hatch ? 'Warm the egg with Fire.' : 'Look around you.'), 6); else S.tell('Look for a floating letter.', 4); }
  }

  frame({ dt, seconds, wall, world, running, inp, shown }) {
    const { app, save } = this, S = this.stage; this.running = running; if (app.screen.name === 'ready') { try { S.prepare(app.house); } catch (e) { console.error(e); app.fault = e.message; app.buildWorld(); } const p = Math.round(S.part * 100); if (p !== this.shownPart) { this.shownPart = p; app.dirty = true; } }
    if (running) { this.clock += dt; save.time += dt; } const t = this.clock; this.holder.visible = world && S.halls.finished && inp.point.ok && (save.wand || !!this.wandAt); S.frame(dt, t, inp, world); if (!world || !S.halls.finished) { S.words(dt, t, false); return; }
    if (!this.wand && S.scenery.loaded) { this.wand = new Wand({ lit: S.lit, lib: S.lib }); this.props = new Props(S.lit, S.lib); this.holder.add(this.wand.group); S.adopt(this.wand.group); }
    const g = this.wand.group; if (this.wandAt) { g.position.set(...S.ref([this.wandAt.p[0], this.wandAt.p[1] + Math.sin(t * 1.6) * 0.03, this.wandAt.p[2]])); g.rotation.set(1.2, t * 0.8, 0); if (Math.random() < dt * 20) S.sparks.emit(this.wandAt.p, 1, { colour: [1, 0.8, 0.4], speed: 0.1, spread: 0.2, size: 0.03, fall: -0.1 }); } else inp.point.matrix.decompose(g.position, g.quaternion, g.scale); if (!this.wandLit || t > this.wandLit) { this.wandLit = t + 0.4; S.shine(this.wand.materials, S.p, 1.2); }
    for (const a of [...this.waking]) { a.wake.w += dt * 2.3; if (a.wake.w > 13) { a.grey = 0; a.wake.w = 0; this.waking.splice(this.waking.indexOf(a), 1); } }
    // Every step done in a sleeping hall brings some of its colour back
    const c = this.chapter; for (const e of S.halls.rooms.values()) if (e.air.grey && !e.air.wake.w && !this.waking.includes(e.air)) { const want = c && !save.side && e.look === c.hall && save.chapter < 9 ? 1 - 0.6 * save.step / c.steps.length : 1; e.air.grey += (want - e.air.grey) * Math.min(1, dt); }
    if (running) this.play(dt, t, inp); S.words(dt, t, shown && running);
    const v = this.veil; v.position.set(...S.eye); this.fade += (this.fadeTo - this.fade) * Math.min(1, dt * 2.6); v.material.opacity = this.fade; v.visible = this.fade > 0.01; if (this.fade < 0.02) v.material.color.set(0xffe0a0);
    app.sound.ambience(0); if (running) this.music(dt, t);
  }

  play(dt, t, inp) {
    const S = this.stage, { save, app } = this;
    if (this.going) { if (S.halls.ordered) { this.fadeTo = 1; if (this.fade > 0.94) { const old = S.room; S.halls.swap(); this.going = null; this.fadeTo = 0; S.nextSight = 0; for (const f of [...this.found]) if (f.room === old) this.lose(f); for (const a of Object.values(this.cast)) if (a.room === old) a.hide(false); S.play('done', null, { gain: 0.4 }); } } else if (!S.halls.job) { this.going = null; this.fadeTo = 0; } if (Math.random() < dt * 60) { const a = Math.random() * 6.28; S.sparks.emit([S.p[0] + Math.cos(a) * 0.9, 0.1, S.p[1] + Math.sin(a) * 0.9], 1, { colour: [1, 0.8, 0.4], v: [-Math.sin(a) * 0.9, 1, Math.cos(a) * 0.9], speed: 0.1, size: 0.05, life: 1.6 }); } }
    if (this.step?.lost) { this.step.dispose(); this.step = null; } if (!this.step && !this.asking && !this.going && t > (this.hold || 0)) this.begin(); if (this.later && t > this.later.at) { S.tell(this.later.text, 3); if (this.later.sound) S.play(this.later.sound, null, { gain: 0.7 }); this.later = null; }
    const talk = this.step instanceof KINDS.talk, has = save.spells.includes('shield'); this.shielding = has && inp.squeezed && !this.tired && !!S.ray; if (this.shielding) { this.energy -= dt / (4 + 1.5 * (save.items.ward || 0)); if (this.energy <= 0) this.tired = true; S.sound.keep('hum', 0.12, 0.7); } else this.energy = Math.min(1, this.energy + dt / 3); if (this.tired && this.energy > 0.35) this.tired = false; this.shield.update(dt, t, this.shielding, this.tip(), S.ray?.d || [0, 0, -1], Math.max(0, this.energy));
    const hold = inp.held && !this.shielding && !talk, hit = S.aim(dt, hold, !talk && !this.going), best = S.best, rainbow = save.items.rainbow && !this.fighting ? [0, 2, 4].map((k) => 0.6 + 0.4 * Math.sin(t * 2 + k)) : null, colour = this.fighting ? SPELLS[this.spell].colour : hit?.colour || best?.colour || rainbow || SPELLS.light.colour; this.wand.update(dt, colour, hit || this.clash || (this.step instanceof KINDS.paint && hold) ? 1 : best ? 0.35 : 0.08);
    const end = !this.wandAt && (this.clash || (hit && S.where(hit))); if (end) { const tip = this.tip(); S.beam.set(tip, end, colour, t, 0.018 + 0.02 * (hit?.part || 0) + (this.clash ? 0.02 : 0)); if (Math.random() < dt * 50) S.sparks.emit(end, 1, { colour, speed: 0.4, spread: 0.06, size: 0.03, life: 0.5 }); S.sound.keep('hum', 0.16, 1 + 0.7 * (hit?.part || 0)); app.input.pulse(0.14 + 0.3 * (hit?.part || 0), 16); if (!this.casting) S.play('cast', null, { gain: 0.3 }); this.casting = true; } else { S.beam.hide(); this.casting = false; }
    this.step?.update(dt, t, inp); if (this.step?.over) this.finished(); for (const [who, a] of Object.entries(this.cast)) a.update(dt, t, S.speech.talking(this.voice(who === 'aldric' ? 'grey' : who), t)); if (this.crowned && !this.queenHat && this.cast.isolde?.person.ready) { this.queenHat = true; const p = this.cast.isolde.person, c = crown(p, { lit: S.lit }); p.b.head.add(c); c.traverse((o) => { if (o.material) p.materials.push(o.material); }); S.adopt(c, this.cast.isolde.air); }
    this.moveDragon(dt, t); if (this.props) this.scatter(dt, t);
    if (this.fighting) { const p = this.tip(), n = this.hearts; this.hud.update(dt, [p[0], p[1] + 0.13, p[2]], '♥'.repeat(Math.max(0, n)) + '♡'.repeat(Math.max(0, this.maxHearts - n)), `${SPELLS[this.spell].name}${save.spells.filter((k) => ['light', 'fire', 'frost'].includes(k)).length > 1 ? '   (A changes)' : ''}`, S.eye); } else this.hud.update(dt, null, '', '', S.eye);
    if (this.hitAt && t - this.hitAt < 0.8) { this.veil.material.color.set(0x4c5260); this.fade = Math.max(this.fade, 0.55 * (1 - (t - this.hitAt) / 0.8)); }
    if (this.party > t && Math.random() < dt * 2.2) { const [q] = S.spots(1, { furniture: false, min: 1.3, max: 4, gap: 0.3 }); const c = pick([[1, 0.4, 0.3], [1, 0.8, 0.3], [0.4, 0.7, 1], [0.6, 1, 0.5], [0.9, 0.5, 1]]); S.sparks.emit([q[0], 2 + Math.random() * 0.5, q[1]], 90, { colour: c, speed: 1.8, size: 0.05, life: 1.5, fall: 1 }); S.play('boom', [q[0], 2.2, q[1]], { gain: 0.35, rate: 1.8 }); S.play('sparkle', [q[0], 2.2, q[1]], { gain: 0.4 }); }
  }

  /** Quiet music made up as it goes: a few notes from the chord of the moment. */
  music(dt, t) {
    this.tune = (this.tune || 0) - dt; if (this.tune > 0) return; const S = this.stage, grey = S.air?.grey && !S.air.wake.w, fight = !!this.fighting; if (this.step instanceof KINDS.melody || this.step?.step?.dance) { this.tune = 1; return; } this.bar = (this.bar || 0) + 1; const chords = grey || fight ? [[1, 1.2, 1.5], [0.89, 1.122, 1.335], [0.794, 1, 1.189], [0.75, 0.944, 1.122]] : [[1, 1.25, 1.5], [0.841, 1.06, 1.26], [0.667, 0.841, 1], [0.75, 0.944, 1.122]], c = chords[Math.floor(this.bar / (fight ? 8 : 12)) % 4], key = grey ? 0.79 : { garden: 1.12, observatory: 0.94, ballroom: 1.06, kitchen: 1.19 }[S.entry?.look] || 1;
    if (fight) { this.tune = 0.21; if (this.bar % 2 === 0) S.play('pizz', null, { gain: 0.13, rate: c[(this.bar / 2) % 3] * key }); if (this.bar % 8 === 0) S.play('boom', null, { gain: 0.09, rate: 1.4 }); return; } this.tune = grey ? 0.7 : 0.42; if (this.bar % 12 === 0 && !grey) S.play('choir', null, { gain: 0.05, rate: c[0] * key * 0.75 }); if (Math.random() < (grey ? 0.22 : 0.5)) S.play(grey ? 'glass' : 'harp', null, { gain: grey ? 0.05 : 0.075, rate: pick(c) * key * pick(grey ? [0.5, 1] : [1, 2]) });
  }
}
