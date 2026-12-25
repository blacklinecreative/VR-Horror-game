// The Siege: what comes through the portals, and the blessings that change how your magic works. Only numbers and words, so it can be tested.

/** max: how often it can be taken. */
export const BLESSINGS = [
  { id: 'might', name: 'Fierce fire', line: 'Your fire hits 30% harder', max: 4 },
  { id: 'split', name: 'Split flame', line: 'Every throw becomes one more fireball', max: 2 },
  { id: 'blast', name: 'Comet', line: 'Charged fire explodes and hits everything near', max: 3 },
  { id: 'quick', name: 'Quick hands', line: 'Fire charges much faster', max: 3 },
  { id: 'seek', name: 'Hungry fire', line: 'Your fire bends towards its target', max: 2 },
  { id: 'burn', name: 'Wildfire', line: 'Whatever you hit goes on burning', max: 3 },
  { id: 'chill', name: 'Winter touch', line: 'Whatever you hit slows down', max: 2 },
  { id: 'chain', name: 'Chain lightning', line: 'Hits jump to the next enemy', max: 3 },
  { id: 'fling', name: 'Giant grip', line: 'Thrown things hit twice as hard, and you can lift knights', max: 2 },
  { id: 'mirror', name: 'Mirror ward', line: 'Blocked shots fly back twice as strong', max: 2 },
  { id: 'ward', name: 'Deep ward', line: 'Your shield lasts much longer', max: 2 },
  { id: 'storm', name: 'Storm caller', line: 'Your storm fills up faster and lasts longer', max: 2 },
  { id: 'heart', name: 'Iron heart', line: 'One more heart, and all of them full again', max: 3 },
  { id: 'thirst', name: 'Warm light', line: 'Now and then a beaten enemy gives you a heart', max: 2 },
  { id: 'gold', name: 'Golden touch', line: 'Half as much gold again', max: 2 },
];

/** What all blessings together do. have: { id: how many }, extra: strength bought from the merchant. */
export function stats(have = {}, extra = 1) {
  const n = (k) => have[k] || 0; return { damage: extra * (1 + 0.3 * n('might')), balls: 1 + n('split'), blast: n('blast') ? 0.7 + 0.35 * n('blast') : 0, charge: 0.62 * 0.72 ** n('quick'), seek: 1 + 1.3 * n('seek'), burn: 0.7 * n('burn'), chill: n('chill') ? 0.75 - 0.2 * n('chill') : 1, chain: n('chain'), fling: 1 + n('fling'), lift: n('fling') > 0, mirror: 1 + n('mirror'), ward: 3.6 * (1 + 0.6 * n('ward')), storm: 1 + 0.5 * n('storm'), stormTime: 3.2 + n('storm'), hearts: n('heart'), thirst: 0.07 * n('thirst'), gold: 1 + 0.5 * n('gold') };
}
/** Three different ones to choose from. */
export function offer(have, random = Math.random, n = 3) { const left = BLESSINGS.filter((b) => (have[b.id] || 0) < b.max), out = []; while (out.length < n && left.length) out.push(left.splice(Math.floor(random() * left.length) % left.length, 1)[0]); return out; }

/** cost: how much of a wave it takes up, floor: walks on the ground. */
export const KINDS = { shade: { hp: 2.2, cost: 1, from: 1, points: 100, name: 'Shade' }, wisp: { hp: 0.5, cost: 0.4, from: 1, points: 40, name: 'Ember' }, knight: { hp: 5, cost: 2, from: 1, points: 250, floor: true, name: 'Hollow knight' }, guard: { hp: 5.5, cost: 2.6, from: 3, points: 350, floor: true, name: 'Shield bearer' }, wyvern: { hp: 4, cost: 2.4, from: 2, points: 300, name: 'Wyvern' } };
export const BOSSES = [{ id: 'colossus', name: 'The Colossus', hp: 42, points: 2500, floor: true }, { id: 'drake', name: 'The Night Wyrm', hp: 38, points: 2500 }, { id: 'king', name: 'The Grey King', hp: 44, points: 3000 }];
export const isBoss = (hall) => hall % 4 === 0;

/** The waves of one hall. hall: 1, 2, 3 …; area: of the room in square metres. Returns [[kind, …], …]. A small room never holds more than it has space for. */
export function waves(hall, area, random = Math.random) {
  const room = Math.max(2, Math.min(6, Math.round(area / 3.2))), heavy = area < 9 ? 1 : area < 18 ? 2 : 3; if (isBoss(hall)) return [[BOSSES[(hall / 4 - 1) % BOSSES.length].id]];
  const out = [], n = Math.min(5, 2 + Math.ceil((hall - 1) / 3)); for (let w = 0; w < n; w++) {
    let left = 2 + hall * 0.55 + w * 0.8; const list = [], big = () => list.filter((k) => KINDS[k].floor).length, wings = () => list.filter((k) => k === 'wyvern').length; if (hall === 1) { out.push([['shade', 'shade'], ['knight', 'wisp', 'wisp']][w] || ['shade']); continue; }
    while (left > 0.3 && list.length < room + 1) { const can = Object.keys(KINDS).filter((k) => KINDS[k].from <= hall && KINDS[k].cost <= left + 0.5 && !(KINDS[k].floor && big() >= heavy) && !(k === 'wyvern' && wings() >= 2) && !(k === 'wisp' && list.includes('wisp'))); if (!can.length) break; const k = can[Math.floor(random() * can.length) % can.length]; for (let i = 0; i < (k === 'wisp' ? 3 : 1); i++) { list.push(k); left -= KINDS[k].cost; } } out.push(list.length ? list : ['shade']);
  } return out;
}
/** How much stronger they get from hall to hall. */
export const tough = (hall) => 1 + 0.13 * (hall - 1);
/** Points for beating something while others fell just before. */
export const worth = (points, combo) => Math.round(points * (1 + 0.25 * Math.min(8, Math.max(0, combo - 1))) / 10) * 10;
export const purse = (score, gold = 1) => Math.round(score / 90 * gold);

/** Would a shot from there still be aimed at that? The best target near a line, for throwing. dir and from: [x, y, z]; list: [{ at: [x, y, z], r }]. wide: how far off it may be, in radians. */
export function pickOut(from, dir, list, wide = 0.26) { let best = null, least = Infinity; for (const o of list) { const v = o.at.map((x, i) => x - from[i]), L = Math.hypot(...v) || 1e-6, c = (v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2]) / L, a = Math.acos(Math.max(-1, Math.min(1, c))) - Math.atan((o.r || 0.2) / L); if (a > wide) continue; const s = Math.max(0, a) + L * 0.025; if (s < least) { least = s; best = o; } } return best; }
