// The three heroes: what each can do, how strong they are, and their colours.
export const ROSTER = {
  guard: {
    id: 'guard', name: 'Sky Guard', job: 'Flies. Super speed bursts through walls.', move: 'fly', figure: 'guard', scale: 1.05,
    radius: 0.5, height: 1.8, walk: 6, run: 14, jump: 15, gravity: 34,
    lifts: ['person', 'car'], pace: { car: 0.62, person: 0.85 }, toss: { person: 20, car: 34 },
    smash: { wall: 46, roof: 62, keep: 0.9, depth: 4.5, punch: 3 }, camera: { back: 0, up: 0 },
    touch: { Space: 'FLY', KeyE: 'RISE', KeyX: 'PUNCH' },
    keys: [['SPACE', 'Tap jump · Hold fly'], ['E', 'Rise'], ['Q', 'Dive'], ['X', 'Punch wall']],
    suits: [
      { id: 'classic', name: 'Classic', suit: '#1d5c60', cape: '#e8923a', trim: '#f3e3c2', hair: '#2a1a14', skin: '#e9b48e' },
      { id: 'night', name: 'Night Owl', suit: '#2a2838', cape: '#4a4660', trim: '#9aa4c8', hair: '#151018', skin: '#c88e6a' },
      { id: 'solar', name: 'Solar', suit: '#f2ead8', cape: '#f0a030', trim: '#d0602a', hair: '#e8c070', skin: '#f2c6a0' },
      { id: 'ember', name: 'Ember', suit: '#b8302e', cape: '#ff8a3a', trim: '#ffd27a', hair: '#3a1a10', skin: '#8e5a3c' },
      { id: 'tidal', name: 'Tidal', suit: '#1e6a78', cape: '#1a2a5a', trim: '#5fe8d6', hair: '#0e0e14', skin: '#d9a07a' },
      { id: 'violet', name: 'Violet', suit: '#5a3a9a', cape: '#e8607a', trim: '#ffedcf', hair: '#6a2a4a', skin: '#f0c0a0' },
    ],
  },
  kite: {
    id: 'kite', name: 'Kite', job: 'Swings on light-lines and climbs walls.', move: 'line', figure: 'kite', scale: 1.0,
    radius: 0.42, height: 1.7, walk: 7, run: 19, jump: 18, gravity: 32,
    lifts: ['person'], pace: { person: 0.9 }, toss: { person: 18 },
    smash: null, camera: { back: 0.8, up: 0 },
    touch: { Space: 'SWING', KeyE: 'REEL', KeyX: 'ZIP' },
    keys: [['SPACE', 'Tap jump · Hold swing'], ['W', 'At a wall: climb'], ['X', 'Zip to where you look'], ['E', 'Reel in'], ['Q', 'Drop']],
    suits: [
      { id: 'breeze', name: 'Breeze', suit: '#e9e2d2', cape: '#ff8a4a', trim: '#2aa79b', hair: '#3a2116', skin: '#c88e6a' },
      { id: 'dusk', name: 'Dusk', suit: '#6b4a86', cape: '#f2c14a', trim: '#8fd0c8', hair: '#17110f', skin: '#8e5a3c' },
      { id: 'moss', name: 'Moss', suit: '#5f7a52', cape: '#e8d9a8', trim: '#d0602a', hair: '#b08a4e', skin: '#f2c6a0' },
    ],
  },
  quarry: {
    id: 'quarry', name: 'Quarry', job: 'A giant miner. Huge leaps, charges through walls.', move: 'leap', figure: 'quarry', scale: 1.55,
    radius: 0.95, height: 2.9, walk: 6.5, run: 17, jump: 17, gravity: 40,
    lifts: ['person', 'car'], pace: { car: 0.95, person: 1 }, toss: { person: 26, car: 56 },
    smash: { wall: 9, roof: 42, keep: 0.93, depth: 3.6, punch: 5 }, camera: { back: 2.6, up: 1.1 },
    touch: { Space: 'LEAP', KeyE: 'RISE', KeyX: 'SMASH' },
    keys: [['SPACE', 'Tap jump · Hold giant leap'], ['SHIFT', 'Charge through walls'], ['X', 'Smash'], ['Q', 'In the air: ground pound']],
    suits: [
      { id: 'ochre', name: 'Ochre', suit: '#3f4a5e', cape: '#b5622e', trim: '#f0b53a', hair: '#9a4a22', skin: '#b87a56' },
      { id: 'slate', name: 'Slate', suit: '#6a4632', cape: '#8f9aa6', trim: '#d8523a', hair: '#d8d2c6', skin: '#8e5a3c' },
      { id: 'coal', name: 'Coal', suit: '#26262e', cape: '#7a2f3a', trim: '#e6ddd0', hair: '#17110f', skin: '#e0a884' },
    ],
  },
};
export const HERO_ORDER = ['guard', 'kite', 'quarry'];
