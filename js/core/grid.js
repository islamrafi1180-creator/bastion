// The map grid. Cells are stored in a flat array (index = row * cols + col).

export const CELL = {
  OPEN: 0, // buildable ground
  ROCK: 1, // blocked, can't build
  BUILT: 2, // a tower or wall
  SPAWN: 3, // enemies enter here
  EXIT: 4, // your core
  PATH: 5, // walkable, but you can't build on it
};

const SYMBOLS = { '.': CELL.OPEN, '#': CELL.ROCK, S: CELL.SPAWN, E: CELL.EXIT, ':': CELL.PATH };

export function parseMap(layout) {
  const rows = layout.length;
  const cols = layout[0].length;
  const cells = new Uint8Array(rows * cols);
  const spawns = [];
  const exits = [];
  layout.forEach((line, r) => {
    if (line.length !== cols) throw new Error(`Map row ${r} has ${line.length} columns, expected ${cols}`);
    [...line].forEach((ch, c) => {
      const type = SYMBOLS[ch];
      if (type === undefined) throw new Error(`Unknown map symbol "${ch}"`);
      const i = r * cols + c;
      cells[i] = type;
      if (type === CELL.SPAWN) spawns.push(i);
      if (type === CELL.EXIT) exits.push(i);
    });
  });
  if (!spawns.length || !exits.length) throw new Error('A map needs at least one spawn (S) and one exit (E)');
  return { cols, rows, cells, spawns, exits };
}

export function cloneGrid(grid) {
  return { ...grid, cells: grid.cells.slice() };
}

export const index = (grid, c, r) => r * grid.cols + c;
export const colOf = (grid, i) => i % grid.cols;
export const rowOf = (grid, i) => Math.floor(i / grid.cols);
export const inBounds = (grid, c, r) => c >= 0 && r >= 0 && c < grid.cols && r < grid.rows;

/** Centre of a cell, in cell units (cell (2, 3) → x 2.5, y 3.5). */
export function centre(grid, i) {
  return { x: colOf(grid, i) + 0.5, y: rowOf(grid, i) + 0.5 };
}

export function isWalkable(type) {
  return type !== CELL.ROCK && type !== CELL.BUILT;
}

export function isBuildable(type) {
  return type === CELL.OPEN;
}

/** Up, right, down, left neighbours inside the grid. */
export function neighbours(grid, i) {
  const c = i % grid.cols;
  const out = [];
  if (i >= grid.cols) out.push(i - grid.cols);
  if (c < grid.cols - 1) out.push(i + 1);
  if (i < grid.cells.length - grid.cols) out.push(i + grid.cols);
  if (c > 0) out.push(i - 1);
  return out;
}
