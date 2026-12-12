import test from 'node:test';
import assert from 'node:assert/strict';
import { step, legalMoves, canAct, previewBurst, newRun, restartRun, newRunAtFloor, debugKillKing } from '../src/rules/index.js';
import { makeRun } from './_helpers.js';

const UP = -Math.PI / 2;
const T = (events) => events.map((e) => e.t);

test('firing with 0 embers is invalid: same run, no events', () => {
  const run = makeRun({ pieces: [{ type: 'pawn', x: 4, y: 6, cd: 3 }], player: { embers: 0 } });
  const snap = JSON.stringify(run);
  const res = step(run, { type: 'burst', angle: UP });
  assert.equal(res.run, run);
  assert.deepEqual(res.events, []);
  assert.equal(canAct(run, { type: 'burst', angle: UP }), false);
  assert.equal(JSON.stringify(run), snap);
});

test('moving off-board or to a non-adjacent tile is invalid', () => {
  const run = makeRun({ pieces: [{ type: 'pawn', x: 1, y: 1, cd: 3 }] });
  const bad = [
    { x: 4, y: 8 }, { x: 9, y: 9 }, { x: -1, y: 7 }, { x: 4, y: -1 }, { x: 4, y: 5 }, { x: 6, y: 7 },
    { x: 6, y: 5 }, { x: 4, y: 7 }, { x: 5, y: 9 }, { x: 2, y: 5 },
  ];
  for (const t of bad) {
    const res = step(run, { type: 'move', ...t });
    assert.equal(res.run, run, JSON.stringify(t));
    assert.deepEqual(res.events, []);
  }
  assert.ok(legalMoves(run).every((m) => m.x >= 0 && m.x < 8 && m.y >= 0 && m.y < 8));
});

test('moving onto an enemy is a strike and never overlaps the piece', () => {
  const run = makeRun({ pieces: [{ type: 'pawn', x: 4, y: 6, cd: 3 }] });
  const res = step(run, { type: 'move', x: 4, y: 6 });
  assert.ok(res.events.some((e) => e.t === 'strike'));
  assert.ok(!res.events.some((e) => e.t === 'playerMove'));
  const pawn = res.run.board.pieces.find((p) => p.id === 1);
  assert.deepEqual([res.run.player.x, res.run.player.y], [4, 7]);
  assert.deepEqual([pawn.x, pawn.y], [4, 6]);
  assert.equal(pawn.hp, 1);
});

test('one burst can damage several enemies', () => {
  const pieces = [3, 4, 5].map((x) => ({ type: 'pawn', x, y: 5, cd: 3, hp: 4 }));
  const run = makeRun({ pieces });
  const pv = previewBurst(run, UP);
  assert.ok(Object.keys(pv.damage).length >= 2, JSON.stringify(pv.damage));
  const { events } = step(run, { type: 'burst', angle: UP });
  const hit = new Set(events.filter((e) => e.t === 'damage').map((e) => e.id));
  assert.ok(hit.size >= 2);
  assert.deepEqual([...hit].sort(), Object.keys(pv.damage).map(Number).sort());
});

test('two enemies whose best move is the same tile never overlap', () => {
  const run = makeRun({
    pieces: [{ type: 'rook', x: 0, y: 0, cd: 1 }, { type: 'rook', x: 7, y: 0, cd: 1 }, { type: 'king', x: 0, y: 1, cd: 4 }],
    player: { hp: 9 },
  });
  const { run: after, events } = step(run, { type: 'kindle' });
  const moves = events.filter((e) => e.t === 'enemyMove');
  assert.equal(moves.length, 2);
  assert.deepEqual(moves[0].to, { x: 4, y: 0 }, 'first rook takes the shared best tile');
  assert.notDeepEqual(moves[1].to, moves[0].to, 'second rook picks something else');
  const keys = after.board.pieces.map((p) => `${p.x},${p.y}`);
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(!keys.includes(`${after.player.x},${after.player.y}`));
});

test('player dying mid enemy phase: remaining ready pieces still attack, nobody moves afterwards', () => {
  const run = makeRun({
    pieces: [
      { type: 'knight', x: 3, y: 5, cd: 1 }, { type: 'knight', x: 5, y: 5, cd: 1 },
      { type: 'rook', x: 0, y: 7, cd: 1 }, { type: 'pawn', x: 1, y: 1, cd: 1 },
    ],
    player: { hp: 1 },
  });
  const { run: after, events } = step(run, { type: 'kindle' });
  const attacks = events.filter((e) => e.t === 'enemyAttack');
  assert.ok(attacks.length >= 3, 'every ready attacker emits an attack');
  assert.equal(events.filter((e) => e.t === 'playerHurt').length, attacks.length);
  assert.ok(!events.some((e) => e.t === 'enemyMove'));
  assert.equal(after.phase, 'dead');
  assert.equal(T(events).at(-1), 'playerDeath');
  assert.equal(events.filter((e) => e.t === 'playerDeath').length, 1);
  assert.ok(T(events).indexOf('enemyPhase') < T(events).indexOf('enemyAttack'));
  // a dead run accepts no further action
  const again = step(after, { type: 'kindle' });
  assert.equal(again.run, after);
  assert.deepEqual(again.events, []);
});

test('king killed by a player action clears the floor with no enemyPhase marker', () => {
  const strike = step(makeRun({ pieces: [{ type: 'king', x: 4, y: 6, cd: 1, hp: 1 }, { type: 'knight', x: 3, y: 5, cd: 1 }] }), { type: 'move', x: 4, y: 6 });
  assert.ok(T(strike.events).includes('floorClear'));
  assert.ok(!T(strike.events).includes('enemyPhase'));
  assert.ok(!T(strike.events).includes('enemyAttack'));
  assert.equal(strike.run.phase, 'pact');
  const burst = step(makeRun({ pieces: [{ type: 'king', x: 4, y: 5, cd: 4, hp: 1 }] }), { type: 'burst', angle: UP });
  assert.ok(T(burst.events).includes('floorClear'));
  assert.ok(!T(burst.events).includes('enemyPhase'));
});

test('enemyPhase marker splits player events from enemy events, in order', () => {
  const run = makeRun({ pieces: [{ type: 'knight', x: 3, y: 5, cd: 1 }, { type: 'pawn', x: 0, y: 0, cd: 1 }], player: { hp: 9 } });
  const { events } = step(run, { type: 'kindle' });
  const t = T(events);
  assert.equal(t.filter((x) => x === 'enemyPhase').length, 1);
  const m = t.indexOf('enemyPhase');
  const playerSide = new Set(['playerMove', 'strike', 'burst', 'damage', 'kill', 'kindle', 'ember', 'stun', 'armor', 'heal']);
  const enemySide = new Set(['enemyAttack', 'enemyMove', 'playerHurt', 'promote', 'spawn', 'incoming', 'hazardStrike', 'hazardWarn', 'bossPhase']);
  t.forEach((x, i) => {
    if (i < m) assert.ok(playerSide.has(x), `${x} before marker`);
    if (i > m) assert.ok(enemySide.has(x) || x === 'stun', `${x} after marker`);
  });
  assert.equal(t[0], 'kindle');
  assert.ok(t.indexOf('enemyAttack') > m && t.indexOf('enemyMove') > t.indexOf('enemyAttack'));
  // hazard strikes come right after the marker
  const boss = makeRun({ floor: 13, pieces: [{ type: 'regent', x: 3, y: 0, cd: 4, hp: 10 }], player: { hp: 9 } });
  boss.board.hazards = [{ axis: 'row', index: 7, armed: true }];
  const bt = T(step(boss, { type: 'kindle' }).events);
  assert.equal(bt.indexOf('hazardStrike'), bt.indexOf('enemyPhase') + 1);
});

test('restartRun after a won run gives a fresh run with the same ascension and unlocks', () => {
  const old = newRun({ seed: 5, ascension: 2, unlocked: ['floor5', 'victory'] });
  old.phase = 'won';
  old.floor = 13;
  old.stats.kills = 99;
  old.boons = ['wider_flare'];
  const fresh = restartRun(old, 777);
  assert.equal(fresh.phase, 'floor');
  assert.equal(fresh.floor, 1);
  assert.equal(fresh.seed, 777);
  assert.equal(fresh.ascension, 2);
  assert.deepEqual(fresh.burdens, ['rally', 'reinforcements']);
  assert.deepEqual(fresh.boons, []);
  assert.equal(fresh.stats.kills, 0);
  assert.deepEqual(fresh.pool.slice().sort(), old.pool.slice().sort());
  assert.ok(fresh.pool.includes('knights_gait') && fresh.pool.includes('regicide'));
  assert.deepEqual(fresh, newRun({ seed: 777, ascension: 2, unlocked: ['floor5', 'victory'] }));
  const noSeed = restartRun(old);
  assert.equal(noSeed.phase, 'floor');
  assert.deepEqual(noSeed, restartRun(old));
  // a real win path
  let r = newRunAtFloor({ seed: 3, floor: 13 });
  r = debugKillKing(r).run;
  assert.equal(r.phase, 'won');
  assert.equal(restartRun(r, 4).phase, 'floor');
});
