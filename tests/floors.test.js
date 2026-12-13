import test from 'node:test';
import assert from 'node:assert/strict';
import { newRun, newRunAtFloor, debugKillKing, step, CONFIG } from '../src/rules/index.js';
import { generateFloor, budgetFor, FORMATION_NAMES, reinforceInterval } from '../src/rules/floors.js';
import { attackTiles, PIECES } from '../src/rules/pieces.js';

const allowedFor = (f) => (f <= 3 ? ['pawn', 'knight'] : f <= 6 ? ['pawn', 'knight', 'bishop', 'rook'] : ['pawn', 'knight', 'bishop', 'rook', 'queen']);

test('floors 1..12 x 500 seeds respect budget, tiers and fairness', () => {
  const seenNames = new Set();
  for (let floor = 1; floor <= 12; floor++) {
    for (let seed = 1; seed <= 500; seed++) {
      const run = newRun({ seed: seed * 31 + floor });
      run.floor = floor;
      generateFloor(run);
      const ps = run.board.pieces;
      const tag = `floor ${floor} seed ${seed}`;
      seenNames.add(run.board.formation);
      const budget = ps.filter((p) => p.type !== 'king').reduce((s, p) => s + PIECES[p.type].value, 0);
      assert.ok(Math.abs(budget - budgetFor(floor)) <= 1, `${tag} budget ${budget}`);
      assert.ok(ps.length <= CONFIG.floors.maxPieces, `${tag} piece cap ${ps.length}`);
      const kings = ps.filter((p) => p.type === 'king');
      assert.equal(kings.length, 1, tag);
      assert.equal(kings[0].y, 0, tag);
      assert.ok(kings[0].x >= 2 && kings[0].x <= 5, tag);
      const allowed = allowedFor(floor);
      for (const p of ps) if (p.type !== 'king') assert.ok(allowed.includes(p.type), `${tag} ${p.type}`);
      const queens = ps.filter((p) => p.type === 'queen').length;
      assert.ok(queens <= (floor >= 10 ? 2 : floor >= 7 ? 1 : 0), tag);
      const keys = new Set();
      for (const p of ps) {
        assert.ok(p.x >= 0 && p.x < 8 && p.y >= 0 && p.y <= 2, `${tag} bounds`);
        assert.ok(!keys.has(`${p.x},${p.y}`), `${tag} overlap`);
        keys.add(`${p.x},${p.y}`);
        assert.ok(p.cd >= 2 && p.cd <= 1 + p.cdMax, `${tag} cd ${p.cd}`);
        assert.equal(p.hp, p.maxHp);
        assert.equal(p.armorUsed, false);
        for (const t of attackTiles(ps, p)) assert.ok(!(t.x === 4 && t.y === 7), `${tag} threatens start`);
      }
      assert.equal(run.board.reinforceIn, reinforceInterval(run));
      assert.deepEqual(run.board.hazards, []);
    }
  }
  assert.ok(seenNames.size >= 6, `formations seen: ${[...seenNames]}`);
  for (const n of seenNames) assert.ok(FORMATION_NAMES.includes(n));
  assert.ok(FORMATION_NAMES.length >= 6);
});

test('burdens add pieces and stats', () => {
  const run = newRun({ seed: 5 });
  run.floor = 6;
  run.burdens = ['extra_rook', 'extra_bishop', 'knight_errant', 'bodyguards', 'rally', 'fortified_king', 'swift_knights', 'reinforcements'];
  generateFloor(run);
  const ps = run.board.pieces;
  const king = ps.find((p) => p.type === 'king');
  assert.equal(king.maxHp, 6 + 1 + 3);
  assert.equal(run.board.reinforceIn, reinforceInterval(run));
  assert.equal(run.board.reinforceIn, 5); // WAR LEVY is floored at every 5 turns
  assert.equal(run.board.incoming, null);
  for (const p of ps.filter((q) => q.type === 'knight')) assert.equal(p.cdMax, 1);
  assert.ok(ps.every((p) => p.maxHp === PIECES[p.type].hp + 1 + (p.type === 'king' ? 3 : 0)));
  const guards = ps.filter((p) => p.type === 'pawn' && Math.max(Math.abs(p.x - king.x), p.y) <= 1);
  assert.ok(guards.length >= 2);
});

test('boss floor layout', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const run = newRun({ seed });
    run.floor = 13;
    generateFloor(run);
    const ps = run.board.pieces;
    assert.equal(run.board.formation, 'THE HOLLOW REGENT');
    const regent = ps.find((p) => p.type === 'regent');
    assert.deepEqual([regent.x, regent.y, regent.hp, regent.maxHp, regent.cdMax], [3, 0, 40, 40, 3]);
    assert.equal(ps.filter((p) => p.type === 'pawn' && p.y === 1).length, 4);
    assert.equal(ps.filter((p) => p.type === 'knight' && p.y === 0).length, 2);
    assert.equal(ps.filter((p) => p.type === 'rook' && p.y === 0).length, 2);
    assert.equal(ps.length, 9);
    assert.equal(run.board.bossPhase, 1);
    assert.equal(run.board.summonIn, 4);
    assert.ok(ps.every((p) => p.cd >= 2));
  }
});

test('newRunAtFloor and debugKillKing', () => {
  for (const f of [1, 2, 5, 9, 13]) {
    const run = newRunAtFloor({ seed: 11, floor: f });
    assert.equal(run.floor, f);
    assert.equal(run.phase, 'floor');
    assert.ok(run.player.hp >= 1 && run.player.hp <= 3 + run.boons.filter((b) => b === 'iron_crown').length);
  }
  assert.deepEqual(newRunAtFloor({ seed: 4, floor: 7 }), newRunAtFloor({ seed: 4, floor: 7 }));
  const run = newRunAtFloor({ seed: 3, floor: 3 });
  const { run: r2, events } = debugKillKing(run);
  assert.ok(events.some((e) => e.t === 'kill' && e.type === 'king'));
  assert.ok(events.some((e) => e.t === 'floorClear'));
  assert.equal(r2.phase, 'pact');
  const boss = newRunAtFloor({ seed: 3, floor: 13 });
  const w = debugKillKing(boss);
  assert.equal(w.run.phase, 'won');
  assert.ok(w.events.some((e) => e.t === 'victory'));
  assert.equal(debugKillKing(w.run).run, w.run);
  // normal flow after debug kill
  const next = step(r2, { type: 'choosePact', index: 0 });
  assert.equal(next.run.floor, 4);
});
