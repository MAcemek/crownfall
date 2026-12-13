// Worker for tests/_simPool.js: plays a list of seeds and posts back compact results.
import { parentPort, workerData } from 'node:worker_threads';
import { play, greedyBot } from './_sim.js';

import { setConfig } from '../src/rules/index.js';

const { seeds, mode, ascension, unlocked, config } = workerData;
if (config) setConfig(config); // tuning experiments only
const out = [];
for (const seed of seeds) {
  const { run, capped } = play(seed, greedyBot, { tag: 'pool', ascension, mode, unlocked });
  out.push({ seed, floor: run.floor, won: run.phase === 'won', dead: run.phase === 'dead', capped, boons: run.boons.length, boss: run.boss });
}
parentPort.postMessage(out);
