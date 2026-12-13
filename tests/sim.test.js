import test from 'node:test';
import assert from 'node:assert/strict';
import { play, randomBot } from './_sim.js';
import { runGreedy, summarize, bossSplit } from './_simPool.js';

const SEEDS = Array.from({ length: 300 }, (_, i) => i + 1);

test('random-legal-action bot over 200 seeds', () => {
  let capped = 0;
  let ended = 0;
  const floors = [];
  for (let seed = 1; seed <= 200; seed++) {
    const { run, capped: c } = play(seed, randomBot, { tag: 'random', ascension: seed % 6 === 0 ? seed % 5 : 0, mode: seed % 2 ? 'random' : 'smart' });
    if (c) capped++;
    else { assert.ok(run.phase === 'dead' || run.phase === 'won'); ended++; }
    floors.push(run.floor);
  }
  console.log(`[sim random] seeds=200 ended=${ended} floorCapHits=${capped} avgFloor=${(floors.reduce((a, b) => a + b, 0) / floors.length).toFixed(2)}`);
  assert.equal(ended + capped, 200);
});

// Balance guard. The sim is fully deterministic, so these bands are stable until the rules or the
// tuning in src/rules/config.js change. v1 (random picks): boss reached 78%, wins 11%.
// Before the late-floor rebalance (16-piece cap, knight-heavy floors 11-12): smart picks boss 44% / wins 5.7%; random picks 24.3% / 2.0%.
// v3 (crossroads + 4 boons + 2 burdens; budgets 17/21/27/32/41/48/56/64/70/74 from floor 3, 17-piece cap): smart picks boss 43.3% / wins 7.7%; random picks 23.3% / 3.7%.
// Before v3 (HEAD): smart 48.7% / 7.0%.
// Now (balanced knight/bishop/rook mix from floor 9, budgets 56/64/68 on floors 10-12): smart picks boss 48.7% / wins 7.0%; random picks 26.3% / 1.0%.
test('greedy bot, value-based pacts + rerolls, 300 seeds: boss <= 50%, wins 5-12%, no floor-cap hits', async () => {
  const s = summarize(await runGreedy(SEEDS, { mode: 'smart' }));
  console.log(`[sim greedy smart] ${JSON.stringify(s)}`);
  assert.equal(s.capHits, 0, 'greedy bot should never hit the 300-turn floor cap');
  assert.ok(s.bossReached <= 50, `boss reached ${s.bossReached}%`);
  assert.ok(s.winRate >= 5 && s.winRate <= 12, `win rate ${s.winRate}%`);
});

test('greedy bot, random pacts, 300 seeds: wins <= 15%, no floor-cap hits', async () => {
  const s = summarize(await runGreedy(SEEDS, { mode: 'random' }));
  console.log(`[sim greedy random] ${JSON.stringify(s)}`);
  assert.equal(s.capHits, 0);
  assert.ok(s.winRate <= 15, `win rate ${s.winRate}%`);
});

// Both final bosses (SPEC 21): with the 'victory' unlock the run meets the Regent or the Warden 50/50. Over the runs that
// reach floor 13 their kill rates must stay within 10 points of each other (tune CONFIG.boss.warden*).
test('greedy bot with the victory unlock: warden and regent kill rates within 10 points', async () => {
  const res = await runGreedy(SEEDS, { mode: 'smart', unlocked: ['victory'] });
  const s = summarize(res);
  const split = bossSplit(res);
  console.log(`[sim greedy smart, both bosses] ${JSON.stringify(s)} ${JSON.stringify(split)}`);
  assert.equal(s.capHits, 0);
  assert.ok(split.regent.reached >= 30 && split.warden.reached >= 30, 'enough samples of each boss');
  assert.ok(Math.abs(split.warden.killRate - split.regent.killRate) <= 10, `warden ${split.warden.killRate}% vs regent ${split.regent.killRate}%`);
});
