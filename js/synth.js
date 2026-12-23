// Every sound in the asylum, worked out from noise and sine waves. Pure number crunching: { name: Float32Array } at RATE.
import { rng } from './geom.js';
import { extra } from './sounds-extra.js';
export const RATE = 24000;
const TAU = Math.PI * 2;

const make = (seconds, f) => { const a = new Float32Array(Math.round(seconds * RATE)); f(a, a.length); return a; };
const level = (a, peak) => { let m = 0; for (let i = 0; i < 12; i++) a[i] *= i / 12; for (const v of a) m = Math.max(m, Math.abs(v)); if (m) for (let i = 0; i < a.length; i++) a[i] *= peak / m; const n = Math.min(200, a.length >> 2); for (let i = 0; i < n; i++) a[a.length - 1 - i] *= i / n; return a; };
/** Resonant filter whose pitch may change along the way. */
function band(src, freq, q) {
  const out = new Float32Array(src.length); let lo = 0, bp = 0;
  for (let i = 0; i < src.length; i++) { const f = 2 * Math.sin(Math.PI * Math.min(0.24, (typeof freq === 'function' ? freq(i / RATE) : freq) / RATE)); lo += f * bp; const hi = src[i] - lo - bp / q; bp += f * hi; out[i] = bp; }
  return out;
}
const hiss = (r, s) => make(s, (a) => { for (let i = 0; i < a.length; i++) a[i] = r() * 2 - 1; });
const mixIn = (a, b, at = 0, g = 1) => { const o = Math.round(at * RATE); for (let i = 0; i < b.length && i + o < a.length; i++) if (i + o >= 0) a[i + o] += b[i] * g; return a; };
const shape = (a, f) => { for (let i = 0; i < a.length; i++) a[i] *= f(i / RATE, i / a.length); return a; };
const ring = (s, parts) => make(s, (a) => { for (const [f, g, d] of parts) for (let i = 0; i < a.length; i++) { const t = i / RATE; a[i] += Math.sin(TAU * f * t) * g * Math.exp(-t * d); } });
/** A throat: rough pulses pushed through the resonances of a mouth. */
function voice(r, s, pitch, mouth, rough) {
  let ph = 0, j = 0; const src = make(s, (a) => { for (let i = 0; i < a.length; i++) { const t = i / RATE; if (i % 90 === 0) j = (r() - 0.5) * rough; ph += pitch(t) * (1 + j) / RATE; const p = ph % 1; a[i] = (p < 0.5 ? 1 - 4 * p : -0.35) + (r() - 0.5) * rough * 1.6; } });
  const out = new Float32Array(src.length); for (const [f, q, g] of mouth) mixIn(out, band(src, f, q), 0, g); return out;
}

const SOUNDS = {
  step: (r) => { const a = shape(band(hiss(r, 0.45), 130, 1.4), (t) => Math.exp(-t * 22)); mixIn(a, shape(band(hiss(r, 0.3), 900, 1), (t) => Math.exp(-t * 45) * 0.22)); return mixIn(a, shape(band(hiss(r, 0.22), 2400, 2), (t, k) => Math.sin(k * Math.PI) * 0.05), 0.13); }, // bare foot, then a drag
  breath: (r) => { const n = hiss(r, 2.3), a = band(n, (t) => (t < 1 ? 900 + 700 * t : 1500 - 700 * (t - 1)), 2.2); mixIn(a, band(n, 420, 5), 0, 0.5); const g = voice(r, 2.3, () => 38, [[260, 5, 0.3], [700, 6, 0.2]], 0.7); mixIn(a, g, 0, 0.5); return shape(a, (t) => (t < 0.95 ? Math.sin(t / 0.95 * Math.PI) ** 1.5 * 0.6 : t < 1.15 ? 0 : Math.sin((t - 1.15) / 1.15 * Math.PI) ** 0.8)); },
  whisper: (r) => { const n = hiss(r, 2.4), a = new Float32Array(n.length); for (let k = 0, t = 0.05; t < 2.1; k++) { const l = 0.09 + r() * 0.16, f = [500, 900, 1500, 2100, 3200][Math.floor(r() * 5)], s = Math.floor(t * RATE), p = band(n.slice(s, s + Math.floor(l * RATE)), f, 5); mixIn(a, shape(p, (_, x) => Math.sin(x * Math.PI)), t, 0.6 + r()); t += l * (0.7 + r() * 0.9); } return a; },
  creak: (r) => { const a = new Float32Array(Math.round(1.9 * RATE)); let t = 0.02, k = 0; while (t < 1.7) { const x = t / 1.7, p = ring(0.05, [[430 + 260 * Math.sin(x * 5) + r() * 30, 1, 90], [1130 + 300 * x, 0.6, 110], [2350, 0.25, 140]]); mixIn(a, p, t, (0.35 + 0.65 * Math.sin(x * Math.PI)) * (0.6 + r() * 0.5)); t += 0.011 + 0.02 * Math.abs(Math.sin(x * 7 + k)) + r() * 0.004; k += 0.01; } return a; },
  clang: (r) => { const a = ring(2.6, [[173, 1, 2.4], [391, 0.8, 3], [612, 0.55, 3.6], [1043, 0.5, 5], [1687, 0.3, 7], [2710, 0.2, 11]]); return mixIn(a, shape(hiss(r, 0.06), (t) => Math.exp(-t * 90)), 0, 0.8); },
  drip: () => mixIn(mixIn(new Float32Array(Math.round(0.9 * RATE)), make(0.09, (a) => { let p = 0; for (let i = 0; i < a.length; i++) { const t = i / RATE; p += (900 + 9000 * t) / RATE; a[i] = Math.sin(TAU * p) * Math.exp(-t * 55); } })), ring(0.5, [[1320, 0.25, 14], [2110, 0.12, 18]]), 0.05),
  scrape: (r) => { const n = hiss(r, 1.8), a = band(n, (t) => 700 + 500 * Math.sin(t * 5) + 250 * Math.sin(t * 31), 7); mixIn(a, band(n, 190, 3), 0, 0.8); return shape(a, (t, x) => Math.sin(x * Math.PI) * (0.55 + 0.45 * Math.sin(t * 63))); },
  knock: (r) => { const a = new Float32Array(Math.round(1.5 * RATE)); for (const t of [0, 0.34, 0.68]) { mixIn(a, ring(0.3, [[92, 1, 20], [161, 0.7, 26], [335, 0.3, 40]]), t); mixIn(a, shape(band(hiss(r, 0.05), 700, 1), (k) => Math.exp(-k * 80)), t, 0.6); } return a; },
  moan: (r) => shape(voice(r, 2.8, (t) => 118 - 26 * t + 5 * Math.sin(t * 24), [[430, 7, 0.7], [820, 8, 0.4], [2300, 9, 0.12]], 0.16), (t, x) => Math.sin(x * Math.PI) ** 0.7),
  steps: (r) => { const s = SOUNDS.step(r), a = new Float32Array(Math.round(3.3 * RATE)); for (let i = 0; i < 5; i++) mixIn(a, s, i * 0.58 + r() * 0.05, 0.7 + r() * 0.3); return a; },
  chain: (r) => { const a = new Float32Array(Math.round(1.6 * RATE)); for (let i = 0; i < 34; i++) { const t = (r() ** 1.6) * 1.3; mixIn(a, ring(0.12, [[2100 + r() * 1900, 1, 60], [4300 + r() * 2500, 0.6, 80], [900 + r() * 500, 0.4, 50]]), t, (1 - t / 1.5) * r()); } return mixIn(a, ring(0.5, [[70, 2.4, 11], [121, 1, 15]]), 0.02); },
  scream: (r) => { const a = voice(r, 1.7, (t) => 390 + 520 * Math.min(1, t * 9) - 210 * t + 34 * Math.sin(t * 47), [[950, 4, 0.8], [1750, 5, 0.9], [2900, 5, 0.6], [4100, 5, 0.3]], 0.34); mixIn(a, voice(r, 1.7, (t) => 96 - 20 * t, [[320, 3, 0.8], [900, 4, 0.4]], 0.6), 0, 0.7); return shape(a, (t) => Math.min(1, t * 60) * (t < 1 ? 1 : Math.exp(-(t - 1) * 5))); },
  sting: (r) => { const a = new Float32Array(Math.round(2.4 * RATE)); for (const f of [207, 220, 311, 329, 466, 987, 1046]) { let p = r(); const g = 0.5 + r() * 0.5; for (let i = 0; i < a.length; i++) { const t = i / RATE; p += f * (1 + 0.012 * Math.sin(t * 38 + f)) / RATE; a[i] += ((p % 1) * 2 - 1) * g * Math.exp(-t * 1.9); } } const b = band(a, (t) => 3600 - 1300 * t, 1.1); return mixIn(b, ring(1.6, [[41, 5, 2.4], [58, 3, 3]])); },
  hurt: (r) => mixIn(ring(1.2, [[52, 3, 5], [77, 2, 7]]), shape(band(hiss(r, 1.1), (t) => 1500 - 900 * t, 1.6), (t) => Math.exp(-t * 5)), 0, 1.4),
  rattle: (r) => { const a = new Float32Array(Math.round(1.3 * RATE)); for (let i = 0; i < 26; i++) { const t = i * 0.042 + r() * 0.018; mixIn(a, ring(0.16, [[410 + r() * 90, 1, 34], [1130 + r() * 260, 0.7, 46], [2700 + r() * 500, 0.35, 70]]), t, Math.sin(Math.min(1, t / 1.1) * Math.PI) ** 0.6 * (0.45 + r() * 0.55)); } return mixIn(a, shape(band(hiss(r, 1.2), 900, 2), (t, x) => Math.sin(x * Math.PI) * 0.8), 0, 0.5); },
  nail: (r) => mixIn(mixIn(ring(0.4, [[1650, 0.8, 26], [2950, 0.45, 40], [210, 1.4, 30]]), shape(band(hiss(r, 0.05), 1500, 1), (t) => Math.exp(-t * 90)), 0, 1.3), ring(0.25, [[128, 1.6, 24]]), 0.004),
  burst: (r) => { const a = mixIn(new Float32Array(Math.round(1.8 * RATE)), ring(0.9, [[64, 3, 7], [97, 2, 9], [331, 1, 12], [702, 0.8, 14], [1490, 0.5, 18]])); mixIn(a, shape(band(hiss(r, 0.5), (t) => 2400 - 3600 * t, 1.2), (t) => Math.exp(-t * 11)), 0, 2.2); for (const [t, g] of [[0.34, 0.8], [0.52, 0.5], [0.63, 0.32], [0.71, 0.2]]) mixIn(a, ring(0.3, [[540, 1, 24], [1320, 0.7, 30], [2650, 0.4, 42]]), t, g); return a; },
  jingle: (r) => { const a = new Float32Array(Math.round(1.1 * RATE)); for (let i = 0; i < 6; i++) mixIn(a, ring(0.6, [[3100 + r() * 900, 1, 9], [5200 + r() * 1200, 0.6, 13], [7400, 0.25, 18]]), i * 0.07 + r() * 0.05, 1 - i * 0.12); return a; },
  rustle: (r) => shape(band(hiss(r, 1), (t) => 2700 + 700 * Math.sin(t * 40), 1.2), (t, x) => Math.max(0, Math.sin(t * 17) * Math.sin(t * 43 + 1)) * Math.sin(x * Math.PI)),
  unlock: (r) => { const a = new Float32Array(Math.round(4 * RATE)); for (const t of [0, 0.22, 0.5]) mixIn(a, ring(0.2, [[620, 1, 40], [1480, 0.8, 50], [180, 1.6, 34]]), t); mixIn(a, shape(band(hiss(r, 1.8), (t) => 420 + 260 * Math.sin(t * 9), 6), (t, x) => Math.sin(x * Math.PI)), 0.8, 0.6); for (const [f, t] of [[262, 1.2], [330, 1.35], [392, 1.5], [523, 1.65], [659, 1.8]]) mixIn(a, ring(2.2, [[f, 0.5, 1.6], [f * 2, 0.2, 2.4], [f * 1.004, 0.4, 1.7]]), t); return a; },
  click: () => ring(0.06, [[1900, 1, 130], [3300, 0.7, 170]]),
  dying: () => make(0.9, (a) => { let p = 0; for (let i = 0; i < a.length; i++) { const t = i / RATE; p += (900 - 850 * t) / RATE; a[i] = (Math.sin(TAU * p) + 0.4 * Math.sin(TAU * p * 2.01)) * Math.exp(-t * 3); } }),
  drone: (r) => { // loops: every wave fits a whole number of times
    const s = 12, a = new Float32Array(s * RATE), whole = (f) => Math.round(f * s) / s;
    for (const [f, g, w] of [[38, 1, 1], [57.2, 0.6, 2], [76.5, 0.35, 3], [101.9, 0.18, 1], [151, 0.07, 5]]) { const F = whole(f), o = r() * 6; for (let i = 0; i < a.length; i++) { const t = i / RATE; a[i] += Math.sin(TAU * F * t + o) * g * (0.65 + 0.35 * Math.sin(TAU * w * t / s + o)); } }
    const n = band(hiss(r, s + 1), (t) => 260 + 90 * Math.sin(TAU * (t % s) / s), 2.5); for (let i = 0; i < a.length; i++) { const k = Math.min(1, i / RATE); a[i] += (n[i] * k + (n[i + a.length] || 0) * (1 - k)) * 0.5; } return a; },
};
const CORE = Object.keys(SOUNDS); Object.assign(SOUNDS, extra({ make, band, hiss, mixIn, shape, ring, voice, RATE }));
/** The asylum only needs its own; the other worlds ask for the rest when they are picked. */
export { CORE };
const PEAK = { scream: 0.85, sting: 0.8, hurt: 0.8, drone: 0.5 };
export const NAMES = Object.keys(SOUNDS);
export function synth(name) { const a = SOUNDS[name](rng(`sound:${name}`)); if (name === 'drone') { let m = 0; for (const v of a) m = Math.max(m, Math.abs(v)); return a.map((v) => v / m * PEAK.drone); } return level(a, PEAK[name] || 0.7); }
/** Echo of a long, hard, empty building. */
export const echo = (rate) => { // has to be made at the speaker's own rate
  const r = rng('echo'); return [0, 1].map(() => { const a = new Float32Array(Math.round(1.5 * rate)); let lp = 0; for (let i = 0; i < a.length; i++) { const t = i / rate; lp += (r() * 2 - 1 - lp) * (0.5 - 0.27 * t) * Math.min(1, 24000 / rate); a[i] = t < 0.012 ? 0 : lp * Math.exp(-t * 3.6); } return a; });
};
