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
      col += vec3( 1.6, 0.95, 0.35 ) * uGrey * exp( - 60.0 * ( wd - uWake.w ) * ( wd - uWake.w ) ) * step( 0.01, uWake.w );
    #endif
    if ( uCapture < 0.5 ) {
      col = mix( uFog, col, exp( - uFogK * length( vEye - vPos ) ) ) * uExposure;
      col = mix( vec3( lum( col ) ), col, 0.8 ); col = clamp( ( col * ( 2.51 * col + 0.03 ) ) / ( col * ( 2.43 * col + 0.59 ) + 0.14 ), 0.0, 1.0 );
    }
    else col = min( max( col, vec3( 0.0 ) ), vec3( 12.0 ) );
    gl_FragColor = vec4( col, uAlpha );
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
      uHandAt: v(0, 0, 0), uHandDir: v(0, 0, -1), uHand: v(0, 0, 0), uHandCone: n(-1), uWake: n(new THREE.Vector4(0, 0, 0, 0)), uGrey: n(0) };
    this.all = [];
  }
  /** Before anything in a room is drawn, the shared numbers are switched to that room: its reflections, size, lamp and mood. */
  bind(from) { const u = this.u; return (r, s, c, g, m) => { const air = typeof from === 'function' ? from() : from; if (!air) return; u.uEnv.value = air.env; u.uBoxLo.value = air.lo; u.uBoxHi.value = air.hi; u.uEnvAt.value = air.at; u.uLamp.value = air.lamp; u.uWake.value = air.wake; u.uGrey.value = air.grey; u.uPower.value = air.power; m.uniformsNeedUpdate = true; }; }
  /** A window on the world outside: a panorama looked up by direction, so it seems endlessly far away. */
  view(map, { dim = 1, turn = 0, spell = true } = {}) {
    const m = new THREE.ShaderMaterial({ uniforms: { ...this.u, map: { value: map }, uDim: { value: dim }, uTurn: { value: turn } }, side: THREE.DoubleSide,
      vertexShader: 'varying vec3 vPos, vEye; uniform mat4 uToHouse; void main() { vec4 w = modelMatrix * vec4( position, 1.0 ); vPos = ( uToHouse * w ).xyz; vEye = ( uToHouse * vec4( cameraPosition, 1.0 ) ).xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec3 vPos, vEye; uniform sampler2D map; uniform float uDim, uTurn, uCapture, uGrey, uPower; uniform vec4 uWake;
        void main() { vec3 d = normalize( vPos - vEye ); vec2 uv = vec2( atan( d.z, d.x ) / 6.2831853 + uTurn, asin( clamp( d.y, -1.0, 1.0 ) ) / 3.14159265 + 0.5 ); vec3 c = textureLod( map, uv, 0.0 ).rgb * uDim;
          ${spell ? 'float wd = distance( vPos, uWake.xyz ), k = uGrey * smoothstep( uWake.w - 0.25, uWake.w, wd ); c = mix( c, vec3( dot( c, vec3( 0.21, 0.72, 0.07 ) ) ) * vec3( 0.3, 0.34, 0.42 ), k * 0.94 );' : ''}
          if ( uCapture > 0.5 ) c *= 1.6; gl_FragColor = vec4( c, 1.0 ); if ( uCapture < 0.5 ) {
          #include <colorspace_fragment>
          } }` });
    this.all.push(m); return m;
  }
  /**
   * Options: map, bumps, gloss, tint, bump, probe (moving things: light comes from uniforms), cutout (leaves), double, spell (can be asleep), alpha.
   */
  material({ map = this.white, bumps = null, gloss = 1, tint = [1, 1, 1], bump = 1, probe = false, cutout = false, double = false, spell = false, alpha = 1, ...more } = {}) {
    const defines = {}; if (bumps) defines.BUMPS = ''; if (probe) defines.PROBE = ''; if (cutout) defines.CUTOUT = ''; if (double || cutout) defines.DOUBLE = ''; if (spell) defines.SPELL = '';
    const uniforms = { ...this.u, map: { value: map }, bumps: { value: bumps }, uBump: { value: bump }, uGloss: { value: gloss }, uTint: { value: new THREE.Vector3(...tint) }, uGlow: { value: 0 }, uGlowCol: { value: new THREE.Vector3(1, 1, 1) }, uAlpha: { value: alpha } };
    if (probe) Object.assign(uniforms, { uUp: { value: new THREE.Vector3(1, 1, 1) }, uDown: { value: new THREE.Vector3(0.4, 0.4, 0.4) }, uSide: { value: new THREE.Vector3(0.5, 0.5, 0.5) }, uSideDir: { value: new THREE.Vector3(0, 1, 0) } });
    const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, defines, side: double || cutout ? THREE.DoubleSide : THREE.FrontSide, transparent: alpha < 1, ...more });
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
