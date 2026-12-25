// The headset's own room scan (Space Setup) -> the same house map that touching corners makes, so every world can use it.
// Quest 3 and 3S scan a room by looking around; Quest 2 has a drawn version. Everything stays on the headset, like the rest of the map.
// The maths has no WebXR and no Three.js in it, so it is tested in Node. Heights are above that room's own floor.
import { applyRigid, area, boundingBox, centroid, closestOnSegment, dist, distToOutline, fitRigid, invert, pointInPoly, selfIntersects, signedArea, wrapAngle } from './geom.js';
import { addDoorway, checkCorners, deleteItem, DEFAULT_CEILING, DEFAULT_DOOR, emptyHouse, freeName, linkDoorways, newId, setRoom } from './house.js';

// The words a headset uses for things, and what the map calls them. A word nobody has heard of becomes "other": still solid.
const KIND = { table: 'table', desk: 'table', couch: 'couch', sofa: 'couch', bed: 'bed', chair: 'chair', shelf: 'dresser', storage: 'dresser', cabinet: 'dresser', refrigerator: 'fridge', bench: 'bench' };
const FLAT = /wall art|window|door|opening|wall|ceiling|floor|global mesh|lamp hanging/;
const SAME = 0.5; // two outlines that share half of the smaller one are the same room

const mean = (l) => l.reduce((s, v) => s + v, 0) / l.length;
const middle = (pts) => { const n = pts.length; return [mean(pts.map((p) => p[0])), mean(pts.map((p) => p[1])), n]; };

/** Drops doubled points and points in the middle of a straight wall, and puts the corners in the order the map uses. */
export function tidy(poly) {
  let p = poly.filter((q, i) => dist(q, poly[(i + 1) % poly.length]) > 0.03), again = true;
  while (again && p.length > 3) {
    again = false;
    for (let i = 0; i < p.length; i++) {
      const a = p[(i + p.length - 1) % p.length], b = p[(i + 1) % p.length];
      if (closestOnSegment(p[i], a, b).d < 0.02) { p = p.filter((_, k) => k !== i); again = true; break; }
    }
  }
  return signedArea(p) < 0 ? p.reverse() : p;
}

/** How much of the smaller shape lies inside the other one, 0 to 1. */
export function overlap(a, b) {
  const [s, l] = area(a) < area(b) ? [a, b] : [b, a], x = s.map((p) => p[0]), z = s.map((p) => p[1]), x0 = Math.min(...x), z0 = Math.min(...z), w = Math.max(...x) - x0, d = Math.max(...z) - z0, N = 14;
  let all = 0, both = 0;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const p = [x0 + w * (i + 0.5) / N, z0 + d * (j + 0.5) / N]; if (pointInPoly(p, s)) { all++; if (pointInPoly(p, l)) both++; } }
  return all ? both / all : 0;
}

/** Smallest shape around loose points. */
function hull(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), half = (l) => { const o = []; for (const q of l) { while (o.length > 1 && turn(o.at(-2), o.at(-1), q) <= 1e-9) o.pop(); o.push(q); } o.pop(); return o; };
  return [...half(p), ...half([...p].reverse())];
}
function boxOf(points) {
  const h = hull(points); if (h.length < 3) return null;
  const b = boundingBox(h), c = Math.cos(b.angle), s = Math.sin(b.angle), at = (u, v) => [b.center[0] + u * c - v * s, b.center[1] + u * s + v * c], L = b.length / 2, D = b.depth / 2;
  return [at(-L, -D), at(L, -D), at(L, D), at(-L, D)];
}

/** An upright surface seen from above: its two ends, and how low and high it goes. */
function line(pts) {
  let a = pts[0], b = pts[0], d = -1;
  for (const p of pts) for (const q of pts) { const k = Math.hypot(p[0] - q[0], p[2] - q[2]); if (k > d) { d = k; a = p; b = q; } }
  return { a: [a[0], a[2]], b: [b[0], b[2]], len: d, low: Math.min(...pts.map((p) => p[1])), high: Math.max(...pts.map((p) => p[1])) };
}

/** Joins walls end to end into one loop. Null if they do not close. */
export function loopOf(walls) {
  if (walls.length < 3) return null;
  const left = walls.map((w) => [w.a, w.b]), first = left.shift(), out = [first[0]]; let end = first[1];
  while (left.length) {
    let k = -1, flip = false, d = 0.35;
    left.forEach((w, i) => { for (const f of [0, 1]) { const e = dist(end, w[f]); if (e < d) { d = e; k = i; flip = f === 1; } } });
    if (k < 0) break;
    const w = left.splice(k, 1)[0], [p, q] = flip ? [w[1], w[0]] : w;
    out.push([(end[0] + p[0]) / 2, (end[1] + p[1]) / 2]); end = q;
    if (dist(end, out[0]) < 0.35 && out.length > 2) { out[0] = [(end[0] + out[0][0]) / 2, (end[1] + out[0][1]) / 2]; const t = tidy(out); return checkCorners(t) ? null : t; }
  }
  return null;
}

/**
 * Surfaces and solids -> rooms. A surface is {label, flat, pts: [[x, y, z]...]}, a solid is {label, pts}, all in one frame.
 * Gives [{corners, floor, height, doors: [{a, b, height}], things: [{type, points, height, back?}]}]
 */
export function roomsFrom(surfaces, solids = []) {
  const say = (s) => (s.label || '').toLowerCase(), ground = surfaces.filter((s) => s.flat && s.pts.length > 2), up = surfaces.filter((s) => !s.flat && s.pts.length > 2).map((s) => ({ ...line(s.pts), label: say(s) }));
  let floors = ground.filter((s) => say(s) === 'floor');
  if (!floors.length && ground.length && ground.every((s) => !say(s))) { // a headset that finds surfaces but cannot name them: the lowest big one is the floor
    const low = Math.min(...ground.map((s) => mean(s.pts.map((p) => p[1])))); floors = ground.filter((s) => mean(s.pts.map((p) => p[1])) < low + 0.1 && area(s.pts.map((p) => [p[0], p[2]])) > 1.5);
  }
  const rooms = [];
  for (const f of floors) {
    const y = mean(f.pts.map((p) => p[1])); let corners = tidy(f.pts.map((p) => [p[0], p[2]]));
    if (corners.length < 3 || selfIntersects(corners) || area(corners) < 1) continue;
    const near = up.filter((w) => (w.label === 'wall' || !w.label) && w.len > 0.05 && Math.abs(w.low - y) < 0.5 && [0.1, 0.5, 0.9].every((t) => { const p = [w.a[0] + (w.b[0] - w.a[0]) * t, w.a[1] + (w.b[1] - w.a[1]) * t]; return pointInPoly(p, corners) || distToOutline(p, corners) < 0.2; }));
    // Some headsets give the floor of an L-shaped room as a plain rectangle, but its walls are right.
    const ring = corners.length === 4 && near.length > 4 ? loopOf(near) : null;
    if (ring && ring.length > 4 && area(ring) > 0.35 * area(corners) && area(ring) < 1.05 * area(corners)) corners = ring;
    if (rooms.some((r) => overlap(r.corners, corners) > SAME && Math.abs(r.floor - y) < 1)) continue; // the same floor twice
    const roof = ground.filter((s) => say(s) === 'ceiling' && overlap(s.pts.map((p) => [p[0], p[2]]), corners) > SAME).map((s) => mean(s.pts.map((p) => p[1])) - y).filter((h) => h > 1.8);
    const tall = near.map((w) => w.high - y).filter((h) => h > 1.8), height = Math.min(5, roof.length ? Math.min(...roof) : tall.length ? Math.max(...tall) : DEFAULT_CEILING);
    rooms.push({ corners, floor: y, height: +height.toFixed(2), doors: [], things: [] });
  }
  for (const w of up) if (/door|opening/.test(w.label) && w.len > 0.4 && w.len < 6) for (const r of rooms) {
    const m = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2]; if (distToOutline(m, r.corners) > 0.35 || Math.abs(w.low - r.floor) > 0.6) continue;
    const h = w.high - r.floor; r.doors.push({ a: w.a, b: w.b, height: h > 1.6 ? +Math.min(h, r.height - 0.02).toFixed(2) : DEFAULT_DOOR });
  }
  const home = (c, y) => rooms.filter((r) => y > r.floor - 0.3 && y < r.floor + 3).find((r) => pointInPoly(c, r.corners)) || rooms.find((r) => Math.abs(y - r.floor) < 3 && distToOutline(c, r.corners) < 0.25);
  const tops = ground.filter((s) => !FLAT.test(say(s)) && (say(s) || floors.length)).map((s) => ({ label: say(s), y: mean(s.pts.map((p) => p[1])), shape: s.pts.map((p) => [p[0], p[2]]) }));
  const used = new Set();
  for (const s of solids) {
    const label = say(s); if (FLAT.test(label) || s.pts.length < 4) continue;
    const box = boxOf(s.pts.map((p) => [p[0], p[2]])); if (!box) continue;
    const low = Math.min(...s.pts.map((p) => p[1])), high = Math.max(...s.pts.map((p) => p[1])), c = middle(box), r = home(c, low); if (!r) continue;
    const top = tops.filter((t) => overlap(t.shape, box) > 0.6 && t.y < high + 0.1 && t.y > low); for (const t of top) used.add(t);
    const seat = top.filter((t) => t.y < high - 0.12).map((t) => t.y - r.floor);
    put(r, label || top[0]?.label, box, low - r.floor, high - r.floor, seat.length ? Math.max(...seat) : null);
  }
  for (const t of tops) if (!used.has(t)) { const r = home(middle(t.shape), t.y); if (r) put(r, t.label, t.shape.length > 4 ? tidy(t.shape) : boxOf(t.shape) || t.shape, 0, t.y - r.floor, null); }
  return rooms;
}

function put(room, label, points, low, high, seat) {
  // Hanging lamps and pictures are out of the way; a rug or a phone on the floor is not furniture.
  if (low > 1.5 || high < 0.12 || area(points) < 0.03 || area(points) > 0.8 * area(room.corners) || /screen/.test(label) && low > 0.9) return;
  const type = KIND[label] || Object.entries(KIND).find(([k]) => label?.includes(k))?.[1] || 'other', thing = { type, points: points.map((p) => [...p]), height: +Math.min(high, room.height).toFixed(3) };
  if (room.things.some((t) => overlap(t.points, points) > 0.7 && t.type === type)) return;
  // The scan gives a sofa as one box up to the top of its back. Its back is on the long side nearest a wall.
  const sit = { couch: 0.45, chair: 0.46, bed: 0.55 }[type], has = seat ?? (sit && high > sit + 0.2 ? sit : null);
  if (sit && has && high > has + 0.12) {
    const n = points.length, sides = points.map((p, i) => { const q = points[(i + 1) % n]; return { i, len: dist(p, q), wall: distToOutline([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], room.corners) }; }), long = Math.max(...sides.map((s) => s.len)), short = Math.min(...sides.map((s) => s.len));
    const fit = sides.filter((s) => type === 'chair' || (type === 'bed' ? s.len < short * 1.1 : s.len > long * 0.9)).sort((a, b) => a.wall - b.wall)[0], depth = area(points) / (fit.len || 1);
    thing.height = +has.toFixed(3); thing.back = { edge: fit.i, from: 0, to: +Math.min(type === 'couch' ? 0.22 : 0.08, depth * 0.3).toFixed(3), height: +high.toFixed(3) };
  }
  room.things.push(thing);
}

/** The same rooms, seen from the map. */
export function toHouse(rooms, align) {
  const T = invert(align), at = (p) => { const q = applyRigid(T, [p[0], 0, p[1]]); return [q[0], q[2]]; };
  return rooms.map((r) => ({ ...r, corners: r.corners.map(at), doors: r.doors.map((d) => ({ ...d, a: at(d.a), b: at(d.b) })), things: r.things.map((t) => ({ ...t, points: t.points.map(at) })) }));
}

const guess = (r) => { const has = (t) => r.things.some((k) => k.type === t); return has('bed') ? 'Bedroom' : has('couch') ? 'Living room' : has('fridge') ? 'Kitchen' : boundingBox(r.corners).length > 2.6 * boundingBox(r.corners).depth ? 'Hallway' : 'New room'; };

/** Which room of the map each scanned room is, or null for one that is new. */
export const known = (house, rooms) => rooms.map((r) => house.rooms.map((h) => ({ h, k: overlap(h.corners, r.corners) })).filter((m) => m.k > SAME).sort((a, b) => b.k - a.k)[0]?.h || null);

/**
 * Puts scanned rooms (already in the map's frame) on the map. New ones are added. Rooms that are there already are only
 * touched when `redo` is set, and even then whatever was marked by hand stays: names, looks, hazards, furniture and doorways.
 */
export function merge(house, rooms, redo = false) {
  const olds = known(house, rooms), done = { added: [], redone: [], doors: 0, things: 0 }, work = [];
  rooms.forEach((r, i) => {
    const old = olds[i]; if (old && !redo) return;
    if (checkCorners(r.corners)) return;
    if (old) for (const k of [...house.furniture.filter((f) => f.scan && f.room === old.id), ...house.doorways.filter((d) => d.scan && d.rooms.includes(old.id) && r.doors.length)]) deleteItem(house, k.id);
    const room = setRoom(house, r.corners, old?.id), name = guess(r); room.height = Math.max(2, r.height); room.scan = true;
    if (!old) room.name = freeName(house, name, room);
    (old ? done.redone : done.added).push(room); work.push([r, room]);
  });
  for (const [r, room] of work) {
    for (const d of r.doors) { const made = addDoorway(house, room, d.a, d.b); if (made.door && !made.merged) { made.door.scan = true; made.door.height = d.height; done.doors++; } }
    for (const t of r.things) {
      if (house.furniture.some((f) => !f.scan && overlap(f.points, t.points) > 0.4)) continue; // marked by hand: that one is better
      house.furniture.push({ id: newId('f'), type: t.type, room: room.id, points: t.points.map((p) => [...p]), height: t.height, ...(t.back ? { back: { ...t.back } } : {}), scan: true }); done.things++;
    }
  }
  linkDoorways(house); return done;
}

/** A copy of the map with the scan on it, to look at before saying yes. */
export function preview(house, rooms, redo = false) { const h = house.rooms.length ? structuredClone(house) : emptyHouse(), done = merge(h, rooms, redo); return { house: h, done }; }

const gap = (P, Q, T) => { const a = P.map((p) => { const q = applyRigid(T, [p[0], 0, p[1]]); return [q[0], q[2]]; }), d = [...a.map((p) => distToOutline(p, Q)), ...Q.map((p) => distToOutline(p, a))]; return { mean: mean(d), max: Math.max(...d), shape: a }; };

/**
 * Finds the player's place in the house from the scan alone, instead of touching two corners: the outline of a scanned
 * room is laid over every room of the map, every way it fits. Doors, furniture and the other rooms decide between the
 * ways a plain rectangle can lie. Gives {fit, flipped, room, sure} or null. `flipped` is the next best way.
 */
export function locate(house, rooms) {
  const found = [], P2 = (T, p) => { const q = applyRigid(T, [p[0], 0, p[1]]); return [q[0], q[2]]; };
  for (const h of house.rooms) for (const r of rooms) {
    const P = signedArea(h.corners) < 0 ? [...h.corners].reverse() : h.corners, Q = signedArea(r.corners) < 0 ? [...r.corners].reverse() : r.corners, n = P.length, m = Q.length;
    if (Math.abs(area(P) - area(Q)) > 0.15 * area(Q) + 0.3) continue;
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
      const a = P[i], b = P[(i + 1) % n], c = Q[j], d = Q[(j + 1) % m], L = dist(a, b); if (L < 0.6 || Math.abs(L - dist(c, d)) > 0.2) continue;
      let T = fitRigid([{ h: a, r: c }, { h: b, r: d }], r.floor), g = gap(P, Q, T); if (g.mean > 0.2) continue;
      // Every corner that has a partner helps: one badly touched corner should not turn the whole house.
      const pairs = P.map((p, k) => { const at = g.shape[k], q = Q.reduce((s, v) => (dist(v, at) < dist(s, at) ? v : s)); return { h: p, r: q, d: dist(q, at) }; }).filter((k) => k.d < 0.3); if (pairs.length > 2) { const U = fitRigid(pairs, r.floor), k = gap(P, Q, U); if (k.mean < g.mean) { T = U; g = k; } }
      if (g.mean > 0.09 || g.max > 0.35 || found.some((f) => Math.abs(wrapAngle(f.fit.yaw - T.yaw)) < 0.05 && Math.hypot(...P2(T, P[0]).map((v, k) => v - P2(f.fit, P[0])[k])) < 0.15)) continue;
      let clue = 0; const miss = (list, others, cap) => { if (!list.length) return; for (const p of others) clue += Math.min(cap, Math.min(...list.map((q) => dist(p, q)))); };
      const mid = (d) => [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2], doors = house.doorways.filter((k) => k.rooms.includes(h.id)).map((k) => P2(T, mid(k)));
      miss(doors, r.doors.map(mid), 1); miss(r.things.map((t) => middle(t.points)), house.furniture.filter((f) => f.room === h.id && f.scan).map((f) => P2(T, middle(f.points))), 0.6);
      for (const o of rooms) if (o !== r) { const c0 = centroid(o.corners); clue += Math.min(1.5, Math.min(...house.rooms.map((k) => dist(P2(T, centroid(k.corners)), c0)))); }
      found.push({ fit: T, room: h.id, err: g.mean, clue });
    }
  }
  if (!found.length) return null;
  const cost = (f) => f.err * 4 + f.clue; found.sort((a, b) => cost(a) - cost(b)); const [best, next] = found;
  return { fit: best.fit, room: best.room, flipped: next?.fit || null, sure: !next || cost(next) - cost(best) > 0.35 };
}

/** Listens to the headset. Rooms that were seen earlier in the session are kept when the headset only gives the one the player is in. */
export class Scanner {
  constructor() { this.reset(); }
  reset() { this.session = null; this.on = false; this.clear(); this.asked = false; this.busy = false; }
  start(session) { this.reset(); this.session = session; const e = session?.enabledFeatures; this.on = !!session && typeof XRFrame !== 'undefined' && 'detectedPlanes' in XRFrame.prototype && (!e || e.includes('plane-detection')); this.solid = this.on && 'detectedMeshes' in XRFrame.prototype && (!e || e.includes('mesh-detection')); this.since = 0; }
  /** After a recentre: everything seen so far was measured from the old middle. */
  clear() { this.rooms = []; this.next = 0; this.mark = ''; this.seen = 0; }
  get canAsk() { return this.on && !this.asked && !!this.session?.initiateRoomCapture; }

  /** Opens the headset's own room setup. It may be used once per visit, a rule of the browser. */
  async ask() {
    if (!this.canAsk) return false; this.busy = true;
    try { await this.session.initiateRoomCapture(); this.asked = true; return true; } catch (e) { console.warn('Room capture:', e?.message); this.asked = true; return false; } finally { this.busy = false; this.next = 0; }
  }

  /** Must run inside an animation frame. Returns true when the rooms have changed. */
  update(frame, ref, time) {
    if (!this.on || time < this.next) return false; this.next = time + 400; this.since ||= time;
    const surfaces = [], solids = [], world = (space, pts) => { const m = frame.getPose(space, ref)?.transform.matrix; return m && pts.map(([x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]]); };
    try {
      for (const p of frame.detectedPlanes || []) { const pts = world(p.planeSpace, Array.from(p.polygon, (k) => [k.x, k.y, k.z])); if (pts) surfaces.push({ label: p.semanticLabel || '', flat: p.orientation ? p.orientation === 'horizontal' : Math.max(...pts.map((k) => k[1])) - Math.min(...pts.map((k) => k[1])) < 0.1, pts }); }
      if (this.solid) for (const k of frame.detectedMeshes || []) { if (!k.semanticLabel || /global/.test(k.semanticLabel) || k.vertices.length > 6000) continue; const v = k.vertices, l = []; for (let i = 0; i < v.length; i += 3) l.push([v[i], v[i + 1], v[i + 2]]); const pts = world(k.meshSpace, l); if (pts) solids.push({ label: k.semanticLabel, pts }); }
    } catch (e) { console.warn('Room scan:', e?.message); return false; }
    this.seen = surfaces.length; const now = roomsFrom(surfaces, solids);
    if (!now.length) return false;
    const rooms = [...this.rooms.filter((r) => !now.some((k) => overlap(k.corners, r.corners) > SAME && Math.abs(k.floor - r.floor) < 1)), ...now];
    const mark = JSON.stringify(rooms.map((r) => [r.corners.map((p) => p.map((v) => Math.round(v * 20))), r.doors.length, r.things.length])); this.rooms = rooms; if (mark === this.mark) return false; this.mark = mark; return true;
  }
}
