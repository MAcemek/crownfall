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
  daily: () => typeof R.dailySeed === 'function',
  tutorial: () => typeof R.newTutorialRun === 'function',
};

// ---------------------------------------------------------------- v3: modes (SPEC sections 19-21)
/** Local calendar date as YYYY-MM-DD (never UTC: "today" is the player's day). */
export function localDate(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export const modeOf = (run) => (run && run.mode) || 'normal';

/** The daily entry already stored for this date, or null. */
export function dailyEntry(meta, date) {
  const list = meta && Array.isArray(meta.dailies) ? meta.dailies : [];
  return list.find((d) => d && d.date === date) || null;
}

/** True when today's daily result is already in meta (so a new daily is practice). */
export function dailyPlayed(meta, date = localDate()) {
  return !!dailyEntry(meta, date);
}

/** A fresh daily run for a date (YYYY-MM-DD), or null when the rules do not know dailies yet. */
export function newDailyRun(date, unlocked = []) {
  if (!hasApi.daily()) return null;
  return R.newRun({ seed: R.dailySeed(date), mode: 'daily', dailyDate: date, ascension: 0, unlocked });
}

export function newTutorialRun() {
  return hasApi.tutorial() ? R.newTutorialRun() : null;
}

/** Name of the final boss for a run (or its board): 'regent' | 'warden'. */
export function bossOf(run) {
  if (run && run.boss) return run.boss;
  const ps = (run && run.board && run.board.pieces) || [];
  return ps.some((p) => p.type === 'warden') ? 'warden' : 'regent';
}
export const BOSS_NAME = { regent: 'THE HOLLOW REGENT', warden: 'THE GILDED WARDEN' };

/** A fresh run in the same mode as `run` (restart keeps daily / tutorial; normal gets a new random seed). */
export function freshRunLike(run, meta) {
  const m = modeOf(run);
  if (m === 'tutorial') {
    const t = newTutorialRun();
    if (t) return t;
  }
  if (m === 'daily') {
    const d = newDailyRun(run.dailyDate || localDate(), (meta && meta.unlocked) || []);
    if (d) return d;
  }
  const seed = (Math.random() * 4294967296) >>> 0;
  return restartRun({ ...run, mode: 'normal' }, seed, (meta && meta.unlocked) || []);
}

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
  const mode = modeOf(run);
  if (mode === 'tutorial') {
    // the tutorial is always practice and must never touch the single save slot (a real run may be waiting there)
    ctx.result = { newly, rank, score: sc.total, breakdown: sc.breakdown, practice: true, tutorial: true, mode };
    return ctx.result;
  }
  if (mode === 'daily') return finishDaily(app, run, clearRun, ctx, sc, empty);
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
        seed: run.seed, kills: st.kills || 0, turns: st.turns || 0, date: localDate(),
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

function finishDaily(app, run, clearRun, ctx, sc, empty) {
  const date = run.dailyDate || ctx.dailyDate || localDate();
  const already = dailyPlayed(app.meta, date);
  const base = { newly: [], rank: 0, score: sc.total, breakdown: sc.breakdown, daily: true, date, mode: 'daily' };
  if (ctx.practice || already || empty) {
    clearRun();
    ctx.result = { ...base, practice: !!(ctx.practice || already) };
    return ctx.result;
  }
  const st = run.stats || {};
  try {
    app.meta = R.applyRunResult(app.meta, run).meta;
    const entry = { date, score: sc.total, floor: run.floor, won: run.phase === 'won', kills: st.kills || 0, turns: st.turns || 0 };
    if (typeof R.recordDaily === 'function') app.meta = R.recordDaily(app.meta, entry).meta;
    else app.meta.dailies = [entry, ...(Array.isArray(app.meta.dailies) ? app.meta.dailies : [])].slice(0, 30);
    app.saveMeta();
  } catch (e) {
    /* keep going to the end screen */
  }
  clearRun();
  ctx.result = { ...base, practice: false };
  return ctx.result;
}

/** Debug (?debug=1) and floor-skip (?floor=N) starts are practice: they never touch meta or high scores. */
export function isPractice(params) {
  return params.get('debug') === '1' || parseInt(params.get('floor'), 10) > 1;
}
