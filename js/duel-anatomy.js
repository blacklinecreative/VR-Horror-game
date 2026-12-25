// What is inside a person: where the great vessels run, where heart, lungs and guts lie, and how long somebody lasts who is bleeding.
// Everything is in the pose the model was made in ("rest"), in metres: +y up, +z to the front, +x his left.
import { vec } from './duel-moves.js';

const { add, sub, dot, len, clamp } = vec, both = (id, line, o) => ['l', 'r'].map((s) => ({ id: `${id}_${s}`, side: s, line: line.map(([x, y, z]) => [s === 'l' ? x : -x, y, z]), ...o }));

/** flow: how much of all his blood runs out of it in a second while his heart is strong. size: how thick the jet is. */
export const VESSELS = [
  ...both('carotid', [[0.030, 1.68, 0.036], [0.034, 1.87, 0.036]], { name: 'the artery in his neck', flow: 0.085, size: 1.7, r: 0.011 }), ...both('subclavian', [[0.03, 1.655, 0.035], [0.12, 1.665, 0.03], [0.225, 1.625, 0.02]], { name: 'the artery under his collarbone', flow: 0.040, size: 1.4, r: 0.009 }),
  ...both('brachial', [[0.225, 1.625, 0.02], [0.31, 1.53, 0.022], [0.418, 1.408, 0.036]], { name: 'the artery in his arm', flow: 0.021, size: 1.1, r: 0.008 }), ...both('radial', [[0.45, 1.40, 0.06], [0.575, 1.275, 0.225]], { name: 'the artery at his wrist', flow: 0.011, size: 0.8, r: 0.007 }),
  ...both('femoral', [[0.090, 1.09, 0.112], [0.084, 0.98, 0.114], [0.076, 0.86, 0.094], [0.074, 0.76, 0.050], [0.118, 0.66, -0.012]], { name: 'the artery in his thigh', flow: 0.034, size: 1.6, r: 0.020 }), ...both('popliteal', [[0.118, 0.66, -0.012], [0.162, 0.56, -0.018], [0.168, 0.50, -0.012]], { name: 'the artery behind his knee', flow: 0.026, size: 1.3, r: 0.014 }), ...both('tibial', [[0.170, 0.52, 0.0], [0.212, 0.12, 0.004]], { name: 'an artery in his shin', flow: 0.011, size: 0.8, r: 0.007 }),
  { id: 'aorta', line: [[0.008, 1.56, 0.0], [0.006, 1.36, 0.0], [0.004, 1.14, 0.006]], name: 'the great artery', flow: 0.12, size: 2.0, r: 0.013 }, ...both('iliac', [[0.004, 1.14, 0.006], [0.090, 1.09, 0.112]], { name: 'the artery in his groin', flow: 0.045, size: 1.6, r: 0.010 }),
];
/** at, r: middle and half axes. */
export const ORGANS = [
  { id: 'heart', at: [0.026, 1.475, 0.088], r: [0.050, 0.062, 0.046], flow: 0.20 }, { id: 'lung_l', at: [0.092, 1.505, 0.045], r: [0.070, 0.125, 0.112], flow: 0.013 }, { id: 'lung_r', at: [-0.090, 1.505, 0.045], r: [0.074, 0.125, 0.112], flow: 0.013 },
  { id: 'liver', at: [-0.055, 1.348, 0.062], r: [0.092, 0.048, 0.078], flow: 0.022 }, { id: 'stomach', at: [0.068, 1.342, 0.070], r: [0.058, 0.046, 0.052], flow: 0.006 }, { id: 'guts', at: [0, 1.205, 0.072], r: [0.128, 0.098, 0.070], flow: 0.006 }, { id: 'kidney_l', at: [0.058, 1.285, -0.018], r: [0.028, 0.048, 0.022], flow: 0.030 }, { id: 'kidney_r', at: [-0.058, 1.275, -0.018], r: [0.028, 0.048, 0.022], flow: 0.030 },
];
const away = (p, a, b) => { const d = sub(b, a), t = clamp(dot(sub(p, a), d) / (dot(d, d) || 1), 0, 1); return len(sub(p, add(a, d, t))); };

/** Everything a blade meets that went in here. rest: where; along: the way of the edge; into: inwards; long: half the length of the wound; wall: how deep. All as numbers. */
export function opened(rest, along, into, long, wall) {
  const vessels = [], organs = [], P = []; for (let i = -3; i <= 3; i++) { const u = i / 3 * 0.85, deep = wall * Math.sqrt(1 - u * u); for (let s = 0; s <= deep + 1e-6; s += 0.008) P.push(add(add(rest, along, u * long), into, s)); P.push(add(add(rest, along, u * long), into, deep)); }
  for (const v of VESSELS) { let d = 9; for (const p of P) for (let i = 0; i + 1 < v.line.length; i++) d = Math.min(d, away(p, v.line[i], v.line[i + 1])); if (d < v.r) vessels.push(v); }
  for (const o of ORGANS) if (P.some((p) => { const q = sub(p, o.at); return (q[0] / o.r[0]) ** 2 + (q[1] / o.r[1]) ** 2 + (q[2] / o.r[2]) ** 2 < 1; })) organs.push(o); return { vessels, organs };
}

/** The blood somebody has left. Small wounds close by themselves; an artery does not. As it runs out the heart beats faster and pushes less. */
export class Blood {
  constructor(tough = 0) { this.left = 1; this.hold = 1 - 0.62 * tough; this.leaks = []; this.beat = 0; this.pulse = 0; this.flow = 0; }
  /** shuts: true for a wound that will close. */
  leak(flow, shuts = true) { this.leaks.push({ flow: flow * (shuts ? 1 : this.hold), shuts }); }
  get pressure() { return clamp((this.left - 0.25) / 0.6, 0, 1); }
  /** 0: he feels fine. 1: he cannot stand any more. */
  get shock() { return clamp((0.92 - this.left) / 0.42, 0, 1); }
  /** How much of his strength this much blood still carries. */
  get carries() { return clamp((this.left - 0.44) / 0.44, 0, 1); }
  step(dt, dead = false) {
    this.heart = dead ? 0 : 1.5 + 1.1 * this.shock; this.beat = (this.beat + dt * this.heart) % 1; this.pulse = dead ? 0 : Math.max(0, 1 - this.beat * 2.6) ** 1.5; this.flow = 0; for (const l of this.leaks) { this.flow += l.flow; if (l.shuts) l.flow *= Math.exp(-dt * 0.09); } this.flow *= 0.35 + 0.65 * this.pressure; if (dead) this.flow *= 0.15; this.left = Math.max(0.15, this.left - this.flow * dt); return this.left;
  }
}

/** For the picture: what the eye sees at a spot inside his trunk. Needs soft() and shards(). d: how deep under the skin, in metres. wet: how much it shines. */
export const INNARDS = /* glsl */`
  vec3 trunk( float y ) { vec3 t = mix( vec3( 0.205, 0.146, 0.030 ), vec3( 0.166, 0.125, 0.047 ), smoothstep( 1.12, 1.30, y ) ); t = mix( t, vec3( 0.186, 0.146, 0.043 ), smoothstep( 1.37, 1.45, y ) ); t = mix( t, vec3( 0.218, 0.154, 0.037 ), smoothstep( 1.46, 1.55, y ) ); return mix( t, vec3( 0.155, 0.120, 0.012 ), smoothstep( 1.61, 1.69, y ) ); } // half width, half depth, middle
  float egg( vec3 p, vec3 at, vec3 r ) { return length( ( p - at ) / r ); }
  vec3 innards( vec3 h, float d, out float wet, out float hollow ) {
    vec3 T = trunk( h.y ); vec2 q = vec2( h.x, h.z - T.z ); float e = length( q / T.xy ), front = clamp( q.y / T.y, - 1.0, 1.0 ), n = soft( h.xy * 380.0 + h.z * 290.0 ), m = soft( h.xy * 95.0 - h.z * 120.0 ); wet = 0.5; hollow = 0.0;
    // Muscle: long threads, held together in bundles by pale skins
    float thread = soft( vec2( ( h.x + h.z ) * 90.0, h.y * 1100.0 + 6.0 * m ) ), sheet = smoothstep( 0.10, 0.02, shards( vec2( h.x + h.z * 0.7, h.y * 1.6 ) * 34.0 ) ); vec3 c = mix( vec3( 0.17, 0.010, 0.010 ), vec3( 0.46, 0.050, 0.036 ), 0.35 * m + 0.65 * thread ); c = mix( c, vec3( 0.58, 0.32, 0.25 ), 0.55 * sheet );
    float low = front > 0.0 ? max( 1.30, 1.455 - 0.85 * abs( h.x ) ) : 1.29, cage = step( low, h.y ) * step( h.y, 1.66 );
    if ( d > 0.030 ) { // through the wall
      hollow = 1.0; wet = 0.95; float lid = 1.385 + 0.030 * ( 1.0 - e * e );
      if ( h.y > lid ) { vec3 l = mix( vec3( 0.34, 0.085, 0.085 ), vec3( 0.66, 0.30, 0.27 ), 0.3 + 0.7 * m ); l *= 0.72 + 0.4 * n; l *= 1.0 - 0.75 * smoothstep( 0.05, 0.0, abs( h.y - 1.50 + 0.5 * h.z ) * 12.0 ); c = l; float H = egg( h, vec3( 0.026, 1.475, 0.088 ), vec3( 0.050, 0.062, 0.046 ) ); if ( H < 1.0 ) c = mix( vec3( 0.26, 0.018, 0.016 ), vec3( 0.66, 0.46, 0.20 ), smoothstep( 0.52, 0.66, m ) * step( 0.7, H ) ) * ( 0.7 + 0.5 * thread ); else if ( H < 1.12 ) c = vec3( 0.03, 0.002, 0.002 ); }
      else if ( egg( h, vec3( - 0.055, 1.348, 0.062 ), vec3( 0.092, 0.048, 0.078 ) ) < 1.0 ) c = mix( vec3( 0.13, 0.016, 0.012 ), vec3( 0.25, 0.045, 0.030 ), m );
      else if ( egg( h, vec3( 0.068, 1.342, 0.070 ), vec3( 0.058, 0.046, 0.052 ) ) < 1.0 ) c = mix( vec3( 0.46, 0.17, 0.13 ), vec3( 0.66, 0.38, 0.29 ), m );
      else { vec2 g = vec2( h.x + 0.6 * h.z, h.y + 0.3 * h.z ); g += 0.012 * vec2( soft( g * 40.0 ), soft( g * 40.0 + 9.0 ) ); float coil = shards( g * vec2( 26.0, 38.0 ) ); c = mix( vec3( 0.16, 0.020, 0.018 ), mix( vec3( 0.62, 0.30, 0.24 ), vec3( 0.68, 0.42, 0.30 ), m ), smoothstep( 0.0, 0.20, coil ) ); c = mix( c, vec3( 0.30, 0.03, 0.05 ), smoothstep( 0.06, 0.0, abs( soft( h.xy * 130.0 ) - 0.5 ) ) * 0.6 ); }
    }
    float back = length( vec2( h.x, ( h.z + 0.052 ) * 0.85 ) ); // the spine
    if ( back < 0.024 && h.y < 1.70 ) { c = back < 0.0065 ? vec3( 0.62, 0.50, 0.36 ) : mix( vec3( 0.58, 0.42, 0.28 ), vec3( 0.40, 0.10, 0.07 ), 0.5 * m ) * ( 0.75 + 0.4 * n ); hollow = 0.0; wet = 0.4; }
    if ( cage > 0.5 ) { float y = ( h.y + 0.060 * front ) / 0.036, dy = ( fract( y ) - 0.5 ) * 0.036, rib = length( vec2( dy / 0.0098, ( d - 0.0205 ) / 0.0066 ) ), plank = abs( h.x ) < 0.020 && front > 0.5 && h.y > 1.43 ? length( vec2( 0.0, ( d - 0.0190 ) / 0.0080 ) ) : 9.0; rib = min( rib, plank ) + ( n - 0.5 ) * 0.10; float gristle = smoothstep( 0.085, 0.060, abs( h.x ) ) * step( 0.4, front ) * step( 1.0, plank );
      vec3 bone = mix( vec3( 0.70, 0.56, 0.40 ), vec3( 0.66, 0.62, 0.54 ), gristle ); bone = mix( bone, vec3( 0.44, 0.19, 0.12 ), 0.8 * ( 1.0 - gristle ) * smoothstep( 0.80, 0.35, rib + 0.5 * ( n - 0.5 ) ) ); bone *= 0.78 + 0.35 * n; if ( rib < 1.12 ) { c = mix( bone, vec3( 0.55, 0.22, 0.17 ), smoothstep( 0.94, 1.10, rib ) ); wet = 0.4; hollow = 0.0; } }
    float belly = smoothstep( 1.36, 1.28, h.y ) * step( 0.0, front ), fat = 0.0036 + 0.0062 * belly + 0.0022 * ( m - 0.5 ); vec3 f = mix( vec3( 0.42, 0.17, 0.055 ), vec3( 0.62, 0.36, 0.13 ), smoothstep( 0.02, 0.14, shards( ( h.xy + h.z ) * 190.0 ) ) ); f = mix( f, vec3( 0.34, 0.030, 0.022 ), 0.85 * smoothstep( 0.40, 0.66, soft( h.xy * 70.0 + h.z * 50.0 + 3.0 ) ) ); c = mix( f, c, smoothstep( fat - 0.0008, fat + 0.0012, d ) ); return c;
  }`;
