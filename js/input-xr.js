// Quest controllers -> app actions. Button order comes from the oculus-touch-v2 WebXR input profile:
// 0 trigger, 1 grip, 3 thumbstick, 4 A/X, 5 B/Y.
import * as THREE from 'three';

// The yellow ball sits just ahead of the controller. The ball, not the plastic, marks the recorded spot.
export const TIP = new THREE.Vector3(0, 0, -0.05);

export class XRInput {
  constructor(renderer, settings) {
    this.renderer = renderer; this.settings = settings; this.down = {};
    this.head = new THREE.Matrix4(); this.hasHead = false;
    this.point = { ok: false, matrix: new THREE.Matrix4(), tip: new THREE.Vector3(), origin: new THREE.Vector3(), dir: new THREE.Vector3(), solid: false };
    this.menu = { ok: false, pos: new THREE.Vector3() };
    const hand = () => ({ ok: false, p: new THREE.Vector3(), q: new THREE.Quaternion(), trigger: false, grip: false, side: 'r' }); this.hands = { main: hand(), off: hand() }; // where the fists really are, for holding things
  }

  update(frame) {
    const actions = [], session = this.renderer.xr.getSession(), ref = this.renderer.xr.getReferenceSpace();
    this.point.ok = this.menu.ok = this.hands.main.ok = this.hands.off.ok = false; this.pads = {}; this.held = false; this.squeezed = false;
    if (!frame || !session || !ref) return actions;
    const vp = frame.getViewerPose(ref);
    this.hasHead = !!vp;
    if (vp) this.head.fromArray(vp.transform.matrix);
    for (const src of session.inputSources) {
      if (!src.gamepad || src.targetRayMode !== 'tracked-pointer' || src.hand) continue;
      const main = src.handedness === this.settings.hand || (session.inputSources.length === 1);
      this.pads[main ? 'main' : 'menu'] = src.gamepad;
      const pose = frame.getPose(src.targetRaySpace, ref), H = this.hands[main ? 'main' : 'off'], grip = src.gripSpace && frame.getPose(src.gripSpace, ref);
      if (grip) { H.ok = true; H.p.copy(grip.transform.position); H.q.copy(grip.transform.orientation); H.trigger = !!src.gamepad.buttons[0]?.pressed; H.grip = !!src.gamepad.buttons[1]?.pressed; H.side = src.handedness === 'left' ? 'l' : 'r'; }
      if (pose) {
        if (main) {
          const m = this.point.matrix.fromArray(pose.transform.matrix);
          this.point.ok = true; this.point.solid = !pose.emulatedPosition;
          this.point.origin.setFromMatrixPosition(m); this.point.dir.set(0, 0, -1).transformDirection(m);
          this.point.tip.copy(TIP).applyMatrix4(m);
        } else {
          this.menu.ok = true; this.menu.pos.setFromMatrixPosition(new THREE.Matrix4().fromArray(pose.transform.matrix));
        }
      }
      if (main) { this.held = !!src.gamepad.buttons[0]?.pressed; this.squeezed = !!src.gamepad.buttons[1]?.pressed; this.stick = [src.gamepad.axes[2] || 0, src.gamepad.axes[3] || 0]; }
      const map = main ? { 0: 'trigger', 1: 'finish', 4: 'undo', 5: 'room' } : { 4: 'menu', 5: 'room' };
      for (const [i, action] of Object.entries(map)) {
        const key = `${src.handedness}${i}`, now = !!src.gamepad.buttons[i]?.pressed;
        if (now && !this.down[key]) actions.push(action);
        this.down[key] = now;
      }
    }
    return actions;
  }

  pulse(strength, ms, which = 'main') {
    try { this.pads?.[which]?.hapticActuators?.[0]?.pulse(strength, ms)?.catch?.(() => {}); } catch { /* no haptics */ }
  }
}
