// The hand-held menu: a canvas drawn onto a plane in VR, or shown as a normal page element on desktop.
import * as THREE from 'three';
import { doorOnRoom } from './house.js';

const W = 768, H = 1024, PAD = 28;
export const PANEL = { w: 0.33, h: 0.44 };

export class Panel {
  constructor() {
    this.canvas = document.createElement('canvas'); this.canvas.width = W; this.canvas.height = H;
    this.g = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.generateMipmaps = false; this.tex.minFilter = THREE.LinearFilter;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(PANEL.w, PANEL.h), new THREE.MeshBasicMaterial({ map: this.tex, side: THREE.DoubleSide, fog: false, transparent: true }));
    this.mesh.renderOrder = 1000; // after the passthrough veil, so the menu never fades
    this.hits = []; this.hover = -1;
  }

  /** Ray against the panel. Returns {point, button} or null. */
  cast(origin, dir) {
    if (!this.mesh.visible) return null;
    this.mesh.updateMatrixWorld();
    const inv = this.mesh.matrixWorld.clone().invert();
    const o = origin.clone().applyMatrix4(inv), d = dir.clone().transformDirection(inv);
    if (Math.abs(d.z) < 1e-5) return null;
    const t = -o.z / d.z;
    if (t < 0 || t > 1.5) return null;
    const p = o.addScaledVector(d, t);
    if (Math.abs(p.x) > PANEL.w / 2 || Math.abs(p.y) > PANEL.h / 2) return null;
    const button = this.at((p.x / PANEL.w + 0.5) * W, (0.5 - p.y / PANEL.h) * H);
    return { point: p.applyMatrix4(this.mesh.matrixWorld), button };
  }

  at(x, y) { return this.hits.findIndex((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h); }

  wrap(text, font, width) {
    this.g.font = font;
    const out = [];
    for (const para of text.split('\n')) {
      let line = '';
      for (const word of para.split(' ')) {
        const next = line ? `${line} ${word}` : word;
        if (line && this.g.measureText(next).width > width) { out.push(line); line = word; } else line = next;
      }
      out.push(line);
    }
    return out;
  }

  draw(model, numbered = false) {
    const { g } = this;
    this.model = model; this.numbered = numbered;
    g.textBaseline = 'middle'; g.textAlign = 'left';
    g.fillStyle = '#0c1210'; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#3c5a4c'; g.lineWidth = 6; g.strokeRect(3, 3, W - 6, H - 6);
    g.fillStyle = '#b9f5d3'; g.font = 'bold 46px system-ui, sans-serif'; g.fillText(model.title, PAD, 52, W - 2 * PAD);
    let y = 96;
    if (model.toast) {
      const lines = this.wrap(model.toast.text, 'bold 30px system-ui, sans-serif', W - 2 * PAD - 32), h = lines.length * 38 + 22;
      g.fillStyle = { ok: '#17492f', bad: '#6e1c1c', info: '#4d4112' }[model.toast.kind]; g.fillRect(PAD, y, W - 2 * PAD, h);
      g.fillStyle = '#fff'; lines.forEach((l, i) => g.fillText(l, PAD + 16, y + 31 + i * 38)); y += h + 12;
    }
    const lines = model.text ? this.wrap(model.text, '31px system-ui, sans-serif', W - 2 * PAD) : [];
    g.fillStyle = '#e4ebe7'; lines.forEach((l, i) => g.fillText(l, PAD, y + 24 + i * 40)); y += lines.length * 40 + 16;
    const n = model.buttons.length, one = n <= 3 || model.big, cols = one ? 1 : 2, rows = Math.ceil(n / cols), bh = one ? 96 : 80, gap = 12;
    const top = H - PAD - rows * (bh + gap) + gap;
    this.hits = model.buttons.map((b, i) => {
      const w = (W - 2 * PAD - (cols - 1) * gap) / cols;
      const r = { x: PAD + (i % cols) * (w + gap), y: top + Math.floor(i / cols) * (bh + gap), w, h: bh };
      const hot = i === this.hover;
      g.fillStyle = hot ? '#d8fff0' : b.kind === 'main' ? '#1f7a52' : b.kind === 'danger' ? '#7a2525' : '#26352e';
      g.fillRect(r.x, r.y, r.w, r.h);
      g.fillStyle = hot ? '#08130e' : '#fff'; g.font = 'bold 32px system-ui, sans-serif'; g.textAlign = 'center';
      g.fillText((numbered && i < 9 ? `${i + 1}. ` : '') + b.label, r.x + w / 2, r.y + bh / 2 + 2, w - 20);
      g.textAlign = 'left';
      return r;
    });
    if (model.map && top - y > 130) this.drawMap(model.map, PAD, y, W - 2 * PAD, top - y - 16);
    this.tex.needsUpdate = true;
  }

  drawMap({ house, refRoom, head, focus }, x, y, w, h) {
    const { g } = this;
    const pts = house.rooms.flatMap((r) => r.corners);
    if (!pts.length) return;
    g.fillStyle = '#060a08'; g.fillRect(x, y, w, h);
    const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    const s = Math.min((w - 90) / (x1 - x0 || 1), (h - 80) / (z1 - z0 || 1));
    const X = (p) => x + w / 2 + (p[0] - (x0 + x1) / 2) * s, Y = (p) => y + h / 2 + (p[1] - (z0 + z1) / 2) * s;
    const path = (poly) => { g.beginPath(); poly.forEach((p, i) => (i ? g.lineTo(X(p), Y(p)) : g.moveTo(X(p), Y(p)))); g.closePath(); };
    for (const r of house.rooms) {
      path(r.corners); g.fillStyle = r.id === focus ? '#1d3b2d' : '#122019'; g.fill(); g.strokeStyle = '#4dff9a'; g.lineWidth = 4; g.stroke();
    }
    for (const f of house.furniture) { path(f.points); g.fillStyle = '#66706b'; g.fill(); }
    for (const f of house.hazards) { path(f.points); g.fillStyle = 'rgba(255,50,50,.6)'; g.fill(); }
    for (const d of house.doorways) for (const id of d.rooms) {
      const r = house.rooms.find((k) => k.id === id), k = r && doorOnRoom(d, r);
      if (!k) continue;
      g.strokeStyle = d.rooms[1] ? '#35c8ff' : '#ffa030'; g.lineWidth = 9;
      g.beginPath(); g.moveTo(X(k.a), Y(k.a)); g.lineTo(X(k.b), Y(k.b)); g.stroke();
    }
    g.textAlign = 'center'; g.fillStyle = '#e8fff2'; g.font = '24px system-ui, sans-serif';
    for (const r of house.rooms) {
      const c = r.corners.reduce((a, p) => [a[0] + p[0] / r.corners.length, a[1] + p[1] / r.corners.length], [0, 0]);
      g.fillText(r.name, X(c), Y(c), 150);
    }
    if (refRoom) refRoom.ref.forEach((i, k) => {
      const p = refRoom.corners[i];
      g.fillStyle = '#ff6bf0'; g.beginPath(); g.arc(X(p), Y(p), 21, 0, 7); g.fill();
      g.fillStyle = '#000'; g.font = 'bold 30px system-ui, sans-serif'; g.fillText(k ? 'B' : 'A', X(p), Y(p) + 1);
    });
    if (head) {
      const a = head.dir, u = [-a[1], a[0]], p = head.p, k = 14 / s;
      g.fillStyle = '#ffe14d'; g.beginPath();
      for (const [f, l] of [[1.4, 0], [-1, 0.9], [-1, -0.9]]) { const q = [p[0] + (a[0] * f + u[0] * l) * k, p[1] + (a[1] * f + u[1] * l) * k]; g.lineTo(X(q), Y(q)); }
      g.fill();
    }
    g.textAlign = 'left';
  }
}
