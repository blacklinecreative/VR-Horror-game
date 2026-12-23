// The Heist: jobs and floors, who is watching, alarms, gadgets, money and what is remembered between visits.
import * as THREE from 'three';
import { dist } from './geom.js';
import { contract, ITEMS, JOBS, LOOT, SHOP, WHO } from './heist-data.js';
import { CameraView, Gear, GuardView, LaserView, SpotView, Tool } from './heist-gear.js';
import { Places } from './heist-places.js';
import { KINDS } from './heist-steps.js';
import * as LOOK from './museum-look.js';
import { blockers, Camera, cone, crowd, fences, gates, Guard, Laser, LEVELS, mounts, Paths, reach, rounds, Spot } from './security.js';
import { Stage } from './stage.js';

const KEY = 'heist.save', fresh = () => ({ v: 1, level: 0, money: 0, jobs: {}, items: {}, odd: 0, time: 0, best: 0 }), pick = (a) => a[Math.floor(Math.random() * a.length)], stars = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);
const EXTRA = ['guard', 'chief', 'security_camera_02', 'antique_katana_01'], STYLE = { back: 'rgba(5,9,18,.95)', edge: '#ff5a48', head: '#ffd2c8', text: '#eaf0ff', row: 'rgba(140,175,255,.13)', hot: '#ff5a48', hotText: '#140302', font: 'Limelight, Georgia, serif' };
const MENUS = ['ready', 'jobs', 'brief', 'shop', 'help', 'over', 'won', 'failed'], GADGETS = ['coin', 'jam', 'dart'], TOLD = { coin: 'Coin: guards go and look where it lands', jam: 'Jammer: point at a camera, spotlight or laser', dart: 'Sleep dart: point at a guard' };
export const load = () => { try { const s = JSON.parse(localStorage.getItem(KEY)); if (s?.v === 1) return { ...fresh(), ...s }; } catch { /* start again */ } return fresh(); };
/** One star for getting out, one for never setting off an alarm or being caught, one for all the extra loot. */
export const rate = ({ alarms, caught, loot, of }) => 1 + (alarms + caught === 0 ? 1 : 0) + (loot >= of ? 1 : 0);

export class Game {
  constructor(app) {
    this.id = 'heist'; this.name = 'the museum'; this.title = 'The Heist'; this.app = app; this.fog = null; this.needsModels = true; this.save = load(); this.clock = 0; this.job = null; this.next = this.upcoming; this.guards = []; this.cams = []; this.spotlights = []; this.lasers = []; this.loots = []; this.flying = []; this.voices = {}; this.gadget = 'coin'; this.fade = 0; this.fadeTo = 0; this.extra = ''; this.quiet = 0; this.hush = 0; this.alarmLeft = 0; this.pace = 0; this.meter = 0;
    const S = this.stage = new Stage(app, { ...LOOK, EXTRA }, { first: (room) => this.firstLook(room), choose: (id, e) => this.nextLook(id, e), asleep: () => false }, { style: STYLE }); this.world = S.halls;
    this.veil = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 12), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthTest: false, side: THREE.BackSide, fog: false })); this.veil.renderOrder = 860; this.veil.visible = false; S.set.add(this.veil); this.holder = new THREE.Group(); this.extras = [this.holder, ...S.cards]; app.sound.ambience(0);
  }

  // ---------- what the app asks ----------

  get loaded() { return this.stage.loaded; }
  get hard() { return this.save.level; }
  get level() { const L = LEVELS[this.save.level], n = this.save.items.shoes || 0; return n ? { ...L, fill: L.fill * 0.86 ** n } : L; }
  get quick() { return 1 + 0.22 * (this.save.items.gloves || 0); }
  get upcoming() { return JOBS.find((j) => !this.save.jobs[j.id]) || JOBS[0]; }
  get floor() { return this.job?.floors[this.at]; }
  get done() { return JOBS.filter((j) => this.save.jobs[j.id]).length; }
  get goalText() { return this.step?.step.text || (this.step ? 'Listen' : 'Wait'); }
  get summary() { return this.job ? `${this.job.name}, floor ${this.at + 1} of ${this.job.floors.length}\n${this.goalText}\nChances ${this.chances} of ${this.most}   Extra loot ${this.stats.loot} of ${this.stats.of}   Alarms ${this.stats.alarms}` : ''; }
  setDetail(n) { this.detail = n; }
  fresh() { this.quit(); }
  resume() { if (!this.job) this.begin(this.next); }
  buttons(b) { return [b('Give up this job', () => { this.quit(); this.app.go('ready'); }, 'danger')]; }
  dispose() { this.quit(); this.tool?.dispose(); this.gear?.dispose(); this.stage.dispose(); }
  tell(...a) { this.stage.tell(...a); }
  keep() { try { localStorage.setItem(KEY, JSON.stringify(this.save)); } catch { /* it still works, it just will not be remembered */ } }

  screen(s, b, { map, home }) {
    const { app, save } = this, go = (n) => () => app.go(n), level = b(`Difficulty: ${LEVELS[save.level].name}`, () => { save.level = (save.level + 1) % LEVELS.length; this.keep(); app.dirty = true; }), pct = Math.round(this.stage.part * 100), choose = (j) => () => { this.next = j; app.go('brief'); };
    if (s.name === 'ready') return { title: 'The Heist', text: `${this.done ? `${this.done} of ${JOBS.length} big jobs done. $${save.money} in the drawer.` : 'The Crane Museum is full of stolen things. Take them back, one night at a time.'}\n${LEVELS[save.level].name}: ${LEVELS[save.level].line}`, map, buttons: [b(this.done < JOBS.length ? `${this.done ? 'Next' : 'First'} job: ${this.upcoming.name}` : 'All jobs done. Play one again', this.done < JOBS.length ? choose(this.upcoming) : go('jobs'), 'main'), level, b('All jobs', go('jobs')), b(this.done ? 'An odd job' : 'Odd jobs: after job 1', () => { if (this.done) choose(contract(save.odd))(); }), b('Shop', go('shop')), b('How it works', go('help')), ...(save.time ? [b('Start over', go('over'))] : []), b('Back', home)] };
    if (s.name === 'help') return { title: 'How it works', text: 'Trigger: take, open, cut. Mostly you hold it.\nGrip: use your gadget. A: next gadget. X: menu. B or Y: real room.\nRed on the floor is what a guard or camera sees. Stay out of it. Tall furniture hides you.\nSpotted? Walk around a corner and wait. Guards never go faster than a walk, and neither should you.\nLasers blink: cross while they are off.\nStars: get out, no alarms, all the extra loot.', buttons: [b('Got it', go('ready'), 'main')] };
    if (s.name === 'jobs') { const open = this.done; return { title: 'Jobs', text: JOBS.map((j) => { const r = save.jobs[j.id]; return r ? `${stars(r.stars)}  ${j.name} (${LEVELS[r.level].name})` : null; }).filter(Boolean).join('\n') || 'Nothing done yet.', buttons: [...JOBS.map((j, i) => b(i <= open ? j.name : 'Locked', () => { if (i <= open) choose(j)(); }, i === open ? 'main' : undefined)), b('Back', go('ready'))] }; }
    if (s.name === 'brief') { const j = this.next, r = save.jobs[j.id]; return { title: j.name, text: `${j.brief}\n${r ? `Best so far: ${stars(r.stars)}\n` : ''}${LEVELS[save.level].name}: ${LEVELS[save.level].line}`, map, buttons: [this.loaded ? b('Start the job', () => { this.begin(j); app.play(); }, 'main') : b(`Preparing the museum: ${pct}%`, () => {}), level, b('Back', () => app.go(j.odd ? 'ready' : 'jobs'))] }; }
    if (s.name === 'shop') return { title: `Shop   $${save.money}`, text: SHOP.map((i) => `${i.name}: ${i.line}${save.items[i.id] ? ` (${save.items[i.id]} of ${i.max})` : ''}`).join('\n'), buttons: [...SHOP.map((i) => { const n = save.items[i.id] || 0, sold = n >= i.max, cost = i.cost * (1 + 0.5 * n); return b(sold ? `${i.name}: all yours` : `${i.name}: $${cost}`, () => { if (sold) return; if (save.money < cost) return app.say(`That costs $${cost}. You have $${save.money}.`, 'info', 3000); save.money -= cost; save.items[i.id] = n + 1; this.keep(); app.sound.play('coin'); app.say(`${i.name} bought.`); }, save.money >= cost && !sold ? 'main' : undefined); }), b('Back', go('ready'))] };
    if (s.name === 'over') return { title: 'Start over?', text: 'This forgets your jobs, your money and your gear. It cannot be undone.', buttons: [b('Keep everything', go('ready'), 'main'), b('Start over', () => { this.save = fresh(); this.keep(); this.next = this.upcoming; app.go('ready'); }, 'danger')] };
    if (s.name === 'failed') return { title: 'Out of chances', text: `Harrow walks you to the door. ${this.last.name} will still be there tomorrow.\nThis is your real room, and nobody is after you.`, big: true, buttons: [b('Try again', choose(this.last), 'main'), b('Back to the hideout', go('ready'))] };
    if (s.name === 'won') { const r = this.result, more = !this.last.odd && JOBS[JOBS.indexOf(this.last) + 1]; return { title: `${stars(r.stars)}  ${this.last.name}`, text: `${this.last.end.map(([, t]) => t).join('\n')}\nIt took ${Math.floor(r.time / 60)} min ${Math.floor(r.time % 60)} s. Extra loot ${r.loot} of ${r.of}. ${r.alarms ? `Alarms: ${r.alarms}.` : 'No alarms.'}${r.caught ? ` Caught: ${r.caught}.` : ''}\nYou earned $${r.pay}.`, big: true, buttons: [more ? b(`Next job: ${more.name}`, choose(more), 'main') : b('An odd job', () => choose(contract(save.odd))(), 'main'), b('Do this one again', choose(this.last)), b('Back to the hideout', go('ready'))] }; }
    return null;
  }

  // ---------- which room is where ----------

  get looks() { return (this.floor || this.next.floors[0]).looks; }
  firstLook(room) { const L = this.looks, here = this.app.here()?.id || this.app.house.rooms[0].id; if (room.id === here) return L[0]; const used = [L[0], ...[...this.stage.halls.rooms.values()].map((e) => e.look)]; return L.find((k) => !used.includes(k)) || pick(L); }
  /** Rooms nobody can see change into other rooms, unless something stands in them. */
  nextLook(id, e) { const L = this.looks; if (!this.job || id === this.stage.room || this.things(id)) return null; const used = [...this.stage.halls.rooms.values()].map((k) => k.look); if (!L.includes(e.look)) return L.find((k) => !used.includes(k)) || pick(L); const other = L.filter((k) => k !== e.look); return other.length ? other.find((k) => !used.includes(k)) || pick(other) : null; }
  things(id) { return this.places?.lift?.room === id || this.loots.some((l) => l.room === id) || this.step?.mine.some((g) => g.userData.room === id) || this.cams.some((c) => c.brain.room === id) || this.spotlights.some((c) => c.brain.room === id); }
  /** The rooms of the job that was picked, made before it starts. */
  ready() { const S = this.stage, L = this.next.floors[0].looks; if (this.job || !S.halls.finished || [...S.halls.rooms.values()].every((e) => L.includes(e.look))) return; S.halls.clear(); S.ready = null; }

  // ---------- jobs and floors ----------

  begin(job) { this.quit(); this.job = this.last = job; this.at = 0; this.index = 0; this.most = this.chances = this.level.chances + (this.save.items.luck || 0); this.stats = { alarms: 0, caught: 0, loot: 0, of: 0, cash: 0, time: 0 }; this.darts = 1 + (this.save.items.darts || 0); this.prize = null; this.needFloor = true; this.places = null; this.fade = 1; this.fadeTo = 0; this.hold = this.clock + 1; }
  quit() { this.clearFloor(); if (this.liftView) { this.stage.set.remove(this.liftView); this.liftView = null; } this.job = null; this.places = null; this.riding = null; this.stage.speech.clear(); this.stage.board.close(); this.alarmLeft = 0; this.extra = ''; this.freeze = 0; }
  clearFloor() { const S = this.stage; this.step?.dispose(); this.step = null; for (const o of [...this.guards, ...this.cams, ...this.spotlights]) o.view.dispose(); this.laserView?.dispose(); this.laserView = null; for (const l of this.loots) this.lose(l); this.loots = []; this.guards = []; this.cams = []; this.spotlights = []; this.lasers = []; this.flying = []; S.targets.length = 0; S.best = null; S.orbs.list.length = 0; }
  /** Puts guards, cameras, lights, lasers and loot on this floor. */
  setFloor() {
    const S = this.stage, F = this.floor, L = this.level, { house } = S, first = !this.places; this.clearFloor(); this.built = S.ready; this.paths = new Paths(S.nav); this.block = blockers(house, S.shape.walls); this.segs = null; if (first) { this.places = new Places(S); this.makeLift(); } else this.places.clear(); const P = this.places;
    // Lasers in doorways first, then straight across rooms. Never where the player stands.
    const G = gates(house).map((g) => ({ kind: 'gate', ...g })), X = fences(house, S.shape.walls).map((f) => ({ kind: Math.random() < 0.3 && this.at > 0 ? 'rise' : 'fence', ...f })), free = (g) => S.p && Math.abs((g.b[0] - g.a[0]) * (S.p[1] - g.a[1]) - (g.b[1] - g.a[1]) * (S.p[0] - g.a[0])) / (dist(g.a, g.b) || 1) > 0.4, mix = [...G.sort(() => Math.random() - 0.5), ...X.sort(() => Math.random() - 0.5)]; if (Math.random() < 0.5 && X.length > 1) mix.unshift(mix.pop());
    const liftClear = (g) => { const q = P.lift.stand, d = Math.abs((g.b[0] - g.a[0]) * (q[1] - g.a[1]) - (g.b[1] - g.a[1]) * (q[0] - g.a[0])) / (dist(g.a, g.b) || 1); return g.kind === 'gate' || g.room !== P.lift.room || d > 0.4; }, n = F.lasers + (this.hard > 1 ? 1 : 0); this.lasers = mix.filter((g) => free(g) && liftClear(g)).slice(0, n).map((g) => new Laser(g.kind, g.a, g.b, L, { phase: Math.random(), id: g.id || g.room })); for (const l of this.lasers) l.off = 3; this.laserView = new LaserView(S, this.gear, this.lasers); P.lines = this.lasers;
    // Cameras, spotlights and guards, as many as the home has room for
    const M = mounts(house).sort((a, b) => (a.room === S.room) - (b.room === S.room) + (Math.random() - 0.5) * 0.4).slice(0, F.cams ? F.cams + (this.hard > 2 ? 1 : 0) : 0); this.cams = M.map((m) => { const brain = new Camera(m, L); brain.off = 3; return { brain, view: new CameraView(S, this.gear, brain) }; });
    const R = house.rooms.filter((r) => (S.nav.byRoom.get(r.id) || []).filter((k) => S.nav.nodes[k].cost === 1).length > 9).sort(() => Math.random() - 0.5); this.spotlights = Array.from({ length: R.length ? Math.min(F.spots, R.length + 1) : 0 }, (_, i) => { const brain = new Spot(this.paths, R[i % R.length].id, L); brain.off = 3; return { brain, view: new SpotView(S, this.gear, brain) }; });
    const c = F.guards ? Math.min(crowd(S.nav, house), F.guards + L.guards) : 0; this.placing = []; this.guards = (c ? rounds(S.nav, house, c) : []).map((stops, i) => { const brain = new Guard(this.paths, stops, L, Math.random, { chief: F.chief && i === 0 }); brain.reset(S.p, this.placing.map((g) => g.p)); this.placing.push(brain); brain.calm = 5; return { brain, view: new GuardView(S, brain, brain.chief) }; });
    // Extra loot, always where it can be reached
    for (let i = 0; i < (F.loot || 0); i++) this.addLoot(pick(LOOT)); if (first) this.stats.of = this.job.floors.reduce((a, f) => a + (f.loot || 0), 0); const I = this.save.items; this.coins = 3 + 2 * (I.coins || 0); this.jams = 1 + (I.jammer || 0); this.jumped = false; this.ownPos = null;
  }
  makeLift() { const S = this.stage, spot = this.places.door(); this.liftSpot = spot; let g; if (spot.kind === 'wall') { g = this.gear.lift(); g.position.set(spot.p[0] + spot.n[0] * 0.004, 0, spot.p[1] + spot.n[1] * 0.004); g.rotation.y = Math.atan2(spot.n[0], spot.n[1]); } else { g = new THREE.Group(); const m = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.36, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x58ff9a, transparent: true, opacity: 0.75, depthWrite: false, fog: false })); m.position.y = 0.015; g.add(m); g.position.set(spot.p[0], 0, spot.p[1]); } this.liftView = g; S.set.add(g); this.lightLift(); }
  lightLift() { const S = this.stage, g = this.liftView; if (!g) return; const e = S.halls.rooms.get(this.liftSpot.room); g.userData.air = e?.air; S.adopt(g); g.userData.set?.(0); }
  addLoot(kind) { const S = this.stage, P = this.places, spot = (Math.random() < 0.7 && P.top()) || P.floor(), g = this.gear.item(null, kind), y = spot.kind === 'top' ? spot.y : 0.78, stand = spot.kind === 'top' ? null : this.gear.stand(0.78, 0.26), half = g.userData.low ? 0.002 : g.userData.half[1]; const air = S.halls.rooms.get(spot.room).air; for (const k of [g, stand]) if (k) { k.position.set(spot.p[0], k === g ? y + half : 0, spot.p[1]); k.userData.air = air; S.adopt(k); S.set.add(k); } g.rotation.y = Math.random() * 6; const l = { g, stand, room: spot.room, p: spot.p, y, spot, kind }; l.aim = S.add({ p: () => g.position.toArray(), r: 0.11, title: kind.name, line: `$${Math.round(kind.value * this.level.pay)}  hold to take`, hold: 0.8 / this.quick, reach: 2, colour: [1, 0.8, 0.35], run: () => { this.stats.loot++; const v = Math.round(kind.value * this.level.pay); this.stats.cash += v; const p = g.position.toArray(); this.lose(l); this.loots.splice(this.loots.indexOf(l), 1); S.sparks.emit(p, 40, { colour: [1, 0.8, 0.35], speed: 0.7, size: 0.03, goal: () => this.tip() }); S.play('coin', null, { gain: 0.6 }); this.app.input.pulse(0.5, 90); S.tell(`${kind.name}: +$${v}`, 3, '#ffd98a'); } }); this.loots.push(l); }
  lose(l) { const S = this.stage; S.set.remove(l.g); if (l.stand) S.set.remove(l.stand); S.remove(l.aim); l.spot.done = true; }

  start() { const s = this.floor.steps[this.index]; this.places.last = null; this.step = new KINDS[s.do](this, s); if (s.text) this.tellLater = { text: s.text, at: this.clock + 0.2 }; }
  finished() {
    const s = this.step, last = this.index >= this.floor.steps.length - 1; s.dispose(); this.step = null; this.hold = this.clock + 0.7; if (!last) { this.index++; return; } if (this.at >= this.job.floors.length - 1) return this.won(); this.ride();
  }
  /** Down (or up) to the next floor: dark for a moment while everything out there changes. */
  ride() { const S = this.stage; this.clearFloor(); this.at++; this.index = 0; this.riding = { t: 0 }; this.fadeTo = 1; S.halls.order(S.room, this.floor.looks[0]); S.play('clunk', null, { gain: 0.6 }); }
  riding2(dt) {
    const S = this.stage, r = this.riding; r.t += dt; S.sound.keep('hum', 0.12, 0.36); if (!r.said && r.t > 0.7) { r.said = true; S.tell(`Floor ${this.at + 1} of ${this.job.floors.length}`, 3); } if (!S.halls.job && !r.swapped) S.halls.order(S.room, this.floor.looks[0]); // somebody else was being made
    if (!r.swapped && S.halls.ordered && this.fade > 0.94 && r.t > 1.8) { r.swapped = true; S.halls.swap(); S.nextSight = 0; } if (r.swapped) { this.riding = null; this.needFloor = true; this.fadeTo = 0; this.lightLift(); S.play('beep', null, { gain: 0.5, rate: 0.75 }); this.hold = this.clock + 1.2; }
  }
  won() {
    const { save, stats, job } = this, L = this.level, value = job.floors.flatMap((f) => f.steps).reduce((v, s) => v + (s.item ? this.value(s.item) : s.do === 'scan' ? this.value('painting') : 0), 0), st = rate(stats), pay = Math.round((value * L.pay * (1 + 0.25 * (st - 1)) + stats.cash) / 10) * 10; this.result = { ...stats, stars: st, pay }; save.money += pay; if (job.odd) save.odd++; else { const r = save.jobs[job.id]; if (!r || st + 3 * save.level >= r.stars + 3 * r.level) save.jobs[job.id] = { stars: st, level: save.level }; } save.best = Math.max(save.best, pay); this.keep(); this.stage.play('fanfare', null, { gain: 0.6 }); this.app.sound.play('crowd', null, { gain: 0.25 }); this.quit(); if (!job.odd) this.next = this.upcoming; this.app.menuOpen = true; this.cheer = performance.now() + 4500; this.app.go('won');
  }
  value(k) { return ITEMS[k]?.value || 0; }
  failed() { this.quit(); this.next = this.last; this.app.menuOpen = true; this.app.go('failed'); }

  // ---------- being seen ----------

  /** How far it is to walk somewhere. */
  way(goal) { const S = this.stage, r = S.route({ room: goal.room, p: goal.p, entry: S.entry }); return r ? r.d : 99; }
  get goggles() { return !!this.save.items.goggles; }
  tip() { return this.tool ? this.app.toHouse(this.tool.tip().toArray()) : this.stage.eye; }
  say(lines) { const S = this.stage; S.play('radio', null, { gain: 0.25 }); S.speech.say(lines.map(([who, text]) => [this.voices[who] = this.voices[who] || WHO[who], text])); }
  calmDown() { this.alarmLeft = 0; for (const { brain } of this.guards) { if (brain.awake) brain.back(); brain.meter = 0; brain.calm = 25; } }
  lasersOff() { for (const l of this.lasers) l.cut = true; if (this.lasers.length) this.tell('Lasers down on this floor', 3, '#9dffb0'); }
  camsOff() { for (const c of this.cams) c.brain.off = 1e9; if (this.cams.length) this.tell('The cameras see an empty room now', 3, '#9dffb0'); }
  alarm(why) {
    if (this.freeze > 0 || this.hush > 0) return; const S = this.stage, again = this.alarmLeft > 0; this.alarmLeft = this.level.search + 6; if (again) return; this.stats.alarms++; S.play('alert', null, { gain: 0.6 }); this.app.input.pulse(1, 250); const awake = this.guards.filter((g) => g.brain.awake); for (const { brain } of awake) brain.alert(S.p); this.locked = awake.length ? 0 : 3.2;
    S.tell(awake.length ? `${why} Guards are coming. Walk away and stay out of the red.` : `${why} The doors are locking!`, 5, '#ffb3a8');
  }
  caught(text) { const S = this.stage; if (this.freeze > 0) return; this.stats.caught++; this.chances--; this.freeze = 2.6; this.fadeTo = 0.94; this.veil.material.color.set(0x000000); this.alarmLeft = 0; this.locked = 0; S.board.close(); S.play('deny', null, { gain: 0.6 }); this.app.input.pulse(1, 400); S.tell(this.chances > 0 ? `${text} You talk your way out. ${this.chances} ${this.chances > 1 ? 'chances' : 'chance'} left.` : `${text} No chances left.`, 3.4, '#ffb3a8'); }

  watch(dt, t) {
    const S = this.stage, eye = S.eye[1], key = Math.round(eye * 10); if (this.segKey !== key || !this.segs) { this.segKey = key; this.segs = this.block.above(eye); }
    if (this.ownPos) { const v = dist(S.p, this.ownPos) / Math.max(dt, 1e-3); this.pace += (Math.min(v, 4) - this.pace) * Math.min(1, dt * 4); } this.ownPos = [...S.p]; const loud = this.pace > 1.45; if (loud && t > (this.warned || 0)) { this.warned = t + 7; S.tell('Slow down. Walk softly. They can hear you.', 3); }
    this.hush = Math.max(0, this.hush - dt); this.quiet = Math.max(0, this.quiet - dt); const who = { p: S.p, eye, loud, hidden: this.hush > 0 }, L = this.level, through = this.goggles; let top = 0, chased = false;
    for (const o of this.guards) {
      const b = o.brain, was = b.mode, news = b.update(dt, who, this.segs), rim = b.awake ? cone(this.segs, b.p, b.eyeYaw, L.fov, b.range) : []; if (o.view.update(dt, t, rim, { through, talking: false })) S.play('step', [b.p[0], 0.1, b.p[1]], { gain: b.mode === 'chase' ? 0.55 : 0.34, rate: 0.95 + Math.random() * 0.1, doors: S.open(S.p, b.p) ? 0 : 1 });
      const at = [b.p[0], 1.6, b.p[1]]; if (news === 'huh') { S.play('huh', at, { gain: 0.8 }); this.app.input.pulse(0.4, 90); } else if (news === 'hey') { S.play('hey', at, { gain: 1 }); S.play('alert', null, { gain: 0.35 }); this.app.input.pulse(0.9, 180); if (t > (this.chaseTold || 0)) { this.chaseTold = t + 14; S.tell('Spotted! Walk, do not run. Get a wall between you.', 5, '#ffb3a8'); } for (const q of this.guards) if (q !== o && dist(q.brain.p, b.p) < 5) q.brain.alert(S.p); } else if (news === 'lost') S.play('huh', at, { gain: 0.6, rate: 0.85 }); else if (news === 'gone' && was !== 'look') S.play('radio', at, { gain: 0.4 }); else if (news === 'caught') return this.caught('Caught!');
      if (b.awake && Math.random() < dt * 0.02) S.play('radio', at, { gain: 0.3, doors: S.open(S.p, b.p) ? 0 : 1 }); if (b.awake) top = Math.max(top, b.seen || b.mode === 'chase' ? b.meter : b.meter * 0.6); chased = chased || b.mode === 'chase';
    }
    for (const o of this.cams) { const b = o.brain, ring = b.update(dt, t, who, this.segs); if (b.off <= 0) top = Math.max(top, b.meter); const rim = b.eye && b.off <= 0 ? cone(this.segs, b.eye, b.yaw, b.half, b.range) : []; S.orbs.list.push(o.view.update(dt, t, rim.length ? rim : [b.p], through)); if (ring) { b.off = 6; this.alarm('A camera saw you!'); } }
    for (const o of this.spotlights) { const b = o.brain, inside = b.room === S.room; const ring = b.update(dt, inside ? who : { ...who, hidden: true }); top = Math.max(top, b.meter); o.view.update(t); if (ring) { b.off = 5; this.alarm('Caught in the light!'); } }
    let near = 9; for (const l of this.lasers) { l.update(dt, t); if (l.live && l.on > 0.5) { const m = [(l.a[0] + l.b[0]) / 2, (l.a[1] + l.b[1]) / 2], d = dist(m, S.p); if (S.open(S.p, m) || d < 1) near = Math.min(near, d); } if (this.hush <= 0 && l.touches(S.p, eye)) { l.off = 4; S.play('zap', null, { gain: 0.5 }); this.alarm('You touched a laser!'); } } this.laserView.update(t); if (near < 2.4) S.sound.keep('laser', 0.05 * (1 - near / 2.6));
    if (top > this.meter + 0.02 && t > (this.tickAt || 0)) { this.tickAt = t + 0.34 - 0.2 * top; S.play('tick', null, { gain: 0.15 + 0.35 * top, rate: 0.7 + top * 0.6 }); this.app.input.pulse(0.1 + 0.4 * top, 20); } this.meter = top; this.chased = chased;
    if (this.locked > 0) { this.locked -= dt; if (this.locked <= 0 && this.alarmLeft > 0) this.caught('Locked in!'); }
    if (this.alarmLeft > 0) { this.alarmLeft -= dt; if (chased) this.alarmLeft = Math.max(this.alarmLeft, 3); if (t > (this.sirenAt || 0)) { this.sirenAt = t + 1.6; S.play('siren', null, { gain: 0.22 }); } const on = 0.5 + 0.5 * Math.sin(t * 6.2); for (const e of S.halls.rooms.values()) if (e.group.visible) for (const p of e.air.beacons || []) { S.orbs.list.push([p[0], p[1], p[2], 0.05 + 0.05 * on, 1.2 * on + 0.1, 0.05, 0.03]); } if (this.alarmLeft <= 0) { S.tell('The alarm stops. They think it was a mouse.', 4); S.play('radio', null, { gain: 0.4 }); } }
  }

  // ---------- gadgets ----------

  left(k) { return k === 'coin' ? this.coins : k === 'jam' ? this.jams : this.darts; }
  /** What the gadget is pointing at. */
  find(kind) {
    const S = this.stage, { ray } = S; if (!ray) return null; if (kind === 'coin') { const f = Math.hypot(ray.d[0], ray.d[2]) || 1e-3, u = [ray.d[0] / f, ray.d[2] / f], o = [ray.o[0], ray.o[2]], floor = ray.d[1] < -0.02 ? (ray.o[1] - 0.02) / -ray.d[1] * f : 9, wall = reach(S.shape.walls, o, u, 9) - 0.12, d = Math.max(0.3, Math.min(floor, wall, 6)); return { p: [o[0] + u[0] * d, 0.02, o[1] + u[1] * d] }; }
    const list = kind === 'dart' ? this.guards.filter((g) => g.brain.awake).map((g) => ({ o: g, p: [g.brain.p[0], 1.25, g.brain.p[1]], wide: 0.3 })) : [...this.cams.filter((c) => c.brain.off <= 0).map((c) => ({ o: c, p: c.view.group.position.toArray(), wide: 0.22 })), ...this.spotlights.filter((c) => c.brain.off <= 0).flatMap((c) => [{ o: c, p: [c.brain.p[0], 0.05, c.brain.p[1]], wide: 0.45 }, { o: c, p: c.view.top, wide: 0.25 }]), ...this.lasers.filter((l) => l.live).flatMap((l) => [0.3, 0.5, 0.7].map((k) => ({ o: { brain: l }, p: [l.a[0] + (l.b[0] - l.a[0]) * k, 1.1, l.a[1] + (l.b[1] - l.a[1]) * k], wide: 0.45 })))]; let best = null, score = Infinity;
    for (const c of list) { const v = c.p.map((k, i) => k - ray.o[i]), along = v[0] * ray.d[0] + v[1] * ray.d[1] + v[2] * ray.d[2]; if (along < 0.2 || along > 7 || !S.open(S.p, [c.p[0] + (S.p[0] - c.p[0]) * 0.08, c.p[2] + (S.p[1] - c.p[2]) * 0.08])) continue; const off = Math.hypot(...v.map((k, i) => k - ray.d[i] * along)), room = c.wide + along * 0.06; if (off < room && off / room < score) { score = off / room; best = c; } } return best;
  }
  use() {
    const S = this.stage, k = this.gadget; if (this.left(k) <= 0) { S.play('deny', null, { gain: 0.3 }); return S.tell(k === 'dart' ? 'No darts left on this job.' : 'None left on this floor.', 2.5); } const hit = this.find(k); if (!hit) { S.play('deny', null, { gain: 0.25 }); return S.tell(k === 'jam' ? 'Point at a camera, spotlight or laser first.' : 'Point at a guard first.', 2.5); } this.app.input.pulse(0.6, 60);
    if (k === 'coin') { this.coins--; this.flying.push({ from: this.tip(), to: hit.p, t: 0, long: 0.35 + 0.12 * dist([this.tip()[0], this.tip()[2]], [hit.p[0], hit.p[2]]) }); S.play('whoosh', null, { gain: 0.25, rate: 1.5 }); }
    else if (k === 'jam') { this.jams--; hit.o.brain.off = (hit.o.brain instanceof Laser ? 11 : 16); S.play('zap', hit.p, { gain: 0.6 }); S.sparks.emit(hit.p, 40, { colour: [0.5, 0.85, 1], speed: 1, size: 0.025, life: 0.6 }); this.flash = { a: this.tip(), b: hit.p, t: 0.25, c: [0.4, 0.8, 1] }; S.tell('Jammed for a few seconds', 2.5, '#a8dcff'); }
    else { this.darts--; hit.o.brain.dart(32); S.play('dart', null, { gain: 0.7 }); S.play('huh', hit.p, { gain: 0.6, rate: 0.7, delay: 0.3 }); this.flash = { a: this.tip(), b: hit.p, t: 0.2, c: [0.7, 0.6, 1] }; S.tell('Sweet dreams. About half a minute.', 3, '#cdbcff'); }
  }
  gadgets(dt, t) {
    const S = this.stage; for (const f of [...this.flying]) { f.t += dt / f.long; const k = Math.min(1, f.t), p = f.from.map((v, i) => v + (f.to[i] - v) * k); p[1] += Math.sin(k * Math.PI) * 0.45; S.orbs.list.push([...p, 0.012, 1, 0.8, 0.3]); if (k >= 1) { this.flying.splice(this.flying.indexOf(f), 1); S.play('coin', f.to, { gain: 0.8 }); S.sparks.emit(f.to, 14, { colour: [1, 0.8, 0.3], speed: 0.5, fall: 2, size: 0.02 }); const q = [f.to[0], f.to[2]]; for (const { brain } of this.guards) if (this.walk(brain.p, q) < 8) brain.curious(q, 5); } }
    if (this.flash) { this.flash.t -= dt; if (this.flash.t <= 0) this.flash = null; } if (!S.best && !S.board.open && this.left(this.gadget) > 0) { const h = this.find(this.gadget); if (h) { const c = this.gadget === 'coin' ? [0.8, 0.6, 0.2] : this.gadget === 'jam' ? [0.4, 0.8, 1] : [0.7, 0.6, 1]; S.orbs.list.push([...h.p, this.gadget === 'coin' ? 0.007 : 0.02 + 0.004 * Math.sin(t * 7), ...c]); } }
  }
  walk(a, b) { const { paths } = this; return paths.far(paths.near(a), paths.near(b)); }

  // ---------- controls ----------

  action(a) {
    const S = this.stage; if (!this.running || this.freeze > 0 || this.riding) return; if (a === 'trigger') { if (S.board.press()) return void this.app.input.pulse(0.3, 30); if (this.step?.press(a)) return; if (S.speech.busy) S.speech.next(this.clock); }
    if (a === 'finish') { if (S.board.open) return S.board.close(); this.use(); } if (a === 'undo') { this.gadget = GADGETS[(GADGETS.indexOf(this.gadget) + 1) % 3]; S.play('click', null, { gain: 0.4 }); this.app.input.pulse(0.25, 30); if (!S.speech.busy) S.tell(`${TOLD[this.gadget]}. ${this.left(this.gadget)} left.`, 3); }
  }
  /** For testing: finishes whatever is being done right now. */
  skip() { if (this.step) this.step.over = true; }

  frame({ dt, seconds, wall, world, running, inp, shown }) {
    const { app } = this, S = this.stage; this.running = running && !!this.job; if (MENUS.includes(app.screen.name) && !this.job) { try { if (app.screen.name === 'brief') this.ready(); S.prepare(app.house); } catch (e) { console.error(e); app.fault = e.message; app.buildWorld(); } const p = Math.round(S.part * 100); if (p !== this.shownPart) { this.shownPart = p; app.dirty = true; } }
    if (this.running) { this.clock += dt; this.stats.time += dt; this.save.time += dt; } const t = this.clock; this.holder.visible = world && S.halls.finished && inp.point.ok && !!this.job; S.frame(dt, t, inp, world); if (!world || !S.halls.finished || !this.job) { S.words(dt, t, false); this.veil.visible = false; return; }
    if (!this.gear && S.scenery.loaded) { this.gear = new Gear(S); this.tool = new Tool(S, this.gear); this.holder.add(this.tool.group); } const g = this.tool.group; inp.point.matrix.decompose(g.position, g.quaternion, g.scale); g.userData.air = S.air; if (!this.litAt || t > this.litAt || this.litRoom !== S.entry) { this.litAt = t + 0.5; this.litRoom = S.entry; S.shine(g.userData.materials, S.p, 1.2, 1.3); }
    if (this.running) this.play(dt, t, inp); S.words(dt, t, shown && this.running); const v = this.veil; v.position.set(...S.eye); this.fade += (this.fadeTo - this.fade) * Math.min(1, dt * 4); if (this.alarmLeft > 0 && this.fade < 0.2 && !this.fadeTo) { v.material.color.set(0xff1008); v.material.opacity = 0.05 + 0.06 * (0.5 + 0.5 * Math.sin(t * 6.2)); } else { v.material.color.set(0x000000); v.material.opacity = this.fade; } v.visible = this.running && v.material.opacity > 0.01;
    this.tool.draw({ gadget: this.gadget, left: this.left(this.gadget) ?? 0, chances: this.chances, most: this.most, meter: this.meter, alarm: this.alarmLeft, goal: this.goalText, cash: this.stats.cash, extra: this.extra }); this.tool.colour(this.alarmLeft > 0 ? [1, 0.1, 0.05] : this.meter > 0.3 ? [1, 0.6, 0.1] : [0.3, 0.8, 1], 2.4); app.sound.ambience(0); if (this.running) this.music(dt, t);
  }

  play(dt, t, inp) {
    const S = this.stage; S.orbs.list.length = 0; if (this.riding) return this.riding2(dt); if (this.freeze > 0) { this.freeze -= dt; if (this.freeze <= 0) { if (this.chances <= 0) return this.failed(); this.fadeTo = 0; for (const { brain } of this.guards) if (brain.awake) brain.reset(S.p, this.guards.filter((o) => o.brain !== brain).map((o) => o.brain.p)); for (const l of this.lasers) l.off = Math.max(l.off, 5); for (const o of [...this.cams, ...this.spotlights]) o.brain.off = Math.max(o.brain.off, 5); } return; }
    if (this.needFloor || this.built !== S.ready) { if (this.built !== S.ready && !this.needFloor) { this.places = null; if (this.liftView) S.set.remove(this.liftView); this.index = 0; } this.needFloor = false; this.setFloor(); }
    this.watch(dt, t); if (this.freeze > 0 || !this.job) return; if (this.step?.lost) { this.step.dispose(); this.step = null; } if (!this.step && t > (this.hold || 0)) this.start(); if (this.tellLater && t > this.tellLater.at && !S.speech.busy) { S.tell(this.tellLater.text, 7); this.tellLater = null; }
    const hit = S.aim(dt, inp.held, true); this.gadgets(dt, t); if (this.step) { this.step.update(dt, t, { held: inp.held, inp }); if (this.step?.over) this.finished(); } if (!this.job || this.riding) return;
    const end = this.flash ? this.flash.b : hit && !(this.step?.using) ? S.where(hit) : null; if (end) S.beam.set(this.flash ? this.flash.a : this.tip(), end, this.flash ? this.flash.c : hit.colour, t, this.flash ? 0.012 : 0.006, this.flash ? 1 : 0.12, 1); else S.beam.hide();
    const goal = this.step?.goal; if (goal && (goal.room !== S.room || dist(goal.p, S.p) > (goal.soft ? 2.2 : 1.1))) S.trail(dt, { room: goal.room, p: goal.p, entry: S.entry }, [0.3, 0.75, 1]); if (this.save.items.lens) for (const l of this.loots) if (Math.random() < dt * 5) S.sparks.emit([l.p[0], l.y + 0.1, l.p[1]], 1, { colour: [1, 0.8, 0.35], v: [0, 0.4, 0], speed: 0.12, spread: 0.1, size: 0.03, life: 1.5 });
    for (const l of this.loots) if (l.kind.made && Math.random() < dt * 1.2) S.sparks.emit([l.p[0], l.g.position.y + 0.03, l.p[1]], 1, { colour: [1, 0.9, 0.6], speed: 0.02, spread: 0.05, size: 0.022, life: 0.5 });
  }

  /** A soft walking bass and brushes. Faster when it gets tight. */
  music(dt, t) {
    const S = this.stage, hot = this.chased || this.alarmLeft > 0 ? 2 : this.meter > 0.25 ? 1 : 0; this.beatAt = this.beatAt ?? t; if (t < this.beatAt || S.speech.now) { if (S.speech.now) this.beatAt = t + 0.3; return; } this.beatAt = Math.max(t - 0.1, this.beatAt) + [0.31, 0.27, 0.22][hot]; const i = this.beat = ((this.beat ?? -1) + 1) % 64, bar = Math.floor(i / 16), root = [0, 0, 5, 3][bar], line = [0, null, 3, null, 5, null, 6, 7, null, null, 10, null, 7, null, 5, 3][i % 16], up = (n) => 2 ** ((n + root) / 12);
    if (line !== null) S.play('bass', null, { gain: 0.2 + 0.05 * hot, rate: up(line) }); if (i % 4 === 2) S.play('hat', null, { gain: 0.07 }); if (hot && i % 2) S.play('hat', null, { gain: 0.05, rate: 1.3 }); if (bar === 3 && [3, 6, 11].includes(i % 16) && !hot) S.play('pizz', null, { gain: 0.11, rate: up([12, 15, 10][[3, 6, 11].indexOf(i % 16)]) * 1.0 }); if (hot === 2 && i % 8 === 0) S.play('pizz', null, { gain: 0.2, rate: up(12) });
  }
}
