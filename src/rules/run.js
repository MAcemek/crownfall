// @ts-check
// Run lifecycle: newRun, save/load, action validity, previews, debug helpers.
import { seedState, rngInt } from './rng.js';
import { basePool, deriveStats, BOONS } from './pacts.js';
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

/** @param {{ seed?: number, ascension?: number, unlocked?: string[] }} [opts] @returns {import('../types.js').Run} */
export function newRun({ seed = 0, ascension = 0, unlocked = [] } = {}) {
  const asc = Math.max(0, Math.min(5, ascension | 0));
  /** @type {import('../types.js').Run} */
  const run = {
    version: 1,
    seed,
    rng: seedState(seed),
    ascension: asc,
    floor: 1,
    phase: 'floor',
    player: { x: CONFIG.floors.startX, y: CONFIG.floors.startY, hp: CONFIG.player.hp, embers: CONFIG.player.startEmbers, ward: false, movedLastTurn: false, springIn: 0 },
    rerolls: 0,
    boons: [],
    burdens: ASCENSIONS.filter((a) => a.level <= asc).map((a) => a.burden),
    pool: basePool(unlocked),
    offer: null,
    stats: { kills: 0, turns: 0, kindles: 0, damageTaken: 0, floorsCleared: 0, strikeHealUsedThisFloor: false, killsByType: {}, floorTurns: [] },
    board: /** @type {any} */ (null), // filled by generateFloor below
  };
  generateFloor(run);
  const st = deriveStats(run);
  run.player.hp = st.maxHp;
  run.player.embers = st.startEmbers;
  run.player.springIn = st.emberSpring;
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
/** @param {import('../types.js').Run} run @param {number} [seed] */
export function restartRun(run, seed) {
  const unlocked = Object.values(BOONS).filter((b) => b.unlock && run.pool.includes(b.id)).map((b) => b.id);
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
