"""Gives everybody in the palace a voice. Needs qwen-tts (https://github.com/QwenLM/Qwen3-TTS, Apache 2.0), soundfile, numpy, scipy and ffmpeg.
  node -e "import('./js/palace-data.js').then(async (d) => { const { clipOf } = await import('./js/spoken.js'); console.log(JSON.stringify(d.script().map(([w, t]) => ({ w, t, id: clipOf(w, t) })))) })" > script.json
  python bake_voices.py cast  WORK MODELS [voice ...]   invents each voice from the description below: WORK/ref/<voice>_<take>.wav
  python bake_voices.py lines WORK MODELS [voice ...]   reads WORK/script.json with those voices (WORK/pick.json says which take): WORK/raw/<id>.wav
  python bake_voices.py pack  WORK                      trims, levels and writes assets/voice/ and js/voice-list.js
No voice is copied from a real person: every one is made up from words."""
import json, os, subprocess, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))

VOICES = {
    'orsin': ("An elderly British wizard, male, around seventy-five. Warm, deep, slightly husky and gravelly voice with a twinkle of dry humour. Speaks unhurriedly and theatrically, like a beloved storyteller by a fireplace, with clear crisp English diction.", "Ah! Warmth! I have had an itchy nose for a hundred years. I am Orsin, Keeper of the Endless Palace."),
    'isolde': ("A regal British queen, female, about forty. Rich, elegant, warm mezzo voice with calm authority and gentle kindness. Measured, graceful pace, clear English diction, a quiet smile in the voice.", "You woke my halls, one by one, and you never once ran. Thank you, my friend. The palace is alive again."),
    'bramble': ("A pompous, brave old knight, male, about fifty-five. Booming, gruff, resonant baritone with a military bark and comic self-importance, British accent.", "Halt! Who goes there? Oh. A guest. Forgive me, I am out of practice, and out of body."),
    'grey': ("A sorrowful, menacing king, male, about fifty. Very low, cold, hollow, breathy bass voice, slow and quiet with pauses, British accent, heavy with grief.", "Nothing here must ever change. Nothing here must ever end. Leave it exactly as it is."),
    'aldric': ("A gentle, tired British prince, male, about forty-five. Soft, low, tender baritone voice, regretful and thoughtful, slow and intimate, as if reading an old letter aloud.", "I only wanted to keep it exactly as it was. I see now that I was wrong, and I am sorry."),
    'kettle': ("A sassy, quick-tempered middle-aged London cook, female. Bright, brassy, slightly nasal cockney voice, brisk and bubbly, full of comic energy.", "At last, a customer! I am the Kettle. Yes, I talk. You talk too, and nobody makes a fuss about it."),
    'box': ("A tiny enchanted music box, female, youthful and delicate. High, light, sweet, airy voice, playful and dreamy, a little sing-song, British accent.", "Wind me up, wind me up! Oh, it has been so long since anybody danced in here."),
    'portrait': ("A snobbish aristocrat in an old painting, male, about sixty. Dry, nasal, refined upper-class British voice, haughty and amused, drawling slightly.", "Do try to keep up. I have been hanging here for three hundred years, and I am rarely impressed."),
    'librarian': ("A strict, whispery British librarian, female, about sixty-five. Thin, precise, prim voice, quiet but sharp, every consonant clipped, thoroughly disapproving.", "Silence in the reading room, please. And do wash your hands before you touch anything."),
    'gardener': ("A kindly old country gardener, male, about sixty-five. Earthy, slow, soft-spoken voice with a gentle West Country English accent, fond and patient.", "You have to talk to them, you see. The roses like a bit of gossip in the morning."),
    'clockmaker': ("A tiny nervous clockmaker, male, about fifty. Light, fast, fussy tenor voice, precise and anxious, British accent, slightly out of breath.", "Oh dear, oh dear, it is four seconds past already, and nobody has wound the big one."),
    'astronomer': ("An excitable young astronomer, female, about thirty. Clear, bright, eager and slightly smug British voice, quick and full of wonder.", "I have counted them twice, and I am quite sure of it. There is one star too many."),
    'lock': ("An ancient enchanted iron lock, male, ageless. Rasping, creaky, low conspiratorial voice, slow and sly, dry as rust, British accent.", "Everybody wants to come in. Hardly anybody ever asks me how I am."),
    'anonymous': ("A secretive, embarrassed gentleman, male, about forty. Hushed, hurried, confiding mid-range British voice, as if afraid of being overheard.", "Please do not tell anyone that I wrote to you. It is all rather embarrassing."),
}
# Written one way, said another way
SAY = [('1741', 'seventeen forty-one'), ('HALT!', 'Halt!'), ('The lock whispers: "The more you take, the more you leave behind."', 'The more you take, the more you leave behind.'), ('ever hurt her.\nA.', 'ever hurt her.\nAldric.'), ('Pl... ink. Hel... lo.', 'Plink... Plink... Hello...'), ('...It is a good ending.', 'It is... a good ending.'), ('potting bench works', 'potting-bench works')]
def said(t):
    for a, b in SAY: t = t.replace(a, b)
    return ' '.join(t.split())


def load(models, name):
    import torch; from qwen_tts import Qwen3TTSModel
    torch.set_num_threads(int(os.environ.get('THREADS', '4'))); m = Qwen3TTSModel.from_pretrained(f'{models}/Qwen3-TTS-12Hz-1.7B-{name}', device_map='cpu', dtype=getattr(torch, os.environ.get('DTYPE', 'float32')))
    m.model.speech_tokenizer.model.float(); return torch, m # DTYPE=bfloat16 is quick on new processors, except for the last step, which makes the sound


BATCH = int(os.environ.get('BATCH', '6')) # lines of about the same length made side by side: several times faster on a processor
def groups(todo, size): todo = sorted(todo, key=size); return [todo[i:i + BATCH] for i in range(0, len(todo), BATCH)]


def cast(work, models, who):
    import soundfile as sf; torch, m = load(models, 'VoiceDesign'); os.makedirs(f'{work}/ref', exist_ok=True)
    for k in range(int(os.environ.get('FIRST', '0')), int(os.environ.get('TAKES', '2'))):
        for g in groups([w for w in who or VOICES if not os.path.exists(f'{work}/ref/{w}_{k}.wav')], lambda w: len(VOICES[w][1])):
            torch.manual_seed(11 + k); t = time.time(); a, sr = m.generate_voice_design(text=[VOICES[w][1] for w in g], language=['English'] * len(g), instruct=[VOICES[w][0] for w in g], max_new_tokens=200)
            for w, x in zip(g, a): sf.write(f'{work}/ref/{w}_{k}.wav', x, sr)
            print(k, g, [round(len(x) / sr, 1) for x in a], 's of sound in', round(time.time() - t), 's', flush=True)


def lines(work, models, who):
    import soundfile as sf; torch, m = load(models, 'Base'); os.makedirs(f'{work}/raw', exist_ok=True); pick = json.load(open(f'{work}/pick.json')); seed = int(os.environ.get('SEED', '3')); only = os.environ['ONLY'].split(',') if os.environ.get('ONLY') else None; ears = {}
    for g in groups([l for l in json.load(open(f'{work}/script.json')) if l['w'] in (who or VOICES) and (l['id'] in only if only else not os.path.exists(f"{work}/raw/{l['id']}.wav"))], lambda l: len(said(l['t']))):
        for w in {l['w'] for l in g} - set(ears): ears[w] = m.create_voice_clone_prompt(ref_audio=f'{work}/ref/{w}_{pick.get(w, 0)}.wav', ref_text=VOICES[w][1])[0]
        s = [said(l['t']) for l in g]; torch.manual_seed(seed); t = time.time(); a, sr = m.generate_voice_clone(text=s, language=['English'] * len(g), voice_clone_prompt=[ears[l['w']] for l in g], max_new_tokens=int(50 + max(map(len, s)) * 1.6))
        for l, x in zip(g, a): f = f"{work}/raw/{l['id']}.wav"; sf.write(f + '.part', x, sr, format='WAV'); os.replace(f + '.part', f)
        print([(l['w'], round(len(x) / sr, 1)) for l, x in zip(g, a)], 's of sound in', round(time.time() - t), 's', flush=True)


# What somebody is made of can be heard, a little: ffmpeg filters, and how much of the untouched voice stays
def ring(delay, back): return f'aecho=0.9:0.6:{delay}:{back}'
BODY = {
    'bramble': (ring('3.1|5.3|8.9', '0.34|0.24|0.15') + ',equalizer=f=620:t=q:w=1.4:g=3.5,equalizer=f=1900:t=q:w=2:g=2', .35), # inside a steel shield
    'grey': (ring('38|71|117|190', '0.26|0.2|0.15|0.09') + ',equalizer=f=140:t=q:w=1:g=3,lowpass=f=6500', .45), # an empty hall answers him
    'kettle': (ring('1.7|2.9', '0.26|0.16') + ',equalizer=f=1500:t=q:w=2:g=2.5', .55), # copper
    'box': ('chorus=0.7:0.8:22|31:0.28|0.2:0.35|0.5:1.6|1.9,equalizer=f=5200:t=q:w=1.5:g=3', .55),
    'lock': (ring('2.3|4.1|7.7', '0.42|0.3|0.2') + ',equalizer=f=900:t=q:w=1.6:g=4,highpass=f=130', .3), # iron
    'portrait': ('equalizer=f=1100:t=q:w=1.2:g=2.5,lowpass=f=7500', .3), 'clockmaker': (ring('6|11', '0.2|0.12') + ',highpass=f=160', .5), # behind canvas; inside a cuckoo clock
}


def pack(work):
    import numpy as np, soundfile as sf; from concurrent.futures import ThreadPoolExecutor
    out = os.path.join(HERE, '..', 'assets', 'voice'); os.makedirs(out, exist_ok=True); script = json.load(open(f'{work}/script.json')); secs = {}
    def one(l):
        f = f"{work}/raw/{l['id']}.wav"; x, sr = sf.read(f, dtype='float32'); x = x if x.ndim == 1 else x.mean(1); n = int(sr * .02); e = np.sqrt(np.convolve(x ** 2, np.ones(n) / n, 'same')); on = np.where(e > max(.006, e.max() * .035))[0]
        x = x[max(0, on[0] - int(.05 * sr)):on[-1] + int(.16 * sr)].copy(); a, b = int(.012 * sr), int(.12 * sr); x[:a] *= np.linspace(0, 1, a); x[-b:] *= np.linspace(1, 0, b) ** 1.5
        chain, dry = BODY.get(l['w'], (None, 1)); tail = .45 if l['w'] == 'grey' else .12; base = f'highpass=f=65,apad=pad_dur={tail}'
        g = f'[0:a]{base},asplit[a][b];[b]{chain}[w];[a][w]amix=inputs=2:weights={dry} {1 - dry}:normalize=0,' if chain else f'[0:a]{base},'
        # Even out loud and quiet words gently, then bring every line to the same loudness
        g += 'acompressor=threshold=-24dB:ratio=2.4:attack=8:release=140:makeup=1.5,aresample=48000[o]'
        r = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(sr), '-ac', '1', '-i', '-', '-filter_complex', g, '-map', '[o]', '-f', 'f32le', '-ac', '1', '-'], input=x.astype('float32').tobytes(), capture_output=True, check=True); y = np.frombuffer(r.stdout, np.float32)
        q = np.sqrt(np.convolve(y ** 2, np.ones(4800) / 4800, 'same'))[::480]; loud = np.sqrt((q[q > q.max() * .2] ** 2).mean()); y = y * (10 ** (-20 / 20) / loud); y = np.tanh(y * .9) / .9 if np.abs(y).max() > .85 else y; y = np.clip(y, -.97, .97)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', '48000', '-ac', '1', '-i', '-', '-c:a', 'libopus', '-b:a', '32k', '-application', 'voip', f"{out}/{l['id']}.ogg"], input=y.astype('float32').tobytes(), check=True); secs[l['id']] = round(len(y) / 48000, 2)
    with ThreadPoolExecutor(3) as p: list(p.map(one, [l for l in script if os.path.exists(f"{work}/raw/{l['id']}.wav")]))
    for f in os.listdir(out):
        if f[:-4] not in secs: os.remove(f'{out}/{f}')
    lines = [f"  '{l['id']}': {secs[l['id']]}, // {l['w']}: {' '.join(l['t'].split())[:60]}" for l in script if l['id'] in secs]
    open(os.path.join(HERE, '..', 'js', 'voice-list.js'), 'w').write('// Made by tools/bake_voices.py. Which lines have a recording, and how many seconds each takes.\nexport const VOICES = {\n' + '\n'.join(lines) + '\n};\n'); print(len(secs), 'of', len(script), 'lines,', round(sum(secs.values()) / 60, 1), 'minutes,', sum(os.path.getsize(f'{out}/{f}') for f in os.listdir(out)) // 1024, 'KB')


if __name__ == '__main__':
    do, work = sys.argv[1:3]
    if do == 'cast': cast(work, sys.argv[3], sys.argv[4:])
    elif do == 'lines': lines(work, sys.argv[3], sys.argv[4:])
    elif do == 'pack': pack(work)
