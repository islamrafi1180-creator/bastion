// Combat rules: damage, armour and choosing targets. Pure functions.

/** Armour removes a flat amount from each hit, but never more than 75% of it. */
export function damageAfterArmour(raw, armour = 0, pierce = false) {
  if (pierce || !armour) return raw;
  return Math.max(raw * 0.25, raw - armour);
}

export function inRange(tower, enemy, range) {
  const dx = enemy.x - tower.x;
  const dy = enemy.y - tower.y;
  return dx * dx + dy * dy <= range * range;
}

/** Can this tower hit this kind of enemy at all? */
export function canHit(def, enemy) {
  return enemy.air ? Boolean(def.air) : def.ground !== false;
}

/**
 * Pick a target from `enemies` using a targeting mode:
 *   first  – closest to your core (lowest remaining distance)
 *   last   – furthest from your core
 *   strong – most health left
 *   close  – nearest to the tower
 */
export function chooseTarget(tower, enemies, mode, range, def) {
  let best = null;
  let bestScore = Infinity;
  for (const e of enemies) {
    if (e.dead || !canHit(def, e) || !inRange(tower, e, range)) continue;
    let score;
    if (mode === 'first') score = e.remaining;
    else if (mode === 'last') score = -e.remaining;
    else if (mode === 'strong') score = -e.hp;
    else score = (e.x - tower.x) ** 2 + (e.y - tower.y) ** 2;
    if (score < bestScore) {
      bestScore = score;
      best = e;
    }
  }
  return best;
}

/** Arc tower: starting from `first`, keep jumping to the nearest unhit enemy within `jump` cells. */
export function chainTargets(first, enemies, count, jump, def) {
  const hit = [first];
  const used = new Set([first]);
  let cur = first;
  while (hit.length < count) {
    let next = null;
    let bestD = jump * jump;
    for (const e of enemies) {
      if (e.dead || used.has(e) || !canHit(def, e)) continue;
      const d = (e.x - cur.x) ** 2 + (e.y - cur.y) ** 2;
      if (d <= bestD) {
        bestD = d;
        next = e;
      }
    }
    if (!next) break;
    hit.push(next);
    used.add(next);
    cur = next;
  }
  return hit;
}

/** Where an enemy will be after `t` seconds if it keeps going straight. Used to lead mortar shots. */
export function leadPosition(enemy, t) {
  return { x: enemy.x + enemy.vx * t, y: enemy.y + enemy.vy * t };
}

/** Stats for a tower at a given level (1-based). */
export function towerStats(def, level) {
  return def.levels[Math.min(level, def.levels.length) - 1];
}

export function totalCost(def, level) {
  return def.levels.slice(0, level).reduce((s, l) => s + l.cost, 0);
}
