# House of Worlds

WebXR games for the Meta Quest browser (Quest 2, 3 and 3S) that turn your own home into another place at the same size and shape.
You walk through it for real. Haunted Asylum, Endless Palace, The Heist and The Duel are ready to play; Tiny World is on the home screen but not built yet.

**Play:** https://blacklinecreative.github.io/VR-Horror-game/ (in Meta Quest Browser)
**Desktop test:** https://blacklinecreative.github.io/VR-Horror-game/?desktop=1

## Status

- [x] Stage 1: mapping, saving, realignment, wireframe, desktop test house
- [x] Stage 2: asylum rooms, flashlight, proximity passthrough, heartbeat, pause, rooms that change while out of sight
- [x] Stage 3: monster, spatial sound, jump scares, flashlight battery, health
- [x] Stage 4: patient files, vents, key, win and lose

## Endless Palace

Two ways to play. **The Siege**: portals open in the walls and monsters come through. Throw fire with both hands, block, tear shields away, grab things and monsters and fling them, call down a storm with both hands together, pick a blessing after every hall and beat a boss in every fourth. It works with controllers (trigger: fire, grip: grab or shield) and with bare hands (pinch, fist, flat palm; both palms over the eyes: real room).

**The story**: a grey, sleeping palace with nine halls. Ten story chapters, six spells you draw in the air, twelve side quests, endless errands, a dragon to hatch and raise, twenty golden feathers and a merchant. Progress is kept in the browser of the headset.

## The Heist

The Crane Museum is full of stolen things, and you take them back. Eight big jobs over one to three floors, then odd jobs without end. Guards whose red cone of sight follows their head and stops at walls and tall furniture, cameras, roaming spotlights, and lasers that blink. Crack safes with your wrist, cut glass, lift key cards. Coins, a jammer and sleep darts, a shop, and four levels: Rookie, Pro, Master and Ghost. Guards never go faster than a walk. How many there are depends on how much floor the home has; very small homes get lasers and cameras only.

## Privacy

Room maps stay in the headset's browser storage. Backups are files you save yourself; `.gitignore` blocks them from this repo.

## Code

Plain ES modules, no build step. Three.js 0.188.0 from a CDN.

| File | Job |
|---|---|
| `js/geom.js` | Alignment and floor-plan maths (no Three.js) |
| `js/house.js` | The house map: rooms, doorways, furniture, hazards, room graph |
| `js/scan.js` | The headset's own room scan (Quest 3 and 3S, or Space Setup on Quest 2) turned into that map, and finding the player's place from it |
| `js/app.js` | Flow and menu screens |
| `js/anchors.js` | Persistent spatial anchors and drift correction |
| `js/view.js` | Wireframe, passthrough veil and blackout dome |
| `js/asylum.js` | Asylum rooms, props, lamp, flashlight, dust |
| `js/textures.js`, `assets/` | Photo-scanned surfaces and the shader that uses them |
| `tools/bake_textures.py` | Makes `assets/` from [Poly Haven](https://polyhaven.com) scans (CC0, free for any use) |
| `js/sight.js` | Which rooms could be in view, so hidden ones can change |
| `js/safety.js` | Distance to anything solid, and when to show the real room |
| `js/home.js`, `js/modes.js` | Home screen, and the list of worlds on it |
| `tools/posters.js`, `tools/bake_posters.cjs` | Render the home screen pictures of the palace, heist and tiny worlds |
| `assets/fonts/` | Title fonts, each with its open licence |
| `js/asylum-game.js`, `js/palace-game.js`, `js/heist-game.js`, `js/duel-game.js` | One file per world: its flow, menus and what is remembered |
| `js/stage.js` | Shared by the palace and the heist: aiming, choices, speech, captions, the way to the next hall |
| `js/palace-data.js`, `js/palace-steps.js` | The story and quests as plain lists, and every kind of thing a quest can ask |
| `js/duel-shield.js`, `js/duel-shade.js` | The Duel: the shield as a solid board that his own sword has to go round, and the shadows the sun throws |
| `js/palace-siege.js`, `js/palace-foes.js`, `js/palace-powers.js`, `js/siege-fx.js` | The Siege: the run and both hands, the enemies, waves and blessings as plain lists, fire and portals |
| `js/xr-hands.js` | Turns tracked bare hands into what a controller gives |
| `js/palace-look.js`, `js/halls.js`, `js/shell.js`, `js/scenery.js` | The nine halls, built to fit the real rooms |
| `js/heights.js`, `js/overhead.js` | Everything above the first storey: vaults, balconies and painted ceilings of the halls; what waits above the lamps in the asylum |
| `tools/views/` | Builds the kingdom around the palace and the night streets around the museum in Blender, and bakes them with their distances for the windows |
| `js/palace-hands.js`, `tools/bake_hands.py` | Gloved hands with fingers that close around things: reach, grab, carry, let go, put in place |
| `js/palace-craft.js`, `js/palace-props.js` | What you work at and with: alchemy stand, potting bench, scales, desk, chest, plinths, satchel, and everything that goes on them |
| `js/spoken.js`, `js/voice-list.js` | Finds the recording for a spoken line by who says it and the words. Made by `tools/bake_voices.py` |
| `tools/clouds.html`, `tools/bake_heights.py` | Make the sea of clouds below the palace, and prepare the ceiling paintings |
| `js/security.js` | Guards, cameras, spotlights and lasers as pure maths, tested on their own |
| `js/heist-data.js`, `js/heist-steps.js` | The jobs as plain lists, and every kind of thing a job can ask |
| `js/duel-anatomy.js` | The map of a body: arteries, organs and ribs, what a cut opens, and how long somebody lasts who is bleeding |
| `js/duel-motion.js` | How an opponent's arms move: every movement has momentum and flows into the next |
| `js/duel-touch.js` | Blades that bind and press, footprints and drag marks in the sand, and breath |
| `js/duel-hands.js`, `js/duel-foe.js`, `js/duel-moves.js` | The player's body and the weight of a weapon, the opponent's body, and the sword forms, blows, plate and decisions |
| `js/duel-body.js`, `js/duel-gear.js`, `js/duel-gore.js`, `js/duel-place.js`, `js/duel-view.js` | What the duel draws: armoured fighters, blades, stone chips and dust, the arenas, and what you see when hurt |
| `js/heist-gear.js`, `js/heist-places.js`, `js/museum-look.js` | What the heist draws, where it may stand, and the eleven museum rooms |
| `js/lit.js`, `js/light.js`, `js/models.js`, `js/art.js` | Realistic light baked while loading, scanned objects, paintings |
| `js/people.js`, `js/dragon.js`, `js/palace-cast.js`, `js/magic.js` | Characters, the dragon, wand and spells |
| `tools/bake_people.py`, `tools/fit_joints.py` | Make the people from MakeHuman parts |
| `js/director.js` | What the monster does and when scares may happen, including the safety rules |
| `js/goal.js` | The round's aim: files that lead to the key, and vents to seal |
| `js/places.js` | Safe spots for vents, files and the key, each with room to stand |
| `js/props.js`, `js/note.js` | Draw those things; captions and pages to read |
| `js/paths.js` | Where the monster can walk: through doorways, never through walls |
| `js/round.js` | One round: turns the director's decisions into pictures, sound and vibration |
| `js/monster.js`, `tools/bake_monster.py` | The monster's still poses, and the script that sculpts them |
| `js/torch.js`, `js/battery.js` | Flashlight with battery gauge, health tag |
| `js/batch.js` | Geometry helpers shared by rooms and flashlight |
| `js/audio.js`, `js/takes.js`, `js/sound-list.js` | Spatial sound; real recordings, credited in `SOUNDS.md` |
| `js/synth.js` | Made-up sounds that stand in until a recording has loaded |
| `js/panel.js` | Hand menu and mini map |
| `js/input-xr.js`, `js/input-desktop.js` | Controllers, or keyboard and mouse |

Run locally with `python3 -m http.server`, then open `http://localhost:8000/?desktop=1`. Run the tests with `npm test`.

## Credits

- Scanned surfaces, objects and skies: [Poly Haven](https://polyhaven.com), CC0.
- People: made with [MakeHuman](http://www.makehumancommunity.org) base mesh, hair and suits, CC0. Wizard robe by **maciekg** and medieval dress by **punkduck**, both CC-BY, from the [MakeHuman community asset packs](http://static.makehumancommunity.org/assets/assetpacks.html), changed to fit.
- Paintings: public domain images from the Art Institute of Chicago and The Metropolitan Museum of Art open access collections. Ceiling paintings by Giovanni Battista Tiepolo, from The Met.
- The windows of the palace and the museum look out on whole places, not flat pictures. Every picture in `assets/views/` comes with the distance of everything in it, and `Lit.view()` in `js/lit.js` follows each line of sight until it meets something, so near things slide past far ones as you walk. To make them again, download the Poly Haven models and textures named in `tools/views/*.py`, run `kingdom.py` and `street.py` with Blender's Python, then `bake.py`.
- The clouds below the palace are computed by `tools/clouds.html`; the skies above them are Poly Haven photographs.
- [Three.js](https://threejs.org), MIT. Fonts carry their own licences in `assets/fonts/`.

## Sounds

The asylum plays real recordings from Freesound, all of them CC0. `SOUNDS.md` lists who recorded what. `tools/bake_sounds.py` cuts them. The music follows the monster (`js/score.js`): low while it is away, building as it closes in, silent just before and after a fright. The heartbeat that warns about walls is separate and always works.
