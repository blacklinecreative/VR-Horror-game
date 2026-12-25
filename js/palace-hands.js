// The player's hands in the palace, and everything that can be held in them. A thing is always somewhere real: lying on a table, a
// plinth or the floor, in a hand, in the satchel, in a place made for it, or on its way between two of those.
import * as THREE from 'three';
import { pointInPoly } from './geom.js';
import { grab, parse } from './models.js';
import { rig, solid } from './people.js';

const V3 = THREE.Vector3, Q4 = THREE.Quaternion, Z = new V3(0, 0, 1), clamp = (x, a, b) => Math.max(a, Math.min(b, x)), len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const F = ['index', 'middle', 'ring', 'pinky'], D = Math.PI / 180;
/** How far each finger bends at its three joints and leans aside, in degrees; the thumb: [turn about x, y, z] per joint. */
export const POSES = {
  open: { f: [[4, 6, 4, -6], [2, 6, 4, -1], [2, 7, 5, 4], [2, 8, 6, 9]], t: [[0, 0, 0], [0, 0, 4], [0, 0, 4]] },
  rest: { f: [[14, 20, 12, 0], [20, 27, 16, 1], [25, 32, 18, 0], [30, 36, 20, -1]], t: [[-6, 0, -4], [0, 0, -8], [0, 0, -8]] },
  fist: { f: [[60, 72, 38, 0], [62, 72, 38, 0], [64, 70, 36, 0], [66, 68, 36, 0]], t: [[-28, 21, -22], [-11, -3, 17], [-1, -1, 64]] },
  wand: { f: [[18, 32, 20, -3], [28, 68, 44, 0], [60, 48, 29, 0], [74, 30, 18, 0]], t: [[-41, -18, 9], [8, -6, -22], [9, -6, -1]] },
  baton: { f: [[14, 22, 14, -3], [52, 62, 34, 0], [62, 66, 34, 0], [68, 62, 34, 0]], t: [[-34, 2, 6], [4, -4, -14], [4, -4, -4]] },
  charge: { f: [[22, 34, 26, -9], [18, 32, 26, -2], [20, 34, 26, 5], [24, 36, 26, 12]], t: [[-18, -6, -4], [0, 0, -14], [0, 0, -12]] },
  push: { f: [[-6, 4, 2, -8], [-6, 4, 2, -2], [-6, 5, 2, 5], [-4, 6, 3, 12]], t: [[8, 4, 8], [0, 0, 4], [0, 0, 4]] },
  pinch: { f: [[10, 62, 16, 0], [28, 52, 30, 0], [44, 54, 30, 1], [54, 56, 32, 3]], t: [[-37, 4, 22], [6, -6, -24], [10, -10, -2]] },
  round: { f: [[6, 18, 28, -6], [6, 16, 34, -1], [8, 32, 36, 5], [26, 22, 20, 9]], t: [[-27, 5, 5], [7, 1, -21], [8, -4, 3]] },
};
/** Loose places in the hand for things of different shapes, for a right hand. Metres from the middle of the fist. */
const HOLD = { fist: [0, 0, 0], wand: [0.006, -0.006, 0], pinch: [-0.022, -0.052, -0.036], round: [-0.020, -0.030, -0.006] };

const WRIST = [0.034, 0.088, -0.003];
/** A controller is held at an angle in the fist: the hand itself points a little below where the controller points, in line with the forearm. */
export const TILT = new Q4().setFromAxisAngle(new V3(1, 0, 0), 33 * D), BONES = ['thumb', ...F];
/** One glove with a sleeve. */
class Glove {
  constructor(kit, head, mats) { this.group = new THREE.Group(); const r = rig(head, this.group, () => mats.glove); this.b = r.by; this.now = POSES.open.f.map((a) => [...a]); this.thumb = POSES.open.t.map((a) => [...a]); this.cuff = new THREE.Group(); this.cuff.position.set(...WRIST); const c = kit.cuff.clone(); this.cloth = mats.cloth; c.traverse((o) => { if (o.material === mats.cloth) { o.renderOrder = 3; if (kit.used) { o.material = this.cloth = mats.cloth2; } } }); kit.used = true; c.position.set(...WRIST.map((v) => -v)); this.cuff.add(c); this.group.add(this.cuff); this.group.visible = false; }
  /** The sleeve points at the elbow, as far as a wrist bends. */
  aim(elbow) { const d = this.group.worldToLocal(this.group.parent.localToWorld(elbow.clone())).sub(this.cuff.position).normalize(), up = new V3(0, 1, 0), a = up.angleTo(d); this.cuff.quaternion.slerp(new Q4().setFromUnitVectors(up, d).slerp(new Q4(), a > 1.05 ? 1 - 1.05 / a : 0), 0.35); }
  /** Real fingers: every joint of the glove points the way the real one does. r: from readHand, m: -1 for a left hand. */
  track(r, m, dt) {
    const back = new Q4(...r.q).invert(), k = 1 - Math.exp(-dt * 40), d = new V3(), q = new Q4(), up = new Q4();
    for (const f of BONES) { up.identity(); let rest = null; for (let i = 0; i < 3; i++) { const b = this.b[`${f}_0${i + 1}`], n = this.b[`${f}_0${i + 2}`]; if (n) rest = n.userData.rest.clone().normalize(); d.set(...r.bones[f][i]).applyQuaternion(back); d.x *= m; d.applyQuaternion(q.copy(up).invert()); q.setFromUnitVectors(rest, d.normalize()); b.quaternion.slerp(q, k); up.multiply(b.quaternion); } }
    this.real = true;
  }
  bend(dt, pose, squeeze = 0) {
    if (this.real) { this.real = false; this.now = POSES.rest.f.map((a) => [...a]); }
    const k = 1 - Math.exp(-dt * 16), q = new Q4(), e = new THREE.Euler(); pose.f.forEach((want, i) => { const a = this.now[i]; for (let j = 0; j < 4; j++) a[j] += (want[j] + (i === 0 && j < 3 ? squeeze * 9 : 0) - a[j]) * k; for (let j = 0; j < 3; j++) this.b[`${F[i]}_0${j + 1}`].rotation.set(j ? 0 : -a[3] * D, 0, -a[j] * D, 'XYZ'); });
    pose.t.forEach((want, i) => { const a = this.thumb[i]; for (let j = 0; j < 3; j++) a[j] += (want[j] - a[j]) * k; this.b[`thumb_0${i + 1}`].quaternion.copy(q.setFromEuler(e.set(a[0] * D, a[1] * D, a[2] * D))); });
  }
}

export class Hands {
  constructor(G) {
    this.G = G; this.S = G.stage; this.items = []; this.slots = []; this.tops = []; this.h = { main: this.hand('main'), off: this.hand('off') }; this.busy = false; this.root = new THREE.Group(); this.S.set.add(this.root); this.fan = []; this.lean = new Q4(); this.leanBy(G.save?.lean || 0);
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(0,0,0,.72)'); r.addColorStop(0.45, 'rgba(0,0,0,.42)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    this.shade = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 48); this.shade.count = 0; this.shade.frustumCulled = false; this.shade.renderOrder = 4; this.root.add(this.shade);
  }
  /** The player's own correction, in degrees, for hands that hold a controller differently. */
  leanBy(deg) { this.lean.setFromAxisAngle(new V3(1, 0, 0), deg * D); }
  hand(k) { return { k, ok: false, p: new V3(), q: new Q4(), v: new V3(), side: 'r', trig: false, was: false, item: null, ray: null }; }
  /** Once the surfaces are there. */
  dress() {
    const { S } = this, { lit, lib } = S, m = (k, o) => { const u = lib.surfaces.get(k)?.uniforms; return lit.material({ probe: true, map: u?.map.value || lit.white, bumps: u?.bumps.value || null, ...o }); };
    const silk = () => m('silk_blue', { tint: [0.5, 0.5, 0.62], gloss: 0.5, fade: true }); this.mats = { glove: m('leather', { tint: [0.7, 0.55, 0.44], gloss: 0.42 }), cloth: silk(), cloth2: silk(), gold: lit.material({ probe: true, map: lit.metal, tint: [1, 0.72, 0.3], gloss: 0.84 }), lining: m('silk_ivory', { gloss: 0.4 }), strap: m('leather', { tint: [0.8, 0.62, 0.5], gloss: 0.4 }) };
    this.cuff = solid(this.mats, (s) => { const c = [0.036, 0, -0.003], o = { seg: 26, sz: 0.86 }; s.lathe('cloth', c, [[0.046, 0.088], [0.049, 0.1], [0.0505, 0.12], [0.053, 0.15], [0.055, 0.2], [0.058, 0.25], [0.06, 0.3]], { ...o, scale: 7 }); for (const y of [0.099, 0.117]) s.lathe('gold', c, [[0.0505, y - 0.004], [0.0555, y - 0.002], [0.0562, y + 0.002], [0.052, y + 0.004]], o); for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283; s.ball('gold', [c[0] + Math.cos(a) * 0.0555, 0.108, c[2] + Math.sin(a) * 0.0555 * 0.86], 0.0028, { seg: 6 }); } });
    this.pouch = solid(this.mats, (s) => { s.soft('strap', [0, -0.075, 0], [0.17, 0.15, 0.075], 0, { r: 0.03, scale: 4 }); s.soft('strap', [0, -0.045, 0.036], [0.176, 0.105, 0.02], 0, { r: 0.01, scale: 4, tint: 0.8 }); s.ball('gold', [0, -0.085, 0.05], 0.012); s.tube('strap', [-0.08, 0, 0], [-0.10, 0.10, -0.02], 0.007, 0.007); s.tube('strap', [0.08, 0, 0], [0.10, 0.10, -0.02], 0.007, 0.007); }); this.pouch.visible = false; this.root.add(this.pouch);
    grab('models/hand.bin', 'arrayBuffer').then((b) => { const head = parse(b); for (const h of Object.values(this.h)) { h.glove = new Glove(this, head, this.mats); this.root.add(h.glove.group); } S.adopt(this.root); }).catch((e) => console.warn('No hands:', e.message)); S.adopt(this.root);
  }

  // ---------- things ----------

  /**
   * o: { g, p, r, half, grip, title, line, kind, flat, turn, take(h), let(it, h), sound, stash, drink, tilt, keep }
   * half: how high its middle is above what it lies on. grip: fist, pinch or round. stash: letting go puts it away with stash().
   */
  add(o) {
    const it = { r: 0.09, half: o.g.userData.half?.[1] || 0.05, grip: 'round', state: 'rest', q: new Q4(), v: [0, 0, 0], since: this.S.t, sound: 'clunk', room: this.S.room, wide: 0.05, ...o }; it.p = [...o.p]; if (o.turn) it.q.setFromAxisAngle(new V3(0, 1, 0), o.turn); if (o.lie) it.q.multiply(new Q4().setFromEuler(new THREE.Euler(...o.lie))); it.home = it.q.clone(); this.items.push(it); this.S.adopt(it.g); this.S.set.add(it.g); if (it.g.userData.materials) this.S.shine(it.g.userData.materials, [it.p[0], it.p[2]], it.p[1]);
    it.aim = this.S.add({ p: () => it.p, r: Math.max(0.09, it.r), title: it.title, line: it.line || 'Hold the trigger', plain: true, hold: 0.06, keep: true, low: !!it.herb, item: it, run: () => this.summon(this.h.main, it) }); this.settle(it); return it;
  }
  remove(it) { const i = this.items.indexOf(it); if (i < 0) return; this.items.splice(i, 1); this.S.remove(it.aim); this.S.set.remove(it.g); for (const h of Object.values(this.h)) if (h.item === it) { h.item = null; } if (it.slot) { it.slot.item = null; it.slot = null; } it.state = 'gone'; }
  settle(it) { if (it.state === 'rest' && it.lay !== false) it.p[1] = Math.max(it.p[1], this.ground(it.p) + it.half); }
  /** The highest thing under a point: real furniture, a table or plinth of the palace, or the floor. */
  ground(p) { let y = 0; for (const s of this.S.solids || []) if (s.high > y && s.high < p[1] + 0.3 && pointInPoly([p[0], p[2]], s)) { const real = this.S.entry?.tops?.(p[0], p[2])?.y ?? s.high; if (real < p[1] + 0.12) y = Math.max(y, real); else if (s.high < p[1] + 0.12) y = s.high; } for (const t of this.tops) if (t.y > y && t.y < p[1] + 0.12 && t.over(p[0], p[2])) y = t.y; return y; }

  /** A place where something belongs: { p, r, takes(it), put(it), title, line, live, hold (it stays there), far }. */
  place(o) { const s = { r: 0.16, live: true, reach: 3.6, line: 'Let go', ...o }; this.slots.push(s); return s; }
  unplace(s) { const i = this.slots.indexOf(s); if (i >= 0) this.slots.splice(i, 1); }
  at(s) { return typeof s.p === 'function' ? s.p() : s.p; }

  summon(h, it) { if (!h.ok || h.item || it.state === 'held' || it.state === 'fly') return; if (it.slot) this.lift(it); it.state = 'fly'; it.to = h; it.go = 0; it.from = [...it.p]; if (h.k === 'main') this.busy = true; this.S.play('whoosh', it.p, { gain: 0.3, rate: 1.3 }); this.pulse(h, 0.3, 30); }
  lift(it) { const s = it.slot; it.slot = null; if (s) { s.item = null; s.out?.(it); } }
  take(h, it) {
    if (it.slot) this.lift(it); it.state = 'held'; h.item = it; it.to = h; if (h.k === 'main') this.busy = true; const inv = h.q.clone().invert(), m = h.side === 'l' ? -1 : 1, o = it.at || HOLD[it.grip], deep = it.grip === 'round' ? Math.max(0, it.r - 0.04) : 0; it.off = new V3((o[0] - deep) * m, o[1], o[2]); it.rel = it.fix ? it.fix.clone() : inv.multiply(it.q); this.pulse(h, 0.55, 45); this.S.play(it.sound, it.p, { gain: 0.25, rate: 1.5 }); it.touched = true; it.take?.(h);
  }
  release(h) {
    const it = h.item; if (!it) return; h.item = null; const s = this.goal(h, it); if (s) { it.state = 'glide'; it.go = 0; it.from = [...it.p]; it.goalAt = s; this.pulse(h, 0.4, 40); return; }
    if (it.let?.(it, h)) return; if (it.stash) return this.stow(it); it.state = 'fall'; const v = h.v; it.v = [clamp(v.x * 0.7, -1.5, 1.5), clamp(v.y * 0.7, -1, 1.5), clamp(v.z * 0.7, -1.5, 1.5)];
  }
  stow(it) { it.state = 'stow'; it.go = 0; it.from = [...it.p]; }
  /** Where it would go if it were let go now: the place it is at, or the one the hand points to. */
  goal(h, it) {
    let best = null, least = Infinity; for (const s of this.slots) { if (!s.live || s.item || !s.takes(it)) continue; const c = this.at(s); if (!c) continue; const d = len(it.p, c); let k = d < s.r + 0.13 ? d - 1 : Infinity; if (k === Infinity && h.ray && !s.close) { const v = c.map((x, i) => x - h.ray.o[i]), L = v[0] * h.ray.d[0] + v[1] * h.ray.d[1] + v[2] * h.ray.d[2]; if (L > 0.1 && L < s.reach) { const off = Math.hypot(...v.map((x, i) => x - h.ray.d[i] * L)), room = s.r + 0.06 + L * 0.07; if (off < room) k = off / room + L * 0.05; } } if (k < least) { least = k; best = s; } } return best;
  }
  pulse(h, a, ms) { this.G.app.input.pulse(a, ms, h.k === 'main' ? 'main' : 'menu'); }
  holding(kind) { for (const h of Object.values(this.h)) if (h.item?.kind === kind) return h.item; return null; }

  // ---------- each frame ----------

  read(h, H, trig, dt) {
    const { app } = this.G, a = -app.align.yaw; h.ok = H.ok; h.was = h.trig; h.trig = H.ok && trig; if (!H.ok) return; const p = new V3(...app.toHouse(H.p.toArray())); h.v.lerp(p.clone().sub(h.p).divideScalar(Math.max(0.004, dt)), h.seen ? 0.4 : 0); h.seen = true; h.p.copy(p); h.q.setFromAxisAngle(new V3(0, 1, 0), a).multiply(H.q); h.side = H.side; h.bare = H.bare || null; const d = H.aim ? H.aim.clone().applyAxisAngle(new V3(0, 1, 0), a) : new V3(0, -0.7071, -0.7071).applyQuaternion(h.q); if (!h.bare) h.q.multiply(TILT).multiply(this.lean);  h.ray = h.k === 'main' && this.S.ray ? this.S.ray : { o: h.p.toArray(), d: d.toArray() };
  }
  update(dt, t, inp, active) {
    const { S, G, h: { main, off } } = this; this.read(main, inp.hands.main, inp.held, dt); this.read(off, inp.hands.off, inp.hands.off.trigger || inp.hands.off.grip, dt); if (!inp.hands.main.ok && S.ray) { main.ok = true; main.p.set(...S.ray.o); main.v.set(0, 0, 0); main.ray = S.ray; main.was = main.trig; main.trig = inp.held; }
    if (!main.trig) this.busy = false; this.hint = null; this.near = null;
    for (const h of [main, off]) {
      if (!h.ok) { if (h.item) this.release(h); continue; } const palm = new V3(h.side === 'l' ? 0.02 : -0.02, -0.035, -0.02).applyQuaternion(h.q).add(h.p).toArray(); h.palm = palm;
      if (h.item) { if (!h.trig) this.release(h); else { const s = this.goal(h, h.item); if (s !== h.over) { h.over = s; if (s) this.pulse(h, 0.35, 30); } if (s) this.hint = { s, it: h.item }; } continue; } h.over = null;
      let best = null, least = Infinity; if (active && !inp.flat) for (const it of this.items) { if (it.state === 'held' || it.state === 'fly' || it.state === 'glide' || it.state === 'stow' || it.shut) continue; const d = len(it.p, palm) - it.r * 0.6; if (d < 0.085 && d < least) { least = d; best = it; } } if (best !== h.close) { h.close = best; if (best) this.pulse(h, 0.18, 16); } if (best) this.near = best;
      const press = h.trig && !h.was; if (press && active && best) { this.take(h, best); continue; }
      if (press && active && G.satchel?.reach(h, palm)) { if (h.k === 'main') this.busy = true; continue; }
      if (h.k === 'off') { let it = null, score = 1; if (active) for (const i of this.items) { if (i.state !== 'rest' && i.state !== 'slot' && i.state !== 'float' || i.shut) continue; const v = i.p.map((x, j) => x - h.ray.o[j]), L = v[0] * h.ray.d[0] + v[1] * h.ray.d[1] + v[2] * h.ray.d[2]; if (L < 0.1 || L > 4) continue; const o = Math.hypot(...v.map((x, j) => x - h.ray.d[j] * L)) / (i.r + 0.05 + L * 0.07) + L * 0.04; if (o < score && S.open(S.p, [i.p[0], i.p[2]])) { score = o; it = i; } } if (it !== h.far) { h.far = it; if (it) this.pulse(h, 0.12, 12); } if (press && it) this.summon(h, it); }
    }
    for (const it of [...this.items]) this.move(it, dt, t); this.blobs(); this.wear(dt, t);
  }
  move(it, dt, t) {
    const { S, G } = this, g = it.g; if (it.room !== S.room && it.state === 'rest' && !it.touched && !S.halls.rooms.has(it.room)) return this.remove(it);
    switch (it.state) {
      case 'held': { const h = it.to, o = it.off.clone().applyQuaternion(h.q).add(h.p); const k = 1 - Math.exp(-dt * 34); it.p = it.p.map((v, i) => v + (o.getComponent(i) - v) * k); it.q.slerp(h.q.clone().multiply(it.rel), k); it.room = S.room; it.held?.(it, h, dt, t); break; }
      case 'fly': { const h = it.to; if (!h.ok || !h.trig) { it.state = 'fall'; it.v = [0, 0, 0]; break; } it.go = Math.min(1, it.go + dt * 3.2); const k = it.go * it.go * (3 - 2 * it.go); it.p = it.p.map((v, i) => it.from[i] + (h.palm[i] - it.from[i]) * k); it.p[1] += Math.sin(Math.PI * k) * 0.09; if (Math.random() < dt * 40) S.sparks.emit(it.p, 1, { colour: [0.7, 0.8, 1], speed: 0.1, size: 0.02, life: 0.5 }); if (it.go >= 1) this.take(h, it); break; }
      case 'glide': { const s = it.goalAt, c = this.at(s) || it.p; it.go = Math.min(1, it.go + dt * (s.slow || 3.6)); const k = it.go * it.go * (3 - 2 * it.go); it.p = it.p.map((v, i) => it.from[i] + (c[i] - it.from[i]) * k); it.p[1] += Math.sin(Math.PI * k) * Math.min(0.12, len(it.from, c) * 0.2); it.q.slerp(s.q || it.home, Math.min(1, dt * 7)); if (it.go >= 1) { it.goalAt = null; if (s.hold) { it.state = 'slot'; it.slot = s; s.item = it; } else it.state = 'rest'; S.play(it.sound, it.p, { gain: 0.35 }); s.put(it); } break; }
      case 'stow': { const c = G.satchel.mouth(); it.go = Math.min(1, it.go + dt * 3); const k = it.go * it.go; it.p = it.p.map((v, i) => it.from[i] + (c[i] - it.from[i]) * k); it.p[1] += Math.sin(Math.PI * k) * 0.1; g.scale.setScalar(1 - 0.75 * k); if (it.go >= 1) { g.scale.setScalar(1); const f = it.stash; this.remove(it); f(it); } break; }
      case 'fall': { it.v[1] -= dt * 6.5; const was = [...it.p]; it.p = it.p.map((v, i) => v + it.v[i] * dt); it.p = S.inside(it.p, was, S.room); const y = this.ground([it.p[0], was[1], it.p[2]]) + it.half; it.q.slerp(it.home, Math.min(1, dt * 6)); if (it.p[1] <= y) { it.p[1] = y; if (it.v[1] < -0.9) { S.play(it.sound, it.p, { gain: Math.min(0.5, -it.v[1] * 0.16), rate: 1.2 }); it.v = [it.v[0] * 0.4, -it.v[1] * 0.22, it.v[2] * 0.4]; } else { it.state = 'rest'; it.since = t; it.landed?.(it); } } break; }
      case 'float': it.float?.(it, dt, t); break;
      default: if (it.state === 'slot' && it.slot) { const c = this.at(it.slot); if (c) it.p = [...c]; } it.q.slerp(it.slot?.q || it.home, Math.min(1, dt * 8)); if (it.slow?.(it, dt, t)) break; if (Math.random() < dt * (it.shine ?? 0.7)) S.sparks.emit([it.p[0], it.p[1] + it.r * 0.4, it.p[2]], 1, { colour: [1, 0.9, 0.65], speed: 0.03, spread: it.r * 0.7, size: 0.03, life: 0.7 });
    }
    if (it.state === 'gone') return; g.position.set(...it.p); g.quaternion.copy(it.q); g.visible = it.state !== 'rest' || S.halls.rooms.get(it.room)?.group.visible !== false; it.aim.live = !it.shut && (it.state === 'rest' || it.state === 'slot' || it.state === 'float') && g.visible && !this.h.main.item; it.aim.title = it.title;
  }
  blobs() { let n = 0; const m = new THREE.Matrix4(), add = (x, y, z, r) => { if (n < 48) { this.shade.setMatrixAt(n++, m.makeScale(r, 1, r).setPosition(x, y + 0.004, z)); } }; for (const it of this.items) if (it.g.visible && it.state !== 'float' && it.state !== 'slot' && !(it.lay === false && it.state === 'rest')) { const y = this.ground(it.p), up = it.p[1] - it.half - y; if (up < 0.5) add(it.p[0], y, it.p[2], (it.wide + 0.028) * (1 + up)); } for (const t of this.tops) if (t.foot && t.shown !== false) add(t.x, 0, t.z, t.foot); this.shade.count = n; this.shade.instanceMatrix.needsUpdate = true; }

  /** Gloves, fingers and the light on them. */
  wear(dt, t) {
    const { S, G, h: { main, off } } = this; if (!main.glove) return; const lit = !this.lit || t > this.lit; if (lit) { this.lit = t + 0.35; S.shine(Object.values(this.mats), S.p, 1.15, 1.05); }
    this.wandIn = !G.save.wand || G.wandAt || G.siege ? null : !main.item ? main : off.ok && !off.item ? off : null;
    for (const h of [main, off]) { const g = h.glove.group; g.visible = h.ok && G.shownHands !== false; if (!g.visible) continue; g.position.copy(h.p); g.quaternion.copy(h.q); { const z = h.bare?.size || 1; g.scale.set(h.side === 'l' ? -z : z, z, z); } const pose = h.item ? POSES[h.item.grip] : this.wandIn === h ? POSES.baton : h.pose ? POSES[h.pose] : h.trig ? POSES.fist : h.close ? POSES.round : POSES.rest; if (h.bare && !h.item && this.wandIn !== h) h.glove.track(h.bare, h.side === 'l' ? -1 : 1, dt); else h.glove.bend(dt, pose, h.trig ? 1 : 0); const e = S.eye, a = S.ahead, side = h.side === 'l' ? 1 : -1; g.updateMatrixWorld(true); const f = h.glove.cloth.uniforms.uFade.value, w = h.glove.cuff.getWorldPosition(new V3()); this.S.set.worldToLocal(w); f.set(w.x, w.y, w.z, 0.2); h.glove.aim(new V3(e[0] - a[1] * 0.26 * -side * -1 - a[0] * 0.04, e[1] - 0.56, e[2] + a[0] * 0.26 * -side * -1 - a[1] * 0.04)); }
  }
  clear() { for (const it of [...this.items]) this.remove(it); this.slots = []; }
  dispose() { for (const h of Object.values(this.h)) h.glove?.group.traverse((o) => o.skeleton?.dispose()); }
}
void Z;
