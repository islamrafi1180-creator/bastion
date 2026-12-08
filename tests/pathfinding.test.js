import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMap, CELL, index, cloneGrid } from '../js/core/grid.js';
import { computeField, tracePath, nextStep, checkPlacement, routeLength, UNREACHABLE } from '../js/core/pathfinding.js';
import { MAPS } from '../js/config.js';

const small = () => parseMap(['S....', '.....', '....E']);

test('every built-in map parses and every spawn can reach the core', () => {
  for (const m of MAPS) {
    const g = parseMap(m.layout);
    assert.equal(g.cols, 24, m.id);
    assert.equal(g.rows, 14, m.id);
    const field = computeField(g);
    for (const s of g.spawns) assert.notEqual(field[s], UNREACHABLE, `${m.id}: spawn ${s} can't reach the core`);
  }
});

test('parseMap rejects broken layouts', () => {
  assert.throws(() => parseMap(['S..', '..']), /columns/);
  assert.throws(() => parseMap(['S.x', '..E']), /Unknown map symbol/);
  assert.throws(() => parseMap(['...', '..E']), /spawn/);
});

test('flow field counts steps to the exit', () => {
  const g = small();
  const f = computeField(g);
  assert.equal(f[g.exits[0]], 0);
  assert.equal(f[g.spawns[0]], 4 + 2); // Manhattan distance on an open grid
});

test('traced path is a connected route of shortest length', () => {
  const g = small();
  const f = computeField(g);
  const path = tracePath(g, f, g.spawns[0]);
  assert.equal(path.length, 7);
  assert.equal(path.at(-1), g.exits[0]);
  for (let k = 1; k < path.length; k++) {
    const a = path[k - 1];
    const b = path[k];
    assert.equal(Math.abs((a % 5) - (b % 5)) + Math.abs(Math.floor(a / 5) - Math.floor(b / 5)), 1, 'steps must be to a neighbour');
  }
});

test('nextStep always moves one step closer', () => {
  const g = parseMap(MAPS[2].layout);
  const f = computeField(g);
  for (let i = 0; i < g.cells.length; i++) {
    if (f[i] <= 0) continue;
    assert.equal(f[nextStep(g, f, i)], f[i] - 1);
  }
});

test('placement that would seal the core off is rejected', () => {
  const g = parseMap(['S.#', '.##', '..E']);
  // Blocking (1,0)… is fine, the route goes down the left side.
  assert.equal(checkPlacement(g, index(g, 1, 0)).ok, true);
  // Blocking (0,1) or (1,2) cuts the only remaining route.
  const r = checkPlacement(g, index(g, 0, 1));
  assert.equal(r.ok, false);
  assert.match(r.reason, /block/);
});

test('placement on top of an enemy, or trapping one, is rejected', () => {
  const g = small();
  assert.match(checkPlacement(g, index(g, 2, 1), new Set([index(g, 2, 1)])).reason, /enemy/);
  // An enemy at the top-right corner is trapped if both its neighbours get blocked.
  const g2 = cloneGrid(g);
  g2.cells[index(g2, 3, 0)] = CELL.BUILT;
  assert.match(checkPlacement(g2, index(g2, 4, 1), new Set([index(g2, 4, 0)])).reason, /trap/);
});

test('you can only build on open ground', () => {
  const g = parseMap(['S:#.E']);
  assert.match(checkPlacement(g, 1).reason, /clear/);
  assert.match(checkPlacement(g, 2).reason, /Rock/);
  assert.match(checkPlacement(g, 0).reason, /entrance/);
  assert.match(checkPlacement(g, 4).reason, /core/);
});

test('walls lengthen the route', () => {
  const g = parseMap(['.....', 'S...E', '.....']);
  const before = routeLength(g, computeField(g));
  const res = checkPlacement(g, index(g, 2, 1));
  assert.ok(res.ok);
  assert.equal(routeLength(res.grid, res.field), before + 2);
});
