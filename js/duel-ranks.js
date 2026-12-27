// From a recruit who does what he is told to a captain with fifteen men: ranks, honour, orders, and who stands where.
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** at: honour it takes. men: how many follow you. orders: what you may command. */
export const RANKS = [
  { name: 'Recruit', at: 0, men: 0, orders: [], line: 'You fight in the sergeant\'s squad. Stay by his banner.' },
  { name: 'Soldier', at: 100, men: 0, orders: [], line: 'They know your face now. The next step is a squad of your own.' },
  { name: 'Corporal', at: 250, men: 5, orders: ['follow', 'charge'], line: 'Five men follow you, and you can send them forward.' },
  { name: 'Sergeant', at: 500, men: 12, orders: ['follow', 'charge', 'hold'], line: 'A squad of twelve, and they will lock shields for you.' },
  { name: 'Captain', at: 1000, men: 15, orders: ['follow', 'charge', 'hold', 'archers'], line: 'Fifteen men, and the archers behind them wait for your sign.' },
];
export const ORDERS = {
  follow: { name: 'On me!', how: 'sword up', line: 'They form up around you', odds: 0.68 },
  charge: { name: 'Charge!', how: 'sword level', line: 'They run at whoever stands there', odds: 0.72 },
  hold: { name: 'Shield wall!', how: 'sword down', line: 'They lock shields here. Hardly anybody gets through', odds: 0.85 },
  archers: { name: 'Archers!', how: 'sword half up', line: 'A flight of arrows comes down there', odds: 0 },
};
export const rankOf = (honour) => RANKS.reduce((best, r, i) => (honour >= r.at ? i : best), 0);
/** Which order the sword means. y: how steeply it points, -1 down to 1 up. */
export function orderFrom(y, allowed) { const want = y > 0.80 ? 'follow' : y > 0.38 ? (allowed.includes('archers') ? 'archers' : y > 0.62 ? 'follow' : 'charge') : y < -0.42 ? 'hold' : 'charge'; return allowed.includes(want) ? want : allowed.includes('follow') ? (y > 0.38 ? 'follow' : 'charge') : null; }

/** What a battle has earned you: [[what, points], ...]. */
export function honour({ level = 0, kills = 0, captain = false, won = false, squad = 0, alive = 0, banner = 0, saved = 0, taken = 0 }) {
  const l = []; if (kills) l.push([`${kills} beaten by your own hand`, kills * (10 + 3 * level)]); if (captain) l.push(['Their captain', 40 + 15 * level]); if (squad) l.push([`${squad} beaten by your men`, squad * 4]); if (saved) l.push([`${saved} ${saved === 1 ? 'friend' : 'friends'} saved`, saved * 8]); if (taken) l.push([`${taken} ${taken === 1 ? 'banner' : 'banners'} taken`, taken * 25]); if (banner) l.push(['You stood by the banner', banner * 6]); if (won) l.push(['The field is yours', 60 + 20 * level]); if (won && alive) l.push([`${alive} of your men came home`, alive * 4]); return l;
}
/** Where n men stand around the one who leads them: [right, ahead] in metres, nobody within reach of his sword. */
export function slots(kind, n) {
  const l = []; if (kind === 'hold') { const front = Math.ceil(n * 0.6); for (let i = 0; i < n; i++) { const back = i >= front, k = back ? i - front : i, side = k % 2 ? 1 : -1, j = Math.floor(k / 2); l.push([side * (1.85 + j * 0.92 + (back ? 0.46 : 0)), back ? -0.55 : 0.75]); } return l; }
  const row = [[2.25, -0.4], [3.45, -0.9], [2.0, -2.3], [4.6, -1.5], [3.3, -2.8], [0.75, -3.1], [4.6, -3.4]]; for (let i = 0; i < n; i++) { const k = Math.floor(i / 2); if (k < row.length) l.push([(i % 2 ? 1 : -1) * row[k][0], row[k][1]]); else l.push([(i - 2 * row.length) * 1.2, -4.4]); } return l;
}
/** How likely one of yours wins. near: his leader is close enough to be seen. fresh: they have just charged. */
export const odds = (order, { level = 0, near = false, fresh = false } = {}) => clamp(ORDERS[order].odds + (near ? 0.08 : 0) + (fresh ? 0.08 : 0) - level * 0.045, 0.2, 0.92);
