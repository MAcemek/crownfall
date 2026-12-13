// Runs the greedy bot over many seeds on worker threads (the sim is CPU heavy).
import { Worker } from 'node:worker_threads';
import os from 'node:os';

export function runGreedy(seeds, { mode = 'smart', ascension = 0, unlocked = [], config = null, workers = Math.min(12, os.cpus().length) } = {}) {
  const n = Math.max(1, Math.min(workers, seeds.length));
  const parts = Array.from({ length: n }, (_, w) => seeds.filter((_s, i) => i % n === w));
  return Promise.all(parts.map((part) => new Promise((resolve, reject) => {
    const wk = new Worker(new URL('./_simWorker.js', import.meta.url), { workerData: { seeds: part, mode, ascension, unlocked, config } });
    wk.once('message', resolve);
    wk.once('error', reject);
  }))).then((all) => all.flat().sort((a, b) => a.seed - b.seed));
}

export function summarize(results) {
  const N = results.length;
  const pct = (k) => +((results.filter(k).length / N) * 100).toFixed(1);
  const dist = {};
  for (const r of results) dist[r.floor] = (dist[r.floor] || 0) + 1;
  return {
    N, bossReached: pct((r) => r.floor >= 13), winRate: pct((r) => r.won), capHits: results.filter((r) => r.capped).length,
    avgFloor: +(results.reduce((a, r) => a + r.floor, 0) / N).toFixed(2), dist,
  };
}

// Per-boss kill rate over the runs that reached floor 13 (the boss floor).
export function bossSplit(results) {
  const out = {};
  for (const b of ['regent', 'warden']) {
    const reached = results.filter((r) => r.floor >= 13 && r.boss === b);
    const won = reached.filter((r) => r.won).length;
    out[b] = { reached: reached.length, won, killRate: reached.length ? +((won / reached.length) * 100).toFixed(1) : 0 };
  }
  return out;
}
