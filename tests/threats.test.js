import test from 'node:test';
import assert from 'node:assert/strict';
import { step, threats } from '../src/rules/index.js';
import { makeRun, testRng } from './_helpers.js';

const TYPES = ['pawn', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king', 'warden', 'bastion'];

function randomBoard(seed) {
  const rnd = testRng(seed);
  const n = 2 + rnd.int(12);
  const used = new Set();
  const pieces = [];
  for (let i = 0; i < n; i++) {
    const x = rnd.int(8);
    const y = rnd.int(8);
    if (used.has(`${x},${y}`)) continue;
    used.add(`${x},${y}`);
    const type = TYPES[rnd.int(TYPES.length)];
    pieces.push({ type, x, y, cd: type === 'bastion' ? 0 : 1 + rnd.int(3) });
  }
  if (!pieces.some((p) => p.type === 'king')) {
    for (let x = 0; x < 8; x++) if (!used.has(`${x},0`)) { pieces.push({ type: 'king', x, y: 0, cd: 4 }); used.add(`${x},0`); break; }
  }
  return { pieces, used };
}

test('threats() equals the tiles where the enemy phase produces enemyAttack events (300+ boards)', () => {
  let checked = 0;
  for (let seed = 1; seed <= 320; seed++) {
    const { pieces, used } = randomBoard(seed);
    const base = makeRun({ seed, pieces, player: { hp: 99 } });
    base.board.pieces.forEach((p) => { if (p.type === 'king') p.cd = Math.max(p.cd, 2) === 1 ? 2 : p.cd; });
    const probe = (x, y) => {
      const run = structuredClone(base);
      run.player.x = x;
      run.player.y = y;
      const th = threats(run).tiles[`${x},${y}`] || [];
      const { events } = step(run, { type: 'kindle' });
      const attackers = events.filter((e) => e.t === 'enemyAttack').map((e) => e.id).sort((a, b) => a - b);
      assert.deepEqual(attackers, th.slice().sort((a, b) => a - b), `seed ${seed} tile ${x},${y}`);
      for (const e of events.filter((e2) => e2.t === 'enemyAttack')) assert.deepEqual(e.to, { x, y });
      checked++;
      return attackers.length > 0;
    };
    const threatened = new Set();
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      if (used.has(`${x},${y}`)) continue;
      if (probe(x, y)) threatened.add(`${x},${y}`);
    }
    // the threat map has no tiles beyond those found (excluding piece-occupied tiles)
    const mapTiles = Object.keys(threats(base).tiles);
    assert.deepEqual(mapTiles.sort(), [...threatened].sort(), `seed ${seed} tile set`);
  }
  assert.ok(checked > 300 * 20);
});

test('threats all=true includes non-ready pieces; all=false only cd===1', () => {
  const run = makeRun({ pieces: [{ type: 'rook', x: 0, y: 0, cd: 2 }, { type: 'knight', x: 4, y: 4, cd: 1 }] });
  const some = threats(run).tiles;
  const all = threats(run, { all: true }).tiles;
  assert.ok(!some['0,5']);
  assert.ok(all['0,5']);
  assert.ok(some['2,3'] && all['2,3']);
  assert.ok(Object.keys(all).length > Object.keys(some).length);
});
