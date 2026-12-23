// How close the player is to something solid. Pure maths, so it can be tested without a headset.
import { closestOnSegment, dist, pointInPoly } from './geom.js';
import { doorOnRoom, furnitureParts, roomById, tableChairs, wallPieces } from './house.js';

export const NEAR = 0.5;   // passthrough starts to show here
export const FULL = 0.25;  // and has fully replaced the asylum here

/** Everything the player could walk into, worked out once per map change. Furniture can be left out: it is drawn exactly where it really is. */
export function safetyShape(house, { furniture = true } = {}) {
  const passages = [];
  for (const d of house.doorways) {
    const [p, q] = d.rooms.map((id) => id && roomById(house, id)).map((r) => r && doorOnRoom(d, r));
    if (!p || !q) continue;
    const same = dist(p.a, q.a) <= dist(p.a, q.b);
    passages.push([p.a, p.b, same ? q.b : q.a, same ? q.a : q.b]);
  }
  const walls = [];
  for (const r of house.rooms) for (const w of wallPieces(house, r)) {
    walls.push(...w.solid);
    for (const o of w.openings) if (!o.door.rooms[1]) walls.push([o.a, o.b]); // shut door
  }
  return {
    rooms: house.rooms.map((r) => r.corners), passages, walls,
    solids: [...(furniture ? house.furniture.flatMap((f) => [...furnitureParts(f), ...tableChairs(house, f)].map((k) => k.points)) : []), ...house.hazards.map((h) => h.points)],
  };
}

/** Metres from a floor point [x, z] to the nearest solid thing. 0 = inside one, or outside the mapped home. */
export function clearance(shape, p) {
  if (![...shape.rooms, ...shape.passages].some((r) => pointInPoly(p, r))) return { d: 0, outside: true };
  let d = Infinity;
  for (const [a, b] of shape.walls) d = Math.min(d, closestOnSegment(p, a, b).d);
  for (const s of shape.solids) {
    if (pointInPoly(p, s)) return { d: 0, outside: false };
    for (let i = 0; i < s.length; i++) d = Math.min(d, closestOnSegment(p, s[i], s[(i + 1) % s.length]).d);
  }
  return { d, outside: false };
}

/** 0 = all asylum, 1 = all real room. */
export const revealFor = (d) => Math.max(0, Math.min(1, (NEAR - d) / (NEAR - FULL)));
