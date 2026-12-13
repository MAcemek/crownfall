import assert from 'node:assert/strict';
import { newRun, step, legalMoves, previewBurst, previewAction, deriveStats, CONFIG } from '../src/rules/index.js';
import { testRng } from './_helpers.js';

export const FLOOR_CAP = 300;

const isBossPiece = (p) => p.type === 'king' || p.type === 'regent' || p.type === 'warden';

export function checkInvariants(run, tag) {
  const st = deriveStats(run);
  assert.ok(run.player.hp <= st.maxHp, `${tag} hp ${run.player.hp} > ${st.maxHp}`);
  assert.ok(run.player.embers >= 0 && run.player.embers <= st.maxEmbers + st.brazier + CONFIG.crossroads.emberWell, `${tag} embers ${run.player.embers}`);
  assert.ok(run.player.x >= 0 && run.player.x < 8 && run.player.y >= 0 && run.player.y < 8, `${tag} player off board`);
  const seen = new Set([`${run.player.x},${run.player.y}`]);
  for (const p of run.board.pieces) {
    assert.ok(p.x >= 0 && p.x < 8 && p.y >= 0 && p.y < 8, `${tag} piece off board`);
    const k = `${p.x},${p.y}`;
    assert.ok(!seen.has(k), `${tag} overlap at ${k}`);
    seen.add(k);
    assert.ok(p.hp > 0 && p.hp <= p.maxHp + 0, `${tag} piece hp ${p.hp}/${p.maxHp}`);
    if (p.type === 'bastion') assert.equal(p.cd, 0, `${tag} bastion cd`);
    else assert.ok(p.cd >= 1 && p.cd <= p.cdMax + 1, `${tag} cd ${p.cd}`);
  }
  if (run.phase === 'floor') assert.ok(run.board.pieces.some(isBossPiece), `${tag} no king`);
}

export function randomBot(run, rnd) {
  const opts = legalMoves(run).map((m) => ({ type: 'move', x: m.x, y: m.y }));
  opts.push({ type: 'kindle' });
  if (run.player.embers > 0) for (let i = 0; i < 3; i++) opts.push({ type: 'burst', angle: rnd() * Math.PI * 2 });
  return opts[rnd.int(opts.length)];
}

const cheb = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

export function greedyBot(run) {
  const king = run.board.pieces.find(isBossPiece);
  const byId = new Map(run.board.pieces.map((p) => [p.id, p]));
  const late = run.board.turn > 40; // anti-stall: after a while only the king matters (and the bastions shielding the warden)
  const weight = (p) => (isBossPiece(p) ? 12 : p.type === 'bastion' ? 8 : late ? 0 : { pawn: 2, knight: 4, bishop: 4, rook: 6, queen: 10 }[p.type]);
  let best = null;
  let bestScore = -Infinity;
  const consider = (action, score) => {
    const pa = previewAction(run, action);
    if (pa.dies) score -= 1e7;
    score -= pa.hurt * 300;
    if (score > bestScore) { bestScore = score; best = action; }
  };
  for (const m of legalMoves(run)) {
    let s = -2 * cheb(m, king);
    if (m.strike) {
      const t = byId.get(run.board.pieces.find((p) => p.x === m.x && p.y === m.y).id);
      const dmg = deriveStats(run).strikeDmg;
      s += Math.min(dmg, t.hp) * weight(t) * 10 + (dmg >= t.hp ? 50 * weight(t) : 0);
      if (t === king && dmg >= t.hp) s += 1e6;
    }
    consider({ type: 'move', x: m.x, y: m.y }, s);
  }
  consider({ type: 'kindle' }, run.player.embers === 0 ? 5 : -100);
  if (run.player.embers > 0) {
    for (let i = 0; i < 24; i++) {
      const angle = (i / 24) * Math.PI * 2;
      const pv = previewBurst(run, angle);
      let s = 0;
      for (const [id, d] of Object.entries(pv.damage)) {
        const p = byId.get(Number(id));
        s += Math.min(d, p.hp) * weight(p) * 10;
      }
      for (const id of pv.kills) {
        s += 50 * weight(byId.get(id));
        if (byId.get(id) === king) s += 1e6;
      }
      consider({ type: 'burst', angle }, s > 0 ? s - 8 : -1000);
    }
  }
  return best;
}

// ---- pact policy ---------------------------------------------------------------------------
const BOON_VALUE = {
  wider_flare: 8, deep_coals: 6, long_ember: 5, iron_crown: 9, bellows: 4, piercing: 6, ricochet: 3, searing: 5,
  ember_harvest: 5, ward_of_ash: 6, heavy_crown: 6, focused_flare: 2, vampiric_crown: 4, first_light: 6,
  momentum: 4, salvage: 4, knights_gait: 7, volatile_dead: 6, regicide: 6, hourglass: 4, ember_core: 7,
  ember_spring: 6, brazier: 5, royal_stride: 7, omen: 3, tribute: 3, second_thoughts: 2,
  ember_tithe: 4, cinder_ring: 3, last_stand: 3, executioner: 4,
};
const BURDEN_COST = {
  rally: 3, swift_knights: 3, extra_rook: 4, extra_bishop: 3, fortified_king: 2, early_promotion: 2, fog: 0,
  vengeance: 2, plated: 3, bodyguards: 1, reinforcements: 3, knight_errant: 3, zealous_pawns: 4, heavy_blows: 3,
  dimmed: 5, no_rest: 4, iron_pawns: 2, watchful_king: 2,
};
const boonScore = (run, id) => (BOON_VALUE[id] ?? 3) * Math.pow(0.7, run.boons.filter((b) => b === id).length);
const REROLL_BELOW = 3;

// mode 'random': uniformly random picks (as v1). mode 'smart': value-based picks, rerolls weak offers,
// heals at sanctuaries when hurt.
export function pickPactAction(run, rnd, mode = 'smart') {
  // crossroads: first option if it is enabled, else the free last one
  if (run.phase === 'crossroads') {
    const opts = run.crossroads.options;
    return { type: 'crossroads', choice: opts[0].enabled ? 0 : opts.length - 1 };
  }
  if (run.phase === 'pact') {
    if (mode === 'random') return { type: 'choosePact', index: rnd.int(run.offer.length) };
    let best = 0;
    let bestS = -Infinity;
    run.offer.forEach((o, i) => {
      const s = boonScore(run, o.boon) - (BURDEN_COST[o.burden] ?? 3);
      if (s > bestS) { bestS = s; best = i; }
    });
    if (run.rerolls > 0 && bestS < REROLL_BELOW) return { type: 'reroll' };
    return { type: 'choosePact', index: best };
  }
  // sanctuary
  if (mode === 'random') {
    return rnd.int(3) === 0 ? { type: 'sanctuary', choice: 'heal' } : { type: 'sanctuary', choice: 'boon', index: rnd.int(2) };
  }
  const maxHp = deriveStats(run).maxHp;
  if (run.player.hp < maxHp) return { type: 'sanctuary', choice: 'heal' };
  const scores = run.offer.boons.map((id) => boonScore(run, id));
  return { type: 'sanctuary', choice: 'boon', index: scores[1] > scores[0] ? 1 : 0 };
}

export function play(seed, bot, { ascension = 0, tag, mode = 'smart', unlocked = [] }) {
  const rnd = testRng(seed * 977 + 13);
  let run = newRun({ seed, ascension, unlocked });
  let floorTurns = 0;
  let lastFloor = 1;
  let capped = false;
  let guard = 0;
  while (run.phase !== 'dead' && run.phase !== 'won') {
    assert.ok(++guard < 20000, `${tag} runaway`);
    let action;
    if (run.phase === 'pact' || run.phase === 'sanctuary' || run.phase === 'crossroads') action = pickPactAction(run, rnd, mode);
    else action = bot(run, rnd);
    const res = step(run, action);
    assert.notEqual(res.run, run, `${tag} bot produced invalid action ${JSON.stringify(action)}`);
    run = res.run;
    checkInvariants(run, `${tag} seed ${seed}`);
    if (run.floor !== lastFloor) { lastFloor = run.floor; floorTurns = 0; }
    if (run.phase === 'floor') floorTurns++;
    if (floorTurns > FLOOR_CAP) { capped = true; break; }
  }
  return { run, capped };
}

