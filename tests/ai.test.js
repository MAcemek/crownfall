import test from 'node:test';
import assert from 'node:assert/strict';
import { BEHAVIOURS, chooseMove, PIECES, step } from '../src/rules/index.js';
import { occupancy } from '../src/rules/board.js';
import { moveTiles } from '../src/rules/pieces.js';
import { makeRun, testRng } from './_helpers.js';

const TYPES = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king', 'regent'];

function randomRun(seed) {
  const rnd = testRng(seed);
  const used = new Set(['4,7']);
  const pieces = [];
  for (let i = 0, n = 3 + rnd.int(12); i < n; i++) {
    const x = rnd.int(8);
    const y = rnd.int(7);
    if (used.has(`${x},${y}`)) continue;
    used.add(`${x},${y}`);
    pieces.push({ type: TYPES[rnd.int(TYPES.length)], x, y, cd: 1 + rnd.int(3) });
  }
  return makeRun({ seed, pieces, player: { x: 4, y: 7, hp: 99 } });
}

test('BEHAVIOURS covers every piece type and the dispatcher uses it', () => {
  assert.deepEqual(Object.keys(BEHAVIOURS).sort(), Object.keys(PIECES).sort());
  for (const t of Object.keys(PIECES)) assert.equal(typeof BEHAVIOURS[t].chooseMove, 'function', t);
  for (let seed = 1; seed <= 60; seed++) {
    const run = randomRun(seed);
    for (const p of run.board.pieces) {
      const ctx = { board: run.board, piece: p, player: run.player, burdens: run.burdens, occupancy: occupancy(run.board.pieces, p.id) };
      assert.deepEqual(chooseMove(run.board, p, run.player, run.burdens), BEHAVIOURS[p.type].chooseMove(ctx));
    }
  }
});

test('AI is deterministic, only picks legal empty tiles, and never mutates the board', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const run = randomRun(seed);
    const snap = JSON.stringify(run);
    for (const p of run.board.pieces) {
      const a = chooseMove(run.board, p, run.player, run.burdens);
      const b = chooseMove(structuredClone(run.board), structuredClone(p), { ...run.player }, run.burdens.slice());
      assert.deepEqual(a, b, `seed ${seed} piece ${p.id}`);
      if (a) {
        assert.ok(moveTiles(run.board.pieces, p, run.player).some((t) => t.x === a.x && t.y === a.y), `seed ${seed} legal`);
        assert.ok(!(a.x === run.player.x && a.y === run.player.y));
      }
    }
    assert.equal(JSON.stringify(run), snap);
  }
});

test('no two pieces ever end an enemy phase on the same tile (random boards, 25 phases each)', () => {
  for (let seed = 1; seed <= 80; seed++) {
    let run = randomRun(seed);
    for (const p of run.board.pieces) p.cd = 1;
    for (let i = 0; i < 25 && run.phase === 'floor'; i++) {
      run = step(run, { type: 'kindle' }).run;
      if (run.phase !== 'floor') break;
      const keys = run.board.pieces.map((p) => `${p.x},${p.y}`);
      assert.equal(new Set(keys).size, keys.length, `seed ${seed} turn ${i}`);
      assert.ok(!keys.includes(`${run.player.x},${run.player.y}`));
      run.player.hp = 99;
      for (const p of run.board.pieces) p.cd = Math.min(p.cd, 2);
    }
  }
});

test('sliders do not stand in an ally line to the player', () => {
  // rook A at (4,0) already hits the king at (4,7); rook B could join the column at (4,3) (earliest tile)
  // but that would block A, so it takes the row-7 tile instead.
  const run = makeRun({ pieces: [{ type: 'rook', x: 4, y: 0, cd: 3 }, { type: 'rook', x: 0, y: 3, cd: 1 }, { type: 'king', x: 7, y: 0, cd: 4 }] });
  const b = run.board.pieces[1];
  assert.deepEqual(chooseMove(run.board, b, run.player, run.burdens), { x: 0, y: 7 });
  // without the ally the earliest attacking tile wins
  const solo = makeRun({ pieces: [{ type: 'rook', x: 0, y: 3, cd: 1 }] });
  assert.deepEqual(chooseMove(solo.board, solo.board.pieces[0], solo.player, solo.burdens), { x: 4, y: 3 });
});

test('the king prefers a square next to an ally, away from the player', () => {
  const run = makeRun({ pieces: [{ type: 'king', x: 3, y: 1, cd: 1 }, { type: 'pawn', x: 4, y: 1, cd: 3 }] });
  const king = run.board.pieces[0];
  assert.deepEqual(chooseMove(run.board, king, run.player, run.burdens), { x: 3, y: 0 });
  const lone = makeRun({ pieces: [{ type: 'king', x: 3, y: 1, cd: 1 }] });
  assert.deepEqual(chooseMove(lone.board, lone.board.pieces[0], lone.player, lone.burdens), { x: 2, y: 0 });
  // king stays when nothing improves
  const cornered = makeRun({ pieces: [{ type: 'king', x: 0, y: 0, cd: 1 }], player: { x: 7, y: 7 } });
  assert.equal(chooseMove(cornered.board, cornered.board.pieces[0], cornered.player, []), null);
});

test('knights break distance ties toward squares attacking the player\'s empty neighbours', () => {
  const run = makeRun({
    pieces: [{ type: 'knight', x: 0, y: 4, cd: 1 }, { type: 'pawn', x: 3, y: 5, cd: 3 }, { type: 'king', x: 7, y: 0, cd: 4 }],
    player: { x: 4, y: 4 },
  });
  const knight = run.board.pieces[0];
  // (2,3) and (2,5) both attack the player; (2,3) hits the occupied (3,5) only, (2,5) hits the empty (3,3)
  assert.deepEqual(chooseMove(run.board, knight, run.player, []), { x: 2, y: 5 });
});

test('pawns walk straight down, stay when blocked', () => {
  const run = makeRun({ pieces: [{ type: 'pawn', x: 2, y: 2, cd: 1 }, { type: 'pawn', x: 5, y: 2, cd: 1 }, { type: 'pawn', x: 5, y: 3, cd: 3 }] });
  const [a, b] = run.board.pieces;
  assert.deepEqual(chooseMove(run.board, a, run.player, []), { x: 2, y: 3 });
  assert.equal(chooseMove(run.board, b, run.player, []), null);
});
