import test from 'node:test';
import assert from 'node:assert/strict';
import { newRun, newMeta } from '../src/rules/index.js';
import { finishRun, isPractice } from '../src/core/compat.js';

const mk = (stats) => {
  const run = newRun({ seed: 7 });
  run.phase = 'dead';
  Object.assign(run.stats, stats);
  return run;
};
const harness = () => {
  const app = { meta: newMeta(), saves: 0, saveMeta() { this.saves++; } };
  let cleared = 0;
  return { app, clear: () => cleared++, cleared: () => cleared };
};

test('a normal death with points is recorded once', () => {
  const h = harness();
  const ctx = { done: false };
  const run = mk({ turns: 12, kills: 3, floorsCleared: 1, killsByType: { pawn: 3 } });
  const res = finishRun(h.app, run, h.clear, ctx);
  assert.equal(h.app.meta.runs, 1);
  assert.equal(h.app.meta.highScores.length, 1);
  assert.ok(res.score > 0 && res.rank === 1);
  finishRun(h.app, run, h.clear, ctx); // guarded
  assert.equal(h.app.meta.runs, 1);
  assert.equal(h.app.meta.highScores.length, 1);
});

test('practice runs never record meta or high scores', () => {
  const h = harness();
  const res = finishRun(h.app, mk({ turns: 12, kills: 3, killsByType: { pawn: 3 } }), h.clear, { practice: true });
  assert.equal(h.app.meta.runs, 0);
  assert.equal(h.app.meta.highScores.length, 0);
  assert.equal(h.app.saves, 0);
  assert.equal(res.rank, 0);
  assert.equal(res.practice, true);
  assert.equal(h.cleared(), 1);
});

test('empty runs (0 turns, 0 kills) record nothing', () => {
  const h = harness();
  finishRun(h.app, mk({ turns: 0, kills: 0 }), h.clear, {});
  assert.equal(h.app.meta.runs, 0);
  assert.equal(h.app.meta.highScores.length, 0);
});

test('a zero-point death never gets a high score', () => {
  const h = harness();
  const res = finishRun(h.app, mk({ turns: 5, kills: 0, damageTaken: 3 }), h.clear, {});
  assert.equal(res.score, 0);
  assert.equal(res.rank, 0);
  assert.equal(h.app.meta.highScores.length, 0);
});

test('isPractice: ?debug=1 or ?floor=N>1', () => {
  assert.equal(isPractice(new URLSearchParams('')), false);
  assert.equal(isPractice(new URLSearchParams('seed=3')), false);
  assert.equal(isPractice(new URLSearchParams('debug=1')), true);
  assert.equal(isPractice(new URLSearchParams('floor=5')), true);
  assert.equal(isPractice(new URLSearchParams('floor=1')), false);
});
