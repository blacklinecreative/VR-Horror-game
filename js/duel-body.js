// The body of a fighter in the duel: a skeleton posed by arithmetic, armour made of separate plates, and what blades do to both.
// "Rest" is the pose the model was made in. Every hit is worked out there, on the real triangles, so a gap in the armour is a real gap.
import * as THREE from 'three';
import { CAST, DARK, NOISE, shadeUniforms } from './duel-shade.js';
import { INNARDS } from './duel-anatomy.js';

const V3 = THREE.Vector3, Q4 = THREE.Quaternion, IDENTITY = new THREE.Matrix4();
export const SKIN = 0, CLOTH = 1, LEATHER = 2, MAIL = 3, PLATE = 4, HAIR = 5;
const LIMBS = ['arm_l', 'arm_r', 'leg_l', 'leg_r', 'head'], LIMB_OF = { upperarm_l: 0, lowerarm_l: 0, hand_l: 0, upperarm_r: 1, lowerarm_r: 1, hand_r: 1, thigh_l: 2, calf_l: 2, foot_l: 2, thigh_r: 3, calf_r: 3, foot_r: 3, head: 4, neck_01: 4 };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const OVER = { cape: 1.4, tabard: 1.4, surcoat: 1.3 }, LOOSE = new Set(['cape', 'tabard']);

/** What each fighter can wear. The names are the parts of the model; `_` stands for both sides. */
const pair = (...n) => n.flatMap((k) => [`${k}_l`, `${k}_r`]);
const CORE = ['coat', 'belt', 'shoes', 'mail', 'tabard', ...pair('glove', 'hose')], TORSO = ['cuirass', 'fauld', 'gorget', 'mailskirt'];
export const WEAR = {
  soldier: [...CORE, 'hauberk', 'surcoat', 'greathelm', 'cape', ...pair('mailsleeve', 'boot', 'poleyn', 'greave')],
  sergeant: [...CORE, ...TORSO, 'head', 'eyes', 'brows', 'hair', 'greathelm', ...pair('mailsleeve', 'pauldron', 'boot', 'poleyn')],
  knight: [...CORE, ...TORSO, 'head', 'eyes', 'brows', 'hair', 'bascinet', 'visor', 'cape', ...pair('sleeve', 'pauldron', 'vambrace', 'gauntlet', 'cuisse', 'poleyn', 'greave', 'sabaton')],
  champion: [...CORE, ...TORSO, 'head', 'eyes', 'brows', 'hair', 'bascinet', 'visor', 'cape', 'spikes', ...pair('mailsleeve', 'pauldron', 'rerebrace', 'couter', 'vambrace', 'gauntlet', 'cuisse', 'poleyn', 'greave', 'sabaton', 'tasset')],
  shards: [...CORE, ...TORSO, 'bascinet', 'visor', 'cape', 'head', 'eyes', 'brows', 'hair', ...pair('sleeve', 'pauldron', 'rerebrace', 'couter', 'vambrace', 'gauntlet', 'cuisse', 'poleyn', 'greave', 'sabaton', 'tasset')],
};
/** Which parts fall away when a section of enchanted plate bursts. */
export const PIECES = { helm: ['bascinet', 'greathelm', 'spikes', 'visor', 'gorget', 'mail'], chest: ['cuirass'], skirt: ['fauld', 'mailskirt', 'tasset_l', 'tasset_r'], ...Object.fromEntries(['l', 'r'].flatMap((s) => [[`shoulder_${s}`, [`pauldron_${s}`, `rerebrace_${s}`]], [`arm_${s}`, [`couter_${s}`, `vambrace_${s}`, `gauntlet_${s}`]], [`thigh_${s}`, [`cuisse_${s}`]], [`shin_${s}`, [`poleyn_${s}`, `greave_${s}`, `sabaton_${s}`]]])) };

/** Which sections of armour somebody dressed like this has at all. */
export const worn = (wear) => Object.keys(PIECES).filter((k) => PIECES[k].some((p) => !/mail/.test(p) && wear.includes(p)));

/** The picture of wounds and dents: two thirds for body and armour, and a third for the head alone, so that a cut on a face is sharp. */
const HURT = /* glsl */`vec2 hurtAt( vec2 uv, vec2 face ) { return face.x > 0.0 && face.x < 0.5325 ? vec2( ( 2.0 + ( face.x - 0.00391 ) / 0.52637 ) / 3.0, ( face.y - 0.00781 ) / 0.98438 ) : vec2( uv.x * 2.0 / 3.0, uv.y ); }`;
const VERT = /* glsl */`
  attribute float kind; attribute vec4 limb; attribute float neck; attribute float shade; attribute vec2 face; attribute vec4 mood0, mood1, mood2; uniform vec4 uMood; uniform vec3 uReach; varying vec2 vFace, vHurt; ${HURT}
  varying vec3 vPos, vNor, vEye, vRest; varying vec2 vUv; varying vec4 vLimb; varying float vNeck, vShade, vKind; uniform mat4 uToHouse; uniform sampler2D uHurt; uniform vec4 uPoke; uniform vec3 uPokeDir;
  #include <common>
  #include <skinning_pars_vertex>
  void main() {
    #include <beginnormal_vertex>
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <begin_vertex>
    vRest = position; vFace = face; vHurt = hurtAt( uv, face ); transformed -= normal * min( 0.008, textureLod( uHurt, vHurt, 0.0 ).r * 0.03 ); /* no deeper than the padding underneath */ transformed += mood0.xyz * uReach.x * uMood.x + mood1.xyz * uReach.y * uMood.y + mood2.xyz * uReach.z * uMood.z;
    #include <skinning_vertex>
    if ( kind > 1.35 && kind < 1.5 && abs( uPoke.w ) > 0.0005 ) { vec3 d = transformed - uPoke.xyz; transformed += uPokeDir * uPoke.w * exp( - dot( d, d ) / 0.030 ); } // loose cloth gives way
    vec4 w = modelMatrix * vec4( transformed, 1.0 );
    vUv = uv; vLimb = limb; vNeck = neck; vShade = shade; vKind = kind; vPos = ( uToHouse * w ).xyz; vNor = mat3( uToHouse ) * mat3( modelMatrix ) * objectNormal; vEye = ( uToHouse * vec4( cameraPosition, 1.0 ) ).xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

/** The sun of the arena, and the shadow the high rim throws across it. Shared with the arena itself. */
export const SUN = /* glsl */`
  uniform vec3 uSunDir, uSun, uSkyUp, uSkyDown, uFog, uFire[3], uFireAt[3]; uniform vec2 uRim; uniform float uFogK, uExposure; uniform vec3 uMid;
  float sunlit( vec3 p ) { vec2 q = p.xz - uMid.xz + uSunDir.xz * max( 0.0, uRim.y - p.y ) / max( 0.05, uSunDir.y ); return 1.0 - smoothstep( uRim.x - 0.5, uRim.x + 0.5, length( q ) ); }
  vec3 fires( vec3 p, vec3 n ) { vec3 s = vec3( 0.0 ); if ( uFire[0].r <= 0.0 ) return s; /* no torches by day */ for ( int i = 0; i < 3; i ++ ) { vec3 d = uFireAt[i] - p; float r = length( d ); s += uFire[i] * ( 0.25 + 0.75 * max( 0.0, dot( n, d / r ) ) ) / ( 1.0 + r * r * 0.35 ); } return s; }
  float lum( vec3 c ) { return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); }
  vec3 film( vec3 c, float away ) { c = mix( uFog, c, exp( - uFogK * away ) ) * uExposure; c = mix( vec3( lum( c ) ), c, 0.9 ); return clamp( ( c * ( 2.51 * c + 0.03 ) ) / ( c * ( 2.43 * c + 0.59 ) + 0.14 ), 0.0, 1.0 ); }`;

const FRAG = /* glsl */`
  varying vec2 vFace, vHurt; uniform sampler2D uFaceMap, uFaceBump; uniform int uWounds; uniform vec4 uWoundAt[8], uWoundAlong[8]; uniform vec4 uWoundIn[8], uWoundMid[8], uWoundAxis[8]; uniform float uSweat, uPale; uniform vec3 uCutR; uniform int uRips, uTears; uniform vec4 uRipAt[14], uRipAlong[14]; uniform vec3 uRipIn[14];
  varying vec3 vPos, vNor, vEye, vRest; varying vec2 vUv; varying vec4 vLimb; varying float vNeck, vShade, vKind;
  uniform sampler2D map, bumps, uHurt; uniform samplerCube uEnv; uniform vec3 uCloth, uSteel, uTrim, uCutAt[3], uCutN[3]; uniform vec4 uCut[3]; uniform vec3 uCutL; uniform float uKeep, uFlash, uSkin, uShard, uStone, uTime, uNear;
  ${SUN}
  ${CAST}
  float part( float id ) { return id < 0.5 ? vLimb.x : id < 1.5 ? vLimb.y : id < 2.5 ? vLimb.z : id < 3.5 ? vLimb.w : vNeck; }
  ${NOISE}
  // Broken plate: how near this spot is to the edge between two shards
  float shards( vec2 p ) { vec2 n = floor( p ), f = fract( p ), mr = vec2( 0.0 ), mg = vec2( 0.0 ); float md = 8.0; for ( int j = - 1; j <= 1; j ++ ) for ( int i = - 1; i <= 1; i ++ ) { vec2 g = vec2( float( i ), float( j ) ), q = g + hash2( n + g ) - f; float d = dot( q, q ); if ( d < md ) { md = d; mr = q; mg = g; } } md = 8.0; for ( int j = - 1; j <= 1; j ++ ) for ( int i = - 1; i <= 1; i ++ ) { vec2 g = mg + vec2( float( i ), float( j ) ), q = g + hash2( n + g ) - f; if ( dot( mr - q, mr - q ) > 1e-4 ) md = min( md, dot( 0.5 * ( mr + q ), normalize( q - mr ) ) ); } return md; }
  ${INNARDS}
  // The space a blade has cut out: a wedge, long and shallow at its ends. x along it, y across, z inwards. Below zero: air
  float wedge( vec3 p, float lg, float gp, float wall ) { float x = p.x / lg, e = 1.0 - x * x; if ( e <= 0.0 ) return length( vec2( ( abs( x ) - 1.0 ) * lg, p.y ) ); float s = sqrt( e ); return abs( p.y ) - gp * s * min( 1.5, 1.0 - p.z / ( wall * s ) ); }
  float alone( float b ) { if ( b < 0.03 ) return 0.0; ivec2 p = ivec2( vHurt * vec2( 1536.0, 1024.0 ) - 0.5 ); return min( min( texelFetch( uHurt, p, 0 ).b, texelFetch( uHurt, p + ivec2( 1, 0 ), 0 ).b ), min( texelFetch( uHurt, p + ivec2( 0, 1 ), 0 ).b, texelFetch( uHurt, p + ivec2( 1, 1 ), 0 ).b ) ); } // nothing leaks over from the neighbour on the sheet
  void main() {
    #ifdef NEAR
    { float d = length( vEye - vPos ); if ( d < 0.09 || ( d < uNear && vRest.y > 1.66 ) ) discard; } // the collar would stand in front of your eyes; the breastplate below it stays whole
    #endif
    #ifdef OPENED
    int at = - 1; bool mine = false;
    for ( int i = 0; i < 3; i ++ ) { float id = i == 0 ? uCutL.x : i == 1 ? uCutL.y : uCutL.z; if ( id < - 0.5 ) continue; bool off = part( id ) > 0.34 && dot( vRest, uCut[i].xyz ) > uCut[i].w; if ( uKeep < - 0.5 ) { if ( off ) discard; if ( part( id ) > 0.2 ) at = i; } else if ( abs( uKeep - float( i ) ) < 0.5 ) { if ( ! off ) discard; mine = true; at = i; } else if ( off ) discard; }
    if ( uKeep > - 0.5 && ! mine ) discard;
    #endif
    bool over = vKind > 1.2 && vKind < 1.5; float fray = 0.0; // cloth that only lies over him: there is no flesh in it, and through a slit you see what is behind
    #ifdef OPENED
    if ( over ) for ( int j = 0; j < 8; j ++ ) { bool hangs = vKind > 1.35; if ( j >= ( hangs ? uRips : uTears ) ) break; int i = hangs ? j : j + 8; float lg = uRipAt[i].w; vec3 q = vRest - uRipAt[i].xyz, A = uRipAlong[i].xyz; float x = dot( q, A ), u = x / lg; if ( abs( u ) > 1.15 ) continue; if ( abs( dot( q, uRipIn[i] ) ) > 0.075 ) continue; float across = dot( q, normalize( cross( A, uRipIn[i] ) ) ), r = abs( across ), side = across > 0.0 ? 3.0 : 11.0;
      float th = uRipAlong[i].w * sqrt( max( 0.0, 1.0 - u * u ) ) + ( abs( u ) < 1.0 ? ( soft( vec2( x * 330.0, float( i ) * 5.0 + side ) ) - 0.5 ) * 0.0034 + ( soft( vec2( x * 75.0, float( i ) + side ) ) - 0.4 ) * 0.0040 : 0.0 ); if ( abs( u ) > 1.0 ) continue;
      if ( r < th ) { float lane = x * 760.0 + side + 0.8 * soft( vec2( r * 500.0, x * 90.0 ) ), h = hash( vec2( floor( lane ), side ) ); if ( h < 0.55 || abs( fract( lane ) - 0.5 ) > 0.17 || r < th - 0.0085 * h ) discard; fray = 1.0; } else fray = max( fray, 0.8 * smoothstep( 0.0045, 0.0, r - th ) ); }
    #endif
    bool own = vFace.x > 0.0; vec2 fx = dFdx( vFace ), fy = dFdy( vFace ); vec4 tex = own ? textureGrad( uFaceMap, vFace, fx, fy ) : texture2D( map, vUv );
    #ifdef OPENED
    if ( vKind > 4.5 && tex.a < 0.42 ) discard;
    #endif
    bool eye = own && vKind < 0.5 && vFace.x > 0.54 && vFace.x < 0.73 && vFace.y > 0.083 && vFace.y < 0.268;
    vec3 base = tex.rgb, G = normalize( vNor + 1e-5 ), V = normalize( vEye - vPos ); float away = length( vEye - vPos ), metal = vKind > 2.5 && vKind < 4.5 ? clamp( ( 1.0 - tex.a ) * 2.0, 0.0, 1.0 ) : 0.0, shade = vShade;
    if ( vKind > 0.5 && vKind < 1.5 ) base *= uCloth; if ( metal > 0.4 ) { if ( base.r > base.b * 1.5 ) base = lum( base ) * uTrim * 1.7; else base *= mix( uSteel, vec3( 1.0 ), smoothstep( 0.60, 0.95, lum( base ) ) * 0.6 ); }
    if ( vKind < 0.5 ) { base *= uSkin; if ( ! eye ) base = mix( base, vec3( lum( base ) ) * vec3( 1.10, 1.05, 0.98 ) + 0.02, uPale * 0.72 ); } // who has lost much blood is as grey as ash
    // The opponents are living stone in real armour: skin, eyes and hair are carved
    bool rock = uStone > 0.5 && ( vKind < 0.5 || vKind > 4.5 ); if ( rock ) { float l = lum( base ), n = soft( vRest.xy * 38.0 + vRest.z * 27.0 ), m0 = soft( vRest.xy * 120.0 - vRest.z * 90.0 ), f = hash( floor( vRest.xy * 1500.0 ) + floor( vRest.z * 1500.0 ) ), vein = abs( soft( vRest.xy * vec2( 30.0, 19.0 ) + vRest.z * 23.0 + 0.5 * m0 ) - 0.5 );
      base = mix( vec3( 0.235, 0.225, 0.205 ), vec3( 0.300, 0.265, 0.210 ), n ) * ( 0.62 + 0.45 * smoothstep( 0.03, 0.45, l ) ) * ( 0.70 + 0.6 * m0 ) * ( 0.82 + 0.36 * f ); base *= 1.0 - 0.72 * smoothstep( 0.016, 0.003, vein ); shade *= shade; }
    if ( ! gl_FrontFacing ) {
      #ifdef OPENED
      if ( at >= 0 ) { // where a piece broke off: rough stone, all the way through
        vec3 n = uCutN[at] * ( uKeep < - 0.5 ? 1.0 : - 1.0 ); float d = dot( uCutAt[at] - vEye, n ) / min( - 1e-3, dot( - V, n ) ); vec3 p = vEye - V * d; vec3 q = p - uCutAt[at]; float r = length( q );
        if ( r < 0.13 ) {
          vec2 k = vec2( dot( q, vec3( 0.83, 0.2, 0.52 ) ), dot( q, vec3( - 0.3, 0.9, 0.3 ) ) ); float g = soft( k * 300.0 ), h = soft( k * 70.0 + 7.0 ), spec = 0.0;
          if ( uStone > 0.5 ) { float line = smoothstep( 0.05, 0.01, shards( k * 34.0 ) );
            base = vec3( 0.34, 0.315, 0.28 ) * ( 0.45 + 0.5 * h + 0.35 * g ) * ( 1.0 - 0.6 * line ); base = mix( base, vec3( 0.42, 0.39, 0.35 ), smoothstep( 0.038, 0.050, r + g * 0.008 ) * 0.5 );
          G = normalize( n + ( vec3( g, h, soft( k * 90.0 + 3.0 ) ) - 0.5 ) * 1.3 ); }
          else { // flesh in bundles, a ring of fat under the skin, bone with marrow; in the neck the spine sits at the back, the windpipe in front, and an artery on each side
            bool throat = ( at == 0 ? uCutL.x : at == 1 ? uCutL.y : uCutL.z ) > 3.5; float bundle = shards( k * 62.0 ), bone, core, hole = 0.0, ring = 0.0; vec2 z = vec2( q.x, q.z + ( throat ? 0.022 : 0.0 ) );
            if ( throat ) { float rb = length( z * vec2( 0.85, 1.1 ) ) + ( h - 0.5 ) * 0.004; bone = smoothstep( 0.0165, 0.0150, rb ); core = smoothstep( 0.0062, 0.0050, length( z + vec2( 0.0, 0.004 ) ) ); float pipe = length( vec2( q.x, q.z - 0.026 ) * vec2( 1.0, 1.15 ) ); ring = smoothstep( 0.0118, 0.0108, pipe ); hole = max( smoothstep( 0.0092, 0.0080, pipe ), smoothstep( 0.0040, 0.0030, length( vec2( abs( q.x ) - 0.030, q.z - 0.008 ) ) ) ); }
            else { bone = smoothstep( 0.0140, 0.0128, r + h * 0.002 ); core = smoothstep( 0.0070, 0.0056, r ); hole = smoothstep( 0.0030, 0.0022, length( k - vec2( 0.019, 0.013 ) ) ); }
            float R0 = at == 0 ? uCutR.x : at == 1 ? uCutR.y : uCutR.z, big = shards( ( k + 0.016 * ( vec2( soft( k * 45.0 ), soft( k * 45.0 + 9.0 ) ) - 0.5 ) + 0.005 * ( vec2( g, h ) - 0.5 ) ) * ( throat ? 40.0 : 1.6 / R0 ) ); base = mix( vec3( 0.20, 0.008, 0.008 ), vec3( 0.42, 0.032, 0.026 ), g ) * ( 0.50 + 0.6 * h ); base *= 0.60 + 0.40 * smoothstep( 0.01, 0.09, bundle ); base = mix( base * 0.8, vec3( 0.40, 0.17, 0.13 ), 0.55 * smoothstep( 0.075, 0.0, big ) * ( 0.3 + 0.9 * h ) ); // each muscle in its own pale skin
            base = mix( base, vec3( 0.34, 0.055, 0.036 ) * ( 0.5 + 0.7 * h ), smoothstep( throat ? 0.066 : R0 + 0.012, throat ? 0.073 : R0 + 0.020, r + g * 0.005 ) * 0.55 ); base = mix( base, vec3( 0.50, 0.17, 0.14 ), ring ); base = mix( base, vec3( 0.50, 0.33, 0.23 ) * ( 0.7 + 0.4 * g ), bone ); base = mix( base, vec3( 0.24, 0.035, 0.03 ), core ); base = mix( base, vec3( 0.022, 0.001, 0.001 ), hole );
            float pool = smoothstep( 0.42, 0.62, soft( k * 38.0 + vec2( 0.0, uTime * 0.35 ) ) ) * 0.85; base = mix( base, vec3( 0.15, 0.003, 0.004 ), pool * ( 1.0 - 0.45 * bone ) ); G = normalize( n + ( vec3( g, h, soft( k * 200.0 + 3.0 ) ) - 0.5 ) * mix( 1.0, 0.25, pool ) ); spec = mix( 0.45, 1.3, pool ); }
          metal = 0.0; vec3 L = vec3( sunlit( vPos ) ) * uSun; vec3 c = base * ( L * max( 0.0, dot( G, uSunDir ) ) + mix( uSkyDown, uSkyUp, G.y * 0.5 + 0.5 ) + fires( vPos, G ) );
          if ( spec > 0.0 ) { vec3 HV = normalize( uSunDir + V ); c += pow( max( 0.0, dot( G, HV ) ), 70.0 ) * L * spec + textureLod( uEnv, reflect( - V, G ), 2.0 ).rgb * 0.10 * spec; }
          gl_FragColor = vec4( film( c, away ), 1.0 );
          #include <colorspace_fragment>
          return;
        }
      }
      #endif
      G = - G; shade *= 0.35;
    }
    vec4 hurt = texture2D( uHurt, vHurt ); vec3 b = own ? textureGrad( uFaceBump, vFace, fx, fy ).xyz : texture2D( bumps, vUv ).xyz, q0 = dFdx( vPos ), q1 = dFdy( vPos ), a0 = cross( q1, G ), a1 = cross( G, q0 ); vec2 s0 = own ? fx : dFdx( vUv ), s1 = own ? fy : dFdy( vUv );
    vec3 T = a0 * s0.x + a1 * s1.x, B = a0 * s0.y + a1 * s1.y; float m = inversesqrt( max( max( dot( T, T ), dot( B, B ) ), 1e-14 ) ), gloss = b.z; vec2 k = b.xy * 2.0 - 1.0;
    float open = clamp( hurt.a, 0.0, 1.0 ), wet = vKind > 0.5 && vKind < 2.5 ? ( hurt.b < 0.02 ? 0.0 : smoothstep( 0.16, 0.75, hurt.b + ( soft( vRest.xy * 210.0 + vRest.z * 160.0 ) - 0.5 ) * 0.42 * min( 1.0, hurt.b * 5.0 ) ) ) /* cloth drinks it: soft edges, along the threads */ : clamp( hurt.b, 0.0, 1.0 ) * min( 1.0, 4.0 * alone( hurt.b ) ), rise = - hurt.r * 0.030 - open * ( vKind > 3.5 && vKind < 4.5 ? 0.0 : 0.004 ) + wet * 0.0007; float det = dot( q0, a0 ); vec3 slope = sign( det ) * ( dFdx( rise ) * a0 + dFdy( rise ) * a1 ) / max( abs( det ), 1e-12 );
    vec3 N = normalize( T * m * k.x + B * m * k.y + G * sqrt( max( 0.05, 1.0 - dot( k, k ) ) ) - clamp( slope, - 2.5, 2.5 ) );
    if ( rock ) gloss = 0.16;
    // Scraped steel is bright; cut cloth gapes, with stone behind it; stone itself chips and cracks
    float scrape = clamp( hurt.g, 0.0, 1.0 ) * ( 0.6 + 0.5 * hash( floor( vRest.xy * 900.0 ) ) ); base = mix( base, metal > 0.4 ? vec3( 0.78, 0.77, 0.76 ) : base * 0.5, scrape * 0.8 ); gloss = mix( gloss, 0.72, scrape * metal );
    if ( over ) base = mix( base, base * 0.45 + 0.05 * vec3( 0.62, 0.55, 0.45 ), fray ); if ( uStone > 0.5 && metal < 0.5 && open > 0.02 && ! over ) { float n = soft( vRest.xy * 420.0 ), gap = rock ? smoothstep( 0.10, 0.02, shards( vUv * 90.0 ) ) : 0.0; base = mix( base, uStone > 0.5 ? vec3( 0.40, 0.375, 0.335 ) * ( 0.55 + 0.6 * n ) * ( 1.0 - 0.85 * gap ) : base * 0.12, smoothstep( 0.25, 0.7, open ) ); }
    if ( uStone < 0.5 ) {
      // Blood: a thin film is bright red, where it is thick it is nearly black. Cloth drinks it, steel and skin let it run
      bool cloth = vKind > 0.5 && vKind < 2.5; float film0 = smoothstep( 0.12, 0.5, wet ); vec3 soaked = mix( vec3( 0.23, 0.005, 0.006 ), vec3( 0.070, 0.001, 0.002 ), smoothstep( 0.45, 1.0, wet ) ); base = mix( base, cloth ? soaked * ( 0.6 + 0.6 * lum( tex.rgb ) ) : soaked, film0 * 0.94 ); metal *= 1.0 - film0; gloss = mix( gloss, cloth ? 0.55 : 0.90, film0 );
      vec3 Vt = V - G * dot( V, G ); float into = max( 0.18, dot( V, G ) ); float raw = 0.0, deep = 0.0, lip = 0.0, rim = 0.0, torn = 0.0; bool hole = false, see = false; vec3 wallN = vec3( 0.0 ); vec4 in3 = vec4( 0.0 ); vec2 in2 = vec2( 1.0, 0.0 );
      if ( ! eye && vKind < 4.5 && ! over ) {
        if ( open > 0.02 && metal < 0.5 ) { float o1 = open + ( soft( vRest.xy * 420.0 + vRest.z * 300.0 ) - 0.5 ) * 0.16; lip = smoothstep( 0.05, 0.24, o1 ); raw = smoothstep( 0.30, 0.46, o1 ); deep = 0.75 * smoothstep( 0.60, 0.95, o1 ); }
        #ifdef OPENED
        if ( uWounds > 0 ) { // every stab and deep cut is a real hole: the eye looks down into it, past skin and fat to the bottom
          vec3 r0 = dFdx( vRest ), r1 = dFdy( vRest ); float e = dot( q0, q0 ), f = dot( q0, q1 ), g = dot( q1, q1 ), dd = max( e * g - f * f, 1e-16 ), p0 = dot( Vt, q0 ), p1 = dot( Vt, q1 ); vec3 slide = ( ( p0 * g - p1 * f ) * r0 + ( p1 * e - p0 * f ) * r1 ) / dd / into;
          vec3 nr = normalize( cross( r0, r1 ) ); if ( dot( cross( q0, q1 ), G ) < 0.0 ) nr = - nr; vec3 ray = normalize( - slide - nr );
          for ( int i = 0; i < 8; i ++ ) { if ( i >= uWounds ) break; float lg = uWoundAt[i].w, gp = uWoundAlong[i].w, wall = uWoundIn[i].w; vec3 q = vRest - uWoundAt[i].xyz; if ( gp < 0.0003 || dot( q, q ) > ( lg + 0.03 ) * ( lg + 0.03 ) ) continue; vec3 A = uWoundAlong[i].xyz, D = uWoundIn[i].xyz, S = normalize( cross( A, D ) ); vec3 c = vec3( dot( q, A ), dot( q, S ), dot( q, D ) ), w = vec3( dot( ray, A ), dot( ray, S ), dot( ray, D ) ); if ( c.z > wall + 0.01 || c.z < - 0.07 ) continue;
            float rag = ( soft( vec2( c.x * 260.0, float( i ) + c.z * 90.0 ) ) - 0.5 ) * 0.0024 + ( soft( c.xy * 900.0 ) - 0.5 ) * 0.0008, d = wedge( c, lg, gp, wall ) + rag; lip = max( lip, smoothstep( 0.0085, 0.0010, d ) ); if ( d > 0.0 ) { rim = max( rim, smoothstep( 0.0040, 0.0, d ) ); if ( cloth ) torn = max( torn, smoothstep( 0.0, 0.0022, min( 0.34 * lg, 0.003 + gp * 1.0 ) * ( 0.45 + 0.9 * soft( vec2( c.x * 60.0, float( i ) * 7.0 ) ) + 0.35 * soft( vec2( c.x * 310.0, float( i ) ) ) ) * sqrt( max( 0.0, 1.0 - c.x * c.x / ( lg * lg * 1.25 ) ) ) - d ) ); continue; }
            // A notch cut out of him: the eye goes on along its own line until it meets one of the two walls, or comes out on the far side
            float t0 = 0.0, t1 = 0.0, now = d, far = min( 0.16, wall * 2.4 ); for ( int j = 1; j <= 10; j ++ ) { t0 = t1; t1 = far * float( j * j + 4 * j ) / 140.0; now = wedge( c + w * t1, lg, gp, wall ); if ( now > 0.0 ) break; } for ( int j = 0; j < 6; j ++ ) { float half1 = 0.5 * ( t0 + t1 ); if ( wedge( c + w * half1, lg, gp, wall ) > 0.0 ) t1 = half1; else t0 = half1; }
            vec3 m = c + w * t1, h = q + ray * t1 + uWoundAt[i].xyz; float R = uWoundMid[i].w, rb = 1.0; if ( R > 0.0 ) { vec3 o = h - uWoundMid[i].xyz, ax = uWoundAxis[i].xyz; rb = length( o - ax * dot( o, ax ) ); if ( rb > R + 0.012 && t1 > 0.012 ) { see = true; continue; } }
            float under = - dot( ray, nr ) * t1; vec3 wn = - normalize( sign( m.y ) * S + gp / wall * D ); float na = dot( wn, r0 ), nb = dot( wn, r1 ); wallN = normalize( ( na * g - nb * f ) / dd * q0 + ( nb * e - na * f ) / dd * q1 + dot( wn, nr ) * G );
            raw = 1.0; deep = clamp( m.z / wall, 0.0, 1.0 ); in3 = vec4( h, under ); in2 = R > 0.0 ? vec2( rb, uWoundAxis[i].w ) : vec2( 1.0, 0.0 ); hole = true; }
          if ( see && ! hole ) discard;
        }
        if ( hole ) { // what the blade has laid open: the cut edge of steel or cloth, skin and fat, red muscle in bundles, and the bone
          float n = soft( in3.xy * 420.0 + in3.z * 310.0 ), m1 = soft( in3.xy * 120.0 - in3.z * 150.0 ), bundle = shards( ( in3.xz + in3.y * 0.2 ) * 75.0 ), under = in3.w; vec3 fl = mix( vec3( 0.13, 0.004, 0.005 ), vec3( 0.36, 0.030, 0.024 ), n ) * ( 0.45 + 0.85 * m1 ); fl *= 0.30 + 0.70 * smoothstep( 0.01, 0.12, bundle );
          bool steel = metal > 0.5; float skin = steel ? 0.0075 : cloth ? 0.0035 : 0.0; fl = mix( fl, vec3( 0.52, 0.27, 0.12 ) * ( 0.5 + 0.7 * n ), 0.75 * smoothstep( skin + 0.0075, skin + 0.0045, under + ( m1 - 0.5 ) * 0.004 ) ); fl = mix( fl, vec3( 0.42, 0.14, 0.10 ), smoothstep( skin + 0.0025, skin + 0.0010, under ) );
          bool body = in2.x > 0.9 && in3.y > 1.02 && in3.y < 1.72; float shine = 0.0, hollow = 0.0; if ( body ) { vec3 ins = innards( in3.xyz, max( 0.0, under - skin ), shine, hollow ); fl = mix( ins, fl, smoothstep( skin + 0.0040, skin + 0.0015, under ) * step( under, skin + 0.004 ) ); }
          else { float sk = smoothstep( 0.11, 0.02, shards( ( in3.xz + in3.y * 0.35 ) * 30.0 ) ); fl = mix( fl, vec3( 0.56, 0.30, 0.23 ), 0.45 * sk * step( skin + 0.008, under ) ); }
          float bone = body ? 0.0 : smoothstep( in2.y, in2.y - 0.0016, in2.x + ( n - 0.5 ) * 0.002 ); fl = mix( fl, vec3( 0.62, 0.48, 0.34 ) * ( 0.7 + 0.4 * n ), bone ); if ( ! body ) fl = mix( fl, vec3( 0.26, 0.05, 0.035 ), smoothstep( in2.y * 0.46, in2.y * 0.34, in2.x ) );
          float pool = smoothstep( 0.42, 0.70, soft( in3.xy * 60.0 + in3.z * 45.0 + vec2( 0.0, uTime * 0.3 ) ) + 0.25 * deep ) * ( 1.0 - 0.92 * bone ) * ( body ? 0.66 : 0.78 ); fl = mix( fl, vec3( 0.075, 0.002, 0.002 ), pool * 0.85 ); float edge = 0.0;
          if ( cloth ) { fl = mix( fl, base * 0.22, smoothstep( 0.0034, 0.0026, under ) ); } if ( steel ) { fl = mix( fl, vec3( 0.045, 0.030, 0.022 ), smoothstep( 0.0072, 0.0060, under ) ); edge = smoothstep( 0.0034, 0.0026, under ); fl = mix( fl, vec3( 0.80, 0.80, 0.82 ), edge ); }
          base = fl; metal = edge; gloss = mix( mix( 0.55 + 0.25 * shine, 0.93, pool ), 0.70, edge ); N = normalize( wallN + ( vec3( n, m1, soft( in3.yz * 300.0 ) ) - 0.5 ) * mix( 0.9, 0.3, pool ) ); shade *= 1.0 - ( body ? 0.42 + 0.2 * hollow : 0.55 ) * deep; lip = 0.0; torn = 0.0; }
        else if ( rim > 0.0 && metal > 0.5 ) { base = mix( base, vec3( 0.86, 0.86, 0.88 ), rim * 0.9 ); gloss = mix( gloss, 0.75, rim ); N = normalize( N + wallN * 0.0 + ( vec3( soft( vRest.xy * 700.0 ), soft( vRest.yz * 700.0 ), 0.5 ) - 0.5 ) * rim ); lip = 0.0; }
        if ( torn > 0.0 && metal < 0.5 ) { // the cloth is torn further than the skin under it: there he is, bare, and blood runs over it
          float s1 = soft( vRest.xy * 260.0 + vRest.z * 190.0 ), s2 = soft( vRest.xy * 60.0 - vRest.z * 40.0 ), run = smoothstep( 0.34, 0.60, soft( vec2( ( vRest.x + vRest.z ) * 95.0 + 1.6 * s2, vRest.y * 42.0 + s2 ) ) * 0.75 + 0.25 * s1 + 0.45 * rim ); vec3 sk = vec3( 0.52, 0.285, 0.195 ) * uSkin * ( 0.86 + 0.16 * s1 + 0.12 * s2 ); sk = mix( sk, vec3( lum( sk ) ) * vec3( 1.1, 1.05, 0.98 ), uPale * 0.7 ); sk = mix( sk * vec3( 1.0, 0.72, 0.68 ), mix( vec3( 0.26, 0.010, 0.010 ), vec3( 0.10, 0.003, 0.004 ), s1 * run ), max( 0.90 * run, 0.8 * rim ) ); float hem = smoothstep( 1.0, 0.75, torn );
          base = mix( base * 0.30, sk, smoothstep( 0.25, 0.75, torn ) ); shade *= 1.0 - 0.55 * hem; gloss = mix( 0.42, 0.88, run ); lip = 0.0; raw = 0.0; rim = 0.0; }
        #endif
        if ( metal > 0.5 ) lip = 0.0; else raw = max( raw, 0.85 * rim ) * ( hole ? 0.0 : 1.0 );
        if ( lip > 0.0 ) { float n = soft( vRest.xy * 420.0 + vRest.z * 310.0 ), m1 = soft( vRest.xy * 130.0 - vRest.z * 170.0 ); base = mix( base, cloth ? base * 0.30 : base * vec3( 0.98, 0.42, 0.38 ), lip * ( 1.0 - 0.7 * film0 ) ); vec3 fl = mix( vec3( 0.34, 0.014, 0.012 ), vec3( 0.62, 0.075, 0.055 ), n ) * ( 0.65 + 0.6 * m1 ); fl = mix( fl, vec3( 0.70, 0.36, 0.20 ), ( 1.0 - deep ) * smoothstep( 0.62, 0.80, m1 ) * ( cloth ? 0.12 : 0.5 ) ); fl = mix( fl, vec3( 0.020, 0.0004, 0.0006 ), deep ); base = mix( base, fl, raw ); gloss = mix( gloss, 0.92 - 0.3 * deep, raw ); shade *= 1.0 - 0.75 * deep; }
      }
    }
    // Enchanted plate: every blow drives the cracks further, first a few long ones, then a net of splinters
    if ( uShard > 0.5 && vKind > 2.5 && vKind < 4.5 ) { base = mix( base, vec3( lum( base ) ) * uSteel * 2.2, 0.25 ); gloss = min( 0.95, gloss * 1.15 + 0.05 );
      if ( vKind < 3.5 ) base *= 0.55; else if ( open > 0.02 ) {
        vec2 bent = vUv + 0.017 * ( vec2( soft( vUv * 34.0 ), soft( vUv * 34.0 + 9.0 ) ) - 0.5 ) + 0.007 * ( vec2( soft( vUv * 190.0 ), soft( vUv * 190.0 + 5.0 ) ) - 0.5 ); // cracks run crooked, and some end halfway
        float far = smoothstep( 0.02, 0.30, open ) * smoothstep( 0.22 - 0.6 * open, 0.42 - 0.6 * open, soft( vUv * 47.0 + 3.0 ) ), late = smoothstep( 0.42, 0.85, open ) * smoothstep( 0.78 - 0.75 * open, 0.95 - 0.75 * open, soft( vUv * 70.0 ) ), thin = 0.35 + 0.95 * soft( vUv * 120.0 ), d1 = shards( bent * 25.0 ), d2 = shards( bent * 80.0 + 5.0 ), w1 = ( 0.024 + 0.060 * open ) * thin * ( 0.4 + 0.6 * far ), w2 = ( 0.03 + 0.07 * late ) * thin;
        float gap = max( smoothstep( w1, w1 * 0.5, d1 ) * far, smoothstep( w2, w2 * 0.5, d2 ) * late ), lip = max( smoothstep( w1 * 2.0, w1, d1 ) * far, smoothstep( w2 * 1.7, w2, d2 ) * late * 0.7 ) * ( 1.0 - gap ) * ( 0.35 + 0.65 * soft( vUv * 260.0 ) );
        base = mix( base, vec3( 0.70, 0.70, 0.71 ), lip * 0.85 ); gloss = mix( gloss, 0.62, lip ); base *= 1.0 - 0.97 * gap; metal *= 1.0 - gap; gloss *= 1.0 - 0.9 * gap; shade *= 1.0 - 0.6 * gap; } }
    float nv = clamp( dot( N, V ), 0.0, 1.0 ), shut = dot( G, uSunDir ) > 0.0 ? reaches( vPos, G, 0.007 ) : 0.0, sun = sunlit( vPos ) * shut, nl = dot( N, uSunDir ), wrap = vKind < 0.5 ? max( 0.0, ( nl + 0.25 ) / 1.25 ) : max( 0.0, nl ); vec3 warm = vec3( 1.0 ); if ( vKind < 0.5 && ! rock ) { vec3 w3 = vec3( 0.26, 0.14, 0.10 ); warm = max( vec3( 0.0 ), ( nl + w3 ) / ( 1.0 + w3 ) ); warm *= warm * ( 3.0 - 2.0 * warm ) * 0.35 + 0.65; wrap = 1.0; } else if ( vKind < 0.5 ) warm = mix( vec3( 1.0, 0.55, 0.42 ), vec3( 1.0 ), smoothstep( 0.0, 0.5, nl ) ); /* light goes into skin and comes out red */ if ( eye ) { shade *= 0.45 + 0.55 * smoothstep( 0.35, - 0.25, G.y ); base *= 0.85; } else if ( own && vKind < 0.5 ) gloss = min( 0.95, gloss + uSweat * ( 0.10 + 0.25 * smoothstep( 0.55, 0.8, soft( vRest.xy * 210.0 + vRest.z * 150.0 ) ) ) );
    vec3 light = uSun * sun * wrap * warm * mix( 0.55, 1.0, shade ) + ( mix( uSkyDown, uSkyUp, N.y * 0.5 + 0.5 ) + fires( vPos, N ) ) * shade * ( 0.72 + 0.28 * shut );
    vec3 H = normalize( uSunDir + V ); float power = exp2( 2.0 + gloss * 9.0 ), shine = pow( max( 0.0, dot( N, H ) ), power ) * ( power + 8.0 ) * 0.035 * step( 0.0, nl ); vec3 f0 = mix( vec3( 0.04 ), base, metal ), F = f0 + ( max( vec3( gloss * gloss ), f0 ) - f0 ) * pow( 1.0 - nv, 5.0 );
    vec3 env = textureLod( uEnv, reflect( - V, N ), ( 1.0 - gloss ) * 6.0 ).rgb; if ( metal > 0.5 ) env = mix( env, vec3( lum( env ) ), 0.62 ) * ( 0.55 + 0.45 * shut ); // steel is grey: it only takes a hint of the colours around it
    vec3 c = base * light * ( 1.0 - metal ) + ( env * shade * mix( 0.45, 1.0, metal ) + uSun * sun * shine ) * F + base * metal * light * 0.16 + vec3( 0.5, 0.42, 0.30 ) * uFlash * pow( 1.0 - nv, 2.0 );
    gl_FragColor = vec4( film( c, away ), 1.0 );
    #include <colorspace_fragment>
  }`;

// Paints one mark onto the "hurt" picture: r = dent, g = scrape, b = blood, a = open wound.
const PAINT_V = /* glsl */`attribute float kind; attribute vec2 face; ${HURT} varying vec3 vRest, vN; varying float vKind; uniform vec3 uAt; uniform float uFar; void main() { vRest = position; vN = normal; vKind = kind; gl_Position = distance( position, uAt ) > uFar ? vec4( 2.0, 2.0, 2.0, 1.0 ) : vec4( hurtAt( uv, face ) * 2.0 - 1.0, 0.0, 1.0 ); }`;
const PAINT_F = /* glsl */`
  varying vec3 vRest, vN; varying float vKind; uniform vec3 uAt, uAlong, uIn, uDown; uniform vec4 uSize; uniform float uWhat, uSeed, uPart, uRun;
  float hash( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) + uSeed ) * 43758.5453 ); }
  float soft( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + vec2( 1, 1 ) ), f.x ), f.y ); }
  void main() {
    vec3 q = vRest - uAt; vec3 S = normalize( cross( uAlong, uIn ) ); float u = dot( q, uAlong ), v = dot( q, S ), w = dot( q, uIn ); vec4 o = vec4( 0.0 ); bool plate = vKind > 3.5 && vKind < 4.5;
    if ( uWhat < 0.5 ) { // dent: a crease along the blade, and a wide shallow bowl around it, with torn metal in the middle
      if ( ! plate || dot( vN, uIn ) > 0.35 ) discard; float l = max( 0.0, abs( u ) - uSize.x ), n = soft( vec2( u, v ) * 55.0 ) - 0.5; float r = length( vec2( l, v * ( 1.0 + n * 0.5 ) ) ), sharp = exp( - pow( r / uSize.y, 2.0 ) ), bowl = exp( - ( l * l + v * v ) / ( uSize.z * uSize.z ) ), lift = exp( - pow( ( r - uSize.y * 2.4 ) / uSize.y, 2.0 ) );
      if ( abs( w ) > 0.05 ) discard; o.r = uSize.w * ( sharp * 0.55 + bowl * ( 0.5 + 0.3 * n ) - lift * 0.10 ); o.g = exp( - pow( length( vec2( l * 0.6, v ) ) / ( uSize.y * 0.55 ), 2.0 ) ) * ( 0.7 + n ) + step( 0.93, soft( vec2( u * 30.0, v * 700.0 ) ) ) * bowl * 0.5;
    } else if ( uWhat < 1.5 ) { // cut
      if ( plate || dot( vN, uIn ) > 0.5 || abs( w ) > 0.06 ) discard; float n = soft( vec2( u * 120.0, 1.0 ) ) - 0.5, e = sqrt( max( 0.0, 1.0 - pow( u / uSize.x, 2.0 ) ) ); o.a = smoothstep( uSize.y * e + 0.0008, uSize.y * e * 0.35, abs( v + n * 0.004 ) ) * step( abs( u ), uSize.x ); o.b = uRun * smoothstep( uSize.y * 5.0, uSize.y, length( vec2( max( 0.0, abs( u ) - uSize.x * 0.8 ), v ) ) * ( 0.7 + soft( vec2( u, v ) * 90.0 ) * 0.7 ) );
    } else if ( uWhat > 3.5 ) { // cracks in enchanted plate
      if ( ! plate || dot( vN, uIn ) > 0.6 ) discard; float r = length( q ) * ( 0.8 + 0.5 * soft( vec2( atan( v, u ) * 2.5, 2.0 ) ) ); o.a = uSize.y * smoothstep( uSize.x, uSize.x * 0.15, r );
    } else { // blood: running down in streaks, or a splash
      if ( abs( w ) > 0.16 || dot( vN, uIn ) > 0.75 ) discard; vec3 D = normalize( uDown - uIn * dot( uDown, uIn ) * 0.6 ), E = normalize( cross( D, uIn ) ); float d = dot( q, D ), x = dot( q, E );
      if ( uWhat < 2.5 ) { float lane = floor( x * 85.0 + soft( vec2( d * 16.0, 3.0 ) ) * 1.3 ), len = uRun * ( 0.25 + 1.1 * hash( vec2( lane, 2.0 ) ) ) * exp( - pow( x / max( 0.012, uSize.x ), 2.0 ) ), c = abs( fract( x * 85.0 + soft( vec2( d * 16.0, 3.0 ) ) * 1.3 ) - 0.5 ); o.b = step( - 0.012, d ) * smoothstep( len, len - 0.02, d ) * smoothstep( 0.46, 0.24, c + 0.12 * soft( vec2( d * 60.0, lane ) ) ) * ( 0.75 + 0.25 * smoothstep( len - 0.03, len - 0.008, d ) ); }
      else { float r = length( q ); float fine = vKind > 0.5 && vKind < 2.5 ? 0.36 : 1.0, n = soft( ( q.xy * 140.0 + q.z * 90.0 ) * fine ), f = soft( ( q.yz * 420.0 + q.x * 300.0 ) * fine ); o.b = smoothstep( 0.55, 0.85, n * 0.55 + f * 0.65 + 0.32 - r / uSize.x * 0.75 ); }
    }
    gl_FragColor = o;
  }`;

/** The head has a finer picture of its own, a harder shape, and three expressions: eyes shut, angry, in pain. */
function wearFace(D, buf) {
  const n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), get = (k, T) => new T(buf, 4 + n + h[k][0], h[k][1]), N = D.n, face = new Uint16Array(N * 2), mood = [0, 1, 2].map(() => new Int8Array(N * 4)), pos = get('pos', Float32Array), nor = get('nor', Int8Array), uv = get('uv', Uint16Array), m = [0, 1, 2].map((i) => get(`m${i}`, Int8Array)); let at = 0;
  for (const [, from, count] of h.from) for (let i = 0; i < count; i++, at++) { const v = from + i; for (let k = 0; k < 3; k++) { D.pos[v * 3 + k] = pos[at * 3 + k]; D.nor[v * 3 + k] = nor[at * 3 + k]; for (const j of [0, 1, 2]) mood[j][v * 4 + k] = m[j][at * 3 + k]; } face[v * 2] = uv[at * 2]; face[v * 2 + 1] = uv[at * 2 + 1]; }
  // The neck goes down inside the collar, and is closed below: otherwise you would look into an empty tube once it is cut
  const H = D.pieces.find((p) => p.name === 'head'), tri = D.idx.slice(H.start, H.start + H.count), key = (v) => `${Math.round(D.pos[v * 3] * 1e4)},${Math.round(D.pos[v * 3 + 1] * 1e4)},${Math.round(D.pos[v * 3 + 2] * 1e4)}`, edges = new Map(), done = new Set(); for (let i = 0; i < tri.length; i += 3) for (let j = 0; j < 3; j++) { const a = tri[i + j], b = tri[i + (j + 1) % 3]; if (D.pos[a * 3 + 1] < 1.83 && D.pos[b * 3 + 1] < 1.83) edges.set(`${key(a)}|${key(b)}`, [a, b]); }
  const rim = [...edges].filter(([k]) => !edges.has(k.split('|').reverse().join('|'))).map(([, e]) => e), cap = rim.flatMap(([a, b]) => [b, a, rim[0][0]]), idx = new Uint16Array(D.idx.length + tri.length + cap.length); idx.set(D.idx); idx.set(tri, D.idx.length); idx.set(cap, D.idx.length + tri.length); H.start = D.idx.length; H.count += cap.length; D.idx = idx;
  const low = new Set(rim.flat().map(key)), ring = [...new Set(tri)].filter((v) => low.has(key(v))); for (const v of ring) { const x = D.pos[v * 3], z = D.pos[v * 3 + 2] - 0.02, l = Math.hypot(x, z) || 1; done.add(v); D.pos[v * 3] = x / l * 0.094; D.pos[v * 3 + 1] = 1.705; D.pos[v * 3 + 2] = 0.02 + z / l * 0.094; }
  for (const v of tri) { if (done.has(v)) continue; done.add(v); const y = D.pos[v * 3 + 1]; if (y > 1.79) continue; const x = D.pos[v * 3], z = D.pos[v * 3 + 2] - 0.02, most = 0.078 + 0.35 * (1.79 - y), k = most / Math.max(most, Math.hypot(x, z)); D.pos[v * 3] = x * k; D.pos[v * 3 + 2] = 0.02 + z * k; }
  D.reach = h.reach; D.attributes.face = new THREE.BufferAttribute(face, 2, true); mood.forEach((a, i) => { D.attributes[`mood${i}`] = new THREE.BufferAttribute(a, 4, true); });
}
/** Reads the model once; every fighter shares its triangles and pictures. */
/** The shoulder plates sit closer to the arm than they were made, and the big one goes up with it, so that no gap opens under it. */
function fitShoulders(D) {
  const at = (n) => new V3(...D.bones.find((b) => b.name === n).at), id = (n) => D.bones.findIndex((b) => b.name === n); for (const s of ['l', 'r']) {
    const A = at(`upperarm_${s}`), d = at(`lowerarm_${s}`).sub(A).normalize(), arm = id(`upperarm_${s}`), done = new Set(), p = new V3(); for (const q of D.pieces) if (q.name === `pauldron_${s}`) for (let i = q.start; i < q.start + q.count; i++) { const v = D.idx[i]; if (done.has(v)) continue; done.add(v); p.set(D.pos[v * 3], D.pos[v * 3 + 1], D.pos[v * 3 + 2]).sub(A); const t = p.dot(d); p.addScaledVector(d, -t).multiplyScalar(0.84).addScaledVector(d, t * 0.94).add(A); D.pos[v * 3] = p.x; D.pos[v * 3 + 1] = p.y; D.pos[v * 3 + 2] = p.z;
      let up = -1, other = -1, n = 0; for (let j = 0; j < 4; j++) if (D.wei[v * 4 + j]) { n++; if (D.skin[v * 4 + j] === arm) up = v * 4 + j; else other = v * 4 + j; } if (n === 2 && up >= 0) { const w = Math.round(255 * (0.18 + 0.82 * D.wei[up] / 255)); D.wei[up] = w; D.wei[other] = 255 - w; } }
  }
}
export async function loadBody(grab, picture) {
  const buf = await grab(), n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), at = 4 + n, read = (k, T) => new T(buf, at + h[k][0], h[k][1]), N = h.n, raw = read('pos', Uint16Array), pos = new Float32Array(N * 3); for (let i = 0; i < N * 3; i++) pos[i] = h.lo[i % 3] + raw[i] / 65535 * h.size[i % 3];
  const data = { ...h, pos, uv: read('uv', Uint16Array), nor: read('nor', Int8Array).slice(), idx: read('idx', Uint16Array), skin: read('skin', Uint8Array), wei: read('wei', Uint8Array).slice(), kinds: read('kind', Uint8Array), shade: read('col', Uint8Array) }; fitShoulders(data); const limb = new Uint8Array(N * 4), neck = new Uint8Array(N); data.main = new Uint8Array(N);
  for (let i = 0; i < N; i++) { data.main[i] = data.skin[i * 4]; for (let j = 0; j < 4; j++) { const l = LIMB_OF[h.bones[data.skin[i * 4 + j]].name], w = data.wei[i * 4 + j]; if (l === undefined) continue; if (l < 4) limb[i * 4 + l] = Math.min(255, limb[i * 4 + l] + w); else neck[i] = Math.min(255, neck[i] + w); } }
  const A = (a, k, norm = false) => new THREE.BufferAttribute(a, k, norm); data.attributes = { position: A(pos, 3), uv: A(data.uv, 2, true), normal: A(data.nor, 3, true), skinIndex: A(data.skin, 4), skinWeight: A(data.wei, 4, true), kind: A(new Float32Array(data.kinds), 1), shade: A(data.shade, 1, true), limb: A(limb, 4, true), neck: A(neck, 1, true) };
  { const B = data.pieces.find((p) => p.name === 'belt'); for (const v of new Set(data.idx.slice(B.start, B.start + B.count))) for (let k = 0; k < 3; k++) pos[v * 3 + k] += data.nor[v * 3 + k] / 127 * 0.007; } // the belt goes around the cloth, not through it
  { const C = data.pieces.find((p) => p.name === 'cape'); for (const v of new Set(data.idx.slice(C.start, C.start + C.count))) pos[v * 3 + 2] -= 0.017; } // and the cape over the shoulders
  // Cloth that lies over something else: 1.3 is worn tight (a surcoat), 1.4 hangs free
  data.sheets = {}; for (const p of data.pieces) if (OVER[p.name]) { const k = data.attributes.kind.array, tri = []; for (let i = p.start; i < p.start + p.count; i++) { k[data.idx[i]] = OVER[p.name]; tri.push(data.idx[i]); } if (LOOSE.has(p.name)) data.sheets[p.name] = { tri, verts: [...new Set(tri)] }; }
  data.index = Object.fromEntries(h.bones.map((b, i) => [b.name, i])); data.rest = h.bones.map((b) => new V3(...b.at)); [data.map, data.bumps, data.face, data.faceBump, data.faceData] = await picture(); wearFace(data, data.faceData); return data;
}

// ---------- posing ----------

const X = new V3(), Y = new V3(), Z = new V3(), Ma = new THREE.Matrix4(), Mb = new THREE.Matrix4();
/** The turn that brings the pair of directions (a, b) onto (c, d): a exactly, b as far as possible. */
export function aim(a, b, c, d, out = new Q4()) {
  const frame = (u, v, M) => { X.copy(u).normalize(); Y.copy(v).addScaledVector(X, -v.dot(X)); if (Y.lengthSq() < 1e-8) { Y.set(X.y, X.z, X.x); Y.addScaledVector(X, -Y.dot(X)); } Y.normalize(); Z.crossVectors(X, Y); return M.makeBasis(X, Y, Z); };
  frame(a, b, Ma); frame(c, d, Mb); return out.setFromRotationMatrix(Mb.multiply(Ma.transpose()));
}
const sw = Array.from({ length: 7 }, () => new V3()), tmp = Array.from({ length: 16 }, () => new V3()), tq = Array.from({ length: 6 }, () => new Q4());

export class Pose {
  constructor(data) { this.data = data; this.p = data.rest.map((v) => v.clone()); this.q = data.rest.map(() => new Q4()); this.i = data.index; const R = data.rest, i = this.i, d = (a, b) => R[i[b]].clone().sub(R[i[a]]); this.len = {}; this.dir = {}; this.bend = {};
    for (const s of ['l', 'r']) { for (const [a, b, c, k] of [['upperarm', 'lowerarm', 'hand', 'arm'], ['thigh', 'calf', 'foot', 'leg']]) { const u = d(`${a}_${s}`, `${b}_${s}`), v = d(`${b}_${s}`, `${c}_${s}`); this.len[k + s] = [u.length(), v.length()]; this.dir[a + s] = u.clone().normalize(); this.dir[b + s] = v.clone().normalize(); const w = d(`${a}_${s}`, `${c}_${s}`).normalize(), m = u.clone().addScaledVector(w, -u.dot(w)); if (k === 'leg') m.set(0, 0, 1).addScaledVector(w, -w.z); this.bend[k + s] = m.normalize(); } const G = data.grips[s], axis = new V3(...G.axis).normalize(), along = new V3(...G.along); along.addScaledVector(axis, -along.dot(axis)).normalize(); this[`grip_${s}`] = { off: new V3(...G.grip).sub(R[i[`hand_${s}`]]), axis, along }; } }
  fk(name, parent) { const i = this.i[name], j = this.i[parent]; return this.p[i].copy(this.data.rest[i]).sub(this.data.rest[j]).applyQuaternion(this.q[j]).add(this.p[j]); }
  /** Two bones reaching for a point. pole: the way the elbow or knee points. */
  reach(k, s, upper, lower, end, goal, pole) {
    const { i } = this, A = this.p[i[`${upper}_${s}`]], [a, b] = this.len[k + s], D = tmp[0].copy(goal).sub(A); let L = D.length(); const most = (a + b) * 0.998; if (L > most) { D.multiplyScalar(most / L); L = most; } if (L < Math.abs(a - b) + 0.03) { L = Math.abs(a - b) + 0.03; D.setLength(L); } const dn = tmp[1].copy(D).divideScalar(L), P = tmp[2].copy(pole).addScaledVector(dn, -pole.dot(dn)); if (P.lengthSq() < 1e-6) P.set(0, -1, 0.1).addScaledVector(dn, -P.dot(dn)); P.normalize();
    const x = (a * a - b * b + L * L) / (2 * L), h = Math.sqrt(Math.max(0, a * a - x * x)), E = this.p[i[`${lower}_${s}`]].copy(A).addScaledVector(dn, x).addScaledVector(P, h), H = this.p[i[`${end}_${s}`]].copy(A).add(D), u = tmp[3].copy(E).sub(A), v = tmp[4].copy(H).sub(E); aim(this.dir[upper + s], this.bend[k + s], u, P, this.q[i[`${upper}_${s}`]]); aim(this.dir[lower + s], this.bend[k + s], v, P, this.q[i[`${lower}_${s}`]]);
  }
  /** Where the elbow goes: an arm turns at the shoulder until the wrist is as straight as it gets, but not up in the air and not into the ribs. Changes `pole`. */
  swing(s, m, A, wrist, Hq, pole, chestQ) {
    const [a, b] = this.len['arm' + s], D = sw[0].copy(wrist).sub(A), L = clamp(D.length(), Math.abs(a - b) + 0.03, (a + b) * 0.998); D.normalize(); const x = (a * a - b * b + L * L) / (2 * L), h = Math.sqrt(Math.max(0, a * a - x * x)); if (h < 0.02) return; const u = sw[1].copy(pole).addScaledVector(D, -pole.dot(D)); if (u.lengthSq() < 1e-5) return; u.normalize(); const v = sw[2].crossVectors(D, u), f = sw[3].copy(this.dir['lowerarm' + s]).applyQuaternion(Hq), out = sw[4].set(m, 0, 0).applyQuaternion(chestQ); let best = 1e9, turn = 0;
    for (let i = -6; i <= 6; i++) { const t = i * 0.22, P = sw[5].copy(u).multiplyScalar(Math.cos(t)).addScaledVector(v, Math.sin(t)), fore = sw[6].copy(D).multiplyScalar(L - x).addScaledVector(P, -h).normalize(), bent = Math.acos(clamp(fore.dot(f), -1, 1)), side = P.dot(out), cost = bent * bent + t * t * 0.16 + Math.max(0, P.y - 0.1) * 0.9 + Math.max(0, -side - 0.1) * 1.6; if (cost < best) { best = cost; turn = t; } }
    const T = (this.turn ||= {}); T[s] = T[s] === undefined ? turn : T[s] + (turn - T[s]) * 0.16; pole.copy(u).multiplyScalar(Math.cos(T[s])).addScaledVector(v, Math.sin(T[s]));
  }
  /** o: { hips: V3, hipsQ, chestQ, headQ, hands: { l, r }, feet: { l, r } }, all in the fighter's own space. Hands: { p, d, e } = grip, blade and edge. Feet: { p, yaw, pitch }. */
  set(o) {
    const { p, q, i, data } = this, R = data.rest; p[i.pelvis].copy(o.hips); q[i.pelvis].copy(o.hipsQ); q[i.spine_01].copy(o.hipsQ).slerp(o.chestQ, 0.3); q[i.spine_02].copy(o.hipsQ).slerp(o.chestQ, 0.68); q[i.spine_03].copy(o.chestQ); this.fk('spine_01', 'pelvis'); this.fk('spine_02', 'spine_01'); this.fk('spine_03', 'spine_02'); q[i.neck_01].copy(o.chestQ).slerp(o.headQ, 0.45); q[i.head].copy(o.headQ); this.fk('neck_01', 'spine_03'); this.fk('head', 'neck_01'); if (i.cape_1) { q[i.cape_1].copy(o.capeQ?.[0] || o.chestQ); q[i.cape_2].copy(o.capeQ?.[1] || o.chestQ); this.fk('cape_1', 'spine_03'); this.fk('cape_2', 'cape_1'); }
    for (const s of ['l', 'r']) {
      const m = s === 'l' ? 1 : -1, cl = i[`clavicle_${s}`], up = i[`upperarm_${s}`], lo = i[`lowerarm_${s}`], ha = i[`hand_${s}`], h = o.hands[s], g = this[`grip_${s}`]; this.fk(`clavicle_${s}`, 'spine_03'); q[cl].copy(o.chestQ); this.fk(`upperarm_${s}`, `clavicle_${s}`);
      if (h) {
        const want = tmp[5].copy(h.p).sub(p[up]), rest = tmp[6].copy(R[up]).sub(R[cl]).applyQuaternion(o.chestQ), to = tmp[7].copy(rest).normalize().multiplyScalar(0.2).addScaledVector(want, 0.13); tq[0].setFromUnitVectors(rest.clone().normalize(), to.normalize()); tq[1].identity().slerp(tq[0], 0.62); q[cl].premultiply(tq[1]); this.fk(`upperarm_${s}`, `clavicle_${s}`);
        const Hq = q[ha]; if (h.e) aim(g.axis, g.along, h.d, h.e, Hq); else { const e = tmp[8].copy(h.p).sub(p[up]); e.y -= 0.05; aim(g.axis, g.along, h.d, e, Hq); }
        const wrist = tmp[9].copy(g.off).applyQuaternion(Hq).negate().add(h.p), pole = tmp[10].set(m * 0.55, -1, -0.35).applyQuaternion(o.chestQ); if (h.pole) pole.copy(h.pole); pole.addScaledVector(tmp[11].set(m, 0, 0).applyQuaternion(o.chestQ), 0.8 * clamp((h.p.y - p[up].y + 0.16) / 0.32, 0, 1)); 
        // a wrist cannot be inside its own shoulder: it is pushed out forwards, and the elbow never flips over from one frame to the next
        const w = tmp[12].copy(wrist).sub(p[up]), F = tmp[13].set(m * 0.45, -0.35, 0.82).applyQuaternion(o.chestQ).normalize(), near = 0.25, b = w.dot(F), push = w.lengthSq() < near * near ? -b + Math.sqrt(b * b - w.lengthSq() + near * near) : 0, P = (this.pushed ||= { l: 0, r: 0 }); P[s] += (push - P[s]) * 0.2; wrist.addScaledVector(F, P[s]);
        const was = (this.elbow ||= {})[s]; pole.normalize(); this.swing(s, m, p[up], wrist, Hq, pole, o.chestQ); if (was) pole.addScaledVector(tmp[11].copy(was).applyQuaternion(o.chestQ), 2.2); this.reach('arm', s, 'upperarm', 'lowerarm', 'hand', wrist, pole); { const A = p[up], dn = tmp[12].copy(p[ha]).sub(A).normalize(), e = (this.elbow[s] ||= new V3()).copy(p[lo]).sub(A); e.addScaledVector(dn, -e.dot(dn)); if (e.lengthSq() < 1e-6) e.copy(pole); e.normalize().applyQuaternion(tq[0].copy(o.chestQ).invert()); } h.at = (h.at || new V3()).copy(g.off).applyQuaternion(Hq).add(p[ha]);
        // half of the wrist's twist happens along the forearm
        const f = this.dir['lowerarm' + s], rel = tq[2].copy(q[lo]).invert().multiply(Hq), t = rel.x * f.x + rel.y * f.y + rel.z * f.z, n = Math.hypot(t, rel.w) || 1; tq[3].set(f.x * t / n, f.y * t / n, f.z * t / n, rel.w / n); if (tq[3].w < 0) tq[3].set(-tq[3].x, -tq[3].y, -tq[3].z, -tq[3].w); q[lo].multiply(tq[4].identity().slerp(tq[3], 0.5));
      } else { const w = o.sway; tmp[12].set(m * 0.18, -1, 0.05).applyQuaternion(o.chestQ); if (w) tmp[12].lerp(tmp[13].set(m * 0.17 + w[0], -1, 0.04 + w[1]), 0.75); aim(this.dir['upperarm' + s], this.bend['arm' + s], tmp[12], tmp[6].set(m * 0.2, 0, -1).applyQuaternion(o.chestQ), q[up]); this.fk(`lowerarm_${s}`, `upperarm_${s}`); aim(this.dir['lowerarm' + s], this.bend['arm' + s], w ? tmp[5].copy(tmp[12]).add(tmp[13].set(w[0] * 0.8 - m * 0.05, 0, 0.16 + w[1] * 0.8)) : tmp[5].set(m * 0.05, -1, 0.35).applyQuaternion(o.chestQ), tmp[6].set(m * 0.2, 0, -1).applyQuaternion(o.chestQ), q[lo]); q[ha].copy(q[lo]); this.fk(`hand_${s}`, `lowerarm_${s}`); }
      const f = o.feet[s]; this.fk(`thigh_${s}`, 'pelvis'); const fr = tmp[5].set(Math.sin(f.yaw), 0, Math.cos(f.yaw)), pole = tmp[6].copy(fr).addScaledVector(tmp[7].set(m, 0, 0).applyQuaternion(o.hipsQ), 0.18), ankle = tmp[8].copy(f.p); if (f.pole) pole.set(...f.pole); ankle.y += R[i[`foot_${s}`]].y; this.reach('leg', s, 'thigh', 'calf', 'foot', ankle, pole); q[i[`foot_${s}`]].setFromAxisAngle(tmp[9].set(0, 1, 0), f.yaw - m * 0.12).multiply(tq[5].setFromAxisAngle(tmp[10].set(1, 0, 0), f.pitch || 0));
    }
  }
}

// ---------- the fighter that is drawn, hit and hurt ----------

export const uniforms = () => ({ uToHouse: { value: IDENTITY }, uSunDir: { value: new V3(0.4, 0.8, 0.3) }, uSun: { value: new V3(3, 2.8, 2.5) }, uSkyUp: { value: new V3(0.6, 0.7, 0.9) }, uSkyDown: { value: new V3(0.3, 0.25, 0.2) }, uFog: { value: new V3(0.5, 0.55, 0.6) }, uFogK: { value: 0.002 }, uExposure: { value: 1 }, uRim: { value: new THREE.Vector2(900, 0) }, uMid: { value: new V3() }, uFire: { value: [new V3(), new V3(), new V3()] }, uFireAt: { value: [new V3(), new V3(), new V3()] }, uEnv: { value: null }, ...shadeUniforms() });
export const FACE = new THREE.PlaneGeometry(2, 2);

export class Fighter {
  /** shared: uniforms() of the place. look: { wear, cloth, trim, skin }. */
  constructor(renderer, data, shared, look = {}) {
    this.r = renderer; this.data = data; this.pose = new Pose(data); this.group = new THREE.Group(); this.cuts = []; this.yaw = 0; this.at = new V3(); this.size = look.size || 1; this.marks = []; this.holes = []; this.holed = 0; this.jobs = []; this.own = []; this.slits = []; this.ripped = 0; this.posed = 0;
    this.bones = data.bones.map((b, i) => { const o = new THREE.Bone(); o.name = b.name; return o; }); data.bones.forEach((b, i) => (b.parent < 0 ? this.group : this.bones[b.parent]).add(this.bones[i])); this.skeleton = new THREE.Skeleton(this.bones, data.rest.map((v) => new THREE.Matrix4().makeTranslation(-v.x, -v.y, -v.z)));
    this.hurtMap = new THREE.WebGLRenderTarget(1536, 1024, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); this.fresh = true;
    this.material = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, uniforms: { ...shared, map: { value: data.map }, bumps: { value: data.bumps }, uHurt: { value: this.hurtMap.texture }, uCloth: { value: new V3(1, 1, 1) }, uSteel: { value: new V3(1, 1, 1) }, uTrim: { value: new V3(1, 0.72, 0.3) }, uSkin: { value: 1 }, uCut: { value: [0, 1, 2].map(() => new THREE.Vector4(0, 0, 0, 9)) }, uCutAt: { value: [0, 1, 2].map(() => new V3()) }, uCutN: { value: [0, 1, 2].map(() => new V3(0, 1, 0)) }, uCutL: { value: new V3(-1, -1, -1) }, uCutR: { value: new V3(0.06, 0.06, 0.06) }, uKeep: { value: -1 }, uFlash: { value: 0 }, uShard: { value: 0 }, uTime: { value: 0 }, uNear: { value: 0 }, uStone: { value: look.stone ? 1 : 0 }, uFaceMap: { value: data.face }, uFaceBump: { value: data.faceBump }, uMood: { value: new THREE.Vector4(0, 0.4, 0, 0) }, uReach: { value: new V3(...data.reach) }, uSweat: { value: 0 }, uPale: { value: 0 }, uWounds: { value: 0 }, uRips: { value: 0 }, uRipAt: { value: Array.from({ length: 14 }, () => new THREE.Vector4()) }, uRipAlong: { value: Array.from({ length: 14 }, () => new THREE.Vector4()) }, uTears: { value: 0 }, uRipIn: { value: Array.from({ length: 14 }, () => new V3(0, 0, 1)) }, uPoke: { value: new THREE.Vector4() }, uPokeDir: { value: new V3(0, 0, 1) }, uWoundAt: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uWoundAlong: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uWoundIn: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 1, 0.034)) }, uWoundMid: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0)) }, uWoundAxis: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 1, 0, 0)) } } });
    // Nearly all of him is drawn by a light version that knows nothing of wounds and never leaves a dot out, so whatever is hidden under the armour costs nothing.
    // The heavy one, `material`, only draws the few triangles around a wound, a stump, and hair (see `sort`).
    if (look.near) this.material.defines.NEAR = ''; this.light = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, defines: { ...this.material.defines }, uniforms: this.material.uniforms }); this.light.uniforms = this.material.uniforms; this.material.defines.OPENED = '';
    this.geometry = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(data.attributes)) this.geometry.setAttribute(k, a); this.mesh = new THREE.SkinnedMesh(this.geometry, [this.light, this.material]); this.mesh.renderOrder = look.near ? -5 : -3; this.mesh.frustumCulled = false; this.mesh.bindMode = 'attached'; this.mesh.bind(this.skeleton, IDENTITY); this.group.add(this.mesh); this.dress(look);
    this.shadowMaterial = new THREE.ShaderMaterial({ vertexShader: `uniform mat4 uToHouse, uShadeM;\n#include <common>\n#include <skinning_pars_vertex>\nattribute vec4 limb; attribute float neck; varying float vOff; uniform vec4 uCut[3]; uniform vec3 uCutL;\nfloat part( float id ) { return id < 0.5 ? limb.x : id < 1.5 ? limb.y : id < 2.5 ? limb.z : id < 3.5 ? limb.w : neck; }\nvoid main() { vOff = 0.0; for ( int i = 0; i < 3; i ++ ) { float id = i == 0 ? uCutL.x : i == 1 ? uCutL.y : uCutL.z; if ( id > - 0.5 && part( id ) > 0.34 && dot( position, uCut[i].xyz ) > uCut[i].w ) vOff = 1.0; }\n#include <skinbase_vertex>\n#include <begin_vertex>\n#include <skinning_vertex>\nvec4 w = uToHouse * modelMatrix * vec4( transformed, 1.0 ); gl_Position = uShadeM * w; }`, fragmentShader: 'varying float vOff; void main() { if ( vOff > 0.5 ) discard; gl_FragColor = vec4( 1.0 ); }', side: THREE.DoubleSide, uniforms: { uToHouse: shared.uToHouse, uShadeM: shared.uShadeM, uCut: this.material.uniforms.uCut, uCutL: this.material.uniforms.uCutL } });
    this.shadow = new THREE.SkinnedMesh(this.coarse(), this.shadowMaterial); this.shadow.frustumCulled = false; this.shadow.bindMode = 'attached'; this.shadow.bind(this.skeleton, IDENTITY); this.shadow.layers.set(DARK); this.group.add(this.shadow);
    this.o = { hips: data.rest[data.index.pelvis].clone(), hipsQ: new Q4(), chestQ: new Q4(), headQ: new Q4(), hands: { l: null, r: null }, feet: { l: { p: new V3(0.12, 0, 0), yaw: 0.2 }, r: { p: new V3(-0.12, 0, 0), yaw: -0.2 } } };
  }
  /** Puts clothes and armour on: chooses which parts are drawn and which triangles a blade can meet. */
  dress({ wear = WEAR.knight, cloth, trim, steel, glow }) {
    const D = this.data, on = new Set(wear), idx = []; this.wear = on; const U = this.material.uniforms; if (cloth) U.uCloth.value.set(...cloth); if (trim) U.uTrim.value.set(...trim); if (glow) U.uShard.value = 1; if (steel) U.uSteel.value.set(...steel); this.hull = D.bones.map(() => []); const outer = (p) => (p.kind === PLATE || /cape|surcoat|tabard|helm/.test(p.name) ? 9 : p.kind), need = D.pieces.filter((p) => on.has(p.name)).sort((a, b) => outer(b) - outer(a)); /* from the outside in */ this.tri = [];
    this.range = {}; need.forEach((p, id) => { this.range[p.name] = { id, at: idx.length, n: p.count }; for (let i = p.start; i < p.start + p.count; i += 3) { const a = D.idx[i], b = D.idx[i + 1], c = D.idx[i + 2]; idx.push(a, b, c); this.tri.push(id); if (p.kind !== HAIR && !LOOSE.has(p.name)) { const m = D.main[a] === D.main[b] || D.main[a] === D.main[c] ? D.main[a] : D.main[b]; this.hull[m].push(a, b, c, p.kind + id * 8); } } });
    this.all = new Uint16Array(idx); this.geometry.setIndex(new THREE.BufferAttribute(this.all.slice(), 1)); this.tris = idx.length / 3; this.hair = new Set(need.map((p, id) => (p.kind === HAIR ? id : -1))); this.bare = new Set();
    this.at3 = new Float32Array(this.tris * 3); for (let t = 0; t < this.tris; t++) for (let k = 0; k < 3; k++) this.at3[t * 3 + k] = (D.pos[idx[t * 3] * 3 + k] + D.pos[idx[t * 3 + 1] * 3 + k] + D.pos[idx[t * 3 + 2] * 3 + k]) / 3;
    this.kindOf = new Uint8Array(this.tris); /* 0: untouched, 1: near a wound, on a cut limb or hair, 2: not there any more */ for (let t = 0; t < this.tris; t++) if (this.hair.has(this.tri[t])) this.kindOf[t] = 1; this.sort();
    this.ball = this.hull.map((h, k) => { const c = new V3(), lo = new V3(9, 9, 9), hi = new V3(-9, -9, -9); if (!h.length) return null; for (let i = 0; i < h.length; i += 4) for (let j = 0; j < 3; j++) { const v = h[i + j] * 3; c.set(D.pos[v], D.pos[v + 1], D.pos[v + 2]); lo.min(c); hi.max(c); } const m = lo.clone().add(hi).multiplyScalar(0.5); return { c: m, r: hi.distanceTo(m) }; });
    this.hull = this.hull.map((h) => { const n = h.length / 4, t = new Float32Array(n * 12), k = new Uint8Array(n), w = new Uint8Array(n); for (let i = 0; i < n; i++) { const p = [0, 1, 2].map((j) => h[i * 4 + j] * 3).map((v) => [D.pos[v], D.pos[v + 1], D.pos[v + 2]]), e = p[1].map((x, q) => x - p[0][q]), f = p[2].map((x, q) => x - p[0][q]), c = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; t.set([...p[0], ...e, ...f, ...c], i * 12); k[i] = h[i * 4 + 3] & 7; w[i] = h[i * 4 + 3] >> 3; } return { t, k, w, n }; });
  }
  /** Takes parts of the armour off at once: they are no longer drawn and no longer stop anything. */
  strip(names) { const gone = new Set(); for (const n of names) { const r = this.range[n]; if (!r || r.off) continue; r.off = true; gone.add(r.id); } if (!gone.size) return false; for (let t = 0; t < this.tris; t++) if (gone.has(this.tri[t])) this.kindOf[t] = 2; this.stale = true; for (const h of this.hull) { h.k0 ||= h.k.slice?.(); for (let i = 0; i < h.n; i++) if (gone.has(h.w[i])) h.k[i] = 255; } return true; }
  /** Whole again, for the next one who is dressed like this. */
  reset({ cloth, trim, steel, size = 1, stone = false, glow } = {}) {
    const U = this.material.uniforms; for (const [k, v] of [['uCloth', cloth], ['uTrim', trim], ['uSteel', steel]]) if (v) U[k].value.set(...v); U.uStone.value = stone ? 1 : 0; U.uShard.value = glow ? 1 : 0; U.uFlash.value = U.uPale.value = U.uSweat.value = 0; U.uMood.value.set(0, 0.4, 0, 0); this.size = size; this.gone = false; for (const r of Object.values(this.range)) r.off = false; for (const h of this.hull) if (h.k0) { h.k = h.k0; h.k0 = null; } for (let t = 0; t < this.tris; t++) this.kindOf[t] = this.hair.has(this.tri[t]) ? 1 : 0; this.bare.clear(); this.clean(); this.group.visible = true; for (const g of this.own) g.dispose(); this.own.length = 0;
  }
  /** Puts the untouched triangles first and the wounded ones behind them, each part for its own shader. Once a frame at most, and only when something changed. */
  sort() { const I = this.geometry.index, out = I.array, K = this.kindOf, all = this.all; let n = 0; for (const k of [0, 1]) { const from = n; for (let t = 0; t < this.tris; t++) if (K[t] === k) { out[n++] = all[t * 3]; out[n++] = all[t * 3 + 1]; out[n++] = all[t * 3 + 2]; } if (!k) this.geometry.clearGroups(); this.geometry.addGroup(from, n - from, k); } this.geometry.setDrawRange(0, n); I.needsUpdate = true; this.stale = false; }
  /** Everything within reach of a wound goes to the heavy shader. */
  near(w) { w.cover = w.long + 0.03; const r = w.cover + 0.05, { x, y, z } = w.rest, P = this.at3, K = this.kindOf; for (let t = 0, j = 0; t < this.tris; t++, j += 3) { if (K[t]) continue; const dx = P[j] - x, dy = P[j + 1] - y, dz = P[j + 2] - z; if (dx * dx + dy * dy + dz * dz < r * r) K[t] = 1; } this.stale = true; }
  /** The triangles of a limb. part: 'lost' for what is beyond the cut. */
  limbs(c, visit) { const D = this.data, L = D.attributes.limb.array, N = D.attributes.neck.array, of = (v) => (c.limb < 4 ? L[v * 4 + c.limb] : N[v]) / 255, all = this.all, P = D.pos; for (let t = 0; t < this.tris; t++) { let on = 0, off = 0; for (let k = 0; k < 3; k++) { const v = all[t * 3 + k], w = of(v); if (w > 0.12) on++; if (w > 0.40 && P[v * 3] * c.n.x + P[v * 3 + 1] * c.n.y + P[v * 3 + 2] * c.n.z > c.w + 0.004) off++; } if (on) visit(t, off); } }
  /** The same body with few triangles, for its shadow: corners that are close together become one. */
  coarse(cell = 0.024) { const D = this.data, I = this.geometry.index.array, seen = new Map(), of = (v) => { const key = `${Math.round(D.pos[v * 3] / cell)},${Math.round(D.pos[v * 3 + 1] / cell)},${Math.round(D.pos[v * 3 + 2] / cell)}`; if (!seen.has(key)) seen.set(key, v); return seen.get(key); }, out = [], done = new Set(); for (let i = 0; i < I.length; i += 3) { const a = of(I[i]), b = of(I[i + 1]), c = of(I[i + 2]); if (a === b || b === c || a === c) continue; const key = [a, b, c].sort((x, y) => x - y).join(); if (done.has(key)) continue; done.add(key); out.push(a, b, c); } const g = new THREE.BufferGeometry(); for (const [k, v] of Object.entries(this.geometry.attributes)) g.setAttribute(k, v); g.setIndex(out); return g; }
  /** Moves the bones to where the pose says. */
  apply() {
    const { p, q } = this.pose, D = this.data; this.group.position.copy(this.at); this.group.rotation.set(0, this.yaw, 0); this.group.scale.setScalar(this.size);
    for (let i = 0; i < this.bones.length; i++) { const b = this.bones[i], j = D.bones[i].parent; if (j < 0) { b.position.copy(p[i]); b.quaternion.copy(q[i]); } else { tq[5].copy(q[j]).invert(); b.position.copy(p[i]).sub(p[j]).applyQuaternion(tq[5]); b.quaternion.copy(tq[5]).multiply(q[i]); } }
    this.cuts.forEach((c, i) => { this.toWorld(c.bone, c.rest, this.material.uniforms.uCutAt.value[i]); this.dirWorld(c.bone, c.n, this.material.uniforms.uCutN.value[i]); });
  }
  solve() { this.pose.set(this.o); this.posed++; this.apply(); if (this.stale) this.sort(); }
  /** Between the fighter's own space and the house. */
  out(v) { return v.multiplyScalar(this.size).applyAxisAngle(UP, this.yaw).add(this.at); }
  in(v) { return v.sub(this.at).applyAxisAngle(UP, -this.yaw).divideScalar(this.size); }
  toWorld(b, rest, out = new V3()) { return this.out(out.copy(rest).sub(this.data.rest[b]).applyQuaternion(this.pose.q[b]).add(this.pose.p[b])); }
  toRest(b, world, out = new V3()) { this.in(out.copy(world)); tq[5].copy(this.pose.q[b]).invert(); return out.sub(this.pose.p[b]).applyQuaternion(tq[5]).add(this.data.rest[b]); }
  dirWorld(b, d, out = new V3()) { return out.copy(d).applyQuaternion(this.pose.q[b]).applyAxisAngle(UP, this.yaw); }
  dirRest(b, d, out = new V3()) { tq[5].copy(this.pose.q[b]).invert(); return out.copy(d).applyAxisAngle(UP, -this.yaw).applyQuaternion(tq[5]); }
  bone(name, out = new V3()) { return this.out(out.copy(this.pose.p[this.data.index[name]])); }
  has(b) { const l = LIMB_OF[this.data.bones[b].name]; return !this.cuts.some((c) => c.limb === l && (c.order <= ORDER[this.data.bones[b].name.replace(/_[lr]$/, '')])); }

  /** Follows a point from `a` to `b` (house frame) and returns the first thing it runs into: { t, bone, rest, normal, kind }. */
  trace(a, b, best = null) {
    const len = a.distanceTo(b); if (len < 1e-5) return best; const mid = T1.copy(a).add(b).multiplyScalar(0.5);
    for (let k = 0; k < this.hull.length; k++) {
      const B = this.ball[k], H = this.hull[k]; if (!B || !H.n) continue; this.toWorld(k, B.c, T2); if (T2.distanceTo(mid) > B.r * this.size + len / 2) continue; const o = this.toRest(k, a, T3), d = this.toRest(k, b, T4).sub(o), { t, k: kind } = H, ox = o.x, oy = o.y, oz = o.z, dx = d.x, dy = d.y, dz = d.z; let top = best ? best.t : 1.0001, hit = -1;
      for (let i = 0, j = 0; i < H.n; i++, j += 12) { const nx = t[j + 9], ny = t[j + 10], nz = t[j + 11], dn = dx * nx + dy * ny + dz * nz; if (dn >= -1e-12 || kind[i] === 255) continue; const px = t[j] - ox, py = t[j + 1] - oy, pz = t[j + 2] - oz, s = (px * nx + py * ny + pz * nz) / dn; if (s < 0 || s >= top) continue; const cx = dy * pz - dz * py, cy = dz * px - dx * pz, cz = dx * py - dy * px, u = (cx * t[j + 6] + cy * t[j + 7] + cz * t[j + 8]) / dn, v = -(cx * t[j + 3] + cy * t[j + 4] + cz * t[j + 5]) / dn; if (u < 0 || v < 0 || u + v > 1) continue; top = s; hit = i; }
      if (hit < 0) continue; const rest = o.clone().addScaledVector(d, top); if (this.isOff(k, rest)) continue; const n = new V3(t[hit * 12 + 9], t[hit * 12 + 10], t[hit * 12 + 11]).normalize(); best = { t: top, bone: k, name: this.data.bones[k].name, rest, normal: n, kind: kind[hit], who: this };
    }
    return best;
  }
  get hangs() { return ['cape', 'tabard'].some((n) => this.range[n] && !this.range[n].off); }
  /** Where a line goes through cloth that hangs free, worked out on the cloth as it really hangs now: { t, piece, bone, rest, at, n }. */
  sheet(a, b) {
    const D = this.data, H = this.hung ||= { n: -1, p: {} }; let best = null; if (H.n !== this.posed) { H.n = this.posed; for (const k in H.p) H.p[k].ok = false; } const o = this.in(T1.copy(a)), ox = o.x, oy = o.y, oz = o.z, d = this.in(T2.copy(b)).sub(o), dx = d.x, dy = d.y, dz = d.z, len = Math.hypot(dx, dy, dz); if (len < 1e-5) return null;
    for (const name in D.sheets) {
      const g = this.range[name]; if (!g || g.off) continue; const { tri, verts } = D.sheets[name], q = H.p[name] ||= { at: new Float32Array(D.n * 3), c: new V3(), r: 0, ok: false }, P = q.at;
      if (!q.ok) { const lo = T3.set(99, 99, 99), hi = T4.set(-99, -99, -99); for (const v of verts) { let x = 0, y = 0, z = 0; for (let j = 0; j < 4; j++) { const w = D.wei[v * 4 + j] / 255; if (!w) continue; const k = D.skin[v * 4 + j]; T5.set(D.pos[v * 3], D.pos[v * 3 + 1], D.pos[v * 3 + 2]).sub(D.rest[k]).applyQuaternion(this.pose.q[k]).add(this.pose.p[k]); x += T5.x * w; y += T5.y * w; z += T5.z * w; } P[v * 3] = x; P[v * 3 + 1] = y; P[v * 3 + 2] = z; T5.set(x, y, z); lo.min(T5); hi.max(T5); } q.c.copy(lo).add(hi).multiplyScalar(0.5); q.r = hi.distanceTo(q.c); q.ok = true; }
      const mx = ox + dx / 2 - q.c.x, my = oy + dy / 2 - q.c.y, mz = oz + dz / 2 - q.c.z; if (Math.hypot(mx, my, mz) > q.r + len / 2) continue;
      for (let i = 0; i < tri.length; i += 3) { const u = tri[i] * 3, v = tri[i + 1] * 3, w = tri[i + 2] * 3, ax = P[u], ay = P[u + 1], az = P[u + 2], ex = P[v] - ax, ey = P[v + 1] - ay, ez = P[v + 2] - az, fx = P[w] - ax, fy = P[w + 1] - ay, fz = P[w + 2] - az, nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx, dn = dx * nx + dy * ny + dz * nz; if (Math.abs(dn) < 1e-12) continue; const px = ax - ox, py = ay - oy, pz = az - oz, t = (px * nx + py * ny + pz * nz) / dn; if (t < 0 || t > 1 || (best && t >= best.t)) continue; const cx = dy * pz - dz * py, cy = dz * px - dx * pz, cz = dx * py - dy * px, s1 = (cx * fx + cy * fy + cz * fz) / dn, s2 = -(cx * ex + cy * ey + cz * ez) / dn; if (s1 < 0 || s2 < 0 || s1 + s2 > 1) continue; best = { t, piece: name, v: [tri[i], tri[i + 1], tri[i + 2]], s1, s2, nx, ny, nz }; }
    }
    if (!best) return null; const [u, v, w] = best.v, k = 1 - best.s1 - best.s2, R = (j) => D.pos[u * 3 + j] * k + D.pos[v * 3 + j] * best.s1 + D.pos[w * 3 + j] * best.s2, at = new V3().copy(a).lerp(b, best.t), n = new V3(best.nx, best.ny, best.nz).normalize().applyAxisAngle(UP, this.yaw); if (n.dot(T1.copy(b).sub(a)) > 0) n.negate(); const e = (j, p, q) => D.pos[p * 3 + j] - D.pos[q * 3 + j], into = new V3(e(1, v, u) * e(2, w, u) - e(2, v, u) * e(1, w, u), e(2, v, u) * e(0, w, u) - e(0, v, u) * e(2, w, u), e(0, v, u) * e(1, w, u) - e(1, v, u) * e(0, w, u)).normalize(); return { t: best.t, piece: best.piece, into, bone: D.main[u], rest: new V3(R(0), R(1), R(2)), at, n };
  }
  /** Everything he wears at the spot that was hit, from the outside in: [{ name, kind, deep }]. deep: metres under the outermost. */
  layers(h, reach = 0.10) {
    const n = this.dirWorld(h.bone, h.normal, new V3()), at = this.toWorld(h.bone, h.rest, new V3()), a = at.clone().addScaledVector(n, 0.012), b = at.clone().addScaledVector(n, -reach), len = a.distanceTo(b), names = this.names ||= Object.fromEntries(Object.entries(this.range).map(([k, r]) => [r.id, k])), seen = new Map();
    for (let k = 0; k < this.hull.length; k++) {
      const Bl = this.ball[k], H = this.hull[k]; if (!Bl || !H.n) continue; if (this.toWorld(k, Bl.c, T2).distanceTo(at) > Bl.r * this.size + reach) continue; const o = this.toRest(k, a, T3), d = this.toRest(k, b, T4).sub(o), { t, k: kind, w } = H, ox = o.x, oy = o.y, oz = o.z, dx = d.x, dy = d.y, dz = d.z;
      for (let i = 0, j = 0; i < H.n; i++, j += 12) { if (kind[i] === 255) continue; const nx = t[j + 9], ny = t[j + 10], nz = t[j + 11], dn = dx * nx + dy * ny + dz * nz; if (dn >= -1e-12) continue; const px = t[j] - ox, py = t[j + 1] - oy, pz = t[j + 2] - oz, s = (px * nx + py * ny + pz * nz) / dn; if (s < 0 || s > 1) continue; const cx = dy * pz - dz * py, cy = dz * px - dx * pz, cz = dx * py - dy * px, u = (cx * t[j + 6] + cy * t[j + 7] + cz * t[j + 8]) / dn, v = -(cx * t[j + 3] + cy * t[j + 4] + cz * t[j + 5]) / dn; if (u < 0 || v < 0 || u + v > 1) continue; const old = seen.get(w[i]); if (!old || s < old.s) seen.set(w[i], { s, kind: kind[i] }); }
    }
    return [...seen].map(([id, q]) => ({ name: names[id], kind: q.kind, deep: Math.max(0, q.s * len - 0.012) })).sort((x, y) => x.deep - y.deep);
  }
  /** A slit in the cloth that lies over him. into: across the cloth. long: half its length, gap: half its width. */
  rip(rest, along, into, long, gap, tight = false) { const r = { i: tight ? 8 + this.torn++ % 6 : this.ripped++ % 8, rest: rest.clone(), into: into.clone().normalize(), along: along.clone().normalize(), long, gap, wide: gap }; this.slits[r.i] = r; this.showRip(r); return r; }
  showRip(r) { if (this.slits[r.i] !== r) return; const U = this.material.uniforms; U.uRipAt.value[r.i].set(r.rest.x, r.rest.y, r.rest.z, r.long); U.uRipAlong.value[r.i].set(r.along.x, r.along.y, r.along.z, r.gap); T1.copy(r.into).addScaledVector(r.along, -r.into.dot(r.along)); if (T1.lengthSq() < 0.01) T1.set(r.along.y, r.along.z, r.along.x); U.uRipIn.value[r.i].copy(T1.normalize()); U.uRips.value = Math.min(8, this.ripped); U.uTears.value = Math.min(6, this.torn); if (r.cover >= r.long && r.middle.distanceTo(r.rest) < 0.02) return; r.cover = r.long + 0.02; r.middle = r.rest.clone(); const m = r.cover + 0.07, { x, y, z } = r.rest, P = this.at3, K = this.kindOf, ids = this.overs ||= new Set(Object.keys(OVER).filter((k) => this.range[k]).map((k) => this.range[k].id)); for (let t = 0, j = 0; t < this.tris; t++, j += 3) { if (K[t] || !ids.has(this.tri[t])) continue; const dx = P[j] - x, dy = P[j + 1] - y, dz = P[j + 2] - z; if (dx * dx + dy * dy + dz * dz < m * m) { K[t] = 1; this.stale = true; } } }
  /** Pushes loose cloth out of its place. at, dir: in his own space (see `in`), x: how far in metres. */
  poke(at, dir, x) { const U = this.material.uniforms; U.uPoke.value.set(at.x, at.y, at.z, x); U.uPokeDir.value.copy(dir); }
  isOff(b, rest) { const l = LIMB_OF[this.data.bones[b].name]; return this.cuts.some((c) => c.limb === l && rest.dot(c.n) > c.w); }

  /** A hole in him: a stab, or a cut that goes deep. long, gap: half its length and half its width, in metres. wall: how deep it goes. Returns a handle; change it and call `cutOpen` to widen it. */
  pierce(rest, along, into, long, gap, wall = 0.034, bone = -1) { const w = { i: this.holed++ % 8, rest: rest.clone(), along: along.clone().normalize(), into: into.clone().normalize(), long, gap, wall, bone, limb: this.limb(bone, rest) }; w.along.addScaledVector(w.into, -w.along.dot(w.into)); if (w.along.lengthSq() < 0.01) w.along.set(w.into.y, w.into.z, w.into.x).addScaledVector(w.into, -(w.into.y * w.into.x + w.into.z * w.into.y + w.into.x * w.into.z)); w.along.normalize(); this.holes[w.i] = w; this.cutOpen(w); return w; }
  /** The line down the middle of an arm, a leg or the neck, how thick it is where it was hit, and how thick its bone is. */
  limb(bone, rest) { const D = this.data, name = D.bones[bone]?.name || '', k = MARROW[name.replace(/_[lr]$/, '')]; if (!k) return null; const a = D.rest[bone], b = D.rest[D.index[k[0] === 'head' ? 'head' : k[0] + name.slice(-2)]]; if (!b) return null; const n = b.clone().sub(a).normalize(), o = rest.clone().sub(a); return { a, n, r: o.addScaledVector(n, -o.dot(n)).length(), bone: k[1] }; }
  cutOpen(w) { if (this.holes[w.i] !== w) return; const U = this.material.uniforms; U.uWoundAt.value[w.i].set(w.rest.x, w.rest.y, w.rest.z, w.long); U.uWoundAlong.value[w.i].set(w.along.x, w.along.y, w.along.z, w.gap); U.uWoundIn.value[w.i].set(w.into.x, w.into.y, w.into.z, w.wall); const l = w.limb; if (l) { U.uWoundMid.value[w.i].set(l.a.x, l.a.y, l.a.z, l.r); U.uWoundAxis.value[w.i].set(l.n.x, l.n.y, l.n.z, l.bone); } else U.uWoundMid.value[w.i].w = 0; U.uWounds.value = Math.min(8, this.holed); if (!(w.cover >= w.long)) this.near(w); }
  /** Paints on the hurt picture. what: 0 dent, 1 cut, 2 running blood, 3 splash, 4 cracks in enchanted plate. It waits its turn: a heavy blow leaves half a dozen marks, and all at once they would hold the picture up. */
  paint(what, rest, along, into, down, size, run = 0, seed = 0) { this.jobs.push({ what, rest: rest.clone(), along: along.clone().normalize(), into: into.clone().normalize(), down: down.clone().normalize(), size: [...size, 0, 0, 0, 0].slice(0, 4), run, seed }); if (this.jobs.length > 40) this.jobs.shift(); }
  /** Paints what is waiting, a few marks at a time. */
  settle(most = 3) {
    if (this.stale) this.sort(); if (!this.jobs.length && !this.fresh) return 0;
    const g = this.painter ||= new THREE.ShaderMaterial({ vertexShader: PAINT_V, fragmentShader: PAINT_F, side: THREE.DoubleSide, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { uAt: { value: new V3() }, uAlong: { value: new V3() }, uIn: { value: new V3() }, uDown: { value: new V3() }, uSize: { value: new THREE.Vector4() }, uWhat: { value: 0 }, uSeed: { value: 0 }, uPart: { value: 0 }, uRun: { value: 0 }, uFar: { value: 1 } } }), U = g.uniforms, n = Math.min(this.jobs.length, this.jobs.length > 14 ? most * 2 : most);
    this.canvas ||= Object.assign(new THREE.Mesh(this.geometry, g), { frustumCulled: false }); const R = this.r, was = R.getRenderTarget(), xr = R.xr.enabled, auto = R.autoClear, sh = R.shadowMap.autoUpdate; R.xr.enabled = false; R.autoClear = false; R.shadowMap.autoUpdate = false; R.setRenderTarget(this.hurtMap); if (this.fresh) { const c = R.getClearColor(new THREE.Color()), al = R.getClearAlpha(); R.setClearColor(0, 0); R.clear(true, false, false); R.setClearColor(c, al); this.fresh = false; }
    for (const { what, rest, along, into, down, size, run, seed } of this.jobs.splice(0, n)) {
      g.blendEquation = what === 0 || what === 4 ? THREE.AddEquation : THREE.MaxEquation; U.uAt.value.copy(rest); U.uAlong.value.copy(along); U.uIn.value.copy(into); U.uDown.value.copy(down); U.uSize.value.set(...size); U.uWhat.value = what; U.uSeed.value = seed; U.uRun.value = run; if (Math.abs(along.dot(into)) > 0.98) U.uAlong.value.set(into.y, into.z, into.x);
      U.uFar.value = 0.14 + [size[0] + 3 * Math.max(size[1], size[2]), size[0] + 5 * size[1], Math.max(1.4 * run, 3 * size[0]) + 0.1, 2 * size[0], size[0]][what]; R.render(this.canvas, EYE); }
    R.setRenderTarget(was); R.xr.enabled = xr; R.autoClear = auto; R.shadowMap.autoUpdate = sh; return n;
  }
  clean() { this.ripped = this.torn = 0; this.material.uniforms.uTears.value = 0; this.slits = []; this.material.uniforms.uRips.value = 0; this.material.uniforms.uPoke.value.w = 0; this.holes.length = this.holed = 0; this.material.uniforms.uWounds.value = 0; this.fresh = true; this.jobs.length = 0; this.paint(3, T1.set(0, -9, 0), UP, FWD, UP, [0.01]); /* nothing: it only gets the brush ready */ this.settle(); this.cuts.length = 0; for (let t = 0; t < this.tris; t++) if (this.kindOf[t] === 1 && !this.hair.has(this.tri[t])) this.kindOf[t] = 0; this.stale = true; this.marks.length = 0; this.material.uniforms.uCutL.value.set(-1, -1, -1); }

  /** Breaks a limb off across `bone` at `rest`. Returns a mesh of the lost part, posed as it was, in the house frame. */
  sever(bone, rest) {
    const D = this.data, name = D.bones[bone].name, limb = LIMB_OF[name]; if (limb === undefined || this.cuts.length > 2 || this.isOff(bone, rest)) return null; const child = { upperarm: 'lowerarm', lowerarm: 'hand', thigh: 'calf', calf: 'foot', neck_01: 'head' }[name.replace(/_[lr]$/, '')], s = name.slice(-1), A = D.rest[bone], B = name === 'head' ? A.clone().add(UP) : D.rest[D.index[child === 'head' ? 'head' : `${child}_${s}`]] || A.clone().add(this.pose.dir[`lowerarm${s}`]), n = B.clone().sub(A).normalize(), L = B.distanceTo(A), t = name === 'head' ? 0 : clamp(rest.clone().sub(A).dot(n), L * (name.startsWith('upper') ? 0.35 : name.startsWith('thigh') ? 0.4 : 0.12), L * 0.95), at = A.clone().addScaledVector(n, t), i = this.cuts.length, U = this.material.uniforms;
    const c = { limb, bone, n, w: at.dot(n), rest: at, order: ORDER[name.replace(/_[lr]$/, '')], name: LIMBS[limb] }; this.cuts.push(c); U.uCut.value[i].set(n.x, n.y, n.z, c.w); U.uCutL.value.setComponent(i, limb); U.uCutR.value.setComponent(i, { upper: 0.050, lower: 0.040, thigh: 0.086, calf_: 0.055 }[name.slice(0, 5)] || 0.07); this.apply();
    const lost = []; this.limbs(c, (t, off) => { if (off && this.kindOf[t] < 2) lost.push(this.all[t * 3], this.all[t * 3 + 1], this.all[t * 3 + 2]); if (this.kindOf[t] < 2) this.kindOf[t] = off === 3 ? 2 : 1; }); this.stale = true; const piece = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(D.attributes)) piece.setAttribute(k, a); piece.setIndex(lost); this.own.push(piece);
    const bones = this.bones.map((b, k) => { const o = new THREE.Bone(); return o; }), g = new THREE.Group(); D.bones.forEach((b, k) => { (b.parent < 0 ? g : bones[b.parent]).add(bones[k]); bones[k].position.copy(this.bones[k].position); bones[k].quaternion.copy(this.bones[k].quaternion); }); const sk = new THREE.Skeleton(bones, this.skeleton.boneInverses), m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, defines: { OPENED: '' }, uniforms: { ...U, uKeep: { value: i }, uCutAt: { value: [0, 1, 2].map(() => new V3()) }, uCutN: { value: [0, 1, 2].map(() => new V3(0, 1, 0)) }, uCutL: { value: U.uCutL.value.clone() } } });
    const mesh = new THREE.SkinnedMesh(piece, m); mesh.renderOrder = -2; mesh.frustumCulled = false; mesh.bindMode = 'attached'; mesh.bind(sk, IDENTITY); g.userData.of = this; g.add(mesh); g.position.copy(this.group.position); g.quaternion.copy(this.group.quaternion); g.scale.copy(this.group.scale); const from = this.toWorld(bone, at), tipBone = limb === 4 ? null : D.index[`${limb < 2 ? 'hand' : 'foot'}_${s}`], tip = tipBone === null ? from.clone().add(new V3(0, 0.24, 0)) : this.out(this.pose.p[tipBone].clone()); return { group: g, mesh, material: m, index: i, from, tip, cut: c, skeleton: sk };
  }
  dispose() { this.hurtMap.dispose(); this.material.dispose(); this.light.dispose(); for (const g of this.own) g.dispose(); this.shadowMaterial.dispose(); this.painter?.dispose(); this.geometry.dispose(); this.shadow.geometry.dispose(); this.skeleton.dispose(); }
}
/** What each limb ends in, and how thick its bone is. */
const MARROW = { upperarm: ['lowerarm', 0.013], lowerarm: ['hand', 0.012], thigh: ['calf', 0.018], calf: ['foot', 0.015], neck_01: ['head', 0.017] };
const ORDER = { clavicle: 0, upperarm: 1, lowerarm: 2, hand: 3, thigh: 1, calf: 2, foot: 3, neck_01: 1, head: 2 }, UP = new V3(0, 1, 0), FWD = new V3(0, 0, 1), T1 = new V3(), T2 = new V3(), T3 = new V3(), T4 = new V3(), T5 = new V3(), EYE = new THREE.Camera();
