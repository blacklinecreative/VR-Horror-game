// Plays sounds from real places around the player: recordings where a world has them, generated ones everywhere else.
import { CORE, echo, NAMES, RATE, synth } from './synth.js';
import { Takes } from './takes.js';

export class Sound {
  constructor() {
    this.ctx = null; this.next = 0; this.data = {}; this.buffers = {}; this.voices = 0; this.quiet = true;
    // Work the sounds out one at a time while the page is idle, so nothing stutters later
    this.todo = [...CORE]; if (typeof window !== 'undefined') setTimeout(() => this.work(), 300);
  }
  work() { const n = this.todo.shift(); this.done = !n; if (n) { this.data[n] = this.data[n] || synth(n); setTimeout(() => this.work(), 15); } }
  /** The palace and the heist have many more sounds; they are made once one of those is picked. */
  more() { if (this.asked) return; this.asked = true; const idle = this.done; this.todo.push(...NAMES.filter((n) => !CORE.includes(n))); if (idle) this.work(); }

  /** Switches the recordings on (the asylum) or off. Until one has arrived, or if it never does, its generated sound is used. */
  record(on, set = 'asylum') { if (on && !this.takes) { this.takes = new Takes(set); this.takes.load(); } else if (!on && this.takes) { for (const k of Object.keys(this.layers || {})) this.cut(k); this.takes.stop(); this.takes = null; } }

  /** Browsers only allow sound after a tap or click, so call this from one. */
  unlock() {
    try {
      this.ctx = this.ctx || new AudioContext();
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    } catch { this.ctx = null; return; }
    // The wall-warning heartbeat needs nothing from here, so it keeps working even if this part fails
    if (!this.master) try { this.wire(); } catch (e) { this.master = null; console.error('Game sounds are off:', e); }
  }

  wire() {
    const { ctx } = this, limit = ctx.createDynamicsCompressor(); // keeps the loudest scream at a level that cannot hurt
    limit.threshold.value = -12; limit.ratio.value = 14; limit.attack.value = 0.002; limit.release.value = 0.15; const out = ctx.createGain(); out.gain.value = 0.88; limit.connect(out).connect(ctx.destination);
    this.master = ctx.createGain(); this.master.gain.value = 0; this.ear = ctx.createBiquadFilter(); this.ear.type = 'lowpass'; this.ear.frequency.value = 20000; this.ear.Q.value = 0.5; this.master.connect(this.ear).connect(limit); this.self = ctx.createGain(); this.self.gain.value = 0; this.self.connect(limit);
    const room = ctx.createConvolver(), parts = echo(ctx.sampleRate), b = ctx.createBuffer(2, parts[0].length, ctx.sampleRate); parts.forEach((p, i) => b.copyToChannel(p, i)); room.buffer = b;
    this.wet = ctx.createGain(); this.wet.gain.value = 0.55; this.wet.connect(room).connect(this.master);
    this.hum = ctx.createGain(); this.hum.gain.value = 0; this.hum.connect(this.master);
  }
  /** What is over the player's ears: a helmet, or a blow to the head. hz: nothing above it gets through. */
  muffle(hz = 20000, lag = 0.12) { if (this.live) this.ear.frequency.setTargetAtTime(hz, this.ctx.currentTime, lag); }
  /** Ringing ears, softly. */
  ringing(gain = 0.02, seconds = 2.6) { if (!this.live) return; const { ctx } = this, t = ctx.currentTime, g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.06); g.gain.exponentialRampToValueAtTime(0.0002, t + seconds); g.connect(this.self); for (const hz of [2960, 2977]) { const o = ctx.createOscillator(); o.frequency.value = hz; o.connect(g); o.start(t); o.stop(t + seconds); o.onended = () => g.disconnect(); } }
  /** `name`: a sound's name, or a recording that is already unpacked. */
  buffer(name) {
    if (typeof name !== 'string') return name;
    if (this.takes) { const t = this.takes.pick(name); if (t) return t; if (this.takes.set !== 'palace') name = STAND_IN[name] ?? name; }
    if (this.buffers[name]) return this.buffers[name];
    const a = this.data[name]; if (!a) return null; // still being made: skip rather than stall the picture
    const b = this.ctx.createBuffer(1, a.length, RATE); b.copyToChannel(a, 0); return (this.buffers[name] = b);
  }
  get live() { return this.ctx?.state === 'running' && !!this.master; }

  /** Fades everything except the wall-warning heartbeat, for pausing. */
  hush(quiet) { if (!this.live || quiet === this.quiet) return; this.quiet = quiet; for (const m of [this.master, this.self]) m.gain.setTargetAtTime(quiet ? 0 : 1, this.ctx.currentTime, quiet ? 0.05 : 0.4); }

  /** Low background rumble; grows with the tension. */
  ambience(amount) {
    if (!this.live) return;
    if (!this.loop) { const b = this.buffer('drone'); if (!b) return; this.loop = this.ctx.createBufferSource(); this.loop.buffer = b; this.loop.loop = true; this.loop.connect(this.hum); this.loop.start(); }
    if (Math.abs(amount - (this.humming ?? -1)) > 0.01) { this.humming = amount; this.hum.gain.setTargetAtTime(amount, this.ctx.currentTime, 1.5); }
  }

  /** m = head matrix elements. */
  listen(m) {
    if (!this.live) return; const l = this.ctx.listener, v = [m[12], m[13], m[14], -m[8], -m[9], -m[10], m[4], m[5], m[6]];
    if (l.positionX) ['positionX', 'positionY', 'positionZ', 'forwardX', 'forwardY', 'forwardZ', 'upX', 'upY', 'upZ'].forEach((k, i) => { l[k].value = v[i]; });
    else { l.setPosition(...v.slice(0, 3)); l.setOrientation(...v.slice(3)); }
  }

  spot(at) { const p = this.ctx.createPanner(); p.panningModel = 'HRTF'; p.rolloffFactor = 0; this.move(p, at); return p; }
  move(p, at) { if (p.positionX) { p.positionX.value = at[0]; p.positionY.value = at[1]; p.positionZ.value = at[2]; } else p.setPosition(...at); }

  /**
   * `at` = [x, y, z] or null for "in your head". `d` metres and `doors` in between make it fainter and duller. `from`: seconds to skip.
   * `own`: made by the player's own body, so nothing muffles it.
   * `must`: plays even when a lot is going on. Returns { stop(seconds), seconds } or false.
   */
  play(name, at = null, { gain = 1, d = 0, doors = 0, rate = 1, delay = 0, from = 0, must = false, own = false } = {}) {
    if (!this.live || (!must && this.voices > (this.takes ? 13 : 9))) return false; const b = this.buffer(name); if (!b) return false;
    const { ctx } = this, s = ctx.createBufferSource(), g = ctx.createGain(), near = at ? Math.min(1, 1.3 / Math.max(0.6, d)) : 1, loud = gain * near * 0.72 ** doors;
    s.buffer = b; s.playbackRate.value = rate; g.gain.value = loud; let out = s;
    if (doors || d > 3) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = Math.max(320, 9000 * 0.42 ** doors * Math.min(1, 4 / Math.max(1, d))); out = out.connect(f); }
    out.connect(g); if (at) g.connect(this.spot(at)).connect(this.master); else g.connect(own ? this.self : this.master); // own: heard from inside, like breath
    const w = ctx.createGain(); w.gain.value = own ? 0.05 : 0.25 + Math.min(0.6, d * 0.06 + doors * 0.15); g.connect(w).connect(this.wet);
    this.voices++; s.onended = () => { this.voices--; g.disconnect(); w.disconnect(); }; s.start(ctx.currentTime + delay, Math.min(from, b.duration - 0.05)); this.lastPlayed = name;
    return { seconds: (b.duration - from) / rate, stop: (t = 0.2) => { try { g.gain.setTargetAtTime(0, ctx.currentTime, t / 3); s.stop(ctx.currentTime + t * 1.6); } catch { /* it had ended */ } } };
  }

  /** A loop that is always there at some loudness: music and rooms. `at` gives it a place. `lag`: seconds to get to a new loudness. */
  layer(name, gain, { at = null, lag = 1.5 } = {}) {
    if (!this.live || !this.takes) return; const all = this.layers = this.layers || {}, { ctx } = this, t = ctx.currentTime; let k = all[name];
    if (!k) {
      if (gain < 0.004) return; const b = this.takes.loop(name); if (!b) return; k = all[name] = { s: ctx.createBufferSource(), g: ctx.createGain(), p: at && this.spot(at), gain: 0, idle: 0 };
      k.s.buffer = b; k.s.loop = true; k.s.loopStart = 0.25; k.s.loopEnd = b.duration - 0.25; k.g.gain.value = 0; const out = k.s.connect(k.g); (k.p ? out.connect(k.p) : out).connect(this.master); k.s.start(t, 0.25 + (name === 'musicbox' || name === 'musicbox2' ? 0 : Math.random() * (b.duration - 1)));
    }
    if (at && k.p) this.move(k.p, at); if (Math.abs(gain - k.gain) > 0.008 || (gain === 0 && k.gain)) { k.gain = gain; k.g.gain.cancelScheduledValues(t); k.g.gain.setTargetAtTime(gain, t, lag / 3); }
    if (gain > 0) k.idle = t; else if (t - k.idle > 6) this.cut(name); // costs nothing while it is silent
  }
  cut(name) { const k = this.layers?.[name]; if (!k) return; delete this.layers[name]; try { k.s.stop(); } catch { /* never started */ } k.g.disconnect(); }

  /** A sound that goes on for as long as it is called every frame, such as a spell being held. Fades out by itself. */
  keep(name, gain, rate = 1) {
    if (!this.live) return; const all = this.keeps = this.keeps || {}, t = this.ctx.currentTime; let k = all[name];
    if (!k) { const b = this.buffer(name); if (!b) return; k = all[name] = { s: this.ctx.createBufferSource(), g: this.ctx.createGain() }; k.s.buffer = b; k.s.loop = true; k.g.gain.value = 0; k.s.connect(k.g).connect(this.master); k.s.start(); }
    k.g.gain.cancelScheduledValues(t); k.g.gain.setTargetAtTime(gain, t, 0.05); k.g.gain.setTargetAtTime(0, t + 0.12, 0.06); k.s.playbackRate.setTargetAtTime(rate, t, 0.05);
  }

  thump(at, volume) {
    const { ctx } = this;
    // The 55 Hz tone is the body; the 120 Hz one is there because headset speakers have little bass.
    for (const [f, v] of [[55, 1], [120, 0.45]]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.setValueAtTime(f * 1.5, at); o.frequency.exponentialRampToValueAtTime(f * 0.7, at + 0.12);
      g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(v * volume, at + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.2);
      o.connect(g).connect(ctx.destination); o.start(at); o.stop(at + 0.22);
    }
  }

  /** Call every frame. level 0 = silent, 1 = fastest and loudest. Returns true on each beat. */
  heartbeat(level, seconds) {
    if (level <= 0) { this.next = 0; return false; }
    if (seconds < this.next) return false;
    this.next = seconds + 0.95 - 0.45 * level;
    if (this.ctx?.state === 'running') {
      const t = this.ctx.currentTime + 0.01, v = 0.35 + 0.6 * level;
      this.thump(t, v); this.thump(t + 0.17, v * 0.7);
    }
    return true;
  }
}

/** Which generated sound helps out while a recording is on its way. Empty: rather nothing. */
const STAND_IN = { near: 'breath', words: 'whisper', cry: 'moan', giggle: 'whisper', hum: 'moan', slam: 'clang', pipes: 'scrape', flee: 'moan', flicker: 'dying', page: 'rustle', swell: '', rise: '', clash: 'clang', plate: 'clang', shield: 'slam', swing: 'rustle', sand: 'step', flesh: 'step', crack: 'click', shatter: 'burst', cheer: '', horn: '', boo: '', fall: 'slam', effort: 'breath', pain: 'hurt', death: 'hurt', summon: 'swell', drum: '', chime: 'chime', loose: 'click', stick: 'click', bend: 'creak', quiver: 'rustle', draw: 'scrape' };
