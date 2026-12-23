// Things made of light: sparks, flames, beams, rings and glowing lines. All of it adds up to a handful of draw calls.
import * as THREE from 'three';
import { solid } from './people.js';

const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false };
const POINT = 'uniform float uH; void size( vec4 mv, float s ) { gl_PointSize = clamp( s * uH * projectionMatrix[1][1] * 0.5 / max( 0.05, - mv.z ), 0.0, 220.0 ); }';

const M4 = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);
/** Turns a flat thing towards a point, in whatever frame both are given in. */
export function face(mesh, eye) { mesh.quaternion.setFromRotationMatrix(M4.lookAt(new THREE.Vector3(...eye), mesh.position, UP)); }

/** Loose sparks that fly, fall and fade. */
export class Sparks {
  constructor(max = 600) {
    this.max = max; this.n = 0; this.p = new Float32Array(max * 3); this.c = new Float32Array(max * 4); this.v = new Float32Array(max * 3); this.life = new Float32Array(max); this.full = new Float32Array(max); this.size = new Float32Array(max); this.col = new Float32Array(max * 3); this.g = new Float32Array(max); this.goal = new Array(max).fill(null);
    const g = this.geo = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('info', new THREE.BufferAttribute(this.c, 4).setUsage(THREE.DynamicDrawUsage)); this.u = { uH: { value: 1000 } };
    this.mesh = new THREE.Points(g, new THREE.ShaderMaterial({ ...add, uniforms: this.u, vertexShader: `attribute vec4 info; varying vec3 vC; ${POINT} void main() { vec4 mv = modelViewMatrix * vec4( position, 1.0 ); vC = info.rgb; gl_Position = projectionMatrix * mv; size( mv, info.a ); }`, fragmentShader: 'varying vec3 vC; void main() { float d = length( gl_PointCoord - 0.5 ) * 2.0; float a = max( 0.0, 1.0 - d ); gl_FragColor = vec4( vC * ( a * a * 0.8 + smoothstep( 0.35, 0.0, d ) ), 1.0 ); }' })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20;
  }
  /** goal: a point they are drawn to. */
  emit(p, count, { colour = [1, 0.8, 0.4], speed = 0.4, spread = 0.03, size = 0.03, life = 0.9, fall = 0, v = [0, 0, 0], goal = null } = {}) {
    for (let k = 0; k < count; k++) { let i = this.n; if (i >= this.max) i = Math.floor(Math.random() * this.max); else this.n++; const a = Math.random() * 6.283, z = Math.random() * 2 - 1, r = Math.sqrt(1 - z * z), d = [Math.cos(a) * r, z, Math.sin(a) * r], q = Math.random(); for (let j = 0; j < 3; j++) { this.p[i * 3 + j] = p[j] + d[j] * spread * q; this.v[i * 3 + j] = v[j] + d[j] * speed * (0.3 + q); this.col[i * 3 + j] = colour[j]; } this.life[i] = this.full[i] = life * (0.6 + Math.random() * 0.7); this.size[i] = size * (0.6 + Math.random() * 0.8); this.g[i] = fall; this.goal[i] = goal; }
  }
  update(dt, h) {
    this.u.uH.value = h; for (let i = 0; i < this.n; i++) {
      this.life[i] -= dt; if (this.life[i] <= 0) { const l = --this.n; if (l !== i) { for (let j = 0; j < 3; j++) { this.p[i * 3 + j] = this.p[l * 3 + j]; this.v[i * 3 + j] = this.v[l * 3 + j]; this.col[i * 3 + j] = this.col[l * 3 + j]; } this.life[i] = this.life[l]; this.full[i] = this.full[l]; this.size[i] = this.size[l]; this.g[i] = this.g[l]; this.goal[i] = this.goal[l]; } i--; continue; }
      const f = this.life[i] / this.full[i], a = Math.min(1, f * 2.2), G = this.goal[i], drag = Math.exp(-dt * 1.6); for (let j = 0; j < 3; j++) { if (G) this.v[i * 3 + j] += ((typeof G === 'function' ? G() : G)[j] - this.p[i * 3 + j]) * dt * 14 * (1.2 - f); this.v[i * 3 + j] *= drag; this.p[i * 3 + j] += this.v[i * 3 + j] * dt; this.c[i * 4 + j] = this.col[i * 3 + j] * a; } this.v[i * 3 + 1] -= this.g[i] * dt; this.c[i * 4 + 3] = this.size[i];
    }
    this.geo.setDrawRange(0, this.n); this.geo.attributes.position.needsUpdate = this.geo.attributes.info.needsUpdate = true;
  }
}

/** Candle and torch flames: one flickering sprite each, all in one go. list: [[x, y, z, height], ...] */
export class Flames {
  constructor(max = 160) { this.max = max; const g = this.geo = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(max * 3), 3)); g.setAttribute('high', new THREE.BufferAttribute(new Float32Array(max), 1)); this.u = { uH: { value: 1000 }, uT: { value: 0 }, uC: { value: new THREE.Vector3(1, 0.62, 0.24) } };
    this.mesh = new THREE.Points(g, new THREE.ShaderMaterial({ ...add, uniforms: this.u, vertexShader: `attribute float high; varying float vS; ${POINT} void main() { vec4 mv = modelViewMatrix * vec4( position, 1.0 ); vS = position.x * 7.0 + position.z * 11.0; gl_Position = projectionMatrix * mv; size( mv, high * 2.6 ); }`,
      fragmentShader: 'varying float vS; uniform float uT; uniform vec3 uC; void main() { vec2 p = ( gl_PointCoord - 0.5 ) * 2.0; p.y = - p.y; float t = uT * 7.0 + vS; float up = clamp( ( p.y + 0.42 ) / 0.95, 0.0, 1.0 ); p.x += sin( t + p.y * 5.0 ) * 0.07 * up + sin( t * 1.7 ) * 0.04 * up; float w = 0.2 * pow( up, 0.45 ) * ( 1.0 - up ) * 2.4; float in1 = step( 0.001, up ) * smoothstep( w, w * 0.25, abs( p.x ) ) * smoothstep( 1.0, 0.82, up ); float core = in1 * ( 0.65 + 0.5 * ( 1.0 - up ) ); float glow = pow( max( 0.0, 1.0 - length( p + vec2( 0.0, 0.1 ) ) ), 3.0 ) * ( 0.36 + 0.06 * sin( t * 2.3 ) ); vec3 c = mix( uC, vec3( 1.0, 0.93, 0.7 ), core ) * core * 1.5 + uC * glow; gl_FragColor = vec4( c, 1.0 ); }' })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 19; }
  set(list) { const n = Math.min(this.max, list.length), P = this.geo.attributes.position, H = this.geo.attributes.high; for (let i = 0; i < n; i++) { P.setXYZ(i, list[i][0], list[i][1], list[i][2]); H.setX(i, list[i][3] ?? 0.055); } P.needsUpdate = H.needsUpdate = true; this.geo.setDrawRange(0, n); }
  update(t, h) { this.u.uT.value = t; this.u.uH.value = h; }
}

/** Round lights: stars, motes and magic marbles. list: [[x, y, z, size, r, g, b], ...], set again whenever something changes. */
export class Orbs {
  constructor(max = 90) { this.max = max; this.list = []; const g = this.geo = new THREE.BufferGeometry(); this.P = new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage); this.C = new THREE.BufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', this.P); g.setAttribute('info', this.C); this.u = { uH: { value: 1000 }, uT: { value: 0 } };
    this.mesh = new THREE.Points(g, new THREE.ShaderMaterial({ ...add, uniforms: this.u, vertexShader: `attribute vec4 info; varying vec3 vC; varying float vK; ${POINT} void main() { vec4 mv = modelViewMatrix * vec4( position, 1.0 ); vC = info.rgb; vK = position.x * 5.0 + position.z * 9.0; gl_Position = projectionMatrix * mv; size( mv, info.a * 5.0 ); }`, fragmentShader: 'varying vec3 vC; varying float vK; uniform float uT; void main() { vec2 p = ( gl_PointCoord - 0.5 ) * 2.0; float d = length( p ), core = smoothstep( 0.2, 0.1, d ), glow = pow( max( 0.0, 1.0 - d ), 3.0 ) * 0.55, ray = max( 0.0, 1.0 - d ) * ( exp( - abs( p.x ) * 26.0 ) + exp( - abs( p.y ) * 26.0 ) ) * ( 0.3 + 0.12 * sin( uT * 4.0 + vK ) ); gl_FragColor = vec4( vC * ( glow + ray ) + mix( vC, vec3( 1.0 ), 0.7 ) * core, 1.0 ); }' })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 19; }
  update(t, h) { this.u.uT.value = t; this.u.uH.value = h; const n = Math.min(this.max, this.list.length); for (let i = 0; i < n; i++) { const o = this.list[i]; this.P.setXYZ(i, o[0], o[1], o[2]); this.C.setXYZW(i, o[4], o[5], o[6], o[3]); } this.P.needsUpdate = this.C.needsUpdate = true; this.geo.setDrawRange(0, n); }
}

/** A wavering stream of light between two points. */
export class Beam {
  constructor() { const n = 26, pos = [], idx = []; for (let i = 0; i <= n; i++) { pos.push(i / n, -1, 0, i / n, 1, 0); if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); const v = () => ({ value: new THREE.Vector3() }); this.u = { uA: v(), uB: v(), uC: { value: new THREE.Vector3(1, 0.8, 0.4) }, uT: { value: 0 }, uW: { value: 0.02 }, uWave: { value: 1 }, uI: { value: 1 } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...add, side: THREE.DoubleSide, uniforms: this.u, vertexShader: 'uniform vec3 uA, uB; uniform float uT, uW, uWave; varying vec2 v; void main() { float t = position.x; vec3 d = uB - uA; float L = length( d ); vec3 p = mix( uA, uB, t ); vec3 s = normalize( cross( d, vec3( 0.0, 1.0, 0.01 ) ) ), u = normalize( cross( s, d ) ); float e = sin( 3.14159 * t ) * uWave; p += ( s * sin( t * L * 7.0 - uT * 11.0 ) + u * cos( t * L * 5.0 - uT * 8.0 ) ) * 0.035 * e; vec4 m = modelViewMatrix * vec4( p, 1.0 ); vec3 dm = ( modelViewMatrix * vec4( d, 0.0 ) ).xyz; vec3 side = normalize( cross( dm, m.xyz ) ); m.xyz += side * position.y * uW; v = vec2( t * L, position.y ); gl_Position = projectionMatrix * m; }', fragmentShader: 'varying vec2 v; uniform vec3 uC; uniform float uT, uI; void main() { float a = 1.0 - abs( v.y ); float f = 0.7 + 0.3 * sin( v.x * 24.0 - uT * 26.0 ); gl_FragColor = vec4( ( uC * a * a * f + vec3( 1.0 ) * smoothstep( 0.72, 1.0, a ) * 0.8 ) * uI, 1.0 ); }' })); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 18; }
  set(a, b, colour, t, width = 0.02, wave = 1, k = 1) { this.mesh.visible = true; this.u.uA.value.set(...a); this.u.uB.value.set(...b); this.u.uC.value.set(...colour); this.u.uT.value = t; this.u.uW.value = width; this.u.uWave.value = wave; this.u.uI.value = k; }
  hide() { this.mesh.visible = false; }
}

/** The ring round whatever is being aimed at. It fills up while the trigger is held. */
export class Ring {
  constructor() { this.u = { uP: { value: 0 }, uA: { value: 0 }, uC: { value: new THREE.Vector3(1, 0.85, 0.5) }, uT: { value: 0 } }; this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ ...add, depthTest: false, uniforms: this.u, vertexShader: 'varying vec2 v; void main() { v = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }', fragmentShader: 'varying vec2 v; uniform float uP, uA, uT; uniform vec3 uC; void main() { float r = length( v ), a = atan( v.x, v.y ) / 6.2831853; if ( a < 0.0 ) a += 1.0; float thin = smoothstep( 0.035, 0.0, abs( r - 0.8 ) ) * ( 0.45 + 0.25 * step( 0.5, fract( a * 12.0 + uT * 0.12 ) ) ); float full = smoothstep( 0.075, 0.02, abs( r - 0.8 ) ) * step( a, uP ); float glow = exp( - pow( ( r - 0.8 ) * 7.0, 2.0 ) ) * 0.22; gl_FragColor = vec4( uC * ( thin + full * 1.5 + glow ) * uA, 1.0 ); }' })); this.mesh.renderOrder = 880; this.mesh.visible = false; }
  update(dt, t, at, r, part, colour, eye) { const u = this.u; u.uT.value = t; u.uA.value += ((at ? 1 : 0) - u.uA.value) * Math.min(1, dt * 12); this.mesh.visible = u.uA.value > 0.02; if (!at) return; this.mesh.position.set(...at); this.mesh.scale.setScalar(r); u.uP.value = part; u.uC.value.set(...colour); face(this.mesh, eye); }
}

/** A name beside whatever is being aimed at. */
export class Label {
  constructor() { this.cv = document.createElement('canvas'); this.cv.width = 640; this.cv.height = 150; this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 150 / 640), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, opacity: 0, depthTest: false, fog: false })); this.mesh.renderOrder = 881; this.text = null; }
  draw(title, line) { const k = `${title}|${line}`; if (k === this.text) return; this.text = k; const g = this.cv.getContext('2d'); g.clearRect(0, 0, 640, 150); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 50px Figtree, system-ui, sans-serif'; const w = Math.min(620, Math.max(g.measureText(title).width, line ? g.measureText(line).width * 0.72 : 0) + 64); g.fillStyle = 'rgba(8,6,14,.74)'; g.beginPath(); g.roundRect(320 - w / 2, 4, w, line ? 140 : 86, 28); g.fill(); g.fillStyle = '#ffe6ab'; g.fillText(title, 320, 47, 590); if (line) { g.fillStyle = '#e9e4f2'; g.font = '600 35px Figtree, system-ui, sans-serif'; g.fillText(line, 320, 103, 590); } this.tex.needsUpdate = true; }
  update(dt, at, title, line, eye) { const m = this.mesh; if (at) { this.draw(title, line); const d = Math.hypot(at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]); m.position.set(...at); m.scale.setScalar(0.24 + d * 0.13); face(m, eye); } m.material.opacity += ((at ? 1 : 0) - m.material.opacity) * Math.min(1, dt * 11); m.visible = m.material.opacity > 0.02; }
}

/** Straight glowing lines, for stars, runes and light puzzles. */
export class Lines {
  constructor(max = 40) { this.max = max; this.mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6, 1, true), new THREE.MeshBasicMaterial({ ...add, color: 0xffffff }), max); this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.renderOrder = 17; this.m = new THREE.Matrix4(); this.up = new THREE.Vector3(0, 1, 0); this.c = new THREE.Color(); this.mesh.setColorAt(0, this.c); }
  /** list: [[a, b, radius, [r, g, b]], ...] */
  set(list) { let n = 0; for (const [a, b, r, c] of list) { if (n >= this.max) break; const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length(); if (L < 1e-4) continue; this.m.compose(A.add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(this.up, d.divideScalar(L)), new THREE.Vector3(r, L, r)); this.mesh.setMatrixAt(n, this.m); this.mesh.setColorAt(n, this.c.setRGB(...c)); n++; } this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true; }
}

export const SPELLS = { light: { name: 'Light', colour: [1, 0.78, 0.36] }, lift: { name: 'Lift', colour: [0.55, 0.75, 1] }, mend: { name: 'Mend', colour: [0.45, 1, 0.5] }, fire: { name: 'Fire', colour: [1, 0.36, 0.08] }, frost: { name: 'Frost', colour: [0.45, 0.85, 1] }, shield: { name: 'Shield', colour: [0.75, 0.6, 1] } };

/** Walnut and gold, with a crystal that takes the colour of the spell. */
export class Wand {
  constructor({ lit, lib }) {
    const s = (k) => lib.surfaces.get(k).uniforms, wood = lit.material({ map: s('walnut').map.value, probe: true, tint: [0.36, 0.25, 0.2], gloss: 0.85 }), gold = lit.material({ probe: true, map: lit.metal, tint: [1, 0.72, 0.3], gloss: 0.82 }); this.stone = lit.material({ probe: true, tint: [0.3, 0.3, 0.3], gloss: 1 }); this.materials = [wood, gold, this.stone];
    this.group = solid({ wood, gold, stone: this.stone }, (b) => { const T = (k, z0, z1, a, c) => b.tube(k, [0, 0, z0], [0, 0, z1], a, c, { seg: 12, scale: 3 }); T('gold', 0.075, 0.06, 0.004, 0.0135); T('gold', 0.06, 0.05, 0.0135, 0.011); T('wood', 0.05, -0.035, 0.0115, 0.0135); T('gold', -0.035, -0.045, 0.0165, 0.0165); T('gold', -0.045, -0.05, 0.0165, 0.01); T('wood', -0.05, -0.27, 0.0095, 0.0058); for (let i = 0; i < 26; i++) { const p = (j) => { const a = j * 0.62, z = -0.06 - j * 0.0078, r = 0.0104 - j * 0.00014; return [Math.cos(a) * r, Math.sin(a) * r, z]; }; b.tube('gold', p(i), p(i + 1), 0.0014, 0.0014, { seg: 5 }); } for (let i = 0; i < 4; i++) { const a = i * 1.571, q = (r, z) => [Math.cos(a) * r, Math.sin(a) * r, z]; b.tube('gold', q(0.006, -0.262), q(0.0165, -0.283), 0.003, 0.0026, { seg: 6 }); b.tube('gold', q(0.0165, -0.283), q(0.01, -0.306), 0.0026, 0.0012, { seg: 6 }); } b.tube('stone', [0, 0, -0.268], [0, 0, -0.286], 0.003, 0.0125, { seg: 6 }); b.tube('stone', [0, 0, -0.286], [0, 0, -0.318], 0.0125, 0.0008, { seg: 6 }); });
    this.colour = [1, 0.78, 0.36]; this.glow = 0;
  }
  update(dt, colour, bright) { const k = Math.min(1, dt * 6); this.colour = this.colour.map((v, i) => v + (colour[i] - v) * k); this.glow += (bright - this.glow) * k; const u = this.stone.uniforms; u.uTint.value.set(...this.colour).multiplyScalar(0.7); u.uGlowCol.value.set(...this.colour); u.uGlow.value = 1.4 + this.glow * 5; }
  tip() { return new THREE.Vector3(0, 0, -0.325).applyQuaternion(this.group.quaternion).add(this.group.position); }
}

/** A shade: a ragged cloak with nobody inside. */
export class Shade {
  constructor(big = false) {
    const pts = [[0.001, 0.98], [0.07, 0.97], [0.125, 0.9], [0.135, 0.82], [0.105, 0.72], [0.18, 0.64], [0.25, 0.5], [0.27, 0.3], [0.31, 0.1], [0.36, -0.12]].reverse().map(([r, y]) => new THREE.Vector2(r, y)); this.u = { uT: { value: 0 }, uA: { value: 0 }, uHurt: { value: 0 }, uIce: { value: 0 } }; this.group = new THREE.Group();
    const cloak = new THREE.Mesh(new THREE.LatheGeometry(pts, 36), new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, side: THREE.DoubleSide, vertexShader: 'varying vec3 vP, vN, vE; uniform float uT; void main() { vec3 p = position; float k = smoothstep( 0.7, -0.1, p.y ), a = atan( p.z, p.x ); p.xz *= 1.0 + k * ( 0.16 * sin( a * 5.0 + uT * 1.7 + p.y * 6.0 ) + 0.1 * sin( a * 9.0 - uT * 2.3 ) ); p.x += k * 0.07 * sin( uT * 1.3 + p.y * 3.0 ); p.z += k * 0.09 * sin( uT * 0.9 + p.y * 4.0 ); if ( p.y > 0.72 && p.z > 0.02 ) p.z -= 0.045 * smoothstep( 0.72, 0.82, p.y ) * smoothstep( 0.99, 0.9, p.y ) * smoothstep( 0.02, 0.1, position.z ); vP = p; vec4 m = modelViewMatrix * vec4( p, 1.0 ); vN = normalMatrix * normal; vE = - m.xyz; gl_Position = projectionMatrix * m; }',
      fragmentShader: 'varying vec3 vP, vN, vE; uniform float uT, uA, uHurt, uIce; float h( vec3 p ) { return fract( sin( dot( p, vec3( 127.1, 311.7, 74.7 ) ) ) * 43758.5453 ); } float n3( vec3 p ) { vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( mix( h( i ), h( i + vec3( 1, 0, 0 ) ), f.x ), mix( h( i + vec3( 0, 1, 0 ) ), h( i + vec3( 1, 1, 0 ) ), f.x ), f.y ), mix( mix( h( i + vec3( 0, 0, 1 ) ), h( i + vec3( 1, 0, 1 ) ), f.x ), mix( h( i + vec3( 0, 1, 1 ) ), h( i + vec3( 1 ) ), f.x ), f.y ), f.z ); } void main() { float n = n3( vP * vec3( 9.0, 6.0, 9.0 ) + vec3( 0.0, uT * 0.7, 0.0 ) ) * 0.65 + n3( vP * 23.0 + vec3( 0.0, uT * 1.3, 0.0 ) ) * 0.35; float low = smoothstep( -0.12, 0.42, vP.y ); if ( n > low * 1.15 + 0.12 ) discard; if ( n > uA * 1.25 ) discard; vec3 N = normalize( vN ); if ( ! gl_FrontFacing ) N = - N; float rim = pow( 1.0 - abs( dot( N, normalize( vE ) ) ), 2.2 ); vec3 c = vec3( 0.012, 0.013, 0.02 ) + vec3( 0.16, 0.2, 0.3 ) * rim * 0.75 + vec3( 0.03 ) * n * max( 0.0, N.y + 0.4 ); if ( ! gl_FrontFacing ) c *= 0.12; float edge = smoothstep( uA * 1.25 - 0.12, uA * 1.25, n ) + smoothstep( low * 1.15 + 0.02, low * 1.15 + 0.12, n ) * 0.35; c += vec3( 0.35, 0.45, 0.75 ) * edge * 0.5; c += vec3( 1.0, 0.5, 0.16 ) * uHurt * ( 0.12 + rim * 0.75 + n * n * 0.5 ); c = mix( c, vec3( 0.4, 0.75, 1.0 ) * ( 0.35 + rim ), uIce * 0.75 ); gl_FragColor = vec4( c, 1.0 );\n#include <colorspace_fragment>\n }' })); this.group.add(cloak);
    this.eye = new THREE.MeshBasicMaterial({ color: 0xbfd6ff, fog: false, transparent: true }); for (const e of [-1, 1]) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.013, 10, 8), this.eye); m.position.set(e * 0.042, 0.845, 0.084); m.scale.set(1.5, 0.7, 0.6); m.rotation.z = e * 0.35; this.group.add(m); } this.group.scale.setScalar(big ? 1.75 : 1); this.p = [0, 1, 0]; this.show = 0; this.hurt = 0; this.ice = 0; this.fire = 0;
  }
  update(dt, t, to, face) { this.show = Math.max(0, Math.min(1, this.show + dt * to)); this.hurt = Math.max(0, this.hurt - dt * 3); this.ice = Math.max(0, this.ice - dt); this.u.uT.value = this.ice > 0 ? this.u.uT.value : t; this.u.uA.value = this.show; this.u.uHurt.value = this.hurt; this.u.uIce.value = Math.min(1, this.ice * 3); this.group.position.set(...this.p); this.group.rotation.y = Math.atan2(face[0] - this.p[0], face[2] - this.p[2]); this.eye.opacity = this.show; this.eye.color.setRGB(0.7 + this.fire * 0.5, 0.82 - this.fire * 0.5, 1 - this.fire * 0.8); }
  dispose() { this.group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); }
}

/** Copies of scanned models that float about, each lit by the place it is in. */
export class Things {
  constructor({ lit, lib }) { this.lit = lit; this.lib = lib; this.mats = new Map(); }
  /** size: metres along its longest side. */
  make(name, size, { tint = null, own = false } = {}) {
    const e = this.lib.models.get(name), g = new THREE.Group(); g.userData.size = size; if (!e?.ready) return g; const key = `${name}:${tint || ''}`; let list = own ? null : this.mats.get(key);
    if (!list) { list = e.parts.map((p) => { const u = p.material.uniforms; return this.lit.material({ map: u.map.value, bumps: u.bumps.value, cutout: 'CUTOUT' in p.material.defines, double: 'DOUBLE' in p.material.defines, probe: true, tint: tint || [1, 1, 1] }); }); if (!own) this.mats.set(key, list); }
    const k = size / Math.max(...e.size), c = e.lo.map((v, i) => v + e.size[i] / 2); e.parts.forEach((p, i) => { if (!p.geometry.attributes.color) p.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(p.n * 3).fill(1), 3)); const m = new THREE.Mesh(p.geometry, list[i]); m.scale.setScalar(k); m.position.set(...c.map((v) => -v * k)); m.userData.keep = true; g.add(m); }); g.userData.materials = list; g.userData.half = e.size.map((v) => v * k / 2); return g;
  }
}
