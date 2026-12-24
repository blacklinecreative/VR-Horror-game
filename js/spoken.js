// Spoken lines: every line somebody says has a recording, made by tools/bake_voices.py. This finds, fetches and plays them.
import { VOICES } from './voice-list.js';

/** The name of a line's file: a short number worked out from who says it and the words, so a changed line can never sound like the old one. */
export function clipOf(who, text) { let h = 0x811c9dc5; for (const c of `${who}|${text}`) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, '0'); }

export class Spoken {
  constructor(sound, base = 'assets/voice/') { this.sound = sound; this.base = base; this.raw = new Map(); this.ready = new Map(); this.asked = new Set(); this.dead = false; }
  has(id) { return id in VOICES; }
  seconds(id) { return VOICES[id] || 0; }
  /** Fetches everything in the background, a few at a time, so no line has to wait for its voice. */
  async fetchAll() { const list = Object.keys(VOICES); await Promise.all([0, 1, 2].map(async () => { for (let k; !this.dead && (k = list.shift());) await this.fetch(k); })); }
  async fetch(id, again = 2) {
    if (this.raw.has(id)) return this.raw.get(id);
    try { const r = await fetch(`${this.base}${id}.ogg`); if (!r.ok) throw new Error(r.status); const b = await r.arrayBuffer(); this.raw.set(id, b); return b; } catch (e) { if (again && !this.dead) { await new Promise((f) => setTimeout(f, 1200)); return this.fetch(id, again - 1); } console.warn('A voice is missing:', id, e); return null; }
  }
  /** Unpacks a line that is about to be said. Only the last few stay unpacked, which saves a lot of memory. */
  async warm(id) {
    if (!this.has(id) || this.ready.has(id) || this.asked.has(id)) return; this.asked.add(id);
    try { const b = await this.fetch(id); if (b && !this.dead) { this.ready.set(id, await new OfflineAudioContext(1, 1, 24000).decodeAudioData(b.slice(0))); while (this.ready.size > 14) this.ready.delete(this.ready.keys().next().value); } } catch (e) { console.warn('A voice could not be read:', id, e); } this.asked.delete(id);
  }
  /** Starts a line from somebody's mouth. Null while it is not there yet. */
  say(id, at, from = 0, gain = 1) { const b = this.ready.get(id); return b ? this.sound.play(b, at, { gain, d: 1.2, from, must: true }) || null : null; }
  dispose() { this.dead = true; this.raw.clear(); this.ready.clear(); }
}
