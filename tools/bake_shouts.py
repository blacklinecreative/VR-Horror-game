"""What the soldiers of the battlefield shout. Every voice is invented from words by Qwen3-TTS VoiceDesign (Apache 2.0); nobody real is copied.
  python bake_shouts.py say  WORK MODELS     makes WORK/shout/<group><n>_<take>.wav
  python bake_shouts.py pack WORK SOUNDS     trims, levels and writes SOUNDS/duel_<group><n>.ogg (WORK/shout/pick.json says which take, 0 if nothing)"""
import json, os, subprocess, sys, time
MEN = ["a gruff, hoarse Northern English soldier, male, about forty", "a young, high-strung Scottish soldier, male, about twenty", "a deep-voiced, barrel-chested Welsh sergeant, male, about fifty", "a raspy, weathered Irish soldier, male, about forty-five",
       "a strong young English soldier, male, about twenty-five, clear ringing voice", "a rough, gravelly West Country soldier, male, about thirty-five", "a commanding British officer, male, about forty-five, a hard carrying voice", "a frightened English farm boy turned soldier, male, about nineteen"]
LOUD = "Yelling at the top of his lungs across a noisy battlefield, raw strained throat, out of breath, urgent, very loud and very fast"
HOW = {
    'order': LOUD + ", barking an order at his men", 'volley': LOUD + ", barking a warning", 'charge': LOUD + ", a furious battle cry, drawn out", 'taunt': "Roaring in anger straight at his enemy, aggressive, snarling, loud, out of breath",
    'help': "Badly wounded, crying out in agony and fear, voice breaking, sobbing for breath, desperate", 'faint': "Badly wounded and very weak, groaning, trembling, breathless, pleading, quiet", 'warn': LOUD + ", a sudden alarmed warning to a friend", 'praise': LOUD + ", fierce and glad, cheering on a friend",
    'worry': LOUD + ", worried for a friend", 'captain': LOUD + ", in awe and excitement", 'rout': "Screaming in panic while running for his life, terrified, breathless, very loud, very fast", 'glory': "Bellowing with joy and relief after a won battle, voice cracking, exhausted, very loud", 'loss': LOUD + ", horrified, grief in his voice",
    'aye': LOUD + ", eager, answering an order", 'thanks': "Shouting, out of breath, relieved, just saved from death, loud", 'recruit': LOUD + ", a sergeant shouting to a new recruit beside him", 'promote': "Loud and proud, an officer speaking to a soldier in front of his men after a battle, warm, slow and firm, out in the open", 'thin': LOUD + ", desperate, warning his friends",
    'advance': LOUD + ", driving his men forward", 'taken': "Bellowing in triumph, out of breath, fierce joy, very loud, right after winning a hard fight", 'counter': LOUD + ", alarmed, bracing his men", 'foul': LOUD + ", harsh and threatening, driving his men on",
}
LINES = { # group: (who, what)
    'order': [(6, "Form up! Form up!"), (2, "Hold the line!"), (6, "Shields! Lock shields!"), (2, "Forward! Push them back!"), (0, "Stay together! Stay together!"), (5, "Close that gap!"), (3, "On me! On me!"), (6, "Second rank, forward!")],
    'volley': [(6, "Archers! Loose!"), (0, "Arrows! Take cover!"), (4, "Shields up! Arrows!")],
    'charge': [(2, "Charge!"), (4, "For the king!"), (0, "Attack! Attack!"), (3, "For home!"), (5, "Come on, you dogs!")],
    'taunt': [(0, "You're mine!"), (5, "Come here! Come here!"), (3, "I'll have your head!"), (2, "Is that all you've got?"), (4, "Come on then! Come on!"), (0, "Stand still and die!"), (1, "Over here, coward!"), (5, "That one! Get that one!")],
    'help': [(7, "Help! Somebody help me!"), (1, "My leg! Oh God, my leg!"), (4, "Don't leave me here! Please!"), (5, "Get me up! Get me up!"), (7, "Over here! I'm hurt! Over here!"), (0, "I can't move my arm!")],
    'faint': [(7, "Please... help me..."), (3, "Water... water, please..."), (1, "It hurts... it hurts..."), (7, "I want to go home..."), (0, "Don't go... stay with me...")],
    'warn': [(4, "Behind you!"), (0, "Watch your back!"), (1, "On your left!"), (1, "On your right!"), (5, "Here they come!")],
    'praise': [(0, "That's it! Another one down!"), (4, "Well struck!"), (2, "Keep going! Keep going!"), (3, "Ha! Did you see that?")],
    'worry': [(4, "You're bleeding! Step back!"), (2, "Stay on your feet!")],
    'captain': [(0, "Make way for the captain!"), (4, "That's their captain! Bring him down!")],
    'rout': [(1, "Run! Run for your lives!"), (0, "Fall back! Fall back!"), (4, "The captain is dead! He's dead!"), (5, "Retreat! Retreat!"), (7, "Wait for me! Wait!"), (3, "Leave it! Just run!")],
    'glory': [(2, "Victory! Victory!"), (4, "They're running! They're running!"), (0, "We did it! We did it, lads!"), (3, "Go on! Run, you cowards!")],
    'loss': [(1, "No! No, no, no!"), (4, "He's down! Somebody help him!"), (5, "We're losing them! Hold on!")],
    # The squad: what your own men answer, what a sergeant tells a recruit, and what an officer says when he hands you your men
    'aye': [(4, "Aye! With you!"), (5, "Right behind you!"), (3, "You heard the order! Move!"), (0, "Yes! Come on, lads!")],
    'thanks': [(1, "Thank you! Thank you, friend!"), (4, "That was close! I owe you one!"), (5, "Good! Back in line!")],
    'recruit': [(2, "Stay by the banner! Stay close!"), (2, "With me, recruit! Hold here!"), (2, "Good lad! Keep that blade up!")],
    'promote': [(6, "You there! You fight well. These men are yours now. Lead them."), (6, "Well fought, soldier. You have earned this.")],
    'thin': [(5, "There's only a few of us left!"), (4, "They got him! Close the gap!")],
    # The campaign: from one banner to the next, and into the city
    'advance': [(6, "On to the next banner! Move!"), (2, "Forward, lads! Don't let them breathe!"), (5, "Take that banner down!"), (6, "To the gate! To the gate!"), (2, "Into the city! Follow me!"), (6, "Up the street! Keep moving!")],
    'taken': [(2, "It's ours! The banner is ours!"), (0, "They've broken! Keep pushing!"), (4, "Ours! Ha! Who wants the next one?")],
    'counter': [(6, "They're coming back! Hold them!"), (0, "Here they come again! Stand fast!")],
    'foul': [(5, "Don't let them through!"), (0, "Push them back into the mud!"), (3, "Kill them! Kill them all!")],
}
ALL = [(f'{g}{i + 1}', who, g, t) for g, l in LINES.items() for i, (who, t) in enumerate(l)]

def say(work, models):
    import soundfile as sf, torch; from qwen_tts import Qwen3TTSModel
    torch.set_num_threads(int(os.environ.get('THREADS', '3'))); m = Qwen3TTSModel.from_pretrained(f'{models}/Qwen3-TTS-12Hz-1.7B-VoiceDesign', device_map='cpu', dtype=getattr(torch, os.environ.get('DTYPE', 'float32'))); m.model.speech_tokenizer.model.float(); out = f'{work}/shout'; os.makedirs(out, exist_ok=True)
    for k in range(int(os.environ.get('FIRST', '0')), int(os.environ.get('TAKES', '2'))):
        todo = sorted((l for l in ALL if not os.path.exists(f'{out}/{l[0]}_{k}.wav') and (not os.environ.get('ONLY') or l[2] in os.environ['ONLY'].split(','))), key=lambda l: len(l[3]))
        for j in range(0, len(todo), 8):
            g = todo[j:j + 8]; torch.manual_seed(100 + k * 7 + j); t = time.time(); a, sr = m.generate_voice_design(text=[l[3] for l in g], language=['English'] * len(g), instruct=[f'{MEN[l[1]].capitalize()}. {HOW[l[2]]}.' for l in g], max_new_tokens=70)
            for l, x in zip(g, a): sf.write(f'{out}/{l[0]}_{k}.wav', x, sr)
            print(k, j, len(todo), [round(len(x) / sr, 1) for x in a], round(time.time() - t), 's', flush=True)

def pack(work, sounds):
    import numpy as np, soundfile as sf; p = f'{work}/shout/pick.json'; pick = json.load(open(p)) if os.path.exists(p) else {}; size = 0
    for id, _, g, _ in ALL:
        x, sr = sf.read(f'{work}/shout/{id}_{pick.get(id, 0)}.wav', dtype='float32'); n = int(sr * .02); e = np.sqrt(np.convolve(x ** 2, np.ones(n) / n, 'same')); on = np.where(e > e.max() * .05)[0]; x = x[max(0, on[0] - int(.03 * sr)):on[-1] + int(.12 * sr)].copy(); b = int(.1 * sr); x[-b:] *= np.linspace(1, 0, b); far = g not in ('faint', 'taunt', 'warn', 'aye', 'thanks', 'recruit', 'promote')
        # Outside, across a field: no room, a little of the hill that answers, and a throat that is pushed to its limit
        f = 'highpass=f=130,equalizer=f=2400:t=q:w=1.1:g=4,acompressor=threshold=-22dB:ratio=3.5:attack=4:release=90:makeup=2,asoftclip=type=tanh:threshold=0.8,apad=pad_dur=0.5' + (',aecho=0.9:0.7:140|310:0.13|0.07' if far else ',aecho=0.9:0.8:60:0.06') + ',aresample=44100'
        r = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(sr), '-ac', '1', '-i', '-', '-af', f, '-f', 'f32le', '-ac', '1', '-'], input=x.tobytes(), capture_output=True, check=True); y = np.frombuffer(r.stdout, np.float32); q = np.sqrt(np.convolve(y ** 2, np.ones(4410) / 4410, 'same')); y = y * ((.075 if g == 'faint' else .19) / np.sqrt((q[q > q.max() * .3] ** 2).mean())); y = np.tanh(y)
        o = f'{sounds}/duel_{id}.ogg'; subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', '44100', '-ac', '1', '-i', '-', '-c:a', 'libvorbis', '-q:a', '2', o], input=y.astype(np.float32).tobytes(), check=True); size += os.path.getsize(o)
    print(len(ALL), 'shouts', size // 1024, 'KB', ', '.join(f'{g}: {len(l)}' for g, l in LINES.items()))

if __name__ == '__main__':
    if sys.argv[1] == 'say': say(*sys.argv[2:4])
    elif sys.argv[1] == 'pack': pack(*sys.argv[2:4])
    else: print(json.dumps({l[0]: l[3] for l in ALL}))
