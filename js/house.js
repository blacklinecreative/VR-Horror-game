// The house map: one coordinate frame, many rooms. Pure data + rules, no Three.js.
import {
  area, boundingBox, centroid, closestOnSegment, dist, distToOutline, footprint, lerp2, nearestWallAngle,
  pointInPoly, selfIntersects, signedArea, strip,
} from './geom.js';

export const VERSION = 1;
export const FURNITURE = ['bed', 'couch', 'chair', 'bench', 'table', 'dresser', 'fridge', 'garbage can', 'piano', 'other'];
export const WITH_BACK = ['bed', 'couch', 'chair', 'bench', 'piano']; // worth asking about a taller part behind
export const HAZARDS = ['stairs', 'pets', 'glass', 'keep out'];
export const THEMES = ['ward', 'operating', 'corridor', 'morgue', 'boiler', 'cell', 'office', 'nursery'];
export const THEME_NAMES = { ward: 'Ward', operating: 'Operating room', corridor: 'Corridor', morgue: 'Morgue', boiler: 'Boiler room', cell: 'Padded cell', office: 'Office', nursery: "Children's ward" };
export const ROOM_NAMES = ['Foyer', 'Living room', 'Den', 'Sitting room', 'Dining room', 'Kitchen', 'Bedroom', 'Bathroom', 'Hallway', 'Office', 'Garage'];
export const DOOR_SNAP = 0.45;      // how far a doorway touch may be from the wall it belongs to
export const WALL_THICKNESS = 0.6;  // most a wall between two rooms may measure when linking them
export const DEFAULT_CEILING = 2.4;
export const DEFAULT_DOOR = 2.03;

let counter = 0;
export const newId = (p) => `${p}${Date.now().toString(36)}${(counter++).toString(36)}`;

export const emptyHouse = () => ({ version: VERSION, rooms: [], doorways: [], furniture: [], hazards: [] });
export const roomById = (h, id) => h.rooms.find((r) => r.id === id) || null;

export function roomAt(house, p) {
  const inside = house.rooms.find((r) => pointInPoly(p, r.corners));
  if (inside) return inside;
  let best = null, d = 0.6;
  for (const r of house.rooms) {
    const k = distToOutline(p, r.corners);
    if (k < d) { d = k; best = r; }
  }
  return best;
}

/** The chosen theme, or a sensible one from the room's name and shape. */
export function themeOf(room) {
  if (THEMES.includes(room.theme)) return room.theme;
  if (/hall|corridor|stair|entry|foyer/i.test(room.name)) return 'corridor';
  if (/kitchen|bath|laundry|garage/i.test(room.name)) return 'operating';
  const b = boundingBox(room.corners);
  return b.length > 2.6 * b.depth ? 'corridor' : 'ward';
}

/** `base` itself, or "Bedroom 2", "Bedroom 3"... when other rooms already use it. */
export function freeName(house, base, room = null) {
  const taken = new Set(house.rooms.filter((r) => r !== room).map((r) => r.name));
  let name = base; for (let i = 2; taken.has(name); i++) name = `${base} ${i}`;
  return name;
}
/** Placeholder until the player picks a name from the list. */
export const suggestName = (house) => freeName(house, 'New room');

/** Walls ordered longest first; a longer baseline gives a more exact realignment angle. */
export function wallsByLength(room) {
  const n = room.corners.length;
  return room.corners.map((a, i) => ({ i, j: (i + 1) % n, len: dist(a, room.corners[(i + 1) % n]) }))
    .sort((a, b) => b.len - a.len);
}
export const refCorners = (room) => room.ref.map((i) => room.corners[i]);
export function nextRef(room) {
  const w = wallsByLength(room).filter((k) => k.len > 1);
  const list = w.length ? w : wallsByLength(room);
  const at = list.findIndex((k) => k.i === room.ref[0] && k.j === room.ref[1]);
  const k = list[(at + 1) % list.length];
  room.ref = [k.i, k.j];
}

export function checkCorners(corners) {
  if (corners.length < 3) return 'Touch at least 3 corners first.';
  if (selfIntersects(corners)) return 'The walls cross each other. Undo and touch the corners in order around the room.';
  if (area(corners) < 1) return 'That room is smaller than 1 square metre. Check the corners.';
  return null;
}

/** Add a room, or replace the outline of an existing one (id given). Furniture and doorways are kept. */
export function setRoom(house, corners, id = null) {
  const c = corners.map((p) => [p[0], p[1]]);
  if (signedArea(c) < 0) c.reverse();
  let room = id && roomById(house, id);
  if (!room) {
    room = { id: newId('r'), name: suggestName(house), corners: c, height: DEFAULT_CEILING, ref: [0, 1], anchor: null };
    house.rooms.push(room);
  }
  room.corners = c;
  const w = wallsByLength(room)[0];
  room.ref = [w.i, w.j];
  linkDoorways(house);
  return room;
}

/** Where a doorway sits on one room's wall, or null if it does not touch that room. */
export function doorOnRoom(door, room, reach = WALL_THICKNESS) {
  const n = room.corners.length;
  let best = null;
  const len = dist(door.a, door.b);
  for (let i = 0; i < n; i++) {
    const p = room.corners[i], q = room.corners[(i + 1) % n];
    const A = closestOnSegment(door.a, p, q), B = closestOnSegment(door.b, p, q);
    const L = dist(p, q);
    // Both sides of the opening must be near the same wall, and the wall must run along it.
    if (A.d > reach || B.d > reach || Math.abs(A.t - B.t) * L < len * 0.7) continue;
    const d = A.d + B.d;
    if (!best || d < best.d) {
      const [lo, hi] = A.t < B.t ? [A.t, B.t] : [B.t, A.t];
      best = { wall: i, t0: lo, t1: hi, a: A.p, b: B.p, d };
    }
  }
  return best;
}

export function linkDoorways(house) {
  for (const door of house.doorways) {
    const keep = door.rooms.filter((id) => {
      const r = id && roomById(house, id);
      return r && doorOnRoom(door, r);
    });
    if (keep.length < 2) {
      const found = house.rooms
        .filter((r) => !keep.includes(r.id))
        .map((r) => ({ id: r.id, hit: doorOnRoom(door, r) }))
        .filter((k) => k.hit).sort((a, b) => a.hit.d - b.hit.d);
      while (keep.length < 2 && found.length) keep.push(found.shift().id);
    }
    door.rooms = [keep[0] || null, keep[1] || null];
  }
}

/** Returns {door, merged} or {error}. */
export function addDoorway(house, room, p, q) {
  const width = dist(p, q);
  if (width < 0.4) return { error: 'The two sides are closer than 40 cm. Touch both sides of the opening.' };
  if (width > 6) return { error: 'That opening is wider than 6 m. Try again.' };
  const hit = doorOnRoom({ a: p, b: q }, room, DOOR_SNAP);
  if (!hit) return { error: `Both touches must be on the same wall of ${room.name}.` };
  const mid = lerp2(p, q, 0.5);
  const same = house.doorways.find((d) => dist(lerp2(d.a, d.b, 0.5), mid) < WALL_THICKNESS &&
    Math.abs(dist(d.a, d.b) - width) < 0.5);
  if (same) { linkDoorways(house); return { door: same, merged: true }; }
  const door = { id: newId('d'), a: hit.a, b: hit.b, height: DEFAULT_DOOR, rooms: [room.id, null] };
  house.doorways.push(door);
  linkDoorways(house);
  return { door, merged: false };
}

function outline(house, room, pts) {
  const flat = pts.map((p) => [p[0], p[2]]);
  const mid = [flat.reduce((s, p) => s + p[0], 0) / flat.length, flat.reduce((s, p) => s + p[1], 0) / flat.length];
  const r = room || roomAt(house, mid);
  return { room: roomAt(house, mid) || room, shape: footprint(flat, r ? nearestWallAngle(mid, r.corners) : 0), flat };
}

export function addFurniture(house, room, pts, type) {
  if (pts.length < 2) return { error: 'Touch at least 2 top corners first.' };
  const o = outline(house, room, pts);
  if (area(o.shape) < 0.02) return { error: 'That is too small. Touch opposite corners, or three corners.' };
  const height = Math.max(0.1, pts.reduce((s, p) => s + p[1], 0) / pts.length);
  const item = { id: newId('f'), type, room: o.room ? o.room.id : null, points: o.shape, height };
  house.furniture.push(item);
  return { item };
}

/** Dining chairs pushed in around a table: four on each long side, one at each end. On by itself in a dining room. */
export const hasChairs = (house, f) => f.type === 'table' && (f.chairs ?? /dining/i.test(roomById(house, f.room)?.name || ''));
export const CHAIR_OUT = 0.1, CHAIR_UP = 0.15; // how far the backs stick out past the table edge, and up above its top
export function tableChairs(house, f) {
  if (!hasChairs(house, f)) return [];
  const box = boundingBox(f.points), room = roomById(house, f.room), others = [...house.furniture.filter((k) => k !== f), ...house.hazards], list = [];
  const side = (angle, along, across, n) => {
    const u = [Math.cos(angle), Math.sin(angle)], v = [-u[1], u[0]], w = Math.min(0.46, along / n * 0.86), at = (x, z) => [box.center[0] + u[0] * x + v[0] * z, box.center[1] + u[1] * x + v[1] * z];
    for (let i = 0; i < n; i++) {
      const x = along * ((i + 0.5) / n - 0.5), z = across / 2, points = [at(x - w / 2, z), at(x + w / 2, z), at(x + w / 2, z + CHAIR_OUT), at(x - w / 2, z + CHAIR_OUT)];
      // Leave out a chair that would be in a wall, or where a real one has been mapped by hand.
      if (room && points.some((p) => !pointInPoly(p, room.corners))) continue;
      if (others.some((k) => [...points, at(x, z + CHAIR_OUT / 2)].some((p) => pointInPoly(p, k.points)))) continue;
      list.push({ points, height: f.height + CHAIR_UP, edge: at(x, z), angle, w, reach: Math.min(0.4, across / 2 - 0.04) });
    }
  };
  side(box.angle, box.length, box.depth, 4); side(box.angle + Math.PI, box.length, box.depth, 4);
  side(box.angle + Math.PI / 2, box.depth, box.length, 1); side(box.angle - Math.PI / 2, box.depth, box.length, 1);
  return list;
}

const inward = (pts, i) => {
  const a = pts[i], b = pts[(i + 1) % pts.length], L = dist(a, b) || 1, c = centroid(pts);
  const n = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L];
  return (c[0] - a[0]) * n[0] + (c[1] - a[1]) * n[1] < 0 ? [-n[0], -n[1]] : n;
};

/** One touch on top of a backrest (or headboard): gives its side, height and thickness. */
export function setBack(item, p) {
  if (p[1] < item.height + 0.08) return { error: `Touch the TOP of the back. It must be higher than the seat (${item.height.toFixed(2)} m).` };
  const q = [p[0], p[2]], pts = item.points;
  let edge = 0, d = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const k = closestOnSegment(q, pts[i], pts[(i + 1) % pts.length]).d;
    if (k < d) { d = k; edge = i; }
  }
  if (d > 0.5) return { error: `That is ${d.toFixed(1)} m away from the ${item.type}. Touch the top of its back.` };
  const n = inward(pts, edge), depth = (q[0] - pts[edge][0]) * n[0] + (q[1] - pts[edge][1]) * n[1];
  // A back that leans out past the seat still counts, so the game keeps clear of it.
  item.back = { edge, from: Math.min(0, depth), to: Math.max(0.06, depth), height: p[1] };
  return { item };
}

/** The solid boxes that make up one piece of furniture: its body, plus a back if it has one. */
export function furnitureParts(f) {
  const parts = [{ points: f.points, height: f.height }];
  if (f.back) {
    const { edge, from, to, height } = f.back, n = inward(f.points, edge);
    const a = f.points[edge], b = f.points[(edge + 1) % f.points.length];
    const at = (p, k) => [p[0] + n[0] * k, p[1] + n[1] * k];
    parts.push({ points: [at(a, from), at(b, from), at(b, to), at(a, to)], height });
  }
  return parts;
}

export function addHazard(house, room, pts, type) {
  if (pts.length < 2) return { error: 'Touch at least 2 points first.' };
  const o = outline(house, room, pts);
  let shape = o.shape;
  // Two touches along a line (glass wall, top of the stairs) become a thin barrier.
  if (pts.length === 2 && (type === 'glass' || area(shape) < 0.05)) shape = strip(o.flat[0], o.flat[1]);
  if (area(shape) < 0.02) return { error: 'That is too small. Touch the corners of the area.' };
  const item = { id: newId('h'), type, room: o.room ? o.room.id : null, points: shape };
  house.hazards.push(item);
  return { item };
}

export function deleteRoom(house, id) {
  house.rooms = house.rooms.filter((r) => r.id !== id);
  house.furniture = house.furniture.filter((f) => f.room !== id);
  house.hazards = house.hazards.filter((f) => f.room !== id);
  linkDoorways(house);
  house.doorways = house.doorways.filter((d) => d.rooms[0]);
}

export function deleteItem(house, id) {
  for (const k of ['furniture', 'hazards', 'doorways']) house[k] = house[k].filter((i) => i.id !== id);
}

export function itemsInRoom(house, id) {
  return [
    ...house.doorways.filter((d) => d.rooms.includes(id)).map((d) => {
      const other = roomById(house, d.rooms.find((r) => r !== id));
      return { id: d.id, label: `Doorway to ${other ? other.name : 'unmapped'}` };
    }),
    ...house.furniture.filter((f) => f.room === id).map((f) => ({ id: f.id, label: `${cap(f.type)}, ${Math.max(f.height, f.back?.height || 0).toFixed(2)} m tall` })),
    ...house.hazards.filter((f) => f.room === id).map((f) => ({ id: f.id, label: `Hazard: ${f.type}` })),
  ];
}
export const cap = (s) => s[0].toUpperCase() + s.slice(1);

/** Solid stretches of each wall plus the openings in it. Shared by the wireframe, the asylum walls and safety. */
export function wallPieces(house, room) {
  const n = room.corners.length;
  return room.corners.map((a, i) => {
    const b = room.corners[(i + 1) % n];
    const doors = house.doorways.filter((d) => d.rooms.includes(room.id))
      .map((d) => ({ door: d, hit: doorOnRoom(d, room) })).filter((k) => k.hit && k.hit.wall === i)
      .sort((p, q) => p.hit.t0 - q.hit.t0);
    const solid = [];
    let t = 0;
    for (const { hit } of doors) {
      if (hit.t0 > t) solid.push([lerp2(a, b, t), lerp2(a, b, hit.t0)]);
      t = Math.max(t, hit.t1);
    }
    if (t < 1) solid.push([lerp2(a, b, t), b]);
    return { a, b, solid, openings: doors.map(({ door, hit }) => ({ door, a: lerp2(a, b, hit.t0), b: lerp2(a, b, hit.t1) })) };
  });
}

/** Rooms as nodes, linked doorways as edges. The monster will use this in stage 3. */
export function roomGraph(house) {
  const g = Object.fromEntries(house.rooms.map((r) => [r.id, []]));
  for (const d of house.doorways) {
    const [p, q] = d.rooms;
    if (p && q && g[p] && g[q]) { g[p].push({ to: q, door: d.id }); g[q].push({ to: p, door: d.id }); }
  }
  return g;
}

/** Checks and cleans anything loaded from storage or a file. Throws a readable error. */
export function parseHouse(data) {
  const bad = (m) => { throw new Error(m); };
  const num = (v) => (Number.isFinite(v) && Math.abs(v) < 1000 ? v : bad('The file has an invalid number in it.'));
  const pts = (l, min) => (Array.isArray(l) && l.length >= min && l.length <= 200
    ? l.map((p) => [num(p?.[0]), num(p?.[1])]) : bad('The file has a shape with missing corners.'));
  const id = (v) => (typeof v === 'string' && /^[a-z0-9]{1,40}$/i.test(v) ? v : bad('The file has an invalid ID in it.'));
  const list = (v) => (v === undefined ? [] : Array.isArray(v) && v.length <= 500 ? v : bad('The file is not a house map.'));
  if (!data || typeof data !== 'object' || !Array.isArray(data.rooms)) bad('This is not a house map file.');
  if (data.version !== VERSION) bad(`This map is version ${data.version}; this app reads version ${VERSION}.`);
  const house = emptyHouse();
  house.rooms = list(data.rooms).map((r) => {
    const corners = pts(r.corners, 3);
    const ref = Array.isArray(r.ref) && r.ref.length === 2 && r.ref[0] !== r.ref[1] &&
      r.ref.every((i) => Number.isInteger(i) && i >= 0 && i < corners.length) ? [...r.ref] : [0, 1];
    const k = r.anchor;
    return {
      ...(THEMES.includes(r.theme) ? { theme: r.theme } : {}), ...(r.scan === true ? { scan: true } : {}),
      id: id(r.id), name: String(r.name || 'Room').slice(0, 30), corners, height: num(r.height ?? DEFAULT_CEILING), ref,
      anchor: k && typeof k.handle === 'string'
        ? { handle: k.handle, pose: { x: num(k.pose?.x), y: num(k.pose?.y), z: num(k.pose?.z), yaw: num(k.pose?.yaw) }, ...(k.stale ? { stale: true } : {}) } : null,
    };
  });
  const known = (v) => (house.rooms.some((r) => r.id === v) ? v : null);
  house.doorways = list(data.doorways).map((d) => {
    const [a, b] = pts([d.a, d.b], 2);
    return { id: id(d.id), a, b, height: num(d.height ?? DEFAULT_DOOR), rooms: [known(d.rooms?.[0]), known(d.rooms?.[1])], ...(d.scan === true ? { scan: true } : {}) };
  });
  house.furniture = list(data.furniture).map((f) => {
    const item = { id: id(f.id), type: FURNITURE.includes(f.type) ? f.type : 'other', room: known(f.room), points: pts(f.points, 3), height: num(f.height) };
    if (typeof f.chairs === 'boolean') item.chairs = f.chairs; if (f.scan === true) item.scan = true; // came from the headset's room scan
    const k = f.back;
    if (k && Number.isInteger(k.edge) && k.edge >= 0 && k.edge < item.points.length)
      item.back = { edge: k.edge, from: num(k.from), to: num(k.to), height: num(k.height) };
    return item;
  });
  house.hazards = list(data.hazards).map((f) => ({
    id: id(f.id), type: HAZARDS.includes(f.type) ? f.type : 'keep out', room: known(f.room), points: pts(f.points, 3),
  }));
  return house;
}

export const roomCenter = (room) => {
  const c = centroid(room.corners);
  return pointInPoly(c, room.corners) ? c : lerp2(room.corners[0], room.corners[2], 0.5);
};
