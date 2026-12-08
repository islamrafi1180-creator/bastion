// Wave generator. Waves are built from simple rules rather than written out
// by hand, so endless mode can keep going forever.
//
// A wave is a list of groups: { type, count, gap, delay, spawn }
//   gap    seconds between enemies in the group
//   delay  seconds after the wave starts before the group begins
//   spawn  which entrance: a number, or 'alt' to alternate between entrances

export function hpMultiplier(wave) {
  const w = wave - 1;
  return 1 + 0.13 * w + 0.0045 * w * w;
}

const INTRODUCED = { grunt: 1, runner: 3, swarm: 4, flyer: 5, tank: 6, healer: 12, splitter: 15 };

export function buildWave(n) {
  const groups = [];
  const add = (type, count, gap, delay = 0, spawn = 'alt') => groups.push({ type, count: Math.max(1, Math.round(count)), gap, delay, spawn });
  const unlocked = (type) => n >= INTRODUCED[type];

  if (n % 10 === 0) {
    // Boss waves: one boss per ten waves, with escorts.
    const bosses = n / 10;
    add('boss', bosses, 6, 2);
    add('grunt', 6 + n / 2, 0.7, 0);
    if (n >= 20) add('tank', n / 5, 2.2, 8);
    if (n >= 20) add('healer', n / 10, 3, 10);
    return finish(n, groups);
  }

  if (n % 5 === 0) {
    // Air raid: flyers ignore your maze, so you need towers that can hit them.
    add('flyer', 6 + n * 0.6, 0.9, 0);
    add('grunt', 4 + n / 3, 0.8, 3);
    return finish(n, groups);
  }

  if (n <= 2) {
    add('grunt', 6 + n * 2, 1.1);
    return finish(n, groups);
  }

  // Regular waves: a main group plus one or two supporting groups, rotating
  // through the unlocked enemy types so consecutive waves feel different.
  add('grunt', 5 + n * 0.55, 0.75);
  const pool = ['runner', 'swarm', 'tank', 'splitter', 'healer'].filter(unlocked);
  const pick = pool[n % pool.length];
  const extra = {
    runner: () => add('runner', 4 + n * 0.45, 0.5, 4),
    swarm: () => add('swarm', 10 + n * 0.7, 0.22, 5),
    tank: () => add('tank', 1 + n / 6, 2.6, 5),
    splitter: () => add('splitter', 2 + n / 5, 1.6, 4),
    healer: () => add('healer', 1 + n / 9, 2.4, 6),
  };
  extra[pick]();
  if (n >= 8 && pool.length > 1) extra[pool[(n + 2) % pool.length]]();
  if (n >= 16 && unlocked('flyer')) add('flyer', n / 4, 1.2, 10);
  return finish(n, groups);
}

function finish(n, groups) {
  return { number: n, groups, hpMult: hpMultiplier(n), boss: groups.some((g) => g.type === 'boss'), air: groups.some((g) => g.type === 'flyer') };
}

/** Turn a wave into a sorted list of { time, type, spawn } events. */
export function spawnSchedule(wave, spawnCount) {
  const events = [];
  let alt = 0;
  for (const g of wave.groups) {
    for (let k = 0; k < g.count; k++) {
      let spawn = g.spawn;
      if (spawn === 'alt') spawn = alt++ % spawnCount;
      events.push({ time: g.delay + k * g.gap, type: g.type, spawn: spawn % spawnCount });
    }
  }
  return events.sort((a, b) => a.time - b.time);
}

/** Compact summary for the "next wave" preview, e.g. [{type:'grunt', count: 12}, …]. */
export function waveSummary(wave) {
  const counts = new Map();
  for (const g of wave.groups) counts.set(g.type, (counts.get(g.type) || 0) + g.count);
  return [...counts].map(([type, count]) => ({ type, count }));
}

export function clearBonus(n) {
  return 10 + n * 2;
}
