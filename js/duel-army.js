// Two armies. Everybody who is not close enough to be hit is one of these: a light body that replays real sword fights, recorded
// from the duel's own opponents (tools/bake_army.js). All of them together are a handful of draw calls, and the graphics chip poses them.
import * as THREE from 'three';
import { SUN } from './duel-body.js';
import { RIM } from './duel-shield.js';

const V3 = THREE.Vector3, TAU = Math.PI * 2, SPREAD = 4, clamp = (x, a, b) => Math.max(a, Math.min(b, x)), pick = (a) => a[Math.floor(Math.random() * a.length)], turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** What a soldier carries, and how he moves with it. */
export const KITS = { board: { n: 0, idle: 'idleBoard', walk: 'walkBoard' }, long: { n: 1, idle: 'idleLong', walk: 'walkLong' }, pike: { n: 2, idle: 'idlePike', walk: 'walkPike' }, axe: { n: 3, idle: 'idleBoard', walk: 'walkBoard' } };
export const RED = [0.27, 0.020, 0.022], BLUE = [0.030, 0.065, 0.20];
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
    this.A = rec; this.on = on; this.men = []; this.pairs = []; this.t = 0; this.fine = 10.5; /* how far away they still get their good bodies */ this.ground = null; this.mid = [0, 0]; this.face = 0; this.root = new THREE.Group(); const half = new Uint16Array(rec.rows * rec.wide * 4); for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(rec.data[i] / 32767);
    this.poses = new THREE.DataTexture(half, rec.wide, rec.rows, THREE.RGBAFormat, THREE.HalfFloatType); this.poses.minFilter = this.poses.magFilter = THREE.NearestFilter; this.poses.needsUpdate = true; this.from = { value: new THREE.Matrix4() }; const uniforms = { ...C.shared, map: { value: C.data.map }, bumps: { value: C.data.bumps }, uPoses: { value: this.poses }, uFromHouse: this.from }; this.u = C.shared;
    const mat = (close) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, uniforms, defines: close ? { CLOSE: '' } : {} }), M = this.mats = [mat(true), mat(false)], body = (n) => light(C.data, rec.index.subarray(rec.meshes[n][0], rec.meshes[n][0] + rec.meshes[n][1])); this.ranks = { soldier: [new Rank(body('soldier_near'), M[0], 26), new Rank(body('soldier_far'), M[1], 110)], knight: [new Rank(body('knight_near'), M[0], 16), new Rank(body('knight_far'), M[1], 50)] };
    for (const l of Object.values(this.ranks)) for (const r of l) this.root.add(r.mesh); const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.dimAt = new THREE.InstancedBufferAttribute(new Float32Array(200 * 4), 4); this.dimLie = new THREE.InstancedBufferAttribute(new Float32Array(200 * 3), 3); g.setAttribute('iAt', this.dimAt); g.setAttribute('iLie', this.dimLie); g.instanceCount = 0;
    this.dim = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: DIM_V, fragmentShader: DIM_F, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uFromHouse: this.from, uToHouse: C.shared.uToHouse, uSunDir: C.shared.uSunDir } })); this.dim.frustumCulled = false; this.dim.renderOrder = 6; this.root.add(this.dim); this.root.visible = false; this.root.name = 'army';
  }

  // ---------- who is there ----------

  /** From where the player stands. angle: 0 is where the front is. */
  spot(a, r) { return [this.mid[0] + Math.sin(this.face + a) * r, this.mid[1] + Math.cos(this.face + a) * r]; }
  /** pace: how quick on his feet. wild: from somebody who hangs back to somebody who comes round the side. */
  man(side, kit, p, yaw, wear) { const dye = (side ? RED : BLUE).map((c) => c * (0.72 + 0.5 * Math.random())), m = { side, kit: KITS[kit], wear: wear || (Math.random() < 0.24 ? 'knight' : 'soldier'), x: p[0], z: p[1], y: 0, yaw, clip: '', t: Math.random() * 6, rate: 1, mix: 0, old: 0, r0: 0, r1: 0, k: 0, gore: 0, mark: 0, size: 0.96 + 0.08 * Math.random(), dye, state: 'stand', v: [0, 0], pace: 0.86 + 0.28 * Math.random(), wild: Math.random(), d: 99, marks: 0 }; m.hp = m.wear === 'knight' ? 2 : 1; this.play(m, m.kit.idle, m.t); this.men.push(m); return m; }
  /** Goes over into another movement without a jump. */
  play(m, clip, t = 0, rate = 1) { if (m.clip) { m.old = m.k > 0.5 ? m.r1 : m.r0; m.mix = 1; } m.clip = clip; m.t = t; m.rate = rate; [m.r0, m.r1, m.k] = rowsAt(this.A, clip, t); }
  /** An empty field. ground: where one can go (duel-ground.js). */
  begin(mid, face, ground) { this.men = []; this.pairs = []; this.mid = [...mid]; this.face = face; this.ground = ground; this.out = false; this.root.visible = true; this.nextRing = 0; }
  /** The enemy has lost: he turns and leaves, and nobody stops him. to: where he runs. */
  rout(to) {
    this.out = true; for (const m of this.men) { m.foe = null; m.prey = false; if (m.side) { if (!m.above && !/dead|hurt|tend|flee/.test(m.state)) this.flee(m, Math.random() * 1.4, to); } else if (/fight|free/.test(m.state)) { m.pair = null; if (m.squad) { m.state = 'squad'; this.play(m, m.kit.idle, Math.random() * 3); } else if (Math.random() < 0.5) { m.state = 'chase'; m.wait = 3 + Math.random() * 4; m.to = to; } else this.rest(m); } } this.pairs = [];
  }

  // ---------- each frame ----------

  /** Where the body of somebody who lies down is: he falls away from his feet. */
  heart(m, far = 0.85) { const f = m.clip === 'fallOn' || m.clip === 'crawl' ? far : m.clip === 'hunch' ? 0.15 : -far; return [m.x + Math.sin(m.yaw) * f, m.z + Math.cos(m.yaw) * f]; }
  hurt(m, clip, till) { m.state = 'hurt'; m.foe = null; m.prey = false; m.gore = this.blood ? 0.55 + 0.15 * Math.random() : 0; m.mark = 0; m.pair = null; m.till = this.t + till; m.kit = KITS.long; this.play(m, clip, Math.random() * 3); m.rate = 0.85 + 0.3 * Math.random(); }
  /** Somebody of his own side kneels down beside the one who lies on his back. */
  tend(m) { const c = Math.cos(m.yaw), s = Math.sin(m.yaw), x = 0.68, z = -0.62, n = this.man(m.side, 'long', [m.x + x * c + z * s, m.z - x * s + z * c], m.yaw - Math.PI / 2); n.state = 'tend'; m.friend = n; this.play(n, 'tend', Math.random() * 6); return n; }
  /** Has had enough, and runs. to: { at, flow, then }: where to, and what he does there. */
  flee(m, wait = 0, to = null) { m.state = 'flee'; m.pair = m.foe = null; m.prey = false; m.wait = wait; m.dash = 3.0 + Math.random() * 0.8; m.to = to || m.to || null; }
  rest(m) { m.state = m.above ? 'stand' : 'free'; m.pair = null; this.play(m, m.kit.idle, Math.random() * 3); }
  fall(m, dir = null) { m.state = 'dead'; m.pair = m.foe = null; m.prey = false; m.till = this.t + 26 + Math.random() * 20; m.gore = Math.max(m.gore, this.blood ? 0.62 : 0); this.on('fell', m.x, m.z); const back = dir ? dir[0] * Math.sin(m.yaw) + dir[1] * Math.cos(m.yaw) < 0.1 : Math.random() < 0.6; this.play(m, back ? 'fallBack' : 'fallOn'); m.then = Math.random() < 0.4 && this.men.filter((o) => o.state === 'hurt').length < 9 ? (back ? 'wound' : 'crawl') : null; this.on('fall', m.x, m.z); }

  /** Everybody close to a point, quickly. */
  sort() { const H = this.hash ||= new Map(); H.clear(); for (const m of this.men) { if (/dead|hurt|tend/.test(m.state) || m.above) continue; const k = Math.floor(m.x / 2) * 4096 + Math.floor(m.z / 2), l = H.get(k); if (l) l.push(m); else H.set(k, [m]); } }
  /** This is where he wants to go and how fast, in metres a second. He gets going and stops like somebody with weight, keeps clear of the others and of walls, and his legs do what the ground under him does. face: where he looks, when that is not where he goes. */
  move(m, wx, wz, dt, face = null, quick = 5) {
    const v = m.v; let px = 0, pz = 0; const i = Math.floor(m.x / 2), j = Math.floor(m.z / 2), keep = (x, z, r, k) => { const dx = m.x - x, dz = m.z - z, d = Math.hypot(dx, dz) || 0.01; if (d < r) { const f = (r - d) / r * k; px += dx / d * f; pz += dz / d * f; } };
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const o of this.hash?.get(a * 4096 + b) || []) if (o !== m && o !== m.foe) keep(o.x, o.z, o.state === 'fight' ? 1.35 : 0.98, 2.6); for (const f of this.extra || []) if (!f.dead) keep(f.at[0], f.at[1], 1.45, 3); if (this.eye) keep(this.eye[0], this.eye[1], m.side ? 1.15 : 1.75, m.side ? 3 : 5); // never in the way of your sword
    const stun = (m.stun || 0) > 0 ? 0.15 : 1; wx = wx * stun + px; wz = wz * stun + pz; const ax = wx - v[0], az = wz - v[1], al = Math.hypot(ax, az), k = al > quick * dt ? quick * dt / al : 1; v[0] += ax * k; v[1] += az * k; m.x += v[0] * dt; m.z += v[1] * dt;
    const G = this.ground; if (G && G.room(m.x, m.z) < 0.36) { const p = G.push([m.x, m.z], 0.36); m.x = p[0]; m.z = p[1]; const [ox, oz] = G.away(m.x, m.z), into = v[0] * ox + v[1] * oz; if (into < 0) { v[0] -= into * ox; v[1] -= into * oz; } }
    const sp = Math.hypot(v[0], v[1]), want = face ?? (sp > 0.35 ? Math.atan2(v[0], v[1]) : m.yaw), off = turn(want - m.yaw); m.yaw += clamp(off * Math.min(1, dt * 7), -dt * 4.5, dt * 4.5);
    m.quick = m.quick ? sp > 1.95 : sp > 2.35; m.goes = m.goes ? sp > 0.16 : sp > 0.32; const clip = m.quick ? (m.state === 'flee' ? 'run' : 'charge') : m.goes ? m.kit.walk : m.kit.idle; if (m.clip !== clip) this.play(m, clip, m.goes ? Math.random() * 0.8 : Math.random() * 3);
    if (!m.goes) m.rate = 0.85 + 0.3 * m.wild; else { const on = v[0] * Math.sin(m.yaw) + v[1] * Math.cos(m.yaw), r = sp / this.A.clips[clip][2]; m.rate = (on < -0.25 * sp ? -1 : 1) * clamp(r, 0.45, 2.1); } return sp;
  }
  /** Goes to a point, round the houses if there is a flow (duel-ground.js) that leads there. Returns how far it still is. */
  walk(m, x, z, dt, pace, { flow = null, face = null, slow = 0.7 } = {}) {
    const dx = x - m.x, dz = z - m.z, d = Math.hypot(dx, dz); if (d < 0.12) { this.move(m, 0, 0, dt, face); return d; } let w = [dx / d, dz / d]; if (flow && this.ground && d > 2) { if (!((m.turnT = (m.turnT ?? Math.random() * 0.3) - dt) > 0) || !m.w) { m.turnT = 0.2 + Math.random() * 0.15; m.w = this.ground.way(flow, m.x, m.z, x, z); } w = m.w; }
    const sway = d > 3 ? 0.16 * Math.sin(this.t * (0.7 + m.wild) + m.wild * 40) : 0, v = pace * m.pace * clamp(d / slow, 0.25, 1) * (1 + 0.06 * Math.sin(this.t * 1.7 + m.wild * 20)); this.move(m, (w[0] - w[1] * sway) * v, (w[1] + w[0] * sway) * v, dt, face); return d;
  }
  /** Two who are fighting. Whose turn it is to go down is up to whoever brought them together. */
  bout(P, dt, eye) {
    P.t += dt; P.till -= dt; P.on = (P.on || 0) + dt * 0.5; for (const m of P.men) { const dx = m.x - eye[0], dz = m.z - eye[1], d = Math.hypot(dx, dz) || 1; if (d < 1.2) { P.at[0] += dx / d * dt * 1.2; P.at[1] += dz / d * dt * 1.2; } }
    const c = Math.cos(P.yaw), s = Math.sin(P.yaw), k = 1 - Math.exp(-dt * (6 + 60 * Math.min(1, P.on))); P.men.forEach((m, i) => { const [x, z, y] = rootOf(this.A, ...rowsAt(this.A, `${P.clip}${'ab'[i]}`, P.t)); m.t = P.t; m.x += (P.at[0] + x * c + z * s - m.x) * k; m.z += (P.at[1] - x * s + z * c - m.z) * k; m.yaw += turn(P.yaw + y - m.yaw) * k; }); if (P.till < 0 && !this.out) { P.over = true; P.own.decide(P); }
  }
  update(dt, eye) {
    if (!this.root.visible) return; this.t += dt; this.eye = [...eye]; for (const P of this.pairs) if (!P.over) this.bout(P, dt, eye); if (this.pairs.some((P) => P.over)) this.pairs = this.pairs.filter((P) => !P.over); this.sort(); let gone = false, dead = 0;
    for (const m of this.men) {
      if (m.state !== 'fight') m.t += dt * m.rate; if (m.t < 0) m.t += this.A.clips[m.clip][1] / this.A.fps; if (m.mix > 0) m.mix = Math.max(0, m.mix - dt / 0.32); if (m.stun > 0) m.stun -= dt; const d = m.d = Math.hypot(m.x - eye[0], m.z - eye[1]) || 1;
      if (m.state === 'flee') { if ((m.wait -= dt) > 0) this.move(m, 0, 0, dt); else if (m.to) { if (this.walk(m, ...m.to.at, dt, m.dash, { flow: m.to.flow }) < 3.5) { if (m.to.then) m.to.then(m); else m.gone = true; } else if (this.out && d > 45) m.gone = true; } else { const a = Math.atan2(m.x - this.mid[0], m.z - this.mid[1]), p = [m.x + Math.sin(a) * 5, m.z + Math.cos(a) * 5]; this.walk(m, ...p, dt, m.dash); if (d > 30) m.gone = true; } }
      else if (m.state === 'chase') { if (m.to) this.walk(m, ...m.to.at, dt, 3, { flow: m.to.flow }); if ((m.wait -= dt) < 0) this.rest(m); }
      else if (m.state === 'dead' && !m.pooled && m.t > 1.5 && m.till < Infinity) { m.pooled = true; this.on('pool', ...this.heart(m), 1.2 + 0.7 * Math.random(), true); } else if (m.state === 'dead' && m.then && m.t > 2.7) this.hurt(m, m.then, 28 + Math.random() * 30); else if (m.state === 'hurt') { if (m.clip === 'crawl') { const v = this.A.clips.crawl[2] * m.rate * dt; m.x += Math.sin(m.yaw) * v; m.z += Math.cos(m.yaw) * v; if (this.ground && this.ground.room(m.x, m.z) < 0.5) m.yaw += dt * 0.6; if ((m.mark += v) > 0.22) { m.mark = 0; this.on('trail', ...this.heart(m, 0.2)); } } if (this.t > m.till) { m.state = 'dead'; m.then = null; m.till = this.t + 20; this.play(m, m.clip === 'crawl' ? 'fallOn' : 'fallBack', 9); if (m.friend) { this.rest(m.friend); m.friend = null; } } }
      if (m.state === 'dead' && !m.then) { dead++; if (this.t > m.till || (dead > 38 && d > 9)) { m.y -= dt * 0.12; if (m.y < -0.5) m.gone = true; } } if (m.gone) gone = true; [m.r0, m.r1, m.k] = rowsAt(this.A, m.clip, m.t); if (m.k < 0) m.k = 0;
    }
    if (gone) this.men = this.men.filter((m) => !m.gone); this.noise(dt, eye); this.draw();
  }
  /** Steel on steel and shouts from all around, the near ones louder. */
  noise(dt, eye) { if ((this.nextRing -= dt) > 0 || !this.pairs.length) return; this.nextRing = (0.10 + Math.random() * 0.36) * clamp(6 / Math.max(1, this.pairs.length), 0.8, 3); const l = this.pairs; if (!l.length) return; const P = pick(l), d = Math.hypot(P.at[0] - eye[0], P.at[1] - eye[1]), r = Math.random(); this.on(r < 0.72 ? 'clash' : r < 0.90 ? 'effort' : 'pain', P.at[0], P.at[1], d); }
  draw() {
    const all = Object.values(this.ranks); this.from.value.copy(this.u.uToHouse.value).invert(); for (const l of all) for (const r of l) r.start(); let n = 0; for (const m of this.men) { const [near, far] = this.ranks[m.wear]; (m.d < this.fine && near.n < near.most ? near : far).put(m); if (n < 200) { const lies = m.clip === 'wound' || m.clip === 'crawl', k = lies ? 1 : m.clip.startsWith('fall') ? clamp((m.t - 0.5) / 0.7, 0, 1) : 0; this.dimAt.setXYZW(n, m.x, m.z, Math.sin(m.yaw), Math.cos(m.yaw)); this.dimLie.setXYZ(n, k, m.clip === 'fallOn' || m.clip === 'crawl' ? 0.8 : -0.8, clamp(1 + m.y * 4, 0, 1)); n++; } }
    for (const f of this.extra || []) { const d = Math.hypot(f.at[0] - this.eye[0], f.at[1] - this.eye[1]); if (f.dead || d < 3.6 || n >= 200) continue; this.dimAt.setXYZW(n, f.at[0], f.at[1], Math.sin(f.yaw), Math.cos(f.yaw)); this.dimLie.setXYZ(n, 0, 0, clamp((d - 3.6) / 1, 0, 1)); n++; } // the real ones cast a real shadow only when they are near
    for (const l of all) for (const r of l) r.done(); this.dim.geometry.instanceCount = n; this.dimAt.needsUpdate = this.dimLie.needsUpdate = true;
  }
  clear() { this.extra = this.eye = null; this.men = []; this.pairs = []; this.root.visible = false; }
  dispose() { this.poses.dispose(); for (const m of this.mats) m.dispose(); for (const l of Object.values(this.ranks)) for (const r of l) r.g.dispose(); this.dim.geometry.dispose(); this.dim.material.dispose(); }
}
