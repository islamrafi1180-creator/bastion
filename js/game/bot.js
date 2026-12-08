// A simple automatic player. It's used for two things:
//  1. the live demo running behind the title screen
//  2. the balancing script, which plays hundreds of waves to tune difficulty
//
// Strategy: optionally lengthen the route with walls (mazing), then place
// towers where they cover the most path tiles, mixing tower types as new
// enemy kinds appear, and upgrade when good spots run out.

import { TOWERS } from '../config.js';
import { CELL, centre, colOf, rowOf } from '../core/grid.js';
import { checkPlacement, routeLength } from '../core/pathfinding.js';
import { towerStats } from '../core/combat.js';

export class Bot {
  constructor(game, { maze = true, thinkEvery = 0.4 } = {}) {
    this.game = game;
    this.maze = maze;
    this.thinkEvery = thinkEvery;
    this.timer = 0;
  }

  update(dt) {
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = this.thinkEvery;
    const g = this.game;
    if (g.over) return;
    // Spend money until there's nothing sensible left to buy this tick.
    for (let k = 0; k < 4; k++) if (!this.act()) break;
    if (g.state === 'prep' && g.gold < 25) g.startNextWave();
  }

  /** Try one purchase. Returns true if something was bought. */
  act() {
    const g = this.game;
    const want = this.desiredType();

    // Early on, mazing gives the best value for money.
    if (this.maze && g.gold >= 5 && g.wave < 25 && this.tryWall()) return true;

    const cost = TOWERS[want].levels[0].cost;
    if (g.gold >= cost) {
      const spot = this.bestSpot(want);
      if (spot && spot.score >= (want === 'mortar' || want === 'lance' ? 6 : 4)) {
        return Boolean(g.build(want, spot.c, spot.r));
      }
    }
    return this.tryUpgrade();
  }

  desiredType() {
    const g = this.game;
    const count = (t) => g.towers.filter((x) => x.type === t).length;
    const n = g.wave + 1;
    if (count('pulse') < 2) return 'pulse';
    if (n >= 3 && count('arc') < 1) return 'arc';
    if (n >= 4 && count('frost') < 1) return 'frost';
    if (n >= 7 && count('mortar') < 1) return 'mortar';
    if (n >= 10 && count('lance') < 1) return 'lance';
    const plan = n < 8 ? ['pulse', 'arc', 'pulse'] : n < 15 ? ['pulse', 'arc', 'mortar', 'frost'] : ['arc', 'mortar', 'lance', 'pulse', 'frost'];
    return plan[g.towers.length % plan.length];
  }

  /** Build the wall that lengthens the route the most, if it's worth it. */
  tryWall() {
    const g = this.game;
    const before = routeLength(g.grid, g.field);
    let best = null;
    const occupied = new Set(g.enemies.filter((e) => !e.air).flatMap((e) => [e.from, e.to]));
    const onPath = new Set(g.paths.flat());
    for (const i of onPath) {
      if (g.grid.cells[i] !== CELL.OPEN) continue;
      const res = checkPlacement(g.grid, i, occupied);
      if (!res.ok) continue;
      const gain = routeLength(res.grid, res.field) - before;
      if (gain >= 2 && (!best || gain > best.gain)) best = { i, gain };
    }
    if (!best) return false;
    return Boolean(g.build('wall', colOf(g.grid, best.i), rowOf(g.grid, best.i)));
  }

  /** Score open cells by how many path tiles the tower would cover. */
  bestSpot(type) {
    const g = this.game;
    const s = towerStats(TOWERS[type], 1);
    const pathCells = [...new Set(g.paths.flat())].map((i) => centre(g.grid, i));
    const occupied = new Set(g.enemies.filter((e) => !e.air).flatMap((e) => [e.from, e.to]));
    // Prefer spots nearer the core: enemies reach them in every wave.
    let best = null;
    for (let i = 0; i < g.grid.cells.length; i++) {
      if (g.grid.cells[i] !== CELL.OPEN) continue;
      const p = centre(g.grid, i);
      let score = 0;
      for (const q of pathCells) if ((q.x - p.x) ** 2 + (q.y - p.y) ** 2 <= s.range * s.range) score++;
      if (!best || score > best.score) {
        const res = checkPlacement(g.grid, i, occupied);
        if (res.ok) best = { c: colOf(g.grid, i), r: rowOf(g.grid, i), score };
      }
    }
    return best;
  }

  tryUpgrade() {
    const g = this.game;
    const candidates = g.towers.filter((t) => t.type !== 'wall' && g.upgradeCost(t) !== null && g.upgradeCost(t) <= g.gold).sort((a, b) => b.damage - a.damage);
    if (!candidates.length) return false;
    return g.upgrade(candidates[0]);
  }
}

/** Run a whole game with the bot. Returns a summary. Used by tests and the balancing script. */
export function simulate({ Game, mapId, difficulty, maze = true, seed = 1, maxWave = 30 }) {
  const game = new Game({ mapId, difficulty, seed, recordEvents: false });
  const bot = new Bot(game, { maze });
  const dt = 1 / 30;
  let guard = 0;
  while (!game.over && guard++ < 30 * 60 * 60) {
    bot.update(dt);
    if (game.state === 'prep') game.startNextWave();
    game.update(dt);
    if (game.wave > maxWave) break;
  }
  return {
    map: mapId,
    difficulty,
    maze,
    state: game.state,
    wave: game.wave,
    lives: game.lives,
    towers: game.towers.length,
    route: game.routeLength,
    kills: game.stats.kills,
    leaks: game.stats.leaks,
    score: game.score,
  };
}
