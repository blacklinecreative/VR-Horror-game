// Two armies. Everybody who is not close enough to be hit is one of these: a light body that replays real sword fights, recorded
// from the duel's own opponents (tools/bake_army.js). All of them together are a handful of draw calls, and the graphics chip poses them.
import * as THREE from 'three';
import { SUN } from './duel-body.js';
import { RIM } from './duel-shield.js';

const V3 = THREE.Vector3, TAU = Math.PI * 2, SPREAD = 4, clamp = (x, a, b) => Math.max(a, Math.min(b, x)), pick = (a) => a[Math.floor(Math.random() * a.length)], turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** What a soldier carries, and how he moves with it. */
export const KITS = { board: { n: 0, idle: 'idleBoard', walk: 'walkBoard' }, long: { n: 1, idle: 'idleLong', walk: 'walkLong' }, pike: { n: 2, idle: 'idlePike', walk: 'walkPike' }, axe: { n: 3, idle: 'idleBoard', walk: 'walkBoard' } };
/** Who fights whom in the recordings: [clip, kit of the first, kit of the second]. */
const BOUTS = [['long', 'long', 'long'], ['board', 'board', 'board'], ['pike', 'pike', 'board'], ['axe', 'axe', 'long']];
export const RED = [0.27, 0.020, 0.022], BLUE = [0.030, 0.065, 0.20];
/** How far the nearest of them stays away from the player: they cannot be hit, so nobody should be tempted to try. */
export const CLEAR = 4.6;
const STAY = new Set(['squad', 'raid', 'fight', 'come', 'dead', 'hurt', 'tend']); // these are not moved out of your way

/** Reads the recording. Returns { fps, wide, rows, clips, meshes, data, index }. */
export function readArmy(buf) { const n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), at = 4 + n; return { ...h, data: new Int16Array(buf, at, h.rows * h.wide * 4), index: new Uint16Array(buf, at + h.index[0], h.index[1]) }; }
/** Which two rows of a clip belong to a moment, and how far it is from one to the other. */
export function rowsAt(A, name, t) { const [at, n] = A.clips[name], f = Math.max(0, t) * A.fps, once = name.startsWith('fall'); if (once && f >= n - 1) return [at + n - 1, at + n - 1, 0]; const i = Math.floor(f); return [at + i % n, at + (i + 1) % n, f - i]; }
/** Where he stands in a row, against the middle of the recording: [x, z, yaw]. */
export function rootOf(A, r0, r1, k) { const D = A.data, a = r0 * A.wide * 4, b = r1 * A.wide * 4, m = (i) => (D[a + i] + (D[b + i] - D[a + i]) * k) / 32767; return [m(0) * SPREAD, m(1) * SPREAD, Math.atan2(m(2), m(3))]; }

const VERT = /* glsl */`
  attribute float kind, shade, tool; attribute vec2 bone, weight; attribute vec4 iAt, iRow, iOld; attribute vec4 iDye; attribute vec3 tint; varying vec4 vGore;
  uniform sampler2D uPoses; uniform mat4 uToHouse, uFromHouse; varying vec2 vUv; varying vec3 vPos, vNor, vEye, vTint, vDye; varying float vKind, vShade;
  vec3 spin( vec4 q, vec3 v ) { return v + 2.0 * cross( q.xyz, cross( q.xyz, v ) + q.w * v ); }
  void pose( float row, float b, vec3 p, vec3 n, out vec3 P, out vec3 N ) { ivec2 at = ivec2( 1 + 2 * int( b ), int( row ) ); vec4 q = normalize( texelFetch( uPoses, at, 0 ) ); P = spin( q, p ) + texelFetch( uPoses, at + ivec2( 1, 0 ), 0 ).xyz * ${SPREAD.toFixed(1)}; N = spin( q, n ); }
  void both( float row, vec3 p, vec3 n, out vec3 P, out vec3 N ) { pose( row, bone.x, p, n, P, N ); if ( weight.y > 0.0 ) { vec3 a, b; pose( row, bone.y, p, n, a, b ); P = P * weight.x + a * weight.y; N = N * weight.x + b * weight.y; } }
  void main() {
    float kit = iOld.y; bool has = tool < 0.5 || ( tool < 4.5 ? abs( tool - 1.0 - kit ) < 0.5 : kit < 0.5 || kit > 2.5 ); if ( ! has ) { gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 ); return; }
    vec3 P, N; both( iRow.x, position, normal, P, N );
    #ifdef CLOSE
    if ( iRow.z > 0.0 ) { vec3 a, b; both( iRow.y, position, normal, a, b ); P = mix( P, a, iRow.z ); N = mix( N, b, iRow.z ); }
    #endif
    if ( iRow.w > 0.0 ) { vec3 a, b; both( iOld.x, position, normal, a, b ); P = mix( P, a, iRow.w ); N = mix( N, b, iRow.w ); }
    P *= iOld.z; vec2 t = iAt.zw; vec3 w = vec3( P.x * t.y + P.z * t.x + iAt.x, P.y + iOld.w, P.z * t.y - P.x * t.x + iAt.y ); vNor = vec3( N.x * t.y + N.z * t.x, N.y, N.z * t.y - N.x * t.x );
    vUv = uv; vKind = kind; vShade = shade; vTint = tint; vDye = iDye.xyz; vGore = vec4( position, iDye.w ); vPos = w; vEye = ( uToHouse * vec4( cameraPosition, 1.0 ) ).xyz; gl_Position = projectionMatrix * viewMatrix * uFromHouse * vec4( w, 1.0 );
  }`;
const FRAG = /* glsl */`
  varying vec4 vGore; varying vec2 vUv; varying vec3 vPos, vNor, vEye, vTint, vDye; varying float vKind, vShade; uniform sampler2D map, bumps; uniform samplerCube uEnv; ${SUN}
  void main() {
    vec3 G = normalize( vNor ), V = normalize( vEye - vPos ), base, N = G; if ( dot( G, V ) < 0.0 ) G = N = - G; float away = length( vEye - vPos ), metal = 0.0, gloss = 0.3, shade = vShade;
    if ( vKind > 5.5 ) { bool paint = vTint.r < 0.0; base = paint ? ( abs( vUv.x ) < 0.17 || abs( vUv.y - 0.2 ) < 0.12 ? vec3( 0.42, 0.38, 0.31 ) : vDye * 0.8 ) : vTint; metal = vKind > 6.5 ? 1.0 : 0.0; gloss = metal > 0.5 ? 0.72 : 0.25; }
    else {
      vec4 t = texture2D( map, vUv ); base = t.rgb; metal = vKind > 2.5 ? clamp( ( 1.0 - t.a ) * 2.0, 0.0, 1.0 ) : 0.0; if ( vKind > 0.5 && vKind < 1.5 ) base *= vDye; else if ( metal > 0.4 ) base *= 0.62;
      #ifdef CLOSE
      vec3 b = texture2D( bumps, vUv ).xyz, q0 = dFdx( vPos ), q1 = dFdy( vPos ), a0 = cross( q1, G ), a1 = cross( G, q0 ); vec2 s0 = dFdx( vUv ), s1 = dFdy( vUv ); vec3 T = a0 * s0.x + a1 * s1.x, B = a0 * s0.y + a1 * s1.y; float m = inversesqrt( max( max( dot( T, T ), dot( B, B ) ), 1e-14 ) ); vec2 k = b.xy * 2.0 - 1.0; gloss = b.z; N = normalize( T * m * k.x + B * m * k.y + G * sqrt( max( 0.05, 1.0 - dot( k, k ) ) ) );
      #endif
    }
    // Blood spreads from one wound, runs down from there, and dries dark
    if ( vGore.w > 0.0 && vKind < 5.5 ) { vec3 q = vGore.xyz; float own = fract( vDye.r * 91.7 + vDye.b * 57.3 ); vec3 d = q - vec3( ( own - 0.5 ) * 0.36, 0.95 + 0.45 * fract( own * 7.3 ), 0.10 ); d.y *= d.y < 0.0 ? 0.70 : 1.25; float n = 0.5 * sin( q.x * 31.0 + 2.7 * sin( q.y * 19.0 + own * 40.0 ) ) + 0.3 * sin( q.y * 37.0 + 2.6 * sin( q.x * 43.0 + q.z * 35.0 ) ) + 0.25 * sin( q.x * 88.0 + 1.5 * sin( q.y * 11.0 ) ), wet = smoothstep( 0.0, 0.10, vGore.w * 0.50 - length( d ) + 0.13 * n ); base = mix( base, vec3( 0.070, 0.002, 0.003 ) * min( 1.2, 0.30 + 5.0 * lum( base ) ), wet * 0.92 ); metal *= 1.0 - wet; gloss = mix( gloss, 0.8, wet ); }
    shade *= 0.55 + 0.45 * smoothstep( 0.0, 1.1, vPos.y ); float nl = max( 0.0, dot( N, uSunDir ) ), nv = max( 0.0, dot( N, V ) ); vec3 light = uSun * nl * mix( 0.6, 1.0, shade ) + mix( uSkyDown, uSkyUp, N.y * 0.5 + 0.5 ) * shade;
    vec3 c = base * light * ( 1.0 - metal * 0.84 ); if ( metal > 0.4 ) { vec3 env = textureLod( uEnv, reflect( - V, N ), 3.0 + ( 1.0 - gloss ) * 3.0 ).rgb, H = normalize( uSunDir + V ); float power = exp2( 2.0 + gloss * 7.0 ); c += ( mix( env, vec3( lum( env ) ), 0.62 ) * shade * 0.85 + uSun * pow( max( 0.0, dot( N, H ) ), power ) * ( power + 8.0 ) * 0.03 ) * base * ( 1.0 + pow( 1.0 - nv, 4.0 ) ); }
    gl_FragColor = vec4( film( c, away ), 1.0 );
    #include <colorspace_fragment>
  }`;
// The shade under each of them, drawn out away from the sun
const DIM_V = /* glsl */`attribute vec4 iAt; attribute vec3 iLie; uniform mat4 uFromHouse, uToHouse; uniform vec3 uSunDir; varying vec2 vQ; varying float vA; void main() { vec2 s = normalize( uSunDir.xz ), r = vec2( s.y, - s.x ), f = iAt.zw; float len = 0.9 / max( 0.3, uSunDir.y ); vec2 up = - s * ( position.y * 0.5 + 0.5 ) * len + s * 0.32 + r * position.x * 0.34, lie = f * ( position.y * 1.05 + iLie.y ) + vec2( f.y, - f.x ) * position.x * 0.46, p = iAt.xy + mix( up, lie, iLie.x ); vQ = position.xy; vA = iLie.z; gl_Position = projectionMatrix * viewMatrix * uFromHouse * vec4( p.x, 0.012, p.y, 1.0 ); }`;
const DIM_F = /* glsl */`varying vec2 vQ; varying float vA; void main() { float d = length( vQ * vec2( 1.0 + 0.35 * vQ.y, 1.0 ) ); gl_FragColor = vec4( 0.03, 0.022, 0.018, vA * 0.62 * smoothstep( 1.0, 0.25, d ) * ( 0.75 - 0.25 * vQ.y ) ); }`;

/** Weapons and shield with very few triangles: they hang on bones of their own. */
function tools(add) {
  const STEEL = [0.62, 0.62, 0.64], WOOD = [0.16, 0.095, 0.05], DARK = [0.05, 0.035, 0.028], GOLD = [0.42, 0.27, 0.10];
  const rod = (tool, y0, y1, a, b, x = 0, w = a, n = 4, c = STEEL, metal = 1, w1 = b) => { for (let i = 0; i < n; i++) { const p = i / n * TAU, q = (i + 1) / n * TAU, P = (t, y, r, s) => [x + Math.cos(t) * r, y, Math.sin(t) * s], m = (p + q) / 2, nn = [Math.cos(m) / Math.max(a, 1e-3), 0, Math.sin(m) / Math.max(w, 1e-3)], L = Math.hypot(...nn); add(tool, [P(p, y0, a, w), P(p, y1, b, w1), P(q, y1, b, w1), P(q, y0, a, w)], nn.map((v) => v / L), c, metal); } };
  const bar = (tool, y, half, r, c) => { for (const [n, d] of [[[0, 0, 1], r], [[0, 0, -1], -r]]) add(tool, [[-half, y - r, d], [half, y - r, d], [half, y + r, d], [-half, y + r, d]], n, c, 1); add(tool, [[-half, y + r, -r], [half, y + r, -r], [half, y + r, r], [-half, y + r, r]], [0, 1, 0], c, 1); };
  for (const [t, len, tail, guard, w] of [[1, 0.84, 0.10, 0.10, 0.026], [2, 1.06, 0.27, 0.12, 0.026]]) { rod(t, 0.06, len * 0.86, w, w * 0.62, 0, 0.004, 4, STEEL, 1, 0.003); rod(t, len * 0.86, len, w * 0.62, 0.0005, 0, 0.003, 4, STEEL, 1, 0.0005); rod(t, -tail, 0.05, 0.015, 0.015, 0, 0.015, 4, DARK, 0); bar(t, 0.055, guard, 0.010, t === 1 ? GOLD : STEEL); rod(t, -tail - 0.03, -tail + 0.015, 0.024, 0.024, 0, 0.018, 4, GOLD, 1); }
  rod(3, -0.88, 0.98, 0.0165, 0.0145, 0, 0.0165, 4, WOOD, 0); rod(3, 0.96, 1.05, 0.014, 0.034, 0, 0.012, 4, STEEL, 1, 0.006); rod(3, 1.05, 1.22, 0.034, 0.0005, 0, 0.006, 4, STEEL, 1, 0.0005);
  rod(4, -0.16, 0.72, 0.0165, 0.015, 0, 0.0165, 4, WOOD, 0); for (const s of [1, -1]) { add(4, [[0.01, 0.60, 0.012 * s], [0.14, 0.48, 0.001 * s], [0.165, 0.65, 0.001 * s], [0.01, 0.70, 0.012 * s]], [0.1, 0, s], STEEL, 1); add(4, [[0.165, 0.65, 0.001 * s], [0.15, 0.735, 0.001 * s], [0.05, 0.695, 0.008 * s], [0.01, 0.70, 0.012 * s]], [0.1, 0, s], STEEL, 1); }
  const n = RIM.length, at = (i, s, k) => { const [x, y] = RIM[i], b = 0.055 - 0.95 * (x * k) ** 2 * 1.1; return [x * s * k, y, b]; }; for (let i = 0; i + 1 < n; i++) for (const s of [1, -1]) for (const [k0, k1] of [[0, 0.55], [0.55, 1]]) { const m = Math.max(0.2, k0) * s * RIM[i][0] * 3.4; add(5, [at(i, s, k0), at(i, s, k1), at(i + 1, s, k1), at(i + 1, s, k0)], [m, 0, 0.9], [-1, 0, 0], 0, (p) => [p[0] / 0.25, p[1] / 0.5]); }
}

/** One body, ready to be drawn many times: skin and armour from the real one, plus all the weapons. */
function light(data, index) {
  const of = new Map(), v = { position: [], normal: [], uv: [], kind: [], shade: [], tool: [], bone: [], weight: [], tint: [] }, idx = [], A = data.attributes;
  for (const i of index) { if (!of.has(i)) { of.set(i, v.kind.length); v.position.push(A.position.getX(i), A.position.getY(i), A.position.getZ(i)); v.normal.push(A.normal.getX(i), A.normal.getY(i), A.normal.getZ(i)); v.uv.push(A.uv.getX(i), A.uv.getY(i)); v.kind.push(A.kind.getX(i)); v.shade.push(A.shade.getX(i)); v.tool.push(0); v.tint.push(1, 1, 1); const w = [0, 1, 2, 3].map((k) => [A.skinIndex.array[i * 4 + k], A.skinWeight.array[i * 4 + k]]).sort((a, b) => b[1] - a[1]), s = w[0][1] + w[1][1]; v.bone.push(w[0][0], w[1][0]); v.weight.push(w[0][1] / s, w[1][1] / s); } idx.push(of.get(i)); }
  const own = data.rest.length; tools((tool, P, n, c, metal, uv = null) => { const at = v.kind.length; for (const p of P) { v.position.push(...p); v.normal.push(...n); v.uv.push(...(uv ? uv(p) : [0, 0])); v.kind.push(metal ? 7 : 6); v.shade.push(1); v.tool.push(tool); v.tint.push(...c); v.bone.push(tool === 5 ? own + 1 : own, 0); v.weight.push(1, 0); } idx.push(at, at + 1, at + 2, at, at + 2, at + 3); });
  const g = new THREE.InstancedBufferGeometry(); for (const [k, a] of Object.entries(v)) g.setAttribute(k, new THREE.Float32BufferAttribute(a, a.length / v.kind.length)); g.setIndex(idx); return g;
}

/** A great many soldiers drawn in one go. */
class Rank {
  constructor(geometry, material, most) { this.g = geometry; this.most = most; this.n = 0; this.a = {}; for (const [k, s] of [['iAt', 4], ['iRow', 4], ['iOld', 4], ['iDye', 4]]) { const a = new THREE.InstancedBufferAttribute(new Float32Array(most * s), s); a.setUsage(THREE.DynamicDrawUsage); geometry.setAttribute(k, a); this.a[k] = a; } geometry.instanceCount = 0; this.mesh = new THREE.Mesh(geometry, material); this.mesh.frustumCulled = false; this.mesh.renderOrder = -1; }
  start() { this.n = 0; }
  put(m) { if (this.n >= this.most) return; const i = this.n++, { iAt, iRow, iOld, iDye } = this.a; iAt.setXYZW(i, m.x, m.z, Math.sin(m.yaw), Math.cos(m.yaw)); iRow.setXYZW(i, m.r0, m.r1, m.k, m.mix); iOld.setXYZW(i, m.old, m.kit.n, m.size, m.y); iDye.setXYZW(i, ...m.dye, m.gore); }
  done() { this.g.instanceCount = this.n; this.mesh.visible = this.n > 0; for (const a of Object.values(this.a)) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); a.needsUpdate = true; } }
}

export class Army {
  /** C: { data, shared }. rec: readArmy(). on(what, x, z, how far): sounds. */
  constructor(C, rec, on = () => {}) {
    this.A = rec; this.on = on; this.men = []; this.pairs = []; this.t = 0; this.fine = 10.5; /* how far away they still get their good bodies */ this.mid = [0, 0]; this.face = 0; this.root = new THREE.Group(); const half = new Uint16Array(rec.rows * rec.wide * 4); for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(rec.data[i] / 32767);
    this.poses = new THREE.DataTexture(half, rec.wide, rec.rows, THREE.RGBAFormat, THREE.HalfFloatType); this.poses.minFilter = this.poses.magFilter = THREE.NearestFilter; this.poses.needsUpdate = true; this.from = { value: new THREE.Matrix4() }; const uniforms = { ...C.shared, map: { value: C.data.map }, bumps: { value: C.data.bumps }, uPoses: { value: this.poses }, uFromHouse: this.from }; this.u = C.shared;
    const mat = (close) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, uniforms, defines: close ? { CLOSE: '' } : {} }), M = this.mats = [mat(true), mat(false)], body = (n) => light(C.data, rec.index.subarray(rec.meshes[n][0], rec.meshes[n][0] + rec.meshes[n][1])); this.ranks = { soldier: [new Rank(body('soldier_near'), M[0], 26), new Rank(body('soldier_far'), M[1], 110)], knight: [new Rank(body('knight_near'), M[0], 16), new Rank(body('knight_far'), M[1], 50)] };
    for (const l of Object.values(this.ranks)) for (const r of l) this.root.add(r.mesh); const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.dimAt = new THREE.InstancedBufferAttribute(new Float32Array(200 * 4), 4); this.dimLie = new THREE.InstancedBufferAttribute(new Float32Array(200 * 3), 3); g.setAttribute('iAt', this.dimAt); g.setAttribute('iLie', this.dimLie); g.instanceCount = 0;
    this.dim = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: DIM_V, fragmentShader: DIM_F, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uFromHouse: this.from, uToHouse: C.shared.uToHouse, uSunDir: C.shared.uSunDir } })); this.dim.frustumCulled = false; this.dim.renderOrder = 6; this.root.add(this.dim); this.root.visible = false; this.root.name = 'army';
  }

  // ---------- drawing up ----------

  /** angle: 0 is where the enemy comes from. */
  spot(a, r) { return [this.mid[0] + Math.sin(this.face + a) * r, this.mid[1] + Math.cos(this.face + a) * r]; }
  man(side, kit, p, yaw, wear) { const dye = (side ? RED : BLUE).map((c) => c * (0.72 + 0.5 * Math.random())), m = { side, kit: KITS[kit], wear: wear || (Math.random() < 0.24 ? 'knight' : 'soldier'), x: p[0], z: p[1], y: 0, yaw, clip: '', t: Math.random() * 6, rate: 1, mix: 0, old: 0, r0: 0, r1: 0, k: 0, gore: 0, mark: 0, size: 0.96 + 0.08 * Math.random(), dye, state: 'stand' }; this.play(m, m.kit.idle, m.t); this.men.push(m); return m; }
  /** Goes over into another movement without a jump. */
  play(m, clip, t = 0, rate = 1) { if (m.clip) { m.old = m.k > 0.5 ? m.r1 : m.r0; m.mix = 1; } m.clip = clip; m.t = t; m.rate = rate; [m.r0, m.r1, m.k] = rowsAt(this.A, clip, t); }
  /** Puts both armies around `mid`. lanes: directions that stay free, because from there somebody comes for you. */
  gather(mid, face, lanes = [0, -0.95, 0.95], squad = false, wall = null) {
    this.men = []; this.pairs = []; this.mid = [...mid]; this.face = face; this.out = false; this.lanes = lanes; this.root.visible = true; this.nextRing = 0; let s = 91; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, free = (a, r) => lanes.every((l) => Math.abs(turn(a - l)) * r > 2.0), spots = [];
    for (const [r, n] of [[6.5, 10], [8.9, 13], [11.8, 15], [15.2, 15]]) for (let i = 0; i < n; i++) { const a = turn((i + 0.5 * rnd()) / n * TAU + r), q = r + rnd() * 1.4; if (squad && (r < 8 || (Math.abs(a) < 0.5 && r < 15) || i % 3 === 0)) continue; /* your own men need the room */ if (Math.abs(a) > 2.75 || !free(a, q)) continue; if (spots.every(([b, o]) => Math.hypot(Math.sin(a) * q - Math.sin(b) * o, Math.cos(a) * q - Math.cos(b) * o) > 2.45)) spots.push([a, q]); }
    for (const [a, r] of spots) this.pair(this.spot(a, r), this.face + (rnd() - 0.5) * 1.5, rnd() * 8);
    for (let row = 0; row < 3; row++) for (let i = 0; i < 13; i++) { const x = (i - 6) * 1.25 + rnd() * 0.3, z = 19 + row * 1.5 + rnd() * 0.4, c = Math.cos(face), q = Math.sin(face); this.man(1, rnd() < 0.62 ? 'pike' : 'board', [mid[0] + x * c + z * q, mid[1] - x * q + z * c], face + Math.PI + (rnd() - 0.5) * 0.25); }
    for (let row = 0; row < 2; row++) for (let i = 0; i < 11; i++) { const x = (i - 5) * 1.3 + rnd() * 0.3, z = -15 - row * 1.5 - rnd() * 0.4, c = Math.cos(face), q = Math.sin(face); this.man(0, rnd() < 0.5 ? 'pike' : 'board', [mid[0] + x * c + z * q, mid[1] - x * q + z * c], face + (rnd() - 0.5) * 0.25); }
    // Archers up on the wall
    if (wall) for (const [x, y, z] of wall) { const c = Math.cos(face), q = Math.sin(face), m = this.man(1, rnd() < 0.5 ? 'pike' : 'board', [mid[0] + x * c + z * q, mid[1] - x * q + z * c], face + Math.PI + (rnd() - 0.5) * 0.5); m.y = y; m.above = true; }
    // The wounded: some alone, some with a friend who will not leave them
    ['wound', 'crawl', 'tend', 'hunch', 'wound', 'tend', 'crawl', 'wound', 'hunch'].forEach((how, i) => { let a = 0, r = 0; do { a = turn(i * 2.399 + (rnd() - 0.5) * 1.6); r = 3.9 + i * 0.9 + (rnd() - 0.3) * 1.6; } while (!(lanes.every((l) => Math.abs(turn(a - l)) * r > 1.3) && this.pairs.every((P) => { const q = this.spot(a, r); return Math.hypot(P.at[0] - q[0], P.at[1] - q[1]) > 2.1; })) && rnd() < 0.985); const m = this.man(i % 3 === 1 ? 1 : 0, 'long', this.spot(a, r), rnd() * TAU); this.hurt(m, how === 'tend' ? 'wound' : how, how === 'crawl' ? 40 + 30 * rnd() : Infinity); if (how === 'tend') this.tend(m); });
    for (let i = 0; i < 10; i++) { const p = this.spot(rnd() * TAU, 5.4 + rnd() * 9), m = this.man(i % 2, pick(['long', 'board', 'axe']), p, rnd() * TAU); m.clip = ''; this.play(m, i % 3 ? 'fallBack' : 'fallOn', 9); m.state = 'dead'; m.till = Infinity; m.gore = this.blood ? 0.72 : 0; }
    for (const m of this.men) if (m.state === 'dead' || m.state === 'hurt') this.on('pool', ...this.heart(m), m.state === 'dead' ? 1.5 + 0.7 * rnd() : 1.0 + 0.4 * rnd()); else if (m.state === 'fight') m.gore = this.blood ? 0.42 * rnd() : 0; else if (m.state === 'tend') m.gore = this.blood ? 0.35 : 0;
  }
  pair(at, yaw, t = 0) { const [clip, k0, k1] = pick(BOUTS), swap = Math.random() < 0.5; const P = { at: [...at], home: [...at], yaw, clip, t, till: 9 + Math.random() * 30, men: [] }; for (const i of [0, 1]) { const m = this.man(swap ? i : 1 - i, i ? k1 : k0, at, yaw); m.state = 'fight'; m.pair = P; P.men.push(m); m.clip = ''; this.play(m, `${clip}${'ab'[i]}`, t); } this.pairs.push(P); return P; }
  /** Sends one of the enemies towards the player. there(x, z, yaw): he is close enough now to become a real opponent. */
  send(lane, kit, wear, there, r = 17) { const e = this.eye || this.mid, off = (q) => { const p = this.spot(lane, q); return Math.hypot(p[0] - e[0], p[1] - e[1]); }; if (r > 12) while (off(r) < 12 && r < 27) r++; /* never out of thin air beside you */ const m = this.man(1, kit, this.spot(lane, r), this.face + lane + Math.PI, wear); m.state = 'come'; m.there = there; m.clip = ''; this.play(m, m.kit.walk, 0, 1.3); return m; }
  /** The enemy has lost his captain: he turns and leaves, and nobody stops him. */
  rout() {
    this.out = true; for (const m of this.men) if (m.side) { if (!m.above && !['dead', 'hurt', 'tend', 'flee'].includes(m.state)) this.flee(m, Math.random() * 1.4); } else if (m.squad) { m.pair = m.foe = null; if (m.state === 'fight') { m.state = 'squad'; this.play(m, m.kit.idle, Math.random() * 3); } } else if (['fight', 'wait', 'join'].includes(m.state)) { m.pair = null; if (Math.random() < 0.55) { m.state = 'chase'; m.wait = 3 + Math.random() * 4; } else this.rest(m); } this.pairs = [];
  }

  // ---------- each frame ----------

  /** Where the body of somebody who lies down is: he falls away from his feet. */
  heart(m, far = 0.85) { const f = m.clip === 'fallOn' || m.clip === 'crawl' ? far : m.clip === 'hunch' ? 0.15 : -far; return [m.x + Math.sin(m.yaw) * f, m.z + Math.cos(m.yaw) * f]; }
  hurt(m, clip, till) { m.state = 'hurt'; m.gore = this.blood ? 0.55 + 0.15 * Math.random() : 0; m.mark = 0; m.pair = null; m.till = this.t + till; m.kit = KITS.long; this.play(m, clip, Math.random() * 3); m.rate = 0.85 + 0.3 * Math.random(); }
  /** Somebody of his own side kneels down beside the one who lies on his back. */
  tend(m) { const c = Math.cos(m.yaw), s = Math.sin(m.yaw), x = 0.68, z = -0.62, n = this.man(m.side, 'long', [m.x + x * c + z * s, m.z - x * s + z * c], m.yaw - Math.PI / 2); n.state = 'tend'; m.friend = n; this.play(n, 'tend', Math.random() * 6); return n; }
  /** Has had enough: throws everything away and runs for the camp. */
  flee(m, wait = 0) { m.state = 'flee'; m.pair = null; m.wait = wait; m.pace = 3.1 + Math.random() * 0.8; }
  rest(m) { m.state = 'stand'; m.pair = null; this.play(m, m.kit.idle, Math.random() * 3); }
  fall(m) { m.state = 'dead'; m.pair = null; m.till = this.t + 26 + Math.random() * 20; m.gore = Math.max(m.gore, this.blood ? 0.62 : 0); this.on('fell', m.x, m.z); const back = Math.random() < 0.6; this.play(m, back ? 'fallBack' : 'fallOn'); m.then = Math.random() < 0.45 && this.men.filter((o) => o.state === 'hurt').length < 10 ? (back ? 'wound' : 'crawl') : null; this.on('fall', m.x, m.z); }
  /** Walks towards a point. Returns how far it still is. */
  walk(m, x, z, dt, pace) { const dx = x - m.x, dz = z - m.z, d = Math.hypot(dx, dz) || 1e-6, v = Math.min(d, pace * dt); m.x += dx / d * v; m.z += dz / d * v; m.yaw += clamp(turn(Math.atan2(dx, dz) - m.yaw), -dt * 3, dt * 3); const clip = m.state === 'flee' ? 'run' : pace > 2 ? 'charge' : m.kit.walk; if (m.clip !== clip) this.play(m, clip, Math.random()); m.rate = pace / this.A.clips[clip][2]; return d - v; }
  bout(P, dt, eye) {
    P.t += dt; const [a, b] = P.men, dx = P.at[0] - eye[0], dz = P.at[1] - eye[1], d = Math.hypot(dx, dz) || 1, near = CLEAR + 1.3, fight = P.men.every((m) => m.state === 'fight'); /* you may walk up to them and take the enemy on yourself */ if (d < 5.7 && fight && !this.out && this.rush && (dx * this.rush[0] + dz * this.rush[1]) / d > 0.6 && this.meet?.(P)) { P.over = true; return; } /* they give way when you come closer */ if (d < near) { const v = Math.min(near - d, dt * 2.6); P.at[0] += dx / d * v; P.at[1] += dz / d * v; } else { const hx = P.home[0] - P.at[0], hz = P.home[1] - P.at[1], h = Math.hypot(hx, hz); if (h > 0.05 && Math.hypot(P.home[0] - eye[0], P.home[1] - eye[1]) > near + 0.3) { const v = Math.min(h, dt * 0.4); P.at[0] += hx / h * v; P.at[1] += hz / h * v; } }
    if (d < near + 3) for (const Q of this.pairs) if (Q !== P) { const x = P.at[0] - Q.at[0], z = P.at[1] - Q.at[1], g = Math.hypot(x, z) || 1; if (g < 2.3) { P.at[0] += x / g * dt; P.at[1] += z / g * dt; } } const c = Math.cos(P.yaw), s = Math.sin(P.yaw), place = (m, i, soft) => { const r = rowsAt(this.A, `${P.clip}${'ab'[i]}`, P.t), [x, z, y] = rootOf(this.A, ...r), X = P.at[0] + x * c + z * s, Z = P.at[1] - x * s + z * c; return { X, Z, Y: P.yaw + y, d: Math.hypot(X - m.x, Z - m.z), soft }; };
    if (P.men.every((m) => m.state === 'fight')) { P.men.forEach((m, i) => { const q = place(m, i), k = 1 - Math.exp(-dt * (6 + 60 * Math.min(1, P.on || 0))); m.t = P.t; m.x += (q.X - m.x) * k; m.z += (q.Z - m.z) * k; m.yaw += turn(q.Y - m.yaw) * k; }); P.on = (P.on || 0) + dt * 0.5; P.till -= dt; if (P.till < 0 && !this.out) { if (P.own) { P.over = true; P.own.decide(P); return; } const lost = Math.random() < 0.5 ? a : b; if (Math.random() < 0.28) { this.flee(lost); this.on('flee', lost.x, lost.z); } else this.fall(lost); const won = lost === a ? b : a; won.state = 'wait'; this.play(won, won.kit.idle, Math.random() * 3); P.gap = 1.5 + Math.random() * 3; } return; }
    // One is left: somebody new comes out of the other army to take him on
    const left = P.men.find((m) => m.state === 'wait'), i = P.men.indexOf(left); if (!left) return; if (P.gap > 0) { P.gap -= dt; if (P.gap <= 0) { const side = 1 - left.side, k = P.men[1 - i].kit, a0 = Math.atan2(P.at[0] - this.mid[0], P.at[1] - this.mid[1]) - this.face, p = this.spot(side ? turn(a0) * 0.5 : Math.PI + turn(a0 - Math.PI) * 0.5, 19), n = this.man(side, Object.keys(KITS).find((q) => KITS[q] === k), p, this.face + (side ? Math.PI : 0)); n.state = 'join'; n.pair = P; this.on('charge', n.x, n.z); P.men[1 - i] = n; P.t = 0; } return; }
    const n = P.men[1 - i]; if (n.state !== 'join') return; const q = place(n, 1 - i); if (this.walk(n, q.X, q.Z, dt, q.d > 3.2 ? 3.2 : 1.45) < 0.25) { P.on = 0; P.till = 10 + Math.random() * 26; P.t = 0; P.men.forEach((m, j) => { m.state = 'fight'; this.play(m, `${P.clip}${'ab'[j]}`, 0); }); }
  }
  update(dt, eye) {
    if (!this.root.visible) return; this.t += dt; { const w = this.eye, k = Math.min(1, dt * 5), v = this.rush ||= [0, 0]; if (w && dt > 0) for (const i of [0, 1]) v[i] += (clamp((eye[i] - w[i]) / dt, -4, 4) - v[i]) * k; } this.eye = [...eye]; for (const P of this.pairs) if (!P.over) this.bout(P, dt, eye); if (this.pairs.some((P) => P.over)) this.pairs = this.pairs.filter((P) => !P.over); let gone = this.men.some((m) => m.gone);
    for (const m of this.men) {
      if (m.state !== 'fight') m.t += dt * m.rate; if (m.mix > 0) m.mix = Math.max(0, m.mix - dt / 0.32); const dx = m.x - eye[0], dz = m.z - eye[1], d = Math.hypot(dx, dz) || 1; m.d = d;
      if (m.state === 'come') { this.walk(m, eye[0], eye[1], dt, d > 10.5 ? 3.2 : 1.4); if (d < 8.2 && m.there(m)) { m.gone = gone = true; } } else if (m.state === 'flee') { if ((m.wait -= dt) < 0) { const a = Math.atan2(m.x - this.mid[0], m.z - this.mid[1]) - this.face, p = m.side ? this.spot(turn(a) * 0.5, 34) : this.spot(Math.PI + turn(a - Math.PI) * 0.5, 24); if (this.walk(m, ...p, dt, m.pace) < 0.5) m.gone = gone = true; } }
      else if (m.state === 'chase') { const p = this.spot(turn(Math.atan2(m.x - this.mid[0], m.z - this.mid[1]) - this.face) * 0.6, 30); this.walk(m, ...p, dt, 3); if ((m.wait -= dt) < 0) this.rest(m); }
      else if (m.state === 'dead' && !m.pooled && m.t > 1.5 && m.till < Infinity) { m.pooled = true; this.on('pool', ...this.heart(m), 1.2 + 0.7 * Math.random(), true); } else if (m.state === 'dead' && m.then && m.t > 2.7) this.hurt(m, m.then, 28 + Math.random() * 30); else if (m.state === 'hurt') { if (m.clip === 'crawl') { const v = this.A.clips.crawl[2] * m.rate * dt; m.x += Math.sin(m.yaw) * v; m.z += Math.cos(m.yaw) * v; if ((m.mark += v) > 0.22) { m.mark = 0; this.on('trail', ...this.heart(m, 0.2)); } } if (this.t > m.till) { m.state = 'dead'; m.then = null; m.till = this.t + 20; this.play(m, m.clip === 'crawl' ? 'fallOn' : 'fallBack', 9); if (m.friend) { this.rest(m.friend); m.friend = null; } } } if (m.state === 'dead' && !m.then && this.t > m.till) { m.y -= dt * 0.12; if (m.y < -0.5) m.gone = gone = true; }
      if (!STAY.has(m.state) && d < CLEAR) { m.x += dx / d * (CLEAR - d); m.z += dz / d * (CLEAR - d); } [m.r0, m.r1, m.k] = rowsAt(this.A, m.clip, m.t); if (m.k < 0) m.k = 0;
    }
    if (gone) this.men = this.men.filter((m) => !m.gone); this.noise(dt, eye); this.draw();
  }
  /** Steel on steel and shouts from all around, the near ones louder. */
  noise(dt, eye) { if ((this.nextRing -= dt) > 0 || !this.pairs.length) return; this.nextRing = 0.12 + Math.random() * 0.42; const l = this.pairs.filter((P) => P.men[0].state === 'fight'); if (!l.length) return; const P = pick(l), d = Math.hypot(P.at[0] - eye[0], P.at[1] - eye[1]), r = Math.random(); this.on(r < 0.72 ? 'clash' : r < 0.90 ? 'effort' : 'pain', P.at[0], P.at[1], d); }
  draw() {
    const all = Object.values(this.ranks); this.from.value.copy(this.u.uToHouse.value).invert(); for (const l of all) for (const r of l) r.start(); let n = 0; for (const m of this.men) { const [near, far] = this.ranks[m.wear]; (m.d < this.fine && near.n < near.most ? near : far).put(m); if (n < 200) { const lies = m.clip === 'wound' || m.clip === 'crawl', k = lies ? 1 : m.clip.startsWith('fall') ? clamp((m.t - 0.5) / 0.7, 0, 1) : 0; this.dimAt.setXYZW(n, m.x, m.z, Math.sin(m.yaw), Math.cos(m.yaw)); this.dimLie.setXYZ(n, k, m.clip === 'fallOn' || m.clip === 'crawl' ? 0.8 : -0.8, clamp(1 + m.y * 4, 0, 1)); n++; } }
    for (const f of this.extra || []) { const d = Math.hypot(f.at[0] - this.eye[0], f.at[1] - this.eye[1]); if (f.dead || d < 3.6 || n >= 200) continue; this.dimAt.setXYZW(n, f.at[0], f.at[1], Math.sin(f.yaw), Math.cos(f.yaw)); this.dimLie.setXYZ(n, 0, 0, clamp((d - 3.6) / 1, 0, 1)); n++; } // the real ones cast a real shadow only when they are near
    for (const l of all) for (const r of l) r.done(); this.dim.geometry.instanceCount = n; this.dimAt.needsUpdate = this.dimLie.needsUpdate = true;
  }
  clear() { this.extra = this.eye = this.rush = null; this.men = []; this.pairs = []; this.root.visible = false; }
  dispose() { this.poses.dispose(); for (const m of this.mats) m.dispose(); for (const l of Object.values(this.ranks)) for (const r of l) r.g.dispose(); this.dim.geometry.dispose(); this.dim.material.dispose(); }
}
