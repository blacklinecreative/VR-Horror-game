// Where things stand in the museum: on free pieces of wall, on real tables, or on stands near the walls. Every place can be reached
// from open floor, clear of laser lines and doorways, and as far from the last one as the home allows.
import { boundingBox, closestOnSegment, dist, distToOutline, pointInPoly } from './geom.js';
import { wallPieces } from './house.js';

const TABLES = ['table', 'dresser', 'other', 'bench'];
export class Places {
  constructor(S, random = Math.random) { this.S = S; this.random = random; this.clear(); }
  /** Forgets everything but the lift. */
  clear() { this.used = []; this.last = null; this.lines = []; if (this.lift) this.used.push(this.lift); }
  get nav() { return this.S.nav; }
  roomsWith() { const { nav } = this; return this.S.house.rooms.filter((r) => (nav.byRoom.get(r.id) || []).length > 3); }
  busy(room) { return this.used.some((u) => u.room === room && !u.done); }
  /** Rooms, best one first: not here, not where the last thing was. */
  order(avoidHere = true) { return this.roomsWith().map((r) => [r.id, (r.id === this.S.room && avoidHere ? 2 : 0) + (r.id === this.last ? 1.5 : 0) + this.used.filter((u) => u.room === r.id).length * 0.35 + this.random()]).sort((a, b) => a[1] - b[1]).map((x) => x[0]); }
  /** Which side of the lasers a point is on, compared with the player. */
  across(p) { return this.lines.filter((L) => { const s = (q) => Math.sign((L.b[0] - L.a[0]) * (q[1] - L.a[1]) - (L.b[1] - L.a[1]) * (q[0] - L.a[0])); return s(p) !== s(this.S.p); }).length; }
  free(p, room, apart = 0.75) { return !this.used.some((u) => u.room === room && dist(u.p, p) < apart) && !this.lines.some((L) => closestOnSegment(p, L.a, L.b).d < 0.36); }
  keep(spot) { this.used.push(spot); this.last = spot.room; return spot; }
  /** Open floor to stand on, about a metre away. */
  stand(room, p, n = null) { const { nav, S } = this; let best = null, score = Infinity; for (const k of nav.byRoom.get(room) || []) { const q = nav.nodes[k].p, d = dist(p, q); if (d < 0.45 || d > 1.5 || !S.open(q, n ? [p[0] + n[0] * 0.06, p[1] + n[1] * 0.06] : p) || (n && (q[0] - p[0]) * n[0] + (q[1] - p[1]) * n[1] < d * 0.5)) continue; const s = Math.abs(d - 0.95) + (nav.nodes[k].cost - 1) * 0.5 + (this.lines.some((L) => closestOnSegment(q, L.a, L.b).d < 0.35) ? 1.2 : 0); if (s < score) { score = s; best = q; } } return best; }

  /** A free piece of wall: { room, p, n, y, stand } or null. */
  wall({ y = 1.42, high = 1.15, rooms = this.order() } = {}) {
    const { nav } = this, P = this.S.halls.places; for (const loose of [false, true]) for (const room of rooms) { const list = [...P.pages.map((s) => ({ ...s, k: 0 })), ...P.vents.map((s) => ({ ...s, k: 0.4 }))].filter((s) => s.room === room && (s.top || 0) < high && this.free(s.p, room, loose ? 0.5 : 0.75)); if (!list.length) continue; list.sort((a, b) => a.k - b.k - (this.across(a.p) - this.across(b.p)) * 0.5 + (this.random() - 0.5) * 0.6); const s = list[0], q = this.stand(room, s.p, s.n) || nav.nodes[s.stand].p; return this.keep({ room, p: s.p, n: s.n, y, stand: q, kind: 'wall' }); } return null;
  }
  /** On top of real furniture, near an edge that can be walked up to. */
  top({ rooms = this.order() } = {}) {
    for (const room of rooms) for (const f of this.S.house.furniture.filter((k) => k.room === room && TABLES.includes(k.type) && k.height > 0.35 && k.height < 1.25).sort(() => this.random() - 0.5)) { const b = boundingBox(f.points), c = b.center, stand = this.standBy(room, f.points); if (!stand) continue; const d = dist(stand, c) || 1; let p = c; for (let k = 0; k < d; k += 0.04) { const q = [stand[0] + (c[0] - stand[0]) * k / d, stand[1] + (c[1] - stand[1]) * k / d]; if (pointInPoly(q, f.points) && distToOutline(q, f.points) > 0.15) { p = q; break; } } if (!pointInPoly(p, f.points) || distToOutline(p, f.points) < 0.07 || !this.free(p, room, 0.4) || dist(p, stand) > 1.3) continue; return this.keep({ room, p, y: f.height, stand, kind: 'top' }); } return null;
  }
  standBy(room, points) { const { nav } = this; let best = null, score = Infinity; for (const k of nav.byRoom.get(room) || []) { const q = nav.nodes[k].p, d = distToOutline(q, points); if (pointInPoly(q, points) || d > 0.9) continue; const s = d + (nav.nodes[k].cost - 1) * 0.3 + this.random() * 0.4 - this.across(q) * 0.3; if (s < score) { score = s; best = q; } } return best; }
  /** On the floor, near a wall when there is a choice. */
  floor({ rooms = this.order(), gap = 0.3, near = 0.95 } = {}) {
    const { S, nav } = this; for (const loose of [0, 1, 2]) for (const room of rooms) {
      const C = S.house.rooms.find((r) => r.id === room).corners, doors = wallPieces(S.house, S.house.rooms.find((r) => r.id === room)).flatMap((w) => w.openings.map((o) => [o.a, o.b])); let best = null, score = -Infinity;
      for (const k of nav.byRoom.get(room)) { const p = nav.nodes[k].p, d = dist(p, S.p); if (distToOutline(p, C) < gap * (1 - loose * 0.25) || (room === S.room && d < near * (1 - loose * 0.3)) || !this.free(p, room, 0.8 - loose * 0.25) || doors.some((o) => closestOnSegment(p, ...o).d < 0.75 - loose * 0.2)) continue; const s = (nav.nodes[k].cost === 2 ? 0.8 : 0) + Math.min(3, d) * 0.35 + this.across(p) * 0.9 + this.random() * 1.1; if (s > score) { score = s; best = p; } }
      if (best) return this.keep({ room, p: best, y: 0, stand: this.stand(room, best) || best, kind: 'floor' });
    }
    const [p] = S.spots(1, { gap: 0.25, min: 0.7 }); return this.keep({ room: S.room, p, y: 0, stand: this.stand(S.room, p) || S.p, kind: 'floor' });
  }
  /** A stretch of bare wall wide enough for lift doors, or a place on the floor. */
  door() {
    const { S } = this; const all = []; for (const s of [...S.halls.places.vents, ...S.halls.places.pages]) { if (s.top) continue; const w = wallPieces(S.house, S.house.rooms.find((r) => r.id === s.room)).flatMap((k) => k.solid).find(([a, b]) => closestOnSegment(s.p, a, b).d < 0.02); if (!w || Math.min(dist(w[0], s.p), dist(w[1], s.p)) < 0.54) continue; const stand = this.stand(s.room, s.p, s.n); if (stand) all.push({ room: s.room, p: s.p, n: s.n, y: 0, stand, kind: 'wall', score: Math.min(5, dist(s.p, S.p)) + this.random() }); }
    all.sort((a, b) => b.score - a.score); this.lift = all[0] || this.floor({ gap: 0.35 }); if (all[0]) this.keep(this.lift); return this.lift;
  }
}
