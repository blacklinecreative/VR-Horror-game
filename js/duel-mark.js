// What shows you where to go on a big battlefield: the banners with their flags, the ring in which one has to stand, and an arrow on the ground.
import * as THREE from 'three';
import { flag, pole } from './duel-field.js';
import { Label } from './magic.js';
import { RING } from './duel-war.js';

const RED = [0.46, 0.030, 0.034], BLUE = [0.06, 0.13, 0.44], GOLD = [0.95, 0.62, 0.2], PALE = [1.15, 1.1, 1.0], clamp = (x, a, b) => Math.max(a, Math.min(b, x)), turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const LOW = -4.6; // how far down a flag is when it has been taken in

const flat = (w, h, uniforms, frag) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms, vertexShader: 'varying vec2 v; void main() { v = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }', fragmentShader: `varying vec2 v; uniform float uT, uA, uK, uW; ${frag}` })); m.renderOrder = 4; m.visible = false; return m; };

export class Marks {
  /** Kit: from duel-place.js. root: where it all hangs. */
  constructor(G, Kit) { this.G = G; this.Kit = Kit; this.root = new THREE.Group(); this.root.visible = false; G.root.add(this.root); this.poles = []; this.label = new Label(); G.root.add(this.label.mesh);
    const u = () => ({ uT: { value: 0 }, uA: { value: 0 }, uK: { value: 0 }, uW: { value: 0 } });
    // The ring fills up like a clock while the banner comes down: blue is yours, and it turns red when they are winning it back
    this.ring = flat(RING * 2.1, RING * 2.1, u(), 'void main() { float r = length( v ) * 1.05; float d = abs( r - 1.0 ), e = smoothstep( 0.024, 0.006, d ), a = atan( v.x, v.y ) / 6.2832 + 0.5; bool on = a < uK; vec3 c = on ? vec3( 0.35, 0.62, 1.0 ) : mix( vec3( 1.0, 0.86, 0.62 ), vec3( 1.0, 0.24, 0.14 ), uW ); float s = on ? 1.0 : 0.45 + 0.2 * sin( uT * 3.0 ) * uW; gl_FragColor = vec4( c, ( e * s + 0.05 * smoothstep( 1.0, 0.72, r ) * ( on ? 1.0 : 0.3 ) ) * uA * step( r, 1.03 ) ); }');
    this.arrow = flat(0.62, 0.62, u(), 'void main() { float a = 0.0; for ( int i = 0; i < 3; i ++ ) { float y = v.y + 0.62 - float( i ) * 0.52 - 0.05, d = abs( y + abs( v.x ) * 0.75 ); a += smoothstep( 0.13, 0.07, d ) * smoothstep( 0.62, 0.55, abs( v.x ) ) * ( 0.35 + 0.65 * smoothstep( 0.2, 1.0, sin( uT * 4.0 - float( i ) * 0.9 ) ) ); } gl_FragColor = vec4( 1.0, 0.84, 0.46, min( 1.0, a ) * uA ); }');
    this.root.add(this.ring, this.arrow); }
  /** points: [{ at }]. */
  begin(points, yaw) {
    const { G } = this; while (this.poles.length < points.length) { const P = new THREE.Group(), hang = (c, m) => { const g = new THREE.Group(), k = new this.Kit(); flag(k, [0.05, 7.15, 0], 0, 2.5, 1.65, c, m); g.add(...k.meshes(G.place.mats)); P.add(g); return g; }, k = new this.Kit(); pole(k, 'wood', [0, 0, 0], [0.03, 7.4, 0], 0.075, 0.045, { col: 0.9 }); k.box('gold', [0.03, 7.4, 0], [0.16, 0.30, 0.16], { col: [0.8, 0.52, 0.16] }); for (let i = 0; i < 9; i++) { const a = i * 0.7; k.box('stone', [Math.sin(a) * 0.32, 0, Math.cos(a) * 0.32], [0.30, 0.20 + 0.05 * (i % 3), 0.26], { yaw: a, col: 0.8 }); } P.add(...k.meshes(G.place.mats)); this.root.add(P); this.poles.push({ P, red: hang(RED, GOLD), blue: hang(BLUE, PALE), y: 0, up: 0 }); }
    this.poles.forEach((o, i) => { o.P.visible = i < points.length; if (points[i]) { o.P.position.set(points[i].at[0], 0, points[i].at[1]); o.P.rotation.y = yaw + 0.5; } }); this.root.visible = true; this.t = 0; this.step(0, true);
  }
  step(dt, now = false) {
    const { G } = this, B = G.battle, F = B.front, e = G.eye; if (!this.root.visible || !F) return; this.t += dt; const k = now ? 1 : 1 - Math.exp(-dt * 2.2);
    F.list.forEach((P, i) => { const o = this.poles[i]; if (!o) return; const down = clamp(P.k / 0.86, 0, 1), up = P.mine ? 1 : 0; o.y += (down - o.y) * k; o.up += (up - o.up) * k; o.red.position.y = LOW * o.y; o.red.visible = o.up < 0.02 && !(P.mine && o.y > 0.97); o.blue.position.y = LOW * (1 - o.up); o.blue.visible = P.mine && o.y > 0.9; });
    const P = F.now, at = B.points[P.i].at, dx = at[0] - e.x, dz = at[1] - e.z, d = Math.hypot(dx, dz), over = !!G.over || G.hero.dead, R = this.ring.material.uniforms; this.ring.position.set(at[0], 0.035, at[1]); R.uT.value = this.t; R.uK.value = P.mine ? 1 : P.k; R.uW.value = P.pull < 0 && d < RING + 4 ? 1 : 0; R.uA.value += ((over || P.mine ? 0 : clamp((30 - d) / 14, 0, 1) * 0.85) - R.uA.value) * k; this.ring.visible = R.uA.value > 0.02;
    // The arrow lies before your feet as long as it is far, or behind you
    const w = d > 3 && G.army.ground ? G.army.ground.way(B.points[P.i].flow, e.x, e.z, ...at) : [dx / (d || 1), dz / (d || 1)], a = Math.atan2(w[0], w[1]), off = Math.abs(turn(a - Math.atan2(G.look.x, G.look.z))), A = this.arrow.material.uniforms, busy = G.foes.some((f) => !f.dead && f.gap < 3.5), want = !over && d > RING + 2 && !busy && (d > 16 || off > 0.7) ? 0.85 : 0; this.yaw = this.yaw === undefined || now ? a : this.yaw + turn(a - this.yaw) * Math.min(1, dt * 5); A.uT.value = this.t; A.uA.value += (want - A.uA.value) * k; this.arrow.visible = A.uA.value > 0.02; this.arrow.position.set(e.x + Math.sin(this.yaw) * 1.45, 0.03, e.z + Math.cos(this.yaw) * 1.45); this.arrow.rotation.y = this.yaw + Math.PI;
    const near = d < RING, line = near ? (P.k >= 0.85 && P.last && !F.boss ? 'Beat their best man' : B.theirs ? `${B.theirs} of them hold it` : `${Math.round(P.k * 100)}% yours`) : `${Math.round(d)} m. ${P.i + 1} of ${F.list.length}`; this.label.update(dt, over || P.mine || (near && d < 2.2) ? null : [at[0], 8.6, at[1]], P.name, line, [e.x, e.y, e.z]);
  }
  end() { this.root.visible = false; this.label.update(1, null); this.label.mesh.visible = false; }
  dispose() { this.end(); this.G.root.remove(this.root, this.label.mesh); for (const o of this.poles) o.P.traverse((m) => m.geometry?.dispose()); this.poles = []; for (const m of [this.ring, this.arrow]) { m.geometry.dispose(); m.material.dispose(); } }
}
