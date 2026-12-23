// What watches the museum: guards with a cone of sight, cameras, spotlights and lasers. Pure maths, so it can be tested.
// Everything is in the house frame. Nothing here ever moves faster than a slow walk, and nobody comes closer than arm's length.
import { closestOnSegment, dist, distToOutline, lerp2, pointInPoly } from './geom.js';
import { furnitureParts, roomById, tableChairs } from './house.js';
import { doorOnRoom } from './house.js';
import { field, nearest } from './paths.js';

export const CATCH = 0.75, WALK = 0.5, CHASE = 0.85; // metres, metres a second
/** How hard it is. fill: how fast you are noticed. off: how long lasers rest. */
export const LEVELS = [
  { id: 'rookie', name: 'Rookie', line: 'Slow guards, long gaps in the lasers, 5 chances.', chances: 5, fov: 0.5, range: 2.6, walk: 0.42, chase: 0.66, fill: 0.75, off: 4.6, on: 2.4, guards: 0, spot: 0.32, search: 5, pay: 1 },
  { id: 'pro', name: 'Pro', line: 'Guards see further. 3 chances.', chances: 3, fov: 0.55, range: 3.2, walk: 0.5, chase: 0.75, fill: 1.1, off: 3.8, on: 3, guards: 0, spot: 0.42, search: 7, pay: 1.5 },
  { id: 'master', name: 'Master', line: 'More guards, quick eyes, 2 chances.', chances: 2, fov: 0.6, range: 3.8, walk: 0.56, chase: 0.82, fill: 1.6, off: 3.2, on: 3.4, guards: 1, spot: 0.5, search: 9, pay: 2.2 },
  { id: 'ghost', name: 'Ghost', line: 'One chance. They hardly blink.', chances: 1, fov: 0.66, range: 4.4, walk: 0.62, chase: 0.88, fill: 2.3, off: 2.8, on: 3.8, guards: 1, spot: 0.56, search: 11, pay: 3.5 },
];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const facing = (from, to) => Math.atan2(to[0] - from[0], to[1] - from[1]);

/** Everything that blocks a look: walls always, furniture when it is taller than the eyes that try to hide behind it. */
export function blockers(house, walls) {
  const solids = house.furniture.flatMap((f) => [...furnitureParts(f), ...tableChairs(house, f)].map((k) => ({ points: k.points, height: k.height ?? 0.9 })));
  return { walls, solids, above(eye) { const out = [...walls]; for (const s of solids) if (s.height > eye - 0.12) s.points.forEach((p, i) => out.push([p, s.points[(i + 1) % s.points.length]])); return out; } };
}
/** Distance along a ray to the first segment, or `far`. */
export function reach(segs, p, d, far) {
  let best = far; for (const [a, b] of segs) { const ex = b[0] - a[0], ez = b[1] - a[1], k = d[0] * ez - d[1] * ex; if (Math.abs(k) < 1e-9) continue; const ox = a[0] - p[0], oz = a[1] - p[1], t = (ox * ez - oz * ex) / k, u = (ox * d[1] - oz * d[0]) / k; if (t > 0.001 && t < best && u >= 0 && u <= 1) best = t; } return best;
}
/** The outline of what someone at p can see: the red shape on the floor. Returns the fan of points, without p itself. */
export function cone(segs, p, yaw, half, range, n = 22) { const out = []; for (let i = 0; i <= n; i++) { const a = yaw - half + 2 * half * i / n, d = [Math.sin(a), Math.cos(a)], r = reach(segs, p, d, range); out.push([p[0] + d[0] * r, p[1] + d[1] * r]); } return out; }
/** 0 when out of sight, up to 1 right in front. */
export function sees(segs, p, yaw, half, range, q) { const d = dist(p, q); if (d > range) return 0; const off = Math.abs(wrap(facing(p, q) - yaw)); if (off > half && d > 0.45) return 0; if (reach(segs, p, [(q[0] - p[0]) / (d || 1), (q[1] - p[1]) / (d || 1)], d) < d - 0.02) return 0; return clamp(1.15 - d / range * 0.8, 0.25, 1); }

/** Walking between any two floor points, through doorways only. */
export class Paths {
  constructor(nav) { this.nav = nav; this.fields = new Map(); }
  to(node) { if (!this.fields.has(node)) { if (this.fields.size > 40) this.fields.clear(); this.fields.set(node, field(this.nav, node)); } return this.fields.get(node); }
  near(p, room = null) { if (room) return nearest(this.nav, p, room); let best = -1, d = Infinity; this.nav.nodes.forEach((n, k) => { const e = dist(n.p, p); if (e < d) { d = e; best = k; } }); return best; }
  far(a, b) { return this.to(b).d[a]; }
  /** The next points from node a to node b. */
  route(a, b) { const f = this.to(b), out = []; if (!Number.isFinite(f.d[a])) return out; for (let k = a, i = 0; k >= 0 && i < 400; k = f.next[k], i++) out.push(k); return out; }
}

/** A guard. Walks a round, looks about, gets curious, chases at walking pace, gives up, goes back. */
export class Guard {
  constructor(paths, stops, level, random = Math.random, { chief = false } = {}) { Object.assign(this, { paths, stops, level, random, chief }); this.i = 0; this.node = stops[0]; this.p = [...paths.nav.nodes[stops[0]].p]; this.yaw = random() * 6.28; this.head = 0; this.pitch = 0; this.mode = 'patrol'; this.route = []; this.wait = 1 + random() * 2; this.meter = 0; this.sleep = 0; this.moved = 0; this.goal = null; this.t = 0; this.lost = 0; this.calm = 0; }
  get eyeYaw() { return this.yaw + this.head; }
  get range() { return this.level.range * (this.mode === 'chase' ? 1.35 : 1); }
  get awake() { return this.sleep <= 0; }
  send(p, room = null) { const from = this.paths.near(this.p), to = this.paths.near(p, room); this.route = this.paths.route(from, to); this.goal = to; if (this.route.length > 1) { const a = this.paths.nav.nodes[this.route[0]].p, b = this.paths.nav.nodes[this.route[1]].p; if (dist(this.p, b) < dist(a, b) + 0.05) this.route.shift(); } return this.route.length > 0; }
  /** Something was heard or seen over there: go and look. */
  curious(p, seconds = 4, room = null) { if (!this.awake || this.mode === 'chase') return false; this.mode = 'look'; this.lookFor = seconds; this.at = [...p]; return this.send(p, room); }
  alert(p, room = null) { if (!this.awake) return; this.mode = 'search'; this.lookFor = this.level.search; this.at = [...p]; this.send(p, room); }
  dart(seconds) { this.sleep = seconds; this.mode = 'sleep'; this.meter = 0; this.route = []; }
  back() { this.mode = 'patrol'; this.route = []; this.wait = 0.4; }
  /** Pulls itself out of the way after a catch. */
  reset(from, others = []) { let best = this.stops[0], d = -9; for (const s of this.stops) { const q = this.paths.nav.nodes[s].p, k = dist(q, from) - (others.some((o) => dist(o, q) < 1.2) ? 4 : 0); if (k > d) { d = k; best = s; } } this.p = [...this.paths.nav.nodes[best].p]; this.meter = 0; this.back(); this.i = Math.max(0, this.stops.indexOf(best)); this.calm = 7; }

  /** who: { p, eye, loud, hidden }. Returns what just happened: 'huh', 'hey', 'caught', 'lost' or null. */
  update(dt, who, segs) {
    this.t += dt; this.moved = 0; this.calm = Math.max(0, this.calm - dt); let news = null; const L = this.level;
    if (this.sleep > 0) { this.sleep -= dt; if (this.sleep <= 0) { this.back(); news = 'woke'; } return news; }
    const seen = this.calm > 0 || who.hidden ? 0 : sees(segs, this.p, this.eyeYaw, L.fov, this.range, who.p), d = dist(this.p, who.p); this.seen = seen;
    if (seen) this.meter = Math.min(1, this.meter + dt * L.fill * seen * (d < 1.2 ? 2 : 1) * (this.mode === 'search' ? 1.4 : 1)); else this.meter = Math.max(0, this.meter - dt * (this.mode === 'chase' ? 0 : 0.28));
    if (who.loud && this.mode === 'patrol' && d < 3.2 && !this.calm) { this.curious(who.p, 3); news = 'huh'; }
    if (seen && this.meter > 0.4 && this.mode === 'patrol') { this.curious(who.p, 2.5); news = 'huh'; }
    if (seen && this.meter >= 1 && this.mode !== 'chase') { this.mode = 'chase'; this.lost = 0; news = 'hey'; }
    if (this.mode === 'chase') {
      if (seen) { this.lost = 0; this.at = [...who.p]; if (this.t > (this.again || 0)) { this.again = this.t + 0.35; this.send(who.p); } } else { this.lost += dt; if (this.lost > 0.6 && this.lost < 0.9) this.send(this.at); }
      if (seen && d < CATCH) return 'caught'; if (this.lost > 3.2) { this.mode = 'search'; this.lookFor = L.search; this.meter = 0.5; news = 'lost'; }
    }
    const speed = this.mode === 'chase' ? L.chase : this.mode === 'search' ? (L.walk + L.chase) / 2 : L.walk; let want = null;
    if (this.mode === 'chase' && d < CATCH - 0.03 && seen) this.route = [];
    if (this.route.length) want = this.step(dt, speed);
    else if (this.mode === 'patrol') { this.wait -= dt; if (this.wait <= 0) { this.i = (this.i + 1) % this.stops.length; this.wait = 1.4 + this.random() * 2.4; this.send(this.paths.nav.nodes[this.stops[this.i]].p); } }
    else if (this.mode === 'look' || this.mode === 'search') { this.lookFor -= dt; if (this.lookFor <= 0) { this.meter = Math.min(this.meter, 0.3); this.back(); news = news || 'gone'; } }
    // Heads turn: slowly from side to side, or straight at whatever caught their eye
    let turn = Math.sin(this.t * 0.62 + this.stops[0]) * 0.75 * (want ? 0.55 : 1); if ((this.mode === 'chase' || this.mode === 'look') && this.at) { const f = wrap(facing(this.p, this.at) - this.yaw); turn = clamp(f, -1.1, 1.1); if (!want && Math.abs(f) > 0.5) this.yaw += clamp(f, -1, 1) * dt * 1.6; } else if (this.mode === 'search' && !want) { this.yaw += Math.sin(this.t * 0.9) * dt * 1.1; turn = Math.sin(this.t * 1.7) * 0.9; }
    this.head += (turn - this.head) * Math.min(1, dt * 3); return news;
  }
  step(dt, speed) {
    let left = speed * dt; while (left > 0 && this.route.length) { const q = this.paths.nav.nodes[this.route[0]].p, d = dist(this.p, q); if (d < 0.03) { this.route.shift(); continue; } const f = facing(this.p, q), off = wrap(f - this.yaw); this.yaw += clamp(off, -dt * 3.2, dt * 3.2); if (Math.abs(off) > 1.1) break; const go = Math.min(left, d); this.p = [this.p[0] + (q[0] - this.p[0]) / d * go, this.p[1] + (q[1] - this.p[1]) / d * go]; this.moved += go; left -= go; if (go < d) break; } return this.route.length ? true : null;
  }
}

/** Places for guards to visit: spread out over the whole home, wherever there is room to walk. */
export function rounds(nav, house, count, random = Math.random) {
  const open = nav.nodes.map((n, k) => ({ n, k })).filter(({ n }) => n.room && n.cost === 1), rooms = [...new Set(open.map((o) => o.n.room))], lists = Array.from({ length: count }, () => []); if (open.length < 6) return [];
  const pickFar = (list, from) => list.map((o) => [Math.min(9, ...from.map((k) => dist(nav.nodes[k].p, o.n.p))) + random() * 0.8, o.k]).sort((a, b) => b[0] - a[0])[0]?.[1]; lists.forEach((l, i) => { const mine = count > 1 && rooms.length > count ? rooms.filter((_, j) => j % count === i || random() < 0.35) : rooms; for (const r of mine) { const here = open.filter((o) => o.n.room === r), n = here.length > 60 ? 3 : here.length > 14 ? 2 : 1; for (let j = 0; j < n; j++) { const k = pickFar(here, l); if (k !== undefined) l.push(k); } } if (l.length < 2) { const k = pickFar(open, l); if (k !== undefined) l.push(k); } });
  return lists.filter((l) => l.length > 1).map((l) => { const out = [l.shift()]; while (l.length) { let b = 0; l.forEach((k, i) => { if (dist(nav.nodes[k].p, nav.nodes[out.at(-1)].p) < dist(nav.nodes[l[b]].p, nav.nodes[out.at(-1)].p)) b = i; }); out.push(l.splice(b, 1)[0]); } return out; });
}
/** How many guards a home has room for: nobody is ever boxed in. */
export function crowd(nav, house) { const floor = nav.nodes.filter((n) => n.room && n.cost === 1).length * 0.0625, rooms = new Set(nav.nodes.filter((n) => n.room && n.cost === 1).map((n) => n.room)).size; if (floor < 5 || (rooms < 2 && floor < 11)) return 0; return clamp(Math.floor(rooms > 1 ? floor / 11 + 1 : floor / 15), 1, 3); }

/** A spotlight that glides over the floor between open places. */
export class Spot {
  constructor(paths, room, level, random = Math.random) { this.paths = paths; this.room = room; this.level = level; this.random = random; this.nodes = (paths.nav.byRoom.get(room) || []); this.p = [...paths.nav.nodes[this.pick()].p]; this.to = [...this.p]; this.r = 0.46; this.meter = 0; this.off = 0; this.hold = 1; this.v = [0, 0]; }
  pick() { return this.nodes[Math.floor(this.random() * this.nodes.length)]; }
  update(dt, who) { this.off = Math.max(0, this.off - dt); if (this.off > 0) { this.meter = 0; return null; } const d = dist(this.p, this.to); if (d < 0.05) { this.hold -= dt; if (this.hold < 0) { this.hold = 0.5 + this.random() * 1.2; let best = this.to, s = -1; for (let i = 0; i < 4; i++) { const q = this.paths.nav.nodes[this.pick()].p, k = Math.min(2.6, dist(q, this.p)) + this.random() * 0.5; if (k > s) { s = k; best = q; } } this.to = [...best]; } } else { const v = Math.min(d, this.level.spot * dt * Math.min(1, 0.35 + d * 1.5)); this.p = [this.p[0] + (this.to[0] - this.p[0]) / d * v, this.p[1] + (this.to[1] - this.p[1]) / d * v]; }
    const on = !who.hidden && dist(this.p, who.p) < this.r; this.meter = clamp(this.meter + dt * (on ? 1.5 * this.level.fill ** 0.5 : -0.8), 0, 1); if (this.meter >= 1) { this.meter = 0; return 'alarm'; } return null; }
}

/** A camera on the wall, turning from side to side. */
export class Camera {
  constructor(at, level, random = Math.random) { Object.assign(this, at); this.level = level; this.phase = random() * 6; this.mid = Math.atan2(at.n[0], at.n[1]); this.yaw = this.mid; this.meter = 0; this.off = 0; this.half = 0.34; this.range = 2.5 + level.range * 0.25; this.swing = 0.85; }
  update(dt, t, who, segs) { this.off = Math.max(0, this.off - dt); if (this.off > 0) { this.meter = 0; this.seen = 0; return null; } const k = Math.sin(t * 0.42 + this.phase), rest = clamp(k * 1.35, -1, 1); if (!this.seen) this.yaw = this.mid + rest * this.swing; const eye = [this.p[0] + this.n[0] * 0.2, this.p[1] + this.n[1] * 0.2]; this.eye = eye; this.seen = who.hidden ? 0 : sees(segs, eye, this.yaw, this.half, this.range, who.p); this.meter = clamp(this.meter + dt * (this.seen ? this.level.fill * 0.95 * this.seen : -0.45), 0, 1); if (this.meter >= 1) { this.meter = 0; return 'alarm'; } return null; }
}

/**
 * Lasers. kind: 'gate' blinks in a doorway, 'fence' blinks across a room, 'rise' is one beam that goes up and down, 'web' stays on round something.
 * a, b: the ends on the floor plan. The player counts as an upright post from the floor to just above the eyes.
 */
export class Laser {
  constructor(kind, a, b, level, { phase = 0, heights = [0.45, 0.9, 1.35, 1.75], id = '' } = {}) { Object.assign(this, { kind, a, b, level, phase, heights, id }); this.off = 0; this.cut = false; this.on = 1; this.y = heights; this.soon = 0; }
  get live() { return !this.cut && this.off <= 0; }
  update(dt, t) {
    this.off = Math.max(0, this.off - dt); const L = this.level; if (!this.live) { this.on = Math.max(0, this.on - dt * 5); this.soon = 0; return; }
    if (this.kind === 'gate' || this.kind === 'fence') { const T = L.on + L.off, k = (t + this.phase * T) % T; this.on = k < L.on ? 1 : 0; this.soon = k > T - 0.9 ? (k - T + 0.9) / 0.9 : 0; this.left = k < L.on ? L.on - k : T - k; }
    else if (this.kind === 'rise') { const T = 9, k = ((t / T + this.phase) % 1) * 2 * Math.PI, y = 1.6 - Math.cos(k) * 1.15; this.y = [clamp(y, 0.75, 2.45), clamp(y, 0.75, 2.45) - 0.22]; this.on = 1; }
    else this.on = 1;
  }
  /** Is somebody standing in the light? */
  touches(p, eye) { if (!this.live || this.on < 0.5) return false; const c = closestOnSegment(p, this.a, this.b); return c.d < 0.15 && this.y.some((y) => y < eye + 0.09); }
}

/** Doorways that can hold a gate: only between two mapped rooms. Lines run through the middle of the wall. */
export function gates(house) { const out = []; for (const d of house.doorways) { const [ra, rb] = d.rooms.map((id) => id && roomById(house, id)); if (!ra || !rb) continue; const p = doorOnRoom(d, ra), q = doorOnRoom(d, rb); if (!p || !q) continue; const swap = dist(p.a, q.a) > dist(p.a, q.b); out.push({ id: d.id, rooms: d.rooms, a: lerp2(p.a, swap ? q.b : q.a, 0.5), b: lerp2(p.b, swap ? q.a : q.b, 0.5), height: d.height }); } return out; }
/** Lines straight across a room, from wall to wall, that nothing solid stands in. Longest rooms first. */
export function fences(house, segs) {
  const out = []; for (const r of house.rooms) { const C = r.corners, list = []; for (let i = 0; i < C.length; i++) { const a = C[i], b = C[(i + 1) % C.length], L = dist(a, b); if (L < 1.7) continue; const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; let n = [-u[1], u[0]]; if (!pointInPoly([a[0] + u[0] * L / 2 + n[0] * 0.05, a[1] + u[1] * L / 2 + n[1] * 0.05], C)) n = [-n[0], -n[1]];
    for (const t of [0.5, 0.36, 0.64]) { const p = [a[0] + u[0] * L * t + n[0] * 0.02, a[1] + u[1] * L * t + n[1] * 0.02], k = reach(segs, p, n, 12); if (k > 11 || k < 1 || k > 4.6) continue; const q = [p[0] + n[0] * k, p[1] + n[1] * k]; if (house.hazards.some((h) => pointInPoly(lerp2(p, q, 0.5), h.points)) || house.doorways.some((d) => [d.a, d.b].some((e) => closestOnSegment(e, p, q).d < 0.4))) continue; if (Math.min(distToOutline(q, C)) > 0.08) continue; list.push({ room: r.id, a: p, b: q, long: k, wide: L }); } }
    list.sort((x, y) => x.long - x.wide - (y.long - y.wide)); if (list.length) out.push(list[0]); } return out;
}
/** Good places for cameras: high up, near a corner, looking into the room. */
export function mounts(house, spots) { const out = []; for (const r of house.rooms) { const C = r.corners; let best = null; for (let i = 0; i < C.length; i++) { const a = C[(i + C.length - 1) % C.length], c = C[i], b = C[(i + 1) % C.length], la = dist(a, c), lb = dist(b, c); if (la < 1.2 || lb < 1.2) continue; const n = [(a[0] - c[0]) / la + (b[0] - c[0]) / lb, (a[1] - c[1]) / la + (b[1] - c[1]) / lb], l = Math.hypot(...n); if (l < 0.6 || l > 1.85) continue; const m = [n[0] / l, n[1] / l], p = [c[0] + m[0] * 0.14, c[1] + m[1] * 0.14]; if (!pointInPoly([c[0] + m[0] * 0.4, c[1] + m[1] * 0.4], C)) continue; const score = reach(C.map((k, j) => [k, C[(j + 1) % C.length]]), [c[0] + m[0] * 0.2, c[1] + m[1] * 0.2], m, 9); if (!best || score > best.score) best = { room: r.id, p, n: m, y: Math.min(2.55, r.height + 0.1), score }; } if (best) out.push(best); } return out; }
