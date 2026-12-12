import test from 'node:test';
import assert from 'node:assert/strict';
import { step, previewBurst, canAct } from '../src/rules/index.js';
import { makeRun, testRng } from './_helpers.js';

const TYPES = ['pawn', 'knight', 'bishop', 'rook', 'queen'];
const BOON_SETS = [[], ['piercing'], ['ricochet'], ['piercing', 'ricochet'], ['wider_flare', 'long_ember'], ['focused_flare', 'ricochet'], ['searing', 'momentum']];
const BURDEN_SETS = [[], ['plated'], ['rally', 'plated']];

function randomBurstRun(seed) {
  const rnd = testRng(seed * 7 + 3);
  const used = new Set(['4,7']);
  const pieces = [];
  const n = 3 + rnd.int(10);
  for (let i = 0; i < n; i++) {
    const x = rnd.int(8);
    const y = rnd.int(8);
    if (used.has(`${x},${y}`)) continue;
    used.add(`${x},${y}`);
    pieces.push({ type: TYPES[rnd.int(TYPES.length)], x, y, cd: 2 + rnd.int(2), hp: 1 + rnd.int(5) });
  }
  pieces.push({ type: 'king', x: 7, y: 0, cd: 4, hp: 20 });
  const run = makeRun({
    seed, pieces, boons: BOON_SETS[rnd.int(BOON_SETS.length)], burdens: BURDEN_SETS[rnd.int(BURDEN_SETS.length)],
    player: { x: 4, y: 7, hp: 99, movedLastTurn: rnd.int(2) === 1 },
  });
  const px = rnd.int(8);
  const py = rnd.int(8);
  if (!used.has(`${px},${py}`) || (px === 4 && py === 7)) { run.player.x = px === 7 && py === 0 ? 4 : px; run.player.y = py; }
  if (run.board.pieces.some((p) => p.x === run.player.x && p.y === run.player.y)) { run.player.x = 4; run.player.y = 7; }
  return { run, angle: (rnd() * 2 - 1) * Math.PI };
}

test('previewBurst equals the damage applied by step (random boards and angles)', () => {
  for (let seed = 1; seed <= 400; seed++) {
    const { run, angle } = randomBurstRun(seed);
    const pv = previewBurst(run, angle);
    const { run: after, events } = step(run, { type: 'burst', angle });
    const dmg = {};
    for (const e of events) if (e.t === 'damage') dmg[e.id] = (dmg[e.id] || 0) + e.amount;
    assert.deepEqual(dmg, Object.fromEntries(Object.entries(pv.damage)), `seed ${seed}`);
    const killed = events.filter((e) => e.t === 'kill' && e.cause === 'burst').map((e) => e.id).sort((a, b) => a - b);
    assert.deepEqual(killed, pv.kills.slice().sort((a, b) => a - b), `seed ${seed} kills`);
    const be = events.find((e) => e.t === 'burst');
    assert.deepEqual(be.rays, pv.rays.map((r) => ({ pts: r.pts, hits: r.hits })));
    assert.equal(be.angle, angle);
    // hp bookkeeping for survivors
    for (const p of after.board.pieces) {
      const before = run.board.pieces.find((q) => q.id === p.id);
      if (before && !events.some((e) => e.t === 'floorClear')) assert.equal(p.hp, before.hp - (pv.damage[p.id] || 0));
    }
    assert.ok(after.player.embers >= 0);
  }
});

test('piercing hits two pieces, plain burst hits one', () => {
  const pieces = [{ type: 'rook', x: 4, y: 6, cd: 3 }, { type: 'rook', x: 4, y: 5, cd: 3 }, { type: 'rook', x: 4, y: 4, cd: 3 }];
  let run = makeRun({ pieces });
  let pv = previewBurst(run, -Math.PI / 2);
  assert.deepEqual(pv.rays[2].hits, [1]);
  run = makeRun({ pieces, boons: ['piercing'] });
  pv = previewBurst(run, -Math.PI / 2);
  assert.deepEqual(pv.rays[2].hits, [1, 2]);
});

test('ricochet reflects once off the board edge', () => {
  const pieces = [{ type: 'pawn', x: 4, y: 5, cd: 3 }];
  let pv = previewBurst(makeRun({ pieces }), Math.PI / 2);
  assert.deepEqual(pv.rays[2].hits, []);
  pv = previewBurst(makeRun({ pieces, boons: ['ricochet'] }), Math.PI / 2);
  assert.deepEqual(pv.rays[2].hits, [1]);
  assert.ok(pv.rays[2].pts.length >= 3, 'bounce point recorded');
  assert.ok(pv.damage[1] >= 1);
  // only one bounce
  pv = previewBurst(makeRun({ pieces: [{ type: 'pawn', x: 4, y: 0, cd: 3 }], boons: ['ricochet', 'long_ember', 'long_ember'] }), Math.PI / 2);
  assert.ok(pv.rays[2].pts.length <= 4);
});

test('plated: rooks and queens ignore the first shard per burst', () => {
  const pieces = [{ type: 'rook', x: 4, y: 6, cd: 3 }, { type: 'bishop', x: 5, y: 6, cd: 3 }];
  const plain = previewBurst(makeRun({ pieces }), -Math.PI / 2);
  const plated = previewBurst(makeRun({ pieces, burdens: ['plated'] }), -Math.PI / 2);
  assert.ok(plain.damage[1] >= 2);
  assert.equal(plated.damage[1] ?? 0, (plain.damage[1] || 0) - 1);
  assert.equal(plated.damage[2], plain.damage[2]);
  const run = makeRun({ pieces, burdens: ['plated'] });
  const { events } = step(run, { type: 'burst', angle: -Math.PI / 2 });
  assert.ok(events.some((e) => e.t === 'armor' && e.id === 1));
  assert.ok(!events.some((e) => e.t === 'armor' && e.id === 2));
});

test('searing delays hit pieces (cap cdMax+1); without searing, nothing stuns', () => {
  const pieces = [{ type: 'pawn', x: 4, y: 6, cd: 2, hp: 9 }];
  let { run, events } = step(makeRun({ pieces, boons: ['searing'] }), { type: 'burst', angle: -Math.PI / 2 });
  assert.ok(events.some((e) => e.t === 'stun' && e.id === 1));
  assert.equal(run.board.pieces.find((p) => p.id === 1).cd, 2); // 2 -> 3 (cap) -> tick to 2
  ({ run, events } = step(makeRun({ pieces }), { type: 'burst', angle: -Math.PI / 2 }));
  assert.ok(!events.some((e) => e.t === 'stun'));
  assert.equal(run.board.pieces.find((p) => p.id === 1).cd, 1);
});

test('range limit', () => {
  const near = [{ type: 'pawn', x: 4, y: 3, cd: 3 }];
  const far = [{ type: 'pawn', x: 4, y: 2, cd: 3 }];
  assert.deepEqual(previewBurst(makeRun({ pieces: near }), -Math.PI / 2).rays[2].hits, [1]);
  assert.deepEqual(previewBurst(makeRun({ pieces: far }), -Math.PI / 2).rays[2].hits, []);
  assert.deepEqual(previewBurst(makeRun({ pieces: far, boons: ['long_ember'] }), -Math.PI / 2).rays[2].hits, [1]);
});

test('ember cost and zero embers invalid', () => {
  const run = makeRun({ pieces: [{ type: 'pawn', x: 4, y: 6, cd: 3 }], player: { embers: 1 } });
  const res = step(run, { type: 'burst', angle: -Math.PI / 2 });
  assert.equal(res.run.player.embers, 0);
  assert.ok(res.events.some((e) => e.t === 'ember' && e.embers === 0));
  assert.equal(canAct(res.run, { type: 'burst', angle: 0 }), false);
  const again = step(res.run, { type: 'burst', angle: 0 });
  assert.equal(again.run, res.run);
  assert.deepEqual(again.events, []);
});

test('burst spreads shards evenly; momentum adds a shard', () => {
  let pv = previewBurst(makeRun({}), 0);
  assert.equal(pv.rays.length, 5);
  pv = previewBurst(makeRun({ boons: ['momentum'], player: { movedLastTurn: true } }), 0);
  assert.equal(pv.rays.length, 6);
  pv = previewBurst(makeRun({ boons: ['momentum'] }), 0);
  assert.equal(pv.rays.length, 5);
});
