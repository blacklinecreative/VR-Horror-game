// The look of the palace and the museum: photo-scanned materials with real reflections, lit by light that is worked out
// once per room (js/bake.js) and stored in the corners of every surface. That keeps it cheap enough for a headset.
import * as THREE from 'three';

const VERT = /* glsl */`
  attribute vec3 color; varying vec3 vCol, vPos, vNor, vEye; varying vec2 vUv; uniform mat4 uToHouse;
  #include <common>
  #include <skinning_pars_vertex>
  void main() {
    #include <beginnormal_vertex>
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <begin_vertex>
    #include <skinning_vertex>
    vec4 w = modelMatrix * vec4( transformed, 1.0 );
    vUv = uv; vCol = color; vPos = ( uToHouse * w ).xyz; vNor = mat3( uToHouse ) * mat3( modelMatrix ) * objectNormal; vEye = ( uToHouse * vec4( cameraPosition, 1.0 ) ).xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const FRAG = /* glsl */`
  varying vec3 vCol, vPos, vNor, vEye; varying vec2 vUv;
  uniform sampler2D map; uniform samplerCube uEnv; uniform vec3 uBoxLo, uBoxHi, uEnvAt, uLamp, uTint, uFog, uHandAt, uHandDir, uHand, uGlowCol; uniform vec4 uWake;
  uniform float uFogK, uGloss, uGrey, uExposure, uCapture, uHandCone, uGlow, uAlpha, uPower;
  #ifdef BUMPS
    uniform sampler2D bumps; uniform float uBump;
  #endif
  #ifdef FADE
    uniform vec4 uFade;
  #endif
  #ifdef PROBE
    uniform vec3 uUp, uDown, uSide, uSideDir;
  #endif
  float lum( vec3 c ) { return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); }
  void main() {
    vec4 tex = texture2D( map, vUv );
    #ifdef CUTOUT
      if ( tex.a < 0.42 ) discard; float metal = 0.0;
    #else
      float metal = clamp( ( 1.0 - tex.a ) * 2.0, 0.0, 1.0 );
    #endif
    vec3 base = tex.rgb * uTint, G = normalize( vNor + vec3( 1e-5 ) ), N = G, V = normalize( vEye - vPos ); float gloss = uGloss;
    #ifdef DOUBLE
      if ( ! gl_FrontFacing ) { G = - G; N = G; }
    #endif
    #ifdef BUMPS
      vec3 b = texture2D( bumps, vUv ).xyz; gloss *= b.z;
      vec3 q0 = dFdx( vPos ), q1 = dFdy( vPos ); vec2 s0 = dFdx( vUv ), s1 = dFdy( vUv );
      vec3 a0 = cross( q1, G ), a1 = cross( G, q0 ), T = a0 * s0.x + a1 * s1.x, B = a0 * s0.y + a1 * s1.y; float m = inversesqrt( max( max( dot( T, T ), dot( B, B ) ), 1e-12 ) );
      vec2 k = ( b.xy * 2.0 - 1.0 ) * uBump; N = normalize( T * m * k.x + B * m * k.y + G * sqrt( max( 0.05, 1.0 - dot( k, k ) ) ) );
    #endif
    vec3 toLamp = uLamp - vPos; float far = length( toLamp ); toLamp /= far;
    #ifdef PROBE
      vec3 light = vCol * ( mix( uDown, uUp, N.y * 0.5 + 0.5 ) + uSide * max( 0.0, dot( N, uSideDir ) ) );
    #else
      vec3 light = vCol * uPower * clamp( 1.0 + 0.85 * ( dot( N, toLamp ) - dot( G, toLamp ) ), 0.25, 1.9 ); // bumps catch the baked light
    #endif
    float open = clamp( lum( light ) * 1.4, 0.0, 1.0 ), nv = clamp( dot( N, V ), 0.0, 1.0 );
    vec3 H = normalize( toLamp + V ); float power = exp2( 2.0 + gloss * 8.0 ), shine = pow( max( 0.0, dot( N, H ) ), power ) * ( power + 8.0 ) * 0.02 * open;
    vec3 f0 = mix( vec3( 0.04 ), base, metal ), F = f0 + ( max( vec3( gloss * gloss ), f0 ) - f0 ) * pow( 1.0 - nv, 5.0 );
    // Reflections of the room itself, bent so they line up with its walls
    vec3 R = reflect( - V, N ), first = ( uBoxHi - vPos ) / R, second = ( uBoxLo - vPos ) / R, most = max( first, second ); float hit = max( 0.0, min( min( most.x, most.y ), most.z ) );
    vec3 look = vPos + R * hit - uEnvAt, env = textureLod( uEnv, look, ( 1.0 - gloss ) * 5.5 ).rgb;
    // Light in the player's hand
    vec3 h = uHandAt - vPos; float hd = length( h ); h /= hd; float cone = smoothstep( uHandCone, mix( uHandCone, 1.0, 0.45 ), dot( - h, uHandDir ) ); vec3 hand = uHand * cone / ( 0.35 + hd * hd );
    light += hand * max( 0.0, dot( N, h ) ); float hs = pow( max( 0.0, dot( N, normalize( h + V ) ) ), power ) * ( power + 8.0 ) * 0.02;
    vec3 col = base * light * ( 1.0 - metal ) + ( env * uPower * ( 0.3 + 0.7 * open ) + vec3( 1.0, 0.86, 0.66 ) * shine * uPower + hand * hs ) * F + base * metal * light * 0.12;
    col += uGlowCol * uGlow * base;
    #ifdef SPELL
      float wd = distance( vPos, uWake.xyz ) + sin( vPos.x * 9.0 + vPos.z * 7.0 ) * 0.05 + sin( vPos.y * 13.0 ) * 0.04, asleep = uGrey * smoothstep( uWake.w - 0.25, uWake.w, wd );
      col = mix( col, vec3( lum( col ) ) * vec3( 0.82, 0.9, 1.04 ) + 0.012, asleep * 0.96 );
      col += vec3( 1.6, 0.95, 0.35 ) * exp( - 60.0 * ( wd - uWake.w ) * ( wd - uWake.w ) ) * step( 0.01, uWake.w );
    #endif
    if ( uCapture < 0.5 ) {
      col = mix( uFog, col, exp( - uFogK * length( vEye - vPos ) ) ) * uExposure;
      col = mix( vec3( lum( col ) ), col, 0.8 ); col = clamp( ( col * ( 2.51 * col + 0.03 ) ) / ( col * ( 2.43 * col + 0.59 ) + 0.14 ), 0.0, 1.0 );
    }
    else col = min( max( col, vec3( 0.0 ) ), vec3( 12.0 ) );
    gl_FragColor = vec4( col, uAlpha );
    #ifdef FADE
      float fd = distance( vPos, uFade.xyz ) / uFade.w, grain = fract( sin( dot( floor( vUv * 420.0 ), vec2( 41.3, 289.1 ) ) ) * 43758.5 ); gl_FragColor.a *= 1.0 - smoothstep( 0.5, 1.0, fd ); gl_FragColor.rgb += vec3( 1.0, 0.78, 0.4 ) * step( 0.965, grain ) * smoothstep( 0.35, 0.8, fd );
    #endif
    if ( uCapture < 0.5 ) {
      #include <colorspace_fragment>
      gl_FragColor.rgb += ( fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - 0.5 ) / 255.0;
    }
  }`;

/** One pixel, for things that have no picture of their own. */
export function plain(r = 255, g = 255, b = 255, a = 255, srgb = true) { const t = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; }

export class Lit {
  constructor() {
    const v = (x, y, z) => ({ value: new THREE.Vector3(x, y, z) }), n = (value) => ({ value });
    this.white = plain(); this.metal = plain(255, 255, 255, 128); this.flat = plain(128, 128, 200, 255, false);
    /** Shared by every material, so one change reaches everything. */
    this.u = { uEnv: n(null), uBoxLo: v(-3, 0, -3), uBoxHi: v(3, 2.5, 3), uEnvAt: v(0, 1.3, 0), uLamp: v(0, 2.2, 0), uFog: v(0, 0, 0), uFogK: n(0), uExposure: n(0.56), uCapture: n(0), uPower: n(1), uToHouse: n(new THREE.Matrix4()),
      uHandAt: v(0, 0, 0), uHandDir: v(0, 0, -1), uHand: v(0, 0, 0), uHandCone: n(-1), uWake: n(new THREE.Vector4(0, 0, 0, 0)), uGrey: n(0), uMid: v(0, 1.6, 0) }; this.none = new THREE.DataTexture(new Uint16Array(1), 1, 1, THREE.RedFormat, THREE.HalfFloatType); this.none.needsUpdate = true; this.clear = plain(0, 0, 0, 0);
    this.all = [];
  }
  /** Before anything in a room is drawn, the shared numbers are switched to that room: its reflections, size, lamp and mood. */
  bind(from) { const u = this.u; return (r, s, c, g, m) => { const air = typeof from === 'function' ? from() : from; if (!air) return; u.uEnv.value = air.env; u.uBoxLo.value = air.lo; u.uBoxHi.value = air.hi; u.uEnvAt.value = air.at; u.uLamp.value = air.lamp; u.uWake.value = air.wake; u.uGrey.value = air.grey; u.uPower.value = air.power; m.uniformsNeedUpdate = true; }; }
  /**
   * A window on the world outside. Without `far` it is a picture of the sky, endlessly far away. With `far` the picture knows how far off
   * everything in it is (see tools/views): each line of sight is followed out from the eye until it meets something, so towers, trees and
   * streets slide past each other as you walk, exactly as they would behind real glass. `near`: the closest things have a layer of their own, so what is behind them shows when you step aside. `uMid` is where in the house the picture was taken.
   */
  view(map, { dim = 1, turn = 0, spell = true, far = null, near = null } = {}) {
    const m = new THREE.ShaderMaterial({ uniforms: { ...this.u, map: { value: map }, uFar: { value: this.none }, uNear: { value: null }, uFarNear: { value: this.none }, uDim: { value: dim }, uTurn: { value: turn } }, side: THREE.DoubleSide,
      vertexShader: 'varying vec3 vPos, vEye; uniform mat4 uToHouse; void main() { vec4 w = modelMatrix * vec4( position, 1.0 ); vPos = ( uToHouse * w ).xyz; vEye = ( uToHouse * vec4( cameraPosition, 1.0 ) ).xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec3 vPos, vEye; uniform sampler2D map, uFar, uNear, uFarNear; uniform samplerCube uEnv; uniform vec3 uBoxLo, uBoxHi, uEnvAt, uMid; uniform float uDim, uTurn, uCapture, uGrey, uPower, uExposure; uniform vec4 uWake;
        ${far ? `float turned( vec3 p ) { return atan( p.x, - p.z ) / 6.2831853 + 0.5; }
        float high( vec3 p ) { return asin( clamp( p.y / length( p ), - 1.0, 1.0 ) ) * 57.29578; }
        float gap( sampler2D far, float tall, vec3 p, float s ) { return textureLod( far, vec2( turned( p ), ( high( p ) + 70.0 ) / tall ), 0.0 ).r - s / length( p ); } // above 0: behind something. s is 1000 / metres
        /** Where a line of sight ends: steps outwards from s to end, then closes in on the spot. */
        vec3 meet( sampler2D far, float tall, vec3 o, vec3 d, float s, float end, int n ) {
          float a = - 1.0, b = 0.0, before = s, by = ( s - end ) / float( n );
          for ( int i = 0; i <= n; i ++ ) { b = gap( far, tall, o * s + d, s ); if ( b > 0.0 || i == n ) break; a = b; before = s; s -= by; }
          if ( b > 0.0 && before > s ) {
            for ( int i = 0; i < 6; i ++ ) { if ( b < 0.15 ) break; float k = mix( before, s, i < 2 ? clamp( a / ( a - b ), 0.1, 0.9 ) : 0.5 ), g = gap( far, tall, o * k + d, k ); if ( g > 0.0 ) { s = k; b = g; } else { before = k; a = g; } }
            if ( b > 1.5 ) s = before; // the line slips past an edge: what lies beside it, not a copy of the edge itself
          }
          return o * s + d;
        }
        vec3 outside( vec3 d ) {
          vec3 o = vEye - uMid; o *= 0.001 * min( 1.0, 11.0 / max( length( o ), 0.01 ) ); vec2 q = vec2( turned( d ), high( d ) ), dx = dFdx( q ), dy = dFdy( q ); dx.x = min( abs( dx.x ), 0.004 ); dy.x = min( abs( dy.x ), 0.004 ); vec4 front = vec4( 0.0 );
          ${near ? `if ( q.y < 14.0 ) { vec3 n = meet( uFarNear, 80.0, o, d, 60.0, 28.0, 5 ); float e = ( high( n ) + 70.0 ) / 80.0; if ( e < 1.0 ) front = textureGrad( uNear, vec2( turned( n ), e ), dx * vec2( 1.0, 0.0125 ), dy * vec2( 1.0, 0.0125 ) ); } if ( front.a > 0.99 ) return front.rgb;` : ''}
          vec3 p = meet( uFar, 100.0, o, d, ${near ? '28.0, 0.0, 6' : '152.0, 0.0, 9'} ); float e = high( p ); vec2 uv = vec2( turned( p ), e < - 70.0 ? ( e + 90.0 ) * 0.0025 : e < 30.0 ? 0.05 + ( e + 70.0 ) * 0.008 : 0.85 + ( e - 30.0 ) * 0.0025 );
          return mix( textureGrad( map, uv, dx * vec2( 1.0, 0.008 ), dy * vec2( 1.0, 0.008 ) ).rgb, front.rgb, front.a );
        }` : 'vec3 outside( vec3 d ) { return textureLod( map, vec2( atan( d.z, d.x ) / 6.2831853 + uTurn, asin( clamp( d.y, - 1.0, 1.0 ) ) / 3.14159265 + 0.5 ), 0.0 ).rgb; }'}
        void main() { vec3 d = normalize( vPos - vEye ), c = outside( d ) * uDim;
          ${spell ? 'float wd = distance( vPos, uWake.xyz ), k = uGrey * smoothstep( uWake.w - 0.25, uWake.w, wd ); c = mix( c, vec3( dot( c, vec3( 0.21, 0.72, 0.07 ) ) ) * vec3( 0.3, 0.34, 0.42 ), k * 0.94 );' : ''}
          if ( uCapture > 0.5 ) c *= 1.6; else { // the pane mirrors a little of the lit room
            vec3 n = normalize( cross( dFdx( vPos ), dFdy( vPos ) ) ); if ( dot( n, d ) > 0.0 ) n = - n; vec3 r = reflect( d, n ), most = max( ( uBoxHi - vPos ) / r, ( uBoxLo - vPos ) / r ); float hit = max( 0.0, min( min( most.x, most.y ), most.z ) ), f = 0.05 + 0.95 * pow( 1.0 + dot( n, d ), 5.0 );
            c = c * ( 1.0 - f ) + min( textureLod( uEnv, vPos + r * hit - uEnvAt, 0.6 ).rgb * uPower * uExposure, vec3( 1.5 ) ) * f; }
          gl_FragColor = vec4( c, 1.0 ); if ( uCapture < 0.5 ) {
          #include <colorspace_fragment>
          } }` });
    this.all.push(m); return m;
  }
  /**
   * Options: map, bumps, gloss, tint, bump, probe (moving things: light comes from uniforms), cutout (leaves), double, spell (can be asleep), alpha, fade (dissolves with the distance from uFade).
   */
  material({ map = this.white, bumps = null, gloss = 1, tint = [1, 1, 1], bump = 1, probe = false, cutout = false, double = false, spell = false, alpha = 1, fade = false, ...more } = {}) {
    const defines = {}; if (bumps) defines.BUMPS = ''; if (probe) defines.PROBE = ''; if (cutout) defines.CUTOUT = ''; if (double || cutout) defines.DOUBLE = ''; if (spell) defines.SPELL = '';
    const uniforms = { ...this.u, map: { value: map }, bumps: { value: bumps }, uBump: { value: bump }, uGloss: { value: gloss }, uTint: { value: new THREE.Vector3(...tint) }, uGlow: { value: 0 }, uGlowCol: { value: new THREE.Vector3(1, 1, 1) }, uAlpha: { value: alpha } };
    if (probe) Object.assign(uniforms, { uUp: { value: new THREE.Vector3(1, 1, 1) }, uDown: { value: new THREE.Vector3(0.4, 0.4, 0.4) }, uSide: { value: new THREE.Vector3(0.5, 0.5, 0.5) }, uSideDir: { value: new THREE.Vector3(0, 1, 0) } });
    const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, defines, side: double || cutout ? THREE.DoubleSide : THREE.FrontSide, transparent: alpha < 1 || fade, ...more }); if (fade) { m.defines.FADE = ''; m.uniforms.uFade = { value: new THREE.Vector4(0, 0, 0, 0.2) }; }
    this.all.push(m); return m;
  }
  /** The same material with its own colour and light, for a second guard or another dragon. */
  copy(m) { const u = { ...m.uniforms }; for (const k of ['uUp', 'uDown', 'uSide', 'uSideDir', 'uTint', 'uGlow', 'uGlowCol', 'uGloss', 'uAlpha']) if (u[k]) u[k] = { value: u[k].value.clone?.() ?? u[k].value }; const c = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: u, defines: { ...m.defines }, side: m.side, transparent: m.transparent }); this.all.push(c); return c; }
  dispose() { for (const m of this.all) m.dispose(); this.all = []; }
}

/** Takes the picture of a room that its shiny things reflect. One side per call, so it never costs a dropped frame. */
export class Mirror {
  constructor(size = 128) { this.size = size; }
  *shoot(renderer, scene, at, draw) {
    const target = new THREE.WebGLCubeRenderTarget(this.size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), cam = new THREE.CubeCamera(0.05, 30, target); cam.coordinateSystem = renderer.coordinateSystem; cam.updateCoordinateSystem(); scene.add(cam); cam.position.set(...at);
    for (let i = 0; i < 6; i++) { cam.updateMatrixWorld(true); target.texture.generateMipmaps = i === 5; draw(cam.children[i], target, i); if (i < 5) yield; }
    scene.remove(cam); yield target;
  }
}
