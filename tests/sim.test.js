import test from 'node:test';
import assert from 'node:assert/strict';
import { play, randomBot, greedyBot } from './_sim.js';

test('random-legal-action bot over 200 seeds', () => {
  let capped = 0;
  let ended = 0;
  const floors = [];
  for (let seed = 1; seed <= 200; seed++) {
    const { run, capped: c } = play(seed, randomBot, { tag: 'random', ascension: seed % 6 === 0 ? seed % 5 : 0 });
    if (c) capped++;
    else { assert.ok(run.phase === 'dead' || run.phase === 'won'); ended++; }
    floors.push(run.floor);
  }
  console.log(`[sim random] seeds=200 ended=${ended} floorCapHits=${capped} avgFloor=${(floors.reduce((a, b) => a + b, 0) / floors.length).toFixed(2)}`);
  assert.equal(ended + capped, 200);
});

test('greedy bot over 100 seeds', () => {
  const floors = [];
  let wins = 0;
  let capped = 0;
  const dist = {};
  for (let seed = 1; seed <= 100; seed++) {
    const { run, capped: c } = play(seed, greedyBot, { tag: 'greedy' });
    if (c) capped++;
    else assert.ok(run.phase === 'dead' || run.phase === 'won');
    if (run.phase === 'won') wins++;
    floors.push(run.floor);
    dist[run.floor] = (dist[run.floor] || 0) + 1;
  }
  const avg = floors.reduce((a, b) => a + b, 0) / floors.length;
  console.log(`[sim greedy] seeds=100 avgFloor=${avg.toFixed(2)} winRate=${(wins / 100 * 100).toFixed(1)}% floorCapHits=${capped} distribution=${JSON.stringify(dist)}`);
  assert.equal(capped, 0, 'greedy bot should never hit the 300-turn floor cap');
});
