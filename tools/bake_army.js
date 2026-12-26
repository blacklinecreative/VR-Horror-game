// Records how the two armies of the battle move: the duel's own opponents fight each other, and every bone is written down.
// Runs in the page, with the duel loaded (?desktop=1&mode=duel). Returns { head, data: Int16Array } for assets/models/army.bin.
// One frame is a row of 1 + 2 * 24 dots: where he stands (x, z, sin and cos of the way he faces), then for each bone, the weapon and the shield a turn and a shift.
export async function record(G, THREE, { Foe, LEVELS, between }, fps = 15) {
  const V3 = THREE.Vector3, Q = THREE.Quaternion, UP = new V3(0, 1, 0), C = { ...G.C, on() {} }, rows = [], clips = {}, hz = 90, skip = Math.round(hz / fps), arr = (v) => [v.x, v.y, v.z];
  const level = { ...LEVELS[0], health: 1e6, most: 0.1, second: false, see: 0.13, block: 0.84, hands: [4.6, 17], read: 0.9, warn: 0, wind: 0.62, blow: 0.34, rest: 0.42, wait: [0.15, 0.6], combo: 0.6, chain: 3, step: 0.42, answer: 0.9, nerve: 0.7, wary: 0.3, poise: 3, tire: 9, shock: 0.1, cover: 0, size: 1 };
  const make = (id, at, yaw) => { const f = new Foe(C, level, id, at, yaw); f.greets = false; f.entering = 0; f.salute = 0; f.mostHealth = 1e6; return f; };
  const drop = (f) => { f.dispose(); };
  const seen = (f) => ({ p: [...f.at], head: arr(f.head), chest: [f.at[0], 1.35, f.at[1]], hip: [f.at[0], 1.0, f.at[1]], cut: f.swing, reach: f.W.reach, len: f.W.length, blade: { a: arr(f.grip), b: arr(f.tip), v: arr(f.tipV || new V3()) }, threat: null, open: false });
  const write = (f) => {
    const row = [f.at[0] / 4, f.at[1] / 4, Math.sin(f.yaw), Math.cos(f.yaw)], { p, q } = f.body.pose, put = (r, t) => row.push(r.x, r.y, r.z, r.w, t.x / 4, t.y / 4, t.z / 4, 0), back = new Q().setFromAxisAngle(UP, -f.yaw);
    f.body.bones.forEach((_, i) => put(q[i], p[i].clone().sub(f.body.data.rest[i].clone().applyQuaternion(q[i])))); for (const m of [f.weapon, f.shield]) m ? put(back.clone().multiply(m.quaternion), f.body.in(m.position.clone())) : put(new Q(), new V3(0, -3.9, 0)); rows.push(row);
  };
  const was = (f) => { f.was.grip.copy(f.grip); f.was.tip.copy(f.tip); };
  const bout = (name, wa, wb, seconds) => {
    const a = make(wa, [0, -1.12], 0), b = make(wb, [0, 1.12], Math.PI), all = [[], []]; let t = 0;
    const theirs = (f, o) => { if (f.strike?.phase !== 1 || f.struck) return; const q = between(arr(f.grip), arr(f.tip), arr(o.grip), arr(o.tip)), d = Math.hypot(q.x[0] - q.y[0], q.x[1] - q.y[1], q.x[2] - q.y[2]); if (d < 0.11) { f.blocked(0.7); if (o.brain.state === 'parry') o.brain.blocked(); o.shake([0, -0.2]); return; } const h = o.body.trace(f.was.tip, f.tip) || o.body.trace(f.was.grip.clone().lerp(f.was.tip, 0.7), f.grip.clone().lerp(f.tip, 0.7)); if (h) { f.stops(); o.flinch(f.tip.clone().sub(f.was.tip).normalize(), 0.24, h.name); } };
    for (let i = 0; i < hz * (seconds + 1.5); i++) { t += 1 / hz; for (const f of [a, b]) f.tipV = f.tip.clone().sub(f.was.tip).multiplyScalar(hz); const A = seen(a), B = seen(b), first = Math.floor(t / 1.7) % 2 === 0; was(a); was(b); a.update(1 / hz, { player: B, turn: first, crowd: 0, room: () => 0 }); b.update(1 / hz, { player: A, turn: !first, crowd: 0, room: () => 0 }); theirs(a, b); theirs(b, a); for (const f of [a, b]) f.body.solve?.(); if (t > 1.5 && i % skip === 0) for (const [k, f] of [a, b].entries()) { write(f); all[k].push(rows.pop()); } }
    for (const [k, L] of all.entries()) { clips[`${name}${'ab'[k]}`] = [rows.length, L.length]; rows.push(...L); } const hits = a.swing + b.swing; drop(a); drop(b); return hits;
  };
  const alone = (name, id, seconds, start, S = { player: { p: [0, 4.5], head: [0, 1.7, 4.5], chest: [0, 1.35, 4.5], hip: [0, 1, 4.5], reach: 1.2, len: 1.1, blade: null }, turn: false, crowd: 0, room: () => 0 }) => { const f = make(id, [0, 0], 0), from = rows.length; for (let i = 0; i < 40; i++) f.update(1 / hz, S); f.brain.style = { ...f.brain.style }; start?.(f, S); for (let i = 0; i < hz * seconds; i++) { was(f); f.update(1 / hz, S); if (i % skip === 0) write(f); } clips[name] = [from, rows.length - from]; drop(f); };
  const log = {}; for (const [n, a, b] of [['long', 'longsword', 'longsword'], ['board', 'sword', 'sword'], ['pike', 'spear', 'sword'], ['axe', 'axe', 'longsword']]) log[n] = bout(n, a, b, 9);
  for (const [n, id] of [['idleLong', 'longsword'], ['idleBoard', 'sword'], ['idlePike', 'spear']]) alone(n, id, 4);
  alone('fallBack', 'sword', 3.2, (f) => f.kill(new V3(0, 0, -1), 'fall')); alone('fallOn', 'longsword', 3.2, (f) => f.kill(new V3(0.3, 0, 1), 'fall'));
  for (const [n, id] of [['walkLong', 'longsword'], ['walkBoard', 'sword'], ['walkPike', 'spear']]) { const from = rows.length; alone(n, id, 5, null, { player: { p: [0, 30], head: [0, 1.7, 30], chest: [0, 1.35, 30], hip: [0, 1, 30], reach: 1.2, len: 1.1, blade: null }, turn: false, crowd: 0, room: () => 0 });
    // Which stretch joins up with itself? Then only that is kept, walking on the spot
    const L = rows.splice(from), far = (a, b) => a.reduce((s, x, i) => s + (i > 3 ? (x - b[i]) ** 2 : 0), 0); let best = null; for (let i = 15; i < L.length - 12; i++) for (let j = i + 10; j < Math.min(L.length, i + 32); j++) { const d = far(L[i], L[j]) + far(L[i + 1], L[j + 1] || L[j]); if (!best || d < best.d) best = { d, i, j }; } const pace = (L[best.j][1] - L[best.i][1]) * 4 / ((best.j - best.i) / fps), z0 = L[best.i][1], cut = L.slice(best.i, best.j); cut.forEach((r, i) => { r[1] -= z0 + pace / 4 * i / fps; }); rows.push(...cut); clips[n] = [from, cut.length, pace]; log[n] = best; }
  const wide = rows[0].length / 4, data = new Int16Array(rows.length * wide * 4); rows.forEach((r, i) => r.forEach((x, j) => { data[i * wide * 4 + j] = Math.round(Math.max(-1, Math.min(1, x)) * 32767); })); return { head: { fps, wide, rows: rows.length, clips }, data, log };
}
