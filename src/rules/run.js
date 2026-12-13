// @ts-check
// Run lifecycle: newRun, save/load, action validity, previews, debug helpers.
import { seedState, rngInt } from './rng.js';
import { basePool, deriveStats, BOONS, BURDENS } from './pacts.js';
import { cdMaxFor } from './pieces.js';
import { CONFIG } from './config.js';
import { generateFloor } from './floors.js';
import { step, validateAction, legalMoves, debugKillKing, forceClearFloor } from './step.js';

export { legalMoves, debugKillKing };

export const ASCENSIONS = [
  { level: 1, name: 'WAR HORN', desc: 'ALL ENEMIES HAVE +1 HP', burden: 'rally' },
  { level: 2, name: 'WAR LEVY', desc: 'REINFORCEMENTS COME 3 TURNS SOONER', burden: 'reinforcements' },
  { level: 3, name: 'ARMORED KING', desc: 'ENEMY KING HAS +3 HP', burden: 'fortified_king' },
  { level: 4, name: 'SPURRED STEEDS', desc: 'KNIGHTS WAIT 1 TURN LESS', burden: 'swift_knights' },
  { level: 5, name: 'CRUSHING BLOWS', desc: 'QUEENS DEAL 2 DAMAGE', burden: 'heavy_blows' },
];

/**
 * FNV-1a 32-bit hash of 'crownfall-daily-' + dateStr (YYYY-MM-DD) -> uint32 (SPEC 19a). Pure; the UI supplies the date.
 * @param {string} dateStr
 */
export function dailySeed(dateStr) {
  const text = `crownfall-daily-${dateStr}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** @param {{ seed?: number, ascension?: number, unlocked?: string[], mode?: 'normal'|'daily'|'tutorial', dailyDate?: string }} [opts] @returns {import('../types.js').Run} */
export function newRun({ seed, ascension = 0, unlocked = [], mode = 'normal', dailyDate } = {}) {
  const daily = mode === 'daily';
  if (seed === undefined || seed === null) seed = daily && dailyDate ? dailySeed(dailyDate) : 0;
  const asc = daily ? 0 : Math.max(0, Math.min(5, ascension | 0));
  const unlockedKeys = daily ? [] : unlocked.slice();
  /** @type {import('../types.js').Run} */
  const run = {
    version: 1,
    mode: daily ? 'daily' : 'normal',
    seed,
    rng: seedState(seed),
    ascension: asc,
    floor: 1,
    phase: 'floor',
    player: { x: CONFIG.floors.startX, y: CONFIG.floors.startY, hp: CONFIG.player.hp, embers: CONFIG.player.startEmbers, ward: false, movedLastTurn: false, springIn: 0 },
    rerolls: 0,
    boons: [],
    burdens: ASCENSIONS.filter((a) => a.level <= asc).map((a) => a.burden),
    pool: basePool(unlockedKeys),
    unlocked: unlockedKeys,
    boss: null,
    seenCrossroads: [],
    crossroads: null,
    offer: null,
    stats: { kills: 0, turns: 0, kindles: 0, damageTaken: 0, floorsCleared: 0, strikeHealUsedThisFloor: false, killsByType: {}, floorTurns: [] },
    board: /** @type {any} */ (null), // filled by generateFloor below
  };
  if (daily) {
    run.dailyDate = dailyDate || '';
    // one random non-legendary boon and one random burden, applied like a pact before floor 1 is built
    const boons = run.pool.filter((id) => BOONS[id].rarity !== 'legendary');
    const burdens = Object.keys(BURDENS);
    const boon = boons[rngInt(run, boons.length)];
    const burden = burdens[rngInt(run, burdens.length)];
    run.boons.push(boon);
    run.burdens.push(burden);
    run.dailyMods = { boon, burden };
  }
  generateFloor(run);
  const st = deriveStats(run);
  run.player.hp = st.maxHp;
  run.player.embers = st.startEmbers;
  run.player.springIn = st.emberSpring;
  return run;
}

/** The fixed practice board (SPEC 19b): no rng effects on the layout, no reinforcements, never recorded. */
export function newTutorialRun() {
  const run = newRun({ seed: 1 });
  run.mode = 'tutorial';
  const spec = [['king', 3, 0, 3], ['pawn', 2, 4, 2], ['pawn', 5, 5, 2], ['knight', 6, 2, 3]];
  run.board = {
    turn: 0, reinforceIn: 999, incoming: null, incomingMore: [], nextId: spec.length + 1, formation: 'TUTORIAL',
    pieces: spec.map(([type, x, y, hp], i) => {
      const cdMax = cdMaxFor(String(type), run.burdens);
      return { id: i + 1, type: String(type), x: Number(x), y: Number(y), hp: Number(hp), maxHp: Number(hp), cd: cdMax + 1, cdMax, armorUsed: false };
    }),
    hazards: [], bossPhase: 0, summonIn: 0,
  };
  const st = deriveStats(run);
  Object.assign(run.player, { x: CONFIG.floors.startX, y: CONFIG.floors.startY, hp: st.maxHp, embers: st.startEmbers, ward: false, movedLastTurn: false });
  return run;
}

// v1 saves lack the v2 fields: fill defaults (idempotent for v2 runs).
function upgradeRun(r) {
  const legacy = typeof r.rerolls !== 'number';
  if (legacy) {
    r.rerolls = 0;
    if (Array.isArray(r.pool)) for (const id of basePool()) if (!r.pool.includes(id)) r.pool.push(id);
  }
  if (typeof r.player.springIn !== 'number') r.player.springIn = 0;
  if (!r.stats.killsByType || typeof r.stats.killsByType !== 'object') r.stats.killsByType = {};
  if (!Array.isArray(r.stats.floorTurns)) r.stats.floorTurns = [];
  if (typeof r.stats.strikeHealUsedThisFloor !== 'boolean') r.stats.strikeHealUsedThisFloor = false;
  if (!Array.isArray(r.board.hazards)) r.board.hazards = [];
  if (r.board.incoming === undefined) r.board.incoming = null;
  // v3 fields (idempotent)
  if (r.mode !== 'normal' && r.mode !== 'daily' && r.mode !== 'tutorial') r.mode = 'normal';
  if (!Array.isArray(r.seenCrossroads)) r.seenCrossroads = [];
  if (r.crossroads === undefined) r.crossroads = null;
  if (!Array.isArray(r.board.incomingMore)) r.board.incomingMore = [];
  if (!Array.isArray(r.unlocked)) {
    // old saves: the boon pool tells which unlock keys the player owned
    r.unlocked = Array.isArray(r.pool)
      ? Object.values(BOONS).filter((b) => b.unlock && r.pool.includes(b.id)).map((b) => /** @type {string} */ (b.unlock))
      : [];
  }
  if (r.boss !== 'regent' && r.boss !== 'warden') {
    r.boss = r.board.pieces.some((p) => p.type === 'warden') ? 'warden'
      : r.floor >= CONFIG.floors.bossFloor ? 'regent' : null;
  }
  return r;
}

export function serializeRun(run) {
  return JSON.stringify(run);
}

export function deserializeRun(str) {
  try {
    const r = JSON.parse(str);
    if (!r || typeof r !== 'object' || r.version !== 1) return null;
    if (!r.player || !r.board || !Array.isArray(r.board.pieces) || !Array.isArray(r.boons) ||
        !Array.isArray(r.burdens) || !r.stats || typeof r.phase !== 'string') return null;
    return upgradeRun(r);
  } catch (e) {
    return null;
  }
}

// Fresh run with the same ascension and the unlocks implied by the old run's pool.
/** @param {import('../types.js').Run} run @param {number} [seed] @param {string[]} [metaUnlocked] */
export function restartRun(run, seed, metaUnlocked) {
  const unlocked = Object.values(BOONS).filter((b) => b.unlock && run.pool.includes(b.id)).map((b) => /** @type {string} */ (b.unlock));
  if (Array.isArray(metaUnlocked)) for (const k of metaUnlocked) if (!unlocked.includes(k)) unlocked.push(k);
  const next = seed === undefined || seed === null ? ((run.rng ^ 0x9e3779b9) >>> 0) : seed;
  return newRun({ seed: next, ascension: run.ascension, unlocked });
}

export function canAct(run, action) {
  return validateAction(run, action);
}

export function previewAction(run, action) {
  if (!validateAction(run, action)) return { hurt: 0, dies: false };
  const { run: r2, events } = step(run, action);
  let hurt = 0;
  for (const e of events) if (e.t === 'playerHurt' && !e.blocked) hurt += e.amount;
  return { hurt, dies: r2.phase === 'dead' };
}

// Debug: fast-forward to floor N taking random pacts / sanctuary choices.
/** @param {{ seed?: number, ascension?: number, unlocked?: string[], floor?: number }} [opts] */
export function newRunAtFloor({ seed, ascension = 0, unlocked = [], floor = 1 } = {}) {
  let run = newRun({ seed, ascension, unlocked });
  const target = Math.max(1, Math.min(CONFIG.floors.bossFloor, floor | 0));
  while (run.floor < target) {
    run = forceClearFloor(run).run;
    if (run.phase === 'pact') {
      run = step(run, { type: 'choosePact', index: rngInt(run, /** @type {import('../types.js').PactEntry[]} */ (run.offer).length) }).run;
    } else if (run.phase === 'crossroads') {
      const open = /** @type {any} */ (run.crossroads).options.map((o, i) => (o.enabled ? i : -1)).filter((i) => i >= 0);
      run = step(run, { type: 'crossroads', choice: open[rngInt(run, open.length)] }).run;
    } else if (run.phase === 'sanctuary') {
      const boons = /** @type {import('../types.js').SanctuaryOffer} */ (run.offer).boons;
      const pick = rngInt(run, boons.length + 1);
      run = step(run, pick === boons.length
        ? { type: 'sanctuary', choice: 'heal' }
        : { type: 'sanctuary', choice: 'boon', index: pick }).run;
    } else break;
  }
  return run;
}
