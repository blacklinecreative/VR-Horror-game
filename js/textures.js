// Small textures painted in code: nothing to download, and about 15 MB of GPU memory in total.
import * as THREE from 'three';

export function rng(seed) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}

const S = 512;
function paint(seed, draw, w = S, h = S, repeat = true) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d'); draw(g, rng(seed), w, h);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
/** Soft blotches; drawn at both edges so the tile has no seam sideways. */
function blotches(g, r, n, colors, min, max, alpha, y0 = 0, y1 = S) {
  for (let i = 0; i < n; i++) {
    const x = r() * S, y = y0 + r() * (y1 - y0), R = min + r() * (max - min), c = colors[Math.floor(r() * colors.length)];
    for (const X of [x, x - S, x + S]) {
      if (X < -R || X > S + R) continue;
      const k = g.createRadialGradient(X, y, 0, X, y, R);
      k.addColorStop(0, `rgba(${c},${alpha})`); k.addColorStop(0.6, `rgba(${c},${alpha * 0.6})`); k.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = k; g.fillRect(X - R, y - R, R * 2, R * 2);
    }
  }
}
function grain(g, r, n, dark = 0.1) {
  for (let i = 0; i < n; i++) { g.fillStyle = r() < 0.6 ? `rgba(0,0,0,${r() * dark})` : `rgba(255,255,255,${r() * dark * 0.5})`; g.fillRect(r() * S, r() * S, 1 + r() * 3, 1 + r() * 3); }
}
function drips(g, r, n, color, from, len) {
  for (let i = 0; i < n; i++) {
    const x = r() * S, y = from + r() * 30, L = len * (0.3 + r()), w = 2 + r() * 7;
    const k = g.createLinearGradient(0, y, 0, y + L); k.addColorStop(0, `rgba(${color},${0.25 + r() * 0.3})`); k.addColorStop(1, `rgba(${color},0)`);
    g.fillStyle = k; g.fillRect(x, y, w, L);
  }
}
function cracks(g, r, n, color = 'rgba(15,15,12,.7)') {
  g.strokeStyle = color;
  for (let i = 0; i < n; i++) {
    let x = r() * S, y = r() * S, a = r() * 7; g.lineWidth = 0.8 + r() * 1.4; g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 14; k++) { a += (r() - 0.5) * 1.3; x += Math.cos(a) * 11; y += Math.sin(a) * 11; g.lineTo(x, y); }
    g.stroke();
  }
}
/** Flaked paint: ragged patches of bare plaster with a dark lower lip. */
function peeling(g, r, n, bare, y0, y1, max) {
  for (let i = 0; i < n; i++) {
    const x = 40 + r() * (S - 80), y = y0 + r() * (y1 - y0), R = 8 + r() * max, pts = [];
    for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2, d = R * (0.45 + r() * 0.75); pts.push([x + Math.cos(a) * d * 1.2, y + Math.sin(a) * d]); }
    const shape = (o) => { g.beginPath(); pts.forEach((p, k) => (k ? g.lineTo(p[0], p[1] + o) : g.moveTo(p[0], p[1] + o))); g.closePath(); g.fill(); };
    g.fillStyle = 'rgba(0,0,0,.55)'; shape(3); g.fillStyle = bare; shape(0);
  }
}

function paintedWall(upper, lower, rail) {
  return (g, r) => {
    const mid = S * 0.52; // wall textures stretch over the full wall height, top of canvas = ceiling
    g.fillStyle = upper; g.fillRect(0, 0, S, mid); g.fillStyle = lower; g.fillRect(0, mid, S, S - mid);
    blotches(g, r, 40, ['30,28,18', '70,60,36', '20,26,20'], 20, 110, 0.22);
    peeling(g, r, 16, '#777264', 10, mid, 34); peeling(g, r, 13, '#6a675c', mid + 10, S - 20, 26);
    g.fillStyle = rail; g.fillRect(0, mid - 5, S, 10); g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(0, mid + 5, S, 3);
    cracks(g, r, 10); drips(g, r, 26, '38,28,14', 0, 260); drips(g, r, 10, '20,20,14', mid, 160);
    blotches(g, r, 26, ['8,9,6'], 30, 90, 0.45, S - 40, S + 20); grain(g, r, 2600);
  };
}

export function makeTextures() {
  return {
    'wall:ward': paint('ward', paintedWall('#a3a28b', '#4f6a57', '#33443a')),
    'wall:corridor': paint('hall', paintedWall('#97917f', '#46535c', '#2c2a28')),
    'wall:operating': paint('or', (g, r) => {
      g.fillStyle = '#4d5450'; g.fillRect(0, 0, S, S);
      const n = 16, s = S / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        if (r() < 0.035) { g.fillStyle = '#3a352c'; g.fillRect(i * s, j * s, s, s); continue; }
        const v = 150 + r() * 32; g.fillStyle = `rgb(${v},${v + 6},${v - 4})`; g.fillRect(i * s + 1, j * s + 1, s - 2, s - 2);
        g.fillStyle = 'rgba(255,255,255,.13)'; g.fillRect(i * s + 2, j * s + 2, s - 4, 3);
      }
      blotches(g, r, 46, ['60,52,30', '30,34,26', '70,40,22'], 20, 90, 0.25); cracks(g, r, 12); drips(g, r, 30, '66,38,16', 0, 330);
      blotches(g, r, 22, ['10,10,7'], 30, 90, 0.5, S - 40, S + 20); grain(g, r, 1500);
    }),
    'floor:ward': paint('lino', (g, r) => {
      const n = 8, s = S / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const v = r() * 14; g.fillStyle = (i + j) % 2 ? `rgb(${110 + v},${106 + v},${88 + v})` : `rgb(${46 + v},${56 + v},${48 + v})`; g.fillRect(i * s, j * s, s, s); g.strokeStyle = 'rgba(0,0,0,.5)'; g.strokeRect(i * s, j * s, s, s); }
      blotches(g, r, 50, ['22,18,10', '50,40,22', '14,16,12'], 25, 120, 0.3); cracks(g, r, 14); grain(g, r, 4000, 0.2);
    }),
    'floor:operating': paint('orfloor', (g, r) => {
      const n = 16, s = S / n; g.fillStyle = '#2c302e'; g.fillRect(0, 0, S, S);
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const v = 100 + r() * 26; g.fillStyle = `rgb(${v},${v + 3},${v - 4})`; g.fillRect(i * s + 1.5, j * s + 1.5, s - 3, s - 3); }
      blotches(g, r, 44, ['30,24,14', '58,26,16', '18,20,16'], 25, 110, 0.32); cracks(g, r, 9); grain(g, r, 3000, 0.18);
    }),
    'floor:corridor': paint('concrete', (g, r) => {
      g.fillStyle = '#6b6961'; g.fillRect(0, 0, S, S);
      blotches(g, r, 90, ['30,28,22', '96,92,82', '16,17,15', '60,46,28'], 20, 130, 0.26); cracks(g, r, 20); grain(g, r, 6000, 0.22);
    }),
    ceiling: paint('ceiling', (g, r) => {
      const n = 4, s = S / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const v = 104 + r() * 20; g.fillStyle = r() < 0.07 ? '#15140f' : `rgb(${v},${v - 3},${v - 16})`; g.fillRect(i * s, j * s, s, s); g.strokeStyle = '#2c2a24'; g.lineWidth = 5; g.strokeRect(i * s, j * s, s, s); }
      for (let i = 0; i < 6; i++) { const x = 60 + r() * 390, y = 60 + r() * 390, R = 25 + r() * 45; g.strokeStyle = 'rgba(70,44,16,.45)'; g.lineWidth = 5; g.beginPath(); g.ellipse(x, y, R, R * 0.8, r(), 0, 7); g.stroke(); g.fillStyle = 'rgba(80,54,22,.25)'; g.fill(); }
      grain(g, r, 3000);
    }),
    metal: paint('metal', (g, r) => {
      g.fillStyle = '#8b918d'; g.fillRect(0, 0, S, S);
      for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},.05)`; g.fillRect(0, r() * S, S, 1); }
      blotches(g, r, 50, ['96,50,20', '70,36,16', '40,38,34'], 10, 70, 0.5); grain(g, r, 3000, 0.25);
    }),
    wood: paint('wood', (g, r) => {
      for (let p = 0; p < 4; p++) {
        const v = 78 + r() * 26, y = p * S / 4; g.fillStyle = `rgb(${v},${v * 0.76},${v * 0.54})`; g.fillRect(0, y, S, S / 4);
        for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(20,12,6,${r() * 0.3})`; g.fillRect(0, y + r() * S / 4, S, 1 + r() * 2); }
        g.fillStyle = 'rgba(0,0,0,.85)'; g.fillRect(0, y, S, 4);
      }
      blotches(g, r, 26, ['10,8,5', '30,34,26'], 20, 90, 0.35); grain(g, r, 2500, 0.2);
    }),
    cloth: paint('cloth', (g, r) => {
      g.fillStyle = '#a59c80'; g.fillRect(0, 0, S, S);
      for (let i = 0; i < S; i += 4) { g.fillStyle = 'rgba(0,0,0,.06)'; g.fillRect(i, 0, 2, S); g.fillRect(0, i, S, 2); }
      blotches(g, r, 40, ['80,60,26', '60,24,14', '40,40,28'], 14, 100, 0.34); grain(g, r, 3000, 0.18);
    }),
  };
}

// ---------- wall and floor marks: one 1024x512 sheet of eight 256 px cells ----------
export const MARKS = { hand: 0, splatter: 1, tally: 2, help: 3, look: 4, paper: 5, hole: 6, keepout: 7 };
export function makeMarks() {
  return paint('marks', (g, r) => {
    const cell = (i, f) => { g.save(); g.translate((i % 4) * 256, Math.floor(i / 4) * 256); g.beginPath(); g.rect(0, 0, 256, 256); g.clip(); f(); g.restore(); };
    const blood = () => `rgba(${62 + r() * 24},${8 + r() * 6},6,${0.75 + r() * 0.2})`;
    const dot = (x, y, R) => { g.beginPath(); g.ellipse(x, y, R, R * (0.7 + r() * 0.5), r() * 3, 0, 7); g.fill(); };
    const write = (lines, size, color, font = 'cursive') => {
      g.fillStyle = color; g.font = `bold ${size}px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      lines.forEach((l, i) => { g.save(); g.translate(128, 128 + (i - (lines.length - 1) / 2) * size * 1.05); g.rotate((r() - 0.5) * 0.14); g.fillText(l, 0, 0, 236); g.restore(); });
    };
    cell(0, () => {
      g.fillStyle = blood(); dot(128, 100, 34);
      for (const [x, y, a, L] of [[96, 74, -0.35, 44], [116, 62, -0.1, 54], [138, 62, 0.08, 52], [158, 74, 0.3, 42], [84, 112, -1.1, 34]]) { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.ellipse(0, -L / 2, 8, L / 2, 0, 0, 7); g.fill(); g.restore(); }
      for (let i = 0; i < 6; i++) { const x = 98 + r() * 62; const k = g.createLinearGradient(0, 110, 0, 250); k.addColorStop(0, 'rgba(66,10,6,.8)'); k.addColorStop(1, 'rgba(66,10,6,0)'); g.fillStyle = k; g.fillRect(x, 110, 5 + r() * 9, 60 + r() * 80); }
    });
    cell(1, () => { g.fillStyle = blood(); for (let i = 0; i < 70; i++) { const a = r() * 7, d = Math.pow(r(), 1.6) * 110; dot(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 2 + (1 - d / 110) * 20 * r()); } });
    cell(2, () => { g.strokeStyle = 'rgba(12,12,10,.85)'; g.lineWidth = 4; for (let row = 0; row < 3; row++) for (let k = 0; k < 4; k++) { const x = 24 + k * 56, y = 34 + row * 72; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(x + i * 10, y + r() * 6); g.lineTo(x + i * 10 + r() * 4, y + 44 + r() * 8); g.stroke(); } g.beginPath(); g.moveTo(x - 6, y + 38); g.lineTo(x + 40, y + 8); g.stroke(); } });
    cell(3, () => write(['HELP', 'US'], 92, 'rgba(70,10,7,.9)'));
    cell(4, () => write(["DON'T", 'LOOK', 'AWAY'], 70, 'rgba(14,13,11,.88)'));
    cell(5, () => {
      g.translate(128, 128); g.rotate(0.12); g.fillStyle = '#b3ab92'; g.fillRect(-82, -112, 164, 224); g.fillStyle = 'rgba(80,56,24,.35)'; dot(30, 50, 44);
      g.fillStyle = '#3a372f'; g.fillRect(-60, -94, 70, 9); for (let i = 0; i < 13; i++) g.fillRect(-62, -70 + i * 13, 70 + r() * 54, 3);
      g.fillStyle = '#4a463b'; g.fillRect(28, -96, 38, 46);
    });
    cell(6, () => { g.fillStyle = 'rgba(8,8,7,.96)'; g.beginPath(); for (let k = 0; k < 18; k++) { const a = k / 18 * 6.283, d = 50 + r() * 44; g.lineTo(128 + Math.cos(a) * d, 128 + Math.sin(a) * d); } g.fill(); g.strokeStyle = 'rgba(14,14,12,.8)'; g.lineWidth = 2; for (let k = 0; k < 9; k++) { let a = r() * 7, x = 128 + Math.cos(a) * 60, y = 128 + Math.sin(a) * 60; g.beginPath(); g.moveTo(x, y); for (let i = 0; i < 5; i++) { a += (r() - 0.5); x += Math.cos(a) * 13; y += Math.sin(a) * 13; g.lineTo(x, y); } g.stroke(); } });
    cell(7, () => { g.fillStyle = '#8d8465'; g.fillRect(12, 60, 232, 136); g.strokeStyle = '#5d1410'; g.lineWidth = 9; g.strokeRect(20, 68, 216, 120); write(['KEEP', 'OUT'], 54, '#5d1410', 'sans-serif'); g.fillStyle = 'rgba(40,24,8,.3)'; for (let i = 0; i < 20; i++) dot(20 + r() * 216, 66 + r() * 124, 3 + r() * 12); });
  }, 1024, 512, false);
}
