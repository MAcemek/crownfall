import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deserializeRun, serializeRun, step, legalMoves, scoreRun, debugKillKing, canAct, applyRunResult, recordScore, normalizeMeta, BOONS,
} from '../src/rules/index.js';
import { V1_MIDFLOOR, V1_PACT, V1_SANCTUARY, V1_BOSS, V1_META } from './fixtures/v1saves.js';

const V1 = { midFloor: V1_MIDFLOOR, pact: V1_PACT, sanctuary: V1_SANCTUARY, boss: V1_BOSS };

test('fixtures really are v1-shaped (no v2 fields)', () => {
  for (const [name, str] of Object.entries(V1)) {
    const raw = JSON.parse(str);
    assert.equal(raw.version, 1, name);
    assert.equal(raw.rerolls, undefined, name);
    assert.equal(raw.player.springIn, undefined, name);
    assert.equal(raw.stats.killsByType, undefined, name);
    assert.equal(raw.stats.floorTurns, undefined, name);
  }
});

test('v1 saves deserialize with v2 defaults and are stable', () => {
  for (const [name, str] of Object.entries(V1)) {
    const run = deserializeRun(str);
    assert.ok(run, name);
    assert.equal(run.rerolls, 0);
    assert.equal(run.player.springIn, 0);
    assert.deepEqual(run.stats.killsByType, {});
    assert.deepEqual(run.stats.floorTurns, []);
    assert.ok(run.pool.includes('brazier') && run.pool.includes('ember_core'), 'new common boons join the pool');
    assert.ok(!run.pool.includes('knights_gait') || JSON.parse(str).pool.includes('knights_gait'), 'locked boons stay locked');
    assert.deepEqual(deserializeRun(serializeRun(run)), run, 'idempotent');
  }
});

test('a v1 mid-floor save keeps playing deterministically', () => {
  const a = deserializeRun(V1.midFloor);
  const b = deserializeRun(V1.midFloor);
  let ra = a;
  let rb = b;
  for (let i = 0; i < 12 && ra.phase === 'floor'; i++) {
    const mv = legalMoves(ra);
    const action = i % 3 === 0 ? { type: 'kindle' } : i % 3 === 1 ? { type: 'burst', angle: i } : { type: 'move', x: mv[0].x, y: mv[0].y };
    if (!canAct(ra, action)) continue;
    const sa = step(ra, action);
    const sb = step(rb, action);
    assert.deepEqual(sa, sb);
    assert.ok(sa.events.length > 0);
    ra = sa.run;
    rb = sb.run;
  }
  assert.ok(ra.stats.turns > 0);
  // clear the floor from the old save: floorTurns/killsByType start recording, score works
  const cleared = debugKillKing(deserializeRun(V1.midFloor)).run;
  assert.equal(cleared.phase, 'pact');
  assert.equal(cleared.stats.floorTurns.length, 1);
  assert.equal(cleared.stats.killsByType.king, 1);
  assert.equal(cleared.offer.length, 3);
  const sc = scoreRun(cleared);
  assert.ok(Number.isInteger(sc.total) && sc.total >= 0);
  assert.ok(scoreRun(deserializeRun(V1.midFloor)).total >= 0);
});

test('v1 pact and sanctuary saves can be answered; reroll is simply unavailable', () => {
  const pact = deserializeRun(V1.pact);
  assert.equal(pact.phase, 'pact');
  assert.equal(canAct(pact, { type: 'reroll' }), false);
  const xr = step(pact, { type: 'choosePact', index: 1 });
  assert.equal(xr.run.phase, 'crossroads', 'a v1 floor-2 pact now leads to a crossroads event');
  assert.equal(xr.run.crossroads.options.at(-1).enabled, true);
  const next = step(xr.run, { type: 'crossroads', choice: xr.run.crossroads.options.length - 1 });
  assert.equal(next.run.phase, 'floor');
  assert.equal(next.run.floor, pact.floor + 1);
  assert.ok(next.events.some((e) => e.t === 'newFloor'));
  assert.equal(next.run.player.embers, 3);
  const sanct = deserializeRun(V1.sanctuary);
  assert.equal(sanct.phase, 'sanctuary');
  const s1 = step(sanct, { type: 'sanctuary', choice: 'boon', index: 0 });
  assert.equal(s1.run.phase, 'floor');
  assert.ok(BOONS[s1.run.boons.at(-1)]);
  assert.equal(step(sanct, { type: 'sanctuary', choice: 'heal' }).run.phase, 'floor');
});

test('a v1 boss save can be won and scored', () => {
  const boss = deserializeRun(V1.boss);
  assert.equal(boss.floor, 13);
  const first = step(boss, { type: 'kindle' });
  assert.ok(first.events.some((e) => e.t === 'enemyPhase'));
  const won = debugKillKing(boss).run;
  assert.equal(won.phase, 'won');
  const sc = scoreRun(won);
  assert.equal(sc.breakdown.victory > 0 && sc.breakdown.boss > 0, true);
  assert.ok(sc.total > 0);
});

test('a v1 meta gains highScores and keeps its progress', () => {
  const old = JSON.parse(V1_META);
  assert.equal(old.highScores, undefined);
  const meta = normalizeMeta({ ...old, runs: 4, wins: 1, unlocked: ['floor5'] });
  assert.deepEqual(meta.highScores, []);
  assert.equal(meta.runs, 4);
  assert.deepEqual(meta.unlocked, ['floor5']);
  assert.deepEqual(normalizeMeta(meta), meta);
  const run = deserializeRun(V1.boss);
  const res = applyRunResult({ ...old, runs: 4 }, run);
  assert.equal(res.meta.runs, 5);
  assert.deepEqual(res.meta.highScores, []);
  const rec = recordScore({ ...old }, { score: 10, floor: 1, won: false, ascension: 0, seed: 1, kills: 0, turns: 3 });
  assert.equal(rec.rank, 1);
  assert.equal(normalizeMeta(null).version, 1);
});
