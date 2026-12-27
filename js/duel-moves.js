// The fighting itself, without any graphics so that it can be tested: weapons, guards, cuts, what a hit does, and how an opponent thinks.
// The fighter's own space: +z ahead, +y up, +x to the left. All lengths in metres, all times in seconds.

const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => add(a, b, -1), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(...a), unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k], clamp = (x, a, b) => Math.max(a, Math.min(b, x)), smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const vec = { add, sub, dot, len, unit, cross, mix, clamp, smooth };
/** Turns one direction into another along the shortest way. */
export function slerp(a, b, k) { const c = clamp(dot(a, b), -1, 1), t = Math.acos(c); if (t < 1e-3) return unit(mix(a, b, k)); if (t > 3.1) { const m = unit(cross(a, Math.abs(a[1]) < 0.8 ? [0, 1, 0] : [1, 0, 0])), s = unit(cross(m, a)); return k < 0.5 ? slerp(a, s, k * 2) : slerp(s, b, k * 2 - 1); } const s = Math.sin(t); return unit(add(a.map((x) => x * Math.sin((1 - k) * t) / s), b, Math.sin(k * t) / s)); }

/** from and to: distances from the grip along the weapon. kind: edge cuts, point stabs, blunt only bruises.
 *  swing: how quickly the head of the weapon follows the hand, one-handed and two-handed. heft: weight that lands in a blow. */
export const WEAPONS = {
  shard: { name: 'Titan blade', line: 'As long as you are tall, and light as air. Only enchanted plate can stop it.', length: 1.46, tail: 0.33, heft: 1.7, swing: [52, 66], hands: 2, gap: 0.2, parts: [{ from: 0.18, to: 1.38, kind: 'edge', deep: 1.35 }, { from: 1.38, to: 1.46, kind: 'point', deep: 1.35 }], parry: [0.04, 1.15], reach: 1.05 },
  sword: { name: 'Sword and shield', line: 'Quick, and the shield stops almost anything.', grip: [0, 0], length: 0.84, tail: 0.13, heft: 1.0, swing: [46, 50], hands: 1, shield: true, parts: [{ from: 0.12, to: 0.80, kind: 'edge' }, { from: 0.80, to: 0.84, kind: 'point' }], parry: [0.04, 0.6], reach: 0.70 },
  longsword: { name: 'Longsword', line: 'Two hands, long reach, cuts and stabs. Use the grip button on both hands.', length: 1.06, tail: 0.28, heft: 1.35, swing: [34, 52], hands: 2, gap: 0.19, parts: [{ from: 0.16, to: 1.01, kind: 'edge' }, { from: 1.01, to: 1.06, kind: 'point' }], parry: [0.04, 0.75], reach: 0.88 },
  greatsword: { name: 'Greatsword', line: 'As long as it looks. Slow to start and hard to stop.', length: 1.30, tail: 0.36, heft: 1.95, swing: [24, 42], hands: 2, gap: 0.24, parts: [{ from: 0.26, to: 1.24, kind: 'edge', deep: 1.15 }, { from: 1.24, to: 1.30, kind: 'point' }], parry: [0.04, 0.95], reach: 1.0 },
  axe: { name: 'Axe and shield', line: 'All its weight is at the end. It splits shields and plate.', grip: [0, 0], length: 0.74, tail: 0.16, heft: 1.45, swing: [34, 42], hands: 1, shield: true, parts: [{ from: 0.50, to: 0.72, kind: 'edge', deep: 1.2 }, { from: 0.1, to: 0.50, kind: 'blunt' }], parry: [0.04, 0.6], reach: 0.62 },
  mace: { name: 'Mace and shield', line: 'It does not cut. It breaks armour faster than anything else.', grip: [0, 0], length: 0.72, tail: 0.16, heft: 1.7, swing: [32, 40], hands: 1, shield: true, parts: [{ from: 0.52, to: 0.72, kind: 'blunt', deep: 1.7 }, { from: 0.1, to: 0.52, kind: 'blunt' }], parry: [0.04, 0.6], reach: 0.60 },
  spear: { name: 'Spear', line: 'Keeps him away. Stab with the point; the shaft can block.', length: 1.22, tail: 0.85, heft: 1.25, swing: [22, 42], hands: 2, gap: 0.55, lead: true, parts: [{ from: 1.0, to: 1.16, kind: 'edge', weak: 0.55 }, { from: 1.16, to: 1.22, kind: 'point' }, { from: 0.1, to: 0.98, kind: 'blunt' }], parry: [-0.6, 0.95], reach: 1.08 },
  halberd: { name: 'Halberd', line: 'Slow and heavy. A full swing caves armour in.', length: 1.24, tail: 0.75, heft: 2.5, swing: [14, 32], hands: 2, gap: 0.5, lead: true, parts: [{ from: 0.86, to: 1.06, kind: 'edge', deep: 1.25 }, { from: 1.12, to: 1.24, kind: 'point' }, { from: 0.1, to: 0.84, kind: 'blunt' }], parry: [-0.5, 0.82], reach: 0.98 },
  lance: { name: 'Lance', line: 'Very long and heavy. Tuck it under your arm and let him run onto it.', length: 2.0, tail: 0.8, heft: 3.0, swing: [10, 24], hands: 2, gap: 0.42, lead: true, parts: [{ from: 1.84, to: 2.0, kind: 'point', deep: 1.4 }, { from: 0.35, to: 1.82, kind: 'blunt' }], parry: [-0.5, 1.6], reach: 1.8 },
  bow: { name: 'Bow', line: 'Reach over your shoulder for an arrow, set it on the string, pull and let go.', length: 0.72, tail: 0.72, heft: 0.5, swing: [40, 40], hands: 2, bow: true, parts: [{ from: -0.6, to: 0.6, kind: 'blunt' }], parry: [-0.6, 0.6], reach: 6 },
};
export const ARROW = { length: 0.76, heft: 0.068, speed: 30, parts: [{ from: 0.72, to: 0.76, kind: 'point' }] };
/** Real plate is no use where there is none: neck, armpits, elbows, the backs of the knees. */
export const PLACES = { head: { worth: 2.4, name: 'head' }, neck_01: { worth: 3.2, name: 'neck' }, spine_03: { worth: 1.35, name: 'chest' }, spine_02: { worth: 1.3, name: 'belly' }, spine_01: { worth: 1.3, name: 'belly' }, pelvis: { worth: 1.1, name: 'hip' }, clavicle: { worth: 1.1, name: 'shoulder' }, upperarm: { worth: 0.85, name: 'upper arm', limb: 'arm', thick: 0.055 }, lowerarm: { worth: 0.75, name: 'forearm', limb: 'arm', thick: 0.042 }, hand: { worth: 0.6, name: 'hand', limb: 'arm', thick: 0.035 }, thigh: { worth: 0.95, name: 'thigh', limb: 'leg', thick: 0.085 }, calf: { worth: 0.8, name: 'shin', limb: 'leg', thick: 0.055 }, foot: { worth: 0.5, name: 'foot', limb: 'leg', thick: 0.045 } };
export const placeOf = (bone) => PLACES[bone] || PLACES[bone.replace(/_[lr]$/, '')] || PLACES.spine_03;
export const KIND = { SKIN: 0, CLOTH: 1, LEATHER: 2, MAIL: 3, PLATE: 4 };

/** What one blow does. speed: metres per second of the weapon against the body, straight into it. slide: along it.
 *  align: 1 when the edge (or the point) leads, 0 when it lands flat. wound: how badly this spot is already cracked, 0 to 1. */
export function blow({ heft, part, speed, slide = 0, align = 1, kind, bone, wound = 0, worn = 0, seconds = 0 }) {
  const place = placeOf(bone), hard = heft * speed * speed * 0.5, blunt = hard * (part.kind === 'blunt' ? part.deep || 1 : 0.55); let cut = 0, dent = 0, through = false;
  if (part.kind !== 'blunt') { const keen = align ** 2 * (part.deep || 1) * (part.weak || 1), power = part.kind === 'edge' ? hard * keen + Math.min(slide, 6) * 0.5 * align : heft * (speed * 3.5 + (speed > 12 ? speed * speed * 0.35 : 0)) * keen;
    const need = ([1.2, 2.6, 4, part.kind === 'point' ? 9 : 48, part.kind === 'point' ? 34 : 88][kind] ?? 3) * (bone === 'neck_01' && kind === KIND.MAIL ? 0.5 : 1) * (kind === KIND.MAIL ? 1 - 0.65 * worn : 1); /* rings that have burst hold nothing any more */ if (power > need) { cut = Math.min(1.4, (power - need) / 42); through = cut > 0.12; } }
  if (kind === KIND.PLATE) dent = clamp((blunt * (part.deep ? 1.5 : 1.2) - 1.2) / 26, 0, 1);
  const bruise = clamp((blunt - 2.5) / 30, 0, 1) * [1, 0.85, 0.85, 0.65, 0.42][kind]; let damage = (cut * 34 + bruise * 15) * place.worth; if (cut > 0 && wound > 0) damage *= 1 + 0.9 * wound; // a crack is the best place to hit again
  return { cut, dent, bruise, damage: Math.min(damage, 95), through, hard, stagger: clamp(blunt / 26 + cut * 0.5, 0, 1.5), sever: part.kind === 'edge' && !!place.limb && kind !== KIND.PLATE && cut * (place.limb === 'leg' ? 0.8 : 1) * (part.deep || 1) > (kind === KIND.MAIL ? 0.62 : 0.5) + place.thick * 2.2 - wound * 0.25, neck: part.kind === 'edge' && bone === 'neck_01' && kind !== KIND.PLATE && cut > 0.35, place: place.name };
}
/** Speed of a blade's edge meeting a body, sorted into "into it", "along it" and how well the edge leads. */
export function meet(velocity, normal, blade, edge, kind) { const v = len(velocity), d = v ? unit(velocity) : [0, 0, 0], into = Math.max(0, -dot(velocity, normal)); if (kind === 'point') return { speed: Math.max(0, dot(velocity, blade)), slide: 0, align: clamp(dot(d, blade), 0, 1) }; const flat = Math.abs(dot(d, cross(blade, edge))); return { speed: into * 0.7 + v * 0.3, slide: Math.abs(dot(velocity, blade)), align: clamp(1.12 - flat * 1.1, 0, 1) }; }

// ---------- enchanted plate ----------

/** Every piece of enchanted plate takes about three good blows: each one cracks it further, then it bursts and leaves that part bare. */
export const SECTIONS = { helm: 'Helm', chest: 'Breastplate', skirt: 'Belt plate', shoulder_l: 'Left shoulder', shoulder_r: 'Right shoulder', arm_l: 'Left arm', arm_r: 'Right arm', thigh_l: 'Left thigh', thigh_r: 'Right thigh', shin_l: 'Left shin', shin_r: 'Right shin' };
export function sectionOf(bone) { const s = bone.match(/_([lr])$/)?.[1], b = bone.replace(/_[lr]$/, ''); return { head: 'helm', neck_01: 'helm', spine_03: 'chest', spine_02: 'chest', spine_01: 'skirt', pelvis: 'skirt', clavicle: `shoulder_${s}`, upperarm: `shoulder_${s}`, lowerarm: `arm_${s}`, hand: `arm_${s}`, thigh: `thigh_${s}`, calf: `shin_${s}`, foot: `shin_${s}` }[b] || 'chest'; }
export class Plate {
  constructor(strength = 1) { this.of = strength; this.left = Object.fromEntries(Object.keys(SECTIONS).map((k) => [k, { helm: 1.7, chest: 3.2, skirt: 2.8 }[k] ? { helm: 1.7, chest: 3.2, skirt: 2.8 }[k] * strength : 2.5 * strength])); this.full = { ...this.left }; }
  has(bone) { return this.left[sectionOf(bone)] > 0; }
  /** hard: the weight of the blow (see blow()). Returns what became of the piece: 'none', 'scar', 'crack' or 'shatter'. */
  hit(bone, hard) { const k = sectionOf(bone); if (this.left[k] <= 0) return { section: k, state: 'none', left: 0 }; const cost = hard < 6 ? 0 : clamp(0.45 + hard / 90, 0.5, 1.35); if (!cost) return { section: k, state: 'glance', left: this.left[k] / this.full[k] }; this.left[k] = Math.max(0, this.left[k] - cost); if (this.left[k] < 0.12) this.left[k] = 0; const part = this.left[k] / this.full[k]; return { section: k, state: part === 0 ? 'shatter' : part < 0.70 ? 'crack' : 'scar', left: part }; }
  get broken() { return Object.values(this.left).filter((v) => v <= 0).length; }
  get whole() { return Object.keys(this.left).reduce((a, k) => a + this.left[k] / this.full[k], 0) / Object.keys(this.left).length; }
}

// ---------- guards and strikes ----------

/** Guards of the old fencing books. hand: where the main hand is, dir: where the weapon points, twist and lean: of the chest. */
export const GUARDS = {
  // hurt: thrown off balance, but the blade stays between him and you. one: what is left when only one arm is.
  hurt: { hand: [-0.25, 1.10, 0.30], dir: [0.24, 0.50, 0.83], twist: -0.30, lean: 0.17 }, one: { hand: [-0.24, 1.17, 0.38], dir: [0.20, 0.66, 0.72], twist: -0.55, lean: 0.12 }, oneHigh: { hand: [-0.32, 1.56, 0.10], dir: [0.04, 0.80, -0.55], twist: -0.45, lean: 0.08 },
  plough: { hand: [-0.16, 1.10, 0.36], dir: [0.16, 0.62, 0.77], twist: -0.35, lean: 0.10 }, roof: { hand: [-0.27, 1.52, 0.14], dir: [0.05, 0.86, -0.42], twist: -0.55, lean: 0.06 }, ox: { hand: [-0.24, 1.66, 0.20], dir: [0.22, -0.10, 0.96], twist: -0.5, lean: 0.10 }, fool: { hand: [-0.10, 0.98, 0.34], dir: [0.14, -0.48, 0.86], twist: -0.2, lean: 0.14 }, tail: { hand: [-0.34, 1.02, -0.04], dir: [-0.25, -0.45, -0.82], twist: -0.85, lean: 0.12 }, long: { hand: [-0.10, 1.22, 0.46], dir: [0.10, 0.40, 0.91], twist: -0.15, lean: 0.08 },
  roofLeft: { hand: [0.12, 1.50, 0.22], dir: [-0.10, 0.88, -0.36], twist: 0.40, lean: 0.06 }, ploughLeft: { hand: [0.06, 1.10, 0.38], dir: [-0.20, 0.64, 0.74], twist: 0.22, lean: 0.10 },
  shield: { hand: [-0.38, 1.13, 0.16], dir: [-0.02, 0.82, 0.46], twist: -0.34, lean: 0.13 }, high: { hand: [-0.36, 1.60, 0.02], dir: [-0.10, 0.84, -0.42], twist: -0.42, lean: 0.10 }, tuck: { hand: [-0.42, 1.16, 0.13], dir: [-0.20, 0.90, 0.26], twist: -0.22, lean: 0.17 }, pike: { hand: [-0.31, 1.12, 0.05], dir: [0.20, 0.16, 0.96], twist: -0.75, lean: 0.12 }, pikeHigh: { hand: [-0.35, 1.30, 0.06], dir: [0.18, -0.02, 0.98], twist: -0.75, lean: 0.08 }, bow: { hand: [0.12, 1.42, 0.55], dir: [0.0, 0.99, 0.05], twist: -1.0, lean: 0.0 },
};
/** Strikes. start: the wind-up. aim: which part is attacked. travel: which way the head of the weapon moves as it lands (+x is the fighter's left). */
export const STRIKES = {
  wrath: { name: 'Zornhau', start: { hand: [-0.4, 1.7, -0.06], dir: [-0.3, 0.8, -0.52], twist: -0.95, lean: -0.1 }, travel: [0.66, -0.72, 0.2], aim: 'head', end: { hand: [0.30, 0.98, 0.34], dir: [0.62, -0.42, 0.66], twist: 0.6, lean: 0.22 } },
  wrathLeft: { name: 'Zornhau, left', start: { hand: [0.28, 1.66, 0.08], dir: [0.52, 0.74, -0.42], twist: 0.8, lean: -0.08 }, travel: [-0.66, -0.72, 0.2], aim: 'head', end: { hand: [-0.36, 0.98, 0.32], dir: [-0.60, -0.42, 0.68], twist: -0.7, lean: 0.22 } },
  crown: { name: 'Scheitelhau', start: { hand: [-0.08, 1.92, 0.02], dir: [0.0, 0.8, -0.6], twist: -0.3, lean: -0.16 }, travel: [0.02, -0.98, 0.2], aim: 'crown', end: { hand: [-0.04, 0.92, 0.42], dir: [0.06, -0.55, 0.83], twist: 0.1, lean: 0.28 } },
  middle: { name: 'Mittelhau', start: { hand: [-0.48, 1.36, -0.08], dir: [-0.9, 0.3, -0.32], twist: -1.1, lean: -0.02 }, travel: [0.98, -0.08, 0.15], aim: 'ribs', end: { hand: [0.38, 1.18, 0.30], dir: [0.90, 0.02, 0.42], twist: 0.75, lean: 0.12 } },
  middleLeft: { name: 'Mittelhau, left', start: { hand: [0.32, 1.36, 0.06], dir: [0.92, 0.32, -0.22], twist: 0.98, lean: -0.02 }, travel: [-0.98, -0.08, 0.15], aim: 'ribs', end: { hand: [-0.42, 1.16, 0.26], dir: [-0.88, 0.0, 0.47], twist: -0.85, lean: 0.12 } },
  under: { name: 'Unterhau', start: { hand: [-0.44, 0.98, -0.04], dir: [-0.66, -0.46, -0.6], twist: -1.05, lean: 0.16 }, travel: [0.62, 0.74, 0.2], aim: 'arms', end: { hand: [0.24, 1.58, 0.34], dir: [0.58, 0.62, 0.52], twist: 0.5, lean: 0.0 } },
  underLeft: { name: 'Unterhau, left', start: { hand: [0.28, 0.98, 0.08], dir: [0.7, -0.48, -0.52], twist: 0.85, lean: 0.16 }, travel: [-0.62, 0.74, 0.2], aim: 'arms', end: { hand: [-0.36, 1.56, 0.32], dir: [-0.55, 0.62, 0.55], twist: -0.7, lean: 0.0 } },
  across: { name: 'Zwerchhau', start: { hand: [-0.32, 1.8, 0.06], dir: [-0.86, 0.38, -0.34], twist: -0.9, lean: -0.06 }, travel: [0.95, 0.10, 0.28], aim: 'temple', end: { hand: [0.20, 1.66, 0.40], dir: [0.88, 0.05, 0.47], twist: 0.6, lean: 0.06 } },
  leg: { name: 'Beinhau', start: { hand: [-0.44, 1.44, -0.04], dir: [-0.66, 0.68, -0.32], twist: -0.95, lean: 0.0 }, travel: [0.80, -0.58, 0.1], aim: 'thigh', end: { hand: [0.28, 0.86, 0.36], dir: [0.72, -0.55, 0.42], twist: 0.6, lean: 0.34 } },
  thrust: { name: 'Stich', thrust: true, start: { hand: [-0.3, 1.18, -0.08], dir: [0.14, 0.16, 0.97], twist: -0.95, lean: -0.02 }, aim: 'chest', end: { hand: [-0.14, 1.20, 0.30], dir: [0.10, 0.30, 0.95], twist: -0.2, lean: 0.12 } },
  thrustHigh: { name: 'Ochs', thrust: true, start: { hand: [-0.32, 1.72, -0.06], dir: [0.18, -0.06, 0.98], twist: -0.95, lean: -0.06 }, aim: 'head', end: { hand: [-0.16, 1.45, 0.32], dir: [0.10, 0.15, 0.98], twist: -0.2, lean: 0.12 } },
  thrustLow: { name: 'Alber', thrust: true, start: { hand: [-0.26, 1.02, 0.00], dir: [0.12, 0.02, 0.99], twist: -0.8, lean: 0.12 }, aim: 'thigh', end: { hand: [-0.14, 1.08, 0.30], dir: [0.10, 0.20, 0.97], twist: -0.2, lean: 0.16 } },
};
export const STYLES = {
  sword: { guards: ['shield', 'high'], strikes: ['wrath', 'crown', 'middle', 'wrathLeft', 'leg', 'thrust', 'under'], pace: 1 }, longsword: { guards: ['plough', 'roof', 'ploughLeft', 'ox', 'roofLeft', 'long'], strikes: ['wrath', 'wrathLeft', 'crown', 'middle', 'middleLeft', 'under', 'underLeft', 'across', 'leg', 'thrust', 'thrustHigh'], pace: 1.05 },
  shard: { guards: ['roof', 'plough', 'roofLeft', 'ploughLeft', 'ox', 'long'], strikes: ['wrath', 'wrathLeft', 'middle', 'middleLeft', 'across', 'under', 'underLeft', 'crown', 'leg', 'thrust', 'thrustHigh'], pace: 1.12 },
  greatsword: { guards: ['plough', 'roof', 'ploughLeft', 'roofLeft', 'long'], strikes: ['wrath', 'wrathLeft', 'middle', 'middleLeft', 'crown', 'under', 'underLeft', 'leg', 'thrust'], pace: 1.2 },
  axe: { guards: ['shield', 'high'], strikes: ['wrath', 'crown', 'middle', 'wrathLeft', 'leg'], pace: 1.08 }, mace: { guards: ['shield', 'high'], strikes: ['wrath', 'crown', 'middle', 'wrathLeft', 'leg'], pace: 1.12 },
  spear: { guards: ['pike', 'pikeHigh'], strikes: ['thrust', 'thrustHigh', 'thrustLow', 'wrath'], pace: 0.95 }, halberd: { guards: ['pike', 'roof'], strikes: ['crown', 'wrath', 'thrust', 'leg', 'thrustHigh'], pace: 1.3 }, lance: { guards: ['pike'], strikes: ['thrust', 'thrustHigh', 'thrustLow'], pace: 1.25 }, bow: { guards: ['bow'], strikes: [], pace: 1 },
};

/** Holds of a long shaft against a blow: the butt always stays outside his right hip or well in front of him. */
export const STAVES = {
  staff: { dir: [0.34, 0.84, 0.42], hand: [[-0.34, 1.02, 0.42], [0.10, 1.26, 0.54]], fit: [0.7, 1.8], low: 0, one: 1 }, cross: { dir: [0.92, 0.26, 0.28], hand: [[-0.38, 1.26, 0.38], [-0.12, 1.62, 0.52]], fit: [1.3, 2.1], low: 0, one: 1 },
  side: { dir: [0.24, 0.24, 0.94], hand: [[-0.42, 1.0, 0.20], [-0.27, 1.34, 0.44]], fit: [0.85, 1.6], low: 0, one: 1 }, low: { dir: [0.34, -0.44, 0.83], hand: [[-0.42, 0.98, 0.22], [-0.27, 1.20, 0.46]], fit: [0.2, 1.05], low: 0.10, one: 1 },
};
/** What each strike goes for, against where the other one's head and body are. `t`: { head, chest, hip, side } in the attacker's space; side points to their left. */
export function target(aim, t, travel = [0, -1, 0]) { const s = travel[0] > 0 ? -1 : 1, lat = (k) => add([0, 0, 0], [s, 0, 0], k); return { head: add(t.head, lat(0.06)), crown: add(t.head, [0, 0.08, 0]), temple: add(t.head, lat(0.08)), ribs: add(mix(t.chest, t.hip, 0.4), lat(0.13)), arms: add(mix(t.chest, t.hip, 0.35), add(lat(0.22), [0, 0, -0.14])), thigh: add(t.hip, add(lat(0.13), [0, -0.30, 0])), chest: t.chest }[aim] || t.chest; }

/** A curve through points at given moments, with a given speed in each. */
const curve = (p0, m0, p1, m1, T, u) => { const a = u * u, b = a * u, k0 = 2 * b - 3 * a + 1, k1 = (b - 2 * a + u) * T, k2 = 3 * a - 2 * b, k3 = (b - a) * T; return p0.map((x, i) => x * k0 + m0[i] * k1 + p1[i] * k2 + m1[i] * k3); };
const NONE = { hand: [0, 0, 0], dir: [0, 0, 0], twist: 0, lean: 0 };

/** One strike as a path through the air: from where the weapon is, back into the wind-up, round over the side it comes from, through
 *  the target and out at the other end. The speed never drops to nothing on the way. at(s) returns { hand, dir, edge, twist, lean, phase }.
 *  from: { hand, dir, edge, twist, lean }, vel: how fast each of these is moving when the strike begins. */
export class Strike {
  constructor(id, weapon, from, goal, times, vel = NONE) { const S = STRIKES[id]; this.id = id; this.S = S; this.w = weapon; this.t = times; this.from = { edge: [0, -0.3, 1], ...from }; this.vel = vel; this.goal = goal; this.total = times[0] + times[1] + times[2]; const d = unit(from.dir), e = add(this.from.edge, d, -dot(this.from.edge, d)); this.flat0 = unit(cross(d, len(e) > 0.05 ? unit(e) : [d[1], d[2], d[0]])); this.aimAt(goal); }
  aimAt(goal) {
    const { S, w } = this; this.goal = goal; const shoulder = [-0.16, 1.48, 0.06], out = sub(goal, shoulder);
    if (S.thrust) { const d = unit(sub(goal, [w.lead ? (goal[1] > 1.4 ? -0.36 : -0.30) : -0.14, clamp(goal[1], 1.0, 1.5), 0.05])), hand = sub(goal, d.map((x) => x * (w.length - 0.06))), off = sub(hand, shoulder), L = len(off); this.hit = { hand: L > 0.62 ? add(shoulder, unit(off), 0.62) : hand, dir: d }; this.edge = [0, -1, 0]; this.flat = unit(cross(d, this.edge)); return this.plan(); }
    // The head of the weapon trails the hand a little as it lands, and the hand sits behind the line of the cut
    const v = unit(S.travel), sweet = w.length * (w.heft > 2 ? 0.93 : 0.84), flat = unit([out[0], out[1] * 0.75, out[2]]); let d = unit(add(add(flat, v, -0.30), [0, 0.10, 0])); let hand = sub(goal, d.map((x) => x * sweet)); const off = sub(hand, shoulder), L = len(off); if (L > 0.60) hand = add(shoulder, unit(off), 0.60); if (hand[2] < 0.24) { hand[2] = 0.24; d = unit(sub(goal, hand)); }
    this.hit = { hand, dir: d }; this.edge = unit(add(v, d, -dot(v, d))); if (dot(this.edge, knuckles(hand, d, S.end.twist * 0.55)) < -0.1) this.edge = this.edge.map((x) => -x); /* both edges are sharp: he uses the one that leaves his wrist straight */ this.flat = unit(cross(d, this.edge)); this.plan();
  }
  /** Lays out the points it goes through, and how fast. */
  plan() {
    const { hit, from, w } = this, [a, b, c] = this.t, side = (g) => ({ ...g, hand: [Math.min(g.hand[0], g.hand[1] > 1.4 ? -0.36 : -0.30), g.hand[1], g.hand[2]] }), S = /* with a shield on the other arm nobody lets his cut run all the way round */ w.shield && !this.S.thrust ? { ...this.S, end: { ...this.S.end, hand: mix(this.S.end.hand, hit.hand, 0.42), dir: slerp(unit(this.S.end.dir), hit.dir, 0.42), twist: this.S.end.twist * 0.72 } } : !w.lead ? this.S : this.S.thrust ? { ...this.S, start: side(this.S.start), end: side(this.S.end) } : { ...this.S, end: { ...this.S.end, hand: add(mix(hit.hand, this.S.end.hand, 0.5), [0, 0, 0.08]), dir: unit(mix(hit.dir, this.S.end.dir, 0.45)) } }, /* the butt of a long shaft goes past his hip, and he stops it before it turns into his belly */ free = (g) => ({ ...g, ...clear(this.w, g.hand, unit(g.dir), solid(g), 0.02) }), pose = (g) => [...g.hand, ...unit(g.dir), g.twist, g.lean], tw = S.thrust ? 0.25 : S.end.twist * 0.55, K = [[0, pose(from)], [a, pose(free(S.start))]];
    if (!S.thrust) { const h = add(mix(S.start.hand, hit.hand, 0.46), unit(S.travel), -0.05); K.push([a + b * 0.56, pose(free({ hand: h, dir: this.via(), twist: S.start.twist + (tw - S.start.twist) * 0.62, lean: S.start.lean + (0.2 - S.start.lean) * 0.5 }))]); }
    K.push([a + b, pose({ hand: hit.hand, dir: hit.dir, twist: tw, lean: 0.2 })], [a + b + c, pose(free(S.end))]); const last = K[K.length - 1];
    // Where the weapon has to turn a long way round, it goes round the outside
    for (let i = K.length - 2; i >= 0; i--) { const A = K[i], B = K[i + 1], d0 = A[1].slice(3, 6), d1 = B[1].slice(3, 6); if (dot(d0, d1) > 0.1) continue; const m = A[1].map((x, k) => (x + B[1][k]) / 2), side = Math.sign(i ? A[1][0] : B[1][0]) || -1, d = unit(add(slerp(d0, d1, 0.5), [side * 0.55, 0.30, 0])); m.splice(3, 3, ...d); K.splice(i + 1, 0, [(A[0] + B[0]) / 2, m]); }
    const slope = (i) => K[i + 1][1].map((x, k) => (x - K[i][1][k]) / (K[i + 1][0] - K[i][0])), M = K.map((k, i) => { if (i === 0) return slope(0).map((x) => x * 0.12); if (k === last) return slope(i - 1).map((x) => x * 0.38); const A = slope(i - 1), B = slope(i), t0 = k[0] - K[i - 1][0], t1 = K[i + 1][0] - k[0];
      if (Math.abs(k[0] - a) < 1e-6) { // over the top: slow, but moving, in a small loop to the outside, as an arm does when it turns back
        const v = A.map((x, n) => x * 0.16 + B[n] * (S.thrust ? 0.16 : 0.24)), d = k[1].slice(3, 6), out = [Math.sign(k[1][0]) || -1, -0.35, 0]; let L = unit(cross(d, B.slice(3, 6))); if (dot(L, out) < 0) L = L.map((x) => -x); for (const n of [0, 1, 2]) { v[3 + n] += L[n] * (S.thrust ? 0.45 : 1.15); v[n] += L[n] * 0.16; } return v; }
      if (S.thrust && Math.abs(k[0] - a - b) < 1e-6) return A.map((x) => x * 0.9); return A.map((x, n) => (x * t1 + B[n] * t0) / (t0 + t1)); });
    this.K = K; this.M = M;
  }
  /** Seconds from the start; phase: 0 wind-up, 1 blow, 2 follow-through. */
  at(s) {
    const { K, M, vel } = this, [a, b] = this.t, last = K[K.length - 1][0], x = clamp(s, 0, last); let i = 0; while (i < K.length - 2 && x >= K[i + 1][0]) i++; const T = K[i + 1][0] - K[i][0], p = curve(K[i][1], M[i], K[i + 1][1], M[i + 1], T, (x - K[i][0]) / T), go = x * Math.exp(-x * 9), dir = unit(add([p[3], p[4], p[5]], vel.dir, go)); // what was moving when it began runs out by itself
    // The flat of the blade turns with the wrist during the wind-up; from then on the edge leads all the way round
    let f = slerp(this.flat0, this.flat, smooth(x / (a * 0.92))); f = add(f, dir, -dot(f, dir)); const edge = len(f) > 0.05 ? cross(unit(f), dir) : this.edge; return { hand: add([p[0], p[1], p[2]], vel.hand, go), dir, edge, twist: p[6] + vel.twist * go, lean: p[7] + vel.lean * go, phase: s < a ? 0 : s < a + b ? 1 : 2 };
  }
  /** Halfway through a cut the weapon stands out to the side it comes from, so it travels in an arc and not straight through the fighter. */
  via() { const v = unit(this.S.travel), d = this.hit.dir; return unit(add(add([0, 0.25, 0], v, -1), d, 0.35)); }
}
/** Which strikes flow on from the end of another: a cut that ends on the left goes on from the left. */
export function after(id, all) { const x = STRIKES[id]?.end.hand[0] || 0, y = STRIKES[id]?.end.hand[1] || 1.2, l = all.filter((k) => k !== id && len(sub(STRIKES[k].start.hand, [x, y + (y < 1.05 ? 0.25 : 0), 0.05])) < 0.58); return l.length ? l : all.filter((k) => k !== id); }

// ---------- the opponent's mind ----------

/** Who wears enchanted plate, for each level. */
export const TITANS = [
  { name: 'The Young Lord', plate: 0.8, blade: 1, look: { cloth: [0.17, 0.19, 0.25], steel: [0.58, 0.65, 0.78], trim: [0.75, 0.78, 0.85], glow: [0.45, 0.75, 1] } }, { name: 'The Veteran', plate: 1.6, blade: 5, look: { cloth: [0.07, 0.15, 0.10], steel: [0.30, 0.52, 0.41], trim: [0.85, 0.62, 0.28], glow: [0.5, 1, 0.75] } },
  { name: 'The Iron King', plate: 1.9, blade: 0, look: { cloth: [0.05, 0.07, 0.22], steel: [0.22, 0.33, 0.68], trim: [1, 0.74, 0.32], glow: [0.40, 0.70, 1] } }, { name: 'The Black Titan', plate: 2.3, blade: 2, look: { cloth: [0.30, 0.022, 0.03], steel: [0.24, 0.225, 0.25], trim: [0.95, 0.30, 0.16], glow: [1, 0.28, 0.16] } },
];
/** most: the most one blow can take from him. steel: how strong his armour is; it comes off piece by piece. A head or a limb only comes off where no armour is left,
 *  and only when he is worn down to `maim` of his strength, or after `limb` deep cuts in the same place. second: at half strength he draws another weapon.
 *  nerve: how often he goes through with his own blow while yours is on its way. poise: how much he takes before it throws him off. bite: what one of his blows costs you.
 *  wary: how often he breaks off his own wind-up to guard himself when yours would land first, and answers after it instead. */
export const LEVELS = [
  { id: 'soldier', name: 'Man-at-arms', line: 'All attack, and slow to guard himself. You can see every blow coming.', wear: 'soldier', health: 80, most: 95, maim: 1, limb: 0, steel: 0, see: 0.40, block: 0.42, hands: [1.7, 6], read: 0.25, warn: 1, wind: 1.00, blow: 0.44, rest: 1.05, wait: [0.8, 1.7], combo: 0.20, chain: 1, feint: 0, step: 0.62, answer: 0.15, nerve: 0, poise: 0, bite: 10, tire: 2, shock: 0.60, cover: 0, hurt: 0.75, size: 0.93, look: { cloth: [0.075, 0.07, 0.065], steel: [0.7, 0.68, 0.66], trim: [0.6, 0.55, 0.5] } },
  { id: 'sergeant', name: 'Sergeant', line: 'He guards himself well, turns your blade aside and answers at once. No glow warns you any more.', wear: 'sergeant', health: 265, most: 13.6, maim: 0.14, limb: 2, steel: 1.5, see: 0.112, block: 0.95, hands: [5.0, 19.5], read: 0.95, warn: 0, wind: 0.50, blow: 0.31, rest: 0.33, wait: [0.12, 0.50], combo: 0.78, chain: 4, feint: 0.20, step: 0.44, answer: 0.97, nerve: 0.85, poise: 4.2, bite: 24, tire: 9, clot: 0.75, shock: 0.05, cover: 0, hurt: 1.5, second: true, wary: 0.90, size: 0.94, look: { cloth: [0.10, 0.045, 0.03], steel: [0.55, 0.54, 0.54], trim: [0.7, 0.55, 0.35] } },
  { id: 'knight', name: 'Knight', line: 'Full plate, a quick answer to every blow, and a second weapon. Watch his shoulders.', wear: 'knight', health: 300, most: 12.4, maim: 0.11, limb: 3, steel: 1.8, second: true, see: 0.096, block: 0.965, hands: [5.3, 20.5], read: 1, warn: 0, wind: 0.48, blow: 0.30, rest: 0.30, wait: [0.10, 0.44], combo: 0.80, chain: 4, feint: 0.24, step: 0.42, answer: 1, nerve: 0.88, wary: 0.94, poise: 5, bite: 28, tire: 12, clot: 0.55, shock: 0.04, cover: 0, hurt: 1.8, size: 0.95, look: { cloth: [0.045, 0.05, 0.07], steel: [0.62, 0.63, 0.68], trim: [0.7, 0.55, 0.35] } },
  { id: 'champion', name: 'The Black Champion', line: 'He turns every blow aside, and one of his is enough to split your plate. Half beaten, he throws his weapon away and draws another.', wear: 'champion', health: 345, most: 11.4, maim: 0.08, limb: 3, steel: 2.2, second: true, see: 0.084, block: 0.98, hands: [5.6, 21.5], read: 1, warn: 0, wind: 0.46, blow: 0.29, rest: 0.27, wait: [0.08, 0.38], combo: 0.84, chain: 5, feint: 0.26, step: 0.40, answer: 1, nerve: 0.91, wary: 0.96, poise: 6, bite: 36, tire: 14, clot: 0.38, shock: 0.03, cover: 0, hurt: 2.3, size: 0.97, look: { cloth: [0.20, 0.018, 0.022], steel: [0.42, 0.42, 0.46], trim: [1, 0.62, 0.22] } },
];

/** What opponents may carry, and what else he draws when he has thrown the first one away. */
export const ARMS = { steel: ['sword', 'longsword', 'greatsword'], titan: ['shard', 'shard', 'shard', 'greatsword', 'sword'], odd: ['spear', 'halberd', 'axe', 'mace'] };
/** Nearly always a sword; one time in six something else. */
export function armed(titan, not = [], random = Math.random) { const odd = random() < 0.17, list = ARMS[odd ? 'odd' : titan ? 'titan' : 'steel'], all = list.filter((k) => !not.includes(k)); return all[Math.floor(random() * all.length) % all.length]; }

/** Decides; the body carries it out. `sense` each frame: { gap: metres between the two, reach and len: of the other's weapon, threat: null, or { id, eta: seconds } when he has seen a swing coming that will hit him, turn: allowed to attack, open: the other has just missed, left: seconds until his own blow lands }. */
export class Brain {
  constructor(level, weapon, random = Math.random) { this.L = level; this.w = weapon; this.style = STYLES[weapon]; this.r = random; this.state = 'guard'; this.t = 0; this.wait = 1.4; this.guard = this.style.guards[0]; this.tired = 0; this.orbit = random() < 0.5 ? 1 : -1; this.hold = 0; this.stun = 0; this.far = 0; this.cover = 0; this.shock = 0; this.near = 0; this.late = 0; this.held = 0; this.poise = level.poise || 0; this.brave = false; }
  pick(a) { return a[Math.floor(this.r() * a.length) % a.length]; }
  /** From how far away he strikes: his arm and most of his blade, so that it lands with the last third and he never stands on your toes. No further than the other can reach too. */
  distance({ reach, len = reach * 1.2 }) { const W = WEAPONS[this.w]; return this.w === 'bow' ? 4.5 : clamp(Math.min(0.72 + W.length * 0.86, 0.54 + len * 0.98), 1.52, 2.3); }
  /** How hard a blow has to be to make him forget what he was doing. The good ones grit their teeth and swing anyway. */
  get grit() { return 0.28 + this.L.block * 0.5; }
  hurt(stagger) { if (stagger > this.grit * 0.6) this.poise -= stagger; if (stagger > this.grit && this.poise <= 0) { this.poise = this.L.poise; this.shock = Math.max(this.shock, this.L.shock + stagger * 0.22); this.stun = Math.max(this.stun, 0.22 + stagger * 0.42); this.state = 'stunned'; this.t = 0; } }
  /** His blow was stopped: he is open for a moment. */
  stopped(hard = 0.5) { if ((this.chain || 0) < this.L.chain && this.r() < this.L.combo * this.L.nerve) { /* the good ones use the bounce to come round the other side */ this.state = 'recover'; this.t = -0.14 - 0.08 * hard; this.rest = 0.3; this.flows = true; return; } this.shock = this.L.shock * (0.7 + 0.6 * hard); this.careful(); this.state = 'stunned'; this.stun = (0.34 + 0.34 * hard) * (1.35 - this.L.block * 0.6); this.t = 0; }
  /** On the defensive for a while: sword in front, a step further off, and he lets the other come. */
  careful() { if (this.r() < this.L.cover) { this.cover = 0.7 + this.r() * 0.8; this.guard = this.closed(); } }
  closed() { const g = this.style.guards.filter((n) => /plough|long|shield|pike/.test(n)); return g.length ? this.pick(g) : this.guard; }
  /** His sword has stopped a blow. Too many in a row, and his guard is broken. */
  blocked() { this.tired = Math.min(this.L.tire + 1, this.tired + 1); if (this.tired > this.L.tire) { this.tired = 0; this.stun = 0.95; this.shock = 0.95; this.cover = 0; this.state = 'stunned'; this.t = 0; return true; } this.state = 'riposte'; this.answer = this.r() < this.L.answer; this.bold = this.r() < this.L.nerve; /* he has thrown your blade aside: what he starts now he goes through with */ this.t = 0; return false; }
  step(dt, sense) {
    const { L } = this, out = {}; this.t += dt; this.tired = Math.max(0, this.tired - dt * 0.45); this.hold -= dt; this.shock -= dt; this.cover -= dt; this.poise = Math.min(L.poise, this.poise + dt * 0.3); this.near -= dt; if (this.hold <= 0) { this.hold = 2.4 + this.r() * 3; this.guard = this.cover > 0 ? this.closed() : this.pick(this.style.guards); if (this.r() < 0.35) this.orbit *= -1; }
    // Between two exchanges he stands where no blade reaches. If the other one stays away he comes within reach by himself and waits there, so nobody ever has to run after him
    const hit = this.distance(sense), away = hit + L.step; this.far = this.state === 'guard' && this.near <= 0 && sense.gap > hit + 0.25 ? this.far + dt : 0; if (this.far > 2.6 && sense.turn) { this.near = 2.2; this.far = 0; } const want = this.near > 0 ? hit + 0.05 : away + (sense.turn ? 0 : 0.3) + (this.cover > 0 ? 0.08 : 0), stay = clamp(sense.gap, hit, away);
    // He sees a swing coming (see Foe.look) and goes to meet it. Nothing here decides whether that works: only how soon he saw it, how far his sword has to go and how quick his arms are. In the middle of his own blow he goes on, unless yours would land first and he has hardly begun
    const T = sense.threat; if (T && this.shock <= 0 && ((this.state !== 'attack' && !(this.state === 'riposte' && this.bold) && !(this.state === 'recover' && this.flows && this.brave)) || (this.state === 'attack' && !this.brave && sense.winding && this.t < 0.22 && T.eta < sense.left - 0.12))) { if (this.state !== 'parry') { this.state = 'parry'; this.t = 0; } this.stun = 0; this.late = 0; }
    this.calm = T ? 0 : (this.calm || 0) + dt;
    if (this.state === 'stunned') { this.stun -= dt; out.act = 'stunned'; if (this.stun <= 0) { this.state = 'guard'; this.near = 0; this.wait = L.wait[0] * (0.6 + this.r() * 0.6); this.t = 0; } return { ...out, want: stay + 0.05, orbit: 0 }; }
    if (this.state === 'parry') { out.act = 'parry'; this.late += dt; if (sense.turn && this.t > 0.55 && this.r() < L.nerve * dt * (4 - 3 * (L.wary || 0))) { const out = this.strike(sense, 0.9); this.brave = true; return out; } /* you keep hacking at him: he goes in between */ if (!T && this.late > 0.20) { this.state = 'guard'; this.t = 0; this.wait = Math.min(L.wait[0], 0.7) * (0.5 + this.r()); } return { ...out, want: stay, orbit: 0 }; }
    if (this.state === 'riposte') { if (this.t > (0.12 + L.see * 0.6) * (1 - 0.5 * (L.wary || 0))) { if (sense.turn && this.answer && (!T || this.bold)) { this.answer = false; const out = this.strike(sense, 0.9 - 0.22 * (L.wary || 0)); this.brave ||= this.bold; return out; } this.state = 'guard'; this.near = 0; this.wait = L.wait[0] + this.r() * 0.4; this.t = 0; } return { act: 'parry', want: stay, orbit: 0 }; }
    if (this.state === 'attack') return { act: 'attack', want: hit - 0.02, orbit: 0 };
    if (this.state === 'recover') { if (this.flows && sense.turn && this.t >= 0) { this.flows = false; return this.strike(sense, 1.05, true); } if (this.t > this.rest) { this.chain = 0; this.state = 'guard'; this.near = 0; this.t = 0; this.wait = L.wait[0] + this.r() * (L.wait[1] - L.wait[0]); } return { act: 'recover', want: this.t < this.rest * 0.75 ? stay : away, orbit: 0 }; }
    this.held = sense.drawn ? this.held + dt : Math.max(0, this.held - 2 * dt); /* while you stand there ready to swing, a good one lets you come first, but not for long */
    this.wait -= dt * (sense.open ? 1.4 + 1.6 * L.read : 1); /* the better he is, the sooner he uses it when you have just missed */ if (this.wait <= 0 && (sense.open || this.calm > 0.30 * (L.wary || 0)) /* never into a flurry: swinging and breaking off again only looks nervous */ && (!sense.drawn || sense.open || this.held > (0.85 - 0.75 * L.nerve) * L.read) && (this.cover <= 0 || sense.open) && sense.turn && sense.gap < away + 0.3 && (sense.open || this.near > 0 || sense.gap > hit + L.step * 0.65 || this.t > 2.2 * L.see + 0.3) /* first he steps out, then he comes again */ && this.style.strikes.length) return this.strike(sense, 1);
    return { act: 'guard', guard: this.guard, want, orbit: this.near > 0 ? 0 : this.orbit };
  }
  strike(sense, quick, chained = false) { const { L } = this; this.brave = this.r() < L.nerve * (1 - (L.wary || 0)); this.state = 'attack'; this.t = 0; this.chain = chained ? (this.chain || 0) + 1 : 0; const p = this.style.pace, all = this.style.strikes, rest = all.filter((k) => k !== this.last), id = this.pick(chained ? after(this.last, all) : rest.length ? rest : all); this.last = id; const feint = this.r() < L.feint && all.length > 3; return { act: 'attack', begin: id, feint: feint ? this.pick(all.filter((k) => k !== id)) : null, times: [L.wind * p * quick, L.blow * p, 0.46 * p], want: this.distance(sense) - 0.02, orbit: 0 }; }
  /** Halfway through the follow-through: does the next blow grow out of this one? */
  rolls() { return this.L.nerve > 0.5 && (this.chain || 0) < this.L.chain && this.r() < this.L.combo; }
  finished(rolls = false) { this.state = 'recover'; this.t = 0; this.flows = rolls || ((this.chain || 0) < this.L.chain && this.r() < this.L.combo); if (!this.flows) this.careful(); this.rest = this.L.rest * (0.7 + this.r() * 0.6) * this.style.pace; }
}

/** What he makes of a blade he has seen: carries its movement on and looks where it will come into him. All in his own space. a: the grip, b: the point, va, vb: how fast they move. from: seconds since he saw it; he can only act on what he foresees.
 *  Returns { t, a, b, v } for the moment it gets to him, counted from now, or null when it will miss. */
export function foresee(a, b, va, vb, { from = 0, ahead = 0.42, near = 0.36 } = {}) {
  const d0 = sub(b, a), L = len(d0) || 1, w = cross(d0, sub(vb, va)).map((x) => x / (L * L)), turn = len(w), axis = turn > 1e-4 ? w.map((x) => x / turn) : [0, 1, 0], low = [0, 0.55, 0], high = [0, 1.78, 0.03]; let last = null;
  for (let t = 0; t <= from + ahead; t += 0.02) {
    const an = Math.min(2.4, turn * t), c = Math.cos(an), s = Math.sin(an), k = dot(axis, d0) * (1 - c), x = cross(axis, d0), d = d0.map((v, i) => v * c + x[i] * s + axis[i] * k), p = add(a, va, Math.min(t, 0.25)), e = add(p, d), q = between(p, e, low, high);
    if (q.d < near && t > 0) { const at = last || { a: p, b: e }; return { t: t - from, a: at.a, b: at.b, v: cross(w, sub(at.b, at.a)).map((v, i) => v + va[i]), hit: q.x }; } last = { a: p, b: e };
  }
  return null;
}
/** A fighter is not made of air: his own trunk, head and legs as thick lines, in his own space. Returns [{ a, b, r }]. */
export function solid({ twist = 0, lean = 0, sink = 0 } = {}, wide = 1) {
  const c = Math.cos(twist), s = Math.sin(twist), y0 = 1.02 - sink, z0 = 0.0, up = (h, z = 0) => [0, y0 + (h - 1.02) * Math.cos(lean) - z * Math.sin(lean), z0 + (h - 1.02) * Math.sin(lean) + z * Math.cos(lean)], at = (x, h) => { const m = up(h); return [m[0] + x * c, m[1], m[2] - x * s]; };
  return [{ a: up(0.96), b: up(1.42), r: 0.185 * wide }, { a: at(-0.19, 1.50), b: at(0.19, 1.50), r: 0.105 * wide }, { a: up(1.66), b: up(1.84), r: 0.135 * wide }, { a: [0.10, 0.92 - sink, 0], b: [0.15, 0.50, 0.20], r: 0.10 }, { a: [0.15, 0.50, 0.20], b: [0.16, 0.08, 0.20], r: 0.075 }, { a: [-0.10, 0.92 - sink, 0], b: [-0.15, 0.50, -0.05], r: 0.10 }, { a: [-0.15, 0.50, -0.05], b: [-0.16, 0.08, -0.26], r: 0.075 }];
}
/** The part of a weapon that can run into him: all of it, but not the bit in his fists. */
const ends = (w, hand, dir) => [add(hand, dir, -(w.tail || 0)), add(hand, dir, w.length)];
/** How deep a weapon held like this is inside him; 0 when it is clear. */
export function inside(weapon, hand, dir, body) { let most = 0; const [a, b] = ends(weapon, hand, dir); for (const k of body) most = Math.max(most, k.r - between(a, b, k.a, k.b).d); return most; }
/** Moves hand and weapon out of him by the shortest way, and rather to the front than to the back. */
export function clear(weapon, hand, dir, body, margin = 0.015) {
  const tail = weapon.tail || 0, all = weapon.length + tail;
  for (let n = 0; n < 12; n++) {
    let worst = null; const [a, b] = ends(weapon, hand, dir); for (const k of body) { const q = between(a, b, k.a, k.b), deep = k.r + margin - q.d; if (deep > 1e-3 && (!worst || deep > worst.deep)) worst = { deep, q }; } if (!worst) break;
    const { q, deep } = worst; let way = add([0, 0, 1], dir, -dir[2]); if (len(way) < 0.5) way = add([hand[0] < 0.08 ? -1 : 1, 0, 0], dir, hand[0] < 0.08 ? dir[0] : -dir[0]); /* out to the front; a shaft that points forwards goes out to the side */ const out = unit(add(q.d > 0.02 ? unit(sub(q.x, q.y)) : [0, 0, 0], unit(way), q.d > 0.02 ? 0.35 : 1)), L = q.s * all - tail, k = Math.abs(L) / weapon.length; hand = add(hand, out, deep * (1.05 - 0.75 * Math.min(1, k))); dir = unit(add(dir, out, Math.sign(L) * deep * Math.min(1, k) * 1.1 / Math.max(0.25, Math.abs(L))));
  }
  return { hand, dir };
}
/** Is the straight way from one hold to another free of his own body? The deepest it would go in. */
const through = (weapon, a, b, body) => { let most = 0; for (let i = 1; i < 7; i++) { const k = i / 7; most = Math.max(most, inside(weapon, mix(a.hand, b.hand, k), slerp(a.dir, b.dir, k), body)); } return most; };
/** The way round: when the straight way leads through himself, the weapon goes over the front or the side, as an arm would take it. Returns a hold on the way there, or null. */
export function round(weapon, now, to, body) {
  if (through(weapon, now, to, body) < 0.03) return null; const mid = mix(now.hand, to.hand, 0.5), sx = Math.sign(now.dir[0] + now.hand[0]) || -1; let best = null;
  for (const [d, h] of [[[0.12, 0.62, 0.78], [mid[0], Math.max(1.12, mid[1]), 0.42]], [[-0.12, 0.62, 0.78], [mid[0], Math.max(1.12, mid[1]), 0.42]], [[sx * 0.72, 0.55, 0.42], [mid[0] + sx * 0.08, Math.max(1.15, mid[1]), 0.36]], [[-sx * 0.72, 0.55, 0.42], [mid[0] - sx * 0.08, Math.max(1.15, mid[1]), 0.36]], [[sx * 0.30, 0.95, 0.05], [now.hand[0], Math.max(1.25, now.hand[1]), 0.34]], [[sx * 0.55, -0.25, 0.80], [mid[0], Math.max(1.05, mid[1]), 0.42]], [[-sx * 0.55, -0.25, 0.80], [mid[0], Math.max(1.05, mid[1]), 0.42]]]) {
    const v = { hand: h, dir: unit(d) }, deep = through(weapon, now, v, body) + through(weapon, v, to, body), cost = deep * 30 + Math.acos(clamp(dot(now.dir, v.dir), -1, 1)) + Math.acos(clamp(dot(v.dir, to.dir), -1, 1)) + len(sub(now.hand, h)) * 1.5 + len(sub(to.hand, h)) * 1.5; if (!best || cost < best.cost) best = { cost, ...v };
  }
  return best;
}
/** The edge a hand gives a weapon by itself: knuckles in line with the forearm. The wrist is straight when the edge points this way. */
export function knuckles(hand, dir, twist = 0, side = -1) { const c = Math.cos(twist), s = Math.sin(twist), f = unit(sub(hand, [side * 0.20 * c, 1.30, -side * 0.20 * s - 0.06])), e = add(f, dir, -dot(f, dir)), d = add([0, -1, 0.15], dir, -dot([0, -1, 0.15], dir)), l = len(e); return unit(add(e, d, clamp(0.45 - l, 0, 0.45))); }

/** The ways a person holds a sword against a blow. dir: how the weapon lies (sx turns it to either side); hand: where the hand may be for it [from, to]; low: he goes down for it. */
export const COVERS = {
  plough: { dir: [0.24, 0.80, 0.55], hand: [[-0.36, 0.94, 0.26], [0.24, 1.26, 0.46]], fit: [0.8, 1.72], low: 0 }, // hands low, point up: against everything from the side
  crown: { dir: [0.80, 0.36, 0.48], hand: [[-0.30, 1.46, 0.30], [0.22, 1.74, 0.46]], fit: [1.5, 2.1], low: 0 }, // hands before the forehead, blade across: against the blow from above
  hanging: { dir: [0.42, -0.40, 0.81], hand: [[-0.36, 1.36, 0.26], [0.20, 1.70, 0.44]], fit: [0.95, 1.8], low: 0 }, // hands high, point down: the blow runs off like rain from a roof
  gate: { dir: [0.44, -0.62, 0.65], hand: [[-0.32, 0.86, 0.32], [0.26, 1.10, 0.48]], fit: [0.2, 1.05], low: 0.11 }, // hands before the belt, point down: for the legs
};
/** Where to hold a weapon so that it stops a blade that will be at a-b, moving with v. He knows a few ways to do that, all of them ways a real arm can hold a sword, and takes the one that fits and is near. now: { hand, dir }. keep: what he chose for this swing. */
export function parry(weapon, a, b, v, now, keep = {}) {
  const inc = unit(sub(b, a)), vn = unit(v), L = len(sub(b, a)), long = Math.min(weapon.length, 1.15); let best = null;
  // The spot on the other blade that is nearest to his body, a hand's breadth before it gets there
  const q = between(a, b, [0, 0.45, 0.05], [0, 1.75, 0.08]), m = add(add(a, inc, clamp(q.s, 0.35, 0.92) * L), vn, -0.10), p = [clamp(m[0], -0.58, 0.58), clamp(m[1], 0.42, 1.98), clamp(m[2], 0.30, 0.70)];
  for (const [name, C] of Object.entries(weapon.lead ? STAVES : COVERS)) for (const sx of C.one ? [1] : [1, -1]) {
    const base = unit([C.dir[0] * sx, C.dir[1], C.dir[2]]), flat = add(base, inc, -dot(base, inc)); let d = len(flat) > 0.3 ? slerp(base, unit(flat), clamp(0.42 / Math.max(0.1, Math.acos(clamp(dot(base, unit(flat)), -1, 1))), 0, 1)) : base; // across the other blade, as far as this hold allows
    for (const s of [0.30, 0.46]) {
      const h = add(p, d, -long * s), hand = h.map((x, i) => clamp(x, C.hand[0][i], C.hand[1][i])), to = sub(p, hand), far = len(to); if (far < 0.12) continue; const want = unit(to), off = Math.acos(clamp(dot(base, want), -1, 1)), dir = slerp(base, want, clamp(0.62 / Math.max(off, 1e-3), 0, 1)), miss = len(sub(p, add(hand, dir, dot(to, dir)))), par = Math.abs(dot(dir, inc));
      const cost = miss * 2.2 + len(sub(hand, now.hand)) / 3.2 + Math.acos(clamp(dot(dir, now.dir), -1, 1)) / 11 + par ** 3 * 0.30 + 0.5 * (Math.max(0, C.fit[0] - p[1]) + Math.max(0, p[1] - C.fit[1])) - (keep.k === name + sx ? 0.14 : 0); if (!best || cost < best.cost) best = { cost, k: name + sx, hand, dir, at: p, low: C.low };
    }
  }
  keep.k = best.k; const twist = clamp(best.hand[0] * 1.7 + 0.05, -0.55, 0.5); return { hand: best.hand, dir: best.dir, edge: null, at: best.at, cost: best.cost, twist, lean: 0.05 + best.low * 1.3, low: best.low, name: best.k };
}
/** Where a shield has to be against the same blade. */
export const cover = (a, b) => { const q = between(a, b, [0, 0.7, 0.05], [0, 1.75, 0.08]), side = clamp(q.x[0], -0.42, 0.42); return { p: [clamp(side, -0.18, 0.42), clamp(q.x[1] - 0.02, 0.85, 1.72), 0.50], n: unit([side * 0.7, q.x[1] > 1.5 ? 0.45 : 0, 1]) }; };

/** Closest points of two segments: { d, s, t } with s and t from 0 to 1. */
export function between(p1, q1, p2, q2) { const d1 = sub(q1, p1), d2 = sub(q2, p2), r = sub(p1, p2), a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r); let s, t; if (a < 1e-9) { s = 0; t = clamp(f / (e || 1), 0, 1); } else { const c = dot(d1, r); if (e < 1e-9) { t = 0; s = clamp(-c / a, 0, 1); } else { const b = dot(d1, d2), den = a * e - b * b; s = den > 1e-9 ? clamp((b * f - c * e) / den, 0, 1) : 0; t = (b * s + f) / e; if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); } else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); } } } const x = add(p1, d1, s), y = add(p2, d2, t); return { d: len(sub(x, y)), s, t, x, y }; }

/** How tall the one in the headset is, worked out while they play. It listens to where the head mostly is, so stretching, a jump, a crouch or a headset lifted
 *  over the head change nothing, and when somebody else puts it on, the armour fits them a little later. */
export class Height {
  constructor() { this.bins = new Float32Array(120); this.all = 0; this.at = 0; this.clock = 0; }
  /** y: eye height with the head held level. Returns the height of the eyes when standing straight. */
  step(dt, y, now = performance.now()) {
    if (now - this.clock > 5000) { this.bins.fill(0); this.all = 0; this.fresh = 0.6; } this.clock = now; dt = Math.min(dt, 0.1); this.fresh = Math.max(0, this.fresh - dt); /* the headset was off: maybe it is somebody else now */
    const i = clamp(Math.round((y - 1) * 100), 0, 119), fade = Math.exp(-dt / 22); for (let k = 0; k < 120; k++) this.bins[k] *= fade; this.bins[i] += dt; this.all = this.all * fade + dt; let top = 0, k = 119; while (k > 0 && (top += this.bins[k]) < this.all * 0.2) k--;
    const goal = clamp(1 + k / 100, 1.3, 2.05); if (!this.at || this.fresh > 0) this.at = goal; else this.at += (goal - this.at) * (1 - Math.exp(-dt * 1.6)); return this.at;
  }
}
