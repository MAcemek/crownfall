// Run lifecycle: newRun, save/load, action validity, previews, debug helpers.
import { seedState, rngInt } from './rng.js';
import { basePool, deriveStats } from './pacts.js';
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

export function newRun({ seed, ascension = 0, unlocked = [] } = {}) {
  const asc = Math.max(0, Math.min(5, ascension | 0));
  const run = {
    version: 1,
    seed,
    rng: seedState(seed),
    ascension: asc,
    floor: 1,
    phase: 'floor',
    player: { x: 4, y: 7, hp: 3, embers: 3, ward: false, movedLastTurn: false },
    boons: [],
    burdens: ASCENSIONS.filter((a) => a.level <= asc).map((a) => a.burden),
    pool: basePool(unlocked),
    offer: null,
    stats: { kills: 0, turns: 0, kindles: 0, damageTaken: 0, floorsCleared: 0, strikeHealUsedThisFloor: false },
    board: null,
  };
  generateFloor(run);
  const st = deriveStats(run);
  run.player.hp = st.maxHp;
  run.player.embers = st.maxEmbers;
  return run;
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
    return r;
  } catch (e) {
    return null;
  }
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
export function newRunAtFloor({ seed, ascension = 0, unlocked = [], floor = 1 } = {}) {
  let run = newRun({ seed, ascension, unlocked });
  const target = Math.max(1, Math.min(13, floor | 0));
  while (run.floor < target) {
    run = forceClearFloor(run).run;
    if (run.phase === 'pact') {
      run = step(run, { type: 'choosePact', index: rngInt(run, run.offer.length) }).run;
    } else if (run.phase === 'sanctuary') {
      const pick = rngInt(run, run.offer.boons.length + 1);
      run = step(run, pick === run.offer.boons.length
        ? { type: 'sanctuary', choice: 'heal' }
        : { type: 'sanctuary', choice: 'boon', index: pick }).run;
    } else break;
  }
  return run;
}
