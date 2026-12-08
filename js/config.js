// Game data: towers, enemies, maps and difficulty settings.
// Everything here is plain data so it's easy to tweak balance in one place.

export const COLS = 24;
export const ROWS = 14;
export const MAX_WAVE = 30;

// ---- Towers -------------------------------------------------------------------------
// range and radius are in cells, rate is shots per second.
// levels[0] is the base tower; levels[1] and [2] are upgrades (cost = upgrade price).

export const TOWERS = {
  wall: {
    name: 'Wall',
    key: '1',
    color: '#64748b',
    blurb: 'Cheap block. Use walls to build a longer maze.',
    levels: [{ cost: 5 }],
  },
  pulse: {
    name: 'Pulse',
    key: '2',
    color: '#22d3ee',
    blurb: 'Fast, cheap all-rounder. Hits ground and air.',
    air: true,
    ground: true,
    levels: [
      { cost: 25, damage: 9, range: 2.6, rate: 2.2 },
      { cost: 35, damage: 16, range: 2.8, rate: 2.5 },
      { cost: 75, damage: 28, range: 3.1, rate: 2.9 },
    ],
  },
  frost: {
    name: 'Frost',
    key: '3',
    color: '#60a5fa',
    blurb: 'Slows every enemy in range and chips away at them.',
    air: true,
    ground: true,
    levels: [
      { cost: 45, dps: 4, range: 1.9, slow: 0.35 },
      { cost: 60, dps: 8, range: 2.2, slow: 0.45 },
      { cost: 110, dps: 15, range: 2.5, slow: 0.55 },
    ],
  },
  arc: {
    name: 'Arc',
    key: '4',
    color: '#a78bfa',
    blurb: 'Lightning that jumps between nearby enemies. Great against swarms.',
    air: true,
    ground: true,
    levels: [
      { cost: 70, damage: 14, range: 2.5, rate: 1.1, chains: 3 },
      { cost: 95, damage: 24, range: 2.7, rate: 1.2, chains: 4 },
      { cost: 170, damage: 40, range: 3.0, rate: 1.3, chains: 6 },
    ],
  },
  mortar: {
    name: 'Mortar',
    key: '5',
    color: '#fb923c',
    blurb: 'Slow, long range splash damage. Ground only.',
    air: false,
    ground: true,
    levels: [
      { cost: 85, damage: 32, range: 4.2, rate: 0.6, splash: 1.1 },
      { cost: 110, damage: 56, range: 4.5, rate: 0.65, splash: 1.3 },
      { cost: 190, damage: 96, range: 4.8, rate: 0.7, splash: 1.5 },
    ],
  },
  lance: {
    name: 'Lance',
    key: '6',
    color: '#f472b6',
    blurb: 'Long range beam that ignores armour. Extra damage to flyers.',
    air: true,
    ground: true,
    levels: [
      { cost: 120, damage: 70, range: 5.5, rate: 0.5 },
      { cost: 150, damage: 135, range: 5.8, rate: 0.55 },
      { cost: 260, damage: 250, range: 6.2, rate: 0.6 },
    ],
  },
};

export const TOWER_ORDER = ['wall', 'pulse', 'frost', 'arc', 'mortar', 'lance'];
export const SELL_REFUND = 0.7;
export const TARGET_MODES = ['first', 'last', 'strong', 'close'];
export const TARGET_LABELS = { first: 'First', last: 'Last', strong: 'Strongest', close: 'Closest' };

// ---- Enemies ---------------------------------------------------------------------------
// hp is the wave-1 value; it's multiplied by the wave's hpMult.

export const ENEMIES = {
  grunt: { name: 'Grunt', hp: 30, speed: 1.6, reward: 4, color: '#f43f5e', size: 0.28, shape: 'square' },
  runner: { name: 'Runner', hp: 18, speed: 2.8, reward: 4, color: '#facc15', size: 0.24, shape: 'triangle' },
  tank: { name: 'Tank', hp: 120, speed: 0.9, reward: 10, armour: 4, color: '#fb7185', size: 0.38, shape: 'hexagon' },
  swarm: { name: 'Swarm', hp: 10, speed: 2.2, reward: 1, color: '#fdba74', size: 0.16, shape: 'circle' },
  flyer: { name: 'Flyer', hp: 26, speed: 1.7, reward: 6, air: true, color: '#e879f9', size: 0.26, shape: 'chevron' },
  healer: { name: 'Healer', hp: 55, speed: 1.3, reward: 9, heal: 0.06, color: '#4ade80', size: 0.3, shape: 'cross' },
  splitter: { name: 'Splitter', hp: 60, speed: 1.4, reward: 6, splits: 2, color: '#f97316', size: 0.32, shape: 'pentagon' },
  shard: { name: 'Shard', hp: 20, speed: 2.2, reward: 2, color: '#fb923c', size: 0.18, shape: 'triangle' },
  boss: { name: 'Overlord', hp: 900, speed: 0.7, reward: 120, armour: 6, lives: 5, color: '#ef4444', size: 0.48, shape: 'star' },
};

// ---- Difficulty ------------------------------------------------------------------------------

export const DIFFICULTY = {
  easy: { name: 'Easy', hp: 0.75, gold: 1.2, lives: 30, startGold: 180 },
  normal: { name: 'Normal', hp: 1, gold: 1, lives: 20, startGold: 150 },
  hard: { name: 'Hard', hp: 1.3, gold: 0.9, lives: 10, startGold: 130 },
};

// ---- Maps ---------------------------------------------------------------------------------------
// . open ground   # rock   : walkable but not buildable   S spawn   E exit (your core)

export const MAPS = [
  {
    id: 'open-field',
    name: 'Open Field',
    rating: 1,
    blurb: 'A blank canvas. Build the longest maze you can.',
    layout: [
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
      'S:....................:E',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
    ],
  },
  {
    id: 'crossroads',
    name: 'Crossroads',
    rating: 2,
    blurb: 'Two entrances, one core. Make their paths meet.',
    layout: [
      '........................',
      '........................',
      'S:.......#..............',
      '.........#.......#......',
      '....#............#......',
      '....#...................',
      '..............#.......:E',
      '..............#.........',
      '....#...................',
      '....#............#......',
      '.........#.......#......',
      'S:.......#..............',
      '........................',
      '........................',
    ],
  },
  {
    id: 'canyon',
    name: 'The Canyon',
    rating: 2,
    blurb: 'Rock walls leave little room. Every tile counts.',
    layout: [
      '########################',
      '#......#.......#.......#',
      '#......#.......#.......#',
      '#......#...##..#...##..#',
      '#..##......##......##..#',
      '#..##..............##..#',
      'S:.....#...##..#......:E',
      '#......#...##..#.......#',
      '#..##..#.......#...##..#',
      '#..##..............##..#',
      '#......#...##......##..#',
      '#......#.......#.......#',
      '#......#.......#.......#',
      '########################',
    ],
  },
  {
    id: 'citadel',
    name: 'Citadel',
    rating: 3,
    bonusGold: 100,
    blurb: 'Your core sits in the middle. Attacks come from both sides.',
    layout: [
      'S:......................',
      '........................',
      '........................',
      '........................',
      '.........######.........',
      '.........#....#.........',
      '..............#.........',
      '.........#..E.#.........',
      '.........#....:.........',
      '.........######.........',
      '........................',
      '........................',
      '........................',
      '......................:S',
    ],
  },
];

export function mapById(id) {
  return MAPS.find((m) => m.id === id) || MAPS[0];
}
