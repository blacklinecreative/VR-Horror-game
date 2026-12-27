"""The sound of a blade that opens cloth, made from nothing: thousands of threads that snap one after another.
  python bake_cloth.py SOUNDS     writes duel_rip1..3.ogg"""
import subprocess, sys
import numpy as np
SR = 44100
def band(x, lo, hi): f = np.fft.rfft(x); q = np.fft.rfftfreq(len(x), 1 / SR); f *= 1 / (1 + (lo / np.maximum(q, 1)) ** 4) / (1 + (q / hi) ** 4); return np.fft.irfft(f, len(x))
for n, (sec, seed, pace) in enumerate([(.34, 3, 1.0), (.26, 8, 1.35), (.46, 21, .8)], 1):
    r = np.random.default_rng(seed); N = int(SR * (sec + .12)); t = np.arange(N) / SR; x = np.zeros(N); at = .012
    while at < sec: # each thread: a tiny dry snap; they come faster as the tear runs
        k = at / sec; i = int(at * SR); m = int(SR * r.uniform(.0008, .0030)); s = r.standard_normal(m) * np.exp(-np.arange(m) / m * 5); x[i:i + m] += s[:max(0, min(m, N - i))] * r.uniform(.25, 1.) ** 2; at += r.exponential(.0021 / pace) * (1.25 - .7 * np.sin(np.pi * min(1, k * 1.1)))
    hiss = band(r.standard_normal(N), 1800, 7500) * .20; env = np.interp(t, [0, .015, sec * .5, sec, sec + .1], [0, .8, 1, .45, 0]); rough = 1 + .5 * np.interp(t, np.linspace(0, t[-1], 60), r.uniform(-1, 1, 60))
    y = (band(x, 900, 8200) * 1.0 + hiss * rough) * env + band(r.standard_normal(N), 120, 420) * .25 * np.exp(-((t - .03) / .03) ** 2); y = np.tanh(y / np.abs(y).max() * 1.6) * .75
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libvorbis', '-q:a', '3', f'{sys.argv[1]}/duel_rip{n}.ogg'], input=y.astype(np.float32).tobytes(), check=True)
