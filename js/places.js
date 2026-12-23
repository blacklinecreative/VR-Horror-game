// Where vents, patient files and the key can go. Every spot has a safe place to stand within reach, so nobody ever has to
// touch a wall, climb over furniture or lean into a hazard. Pure maths, so it can be tested.
import { add, area, dist, distToOutline, lerp2, pointInPoly, rng } from './geom.js';
import { furnitureParts, tableChairs, wallPieces } from './house.js';
import { clearance, safetyShape } from './safety.js';
import { buildNav, clearLine, toSegment } from './paths.js';

export const FAR = 1.4, LOW = 0.85, HIGH = 1.95, PAGE = 1.45; // furthest anyone has to reach with the light; heights on the wall
const partsOf = (house, f) => [...furnitureParts(f), ...tableChairs(house, f)];

export function placesOf(house, nav = buildNav(house)) {
  const shape = safetyShape(house), stands = new Map(house.rooms.map((r) => [r.id, []]));
  nav.nodes.forEach((n, k) => { if (!n.room) return; const c = clearance(shape, n.p); if (!c.outside && c.d >= 0.32 && c.hazard >= 0.6) stands.get(n.room).push(k); });
  const solids = [...house.furniture.flatMap((f) => partsOf(house, f).map((k) => ({ points: k.points, top: k.height ?? 2 }))), ...house.hazards.map((h) => ({ points: h.points, top: 9 }))];
  const gap = (p, s) => (pointInPoly(p, s.points) ? 0 : distToOutline(p, s.points));
  /** Best standing place for something at q: about 1 m away, and not from a sharp angle when it hangs on a wall. */
  const stand = (room, q, n, near) => {
    let best = -1, score = Infinity;
    for (const k of stands.get(room)) { const p = nav.nodes[k].p, d = dist(p, q); if (d < near || d > FAR || (n && ((p[0] - q[0]) * n[0] + (p[1] - q[1]) * n[1]) < d * 0.55) || !clearLine(shape.walls, p, n ? add(q, n, 0.05) : q)) continue; const s = Math.abs(d - 1); if (s < score) { score = s; best = k; } }
    return best;
  };
  const vents = [], pages = [];
  for (const room of house.rooms) {
    const r = rng(`places:${room.id}`), spots = [];
    for (const w of wallPieces(house, room)) for (const [a, b] of w.solid) {
      const L = dist(a, b), u = [(b[0] - a[0]) / (L || 1), (b[1] - a[1]) / (L || 1)]; let n = [-u[1], u[0]]; if (!pointInPoly(add(lerp2(a, b, 0.5), n, 0.02), room.corners)) n = [-n[0], -n[1]];
      const room4 = (c) => Math.max(0.42, ...w.openings.filter((o) => o.door.rooms[1] && (dist(o.a, c) < 0.01 || dist(o.b, c) < 0.01)).map((o) => dist(o.a, o.b) + 0.45)); // an open door lies flat against this wall
      for (let x = room4(a); x <= L - room4(b); x += 0.2) {
        const p = add(a, u, x), front = add(p, n, 0.15), hit = solids.filter((s) => gap(front, s) < 0.34), top = Math.max(0, ...hit.map((s) => s.top)), k = stand(room.id, p, n, 0.6); if (k < 0) continue;
        spots.push({ room: room.id, p, n, stand: k, top, order: r() + (Math.abs(x - L / 2) < 0.95 && L >= 1.6 ? 2 : 0) }); // the middle of a wall belongs to radiators and cupboards
      }
    }
    spots.sort((x, y) => x.order - y.order);
    const used = [], take = (list, max, apart, y) => { const out = []; for (const s of list) { if (out.length >= max) break; if (used.some((o) => dist(o.p, s.p) < apart)) continue; const o = { ...s, y: y(s) }; out.push(o); used.push(o); } return out; };
    vents.push(...take([...spots.filter((s) => !s.top), ...(room.height >= 2.25 ? spots.filter((s) => s.top && s.top < 1.6) : [])], area(room.corners) > 15 ? 2 : 1, 1.4, (s) => (s.top ? HIGH : LOW)));
    pages.push(...take(spots.filter((s) => s.top < 1.1), 2, 0.75, () => PAGE));
  }
  // On the floor right beside something
  const keys = [];
  for (const f of house.furniture) for (const part of partsOf(house, f).slice(0, 1)) part.points.forEach((p, i) => {
    const q = part.points[(i + 1) % part.points.length], L = dist(p, q); if (L < 0.15) return; let n = [-(q[1] - p[1]) / L, (q[0] - p[0]) / L]; if (pointInPoly(add(lerp2(p, q, 0.5), n, 0.02), part.points)) n = [-n[0], -n[1]];
    for (const t of [0.2, 0.5, 0.8]) {
      const c = add(lerp2(p, q, t), n, 0.13), room = house.rooms.find((k) => pointInPoly(c, k.corners)); if (!room || distToOutline(c, room.corners) < 0.14 || solids.some((s) => gap(c, s) < 0.1)) continue;
      if (wallPieces(house, room).some((w) => w.openings.some((o) => toSegment(c, [o.a, o.b]) < 0.4))) continue; // never in a doorway
      const k = stand(room.id, c, null, 0.35); if (k >= 0) keys.push({ room: room.id, p: c, y: 0.012, stand: k, item: f.id, type: f.type });
    }
  });
  // Rooms without usable furniture: against a wall
  for (const room of house.rooms) if (!keys.some((k) => k.room === room.id)) for (const s of stands.get(room.id)) { const p = nav.nodes[s].p; if (wallPieces(house, room).some((w) => w.openings.some((o) => toSegment(p, [o.a, o.b]) < 0.4))) continue; if (nav.nodes[s].cost === 1 && distToOutline(p, room.corners) > 0.8) continue; const k = stand(room.id, p, null, 0.35); if (k >= 0) keys.push({ room: room.id, p, y: 0.012, stand: k, item: null, type: null }); }
  return { vents, pages, keys, nav };
}
