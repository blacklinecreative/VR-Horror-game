// What a duel shows on top of the fighting: the look through your own eyes when you are hurt, health bars, your armour, and words.
import * as THREE from 'three';
import { Card, wrap } from './note.js';

const V3 = THREE.Vector3, FONT = 'Figtree, system-ui, sans-serif';

/** Red at the edges when you are nearly dead, cracks in the visor when your helm breaks, and the fades between places. */
export class Vision {
  constructor() {
    this.u = { uHead: { value: new THREE.Matrix3() }, uRed: { value: 0 }, uCrack: { value: 0 }, uBlood: { value: 0 }, uFlash: { value: new THREE.Vector4(0, 0, 0, 0) }, uFade: { value: new THREE.Vector4(1, 1, 1, 0) }, uTime: { value: 0 }, uTunnel: { value: 0 }, uSide: { value: new THREE.Vector2() } };
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(0.5, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false, uniforms: this.u, vertexShader: 'varying vec3 vD; uniform mat3 uHead; void main() { vD = uHead * position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }', fragmentShader: /* glsl */`
      varying vec3 vD; uniform float uRed, uCrack, uTime, uBlood, uTunnel; uniform vec4 uFlash, uFade; uniform vec2 uSide;
      float hash( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
      float soft( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + vec2( 1, 1 ) ), f.x ), f.y ); }
      float cell( vec2 p ) { vec2 n = floor( p ), f = fract( p ), g0 = vec2( 0.0 ), r0 = vec2( 0.0 ); float m = 8.0; for ( int j = - 1; j <= 1; j ++ ) for ( int i = - 1; i <= 1; i ++ ) { vec2 g = vec2( float( i ), float( j ) ), r = g + vec2( hash( n + g ), hash( n + g + 9.1 ) ) - f; float d = dot( r, r ); if ( d < m ) { m = d; g0 = g; r0 = r; } } m = 8.0; for ( int j = - 1; j <= 1; j ++ ) for ( int i = - 1; i <= 1; i ++ ) { vec2 g = g0 + vec2( float( i ), float( j ) ), r = g + vec2( hash( n + g ), hash( n + g + 9.1 ) ) - f; if ( dot( r0 - r, r0 - r ) > 1e-4 ) m = min( m, dot( 0.5 * ( r0 + r ), normalize( r - r0 ) ) ); } return m; }
      void main() {
        vec3 d = normalize( vD ); float a = acos( clamp( - d.z, - 1.0, 1.0 ) ); vec2 s = normalize( d.xy + 1e-5 ), q = s * a; vec4 o = vec4( 0.0, 0.0, 0.0, uTunnel * smoothstep( 0.50, 0.92, a ) ); // the edges close in a little while the stick carries you: that keeps the stomach calm
        if ( uRed > 0.0 ) { float beat = 0.5 + 0.5 * sin( uTime * 6.2 ), n = soft( s * 5.0 + uTime * 0.3 ) * 0.16, r = smoothstep( 0.86 - uRed * 0.42 - beat * 0.05 * uRed, 1.02 - uRed * 0.18, a + n ); o = vec4( vec3( 0.42, 0.0, 0.008 ), r * ( 0.72 + 0.2 * beat ) * min( 1.0, uRed * 1.6 ) + 0.13 * uRed ); }
        if ( uBlood > 0.0 ) { // drops on the visor: they sit where they landed and dry
          float drops = 0.0; for ( int i = 0; i < 2; i ++ ) { float z = i == 0 ? 7.0 : 13.0; vec2 p = q * z + float( i ) * 17.3, c = floor( p ); float r = hash( c + 3.1 ), size = r * 0.34 * step( 1.0 - uBlood * ( i == 0 ? 0.32 : 0.45 ), hash( c + 8.7 ) ); vec2 o2 = fract( p ) - 0.5 - 0.22 * ( vec2( hash( c ), hash( c + 5.5 ) ) - 0.5 ); o2.y *= o2.y > 0.0 ? 0.6 + 0.3 * r : 1.0; drops = max( drops, smoothstep( size, size * 0.72, length( o2 ) + 0.05 * soft( p * 5.0 ) ) * step( 0.02, size ) ); }
          drops *= smoothstep( 0.24, 0.52, a ) * min( 1.0, uBlood * 5.0 ); o = mix( o, vec4( 0.20, 0.004, 0.006, 0.86 ), drops * ( 1.0 - 0.4 * o.a ) ); }
        if ( uCrack > 0.0 ) { float c = cell( q * 7.5 ), k = smoothstep( 1.0 - uCrack * 0.62, 1.12 - uCrack * 0.3, a + 0.3 * soft( q * 3.0 ) - 0.12 ); float l = smoothstep( 0.045, 0.008, c ) * k, h = smoothstep( 0.22, 0.0, c ) * k * 0.30; o.rgb = mix( o.rgb, mix( vec3( 0.62, 0.66, 0.70 ), vec3( 0.02 ), l ), max( l, h ) ); o.a = max( o.a, max( l * 0.9, h ) ); }
        float hit = uFlash.a * ( 0.25 + 0.75 * smoothstep( - 0.2, 0.9, dot( s, uSide ) * smoothstep( 0.1, 0.7, a ) ) ); o = mix( o, vec4( uFlash.rgb, max( o.a, hit ) ), step( 0.001, uFlash.a ) * hit ); o = mix( o, vec4( uFade.rgb, 1.0 ), uFade.a ); if ( o.a < 0.004 ) discard; gl_FragColor = o;
      }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 860; this.mesh.visible = false; this.red = this.crack = this.blood = 0; this.fade = 0; this.fadeTo = 0; this.tunnel = 0;
  }
  flash(colour, k, side = [0, 0]) { this.u.uFlash.value.set(...colour, k); this.u.uSide.value.set(...side); }
  /** m: where the head is, in the headset's own frame. */
  update(dt, m) { const U = this.u; U.uTime.value += dt; U.uHead.value.setFromMatrix4(m).transpose(); this.mesh.position.setFromMatrixPosition(m); U.uRed.value += (this.red - U.uRed.value) * Math.min(1, dt * 3); if (U.uRed.value < 0.004 && !this.red) U.uRed.value = 0; this.blood = Math.max(0, this.blood - dt / 12); U.uBlood.value = this.blood; U.uCrack.value += (this.crack - U.uCrack.value) * Math.min(1, dt * 9); if (U.uCrack.value < 0.004) U.uCrack.value = 0; U.uFlash.value.w *= Math.exp(-dt * 5.5); if (U.uFlash.value.w < 0.01) U.uFlash.value.w = 0; const s = Math.sign(this.fadeTo - this.fade); if (s) { this.fade += s * dt * 1.7; if ((this.fadeTo - this.fade) * s < 0) this.fade = this.fadeTo; } U.uFade.value.w = this.fade; U.uTunnel.value += (this.tunnel - U.uTunnel.value) * Math.min(1, dt * 7); if (U.uTunnel.value < 0.01 && !this.tunnel) U.uTunnel.value = 0; this.mesh.visible = U.uTunnel.value > 0 || this.blood > 0 || U.uRed.value > 0 || U.uCrack.value > 0 || U.uFlash.value.w > 0 || this.fade > 0; }
  colour(r, g, b) { this.u.uFade.value.set(r, g, b, this.fade); }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

/** A health bar that floats over somebody's head. */
export class Bar {
  constructor(name) { this.u = { uV: { value: 1 }, uW: { value: 1 } }; this.v = 1; this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.05), new THREE.ShaderMaterial({ transparent: true, depthTest: false, uniforms: this.u, vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }', fragmentShader: 'varying vec2 v; uniform float uV, uW; void main() { vec2 e = min( v, 1.0 - v ) * vec2( 11.2, 1.0 ); if ( min( e.x, e.y ) < 0.14 ) { gl_FragColor = vec4( 0.85, 0.66, 0.34, 0.95 ); return; } vec3 c = v.x < uV ? mix( vec3( 0.55, 0.02, 0.02 ), vec3( 0.86, 0.10, 0.06 ), v.y ) : v.x < uW ? vec3( 0.95, 0.80, 0.55 ) : vec3( 0.05, 0.03, 0.03 ); gl_FragColor = vec4( c, 0.92 ); }' })); this.mesh.renderOrder = 850; this.name = name; }
  update(dt, v, at, eye) { this.u.uV.value = Math.max(0, v); this.u.uW.value += (Math.max(0, v) - this.u.uW.value) * Math.min(1, dt * 2.2); this.mesh.position.copy(at); this.mesh.lookAt(eye.x, at.y, eye.z); }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

/** Low in view: a little figure that shows every piece of your enchanted plate, and your health if the rules have it. */
export class Status {
  constructor() { this.card = new Card(0.20, 0.24, 400, 0.95, 0.52, 884); this.key = ''; }
  draw(plate, health, glow) {
    const key = `${plate ? Object.values(plate.left).map((v) => v.toFixed(1)).join() : ''}|${health === null ? '' : Math.ceil(health)}`; if (key === this.key) return; this.key = key; const { g, cv, tex } = this.card, W = cv.width, H = cv.height; g.clearRect(0, 0, W, H);
    if (plate) { const B = { helm: [172, 14, 56, 62], chest: [146, 84, 108, 100], skirt: [150, 190, 100, 56], shoulder_l: [92, 82, 48, 78], shoulder_r: [260, 82, 48, 78], arm_l: [78, 166, 44, 100], arm_r: [278, 166, 44, 100], thigh_l: [146, 252, 48, 74], thigh_r: [206, 252, 48, 74], shin_l: [144, 332, 46, 84], shin_r: [210, 332, 46, 84] }, L = `rgb(${glow.map((v) => Math.round(Math.min(1, v * 0.7 + 0.3) * 255)).join()})`;
      for (const [k, [x, y, w, h]] of Object.entries(B)) { const v = plate.left[k] / plate.full[k]; g.beginPath(); g.roundRect(x, y, w, h, 12); g.fillStyle = v <= 0 ? 'rgba(150,12,10,.85)' : `rgba(${150 - 60 * (1 - v)},${166 - 60 * (1 - v)},${190 - 40 * (1 - v)},.88)`; g.fill(); g.lineWidth = 4; g.strokeStyle = 'rgba(8,10,18,.8)'; g.stroke(); if (v > 0 && v < 0.97) { g.save(); g.clip(); g.strokeStyle = L; g.lineWidth = 3 + 4 * (1 - v); g.beginPath(); const n = v < 0.45 ? 5 : v < 0.7 ? 3 : 1; for (let i = 0; i < n; i++) { const a = (i * 2.4 + x) % 6.28, cx = x + w / 2, cy = y + h / 2; g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * w * 0.35 + 6, cy + Math.sin(a) * h * 0.3); g.lineTo(cx + Math.cos(a + 0.4) * w, cy + Math.sin(a + 0.4) * h); } g.stroke(); g.restore(); } } }
    if (health !== null) { const y = H - 40; g.fillStyle = 'rgba(8,6,10,.85)'; g.beginPath(); g.roundRect(30, y, W - 60, 32, 12); g.fill(); g.fillStyle = health <= 10 ? '#ff2a1c' : '#c81d14'; g.beginPath(); g.roundRect(35, y + 5, Math.max(8, (W - 70) * Math.max(0, health) / 100), 22, 8); g.fill(); g.strokeStyle = '#d9a94a'; g.lineWidth = 3; g.beginPath(); g.roundRect(30, y, W - 60, 32, 12); g.stroke(); }
    tex.needsUpdate = true;
  }
}

/** A line of words low in view. */
export class Line {
  constructor() { this.card = new Card(0.62, 0.146, 1100, 1.35, 0.52, 885); this.end = 0; }
  say(t, text, seconds = 4, colour = '#ffe9b8') { const { g, cv, tex } = this.card, W = cv.width, H = cv.height; g.clearRect(0, 0, W, H); g.font = `700 50px ${FONT}`; const lines = wrap(g, text, W - 110), h = lines.length * 64 + 34, y = (H - h) / 2, w = Math.max(...lines.map((l) => g.measureText(l).width)) + 90; g.fillStyle = 'rgba(8,6,12,.74)'; g.beginPath(); g.roundRect((W - w) / 2, y, w, h, 30); g.fill(); g.fillStyle = colour; g.textAlign = 'center'; g.textBaseline = 'middle'; lines.forEach((l, i) => g.fillText(l, W / 2, y + 17 + 64 * (i + 0.5))); tex.needsUpdate = true; this.end = t + seconds; }
  update(dt, t, head, look, show) { this.card.want = show && t < this.end ? 1 : 0; this.card.follow(dt, head, look); }
}
