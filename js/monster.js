// The patient and the hanging body: loads the sculpted poses and shows one at a time. Decides nothing itself.
import * as THREE from 'three';

const VERSION = '?v=1';

export class Monster {
  constructor(surfaces) {
    this.group = new THREE.Group(); this.group.visible = false; this.poses = {}; this.pose = null; this.failed = false;
    this.mats = { skin: surfaces.mats.skin, cloth: surfaces.mats.cloth };
    this.eyeMat = new THREE.MeshBasicMaterial({ color: 0xcfd8c8 }); this.eye = new THREE.SphereGeometry(0.0026, 6, 5);
    this.ready = this.load().catch((e) => { this.failed = true; console.error('The monster did not load:', e); });
  }

  async load() {
    const url = new URL(`../assets/monster.bin${VERSION}`, import.meta.url), get = async () => { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status}`); return r.arrayBuffer(); };
    const data = await get().catch(get), size = new DataView(data).getUint32(0, true), list = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, size)));
    for (const p of list) {
      const g = new THREE.Group(); g.visible = false;
      for (const { mat, verts, tris, at } of p.parts) {
        let o = 4 + size + at; const take = (T, n) => { const a = new T(data, o, n); o += a.byteLength; return a; };
        const pos = Float32Array.from(take(Int16Array, verts * 3), (v) => v / 10000);
        const uv = Float32Array.from(take(Int16Array, verts * 2), (v) => v / 4000), nor = take(Int8Array, verts * 4), col = take(Uint8Array, verts * 4), idx = take(Uint16Array, tris * 3), geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        geo.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(nor, 4), 3, 0, true)); geo.setAttribute('color', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(col, 4), 3, 0, true));
        geo.setIndex(new THREE.BufferAttribute(idx, 1)); geo.computeBoundingSphere();
        const m = new THREE.Mesh(geo, this.mats[mat]); m.castShadow = m.receiveShadow = true; g.add(m);
      }
      for (const e of p.eyes) { const m = new THREE.Mesh(this.eye, this.eyeMat); m.position.set(...e); g.add(m); }
      this.poses[p.name] = g; this.group.add(g);
    }
  }

  /** Stand at floor point p, looking along `dir`, in one of the still poses. `null` hides it. */
  show(pose, p, dir, y = 0) {
    const g = this.poses[pose]; this.pose = g ? pose : null; this.group.visible = !!g; if (!g) return;
    for (const [k, v] of Object.entries(this.poses)) v.visible = k === pose;
    this.group.position.set(p[0], y, p[1]); this.group.rotation.set(0, Math.atan2(dir[0], dir[1]), 0);
  }
  hide() { this.pose = null; this.group.visible = false; }
}
