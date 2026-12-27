// Quest controllers -> app actions. Button order comes from the oculus-touch-v2 WebXR input profile:
// 0 trigger, 1 grip, 3 thumbstick, 4 A/X, 5 B/Y.
import * as THREE from 'three';
import { Grasp, readHand, Signs } from './xr-hands.js';

// The yellow ball sits just ahead of the controller. The ball, not the plastic, marks the recorded spot.
export const TIP = new THREE.Vector3(0, 0, -0.05);

export class XRInput {
  constructor(renderer, settings) {
    this.renderer = renderer; this.settings = settings; this.down = {};
    this.head = new THREE.Matrix4(); this.hasHead = false;
    this.point = { ok: false, matrix: new THREE.Matrix4(), tip: new THREE.Vector3(), origin: new THREE.Vector3(), dir: new THREE.Vector3(), solid: false };
    this.menu = { ok: false, pos: new THREE.Vector3() };
    const hand = () => ({ ok: false, p: new THREE.Vector3(), q: new THREE.Quaternion(), trigger: false, grip: false, side: 'r', stop: false, aim: null, bare: null }); this.fingers = false; this.bare = false; this.signs = new Signs(); this.grasp = { left: new Grasp(), right: new Grasp() }; this.hands = { main: hand(), off: hand() }; // where the fists really are, for holding things
  }

  update(frame) {
    const actions = [], session = this.renderer.xr.getSession(), ref = this.renderer.xr.getReferenceSpace();
    this.point.ok = this.menu.ok = this.hands.main.ok = this.hands.off.ok = false; this.pads = {}; this.move = [0, 0]; this.run = false; this.flick = 0; this.stick = [0, 0]; this.held = false; this.squeezed = false; this.bare = false; this.hands.main.bare = this.hands.off.bare = null; this.hands.main.stop = this.hands.off.stop = false; const seen = [], now = performance.now(), dt = Math.min(0.05, (now - (this.last || now)) / 1000); this.last = now;
    if (!frame || !session || !ref) return actions;
    const vp = frame.getViewerPose(ref);
    this.hasHead = !!vp;
    if (vp) this.head.fromArray(vp.transform.matrix);
    for (const src of session.inputSources) {
      if (src.hand) { this.bare = true; if (this.fingers) this.real(src, frame, ref, dt, actions, seen); continue; }
      if (!src.gamepad || src.targetRayMode !== 'tracked-pointer' || src.hand) continue;
      const main = src.handedness === this.settings.hand || (session.inputSources.length === 1);
      this.pads[main ? 'main' : 'menu'] = src.gamepad;
      const pose = frame.getPose(src.targetRaySpace, ref), H = this.hands[main ? 'main' : 'off'], grip = src.gripSpace && frame.getPose(src.gripSpace, ref);
      if (grip) { H.ok = true; H.p.copy(grip.transform.position); H.q.copy(grip.transform.orientation); H.trigger = !!src.gamepad.buttons[0]?.pressed; H.grip = !!src.gamepad.buttons[1]?.pressed; H.side = src.handedness === 'left' ? 'l' : 'r'; }
      if (pose) { H.aim = (H.aim || new THREE.Vector3()).set(0, 0, -1).applyQuaternion(pose.transform.orientation);
        if (main) {
          const m = this.point.matrix.fromArray(pose.transform.matrix);
          this.point.ok = true; this.point.solid = !pose.emulatedPosition;
          this.point.origin.setFromMatrixPosition(m); this.point.dir.set(0, 0, -1).transformDirection(m);
          this.point.tip.copy(TIP).applyMatrix4(m);
        } else {
          this.menu.ok = true; this.menu.pos.setFromMatrixPosition(new THREE.Matrix4().fromArray(pose.transform.matrix));
        }
      }
      if (main) { this.held = !!src.gamepad.buttons[0]?.pressed; this.squeezed = !!src.gamepad.buttons[1]?.pressed; this.stick = [src.gamepad.axes[2] || 0, src.gamepad.axes[3] || 0]; } if (src.handedness === 'left') { this.move = [src.gamepad.axes[2] || 0, src.gamepad.axes[3] || 0]; this.run = !!src.gamepad.buttons[3]?.pressed; } else this.flick = src.gamepad.axes[2] || 0; // the left one moves you, whichever hand holds the sword
      const map = main ? { 0: 'trigger', 1: 'finish', 4: 'undo', 5: 'room' } : { 4: 'menu', 5: 'room' };
      for (const [i, action] of Object.entries(map)) {
        const key = `${src.handedness}${i}`, now = !!src.gamepad.buttons[i]?.pressed;
        if (now && !this.down[key]) actions.push(action);
        this.down[key] = now;
      }
    }
    const sign = this.fingers && this.hasHead ? this.signs.step(seen, new THREE.Vector3().setFromMatrixPosition(this.head).toArray(), dt) : null; if (sign) actions.push(sign);
    return actions;
  }

  /** A hand without a controller. A pinch is the trigger, a fist is the grip, a flat palm held up is the shield. */
  real(src, frame, ref, dt, actions, seen) {
    const left = src.handedness === 'left', main = src.handedness === this.settings.hand, H = this.hands[main ? 'main' : 'off'], at = (this.joints ||= {})[src.handedness] ||= Array.from({ length: 25 }, () => [0, 0, 0]); let i = 0;
    for (const space of src.hand.values()) { const p = frame.getJointPose?.(space, ref)?.transform.position; if (!p) return; if (i < 25) { at[i][0] = p.x; at[i][1] = p.y; at[i][2] = p.z; } i++; } if (i < 25) return;
    const r = readHand(at, src.handedness), m = this.head.elements, g = this.grasp[src.handedness].step(r, [-m[8], -m[9], -m[10]], dt), was = this.down[`${src.handedness}pinch`]; seen.push({ r, j: at }); H.ok = true; H.bare = r; H.p.set(...r.p); H.q.set(...r.q); H.side = left ? 'l' : 'r'; H.trigger = g.pinch; H.grip = g.fist; H.stop = g.stop;
    const pose = frame.getPose(src.targetRaySpace, ref); if (pose) { const M = new THREE.Matrix4().fromArray(pose.transform.matrix); H.aim = (H.aim || new THREE.Vector3()).set(0, 0, -1).transformDirection(M); if (main) { this.point.matrix.copy(M); this.point.ok = true; this.point.solid = !pose.emulatedPosition; this.point.origin.setFromMatrixPosition(M); this.point.dir.copy(H.aim); this.point.tip.set(...at[9]); } else { this.menu.ok = true; this.menu.pos.set(...at[0]); } } else H.aim = (H.aim || new THREE.Vector3()).set(...r.along);
    if (main) { this.held = g.pinch; this.squeezed = g.fist || g.stop; this.stick = [0, 0]; if (g.pinch && !was) actions.push('trigger'); } this.down[`${src.handedness}pinch`] = g.pinch;
  }

  pulse(strength, ms, which = 'main') {
    try { this.pads?.[which]?.hapticActuators?.[0]?.pulse(strength, ms)?.catch?.(() => {}); } catch { /* no haptics */ }
  }
}
