// Everything drawn in the house frame: wireframe, the points being mapped, and the solid preview.
import * as THREE from 'three';
import { doorOnRoom, furnitureParts, roomCenter, tableChairs, wallPieces } from './house.js';
import { dist } from './geom.js';

const COLORS = { wall: 0x4dff9a, door: 0x35c8ff, open: 0xffa030, furniture: 0xf2f2f2, hazard: 0xff3b3b, draft: 0xffe14d, ref: 0xff6bf0 };

/** Merges line segments into one mesh of thin bars: visible on Quest (GL lines are 1 px) and one draw call. */
function bars(segs) {
  const pos = [], col = [], idx = [], c = new THREE.Color();
  const d = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3();
  for (const { a, b, color, w = 0.012 } of segs) {
    A.fromArray(a); B.fromArray(b); d.subVectors(B, A);
    if (d.lengthSq() < 1e-8) continue;
    d.normalize();
    u.set(0, 1, 0); if (Math.abs(d.y) > 0.9) u.set(1, 0, 0);
    v.crossVectors(d, u).normalize().multiplyScalar(w / 2); u.crossVectors(v, d).normalize().multiplyScalar(w / 2);
    const base = pos.length / 3; c.set(color);
    for (const p of [A, B]) for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(p.x + u.x * i + v.x * j, p.y + u.y * i + v.y * j, p.z + u.z * i + v.z * j); col.push(c.r, c.g, c.b);
    }
    for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; idx.push(base + k, base + n, base + 4 + k, base + n, base + 4 + n, base + 4 + k); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

const loop = (pts, y, color, w) => pts.map((p, i) => {
  const q = pts[(i + 1) % pts.length];
  return { a: [p[0], y, p[1]], b: [q[0], y, q[1]], color, w };
});
const posts = (pts, y0, y1, color, w) => pts.map((p) => ({ a: [p[0], y0, p[1]], b: [p[0], y1, p[1]], color, w }));

function label(text, color = '#dfffee') {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 96;
  const g = cv.getContext('2d');
  g.font = 'bold 54px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 10; g.strokeStyle = '#000'; g.strokeText(text, 256, 48, 500); g.fillStyle = color; g.fillText(text, 256, 48, 500);
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, fog: false }));
  s.scale.set(0.8, 0.15, 1);
  return s;
}

function disposeAll(group) {
  group.traverse((o) => {
    if (o === group) return;
    if (!o.isSprite) o.geometry?.dispose(); // sprites share one geometry
    if (o.material) { o.material.map?.dispose(); o.material.dispose(); }
  });
  group.clear();
}

export class HouseView {
  constructor() {
    this.root = new THREE.Group();      // house frame; its matrix is the alignment
    this.wire = new THREE.Group();
    this.draft = new THREE.Group();
    this.root.add(this.wire, this.draft);
    this.rubber = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: COLORS.draft, fog: false }));
    this.rubber.visible = false;
    this.root.add(this.rubber);
  }

  setAlign(a) { this.root.position.set(a.x, a.y, a.z); this.root.rotation.set(0, a.yaw, 0); }

  buildWire(house, refRoom = null) {
    disposeAll(this.wire);
    const segs = [];
    for (const r of house.rooms) {
      for (const w of wallPieces(house, r)) for (const [a, b] of w.solid) segs.push({ a: [a[0], 0, a[1]], b: [b[0], 0, b[1]], color: COLORS.wall, w: 0.02 });
      segs.push(...loop(r.corners, r.height, COLORS.wall), ...posts(r.corners, 0, r.height, COLORS.wall));
      const t = label(r.name), c = roomCenter(r); t.position.set(c[0], 1.3, c[1]); this.wire.add(t);
    }
    for (const d of house.doorways) {
      const linked = d.rooms[0] && d.rooms[1], color = linked ? COLORS.door : COLORS.open;
      const sides = d.rooms.map((id) => house.rooms.find((r) => r.id === id)).filter(Boolean)
        .map((r) => doorOnRoom(d, r)).filter(Boolean);
      for (const s of sides) {
        segs.push(...posts([s.a, s.b], 0, d.height, color, 0.025),
          { a: [s.a[0], d.height, s.a[1]], b: [s.b[0], d.height, s.b[1]], color, w: 0.025 });
      }
    }
    for (const f of house.furniture) {
      const parts = furnitureParts(f), top = Math.max(...parts.map((k) => k.height));
      for (const k of parts) segs.push(...loop(k.points, k.height, COLORS.furniture, 0.015), ...loop(k.points, 0, COLORS.furniture, 0.008), ...posts(k.points, 0, k.height, COLORS.furniture, 0.008));
      for (const k of tableChairs(house, f)) segs.push(...loop(k.points, k.height, COLORS.furniture, 0.008), ...posts(k.points, 0, k.height, COLORS.furniture, 0.005));
      const m = f.points.reduce((s, p) => [s[0] + p[0] / f.points.length, s[1] + p[1] / f.points.length], [0, 0]);
      const t = label(f.type, '#ffffff'); t.position.set(m[0], top + 0.12, m[1]); t.scale.multiplyScalar(0.6); this.wire.add(t);
    }
    for (const f of house.hazards) {
      for (const y of [0.01, 0.6, 1.2]) segs.push(...loop(f.points, y, COLORS.hazard, 0.02));
      segs.push(...posts(f.points, 0, 1.2, COLORS.hazard, 0.02));
      const m = f.points.reduce((s, p) => [s[0] + p[0] / f.points.length, s[1] + p[1] / f.points.length], [0, 0]);
      const t = label(`! ${f.type}`, '#ff8080'); t.position.set(m[0], 1.35, m[1]); t.scale.multiplyScalar(0.6); this.wire.add(t);
    }
    if (refRoom) refRoom.ref.forEach((i, k) => {
      const p = refRoom.corners[i];
      segs.push({ a: [p[0], 0, p[1]], b: [p[0], 1.6, p[1]], color: COLORS.ref, w: 0.035 });
      const t = label(k ? 'B' : 'A', '#ffb0f8'); t.position.set(p[0], 1.75, p[1]); this.wire.add(t);
    });
    if (segs.length) this.wire.add(new THREE.Mesh(bars(segs), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })));
  }

  buildDraft(points, closed) {
    disposeAll(this.draft);
    const segs = [];
    points.forEach((p, i) => {
      if (i) segs.push({ a: points[i - 1], b: p, color: COLORS.draft, w: 0.02 });
      segs.push({ a: [p[0] - 0.03, p[1], p[2]], b: [p[0] + 0.03, p[1], p[2]], color: COLORS.draft, w: 0.03 },
        { a: p, b: [p[0], p[1] + 0.25, p[2]], color: COLORS.draft, w: 0.01 });
      const t = label(String(i + 1), '#ffe14d'); t.position.set(p[0], p[1] + 0.33, p[2]); this.draft.add(t);
    });
    if (closed && points.length > 2) segs.push({ a: points.at(-1), b: points[0], color: 0x887a30, w: 0.01 });
    if (segs.length) this.draft.add(new THREE.Mesh(bars(segs), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })));
  }

  setRubber(a, b) {
    const m = this.rubber;
    m.visible = !!(a && b);
    if (!m.visible) return;
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B);
    m.visible = L > 0.02;
    m.position.copy(A).lerp(B, 0.5); m.scale.set(0.01, 0.01, L || 1);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), B.sub(A).normalize());
  }

}

function gridTexture() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  g.fillStyle = '#c4c4c4'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.12})`; g.fillRect(Math.random() * 128, Math.random() * 128, 5, 5); }
  g.strokeStyle = '#6d6d6d'; g.lineWidth = 3; g.strokeRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** Plain solid rooms with 50 cm tiles, one mesh: the desktop test's pretend real house. */
export function solidHouse(house, palette = { wall: 0x5c6b62, floor: 0x4a4640, ceiling: 0x2c302e, furniture: 0x6b5a4c, hazard: 0x7a2020 }) {
  const pos = [], uv = [], col = [], c = new THREE.Color();
  const put = (pts, uvs, color, shade = 1) => {
    c.set(color).multiplyScalar(shade);
    for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...pts[i]); uv.push(uvs[i][0] * 2, uvs[i][1] * 2); col.push(c.r, c.g, c.b); }
  };
  const wall = (a, b, y0, y1, color) => {
    const L = dist(a, b), shade = 0.75 + 0.25 * Math.abs((b[0] - a[0]) / (L || 1));
    put([[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], [[0, y0], [L, y0], [L, y1], [0, y1]], color, shade);
  };
  const flat = (poly, y, color, shade = 1) => {
    c.set(color).multiplyScalar(shade);
    for (const tri of THREE.ShapeUtils.triangulateShape(poly.map((p) => new THREE.Vector2(p[0], p[1])), []))
      for (const i of tri) { pos.push(poly[i][0], y, poly[i][1]); uv.push(poly[i][0] * 2, poly[i][1] * 2); col.push(c.r, c.g, c.b); }
  };
  for (const r of house.rooms) {
    flat(r.corners, 0, palette.floor); flat(r.corners, r.height, palette.ceiling);
    for (const w of wallPieces(house, r)) {
      for (const [a, b] of w.solid) wall(a, b, 0, r.height, palette.wall);
      for (const o of w.openings) {
        if (r.height > o.door.height) wall(o.a, o.b, o.door.height, r.height, palette.wall);
        if (!o.door.rooms[1]) wall(o.a, o.b, 0, o.door.height, 0x54402c); // leads somewhere unmapped: shut door
      }
    }
  }
  for (const d of house.doorways) {
    const [p, q] = d.rooms.map((id) => house.rooms.find((r) => r.id === id)).map((r) => r && doorOnRoom(d, r));
    if (!p || !q) continue;
    const swap = dist(p.a, q.a) > dist(p.a, q.b), qa = swap ? q.b : q.a, qb = swap ? q.a : q.b;
    wall(p.a, qa, 0, d.height, palette.wall); wall(p.b, qb, 0, d.height, palette.wall);
    flat([p.a, p.b, qb, qa], 0.001, palette.floor); flat([p.a, p.b, qb, qa], d.height, palette.wall, 0.6);
  }
  const box = (pts, h, color) => {
    pts.forEach((p, i) => wall(p, pts[(i + 1) % pts.length], 0, h, color));
    flat(pts, h, color, 1.15);
  };
  for (const f of house.furniture) for (const k of furnitureParts(f)) box(k.points, k.height, palette.furniture);
  for (const f of house.hazards) box(f.points, house.rooms.find((r) => r.id === f.room)?.height || 2.4, palette.hazard);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return pos.length ? [new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: gridTexture(), vertexColors: true, side: THREE.DoubleSide }))] : [];
}

/**
 * Three.js always clears to transparent in an alpha-blend (passthrough) session, even with a
 * scene.background. This dome is what stops the real room showing wherever nothing else is drawn.
 */
export function blackoutDome() {
  const m = new THREE.Mesh(new THREE.SphereGeometry(40, 16, 10), new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide, depthWrite: false, fog: false }));
  m.renderOrder = -100; m.frustumCulled = false;
  return m;
}

/**
 * Fades the picture itself out, so passthrough shows through by `amount` (0 to 1). It multiplies colour
 * and alpha together, which is what the headset expects when it lays the picture over the cameras.
 */
export class Veil {
  constructor() {
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { amount: { value: 0 } }, transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'uniform float amount; void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, amount); }',
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 900;
  }
  set(amount) { this.mesh.visible = amount > 0.004; this.mesh.material.uniforms.amount.value = amount; }
}
