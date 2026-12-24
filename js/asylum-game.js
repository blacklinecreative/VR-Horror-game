// Haunted Asylum: ties the rooms, the flashlight and the round to the app.
import * as THREE from 'three';
import { Asylum } from './asylum.js';
import { Flashlight } from './torch.js';
import { Round } from './round.js';
import { Surfaces } from './textures.js';

const clock = (t) => `${Math.floor(t / 60)} min ${Math.floor(t % 60)} s`;

export class Game {
  constructor(app) {
    this.id = 'asylum'; this.name = 'the asylum'; this.title = 'The asylum'; this.app = app; this.fog = new THREE.FogExp2(0x070a08, 0.12);
    app.sound.record(true); this.surfaces = new Surfaces(app.renderer); this.surfaces.ready.then(() => { app.dirty = true; });
    this.world = new Asylum(this.surfaces); this.torch = new Flashlight(this.surfaces, app.settings.hand); this.round = new Round(app, this);
    this.extras = [this.torch.group, this.torch.dust, ...this.round.extras];
  }
  get loaded() { return this.surfaces.loaded; }
  get summary() { return this.round.goal ? this.round.summary : ''; }
  setDetail(n) { this.surfaces.setDetail(n); this.torch.setDetail(n); }
  fresh() { this.round.director = null; }
  resume(house) { this.torch.setHand(this.app.settings.hand); this.round.resume(house); }
  buttons(b) { return [b(`Flashlight: ${this.torch.on ? 'on' : 'off'}`, () => this.switchTorch())]; }
  action(a) { if (a === 'trigger') this.switchTorch(); }
  switchTorch() { const { app } = this; if (this.round.note.reading) return this.round.closePage(); const ok = this.torch.toggle(); app.sound.play('click', null, { gain: ok ? 0.5 : 0.25 }); app.input.pulse(ok ? 0.3 : 0.12, 30); app.dirty = true; }

  frame({ dt, seconds, wall, world, running, inp, shown }) {
    const { app } = this; this.torch.group.visible = world && inp.point.ok;
    if (world) {
      this.world.update(seconds, dt, app.here()?.id ?? this.world.lampRoom, this.torch.on && inp.point.ok ? this.torch.level : 0, { p: app.headHouse(), dir: app.dirHouse(), level: Math.abs(inp.head.elements[9]) < 0.7 });
      inp.point.matrix.decompose(this.torch.group.position, this.torch.group.quaternion, this.torch.group.scale); this.torch.update(seconds, app.headRef);
    } else this.torch.dust.visible = false;
    const over = running && this.round.update(dt, seconds); if (over) this.finish(over, wall);
    this.round.strip(dt, seconds, shown);
  }

  finish(how, wall = performance.now()) {
    const { app } = this; app.menuOpen = true;
    if (how !== 'won') { app.go('dead'); return; }
    const t = this.round.goal.time; let best = null; try { best = +localStorage.getItem('asylum.best') || null; if (!best || t < best) localStorage.setItem('asylum.best', String(t)); } catch { /* not critical */ }
    app.go('won', { time: t, best }); app.sound.play('unlock', null, { gain: 0.95, must: true }); this.cheer = wall + 7500;
  }

  screen(s, b, { map }) {
    const { app } = this, again = (label) => [b(label, () => { this.round.start(app.house); app.play(); }, 'main'), b('Leave the asylum', () => app.go('home'))];
    if (s.name === 'dead') return { title: 'It got you', text: `You lasted ${clock(this.round.director.time)}. ${this.round.summary}\nThis is your real room, and nothing is moving. Take a breath.`, big: true, buttons: again('Try again') };
    if (s.name === 'won') return { title: 'You got out', text: `The front door opens, and you are home. ${clock(s.time)}.${s.best ? s.time < s.best ? ` Your fastest escape: ${clock(s.best)} before.` : ` Your best: ${clock(s.best)}.` : ''}\n${this.round.summary}`, big: true, buttons: again('Play again') };
    if (s.name === 'ready') return { title: 'Before you go in', text: 'Find 4 files on the walls. The last one leads to the key, and the key gets you out.\nVent rattling? Stand 3 feet away and aim at it for 3 seconds, or something gets in.\nIt only moves when you look away. Hold the light on it for 4 seconds and it runs. The battery refills while the light is off. Look down for your health.\nWalk slowly and never reach past furniture. Your real room fades in when you almost touch a wall.\nB or Y: real room and pause. X: menu. Trigger: flashlight.', map,
      buttons: [this.loaded ? b('Enter the asylum', () => app.play(), 'main') : b('Loading the asylum, one moment...', () => {}), b('Back', () => app.go('home'))] };
    return null;
  }

  dispose() { this.app.sound.record(false); this.surfaces.dispose(); this.world.rooms.forEach((e) => this.world.drop(e.group)); }
}
