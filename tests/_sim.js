import assert from 'node:assert/strict';
import { newRun, step, legalMoves, previewBurst, previewAction, deriveStats } from '../src/rules/index.js';
import { testRng } from './_helpers.js';

export const FLOOR_CAP = 300;

export function checkInvariants(run, tag) {
  const st = deriveStats(run);
  assert.ok(run.player.hp <= st.maxHp, `${tag} hp ${run.player.hp} > ${st.maxHp}`);
  assert.ok(run.player.embers >= 0 && run.player.embers <= st.maxEmbers, `${tag} embers ${run.player.embers}`);
  assert.ok(run.player.x >= 0 && run.player.x < 8 && run.player.y >= 0 && run.player.y < 8, `${tag} player off board`);
  const seen = new Set([`${run.player.x},${run.player.y}`]);
  for (const p of run.board.pieces) {
    assert.ok(p.x >= 0 && p.x < 8 && p.y >= 0 && p.y < 8, `${tag} piece off board`);
    const k = `${p.x},${p.y}`;
    assert.ok(!seen.has(k), `${tag} overlap at ${k}`);
    seen.add(k);
    assert.ok(p.hp > 0 && p.hp <= p.maxHp + 0, `${tag} piece hp ${p.hp}/${p.maxHp}`);
    assert.ok(p.cd >= 1 && p.cd <= p.cdMax + 1, `${tag} cd ${p.cd}`);
  }
  if (run.phase === 'floor') assert.ok(run.board.pieces.some((p) => p.type === 'king' || p.type === 'regent'), `${tag} no king`);
}

export function randomBot(run, rnd) {
  const opts = legalMoves(run).map((m) => ({ type: 'move', x: m.x, y: m.y }));
  opts.push({ type: 'kindle' });
  if (run.player.embers > 0) for (let i = 0; i < 3; i++) opts.push({ type: 'burst', angle: rnd() * Math.PI * 2 });
  return opts[rnd.int(opts.length)];
}

const cheb = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

export function greedyBot(run) {
  const king = run.board.pieces.find((p) => p.type === 'king' || p.type === 'regent');
  const byId = new Map(run.board.pieces.map((p) => [p.id, p]));
  const late = run.board.turn > 40; // anti-stall: after a while only the king matters
  const weight = (p) => (p.type === 'king' || p.type === 'regent' ? 12 : late ? 0 : { pawn: 2, knight: 4, bishop: 4, rook: 6, queen: 10 }[p.type]);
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

export function play(seed, bot, { ascension = 0, tag }) {
  const rnd = testRng(seed * 977 + 13);
  let run = newRun({ seed, ascension });
  let floorTurns = 0;
  let lastFloor = 1;
  let capped = false;
  let guard = 0;
  while (run.phase !== 'dead' && run.phase !== 'won') {
    assert.ok(++guard < 20000, `${tag} runaway`);
    let action;
    if (run.phase === 'pact') action = { type: 'choosePact', index: rnd.int(3) };
    else if (run.phase === 'sanctuary') action = rnd.int(3) === 0 ? { type: 'sanctuary', choice: 'heal' } : { type: 'sanctuary', choice: 'boon', index: rnd.int(2) };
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

