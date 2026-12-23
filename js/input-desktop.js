// Desktop stand-in for the headset. The grey sample house plays the part of the real room seen through passthrough.
import * as THREE from 'three';
import { applyRigid, compose, dist, identity, invert, pointInPoly } from './geom.js';
import { furnitureParts } from './house.js';

const KEYS = { Space: 'trigger', Enter: 'finish', KeyZ: 'undo', KeyB: 'room', KeyM: 'menu' };

export class DesktopInput {
  constructor(dom, realHouse) {
    this.real = realHouse; this.queue = []; this.keys = new Set(); this.last = performance.now();
    this.pos = [0, 1.6, 0]; this.yaw = 0; this.pitch = -0.3;
    this.refFromReal = identity();
    this.head = new THREE.Matrix4(); this.hasHead = true;
    this.point = { ok: true, solid: true, matrix: new THREE.Matrix4(), tip: new THREE.Vector3(), origin: new THREE.Vector3(), dir: new THREE.Vector3() };
    this.menu = { ok: false, pos: new THREE.Vector3() };
    const typing = (e) => e.target instanceof HTMLInputElement;
    addEventListener('keydown', (e) => {
      if (e.repeat || typing(e) || e.ctrlKey || e.metaKey) return;
      this.keys.add(e.code);
      if (KEYS[e.code]) { this.queue.push(KEYS[e.code]); e.preventDefault(); }
      if (/^Digit[1-9]$/.test(e.code)) this.queue.push(`button:${+e.code[5] - 1}`);
      if (e.code === 'KeyR') this.recenter(!e.shiftKey);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    dom.addEventListener('mousedown', (e) => {
      if (document.pointerLockElement === dom) { if (e.button === 0) { this.queue.push('trigger'); this.mouse = true; } } else dom.requestPointerLock()?.catch?.(() => {});
    });
    addEventListener('mouseup', () => { this.mouse = false; });
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== dom) return;
      this.yaw -= e.movementX * 0.0025;
      this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch - e.movementY * 0.0025));
    });
  }

  /** Simulates holding the Oculus button. withTransform=false imitates a headset that cannot say how far it moved. */
  recenter(withTransform) {
    const T = { x: (Math.random() - 0.5) * 3, y: 0, z: (Math.random() - 0.5) * 3, yaw: (Math.random() - 0.5) * 3 };
    this.refFromReal = compose(invert(T), this.refFromReal);
    this.onReset?.(withTransform ? T : null);
  }

  target() {
    const cp = Math.cos(this.pitch), d = [-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp];
    let best = null;
    const plane = (y, poly) => {
      const t = (y - this.pos[1]) / d[1];
      if (!(t > 0) || t > 6 || (best && t > best.t)) return;
      const p = [this.pos[0] + d[0] * t, y, this.pos[2] + d[2] * t];
      if (!poly || pointInPoly([p[0], p[2]], poly)) best = { t, p, poly };
    };
    plane(0, null);
    for (const f of this.real.furniture) for (const k of furnitureParts(f)) plane(k.height, k.points);
    if (!best) return [this.pos[0] + d[0], this.pos[1] + d[1], this.pos[2] + d[2]];
    const corners = best.poly || [...this.real.rooms.flatMap((r) => r.corners), ...this.real.doorways.flatMap((k) => [k.a, k.b]), ...this.real.hazards.flatMap((k) => k.points)];
    for (const c of corners) if (dist(c, [best.p[0], best.p[2]]) < 0.15) return [c[0], best.p[1], c[1]];
    return best.p;
  }

  get held() { return !!this.mouse || this.keys.has('Space'); }
  get squeezed() { return this.keys.has('Enter') || this.keys.has('KeyE'); }
  update() {
    const now = performance.now(), dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    const k = (c) => (this.keys.has(c) ? 1 : 0), f = k('KeyW') - k('KeyS'), s = k('KeyD') - k('KeyA'), v = dt * 1.4 / (f && s ? Math.SQRT2 : 1);
    this.pos[0] += (-Math.sin(this.yaw) * f + Math.cos(this.yaw) * s) * v;
    this.pos[2] += (-Math.cos(this.yaw) * f - Math.sin(this.yaw) * s) * v;
    const M = this.refFromReal;
    this.head.makeRotationFromEuler(new THREE.Euler(this.pitch, this.yaw + M.yaw, 0, 'YXZ')).setPosition(...applyRigid(M, this.pos));
    this.point.tip.set(...applyRigid(M, this.target()));
    this.point.origin.setFromMatrixPosition(this.head); this.point.dir.set(0, 0, -1).transformDirection(this.head);
    this.point.matrix.copy(this.head).multiply(new THREE.Matrix4().makeTranslation(0.16, -0.18, -0.25)); // torch hand
    return this.queue.splice(0);
  }
  pulse() {}
}
