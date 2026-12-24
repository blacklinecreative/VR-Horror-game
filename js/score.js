// Music and atmosphere for the asylum: decides what should be heard from what the monster is doing. Silence is part of it.
import { dist } from './geom.js';

const clamp = (v) => Math.max(0, Math.min(1, v)), ease = (v) => { const t = clamp(v); return t * t * (3 - 2 * t); };
/** What each kind of room sounds like. Second number: how loud. `lamp`: comes from the lamp. */
export const ROOMS = {
  corridor: [['buzz', 0.55, 'lamp'], ['wind', 0.1]], operating: [['buzz', 0.7, 'lamp']], morgue: [['fridge', 0.8]], boiler: [['boiler', 0.95]], ward: [['wind', 0.5]], cell: [['wind', 0.28]], office: [['static', 0.5, 'low'], ['buzz', 0.2, 'lamp']], nursery: [['wind', 0.3]],
};
/** What can be heard from each kind of room when nobody is in it. */
export const FAR = {
  corridor: ['steps', 'slam', 'creak', 'drip', 'steps'], operating: ['drip', 'clang', 'scrape', 'cry'], morgue: ['drip', 'clang', 'scrape', 'whisper'], boiler: ['pipes', 'clang', 'pipes', 'knock'], ward: ['cry', 'moan', 'whisper', 'creak'], cell: ['moan', 'knock', 'giggle', 'whisper'], office: ['steps', 'knock', 'page', 'creak'], nursery: ['giggle', 'hum', 'hum', 'creak'],
};
const ALL = ['bed', 'hunt', 'dread', 'close', 'boiler', 'fridge', 'buzz', 'wind', 'static', 'musicbox', 'musicbox2'];

/** How loud each piece of music should be. Pure, so it can be tested. s = { mode, armed, d, sight, tension, key, calm, quiet } */
export function mix(s) {
  if (s.quiet > 0) return { bed: 0, hunt: 0, dread: 0, close: 0 }; // right after a fright: nothing at all
  if (s.armed) return { bed: 0.1, hunt: 0, dread: 0, close: 0 };   // something waits behind the player: the music holds its breath
  const stalk = s.mode === 'stalk', by = stalk ? ease((9 - s.d) / 6.5) : 0, near = stalk ? ease((3.4 - s.d) / 2) : 0;
  const k = s.voice ? 0.4 : 1; // room for whoever is speaking
  return { bed: k * (s.key ? 0.2 : 0.42 + 0.14 * s.tension) * (1 - 0.6 * near), hunt: s.key ? 0.4 * k : 0, dread: stalk ? 0.08 + 0.3 * by : 0, close: 0.42 * near };
}

export class Score {
  constructor(sound, random = Math.random) { this.sound = sound; this.random = random; this.reset(); }
  reset() { this.quiet = 0; this.time = 0; this.was = 'away'; this.swellAt = 8; this.voiceAt = 55 + this.random() * 25; this.box = null; this.room = null; this.rise?.stop(0.1); this.long?.stop(0.1); this.rise = this.long = null; this.spoke = -99; }

  /** The worst has just happened: a moment of dead silence before anything comes back. */
  shock(seconds = 3.2) { this.quiet = seconds; this.rise?.stop(0.05); this.long?.stop(0.25); this.rise = this.long = null; this.swellAt = this.time + 25; }
  /** A long rising sound, but never too often. */
  swell(gain = 0.5) { if (this.time < this.swellAt) return; this.swellAt = this.time + 40; this.long = this.sound.play('swell', null, { gain }) || null; }
  far(look) { const l = FAR[look]; return l ? l[Math.floor(this.random() * l.length)] : null; }

  /** o = { d: director, e: player, look: kind of room, lamp: its place, key: is the key out, at(p, y): place in headset space } */
  update(dt, o) {
    const { sound } = this, { d, e } = o, m = d.monster, stalk = d.mode === 'stalk' && m; this.time += dt; this.quiet = Math.max(0, this.quiet - dt);
    const far = stalk ? (d.open(e.p, m.p) ? dist(e.p, m.p) : Math.max(dist(e.p, m.p), d.map.d[m.node])) : 99, armed = !!d.prop && !d.prop.sprung, M = this.now = mix({ mode: d.mode, armed, d: far, tension: d.tension, key: o.key, quiet: this.quiet, voice: this.time - this.spoke < 9 });
    const lag = this.quiet > 0 || armed ? 0.35 : stalk && far < 3.4 ? 1.2 : 4; for (const k of ['bed', 'hunt', 'dread', 'close']) sound.layer(k, M[k], { lag });
    if (stalk && this.was !== 'stalk') this.swell(0.45); this.was = d.mode;
    // Right behind the player and about to strike: a sound that builds up to exactly that moment, and dies the instant they turn round
    const left = d.limit - d.patience; if (stalk && d.patience > 0.25) this.rise = this.rise || sound.play('rise', null, { gain: 0.5, from: Math.max(0, 7.7 - left), must: true }) || null; else if (this.rise) { this.rise.stop(0.25); this.rise = null; }
    this.rooms(o, stalk ? far : 99, armed); this.voices(o, stalk, armed);
  }

  rooms(o, far, armed) {
    const { sound } = this, hold = this.quiet > 0 ? 0.25 : armed ? 0.45 : 1, on = {}; for (const [n, g, from] of ROOMS[o.look] || []) on[n] = { gain: g * hold, at: from === 'lamp' ? o.lamp : from === 'low' ? o.at(o.corner || o.e.p, 0.8) : null };
    // A music box somewhere in the nursery. It stops when something comes close.
    if (o.look === 'nursery' && this.room !== o.room) this.box = { p: o.corner || o.e.p, name: this.random() < 0.5 ? 'musicbox' : 'musicbox2' }; this.room = o.room;
    if (this.box) { const here = o.look === 'nursery', g = armed || this.quiet > 0 || far < 5 ? 0 : here ? 0.75 : 0.14; on[this.box.name] = { gain: g, at: o.at(this.box.p, 0.9), lag: g ? 3 : 0.3 }; }
    for (const n of ALL.slice(4)) { const k = on[n]; sound.layer(n, k ? k.gain : 0, { at: k?.at, lag: k?.lag ?? 1.5 }); }
  }

  /** Now and then somebody speaks right behind the player. Only while nothing else goes on, and only where a start is harmless. */
  voices({ d, e, at }, stalk, armed) {
    if (this.time < this.voiceAt) return; if (stalk || armed || this.quiet > 0 || d.mode !== 'away' || !d.safe) { this.voiceAt = this.time + 2; return; }
    this.voiceAt = this.time + 75 - 30 * d.tension + this.random() * 45; const l = Math.hypot(e.look[0], e.look[2]) || 1, side = this.random() < 0.5 ? 1 : -1, b = [e.p[0] - e.look[0] / l * 0.45 + e.look[2] / l * 0.35 * side, e.p[1] - e.look[2] / l * 0.45 - e.look[0] / l * 0.35 * side], n = ['words', 'whisper', 'words', 'near', 'giggle'][this.said = ((this.said ?? -1) + 1) % 5];
    this.sound.play(n, at(b, e.y - 0.05), { gain: n === 'giggle' ? 0.6 : 0.8, d: 0.6 }); this.spoke = this.time;
  }
}
