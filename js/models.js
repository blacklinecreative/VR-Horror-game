// Loads the scanned models and surfaces (made by tools/bake_models.py and tools/bake_surfaces.py).
import * as THREE from 'three';

const V = 1, url = (file) => new URL(`../assets/${file}?v=${V}`, import.meta.url).href;
export async function grab(file, kind) {
  for (let i = 0; ; i++) { try { const r = await fetch(url(file)); if (!r.ok) throw new Error(`${file}: ${r.status}`); return await r[kind](); } catch (e) { if (i) throw e; } }
}

/** Pictures are decoded off the main thread and sent to the graphics chip one at a time. */
export async function texture(renderer, file, { color = true, repeat = false, sharp = 4 } = {}) {
  const t = new THREE.Texture(); t.flipY = false; t.anisotropy = sharp; if (color) t.colorSpace = THREE.SRGBColorSpace; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.image = await createImageBitmap(await grab(file, 'blob'), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); t.needsUpdate = true; renderer.initTexture(t); return t;
}

/** How far everything in a view is, from a picture that holds 1000 / metres: a whole number in red, the fraction in green. */
export async function distances(file) {
  const b = await createImageBitmap(await grab(file, 'blob'), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), { width: w, height: h } = b, c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0); b.close();
  const p = g.getImageData(0, 0, w, h).data, out = new Uint16Array(w * h); for (let i = 0; i < out.length; i++) out[i] = THREE.DataUtils.toHalfFloat((p[i * 4] * 256 + p[i * 4 + 1]) / 256); c.width = c.height = 1;
  const t = new THREE.DataTexture(out, w, h, THREE.RedFormat, THREE.HalfFloatType); t.wrapS = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

/** Reads a .bin file: { lo, size, parts: [{ geometry, ...header }] }. Positions are stored as 0 to 1 across the box. */
export function parse(buffer) {
  const n = new DataView(buffer).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, n))), at = 4 + n;
  for (const p of head.parts) {
    const g = new THREE.BufferGeometry(), raw = new Uint16Array(buffer, at + p.pos, p.n * 4), pos = new Float32Array(p.n * 3), uvs = new Uint16Array(buffer, at + p.uv, p.n * 2), uv = new Float32Array(p.n * 2);
    for (let i = 0; i < p.n; i++) { for (let k = 0; k < 3; k++) pos[i * 3 + k] = head.lo[k] + raw[i * 4 + k] / 65535 * head.size[k]; for (let k = 0; k < 2; k++) uv[i * 2 + k] = p.uv0[k] + uvs[i * 2 + k] / 65535 * p.uvs[k]; }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const nor = new Int8Array(buffer, at + p.nor, p.n * 4), nn = new Float32Array(p.n * 3); for (let i = 0; i < p.n; i++) for (let k = 0; k < 3; k++) nn[i * 3 + k] = nor[i * 4 + k] / 127; g.setAttribute('normal', new THREE.BufferAttribute(nn, 3));
    if (p.skin !== undefined) { g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(buffer, at + p.skin, p.n * 4), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(buffer, at + p.weight, p.n * 4), 4, true)); }
    if (p.col !== undefined) { const c = new Uint8Array(buffer, at + p.col, p.n), col = new Float32Array(p.n * 3); for (let i = 0; i < p.n * 3; i++) col[i] = c[Math.floor(i / 3)] / 255; g.setAttribute('color', new THREE.BufferAttribute(col, 3)); }
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(buffer, at + p.idx, p.i), 1)); p.geometry = g;
  }
  return head;
}

export class Library {
  constructor(renderer, lit) { this.renderer = renderer; this.lit = lit; this.models = new Map(); this.surfaces = new Map(); this.pictures = []; this.done = 0; this.total = 0; this.failed = []; this.queue = []; this.running = 0; }
  get loaded() { return this.done >= this.total; }
  get part() { return this.total ? this.done / this.total : 1; }
  task(run, name) { this.total++; return new Promise((ok) => { this.queue.push(async () => { try { ok(await run()); } catch (e) { this.failed.push(name); console.warn('Did not load:', name, e.message); ok(null); } this.done++; }); this.pump(); }); }
  pump() { while (this.running < 6 && this.queue.length) { this.running++; this.queue.shift()().finally(() => { this.running--; this.pump(); }); } }
  keep(t) { this.pictures.push(t); return t; }

  /** A wall, floor or cloth material that repeats. */
  surface(key, file, options = {}) {
    const m = this.lit.material({ map: this.lit.white, bumps: this.lit.flat, ...options }); m.uniforms.uTint.value.multiplyScalar(0.5); this.surfaces.set(key, m);
    this.task(async () => { const [c, n] = await Promise.all([texture(this.renderer, `surfaces/${file}_c.webp`, { repeat: true }), texture(this.renderer, `surfaces/${file}_n.webp`, { color: false, repeat: true })]); m.uniforms.map.value = this.keep(c); m.uniforms.bumps.value = this.keep(n); m.uniforms.uTint.value.set(...(options.tint || [1, 1, 1])); }, file); return m;
  }
  /** `options` apply to every part: gloss, tint, cutout, spell, probe... */
  model(name, options = {}, key = name) {
    const entry = { name, parts: [], size: [1, 1, 1], lo: [0, 0, 0], ready: false }; this.models.set(key, entry);
    entry.loading = this.task(async () => {
      const head = parse(await grab(`models/${name}.bin`, 'arrayBuffer'));
      const parts = await Promise.all(head.parts.map(async (p, i) => { const [c, n] = await Promise.all([texture(this.renderer, `models/${p.pic || `${name}_${i}`}_c.webp`), texture(this.renderer, `models/${p.pic || `${name}_${i}`}_n.webp`, { color: false })]); return { ...p, material: this.lit.material({ map: this.keep(c), bumps: this.keep(n), ...(p.cutout ? { cutout: true } : {}), ...(p.double ? { double: true } : {}), ...options }) }; }));
      Object.assign(entry, head, { parts, ready: true });
    }, name); return entry;
  }
  dispose() { for (const t of this.pictures) { t.image?.close?.(); t.dispose(); } for (const m of this.models.values()) for (const p of m.parts) p.geometry.dispose(); this.queue = []; this.models.clear(); }
}

/** A copy of a model with its own light in it. `shade(x, y, z, nx, ny, nz)` returns [r, g, b]. */
export function place(entry, { at = [0, 0, 0], turn = 0, scale = [1, 1, 1], pitch = 0, roll = 0 }, shade = null, swap = null) {
  const g = new THREE.Group(); g.position.set(...at); g.rotation.set(pitch, turn, roll, 'YXZ'); g.scale.set(...(Array.isArray(scale) ? scale : [scale, scale, scale])); g.updateMatrix(); const nm = new THREE.Matrix3().getNormalMatrix(g.matrix), a = new THREE.Vector3(), b = new THREE.Vector3();
  for (const p of entry.parts) {
    const geo = new THREE.BufferGeometry(), P = p.geometry.attributes.position, N = p.geometry.attributes.normal, col = new Float32Array(P.count * 3); for (const k of Object.keys(p.geometry.attributes)) geo.setAttribute(k, p.geometry.attributes[k]); geo.setIndex(p.geometry.index);
    if (shade) for (let i = 0; i < P.count; i++) { a.fromBufferAttribute(P, i).applyMatrix4(g.matrix); b.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); const c = shade(a.x, a.y, a.z, b.x, b.y, b.z); col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2]; } else col.fill(1);
    const own = p.geometry.attributes.color; if (own) for (let i = 0; i < col.length; i++) col[i] *= own.array[i];
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.boundingSphere = p.geometry.boundingSphere || (p.geometry.computeBoundingSphere(), p.geometry.boundingSphere); g.add(new THREE.Mesh(geo, swap ? swap(p.material, p) : p.material));
  }
  return g;
}
