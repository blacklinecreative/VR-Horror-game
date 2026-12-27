// Loose cloth: a cape or a tabard is not part of the man. It hangs in front of him, gives way when something leans on it, and an edge
// or a point that is quick enough goes through, and then on to whatever is behind it.
import * as THREE from 'three';

const V3 = THREE.Vector3, UP = new V3(0, 1, 0), clamp = (x, a, b) => Math.max(a, Math.min(b, x)), R = Math.random, A = new V3(), B = new V3(), C = new V3();
export const FAR = 0.26; // so far it can be pushed before it slides off the blade

/** What a blade does to cloth that hangs free. There is nothing behind it to press against, so a slow or flat blade only moves it. */
export function parts({ kind, speed, align = 1, thrust = false }) { if (kind === 'blunt') return false; return thrust ? speed > 1.3 : speed * clamp(align, 0, 1) > 3.2; }

/** Once a frame for everybody whose cloth is within reach of the blade. */
export function sweep(G, f, dt) {
  const H = G.hero, b = f.body, S = f.sheet ||= { x: 0, v: 0, dir: new V3(0, 0, 1), at: new V3(), rips: [], t: -9 }; if (!b || f.gone || !b.hangs) return;
  for (const r of S.rips) if (r.gap < r.wide) { r.gap = Math.min(r.wide, r.gap + dt * 0.10); b.showRip(r); } if (S.rips.length > 8) S.rips.shift();
  // The spring: cloth that was pushed swings back, and a little past
  const ease = () => { if (S.press) return; S.v += (-S.x * 110 - S.v * 9) * dt; S.x += S.v * dt; if (Math.abs(S.x) + Math.abs(S.v) * 0.05 < 0.0015) S.x = S.v = 0; b.poke(S.at, S.dir, S.x); };
  if (!H.W || H.W.bow || !H.main?.ok || !H.b || !H.samples || H.form < 1 || Math.hypot(H.p.x - b.at.x, H.p.z - b.at.z) > H.W.length + 1.6 || H.stab?.f === f) { S.press = S.rip = null; return ease(); }
  const now = b.sheet(H.a, H.b); let hit = null; if (!(S.free > G.t)) for (const s of H.samples) { const old = A.copy(s.was).add(f.moved || C.set(0, 0, 0)); if (old.distanceToSquared(s.now) < 1e-8) continue; const c = b.sheet(old, s.now); if (!c || (hit && hit.c.t <= c.t)) continue; const solid = b.trace(old, s.now); if (solid && solid.t < c.t) continue; hit = { c, s }; }
  // Already through it: whatever way the blade goes on, the slit goes with it
  if (S.rip) { const c = now || hit?.c; if (c && c.piece === S.rip.piece && G.t - S.t < 0.14) { S.t = G.t; const d = S.rip.to.distanceTo(c.rest); if (d > 0.012) { grow(G, f, S, c, d); if (G.t > (S.heard || 0)) rustle(G, f, c.at, H.speed); } return ease(); } if (G.t - S.t >= 0.14) S.rip = null; }
  if (S.press) {
    const P = S.press, s = P.s, x = B.copy(s.now); b.in(x); const deep = x.sub(P.from).dot(S.dir); S.v = 0; const v = H.at(s.l), sp = v.length();
    if (parts({ kind: s.part.kind, speed: sp, align: edgeOn(H, v), thrust: isThrust(H, s, v, sp) })) { S.press = null; hit ||= { c: P.c, s }; } else if (deep <= 0.001 || deep > FAR || G.t - P.t > 3) { S.press = null; if (deep > FAR) S.free = G.t + 0.35; } else { S.x = deep; S.at.copy(x.copy(s.now)); b.in(S.at); b.poke(S.at.addScaledVector(S.dir, -deep), S.dir, deep); return; }
  }
  if (!hit) return ease(); const { c, s } = hit, v = H.at(s.l).addScaledVector(f.moved || C.set(0, 0, 0), -1 / Math.max(dt, 0.004)), sp = v.length(), thrust = isThrust(H, s, v, sp), local = b.in(c.at.clone().add(v)).sub(b.in(c.at.clone())).normalize();
  if (parts({ kind: s.part.kind, speed: sp, align: edgeOn(H, v), thrust })) {
    const along = thrust ? H.edge : v.clone().normalize(), r = b.rip(c.rest, b.dirRest(c.bone, along), c.into, thrust ? 0.020 : 0.012, 0.002); r.wide = thrust ? 0.005 : 0.006; r.piece = c.piece; r.from = c.rest.clone(); r.to = c.rest.clone(); r.thrust = thrust; S.rips.push(r); S.rip = r; S.t = G.t; S.at.copy(b.in(c.at.clone())); S.dir.copy(local); S.v = clamp(sp * 0.22, 0.4, 1.6);
    if (f.capeV !== undefined) f.capeV += clamp(sp * 0.12, 0, 0.9); rustle(G, f, c.at, sp); G.buzz(0.22, 45); if (!thrust) { H.swing.drag(0.94); if (sp > 5) for (let i = 0; i < 2; i++) G.gore.petal(c.at.clone().add(C.set((R() - 0.5) * 0.05, 0, (R() - 0.5) * 0.05)), b.material.uniforms.uCloth.value.toArray().map((x) => x * 0.55)); }
    const wet = H.weapon?.material.uniforms.uBlood?.value.x || 0; if (G.gore.blood && wet > 0.4) b.paint(3, c.rest, b.dirRest(c.bone, UP), b.dirRest(c.bone, c.n).negate(), b.dirRest(c.bone, new V3(0, -1, 0)), [0.035], 0, R() * 90); // it wipes the blade
  } else if (sp > 0.15) { S.press = { c, s, t: G.t, from: b.in(c.at.clone()) }; S.dir.copy(local); S.x = 0; if (G.t > (S.heard || 0)) { S.heard = G.t + 0.5; G.play('swish', c.at, { gain: 0.10, rate: 0.7 }); } G.buzz(0.08, 20); }
  ease();
}
const isThrust = (H, s, v, sp) => s.part.kind === 'point' && Math.abs(v.dot(H.dir)) > 0.6 * sp;
const edgeOn = (H, v) => { const n = A.copy(H.dir).cross(H.edge), l = v.length() || 1; return clamp(1.12 - Math.abs(n.dot(v)) / l * 1.1, 0, 1); };
function rustle(G, f, at, speed) { f.sheet.heard = G.t + 0.22; G.play('rip', at, { gain: clamp(0.28 + speed * 0.05, 0.3, 0.8), rate: 0.9 + R() * 0.25 }); }
function grow(G, f, S, c, d) {
  const r = S.rip; if (d > 0.35) { S.rip = null; return; } if (r.from.distanceTo(c.rest) > 0.30) { const n = f.body.rip(c.rest, c.rest.clone().sub(r.to), c.into, 0.012, r.gap); Object.assign(n, { wide: r.wide, piece: r.piece, from: r.to.clone(), to: c.rest.clone() }); S.rips.push(n); S.rip = n; }
  const q = S.rip; q.to.copy(c.rest); const way = q.to.clone().sub(q.from), l = way.length(); if (l > 0.02) { q.along.copy(way).divideScalar(l); q.rest.copy(q.from).addScaledVector(way, 0.5); q.long = l / 2 + 0.008; q.wide = clamp(0.004 + q.long * 0.10, 0.005, 0.019); } f.body.showRip(q); // the longer the slit, the further it falls open
}
