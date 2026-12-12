// Meta progression.
import { BOONS } from './pacts.js';

export function newMeta() {
  return { version: 1, runs: 0, wins: 0, bestFloor: 0, totalKills: 0, unlocked: [], maxAscension: 0, bestByAscension: {} };
}

export function applyRunResult(meta, run) {
  const m = structuredClone(meta);
  const won = run.phase === 'won';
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
