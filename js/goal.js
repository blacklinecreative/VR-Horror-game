// What the player has to do: follow a trail of files to the key, and nail rattling vents shut before something climbs through. Pure logic, no three.js.
import { dist } from './geom.js';
import { roomById } from './house.js';
import { FAR } from './places.js';

export const SEAL = 3, GRAB = 1.2, READ = 0.8, RANGE = FAR + 0.3; // seconds of aiming; metres
const between = (a, b, t) => a + (b - a) * t;

const STORY = [
  'ADMISSION, PATIENT 217\nArrived calm. Says this building is a house, and that the house is theirs. Knows where every wall is with the lights off.\nWe have stopped correcting them.',
  'NIGHT LOG\n217 will not blink. Says there is something in the west wing that only walks when nobody is looking at it.\nTwo nurses have asked to be moved. The third did not come in.',
  'MAINTENANCE\nNailed the vents shut at midnight, all of them. By one the nails were out again, laid on the floor in a neat row.\nI could hear it breathing in the pipes.',
];

export const FILES = STORY.length + 1;

export class Goal {
  constructor(house, places, director, random = Math.random) {
    this.house = house; this.director = director; this.random = random; this.places = places;
    this.vents = places.vents.map((v) => ({ ...v, state: 'shut', done: 0, rest: 0 })); this.page = this.key = null; this.used = [];
    this.active = null; this.next = 30 + random() * 12; this.time = 0; this.sealed = 0; this.read = 0; this.won = false; this.placed = false; this.rustle = 5; this.focus = null; this.jingle = 6; this.last = null;
  }
  pick(l) { return l[Math.floor(this.random() * l.length)]; }

  /** One hiding place at a time, always in another room when there is one, and rather where nothing was found before. */
  hide(list, e) {
    const reach = list.filter((s) => Number.isFinite(this.director.map.d[s.stand]) && !this.used.includes(s)), away = reach.filter((s) => s.room !== e.room), far = away.length ? away : reach.filter((s) => dist(s.p, e.p) > 1.5), some = far.length ? far : reach, all = some.some((s) => s.item) ? some.filter((s) => s.item) : some; // the key prefers furniture
    if (!all.length) return null;
    const count = (id) => this.used.filter((u) => u.room === id).length, rooms = [...new Set(all.map((k) => k.room))], least = Math.min(...rooms.map(count)), room = this.pick(rooms.filter((id) => count(id) === least)), here = all.filter((k) => k.room === room), item = this.pick([...new Set(here.map((k) => k.item))]), s = this.pick(here.filter((k) => k.item === item));
    this.used.push(s); return s;
  }
  /** Files lead to files, the last one to the key. */
  trail(e) {
    this.page = this.read < FILES ? this.hide(this.places.pages, e) : null; if (this.page) { this.page = { ...this.page, done: 0 }; return; }
    let k = this.hide(this.places.keys, e);
    if (!k) { // a very cramped home: anywhere that can be walked to, so a round can always be finished
      const { nodes } = this.places.nav, d = this.director.map.d; let far = -1; nodes.forEach((n, i) => { if (n.room && Number.isFinite(d[i]) && (far < 0 || d[i] > d[far])) far = i; });
      if (far >= 0) k = { room: nodes[far].room, p: nodes[far].p, y: 0.012, stand: far, item: null, type: null };
    }
    if (k) this.key = { ...k, done: 0, turn: this.random() * 6.28 };
  }
  story(n) {
    if (n < FILES - 1 && !this.key) return STORY[n];
    const k = this.key, room = k && roomById(this.house, k.room)?.name; if (!k) return STORY[0];
    return `TO WHOEVER GETS MY BED NEXT\nThe warden dropped the key and never came back for it. It is on the floor${k.type ? ` beside ${k.type === 'other' ? 'something big' : `the ${k.type}`}` : ''}.\nLook in: ${room}\nDo not run. Keep your eyes open.\n217`;
  }

  /** Within reach, in plain view, and pointed at. */
  aimed(e, t, size) {
    if (!e.aim || e.room !== t.room || dist(e.p, t.p) > RANGE || !this.director.clear(e.p, t.n ? [t.p[0] + t.n[0] * 0.05, t.p[1] + t.n[1] * 0.05] : t.p)) return false;
    const v = [t.p[0] - e.aim.p[0], t.y - e.aim.y, t.p[1] - e.aim.p[1]], d = e.aim.dir, k = v[0] * d[0] + v[1] * d[1] + v[2] * d[2];
    return k > 0 && Math.hypot(v[0] - d[0] * k, v[1] - d[1] * k, v[2] - d[2] * k) < size;
  }

  /** Aiming fills it up, looking away lets it slip back. One thing at a time. True once it is full. */
  hold(t, need, size, dt, e) {
    if (this.focus || !this.aimed(e, t, size)) { t.done = Math.max(0, t.done - dt * 0.6); return false; }
    t.done = t.done + dt > need - 1e-6 ? need : t.done + dt; this.focus = { target: t, part: t.done / need }; return t.done === need;
  }

  /** One step; same `e` as the director, plus aim: null | { p, y, dir }. */
  update(dt, e) {
    const out = [], D = this.director; if (this.won || D.dead || !e.room || !D.map) return out;
    if (!this.placed) { this.placed = true; this.trail(e); }
    this.time += dt; this.focus = null;
    if (this.key) {
      if (this.hold(this.key, GRAB, 0.24, dt, e)) { this.won = true; out.push({ type: 'key', p: this.key.p }); return out; }
      if ((this.jingle -= dt) <= 0) { this.jingle = 7 + this.random() * 5; if (e.room === this.key.room) out.push({ type: 'jingle', ...D.heard(e, this.key.p, this.key.stand) }); }
    }
    if (this.page) {
      const p = this.page;
      if (this.hold(p, READ, 0.26, dt, e)) { const n = this.read++; D.pages = this.read; this.trail(e); out.push({ type: 'page', p: p.p, y: p.y, text: this.story(n), n: this.read, of: FILES }); }
      else if ((this.rustle -= dt) <= 0) { this.rustle = 8 + this.random() * 5; if (e.room === p.room) out.push({ type: 'rustle', y: p.y, ...D.heard(e, p.p, p.stand) }); }
    }
    this.air(dt, e, out); return out;
  }

  /** The vents. */
  air(dt, e, out) {
    const D = this.director, a = this.active;
    for (const v of this.vents) {
      v.rest = Math.max(0, v.rest - dt); if (v.state !== 'loud' && v.state !== 'open') continue;
      const nails = Math.floor(v.done), shut = this.hold(v, SEAL, 0.34, dt, e);
      if (Math.floor(v.done) > nails) out.push({ type: 'nail', p: v.p, y: v.y, n: Math.floor(v.done) }); // three nails, one a second
      if (shut) {
        const close = v.state === 'loud' && v.left < 6; if (v.state === 'open') D.leaks--; v.state = 'nailed'; v.done = SEAL; v.rest = 70; this.sealed++; D.wait += 6; if (v === this.active) { this.active = null; this.next = this.time + between(30, 14, D.tension) + this.random() * 8; }
        out.push({ type: 'sealed', p: v.p, y: v.y, close });
      }
    }
    if (a && a === this.active) {
      a.left -= dt; const here = e.room === a.room;
      if ((this.shake = (this.shake || 0) - dt) <= 0) { this.shake = between(1.1, 2.4, Math.max(0, a.left / a.total)) + this.random() * 0.4; out.push({ type: 'rattle', y: a.y, here, late: a.left < 8, ...D.heard(e, a.p, a.stand) }); }
      // Bursting open is sudden, so with the player in the room it waits until they stand clear of everything
      if (a.left <= 0 && this.focus?.target !== a && (!here || D.safe)) { a.state = 'open'; a.done = 0; this.active = null; D.leaks++; this.next = this.time + between(40, 22, D.tension); out.push({ type: 'burst', y: a.y, here, room: a.room, ...D.heard(e, a.p, a.stand) }); D.arrive(a.stand, e); }
    } else if (!this.active && this.time > this.next) {
      const free = this.vents.filter((v) => v.state !== 'open' && !v.rest && Number.isFinite(D.map.d[v.stand])), other = free.filter((v) => v !== this.last), list = other.length ? other : free;
      if (!list.length) { this.next = this.time + 5; return; }
      const v = this.active = this.last = this.pick(list); // enough time to walk there slowly, whatever the size of the house
      v.state = 'loud'; v.done = 0; v.total = v.left = Math.max(between(50, 32, D.tension), D.map.d[v.stand] / 0.5 + 20); this.shake = 0; out.push({ type: 'alarm', room: v.room, first: !this.warned }); this.warned = true;
    }
  }
}
