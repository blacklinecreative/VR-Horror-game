// A set of rooms laid over the real ones. Only what could be seen is drawn, and a room that is out of sight can quietly be
// rebuilt as somewhere else. The asylum, the palace and the museum each say what a room looks like (`make`).
import * as THREE from 'three';
import { roomById } from './house.js';
import { placesOf } from './places.js';
import { facing as inFront, portalsOf, sightLines } from './sight.js';

export class RoomSet {
  constructor() { this.root = new THREE.Group(); this.rooms = new Map(); this.key = null; this.shifting = true; this.shifts = 0; this.job = null; this.nextSight = 0; this.sight = new Map(); }

  /** Rebuilds only when something visible changed, so saving an anchor does not cause a hitch. */
  build(house) {
    const key = JSON.stringify([house.rooms.map(({ anchor, ref, ...r }) => r), house.doorways, house.furniture, house.hazards]);
    if (key === this.key) return;
    this.key = null; // only counts as built once every room has worked
    this.dropJob(); for (const e of this.rooms.values()) this.drop(e.group);
    this.rooms.clear(); this.house = house; this.portals = portalsOf(house); this.places = placesOf(house); this.nextSight = 0; this.sight = new Map();
    for (const room of house.rooms) { let step; const work = this.make(room, this.lookFor(room), 0); do step = work.next(); while (!step.done); this.root.add(step.value.group); this.rooms.set(room.id, step.value); }
    this.key = key;
  }
  drop(group) { group.traverse((o) => o.geometry?.dispose()); this.root.remove(group); }
  dropJob() { if (this.job?.entry) this.drop(this.job.entry.group); this.job = null; }

  /** `eye`: { p: [x, z], dir: [x, z], level: looking roughly straight ahead }, all in the house frame. */
  watch(seconds, roomId, eye) {
    if (seconds >= this.nextSight || !this.sight.has(roomId)) { this.nextSight = seconds + 0.08; this.sight = sightLines(this.portals, eye.p, roomId); }
    for (const [id, e] of this.rooms) {
      const lines = this.sight.get(id); e.group.visible = !!lines;
      if (lines && (!eye.level || inFront(lines, eye.dir))) { e.met = true; e.last = seconds; }
    }
  }
  hidden(id, seconds, wait) { return seconds - this.rooms.get(id).last > wait; }

  /** Rooms that have been seen and are now completely out of view quietly become somewhere else. */
  shift(seconds) {
    const job = this.job;
    if (!job) {
      if (!this.shifting) return;
      for (const [id, e] of this.rooms) {
        if ((!e.met && !this.urgent) || !this.hidden(id, seconds, 0.8)) continue; const look = this.nextLook(id, e); if (!look) continue;
        this.job = { id, work: this.make(roomById(this.house, id), look, e.turn + 1 + Math.floor(Math.random() * 1e6)), warm: 0 }; return;
      }
      return;
    }
    if (!job.entry) {
      try { for (const end = performance.now() + 1; performance.now() < end;) { const s = job.work.next(); if (s.done) { job.entry = s.value; job.entry.group.children.forEach((m) => { m.visible = false; }); this.root.add(job.entry.group); break; } } }
      catch (e) { console.error('A room could not change:', e); this.rooms.get(job.id).met = false; this.dropJob(); }
      return;
    }
    // Send it to the graphics chip one piece per frame, drawing nothing.
    const list = job.entry.group.children, before = list[job.warm - 1];
    if (before) { before.geometry.setDrawRange(0, Infinity); before.frustumCulled = true; before.visible = false; }
    if (job.warm < list.length) { const m = list[job.warm++]; m.geometry.setDrawRange(0, 0); m.frustumCulled = false; m.visible = true; return; }
    if (job.warm === list.length) job.warm++;
    if (!this.hidden(job.id, seconds, 0.4)) return; // back in view: wait until nobody is looking
    const old = this.rooms.get(job.id); list.forEach((m) => { m.visible = true; }); job.entry.group.visible = old.group.visible; job.entry.last = old.last;
    this.drop(old.group); this.rooms.set(job.id, job.entry); this.job = null; this.shifts++;
    if (this.lampRoom === job.id) this.lampRoom = null;
  }
  look(seconds, roomId, eye) { if (this.rooms.has(roomId)) { this.watch(seconds, roomId, eye); this.shift(seconds); } }
}
