// Turns the house map into grand halls: the palace and the museum are both made here, from different lists of styles.
// Real furniture is always covered by something of the same size; ceilings are drawn higher than they are.
import * as THREE from 'three';
import { add, area, boundingBox, centroid, dist, distToOutline, lerp2, pointInPoly, rng } from './geom.js';
import { CHAIR_OUT, doorOnRoom, furnitureParts, roomById, roomCenter, tableChairs, wallPieces } from './house.js';
import { Bake } from './light.js';
import { place } from './models.js';
import { placesOf } from './places.js';
import { RoomSet } from './rooms.js';
import { portalsOf } from './sight.js';
import { mitre, Shell } from './shell.js';
import { ART } from './art.js';
import { Heights, planHeights } from './heights.js';

const frameOf = (c, a) => (x, y, z) => [c[0] + x * Math.cos(a) - z * Math.sin(a), y, c[1] + x * Math.sin(a) + z * Math.cos(a)];
export const PROFILE = {
  base: [[0.02, 0], [0.02, 0.11], [0.012, 0.125], [0.012, 0.135], [0, 0.15]],
  rail: [[0, -0.035], [0.012, -0.03], [0.014, -0.012], [0.026, -0.006], [0.03, 0.006], [0.026, 0.018], [0.012, 0.022], [0, 0.028]],
  crown: [[0, -0.3], [0.014, -0.295], [0.018, -0.25], [0.04, -0.235], [0.045, -0.21], [0.05, -0.16], [0.085, -0.09], [0.14, -0.055], [0.15, -0.03], [0.17, -0.025], [0.17, 0]],
  thin: [[0, 0], [0.008, 0.002], [0.012, 0.01], [0.007, 0.017], [0.004, 0.022], [0, 0.026]],
  picture: [[0.002, 0], [0.03, 0.004], [0.04, 0.018], [0.036, 0.032], [0.022, 0.04], [0.024, 0.05], [0.012, 0.062], [0.008, 0.07]],
  door: [[0.004, 0], [0.028, 0.004], [0.032, 0.018], [0.018, 0.034], [0.02, 0.08], [0.03, 0.09], [0.03, 0.104], [0.012, 0.114], [0, 0.114]],
};
export const wrapDir = (n) => [n[1], 0, -n[0]]; // to the right, as seen by someone facing the wall


/** How high the furniture really is, every four centimetres, so that things can lie on a cushion or an armrest and not inside it. */
const CELL = 0.04;
function* skyline(room, items, meshes) {
  const boxes = items.flatMap((f) => furnitureParts(f)).map((k) => ({ x0: Math.min(...k.points.map((p) => p[0])), x1: Math.max(...k.points.map((p) => p[0])), z0: Math.min(...k.points.map((p) => p[1])), z1: Math.max(...k.points.map((p) => p[1])) })); if (!boxes.length) return null;
  const x0 = Math.min(...boxes.map((b) => b.x0)), z0 = Math.min(...boxes.map((b) => b.z0)), w = Math.ceil((Math.max(...boxes.map((b) => b.x1)) - x0) / CELL) + 1, d = Math.ceil((Math.max(...boxes.map((b) => b.z1)) - z0) / CELL) + 1, y = new Float32Array(w * d), v = new THREE.Vector3(); let work = 0;
  for (const o of meshes) {
    const g = o.geometry, P = g?.attributes?.position; if (!P || o.isInstancedMesh) continue; o.updateMatrix(); const at = new Float32Array(P.count * 3); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrix); at[i * 3] = (v.x - x0) / CELL; at[i * 3 + 1] = v.y; at[i * 3 + 2] = (v.z - z0) / CELL; if ((++work & 4095) === 0) yield; }
    const I = g.index?.array, n = I ? I.length : P.count; for (let i = 0; i < n; i += 3) {
      if ((++work & 4095) === 0) yield; const a = (I ? I[i] : i) * 3, b = (I ? I[i + 1] : i + 1) * 3, c = (I ? I[i + 2] : i + 2) * 3, ya = at[a + 1], yb = at[b + 1], yc = at[c + 1]; if (Math.max(ya, yb, yc) < 0.25 || Math.min(ya, yb, yc) > 1.6) continue;
      const ax = at[a], az = at[a + 2], bx = at[b], bz = at[b + 2], cx = at[c], cz = at[c + 2], lx = Math.max(0, Math.floor(Math.min(ax, bx, cx))), hx = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx))), lz = Math.max(0, Math.floor(Math.min(az, bz, cz))), hz = Math.min(d - 1, Math.floor(Math.max(az, bz, cz))); if (lx > hx || lz > hz) continue;
      const D = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (lx === hx && lz === hz) { const k = lz * w + lx, t = Math.max(ya, yb, yc); if (t > y[k]) y[k] = t; continue; } if (Math.abs(D) < 1e-9) continue;
      for (let z = lz; z <= hz; z++) for (let x = lx; x <= hx; x++) { const px = x + 0.5 - cx, pz = z + 0.5 - cz, p = ((bz - cz) * px + (cx - bx) * pz) / D, q = ((cz - az) * px + (ax - cx) * pz) / D; if (p < -0.02 || q < -0.02 || p + q > 1.02) continue; const t = p * ya + q * yb + (1 - p - q) * yc; if (t > y[z * w + x]) y[z * w + x] = t; }
    }
  }
  /** The highest point within `r` metres and how uneven it is there, or null where nothing stands. */
  return (x, z, r = 0) => { const m = Math.round(r / CELL), i = Math.floor((x - x0) / CELL), k = Math.floor((z - z0) / CELL); let hi = 0, lo = 9; for (let b = k - m; b <= k + m; b++) for (let a = i - m; a <= i + m; a++) { const t = a < 0 || b < 0 || a >= w || b >= d ? 0 : y[b * w + a]; hi = Math.max(hi, t); lo = Math.min(lo, t); } return hi > 0.2 ? { y: hi, rough: hi - lo } : null; };
}
export class Halls extends RoomSet {
  /** styles: { name: {...} }. choose(id, entry) says what an unseen room becomes; first(room) what it starts as. */
  constructor({ scenery, styles, first, choose, asleep = () => false }) {
    super(); Object.assign(this, { styles, first, choose, asleep }); for (const k of ['renderer', 'lit', 'lib', 'mirror']) this[k] = scenery[k]; scenery.give(this); this.cap = new THREE.Scene(); this.waiting = []; this.done = 0; this.all = 0; this.tiny = new THREE.WebGLRenderTarget(2, 2); this.cam = new THREE.PerspectiveCamera(170, 1, 0.05, 40); this.art = Object.keys(ART); this.hung = 0;
  }
  lookFor(room) { return this.first(room); }
  nextLook(id, e) { return this.coming = this.choose(id, e); }
  /** Drops a hall that is being made when another one is needed sooner. */
  hurry(look) { this.urgent = !!look && ![...this.rooms.values()].some((e) => e.look === look); if (this.urgent && this.job && !this.job.held && this.coming !== look) this.dropJob(); }

  // ---------- building without freezing the picture ----------

  build(house) {
    const key = JSON.stringify([house.rooms.map(({ anchor, ref, name, ...r }) => r), house.doorways, house.furniture, house.hazards]); if (key === this.key) return;
    this.clear(); this.house = house; this.portals = portalsOf(house); this.places = placesOf(house); this.nextSight = 0; this.sight = new Map(); this.waiting = house.rooms.map((r) => ({ room: r, work: null })); this.done = 0; this.all = house.rooms.length; this.key = key;
    const P = house.rooms.flatMap((r) => r.corners), mid = (k) => { const v = P.map((q) => q[k]); return (Math.min(...v) + Math.max(...v)) / 2; }; this.lit.u.uMid.value.set(mid(0), 1.6, mid(1)); // the world outside is centred on the house
  }
  get finished() { return !!this.key && !this.waiting.length; }
  get part() { return this.all ? this.done / this.all : 0; }
  /** Works on the first set of rooms for a few milliseconds. */
  progress(ms = 9) {
    const end = performance.now() + ms; while (this.waiting.length && performance.now() < end) {
      const w = this.waiting[0]; w.work = w.work || this.make(w.room, this.lookFor(w.room), 0); let s; try { s = w.work.next(); } catch (e) { this.key = null; this.waiting = []; throw e; }
      if (s.done) { this.root.add(s.value.group); this.rooms.set(w.room.id, s.value); this.waiting.shift(); this.done++; }
    }
  }
  clear() { this.dropJob(); for (const e of this.rooms.values()) this.drop(e.group); this.rooms.clear(); this.key = null; this.waiting = []; }
  dispose() { this.clear(); this.tiny.dispose(); }
  drop(group) { group.traverse((o) => { if (!o.geometry || o.userData.keep) return; if (o.userData.shared) { for (const k of Object.keys(o.geometry.attributes)) if (k !== 'color') o.geometry.deleteAttribute(k); o.geometry.setIndex(null); } o.geometry.dispose(); }); group.userData.air?.target?.dispose(); this.root.remove(group); }
  /** Starts making one room into something else right away; it is swapped in by swap(). */
  order(id, look) { this.dropJob(); this.job = { id, look, work: this.make(roomById(this.house, id), look, 1 + Math.floor(Math.random() * 1e6)), warm: 0, held: true }; }
  get ordered() { return !!this.job?.held && !!this.job.entry; }
  swap() { const j = this.job; if (!this.ordered) return null; const old = this.rooms.get(j.id); j.entry.group.children.forEach((m) => { m.visible = true; }); j.entry.group.visible = true; j.entry.last = old.last; this.drop(old.group); this.rooms.set(j.id, j.entry); this.job = null; this.shifts++; return j.entry; }
  shift(seconds) {
    const j = this.job; if (!j?.held) { super.shift(seconds); const k = this.job; if (k && !k.entry && !k.held) try { for (const end = performance.now() + 2; performance.now() < end;) { const s = k.work.next(); if (s.done) { k.entry = s.value; k.entry.group.children.forEach((m) => { m.visible = false; }); this.root.add(k.entry.group); break; } } } catch (e) { console.error('A hall could not change:', e); if (this.rooms.get(k.id)) this.rooms.get(k.id).met = false; this.dropJob(); } return; } if (j.entry) return;
    try { for (const end = performance.now() + 2; performance.now() < end;) { const s = j.work.next(); if (s.done) { j.entry = s.value; j.entry.group.visible = false; this.root.add(j.entry.group); break; } } } catch (e) { console.error('A hall could not be made:', e); this.dropJob(); }
  }

  // ---------- one hall ----------

  *make(room, look, turn) {
    const st = this.styles[look], r = rng(`${room.id}:${look}:${turn}`), H = Math.max(room.height + 0.1, st.high || 3.6), C = room.corners, mid = roomCenter(room), house = this.house, items = house.furniture.filter((f) => f.room === room.id), group = new THREE.Group(), air = { env: null, target: null, lo: new THREE.Vector3(Math.min(...C.map((c) => c[0])), 0, Math.min(...C.map((c) => c[1]))), hi: new THREE.Vector3(Math.max(...C.map((c) => c[0])), H, Math.max(...C.map((c) => c[1]))), at: new THREE.Vector3(mid[0], 1.4, mid[1]), lamp: new THREE.Vector3(mid[0], H - 1.2, mid[1]), wake: new THREE.Vector4(mid[0], 1.2, mid[1], 0), grey: Number(this.asleep(look)), power: 1 };
    const lights = [], high = planHeights(st, C, H), X = { room, look, st, r, H, high, T: high.T, C, mid, items, group, air, lights, models: [], late: [], turn, walls: this.walls(house, room, items), spots: this.places.vents.concat(this.places.pages).filter((s) => s.room === room.id) };
    // Plan first, so that everything that gives light or throws a shadow is known before any light is worked out
    air.hi.y = high.top; this.lamps(X); this.bays(X); this.upperLights(X); const bake = X.bake = new Bake(room, high.top, lights, st.sky.map((v) => v * 0.55), st.ground.map((v) => v * 0.55));
    for (const f of items) for (const k of furnitureParts(f)) { const b = boundingBox(k.points); bake.block(b.center, b.angle, b.length, b.depth, 0, k.height); }
    const s = X.s = new Shell(bake); yield; yield* this.shellOf(X); for (const f of X.late) { f(); yield; }
    for (const f of items) { try { yield* this.furnish(X, f); } catch (e) { console.error('Furniture fell back to a block:', f.type, e); for (const k of furnitureParts(f)) { const b = boundingBox(k.points); s.box(st.wood || 'walnut', [b.center[0], k.height / 2, b.center[1]], [b.length, k.height, b.depth], b.angle); } } yield; }
    for (const h of house.hazards.filter((k) => (k.room || house.rooms[0].id) === room.id)) this.rope(X, h);
    for (const d of house.doorways) if (d.rooms[0] === room.id && d.rooms[1]) this.passage(X, d);
    yield; this.props(X); yield;
    for (const m of X.models) { const g = this.model(X, m); yield; for (const o of g) group.add(o); }
    for (const m of s.finish(this.materials)) { if (m) group.add(m); yield; }
    const tops = yield* skyline(room, items, group.children);
    for (const o of group.children) { o.userData.air = air; o.onBeforeRender = this.lit.bind(air); }
    // Send it to the graphics chip piece by piece, then photograph it for its own reflections
    const list = [...group.children], u = this.lit.u; list.forEach((o) => { o.visible = false; }); this.cap.add(group);
    const draw = (cam, target, face) => { const g = this.renderer, xr = g.xr.enabled, was = g.getRenderTarget(), t = u.uToHouse.value; g.xr.enabled = false; u.uToHouse.value = IDENTITY; u.uCapture.value = 1; g.setRenderTarget(target, face); g.render(this.cap, cam); g.setRenderTarget(was); g.xr.enabled = xr; u.uCapture.value = 0; u.uToHouse.value = t; };
    this.cam.position.set(mid[0], 1.4, mid[1]); for (const o of list) { const n = o.geometry.drawRange.count, c = o.frustumCulled; o.geometry.setDrawRange(0, 3); o.frustumCulled = false; o.visible = true; draw(this.cam, this.tiny); o.geometry.setDrawRange(0, n); o.frustumCulled = c; o.visible = false; yield; }
    list.forEach((o) => { o.visible = !o.userData.noMirror; }); const grey = air.grey; air.grey = 0;
    for (const step of this.mirror.shoot(this.renderer, this.cap, air.at.toArray(), draw)) { if (step) { air.target = step; break; } yield; }
    air.grey = grey; air.env = air.target.texture; list.forEach((o) => { o.visible = true; }); this.cap.remove(group); group.userData.air = air;
    return { group, tops, decor: X.models.filter((m) => m.at && !m.box && !m.hang && m.at[1] < 1.3).map((m) => [m.at[0], m.at[2], Math.min(0.36, 0.5 * Math.max(...(this.lib.models.get(m.name)?.size || [0.2, 0, 0.2]).filter((_, i) => i !== 1)) * (typeof m.scale === 'number' ? m.scale : 1))]), things: X.models.filter((m) => m.at).map((m) => [...m.at, 0.12 + 0.5 * Math.max(...(this.lib.models.get(m.name)?.size || [0.2, 0, 0.2]).filter((_, i) => i !== 1)) * (typeof m.scale === 'number' ? m.scale : 1)]), lamp: air.lamp, look, turn, met: false, last: 0, air, bake, height: high.top, storey: H, style: st, probe: (p, y) => bake.probe(p, y) };
  }

  /** Straight stretches of wall with their direction, their way in, and what stands in front of them. */
  walls(house, room, items) {
    const C = room.corners, n = C.length, turnWay = Math.sign(C.reduce((t, a, i) => { const b = C[(i + 1) % n]; return t + a[0] * b[1] - b[0] * a[1]; }, 0)), convex = (i) => { const a = C[(i + n - 1) % n], b = C[i], c = C[(i + 1) % n]; return ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) * turnWay > 0; };
    return wallPieces(house, room).map((w, i) => {
      const L = dist(w.a, w.b), u = [(w.b[0] - w.a[0]) / L, (w.b[1] - w.a[1]) / L]; let k = [-u[1], u[0]]; if (!pointInPoly(add(lerp2(w.a, w.b, 0.5), k, 0.02), C)) k = [-k[0], -k[1]];
      const m = [mitre(C[(i + n - 1) % n], w.a, w.b, convex(i)), mitre(w.a, w.b, C[(i + 2) % n], convex((i + 1) % n))];
      return { ...w, L, u, n: k, m, outer: !w.openings.length && !house.rooms.some((o) => o !== room && [0.2, 0.5, 0.8].some((t) => { const p = add(lerp2(w.a, w.b, t), k, -0.5); return pointInPoly(p, o.corners); })),
        high: (x) => { const p = add(add(w.a, u, x), k, 0.12); return Math.max(0, ...items.map((f) => (pointInPoly(p, f.points) || distToOutline(p, f.points) < 0.3 ? Math.max(f.height, f.back?.height || 0) : 0))); } };
    });
  }

  lamps(X) {
    const { st, H, mid, C, lights, r } = X, box = boundingBox(C), n = box.length > 5.2 ? 2 : 1, w = st.warm || [1, 0.74, 0.46];
    if (st.chandelier) for (let i = 0; i < n; i++) { const p = add(mid, [Math.cos(box.angle), Math.sin(box.angle)], n > 1 ? (i - 0.5) * box.length * 0.5 : 0); if (!pointInPoly(p, C)) continue; const size = st.chandelierSize || 1.15, tall = X.high.top > H + 1.5, y = tall ? Math.max(3.45, H - 0.15) + 0.15 : H - (st.drop ?? 0.15); X.models.push({ name: st.chandelier[Math.floor(r() * st.chandelier.length)], hang: true, at: [p[0], y, p[1]], scale: size * (tall && box.depth > 2.6 ? 1.2 : 1), turn: r() * 6, bright: 1.5 }); lights.push({ p: [p[0], y - 0.75, p[1]], c: w.map((v) => v * (st.power ?? 7) / n * 1.3), size: 0.32 }); X.air.lamp.set(p[0], y - 0.7, p[1]); X.late.push(() => X.s.tube('gold', [p[0], y - 0.05, p[1]], [p[0], X.high.top, p[1]], tall ? 0.016 : 0.012)); }
    if (st.tube) for (let i = 0; i < n; i++) { const p = add(mid, [Math.cos(box.angle), Math.sin(box.angle)], n > 1 ? (i - 0.5) * box.length * 0.5 : 0); if (!pointInPoly(p, C)) continue; lights.push({ p: [p[0], H - 0.25, p[1]], c: w.map((v) => v * 2.6 / n), size: 0.35 }); X.air.lamp.set(p[0], H - 0.25, p[1]); X.late.push(() => { X.s.box('steel', [p[0], H - 0.1, p[1]], [1.1, 0.07, 0.16], box.angle); if (X.high.top > H + 0.3) for (const k of [-0.42, 0.42]) { const q = [p[0] + Math.cos(box.angle) * k, p[1] + Math.sin(box.angle) * k]; X.s.tube('steel', [q[0], H - 0.08, q[1]], [q[0], X.high.top, q[1]], 0.006, 0.006, { seg: 5 }); } X.s.box('tube', [p[0], H - 0.15, p[1]], [1, 0.035, 0.05], box.angle, { bottom: true }); }); }
    if (st.sun) lights.push({ p: [mid[0] + 0.8, X.high.top + 1.5, mid[1] - 0.6], c: st.sun, size: 0.9 });
  }

  /** Divides every wall into bays and decides what goes in each. */
  bays(X) {
    const { st, r, H, lights } = X, slots = []; X.bays = slots; let last = null;
    for (const w of X.walls) for (const [p, q] of w.solid) {
      const L = dist(p, q); if (L < 0.45) continue; const count = Math.max(1, Math.round(L / (st.bay || 1.25))), W = L / count, x0 = dist(w.a, p);
      for (let i = 0; i < count; i++) { const x = x0 + W * (i + 0.5), c = add(w.a, w.u, x), spot = X.spots.find((s) => dist(s.p, c) < W / 2 + 0.05 && Math.abs((s.p[0] - c[0]) * w.n[0] + (s.p[1] - c[1]) * w.n[1]) < 0.05), top = Math.max(w.high(x - W * 0.3), w.high(x), w.high(x + W * 0.3)), door = w.openings.some((o) => dist(o.a, c) < W / 2 + 0.2 || dist(o.b, c) < W / 2 + 0.2); slots.push({ w, c, x, W, top, spot, door, kind: null }); }
    }
    const order = [...slots].sort(() => r() - 0.5), left = Object.fromEntries((st.decor || []).map(([k, n]) => [k, n]));
    for (const b of order) {
      if (b.W < 0.62) continue;
      const fits = (st.decor || []).filter(([k]) => left[k] > 0 && (DECOR[k].spot || !b.spot) && b.top <= (DECOR[k].under ?? 1.2) && b.W >= (DECOR[k].wide ?? 0.7) && (!DECOR[k].outer || b.w.outer) && !(DECOR[k].clear && b.door)); if (!fits.length) continue;
      const score = fits.map(([k, n], i) => (k === last ? 3 : 0) + i + r() * 2.5); const k = fits[score.indexOf(Math.min(...score))][0]; b.kind = k; left[k]--; last = k;
      DECOR[k].light?.(X, b, lights);
    }
  }

  *shellOf(X) {
    const { s, st, H, C, walls, room } = X, box = boundingBox(C), F = PROFILE, dado = st.dado === undefined ? 0.86 : st.dado, gilt = st.trim || 'gold';
    yield* s.floor(st.floor, C, 0, true, { scale: st.floorScale || 0.5, angle: box.angle, tint: st.floorTint || 1, step: 0.24 });
    // Ceiling: coffers, beams, or open to the sky
    if (X.high.on) yield* this.upper(X); else if (st.open) { this.skylight(X, box); yield; } else yield* s.floor(st.ceiling || 'plaster', C, H, false, { scale: 0.4, angle: box.angle, step: 0.4, tint: st.ceilingTint || 1 });
    if (X.high.on) { /* js/heights.js draws everything above the first storey */ } else if (st.beams) { const n = Math.max(2, Math.round(box.length / 0.95)), f = frameOf(box.center, box.angle); for (let i = 0; i < n; i++) { const x = box.length * ((i + 0.5) / n - 0.5); s.box('walnut', f(x, H - 0.09, 0), [0.17, 0.2, box.depth], box.angle, { tint: 0.75, scale: 1.2, bottom: true, step: 0.6 }); yield; } }
    else if (st.coffers && !st.open && area(C) > box.length * box.depth * 0.9) { const f = frameOf(box.center, box.angle), nx = Math.max(1, Math.round(box.length / 1.5)), nz = Math.max(1, Math.round(box.depth / 1.5)), R = [Math.cos(box.angle), 0, Math.sin(box.angle)], U = [-Math.sin(box.angle), 0, Math.cos(box.angle)], w = (box.length - 0.5) / nx, d = (box.depth - 0.5) / nz; for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const c = f(-box.length / 2 + 0.25 + w * (i + 0.5), H - 0.002, -box.depth / 2 + 0.25 + d * (j + 0.5)); s.frame(st.coffers, c, R, U, w - 0.08, d - 0.08, [0, -1, 0], F.picture.map(([a, b]) => [a * 1.6, b * 1.8]), { tint: st.ceilingTint || 1 }); s.frame(gilt, c, R, U, w - 0.42, d - 0.42, [0, -1, 0], F.thin); s.lathe(gilt, [c[0], H - 0.03, c[2]], [[0.001, -0.02], [0.03, -0.016], [0.05, 0], [0.085, 0.01], [0.09, 0.03]], { seg: 12 }); yield; } }
    for (const w of walls) {
      const { u, n, a, b, L } = w, N = [n[0], 0, n[1]], U3 = [0, 1, 0], P = (p, y) => [p[0], y, p[1]];
      for (const [p, q] of w.solid) {
        if (dist(p, q) < 0.01) continue; const atA = dist(p, a) < 0.01 ? w.m[0] : 0, atB = dist(q, b) < 0.01 ? w.m[1] : 0, u0 = dist(a, p), m = { m0: atA, m1: atB };
        if (dado) { s.wall(st.dadoKey || 'walnut', p, q, 0, dado, n, { scale: st.dadoScale || 0.9, u0, tint: st.dadoTint || 1 }); s.mold(gilt, P(p, dado), P(q, dado), N, U3, F.rail, m); }
        s.wall(st.wall, p, q, dado, H, n, { scale: st.wallScale || 0.8, u0: u0 * (st.wallScale || 0.8), tint: st.wallTint || 1 }); s.mold(st.base || 'marble_white', P(p, 0), P(q, 0), N, U3, F.base, m); yield;
      }
      if (!st.noCrown) { const m = { m0: w.m[0], m1: w.m[1] }; s.mold(st.crown || 'plaster', P(a, H), P(b, H), N, U3, F.crown, m); s.mold(gilt, P(add(a, n, 0.052), H - 0.17), P(add(b, n, 0.052), H - 0.17), N, U3, F.thin, { m0: w.m[0], m1: w.m[1] }); }
      for (const { door, a: e, b: z } of w.openings) {
        const h = Math.min(H, door.height), width = dist(e, z), m = lerp2(e, z, 0.5), R = wrapDir(n); s.wall(st.wall, e, z, h, H, n, { scale: st.wallScale || 0.8, u0: dist(a, e) * (st.wallScale || 0.8), tint: st.wallTint || 1 });
        const D = F.door, o = { scale: 2 }, key = st.doorKey || 'marble_white'; // architrave: up one side, over, and down
        const side = [u[0], 0, u[1]], neg = side.map((k) => -k); s.mold(key, [e[0], 0, e[1]], [e[0], h, e[1]], N, neg, D, { ...o, m1: 0 }); s.mold(key, [z[0], 0, z[1]], [z[0], h, z[1]], N, side, D, o); const g = 0.114, e2 = add(e, u, -g), z2 = add(z, u, g); s.mold(key, P(e2, h), P(z2, h), N, U3, D, o);
        if (H - h > 0.75) { const y = h + 0.13; s.mold(gilt, P(add(e2, u, -0.03), y), P(add(z2, u, 0.03), y), N, U3, [[0, -0.02], [0.03, -0.012], [0.05, 0.01], [0.085, 0.02], [0.09, 0.045], [0, 0.05]]); if (st.overdoor !== null) { const y2 = h + 0.2 + Math.min(0.55, (H - h - 0.6) / 2), hh = Math.min(0.9, H - h - 0.72); if (hh > 0.3) this.painting(X, [m[0], y2 + 0.05, m[1]], R, n, Math.min(width + 0.05, hh * 1.7), hh, true); } }
        if (!door.rooms[1]) this.shut(X, m, u, n, width, h);
      }
      yield;
    }
    for (const b of X.bays) {
      const { w, c, W } = b, R = wrapDir(w.n), N = [w.n[0], 0, w.n[1]], up = [0, 1, 0], y0 = dado + 0.12, y1 = H - 0.42;
      if (dado && st.panels !== null && W > 0.35 && b.kind !== 'shelf' && b.kind !== 'arch') s.frame(st.panels || gilt, [c[0], (dado + 0.13) / 2 + 0.02, c[1]], R, up, W - 0.2, dado - 0.32, N, F.thin);
      if (st.fields && !['shelf', 'window', 'arch', 'drape', 'mirror'].includes(b.kind) && W > 0.5) s.frame(st.fields, [c[0], (y0 + y1) / 2, c[1]], R, up, W - 0.2, y1 - y0, N, F.thin);
      if (b.kind) { DECOR[b.kind].build(this, X, b); yield; }
    }
    if (st.pilasters) for (const w of walls) for (const [p, q] of w.solid) for (const e of [p, q]) { const x = dist(w.a, e), inn = e === p ? 0.13 : -0.13, at = add(add(w.a, w.u, x + inn), w.n, 0); if (dist(p, q) < 0.9 || w.high(x + inn) > 0.4) continue; if (X.spots.some((k) => dist(k.p, at) < 0.3)) continue; this.pilaster(X, at, w, st.pilasters); yield; }
  }

  pilaster({ s, H, st }, c, w, key, lo = 0, hi = H) {
    const A = Math.atan2(w.u[1], w.u[0]), at = (d, y) => [c[0] + w.n[0] * d, y, c[1] + w.n[1] * d], top = hi - 0.3, g = st.trim || 'gold';
    s.box(st.base || 'marble_white', at(0.05, lo + 0.09), [0.24, 0.18, 0.1], A); s.box(g, at(0.045, lo + 0.195), [0.22, 0.03, 0.09], A); s.box(key, at(0.035, (lo + 0.21 + top - 0.2) / 2), [0.17, top - lo - 0.41, 0.07], A, { step: 0.4, scale: 1.4 });
    s.box(g, at(0.042, top - 0.19), [0.2, 0.03, 0.084], A); s.box(g, at(0.05, top - 0.1), [0.23, 0.14, 0.1], A); for (const k of [-1, 1]) s.lathe(g, at(0.09, top - 0.1).map((v, i) => v + (i === 1 ? 0 : w.u[i ? 1 : 0] * k * 0.075)), [[0.001, -0.035], [0.034, -0.02], [0.036, 0.02], [0.001, 0.035]], { seg: 10 }); s.box(st.base || 'marble_white', at(0.06, top - 0.015), [0.27, 0.05, 0.12], A);
  }

  skylight({ s, st, H, C, air }, box) { // glass roof in a metal frame, with the sky behind it
    const f = frameOf(box.center, box.angle), k = st.trim || 'brass', nx = Math.max(2, Math.round(box.length / 0.9)), nz = Math.max(2, Math.round(box.depth / 0.9)); const g = s.floor(`view:${st.open}`, C, H, false, { step: 9 }); for (let r = g.next(); !r.done; r = g.next()); air.sky = st.open;
    for (let i = 0; i <= nx; i++) { const x = box.length * (i / nx - 0.5); s.box(k, f(x, H - 0.03, 0), [i % nx ? 0.035 : 0.12, 0.07, box.depth], box.angle, { bottom: true, step: 1.2 }); } for (let i = 0; i <= nz; i++) { const z = box.depth * (i / nz - 0.5); s.box(k, f(0, H - 0.03, z), [box.length, 0.07, i % nz ? 0.035 : 0.12], box.angle, { bottom: true, step: 1.2 }); }
  }

  /** The next painting in a gilded frame. */
  painting(X, c, R, n, w, h, wide = false) {
    const N = [n[0], 0, n[1]], list = this.art.filter((k) => (wide ? ART[k].a > 1.15 : true)), pick = list.map((k) => ({ k, s: Math.abs(Math.log(ART[k].a / (w / h))) + X.r() * (wide ? 0.4 : 0.9) + (X.art?.includes(k) ? 9 : 0) })).sort((a, b) => a.s - b.s)[0].k, a = ART[pick].a; (X.art = X.art || []).push(pick);
    let W = w, HH = w / a; if (HH > h) { HH = h; W = h * a; } const at = (o) => [c[0] + n[0] * o, c[1], c[2] + n[1] * o]; const U = [0, 1, 0]; const o = at(0.018), key = `art:${pick}`; this.need(key);
    X.s.sheet(key, [o[0] - R[0] * W / 2, o[1] - HH / 2, o[2] - R[2] * W / 2], R.map((v) => v * W), [0, HH, 0], N, { uv: [0, 0, 1, 1], step: 0.4 }); X.s.frame(X.st.trim || 'gold', at(0.004), R, U, W + 0.13, HH + 0.13, N, PROFILE.picture); return { art: pick, w: W, h: HH };
  }
  need(key) { if (!this.materials[key]) this.materials[key] = this.picture(key.slice(4)); }

  shut(X, m, u, n, width, h) { // a double door that leads to a room nobody has mapped
    const { s, st } = X, A = Math.atan2(u[1], u[0]), k = st.wood || 'walnut', g = st.trim || 'gold', R = wrapDir(n), N = [n[0], 0, n[1]];
    s.box(k, [m[0] - n[0] * 0.03, h / 2, m[1] - n[1] * 0.03], [width, h, 0.05], A, { step: 0.4 }); for (const e of [-1, 1]) { const c = add(m, u, e * width / 4); for (const [y, H] of [[h * 0.27, h * 0.36], [h * 0.72, h * 0.44]]) s.frame(g, [c[0], y, c[1]], R, [0, 1, 0], width / 2 - 0.12, H, N, PROFILE.picture.map(([a, b]) => [a * 0.5, b * 0.7])); s.ball(g, [m[0] + u[0] * e * 0.05 + n[0] * 0.03, h * 0.48, m[1] + u[1] * e * 0.05 + n[1] * 0.03], 0.022); }
    s.box(g, [m[0], h / 2, m[1]], [0.014, h, 0.02], A);
  }

  passage(X, d) {
    const { s, st } = X, [ra, rb] = d.rooms.map((id) => roomById(this.house, id)), p = doorOnRoom(d, ra), q = doorOnRoom(d, rb); if (!p || !q) return; const swap = dist(p.a, q.a) > dist(p.a, q.b), qa = swap ? q.b : q.a, qb = swap ? q.a : q.b, h = d.height, key = st.doorKey || 'marble_white';
    const side = (a, b, o) => { const L = dist(a, b); if (L < 0.005) return; const k = lerp2(a, b, 0.5), v = [o[0] - k[0], o[1] - k[1]], l = Math.hypot(...v) || 1; s.wall(key, a, b, 0, h, [v[0] / l, v[1] / l], { step: 0.5 }); }; side(p.a, qa, lerp2(p.b, qb, 0.5)); side(p.b, qb, lerp2(p.a, qa, 0.5));
    const quad = [p.a, p.b, qb, qa]; if (area(quad) > 0.001) { for (const g of [s.floor(key, quad, 0.001, true, { step: 0.4 }), s.floor(key, quad, h, false, { step: 0.4 })]) for (let k = g.next(); !k.done; k = g.next()); }
  }

  rope(X, h) { // velvet ropes round anything dangerous
    const P = h.points, c = centroid(P); P.forEach((p, i) => { const q = P[(i + 1) % P.length], L = dist(p, q), n = Math.max(1, Math.round(L / 0.9)); for (let k = 0; k < n; k++) { const a = lerp2(p, q, k / n), b = lerp2(p, q, (k + 1) / n); X.s.lathe('brass', [a[0], 0, a[1]], [[0.13, 0], [0.13, 0.015], [0.05, 0.035], [0.018, 0.06], [0.018, 0.9], [0.03, 0.91], [0.03, 0.95], [0.001, 0.98]], { seg: 10 }); let prev = [a[0], 0.88, a[1]]; for (let j = 1; j <= 6; j++) { const t = j / 6, m = lerp2(a, b, t), y = 0.88 - Math.sin(Math.PI * t) * 0.2, now = [m[0], y, m[1]]; X.s.tube('velvet_red', prev, now, 0.018, 0.018, { seg: 6 }); prev = now; } } });
    X.s.lathe('brass', [c[0], 0, c[1]], [[0.13, 0], [0.13, 0.015], [0.018, 0.05], [0.018, 0.9], [0.001, 0.98]], { seg: 10 });
  }

  // ---------- furniture ----------

  /** The scanned model that needs the least stretching to fill a box of w x h x d, or null. */
  best(names, w, h, d, limit = 1.55) {
    const list = names.map((name) => { const m = this.lib.models.get(name); if (!m?.ready) return null; const k = [w / m.size[0], h / m.size[1], d / m.size[2]]; return { name, stretch: Math.max(...k) / Math.min(...k) }; }).filter((k) => k && k.stretch < limit).sort((a, b) => a.stretch - b.stretch); return list;
  }
  fit(X, names, c, A, w, h, d, limit) { const list = this.best(names, w, h, d, limit); if (!list.length) return false; const pick = list[Math.floor(X.r() * Math.min(list.length, list.filter((k) => k.stretch < list[0].stretch + 0.2).length))]; X.models.push({ name: pick.name, box: [w, h, d], at: [c[0], 0, c[1]], turn: -A }); return pick.name; }

  /** Which way it faces: away from its back, or towards the most open floor. */
  facing(box, room, back, longOnly) {
    const { center: c, angle: a, length: L, depth: D } = box, sides = [[a, L, D], [a + Math.PI, L, D]]; if (!longOnly || L < D * 1.15) sides.push([a + Math.PI / 2, D, L], [a - Math.PI / 2, D, L]); const k = back && centroid(back.points); let best = null, score = -Infinity;
    for (const [A, w, d] of sides) { let s; if (k) s = ((k[0] - c[0]) * Math.sin(A) - (k[1] - c[1]) * Math.cos(A)) / d; else { const p = frameOf(c, A)(0, 0, d / 2 + 0.3), q = [p[0], p[2]]; s = pointInPoly(q, room.corners) ? distToOutline(q, room.corners) : -1; } if (s > score + 0.02) { score = s; best = { A, w, d, f: frameOf(c, A) }; } } return best;
  }

  *furnish(X, f) {
    const { st, s, room, r } = X, [body, back] = furnitureParts(f), box = boundingBox(body.points), h = body.height, crooked = area(body.points) < 0.8 * box.length * box.depth, seat = ['chair', 'couch', 'bench'].includes(f.type), v = this.facing(box, room, seat || f.type === 'bed' ? back : null, ['couch', 'dresser', 'bench'].includes(f.type)), { A, w, d } = v, F = v.f, top = back ? back.height : h, cloth = st.cloth || 'velvet_red', wood = st.wood || 'walnut', g = st.trim || 'gold', tall = Math.max(h, top), c = box.center; yield;
    if (crooked) { this.odd(X, body, back, seat || f.type === 'bed'); return; }
    if (f.type === 'chair' || f.type === 'couch') { if (!(back && this.fit(X, st.seats || SEATS[f.type], c, A, w, top, d, 1.32))) this.upholstered(X, v, h, back); }
    else if (f.type === 'bench') { if (!this.fit(X, back ? ['painted_wooden_bench'] : ['Ottoman_01'], c, A, w, top, d, 1.5)) { s.soft(cloth, F(0, h - 0.06, 0), [w, 0.12, d], A, { r: 0.045 }); s.box(g, F(0, h - 0.14, 0), [w - 0.02, 0.05, d - 0.02], A); for (const x of [-1, 1]) for (const z of [-1, 1]) this.leg(X, F(x * (w / 2 - 0.06), 0, z * (d / 2 - 0.06)), h - 0.15, g); if (back) this.backPanel(X, back, h, cloth, g); } }
    else if (f.type === 'bed') this.bed(X, v, box, h, back, cloth, g, wood);
    else if (f.type === 'table') { yield* this.table(X, f, box, h, wood, g); }
    else if (f.type === 'piano') this.piano(X, v, h, back, wood, g);
    else if (f.type === 'garbage can') { if (!this.fit(X, st.bins || ['wine_barrel_01', 'brass_pot_01', 'planter_box_01'], c, A, w, h, d, 1.6)) { s.lathe('brass', [c[0], 0, c[1]], [[0.42, 0], [0.46, 0.05], [0.5, 0.5], [0.5, 0.93], [0.53, 0.95], [0.53, 1], [0.47, 1], [0.46, 0.9], [0.001, 0.88]].map(([a, b]) => [a, b * h]), { seg: 20, sx: w, sz: d, turn: 0 }); } }
    else { const list = st.cabinets || CABINETS, name = this.fit(X, list, c, A, w, tall, d, 1.6); if (!name) this.chest(X, v, h, wood, g); }
    if (h > 0.55 && h < 1.35 && ['dresser', 'table', 'other', 'garbage can', 'fridge'].includes(f.type) && f.type !== 'garbage can') this.dress(X, F, w, d, h, f.type === 'table');
  }
  leg({ s }, p, h, key) { s.lathe(key, p, [[0.012, 0], [0.022, 0.02], [0.014, 0.05], [0.02, 0.35], [0.03, 0.6], [0.018, 0.66], [0.032, 0.74], [0.03, 1], [0.001, 1]].map(([a, b]) => [a, b * h]), { seg: 10 }); }
  /** Something small on top: vases, clocks, candles, books. */
  dress(X, F, w, d, h, table) {
    const { st, r } = X, list = st.tops || TOPS, n = Math.min(table ? 1 : 3, Math.max(1, Math.floor(w / 0.55))); for (let i = 0; i < n; i++) { const name = list[Math.floor(r() * list.length)], m = this.lib.models.get(name); if (!m?.ready) continue; const k = Math.min(1, (d * 0.85) / m.size[2], (w / n * 0.8) / m.size[0]); if (k < 0.45) continue; const p = F(w * ((i + 0.5) / n - 0.5), h, 0); X.models.push({ name, at: p, scale: k, turn: Math.atan2(F(0, 0, 1)[0] - F(0, 0, 0)[0], F(0, 0, 1)[2] - F(0, 0, 0)[2]) + (r() - 0.5) * 0.4 }); }
  }
  upholstered(X, { A, w, d, f }, h, back) { // the seat sits a foot below the armrests that were measured
    const { s, st, r } = X, key = st.cloth || 'velvet_red', g = st.trim || 'gold', arms = h > 0.5, seat = arms ? Math.max(0.32, h - 0.3) : h, arm = arms ? Math.max(0.08, Math.min(0.18, w * 0.14)) : 0, inner = w - arm * 2, pad = Math.min(0.16, seat * 0.42), q = back && boundingBox(back.points), t = Math.min(d * 0.4, Math.max(0.12, q ? Math.min(q.length, q.depth) : 0.15)), top = back ? back.height : h;
    for (const x of [-1, 1]) for (const z of [-1, 1]) this.leg(X, f(x * (w / 2 - 0.05), 0, z * (d / 2 - 0.05)), 0.13, g); s.box(g, f(0, 0.16, 0), [w - 0.02, 0.05, d - 0.02], A); s.soft(key, f(0, (0.18 + seat - pad) / 2, 0), [w - arm, Math.max(0.05, seat - pad - 0.16), d - 0.03], A, { tint: 0.85, r: 0.02 }); s.soft(key, f(0, (0.18 + top) / 2, -d / 2 + t / 2), [w - 0.01, top - 0.18, t], A, { tint: 0.95 });
    if (top > seat + 0.25) { const c = f(0, top, -d / 2 + t / 2); s.box(g, c, [w, 0.035, t * 0.8], A); s.lathe(g, [c[0], top, c[2]], [[0.05, 0], [0.06, 0.03], [0.02, 0.05], [0.035, 0.08], [0.001, 0.11]], { seg: 10 }); }
    const n = Math.max(1, Math.round(inner / 0.62)), cw = inner / n; for (let i = 0; i < n; i++) { const x = -inner / 2 + cw * (i + 0.5); s.soft(key, f(x, seat - pad / 2, t / 2 - 0.005), [cw - 0.006, pad, d - t], A, { r: 0.05 }); if (top - seat > 0.2) { const H = top - seat - 0.06; s.soft(key, f(x, seat + H / 2, -d / 2 + t + 0.02), [cw - 0.03, H, 0.09], A, { r: 0.045, tint: 1.05 }); if (r() < 0.6) s.soft(st.pillow || 'jacquard', f(x + (r() - 0.5) * 0.1, seat + 0.17, -d / 2 + t + 0.13), [0.34, 0.32, 0.12], A + (r() - 0.5) * 0.3, { r: 0.055, scale: 1.5 }); } }
    if (arms) for (const e of [-1, 1]) { const x = e * (w / 2 - arm / 2); s.soft(key, f(x, (0.18 + h - 0.04) / 2, 0.01), [arm * 0.8, h - 0.24, d - 0.03], A, { tint: 0.92, r: 0.03 }); s.soft(key, f(x, h - 0.03, t * 0.3), [arm, 0.06, d - t], A, { r: 0.028 }); s.lathe(g, f(x, h - 0.1, d / 2 - 0.012), [[0.001, -0.05], [0.04, -0.04], [0.05, 0], [0.04, 0.04], [0.001, 0.05]], { seg: 10, sz: 0.5 }); s.box(g, f(x, (h - 0.12) / 2, d / 2 - 0.015), [0.04, h - 0.14, 0.03], A); }
  }
  backPanel({ s }, back, h, key, g) { const q = boundingBox(back.points); s.soft(key, [q.center[0], (h + back.height) / 2, q.center[1]], [q.length - 0.06, back.height - h - 0.04, Math.max(0.05, q.depth)], q.angle, { r: 0.04 }); s.box(g, [q.center[0], back.height, q.center[1]], [q.length, 0.04, Math.max(0.06, q.depth)], q.angle); }
  bed(X, v, box, h, back, cloth, g, wood) {
    const { s, st, r } = X, A = box.angle, L = box.length, D = box.depth, F = frameOf(box.center, A), k = back ? centroid(back.points) : null, ends = [-1, 1].map((e) => F(e * L / 2, 0, 0)).map((p) => (k ? dist([p[0], p[2]], k) : distToOutline([p[0], p[2]], X.C))), e = ends[0] < ends[1] ? -1 : 1, top = Math.max(back?.height || 0, h + 0.75), quilt = st.quilt || cloth;
    s.box(wood, F(0, (h - 0.16) / 2 + 0.03, 0), [L, h - 0.22, D], A, { step: 0.4 }); s.box(g, F(0, h - 0.2, 0), [L + 0.01, 0.025, D + 0.01], A); s.soft('silk_ivory', F(0, h - 0.09, 0), [L - 0.03, 0.18, D - 0.02], A, { r: 0.06 }); s.soft(quilt, F(-e * L * 0.13, h - 0.075, 0), [L * 0.73, 0.18, D + 0.02], A, { r: 0.07 }); s.soft('silk_ivory', F(e * L * 0.235, h + 0.005, 0), [L * 0.07, 0.05, D + 0.015], A, { r: 0.025 });
    const n = D > 1.15 ? 2 : 1; for (let i = 0; i < n; i++) { const z = (i - (n - 1) / 2) * D * 0.46; s.soft('silk_ivory', F(e * (L / 2 - 0.24), h + 0.06, z), [0.34, 0.14, Math.min(0.68, D / n * 0.8)], A, { r: 0.065 }); s.soft('jacquard', F(e * (L / 2 - 0.42), h + 0.1, z), [0.16, 0.28, Math.min(0.42, D / n * 0.55)], A + (r() - 0.5) * 0.2, { r: 0.07, scale: 1.5 }); }
    for (const z of [-1, 1]) { this.post(X, F(e * (L / 2 - 0.03), 0, z * (D / 2 - 0.03)), top + 0.12, wood, g); this.post(X, F(-e * (L / 2 - 0.03), 0, z * (D / 2 - 0.03)), h + 0.14, wood, g); }
    const q = F(e * (L / 2 - 0.03), (h + top) / 2 - 0.05, 0); s.box(wood, q, [0.05, top - h + 0.1, D - 0.08], A); const R = [-Math.sin(A), 0, Math.cos(A)], N = [-e * Math.cos(A), 0, -e * Math.sin(A)]; s.soft(cloth, [q[0] + N[0] * 0.03, q[1], q[2] + N[2] * 0.03], [0.05, top - h - 0.1, D - 0.24], A, { r: 0.024 }); s.frame(g, [q[0] + N[0] * 0.026, q[1], q[2] + N[2] * 0.026], R, [0, 1, 0], D - 0.14, top - h + 0.02, N, PROFILE.picture);
  }
  post({ s }, p, h, wood, g) { s.lathe(wood, p, [[0.03, 0], [0.034, 0.1], [0.022, 0.13], [0.03, 0.3], [0.024, h * 0.6], [0.034, h - 0.12], [0.026, h - 0.08]], { seg: 10 }); s.ball(g, [p[0], h - 0.03, p[2]], 0.045); }
  *table(X, f, box, h, wood, g) {
    const { s, st, room, r } = X, A = box.angle, L = box.length, D = box.depth, F = frameOf(box.center, A), chairs = tableChairs(this.house, f), top = st.tabletop || wood, dining = chairs.length || L > 1.5; const scans = h < 0.62 ? ['WoodenTable_01', 'gothic_coffee_table', 'side_table_01'] : ['dining_table', 'round_wooden_table_01', 'ClassicConsole_01', 'side_table_01'];
    if (!this.fit(X, scans, box.center, A, L, h, D, 1.38)) {
      s.box(top, F(0, h - 0.018, 0), [L, 0.036, D], A, { step: 0.3 }); s.box(g, F(0, h - 0.044, 0), [L - 0.02, 0.016, D - 0.02], A); s.box(wood, F(0, h - 0.095, 0), [L - 0.12, 0.09, D - 0.12], A); const n = L > 2.3 ? 3 : 2; for (let i = 0; i < n; i++) for (const z of [-1, 1]) this.leg(X, F((L / 2 - 0.09) * (i / (n - 1) * 2 - 1), 0, z * (D / 2 - 0.09)), h - 0.05, i % 2 && n > 2 ? wood : g); yield;
    }
    if (dining && D > 0.55) { s.sheet(st.runner || 'jacquard', F(-L / 2 + 0.1, h + 0.004, -0.17), [Math.cos(A) * (L - 0.2), 0, Math.sin(A) * (L - 0.2)], [-Math.sin(A) * 0.34, 0, Math.cos(A) * 0.34], [0, 1, 0], { scale: 1.4, step: 0.3 }); }
    for (const c of chairs) { const n = [-Math.sin(c.angle), Math.cos(c.angle)], deep = c.reach + CHAIR_OUT, m = [c.edge[0] + n[0] * (CHAIR_OUT - deep / 2), c.edge[1] + n[1] * (CHAIR_OUT - deep / 2)]; X.models.push({ name: 'dining_chair_02', box: [c.w, c.height, deep], at: [m[0], 0, m[1]], turn: -c.angle + Math.PI }); }
  }
  piano(X, { A, w, d, f }, h, back, wood, g) {
    const { s } = X, top = back ? back.height : h, q = back && boundingBox(back.points), bd = q ? Math.min(d * 0.7, Math.min(q.length, q.depth)) : d * 0.55, kh = back ? h : h * 0.62; s.box('marble_black', f(0, top / 2, -d / 2 + bd / 2), [w, top, bd], A, { step: 0.4 }); s.box('marble_black', f(0, kh - 0.07, bd / 2), [w, 0.14, d - bd], A); for (const x of [-1, 1]) this.leg(X, f(x * (w / 2 - 0.07), 0, d / 2 - 0.07), kh - 0.13, g);
    s.box('silk_ivory', f(0, kh + 0.006, d / 2 - 0.09), [w - 0.16, 0.014, 0.14], A); const n = Math.floor((w - 0.18) / 0.0235); for (let i = 0; i < n; i++) if ([1, 2, 4, 5, 6].includes(i % 7)) s.box('marble_black', f(-w / 2 + 0.09 + i * 0.0235, kh + 0.018, d / 2 - 0.115), [0.012, 0.014, 0.09], A, { step: 1 });
    const N = f(0, 0, 1).map((v, i) => v - f(0, 0, 0)[i]), R = [-Math.cos(A), 0, -Math.sin(A)]; s.frame(g, f(0, (kh + top) / 2 + 0.03, -d / 2 + bd + 0.002), R, [0, 1, 0], w - 0.16, Math.max(0.15, top - kh - 0.14), N, PROFILE.thin); s.box(g, f(0, top + 0.008, -d / 2 + bd / 2), [w + 0.02, 0.02, bd + 0.02], A);
  }
  chest(X, { A, w, d, f }, h, wood, g) {
    const { s } = X, rows = Math.max(1, Math.round(h / 0.32)), cols = Math.max(1, Math.round(w / 0.7)), N = f(0, 0, 1).map((v, i) => v - f(0, 0, 0)[i]), R = [-Math.cos(A), 0, -Math.sin(A)], y0 = 0.1, Hh = (h - y0 - 0.05) / rows, W = (w - 0.04) / cols; s.box(wood, f(0, (h - 0.03) / 2 + 0.03, 0), [w, h - 0.09, d], A, { step: 0.35 }); s.box('marble_green', f(0, h - 0.014, 0), [w + 0.02, 0.028, d + 0.02], A, { step: 0.4 }); s.box(g, f(0, 0.05, 0), [w + 0.01, 0.03, d + 0.01], A); s.box(g, f(0, h - 0.036, 0), [w + 0.01, 0.016, d + 0.01], A);
    for (let i = 0; i < rows; i++) for (let k = 0; k < cols; k++) { const c = f((k - (cols - 1) / 2) * W, y0 + Hh * (i + 0.5), d / 2 + 0.001); s.frame(g, c, R, [0, 1, 0], W - 0.05, Hh - 0.04, N, PROFILE.thin); s.ball(g, c.map((v, j) => v + N[j] * 0.02), 0.016); }
  }
  odd({ s, st }, body, back, soft) { // L-shaped and other odd outlines keep their exact shape
    const P = body.points, h = body.height, key = soft ? st.cloth || 'velvet_red' : st.wood || 'walnut', g = st.trim || 'gold', c = centroid(P); P.forEach((p, i) => { const q = P[(i + 1) % P.length], L = dist(p, q); if (L < 0.01) return; let n = [-(q[1] - p[1]) / L, (q[0] - p[0]) / L]; const m = lerp2(p, q, 0.5); if (pointInPoly(add(m, n, 0.01), P)) n = [-n[0], -n[1]]; s.wall(key, p, q, 0, h, n, { step: 0.25 }); s.wall(g, add(p, n, 0.004), add(q, n, 0.004), 0.05, 0.08, n); s.wall(g, add(p, n, 0.004), add(q, n, 0.004), h - 0.05, h - 0.03, n); }); const f = s.floor(key, P, h, true, { step: 0.25 }); for (let k = f.next(); !k.done; k = f.next()); if (back) { const q = boundingBox(back.points); s.soft(key, [q.center[0], back.height / 2, q.center[1]], [q.length, back.height, q.depth], q.angle, { r: 0.05 }); } void c;
  }

  /** Statues, plants and urns in corners where nobody walks. */
  props(X) {
    const { st, C, r, items } = X, list = st.corners; if (!list?.length) return; const n = C.length; let made = 0;
    for (let i = 0; i < n && made < (st.cornerCount ?? 3); i++) {
      const c = C[i], a = C[(i + n - 1) % n], b = C[(i + 1) % n], la = dist(a, c), lb = dist(b, c); if (la < 1 || lb < 1) continue; const u = [(a[0] - c[0]) / la + (b[0] - c[0]) / lb, (a[1] - c[1]) / la + (b[1] - c[1]) / lb], p = [c[0] + u[0] * 0.3, c[1] + u[1] * 0.3]; if (!pointInPoly(p, C) || items.some((f) => pointInPoly(p, f.points) || distToOutline(p, f.points) < 0.32) || X.walls.some((w) => w.openings.some((o) => dist(o.a, p) < 0.62 || dist(o.b, p) < 0.62)) || X.spots.some((k) => dist(k.p, p) < 0.55) || this.places.keys.some((k) => dist(k.p, p) < 0.3)) continue;
      const [name, high = 0, size = 1] = list[Math.floor(r() * list.length)], m = this.lib.models.get(name); if (!m?.ready) continue; const k = Math.min(size, 0.5 / Math.max(m.size[0], m.size[2]) * 1.15), turn = Math.atan2(u[0], u[1]); if (high) this.plinth(X, p, high, Math.atan2(u[1], u[0])); X.models.push({ name, at: [p[0], high, p[1]], scale: k, turn }); made++;
    }
  }
  plinth({ s, st, bake }, p, h, A) { const k = st.plinth || 'marble_white'; bake.block(p, A, 0.34, 0.34, 0, h); s.box(k, [p[0], 0.05, p[1]], [0.4, 0.1, 0.4], A); s.box(k, [p[0], h / 2, p[1]], [0.31, h - 0.1, 0.31], A, { step: 0.25 }); s.box(k, [p[0], h - 0.03, p[1]], [0.38, 0.06, 0.38], A); s.box(st.trim || 'gold', [p[0], 0.115, p[1]], [0.345, 0.025, 0.345], A); s.box(st.trim || 'gold', [p[0], h - 0.075, p[1]], [0.345, 0.025, 0.345], A); }

  /** One scanned model with the light of this room on it. Returns its meshes. */
  model(X, { name, at, turn = 0, scale = 1, box = null, hang = false, bright = 0, pitch = 0, roll = 0, tint = null }) {
    const m = this.lib.models.get(name); if (!m?.ready) return []; const k = box ? [box[0] / m.size[0], box[1] / m.size[1], box[2] / m.size[2]] : [scale, scale, scale], mid = [m.lo[0] + m.size[0] / 2, hang ? m.lo[1] + m.size[1] : m.lo[1], m.lo[2] + m.size[2] / 2], c = Math.cos(turn), q = Math.sin(turn), off = pitch || roll ? [0, 0, 0] : [(mid[0] * k[0]) * c + (mid[2] * k[2]) * q, mid[1] * k[1], -(mid[0] * k[0]) * q + (mid[2] * k[2]) * c], pos = at.map((v, i) => v - off[i]);
    const wx = m.size[0] * k[0] / 2, hy = m.size[1] * k[1], wz = m.size[2] * k[2] / 2, R = Math.abs(c) * wx + Math.abs(q) * wz, S = Math.abs(q) * wx + Math.abs(c) * wz, y0 = hang ? at[1] - hy : at[1], light = this.lattice(X.bake, [at[0] - R, y0, at[2] - S], [at[0] + R, y0 + hy, at[2] + S], bright), g = place(m, { at: pos, turn, scale: k, pitch, roll }, tint ? (...a) => { const l = light(...a); return [l[0] * tint[0], l[1] * tint[1], l[2] * tint[2]]; } : light); g.updateMatrix();
    return g.children.splice(0).map((o) => { o.applyMatrix4(g.matrix); o.userData.shared = true; o.name = name; o.parent = null; return o; });
  }
  /** Light around a thing: worked out at its corners in six directions and blended in between. */
  lattice(bake, lo, hi, bright = 0) {
    const D = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], ys = hi[1] - lo[1] > 0.7 ? 3 : 2, v = []; for (let y = 0; y < ys; y++) for (const z of [0, 1]) for (const x of [0, 1]) v.push(D.map((n) => { const c = bake.at(lo[0] + (hi[0] - lo[0]) * x + n[0] * 0.02, lo[1] + (hi[1] - lo[1]) * y / (ys - 1) + 0.02, lo[2] + (hi[2] - lo[2]) * z + n[2] * 0.02, ...n); return bright ? c.map((e, i) => e + [1, 0.8, 0.55][i] * bright * (n[1] > 0 ? 1.2 : 0.7)) : c; }));
    const s = [1 / (hi[0] - lo[0] || 1), (ys - 1) / (hi[1] - lo[1] || 1), 1 / (hi[2] - lo[2] || 1)], out = [0, 0, 0];
    return (x, y, z, nx, ny, nz) => { const a = Math.min(1, Math.max(0, (x - lo[0]) * s[0])), b = Math.min(ys - 1.0001, Math.max(0, (y - lo[1]) * s[1])), c = Math.min(1, Math.max(0, (z - lo[2]) * s[2])), k = Math.floor(b), t = b - k; out[0] = out[1] = out[2] = 0; const dirs = [nx > 0 ? 0 : 1, ny > 0 ? 2 : 3, nz > 0 ? 4 : 5], w = [nx * nx, ny * ny, nz * nz]; for (let i = 0; i < 8; i++) { const q = v[(k + (i >> 2)) * 4 + (i & 3)], f = (i & 1 ? a : 1 - a) * (i & 2 ? c : 1 - c) * (i & 4 ? t : 1 - t); if (f < 1e-4) continue; for (let d = 0; d < 3; d++) { const e = q[dirs[d]], g = f * w[d]; out[0] += e[0] * g; out[1] += e[1] * g; out[2] += e[2] * g; } } return [out[0], out[1], out[2]]; };
  }
}
const IDENTITY = new THREE.Matrix4();
const SEATS = { chair: ['ArmChair_01', 'chinese_armchair'], couch: ['Sofa_01', 'sofa_02', 'sofa_03'] }, CABINETS = ['GothicCabinet_01', 'GothicCommode_01', 'chinese_cabinet', 'chinese_commode', 'ClassicConsole_01', 'vintage_cabinet_01', 'treasure_chest', 'wooden_bookshelf_worn'], TOPS = ['brass_vase_01', 'brass_vase_02', 'mantel_clock_01', 'brass_candleholders', 'antique_ceramic_vase_01', 'ceramic_vase_03', 'book_encyclopedia_set_01', 'tea_set_01', 'marble_bust_01'];

/** What can hang on a bay of wall. under: tallest furniture allowed in front. */
export const DECOR = {
  window: { wide: 0.95, under: 1, outer: true, clear: true,
    light: (X, b, L) => { const w = Math.min(1.15, b.W - 0.3), t = X.st.daylight || [1.5, 1.8, 2.4]; L.push({ p: [b.c[0] + b.w.n[0] * 0.12, 1.75, b.c[1] + b.w.n[1] * 0.12], dir: [b.w.n[0], -0.1, b.w.n[1]], c: t.map((v) => v * w), size: 0.55 }); },
    build: (H, X, b) => {
      const { s, st } = X, { w, c } = b, R = wrapDir(w.n), N = [w.n[0], 0, w.n[1]], W = Math.min(1.15, b.W - 0.3), y0 = Math.max(0.42, b.top + 0.1), y1 = X.H - 0.5, m = (y0 + y1) / 2, h = y1 - y0, A = Math.atan2(R[2], R[0]), at = (x, y, o) => [c[0] + R[0] * x + N[0] * o, y, c[1] + R[2] * x + N[2] * o], key = st.windowKey || 'marble_white';
      s.sheet(`view:${st.view || 'day'}`, at(-W / 2, y0, 0.006), R.map((v) => v * W), [0, h, 0], N, { step: 9 }); for (let i = 1; i < 3; i++) s.box(key, at(W * (i / 3 - 0.5), m, 0.018), [0.022, h, 0.03], A, { step: 1 }); const n = Math.round(h / 0.46); for (let i = 1; i < n; i++) s.box(key, at(0, y0 + h * i / n, 0.016), [W, i === Math.round(n * 0.68) ? 0.05 : 0.02, 0.026], A, { step: 1 });
      s.frame(key, [c[0], m, c[1]], R, [0, 1, 0], W + 0.2, h + 0.2, N, PROFILE.door); s.box(key, at(0, y0 - 0.12, 0.05), [W + 0.26, 0.04, 0.12], A);
      if (st.curtains) { const u = [R[0], R[2]], k = 0.42; for (const e of [-1, 1]) { const p = at(e * (W / 2 + 0.14), 0, 0); s.cloth(st.curtains, [p[0], p[2]], [-u[0] * e, -u[1] * e], w.n, k, 0.04, y1 + 0.16, { gather: 0.55, tie: 0.38, off: 0.15, folds: 5, depth: 0.036, scale: 1 }); } const p = at(-W / 2 - 0.2, 0, 0); s.cloth(st.curtains, [p[0], p[2]], u, w.n, W + 0.4, y1 - 0.12, y1 + 0.2, { folds: 7, off: 0.19, depth: 0.03, sag: 0.05 }); s.box(st.trim || 'gold', at(0, y1 + 0.21, 0.12), [W + 0.5, 0.06, 0.24], A); }
    } },
  painting: { wide: 0.7, under: 1.25, light: (X, b, L) => { if (X.st.spots) spotlight(X, b, L); }, build: (H, X, b) => { const y0 = Math.max(1, b.top + 0.18), y1 = Math.min(X.H - 0.6, 2.75), R = wrapDir(b.w.n); H.painting(X, [b.c[0], (y0 + y1) / 2, b.c[1]], R, b.w.n, Math.min(b.W - 0.38, 1.3), y1 - y0 - 0.12); if (X.st.spots) lampBox(X, b); } },
  sconce: { wide: 0.45, under: 1.4, spot: false, light: (X, b, L) => { const p = add(b.c, b.w.n, 0.2); L.push({ p: [p[0], 2.02, p[1]], c: (X.st.warm || [1, 0.7, 0.42]).map((v) => v * (X.st.flame ?? 0.9)), size: 0.06 }); },
    build: (H, X, b) => { const { s, st } = X, { w, c } = b, at = (o, y, x = 0) => [c[0] + w.n[0] * o + w.u[0] * x, y, c[1] + w.n[1] * o + w.u[1] * x], g = st.trim || 'gold'; s.lathe(g, at(0.012, 1.78), [[0.001, -0.14], [0.03, -0.1], [0.05, 0], [0.035, 0.12], [0.001, 0.17]], { seg: 12 }); for (const e of [-1, 0, 1]) { let p = at(0.02, 1.76); for (let i = 1; i <= 5; i++) { const t = i / 5, q = at(0.02 + 0.15 * t * (e ? 0.8 : 1.1), 1.76 - 0.08 * Math.sin(t * 3.1) + 0.1 * t, e * 0.13 * t); s.tube(g, p, q, 0.008, 0.007, { seg: 6 }); p = q; } s.lathe(g, p, [[0.012, 0], [0.036, 0.012], [0.03, 0.018], [0.012, 0.022]], { seg: 10 }); s.lathe('wax', [p[0], p[1] + 0.02, p[2]], [[0.011, 0], [0.011, 0.1], [0.001, 0.104]], { seg: 8, tint: [1.6, 1.3, 0.9] }); (X.air.flames = X.air.flames || []).push([p[0], p[1] + 0.15, p[2]]); } } },
  mirror: { wide: 0.8, under: 1.2, build: (H, X, b) => { const y0 = Math.max(0.95, b.top + 0.12), y1 = X.H - 0.6, R = wrapDir(b.w.n), N = [b.w.n[0], 0, b.w.n[1]], W = Math.min(0.95, b.W - 0.35), c = [b.c[0], (y0 + y1) / 2, b.c[1]], h = y1 - y0; X.s.sheet('glass', [c[0] + N[0] * 0.012 - R[0] * W / 2, y0, c[2] + N[2] * 0.012 - R[2] * W / 2], R.map((v) => v * W), [0, h, 0], N, { step: 0.5 }); X.s.frame(X.st.trim || 'gold', c, R, [0, 1, 0], W + 0.12, h + 0.12, N, PROFILE.picture.map(([a, k]) => [a * 1.3, k])); } },
  drape: { wide: 0.7, under: 0.5, spot: true, build: (H, X, b) => { const { w, c, W } = b, k = X.st.banner || X.st.curtains || 'velvet_red', x = Math.min(0.75, W - 0.3), p = add(c, w.u, -x / 2), y1 = X.H - 0.6, y0 = b.spot ? 2.1 : 1.05; X.s.cloth(k, p, w.u, w.n, x, y0, y1, { folds: 2.4, depth: 0.018, off: 0.035 }); X.s.cloth(X.st.trim || 'gold', p, w.u, w.n, x, y0 - 0.05, y0, { folds: 2.4, depth: 0.018, off: 0.036, scale: 3 }); X.s.tube(X.st.trim || 'gold', [p[0] + w.n[0] * 0.05 - w.u[0] * 0.05, y1, p[1] + w.n[1] * 0.05 - w.u[1] * 0.05], [p[0] + w.n[0] * 0.05 + w.u[0] * (x + 0.05), y1, p[1] + w.n[1] * 0.05 + w.u[1] * (x + 0.05)], 0.018); H.lib.models.get('lion_head')?.ready && X.models.push({ name: 'lion_head', at: [c[0] + w.n[0] * 0.1, y1 - 0.62, c[1] + w.n[1] * 0.1], turn: Math.atan2(w.n[0], w.n[1]), scale: 0.62, tint: [1.5, 1.15, 0.55] }); } },
  arms: { wide: 0.8, under: 1.3, light: (X, b, L) => { if (X.st.spots) spotlight(X, b, L); }, build: (H, X, b) => { const n = b.w.n, y = Math.max(1.95, b.top + 0.7), turn = Math.atan2(n[0], n[1]), at = (o, k = 0) => [b.c[0] + n[0] * o, y + k, b.c[1] + n[1] * o], S = H.lib.models.get('kite_shield'); if (S?.ready) X.models.push({ name: 'kite_shield', at: [...at(0.1)].map((v, i) => (i === 1 ? v - 0.5 : v)), turn, scale: 0.72 }); const list = ['antique_estoc', 'ornate_war_hammer', 'ornate_medieval_mace', 'antique_estoc']; for (const e of [-1, 1]) { const name = list[Math.floor(X.r() * 2) + (e > 0 ? 2 : 0) - (e > 0 ? 0 : 0)], m = H.lib.models.get(name); if (!m?.ready) continue; const k = Math.min(1.1 / m.size[1], 1.5), mid = [m.lo[0] + m.size[0] / 2, m.lo[1] + m.size[1] / 2, m.lo[2] + m.size[2] / 2], v = new THREE.Vector3(...mid).multiplyScalar(k).applyEuler(new THREE.Euler(0, turn, e * 0.75, 'YXZ')), c = at(0.045); X.models.push({ name, raw: true, at: [c[0] - v.x, c[1] - v.y, c[2] - v.z], turn, roll: e * 0.75, scale: k }); } if (X.st.spots) lampBox(X, b); } },
  // A statue on its own plinth with a lamp above it
  statue: { wide: 0.8, under: 0.05, clear: true, light: (X, b, L) => spotlight(X, b, L, 0.32, 1.35), build: (H, X, b) => { const n = b.w.n, list = (X.st.statues || ['marble_bust_01']).filter((k) => H.lib.models.get(k)?.ready); if (!list.length) return; const name = list[(X.shown = (X.shown ?? Math.floor(X.r() * 9)) + 1) % list.length], m = H.lib.models.get(name), k = Math.min(0.56 / m.size[1], 0.5 / Math.max(m.size[0], m.size[2]) * 1.1), p = add(b.c, n, 0.26), h = 1; H.plinth(X, p, h, Math.atan2(n[1], n[0])); X.models.push({ name, at: [p[0], h, p[1]], scale: k, turn: Math.atan2(n[0], n[1]) + (X.r() - 0.5) * 0.7 }); X.s.sheet('brass', plate(b, 0.68, 0.432), [b.w.u[0] * 0.13, 0, b.w.u[1] * 0.13], [0, 0.05, 0], [n[0], 0, n[1]], { step: 9 }); lampBox(X, b); } },
  // The red alarm lamp under the ceiling. The game makes it turn.
  beacon: { wide: 0.45, under: 2, spot: true, build: (H, X, b) => { const n = b.w.n, y = Math.min(X.H - 0.45, 2.75), at = (o, k = 0) => [b.c[0] + n[0] * o, y + k, b.c[1] + n[1] * o]; X.s.box('steel', at(0.03), [0.16, 0.2, 0.06], Math.atan2(b.w.u[1], b.w.u[0])); X.s.lathe('steel', at(0.12, -0.08), [[0.001, 0], [0.062, 0.004], [0.066, 0.03], [0.05, 0.036]], { seg: 14 }); X.s.lathe('siren', at(0.12, -0.044), [[0.05, 0], [0.05, 0.05], [0.036, 0.085], [0.001, 0.098]], { seg: 14 }); (X.air.beacons = X.air.beacons || []).push(at(0.12)); } },
  // Safe-deposit boxes from the floor to the ceiling
  boxes: { wide: 0.6, under: 1.7, spot: false, build: (H, X, b) => { const { s, r } = X, { w, c } = b, W = Math.min(b.W - 0.06, 1.3), R = wrapDir(w.n), N = [w.n[0], 0, w.n[1]], y0 = Math.max(0.3, b.top + 0.08), y1 = X.H - 0.3, nx = Math.max(2, Math.round(W / 0.3)), ny = Math.max(1, Math.round((y1 - y0) / 0.21)), bw = W / nx, bh = (y1 - y0) / ny, at = (x, y, o) => [c[0] + R[0] * x + N[0] * o, y, c[1] + R[2] * x + N[2] * o]; s.box('steel', at(0, (y0 + y1) / 2, 0.012), [W + 0.05, y1 - y0 + 0.05, 0.024], Math.atan2(R[2], R[0]), { tint: 0.35, step: 0.6 }); for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const x = -W / 2 + bw * (i + 0.5), y = y0 + bh * (j + 0.5), open = r() < 0.03, t = 0.8 + r() * 0.35; s.box(open ? 'marble_black' : 'steel', at(x, y, 0.034), [bw - 0.012, bh - 0.012, 0.026], Math.atan2(R[2], R[0]), { tint: open ? 0.3 : t, step: 0.6, scale: 1.4 }); if (!open) { s.ball('brass', at(x + bw * 0.28, y, 0.052), 0.012, { seg: 6 }); s.sheet('brass', at(x - bw * 0.3, y - 0.012, 0.0485), R.map((v) => v * 0.07), [0, 0.026, 0], N, { step: 9 }); } } } },
  // A wall of pictures from the security cameras
  screens: { wide: 0.7, under: 1.2, light: (X, b, L) => L.push({ p: [b.c[0] + b.w.n[0] * 0.15, 1.65, b.c[1] + b.w.n[1] * 0.15], dir: [b.w.n[0], 0, b.w.n[1]], c: [0.35, 0.8, 1], size: 0.4 }), build: (H, X, b) => { const { s } = X, { w, c } = b, W = Math.min(b.W - 0.1, 1.5), R = wrapDir(w.n), N = [w.n[0], 0, w.n[1]], y0 = Math.max(1.05, b.top + 0.1), nx = Math.max(1, Math.round(W / 0.55)), bw = W / nx, bh = bw * 0.7, ny = Math.max(1, Math.floor((X.H - 0.35 - y0) / bh)), at = (x, y, o) => [c[0] + R[0] * x + N[0] * o, y, c[1] + R[2] * x + N[2] * o], A = Math.atan2(R[2], R[0]); for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const x = -W / 2 + bw * (i + 0.5), y = y0 + bh * (j + 0.5), k = Math.floor(X.r() * 4), q = Math.floor(X.r() * 4); s.box('leather', at(x, y, 0.045), [bw - 0.02, bh - 0.02, 0.09], A, { tint: 0.25 }); s.sheet('screen', at(x - bw / 2 + 0.03, y - bh / 2 + 0.03, 0.092), R.map((v) => v * (bw - 0.06)), [0, bh - 0.06, 0], N, { uv: [k / 4, q / 4, (k + 1) / 4, (q + 1) / 4], step: 9 }); } } },
  locker: { wide: 0.6, under: 0.05, clear: true, build: (H, X, b) => { const { s, r } = X, { w, c } = b, n = Math.max(1, Math.floor((b.W - 0.1) / 0.38)), W = n * 0.38, A = Math.atan2(w.u[1], w.u[0]), at = (x, y, o) => [c[0] + w.u[0] * x + w.n[0] * o, y, c[1] + w.u[1] * x + w.n[1] * o]; for (let i = 0; i < n; i++) { const x = -W / 2 + 0.38 * (i + 0.5); s.box('steel', at(x, 0.95, 0.15), [0.37, 1.9, 0.3], A, { tint: [0.35, 0.5, 0.62], step: 0.5 }); s.box('steel', at(x, 0.97, 0.305), [0.34, 1.78, 0.012], A, { tint: [0.42, 0.6, 0.74], step: 0.5 }); for (let k = 0; k < 5; k++) s.box('marble_black', at(x, 1.62 + k * 0.03, 0.3125), [0.18, 0.008, 0.004], A); s.box('brass', at(x + 0.13, 1.02, 0.32), [0.018, 0.09, 0.02], A); } } },
  shelf: { wide: 0.8, under: 0.3, spot: false, clear: true, build: (H, X, b) => bookwall(X, b) },
  clock: { wide: 0.75, under: 0.2, clear: true, build: (H, X, b) => { const n = b.w.n; X.models.push({ name: 'vintage_grandfather_clock_01', at: [b.c[0] + n[0] * 0.21, 0, b.c[1] + n[1] * 0.21], turn: Math.atan2(n[0], n[1]), scale: 0.98 }); } },
  ivy: { wide: 0.6, under: 1.6, spot: true, build: (H, X, b) => { const { s, r } = X, { w, W } = b, n = b.spot ? 26 : 60; for (let i = 0; i < n; i++) { const x = (r() - 0.5) * W, y = X.H - 0.3 - r() ** 1.6 * (X.H - (b.spot ? 2.1 : 1)), z = 0.03 + r() * 0.12, c = [b.c[0] + w.u[0] * x + w.n[0] * z, y, b.c[1] + w.u[1] * x + w.n[1] * z], a = 0.16 + r() * 0.2, t = (r() - 0.5) * 1.4, R = [w.u[0] * Math.cos(t), Math.sin(t), w.u[1] * Math.cos(t)], U = [-w.u[0] * Math.sin(t) + w.n[0] * 0.35, Math.cos(t), -w.u[1] * Math.sin(t) + w.n[1] * 0.35], N = [w.n[0], 0.35, w.n[1]].map((k) => k / 1.06), k = 0.7 + r() * 0.5; s.sheet('leaves', c.map((v, q) => v - R[q] * a / 2 - U[q] * a / 2), R.map((v) => v * a), U.map((v) => v * a), N, { uv: [0, 0, 1, 1], step: 9, quick: true, tint: [k * 0.9, k, k * 0.8] }); } } },
  arch: { wide: 0.9, under: 0.6, build: (H, X, b) => { const { s, st } = X, { w, c } = b, R = wrapDir(w.n), N = [w.n[0], 0, w.n[1]], W = Math.min(1, b.W - 0.25), y0 = 0.5, y1 = X.H - 0.9, k = st.dadoKey || 'marble_white', at = (x, y, o) => [c[0] + R[0] * x + N[0] * o, y, c[1] + R[2] * x + N[2] * o]; for (let i = 0; i < 10; i++) { const a0 = Math.PI * i / 10, a1 = Math.PI * (i + 1) / 10, p = (a, q) => at(Math.cos(a) * q, y1 + Math.sin(a) * q, 0.03); s.tube(k, p(a0, W / 2), p(a1, W / 2), 0.05, 0.05, { seg: 8, scale: 2 }); } for (const e of [-1, 1]) s.tube(k, at(e * W / 2, y0, 0.03), at(e * W / 2, y1, 0.03), 0.05, 0.05, { seg: 8, scale: 2 }); const bust = H.lib.models.get('marble_bust_01'); s.box(k, at(0, y0 + 0.45, 0.1), [0.34, 0.06, 0.22], Math.atan2(R[2], R[0])); if (bust?.ready && !b.spot) X.models.push({ name: 'marble_bust_01', at: at(0, y0 + 0.48, 0.13), turn: Math.atan2(N[0], N[2]), scale: 0.85 }); } },
};
const plate = (b, y, o) => [b.c[0] - b.w.u[0] * 0.065 + b.w.n[0] * o, y, b.c[1] - b.w.u[1] * 0.065 + b.w.n[1] * o];
function spotlight(X, b, L, out = 0, aim = 1.75) { const n = b.w.n, y = Math.min(X.H - 0.35, 3), p = [b.c[0] + n[0] * 0.75, y, b.c[1] + n[1] * 0.75], q = [b.c[0] + n[0] * out, aim, b.c[1] + n[1] * out], v = q.map((k, i) => k - p[i]), l = Math.hypot(...v); L.push({ p, dir: v.map((k) => k / l), cone: 0.72, c: (X.st.warm || [1, 0.8, 0.55]).map((k) => k * X.st.spots), size: 0.05 }); }
function lampBox(X, b) { const n = b.w.n, y = Math.min(X.H - 0.35, 3), p = [b.c[0] + n[0] * 0.75, y, b.c[1] + n[1] * 0.75]; X.s.tube('steel', p, [p[0] - n[0] * 0.1, y - 0.12, p[2] - n[1] * 0.1], 0.035, 0.045, { seg: 10, caps: true }); X.s.tube('steel', p, X.high.on ? [b.c[0], y + 0.12, b.c[1]] : [p[0], X.H, p[2]], 0.01); }

/** Shelves of books from lo to hi. */
export function bookwall(X, b, lo = 0.1, hi = X.H - 0.38) {
  const { s, st, r } = X, { w, c, W } = b, n = w.n, A = Math.atan2(w.u[1], w.u[0]), deep = 0.17, wood = 'walnut', y0 = lo, y1 = hi, rows = Math.round((y1 - y0) / 0.36), h = (y1 - y0) / rows, at = (x, y, o) => [c[0] + w.u[0] * x + n[0] * o, y, c[1] + w.u[1] * x + n[1] * o], colours = [[0.55, 0.16, 0.1], [0.18, 0.3, 0.2], [0.17, 0.2, 0.36], [0.5, 0.34, 0.16], [0.3, 0.14, 0.1], [0.62, 0.55, 0.42], [0.28, 0.12, 0.2]];
  s.sheet(wood, [...at(-W / 2, y0, 0.02)], [w.u[0] * W, 0, w.u[1] * W], [0, y1 - y0, 0], [n[0], 0, n[1]], { tint: 0.4, step: 0.5 }); for (const e of [-1, 1]) s.box(wood, at(e * (W / 2 - 0.02), (y0 + y1) / 2, deep / 2 + 0.01), [0.045, y1 - y0, deep + 0.02], A, { step: 0.5 }); for (let i = 0; i <= rows; i++) s.box(wood, at(0, y0 + h * i, deep / 2), [W, 0.03, deep], A, { step: 0.4, bottom: true }); s.box(st.trim || 'gold', at(0, y1 + 0.03, deep / 2 + 0.01), [W + 0.02, 0.03, deep + 0.04], A);
  for (let i = 0; i < rows; i++) for (let x = -W / 2 + 0.055; x < W / 2 - 0.08;) {
    if (r() < 0.06) { x += 0.05 + r() * 0.12; continue; } const t = 0.024 + r() * 0.034, H = (h - 0.05) * (0.62 + r() * 0.32), k = colours[Math.floor(r() * colours.length)], o = deep - 0.03 - r() * 0.03, y = y0 + h * i + 0.016, P = at(x, y, o), T = [w.u[0] * (t - 0.002), 0, w.u[1] * (t - 0.002)], N = [n[0], 0, n[1]], g = 0.75 + r() * 0.5, tint = k.map((v) => v * 1.9 * g);
    s.sheet('leather', P, T, [0, H, 0], N, { step: 9, scale: 3, tint, quick: true, u0: r() * 5 }); s.sheet('leather', at(x, y + H, 0.03), T, [n[0] * (o - 0.03), 0, n[1] * (o - 0.03)], [0, 1, 0], { step: 9, tint: [1.1, 1, 0.8], quick: true }); if (r() < 0.75) for (const q of [0.16, 0.8]) s.sheet('gold', at(x, y + H * q, o + 0.0015), T, [0, 0.008, 0], N, { step: 9, quick: true }); x += t;
  }
}
Object.assign(Halls.prototype, Heights);
