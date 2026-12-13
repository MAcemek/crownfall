// @ts-check
// Central tunables (SPEC section 14). Every number the rules read lives here.
// Consumers must read CONFIG.x.y at call time (never cache sub-objects) so tests can setConfig().

/** @type {import('../types.js').Config} */
const DEFAULTS = {
  player: { hp: 3, strikeDmg: 1, startEmbers: 3 },
  weapon: {
    shards: 5, damagePerShard: 1, spreadDeg: 40, focusedSpreadDeg: 20, range: 4,
    maxEmbers: 3, kindleAmount: 2, rayStep: 0.05,
  },
  pieces: {
    pawn: { hp: 2, cdMax: 2, value: 1 },
    knight: { hp: 3, cdMax: 2, value: 3 },
    bishop: { hp: 3, cdMax: 3, value: 3 },
    rook: { hp: 4, cdMax: 3, value: 5 },
    queen: { hp: 5, cdMax: 3, value: 9 },
    king: { hp: 6, cdMax: 4, value: 0 },
    regent: { hp: 30, cdMax: 3, value: 0 },
    warden: { hp: 70, cdMax: 2, value: 0 },
    bastion: { hp: 6, cdMax: 0, value: 2 },
  },
  floors: {
    budgets: [8, 10, 17, 21, 27, 32, 41, 48, 56, 64, 70, 74],
    bossFloor: 13,
    maxPieces: 17, // incl. the king; budget beyond this is spent promoting pieces
    sanctuaryFloors: [4, 8],
    bishopRookFrom: 4,
    queenFrom: 7,
    queenCapMid: 1,
    queenLateFrom: 10,
    queenCapLate: 2,
    fillKnightFrom: 2,
    balanceFrom: 9, // floors from here balance knights / bishops / rooks (fill and over-cap promotion)
    balanceWeights: { knight: 1, bishop: 1, rook: 1.25, queen: 1.5 },
    kingXMin: 2,
    kingXSpan: 4,
    initialCdBase: 2,
    strictTries: 50,
    maxTries: 100,
    startX: 4,
    startY: 7,
    clearHeal: 1,
    reinforce: {
      base: 12, minInterval: 6, levyMin: 5, absoluteMin: 5,
      retryIn: 2, spawnCdBonus: 1, knightFrom: 4, mixedFrom: 7, rookFrom: 10,
    },
  },
  boss: {
    layout: [
      ['regent', 3, 0], ['pawn', 2, 1], ['pawn', 3, 1], ['pawn', 4, 1], ['pawn', 5, 1],
      ['knight', 1, 0], ['knight', 5, 0], ['rook', 0, 0], ['rook', 7, 0],
    ],
    regentHp: 40, regentReach: 4, phase2Hp: 15, phase3Hp: 6, phase3CdMax: 2,
    firstSummonIn: 4, summonEvery: 3, summonRetry: 1, hazardDamage: 1,
    // THE GILDED WARDEN (SPEC 21)
    wardenLayout: [
      ['warden', 4, 0], ['bastion', 1, 1], ['bastion', 6, 1],
      ['pawn', 2, 2], ['pawn', 4, 2], ['pawn', 6, 2], ['bishop', 2, 0], ['bishop', 5, 0],
    ],
    wardenHp: 70, wardenReach: 3, wardenPhase2Hp: 52, wardenPhase3Hp: 22, wardenPhase3CdMax: 1,
    wardenPhase3Steps: 2, shieldCap: 1, wallEvery: 2, wallSize: 3, wallRow: 2, wallRetry: 2,
  },
  daily: { keep: 30 },
  crossroads: { floors: [2, 6, 10], healCost: 1, emberWell: 2 },
  score: {
    floor: 100, killPerValue: 10, boss: 1000, victory: 2000, parTurns: 20,
    perTurnUnderPar: 5, perDamage: 25, perAscension: 0.25,
  },
  combat: { enemyDamage: 1 },
  rarityWeights: { common: 60, rare: 30, legendary: 10 },
  offers: { pactSize: 3, sanctuarySize: 2, maxHighScores: 10 },
};

/** @type {import('../types.js').Config} */
export const CONFIG = structuredClone(DEFAULTS);

/** @param {any} target @param {any} patch */
function merge(target, patch) {
  for (const k of Object.keys(patch)) {
    const v = patch[k];
    if (v && typeof v === 'object' && !Array.isArray(v) && target[k] && typeof target[k] === 'object') merge(target[k], v);
    else target[k] = Array.isArray(v) ? v.slice() : v;
  }
}

/** Deep-merge a patch into CONFIG. TESTS ONLY. @param {any} patch */
export function setConfig(patch) {
  merge(CONFIG, patch);
}

/** Restore the defaults. TESTS ONLY. */
export function resetConfig() {
  for (const k of Object.keys(CONFIG)) delete /** @type {any} */ (CONFIG)[k];
  Object.assign(CONFIG, structuredClone(DEFAULTS));
}
