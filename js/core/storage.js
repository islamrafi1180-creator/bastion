// Settings and best results, saved in localStorage.

const KEY = 'bastion:v1';

export const DEFAULT_SETTINGS = {
  master: 0.8,
  sfx: 0.8,
  music: 0.5,
  musicOn: true,
  shake: true,
  quality: 'high', // high | low
  showRoute: true,
  autoStart: true,
  goldText: true,
};

/** True if this browser already has a Bastion save. */
export function hasSave(storage = globalThis.localStorage) {
  try {
    return Boolean(storage?.getItem(KEY));
  } catch {
    return false;
  }
}

export function loadSave(storage = globalThis.localStorage) {
  try {
    const data = JSON.parse(storage?.getItem(KEY) || '{}');
    return { settings: { ...DEFAULT_SETTINGS, ...(data.settings || {}) }, records: data.records || {}, seenHelp: Boolean(data.seenHelp) };
  } catch {
    return { settings: { ...DEFAULT_SETTINGS }, records: {}, seenHelp: false };
  }
}

export function writeSave(save, storage = globalThis.localStorage) {
  try {
    storage?.setItem(KEY, JSON.stringify(save));
  } catch {
    /* storage full or disabled: the game still works, it just won't remember */
  }
}

export function starsFor(result) {
  if (result.state !== 'won') return 0;
  const ratio = result.lives / result.startLives;
  return ratio >= 0.9 ? 3 : ratio >= 0.5 ? 2 : 1;
}

/**
 * Record a finished game. Returns { record, isBest } where record is the stored
 * best for that map + difficulty.
 */
export function recordResult(records, { mapId, difficulty, endless, wave, state, score, lives, startLives }) {
  const key = `${mapId}:${difficulty}${endless ? ':endless' : ''}`;
  const prev = records[key];
  const stars = starsFor({ state, lives, startLives });
  const isBest = !prev || score > prev.score;
  const next = {
    bestWave: Math.max(prev?.bestWave || 0, wave),
    stars: Math.max(prev?.stars || 0, stars),
    score: Math.max(prev?.score || 0, score),
    won: Boolean(prev?.won) || state === 'won',
  };
  records[key] = next;
  return { record: next, isBest, stars };
}

export function bestFor(records, mapId, difficulty, endless = false) {
  return records[`${mapId}:${difficulty}${endless ? ':endless' : ''}`] || null;
}
