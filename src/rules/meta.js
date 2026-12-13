// @ts-check
// Meta progression (SPEC section 12, 16).
import { BOONS } from './pacts.js';
import { CONFIG } from './config.js';

export function newMeta() {
  return {
    version: 1, runs: 0, wins: 0, bestFloor: 0, totalKills: 0, unlocked: [], maxAscension: 0,
    bestByAscension: {}, highScores: [], dailies: [],
  };
}

// Fill any fields missing from an older saved meta (idempotent; returns a new object).
export function normalizeMeta(meta) {
  const m = Object.assign(newMeta(), structuredClone(meta && typeof meta === 'object' ? meta : {}));
  if (!Array.isArray(m.highScores)) m.highScores = [];
  if (!Array.isArray(m.dailies)) m.dailies = [];
  if (!Array.isArray(m.unlocked)) m.unlocked = [];
  if (!m.bestByAscension || typeof m.bestByAscension !== 'object') m.bestByAscension = {};
  return m;
}

// Insert a score entry (sorted desc, ties keep the older entry first, top N kept).
// rank is 1-based, 0 if it did not place. `date` comes from the caller (rules never read the clock).
export function recordScore(meta, entry) {
  const m = normalizeMeta(meta);
  const list = m.highScores;
  let idx = list.findIndex((e) => entry.score > e.score);
  if (idx === -1) idx = list.length;
  if (idx >= CONFIG.offers.maxHighScores) return { meta: m, rank: 0 };
  list.splice(idx, 0, { ...entry });
  m.highScores = list.slice(0, CONFIG.offers.maxHighScores);
  return { meta: m, rank: idx + 1 };
}

// Store a daily result: only the first entry per date counts; newest first, CONFIG.daily.keep kept.
// first === false means that date was already recorded and nothing changed.
export function recordDaily(meta, entry) {
  const m = normalizeMeta(meta);
  if (m.dailies.some((e) => e && e.date === entry.date)) return { meta: m, first: false };
  m.dailies.unshift({ ...entry });
  m.dailies = m.dailies.slice(0, CONFIG.daily.keep);
  return { meta: m, first: true };
}

export function applyRunResult(meta, run) {
  const m = normalizeMeta(meta);
  const won = run.phase === 'won';
  if (run.mode === 'tutorial') return { meta: m, newlyUnlocked: [] }; // practice: never recorded
  if (run.mode === 'daily') {
    // dailies count as runs, kills and best floor, but unlock nothing and never touch ascension progress
    m.runs += 1;
    m.bestFloor = Math.max(m.bestFloor, run.floor);
    m.totalKills += run.stats.kills;
    return { meta: m, newlyUnlocked: [] };
  }
  m.runs += 1;
  if (won) m.wins += 1;
  m.bestFloor = Math.max(m.bestFloor, run.floor);
  m.totalKills += run.stats.kills;
  const prev = m.bestByAscension[run.ascension] || 0;
  m.bestByAscension[run.ascension] = Math.max(prev, run.floor);
  if (won) m.maxAscension = Math.max(m.maxAscension, Math.min(5, run.ascension + 1));
  const keys = [];
  if (run.floor >= 5) keys.push('floor5');
  if (run.floor >= 9) keys.push('floor9');
  if (won) keys.push('victory');
  if (won && run.ascension >= 1) keys.push('asc1');
  const newlyUnlocked = [];
  for (const k of keys) {
    if (m.unlocked.includes(k)) continue;
    m.unlocked.push(k);
    for (const b of Object.values(BOONS)) if (b.unlock === k) newlyUnlocked.push(b.id);
  }
  return { meta: m, newlyUnlocked };
}
