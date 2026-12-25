// Fire, explosions, portals, scorch marks and flying pieces for The Siege. Everything that glows is one draw call.
import * as THREE from 'three';

const V3 = THREE.Vector3, NOISE = `float h1( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); } float n1( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h1( i ), h1( i + vec2( 1, 0 ) ), f.x ), mix( h1( i + vec2( 0, 1 ) ), h1( i + vec2( 1, 1 ) ), f.x ), f.y ); } float fbm( vec2 p ) { return n1( p ) * 0.55 + n1( p * 2.1 + 3.7 ) * 0.29 + n1( p * 4.3 + 9.1 ) * 0.16; }`;
export const BALL = 0, BURST = 1, GLOW = 2, GATE = 3, WAVE = 4;

/** Fire of every kind. Each frame: begin(), add(...) as often as needed, end(t). */
export class Blaze {
  constructor(max = 90) {
    this.max = max; this.n = 0; const g = this.geo = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); for (const k of ['at', 'way', 'hue']) { this[k] = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, this[k]); } this.u = { uT: { value: 0 } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, fog: false, uniforms: this.u,
      vertexShader: `attribute vec4 at, way, hue; varying vec2 v; varying vec4 vC; varying float vK, vS; void main() { vK = way.w; vC = hue; v = position.xy; vS = fract( at.x * 3.1 + at.z * 1.7 ) * 0.0 + float( gl_InstanceID ) * 0.37; float s = at.w;
        if ( vK < 2.5 ) { vec4 m = modelViewMatrix * vec4( at.xyz, 1.0 ); vec2 d = ( modelViewMatrix * vec4( way.xyz, 0.0 ) ).xy; float L = length( d ); vec2 up = L > 0.02 ? d / L : vec2( 0.0, 1.0 ); float tail = vK < 0.5 ? min( 2.2, L * 0.30 ) : 0.0; m.xy += vec2( up.y, - up.x ) * position.x * s + up * ( position.y < 0.0 ? position.y * ( 1.0 + tail ) : position.y ) * s; m.z += vK > 0.5 && vK < 1.5 ? s * 0.25 : 0.0; gl_Position = projectionMatrix * m; return; }
        vec3 p; if ( vK > 3.5 ) p = vec3( position.x, 0.0, position.y ) * s; else { vec3 n = normalize( way.xyz ), r = normalize( cross( vec3( 0.0, 1.0, 0.0 ), n ) ); p = ( r * position.x * 0.62 + vec3( 0.0, 1.0, 0.0 ) * position.y ) * s; } gl_Position = projectionMatrix * modelViewMatrix * vec4( at.xyz + p, 1.0 ); }`,
      fragmentShader: `varying vec2 v; varying vec4 vC; varying float vK, vS; uniform float uT; ${NOISE}
        void main() { float r = length( v ); if ( r > 1.0 ) discard; vec3 c = vec3( 0.0 ); float a = 0.0;
          if ( vK < 0.5 ) { vec2 p = vec2( v.x, v.y < 0.0 ? v.y : v.y * 1.25 ); float n = fbm( vec2( p.x * 3.2, p.y * 2.4 + uT * 6.0 ) + vS * 7.0 ), back = smoothstep( 0.35, - 0.9, v.y ), body = 1.0 - length( vec2( p.x * ( 1.15 + back * 1.3 ), p.y ) ); float heat = body * 1.55 + ( n - 0.62 ) * ( 0.75 + back ); float k = smoothstep( 0.0, 0.9, heat ), core = smoothstep( 0.55, 1.15, heat ); vec3 deep = vC.rgb * vC.rgb * vec3( 1.0, 0.9, 1.0 ); c = deep * k * ( 0.5 + 0.7 * k ) + mix( vC.rgb, vec3( 1.0, 0.9, 0.7 ), 0.35 ) * core * 0.8; c += vC.rgb * pow( max( 0.0, 1.0 - r ), 2.6 ) * 0.35; a = k * 0.8; c *= vC.a; a *= vC.a; }
          else if ( vK < 1.5 ) { float g = vC.a, n = fbm( v * 2.6 + vS * 5.0 + vec2( 0.0, - g * 2.0 ) ), w = fbm( v * 6.0 - vS + g * 3.0 ), edge = 0.35 + 0.65 * sqrt( g ), d = edge - r + ( n - 0.5 ) * 0.5; float fire = smoothstep( 0.0, 0.25, d ) * smoothstep( g * 1.35 - 0.35, g * 1.35 + 0.05, w + 0.25 * ( 1.0 - r ) ); float hot = ( 1.0 - g ) * ( 1.0 - g ); c = mix( vC.rgb * vC.rgb * 0.7, mix( vC.rgb, vec3( 1.0, 0.95, 0.85 ), 0.7 ), hot * ( 0.2 + 0.8 * n ) ) * fire * ( 0.45 + 1.25 * hot ); a = fire * 0.8 * ( 1.0 - g * g ); c += vec3( 0.030, 0.026, 0.026 ) * fire * g; c *= 1.0 - g * g; }
          else if ( vK < 2.5 ) { float k = 1.0 - r; c = vC.rgb * k * k * vC.a; }
          else if ( vK < 3.5 ) { float an = atan( v.y, v.x ), o = vC.a, q = r / max( 0.05, o ), n = fbm( vec2( an * 1.9 + r * 5.0 - uT * 1.6, r * 5.0 - uT * 0.9 ) ), n2 = fbm( vec2( an * 3.0 - uT * 2.0, 4.0 ) ); if ( an > 2.6 || an < - 2.6 ) n = mix( n, fbm( vec2( ( an > 0.0 ? an - 6.2832 : an ) * 1.9 + r * 5.0 - uT * 1.6, r * 5.0 - uT * 0.9 ) ), an > 0.0 ? smoothstep( 2.6, 3.14, an ) * 0.5 : smoothstep( - 2.6, - 3.14, an ) * 0.5 ); float ring = smoothstep( 0.22, 0.0, abs( q - 0.86 + ( n2 - 0.5 ) * 0.10 ) ), in1 = smoothstep( 0.92, 0.80, q ); c = vC.rgb * ( ring * ring * 0.85 + in1 * pow( n, 3.0 ) * 1.5 ) + vec3( 0.8, 0.85, 1.0 ) * pow( ring, 10.0 ) * 0.30; a = in1 * 0.93 * step( 0.02, o ); }
          else { float g = vC.a, w = r - ( 0.1 + 0.85 * g ), n = fbm( v * 7.0 + g * 2.0 ); float k = smoothstep( 0.14, 0.0, abs( w ) ) * ( 0.4 + n ); c = vC.rgb * k * ( 1.0 - g ) * 1.9; a = k * 0.25 * ( 1.0 - g ); }
          gl_FragColor = vec4( c, a );
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 21; this.bursts = [];
  }
  begin() { this.n = 0; }
  add(kind, p, size, colour, k = 1, way = null) { if (this.n >= this.max) return; const i = this.n++; this.at.setXYZW(i, p[0], p[1], p[2], size); this.way.setXYZW(i, way ? way[0] : 0, way ? way[1] : 0, way ? way[2] : 0, kind); this.hue.setXYZW(i, colour[0], colour[1], colour[2], k); }
  /** Something that burns out by itself. */
  burst(p, size, colour, life = 0.55, kind = BURST) { this.bursts.push({ p: [...p], size, colour, life, t: 0, kind }); if (this.bursts.length > 26) this.bursts.shift(); }
  end(dt, t) { for (let i = this.bursts.length - 1; i >= 0; i--) { const b = this.bursts[i]; b.t += dt; if (b.t >= b.life) { this.bursts.splice(i, 1); continue; } const k = b.t / b.life; this.add(b.kind, b.kind === WAVE ? b.p : [b.p[0], b.p[1] + 0.15 * k * b.size, b.p[2]], b.kind === WAVE ? b.size : b.size * (0.55 + 0.45 * Math.sqrt(k)), b.colour, k); } this.u.uT.value = t % 1000; for (const k of ['at', 'way', 'hue']) this[k].needsUpdate = true; this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0; }
}

/** Burnt places on walls and floors: black, with an edge that glows and goes out. */
export class Scorch {
  constructor(max = 40) { this.max = max; this.n = 0; const g = new THREE.PlaneGeometry(2, 2); this.born = new THREE.InstancedBufferAttribute(new Float32Array(max).fill(-99), 1); g.setAttribute('born', this.born); this.u = { uT: { value: 0 } }; this.mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: this.u, vertexShader: 'attribute float born; varying vec2 v; varying float vB, vS; uniform float uT; void main() { v = position.xy; vB = uT - born; vS = born * 3.7; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( position, 1.0 ); }', fragmentShader: `varying vec2 v; varying float vB, vS; ${NOISE} void main() { float an = atan( v.y, v.x ), n = fbm( v * 3.0 + vS ), r = length( v ) + ( n - 0.5 ) * 0.7; float a = smoothstep( 0.85, 0.25, r ) * 0.82 * smoothstep( 40.0, 25.0, vB ), e = smoothstep( 0.16, 0.0, abs( r - 0.52 + ( n - 0.5 ) * 0.3 ) ) * exp( - vB * 0.9 ), core = smoothstep( 0.4, 0.0, r ) * exp( - vB * 2.4 ); if ( a < 0.01 && e < 0.01 ) discard; vec3 c = vec3( 0.012, 0.010, 0.009 ) * a + vec3( 1.6, 0.42, 0.07 ) * ( e * ( 0.4 + n ) + core ); gl_FragColor = vec4( c, a );
    #include <colorspace_fragment>
  }` }), max); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.count = 0; this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); }
  mark(p, n, size, t) { const i = this.n++ % this.max, z = new V3(...n).normalize(); this.q.setFromUnitVectors(new V3(0, 0, 1), z).multiply(new THREE.Quaternion().setFromAxisAngle(new V3(0, 0, 1), Math.random() * 6.28)); this.m.compose(new V3(...p).addScaledVector(z, 0.006), this.q, new V3(size, size, size)); this.mesh.setMatrixAt(i, this.m); this.mesh.instanceMatrix.needsUpdate = true; this.born.setX(i, t); this.born.needsUpdate = true; this.mesh.count = Math.min(this.max, this.n); }
  update(t) { this.u.uT.value = t; }
  clear() { this.n = 0; this.mesh.count = 0; }
}

/** An armour that has come apart: every piece flies by itself, bounces and lies still, then crumbles to light. */
export class Pieces {
  /** group: what the bones hang in. push: metres a second. */
  constructor(group, bones, push, size) {
    this.group = group; this.t = 0; this.list = []; group.updateMatrixWorld(true); for (const b of bones) { group.attach(b); const out = b.position.clone().setY(0).normalize(), k = 0.5 + Math.random(); this.list.push({ b, v: new V3(push[0] + out.x * 1.1 * k + (Math.random() - 0.5), push[1] + 1.2 + Math.random() * 1.8, push[2] + out.z * 1.1 * k + (Math.random() - 0.5)).divideScalar(size), w: new V3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(14), low: 0.05 + Math.random() * 0.06, rest: false }); }
  }
  /** Returns the pieces that hit the floor just now. */
  update(dt) { this.t += dt; const hits = [], q = new THREE.Quaternion(), a = new V3(); for (const o of this.list) { if (o.rest) continue; o.v.y -= 9.8 * dt; o.b.position.addScaledVector(o.v, dt); const w = o.w.length(); if (w > 0.01) o.b.quaternion.premultiply(q.setFromAxisAngle(a.copy(o.w).divideScalar(w), w * dt)); if (o.b.position.y < o.low) { o.b.position.y = o.low; if (o.v.y < -1) hits.push(o); o.v.set(o.v.x * 0.55, -o.v.y * 0.28, o.v.z * 0.55); o.w.multiplyScalar(0.45); if (o.v.length() < 0.35) o.rest = true; } } const k = Math.max(0.001, Math.min(1, (3.4 - this.t) / 0.7)); for (const o of this.list) o.b.scale.setScalar(k); this.over = this.t > 3.4; return hits; }
}
