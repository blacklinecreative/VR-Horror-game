// Words inside the headset: a short line low in view, or a page held up to read. Drawn on a canvas, always facing the player.
import * as THREE from 'three';
import { rng } from './geom.js';

export function wrap(g, text, width) {
  const out = []; for (const para of text.split('\n')) { let line = ''; for (const word of para.split(' ')) { const next = line ? `${line} ${word}` : word; if (line && g.measureText(next).width > width) { out.push(line); line = word; } else line = next; } out.push(line); } return out;
}

export class Card {
  constructor(w, h, px, ahead, drop, order) {
    this.cv = document.createElement('canvas'); this.cv.width = px; this.cv.height = Math.round(px * h / w); this.g = this.cv.getContext('2d'); this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, opacity: 0, fog: false, depthTest: false })); this.mesh.renderOrder = order; this.mesh.visible = false; this.ahead = ahead; this.drop = drop; this.dir = null; this.want = 0;
  }
  /** Follows the head slowly, so it can be looked at instead of sticking to the eyes. */
  follow(dt, head, look) {
    const m = this.mesh; m.material.opacity += (this.want - m.material.opacity) * Math.min(1, dt * 7); m.visible = m.material.opacity > 0.02; if (!m.visible) { this.dir = null; return; }
    const l = Math.hypot(look[0], look[2]); if (l > 0.3) { const d = [look[0] / l, look[2] / l]; this.dir = this.dir ? this.dir.map((v, i) => v + (d[i] - v) * Math.min(1, dt * 2.5)) : d; } if (!this.dir) return;
    const k = Math.hypot(...this.dir) || 1; m.position.set(head[0] + this.dir[0] / k * this.ahead, head[1] - this.drop, head[2] + this.dir[1] / k * this.ahead); m.lookAt(...head);
  }
}

export class Note {
  constructor() { this.line = new Card(0.62, 0.13, 1024, 1.15, 0.4, 885); this.sheet = new Card(0.36, 0.46, 768, 0.72, 0.13, 890); this.until = 0; this.reading = false; }
  get meshes() { return [this.line.mesh, this.sheet.mesh]; }

  /** One or two short lines, for a few seconds. */
  say(text, seconds, now, color = '#fff3d6') {
    const { g, cv } = this.line, W = cv.width, H = cv.height; g.clearRect(0, 0, W, H); g.font = '700 46px Figtree, system-ui, sans-serif'; const lines = wrap(g, text, W - 90), h = lines.length * 58 + 34, top = (H - h) / 2, w = Math.max(...lines.map((l) => g.measureText(l).width)) + 72;
    g.fillStyle = 'rgba(6,7,6,.78)'; g.beginPath(); g.roundRect((W - w) / 2, top, w, h, 26); g.fill(); g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; lines.forEach((l, i) => g.fillText(l, W / 2, top + 17 + 58 * i + 30)); this.line.tex.needsUpdate = true; this.until = now + seconds;
  }
  /** A page to read. The game waits until it is put away. */
  page(text, foot) {
    const { g, cv } = this.sheet, W = cv.width, H = cv.height, r = rng(text); g.clearRect(0, 0, W, H); g.fillStyle = '#c9bd9c'; g.beginPath(); g.roundRect(8, 8, W - 16, H - 16, 10); g.fill(); g.save(); g.clip();
    for (let i = 0; i < 60; i++) { const x = r() * W, y = r() * H, R = 30 + r() * 170, f = g.createRadialGradient(x, y, 0, x, y, R); f.addColorStop(0, `rgba(${90 + r() * 40},${60 + r() * 30},20,.10)`); f.addColorStop(1, 'rgba(90,60,20,0)'); g.fillStyle = f; g.fillRect(x - R, y - R, R * 2, R * 2); }
    for (let i = 0; i < 9; i++) { const x = r() < 0.5 ? r() * 90 : W - r() * 120, y = H * (0.55 + r() * 0.45), R = 8 + r() * 46, f = g.createRadialGradient(x, y, 0, x, y, R); f.addColorStop(0, 'rgba(92,8,4,.85)'); f.addColorStop(0.75, 'rgba(92,8,4,.6)'); f.addColorStop(1, 'rgba(92,8,4,0)'); g.fillStyle = f; g.fillRect(x - R, y - R, R * 2, R * 2); }
    g.strokeStyle = 'rgba(60,40,20,.25)'; g.lineWidth = 2; for (let y = 150; y < H - 80; y += 56) { g.beginPath(); g.moveTo(56, y); g.lineTo(W - 56, y); g.stroke(); } g.restore();
    const [head, ...body] = text.split('\n'); g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.fillStyle = '#231a10'; g.font = '46px "Special Elite", monospace'; g.fillText(head, 56, 104, W - 112); g.font = '40px "Special Elite", monospace';
    let y = 194; for (const para of body) { for (const l of wrap(g, para, W - 116)) { g.fillText(l, 58, y); y += 56; } y += 22; }
    g.fillStyle = 'rgba(35,26,16,.75)'; g.font = '700 30px Figtree, system-ui, sans-serif'; g.textAlign = 'center'; g.fillText(foot, W / 2, H - 42, W - 90); this.sheet.tex.needsUpdate = true; this.reading = true;
  }
  close() { this.reading = false; }
  update(dt, now, head, look, show) { this.line.want = show && !this.reading && now < this.until ? 1 : 0; this.sheet.want = show && this.reading ? 1 : 0; this.line.follow(dt, head, look); this.sheet.follow(dt, head, look); }
}
