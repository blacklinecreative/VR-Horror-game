// How close the player is to something solid. Pure maths, so it can be tested without a headset.
import { closestOnSegment, dist, pointInPoly } from './geom.js';
import { doorOnRoom, furnitureParts, roomById, tableChairs, wallPieces } from './house.js';

// Passthrough starts to show at the first distance and has replaced the asylum at the second, in metres from the
// middle of the head. The headset sticks out about 10 cm, so for walls this means almost touching.
export const WALL = [0.24, 0.13];
export const HAZARD = [0.5, 0.25]; // stairs, glass and the rest keep a real warning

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
    furniture: furniture ? house.furniture.flatMap((f) => [...furnitureParts(f), ...tableChairs(house, f)].map((k) => k.points)) : [],
    hazards: house.hazards.map((h) => h.points),
  };
}

function toShapes(shapes, p) {
  let d = Infinity;
  for (const s of shapes) {
    if (pointInPoly(p, s)) return 0;
    for (let i = 0; i < s.length; i++) d = Math.min(d, closestOnSegment(p, s[i], s[(i + 1) % s.length]).d);
  }
  return d;
}

/** Metres from a floor point [x, z] to the nearest wall or furniture (`d`) and hazard. 0 = inside one, or outside the mapped home. */
export function clearance(shape, p) {
  if (![...shape.rooms, ...shape.passages].some((r) => pointInPoly(p, r))) return { d: 0, hazard: 0, outside: true };
  let d = toShapes(shape.furniture, p);
  for (const [a, b] of shape.walls) d = Math.min(d, closestOnSegment(p, a, b).d);
  return { d, hazard: toShapes(shape.hazards, p), outside: false };
}

const ramp = (d, [near, full]) => Math.max(0, Math.min(1, (near - d) / (near - full)));
/** 0 = all asylum, 1 = all real room. */
export const revealFor = ({ d, hazard = Infinity }) => Math.max(ramp(d, WALL), ramp(hazard, HAZARD));
