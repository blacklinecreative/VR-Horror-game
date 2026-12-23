// Loads the photo-scanned surfaces (baked by tools/bake_textures.py) and builds the materials that use them.
import * as THREE from 'three';

export function rng(seed) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}

/** Cells of the 4 x 4 marks sheet. */
export const MARKS = { hand: 0, splatter: 1, tally: 2, help: 3, look: 4, paper: 5, hole: 6, keepout: 7, web: 8, pool: 9, scratch: 10, drag: 11, log: 12, mould: 13, sees: 14, drips: 15 };

const SURFACES = { // material name: [file, how shiny]
  'wall:ward': ['wall_ward', 0x262626], 'wall:corridor': ['wall_corridor', 0x262626], 'wall:operating': ['wall_operating', 0x303030],
  'wall:brick': ['wall_brick', 0x202020], 'wall:padded': ['wall_padded', 0x0c0c0c], 'wall:office': ['wall_office', 0x1c1c1c],
  'floor:ward': ['floor_ward', 0x2c2c2c], 'floor:corridor': ['floor_corridor', 0x2c2c2c], 'floor:operating': ['floor_operating', 0x2c2c2c],
  ceiling: ['ceiling', 0x181818], metal: ['metal', 0x4a4a4a], wood: ['wood', 0x1c1c1c], cloth: ['cloth', 0x080808], leather: ['leather', 0x2a2a2a],
};
/** Enamel room signs: 4 x 4 cells, two for each look. */
export const SIGNS = { ward: [0, 1], operating: [2, 3], corridor: [4, 5], morgue: [6, 7], boiler: [8, 9], cell: [10, 11], office: [12, 13], nursery: [14, 15] };
const SIGN_TEXT = ['WARD 3', 'WARD 11', 'SURGERY 2', 'THEATRE 5', 'WEST WING', 'LEVEL -2', 'MORGUE', 'COLD ROOM', 'BOILER', 'NO ENTRY', 'ISOLATION', 'CELL 217', 'DIRECTOR', 'RECORDS', 'CHILDREN', 'WARD 9'];
function signSheet() {
  const cv = document.createElement('canvas'), g = cv.getContext('2d'), r = rng('signs'); cv.width = 1024; cv.height = 512;
  SIGN_TEXT.forEach((t, i) => {
    const x = (i % 4) * 256, y = Math.floor(i / 4) * 128; g.save(); g.beginPath(); g.rect(x, y, 256, 128); g.clip();
    g.fillStyle = '#a7a38c'; g.fillRect(x, y, 256, 128); g.strokeStyle = '#26302c'; g.lineWidth = 6; g.strokeRect(x + 10, y + 10, 236, 108);
    g.fillStyle = '#1f2623'; g.font = 'bold 40px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x + 128, y + 66, 210);
    for (let k = 0; k < 26; k++) { const a = x + r() * 256, b = y + (r() < 0.6 ? (r() < 0.5 ? 0 : 128) : r() * 128), R = 6 + r() * 26, f = g.createRadialGradient(a, b, 0, a, b, R); f.addColorStop(0, `rgba(${60 + r() * 30},${28 + r() * 14},14,.85)`); f.addColorStop(1, 'rgba(60,30,14,0)'); g.fillStyle = f; g.fillRect(a - R, b - R, R * 2, R * 2); }
    g.restore();
  });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 2; return t;
}
const url = (file) => new URL(`../assets/${file}?v=5`, import.meta.url).href;

/** Decoded off the main thread and sent to the GPU one at a time, so loading never freezes the headset. */
async function fetchTexture(renderer, file, { color = true, repeat = true } = {}) {
  const t = new THREE.Texture(); t.flipY = false; t.anisotropy = repeat ? 4 : 2;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  const res = await fetch(url(file)); if (!res.ok) throw new Error(`${file}: ${res.status}`);
  t.image = await createImageBitmap(await res.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  t.needsUpdate = true; renderer.initTexture(t);
  return t;
}

/**
 * One texture holds bumps (red, green) and shine (blue). Tone mapping happens here instead of in the
 * renderer, so menus and wireframes keep their exact colours.
 */
function realistic(shader) {
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <specularmap_fragment>', `
      #ifdef USE_NORMALMAP
        vec3 surfaceTexel = texture2D( normalMap, vNormalMapUv ).xyz;
      #else
        vec3 surfaceTexel = vec3( 0.5, 0.5, 0.3 );
      #endif
      float specularStrength = surfaceTexel.z;`)
    .replace('#include <normal_fragment_maps>', `
      #ifdef USE_NORMALMAP
        vec3 mapN = vec3( surfaceTexel.xy * 2.0 - 1.0, 0.0 );
        mapN.z = sqrt( saturate( 1.0 - dot( mapN.xy, mapN.xy ) ) );
        mapN.xy *= normalScale;
        normal = normalize( tbn * mapN );
      #endif`)
    .replace('#include <lights_phong_fragment>', `#include <lights_phong_fragment>
      material.specularShininess = mix( 6.0, 120.0, surfaceTexel.z * surfaceTexel.z );`)
    .replace('#include <tonemapping_fragment>', `
      vec3 film = mix( vec3( dot( gl_FragColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) ), gl_FragColor.rgb, 0.8 ); // slightly washed-out, like old film
      gl_FragColor.rgb = saturate( ( film * ( 2.51 * film + 0.03 ) ) / ( film * ( 2.43 * film + 0.59 ) + 0.14 ) );`);
}

export class Surfaces {
  constructor(renderer) {
    this.done = 0; this.total = Object.keys(SURFACES).length * 2 + 2; this.failed = 0; this.bumps = {}; this.detail = 2; this.beam = null;
    const lit = (o) => { const m = new THREE.MeshPhongMaterial({ vertexColors: true, dithering: true, ...o }); m.onBeforeCompile = realistic; return m; };
    this.mats = Object.fromEntries(Object.entries(SURFACES).map(([k, [, specular]]) => [k, lit({ specular, color: 0x808080 })]));
    this.mats.marks = lit({ specular: 0x202020, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.mats.marks.visible = false; // until its picture has arrived
    this.mats.signs = lit({ specular: 0x303030, map: signSheet(), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    this.mats.shade = new THREE.MeshBasicMaterial({ color: 0x000000, vertexColors: true, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    this.mats.glow = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
    this.ready = this.load(renderer);
  }
  get loaded() { return this.done + this.failed >= this.total; }

  async load(renderer) {
    const jobs = [];
    for (const [k, [file]] of Object.entries(SURFACES)) {
      jobs.push([`${file}_c.jpg`, {}, (t) => { this.mats[k].map = t; this.mats[k].color.set(0xffffff); this.mats[k].needsUpdate = true; }]);
      jobs.push([`${file}_n.jpg`, { color: false }, (t) => { this.bumps[k] = t; this.apply(k); }]);
    }
    jobs.push(['marks.webp', { repeat: false }, (t) => { this.mats.marks.map = t; this.mats.marks.visible = true; this.mats.marks.needsUpdate = true; }]);
    jobs.push(['beam.jpg', { repeat: false }, (t) => { this.beam = t; }]);
    const next = async () => {
      for (let j; (j = jobs.shift());) {
        // A surface that fails twice stays plain grey; the game still works.
        try { j[2](await fetchTexture(renderer, j[0], j[1]).catch(() => fetchTexture(renderer, j[0], j[1]))); this.done++; }
        catch (e) { this.failed++; console.warn('Surface did not load:', e.message); }
      }
    };
    await Promise.all([next(), next(), next(), next()]);
  }

  apply(k) { const m = this.mats[k], t = this.detail > 0 ? this.bumps[k] ?? null : null; if (m.normalMap !== t) { m.normalMap = t; m.needsUpdate = true; } }
  setDetail(n) { this.detail = n; for (const k of Object.keys(SURFACES)) this.apply(k); }
}
