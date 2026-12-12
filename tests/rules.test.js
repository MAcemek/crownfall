import test from 'node:test';
import assert from 'node:assert/strict';
import { step, legalMoves, canAct, newRun, deriveStats, BOONS, BURDENS, PIECES, threats } from '../src/rules/index.js';
import { attackTiles, moveTiles } from '../src/rules/pieces.js';
import { makeRun } from './_helpers.js';
import { reinforceInterval, reinforceType } from '../src/rules/floors.js';

const ks = (tiles) => tiles.map((t) => `${t.x},${t.y}`).sort();
const P = (type, x, y, extra = {}) => ({ id: 1, type, x, y, ...extra });

test('pawn attacks diagonally forward, moves forward', () => {
  const p = P('pawn', 3, 2);
  assert.deepEqual(ks(attackTiles([p], p)), ['2,3', '4,3']);
  assert.deepEqual(ks(moveTiles([p], p, { x: 0, y: 7 })), ['3,3']);
  const blocker = { id: 2, type: 'pawn', x: 3, y: 3 };
  assert.deepEqual(ks(moveTiles([p, blocker], p, { x: 0, y: 7 })), []);
  assert.deepEqual(ks(moveTiles([p], p, { x: 3, y: 3 })), []);
  const edge = P('pawn', 0, 2);
  assert.deepEqual(ks(attackTiles([edge], edge)), ['1,3']);
});

test('knight attacks 8 L squares, leaps over pieces', () => {
  const k = P('knight', 3, 3);
  assert.equal(attackTiles([k], k).length, 8);
  const ring = [];
  for (let i = 0; i < 8; i++) ring.push({ id: 10 + i, type: 'pawn', x: [2, 3, 4, 2, 4, 2, 3, 4][i], y: [2, 2, 2, 3, 3, 4, 4, 4][i] });
  assert.equal(attackTiles([k, ...ring], k).length, 8);
  const corner = P('knight', 0, 0);
  assert.deepEqual(ks(attackTiles([corner], corner)), ['1,2', '2,1']);
});

test('rook/bishop/queen rays stop at the first piece, that square excluded; player is not a blocker', () => {
  const r = P('rook', 0, 0);
  const b = { id: 2, type: 'pawn', x: 0, y: 3 };
  assert.deepEqual(ks(attackTiles([r, b], r)).filter((s) => s.startsWith('0,')), ['0,1', '0,2']);
  assert.equal(attackTiles([r], r).length, 14);
  const bi = P('bishop', 2, 2);
  const blk = { id: 2, type: 'pawn', x: 4, y: 4 };
  const set = ks(attackTiles([bi, blk], bi));
  assert.ok(set.includes('3,3'));
  assert.ok(!set.includes('4,4'));
  assert.ok(!set.includes('5,5'));
  const q = P('queen', 3, 3);
  assert.equal(attackTiles([q], q).length, 27);
  // player not a blocker: a ready rook attacks tiles behind the player
  const run = makeRun({ pieces: [{ type: 'rook', x: 4, y: 0, cd: 1 }], player: { x: 4, y: 3 } });
  const t = threats(run).tiles;
  assert.ok(t['4,3'] && t['4,7'], 'ray passes through the player tile');
  // moves exclude player tile
  const rook = run.board.pieces[0];
  assert.ok(!ks(moveTiles(run.board.pieces, rook, run.player)).includes('4,3'));
});

test('king and regent sets', () => {
  const k = P('king', 3, 3);
  assert.equal(attackTiles([k], k).length, 8);
  const reg = P('regent', 3, 3);
  const set = attackTiles([reg], reg);
  assert.ok(set.every((t) => Math.max(Math.abs(t.x - 3), Math.abs(t.y - 3)) <= 4));
  assert.ok(set.some((t) => t.x === 3 && t.y === 7));
  assert.ok(!set.some((t) => t.x === 3 && t.y === 8));
  const far = P('regent', 0, 0);
  assert.ok(!attackTiles([far], far).some((t) => t.x === 0 && t.y === 5));
  assert.ok(attackTiles([far], far).some((t) => t.x === 0 && t.y === 4));
});

test('piece table matches the spec', () => {
  const hp = { pawn: 2, knight: 3, bishop: 3, rook: 4, queen: 5, king: 6, regent: 30 };
  const cd = { pawn: 2, knight: 2, bishop: 3, rook: 3, queen: 3, king: 4, regent: 3 };
  for (const t of Object.keys(hp)) { assert.equal(PIECES[t].hp, hp[t]); assert.equal(PIECES[t].cdMax, cd[t]); }
});

test('boons and burdens: counts, ids, text limits', () => {
  assert.equal(Object.keys(BOONS).length, 27);
  assert.equal(Object.keys(BURDENS).length, 16);
  for (const o of [...Object.values(BOONS), ...Object.values(BURDENS)]) {
    assert.ok(o.name && o.desc && o.desc.length <= 38, `${o.id}: ${o.desc}`);
    assert.equal(o.desc, o.desc.toUpperCase());
    assert.ok(o.stack >= 1);
  }
});

test('pawn promotion, incl. early_promotion', () => {
  let run = makeRun({ pieces: [{ type: 'pawn', x: 2, y: 6, cd: 1 }], player: { x: 5, y: 4 } });
  let res = step(run, { type: 'kindle' });
  assert.ok(res.events.some((e) => e.t === 'promote'));
  const q = res.run.board.pieces.find((p) => p.id === 1);
  assert.equal(q.type, 'queen');
  assert.equal(q.y, 7);
  assert.equal(q.maxHp, 5);
  assert.equal(q.hp, 4);
  assert.equal(q.cdMax, 3);
  assert.equal(q.cd, 3);
  // not promoted at row 6 -> 5 without early_promotion
  run = makeRun({ pieces: [{ type: 'pawn', x: 2, y: 5, cd: 1 }], player: { x: 5, y: 4 } });
  res = step(run, { type: 'kindle' });
  assert.equal(res.run.board.pieces.find((p) => p.id === 1).type, 'pawn');
  run = makeRun({ pieces: [{ type: 'pawn', x: 2, y: 5, cd: 1 }], player: { x: 5, y: 4 }, burdens: ['early_promotion'] });
  res = step(run, { type: 'kindle' });
  assert.equal(res.run.board.pieces.find((p) => p.id === 1).type, 'queen');
});

test('legalMoves: 8 neighbours, strikes, knights_gait', () => {
  let run = makeRun({ pieces: [{ type: 'pawn', x: 4, y: 6 }] });
  let moves = legalMoves(run);
  assert.deepEqual(moves.map((m) => `${m.x},${m.y}`), ['3,6', '4,6', '5,6', '3,7', '5,7']);
  assert.deepEqual(moves.filter((m) => m.strike).map((m) => `${m.x},${m.y}`), ['4,6']);
  assert.ok(moves.every((m) => !m.knight));
  run = makeRun({ pieces: [{ type: 'pawn', x: 3, y: 5 }], boons: ['knights_gait'] });
  moves = legalMoves(run);
  const kn = moves.filter((m) => m.knight).map((m) => `${m.x},${m.y}`).sort();
  assert.deepEqual(kn, ['2,6', '3,5', '5,5', '6,6']);
  assert.ok(moves.find((m) => m.x === 3 && m.y === 5).strike);
  assert.equal(moves.length, 5 + 4);
  assert.ok(canAct(run, { type: 'move', x: 6, y: 6 }));
  assert.ok(!canAct(makeRun({}), { type: 'move', x: 6, y: 6 }));
});

test('strike kills and moves, or damages and stays; heavy_crown and regicide', () => {
  let run = makeRun({ pieces: [{ type: 'pawn', x: 4, y: 6, cd: 3 }] });
  let res = step(run, { type: 'move', x: 4, y: 6 });
  assert.equal(res.run.board.pieces.find((p) => p.id === 1).hp, 1);
  assert.deepEqual([res.run.player.x, res.run.player.y], [4, 7]);
  assert.ok(res.events.some((e) => e.t === 'strike' && e.dmg === 1));
  run = makeRun({ pieces: [{ type: 'pawn', x: 4, y: 6, cd: 3 }], boons: ['heavy_crown'] });
  res = step(run, { type: 'move', x: 4, y: 6 });
  assert.ok(!res.run.board.pieces.some((p) => p.id === 1));
  assert.deepEqual([res.run.player.x, res.run.player.y], [4, 6]);
  assert.ok(res.events.some((e) => e.t === 'kill' && e.cause === 'strike'));
  run = makeRun({ pieces: [{ type: 'king', x: 4, y: 6, cd: 4 }], boons: ['regicide'] });
  res = step(run, { type: 'move', x: 4, y: 6 });
  assert.equal(res.run.board.pieces[0].hp, 4);
  assert.ok(res.events.some((e) => e.t === 'strike' && e.dmg === 2));
});

test('kindle caps at maxEmbers, ward_of_ash, bellows', () => {
  let run = makeRun({ player: { embers: 3 } });
  let res = step(run, { type: 'kindle' });
  assert.equal(res.run.player.embers, 3);
  run = makeRun({ player: { embers: 0 } });
  res = step(run, { type: 'kindle' });
  assert.equal(res.run.player.embers, 2);
  assert.equal(res.run.player.ward, false);
  assert.equal(res.run.stats.kindles, 1);
  run = makeRun({ player: { embers: 2 }, boons: ['deep_coals', 'bellows'] });
  assert.equal(deriveStats(run).maxEmbers, 4);
  res = step(run, { type: 'kindle' });
  assert.equal(res.run.player.embers, 4);
  run = makeRun({ player: { embers: 0 }, boons: ['ward_of_ash'] });
  res = step(run, { type: 'kindle' });
  assert.equal(res.run.player.ward, true);
  const k = res.events.find((e) => e.t === 'kindle');
  assert.equal(k.ward, true);
});

test('deriveStats follows the spec', () => {
  const base = deriveStats(makeRun({}));
  assert.deepEqual([base.shards, base.spreadDeg, base.range, base.maxEmbers, base.maxHp, base.kindleAmount, base.strikeDmg], [5, 40, 4, 3, 3, 2, 1]);
  const s = deriveStats(makeRun({
    boons: ['wider_flare', 'wider_flare', 'focused_flare', 'long_ember', 'iron_crown', 'heavy_crown', 'momentum'],
    burdens: ['dimmed', 'no_rest'], player: { movedLastTurn: true },
  }));
  assert.deepEqual([s.shards, s.spreadDeg, s.range, s.maxEmbers, s.maxHp, s.kindleAmount, s.strikeDmg], [10, 20, 5, 2, 4, 1, 3]);
});

test('ward absorbs exactly one hit', () => {
  const run = makeRun({
    pieces: [{ type: 'knight', x: 3, y: 5, cd: 1 }, { type: 'knight', x: 5, y: 5, cd: 1 }],
    player: { ward: true },
  });
  const res = step(run, { type: 'kindle' });
  const hurts = res.events.filter((e) => e.t === 'playerHurt');
  assert.equal(hurts.length, 2);
  assert.equal(hurts[0].blocked, true);
  assert.equal(hurts[1].blocked, false);
  assert.equal(res.run.player.hp, 2);
  assert.equal(res.run.player.ward, false);
});

test('heavy_blows queens deal 2; death ends the run', () => {
  const run = makeRun({ pieces: [{ type: 'queen', x: 4, y: 2, cd: 1 }], burdens: ['heavy_blows'], player: { hp: 2 } });
  const res = step(run, { type: 'kindle' });
  assert.equal(res.run.phase, 'dead');
  assert.ok(res.events.some((e) => e.t === 'playerDeath'));
});

test('cooldowns: ready pieces reset, others tick down to min 1', () => {
  const run = makeRun({ pieces: [{ type: 'rook', x: 0, y: 0, cd: 1 }, { type: 'bishop', x: 1, y: 0, cd: 3 }, { type: 'pawn', x: 3, y: 0, cd: 1 }] });
  const res = step(run, { type: 'kindle' });
  const by = (id) => res.run.board.pieces.find((p) => p.id === id);
  assert.equal(by(1).cd, 3);
  assert.equal(by(2).cd, 2);
  assert.equal(by(3).cd, 2);
  assert.equal(res.run.board.turn, 1);
});

test('invalid actions return the unchanged run and no events; step never mutates input', () => {
  const run = makeRun({ pieces: [{ type: 'pawn', x: 1, y: 1 }], player: { embers: 0 } });
  const snap = JSON.stringify(run);
  const bad = [
    null, undefined, 5, {}, { type: 'nope' }, { type: 'move', x: 0, y: 0 }, { type: 'move', x: 4 },
    { type: 'move', x: 4.5, y: 6 }, { type: 'burst', angle: 1 }, { type: 'burst', angle: 'a' },
    { type: 'burst', angle: NaN }, { type: 'choosePact', index: 0 }, { type: 'sanctuary', choice: 'heal' },
  ];
  for (const a of bad) {
    const res = step(run, a);
    assert.equal(res.run, run);
    assert.deepEqual(res.events, []);
    assert.equal(canAct(run, a), false);
  }
  assert.equal(JSON.stringify(run), snap);
  const ok = makeRun({ pieces: [{ type: 'pawn', x: 1, y: 1, cd: 1 }] });
  const s2 = JSON.stringify(ok);
  for (const a of [{ type: 'move', x: 4, y: 6 }, { type: 'kindle' }, { type: 'burst', angle: -1.5 }]) {
    const res = step(ok, a);
    assert.notEqual(res.run, ok);
    assert.equal(JSON.stringify(ok), s2);
  }
  assert.equal(step(null, { type: 'kindle' }).run, null);
});

test('floor clear -> pact -> next floor; sanctuary on floors 4 and 8', () => {
  let run = makeRun({ pieces: [{ type: 'king', x: 4, y: 6, cd: 4, hp: 1 }], player: { hp: 2 } });
  let res = step(run, { type: 'move', x: 4, y: 6 });
  assert.equal(res.run.phase, 'pact');
  assert.equal(res.run.offer.length, 3);
  assert.equal(new Set(res.run.offer.map((o) => o.boon)).size, 3);
  assert.equal(new Set(res.run.offer.map((o) => o.burden)).size, 3);
  assert.equal(res.run.player.hp, 3);
  assert.equal(res.run.board.pieces.length, 0);
  assert.ok(res.events.some((e) => e.t === 'floorClear'));
  const pick = res.run.offer[1];
  res = step(res.run, { type: 'choosePact', index: 1 });
  assert.equal(res.run.floor, 2);
  assert.equal(res.run.phase, 'floor');
  assert.ok(res.run.boons.includes(pick.boon) && res.run.burdens.includes(pick.burden));
  assert.ok(res.events.some((e) => e.t === 'newFloor' && e.floor === 2));
  assert.deepEqual([res.run.player.x, res.run.player.y], [4, 7]);
  run = makeRun({ pieces: [{ type: 'king', x: 4, y: 6, cd: 4, hp: 1 }], floor: 4 });
  res = step(run, { type: 'move', x: 4, y: 6 });
  assert.equal(res.run.phase, 'sanctuary');
  assert.equal(res.run.offer.boons.length, 2);
  const a = step(res.run, { type: 'sanctuary', choice: 'boon', index: 0 });
  assert.equal(a.run.floor, 5);
  assert.equal(a.run.boons.length, 1);
  const h = step(res.run, { type: 'sanctuary', choice: 'heal' });
  assert.equal(h.run.player.hp, 3);
  assert.equal(h.run.floor, 5);
});

test('searing, volatile_dead, ember_harvest, vengeance, hourglass', () => {
  // volatile: killing a pawn damages neighbours
  let run = makeRun({
    pieces: [{ type: 'pawn', x: 4, y: 6, cd: 3, hp: 1 }, { type: 'pawn', x: 3, y: 5, cd: 3, hp: 1 }, { type: 'knight', x: 5, y: 5, cd: 3 }],
    boons: ['volatile_dead', 'ember_harvest'], player: { embers: 1 },
  });
  let res = step(run, { type: 'move', x: 4, y: 6 });
  assert.equal(res.run.stats.kills, 2);
  assert.equal(res.run.board.pieces.find((p) => p.id === 3).hp, 2);
  assert.ok(res.events.some((e) => e.t === 'kill' && e.cause === 'volatile'));
  assert.equal(res.run.player.embers, 3);
  // vengeance
  run = makeRun({ pieces: [{ type: 'pawn', x: 4, y: 6, cd: 3, hp: 1 }, { type: 'knight', x: 5, y: 3, cd: 3 }], burdens: ['vengeance'] });
  res = step(run, { type: 'move', x: 4, y: 6 });
  assert.equal(res.run.board.pieces.find((p) => p.id === 2).cd, 1);
  // hourglass
  run = makeRun({ pieces: [{ type: 'knight', x: 0, y: 0, cd: 1 }, { type: 'knight', x: 1, y: 0, cd: 3 }], boons: ['hourglass'] });
  res = step(run, { type: 'kindle' });
  assert.ok(!res.events.some((e) => e.t === 'enemyMove'), 'delayed knight did not act');
  assert.equal(res.run.board.pieces.find((p) => p.id === 1).cd, 1);
  assert.equal(res.run.board.pieces.find((p) => p.id === 2).cd, 2);
});

test('boss floor: phases and hazards', () => {
  let run = makeRun({ pieces: [{ type: 'regent', x: 3, y: 0, cd: 3, hp: 15 }], floor: 13 });
  run.board.bossPhase = 1;
  run.board.summonIn = 4;
  let res = step(run, { type: 'kindle' });
  assert.ok(res.events.some((e) => e.t === 'bossPhase' && e.phase === 2));
  assert.ok(res.events.some((e) => e.t === 'hazardWarn'));
  assert.equal(res.run.board.hazards.length, 1);
  assert.ok(threats(res.run).tiles['4,7'].some((id) => String(id).startsWith('h:')));
  const hz = res.run.board.hazards[0];
  res = step(res.run, { type: 'kindle' });
  const strike = res.events.find((e) => e.t === 'hazardStrike');
  assert.equal(strike.axis, hz.axis);
  assert.equal(strike.hit, true);
  assert.equal(res.run.player.hp, 2);
  run = makeRun({ pieces: [{ type: 'regent', x: 3, y: 0, cd: 3, hp: 6 }], floor: 13 });
  run.board.bossPhase = 2;
  res = step(run, { type: 'kindle' });
  assert.ok(res.events.some((e) => e.t === 'bossPhase' && e.phase === 3));
  assert.equal(res.run.board.pieces[0].cdMax, 2);
  // victory
  run = makeRun({ pieces: [{ type: 'regent', x: 4, y: 6, cd: 3, hp: 1 }], floor: 13 });
  res = step(run, { type: 'move', x: 4, y: 6 });
  assert.equal(res.run.phase, 'won');
  assert.ok(res.events.some((e) => e.t === 'victory'));
});

test('newRun is deterministic and ascension adds burdens', () => {
  const a = newRun({ seed: 99 });
  const b = newRun({ seed: 99 });
  assert.deepEqual(a, b);
  const c = newRun({ seed: 99, ascension: 3 });
  assert.deepEqual(c.burdens, ['rally', 'reinforcements', 'fortified_king']);
  assert.equal(c.pool.includes('knights_gait'), false);
  assert.equal(newRun({ seed: 1, unlocked: ['floor5'] }).pool.includes('knights_gait'), true);
});

test('reinforcements are telegraphed one phase ahead and spawn there', () => {
  const run0 = makeRun({ seed: 7, floor: 5, pieces: [{ type: 'pawn', x: 0, y: 0, cd: 4 }] });
  assert.equal(reinforceInterval(run0), 7);
  let run = run0;
  run.board.reinforceIn = 3;
  let r = step(run, { type: 'kindle' });
  assert.equal(r.run.board.reinforceIn, 2);
  assert.equal(r.run.board.incoming, null);
  r = step(r.run, { type: 'kindle' });
  const inc = r.run.board.incoming;
  assert.ok(inc, 'incoming chosen when reinforceIn hits 1');
  assert.equal(inc.type, 'knight');
  assert.ok(inc.y <= 1);
  const ev = r.events.find((e) => e.t === 'incoming');
  assert.deepEqual([ev.x, ev.y, ev.type], [inc.x, inc.y, inc.type]);
  assert.ok(!r.events.some((e) => e.t === 'spawn'));
  r = step(r.run, { type: 'kindle' });
  const sp = r.events.find((e) => e.t === 'spawn');
  assert.ok(sp);
  assert.deepEqual([sp.piece.x, sp.piece.y, sp.piece.type], [inc.x, inc.y, 'knight']);
  assert.equal(sp.piece.cd, sp.piece.cdMax + 1);
  assert.equal(r.run.board.incoming, null);
  assert.equal(r.run.board.reinforceIn, reinforceInterval(r.run));
});

test('reinforcement falls back to the nearest free tile and is never sent on the boss floor', () => {
  const run = makeRun({ seed: 3, floor: 2, pieces: [{ type: 'pawn', x: 0, y: 0, cd: 4 }] });
  run.board.reinforceIn = 1;
  run.board.incoming = { x: 0, y: 0, type: 'pawn' };
  const r = step(run, { type: 'kindle' });
  const sp = r.events.find((e) => e.t === 'spawn');
  assert.ok(sp && sp.piece.y <= 3 && !(sp.piece.x === 0 && sp.piece.y === 0));
  const boss = makeRun({ seed: 3, floor: 13, pieces: [{ type: 'regent', x: 3, y: 0, cd: 4 }] });
  boss.board.reinforceIn = 1;
  const rb = step(boss, { type: 'kindle' });
  assert.ok(!rb.events.some((e) => e.t === 'incoming'));
  assert.equal(rb.run.board.incoming, null);
});

test('reinforcement types and intervals by floor', () => {
  const t = (floor, burdens = []) => makeRun({ floor, burdens });
  assert.deepEqual([1, 6, 11].map((f) => reinforceInterval(t(f))), [11, 6, 6]);
  assert.equal(reinforceInterval(t(1, ['reinforcements'])), 8);
  assert.equal(reinforceInterval(t(10, ['reinforcements'])), 5); // never more often than every 5 turns (WAR LEVY floor)
  const types = (f) => new Set(Array.from({ length: 40 }, (_, i) => { const r = t(f); r.rng = i * 7919 + 1; return reinforceType(r); }));
  assert.deepEqual([...types(2)], ['pawn']);
  assert.deepEqual([...types(5)], ['knight']);
  assert.deepEqual([...types(8)].sort(), ['bishop', 'rook']);
  assert.deepEqual([...types(11)], ['rook']);
});
