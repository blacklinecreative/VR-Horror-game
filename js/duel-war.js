// The campaign: five battles, each of them a row of banners to be taken one after another, from the open plain into the citadel.
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** tier: which of the four opponents their best man is (duel-moves.js). up: how many of them come at you at the same time. twice: how often two strike at once. heal: what each one you beat gives back. grunt, elite, chief: how good they are, from a plain man-at-arms (0) to the full opponent of that kind (1).
 *  points: name, men who hold it, men who come to help them, and how long they try to win it back afterwards (seconds). */
export const CHAPTERS = [
  { name: 'The Great Plain', land: 'field', tier: 0, up: 2, twice: 0.35, heal: 12, grunt: [1, 0], elite: [1, 0.14], share: 0.2, chief: [1, 0.45], line: 'Two armies on open ground. Take the four banners between you and their camp.', win: 'The plain is yours. The road to the mountains is open.',
    points: [{ name: 'The Crossroads', men: 9, more: 8 }, { name: 'The Old Mill', men: 10, more: 10, back: 26 }, { name: 'The Standing Stones', men: 11, more: 12 }, { name: 'The Red Camp', men: 13, more: 14 }] },
  { name: 'The Frozen Pass', land: 'pass', tier: 1, up: 2, twice: 0.7, heal: 10, grunt: [1, 0.18], elite: [1, 0.44], share: 0.3, chief: [1, 0.95], line: 'Trained men hold the only way through the mountains.', win: 'You are through the mountains.',
    points: [{ name: 'The Watch Fires', men: 10, more: 10 }, { name: 'The Narrows', men: 11, more: 12, back: 22 }, { name: 'Their Camp', men: 13, more: 16 }] },
  { name: 'The Burning Village', land: 'village', tier: 2, up: 3, twice: 0.85, heal: 9, grunt: [1, 0.30], elite: [1, 0.64], share: 0.36, chief: [2, 0.9], line: 'They set it on fire so that you would find nothing. Fight your way through it, house by house.', win: 'The village is safe, what is left of it. From here you can see the city.',
    points: [{ name: 'The Well', men: 10, more: 10 }, { name: 'The Main Street', men: 11, more: 12, back: 24 }, { name: 'The Church', men: 13, more: 16 }] },
  { name: 'The Outskirts', land: 'siege', tier: 2, up: 3, twice: 0.9, heal: 8, grunt: [1, 0.36], elite: [1, 0.72], share: 0.4, chief: [3, 0.55], line: 'Farms, trenches and siege engines, and behind them the city wall with its broken gate.', win: 'The gate is yours. The city lies open.',
    points: [{ name: 'The Burnt Farm', men: 11, more: 10 }, { name: 'The Siege Lines', men: 12, more: 14, back: 26 }, { name: 'The Broken Gate', men: 14, more: 18 }] },
  { name: 'The City', land: 'city', tier: 3, up: 3, twice: 1, heal: 8, grunt: [1, 0.44], elite: [1, 0.80], share: 0.45, chief: [3, 0.92], line: 'Street by street up to the citadel. The Black Champion is waiting in its court.', win: 'The city has fallen, and the war with it. They will sing about you.',
    points: [{ name: 'The Market', men: 12, more: 14, back: 24 }, { name: 'The Cathedral Square', men: 13, more: 16 }, { name: 'The Citadel', men: 14, more: 20 }] },
];
/** How close to a banner one has to be to take it. */
export const RING = 6.5;

/** Who holds what. It only counts; who stands where is told to it. */
export class Front {
  /** from: the first banner that is not yours yet. */
  constructor(chapter, from = 0) { this.C = chapter; this.list = chapter.points.map((p, i) => ({ ...p, i, last: i === chapter.points.length - 1, mine: i < from, k: i < from ? 1 : 0, force: p.more })); this.i = clamp(from, 0, this.list.length - 1); this.back = 0; this.boss = false; }
  /** The banner that is being fought over. */
  get now() { return this.list[this.i]; }
  get won() { return this.list.every((p) => p.mine); }
  get held() { return this.list.filter((p) => p.mine).length; }
  /** you: do you stand in the ring? ours, theirs: how many men do. Returns what has happened: 'taken', 'rising', 'contested', or null. */
  step(dt, { you, ours = 0, theirs = 0 }) {
    this.back = Math.max(0, this.back - dt); const P = this.now; if (P.mine) return null; const was = P.k, pull = you ? 1 + 0.14 * Math.min(6, ours) - 0.24 * theirs : theirs ? -0.35 : 0, most = P.last && !this.boss ? 0.86 : 1; /* the last one does not come down as long as their best man stands */ P.pull = pull;
    P.k = clamp(P.k + dt * (pull > 0 ? pull / 15 : pull / 40), 0, Math.max(was > most ? was : 0, most)); if (P.k >= 1) { P.mine = true; this.i = Math.min(this.i + 1, this.list.length - 1); if (P.last) return 'taken'; this.back = P.back || 0; this.now.force += Math.round(P.force * 0.4); P.force = 0; return 'taken'; }
    return pull > 0.05 && P.k > was ? 'rising' : you && pull <= 0.05 ? 'contested' : null;
  }
  /** One of their reserves is sent. */
  draw(n = 1) { const m = Math.min(n, this.now.force); this.now.force -= m; return m; }
}
