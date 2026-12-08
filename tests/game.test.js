import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, STEP } from '../js/game/game.js';
import { simulate } from '../js/game/bot.js';
import { CELL } from '../js/core/grid.js';

const run = (game, seconds) => {
  for (let t = 0; t < seconds; t += STEP) game.update(STEP);
};

test('a new game starts in the build phase with gold and lives', () => {
  const g = new Game();
  assert.equal(g.state, 'prep');
  assert.equal(g.wave, 0);
  assert.equal(g.gold, 150);
  assert.equal(g.lives, 20);
  assert.ok(g.canCallWave);
  assert.equal(g.paths.length, 1);
});

test('building costs gold, blocks the tile and re-routes the path', () => {
  const g = new Game();
  const before = g.routeLength;
  const t = g.build('pulse', 12, 6);
  assert.ok(t);
  assert.equal(g.gold, 125);
  assert.equal(g.grid.cells[t.cell], CELL.BUILT);
  assert.ok(g.routeLength > before);
  assert.ok(!g.paths[0].includes(t.cell));
});

test("you can't afford what you can't afford, or build twice on one tile", () => {
  const g = new Game();
  g.gold = 10;
  assert.equal(g.build('pulse', 3, 3), null);
  assert.match(g.drainEvents().at(-1).reason, /gold/);
  g.gold = 100;
  g.build('pulse', 3, 3);
  assert.equal(g.build('pulse', 3, 3), null);
});

test('selling before the first wave refunds everything; later it refunds 70%', () => {
  const g = new Game();
  const t = g.build('arc', 5, 5);
  g.sell(t);
  assert.equal(g.gold, 150);
  const t2 = g.build('arc', 5, 5);
  g.startNextWave();
  g.sell(t2);
  assert.equal(g.gold, 150 - 70 + 49);
  assert.equal(g.grid.cells[t2.cell], CELL.OPEN);
});

test('upgrades raise the level and cost the listed price', () => {
  const g = new Game();
  const t = g.build('pulse', 5, 5);
  assert.equal(g.upgradeCost(t), 35);
  assert.ok(g.upgrade(t));
  assert.equal(t.level, 2);
  assert.equal(g.gold, 150 - 25 - 35);
  g.gold = 1000;
  g.upgrade(t);
  assert.equal(g.upgradeCost(t), null);
  assert.equal(g.upgrade(t), false);
});

test('undefended enemies walk the whole route and cost lives', () => {
  const g = new Game();
  g.startNextWave();
  run(g, 40);
  assert.ok(g.lives < 20);
  assert.equal(g.stats.leaks, 20 - g.lives);
});

test('a tower on the route kills grunts and earns gold', () => {
  const g = new Game();
  g.build('pulse', 4, 5);
  g.build('pulse', 4, 7);
  g.startNextWave();
  const gold = g.gold;
  run(g, 25);
  assert.ok(g.stats.kills > 0);
  assert.ok(g.gold > gold);
});

test('enemies never stand inside a tower, even when the maze changes under them', () => {
  const g = new Game({ seed: 3 });
  g.startNextWave();
  let built = 0;
  for (let t = 0; t < 60; t += STEP) {
    g.update(STEP);
    if (Math.random() < 0.02 && built < 40) {
      const c = 2 + Math.floor(Math.random() * 20);
      const r = Math.floor(Math.random() * 14);
      g.gold = 1000;
      if (g.build('wall', c, r)) built++;
    }
    for (const e of g.enemies) {
      if (e.air) continue;
      assert.notEqual(g.grid.cells[e.from], CELL.BUILT, 'enemy standing in a wall');
    }
  }
  assert.ok(built > 5);
});

test('the auto-start countdown launches the next wave, and calling early pays a bonus', () => {
  const g = new Game();
  g.startNextWave();
  run(g, 15); // wave 1 finishes spawning, countdown starts
  assert.notEqual(g.countdown, null);
  const gold = g.gold;
  const bonus = g.earlyBonus;
  assert.ok(bonus > 0);
  g.startNextWave();
  assert.equal(g.wave, 2);
  assert.equal(g.gold, gold + bonus);
});

test('losing all lives ends the game', () => {
  const g = new Game({ difficulty: 'hard' });
  g.startNextWave();
  run(g, 400);
  assert.equal(g.state, 'lost');
  assert.equal(g.lives, 0);
  const wave = g.wave;
  run(g, 5);
  assert.equal(g.wave, wave, 'nothing happens after game over');
});

test('the bot can win Open Field on easy (the game is beatable)', () => {
  const r = simulate({ Game, mapId: 'open-field', difficulty: 'easy', maze: true, seed: 1 });
  assert.equal(r.state, 'won');
  assert.equal(r.wave, 30);
});

test('the same seed always plays out the same way', () => {
  const a = simulate({ Game, mapId: 'crossroads', difficulty: 'normal', maze: true, seed: 7, maxWave: 12 });
  const b = simulate({ Game, mapId: 'crossroads', difficulty: 'normal', maze: true, seed: 7, maxWave: 12 });
  assert.deepEqual(a, b);
  assert.ok(a.kills > 0);
});

test('splitters split into shards when killed', () => {
  const g = new Game();
  g.startNextWave();
  g.enemies = [];
  g.schedule = [];
  g.waveRemaining.set(1, 1);
  const tower = g.build('lance', 3, 5);
  tower.level = 3;
  // Spawn a splitter by hand and let the lance kill it.
  g.schedule.push({ time: g.time, type: 'splitter', spawn: 0, hpMult: 1, wave: 1 });
  let sawShard = false;
  for (let t = 0; t < 10; t += STEP) {
    g.update(STEP);
    if (g.enemies.some((e) => e.type === 'shard')) sawShard = true;
  }
  assert.ok(sawShard);
});
