// @ts-check
// Run scoring (SPEC section 16). Pure function of run.stats + run.phase + run.ascension.
import { CONFIG } from './config.js';
import { PIECES } from './pieces.js';

/**
 * breakdown: floors, kills, boss, victory, speed are non-negative points; damage is the (negative)
 * penalty; multiplier is the ascension factor. total = max(0, round(sum * multiplier)).
 * @param {import('../types.js').Run} run
 * @returns {import('../types.js').ScoreResult}
 */
export function scoreRun(run) {
  const S = CONFIG.score;
  const stats = run.stats;
  const byType = stats.killsByType || {};
  let value = 0;
  for (const [type, n] of Object.entries(byType)) value += (PIECES[type] ? PIECES[type].value : 0) * n;
  let speed = 0;
  for (const t of stats.floorTurns || []) speed += Math.max(0, S.parTurns - t) * S.perTurnUnderPar;
  const floors = (stats.floorsCleared || 0) * S.floor;
  const kills = value * S.killPerValue;
  const boss = (byType.regent || 0) + (byType.warden || 0) > 0 ? S.boss : 0;
  const victory = run.phase === 'won' ? S.victory : 0;
  const damage = -(stats.damageTaken || 0) * S.perDamage;
  const multiplier = 1 + (run.ascension || 0) * S.perAscension;
  const total = Math.max(0, Math.round((floors + kills + boss + victory + speed + damage) * multiplier));
  return { total, breakdown: { floors, kills, boss, victory, speed, damage, multiplier } };
}
