// The worlds on the home screen. A world can be started once it has `ready: true`.
export const MODES = [
  { id: 'asylum', name: 'Haunted Asylum', ready: true, load: () => import('./asylum-game.js'), font: '400 1em "Special Elite"', size: 1, accent: '#e2d3a2', dark: '#0b0e0b',
    line: 'Your home, abandoned. Something walks the halls, and it only moves when you look away.', tag: 'Play now' },
  { id: 'palace', name: 'Endless Palace', ready: true, load: () => import('./palace-game.js'), font: '700 1em "Cinzel Decorative"', size: 0.92, accent: '#f5c65a', dark: '#150e33',
    line: 'Every doorway opens onto another great hall. Take quests, learn spells and hatch a dragon.', tag: 'Play now' },
  { id: 'heist', name: 'The Heist', ready: true, load: () => import('./heist-game.js'), font: '400 1em "Limelight"', size: 1.12, accent: '#ff5a48', dark: '#040914',
    line: 'Your home is a museum at night. Slip past the lasers and walk out with the diamond.', tag: 'Play now' },
  { id: 'duel', name: 'The Duel', ready: true, load: () => import('./duel-game.js'), font: '700 1em "Cinzel Decorative"', size: 1, accent: '#7fc4ff', dark: '#080b16',
    line: 'Titan blade against titan blade. Crack his armour piece by piece, then bring down the warrior of living stone inside.', tag: 'Play now' },
  { id: 'tiny', name: 'Tiny World', ready: false, font: '800 1em "Baloo 2"', size: 1.16, accent: '#ffd34d', dark: '#0f3a3b',
    line: 'A whole town lives on your furniture. Lean in, help them out and watch it grow.', tag: 'Not built yet' },
];
export const modeOf = (id) => MODES.find((m) => m.id === id) || MODES[0];
