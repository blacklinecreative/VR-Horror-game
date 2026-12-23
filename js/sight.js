// Which rooms the player could possibly see. Pure maths, so it can be tested without a headset.
import { closestOnSegment, pointInPoly } from './geom.js';
import { doorOnRoom, roomById } from './house.js';

const TAU = Math.PI * 2, SLACK = 0.03; // radians added to every opening, so mistakes always lean towards "visible"

/** Openings between rooms, worked out once per map change. */
export function portalsOf(house) {
  const list = [];
  for (const d of house.doorways) {
    const [ra, rb] = d.rooms.map((id) => id && roomById(house, id)), p = ra && doorOnRoom(d, ra), q = rb && doorOnRoom(d, rb);
    if (p && q) list.push({ rooms: d.rooms, side: { [d.rooms[0]]: [p.a, p.b], [d.rooms[1]]: [q.a, q.b] } });
  }
  return list;
}

function span(p, [a, b]) {
  const t = Math.atan2(a[1] - p[1], a[0] - p[0]); let d = Math.atan2(b[1] - p[1], b[0] - p[0]) - t;
  d -= TAU * Math.round(d / TAU);
  return [Math.min(t, t + d) - SLACK, Math.max(t, t + d) + SLACK];
}
function clip(r, s) {
  if (!r) return s;
  for (const k of [-TAU, 0, TAU]) { const lo = Math.max(r[0], s[0] + k), hi = Math.min(r[1], s[1] + k); if (hi > lo) return [lo, hi]; }
  return null;
}

/**
 * Map of room id to the directions (radians on the floor) it can be seen in. `null` in the list means
 * "all round": the room the player is in, or is stepping into. Tried from a few spots around the head,
 * so leaning or walking never reveals a room that was called hidden.
 */
export function sightLines(portals, p, roomId, lean = 0.3) {
  const out = new Map(), see = (id, r) => { if (!out.has(id)) out.set(id, []); out.get(id).push(r); };
  const near = ([a, b]) => closestOnSegment(p, a, b).d < 0.6;
  const walk = (eye, id, range, used) => {
    if (used.length > 6) return;
    for (const o of portals) {
      if (used.includes(o) || !o.side[id]) continue;
      const to = o.rooms[0] === id ? o.rooms[1] : o.rooms[0], first = clip(range, span(eye, o.side[id])); if (!first) continue;
      see(to, first);
      const second = clip(first, span(eye, o.side[to])); if (second) walk(eye, to, second, [...used, o]);
    }
  };
  see(roomId, null);
  const from = [roomId];
  for (const o of portals) if (o.side[roomId] && (near(o.side[roomId]) || near(o.side[o.rooms.find((k) => k !== roomId)] || o.side[roomId]))) for (const id of o.rooms) if (!from.includes(id)) { from.push(id); see(id, null); }
  for (const e of [[0, 0], [lean, 0], [-lean, 0], [0, lean], [0, -lean]]) for (const id of from) walk([p[0] + e[0], p[1] + e[1]], id, null, []);
  return out;
}

/** True when any of those directions falls inside what the player is facing, give or take a generous margin. */
export function facing(ranges, dir, half = 1.4) {
  const t = Math.atan2(dir[1], dir[0]);
  return ranges.some((r) => !r || clip(r, [t - half, t + half]));
}
