// v3 content pass (SPEC 19-22): run modes, crossroads, the Gilded Warden, new boons and burdens.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newRun, newRunAtFloor, newTutorialRun, dailySeed, newMeta, normalizeMeta, recordDaily, applyRunResult, step, canAct,
  legalMoves, previewAction, previewBurst, threats, deriveStats, serializeRun, deserializeRun, scoreRun, debugKillKing,
  BOONS, BURDENS, PIECES, CONFIG, CROSSROADS, BEHAVIOURS, setConfig, resetConfig,
} from '../src/rules/index.js';
import { makeCrossroads } from '../src/rules/pacts.js';
import { attackTiles } from '../src/rules/pieces.js';
import { makeRun } from './_helpers.js';

const ALL = ['floor5', 'floor9', 'victory', 'asc1'];
const ids = (list) => list.map((p) => p.type);
const pieceOf = (run, type) => run.board.pieces.find((p) => p.type === type);

// A run standing at the crossroads of event `id` (every other event marked seen so the draw is forced).
function atCrossroads(id, opts = {}) {
  const run = makeRun({ floor: 2, ...opts });
  run.board.pieces = [];
  run.seenCrossroads = Object.keys(CROSSROADS).filter((k) => k !== id);
  run.crossroads = makeCrossroads(run);
  run.phase = 'crossroads';
  assert.equal(run.crossroads.id, id);
  return run;
}
const pactRun = (floor, opts = {}) => {
  const run = makeRun({ floor, ...opts });
  run.board.pieces = [];
  run.phase = 'pact';
  run.offer = [{ boon: 'salvage', burden: 'fog' }, { boon: 'first_light', burden: 'dimmed' }, { boon: 'momentum', burden: 'no_rest' }];
  return run;
};
const choose = (run, choice) => step(run, { type: 'crossroads', choice });
const bossBoard = (extra = [], opts = {}) => makeRun({
  floor: 13,
  pieces: [{ type: 'warden', x: 4, y: 3, cd: 3 }, { type: 'bastion', x: 1, y: 1 }, { type: 'bastion', x: 6, y: 1 }, ...extra],
  ...opts,
});

// ------------------------------------------------------------------------------------ 19 modes
test('dailySeed: FNV-1a of the dated string, stable, different per date, uint32', () => {
  let h = 0x811c9dc5;
  for (const c of 'crownfall-daily-2026-03-04') h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  assert.equal(dailySeed('2026-03-04'), h);
  assert.equal(dailySeed('2026-03-04'), dailySeed('2026-03-04'));
  const seen = new Set();
  for (let d = 1; d <= 28; d++) for (const m of ['01', '02', '03']) seen.add(dailySeed(`2026-${m}-${String(d).padStart(2, '0')}`));
  assert.equal(seen.size, 84);
  for (const s of seen) assert.ok(Number.isInteger(s) && s >= 0 && s <= 0xffffffff);
});

test('daily run: identical for a date, differs across dates, ascension 0, base pool, one boon + one burden', () => {
  const mk = (d, extra = {}) => newRun({ seed: dailySeed(d), mode: 'daily', dailyDate: d, ...extra });
  const a = mk('2026-05-01');
  assert.deepEqual(a, mk('2026-05-01'));
  assert.deepEqual(a, mk('2026-05-01', { ascension: 4, unlocked: ALL }), 'ascension and unlocks are ignored');
  assert.notDeepEqual(a.board, mk('2026-05-02').board);
  assert.equal(a.mode, 'daily');
  assert.equal(a.dailyDate, '2026-05-01');
  assert.equal(a.ascension, 0);
  assert.equal(a.boon, undefined);
  assert.equal(newRun({ mode: 'daily', dailyDate: '2026-05-01' }).seed, dailySeed('2026-05-01'), 'seed defaults to the date seed');
  const mods = new Set();
  for (let d = 1; d <= 60; d++) {
    const r = mk(`2026-06-${String(d).padStart(2, '0')}`, { unlocked: ALL });
    assert.deepEqual(r.boons, [r.dailyMods.boon]);
    assert.deepEqual(r.burdens, [r.dailyMods.burden]);
    assert.notEqual(BOONS[r.dailyMods.boon].rarity, 'legendary');
    assert.ok(!BOONS[r.dailyMods.boon].unlock, 'only base-pool boons');
    assert.ok(BURDENS[r.dailyMods.burden]);
    assert.ok(!r.pool.some((id) => BOONS[id].unlock));
    assert.equal(r.player.hp, deriveStats(r).maxHp);
    mods.add(`${r.dailyMods.boon}/${r.dailyMods.burden}`);
  }
  assert.ok(mods.size > 20, 'mods vary by day');
});

test('recordDaily: first entry per date only, newest first, capped at 30', () => {
  const e = (date, score = 10) => ({ date, score, floor: 3, won: false, kills: 2, turns: 9 });
  let meta = newMeta();
  assert.deepEqual(meta.dailies, []);
  let r = recordDaily(meta, e('2026-01-01', 50));
  assert.equal(r.first, true);
  assert.deepEqual(r.meta.dailies, [e('2026-01-01', 50)]);
  assert.deepEqual(meta.dailies, [], 'input not mutated');
  meta = r.meta;
  r = recordDaily(meta, e('2026-01-01', 9999));
  assert.equal(r.first, false);
  assert.deepEqual(r.meta.dailies, [e('2026-01-01', 50)], 'the first result is kept');
  for (let d = 2; d <= 35; d++) meta = recordDaily(meta, e(`2026-01-${String(d).padStart(2, '0')}`)).meta;
  assert.equal(meta.dailies.length, CONFIG.daily.keep);
  assert.equal(CONFIG.daily.keep, 30);
  assert.equal(meta.dailies[0].date, '2026-01-35');
  assert.equal(meta.dailies.at(-1).date, '2026-01-06', 'the oldest entries fall off');
  assert.deepEqual(normalizeMeta({ runs: 3 }).dailies, []);
  assert.deepEqual(normalizeMeta({ dailies: 'x' }).dailies, []);
});

test('daily results count as runs/kills/bestFloor but unlock nothing and never touch ascension or scores', () => {
  const run = newRun({ seed: 5, mode: 'daily', dailyDate: '2026-02-02' });
  run.floor = 13; run.phase = 'won'; run.stats.kills = 9;
  const { meta, newlyUnlocked } = applyRunResult(newMeta(), run);
  assert.deepEqual(newlyUnlocked, []);
  assert.deepEqual(meta.unlocked, []);
  assert.equal(meta.maxAscension, 0);
  assert.equal(meta.runs, 1);
  assert.equal(meta.bestFloor, 13);
  assert.equal(meta.totalKills, 9);
  assert.deepEqual(meta.highScores, []);
  assert.deepEqual(meta.bestByAscension, {});
});

test('tutorial: the fixed board, no reinforcements, clearing it wins without a pact and is never recorded', () => {
  const t = newTutorialRun();
  assert.equal(t.mode, 'tutorial');
  assert.equal(t.floor, 1);
  assert.equal(t.phase, 'floor');
  assert.deepEqual(deserializeRun(serializeRun(t)), t);
  assert.deepEqual(newTutorialRun(), t, 'no rng effects on the layout');
  assert.deepEqual(t.board.pieces.map((p) => [p.type, p.x, p.y, p.hp, p.cd, p.cdMax]), [
    ['king', 3, 0, 3, 5, 4], ['pawn', 2, 4, 2, 3, 2], ['pawn', 5, 5, 2, 3, 2], ['knight', 6, 2, 3, 3, 2],
  ]);
  assert.equal(t.board.reinforceIn, 999);
  assert.deepEqual(t.board.hazards, []);
  assert.equal(t.board.incoming, null);
  assert.deepEqual([t.player.x, t.player.y, t.player.hp, t.player.embers], [4, 7, 3, 3]);
  assert.deepEqual(threats(t).tiles, {}, 'nothing is ready on turn 1');
  // strike the king dead: phase 'won' + victory, no pact offer
  const run = structuredClone(t);
  Object.assign(run.player, { x: 3, y: 1 });
  run.board.pieces = run.board.pieces.filter((p) => p.type === 'king');
  run.board.pieces[0].hp = 1;
  const res = step(run, { type: 'move', x: 3, y: 0 });
  assert.equal(res.run.phase, 'won');
  assert.equal(res.run.offer, null);
  assert.ok(res.events.some((e) => e.t === 'victory'));
  assert.ok(!res.events.some((e) => e.t === 'newFloor'));
  assert.equal(debugKillKing(t).run.phase, 'won');
  // never recorded
  const m0 = newMeta();
  const { meta, newlyUnlocked } = applyRunResult(m0, res.run);
  assert.deepEqual(meta, m0);
  assert.deepEqual(newlyUnlocked, []);
});

// ------------------------------------------------------------------------------------ 20 crossroads
test('crossroads follow the pact after floors 2, 6 and 10 only (never the tutorial)', () => {
  for (let floor = 1; floor <= 12; floor++) {
    if (CONFIG.floors.sanctuaryFloors.includes(floor)) continue;
    const res = step(pactRun(floor), { type: 'choosePact', index: 0 });
    if ([2, 6, 10].includes(floor)) {
      assert.equal(res.run.phase, 'crossroads', `floor ${floor}`);
      assert.equal(res.run.floor, floor, 'still on the same floor');
      assert.equal(res.run.offer, null);
      assert.ok(res.run.boons.includes('salvage') && res.run.burdens.includes('fog'), 'the pact itself is applied');
      assert.ok(res.run.crossroads && res.run.seenCrossroads.includes(res.run.crossroads.id));
      assert.ok(!res.events.some((e) => e.t === 'newFloor'));
    } else {
      assert.equal(res.run.phase, 'floor', `floor ${floor}`);
      assert.equal(res.run.floor, floor + 1);
      assert.equal(res.run.crossroads, null);
    }
  }
  const tut = pactRun(2);
  tut.mode = 'tutorial';
  assert.equal(step(tut, { type: 'choosePact', index: 0 }).run.phase, 'floor');
  const daily = pactRun(6);
  daily.mode = 'daily';
  assert.equal(step(daily, { type: 'choosePact', index: 0 }).run.phase, 'crossroads');
  // an iron_crown pact still heals before the crossroads
  const crown = pactRun(2, { player: { hp: 1 } });
  crown.offer[0].boon = 'iron_crown';
  assert.equal(step(crown, { type: 'choosePact', index: 0 }).run.player.hp, 2);
});

test('crossroads events never repeat within a run and all six exist', () => {
  assert.deepEqual(Object.keys(CROSSROADS).sort(), ['ash_shrine', 'ember_well', 'penitent', 'sealed_coffer', 'still_pool', 'wager']);
  for (let seed = 1; seed <= 30; seed++) {
    let run = newRun({ seed });
    const seen = [];
    for (const floor of [2, 6, 10]) {
      run.floor = floor;
      run.phase = 'pact';
      run.board.pieces = [];
      run.offer = [{ boon: 'salvage', burden: 'fog' }];
      run = step(run, { type: 'choosePact', index: 0 }).run;
      assert.equal(run.phase, 'crossroads');
      seen.push(run.crossroads.id);
      run = choose(run, run.crossroads.options.length - 1).run;
      assert.equal(run.phase, 'floor');
      assert.equal(run.floor, floor + 1);
      run.burdens = run.burdens.filter((b) => b !== 'fog');
      run.boons = [];
    }
    assert.equal(new Set(seen).size, 3, `seed ${seed}: ${seen}`);
    assert.deepEqual(run.seenCrossroads, seen);
  }
  // every event already seen: no crossroads, straight to the next floor
  const all = pactRun(2);
  all.seenCrossroads = Object.keys(CROSSROADS);
  assert.equal(step(all, { type: 'choosePact', index: 0 }).run.phase, 'floor');
});

test('crossroads options: shape, ALL CAPS text, last option free; invalid choices are refused', () => {
  for (const id of Object.keys(CROSSROADS)) {
    const run = atCrossroads(id);
    const { options, name } = run.crossroads;
    assert.ok(name && name === name.toUpperCase());
    assert.ok(options.length >= 2 && options.length <= 3);
    for (const o of options) {
      assert.equal(typeof o.enabled, 'boolean');
      for (const t of [o.label, o.desc]) assert.ok(t === t.toUpperCase() && t.length > 0, `${id}: ${t}`);
      assert.ok(o.desc.length <= 38, `${id}: ${o.desc}`);
    }
    assert.equal(options.at(-1).enabled, true, `${id}: the last option is free`);
    for (const bad of [-1, options.length, 1.5, '0', null, undefined]) {
      assert.equal(canAct(run, { type: 'crossroads', choice: bad }), false);
      assert.equal(step(run, { type: 'crossroads', choice: bad }).run, run);
    }
    assert.equal(canAct(makeRun({}), { type: 'crossroads', choice: 0 }), false, 'only in the crossroads phase');
    // the free option changes nothing but the floor
    const res = choose(run, options.length - 1);
    const ev = res.events.find((e) => e.t === 'crossroads');
    assert.ok(ev && ev.id === id && ev.choice === options.length - 1 && ev.text === ev.text.toUpperCase());
    assert.equal(res.events.indexOf(ev) < res.events.findIndex((e) => e.t === 'newFloor'), true);
    assert.equal(res.run.phase, 'floor');
    assert.equal(res.run.floor, 3);
    assert.equal(res.run.crossroads, null);
    assert.equal(ev.hp, run.player.hp);
  }
});

test('crossroads previews and legal moves do not break', () => {
  const run = atCrossroads('still_pool');
  assert.deepEqual(legalMoves(run), []);
  assert.deepEqual(previewAction(run, { type: 'move', x: 4, y: 6 }), { hurt: 0, dies: false });
  assert.deepEqual(previewAction(run, { type: 'crossroads', choice: 0 }), { hurt: 0, dies: false });
  assert.deepEqual(threats(run).tiles, {});
  assert.deepEqual(previewBurst(run, 0).kills, []);
  assert.equal(step(run, { type: 'kindle' }).run, run);
});

test('ash shrine: blood for a random boon; disabled at 1 HP or with nothing to gain', () => {
  const run = atCrossroads('ash_shrine', { player: { hp: 3 } });
  assert.equal(run.crossroads.options[0].enabled, true);
  const res = choose(run, 0);
  const ev = res.events.find((e) => e.t === 'crossroads');
  assert.equal(res.run.player.hp, 2);
  assert.equal(ev.hp, 2);
  assert.equal(res.run.boons.length, 1);
  assert.deepEqual(ev.gained, res.run.boons);
  assert.deepEqual(ev.lost, []);
  assert.ok(BOONS[ev.gained[0]]);
  assert.equal(res.run.floor, 3);
  const weak = atCrossroads('ash_shrine', { player: { hp: 1 } });
  assert.equal(weak.crossroads.options[0].enabled, false);
  assert.equal(canAct(weak, { type: 'crossroads', choice: 0 }), false);
  assert.equal(choose(weak, 0).run, weak);
  const empty = atCrossroads('ash_shrine');
  empty.pool = [];
  empty.crossroads = makeCrossroads(Object.assign(empty, { seenCrossroads: Object.keys(CROSSROADS).filter((k) => k !== 'ash_shrine') }));
  assert.equal(empty.crossroads.options[0].enabled, false, 'no boon left to gain');
  // respects stack limits: a boon at its stack cap is never granted
  for (let seed = 1; seed <= 40; seed++) {
    const r = atCrossroads('ash_shrine', { seed, boons: ['iron_crown', 'iron_crown', 'iron_crown', 'wider_flare', 'wider_flare'] });
    const got = choose(r, 0).run.boons.at(-1);
    assert.ok(!['iron_crown', 'wider_flare'].includes(got), got);
  }
});

test('sealed coffer: a rare-or-legendary boon AND a burden; disabled when either is impossible', () => {
  const run = atCrossroads('sealed_coffer');
  assert.equal(run.crossroads.options[0].enabled, true);
  for (let seed = 1; seed <= 30; seed++) {
    const r = atCrossroads('sealed_coffer', { seed, ascension: 0 });
    const res = choose(r, 0);
    const ev = res.events.find((e) => e.t === 'crossroads');
    assert.equal(ev.gained.length, 2);
    const [boon, burden] = ev.gained;
    assert.notEqual(BOONS[boon].rarity, 'common', boon);
    assert.ok(BURDENS[burden] && !r.burdens.includes(burden));
    assert.deepEqual(res.run.boons, [boon]);
    assert.deepEqual(res.run.burdens, [burden]);
  }
  const owned = atCrossroads('sealed_coffer', { burdens: Object.keys(BURDENS) });
  assert.equal(owned.crossroads.options[0].enabled, false, 'no burden left');
  const commons = atCrossroads('sealed_coffer');
  commons.pool = commons.pool.filter((id) => BOONS[id].rarity === 'common');
  commons.seenCrossroads = Object.keys(CROSSROADS).filter((k) => k !== 'sealed_coffer');
  assert.equal(makeCrossroads(commons).options[0].enabled, false, 'no rare boon left');
});

test('penitent hermit: sheds a random non-ascension burden for 1 HP; disabled without one or at 1 HP', () => {
  const run = atCrossroads('penitent', { ascension: 2, burdens: ['rally', 'reinforcements', 'fog', 'dimmed'] });
  assert.equal(run.crossroads.options[0].enabled, true);
  const seenLost = new Set();
  for (let seed = 1; seed <= 20; seed++) {
    const r = atCrossroads('penitent', { seed, ascension: 2, burdens: ['rally', 'reinforcements', 'fog', 'dimmed'] });
    const res = choose(r, 0);
    const ev = res.events.find((e) => e.t === 'crossroads');
    assert.equal(ev.lost.length, 1);
    assert.ok(['fog', 'dimmed'].includes(ev.lost[0]), 'never an ascension burden');
    seenLost.add(ev.lost[0]);
    assert.equal(res.run.burdens.length, 3);
    assert.ok(res.run.burdens.includes('rally') && res.run.burdens.includes('reinforcements'));
    assert.equal(res.run.player.hp, 2);
    assert.deepEqual(ev.gained, []);
  }
  assert.equal(seenLost.size, 2, 'random between the removable ones');
  const none = atCrossroads('penitent', { ascension: 2, burdens: ['rally', 'reinforcements'] });
  assert.equal(none.crossroads.options[0].enabled, false);
  const weak = atCrossroads('penitent', { burdens: ['fog'], player: { hp: 1 } });
  assert.equal(weak.crossroads.options[0].enabled, false);
  assert.equal(choose(weak, 1).run.burdens.length, 1, 'PASS keeps it');
});

test('still pool: drink heals to full, bathe starts the next floor warded', () => {
  const run = atCrossroads('still_pool', { player: { hp: 1 }, boons: ['iron_crown'] });
  assert.deepEqual(run.crossroads.options.map((o) => o.enabled), [true, true]);
  assert.equal(run.crossroads.options.length, 2);
  const drink = choose(run, 0);
  assert.equal(drink.run.player.hp, 4);
  assert.equal(drink.run.player.ward, false);
  const bathe = choose(run, 1);
  assert.equal(bathe.run.player.ward, true);
  assert.equal(bathe.run.player.hp, 1);
  assert.equal(bathe.run.phase, 'floor');
  assert.equal(bathe.run.floor, 3);
});

test('the wager: a boon or a burden at 50/50, decline is free, disabled when nothing can be given', () => {
  let boons = 0;
  let burdens = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const res = choose(atCrossroads('wager', { seed }), 0);
    const ev = res.events.find((e) => e.t === 'crossroads');
    assert.equal(ev.gained.length, 1);
    if (BOONS[ev.gained[0]]) { boons++; assert.deepEqual(res.run.boons, ev.gained); } else { burdens++; assert.deepEqual(res.run.burdens, ev.gained); }
  }
  assert.ok(boons >= 15 && burdens >= 15, `${boons}/${burdens}`);
  const decline = choose(atCrossroads('wager'), 1);
  assert.deepEqual(decline.run.boons, []);
  assert.deepEqual(decline.run.burdens, []);
  // only burdens possible -> always a burden; nothing possible -> disabled
  const noBoons = atCrossroads('wager');
  noBoons.pool = [];
  assert.ok(choose(noBoons, 0).run.burdens.length === 1);
  const nothing = atCrossroads('wager', { burdens: Object.keys(BURDENS) });
  nothing.pool = [];
  nothing.seenCrossroads = Object.keys(CROSSROADS).filter((k) => k !== 'wager');
  const x = makeCrossroads(nothing);
  assert.equal(x.options[0].enabled, false);
  assert.equal(x.options[1].enabled, true);
});

test('ember well: the next floor starts with +2 Embers above max; pass is free', () => {
  const run = atCrossroads('ember_well');
  const base = deriveStats(run).startEmbers;
  const draw = choose(run, 0);
  assert.equal(draw.run.player.embers, base + CONFIG.crossroads.emberWell);
  assert.equal(draw.run.player.embers, 5);
  assert.equal(choose(run, 1).run.player.embers, base);
  // kindle never lowers or raises embers above max
  const k = step(draw.run, { type: 'kindle' }).run;
  assert.equal(k.player.embers, 5);
});

test('a save in the middle of a crossroads round-trips and continues identically', () => {
  for (const id of Object.keys(CROSSROADS)) {
    const run = atCrossroads(id, { seed: 9 });
    const back = deserializeRun(serializeRun(run));
    assert.deepEqual(back, run);
    assert.equal(back.phase, 'crossroads');
    const a = choose(run, 0);
    const b = choose(back, 0);
    assert.deepEqual(a, b);
  }
});

// ------------------------------------------------------------------------------------ 21 the warden
test('final boss selection: regent before the victory unlock, both after, daily always both', () => {
  const bossOf = (opts) => newRunAtFloor({ floor: 13, ...opts }).boss;
  for (let seed = 1; seed <= 30; seed++) {
    assert.equal(bossOf({ seed }), 'regent');
    assert.equal(bossOf({ seed, unlocked: ['floor5', 'floor9', 'asc1'] }), 'regent');
  }
  const after = new Set();
  const viaId = new Set();
  for (let seed = 1; seed <= 40; seed++) {
    after.add(bossOf({ seed, unlocked: ['victory'] }));
    viaId.add(bossOf({ seed, unlocked: ['regicide'] }));
  }
  assert.deepEqual([...after].sort(), ['regent', 'warden']);
  assert.deepEqual([...viaId].sort(), ['regent']); // 'regicide' is not an unlock key; only 'victory' opens the warden
  const daily = new Set();
  for (let d = 1; d <= 40; d++) {
    const date = `2026-07-${String(d).padStart(2, '0')}`;
    const r = newRun({ seed: dailySeed(date), mode: 'daily', dailyDate: date, unlocked: [] });
    r.floor = 13;
    const run = newRunAtFloorOf(r);
    daily.add(run.boss);
  }
  assert.deepEqual([...daily].sort(), ['regent', 'warden']);
  assert.equal(newRun({ seed: 3 }).boss, null, 'not decided before floor 13');
});

// Daily helper: step a daily run up to floor 13 without a played floor (generating floor 13 like the game does).
function newRunAtFloorOf(r) {
  const next = structuredClone(r);
  next.floor = 12;
  next.phase = 'pact';
  next.board.pieces = [];
  next.offer = [{ boon: 'salvage', burden: 'fog' }];
  const res = step(next, { type: 'choosePact', index: 0 }).run;
  assert.equal(res.floor, 13);
  return res;
}

// A clean floor-13 warden court: a run (no random pacts) one step from floor 13 whose rng picks the warden.
function wardenRun({ ascension = 0, burdens = [] } = {}) {
  for (let seed = 1; seed < 200; seed++) {
    const r = newRun({ seed, ascension, unlocked: ['victory'] });
    r.burdens.push(...burdens);
    r.floor = 12; r.phase = 'pact'; r.board.pieces = [];
    r.offer = [{ boon: 'salvage', burden: 'fog' }];
    const x = step(r, { type: 'choosePact', index: 0 }).run;
    if (x.boss === 'warden') return x;
  }
  throw new Error('no warden seed');
}

test('warden court: layout, hp, rally, bastions are statues', () => {
  const w = wardenRun();
  const at = (type) => w.board.pieces.filter((p) => p.type === type).map((p) => [p.x, p.y]).sort();
  assert.deepEqual(at('warden'), [[4, 0]]);
  assert.deepEqual(at('bastion'), [[1, 1], [6, 1]]);
  assert.deepEqual(at('pawn'), [[2, 2], [4, 2], [6, 2]]);
  assert.deepEqual(at('bishop'), [[2, 0], [5, 0]]);
  assert.equal(w.board.pieces.length, 8);
  const warden = pieceOf(w, 'warden');
  assert.deepEqual([warden.hp, warden.maxHp, warden.cdMax], [70, 70, 2]);
  for (const b of w.board.pieces.filter((p) => p.type === 'bastion')) assert.deepEqual([b.hp, b.cd, b.cdMax], [6, 0, 0]);
  assert.equal(w.board.bossPhase, 1);
  assert.equal(w.board.formation, 'THE GILDED WARDEN');
  assert.equal(w.unlocked.includes('victory'), true, 'unlocks are kept on the run');
  assert.equal(PIECES.warden.name, 'GILDED WARDEN');
  assert.equal(PIECES.warden.desc, 'ROOK REACH 3, BASTIONS SHIELD IT');
  assert.equal(PIECES.bastion.name, 'BASTION');
  assert.equal(PIECES.bastion.desc, 'SHIELDS THE WARDEN');
  assert.deepEqual([PIECES.warden.hp, PIECES.bastion.hp, PIECES.bastion.value, PIECES.warden.value], [70, 6, 2, 0]);
  // rally adds +1 hp to everything, including the warden and the bastions
  const rallied = wardenRun({ ascension: 1 });
  assert.equal(pieceOf(rallied, 'warden').hp, 71);
  assert.equal(pieceOf(rallied, 'bastion').hp, 7);
  // pawn mail applies to the court's pawns
  const mail = wardenRun({ burdens: ['iron_pawns'] });
  assert.ok(mail.board.pieces.filter((p) => p.type === 'pawn').every((p) => p.hp === 3));
  // a bastion draws no rng: the court is identical whatever the bastion count
  assert.equal(w.board.pieces.every((p) => p.type !== 'bastion' || p.cd === 0), true);
});

test('warden attack set: rook lines with reach 3, blocked by pieces; bastions attack nothing', () => {
  const w = { id: 1, type: 'warden', x: 4, y: 3 };
  const set = attackTiles([w], w).map((t) => `${t.x},${t.y}`).sort();
  assert.deepEqual(set, ['1,3', '2,3', '3,3', '4,0', '4,1', '4,2', '4,4', '4,5', '4,6', '5,3', '6,3', '7,3'].sort());
  const blocker = { id: 2, type: 'pawn', x: 4, y: 5 };
  assert.ok(!attackTiles([w, blocker], w).some((t) => t.y > 4 && t.x === 4));
  const b = { id: 3, type: 'bastion', x: 1, y: 1 };
  assert.deepEqual(attackTiles([b], b), []);
  assert.deepEqual(attackTiles([w, b], b), []);
});

test('bastions never appear in threats, never attack or move, even with cd forced to 1', () => {
  const run = bossBoard([], { player: { x: 1, y: 3, hp: 9 } });
  const bastionIds = run.board.pieces.filter((p) => p.type === 'bastion').map((p) => p.id);
  for (const opts of [{}, { all: true }, { soon: true }]) {
    const t = threats(run, opts).tiles;
    for (const list of Object.values(t)) for (const id of list) assert.ok(!bastionIds.includes(id));
  }
  const forced = structuredClone(run);
  for (const p of forced.board.pieces) if (p.type === 'bastion') p.cd = 1;
  forced.board.pieces.find((p) => p.type === 'warden').cd = 3;
  for (const opts of [{}, { all: true }]) for (const list of Object.values(threats(forced, opts).tiles)) for (const id of list) assert.ok(!bastionIds.includes(id));
  const res = step(forced, { type: 'kindle' });
  assert.ok(!res.events.some((e) => (e.t === 'enemyAttack' || e.t === 'enemyMove') && bastionIds.includes(e.id)));
  // cooldown bookkeeping never touches a bastion that is at cd 0
  const calm = step(run, { type: 'kindle' }).run;
  for (const p of calm.board.pieces.filter((q) => q.type === 'bastion')) assert.equal(p.cd, 0);
  assert.deepEqual(BEHAVIOURS.bastion.chooseMove({}), null);
  // the warden's threat uses the same attack set the enemy phase resolves (rook reach 3)
  const rdy = bossBoard([], { player: { x: 4, y: 6, hp: 3 } });
  rdy.board.pieces.find((p) => p.type === 'warden').cd = 1;
  assert.ok(threats(rdy).tiles['4,6'], 'in reach');
  assert.ok(step(rdy, { type: 'kindle' }).events.some((e) => e.t === 'enemyAttack'));
  const far = bossBoard([], { player: { x: 4, y: 7, hp: 3 } });
  far.board.pieces.find((p) => p.type === 'warden').cd = 1;
  assert.ok(!threats(far).tiles['4,7'], 'out of reach (3)');
});

test('warden shield: at most 1 damage per player action while any bastion lives', () => {
  const fire = (run, angle = -Math.PI / 2) => step(run, { type: 'burst', angle });
  // a point-blank burst would deal 5 without the bastions
  const shielded = bossBoard([], { player: { x: 4, y: 5, hp: 9, embers: 3 } });
  const wId = pieceOf(shielded, 'warden').id;
  const pv = previewBurst(shielded, -Math.PI / 2);
  assert.equal(pv.damage[wId], 1, 'the preview shows the cap');
  assert.deepEqual(pv.kills, []);
  const res = fire(shielded);
  assert.equal(pieceOf(res.run, 'warden').hp, 69);
  assert.ok(res.events.some((e) => e.t === 'shielded' && e.id === wId));
  // a strike is capped too (heavy_crown makes it 3)
  const strike = bossBoard([], { player: { x: 4, y: 4, hp: 9 }, boons: ['heavy_crown'] });
  const sr = step(strike, { type: 'move', x: 4, y: 3 });
  assert.equal(pieceOf(sr.run, 'warden').hp, PIECES.warden.hp - 1);
  assert.ok(sr.events.some((e) => e.t === 'shielded'));
  // a 1-damage hit is not "reduced": no shielded event
  const plain = bossBoard([], { player: { x: 4, y: 4, hp: 9 } });
  assert.ok(!step(plain, { type: 'move', x: 4, y: 3 }).events.some((e) => e.t === 'shielded'));
  // without bastions the damage goes through
  const open = makeRun({ floor: 13, pieces: [{ type: 'warden', x: 4, y: 3, cd: 3 }], player: { x: 4, y: 5, hp: 9 } });
  const openRes = fire(open);
  assert.ok(pieceOf(openRes.run, 'warden').hp <= PIECES.warden.hp - 2, `hp ${pieceOf(openRes.run, 'warden').hp}`);
  assert.ok(!openRes.events.some((e) => e.t === 'shielded'));
  assert.ok(previewBurst(open, -Math.PI / 2).damage[wId] >= 2);
  const openStrike = makeRun({ floor: 13, pieces: [{ type: 'warden', x: 4, y: 3, cd: 3 }], player: { x: 4, y: 4, hp: 9 }, boons: ['heavy_crown'] });
  assert.equal(pieceOf(step(openStrike, { type: 'move', x: 4, y: 3 }).run, 'warden').hp, PIECES.warden.hp - 3);
  // the kindle path (cinder ring) is capped as well
  const ring = bossBoard([], { player: { x: 4, y: 4, hp: 9 }, boons: ['cinder_ring'] });
  const rr = step(ring, { type: 'kindle' });
  assert.equal(pieceOf(rr.run, 'warden').hp, PIECES.warden.hp - 1);
  // regicide counts the warden as a boss but the cap still applies
  const reg = bossBoard([], { player: { x: 4, y: 4, hp: 9 }, boons: ['regicide', 'heavy_crown'] });
  assert.equal(pieceOf(step(reg, { type: 'move', x: 4, y: 3 }).run, 'warden').hp, PIECES.warden.hp - 1);
  const regOpen = makeRun({ floor: 13, pieces: [{ type: 'warden', x: 4, y: 3, cd: 3 }], player: { x: 4, y: 4, hp: 9 }, boons: ['regicide'] });
  assert.equal(pieceOf(step(regOpen, { type: 'move', x: 4, y: 3 }).run, 'warden').hp, PIECES.warden.hp - 2);
  // volatile damage obeys the same per-action budget (strike kills a pawn next to the warden)
  const vol = bossBoard([{ type: 'pawn', x: 5, y: 3, hp: 1 }], { player: { x: 5, y: 4, hp: 9 }, boons: ['volatile_dead'] });
  const vr = step(vol, { type: 'move', x: 5, y: 3 });
  assert.equal(pieceOf(vr.run, 'warden').hp, PIECES.warden.hp - 1);
});

test('warden phase transitions: 2 at 18 hp (pawn walls), 3 at 8 hp (cdMax 2); the regent is unchanged', () => {
  const mk = (hp) => {
    const run = bossBoard([], { player: { x: 4, y: 7, hp: 9 } });
    pieceOf(run, 'warden').hp = hp;
    run.board.bossPhase = 1;
    return run;
  };
  const p1 = step(mk(CONFIG.boss.wardenPhase2Hp + 1), { type: 'kindle' });
  assert.equal(p1.run.board.bossPhase, 1);
  assert.ok(!p1.events.some((e) => e.t === 'bossPhase'));
  const p2 = step(mk(CONFIG.boss.wardenPhase2Hp), { type: 'kindle' });
  assert.equal(p2.run.board.bossPhase, 2);
  assert.deepEqual(p2.events.filter((e) => e.t === 'bossPhase').map((e) => e.phase), [2]);
  assert.equal(pieceOf(p2.run, 'warden').cdMax, 2);
  const again = step(p2.run, { type: 'kindle' });
  assert.ok(!again.events.some((e) => e.t === 'bossPhase'), 'once');
  const p3 = step(mk(CONFIG.boss.wardenPhase3Hp), { type: 'kindle' });
  assert.equal(p3.run.board.bossPhase, 3);
  assert.deepEqual(p3.events.filter((e) => e.t === 'bossPhase').map((e) => e.phase), [2, 3]);
  assert.equal(pieceOf(p3.run, 'warden').cdMax, CONFIG.boss.wardenPhase3CdMax);
  assert.ok(pieceOf(p3.run, 'warden').cd <= CONFIG.boss.wardenPhase3CdMax);
  assert.ok(!p3.events.some((e) => e.t === 'hazardWarn'), 'the warden raises no lightning');
  // regent behaviour: lightning at phase 2, summons, no pawn walls
  const regent = makeRun({ floor: 13, pieces: [{ type: 'regent', x: 3, y: 0, cd: 3, hp: 12 }], player: { x: 4, y: 7, hp: 9 } });
  regent.board.bossPhase = 1;
  regent.board.summonIn = 4;
  const rr = step(regent, { type: 'kindle' });
  assert.equal(rr.run.board.bossPhase, 2);
  assert.ok(rr.events.some((e) => e.t === 'hazardWarn'));
  assert.equal(rr.run.board.hazards.length, 1);
});

test('warden phase 2: a telegraphed wall of pawns on row 2 every wallEvery turns', () => {
  let run = bossBoard([], { player: { x: 4, y: 7, hp: 99 } });
  pieceOf(run, 'warden').hp = CONFIG.boss.wardenPhase2Hp - 1;
  run.board.pieces = run.board.pieces.filter((p) => p.type !== 'pawn');
  const log = [];
  for (let i = 0; i < 9; i++) {
    const res = step(run, { type: 'kindle' });
    run = res.run;
    const inc = res.events.filter((e) => e.t === 'incoming');
    const spawns = res.events.filter((e) => e.t === 'spawn');
    log.push({ i, inc, spawns, incoming: run.board.incoming, more: run.board.incomingMore.length });
    for (const e of inc) assert.equal(e.y, 2), assert.equal(e.type, 'pawn');
    for (const e of spawns) { assert.equal(e.piece.y, 2); assert.equal(e.piece.type, 'pawn'); }
    if (run.phase !== 'floor') break;
  }
  const telegraph = log.filter((l) => l.inc.length);
  const spawned = log.filter((l) => l.spawns.length);
  assert.ok(telegraph.length >= 2 && spawned.length >= 2, JSON.stringify(log.map((l) => [l.i, l.inc.length, l.spawns.length])));
  assert.equal(telegraph[0].inc.length, CONFIG.boss.wallSize, 'a full wall is telegraphed');
  assert.deepEqual(telegraph[0].incoming && { x: telegraph[0].incoming.x, y: telegraph[0].incoming.y }, { x: telegraph[0].inc[0].x, y: telegraph[0].inc[0].y });
  assert.equal(telegraph[0].more, CONFIG.boss.wallSize - 1);
  // spawn lands one enemy phase after the telegraph, on exactly the telegraphed tiles; board.incoming cleared
  assert.equal(spawned[0].i, telegraph[0].i + 1);
  assert.deepEqual(spawned[0].spawns.map((e) => [e.piece.x, e.piece.y]).sort(), telegraph[0].inc.map((e) => [e.x, e.y]).sort());
  assert.equal(log[spawned[0].i].incoming, null);
  assert.equal(log[spawned[0].i].more, 0);
  // cadence: telegraph/spawn repeat every 3 turns
  assert.equal(telegraph[1].i - telegraph[0].i, CONFIG.boss.wallEvery);
  assert.equal(spawned[1].i - spawned[0].i, CONFIG.boss.wallEvery);
  // never telegraphs a tile that is occupied; partial walls when row 2 is crowded
  const crowded = bossBoard([], { player: { x: 4, y: 7, hp: 99 } });
  pieceOf(crowded, 'warden').hp = CONFIG.boss.wardenPhase2Hp - 1;
  crowded.board.pieces = crowded.board.pieces.filter((p) => p.type !== 'pawn');
  crowded.board.bossPhase = 2;
  crowded.board.summonIn = 2;
  let id = 100;
  for (let x = 0; x < 8; x++) if (x !== 3) crowded.board.pieces.push({ id: id++, type: 'bastion', x, y: 2, hp: 6, maxHp: 6, cd: 0, cdMax: 0, armorUsed: false });
  const c = step(crowded, { type: 'kindle' });
  assert.deepEqual(c.events.filter((e) => e.t === 'incoming').map((e) => [e.x, e.y]), [[3, 2]]);
  assert.equal(c.run.board.incomingMore.length, 0);
});

test('warden AI: keeps its distance, hugs bastions, steps twice in phase 3', () => {
  const ctxFor = (run, phase) => {
    run.board.bossPhase = phase;
    const piece = pieceOf(run, 'warden');
    return BEHAVIOURS.warden.chooseMove({
      board: run.board, piece, player: run.player, burdens: run.burdens,
      occupancy: new Map(run.board.pieces.filter((p) => p.id !== piece.id).map((p) => [`${p.x},${p.y}`, p])),
    });
  };
  const dist = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  const mk = () => makeRun({
    floor: 13, player: { x: 7, y: 7, hp: 9 },
    pieces: [{ type: 'warden', x: 1, y: 1, cd: 1 }, { type: 'bastion', x: 4, y: 1 }],
  });
  const one = ctxFor(mk(), 1);
  const two = ctxFor(mk(), 3);
  assert.ok(one && dist(one, { x: 1, y: 1 }) === 1, JSON.stringify(one));
  assert.ok(two && dist(two, { x: 1, y: 1 }) === 2, JSON.stringify(two));
  // never lands on a piece or the player; never closer than 2 to the player when it can help it
  const pinned = makeRun({
    floor: 13, player: { x: 4, y: 3, hp: 9 },
    pieces: [{ type: 'warden', x: 4, y: 2, cd: 1 }, { type: 'bastion', x: 1, y: 1 }],
  });
  for (const phase of [1, 3]) {
    const to = ctxFor(structuredClone(pinned), phase);
    assert.ok(to && dist(to, pinned.player) >= 2, `phase ${phase}: ${JSON.stringify(to)}`);
    assert.ok(!(to.x === 1 && to.y === 1) && !(to.x === 4 && to.y === 3));
  }
  // determinism + a boxed-in warden stays put
  assert.deepEqual(ctxFor(mk(), 3), ctxFor(mk(), 3));
  const boxed = makeRun({ floor: 13, player: { x: 7, y: 7 }, pieces: [{ type: 'warden', x: 0, y: 0, cd: 1 }, { type: 'bastion', x: 1, y: 0 }, { type: 'bastion', x: 0, y: 1 }, { type: 'bastion', x: 1, y: 1 }] });
  assert.equal(ctxFor(boxed, 3), null);
});

test('warden death clears the floor and wins; score, regicide and bossAlive treat it like the regent', () => {
  const run = makeRun({ floor: 13, pieces: [{ type: 'warden', x: 4, y: 3, cd: 3, hp: 1 }], player: { x: 4, y: 4, hp: 3 } });
  const res = step(run, { type: 'move', x: 4, y: 3 });
  assert.equal(res.run.phase, 'won');
  assert.ok(res.events.some((e) => e.t === 'victory'));
  assert.ok(res.events.some((e) => e.t === 'floorClear'));
  assert.equal(res.run.stats.killsByType.warden, 1);
  const sc = scoreRun(res.run);
  assert.equal(sc.breakdown.boss, CONFIG.score.boss);
  assert.equal(sc.breakdown.victory, CONFIG.score.victory);
  assert.equal(scoreRun({ ...res.run, phase: 'dead', stats: { ...res.run.stats, killsByType: { bastion: 2 } } }).breakdown.boss, 0);
  assert.equal(debugKillKing(makeRun({ floor: 13, pieces: [{ type: 'warden', x: 4, y: 3 }, { type: 'bastion', x: 1, y: 1 }] })).run.phase, 'won');
  // killing only the bastions does not end the floor
  const left = makeRun({ floor: 13, pieces: [{ type: 'warden', x: 4, y: 0, cd: 3 }, { type: 'bastion', x: 4, y: 6, hp: 1 }], player: { x: 4, y: 7 } });
  const b = step(left, { type: 'move', x: 4, y: 6 });
  assert.equal(b.run.phase, 'floor');
  assert.equal(b.run.stats.killsByType.bastion, 1);
});

test('warden values and CONFIG: spec numbers, tunable through setConfig', () => {
  // tuned numbers (see SPEC 21): the reach and shield cap stay as specified
  assert.equal(CONFIG.boss.wardenHp, CONFIG.pieces.warden.hp);
  assert.equal(CONFIG.boss.wardenReach, 3);
  assert.equal(CONFIG.boss.shieldCap, 1);
  assert.ok(CONFIG.boss.wardenPhase3Hp < CONFIG.boss.wardenPhase2Hp && CONFIG.boss.wardenPhase2Hp < CONFIG.boss.wardenHp);
  try {
    setConfig({ boss: { wardenReach: 2 } });
    const w = { id: 1, type: 'warden', x: 4, y: 3 };
    assert.ok(!attackTiles([w], w).some((t) => t.x === 4 && t.y === 6));
  } finally { resetConfig(); }
});

// ------------------------------------------------------------------------------------ 22 boons & burdens
test('v3 boons/burdens: metadata, rarity, category, values, base pool', () => {
  const want = {
    ember_tithe: ['rare', 'weapon', 'EMBER TITHE'], cinder_ring: ['rare', 'tactical', 'CINDER RING'],
    last_stand: ['common', 'weapon', 'LAST STAND'], executioner: ['common', 'royal', 'EXECUTIONER'],
  };
  for (const [id, [rarity, category, name]] of Object.entries(want)) {
    const b = BOONS[id];
    assert.deepEqual([b.id, b.icon, b.rarity, b.category, b.name, b.stack], [id, id, rarity, category, name, 1]);
    assert.ok(!b.unlock, 'in the base pool');
    assert.ok(Object.keys(b.values).length > 0);
    assert.ok(b.desc.length <= 38 && b.desc === b.desc.toUpperCase());
    assert.ok(newRun({ seed: 1 }).pool.includes(id));
  }
  for (const [id, name] of [['iron_pawns', 'PAWN MAIL'], ['watchful_king', 'WATCHFUL KING']]) {
    const b = BURDENS[id];
    assert.deepEqual([b.id, b.icon, b.rarity, b.category, b.name], [id, id, 'common', 'court', name]);
    assert.ok(Object.keys(b.values).length > 0 && b.desc.length <= 38);
  }
  const st = deriveStats(makeRun({ boons: ['ember_tithe', 'cinder_ring', 'last_stand', 'executioner'] }));
  assert.deepEqual([st.emberTithe, st.cinderRing, st.lastStand, st.executioner], [1, 1, 2, 1]);
  const base = deriveStats(makeRun({}));
  assert.deepEqual([base.emberTithe, base.cinderRing, base.lastStand, base.executioner], [0, 0, 0, 0]);
});

test('ember tithe: a burst that kills refunds 1 Ember once, capped at max; misses refund nothing', () => {
  const mk = (embers, boons = ['ember_tithe']) => makeRun({
    boons, pieces: [{ type: 'pawn', x: 4, y: 5, hp: 1, cd: 3 }, { type: 'pawn', x: 3, y: 5, hp: 1, cd: 3 }], player: { x: 4, y: 7, embers },
  });
  const kill = step(mk(3), { type: 'burst', angle: -Math.PI / 2 });
  assert.ok(kill.events.filter((e) => e.t === 'kill').length >= 1);
  assert.equal(kill.run.player.embers, 3, '3 - 1 + 1');
  const two = step(mk(2), { type: 'burst', angle: -Math.PI / 2 });
  assert.equal(two.run.player.embers, 2, 'refund once even when 2 pieces die');
  const none = step(mk(3), { type: 'burst', angle: Math.PI / 2 });
  assert.equal(none.run.player.embers, 2);
  const noBoon = step(mk(3, []), { type: 'burst', angle: -Math.PI / 2 });
  assert.equal(noBoon.run.player.embers, 2);
  const noKill = makeRun({ boons: ['ember_tithe'], pieces: [{ type: 'rook', x: 4, y: 5, cd: 3 }], player: { x: 4, y: 7, embers: 3 } });
  assert.equal(step(noKill, { type: 'burst', angle: -Math.PI / 2 }).run.player.embers, 2, 'damage without a kill refunds nothing');
});

test('cinder ring: kindle burns every adjacent enemy for 1 and can finish the king', () => {
  const run = makeRun({
    boons: ['cinder_ring'], player: { x: 4, y: 4 },
    pieces: [{ type: 'pawn', x: 3, y: 3, hp: 2 }, { type: 'knight', x: 4, y: 3, hp: 3 }, { type: 'pawn', x: 5, y: 5, hp: 1 }, { type: 'rook', x: 4, y: 2, hp: 4 }],
  });
  const res = step(run, { type: 'kindle' });
  const hp = (type, x) => res.run.board.pieces.find((p) => p.type === type && p.x === x);
  assert.equal(hp('pawn', 3).hp, 1);
  assert.equal(hp('knight', 4).hp, 2);
  assert.equal(hp('rook', 4).hp, 4, 'not adjacent');
  assert.equal(res.run.board.pieces.some((p) => p.type === 'pawn' && p.x === 5), false, 'the 1-hp pawn died');
  assert.ok(res.events.some((e) => e.t === 'kill' && e.cause === 'kindle'));
  const without = step(makeRun({ player: { x: 4, y: 4 }, pieces: [{ type: 'pawn', x: 3, y: 3, hp: 2 }] }), { type: 'kindle' });
  assert.equal(without.run.board.pieces.find((p) => p.type === 'pawn').hp, 2);
  const king = makeRun({ boons: ['cinder_ring'], player: { x: 4, y: 4 }, pieces: [{ type: 'king', x: 4, y: 3, hp: 1, cd: 4 }] });
  const win = step(king, { type: 'kindle' });
  assert.equal(win.run.phase, 'pact');
  assert.ok(win.events.some((e) => e.t === 'floorClear'));
});

test('last stand: +2 shards while at 1 HP only', () => {
  const rays = (hp) => previewBurst(makeRun({ boons: ['last_stand'], player: { hp } }), 0).rays.length;
  assert.equal(rays(3), 5);
  assert.equal(rays(2), 5);
  assert.equal(rays(1), 7);
  assert.equal(previewBurst(makeRun({ player: { hp: 1 } }), 0).rays.length, 5, 'needs the boon');
  assert.equal(deriveStats(makeRun({ boons: ['last_stand', 'wider_flare'], player: { hp: 1 } })).shards, 9);
});

test('executioner: strikes deal +1 against pieces at or below half HP', () => {
  const rook = (hp, boons = ['executioner']) => step(
    makeRun({ boons, pieces: [{ type: 'rook', x: 4, y: 6, hp, cd: 3 }], player: { x: 4, y: 7, hp: 9 } }),
    { type: 'move', x: 4, y: 6 },
  ).run.board.pieces.find((p) => p.type === 'rook');
  assert.equal(rook(4).hp, 3, 'full hp: 1 damage');
  assert.equal(rook(3).hp, 2, 'above half: 1 damage');
  assert.equal(rook(2), undefined, 'at half: 2 damage, the rook dies');
  assert.equal(rook(3, []).hp, 2);
  assert.equal(rook(2, []).hp, 1, 'without the boon: 1 damage');
  const ev = step(makeRun({ boons: ['executioner'], pieces: [{ type: 'rook', x: 4, y: 6, hp: 2, cd: 3 }], player: { x: 4, y: 7 } }), { type: 'move', x: 4, y: 6 })
    .events.find((e) => e.t === 'strike');
  assert.equal(ev.dmg, 2);
});

test('pawn mail and watchful king burdens', () => {
  const run = makeRun({ burdens: ['iron_pawns'], pieces: [{ type: 'pawn', x: 1, y: 1 }, { type: 'knight', x: 2, y: 1 }] });
  assert.equal(pieceOf(run, 'pawn').maxHp, 3);
  assert.equal(pieceOf(run, 'pawn').hp, 3);
  assert.equal(pieceOf(run, 'knight').maxHp, 3, 'only pawns');
  const plain = makeRun({ pieces: [{ type: 'pawn', x: 1, y: 1 }] });
  assert.equal(pieceOf(plain, 'pawn').maxHp, 2);
  // generated floors honour both burdens
  const gen = newRun({ seed: 4 });
  gen.burdens.push('iron_pawns', 'watchful_king');
  const floor = newRunAtFloor({ seed: 4, floor: 1 });
  assert.ok(floor);
  let g = gen;
  g.floor = 4; g.phase = 'pact'; g.board.pieces = []; g.offer = [{ boon: 'salvage', burden: 'fog' }];
  g = step(g, { type: 'choosePact', index: 0 }).run;
  assert.equal(g.phase, 'floor');
  for (const p of g.board.pieces.filter((q) => q.type === 'pawn')) assert.equal(p.maxHp, 3);
  const king = g.board.pieces.find((p) => p.type === 'king');
  assert.equal(king.cdMax, PIECES.king.cdMax - 1);
  // min 1
  setConfig({ pieces: { king: { cdMax: 1 } } });
  try {
    const w = makeRun({ burdens: ['watchful_king'], pieces: [] });
    assert.equal(pieceOf(w, 'king').cdMax, 1);
  } finally { resetConfig(); }
  // a promoted pawn becomes a queen with queen hp, not pawn mail
  const promo = makeRun({ burdens: ['iron_pawns'], pieces: [{ type: 'pawn', x: 2, y: 6, cd: 1 }], player: { x: 5, y: 4 } });
  const q = step(promo, { type: 'kindle' }).run.board.pieces.find((p) => p.id === 1);
  assert.equal(q.type, 'queen');
  assert.equal(q.maxHp, 5);
});

// ------------------------------------------------------------------------------------ compatibility
test('older saves load and keep playing: v3 fields are filled idempotently', () => {
  const run = newRun({ seed: 31 });
  const v2 = JSON.parse(serializeRun(run));
  for (const k of ['mode', 'seenCrossroads', 'crossroads', 'boss', 'unlocked']) delete v2[k];
  delete v2.board.incomingMore;
  const back = deserializeRun(JSON.stringify(v2));
  assert.equal(back.mode, 'normal');
  assert.deepEqual(back.seenCrossroads, []);
  assert.equal(back.crossroads, null);
  assert.equal(back.boss, null);
  assert.deepEqual(back.unlocked, []);
  assert.deepEqual(back.board.incomingMore, []);
  assert.deepEqual(deserializeRun(serializeRun(back)), back, 'idempotent');
  const next = step(back, { type: 'kindle' });
  assert.ok(next.events.length > 0);
  // an old boss-floor save knows its boss; an old pool with the regicide boon implies the victory unlock
  const boss = JSON.parse(serializeRun(newRunAtFloor({ seed: 3, floor: 13 })));
  for (const k of ['mode', 'seenCrossroads', 'crossroads', 'boss', 'unlocked']) delete boss[k];
  assert.equal(deserializeRun(JSON.stringify(boss)).boss, 'regent');
  const warden = JSON.parse(serializeRun(newRunAtFloor({ seed: 3, floor: 13 })));
  delete warden.boss;
  warden.board.pieces[0].type = 'warden';
  assert.equal(deserializeRun(JSON.stringify(warden)).boss, 'warden');
  const veteran = JSON.parse(serializeRun(newRun({ seed: 2, unlocked: ALL })));
  delete veteran.unlocked;
  assert.deepEqual(deserializeRun(JSON.stringify(veteran)).unlocked.sort(), [...ALL].sort());
  assert.equal(deserializeRun(JSON.stringify({ ...v2, mode: 'weird' })).mode, 'normal');
  assert.equal(deserializeRun('{"version":2}'), null);
  // meta without dailies
  const oldMeta = { version: 1, runs: 2, wins: 1, bestFloor: 7, totalKills: 9, unlocked: ['floor5'], maxAscension: 1, bestByAscension: { 0: 7 } };
  assert.deepEqual(normalizeMeta(oldMeta).dailies, []);
  assert.deepEqual(normalizeMeta(normalizeMeta(oldMeta)), normalizeMeta(oldMeta));
  assert.equal(applyRunResult(oldMeta, newRun({ seed: 1 })).meta.runs, 3);
});

test('hourglass, searing and blood oath never give a bastion a cooldown', () => {
  const hg = bossBoard([], { boons: ['hourglass'], player: { x: 4, y: 7, hp: 9 } });
  for (const p of step(hg, { type: 'kindle' }).run.board.pieces.filter((q) => q.type === 'bastion')) assert.equal(p.cd, 0);
  const sear = bossBoard([], { boons: ['searing'], player: { x: 1, y: 4, hp: 9 }, burdens: ['vengeance'] });
  const res = step(sear, { type: 'burst', angle: -Math.PI / 2 });
  assert.ok(res.events.some((e) => e.t === 'damage'));
  for (const p of res.run.board.pieces.filter((q) => q.type === 'bastion')) assert.equal(p.cd, 0);
  const ven = makeRun({ burdens: ['vengeance'], player: { x: 4, y: 7 }, pieces: [{ type: 'pawn', x: 0, y: 5, hp: 1, cd: 3 }, { type: 'bastion', x: 0, y: 4 }, { type: 'warden', x: 6, y: 0, cd: 3 }] });
  const vr = step(ven, { type: 'burst', angle: Math.atan2(-2, -4) });
  for (const p of vr.run.board.pieces.filter((q) => q.type === 'bastion')) assert.equal(p.cd, 0);
});
