// Real shadows: everybody and everything that is held is drawn once a frame as the sun sees it. Whatever the sun does not see is in
// the shade: the ground, but also a chest behind a shield, or a neck under a helmet.
import * as THREE from 'three';

const V3 = THREE.Vector3, SIZE = 1024;
/** GLSL: how much of the sun gets to a point. n: which way the surface faces. soft: how far the edge runs out, in metres. */
export const CAST = /* glsl */`
  uniform highp sampler2DShadow uShade; uniform mat4 uShadeM; uniform float uShadeR;
  float reaches( vec3 p, vec3 n, float soft ) {
    vec4 q = uShadeM * vec4( p + n * 0.016, 1.0 ); if ( max( abs( q.x ), max( abs( q.y ), abs( q.z ) ) ) > 0.985 ) return 1.0; vec3 s = q.xyz * 0.5 + 0.5; float r = soft * uShadeR;
    return 0.25 * ( texture( uShade, s + vec3( - 0.4, 1.0, 0.0 ) * r ) + texture( uShade, s + vec3( 1.0, 0.4, 0.0 ) * r ) + texture( uShade, s + vec3( 0.4, - 1.0, 0.0 ) * r ) + texture( uShade, s + vec3( - 1.0, - 0.4, 0.0 ) * r ) );
  }`;
/** Chance out of a picture: one look at it costs a tenth of what working it out does, and these shaders ask for it dozens of times for every dot. */
export const NOISE = /* glsl */`
  uniform highp sampler2D uNoise;
  float hash( vec2 p ) { return texelFetch( uNoise, ivec2( floor( p ) ) & 255, 0 ).r; }
  vec2 hash2( vec2 p ) { return texelFetch( uNoise, ivec2( floor( p ) ) & 255, 0 ).rg; }
  float soft( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return texture( uNoise, ( i + f + 0.5 ) / 256.0 ).r; }`;
let grains = null;
const noise = () => { if (grains) return grains; const a = new Uint8Array(256 * 256 * 2); let s = 20077; for (let i = 0; i < a.length; i++) { s = (s * 16807) % 2147483647; a[i] = (s >> 8) & 255; } grains = new THREE.DataTexture(a, 256, 256, THREE.RGFormat, THREE.UnsignedByteType); grains.wrapS = grains.wrapT = THREE.RepeatWrapping; grains.minFilter = grains.magFilter = THREE.LinearFilter; grains.needsUpdate = true; return grains; };
/** The uniforms that go with it, to be shared with everything that is lit. */
export const shadeUniforms = () => ({ uShade: { value: null }, uShadeM: { value: new THREE.Matrix4() }, uShadeR: { value: 0.2 }, uNoise: { value: noise() } });
/** Only what is on this layer throws a shadow, and nothing on it is ever seen. */
export const DARK = 5;

export class Shade {
  constructor(renderer, U) {
    this.r = renderer; this.U = U; const d = new THREE.DepthTexture(SIZE, SIZE, THREE.UnsignedIntType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter;
    this.target = new THREE.WebGLRenderTarget(SIZE, SIZE, { depthTexture: d, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 9); this.cam.layers.set(DARK); this.cam.matrixAutoUpdate = false; U.uShade.value = d; this.none = new THREE.Group(); this.draw(this.none);
  }
  /** root: what holds the fighters. points: where they stand (house frame), so that the picture is no bigger than it has to be. */
  update(root, points) {
    const U = this.U, lo = new V3(9e9, 0, 9e9), hi = new V3(-9e9, 0, -9e9); for (const p of points) { lo.min(p); hi.max(p); } if (!points.length) return this.draw(this.none); const mid = lo.add(hi).multiplyScalar(0.5), sun = U.uSunDir.value; let R = 1.75; for (const p of points) R = Math.max(R, Math.hypot(p.x - mid.x, p.z - mid.z) + 1.55); R = Math.min(R, 4.5); mid.y = 0.95;
    const c = this.cam, step = 2 * R / SIZE; c.left = c.bottom = -R; c.right = c.top = R; c.near = 0.1; c.far = 9; c.position.copy(mid).addScaledVector(sun, 4.5); c.up.set(0, 0, 1); c.lookAt(mid); /* it moves in whole dots, or the edges would crawl */ const x = new V3(1, 0, 0).applyQuaternion(c.quaternion), y = new V3(0, 1, 0).applyQuaternion(c.quaternion), a = c.position.dot(x), b = c.position.dot(y); c.position.addScaledVector(x, Math.round(a / step) * step - a).addScaledVector(y, Math.round(b / step) * step - b); c.updateProjectionMatrix(); c.updateMatrix(); c.matrixWorld.copy(c.matrix); c.matrixWorldInverse.copy(c.matrix).invert(); U.uShadeM.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); U.uShadeR.value = 0.5 / R; this.draw(root);
  }
  draw(root) { const R = this.r, was = R.getRenderTarget(), xr = R.xr.enabled, auto = R.autoClear, sh = R.shadowMap.autoUpdate; R.xr.enabled = false; R.autoClear = true; R.shadowMap.autoUpdate = false; R.setRenderTarget(this.target); R.render(root, this.cam); R.setRenderTarget(was); R.xr.enabled = xr; R.autoClear = auto; R.shadowMap.autoUpdate = sh; }
  dispose() { this.target.depthTexture.dispose(); this.target.dispose(); }
}
