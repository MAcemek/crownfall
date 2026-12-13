// @ts-check
// Public rules API (SPEC sections 2 and 16).
export { newRun, restartRun, legalMoves, canAct, previewAction, serializeRun, deserializeRun, newRunAtFloor, newTutorialRun, dailySeed, debugKillKing, ASCENSIONS } from './run.js';
export { step } from './step.js';
export { previewBurst } from './burst.js';
export { threats } from './threats.js';
export { deriveStats, BOONS, BURDENS, RARITY, CROSSROADS } from './pacts.js';
export { PIECES } from './pieces.js';
export { newMeta, applyRunResult, recordScore, recordDaily, normalizeMeta } from './meta.js';
export { scoreRun } from './score.js';
export { CONFIG, setConfig, resetConfig } from './config.js';
export { BEHAVIOURS, chooseMove } from './ai.js';
