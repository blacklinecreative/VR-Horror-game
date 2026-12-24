// Decides what the monster does and when something frightening happens. Pure logic in the house frame, so it can be tested
// without a headset. The rules that keep the player safe live here:
//  - it only moves while nobody looks at it, never faster than a slow walk, and only through doorways;
//  - nothing sudden happens unless the player is at least 1 m from every wall, piece of furniture and hazard, and not in a doorway.
import { add, dist, lerp2 } from './geom.js';
import { roomById, wallPieces } from './house.js';
import { buildNav, clearLine, field, nearest, toSegment } from './paths.js';
import { portalsOf } from './sight.js';
import { clearance, safetyShape } from './safety.js';

export const SAFE = 1, PACE = [0.45, 0.85]; // metres; metres per second at the start and once tension is full
const VIEW = 58, RAD = Math.PI / 180, HURT = 34, CLOSE = 1.1, WAIT = 2.2;
const between = (a, b, t) => a + (b - a) * t;

export class Director {
  constructor(house, random = Math.random, nav = buildNav(house)) {
    this.house = house; this.random = random; this.nav = nav; this.shape = safetyShape(house); this.portals = portalsOf(house);
    this.openings = this.portals.flatMap((o) => Object.values(o.side));
    this.reset();
  }

  reset() {
    this.time = 0; this.health = 100; this.hurtAt = -99; this.mode = 'away'; this.wait = 18; this.monster = null; this.prop = null; this.dark = 0; this.dead = false; this.leaks = this.pages = 0;
    this.nextScare = 40 + this.random() * 25; this.nextNoise = 5; this.nextShadow = 22 + this.random() * 15; this.nextField = 0; this.lastRoom = null; this.burn = this.freeze = this.patience = this.breath = this.stride = 0; this.map = null; this.scares = 0; this.last = null;
  }
  get tension() { return Math.min(1, this.time / 600 + this.leaks * 0.08 + this.pages * 0.07); }

  /** How long it stands right behind the player before it strikes. */
  get limit() { return between(6, 3.5, this.tension); }

  safeSpot(p) {
    const c = clearance(this.shape, p);
    return !c.outside && c.d >= SAFE && c.hazard >= SAFE && !this.openings.some((o) => toSegment(p, o) < SAFE);
  }
  clear(p, q) { return clearLine(this.shape.walls, p, q); }
  /** Degrees between where someone looks and a person-sized thing standing at q. */
  angle(p, y, look, q, heights = [0.2, 1, 1.75]) {
    const x = q[0] - p[0], z = q[1] - p[1];
    return Math.min(...heights.map((h) => { const v = [x, h - y, z]; return Math.acos(Math.max(-1, Math.min(1, (v[0] * look[0] + v[1] * look[1] + v[2] * look[2]) / (Math.hypot(...v) || 1)))); })) / RAD;
  }
  open(p, q) { // any part of a body about 50 cm wide
    const d = dist(p, q) || 1, s = [-(q[1] - p[1]) / d * 0.25, (q[0] - p[0]) / d * 0.25]; return [0, 1, -1].some((k) => this.clear(p, add(q, s, k)));
  }
  sees(e, q) { return this.angle(e.p, e.y, e.look, q) < VIEW && this.open(e.p, q); }
  lights(e, q) { const t = e.torch; return !!t && dist(t.p, q) < 8 && this.angle(t.p, t.y, t.dir, q) < 24 && this.open(t.p, q); }

  /** Where a sound seems to come from: straight from its source, or round the last corner on the way here. */
  heard(e, q, node) {
    if (this.clear(e.p, q)) return { p: q, d: dist(e.p, q), doors: 0 };
    let k = node, doors = 0; const d = this.map.d[node];
    for (let i = 0; i < 2000 && k >= 0; i++) { const n = this.nav.nodes[k]; if (n.door) doors++; if (this.clear(e.p, n.p)) return { p: n.p, d, doors }; k = this.map.next[k]; }
    return { p: q, d: Number.isFinite(d) ? d : dist(e.p, q) * 1.5, doors: doors + 1 };
  }

  /**
   * One step. e = { p: [x, z], y: eye height, look: [x, y, z], room: id, torch: null | { p, y, dir } }.
   * Returns what happened, for the sounds, lights and vibration.
   */
  update(dt, e) {
    const out = []; if (this.dead || !e.room) return out;
    this.time += dt; this.dark = Math.max(0, this.dark - dt); this.safe = this.safeSpot(e.p);
    if (this.time >= this.nextField || !this.map || this.lastRoom !== e.room) { this.nextField = this.time + 0.4; this.home = nearest(this.nav, e.p, e.room); this.map = field(this.nav, this.home); }
    if (this.lastRoom && this.lastRoom !== e.room) { const o = this.portals.find((k) => k.side[e.room] && k.side[this.lastRoom]); if (o && this.time > (this.creaked || 0)) { this.creaked = this.time + 5; out.push({ type: 'creak', p: lerp2(...o.side[e.room], 0.5) }); } }
    this.lastRoom = e.room;
    if (this.mode === 'away') this.away(dt, e, out); else if (this.mode === 'stalk') this.stalk(dt, e, out); else if ((this.left -= dt) <= 0) this.vanish(out, this.pause());
    this.surroundings(e, out);
    if (this.time - this.hurtAt > 30 && this.health < 100) this.health = Math.min(100, this.health + dt * 0.2);
    return out;
  }

  /** Seconds before it comes back. */
  pause() { return (between(34, 16, this.tension) + this.random() * 14) * Math.max(0.55, 1 - 0.15 * this.leaks); }
  /** Something climbed out of a vent at this point. If the player is watching, it turns up a little later from somewhere else. */
  arrive(k, e) {
    if (this.mode !== 'away' || this.prop) return; const p = this.nav.nodes[k].p, d = dist(p, e.p);
    if (d > 2.6 && Number.isFinite(this.map.d[k]) && !this.sees(e, p)) this.enter(k, e); else this.wait = Math.min(this.wait, 4);
  }
  enter(k, e) { const p = [...this.nav.nodes[k].p]; this.monster = { p, node: k, to: -1, pose: 'stand', dir: [e.p[0] - p[0], e.p[1] - p[1]] }; this.mode = 'stalk'; this.breath = this.time + 1; this.patience = 0; }
  vanish(out, wait) { const m = this.monster || this.prop; this.mode = 'away'; this.wait = wait; this.monster = this.prop = null; this.dark = 0.5; this.burn = this.freeze = this.patience = 0; this.nextScare = Math.max(this.nextScare, this.time + 12); out.push({ type: 'vanish', p: m?.p }); }

  away(dt, e, out) {
    this.wait -= dt;
    if (this.prop) return this.armed(e, out);
    if (this.wait > 0 && this.time > this.nextScare && this.safe && this.arm(e)) return;
    if (this.wait > 0) return;
    // Comes in somewhere that cannot be seen from here, preferably another room
    const all = this.nav.nodes.map((n, k) => k).filter((k) => this.nav.nodes[k].room && Number.isFinite(this.map.d[k])), hidden = all.filter((k) => this.map.d[k] > 3.5 && !this.open(e.p, this.nav.nodes[k].p));
    const list = hidden.length ? hidden : all.filter((k) => this.map.d[k] > 2.6 && this.angle(e.p, e.y, e.look, this.nav.nodes[k].p) > 80);
    if (!list.length) { this.wait = 2; return; }
    this.enter(list[Math.floor(this.random() * list.length)], e);
  }

  stalk(dt, e, out) {
    const m = this.monster, d = dist(e.p, m.p), open = this.open(e.p, m.p), near = open ? d : Math.max(d, this.map.d[m.node]), seen = this.sees(e, m.p), lit = this.lights(e, m.p); m.seen = seen || lit;
    if (d < 0.7) { if (this.safe) return this.hit(out, 'reach'); this.hurt(8); return this.vanish(out, this.pause()); } // the player walked into it
    if (lit) { this.freeze = 2; this.burn += dt; if (this.burn > 4) { out.push({ type: 'flee', p: m.p }); return this.vanish(out, this.pause() + 10); } } else { this.freeze -= dt; this.burn = Math.max(0, this.burn - dt * 0.5); }
    if (seen) {
      this.patience = 0;
      if (this.safe && open && d < 1.7 && this.angle(e.p, e.y, e.look, m.p, [1, 1.6]) < 32) { m.pose = 'reach'; this.mode = 'scare'; this.left = 1.1; this.scares++; out.push({ type: 'scare', kind: 'monster', p: m.p }); }
      return;
    }
    if (lit || this.freeze > 0) return;
    const hold = this.safe ? CLOSE : WAIT, pace = between(...PACE, this.tension) * dt;
    if (near > hold + 0.05) this.step(m, Math.min(pace, near - hold), e, out, 1);
    else if (near < hold - 0.3) this.step(m, pace, e, out, -1);
    else if (this.safe) { this.patience += dt; if (this.patience > this.limit) return this.hit(out); }
    else { m.took = (m.took || 0) + 2 * dt; this.hurt(2 * dt); if (m.took > 14) return this.vanish(out, this.pause()); if (this.time > (this.drained || 0)) { this.drained = this.time + 1.6; out.push({ type: 'drain', p: m.p }); } } // near a wall it only drains, without a fright
    if (this.time > this.breath && near < 8) { this.breath = this.time + (near < 2.6 ? 2.6 : 3.6); out.push({ type: 'breath', ...this.heard(e, m.p, m.node) }); }
  }

  /** Walk along the path, towards the player or away again. */
  step(m, far, e, out, way) {
    const before = [...m.p];
    for (let i = 0; i < 4 && far > 1e-4; i++) {
      if (m.to < 0 || m.way !== way) {
        m.way = way;
        if (way > 0) m.to = this.map.next[m.node];
        else { let best = this.map.d[m.node] + 0.02; m.to = -1; for (const [k] of this.nav.links[m.node]) if (this.map.d[k] > best && dist(this.nav.nodes[k].p, e.p) > dist(m.p, e.p) - 0.05) { best = this.map.d[k]; m.to = k; } }
        if (m.to < 0) break;
      }
      const q = this.nav.nodes[m.to].p, L = dist(m.p, q);
      if (L <= far) { m.p = [...q]; m.node = m.to; m.to = -1; far -= L; } else { m.p = lerp2(m.p, q, far / L); far = 0; }
    }
    const went = dist(before, m.p); if (!went) return;
    m.dir = [e.p[0] - m.p[0], e.p[1] - m.p[1]]; this.stride += went; m.walked = (m.walked || 0) + went;
    if (this.stride > 0.62) { this.stride = 0; out.push({ type: 'step', ...this.heard(e, m.p, m.node) }); }
    const d = dist(m.p, e.p), door = this.openings.some((o) => toSegment(m.p, o) < 0.35);
    if (d < 1.6) m.pose = this.safe ? 'reach' : 'stand'; else if (door) m.pose = 'peek'; else if (m.walked > 0.7) { m.walked = 0; m.pose = m.pose === 'step' ? 'stand' : 'step'; }
  }

  hurt(n) { this.health = Math.max(0, this.health - n); this.hurtAt = this.time; if (this.health <= 0) this.dead = true; }
  hit(out) { const p = this.monster.p; this.hurt(HURT); this.scares++; out.push({ type: 'hit', p, dead: this.dead }); this.vanish(out, this.pause() + 6); }

  // ---------- frights that wait for the player to turn their head ----------

  arm(e) {
    const behind = (q) => this.angle(e.p, e.y, e.look, q) > 78 && this.open(e.p, q), list = [];
    for (const o of this.portals) if (o.side[e.room]) {
      const other = o.rooms.find((k) => k !== e.room), q = lerp2(lerp2(...o.side[e.room], 0.5), lerp2(...o.side[other], 0.5), 0.5), d = dist(e.p, q);
      if (d > 1.6 && d < 6 && behind(q)) list.push({ kind: 'door', pose: 'peek', p: q });
    }
    const H = roomById(this.house, e.room).height;
    if (H >= 2.2) for (const k of this.nav.byRoom.get(e.room)) { const n = this.nav.nodes[k], d = dist(e.p, n.p); if (n.cost === 1 && d > 1.5 && d < 2.8 && behind(n.p)) list.push({ kind: 'hang', pose: 'hang', p: n.p }); }
    const kinds = [...new Set(list.map((k) => k.kind))]; if (!kinds.length) { this.nextScare = this.time + 1.5; return false; }
    const kind = kinds.length > 1 && this.last ? kinds.find((k) => k !== this.last) : kinds[Math.floor(this.random() * kinds.length)], some = list.filter((k) => k.kind === kind), c = some[Math.floor(this.random() * some.length)];
    this.prop = { ...c, dir: [e.p[0] - c.p[0], e.p[1] - c.p[1]], height: H, since: this.time, sprung: false }; return true;
  }

  armed(e, out) {
    const t = this.prop, a = this.angle(e.p, e.y, e.look, t.p, t.kind === 'hang' ? [1.2, 1.8] : [1, 1.6]), d = dist(e.p, t.p);
    if (!t.sprung && (!this.safe || d < 1.3 || d > 6.5 || !this.open(e.p, t.p) || (this.time - t.since > 25 && a > VIEW))) { this.prop = null; this.nextScare = this.time + 15; return; } // nobody saw it
    if (a > 26) return;
    t.sprung = true; this.last = t.kind; this.scares++; this.mode = 'scare'; this.left = t.kind === 'hang' ? 2.6 : 1.3; this.nextScare = this.time + between(85, 45, this.tension) + this.random() * 40;
    out.push({ type: 'scare', kind: t.kind, p: t.p });
  }

  // ---------- quieter things ----------

  surroundings(e, out) {
    const pick = (l) => l[Math.floor(this.random() * l.length)];
    if (this.time > this.nextNoise) {
      this.nextNoise = this.time + between(13, 6, this.tension) + this.random() * 9;
      const away = this.nav.nodes.map((n, k) => k).filter((k) => this.nav.nodes[k].room && this.nav.nodes[k].room !== e.room && Number.isFinite(this.map.d[k])), k = away.length ? pick(away) : this.home; if (k >= 0) out.push({ type: 'noise', name: pick(['drip', 'drip', 'knock', 'clang', 'scrape', 'creak', 'moan', 'whisper', 'steps']), room: this.nav.nodes[k].room, ...this.heard(e, this.nav.nodes[k].p, k) });
    }
    if (this.time > this.nextShadow) {
      this.nextShadow = this.time + between(50, 26, this.tension) + this.random() * 25;
      const walls = wallPieces(this.house, roomById(this.house, e.room)).flatMap((w) => w.solid).filter(([a, b]) => { const m = lerp2(a, b, 0.5); return dist(a, b) > 1.1 && dist(m, e.p) > 1.2 && this.angle(e.p, e.y, e.look, m, [1.2]) < 45; });
      if (walls.length) { const [a, b] = this.random() < 0.5 ? pick(walls) : [...pick(walls)].reverse(), L = dist(a, b), w = Math.min(2.2, L - 0.5), s = 0.25 + this.random() * (L - 0.5 - w); out.push({ type: 'shadow', a: lerp2(a, b, s / L), b: lerp2(a, b, (s + w) / L), to: e.p }); }
    }
  }
}
