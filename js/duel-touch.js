// Things you can feel without a game telling you so: steel that stops steel, armour that stops a blade, a floor under the point,
// and what the ground keeps of a fight: footprints, furrows, dust and petals.
import * as THREE from 'three';
import { between } from './duel-moves.js';

const V3 = THREE.Vector3, UP = new V3(0, 1, 0), clamp = (x, a, b) => Math.max(a, Math.min(b, x)), arr = (v) => [v.x, v.y, v.z], A = new V3(), B = new V3(), Q = new THREE.Quaternion();
const THICK = 0.016;

/** My blade lies against something. Each contact knows where the thing is now and which side of it the blade came from. */
export class Contacts {
  constructor() { this.list = []; }
  clear() { this.list.length = 0; }
  get blades() { return this.list.filter((c) => c.foe); }
  bound(foe) { return this.list.some((c) => c.foe === foe); }
  /** Two blades. n: from his blade towards mine. */
  blade(foe, n) { const old = this.list.find((c) => c.foe === foe); if (old) return old; const c = { foe, n: n.clone(), t: 0, free: 0, slide: 0, l: 0.5, u: 0.5, press: 0, where: new V3() }; this.list.push(c); return c; }
  /** The edge against a body it could not cut. body: a Fighter; l: how far from the grip. */
  body(body, bone, rest, normal, l) { this.list = this.list.filter((c) => c.body !== body); const c = { body, bone, rest: rest.clone(), normal: normal.clone(), n: new V3(), l, t: 0, free: 0, slide: 0, press: 0, where: new V3() }; this.list.push(c); return c; }

  /** Turns the weapon so that it stays on its own side of everything it touches. H: the Hero, right after his swing. floor: steel does not go into the ground. */
  hold(H, dt, floor) {
    const { swing, W } = H, dir = A.set(0, 1, 0).applyQuaternion(swing.q).clone(), want = H.aimed, off = Math.acos(clamp(dir.dot(want), -1, 1)); let turned = 0;
    for (const c of this.list) { c.t += dt; c.done = c.t > 6 || c.strain > (c.foe ? 0.26 : 0.10); c.slipped = c.done; c.press = 0; } if (this.list.some((c) => c.slipped)) swing.grip = Math.min(swing.grip, 0.25);
    for (let round = 0; round < 3; round++) for (const c of this.list) {
      if (c.done) continue; let P = c.where, l = c.l, gap;
      if (c.foe) {
        const f = c.foe, tip = B.copy(H.p).addScaledVector(dir, W.length), q = between(arr(H.p), arr(tip), arr(f.grip), arr(f.tip)); if (f.dead || f.dropped || f.gone || q.s < 0.03 || q.s > 0.985 || q.t < 0.01 || q.t > 0.985) { c.done = true; continue; } l = q.s * W.length;
        const x = dir.clone().cross(f.tip.clone().sub(f.grip).normalize()); if (x.length() > 0.12) { x.normalize(); if (x.dot(c.n) < 0) x.negate(); if (round || x.dot(c.n) > 0.3) c.n.lerp(x, 0.5).normalize(); } P.set(...q.y); if (!round) { c.slide = c.t > dt * 1.5 ? (Math.abs(l - c.l) + Math.abs(q.t - c.u) * f.W.length) / Math.max(dt, 1e-3) : 0; c.l = l; c.u = q.t; } gap = B.copy(H.p).addScaledVector(dir, l).sub(P).dot(c.n) - THICK;
      } else { const b = c.body; if (b.gone) { c.done = true; continue; } b.toWorld(c.bone, c.rest, P); b.dirWorld(c.bone, c.normal, c.n); B.copy(H.p).addScaledVector(dir, l).sub(P); gap = B.dot(c.n) - 0.008; B.addScaledVector(c.n, -B.dot(c.n)); if (B.length() > 0.24) { c.done = true; continue; } if (!round) { c.slide = c.at ? Math.abs(B.length() - c.at) / Math.max(dt, 1e-3) : 0; c.at = B.length(); } }
      if (gap > 0.05) { if (!round && (c.free += dt) > 0.10) c.done = true; continue; } if (gap >= 0) continue; c.free = 0; turned += this.lift(swing, dir, l, c.n, -gap);
    }
    if (floor && dir.y < 0) { const deep = -(H.p.y + dir.y * W.length) + 0.004; if (deep > 0 && H.p.y > 0.06) { this.lift(swing, dir, W.length, UP, deep); this.floored = deep; } else this.floored = 0; } else this.floored = 0;
    // How hard the hand still pushes: the angle between where it points and where the blade is held
    const held = Math.acos(clamp(dir.dot(want), -1, 1)); for (const c of this.list) if (!c.done && turned > 0) { const way = want.clone().sub(dir).dot(c.n); c.press = clamp(-way / 0.7, 0, 1); if (held > 0.30) c.strain = (c.strain || 0) + dt; /* your blade never stays behind for long: it goes where your hand is */ }
    const gone = this.list.filter((c) => c.done); this.list = this.list.filter((c) => !c.done); this.off = off; return gone;
  }
  /** Turns the blade about the hand until the point `l` along it has moved `d` along n, and stops what still drives it that way. */
  lift(swing, dir, l, n, d) { const ax = dir.clone().cross(n), s = ax.length(); if (s < 0.05) return 0; ax.divideScalar(s); const an = Math.min(0.5, d / Math.max(0.12, l * s)); swing.q.premultiply(Q.setFromAxisAngle(ax, an)).normalize(); dir.applyQuaternion(Q); const w = swing.w.dot(ax); if (w < 0) swing.w.addScaledVector(ax, -w); return an; }
}

// ---------- the ground ----------

const MARK_V = /* glsl */`attribute vec4 at; attribute vec4 how; varying vec2 vUv; varying vec4 vHow; varying float vNear; uniform mat4 uToHouse, uFromHouse; void main() { vUv = position.xy * 2.0; float c = cos( at.z ), s = sin( at.z ); vec2 p = position.xy * vec2( how.y, at.w ); vec3 w = vec3( at.x + p.x * c + p.y * s, 0.004 + how.w * 0.002, at.y - p.x * s + p.y * c ); vHow = vec4( how.x, c, s, how.z ); vNear = smoothstep( 9.0, 5.0, distance( ( uToHouse * vec4( cameraPosition, 1.0 ) ).xyz, w ) ); gl_Position = projectionMatrix * viewMatrix * uFromHouse * vec4( w, 1.0 ); }`;
// The hollow a boot or a point leaves, lit by the same sun as the sand: one side in shade, the other side bright. 0.5 leaves the ground as it is.
const MARK_F = /* glsl */`varying vec2 vUv; varying vec4 vHow; varying float vNear; uniform vec3 uSunDir; uniform vec3 uSun;
  float hash( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); } float soft( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + vec2( 1, 1 ) ), f.x ), f.y ); }
  float deep( vec2 p ) { float r = 0.10 * ( soft( p * 7.0 + vHow.w * 40.0 ) - 0.5 ); if ( vHow.x > 0.5 ) { float w = ( 0.30 + 0.12 * soft( vec2( p.y * 6.0, vHow.w * 30.0 ) ) ) * sqrt( max( 0.0, 1.0 - p.y * p.y ) ), x = abs( p.x ) + r; return smoothstep( w, w * 0.2, x ) - 0.30 * smoothstep( w, w + 0.10, x ) * smoothstep( w + 0.5, w + 0.12, x ); }
    float toe = length( ( p - vec2( 0.05, 0.34 ) ) / vec2( 0.52, 0.50 ) ), heel = length( ( p - vec2( 0.0, - 0.58 ) ) / vec2( 0.38, 0.28 ) ), waist = length( ( p - vec2( 0.02, - 0.16 ) ) / vec2( 0.36, 0.42 ) ), d = - log( exp( - 5.0 * toe ) + exp( - 5.0 * heel ) + exp( - 5.0 * waist ) ) / 5.0 + r; return smoothstep( 1.08, 0.62, d ) - 0.22 * smoothstep( 1.0, 1.15, d ) * smoothstep( 1.45, 1.18, d ); }
  void main() { float h = deep( vUv ), e = 0.07; vec2 g = vec2( deep( vUv + vec2( e, 0.0 ) ) - h, deep( vUv + vec2( 0.0, e ) ) - h ) / e; vec2 s = vec2( uSunDir.x * vHow.y - uSunDir.z * vHow.z, uSunDir.x * vHow.z + uSunDir.z * vHow.y ); float sun = clamp( uSun.r, 0.0, 1.0 ), edge = smoothstep( 1.0, 0.86, max( abs( vUv.x ), abs( vUv.y ) ) ); float k = 0.5 + ( clamp( dot( g, s ), - 3.0, 3.0 ) * 0.036 * sun - max( h, 0.0 ) * 0.11 ) * edge * vNear; gl_FragColor = vec4( vec3( clamp( k, 0.18, 0.80 ) ), 1.0 ); }`;

export class Ground {
  constructor(shared, from, max = 150) {
    this.max = max; this.n = 0; const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); for (const k of ['at', 'how']) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: MARK_V, fragmentShader: MARK_F, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor, uniforms: { ...shared, uFromHouse: from } })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 0.5; this.mesh.visible = false; this.last = null;
  }
  put(x, z, yaw, long, wide, kind) { const i = this.n++ % this.max, g = this.mesh.geometry; g.attributes.at.setXYZW(i, x, z, yaw, long); g.attributes.how.setXYZW(i, kind, wide, Math.random(), Math.random()); g.attributes.at.needsUpdate = g.attributes.how.needsUpdate = true; g.instanceCount = Math.min(this.n, this.max); this.mesh.visible = true; }
  foot(p, yaw, size = 1) { this.put(p[0], p[1], yaw, 0.35 * size, 0.17 * size, 0); }
  /** The point drags: a new stretch of furrow every hand's breadth. Returns true when one was made. */
  drag(x, z, wide = 0.05) { const l = this.last; if (!l) { this.last = [x, z]; return false; } const dx = x - l[0], dz = z - l[1], d = Math.hypot(dx, dz); if (d < 0.07) return false; this.last = [x, z]; for (let k = 0, n = Math.min(6, Math.ceil(d / 0.22)); k < n; k++) this.put(l[0] + dx * (k + 0.5) / n, l[1] + dz * (k + 0.5) / n, Math.atan2(dx, dz), d / n * 1.35 + 0.03, wide * 2.2, 1); return true; }
  lift() { this.last = null; }
  clear() { this.n = 0; this.last = null; this.mesh.geometry.instanceCount = 0; this.mesh.visible = false; }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

// ---------- the body that tires ----------

/** Breath and heart: how hard somebody has worked, and when he breathes in and out. */
export class Breath {
  constructor(calm = 0.25) { this.work = 0; this.phase = Math.random(); this.calm = calm; this.out = false; }
  effort(k) { this.work = Math.min(1, this.work + k); }
  /** Returns 'in' or 'out' when a breath turns. hurt: 0 to 1. */
  step(dt, hurt = 0) { this.work = Math.max(0, this.work - dt * 0.035); const k = this.k = Math.max(this.work, hurt * 0.8); this.phase += dt * (this.calm + 0.62 * k); this.phase -= Math.floor(this.phase); const out = this.phase > 0.42, turn = out !== this.out; this.out = out; return turn ? (out ? 'out' : 'in') : null; }
  /** From -1, empty, to 1, full. */
  get chest() { const p = this.phase; return p < 0.42 ? -Math.cos(p / 0.42 * Math.PI) : Math.cos((p - 0.42) / 0.58 * Math.PI); }
}
