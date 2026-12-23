// Sounds are generated, so there is nothing to download. Stage 2 only needs the heartbeat.
export class Sound {
  constructor() { this.ctx = null; this.next = 0; }

  /** Browsers only allow sound after a tap or click, so call this from one. */
  unlock() {
    try {
      this.ctx = this.ctx || new AudioContext();
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    } catch { this.ctx = null; }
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
