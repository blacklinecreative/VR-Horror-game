"""Cuts the games' sounds out of real recordings from Freesound and writes assets/sound/, js/sound-list.js and SOUNDS.md.

The recordings come from the published dataset benjamin-paine/freesound-laion-640k on Hugging Face (never from the site itself).
Needs: numpy, scipy, requests, ffmpeg with libopus.   python3 tools/bake_sounds.py CACHE_FOLDER [duel_]
Every line below says which recording, which seconds of it, and what is done to it.
"""
import concurrent.futures as cf, json, os, subprocess, sys, time
import numpy as np
from scipy.signal import butter, istft, sosfiltfilt, stft

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); OUT = f'{ROOT}/assets/sound'; SR = 48000
SOURCES = {int(k): v for k, v in json.load(open(f'{HERE}/sounds.json')).items()}

# name: (loudness of its loudest moment in dB, [(recording, from, to, {hp, lp, dn: noise removal 0-1, rate, out: fade at the end})])
HITS = {
    # --- the patient ---
    'breath': (-19, [(240867, .95, 4.1, {}), (240867, 4.75, 7.5, {}), (353663, 3.6, 7.4, {'dn': .6}), (353663, 11.7, 15.6, {'dn': .6}), (353663, 20.3, 24.6, {'dn': .6}), (353663, 28.9, 32.6, {'dn': .6})]),
    'near': (-16, [(353147, .35, 3.2, {}), (353663, 7.6, 10.6, {'dn': .6, 'rate': .88}), (240867, 8.9, 11.35, {'rate': .85})]),
    'step': (-19, [(505836, a, a + .52, {'dn': .7, 'hp': 45}) for a in (3.98, 4.46, 5.02, 5.93, 6.98, 7.5)]),
    'steps': (-20, [(362777, .55, 4.2, {}), (362777, 6.6, 10.2, {}), (612694, 5.6, 9.2, {'dn': .5}), (505836, 3.9, 7.9, {'dn': .6})]),
    'scream': (-10, [(435651, .05, 2.24, {}), (567892, .05, 2.2, {}), (333832, 0, 4.0, {}), (580320, .1, 4.6, {})]),
    'moan': (-18, [(362678, 15, 17.6, {}), (362678, 19.6, 23, {}), (362678, 23.4, 26.2, {}), (362678, 26.6, 30, {}), (362678, 30.4, 35.6, {}), (399163, 0, 4.6, {})]),
    'flee': (-13, [(245222, .55, 4.2, {'dn': .4}), (245429, .2, 6.6, {}), (267177, 0, 8.6, {})]),
    'hurt': (-11, [(504626, 0, 1.55, {}), (369324, 5.2, 6.6, {'hp': 40}), (369324, 20.1, 21.8, {'hp': 40})]),
    # --- voices ---
    'whisper': (-20, [(143902, .6, 8.8, {}), (193811, 1.5, 7.2, {}), (193811, 7.2, 12.4, {}), (193811, 12.2, 16.8, {}), (515239, 0, 9.6, {}), (515239, 11.2, 19.6, {}), (175944, 0, 7.4, {}), (175944, 11.6, 23.2, {})]),
    'words': (-18, [(332822, .4, 9, {}), (332822, 11.2, 20.2, {}), (332822, 21.8, 30.4, {}), (273060, 0, 10.2, {}), (273060, 9.8, 19.6, {})]),
    'cry': (-22, [(482806, .8, 10, {'dn': .5}), (482806, 14, 21.6, {'dn': .5}), (359154, 2.6, 10.2, {}), (359154, 7.6, 15, {}), (368388, 1.6, 8.6, {'dn': .5})]),
    'giggle': (-21, [(365632, .25, 2.45, {'dn': .5}), (365632, 2.55, 4.8, {'dn': .5}), (616088, 0, 2.5, {}), (616086, 1.05, 3.3, {}), (367493, 1.1, 1.72, {'dn': .5}), (86991, 1.6, 4.5, {})]),
    'hum': (-23, [(193938, 0, 6.6, {'dn': .5}), (193938, 7.6, 13.6, {'dn': .5}), (193938, 21.4, 33, {'dn': .5}), (555630, 4, 8.9, {}), (218034, 6.9, 20, {'dn': .4})]),
    # --- the building ---
    'creak': (-20, [(590149, .1, 4.4, {}), (590152, 0, 2.5, {}), (590156, 0, 3, {}), (590153, 0, 2.2, {'dn': .4}), (393796, .3, 2.5, {}), (393796, 4.65, 7.3, {}), (393801, 0, 6.3, {})]),
    'slam': (-13, [(440260, .08, 2, {}), (440265, .08, 2.4, {}), (440261, .05, 1.36, {})]),
    'knock': (-17, [(347585, 0, 1.1, {}), (506105, .15, 1.48, {}), (452793, .62, 2.2, {'dn': .4}), (615427, .4, 2.2, {})]),
    'clang': (-18, [(147058, 3.6, 7.4, {}), (147058, 18.6, 25, {}), (147058, 25.4, 29.2, {}), (507469, 1.6, 5.4, {}), (507469, 7.3, 11.2, {}), (396561, .2, 4.4, {})]),
    'drip': (-25, [(162116, 5.55, 7.2, {}), (162116, 8.55, 9.8, {}), (162116, 12.35, 14.2, {}), (162116, 19.95, 21.6, {}), (162116, 24.9, 26.4, {}), (162116, 33.2, 34.8, {})]),
    'scrape': (-20, [(104361, 4, 9.2, {'dn': .5}), (104361, 10.6, 13.4, {'dn': .5}), (482226, 6.6, 10.4, {'dn': .4}), (482226, 13.4, 17.4, {'dn': .4})]),
    'pipes': (-21, [(625616, .8, 3.2, {'dn': .4}), (625616, 8.6, 11.8, {'dn': .4}), (172411, .5, 7, {}), (172411, 17, 23, {}), (380005, 1.5, 7.6, {'dn': .3})]),
    'chain': (-13, [(486285, 7, 9.35, {}), (368465, 1.8, 6.4, {}), (486285, 3, 5.6, {})]),
    'rattle': (-15, [(274766, .1, 2.2, {}), (274766, 5.2, 8.1, {}), (274766, 11, 13.7, {}), (274766, 14.9, 18, {}), (274766, 21.9, 24.8, {}), (274766, 27.4, 30.2, {})]),
    'burst': (-11, [(104352, .42, 2.95, {}), (104352, 2.95, 6, {}), (587442, 2.88, 4.6, {}), (587442, 5, 7.3, {}), (326044, .55, 2, {})]),
    'nail': (-14, [(540139, a, a + .56, {}) for a in (.27, .97, 1.57, 2.13, 2.68, 3.24)]),
    'jingle': (-22, [(493242, 0, 1.6, {}), (493242, 2.0, 3.7, {}), (467197, .3, 1.9, {}), (467197, 3.2, 5, {}), (467197, 5.7, 7.5, {})]),
    'rustle': (-24, [(449127, 0, .75, {}), (449127, 1.5, 2.1, {}), (449127, 3.1, 3.9, {}), (449127, 4.7, 5.45, {}), (181774, .35, 2.5, {}), (181774, 2.7, 4.45, {})]),
    'page': (-20, [(59879, .1, 1.8, {'dn': .3}), (59880, 0, 1.35, {'dn': .3}), (181774, .35, 2.5, {})]),
    'click': (-18, [(410359, 0, .14, {}), (370890, .02, .3, {}), (508071, 0, .2, {})]),
    'flicker': (-24, [(574100, 1.7, 5, {'dn': .4}), (574100, 7.4, 9.8, {'dn': .4}), (457438, .55, 2.8, {'dn': .3})]),
    'unlock': (-16, [(407305, 1.9, 9.4, {'dn': .4})]),
    # --- music: single moments ---
    'sting': (-11, [(341668, 0, 2.65, {}), (578363, .08, 4.4, {}), (222517, 0, 6, {}), (271945, 0, 1.8, {}), (567539, .8, 6.4, {})]),
    'swell': (-18, [(491274, 0, 16.5, {}), (491275, 0, 16.6, {}), (491276, 0, 16.6, {})]),
    'rise': (-15, [(231562, 5.6, 13.35, {'cut': 1})]),
}
# name: (average loudness, recording, from, seconds, channels, {}) - they repeat without a seam
LOOPS = {
    'bed': (-25, 595856, 6, 44, 2, {}), 'dread': (-22, 465858, 19, 44, 2, {}), 'close': (-20, 39632, 19, 36, 2, {'hp': 90}), 'hunt': (-22, 570725, 6, 29, 2, {}),
    'boiler': (-27, 460780, 4, 24, 1, {}), 'fridge': (-29, 370935, 4, 20, 1, {}), 'buzz': (-32, 518099, 26, 18, 1, {'hp': 80}), 'wind': (-27, 440962, 6, 26, 1, {'lp': 4200}), 'static': (-33, 620124, 11, 4.5, 1, {'hp': 150}),
    'musicbox': (-28, 546072, 13.4, 24.2, 1, {'dn': .5, 'gap': 1}), 'musicbox2': (-28, 385953, 6.8, 43, 1, {'dn': .5, 'gap': 1}),
}
# --- The Duel: the same, in files that start with duel_ ---
DUEL = {
    'clash': (-13, [(319599, 0, 1.25, {}), (319600, 0, .8, {}), (319601, 0, 1.2, {}), (319602, 0, .8, {}), (319603, 0, 1.3, {}), (611765, 1.05, 1.9, {}), (611765, 2.1, 2.9, {}), (611765, 6.35, 7.1, {}), (440069, .14, 1.4, {}), (547042, 0, 1.2, {}), (547036, 0, 1.2, {}), (464437, 0, .7, {}), (464438, .1, .6, {}), (464439, .05, .9, {})]),
    'swing': (-21, [(277322, 0, .33, {}), (390775, .15, .5, {}), (390776, .12, .5, {}), (390777, .04, .33, {}), (422512, 0, .35, {}), (422511, 0, .3, {}), (422494, 0, .33, {}), (422495, 0, .33, {}), (60013, 0, .36, {})]),
    'plate': (-13, [(616492, .06, .5, {}), (588277, 0, .7, {}), (588277, 9.05, 9.8, {}), (588277, 14.02, 14.8, {}), (570006, .03, 2.0, {}), (570008, .03, 2.2, {}), (467120, 10.55, 11.4, {'dn': .4})]),
    'shield': (-14, [(588277, 2.48, 3.1, {}), (588277, 4.86, 5.4, {}), (588277, 11.92, 12.5, {}), (536066, 0, .33, {})]),
    'crack': (-15, [(621977, 0, .6, {}), (621977, .78, 1.45, {}), (621977, 1.56, 2.3, {}), (336624, .6, 1.7, {'dn': .4}), (336624, 1.65, 2.8, {'dn': .4})]),
    'shatter': (-10, [(438328, 1.15, 2.4, {'dn': .3}), (438328, 3.1, 5.0, {'dn': .3}), (512246, 0, 1.4, {})]),
    'flesh': (-15, [(395370, .02, 1.2, {}), (395372, .1, .8, {}), (395373, .18, .8, {}), (403532, 5.45, 5.8, {}), (411671, 0, .4, {}), (195952, 0, .42, {}), (607909, 1.6, 2.5, {'dn': .4}), (535354, 1.25, 2.1, {'dn': .4}), (406582, .3, 1.0, {'dn': .4})]),
    'cheer': (-17, [(619036, 16.8, 24, {}), (619036, 27.3, 35, {}), (430046, .1, 8.5, {}), (346689, 4.4, 13, {}), (346685, 2.6, 11.5, {})]),
    'boo': (-18, [(438395, 0, 1.6, {}), (504621, 1.4, 8, {}), (504621, 40.3, 46, {}), (486203, 27, 34, {})]),
    'horn': (-15, [(512490, .1, 5.8, {}), (482686, .3, 7.4, {}), (539956, .05, 2.2, {'dn': .3})]),
    'drum': (-19, [(459876, 0, 1.4, {})]),
    'sand': (-25, [(264124, 6.9, 7.75, {'dn': .5}), (383490, 5.6, 6.6, {'dn': .5}), (383490, 2.95, 3.35, {'dn': .5}), (511781, 9.0, 9.5, {'dn': .5}), (455062, 3.0, 3.5, {'dn': .4}), (455062, 5.6, 5.85, {'dn': .4}), (455062, 8.55, 8.85, {'dn': .4})]),
    'fall': (-14, [(514299, .1, 1.3, {'dn': .3}), (395331, .04, .82, {}), (346692, .45, .95, {}), (346695, .58, 1.1, {})]),
    'effort': (-19, [(144907, 2.58, 2.95, {}), (144907, 5.08, 5.45, {}), (502053, .05, .36, {}), (502053, 2.78, 3.26, {}), (159388, 3.28, 3.68, {}), (159388, 5.37, 5.65, {}), (464495, .1, .46, {}), (464494, .08, .4, {}), (464493, 0, .3, {})]),
    'pain': (-15, [(399626, .5, .95, {}), (483253, 13.45, 14.1, {}), (483253, 17.2, 17.85, {}), (483253, 5.65, 6.05, {}), (502053, 10.55, 11.05, {}), (502053, 8.88, 10.2, {}), (464432, .02, .6, {}), (464431, .2, .72, {})]),
    'hurt': (-15, [(442716, .08, .85, {}), (502053, 7.12, 7.52, {}), (502053, 3.7, 4.14, {}), (159388, 7.82, 8.2, {}), (464434, .05, .4, {})]),
    'death': (-12, [(432057, .02, 1.3, {}), (345452, .12, 1.75, {}), (345451, .04, 1.6, {}), (345450, .04, 1.7, {})]),
    'scream': (-12, [(432057, .02, 1.3, {}), (477748, 4.15, 5.4, {}), (442716, 2.5, 5.4, {})]),
    'summon': (-18, [(481960, .75, 1.6, {}), (394338, 0, 1.6, {})]), 'draw': (-18, [(464436, .15, 1.0, {}), (464435, .75, 1.9, {}), (481960, 8.7, 9.6, {})]),
    'loose': (-14, [(384917, .28, .9, {}), (384915, .15, .8, {}), (384918, .04, .8, {}), (542559, .42, 1.3, {}), (542517, .64, 1.6, {})]),
    'stick': (-15, [(521242, .28, .7, {}), (521242, 2.88, 3.3, {}), (521242, 6.17, 6.6, {}), (384911, .44, .95, {})]),
    'quiver': (-24, [(449127, 0, .75, {}), (449127, 3.1, 3.9, {})]), 'bend': (-27, [(590153, 0, 1.0, {'dn': .4}), (393796, .3, 1.2, {})]), 'chime': (-20, [(467197, .3, 1.9, {}), (493242, 0, 1.6, {})]),
    # --- steel on steel that stays, and the body inside the armour ---
    'grind': (-19, [(519413, 5.9, 6.7, {}), (519413, 8.1, 8.65, {}), (519413, 11.0, 11.7, {}), (519413, 13.6, 14.2, {}), (632097, 5.0, 5.6, {}), (632097, 12.2, 12.75, {}), (209700, 1.35, 2.0, {}), (209700, 3.7, 4.4, {}), (209700, 17.75, 18.4, {})]),
    'rattle': (-24, [(511503, 13.2, 13.85, {'dn': .4}), (511503, 6.35, 6.85, {'dn': .4}), (511503, 2.95, 3.4, {'dn': .4}), (511503, 11.45, 12.0, {'dn': .4}), (443746, .1, .5, {}), (443746, .8, 1.25, {}), (443746, 1.45, 1.9, {}), (384902, 0, .5, {'dn': .4})]),
    'inhale': (-25, [(435825, 5.55, 7.25, {'dn': .5}), (426297, 7.15, 8.8, {'dn': .5}), (426297, 13.45, 15.35, {'dn': .5}), (426297, 19.95, 21.55, {'dn': .5})]), 'exhale': (-24, [(435825, 10.8, 12.9, {'dn': .4}), (435825, 20.1, 21.3, {'dn': .4}), (426297, 9.9, 12.2, {'dn': .5}), (426297, 22.8, 24.8, {'dn': .5})]),
    'pant': (-21, [(481733, 4.65, 5.75, {'dn': .4}), (481733, 7.6, 8.65, {'dn': .4}), (481733, 12.1, 13.4, {'dn': .4}), (481733, 27.3, 28.4, {'dn': .4}), (481733, 32.3, 33.4, {'dn': .4})]),
    'heart': (-17, [(83972, .1, .8, {}), (83972, 1.4, 2.05, {})]), 'crash': (-15, [(612079, 0, 1.7, {}), (489767, .1, 1.0, {}), (376665, 9.6, 12.4, {'dn': .4})]),
    'dig': (-21, [(320485, .25, .75, {'dn': .3}), (320485, 1.05, 1.55, {'dn': .3}), (320485, 2.5, 3.0, {'dn': .3}), (320485, 3.25, 3.75, {'dn': .3}), (505169, .1, 1.5, {'dn': .3})]),
    'warcry': (-12, [(621335, .7, 4.4, {}), (621336, .4, 4.7, {}), (621337, .65, 3.7, {}), (621338, .4, 4.1, {}), (621339, .55, 3.75, {}), (621341, .5, 3.45, {}), (621342, 1.35, 5.05, {}), (623449, .45, 4.05, {})]),
    'roar': (-13, [(621371, 1.7, 6.8, {}), (621373, 1.85, 7.2, {}), (438414, .45, 2.2, {}), (491405, .2, 5.4, {})]),
    'agony': (-13, [(416536, .05, 1.7, {}), (416541, .1, 1.1, {}), (243377, .25, 3.55, {}), (243380, .3, 2.15, {}), (243381, .15, 2.3, {}), (325548, 1.05, 3.0, {}), (325548, 4.65, 6.95, {}), (325548, 14.1, 16.4, {}), (621385, .95, 4.9, {}), (583592, 16.9, 18.75, {})]),
    'stonestep': (-24, [(465299, 1.65, 1.95, {}), (465299, 3.35, 3.65, {}), (465299, 5.0, 5.3, {}), (465299, 7.55, 7.85, {}), (465299, 9.2, 9.5, {}), (465299, 10.1, 10.45, {})]),
    'grass': (-25, [(571933, 0, .5, {}), (571933, 1.95, 2.4, {}), (571933, 5.7, 6.15, {}), (571933, 6.65, 7.1, {}), (571933, 9.65, 10.0, {}), (571936, 3.75, 4.5, {})]),
    'boulder': (-14, [(554148, 0, 2.5, {}), (554148, 4, 6.55, {}), (554148, 8, 10.2, {}), (162672, .85, 2.75, {})]),
    'bell': (-17, [(147913, .15, 7, {}), (147913, 4.6, 11, {})]),
}
DUEL_LOOPS = {'crowd': (-24, 480723, 3, 29, 2, {}), 'windhigh': (-30, 440962, 6, 26, 1, {})}
# --- The Endless Palace: files that start with palace_. The names are those of the made-up sounds they replace, and so are the notes: harp and bell on C, glass on G, choir on C major ---
PALACE = {
    'sparkle': (-15, [(620672, .1, 2.2, {}), (360835, .12, 2.9, {'hp': 200}), (360834, .12, 2.9, {'hp': 200}), (590079, .15, 2.8, {'dn': .5, 'hp': 200})]),
    'cast': (-14, [(506939, .3, 2.6, {}), (171100, 0, 1.3, {}), (442774, 0, 1.5, {'dn': .3}), (105986, .2, 1.3, {'dn': .3})]),
    'wake': (-14, [(522694, .4, 5.4, {}), (521885, 5, 8.2, {'dn': .4}), (418164, .5, 5.9, {'dn': .4})]),
    'done': (-15, [(578782, 0, 2.7, {'dn': .4}), (578781, 0, 2.6, {'dn': .4}), (610703, 0, 2.6, {})]),
    'grey': (-17, [(152721, .25, 2.6, {}), (431976, .4, 4.4, {}), (338344, 1.6, 5.4, {'dn': .4}), (582300, 3.6, 7.3, {'dn': .5})]),
    'boom': (-16, [(430978, 0, 3.6, {}), (512389, 0, 2.2, {}), (165109, 6, 9.4, {})]),
    'chirp': (-13, [(511430, .42, 1.25, {'dn': .5, 'hp': 200}), (511430, 2.15, 3.1, {'dn': .5, 'hp': 200}), (519193, 0, 1.25, {'dn': .5, 'hp': 200}), (179309, .06, .7, {'hp': 200}), (35891, 8.75, 9.45, {'dn': .4, 'hp': 200})]),
    'purr': (-19, [(436542, .3, .95, {'dn': .4}), (176964, 6.45, 7.95, {'dn': .5}), (176964, 10.25, 11.9, {'dn': .5})]),
    'roar': (-15, [(85568, 0, 1.8, {}), (442964, .6, 2.3, {'dn': .5}), (565954, .1, 1.35, {'dn': .3}), (431727, 0, 4.6, {'dn': .3})]),
    'flap': (-17, [(389634, .05, .6, {}), (437963, 12.72, 13.15, {'dn': .6}), (437963, 15.97, 16.32, {'dn': .6}), (437963, 18.05, 18.6, {'dn': .6})]),
    'fire': (-16, [(267887, 0, 1.15, {}), (105016, .15, 1.7, {}), (522705, .65, 3, {}), (124372, .5, 1.7, {})]),
    'frost': (-15, [(263910, .45, 1.6, {'dn': .4}), (263910, 3.5, 4.55, {'dn': .4}), (263931, .85, 1.85, {'dn': .4}), (263918, .38, 2.45, {'dn': .4})]),
    'zap': (-15, [(570855, 0, 1.5, {}), (404337, .48, 1.1, {'dn': .4}), (404337, 1.22, 1.85, {'dn': .4}), (404337, 0, .4, {'dn': .4})]),
    'crack': (-17, [(250133, .95, 1.6, {'dn': .4}), (203226, 2.35, 3, {}), (336613, 0, 1.6, {}), (585636, .55, 1.5, {})]),
    'coin': (-16, [(492017, .17, .5, {}), (492017, 1.37, 1.76, {}), (492017, 2.27, 2.7, {}), (391942, .22, .95, {}), (391942, 2.47, 2.9, {}), (391942, 6.62, 7.05, {})]),
    'bubble': (-18, [(366110, 134, 135.9, {}), (366110, 139, 140.9, {}), (366110, 146, 147.9, {}), (366110, 153, 154.9, {})]),
    'splash': (-16, [(609945, .08, 1.3, {}), (609951, .12, .9, {}), (440429, .12, .95, {}), (451126, 0, .7, {})]),
    'clunk': (-19, [(94127, 0, .55, {}), (94120, .08, .7, {}), (536758, .08, .9, {'dn': .3})]),
    'block': (-15, [(370203, 0, .7, {}), (337837, .28, 1.8, {}), (371353, 1.77, 2.35, {})]),
    'tick': (-19, [(523464, .6, .85, {}), (523464, 1.62, 1.87, {}), (523464, 2.6, 2.85, {}), (523464, 3.62, 3.87, {})]),
    'page': (-18, [(59879, .1, 1.8, {'dn': .3}), (59880, 0, 1.35, {'dn': .3}), (181774, .35, 2.5, {})]),
    'whoosh': (-19, [(390775, .15, .5, {'rate': .62}), (390776, .12, .5, {'rate': .62}), (422512, 0, .35, {'rate': .62})]),
    'fanfare': (-16, [(456966, 0, 3.4, {}), (578853, .1, 4, {}), (350428, 0, 7.2, {})]),
    'harp': (-20, [(521928, 0, 3.6, {})]), 'bell': (-17, [(373364, 0, 3.6, {'rate': .9932})]), 'glass': (-15, [(373364, 0, 2.7, {'rate': .7441})]), 'pizz': (-18, [(372753, 0, .8, {'rate': .5018})]), 'choir': (-14, [(392172, 0, 5.4, {'rate': 1.0072})]),
}
PALACE_LOOPS = {'garden': (-27, 575037, 1, 27, 1, {}), 'hearth': (-28, 350757, 9, 26, 1, {}), 'stew': (-29, 380828, 52, 20, 1, {}), 'night': (-31, 162008, 20, 30, 1, {}), 'wind': (-28, 575243, 10, 34, 1, {})}
SETS = {'': (HITS, LOOPS, 'TAKES', 'LOOPS', 'The Haunted Asylum'), 'duel_': (DUEL, DUEL_LOOPS, 'DUEL', 'DUEL_LOOPS', 'The Duel'), 'palace_': (PALACE, PALACE_LOOPS, 'PALACE', 'PALACE_LOOPS', 'The Endless Palace')}
API = 'https://datasets-server.huggingface.co/rows?dataset=benjamin-paine%2Ffreesound-laion-640k&config=default&length=1'


def fetch(i, cache):
    p = f'{cache}/{i}.flac'
    if os.path.exists(p): return
    import requests
    for k in range(8):
        try:
            r = requests.get(f"{API}&split={SOURCES[i]['split']}&offset={SOURCES[i]['row']}", timeout=40)
            if r.status_code == 200:
                row = r.json()['rows'][0]['row']; assert row['freesound_id'] == i; b = requests.get(row['audio'][0]['src'], timeout=60)
                if b.status_code == 200: open(p, 'wb').write(b.content); return
        except requests.RequestException: pass
        time.sleep(2 * (k + 1))
    raise SystemExit(f'could not fetch {i}')


def load(cache, i, a, b, ch, rate=1):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{cache}/{i}.flac', '-af', f'atrim={a}:{b},asetpts=PTS-STARTPTS' + (f',aresample={SR},asetrate={int(SR * rate)}' if rate != 1 else ''), '-ac', str(ch), '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, ch).T.astype(np.float64)


def clean(x, o):
    """Rumble out, and hiss turned down wherever it is not covered by the sound itself."""
    x = sosfiltfilt(butter(2, o.get('hp', 32), 'high', fs=SR, output='sos'), x)
    if o.get('lp'): x = sosfiltfilt(butter(4, o['lp'], 'low', fs=SR, output='sos'), x)
    if o.get('dn'):
        _, _, Z = stft(x, SR, nperseg=1024, noverlap=768); m = np.abs(Z); floor = np.percentile(m, 12, axis=-1, keepdims=True) * 1.9; g = np.clip((m - floor * o['dn'] * 1.6) / (m + 1e-9), 1 - o['dn'] * .92, 1)
        k = np.ones(5) / 5; g = np.apply_along_axis(lambda v: np.convolve(v, k, 'same'), -1, g); _, y = istft(Z * g, SR, nperseg=1024, noverlap=768); x = y[:, :x.shape[1]]
    return x


def weigh(x):
    """Loudness in dB of every 50 ms, the way an ear hears it: little bass, a bit more bite."""
    y = sosfiltfilt(butter(1, 110, 'high', fs=SR, output='sos'), x); y = y + .45 * sosfiltfilt(butter(1, 1800, 'high', fs=SR, output='sos'), x); n = 2400
    y = np.pad(y, ((0, 0), (0, -y.shape[1] % n))); return 10 * np.log10((y.reshape(len(y), -1, n) ** 2).mean((0, 2)) + 1e-10)


def gain(x, want, l):
    """To the wanted loudness, but never with so much bass underneath that it would push everything else down."""
    return x * 10 ** (min(want - l, want + 6 - 10 * np.log10(np.sort((np.pad(x, ((0, 0), (0, -x.shape[1] % 2400))).reshape(len(x), -1, 2400) ** 2).mean((0, 2)))[-4:].mean() + 1e-10)) / 20)


def limit(x, top=.82):
    """Rounds off peaks softly instead of clipping them."""
    k = .7 * top; a = np.abs(x); return np.where(a > k, np.sign(x) * (k + (top - k) * np.tanh((a - k) / (top - k))), x)


def hit(cache, i, a, b, o, want):
    x = clean(load(cache, i, a, b, 1, o.get('rate', 1)), o); l = weigh(x); live = np.where(l > l.max() - 46)[0]
    s = max(0, live[0] * 2400 - 240) if a > 0 else 0; e = x.shape[1] if o.get('cut') else min(x.shape[1], (live[-1] + 2) * 2400); x = x[:, s:e]
    top = np.sort(weigh(x))[-4:]; x = gain(x, want, 10 * np.log10((10 ** (top / 10)).mean())); n = x.shape[1]; q = min(n // 4, 288)
    # Starts at the very beginning of the sound, ends in a fade in proportion to its length
    x[:, :q] *= np.linspace(0, 1, q); z = 96 if o.get('cut') else int(min(n * .3, SR * .5)); x[:, -z:] *= np.cos(np.linspace(0, np.pi / 2, z)) ** 1.5; return limit(x)


def loop(cache, i, a, s, ch, o, want):
    """The end runs over into the beginning; a little is repeated on both sides so that the turn never falls on an edge."""
    over = .02 if o.get('gap') else 3.; x = clean(load(cache, i, a, a + s + over, ch), o); n, k = int(s * SR), int(over * SR); f = np.linspace(0, np.pi / 2, k); y = x[:, :n].copy()
    if o.get('gap'): y[:, :k] *= np.sin(f); y[:, -k * 20:] *= np.linspace(1, 0, k * 20)
    else: y[:, :k] = y[:, :k] * np.sin(f) + x[:, n:n + k] * np.cos(f)
    l = weigh(y); y = gain(y, want, 10 * np.log10((10 ** (l / 10)).mean())); e = SR // 4; return limit(np.concatenate([y[:, -e:], y, y[:, :e]], 1))


def write(name, x, rate):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', str(len(x)), '-i', '-', '-c:a', 'libopus', '-b:a', f'{rate}k', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', f'{OUT}/{name}.ogg'], input=x.T.astype(np.float32).tobytes(), check=True)


def main(cache, only=None):
    """only: '' for the asylum, 'duel_' for the duel or 'palace_' for the palace; nothing for all of them. The lists are always written whole."""
    os.makedirs(cache, exist_ok=True); os.makedirs(OUT, exist_ok=True); todo = [k for k in SETS if only is None or k == only]
    need = lambda k: {v[0] for _, l in SETS[k][0].values() for v in l} | {l[1] for l in SETS[k][1].values()}; used = sorted(set().union(*map(need, SETS)))
    with cf.ThreadPoolExecutor(6) as ex:
        list(ex.map(lambda i: fetch(i, cache), sorted(set().union(*map(need, todo))))); jobs = []
        for pre in todo:
            for name, (want, l) in SETS[pre][0].items():
                for k, (i, a, b, o) in enumerate(l): jobs.append(ex.submit(lambda n, *q: write(n, hit(cache, *q), 72), f'{pre}{name}{k + 1}', i, a, b, o, want))
            for name, (want, i, a, s, ch, o) in SETS[pre][1].items(): jobs.append(ex.submit(lambda n, r, *q: write(n, loop(cache, *q), r), pre + name, 96 if ch == 2 else 56, i, a, s, ch, o, want))
        for j in jobs: j.result()
    with open(f'{ROOT}/js/sound-list.js', 'w') as f:
        f.write('// Made by tools/bake_sounds.py. How many takes there are of each sound, and how long each loop runs in seconds.\n')
        for hits, loops, a, b, _ in SETS.values(): f.write(f'export const {a} = {{ ' + ', '.join(f'{k}: {len(l)}' for k, (_, l) in hits.items()) + ' };\n'); f.write(f'export const {b} = {{ ' + ', '.join(f'{k}: {l[3]}' for k, l in loops.items()) + ' };\n')
    with open(f'{ROOT}/SOUNDS.md', 'w') as f:
        f.write('# Sounds\n\nThe games use real recordings from [Freesound](https://freesound.org), cut and levelled by `tools/bake_sounds.py`. All of them are CC0: their makers gave them away for any use. Thank you to everyone here.\n')
        for pre, (hits, loops, _, _, title) in SETS.items():
            roles = {}
            for n, (_, l) in hits.items():
                for v in l: roles.setdefault(v[0], []).append(n)
            for n, l in loops.items(): roles.setdefault(l[1], []).append(n)
            f.write(f'\n## {title}\n\n| Recording | By | Used for |\n|---|---|---|\n')
            for i in sorted(need(pre)): s = SOURCES[i]; f.write(f"| [{s['title'].strip().rstrip('.').replace('|', '/')}](https://freesound.org/people/{s['user'].replace(' ', '%20')}/sounds/{i}/) | {s['user']} | {', '.join(dict.fromkeys(roles[i]))} |\n")
    print(len(used), 'recordings,', sum(sum(len(l) for _, l in S[0].values()) + len(S[1]) for S in SETS.values()), 'files,', sum(os.path.getsize(f'{OUT}/{f}') for f in os.listdir(OUT)) // 1024, 'KB')


if __name__ == '__main__': main(*sys.argv[1:])
