// What the player carries: the flashlight with its battery, and the health strip at their chest.
import * as THREE from 'three';
import { Batch, meshes } from './batch.js';
import { Battery, LOW } from './battery.js';
import { rng } from './geom.js';

const CELLS = 8;

/** A heavy old warden's torch: dented steel, taped grip, wire cage over a cracked lens. Points along -z, origin in the hand. */
function shell(mats) {
  const b = new Batch(), r = rng('torch'), tube = (k, z0, z1, R, t, seg = 16) => b.tube(k, [0, 0, z0], [0, 0, z1], R, t, seg, true);
  tube('metal', 0.15, -0.035, 0.0175, 0.5); tube('metal', 0.165, 0.147, 0.0195, 0.35); // body, end cap
  for (let i = 0; i < 9; i++) tube('leather', 0.135 - i * 0.0105, 0.1262 - i * 0.0105, 0.0192 + r() * 0.0012, 0.35 + r() * 0.35); // tape wound round the grip
  tube('metal', -0.03, -0.042, 0.0225, 0.7); for (let i = 0; i < 5; i++) { const R = 0.0205 + i * 0.0026; tube('metal', -0.042 - i * 0.006, -0.0485 - i * 0.006, R, 0.45 + (i % 2) * 0.25, 20); } // flared head
  tube('metal', -0.072, -0.083, 0.0345, 0.75, 22);
  const at = (a, R, z) => [Math.cos(a) * R, Math.sin(a) * R, z]; // wire cage
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 4 + 0.2; b.tube('metal', at(a, 0.033, -0.082), at(a, 0.02, -0.096), 0.0014, 0.9, 6); b.tube('metal', at(a, 0.02, -0.096), at(a + Math.PI, 0.02, -0.096), 0.0014, 0.9, 6); b.tube('metal', at(a + Math.PI, 0.02, -0.096), at(a + Math.PI, 0.033, -0.082), 0.0014, 0.9, 6); }
  for (let i = 0; i < 12; i++) b.tube('metal', at(i * Math.PI / 6, 0.021, -0.095), at((i + 1) * Math.PI / 6, 0.021, -0.095), 0.0014, 0.9, 6);
  b.box('leather', [0, 0.0185, 0.012], [0.011, 0.006, 0.03], 0, 0.25); // slide switch
  for (const [z, s] of [[0.06, 0.05], [-0.055, 0.045]]) b.mark('splatter', [0.004, z > 0 ? 0.0215 : 0.0325, z], [1, 0, 0], [0, 0, -1], s, s, [0, 1, 0]); // old blood
  for (const [k, v] of Object.entries(b.sets)) { if (k === 'marks') continue; for (let i = 0; i < v.uv.length; i++) v.uv[i] *= 7; for (let i = 0; i < v.col.length; i++) v.col[i] *= k === 'metal' ? 0.62 : 0.8; } // close to the eyes, so finer rust
  return meshes(b, mats);
}

export class Flashlight {
  constructor(surfaces, hand = 'right') {
    this.surfaces = surfaces; this.battery = new Battery();
    this.group = new THREE.Group(); this.on = true; this.level = 1; this.next = 0; this.dim = 1;
    const l = this.light = new THREE.SpotLight(0xfff0d8, 0, 11, 0.5, 0.6, 1.5); l.position.set(0, 0, -0.1); l.target.position.set(0, 0, -2);
    l.castShadow = true; l.shadow.mapSize.set(1024, 1024); l.shadow.camera.near = 0.12; l.shadow.bias = -0.0015; l.shadow.normalBias = 0.01; l.shadow.radius = 2.5;
    this.lens = new THREE.Mesh(new THREE.CircleGeometry(0.03, 20).rotateY(Math.PI).translate(0, 0, -0.0835), new THREE.MeshBasicMaterial({ color: 0xfff6dc, fog: false }));
    this.body = shell(surfaces.mats); for (const m of this.body.children) m.castShadow = m.receiveShadow = false; // sits behind its own light
    // Battery gauge: eight little lamps in a slot on the side that faces the player
    this.gauge = new THREE.Group(); const slot = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.005, 0.094), new THREE.MeshBasicMaterial({ color: 0x050505, fog: false }));
    this.cells = new THREE.InstancedMesh(new THREE.BoxGeometry(0.0085, 0.004, 0.0088), new THREE.MeshBasicMaterial({ fog: false }), CELLS); const m = new THREE.Matrix4();
    for (let i = 0; i < CELLS; i++) { this.cells.setMatrixAt(i, m.makeTranslation(0, 0.0022, (CELLS / 2 - 0.5 - i) * 0.0112)); this.cells.setColorAt(i, new THREE.Color(0)); } this.cells.frustumCulled = false;
    this.gauge.add(slot, this.cells); this.setHand(hand); this.shown = '';
    this.group.add(l, l.target, this.body, this.lens, this.gauge);
    this.dust = dust();
  }
  /** Turned towards the player's face, whichever hand holds it. */
  setHand(hand) { this.hand = hand; const s = hand === 'left' ? 1 : -1, a = 0.85; this.gauge.position.set(s * Math.sin(a) * 0.0205, Math.cos(a) * 0.0205, 0.045); this.gauge.rotation.z = -s * a; }
  /** 2 = shadows and dust, 1 = no shadows, 0 = plain. */
  setDetail(n) { this.detail = n; this.light.castShadow = n > 1; this.dusty = n > 0; }
  /** The switch. False when there is no charge left to turn it on with. */
  toggle() { if (!this.on && this.battery.flat) return false; this.on = !this.on; return true; }
  /** Only while the game is running, so pausing costs nothing. */
  drain(dt) { const e = this.battery.use(dt, this.on); if (e) this.on = false; return e; }

  update(seconds, head) {
    const c = this.battery.charge, weak = c < LOW ? 1 - c / LOW : 0;
    if (seconds > this.next) { const dip = Math.random() < 0.12 + 0.3 * weak; this.level = dip ? 0.2 + Math.random() * 0.5 : 0.93 + Math.random() * 0.07; this.next = seconds + (dip ? 0.05 + Math.random() * 0.1 : (0.15 + Math.random() * 3) * (1 - 0.6 * weak)); }
    const power = this.level * this.dim * (1 - 0.45 * weak), cookie = this.light.castShadow ? this.surfaces.beam : null; // three only uses the beam picture together with shadows
    if (this.light.map !== cookie) this.light.map = cookie;
    this.light.intensity = this.on ? (cookie ? 54 : 30) * power : 0; this.lens.material.color.setHex(0xfff6dc).multiplyScalar(this.on ? 0.25 + 0.75 * power : 0.03);
    this.light.color.setRGB(1, 0.87 - 0.2 * weak, 0.69 - 0.32 * weak); // goes yellow as it dies
    const lit = Math.ceil(c * CELLS - 1e-6), blink = c < LOW && Math.floor(seconds * 2.5) % 2 === 0, key = `${lit}${blink}${this.battery.flat}`; // slow enough to be safe for sensitive eyes
    if (key !== this.shown) {
      this.shown = key; const k = new THREE.Color();
      for (let i = 0; i < CELLS; i++) this.cells.setColorAt(i, i < lit && !blink ? k.setHex(this.battery.flat || c < LOW ? 0xff2412 : c < 0.55 ? 0xffa51e : 0x9dff6a) : k.setHex(blink && i === 0 ? 0x5a0c06 : 0x10130f));
      this.cells.instanceColor.needsUpdate = true;
    }
    const d = this.dust, u = d.material.uniforms; d.visible = this.on && this.dusty && this.group.visible;
    if (d.visible) { u.time.value = seconds % 10000; u.head.value.set(...head); u.from.value.copy(this.group.position); u.dir.value.set(0, 0, -1).applyQuaternion(this.group.quaternion); u.level.value = power; }
  }
}

/** Patient tag at the chest: seen by looking down. */
export class HealthBar {
  constructor() {
    this.cv = document.createElement('canvas'); this.cv.width = 512; this.cv.height = 160; this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.081), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, opacity: 0, fog: false, depthTest: false })); this.mesh.renderOrder = 880; this.mesh.visible = false; this.shown = ''; this.dir = null;
  }
  draw(health, low) {
    const key = `${Math.ceil(health / 2)}${low}`; if (key === this.shown) return; this.shown = key;
    const g = this.cv.getContext('2d'), r = rng('tag'); g.clearRect(0, 0, 512, 160);
    g.fillStyle = '#b9b199'; g.beginPath(); g.roundRect(4, 4, 504, 152, 22); g.fill(); g.strokeStyle = '#3b3528'; g.lineWidth = 5; g.stroke();
    g.fillStyle = '#27231b'; g.font = 'bold 30px monospace'; g.textBaseline = 'middle'; g.fillText('PATIENT 217', 28, 38); g.textAlign = 'right'; g.fillText(health > 60 ? 'STABLE' : health > 30 ? 'WEAK' : 'CRITICAL', 484, 38); g.textAlign = 'left';
    g.fillStyle = '#1a1512'; g.fillRect(26, 66, 460, 64); g.fillStyle = low ? '#ff2a1a' : '#a3170f'; g.fillRect(32, 72, 448 * health / 100, 52); g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(32, 72, 448 * health / 100, 14);
    g.fillStyle = '#1a1512'; for (let i = 1; i < 10; i++) g.fillRect(32 + 44.8 * i - 2, 66, 4, 64);
    for (let i = 0; i < 16; i++) { const x = r() * 512, y = r() < 0.5 ? r() * 24 : 136 + r() * 24, R = 8 + r() * 26, f = g.createRadialGradient(x, y, 0, x, y, R); f.addColorStop(0, 'rgba(70,14,8,.75)'); f.addColorStop(1, 'rgba(70,20,8,0)'); g.fillStyle = f; g.fillRect(x - R, y - R, R * 2, R * 2); }
    this.tex.needsUpdate = true;
  }
  /** look = where the head points; show = the asylum is running. */
  update(dt, seconds, head, look, health, show) {
    const m = this.mesh, want = show ? Math.max(0, Math.min(1, (-look[1] - 0.52) / 0.16)) : 0; m.material.opacity += (want * 0.95 - m.material.opacity) * Math.min(1, dt * 8); m.visible = m.material.opacity > 0.02;
    const l = Math.hypot(look[0], look[2]); if (l > 0.3) { const d = [look[0] / l, look[2] / l]; this.dir = this.dir ? this.dir.map((v, i) => v + (d[i] - v) * Math.min(1, dt * 5)) : d; }
    if (!m.visible || !this.dir) return;
    const k = Math.hypot(...this.dir) || 1; m.position.set(head[0] + this.dir[0] / k * 0.4, head[1] - 0.44, head[2] + this.dir[1] / k * 0.4); m.lookAt(...head); this.draw(health, health <= 30 && Math.floor(seconds * 2) % 2 === 0);
  }
}

function dust(n = 260) {
  const r = rng('dust'), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, () => r() * 3), 3));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, head: { value: new THREE.Vector3() }, from: { value: new THREE.Vector3() }, dir: { value: new THREE.Vector3(0, 0, -1) }, level: { value: 1 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float time, level; uniform vec3 head, from, dir; varying float glow;
      void main() {
        vec3 p = position + vec3( sin( time * 0.11 + position.y * 5.0 ), -time * 0.018, cos( time * 0.09 + position.x * 4.0 ) ) * vec3( 0.12, 1.0, 0.12 );
        p = head + mod( p - head, 3.0 ) - 1.5; // the same small cloud follows the player around
        vec3 d = p - from; float l = length( d );
        glow = level * smoothstep( 0.87, 0.97, dot( d / l, dir ) ) * smoothstep( 0.1, 0.4, l ) / ( 0.6 + l * l );
        vec4 mv = viewMatrix * vec4( p, 1.0 ); gl_Position = projectionMatrix * mv;
        gl_PointSize = glow < 0.01 ? 0.0 : clamp( projectionMatrix[1][1] * 2.6 / -mv.z, 1.5, 7.0 );
      }`,
    fragmentShader: `varying float glow; void main() { float a = smoothstep( 0.5, 0.0, length( gl_PointCoord - 0.5 ) ); gl_FragColor = vec4( vec3( 1.0, 0.93, 0.8 ) * a * min( glow, 1.0 ) * 0.42, 0.0 ); }`,
  }));
  m.frustumCulled = false; m.renderOrder = 5; m.visible = false;
  return m;
}
