# House of Worlds

WebXR games for the Meta Quest 2 browser that turn your own home into another place at the same size and shape.
You walk through it for real. The first world is Haunted Asylum; Endless Palace, The Heist and Tiny World are on the home screen but not built yet.

**Play:** https://blacklinecreative.github.io/VR-Horror-game/ (in Meta Quest Browser)
**Desktop test:** https://blacklinecreative.github.io/VR-Horror-game/?desktop=1

## Status

- [x] Stage 1: mapping, saving, realignment, wireframe, desktop test house
- [x] Stage 2: asylum rooms, flashlight, proximity passthrough, heartbeat, pause, rooms that change while out of sight
- [x] Stage 3: monster, spatial sound, jump scares, flashlight battery, health
- [x] Stage 4: patient files, vents, key, win and lose

## Privacy

Room maps stay in the headset's browser storage. Backups are files you save yourself; `.gitignore` blocks them from this repo.

## Code

Plain ES modules, no build step. Three.js 0.188.0 from a CDN.

| File | Job |
|---|---|
| `js/geom.js` | Alignment and floor-plan maths (no Three.js) |
| `js/house.js` | The house map: rooms, doorways, furniture, hazards, room graph |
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
| `js/director.js` | What the monster does and when scares may happen, including the safety rules |
| `js/goal.js` | The round's aim: files that lead to the key, and vents to seal |
| `js/places.js` | Safe spots for vents, files and the key, each with room to stand |
| `js/props.js`, `js/note.js` | Draw those things; captions and pages to read |
| `js/paths.js` | Where the monster can walk: through doorways, never through walls |
| `js/round.js` | One round: turns the director's decisions into pictures, sound and vibration |
| `js/monster.js`, `tools/bake_monster.py` | The monster's still poses, and the script that sculpts them |
| `js/torch.js`, `js/battery.js` | Flashlight with battery gauge, health tag |
| `js/batch.js` | Geometry helpers shared by rooms and flashlight |
| `js/audio.js`, `js/synth.js` | Spatial sound; every sound is generated |
| `js/panel.js` | Hand menu and mini map |
| `js/input-xr.js`, `js/input-desktop.js` | Controllers, or keyboard and mouse |

Run locally with `python3 -m http.server`, then open `http://localhost:8000/?desktop=1`. Run the tests with `npm test`.
