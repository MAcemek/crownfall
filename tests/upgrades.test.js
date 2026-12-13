import test from 'node:test';
import assert from 'node:assert/strict';
import {
  step, legalMoves, canAct, previewBurst, deriveStats, threats, newRun, BOONS, BURDENS, RARITY, PIECES,
  CONFIG, setConfig, resetConfig, scoreRun, newMeta, recordScore,
} from '../src/rules/index.js';
import { makePactOffer, basePool } from '../src/rules/pacts.js';
import { makeRun } from './_helpers.js';

const UP = -Math.PI / 2;
const ALL_UNLOCKS = ['floor5', 'floor9', 'victory', 'asc1'];

// Put the run into a pact screen with a fixed, harmless offer.
function pactRun(opts) {
  const run = makeRun(opts);
  run.phase = 'pact';
  run.board.pieces = [];
  run.offer = [{ boon: 'salvage', burden: 'fog' }, { boon: 'first_light', burden: 'dimmed' }, { boon: 'momentum', burden: 'fog' }];
  return run;
}

test('every boon/burden carries v2 metadata and clean text', () => {
  const NEW = { ember_core: ['rare', 'weapon'], ember_spring: ['rare', 'weapon'], brazier: ['common', 'royal'], royal_stride: ['legendary', 'royal'], omen: ['rare', 'tactical'], tribute: ['rare', 'tactical'], second_thoughts: ['rare', 'tactical'] };
  for (const [id, [rarity, category]] of Object.entries(NEW)) {
    assert.equal(BOONS[id].rarity, rarity, id);
    assert.equal(BOONS[id].category, category, id);
  }
  assert.deepEqual(Object.keys(RARITY), ['common', 'rare', 'legendary']);
  assert.deepEqual(Object.values(RARITY).map((r) => r.label), ['COMMON', 'RARE', 'LEGENDARY']);
  const banned = /\b(gun|guns|shotgun|bullet|bullets|ammo|pellet|pellets|reload|rifle)\b/i;
  for (const [table, cats] of [[BOONS, ['weapon', 'royal', 'tactical']], [BURDENS, ['court']]]) {
    for (const o of Object.values(table)) {
      assert.equal(o.icon, o.id);
      assert.ok(['common', 'rare', 'legendary'].includes(o.rarity), o.id);
      assert.ok(cats.includes(o.category), `${o.id} ${o.category}`);
      assert.equal(typeof o.values, 'object');
      assert.ok(o.desc.length <= 38 && o.desc === o.desc.toUpperCase(), o.id);
      assert.ok(o.name === o.name.toUpperCase() && o.name.length <= 20, o.id);
      assert.ok(!banned.test(o.name) && !banned.test(o.desc), `${o.id}: ${o.name} ${o.desc}`);
    }
  }
  for (const o of Object.values(BURDENS)) assert.equal(o.rarity, 'common');
  for (const p of Object.values(PIECES)) assert.ok(!banned.test(p.desc));
  for (const r of ['common', 'rare', 'legendary']) assert.ok(Object.values(BOONS).some((b) => b.rarity === r), r);
  assert.equal(Object.keys(BOONS).length, 31);
});

test('deriveStats reflects every boon (table-driven)', () => {
  const base = deriveStats(makeRun({}));
  const rows = [
    ['wider_flare', 'shards', 7], ['long_ember', 'range', 5], ['deep_coals', 'maxEmbers', 4], ['bellows', 'kindleAmount', 3],
    ['iron_crown', 'maxHp', 4], ['piercing', 'piercing', true], ['ricochet', 'ricochet', true], ['searing', 'searing', true],
    ['ember_harvest', 'emberHarvest', true], ['ward_of_ash', 'wardOfAsh', true], ['heavy_crown', 'strikeDmg', 3],
    ['focused_flare', 'spreadDeg', 20], ['vampiric_crown', 'vampiric', true], ['first_light', 'firstLight', true],
    ['salvage', 'salvage', true], ['knights_gait', 'knightsGait', true], ['volatile_dead', 'volatileDead', true],
    ['regicide', 'regicide', true], ['hourglass', 'hourglass', true], ['ember_core', 'emberCore', 1], ['ember_spring', 'emberSpring', 4],
    ['brazier', 'brazier', 1], ['royal_stride', 'royalStride', true], ['omen', 'omen', true], ['tribute', 'tribute', 1],
    ['second_thoughts', 'secondThoughts', 1], ['ember_tithe', 'emberTithe', 1], ['cinder_ring', 'cinderRing', 1],
    ['last_stand', 'lastStand', 2], ['executioner', 'executioner', 1],
  ];
  for (const [id, key, want] of rows) {
    assert.notDeepEqual(base[key], want, `${id} base`);
    assert.deepEqual(deriveStats(makeRun({ boons: [id] }))[key], want, `${id}.${key}`);
  }
  const moved = deriveStats(makeRun({ boons: ['momentum'], player: { movedLastTurn: true } }));
  assert.equal(moved.shards, 6);
  assert.equal(base.startEmbers, 3);
  assert.equal(deriveStats(makeRun({ boons: ['brazier'] })).startEmbers, 4);
  assert.equal(deriveStats(makeRun({ boons: ['brazier', 'deep_coals'] })).startEmbers, 5);
  // every effect amount lives in `values`
  assert.equal(BOONS.wider_flare.values.shards, 2);
  assert.equal(BOONS.ember_spring.values.every, 4);
  assert.equal(Object.values(BOONS).filter((b) => b.stack >= 1).length, 31);
});

test('ember_core: first shard on each piece deals +1; plated ignores the shard before the bonus', () => {
  const pieces = [{ type: 'pawn', x: 4, y: 5, cd: 3, hp: 9 }, { type: 'pawn', x: 3, y: 5, cd: 3, hp: 9 }];
  const plain = previewBurst(makeRun({ pieces }), UP);
  const core = previewBurst(makeRun({ pieces, boons: ['ember_core'] }), UP);
  assert.ok(Object.keys(plain.damage).length >= 1);
  for (const id of Object.keys(plain.damage)) assert.equal(core.damage[id], plain.damage[id] + 1, `piece ${id}`);
  const { events } = step(makeRun({ pieces, boons: ['ember_core'] }), { type: 'burst', angle: UP });
  for (const e of events.filter((x) => x.t === 'damage')) assert.equal(e.amount, core.damage[e.id]);
  try {
    setConfig({ weapon: { shards: 1 } });
    const rook = [{ type: 'rook', x: 4, y: 5, cd: 3, hp: 9 }];
    assert.equal(previewBurst(makeRun({ pieces: rook, boons: ['ember_core'] }), UP).damage[1], 2);
    assert.equal(previewBurst(makeRun({ pieces: rook, boons: ['ember_core'], burdens: ['plated'] }), UP).damage[1], undefined);
  } finally { resetConfig(); }
});

test('ember_spring: +1 Ember every 4 player turns, emitted before the enemy phase, never past max', () => {
  let run = makeRun({ boons: ['ember_spring'], player: { embers: 0 } });
  const hops = [{ x: 3, y: 7 }, { x: 4, y: 7 }, { x: 3, y: 7 }, { x: 4, y: 7 }];
  const gained = [];
  for (let i = 0; i < 8; i++) {
    const res = step(run, { type: 'move', ...hops[i % 4] });
    run = res.run;
    const em = res.events.filter((e) => e.t === 'ember');
    gained.push(run.player.embers);
    if (em.length) {
      const t = res.events.map((e) => e.t);
      assert.ok(t.indexOf('ember') < t.indexOf('enemyPhase'));
    }
  }
  assert.deepEqual(gained, [0, 0, 0, 1, 1, 1, 1, 2]);
  const full = makeRun({ boons: ['ember_spring'], player: { embers: 3 } });
  let r = full;
  for (let i = 0; i < 6; i++) r = step(r, { type: 'move', ...hops[i % 4] }).run;
  assert.equal(r.player.embers, 3);
});

test('brazier: floors start one Ember over max; kindle never exceeds max nor reduces the surplus', () => {
  let run = pactRun({ boons: ['brazier'] });
  run = step(run, { type: 'choosePact', index: 0 }).run;
  assert.equal(run.floor, 2);
  assert.equal(run.player.embers, 4);
  assert.equal(deriveStats(run).maxEmbers, 3);
  const k = step(run, { type: 'kindle' });
  assert.equal(k.run.player.embers, 4, 'surplus untouched');
  assert.equal(k.events.find((e) => e.t === 'kindle').amount, 0);
  run = step(run, { type: 'burst', angle: 0.1 }).run;
  assert.equal(run.player.embers, 3);
  run = step(run, { type: 'kindle' }).run;
  assert.equal(run.player.embers, 3, 'kindle caps at maxEmbers');
  const noBrazier = step(pactRun({}), { type: 'choosePact', index: 0 }).run;
  assert.equal(noBrazier.player.embers, 3);
});

test('royal_stride: orthogonal 2-step through an empty middle, strikes at the end', () => {
  const none = legalMoves(makeRun({}));
  assert.ok(none.every((m) => !m.stride));
  let run = makeRun({ boons: ['royal_stride'] });
  let moves = legalMoves(run);
  const strides = moves.filter((m) => m.stride).map((m) => `${m.x},${m.y}`).sort();
  assert.deepEqual(strides, ['2,7', '4,5', '6,7']);
  assert.ok(moves.filter((m) => !m.stride).every((m) => Math.max(Math.abs(m.x - 4), Math.abs(m.y - 7)) === 1));
  assert.ok(canAct(run, { type: 'move', x: 4, y: 5 }));
  assert.ok(!canAct(run, { type: 'move', x: 6, y: 5 }), 'no diagonal stride');
  assert.ok(!canAct(makeRun({}), { type: 'move', x: 4, y: 5 }));
  let res = step(run, { type: 'move', x: 4, y: 5 });
  assert.deepEqual([res.run.player.x, res.run.player.y], [4, 5]);
  assert.equal(res.events.find((e) => e.t === 'playerMove').stride, true);
  // blocked middle
  run = makeRun({ boons: ['royal_stride'], pieces: [{ type: 'pawn', x: 4, y: 6, cd: 3 }] });
  assert.ok(!legalMoves(run).some((m) => m.x === 4 && m.y === 5));
  // strike at the target
  run = makeRun({ boons: ['royal_stride'], pieces: [{ type: 'pawn', x: 4, y: 5, cd: 3, hp: 2 }] });
  const s = legalMoves(run).find((m) => m.x === 4 && m.y === 5);
  assert.ok(s.stride && s.strike);
  res = step(run, { type: 'move', x: 4, y: 5 });
  assert.deepEqual([res.run.player.x, res.run.player.y], [4, 7], 'target survives: no move');
  assert.equal(res.run.board.pieces.find((p) => p.id === 1).hp, 1);
  run = makeRun({ boons: ['royal_stride'], pieces: [{ type: 'pawn', x: 4, y: 5, cd: 3, hp: 1 }] });
  res = step(run, { type: 'move', x: 4, y: 5 });
  assert.deepEqual([res.run.player.x, res.run.player.y], [4, 5]);
  assert.ok(res.events.some((e) => e.t === 'kill' && e.cause === 'strike'));
  // edge: no stride off the board
  run = makeRun({ boons: ['royal_stride'], player: { x: 0, y: 7 } });
  assert.ok(legalMoves(run).every((m) => m.x >= 0 && m.x < 8 && m.y >= 0));
});

test('omen: threats({soon:true}) lists pieces with cd 2 only, no hazards', () => {
  const run = makeRun({ boons: ['omen'], pieces: [
    { type: 'rook', x: 0, y: 0, cd: 2 }, { type: 'knight', x: 4, y: 4, cd: 1 }, { type: 'bishop', x: 7, y: 2, cd: 3 },
  ] });
  run.board.hazards = [{ axis: 'row', index: 5, armed: true }];
  assert.equal(deriveStats(run).omen, true);
  const soon = threats(run, { soon: true }).tiles;
  assert.ok(soon['0,5'] && soon['0,1']);
  assert.ok(Object.values(soon).every((ids) => ids.every((id) => id === 1)));
  assert.ok(!soon['2,3'], 'cd 1 knight is not "soon"');
  assert.ok(!Object.values(soon).some((ids) => ids.some((id) => String(id).startsWith('h:'))));
  const now = threats(run).tiles;
  assert.ok(now['2,3'] && !now['0,1']);
  assert.ok(Object.values(now).some((ids) => ids.includes('h:row:5')));
  assert.deepEqual(threats(makeRun({ pieces: [{ type: 'rook', x: 0, y: 0, cd: 3 }] }), { soon: true }).tiles, {});
});

test('tribute: pact offers have 4 distinct entries; reroll keeps the size', () => {
  const clear = (boons) => step(makeRun({ boons, pieces: [{ type: 'king', x: 4, y: 6, cd: 4, hp: 1 }] }), { type: 'move', x: 4, y: 6 }).run;
  assert.equal(clear([]).offer.length, 3);
  const r = clear(['tribute']);
  assert.equal(r.phase, 'pact');
  assert.equal(r.offer.length, 4);
  assert.equal(new Set(r.offer.map((o) => o.boon)).size, 4);
  assert.equal(new Set(r.offer.map((o) => o.burden)).size, 4);
  assert.ok(canAct(r, { type: 'choosePact', index: 3 }));
  assert.ok(!canAct(r, { type: 'choosePact', index: 4 }));
  // sanctuary stays at 2
  const s = step(makeRun({ boons: ['tribute'], floor: 4, pieces: [{ type: 'king', x: 4, y: 6, cd: 4, hp: 1 }] }), { type: 'move', x: 4, y: 6 }).run;
  assert.equal(s.offer.boons.length, 2);
});

test('second_thoughts: one reroll per pact screen, valid only in pact phase', () => {
  const kill = (boons) => step(makeRun({ boons, pieces: [{ type: 'king', x: 4, y: 6, cd: 4, hp: 1 }] }), { type: 'move', x: 4, y: 6 }).run;
  const none = kill([]);
  assert.equal(none.rerolls, 0);
  assert.equal(canAct(none, { type: 'reroll' }), false);
  assert.equal(step(none, { type: 'reroll' }).run, none);
  const run = kill(['second_thoughts']);
  assert.equal(run.rerolls, 1);
  assert.ok(canAct(run, { type: 'reroll' }));
  const res = step(run, { type: 'reroll' });
  assert.deepEqual(res.events, [{ t: 'reroll' }]);
  assert.equal(res.run.rerolls, 0);
  assert.equal(res.run.phase, 'pact');
  assert.equal(res.run.offer.length, 3);
  assert.notDeepEqual(res.run.offer, run.offer);
  assert.equal(new Set(res.run.offer.map((o) => o.boon)).size, 3);
  assert.equal(new Set(res.run.offer.map((o) => o.burden)).size, 3);
  assert.notEqual(res.run, run);
  assert.equal(run.rerolls, 1, 'input not mutated');
  // second reroll invalid
  assert.equal(canAct(res.run, { type: 'reroll' }), false);
  assert.equal(step(res.run, { type: 'reroll' }).run, res.run);
  // choosing still works, and floor phase rejects reroll
  const next = step(res.run, { type: 'choosePact', index: 0 }).run;
  assert.equal(next.phase, 'floor');
  assert.equal(canAct(next, { type: 'reroll' }), false);
  // rerolls reset whenever a new pact offer is created
  const again = step(makeRun({ boons: ['second_thoughts'], pieces: [{ type: 'king', x: 4, y: 6, cd: 4, hp: 1 }] }), { type: 'move', x: 4, y: 6 }).run;
  assert.equal(again.rerolls, 1);
  const two = makeRun({ boons: ['second_thoughts'] });
  two.phase = 'pact'; two.offer = res.run.offer; two.rerolls = 2;
  assert.equal(step(two, { type: 'reroll' }).run.rerolls, 1);
  // sanctuary: no reroll
  const sanct = step(makeRun({ boons: ['second_thoughts'], floor: 4, pieces: [{ type: 'king', x: 4, y: 6, cd: 4, hp: 1 }] }), { type: 'move', x: 4, y: 6 }).run;
  assert.equal(canAct(sanct, { type: 'reroll' }), false);
});

test('rarity weighting: slot-0 rarity frequency follows CONFIG.rarityWeights', () => {
  const N = 4000;
  const counts = { common: 0, rare: 0, legendary: 0 };
  for (let seed = 1; seed <= N; seed++) {
    const run = newRun({ seed, unlocked: ALL_UNLOCKS });
    counts[BOONS[makePactOffer(run)[0].boon].rarity]++;
  }
  const w = CONFIG.rarityWeights;
  const total = w.common + w.rare + w.legendary;
  for (const r of ['common', 'rare', 'legendary']) {
    const share = counts[r] / N;
    assert.ok(Math.abs(share - w[r] / total) < 0.025, `${r}: ${share.toFixed(3)} vs ${(w[r] / total).toFixed(3)}`);
  }
  // a fresh pool without unlocks still works and offers distinct boons
  const base = newRun({ seed: 3 });
  assert.equal(basePool().length, 27);
  const offer = makePactOffer(base);
  assert.equal(new Set(offer.map((o) => o.boon)).size, 3);
  try {
    setConfig({ rarityWeights: { common: 0, rare: 0, legendary: 1 } });
    for (let seed = 1; seed <= 50; seed++) {
      assert.equal(BOONS[makePactOffer(newRun({ seed, unlocked: ALL_UNLOCKS }))[0].boon].rarity, 'legendary');
    }
    setConfig({ rarityWeights: { common: 1, rare: 0, legendary: 0 } });
    for (let seed = 1; seed <= 50; seed++) {
      for (const o of makePactOffer(newRun({ seed, unlocked: ALL_UNLOCKS }))) assert.equal(BOONS[o.boon].rarity, 'common');
    }
  } finally { resetConfig(); }
  assert.deepEqual(CONFIG.rarityWeights, { common: 60, rare: 30, legendary: 10 });
});

test('scoreRun: breakdown, ascension multiplier, never negative, integer', () => {
  const run = newRun({ seed: 1, ascension: 2 });
  Object.assign(run.stats, { floorsCleared: 3, killsByType: { pawn: 4, knight: 1 }, floorTurns: [10, 30, 20], damageTaken: 2 });
  run.phase = 'dead';
  const s = scoreRun(run);
  assert.deepEqual(s.breakdown, { floors: 300, kills: 70, boss: 0, victory: 0, speed: 50, damage: -50, multiplier: 1.5 });
  assert.equal(s.total, Math.round((300 + 70 + 50 - 50) * 1.5));
  assert.ok(Number.isInteger(s.total));
  const won = structuredClone(run);
  won.phase = 'won';
  won.stats.killsByType.regent = 1;
  const w = scoreRun(won);
  assert.equal(w.breakdown.boss, CONFIG.score.boss);
  assert.equal(w.breakdown.victory, CONFIG.score.victory);
  assert.ok(w.total > s.total + 3000 * 1.5 - 1);
  const awful = structuredClone(run);
  awful.stats.damageTaken = 1000;
  assert.equal(scoreRun(awful).total, 0);
  for (const k of ['floors', 'kills', 'boss', 'victory', 'speed']) assert.ok(w.breakdown[k] >= 0);
  assert.ok(scoreRun(newRun({ seed: 2 })).total >= 0);
  assert.equal(scoreRun(newRun({ seed: 2 })).total, 0);
  // slow floors earn no speed bonus, fast ones earn per turn under par
  const slow = structuredClone(run);
  slow.stats.floorTurns = [99, 99, 99];
  assert.equal(scoreRun(slow).breakdown.speed, 0);
});

test('recordScore keeps a sorted top 10 and reports the rank', () => {
  const mk = (score, extra = {}) => ({ score, floor: 5, won: false, ascension: 0, seed: score, kills: 3, turns: 40, date: '2026-01-01', ...extra });
  let meta = newMeta();
  assert.deepEqual(meta.highScores, []);
  let res = recordScore(meta, mk(500));
  assert.equal(res.rank, 1);
  assert.deepEqual(meta, newMeta(), 'input not mutated');
  meta = res.meta;
  res = recordScore(meta, mk(900)); assert.equal(res.rank, 1); meta = res.meta;
  res = recordScore(meta, mk(700)); assert.equal(res.rank, 2); meta = res.meta;
  res = recordScore(meta, mk(700, { seed: 1234 })); assert.equal(res.rank, 3, 'ties go below the older entry'); meta = res.meta;
  assert.deepEqual(meta.highScores.map((e) => e.score), [900, 700, 700, 500]);
  assert.equal(meta.highScores[2].seed, 1234);
  assert.equal(meta.highScores[0].date, '2026-01-01');
  for (let s = 100; s <= 1000; s += 100) meta = recordScore(meta, mk(s)).meta;
  assert.equal(meta.highScores.length, 10);
  const scores = meta.highScores.map((e) => e.score);
  assert.deepEqual(scores, scores.slice().sort((a, b) => b - a));
  const low = recordScore(meta, mk(5));
  assert.equal(low.rank, 0);
  assert.deepEqual(low.meta.highScores, meta.highScores);
  const top = recordScore(meta, mk(5000));
  assert.equal(top.rank, 1);
  assert.equal(top.meta.highScores.length, 10);
  assert.equal(top.meta.highScores.at(-1).score >= scores.at(-1), true);
});

test('setConfig({weapon:{damagePerShard:2}}) doubles burst damage in previewBurst and step', () => {
  const pieces = [{ type: 'rook', x: 4, y: 5, cd: 3, hp: 99 }];
  try {
    const before = previewBurst(makeRun({ pieces }), UP);
    const sBefore = step(makeRun({ pieces }), { type: 'burst', angle: UP });
    setConfig({ weapon: { damagePerShard: 2 } });
    assert.equal(CONFIG.weapon.damagePerShard, 2);
    const after = previewBurst(makeRun({ pieces }), UP);
    const sAfter = step(makeRun({ pieces }), { type: 'burst', angle: UP });
    assert.equal(after.damage[1], before.damage[1] * 2);
    const dmg = (res) => res.events.filter((e) => e.t === 'damage').reduce((a, e) => a + e.amount, 0);
    assert.equal(dmg(sAfter), dmg(sBefore) * 2);
    assert.equal(deriveStats(makeRun({})).damagePerShard, 2);
    // other values untouched by a deep merge
    assert.equal(CONFIG.weapon.shards, 5);
  } finally { resetConfig(); }
  assert.equal(CONFIG.weapon.damagePerShard, 1);
  assert.equal(previewBurst(makeRun({ pieces }), UP).damage[1] > 0, true);
});

test('config drives piece stats, floors and kindle', () => {
  try {
    setConfig({ pieces: { pawn: { hp: 5 } }, weapon: { kindleAmount: 1 }, player: { hp: 4 } });
    assert.equal(PIECES.pawn.hp, 5);
    assert.equal(deriveStats(makeRun({})).kindleAmount, 1);
    assert.equal(deriveStats(makeRun({})).maxHp, 4);
  } finally { resetConfig(); }
  assert.equal(PIECES.pawn.hp, 2);
  assert.equal(deriveStats(makeRun({})).kindleAmount, 2);
});
