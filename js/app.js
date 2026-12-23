// App flow: align -> map -> preview. Knows nothing about WebXR itself; input modules feed it poses and actions.
import * as THREE from 'three';
import * as H from './house.js';
import { applyRigid, area, compose, dist, distToOutline, fitRigid, identity, invert, pointInPoly } from './geom.js';
import { Anchors, disagreement, ease, rigidOf } from './anchors.js';
import { Asylum } from './asylum.js';
import { Flashlight } from './torch.js';
import { Round } from './round.js';
import { Surfaces } from './textures.js';
import { Sound } from './audio.js';
import { clearance, revealFor, safetyShape } from './safety.js';
import { HouseView, Veil, blackoutDome } from './view.js';
import { Panel, PANEL } from './panel.js';

const ALIGN_WARN = 0.10;    // metres A-B may differ from the saved distance
const CLOSE = 0.15;         // touching this near corner 1 closes the room
const ANCHOR_WAIT = 10000;  // ms to wait for the headset to recognise saved anchors
const BREAK_AFTER = 20 * 60000;

const HOW = {
  room: 'Touch each floor corner in order with the yellow ball, then pull the trigger. Touch corner 1 again (or squeeze the grip) to finish.\nCorner blocked? Hold the ball straight above it.',
  door: 'Touch both sides of the opening, at the wall. Any height is fine.',
  furniture: 'Touch the TOP corners.\n4 or more = the exact shape and angle\n3 = three corners\n2 = opposite corners (lined up with the wall)\nChair or couch? Touch the top of the ARMRESTS at the corners (no armrests: the seat). You can add the back next. Then squeeze the grip.',
  back: 'Touch the TOP of the back once, in the middle of its front edge. That sets which side it is on, how tall it is and how thick it is.',
  hazard: 'Touch the floor around the danger area: 2 opposite corners, or 3 or more around it. For glass, touch both ends. Then squeeze the grip.',
};

const clock = (t) => `${Math.floor(t / 60)} min ${Math.floor(t % 60)} s`;

export class App {
  constructor({ scene, camera, store, settings, saveSettings, input, desktop, renderer }) {
    Object.assign(this, { scene, camera, store, settings, saveSettings, input, desktop, renderer });
    this.house = store.load();
    this.align = identity(); this.aligned = false;
    this.anchors = new Anchors();
    this.view = new HouseView(); this.panel = new Panel();
    this.dome = blackoutDome(); this.dome.visible = false;
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffe14d, fog: false }));
    this.stalk = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.004, 0.05), this.ball.material);
    this.dot = new THREE.Mesh(new THREE.SphereGeometry(0.006, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, transparent: true, depthTest: false }));
    this.dot.renderOrder = 1001;
    this.surfaces = new Surfaces(renderer); this.surfaces.ready.then(() => { this.dirty = true; });
    this.asylum = new Asylum(this.surfaces); this.torch = new Flashlight(this.surfaces, settings.hand); this.veil = new Veil(); this.sound = new Sound();
    this.reveal = 1; this.shape = null; this.near = { d: Infinity, outside: false };
    this.world = new THREE.Group(); this.world.add(this.asylum.root); // same frame as view.root
    scene.fog = new THREE.FogExp2(0x070a08, 0.12);
    scene.add(this.view.root, this.world, this.torch.group, this.torch.dust, this.veil.mesh, this.panel.mesh, this.dome, this.ball, this.stalk, this.dot);
    this.round = new Round(this);
    this.screen = { name: 'home' }; this.draft = null; this.toast = null;
    this.showRoom = false; this.menuOpen = true; this.dirty = true;
    this.headRef = [0, 1.6, 0]; this.headDir = [0, -1]; this.fps = 0; this.frames = 0; this.fpsAt = 0; this.mapAt = null;
    this.setDetail(settings.detail ?? 2); this.slow = 0;
    this.rebuild();
  }

  // ---------- session ----------

  begin(session, floorSpace = null) {
    this.floorSpace = floorSpace; this.wide = { state: 'off' };
    this.started = performance.now(); this.breakAt = this.started + BREAK_AFTER;
    this.draft = null; this.toast = null; this.showRoom = false; this.menuOpen = true; this.placed = false; this.resume = null; this.lost = false;
    this.align = identity(); this.aligned = !this.house.rooms.length; this.lastRoom = null;
    this.anchors.reset();
    if (session) this.anchors.start(session, this.house);
    if (this.aligned) this.go('home');
    else if (session && this.house.rooms.some((r) => r.anchor)) { this.searchUntil = this.started + ANCHOR_WAIT; this.go('search'); }
    else this.startAlign();
    this.rebuild();
  }

  end() { this.anchors.reset(); this.draft = null; }

  /** The headset moved its origin. T = where the new origin is, seen from the old one, or null if unknown. */
  onReset(T) {
    if (!this.house.rooms.length && !this.draft) return;
    // Corners touched before the jump are in the old coordinates, so start that touch again.
    if (this.house.rooms.length && ['align', 'alignWarn'].includes(this.screen.name)) this.startAlign(this.screen.room);
    if (T) {
      this.align = compose(invert(T), this.align);
      if (!this.aligned || !this.house.rooms.length) return;
      this.resume = this.screen.name === 'confirm' ? this.resume : this.screen;
      this.menuOpen = true; this.go('confirm'); this.say('The headset recentred. The map moved with it. Check that it still lines up.', 'info', 12000);
      return;
    }
    if (!this.house.rooms.length) { this.draft = null; this.aligned = true; this.align = identity(); this.go('home'); this.say('The headset recentred and lost the corners touched so far. Start the room again.', 'bad'); }
    else { const back = this.screen.name === 'play' ? this.screen : null; this.aligned = false; this.menuOpen = true; this.startAlign(); this.resume = back; this.say('The headset recentred. Touch two corners to line the map up again.', 'bad', 12000); }
    this.rebuild();
  }

  /** Whole-house mode: carry on in unbounded space, set up so every coordinate stays exactly the same. */
  goWide(frame) {
    const w = this.wide;
    const p = w.space && frame.getPose(this.floorSpace, w.space);
    if (p) {
      const o = rigidOf(p);
      const space = w.space.getOffsetReferenceSpace(new XRRigidTransform({ x: o.x, y: o.y, z: o.z }, { x: 0, y: Math.sin(o.yaw / 2), z: 0, w: Math.cos(o.yaw / 2) }));
      this.renderer.xr.setReferenceSpace(space);
      this.wide = { state: 'on', offset: o };
    } else if (performance.now() - w.since > 8000) { this.wide = { state: 'refused' }; this.say('Whole-house mode did not start, so the normal boundary still applies.', 'info', 12000); }
  }

  /** T is measured in raw unbounded space; the app works in the floor-level version of it. */
  onWideReset(T) {
    if (this.wide.state !== 'on') return;
    const o = this.wide.offset;
    this.onReset(T && compose(invert(o), compose(T, o)));
  }

  // ---------- helpers ----------

  toHouse(ref) { return applyRigid(invert(this.align), ref); }
  headHouse() { const h = this.toHouse(this.headRef); return [h[0], h[2]]; }
  room(id = this.screen.room) { return H.roomById(this.house, id); }
  here() { return this.aligned ? H.roomAt(this.house, this.headHouse()) : null; }
  go(name, extra = {}) { if (name === 'home') this.resume = null; this.screen = { name, ...extra }; this.dirty = true; }
  say(text, kind = 'ok', ms = 6000) {
    this.toast = { text, kind, until: performance.now() + ms }; this.dirty = true;
    if (kind === 'bad') this.menuOpen = true;
    this.input.pulse(kind === 'bad' ? 0.9 : 0.4, kind === 'bad' ? 220 : 60);
  }
  save() {
    if (!this.store.save(this.house)) this.say(this.store.error, 'bad');
    this.onSaved?.(); this.rebuild();
  }
  rebuild() {
    const s = this.screen;
    this.view.buildWire(this.house, ['align', 'confirm', 'alignWarn'].includes(s.name) ? this.room(s.room || this.alignRoom) : null);
    this.drawDraft(); this.dirty = true;
  }
  drawDraft() {
    const d = this.draft;
    this.view.buildDraft(d ? d.points : [], d && d.kind !== 'door');
  }

  // ---------- alignment ----------

  startAlign(roomId = null) {
    const room = this.room(roomId) || this.here() || this.house.rooms[0];
    this.alignRoom = room.id;
    this.go('align', { room: room.id, touches: [] }); this.rebuild();
  }

  touchAlign(tip) {
    const s = this.screen, room = this.room();
    s.touches.push([...tip]);
    if (s.touches.length === 1) return this.say('Corner A recorded. Now touch corner B.');
    const saved = H.refCorners(room), t = s.touches;
    const now = dist([t[0][0], t[0][2]], [t[1][0], t[1][2]]), diff = now - dist(...saved);
    // Pink posts and the map both name these corners, so h[0] is always A.
    const low = t.filter((p) => Math.abs(p[1]) < 0.25);
    const y = low.length ? low.reduce((k, p) => k + p[1], 0) / low.length : this.align.y;
    const fit = (a, b) => fitRigid([{ h: saved[0], r: [a[0], a[2]] }, { h: saved[1], r: [b[0], b[2]] }], y);
    const result = { fit: fit(t[0], t[1]), flipped: fit(t[1], t[0]), diff };
    if (Math.abs(diff) > ALIGN_WARN) { this.go('alignWarn', { room: room.id, ...result }); this.input.pulse(1, 300); } else this.useAlign(result, room.id);
  }

  useAlign(result, roomId) {
    this.before = this.before || { align: this.align, aligned: this.aligned };
    this.align = result.fit; this.touched = { ...result, room: roomId }; this.aligned = true;
    this.go('confirm', { room: roomId });
    this.say(`Aligned. The corners were ${Math.abs(result.diff * 100).toFixed(0)} cm off the saved distance.`); this.rebuild();
  }

  confirmAlign() {
    // On a fresh launch every anchor follows the touched corners; a quick re-check only moves that room's anchor.
    if (this.touched) this.anchors.rebase(this.house, this.align, this.before?.aligned ? this.touched.room : null);
    this.touched = this.before = null;
    const back = this.resume; this.resume = null;
    if (back) { this.screen = back; if (back.name === 'play') this.play(); } else this.go('home');
    this.save();
  }

  trackAnchors(frame, time, dt) {
    const s = this.screen.name, ref = this.renderer.xr.getReferenceSpace();
    this.anchors.update(frame, ref);
    const est = this.anchors.estimate(this.house, this.headRef);
    if (s === 'search') {
      if (est) {
        this.align = est; this.aligned = true; this.go('confirm'); this.say('Found your home from the saved anchors.'); this.rebuild();
      } else if (performance.now() > this.searchUntil) { this.startAlign(); this.say('The headset did not recognise the saved anchors. Touch two corners instead.', 'info', 9000); }
      return;
    }
    if (!this.aligned || ['align', 'alignWarn', 'confirm'].includes(s)) return;
    if (est) {
      const { d, yaw } = disagreement(this.align, est, this.headRef);
      if (d > 0.5) {
        if (!this.warned) { this.warned = true; this.say(`The anchors and the map disagree by ${(d * 100).toFixed(0)} cm. Use "Re-check corners".`, 'bad', 12000); }
      } else {
        this.warned = false;
        if (d > 0.015 || yaw > 0.009) this.align = ease(this.align, est, this.headRef, 1 - Math.exp(-dt / 1.5));
      }
    }
    if (this.house.rooms.length && this.input.hasHead)
      this.anchors.maintain(frame, ref, this.house, this.here(), this.headRef, this.align, time, () => this.save(), this.floorSpace);
  }

  // ---------- the asylum ----------

  ready() { if (this.buildAsylum()) { this.round.director = null; this.go('ready'); } }

  /** False, with a message, when the asylum cannot be drawn: better to stay in the real room than in the dark. */
  buildAsylum() {
    try { this.asylum.build(this.house); } catch (e) { console.error(e); this.fault = e.message; }
    if (!this.asylum.key || this.fault) { this.go('home'); this.say(`The asylum could not be drawn, so you are staying in your real room. Please report this: ${this.fault}`, 'bad', 30000); this.fault = null; return false; }
    this.shape = safetyShape(this.house, { furniture: this.settings.nearFurniture === true });
    return true;
  }

  /** Also used to come back after a recenter or a break: always starts fully in the real room and fades in. */
  play() {
    if (!this.buildAsylum()) return;
    this.reveal = 1; this.showRoom = false; this.menuOpen = false; this.lost = false; this.torch.setHand(this.settings.hand); this.round.resume(this.house); this.go('play');
  }
  /** 2 high, 1 medium, 0 low. */
  setDetail(n) { this.detail = n; this.surfaces.setDetail(n); this.torch.setDetail(n); this.dirty = true; }

  /** Smoothness comes first: if the headset cannot keep up for five seconds in a row, detail steps down and stays down. */
  keepSmooth() {
    const rate = this.renderer.xr.getSession?.()?.frameRate || 72;
    if (this.desktop || this.picked || !this.detail || !this.world.visible || !this.surfaces.loaded) { this.slow = 0; return; }
    this.slow = this.fps < rate * 0.88 ? this.slow + 1 : 0;
    if (this.slow >= 5) { this.slow = 0; this.setDetail(this.detail - 1); this.settings.detail = this.detail; this.saveSettings(); }
  }
  get playing() { return this.screen.name === 'play'; }

  /** The headset menu came up or the headset came off: pause instead of leaving the player blind. */
  interrupted() { if (this.playing && !this.showRoom) this.toggleRoom(); }

  /** Fades the real room in near anything solid. Runs every frame while the asylum is showing. */
  keepSafe(seconds, dt) {
    const known = this.input.hasHead && this.aligned;
    this.near = known ? clearance(this.shape, this.headHouse()) : { d: 0, hazard: 0, outside: true };
    const want = revealFor(this.near);
    // Quick to show the real room, slower to hide it again.
    this.reveal += (want - this.reveal) * Math.min(1, dt * (want > this.reveal ? 14 : 3.5));
    if (Math.abs(want - this.reveal) < 0.01) this.reveal = want;
    if (this.sound.heartbeat(want > 0 ? 0.15 + 0.85 * want : 0, seconds)) {
      this.input.pulse(0.25 + 0.5 * want, 70); this.input.pulse(0.25 + 0.5 * want, 70, 'menu');
    }
    const lost = this.near.outside && !this.here();
    if (lost !== this.lost) { this.lost = lost; this.menuOpen = lost; this.dirty = true; }
  }

  // ---------- mapping ----------

  startDraft(kind, room = null, redo = null, item = null) {
    this.draft = { kind, points: [], room, redo, item };
    this.go('draft'); this.drawDraft();
  }

  /** Warns once when the headset is only guessing where the controller is; a second pull records anyway. */
  weakTracking() {
    if (this.input.point.solid || performance.now() < (this.weakOk || 0)) return false;
    this.weakOk = performance.now() + 10000;
    this.say('The headset may have lost sight of the controller. Look at it, then pull the trigger again.', 'bad', 9000);
    return true;
  }

  addPoint(tip) {
    const d = this.draft, p = this.toHouse(tip);
    if (this.weakTracking()) return;
    if (d.kind === 'back') {
      const f = this.house.furniture.find((k) => k.id === d.item), r = H.setBack(f, p);
      if (r.error) return this.say(r.error, 'bad', 9000);
      this.draft = null; this.go('added', { room: d.room, item: f.id }); this.save();
      return this.say(`Back added: ${f.back.height.toFixed(2)} m tall, ${((f.back.to - f.back.from) * 100).toFixed(0)} cm thick.`);
    }
    const flat = [p[0], p[2]], last = d.points.at(-1);
    if (d.kind === 'room' && d.points.length >= 3 && dist(flat, [d.points[0][0], d.points[0][2]]) < CLOSE) return this.finish();
    if (last && Math.hypot(...last.map((v, i) => v - p[i])) < 0.05) return this.say('Same spot as the last point, so it was skipped.', 'info', 3000);
    if (d.kind === 'furniture' && p[1] < 0.1) return this.say('That is at floor level. Touch the TOP corners.', 'bad');
    const high = d.kind === 'room' && p[1] > 0.25;
    d.points.push(d.kind === 'furniture' ? p : [p[0], d.kind === 'room' && !high ? p[1] : 0, p[2]]);
    const seg = last ? ` ${dist(flat, [last[0], last[2]]).toFixed(2)} m from the last.` : '';
    this.say(`${d.kind === 'furniture' ? `Point ${d.points.length} at ${p[1].toFixed(2)} m high.` : `Point ${d.points.length} recorded.`}${seg}${high ? ' Placed on the floor below the ball.' : ''}`);
    this.drawDraft();
    if (d.kind === 'door' && d.points.length === 2) this.finish();
  }

  undo() {
    const d = this.draft;
    if (this.screen.name === 'pick') return this.go('draft');
    if (this.screen.name === 'align' && this.screen.touches.length) { this.screen.touches.pop(); return this.say('Undone. Touch corner A again.', 'info'); }
    if (!d || !d.points.length) return this.say('Nothing to undo.', 'info', 2000);
    d.points.pop(); this.say(`Undone. ${d.points.length} point${d.points.length === 1 ? '' : 's'} left.`, 'info'); this.drawDraft();
  }

  finish(type = null) {
    const d = this.draft; if (!d) return;
    const flat = d.points.map((p) => [p[0], p[2]]), room = this.room(d.room);
    if (d.kind === 'room') {
      const bad = H.checkCorners(flat); if (bad) return this.say(bad, 'bad');
      const clash = this.house.rooms.find((r) => r.id !== d.redo &&
        flat.some((p) => pointInPoly(p, r.corners) && distToOutline(p, r.corners) > 0.3));
      if (clash && !d.clashSeen) { d.clashSeen = true; return this.say(`This room overlaps ${clash.name}. Undo and re-touch, or press Finish again to keep it.`, 'bad', 12000); }
      if (!this.house.rooms.length) this.align.y += d.points.reduce((s, p) => s + p[1], 0) / d.points.length;
      const made = H.setRoom(this.house, flat, d.redo);
      if (d.redo) this.anchors.forget(this.house, d.redo);
      const links = this.house.doorways.filter((k) => k.rooms.includes(made.id) && k.rooms[1])
        .map((k) => this.room(k.rooms.find((i) => i !== made.id)).name);
      this.draft = null; this.go('saved', { room: made.id, links }); this.save();
      return this.say(`${made.name} saved: ${area(made.corners).toFixed(1)} square metres.`);
    }
    if (d.kind === 'door') {
      const r = H.addDoorway(this.house, room, flat[0], flat[1]);
      if (r.error) { d.points = []; this.drawDraft(); return this.say(r.error, 'bad', 9000); }
      this.draft = null; this.go('room', { room: room.id }); this.save();
      const other = this.room(r.door.rooms.find((i) => i !== room.id));
      return this.say(r.merged ? 'That doorway was already on the map.' : other ? `Doorway links ${room.name} and ${other.name}.` : 'Doorway saved. Walk through it and map the next room to link them.');
    }
    if (d.points.length < 2) return this.say('Touch at least 2 corners first.', 'bad');
    if (!type) return this.go('pick');
    const r = (d.kind === 'furniture' ? H.addFurniture : H.addHazard)(this.house, room, d.points, type);
    if (r.error) { this.go('draft'); return this.say(r.error, 'bad'); }
    const where = r.item.room || room.id;
    this.draft = null; this.go(...(d.kind === 'furniture' ? ['added', { room: where, item: r.item.id }] : ['room', { room: where }])); this.save();
    this.say(`${H.cap(type)} saved.`);
  }

  cancel() { const d = this.draft; this.draft = null; this.drawDraft(); if (d?.item) this.go('item', { room: d.room, item: d.item }); else if (d?.room || d?.redo) this.go('room', { room: d.room || d.redo }); else this.go('home'); }

  // ---------- menu screens ----------

  model() {
    const s = this.screen, h = this.house, b = (label, run, kind) => ({ label, run, kind });
    const home = () => this.go('home'), n = h.rooms.length;
    const map = { house: h, head: this.aligned && n ? { p: this.headHouse(), dir: this.dirHouse() } : null, focus: s.room };
    const r0 = this.here()?.id;
    const boot = this.desktop ? '\nClick the view to look around; Esc frees the mouse.' : '';
    const leave = b('Leave the asylum', () => { this.showRoom = false; this.go('home'); });
    if (this.showRoom && this.playing) return { title: 'Real room. Paused.', text: 'The asylum is hidden and everything has stopped. Take your time.', buttons: [b('Continue', () => this.toggleRoom(), 'main'), leave] };
    if (this.showRoom) return { title: 'Real room. Paused.', text: 'Everything virtual is hidden.', buttons: [b('Back to the map', () => this.toggleRoom(), 'main')] };
    switch (s.name) {
      case 'dead': return { title: 'It got you', text: `You lasted ${clock(this.round.director.time)}. ${this.round.summary}\nThis is your real room, and nothing is moving. Take a breath.`, big: true, buttons: [b('Try again', () => { this.round.start(this.house); this.play(); }, 'main'), b('Leave the asylum', () => this.go('home'))] };
      case 'won': return { title: 'You got out', text: `The front door opens, and you are home. ${clock(s.time)}.${s.best ? s.time < s.best ? ` Your fastest escape: ${clock(s.best)} before.` : ` Your best: ${clock(s.best)}.` : ''}\n${this.round.summary}`, big: true, buttons: [b('Play again', () => { this.round.start(this.house); this.play(); }, 'main'), b('Leave the asylum', () => this.go('home'))] };
      case 'ready': return { title: 'Before you go in', text: 'Find 4 files on the walls. The last one leads to the key, and the key gets you out.\nVent rattling? Stand 3 feet away and aim at it for 3 seconds, or something gets in.\nIt only moves when you look away. Hold the light on it for 4 seconds and it runs. The battery refills while the light is off. Look down for your health.\nWalk slowly and never reach past furniture. Your real room fades in when you almost touch a wall.\nB or Y: real room and pause. X: menu. Trigger: flashlight.', map,
        buttons: [this.surfaces.loaded ? b('Enter the asylum', () => this.play(), 'main') : b('Loading the asylum, one moment...', () => {}), b('Back', home)] };
      case 'play': return { title: this.lost ? 'You left the map' : 'The asylum', text: this.lost ? 'This spot is not mapped, so you are seeing your real room. Walk back into a mapped room to carry on.' : `Frames per second: ${this.fps}   Draw calls: ${this.calls ?? '-'}\n${this.round.goal ? this.round.summary : ''}\nX hides this menu.`,
        big: true, map: { ...map, focus: r0 }, buttons: [b('SHOW REAL ROOM', () => this.toggleRoom(), 'main'), b(`Flashlight: ${this.torch.on ? 'on' : 'off'}`, () => this.switchTorch()),
          b(`Detail: ${['low', 'medium', 'high'][this.detail]}`, () => { this.picked = true; this.setDetail((this.detail + 2) % 3); this.settings.detail = this.detail; this.saveSettings(); }),
          b(`Also warn near furniture: ${this.settings.nearFurniture ? 'on' : 'off'}`, () => { this.settings.nearFurniture = !this.settings.nearFurniture; this.shape = safetyShape(this.house, { furniture: this.settings.nearFurniture }); this.saveSettings(); }), leave] };
      case 'search': return { title: 'Finding your home', text: 'Look slowly around the room so the headset can recognise it.', buttons: [b('Touch two corners instead', () => this.startAlign())] };
      case 'align': {
        const r = this.room(), next = s.touches.length ? 'B' : 'A';
        const buttons = [];
        if (n > 1) buttons.push(b('Use another room', () => this.startAlign(h.rooms[(h.rooms.indexOf(r) + 1) % n].id)));
        if (this.aligned) buttons.push(b('Cancel', () => { this.before = null; this.go('home'); this.rebuild(); }));
        return { title: `Touch corner ${next}`, text: `${r.name}: put the yellow ball on floor corner ${next} (pink on the map) and pull the trigger.`, map: { ...map, refRoom: r, head: null, focus: r.id }, buttons };
      }
      case 'alignWarn': return { title: 'Corners do not match', text: `A to B is ${Math.abs(s.diff * 100).toFixed(0)} cm ${s.diff > 0 ? 'longer' : 'shorter'} than when you mapped it (limit is 10 cm). You may have touched a different corner.`, map: { ...map, refRoom: this.room(), head: null },
        buttons: [b('Touch them again', () => this.startAlign(s.room), 'main'), b('Use it anyway', () => this.useAlign(s, s.room), 'danger')] };
      case 'confirm': {
        const buttons = [b('Yes, it lines up', () => this.confirmAlign(), 'main')];
        if (this.touched) buttons.push(b('It is backwards', () => { const t = this.touched; this.align = t.flipped; [t.fit, t.flipped] = [t.flipped, t.fit]; this.dirty = true; }));
        buttons.push(b('No, touch two corners', () => { const m = this.before; this.touched = this.before = null; if (m) Object.assign(this, m); this.startAlign(s.room); }));
        return { title: 'Do the lines fit?', text: 'Look around. The green lines should sit on your real walls and corners, within a few centimetres.', map, buttons };
      }
      case 'saved': return { title: `${this.room().name} saved`, text: `${this.linkText(s.links, n)}\nLook around: do the green lines sit on your walls?`, map,
        buttons: [b('Mark a doorway', () => this.startDraft('door', s.room), 'main'), b('Name this room', () => this.go('name', { room: s.room, back: 'saved', links: s.links }), 'main'), b('Room menu', () => this.go('room', { room: s.room })), b('Map the next room', () => this.nextRoom())] };
      case 'draft': {
        const d = this.draft, r = this.room(d.room || d.redo);
        return { title: { room: r ? `Redo: ${r.name}` : 'New room', door: 'Mark a doorway', furniture: 'Add furniture', hazard: 'Mark a hazard', back: 'Add a back' }[d.kind],
          text: `${HOW[d.kind]}${d.kind === 'back' ? '' : `\nPoints: ${d.points.length}`}`, map: d.kind === 'room' ? null : map,
          buttons: d.kind === 'back' ? [b('Cancel', () => this.cancel(), 'danger')] : [b('Finish', () => this.finish(), 'main'), b('Undo last point', () => this.undo()), b('Cancel', () => this.cancel(), 'danger')] };
      }
      case 'pick': return { title: 'What is it?', text: '', map, buttons: [...(this.draft.kind === 'furniture' ? H.FURNITURE : H.HAZARDS).map((t) => b(H.cap(t), () => this.finish(t), 'main')), b('Back', () => this.go('draft'))] };
      case 'room': {
        const r = this.room(); if (!r) { home(); return this.model(); }
        return { title: r.name, text: `${area(r.corners).toFixed(1)} square metres, ceiling ${r.height.toFixed(1)} m`, map: { ...map, refRoom: r },
          buttons: [
            b('Add doorway', () => this.startDraft('door', r.id), 'main'), b('Add furniture', () => this.startDraft('furniture', r.id), 'main'),
            b('Mark hazard', () => this.startDraft('hazard', r.id), 'main'), b('Items...', () => this.go('items', { room: r.id, page: 0 })),
            b('Change name', () => this.go('name', { room: r.id, back: 'room' })),
            b('Move A and B', () => { H.nextRef(r); this.save(); }),
            b('Ceiling lower', () => { r.height = Math.max(2, +(r.height - 0.1).toFixed(1)); this.save(); }), b('Ceiling higher', () => { r.height = Math.min(5, +(r.height + 0.1).toFixed(1)); this.save(); }),
            b(`Look: ${r.theme ? H.THEME_NAMES[r.theme] : 'keeps changing'}`, () => this.go('look', { room: r.id })),
            b('Redo corners', () => this.startDraft('room', null, r.id)), b('Delete room', () => this.go('delete', { room: r.id }), 'danger'),
            b('Back', home)] };
      }
      case 'look': {
        const r = this.room(), set = (t) => () => { if (t) r.theme = t; else delete r.theme; this.go('room', { room: r.id }); this.save(); };
        return { title: `${r.name}: look`, text: 'A changing room turns into somewhere else whenever you cannot see it.', map: null, buttons: [b('Keeps changing', set(null), 'main'), ...H.THEMES.map((t) => b(H.THEME_NAMES[t], set(t))), b('Back', () => this.go('room', { room: r.id }))] };
      }
      case 'name': {
        const r = this.room(), done = () => this.go(s.back, { room: s.room, links: s.links });
        return { title: 'Which room is this?', text: `Now: ${r.name}. You can pick the same kind more than once.`, map: null,
          buttons: [...H.ROOM_NAMES.map((k) => { const name = H.freeName(h, k, r); return b(name, () => { r.name = name; done(); this.save(); }, 'main'); }), b('Back', done)] };
      }
      case 'items': {
        const all = H.itemsInRoom(h, s.room), page = all.slice(s.page * 6, s.page * 6 + 6);
        const buttons = page.map((i) => b(i.label, () => this.go('item', { room: s.room, item: i.id })));
        if (all.length > 6) buttons.push(b('More', () => this.go('items', { room: s.room, page: (s.page + 1) % Math.ceil(all.length / 6) })));
        return { title: `${this.room().name}: items`, text: all.length ? 'Pick an item to change or delete it.' : 'Nothing here yet.', map, buttons: [...buttons, b('Back', () => this.go('room', { room: s.room }))] };
      }
      case 'added': {
        const f = h.furniture.find((k) => k.id === s.item);
        return { title: `${H.cap(f.type)} saved`, text: f.back ? 'It has a back.' : !H.WITH_BACK.includes(f.type) ? '' : f.type === 'piano' ? 'Did you touch the lower part with the keys? Then add its tall back too.' : 'Does it have a backrest or a headboard?', map,
          buttons: [b('Add more furniture', () => this.startDraft('furniture', s.room), 'main'),
            ...(f.back || H.WITH_BACK.includes(f.type) ? [b(f.back ? 'Redo the back' : 'Add its back', () => this.startDraft('back', s.room, null, f.id))] : []), b('Room menu', () => this.go('room', { room: s.room }))] };
      }
      case 'type': {
        const f = h.furniture.find((k) => k.id === s.item), done = () => this.go('item', { room: s.room, item: s.item });
        return { title: 'What is it?', text: `Now: ${f.type}.`, map, buttons: [...H.FURNITURE.map((t) => b(H.cap(t), () => { f.type = t; done(); this.save(); }, 'main')), b('Back', done)] };
      }
      case 'item': {
        const i = H.itemsInRoom(h, s.room).find((k) => k.id === s.item), f = h.furniture.find((k) => k.id === s.item);
        const buttons = [], list = () => this.go('items', { room: s.room, page: 0 });
        if (f) {
          if (f.back || H.WITH_BACK.includes(f.type)) buttons.push(b(f.back ? 'Redo the back' : 'Add its back', () => this.startDraft('back', s.room, null, f.id), 'main'));
          if (f.back) buttons.push(b('Remove the back', () => { delete f.back; this.save(); }));
          if (f.type === 'table') buttons.push(b(`Chairs around it: ${H.hasChairs(h, f) ? 'yes' : 'no'}`, () => { f.chairs = !H.hasChairs(h, f); this.save(); }));
          buttons.push(b('Change type', () => this.go('type', { room: s.room, item: f.id })));
        }
        buttons.push(b('Delete it', () => { H.deleteItem(h, s.item); list(); this.save(); this.say(`Deleted: ${i.label}`); }, 'danger'), b('Done', list));
        return { title: i.label, text: '', map, buttons };
      }
      case 'delete': return { title: 'Delete this room?', text: `${this.room().name}, its furniture and its hazards will be removed. This cannot be undone.`, map,
        buttons: [b('Keep it', () => this.go('room', { room: s.room }), 'main'), b('Delete it', () => { const name = this.room().name; this.anchors.forget(h, s.room); H.deleteRoom(h, s.room); home(); this.save(); this.say(`${name} deleted.`); }, 'danger')] };
      case 'rooms': {
        const page = h.rooms.slice(s.page * 8, s.page * 8 + 8), buttons = page.map((r) => b(r.name, () => this.go('room', { room: r.id })));
        if (n > 8) buttons.push(b('More', () => this.go('rooms', { page: (s.page + 1) % Math.ceil(n / 8) })));
        return { title: 'Rooms', text: '', map, buttons: [...buttons, b('Back', home)] };
      }
      case 'status': {
        const ses = this.renderer?.xr.getSession(), blend = ses?.environmentBlendMode;
        return { title: 'Headset status', text: [
          `Frames per second: ${this.fps}${ses?.frameRate ? ` of ${Math.round(ses.frameRate)}` : ''}`, `Draw calls: ${this.calls ?? '-'}`,
          `Passthrough: ${!ses ? 'desktop mode' : blend === 'opaque' ? 'NOT available' : `yes (${blend})`}`,
          `Whole-house mode: ${{ on: 'on', off: 'off', starting: 'starting', refused: 'not supported here' }[this.wide?.state] ?? 'off'}`,
          `Room anchors: ${ses ? this.anchors.note : 'desktop mode'}`, `Anchors saved: ${h.rooms.filter((r) => r.anchor).length} of ${n} rooms`, `Anchors seen now: ${this.anchors.tracked(h).length}`,
        ].join('\n'), buttons: [b('Back', home, 'main')] };
      }
      case 'break': return { title: 'Time for a break', text: 'You have been in for 20 minutes. Take the headset off, drink some water and rest your eyes.', buttons: [b('Keep going', () => { this.breakAt = performance.now() + BREAK_AFTER; this.screen = this.held || { name: 'home' }; if (this.playing) this.play(); this.dirty = true; })] };
      default: {
        if (!n) return { title: 'Map your first room', text: `Stand in the room with a clear floor. Keep the yellow ball on the ${this.desktop ? 'spot you aim at' : 'front of your controller'} in sight.${boot}`, buttons: [b('Start', () => this.startDraft('room'), 'main'), ...this.handButton()] };
        const r = this.here(), buttons = [];
        if (r) buttons.push(b(r.name, () => this.go('room', { room: r.id }), 'main'));
        buttons.push(b('ENTER THE ASYLUM', () => this.ready(), 'main'), b('Map another room', () => this.nextRoom()), b('All rooms', () => this.go('rooms', { page: 0 })),
          b('Re-check corners', () => this.startAlign(r?.id)), b('SHOW REAL ROOM', () => this.toggleRoom()), b('Headset status', () => this.go('status')), ...this.handButton());
        return { title: 'House map', text: `${n} room${n > 1 ? 's' : ''}, ${h.doorways.length} doorway${h.doorways.length === 1 ? '' : 's'}. ${r ? `You are in: ${r.name}.` : 'You are outside the mapped rooms.'}${boot}`, map, buttons };
      }
    }
  }

  handButton() {
    return this.desktop ? [] : [{ label: `Pointing hand: ${this.settings.hand}`, run: () => { this.settings.hand = this.settings.hand === 'right' ? 'left' : 'right'; this.saveSettings(); this.dirty = true; } }];
  }
  linkText(links, n) {
    if (links.length) return `Linked through a doorway to: ${links.join(', ')}.`;
    return n > 1 ? 'Not linked to another room yet. Mark the doorway you came through.' : 'Next, mark its doorways.';
  }
  nextRoom() {
    this.startDraft('room');
    if (!this.house.doorways.some((d) => !d.rooms[1])) this.say('Tip: rooms link through doorways. You can mark the doorway from either side.', 'info', 9000);
    else this.say('Walk through the doorway (orange), then touch the corners of the next room.', 'info', 9000);
  }
  finishRound(how) {
    this.menuOpen = true;
    if (how !== 'won') { this.go('dead'); this.sound.hush(true); return; }
    const t = this.round.goal.time; let best = null; try { best = +localStorage.getItem('asylum.best') || null; if (!best || t < best) localStorage.setItem('asylum.best', String(t)); } catch { /* not critical */ }
    this.go('won', { time: t, best }); this.sound.hush(false); this.sound.play('unlock', null, { gain: 0.9 }); this.cheer = performance.now() + 4500;
  }
  switchTorch() { if (this.round.note.reading) return this.round.closePage(); const ok = this.torch.toggle(); this.sound.play('click', null, { gain: ok ? 0.5 : 0.25 }); this.input.pulse(ok ? 0.3 : 0.12, 30); this.dirty = true; }
  toggleRoom() { this.showRoom = !this.showRoom; this.menuOpen = this.showRoom || !this.playing; if (!this.showRoom) this.reveal = 1; this.dirty = true; this.input.pulse(0.5, 80); }
  dirHouse() { const c = Math.cos(-this.align.yaw), s = Math.sin(-this.align.yaw), [x, z] = this.headDir; return [c * x + s * z, -s * x + c * z]; }

  press(i) { const b = this.panel.model?.buttons[i]; if (b) { this.input.pulse(0.3, 30); b.run(); this.dirty = true; } }

  // ---------- frame ----------

  update(time, dt, frame) {
    if (frame && this.wide?.state === 'starting') this.goWide(frame);
    const inp = this.input, actions = inp.update(frame);
    if (inp.hasHead) {
      const e = inp.head.elements; this.headRef = [e[12], e[13], e[14]];
      const L = Math.hypot(e[8], e[10]) || 1; this.headDir = [-e[8] / L, -e[10] / L];
    }
    if (frame) this.trackAnchors(frame, time, dt);

    const wall = performance.now();
    this.frames++;
    if (wall - this.fpsAt > 1000) { this.fps = Math.round(this.frames * 1000 / (wall - this.fpsAt)); this.frames = 0; this.fpsAt = wall; this.keepSmooth(); this.calls = this.renderer.info.render.calls; if (this.screen.name === 'status' || (this.playing && this.menuOpen)) this.dirty = true; }
    if (this.toast && wall > this.toast.until) { this.toast = null; this.dirty = true; }
    if (!this.desktop && wall > this.breakAt && !['break', 'confirm'].includes(this.screen.name) && !this.draft && this.aligned) { this.held = this.screen; this.go('break'); this.menuOpen = true; inp.pulse(0.6, 400); }

    this.panel.mesh.visible = this.menuOpen && !this.desktop;
    if (this.panel.mesh.visible) this.placePanel();
    const hit = !this.desktop && inp.point.ok ? this.panel.cast(inp.point.origin, inp.point.dir) : null;
    if (!this.desktop && (hit ? hit.button : -1) !== this.panel.hover) { this.panel.hover = hit ? hit.button : -1; this.dirty = true; }

    const touching = !hit && !this.showRoom && ['draft', 'align'].includes(this.screen.name);
    for (const a of actions) {
      if (a === 'room') this.toggleRoom();
      else if (a === 'menu') this.menuOpen = !this.menuOpen;
      else if (a.startsWith('button:')) this.press(+a.slice(7));
      else if (a === 'trigger' && hit) { if (hit.button >= 0) this.press(hit.button); }
      else if (this.showRoom) continue;
      else if (a === 'trigger' && touching && inp.point.ok) {
        const tip = inp.point.tip.toArray();
        if (this.screen.name === 'draft') this.addPoint(tip);
        else if (this.screen.name === 'align') { if (!this.weakTracking()) this.touchAlign(tip); }
      } else if (this.playing) { if (a === 'trigger') this.switchTorch(); }
      else if (a === 'finish' && this.screen.name === 'draft') this.finish();
      else if (a === 'undo') this.undo();
    }

    // What is visible
    const show = !this.showRoom, inside = show && this.playing && this.aligned;
    this.view.setAlign(this.align);
    this.view.root.visible = show && this.aligned && !inside;
    if (inside) this.keepSafe(wall / 1000, dt); else this.sound.heartbeat(0, 0);
    const world = inside && this.reveal < 0.995; // fully revealed: draw nothing at all
    this.world.visible = this.dome.visible = world; this.torch.group.visible = world && inp.point.ok;
    this.veil.set(world ? this.reveal : 0);
    if (world) {
      this.world.position.copy(this.view.root.position); this.world.rotation.copy(this.view.root.rotation);
      this.dome.position.set(...this.headRef);
      this.asylum.update(wall / 1000, dt, this.here()?.id ?? this.asylum.lampRoom, this.torch.on && inp.point.ok ? this.torch.level : 0, { p: this.headHouse(), dir: this.dirHouse(), level: Math.abs(inp.head.elements[9]) < 0.7 });
      inp.point.matrix.decompose(this.torch.group.position, this.torch.group.quaternion, this.torch.group.scale); this.torch.update(wall / 1000, this.headRef);
    } else this.torch.dust.visible = false;
    // The game itself waits whenever the menu is up or the real room is showing through
    const running = world && this.reveal < 0.05 && !this.menuOpen && inp.hasHead;
    if (frame || this.desktop) this.sound.listen(inp.head.elements);
    this.sound.hush(!running && !(this.screen.name === 'won' && wall < this.cheer)); // let the door finish opening
    const over = running && this.round.update(dt, wall / 1000); if (over) this.finishRound(over);
    this.round.strip(dt, wall / 1000, world && this.reveal < 0.3);
    const ballOn = touching && inp.point.ok && show;
    this.ball.visible = ballOn; this.stalk.visible = ballOn && !this.desktop;
    this.dot.visible = !!hit;
    if (hit) this.dot.position.copy(hit.point);
    if (ballOn) {
      this.ball.position.copy(inp.point.tip);
      this.stalk.position.copy(inp.point.tip).addScaledVector(inp.point.dir, -0.025); this.stalk.quaternion.setFromRotationMatrix(inp.point.matrix);
    }
    const last = this.screen.name === 'draft' && this.draft?.points.at(-1);
    this.view.setRubber(ballOn && last ? last : null, ballOn && last ? this.toHouse(inp.point.tip.toArray()) : null);

    // Move the "you are here" arrow a couple of times a second at most.
    const p = this.headHouse(), key = [...p, ...this.dirHouse().map((v) => v / 2)];
    if (this.panel.model?.map?.head && wall - (this.mapTime || 0) > 500 && (!this.mapAt || Math.hypot(...key.map((v, i) => v - this.mapAt[i])) > 0.12)) this.dirty = true;
    if (this.dirty) {
      this.dirty = false; this.mapAt = key; this.mapTime = wall;
      this.panel.draw({ ...this.model(), toast: this.showRoom ? null : this.toast }, this.desktop);
    }
  }

  /** Above the menu hand, always facing the player. With one controller it floats in front instead. */
  placePanel() {
    const m = this.panel.mesh, head = new THREE.Vector3(...this.headRef), inp = this.input;
    if (inp.menu.ok) {
      m.position.copy(inp.menu.pos); m.position.y += PANEL.h / 2 + 0.03; this.placed = false;
    } else if (inp.hasHead && (!this.placed || m.position.distanceTo(head) > 1.3)) {
      m.position.copy(head).add(new THREE.Vector3(this.headDir[0] * 0.65, -0.15, this.headDir[1] * 0.65)); this.placed = true;
    }
    m.lookAt(head);
  }
}
