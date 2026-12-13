import test from 'node:test';
import assert from 'node:assert/strict';
import { newRun, step, legalMoves, serializeRun, deserializeRun, newMeta, applyRunResult, ASCENSIONS, BOONS } from '../src/rules/index.js';
import { testRng } from './_helpers.js';

function pickAction(run, rnd) {
  if (run.phase === 'pact') return { type: 'choosePact', index: rnd.int(3) };
  if (run.phase === 'sanctuary') return rnd.int(2) ? { type: 'sanctuary', choice: 'heal' } : { type: 'sanctuary', choice: 'boon', index: rnd.int(2) };
  const r = rnd.int(3);
  if (r === 0) { const m = legalMoves(run); const t = m[rnd.int(m.length)]; return { type: 'move', x: t.x, y: t.y }; }
  if (r === 1) return { type: 'burst', angle: rnd() * Math.PI * 2 };
  return { type: 'kindle' };
}

test('serialize -> deserialize is identical and continuing is deterministic', () => {
  for (let seed = 1; seed <= 20; seed++) {
    let a = newRun({ seed, ascension: seed % 4 });
    const rnd = testRng(seed);
    for (let i = 0; i < 40 && a.phase !== 'dead' && a.phase !== 'won'; i++) a = step(a, pickAction(a, rnd)).run;
    const str = serializeRun(a);
    let b = deserializeRun(str);
    assert.deepEqual(b, a);
    assert.equal(serializeRun(b), str);
    const r1 = testRng(seed + 1000);
    const r2 = testRng(seed + 1000);
    for (let i = 0; i < 80; i++) {
      if (a.phase === 'dead' || a.phase === 'won') break;
      const act = pickAction(a, r1);
      assert.deepEqual(act, pickAction(b, r2));
      const sa = step(a, act);
      const sb = step(b, act);
      assert.deepEqual(sa.events, sb.events);
      assert.deepEqual(sa.run, sb.run);
      a = sa.run;
      b = sb.run;
    }
  }
});

test('deserialize rejects bad input', () => {
  assert.equal(deserializeRun('not json'), null);
  assert.equal(deserializeRun('null'), null);
  assert.equal(deserializeRun('{"version":2}'), null);
  assert.equal(deserializeRun('{"version":1}'), null);
  assert.equal(deserializeRun(undefined), null);
  const ok = JSON.parse(serializeRun(newRun({ seed: 1 })));
  ok.version = 7;
  assert.equal(deserializeRun(JSON.stringify(ok)), null);
});

test('run state is plain JSON', () => {
  const run = newRun({ seed: 8 });
  assert.deepEqual(JSON.parse(JSON.stringify(run)), run);
});

test('meta: unlocks, ascension and bests', () => {
  let meta = newMeta();
  assert.deepEqual(Object.keys(meta).sort(), ['bestByAscension', 'bestFloor', 'dailies', 'highScores', 'maxAscension', 'runs', 'totalKills', 'unlocked', 'version', 'wins']);
  const run = newRun({ seed: 1 });
  run.floor = 5; run.phase = 'dead'; run.stats.kills = 7;
  let res = applyRunResult(meta, run);
  assert.deepEqual(res.newlyUnlocked, ['knights_gait']);
  assert.deepEqual(res.meta.unlocked, ['floor5']);
  assert.equal(res.meta.bestFloor, 5);
  assert.equal(res.meta.totalKills, 7);
  assert.equal(res.meta.runs, 1);
  assert.deepEqual(meta, newMeta(), 'input meta not mutated');
  meta = res.meta;
  res = applyRunResult(meta, run);
  assert.deepEqual(res.newlyUnlocked, []);
  const win = newRun({ seed: 2, ascension: 1 });
  win.floor = 13; win.phase = 'won';
  res = applyRunResult(meta, win);
  assert.deepEqual(res.newlyUnlocked.sort(), ['hourglass', 'regicide', 'volatile_dead']);
  assert.equal(res.meta.maxAscension, 2);
  assert.equal(res.meta.wins, 1);
  assert.equal(res.meta.bestByAscension[1], 13);
  assert.equal(ASCENSIONS.length, 5);
  assert.deepEqual(ASCENSIONS.map((a) => a.burden), ['rally', 'reinforcements', 'fortified_king', 'swift_knights', 'heavy_blows']);
  assert.ok(BOONS.hourglass.unlock === 'asc1');
  const w5 = newRun({ seed: 2, ascension: 5 });
  w5.phase = 'won'; w5.floor = 13;
  assert.equal(applyRunResult(newMeta(), w5).meta.maxAscension, 5);
});
