// Plays every map on every difficulty with the bot and prints how far it got.
// Run with: npm run balance
import { Game } from '../js/game/game.js';
import { simulate } from '../js/game/bot.js';
import { MAPS } from '../js/config.js';

const diffs = process.argv[2] ? [process.argv[2]] : ['easy', 'normal', 'hard'];
const seeds = [1, 2, 3];
console.log('map            difficulty  maze   result (wave reached, lives left)');
for (const map of MAPS) {
  for (const difficulty of diffs) {
    for (const maze of [false, true]) {
      const runs = seeds.map((seed) => simulate({ Game, mapId: map.id, difficulty, maze, seed }));
      const text = runs.map((r) => (r.state === 'won' ? `WON(${r.lives})` : `w${r.wave}`)).join('  ');
      console.log(`${map.name.padEnd(14)} ${difficulty.padEnd(10)}  ${String(maze).padEnd(5)}  ${text}   route ${runs[0].route}`);
    }
  }
}
