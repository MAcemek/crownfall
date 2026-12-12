import test from 'node:test';
import assert from 'node:assert/strict';
import { play, randomBot } from './_sim.js';
import { runGreedy, summarize } from './_simPool.js';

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
// Now (16-piece cap, spare budget promotes pieces): smart picks boss 44% / wins 5.7%; random picks 24.3% / 2.0%.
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
