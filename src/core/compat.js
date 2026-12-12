// Guards for the v2 rules API (SPEC sections 14-17). Everything here degrades gracefully when the
// rules layer has not shipped a given export yet. Uses namespace access only (never named imports),
// so a missing export can never break module loading.
import * as R from '../rules/index.js';

const FALLBACK_RARITY = { common: { label: 'COMMON' }, rare: { label: 'RARE' }, legendary: { label: 'LEGENDARY' } };
export const RARITY = R.RARITY || FALLBACK_RARITY;

export const hasApi = {
  score: () => typeof R.scoreRun === 'function',
  record: () => typeof R.recordScore === 'function',
  restart: () => typeof R.restartRun === 'function',
  rarity: () => !!R.RARITY,
};

export function boonDef(id) {
  return R.BOONS[id] || R.BURDENS[id] || { id, name: String(id).toUpperCase(), desc: '' };
}

export function rarityOf(def) {
  return def && RARITY[def.rarity] ? def.rarity : 'common';
}

export function categoryOf(def, burden = false) {
  if (burden) return 'court';
  return def && def.category ? def.category : 'weapon';
}

/** Whole-number score for a run (+ breakdown). */
export function scoreRun(run) {
  return R.scoreRun(run);
}

export function killsByType(run) {
  const k = run.stats && run.stats.killsByType;
  return k && typeof k === 'object' ? k : null;
}

export function restartRun(run, seed) {
  return R.restartRun(run, seed);
}

/** Record an entry into meta.highScores. Returns { meta, rank } (rank 0 = did not place). */
export function recordScore(meta, entry) {
  return R.recordScore(meta, entry);
}

/** Threat tiles of pieces acting in two turns (the omen boon). Only when the rules support it. */
export function soonThreats(run) {
  try {
    const st = R.deriveStats(run);
    if (!st.omen) return null;
    const t = R.threats(run, { soon: true });
    return t && t.tiles ? t.tiles : null;
  } catch (e) {
    return null;
  }
}

/**
 * Finish a run exactly once: meta (applyRunResult) -> high score -> save meta -> clear the saved run.
 * `ctx` guards against double recording. Returns { newly, rank, score, breakdown }.
 */
export function finishRun(app, run, clearRun, ctx) {
  if (ctx.done) return ctx.result;
  ctx.done = true;
  let newly = [];
  let rank = 0;
  const sc = scoreRun(run);
  const st0 = run.stats || {};
  const empty = !(st0.turns > 0) && !(st0.kills > 0); // nothing happened: never a record
  if (ctx.practice || empty) {
    clearRun();
    ctx.result = { newly, rank, score: sc.total, breakdown: sc.breakdown, practice: !!ctx.practice };
    return ctx.result;
  }
  try {
    const res = R.applyRunResult(app.meta, run);
    app.meta = res.meta;
    newly = res.newlyUnlocked || [];
    if (!Array.isArray(app.meta.highScores)) app.meta.highScores = [];
    const st = run.stats || {};
    const dup = app.meta.highScores.findIndex((h) => h.seed === run.seed && h.score === sc.total && h.turns === (st.turns || 0) && h.floor === run.floor);
    if (dup >= 0) rank = dup + 1; // the rules already recorded it
    else if (sc.total > 0) {
      const r2 = recordScore(app.meta, {
        score: sc.total, floor: run.floor, won: run.phase === 'won', ascension: run.ascension || 0,
        seed: run.seed, kills: st.kills || 0, turns: st.turns || 0, date: new Date().toISOString().slice(0, 10),
      });
      app.meta = r2.meta;
      rank = r2.rank;
    }
    app.saveMeta();
  } catch (e) {
    /* keep going to the end screen */
  }
  clearRun();
  ctx.result = { newly, rank, score: sc.total, breakdown: sc.breakdown, practice: false };
  return ctx.result;
}

/** Debug (?debug=1) and floor-skip (?floor=N) starts are practice: they never touch meta or high scores. */
export function isPractice(params) {
  return params.get('debug') === '1' || parseInt(params.get('floor'), 10) > 1;
}
