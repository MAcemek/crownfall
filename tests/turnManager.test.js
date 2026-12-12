import test from 'node:test';
import assert from 'node:assert/strict';
import { STATES as S, createTurnManager } from '../src/core/turnManager.js';

test('starts in PLAYER_TURN and only then accepts input', () => {
  const tm = createTurnManager();
  assert.equal(tm.state, S.PLAYER_TURN);
  assert.equal(tm.canInput(), true);
  for (const s of [S.PLAYER_ANIMATION, S.ENEMY_TURN, S.ENEMY_ANIMATION, S.RESOLVING_COMBAT]) {
    tm.to(s);
    assert.equal(tm.canInput(), false, s);
  }
});

test('the full legal sequence round-trips', () => {
  const tm = createTurnManager({ debug: true });
  for (const s of [S.PLAYER_ANIMATION, S.ENEMY_TURN, S.ENEMY_ANIMATION, S.RESOLVING_COMBAT, S.PLAYER_TURN]) {
    assert.equal(tm.to(s), true);
    assert.equal(tm.state, s);
  }
  assert.equal(tm.canInput(), true);
});

test('floor cleared by the player skips the enemy phase', () => {
  const tm = createTurnManager({ debug: true });
  tm.to(S.PLAYER_ANIMATION);
  tm.to(S.RESOLVING_COMBAT);
  tm.to(S.UPGRADE_SELECTION);
  assert.equal(tm.canInput(), false);
  tm.to(S.PLAYER_TURN);
  assert.equal(tm.canInput(), true);
});

test('resolving can end the run', () => {
  const tm = createTurnManager({ debug: true });
  tm.to(S.PLAYER_ANIMATION);
  tm.to(S.ENEMY_TURN);
  tm.to(S.ENEMY_ANIMATION);
  tm.to(S.RESOLVING_COMBAT);
  tm.to(S.GAME_OVER);
  assert.equal(tm.state, S.GAME_OVER);
  assert.equal(tm.canInput(), false);
  assert.throws(() => tm.to(S.PLAYER_TURN));
});

test('illegal transitions throw in debug and are ignored otherwise', () => {
  const dbg = createTurnManager({ debug: true });
  assert.throws(() => dbg.to(S.ENEMY_ANIMATION), /illegal/);
  assert.throws(() => dbg.to(S.UPGRADE_SELECTION), /illegal/);
  assert.throws(() => dbg.to('NOPE'));
  assert.equal(dbg.state, S.PLAYER_TURN);

  const q = createTurnManager();
  assert.equal(q.to(S.ENEMY_ANIMATION), false);
  assert.equal(q.to(S.RESOLVING_COMBAT), false);
  assert.equal(q.to(S.PLAYER_TURN), false);
  assert.equal(q.state, S.PLAYER_TURN);
  assert.equal(q.canInput(), true);
});

test('pause and resume restore the previous state from anywhere', () => {
  for (const mid of [S.PLAYER_TURN, S.PLAYER_ANIMATION, S.ENEMY_TURN, S.ENEMY_ANIMATION, S.RESOLVING_COMBAT]) {
    const tm = createTurnManager({ debug: true });
    const path = [S.PLAYER_ANIMATION, S.ENEMY_TURN, S.ENEMY_ANIMATION, S.RESOLVING_COMBAT];
    if (mid !== S.PLAYER_TURN) for (const s of path) { tm.to(s); if (s === mid) break; }
    assert.equal(tm.state, mid);
    assert.equal(tm.pause(), true);
    assert.equal(tm.state, S.PAUSED);
    assert.equal(tm.canInput(), false);
    assert.equal(tm.previous, mid);
    assert.equal(tm.resume(), true);
    assert.equal(tm.state, mid);
  }
});

test('pause rules', () => {
  const tm = createTurnManager({ debug: true });
  assert.throws(() => tm.resume(), /not PAUSED/);
  tm.pause();
  assert.throws(() => tm.pause(), /already/);
  assert.throws(() => tm.to(S.PLAYER_ANIMATION), /PAUSED/);
  tm.resume();
  assert.equal(tm.to(S.PAUSED), true); // to(PAUSED) is pause()
  assert.equal(tm.state, S.PAUSED);
  tm.resume();
  const q = createTurnManager();
  assert.equal(q.resume(), false);
  assert.equal(q.pause(), true);
  assert.equal(q.pause(), false);
  assert.equal(q.to(S.PLAYER_ANIMATION), false);
});

test('initial state (saved run loaded mid-pact) and reset', () => {
  const tm = createTurnManager({ debug: true, initial: S.UPGRADE_SELECTION });
  assert.equal(tm.canInput(), false);
  tm.to(S.PLAYER_TURN);
  assert.equal(tm.canInput(), true);
  tm.to(S.PLAYER_ANIMATION);
  tm.reset();
  assert.equal(tm.state, S.PLAYER_TURN);
});

test('onChange reports transitions', () => {
  const tm = createTurnManager();
  const seen = [];
  tm.onChange((to, from) => seen.push(`${from}>${to}`));
  tm.to(S.PLAYER_ANIMATION);
  tm.pause();
  tm.resume();
  assert.deepEqual(seen, ['PLAYER_TURN>PLAYER_ANIMATION', 'PLAYER_ANIMATION>PAUSED', 'PAUSED>PLAYER_ANIMATION']);
});
