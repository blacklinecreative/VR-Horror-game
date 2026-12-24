// Everything the palace and the museum share while they are played: loading, aiming, words in the air, helpers and the way there.
// All positions here are in the house frame, the same one the map uses.
import * as THREE from 'three';
import { dist, distToOutline, pointInPoly } from './geom.js';
import { furnitureParts, tableChairs } from './house.js';
import { Halls } from './halls.js';
import { Card, wrap } from './note.js';
import { Beam, face, Flames, Label, Lines, Orbs, Ring, Sparks, Things } from './magic.js';
import { clearLine, field, nearest } from './paths.js';
import { lightUp } from './people.js';
import { clearance, safetyShape } from './safety.js';
import { Scenery } from './scenery.js';
import { clipOf, Spoken } from './spoken.js';

const FONT = 'Figtree, system-ui, sans-serif';

/** A board that hangs in the air, with things on it to point at: choices, letters, a keypad. */
export class Board {
  constructor(style = {}) {
    this.style = { back: 'rgba(24,14,34,.94)', edge: '#d9a94a', head: '#ffd98a', text: '#f3ecff', row: 'rgba(255,214,130,.13)', hot: '#f2c25c', hotText: '#22130a', font: '"Cinzel Decorative", Georgia, serif', ...style };
    this.cv = document.createElement('canvas'); this.cv.width = 1024; this.cv.height = 1024; this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, fog: false, opacity: 0, depthTest: false, side: THREE.DoubleSide })); this.mesh.renderOrder = 870; this.mesh.visible = false; this.open = false; this.hover = -1; this.rows = [];
  }
  /** options: strings. pick(i) is called once; return true to keep the board open. */
  show({ title = '', text = '', options = [], cols = 1, pick, size = 0.82, row = 92, big = 46 }) { this.data = { title, text, options, cols, pick, row, big }; this.size = size; this.open = true; this.hover = -1; this.draw(); }
  set(text, title = this.data.title) { this.data.text = text; this.data.title = title; this.draw(); }
  close() { this.open = false; }
  draw() {
    const g = this.cv.getContext('2d'), s = this.style, { title, text, options, cols, row, big } = this.data, W = 1024; g.clearRect(0, 0, W, W); g.font = `600 ${big}px ${FONT}`; const lines = text ? wrap(g, text, W - 150) : [], lh = big * 1.36, top = title ? 128 : 48, n = Math.ceil(options.length / cols), h = Math.min(W - 8, top + lines.length * lh + (n ? 26 + n * (row + 14) : 0) + 40), y0 = (W - h) / 2;
    g.fillStyle = s.back; g.beginPath(); g.roundRect(6, y0, W - 12, h, 40); g.fill(); g.strokeStyle = s.edge; g.lineWidth = 6; g.beginPath(); g.roundRect(20, y0 + 14, W - 40, h - 28, 30); g.stroke();
    g.textAlign = 'center'; g.textBaseline = 'middle'; if (title) { g.fillStyle = s.head; g.font = `700 56px ${s.font}`; g.fillText(title, W / 2, y0 + 78, W - 130); }
    g.fillStyle = s.text; g.font = `600 ${big}px ${FONT}`; lines.forEach((l, i) => g.fillText(l, W / 2, y0 + top + lh * (i + 0.5)));
    const y1 = y0 + top + lines.length * lh + 26, w = (W - 120 - (cols - 1) * 14) / cols; this.rows = options.map((o, i) => { const x = 60 + (i % cols) * (w + 14), y = y1 + Math.floor(i / cols) * (row + 14), hot = i === this.hover; g.fillStyle = hot ? s.hot : s.row; g.beginPath(); g.roundRect(x, y, w, row, 22); g.fill(); g.fillStyle = hot ? s.hotText : s.text; g.font = `700 ${Math.min(48, row * 0.5)}px ${FONT}`; g.fillText(o, x + w / 2, y + row / 2 + 2, w - 40); return { x, y, w, h: row }; }); this.tex.needsUpdate = true;
  }
  put(p, eye) { this.mesh.position.set(...p); this.mesh.scale.set(this.size, this.size, 1); face(this.mesh, eye); }
  update(dt, ray, eye) { const m = this.mesh; m.material.opacity += ((this.open ? 1 : 0) - m.material.opacity) * Math.min(1, dt * 10); m.visible = m.material.opacity > 0.02; if (!this.open || !ray) return; this.at = this.cast(ray); let k = -1; if (this.at) k = this.rows.findIndex((r) => this.at[0] >= r.x && this.at[0] <= r.x + r.w && this.at[1] >= r.y && this.at[1] <= r.y + r.h); if (k !== this.hover) { this.hover = k; this.draw(); return k >= 0; } }
  cast(ray) { const m = this.mesh, q = m.quaternion, n = new THREE.Vector3(0, 0, 1).applyQuaternion(q), o = new THREE.Vector3(...ray.o), d = new THREE.Vector3(...ray.d), k = d.dot(n); if (Math.abs(k) < 1e-4) return null; const t = m.position.clone().sub(o).dot(n) / k; if (t < 0 || t > 6) return null; const l = o.addScaledVector(d, t).sub(m.position).applyQuaternion(q.clone().invert()).divideScalar(this.size); return Math.abs(l.x) <= 0.5 && Math.abs(l.y) <= 0.5 ? [(l.x + 0.5) * 1024, (0.5 - l.y) * 1024] : null; }
  press() { if (!this.open || this.hover < 0) return false; const i = this.hover; if (!this.data.pick?.(i)) this.close(); return true; }
}

/** Someone talking: their name, their words and a mumbling voice. */
export class Speech {
  /** spoken: the recordings of the lines, if there are any (js/spoken.js). */
  constructor(sound, spoken = null) { this.sound = sound; this.spoken = spoken; this.card = new Card(0.74, 0.27, 1200, 1.2, 0.36, 886); this.queue = []; this.now = null; this.end = 0; }
  /** lines: [[who, text], ...]. `wait`: each line stays until the trigger is pulled. who: { name, voice, colour, at() }. */
  say(lines, wait = false, done = null) { const all = lines.map(([who, text], i) => ({ who, text, wait, clip: this.spoken && who.id ? clipOf(who.id, text) : null, done: i === lines.length - 1 ? done : null })); this.queue.push(...all); for (const n of all.slice(0, 8)) if (n.clip) this.spoken.warm(n.clip); }
  get busy() { return !!this.now || !!this.queue.length; }
  get waiting() { return !!this.now?.wait; }
  clear() { this.quiet(); this.queue = []; this.now = null; }
  /** Cuts off whoever is speaking, softly. */
  quiet() { this.voice?.stop?.(0.12); this.voice = null; }
  next(t) { if (!this.now || t < this.start + 0.35) return false; this.end = 0; return true; }
  draw({ who, text, wait }) { const { g, cv } = this.card, W = cv.width, H = cv.height; g.clearRect(0, 0, W, H); g.font = `600 47px ${FONT}`; const lines = wrap(g, text, W - 150), h = lines.length * 60 + (who.name ? 118 : 62), y = Math.max(4, H - h - 6); g.fillStyle = 'rgba(12,8,20,.84)'; g.beginPath(); g.roundRect(20, y, W - 40, h, 34); g.fill(); g.strokeStyle = who.colour || '#e8c06a'; g.lineWidth = 4; g.stroke(); g.textAlign = 'left'; g.textBaseline = 'middle'; let ty = y + 46; if (who.name) { g.fillStyle = who.colour || '#ffd98a'; g.font = `700 36px ${FONT}`; g.fillText(who.name.toUpperCase(), 74, ty); ty += 56; } g.fillStyle = '#fff8ea'; g.font = `600 47px ${FONT}`; lines.forEach((l, i) => g.fillText(l, 74, ty + i * 60 + 4)); if (wait) { g.textAlign = 'right'; g.fillStyle = 'rgba(255,255,255,.6)'; g.font = `600 28px ${FONT}`; g.fillText('trigger: next', W - 66, y + 42); } this.card.tex.needsUpdate = true; }
  update(dt, t, head, look, show) {
    if (show) {
      if (this.now && t > this.end && (!this.now.wait || this.end === 0)) { const d = this.now.done; this.quiet(); this.now = null; d?.(); }
      if (!this.now && this.queue.length) { const n = this.now = this.queue.shift(); this.draw(n); this.start = t; this.said = 0; this.long = n.clip ? this.spoken.seconds(n.clip) : 0; this.end = t + Math.max(1.8 + n.text.length * 0.055, this.long ? this.long + 0.9 : 0); this.syll = Math.min(16, Math.ceil(n.text.length / 6)); this.nextMum = t + 0.05; for (const q of [n, ...this.queue.slice(0, 4)]) if (q.clip) this.spoken.warm(q.clip); }
    }
    const n = this.now; if (!show && this.voice) this.quiet(); // paused: the line goes on from the same word afterwards
    if (show && n && this.long) { if (this.voice) this.said += dt; else if (this.said < this.long - 0.15) { this.voice = this.spoken.say(n.clip, n.who.at?.() || null, this.said, n.who.loud || 1); if (!this.voice) { if (!this.sound.live || t - this.start > 4) this.long = 0; } else if (!this.said) this.end = Math.max(this.end, t + this.long + 0.9); } }
    else if (show && n && this.syll > 0 && t > this.nextMum && n.who.voice) { this.syll--; this.nextMum = t + 0.1 + Math.random() * 0.07; const at = n.who.at?.(); this.sound.play('mumble', at, { gain: 0.42, rate: (this.squeak || 1) * n.who.voice * (0.88 + Math.random() * 0.3), d: 1 }); }
    this.card.want = show && n ? 1 : 0; this.card.follow(dt, head, look);
  }
  /** True while a voice is sounding, for moving mouths and hands. */
  talking(who, t) { return this.now?.who === who && (this.long ? !!this.voice && this.said < this.long - 0.1 : t < this.start + Math.min(6, this.now.text.length * 0.045)); }
}

export class Stage {
  /** list: { HALLS, SURFACES, MODELS, SKIES, EXTRA }, plan: { first, choose, asleep } for the rooms. */
  constructor(app, list, plan, { spell = false, style, voices = false } = {}) {
    this.app = app; this.scenery = new Scenery(app.renderer, { surfaces: list.SURFACES, models: list.MODELS, skies: list.SKIES, painted: list.PAINTED, spell }); this.lit = this.scenery.lit; this.lib = this.scenery.lib;
    for (const n of list.EXTRA || []) this.lib.models.has(n) || this.lib.model(n, { probe: true, spell }); this.halls = new Halls({ scenery: this.scenery, styles: list.HALLS, ...plan }); this.things = new Things(this); this.sound = app.sound; app.sound.more();
    this.set = new THREE.Group(); this.halls.root.add(this.set); this.sparks = new Sparks(); this.flames = new Flames(); this.orbs = new Orbs(); this.beam = new Beam(); this.ring = new Ring(); this.label = new Label(); this.lines = new Lines(); this.board = new Board(style); this.spoken = voices ? new Spoken(app.sound) : null; this.spoken?.fetchAll(); this.speech = new Speech(app.sound, this.spoken); this.line = new Card(0.66, 0.14, 1024, 1.2, 0.3, 885); this.lineEnd = 0;
    this.set.add(this.sparks.mesh, this.flames.mesh, this.orbs.mesh, this.beam.mesh, this.ring.mesh, this.label.mesh, this.lines.mesh, this.board.mesh); this.cards = [this.speech.card.mesh, this.line.mesh]; this.targets = []; this.blocks = []; this.lit3 = []; this.t = 0; this.eye = [0, 1.6, 0]; this.look = [0, 0, -1]; this.ray = null; this.fire = []; this.lamps = [];
  }
  get loaded() { return this.scenery.loaded && this.halls.finished; }
  get part() { return this.scenery.loaded ? 0.75 + 0.25 * this.halls.part : 0.75 * this.scenery.part; }

  /** Called while the start screen is up: downloads finish, then the rooms are made a few milliseconds at a time. */
  prepare(house) { if (!this.scenery.loaded) return; this.halls.build(house); if (!this.halls.finished) { this.halls.progress(12); } if (this.halls.finished && this.ready !== this.halls.key) { this.ready = this.halls.key; this.shape = safetyShape(house); this.solids = house.furniture.flatMap((f) => [...furnitureParts(f), ...tableChairs(house, f)].map((k) => Object.assign([...k.points], { high: k.height ?? 0.45, type: f.type, room: f.room }))); } }
  get house() { return this.halls.house; }
  get nav() { return this.halls.places.nav; }

  // ---------- each frame ----------

  frame(dt, t, inp, world) {
    this.t = t; this.dt = dt; const { app } = this, m = inp.head.elements, h = app.toHouse(app.headRef), a = -app.align.yaw, turn = (x, z) => [Math.cos(a) * x + Math.sin(a) * z, -Math.sin(a) * x + Math.cos(a) * z]; this.eye = h; const [lx, lz] = turn(-m[8], -m[10]); this.look = [lx, -m[9], lz]; this.p = [h[0], h[2]]; this.head = app.headRef; this.lookRef = [-m[8], -m[9], -m[10]];
    const L = Math.hypot(lx, lz); if (L > 0.3) this.ahead = [lx / L, lz / L]; this.ahead = this.ahead || [0, -1];
    if (inp.point.ok) { const o = app.toHouse(inp.point.origin.toArray()), [dx, dz] = turn(inp.point.dir.x, inp.point.dir.z); this.ray = { o, d: [dx, inp.point.dir.y, dz] }; } else this.ray = null;
    if (!world || !this.halls.finished) return; const here = app.here()?.id ?? this.room ?? this.house.rooms[0].id; this.room = this.halls.rooms.has(here) ? here : this.house.rooms[0].id; this.entry = this.halls.rooms.get(this.room); this.air = this.entry.air;
    app.world.updateMatrixWorld(); this.lit.u.uToHouse.value.copy(app.world.matrixWorld).invert(); this.halls.look(t, this.room, { p: this.p, dir: this.ahead, level: Math.abs(m[9]) < 0.7 });
    const r = app.renderer, px = r.xr.isPresenting ? r.xr.getCamera().cameras?.[0]?.viewport?.w || 1800 : r.domElement.height; this.px = px;
    const F = this.fire; F.length = 0; for (const e of this.halls.rooms.values()) if (e.group.visible && !(e.air.grey > 0.8 && !e.air.wake.w)) F.push(...(e.air.flames || [])); F.push(...this.lamps); this.flames.set(F); this.flames.update(t, px); this.sparks.update(dt, px); this.orbs.update(t, px);
  }
  words(dt, t, show) { const { head, lookRef } = this; this.speech.update(dt, t, head, lookRef, show && !this.board.open); this.line.want = show && !this.board.open && !this.speech.now && t < this.lineEnd ? 1 : 0; this.line.follow(dt, head, lookRef); if (this.board.update(dt, this.ray, this.eye)) this.app.input.pulse(0.12, 12); }
  /** A line low in view: what to do now. */
  tell(text, seconds = 6, colour = '#ffe9b8') { const { g, cv } = this.line, W = cv.width, H = cv.height; g.clearRect(0, 0, W, H); let size = 46; g.font = `700 ${size}px ${FONT}`; let lines = wrap(g, text, W - 110); if (lines.length > 3) { size = 38; g.font = `700 ${size}px ${FONT}`; lines = wrap(g, text, W - 110); } const lh = size * 1.26, h = lines.length * lh + 34, top = (H - h) / 2, w = Math.max(...lines.map((l) => g.measureText(l).width)) + 76; g.fillStyle = 'rgba(10,8,16,.8)'; g.beginPath(); g.roundRect((W - w) / 2, top, w, h, 28); g.fill(); g.fillStyle = colour; g.textAlign = 'center'; g.textBaseline = 'middle'; lines.forEach((l, i) => g.fillText(l, W / 2, top + 17 + lh * (i + 0.5))); this.line.tex.needsUpdate = true; this.lineEnd = this.t + seconds; }

  // ---------- helpers ----------

  /** Gives a moving thing the light, the reflections and the mood of the room it is in. `own`: its own air. */
  adopt(group, own = null) { group.traverse((o) => { if (o.material?.uniforms?.uEnv) o.onBeforeRender = this.lit.bind(() => own || this.clear(group.userData.air || this.air)); }); return group; }
  /** The same air without the greyness: guests keep their colours in a sleeping hall. */
  clear(air) { if (!air || !air.grey) return air; if (this.clean?.of !== air) this.clean = { ...air, of: air, grey: 0 }; return this.clean; }
  shine(materials, p, y = 1.2, k = 1) { const e = this.roomOf(p) || this.entry; lightUp(materials, e.probe(p, Math.min(y, e.height - 0.2)), k); return e.air; }
  roomOf(p) { for (const r of this.house.rooms) if (pointInPoly(p, r.corners)) return this.halls.rooms.get(r.id); return null; }
  open(p, q) { return clearLine(this.shape.walls, p, q); }
  gap(p) { const c = clearance(this.shape, p); return Math.min(c.d, c.hazard); }
  ref(p) { const { app } = this, c = Math.cos(app.align.yaw), s = Math.sin(app.align.yaw); return [app.align.x + c * p[0] + s * p[2], app.align.y + p[1], app.align.z - s * p[0] + c * p[2]]; }
  play(name, p = null, o = {}) { const d = p ? Math.hypot(p[0] - this.eye[0], p[1] - this.eye[1], p[2] - this.eye[2]) : 0; return this.sound.play(name, p && this.ref(p), { d, ...o }); }

  /**
   * Free places in a room, always in the open: never inside furniture, and with a gap to the walls. Loosens its wishes before it gives up.
   * Returns [[x, z], ...].
   */
  spots(n, { room = this.room, gap = 0.45, apart = 0.8, from = this.p, min = 0.9, max = 9, seen = true, furniture = true, avoid = [] } = {}) {
    const decor = this.halls.rooms.get(room)?.decor || [], turn = (p) => Math.atan2(p[0] - this.p[0], p[1] - this.p[1]), near = (p, o) => Math.abs(Math.atan2(Math.sin(turn(p) - turn(o)), Math.cos(turn(p) - turn(o))));
    const C = this.house.rooms.find((r) => r.id === room).corners, all = (this.nav.byRoom.get(room) || []).map((k) => this.nav.nodes[k].p), over = furniture ? all : [...all, ...this.over(room)], out = [];
    for (let loose = 0; loose < 7 && out.length < n; loose++) {
      const g = Math.max(0.14, gap * (1 - loose * 0.13)), a = apart * (1 - loose * 0.15), lo = min * (1 - loose * 0.15), hi = max + loose, list = over.map((p) => [Math.random(), p]).sort((x, y) => x[0] - y[0]);
      for (const [, p] of list) { if (out.length >= n) break; const d = dist(p, from); if (d < lo || d > hi || distToOutline(p, C) < g || (furniture && this.gap(p) < g) || (loose < 5 && furniture && decor.some((b) => Math.hypot(b[0] - p[0], b[1] - p[1]) < b[2] + 0.16)) || (loose < 6 && this.blocks.some((b) => dist(b, p) < (b.r || 0.5) + 0.1)) || out.some((o) => dist(o, p) < a) || (loose < 5 && [...out, ...avoid].some((o) => near(p, o) < 0.34 - loose * 0.045)) || (seen && loose < 5 && !this.open(from, p))) continue; out.push(p); }
    }
    while (out.length < n) { const p = over[Math.floor(Math.random() * over.length)] || [(C[0][0] + C[2][0]) / 2, (C[0][1] + C[2][1]) / 2]; out.push([p[0] + (Math.random() - 0.5) * 0.3, p[1] + (Math.random() - 0.5) * 0.3]); } return out;
  }
  /** Tops of real furniture where something small can lie: near the edge, away from what already stands there. [[x, y, z], ...] */
  shelves(room = this.room, from = this.p, lo = 0.35, hi = 1.3) {
    const out = [], tops = this.halls.rooms.get(room)?.tops, stuff = this.halls.rooms.get(room)?.things || []; for (const s of this.solids || []) { if (s.room !== room || s.high < lo || s.high > hi || !['table', 'dresser', 'bench', 'piano', 'other', 'couch', 'bed'].includes(s.type)) continue; const xs = s.map((c) => c[0]), zs = s.map((c) => c[1]);
      for (let x = Math.min(...xs) + 0.1; x < Math.max(...xs); x += 0.14) for (let z = Math.min(...zs) + 0.1; z < Math.max(...zs); z += 0.14) { const p = [x, z]; if (!pointInPoly(p, s) || distToOutline(p, s) < 0.09 || distToOutline(p, s) > 0.3 || this.solids.some((k) => k !== s && k.high > s.high + 0.03 && pointInPoly(p, k)) || stuff.some((m) => Math.abs(m[1] - s.high) < 0.1 && Math.hypot(m[0] - x, m[2] - z) < m[3])) continue; const top = tops?.(x, z, 0.08); if (tops && (!top || top.rough > 0.045 || top.y < lo - 0.05 || top.y > hi + 0.05)) continue; if (this.open(from, p)) out.push([x, top ? top.y : s.high, z]); } }
    return out.sort(() => Math.random() - 0.5);
  }
  /** Keeps something that drifts inside the room it is in. */
  inside(p, was, room = this.room) { const C = this.house.rooms.find((r) => r.id === room).corners, q = [p[0], p[2]]; if (pointInPoly(q, C) && distToOutline(q, C) > 0.13) return p; const m = this.spots(1, { room, min: 0, seen: false, furniture: false })[0], d = [m[0] - was[0], m[1] - was[2]], l = Math.hypot(...d) || 1; return [was[0] + d[0] / l * 0.01, p[1], was[2] + d[1] / l * 0.01]; }
  /** Points above furniture, for things that float over it. */
  over(room) { const key = `${this.ready}:${room}`; if (this.overKey !== key) { this.overKey = key; const C = this.house.rooms.find((r) => r.id === room).corners, xs = C.map((c) => c[0]), zs = C.map((c) => c[1]), o = this.overs = []; for (let x = Math.min(...xs) + 0.2; x < Math.max(...xs); x += 0.3) for (let z = Math.min(...zs) + 0.2; z < Math.max(...zs); z += 0.3) if (pointInPoly([x, z], C) && this.solids.some((s) => pointInPoly([x, z], s))) o.push([x, z]); } return this.overs; }
  /** The best place in front of the player for something `d` metres away, turned aside when a wall is in the way. */
  front(d = 1.2, y = 0) { for (const a of [0, 0.35, -0.35, 0.75, -0.75, 1.2, -1.2, 1.8, -1.8, 2.6, 3.1]) { const c = Math.cos(a), s = Math.sin(a), u = [this.ahead[0] * c - this.ahead[1] * s, this.ahead[0] * s + this.ahead[1] * c], p = [this.p[0] + u[0] * d, this.p[1] + u[1] * d], q = [this.p[0] + u[0] * (d + 0.2), this.p[1] + u[1] * (d + 0.2)]; if (this.open(this.p, q)) return [p[0], this.eye[1] + y, p[1]]; } return [this.p[0] + this.ahead[0] * 0.8, this.eye[1] + y, this.p[1] + this.ahead[1] * 0.8]; }
  ask(o) { this.board.show(o); this.board.put(this.front(o.far || 1.1, -0.06), this.eye); this.play('page', null, { gain: 0.35 }); }

  // ---------- aiming ----------

  /** { p: [x, y, z] or a function, r, title, line, hold, colour, run, on(dt), off } */
  add(t) { this.targets.push(Object.assign({ hold: 0.8, part: 0, r: 0.13, colour: [1, 0.8, 0.4], live: true, reach: 5.5 }, t)); return this.targets.at(-1); }
  remove(t) { const i = this.targets.indexOf(t); if (i >= 0) this.targets.splice(i, 1); if (this.best === t) this.best = null; }
  where(t) { return typeof t.p === 'function' ? t.p() : t.p; }
  /** Picks what is being pointed at. Generous, because hands shake. */
  aim(dt, held, active = true) {
    let best = null, score = Infinity; const { ray } = this; if (ray && active && !this.board.open) for (const t of this.targets) { if (!t.live) continue; const c = this.where(t), v = c.map((k, i) => k - ray.o[i]), along = v[0] * ray.d[0] + v[1] * ray.d[1] + v[2] * ray.d[2]; if (along < 0.05 || along > t.reach) continue; const off = Math.hypot(...v.map((k, i) => k - ray.d[i] * along)), room = t.r + 0.05 + along * 0.05 + (this.best === t ? 0.06 : 0); if (off > room || (!t.through && !this.open(this.p, [c[0], c[2]]))) continue; const s = off / room + along * 0.05 + (this.best === t && held ? -1 : 0) + (t.low ? 0.7 : 0); if (s < score) { score = s; best = t; } }
    if (best !== this.best) { if (best) this.app.input.pulse(0.15, 14); this.best = best; }
    const casting = held && best && !best.tap; if (casting) { best.part += dt / best.hold; best.on?.(dt, best.part); if (best.part >= 1) { best.part = 0; const t = best; if (!t.keep) this.remove(t); t.run?.(t); } } for (const t of this.targets) if (!(casting && t === best)) t.part = Math.max(0, t.part - dt * 0.6);
    const c = best && this.where(best); this.ring.update(dt, this.t, best && !best.plain ? c : null, best ? Math.max(0.09, best.r * 1.35) : 0.1, best?.part || 0, best?.colour || [1, 1, 1], this.eye); const H = this.hint; if (H) this.label.update(dt, [H.p[0], H.p[1] + (H.up ?? 0.06), H.p[2]], H.title, H.line, this.eye); else this.label.update(dt, best && best.title ? [c[0], c[1] + Math.max(0.12, best.r * 1.35) + 0.07, c[2]] : null, best?.title, best?.line, this.eye); return casting ? best : null;
  }

  // ---------- the way there ----------

  /** Next points to walk through to get to a room, or null when there is no way. */
  route(goal) { const from = nearest(this.nav, this.p, this.room), to = goal.room ? nearest(this.nav, goal.p || [goal.entry?.air.at.x ?? 0, goal.entry?.air.at.z ?? 0], goal.room) : -1; if (from < 0 || to < 0) return null; const key = `${to}:${this.ready}`; if (this.fieldKey !== key) { this.fieldKey = key; this.field = field(this.nav, to); } if (!Number.isFinite(this.field.d[from])) return null; const out = [this.p]; for (let k = from, i = 0; k >= 0 && i < 40; k = this.field.next[k], i++) out.push(this.nav.nodes[k].p); let skip = 1; for (let i = 2; i < Math.min(6, out.length); i++) if (this.open(this.p, out[i])) skip = i; out.splice(1, skip - 1); /* never leads backwards */ return { points: out, d: this.field.d[from] }; }
  trail(dt, goal, colour = [1, 0.75, 0.3]) { const r = this.route(goal); if (!r) return null; this.trailAt = (this.trailAt || 0) + dt * 1.15; if (this.trailAt > 3.2) this.trailAt = 0; let left = 0.5 + this.trailAt; for (let i = 1; i < r.points.length; i++) { const a = r.points[i - 1], b = r.points[i], L = dist(a, b); if (left > L) { left -= L; continue; } const k = left / (L || 1); this.sparks.emit([a[0] + (b[0] - a[0]) * k, 0.55 + 0.14 * Math.sin(this.t * 3), a[1] + (b[1] - a[1]) * k], 1, { colour, speed: 0.05, spread: 0.05, size: 0.035, life: 1.4 }); break; } return r; }
  /** A letter or a riddle is read out while it is being read. Without words: stop. */
  recite(who = null, text = '') {
    this.reading?.(); this.reading = null; if (!who || !this.spoken) return; const id = clipOf(who, text); if (!this.spoken.has(id)) return; let stopped = false, clip = null, tries = 0;
    const start = () => { if (stopped || this.spoken.dead) return; clip = this.spoken.say(id, null, 0, 0.9); if (!clip && tries++ < 25) { this.spoken.warm(id); setTimeout(start, 160); } }; this.reading = () => { stopped = true; clip?.stop?.(0.2); }; setTimeout(start, 350);
  }
  dispose() { this.recite(); this.speech.quiet(); this.spoken?.dispose(); this.halls.dispose(); this.scenery.dispose(); this.set.traverse((o) => { if (!o.userData.keep) o.geometry?.dispose(); if (!o.material?.uniforms?.uEnv) { o.material?.map?.dispose?.(); o.material?.dispose?.(); } }); for (const c of [this.speech.card, this.line]) { c.tex.dispose(); c.mesh.geometry.dispose(); c.mesh.material.dispose(); } }
}
