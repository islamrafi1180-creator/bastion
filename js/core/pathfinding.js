// Flow-field path finding.
//
// Instead of running A* for every enemy, we run one breadth-first search
// backwards from the exit(s). That gives every cell its distance to the core,
// and an enemy just steps to whichever neighbour is closer. When the player
// builds or sells, the field is recomputed once and every enemy re-routes.

import { CELL, isWalkable, neighbours, centre, cloneGrid } from './grid.js';

export const UNREACHABLE = -1;

/** BFS from every exit. Returns Int32Array of step counts (-1 = no route). */
export function computeField(grid) {
  const dist = new Int32Array(grid.cells.length).fill(UNREACHABLE);
  const queue = new Int32Array(grid.cells.length);
  let head = 0;
  let tail = 0;
  for (const e of grid.exits) {
    dist[e] = 0;
    queue[tail++] = e;
  }
  while (head < tail) {
    const cur = queue[head++];
    for (const n of neighbours(grid, cur)) {
      if (dist[n] !== UNREACHABLE || !isWalkable(grid.cells[n])) continue;
      dist[n] = dist[cur] + 1;
      queue[tail++] = n;
    }
  }
  return dist;
}

/**
 * The neighbour an enemy standing on `i` should walk to next.
 * Ties are broken towards the exit in a straight line, which gives natural
 * diagonal "staircase" paths on open ground instead of long L-shapes.
 */
export function nextStep(grid, field, i) {
  const d = field[i];
  if (d <= 0) return -1;
  const exit = centre(grid, nearestExit(grid, i));
  let best = -1;
  let bestScore = Infinity;
  for (const n of neighbours(grid, i)) {
    if (field[n] !== d - 1) continue;
    const p = centre(grid, n);
    const score = (p.x - exit.x) ** 2 + (p.y - exit.y) ** 2;
    if (score < bestScore) {
      bestScore = score;
      best = n;
    }
  }
  return best;
}

export function nearestExit(grid, i) {
  if (grid.exits.length === 1) return grid.exits[0];
  const p = centre(grid, i);
  let best = grid.exits[0];
  let bestD = Infinity;
  for (const e of grid.exits) {
    const q = centre(grid, e);
    const d = (p.x - q.x) ** 2 + (p.y - q.y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = e;
    }
  }
  return best;
}

/** Full route from `start` to the exit as a list of cell indices. */
export function tracePath(grid, field, start) {
  if (field[start] === UNREACHABLE) return [];
  const path = [start];
  let cur = start;
  while (field[cur] > 0) {
    cur = nextStep(grid, field, cur);
    if (cur < 0) break;
    path.push(cur);
  }
  return path;
}

/**
 * Can a tower go on cell `i`? It must be open ground, not have an enemy on it,
 * and must not cut off any spawn or any enemy from the core.
 *
 * `occupied` is a Set of cells that ground enemies are standing on or walking to.
 * Returns { ok, reason, field } where field is the new flow field if ok.
 */
export function checkPlacement(grid, i, occupied = new Set()) {
  if (i < 0 || i >= grid.cells.length) return { ok: false, reason: 'Outside the map' };
  if (grid.cells[i] !== CELL.OPEN) {
    const reasons = {
      [CELL.ROCK]: "Rock: you can't build here",
      [CELL.BUILT]: 'Already built here',
      [CELL.SPAWN]: 'Enemy entrance',
      [CELL.EXIT]: "That's your core",
      [CELL.PATH]: 'Keep this tile clear',
    };
    return { ok: false, reason: reasons[grid.cells[i]] || "Can't build here" };
  }
  if (occupied.has(i)) return { ok: false, reason: 'An enemy is in the way' };

  const trial = cloneGrid(grid);
  trial.cells[i] = CELL.BUILT;
  const field = computeField(trial);
  for (const s of grid.spawns) {
    if (field[s] === UNREACHABLE) return { ok: false, reason: 'That would block the path completely' };
  }
  for (const cell of occupied) {
    if (field[cell] === UNREACHABLE) return { ok: false, reason: 'That would trap an enemy' };
  }
  return { ok: true, field, grid: trial };
}

/** Total path length (in steps) from the first spawn, handy for showing how long your maze is. */
export function routeLength(grid, field) {
  return Math.max(...grid.spawns.map((s) => field[s]));
}
