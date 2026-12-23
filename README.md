# Asylum Home

A WebXR horror game for the Meta Quest 2 browser that turns your own home into an abandoned asylum at the same size and shape.
You walk through it for real.

**Play:** https://blacklinecreative.github.io/VR-Horror-game/ (in Meta Quest Browser)
**Desktop test:** https://blacklinecreative.github.io/VR-Horror-game/?desktop=1

## Status

- [x] Stage 1: mapping, saving, realignment, wireframe, desktop test house
- [x] Stage 2: asylum rooms, flashlight, proximity passthrough, heartbeat, pause, rooms that change while out of sight
- [ ] Stage 3: monster, sound, jump scares
- [ ] Stage 4: vents, key, win and lose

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
| `js/audio.js` | Generated sounds |
| `js/panel.js` | Hand menu and mini map |
| `js/input-xr.js`, `js/input-desktop.js` | Controllers, or keyboard and mouse |

Run locally with `python3 -m http.server`, then open `http://localhost:8000/?desktop=1`. Run the tests with `npm test`.
