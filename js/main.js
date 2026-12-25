import * as THREE from 'three';
import { App } from './app.js';
import { progress, putProgress, Store, worth } from './storage.js';
import { XRInput } from './input-xr.js';
import { DesktopInput } from './input-desktop.js';
import { sampleHouse } from './sample-house.js';
import { solidHouse } from './view.js';
import { area, compose, invert, yawOf } from './geom.js';
import { emptyHouse } from './house.js';
import { chosen, select, setRooms } from './home.js';
import { MODES, modeOf } from './modes.js';

const $ = (id) => document.getElementById(id);
const desktop = new URLSearchParams(location.search).get('desktop') === '1';

const settings = { hand: 'right', wide: false };
try { const s = JSON.parse(localStorage.getItem('asylum.settings')); if (s?.hand === 'left') settings.hand = 'left'; settings.wide = s?.wide === true; if ([0, 1, 2].includes(s?.detail)) settings.detail = s.detail; if ([0, 1, 2].includes(s?.detailDuel)) settings.detailDuel = s.detailDuel; settings.nearFurniture = s?.nearFurniture === true; if (s?.sharp === false) settings.sharp = false; } catch { /* use defaults */ }
const saveSettings = () => { try { localStorage.setItem('asylum.settings', JSON.stringify(settings)); } catch { /* not critical */ } };

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, stencil: true, powerPreference: 'high-performance' });
renderer.setClearColor(0x000000, 0);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
renderer.xr.setFoveation(1);
$('stage').append(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 60);
scene.add(camera);
const resize = () => {
  if (renderer.xr.isPresenting) return;
  renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
};
addEventListener('resize', resize); resize();

// Desktop maps are kept apart from the headset map, so testing can never overwrite a real house.
const store = new Store(desktop ? 'asylum.desktop.house' : 'asylum.house');
const input = desktop ? new DesktopInput(renderer.domElement, sampleHouse()) : new XRInput(renderer, settings);
const app = new App({ scene, camera, store, settings, saveSettings, input, desktop, renderer });
renderer.debug.onShaderError = (gl, program) => { app.fault = `graphics error: ${gl.getProgramInfoLog(program)?.trim().slice(0, 160) || 'unknown'}`; if (app.playing) app.buildWorld(); };
globalThis.asylum = { app, renderer, scene }; // for debugging from the console

/** Fetches the picked world: only that one is downloaded. */
async function load(mode) {
  if (!mode.ready) mode = MODES[0];
  try { await app.setGame(mode); } catch (e) { console.error(e); app.say(`${mode.name} did not load. Check the internet connection, then start again.`, 'bad', 20000); }
}

let last = 0;
renderer.setAnimationLoop((time, frame) => {
  const dt = Math.min(0.1, (time - last) / 1000); last = time;
  if (desktop || renderer.xr.isPresenting) {
    app.update(time, dt, frame);
    if (desktop) desktopFrame();
    renderer.render(scene, camera);
  }
});

// ---------- landing page ----------

function listRooms() {
  const box = $('rooms'), h = app.house;
  box.replaceChildren(...h.rooms.map((r) => {
    const row = document.createElement('div'), name = document.createElement('input'), info = document.createElement('span');
    name.value = r.name; name.maxLength = 30; name.setAttribute('aria-label', `Name of ${r.name}`);
    name.onchange = () => { r.name = name.value.trim() || r.name; name.value = r.name; app.save(); };
    info.textContent = `${area(r.corners).toFixed(1)} m²`;
    row.append(name, info);
    return row;
  }));
  $('empty').hidden = h.rooms.length > 0;
  $('export').disabled = !h.rooms.length; setRooms(h.rooms.length);
}
app.onSaved = () => { if (!renderer.xr.isPresenting) listRooms(); };
const status = (text, bad = false, where = 'status') => { $(where).textContent = text; $(where).className = bad ? 'bad' : ''; };
const note = (text) => { $('note').textContent = text; $('note').hidden = false; }; // on the home screen itself

try { const told = sessionStorage.getItem('loaded'); if (told) { sessionStorage.removeItem('loaded'); note(told); } } catch { /* not critical */ }

/** An older copy of the map that holds more than this one. */
let older = null;
async function look() {
  const old = await store.rescue(), h = app.house; older = old && worth(old) > worth(h) ? old : null;
  // Nothing was ever saved here, or it is gone: put the copy back without asking.
  if (older && !h.rooms.length && !store.found && !renderer.xr.isPresenting) { app.house = older; older = null; app.save(); listRooms(); note(`Your map was missing, so the spare copy was put back: ${app.house.rooms.length} rooms.`); }
  $('older').hidden = !older; if (older) $('older').textContent = `Bring back an older map (${older.rooms.length} room${older.rooms.length > 1 ? 's' : ''})`;
}
$('older').onclick = () => {
  if (!older || (app.house.rooms.length && !confirm(`Replace the current map (${app.house.rooms.length} rooms) with the older one (${older.rooms.length} rooms)?`))) return;
  app.house = older; app.save(); listRooms(); status(`Brought back ${older.rooms.length} rooms.`, false, 'mapstatus'); look();
  if (desktop) app.begin(null);
};
$('export').onclick = () => { store.exportFile(app.house); status('Backup saved to this device\'s Downloads, with your rooms and your progress in the games. It is a plan of your home, so keep it private.', false, 'mapstatus'); };
$('import').onclick = () => $('file').click();
$('file').onchange = async () => {
  const file = $('file').files[0]; $('file').value = '';
  if (!file) return;
  try {
    const { house, progress: old } = await store.importFile(file), games = Object.keys(old).filter((k) => k.endsWith('.save'));
    if (app.house.rooms.length && !confirm(`Replace the current map (${app.house.rooms.length} rooms) with this file (${house.rooms.length} rooms)?`)) return;
    app.house = house; app.save(); listRooms(); status(`Loaded ${house.rooms.length} rooms.`, false, 'mapstatus');
    // The games read their progress when they open, so the page starts over once it has been put back
    if (Object.keys(old).length && (!Object.keys(progress()).some((k) => games.includes(k)) || confirm('This file also holds progress in the games. Use it instead of the progress on this device?')) && putProgress(old)) { sessionStorage.setItem('loaded', `Loaded ${house.rooms.length} rooms and your progress in the games.`); location.reload(); return; }
    if (desktop) app.begin(null);
  } catch (e) { status(e.message, true, 'mapstatus'); }
};

const checks = [...document.querySelectorAll('#safety input')];
let supported = false;
const gate = () => { $('enter').disabled = !supported || !checks.every((c) => c.checked); };
checks.forEach((c) => { c.onchange = gate; });

$('wide').checked = settings.wide;
$('wide').onchange = () => { settings.wide = $('wide').checked; saveSettings(); };

$('play').addEventListener('click', () => load(chosen()));
/** Starts VR. `packaged`: this is the store app, which opens straight in VR, so the checks and the choice of world are on the menu in there. */
async function enter(packaged = false) {
  store.protect(); app.packaged = packaged;
  if (!packaged) load(chosen());
  app.sound.unlock(); // sound needs a click, and this is the last one before the headset takes over
  $('enter').disabled = true; status('Starting...');
  // Quest 3 and 3S are twice as fast as Quest 2, so they get a sharper picture, unless that ran slowly before.
  app.sharp = /Quest 3/.test(navigator.userAgent) && settings.sharp !== false; renderer.xr.setFramebufferScaleFactor(app.sharp ? 1.2 : 1);
  let session;
  try {
    session = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['local-floor'], optionalFeatures: ['anchors', 'layers', 'hand-tracking', 'plane-detection', 'mesh-detection', ...(settings.wide ? ['unbounded'] : [])] });
    await renderer.xr.setSession(session);
    const floor = renderer.xr.getReferenceSpace();
    const moved = (e) => { const t = e.transform; return t ? { x: t.position.x, y: t.position.y, z: t.position.z, yaw: yawOf(t.orientation) } : null; };
    floor.addEventListener('reset', (e) => { if (app.wide.state !== 'on') app.onReset(moved(e)); });
    app.begin(session, floor);
    if (settings.wide) {
      // Unbounded space is what lifts the boundary limit. If the headset refuses, everything still works inside the boundary.
      app.wide = { state: 'starting', since: performance.now() };
      session.requestReferenceSpace('unbounded').then((space) => {
        space.addEventListener('reset', (e) => app.onWideReset(moved(e)));
        app.wide = { state: 'starting', since: performance.now(), space };
      }).catch(() => { app.wide = { state: 'refused' }; app.say('This headset refused whole-house mode, so its normal boundary still applies.', 'info', 12000); });
    }
    session.addEventListener('visibilitychange', () => { if (session.visibilityState !== 'visible') app.interrupted(); });
    if ([...(session.supportedFrameRates || [])].includes(72)) session.updateTargetFrameRate?.(72)?.catch(() => {});
    if (session.environmentBlendMode === 'opaque') app.say('This headset is not showing passthrough. Check that it is turned on in Quest settings.', 'bad', 15000);
    status('');
  } catch (e) {
    session?.end().catch(() => {});
    status(`Could not start: ${e.message || e.name}. Allow the passthrough and spatial data prompts, then try again.`, true); gate();
    if (packaged) note(`VR did not open by itself: ${e.message || e.name}. Press Play to start it here.`);
  }
}
$('enter').onclick = () => enter();
app.onWorld = (mode) => { select(mode.id); load(mode); };
renderer.xr.addEventListener('sessionend', () => { app.end(); resize(); listRooms(); look(); checks.forEach((c) => { c.checked = false; }); gate(); status(app.house.rooms.length ? `Session ended. Your map is saved: ${app.house.rooms.length} room${app.house.rooms.length > 1 ? 's' : ''}.` : 'Session ended.'); });

// ---------- desktop ----------

// The pretend real room is drawn on its own canvas underneath, the way passthrough sits under the headset picture.
let realRoot, realScene, realRenderer;
function desktopFrame() {
  input.head.decompose(camera.position, camera.quaternion, camera.scale);
  const M = input.refFromReal;
  realRoot.position.set(M.x, M.y, M.z); realRoot.rotation.set(0, M.yaw, 0);
  if (realRenderer.domElement.width !== renderer.domElement.width || realRenderer.domElement.height !== renderer.domElement.height) realRenderer.setSize(innerWidth, innerHeight);
  realRenderer.render(realScene, camera);
}

if (desktop) {
  document.body.classList.add('desktop');
  realRoot = new THREE.Group();
  realRoot.add(...solidHouse(sampleHouse(), { wall: 0x8d9094, floor: 0x6e6a66, ceiling: 0x55585c, furniture: 0xa09a94, hazard: 0x8a6060 }));
  realScene = new THREE.Scene(); realScene.add(realRoot);
  realRenderer = new THREE.WebGLRenderer({ antialias: true }); realRenderer.setPixelRatio(renderer.getPixelRatio());
  $('stage').prepend(realRenderer.domElement);
  addEventListener('pointerdown', () => app.sound.unlock()); addEventListener('keydown', () => app.sound.unlock());
  if (!app.house.rooms.length && !store.error) app.house = sampleHouse();
  input.onReset = (T) => app.onReset(T);
  $('panel').append(app.panel.canvas);
  const cv = app.panel.canvas;
  const at = (e) => { const r = cv.getBoundingClientRect(); return app.panel.at((e.clientX - r.left) / r.width * cv.width, (e.clientY - r.top) / r.height * cv.height); };
  cv.onmousemove = (e) => { const k = at(e); if (k !== app.panel.hover) { app.panel.hover = k; app.dirty = true; } };
  cv.onmouseleave = () => { app.panel.hover = -1; app.dirty = true; };
  cv.onclick = (e) => app.press(at(e));
  $('sample').onclick = () => { app.house = sampleHouse(); input.refFromReal = { x: 0, y: 0, z: 0, yaw: 0 }; app.save(); start(); };
  $('blank').onclick = () => { app.house = emptyHouse(); app.save(); start(); };
  // Remember where the saved map sits in the pretend house, so a reload is already aligned.
  const KEY = 'asylum.desktop.pose';
  const saved = app.onSaved;
  app.onSaved = () => { saved(); if (app.aligned) localStorage.setItem(KEY, JSON.stringify(compose(invert(input.refFromReal), app.align))); };
  const start = () => {
    load(modeOf(new URLSearchParams(location.search).get('mode') || chosen().id)); app.begin(null);
    if (app.house.rooms.length) {
      let pose = null; try { pose = JSON.parse(localStorage.getItem(KEY)); } catch { /* start unshifted */ }
      app.align = pose && Number.isFinite(pose.yaw) ? compose(input.refFromReal, pose) : app.align;
      app.aligned = true; app.go('home'); app.rebuild();
    }
  };
  start();
} else {
  listRooms(); if (app.house.rooms.length) app.save(); look(); store.protect(); // saving once makes the spare copies of a map from before they existed
  if (store.error) { note(store.error); status(store.error, true, 'mapstatus'); }
  (async () => {
    try { supported = !!navigator.xr && await navigator.xr.isSessionSupported('immersive-ar'); } catch { supported = false; }
    if (!supported) { status('This browser cannot show passthrough VR. Open this page in the browser on your Quest.', true); if (!store.error) note('To play, open this page in the browser on your Quest headset.'); }
    gate(); if (supported && window.getDigitalGoodsService) enter(true); // only there in the store app
  })();
}
