"""The roar of two armies, heard from inside: hundreds of the duel's own recordings, each somewhere in the distance.  Usage: python bake_battle.py assets/sound"""
import glob, subprocess, sys
import numpy as np

D = sys.argv[1]; SR = 32000; T = 28; N = SR * T; r = np.random.default_rng(12)
read = lambda f: np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout, np.float32)
takes = lambda n: [x for x in (read(f) for f in sorted(glob.glob(f'{D}/duel_{n}[0-9]*.ogg'))) if len(x)]
F = np.fft.rfftfreq(N, 1 / SR); out = np.zeros((2, N), np.float32)
# near: how far away, as (sharp, most of the echo); everything goes round in a circle, so the end runs into the beginning
for far, cut, wet, many in ((0, 5200, .25, 80), (1, 2300, .6, 250), (2, 1100, 1., 420)):
    dry = np.zeros((2, N), np.float32)
    for n, share, gain in (('clash', .42, .5), ('shield', .11, .6), ('effort', .13, .8), ('scream', .04, .5), ('pain', .07, .7), ('death', .05, .6), ('plate', .07, .5), ('warcry', .07, .75), ('agony', .05, .6), ('roar', .02, .8)):
        S = takes(n)
        for _ in range(int(many * share)):
            x = S[r.integers(len(S))]; k = r.uniform(.72, 1.1); x = np.interp(np.arange(0, len(x) - 1, k), np.arange(len(x)), x); at = (r.integers(N) + np.arange(len(x))) % N; p = r.uniform(.15, .85); g = gain * r.uniform(.3, 1) * (1, .75, .6)[far]
            np.add.at(dry[0], at, x * g * np.sqrt(1 - p)); np.add.at(dry[1], at, x * g * np.sqrt(p))
    t = np.arange(int(SR * 1.8)) / SR
    for c in (0, 1): ir = r.normal(size=len(t)) * np.exp(-t * 3.6) * .035; f = np.fft.rfft(dry[c]) * (1 - .5 * wet + wet * np.fft.rfft(ir, N)); out[c] += np.fft.irfft(f / np.sqrt(1 + (F / cut) ** 4), N)
crowd = read(f'{D}/duel_crowd.ogg'); body = np.fft.rfft(np.resize(crowd, N)); body = np.fft.irfft(body * np.sqrt(1 / (1 + (F / 700) ** 4)), N); e = SR; ramp = np.linspace(0, 1, e); body[:e] = body[:e] * ramp + body[-e:] * 0 + np.roll(body, e)[:e] * (1 - ramp) # shouting far away
out += body * .55 * np.sqrt((out ** 2).mean()) / np.sqrt((body ** 2).mean()); m = np.sqrt((crowd ** 2).mean()); out *= m / np.sqrt((out ** 2).mean()); out = np.tanh(out * 1.05)
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libvorbis', '-q:a', '3', f'{D}/duel_battle.ogg'], input=out.T.astype(np.float32).tobytes(), check=True); print('rms', m, 'peak', np.abs(out).max(), 'edge', np.abs(out[:, 0] - out[:, -1]))
