// Where the monster can walk: a grid of floor points inside each room, joined only through doorways. Pure maths.
import { boundingBox, closestOnSegment, dist, distToOutline, lerp2, pointInPoly } from './geom.js';
import { doorOnRoom, furnitureParts, roomById, tableChairs } from './house.js';

const STEP = 0.25;

export function buildNav(house) {
  const nodes = [], links = [], byRoom = new Map();
  const put = (p, room, door = null) => { nodes.push({ p, room, door }); links.push([]); if (room) byRoom.get(room).push(nodes.length - 1); return nodes.length - 1; };
  const join = (a, b, rough = 1) => { const c = dist(nodes[a].p, nodes[b].p); links[a].push([b, c * rough, c]); links[b].push([a, c * rough, c]); };
  const solids = [...house.furniture.flatMap((f) => [...furnitureParts(f), ...tableChairs(house, f)].map((k) => k.points)), ...house.hazards.map((h) => h.points)];
  const room = (r, p, gap = 0.12) => pointInPoly(p, r.corners) && distToOutline(p, r.corners) > gap && !solids.some((s) => pointInPoly(p, s) || distToOutline(p, s) < gap);
  for (const r of house.rooms) {
    byRoom.set(r.id, []);
    const box = boundingBox(r.corners), u = [Math.cos(box.angle), Math.sin(box.angle)], v = [-u[1], u[0]], nx = Math.floor(box.length / STEP / 2), nz = Math.floor(box.depth / STEP / 2), at = new Map();
    for (let i = -nx; i <= nx; i++) for (let j = -nz; j <= nz; j++) {
      const p = [box.center[0] + (u[0] * i + v[0] * j) * STEP, box.center[1] + (u[1] * i + v[1] * j) * STEP]; if (!room(r, p, 0.16)) continue;
      const k = put(p, r.id); at.set(`${i},${j}`, k);
      const tight = Math.min(distToOutline(p, r.corners), ...solids.map((s) => distToOutline(p, s))); nodes[k].cost = tight < 0.35 ? 2 : 1; // keep off the walls when there is a choice
    }
    for (const [key, k] of at) { const [i, j] = key.split(',').map(Number); for (const [a, b] of [[1, 0], [0, 1], [1, 1], [1, -1]]) { const o = at.get(`${i + a},${j + b}`); if (o !== undefined && room(r, lerp2(nodes[k].p, nodes[o].p, 0.5))) join(k, o, (nodes[k].cost + nodes[o].cost) / 2); } }
  }
  for (const d of house.doorways) {
    const [ra, rb] = d.rooms.map((id) => id && roomById(house, id)), P = ra && doorOnRoom(d, ra), Q = rb && doorOnRoom(d, rb); if (!P || !Q) continue;
    const a = lerp2(P.a, P.b, 0.5), b = lerp2(Q.a, Q.b, 0.5), mid = put(lerp2(a, b, 0.5), null, d.id);
    for (const [r, m, side] of [[ra, a, P], [rb, b, Q]]) {
      const L = dist(side.a, side.b) || 1; let n = [-(side.b[1] - side.a[1]) / L, (side.b[0] - side.a[0]) / L]; if (!pointInPoly([m[0] + n[0] * 0.05, m[1] + n[1] * 0.05], r.corners)) n = [-n[0], -n[1]];
      const near = [...byRoom.get(r.id)], step = put([m[0] + n[0] * 0.3, m[1] + n[1] * 0.3], r.id); join(mid, step);
      const list = near.map((k) => [dist(nodes[k].p, nodes[step].p), k]).sort((x, y) => x[0] - y[0]);
      for (const [c, k] of list.slice(0, 5)) if (c < 0.6 || k === list[0][1]) join(step, k);
    }
  }
  return { nodes, links, byRoom };
}

export function nearest(nav, p, roomId) {
  let best = -1, d = Infinity;
  for (const k of nav.byRoom.get(roomId) || []) { const e = dist(nav.nodes[k].p, p); if (e < d) { d = e; best = k; } }
  return best;
}

/** Walking distance from every point to `from`, and the next point on the way there. */
export function field(nav, from) {
  const n = nav.nodes.length, cost = new Float64Array(n).fill(Infinity), d = new Float64Array(n).fill(Infinity), next = new Int32Array(n).fill(-1), heap = [[0, from]];
  if (from < 0) return { d, next };
  cost[from] = d[from] = 0;
  while (heap.length) {
    const [c, k] = heap[0], last = heap.pop();
    if (heap.length) { let i = 0; for (;;) { let j = i * 2 + 1; if (j >= heap.length) break; if (j + 1 < heap.length && heap[j + 1][0] < heap[j][0]) j++; if (heap[j][0] >= last[0]) break; heap[i] = heap[j]; i = j; } heap[i] = last; }
    if (c > cost[k]) continue;
    for (const [o, w, real] of nav.links[k]) {
      const e = c + w; if (e >= cost[o]) continue;
      cost[o] = e; d[o] = d[k] + real; next[o] = k;
      let i = heap.push([e, o]) - 1; while (i > 0) { const j = (i - 1) >> 1; if (heap[j][0] <= heap[i][0]) break; [heap[i], heap[j]] = [heap[j], heap[i]]; i = j; }
    }
  }
  return { d, next };
}

/** True when nothing but air is between two floor points: no wall, no shut door. */
export function clearLine(walls, p, q) {
  const side = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  return !walls.some(([a, b]) => side(p, q, a) * side(p, q, b) < 0 && side(a, b, p) * side(a, b, q) < 0);
}
export const toSegment = (p, [a, b]) => closestOnSegment(p, a, b).d;
