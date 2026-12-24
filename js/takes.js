// The recordings: fetched and unpacked in the background, most important first.
import { DUEL, DUEL_LOOPS, LOOPS, TAKES } from './sound-list.js';

const FIRST = ['breath', 'near', 'step', 'scream', 'sting', 'hurt', 'whisper', 'creak', 'click', 'rattle', 'nail', 'burst', 'drip', 'moan', 'flee'], PLAIN = 24000, SHARP = ['scream', 'sting', 'hurt', 'burst', 'near']; // samples a second: 24000 is plenty for headset speakers and saves memory

export class Takes {
  constructor(set = 'asylum', base = 'assets/sound/') { this.set = set; this.base = base; this.all = {}; this.loops = {}; this.last = {}; this.done = this.failed = 0; this.dead = false; }
  stop() { this.dead = true; this.all = {}; this.loops = {}; }

  async load() {
    const duel = this.set === 'duel', TAKES_ = duel ? DUEL : TAKES, LOOPS_ = duel ? DUEL_LOOPS : LOOPS, first = duel ? ['swing', 'clash', 'plate', 'crack', 'shatter', 'flesh', 'horn', 'cheer', 'hurt'] : FIRST, one = (n) => Array.from({ length: TAKES_[n] }, (_, i) => ({ n, file: `${duel ? 'duel_' : ''}${n}${i + 1}`, i })), rest = Object.keys(TAKES_).filter((n) => !first.includes(n));
    // One take of everything first, then the music, then the other takes
    const every = [...first, ...rest].flatMap(one), list = [...every.filter((k) => !k.i), ...Object.keys(LOOPS_).map((n) => ({ n, file: `${duel ? 'duel_' : ''}${n}`, loop: true })), ...every.filter((k) => k.i)]; this.count = list.length;
    await Promise.all(Array.from({ length: 5 }, async () => { for (let k; !this.dead && (k = list.shift());) await this.fetch(k); }));
  }
  async fetch(k, again = 2) {
    try {
      const r = await fetch(`${this.base}${k.file}.ogg`); if (!r.ok) throw new Error(r.status); const b = await new OfflineAudioContext(1, 1, SHARP.includes(k.n) || this.set === 'duel' ? 32000 : PLAIN).decodeAudioData(await r.arrayBuffer()); if (this.dead) return;
      if (k.loop) this.loops[k.n] = b; else (this.all[k.n] = this.all[k.n] || []).push(b); this.done++;
    } catch (e) { if (again && !this.dead) { await new Promise((f) => setTimeout(f, 1500)); return this.fetch(k, again - 1); } this.failed++; console.warn('A recording is missing:', k.file, e); }
  }
  /** Any take but the one heard last. */
  pick(name) { const l = this.all[name]; if (!l) return null; let i = Math.floor(Math.random() * l.length); if (l.length > 1 && l[i] === this.last[name]) i = (i + 1) % l.length; return (this.last[name] = l[i]); }
  loop(name) { return this.loops[name] || null; }
}
