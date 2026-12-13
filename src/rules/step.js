// @ts-check
// Turn resolution (SPEC sections 4-5, 7-8, 15-16).
import { key, cheb, occupancy, KING_OFFSETS, KNIGHT_OFFSETS, ORTHOS } from './board.js';
import { attackTiles, cdMaxFor, maxHpFor } from './pieces.js';
import { chooseMove } from './ai.js';
import { computeBurst } from './burst.js';
import { deriveStats, makePactOffer, makeSanctuaryOffer, makeCrossroads, applyCrossroads, BOONS, BURDENS } from './pacts.js';
import { CONFIG } from './config.js';
import { generateFloor, reinforceInterval, reinforceType } from './floors.js';
import { rngInt, rngShuffle } from './rng.js';

// ---------------------------------------------------------------- legality
/** @param {any} run @returns {import('../types.js').LegalMove[]} */
export function legalMoves(run) {
  if (!run || run.phase !== 'floor') return [];
  const st = deriveStats(run);
  const occ = occupancy(run.board.pieces);
  const { x, y } = run.player;
  /** @type {import('../types.js').LegalMove[]} */
  const out = [];
  const add = (dx, dy, knight, stride = false) => {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx > 7 || ny > 7) return;
    out.push({ x: nx, y: ny, strike: occ.has(key(nx, ny)), knight, stride });
  };
  for (const [dx, dy] of KING_OFFSETS) add(dx, dy, false);
  if (st.knightsGait) for (const [dx, dy] of KNIGHT_OFFSETS) add(dx, dy, true);
  if (st.royalStride) {
    // exactly N squares orthogonally; every square in between must be empty, the target may be an enemy
    const n = BOONS.royal_stride.values.distance;
    for (const [dx, dy] of ORTHOS) {
      let clear = true;
      for (let i = 1; i < n; i++) if (occ.has(key(x + dx * i, y + dy * i))) clear = false;
      if (clear) add(dx * n, dy * n, false, true);
    }
  }
  out.sort((a, b) => a.y - b.y || a.x - b.x);
  return out;
}

/** @param {any} run @param {any} action */
export function validateAction(run, action) {
  try {
    if (!run || !action || typeof action !== 'object') return false;
    switch (action.type) {
      case 'move':
        return run.phase === 'floor' && Number.isInteger(action.x) && Number.isInteger(action.y) &&
          legalMoves(run).some((m) => m.x === action.x && m.y === action.y);
      case 'burst':
        return run.phase === 'floor' && typeof action.angle === 'number' && Number.isFinite(action.angle) &&
          run.player.embers >= 1;
      case 'kindle':
        return run.phase === 'floor';
      case 'reroll':
        return run.phase === 'pact' && Array.isArray(run.offer) && (run.rerolls | 0) > 0;
      case 'choosePact':
        return run.phase === 'pact' && Array.isArray(run.offer) && Number.isInteger(action.index) &&
          action.index >= 0 && action.index < run.offer.length;
      case 'crossroads':
        return run.phase === 'crossroads' && !!run.crossroads && Array.isArray(run.crossroads.options) &&
          Number.isInteger(action.choice) && action.choice >= 0 && action.choice < run.crossroads.options.length &&
          !!run.crossroads.options[action.choice].enabled;
      case 'sanctuary':
        if (run.phase !== 'sanctuary' || !run.offer || !Array.isArray(run.offer.boons)) return false;
        if (action.choice === 'heal') return true;
        return action.choice === 'boon' && Number.isInteger(action.index) &&
          action.index >= 0 && action.index < run.offer.boons.length;
      default:
        return false;
    }
  } catch (e) {
    return false;
  }
}

// ---------------------------------------------------------------- helpers
/** @param {any} r */
function gainEmbers(r, n, st) {
  const p = r.player;
  if (p.embers >= st.maxEmbers) return 0; // over-max (brazier) is never reduced, never grown
  const before = p.embers;
  p.embers = Math.min(st.maxEmbers, p.embers + n);
  return p.embers - before;
}

function hurtPlayer(r, amount, events) {
  const p = r.player;
  if (p.ward) {
    p.ward = false;
    events.push({ t: 'playerHurt', amount, hp: p.hp, blocked: true });
    return;
  }
  p.hp -= amount;
  r.stats.damageTaken += amount;
  events.push({ t: 'playerHurt', amount, hp: p.hp, blocked: false });
}

function healPlayer(r, amount, events) {
  const max = deriveStats(r).maxHp;
  const hp = Math.min(max, r.player.hp + amount);
  const got = hp - r.player.hp;
  r.player.hp = hp;
  if (got > 0) events.push({ t: 'heal', amount: got, hp });
  return got;
}

// Gilded Warden shield (SPEC 21): while a bastion stood at the start of the player's action, the warden takes at
// most CONFIG.boss.shieldCap damage from that action in total. Set by playerTurn, cleared when it ends.
/** @type {{ left: number } | null} */
let shield = null;

function applyShield(piece, amount, events) {
  if (!shield || piece.type !== 'warden') return amount;
  const allowed = Math.min(amount, shield.left);
  if (allowed < amount) events.push({ t: 'shielded', id: piece.id });
  shield.left -= allowed;
  return allowed;
}

const shieldUp = (r) => r.board.pieces.some((p) => p.type === 'bastion') && r.board.pieces.some((p) => p.type === 'warden');

function removePiece(r, piece) {
  const i = r.board.pieces.indexOf(piece);
  if (i >= 0) r.board.pieces.splice(i, 1);
}

// Shared kill bookkeeping (no chain logic).
function registerKill(r, piece, events, cause) {
  removePiece(r, piece);
  events.push({ t: 'kill', id: piece.id, type: piece.type, x: piece.x, y: piece.y, cause });
  r.stats.kills++;
  const byType = r.stats.killsByType || (r.stats.killsByType = {});
  byType[piece.type] = (byType[piece.type] || 0) + 1;
  const st = deriveStats(r);
  if (st.emberHarvest) {
    gainEmbers(r, BOONS.ember_harvest.values.embers, st);
    events.push({ t: 'ember', embers: r.player.embers });
  }
  if (r.burdens.includes('vengeance')) {
    let best = null;
    let bd = Infinity;
    for (const o of r.board.pieces.slice().sort((a, b) => a.id - b.id)) {
      if (o.type === 'bastion') continue; // statues have no cooldown to hasten
      const d = cheb(o, piece);
      if (d < bd) { bd = d; best = o; }
    }
    if (best) {
      best.cd = Math.max(1, best.cd - BURDENS.vengeance.values.cd);
      events.push({ t: 'stun', id: best.id, cd: best.cd });
    }
  }
}

function killPiece(r, piece, events, cause) {
  registerKill(r, piece, events, cause);
  if (!r.boons.includes('volatile_dead')) return;
  const queue = [piece];
  const touched = new Set([piece.id]);
  while (queue.length) {
    const dead = queue.shift();
    const near = r.board.pieces
      .filter((p) => !touched.has(p.id) && cheb(p, dead) === 1)
      .sort((a, b) => a.id - b.id);
    for (const n of near) {
      touched.add(n.id);
      const vd = applyShield(n, BOONS.volatile_dead.values.damage, events);
      if (vd <= 0) continue;
      n.hp -= vd;
      events.push({ t: 'damage', id: n.id, amount: vd, hp: Math.max(0, n.hp) });
      if (n.hp <= 0) {
        registerKill(r, n, events, 'volatile');
        queue.push(n);
      }
    }
  }
}

function damagePiece(r, piece, amount, events, cause) {
  amount = applyShield(piece, amount, events);
  if (amount <= 0) return false;
  piece.hp -= amount;
  events.push({ t: 'damage', id: piece.id, amount, hp: Math.max(0, piece.hp) });
  if (piece.hp <= 0) {
    killPiece(r, piece, events, cause);
    return true;
  }
  return false;
}

const isBoss = (p) => p.type === 'king' || p.type === 'regent' || p.type === 'warden';
const bossAlive = (r) => r.board.pieces.some(isBoss);

// ---------------------------------------------------------------- floor flow
function clearFloor(r, events) {
  events.push({ t: 'floorClear', floor: r.floor });
  r.board.pieces = [];
  r.board.hazards = [];
  r.board.incoming = null;
  r.board.incomingMore = [];
  r.stats.floorsCleared++;
  (r.stats.floorTurns || (r.stats.floorTurns = [])).push(r.board.turn + 1);
  const st = deriveStats(r);
  healPlayer(r, CONFIG.floors.clearHeal + (st.salvage ? BOONS.salvage.values.heal : 0), events);
  r.rerolls = 0;
  if (r.floor >= CONFIG.floors.bossFloor || r.mode === 'tutorial') {
    r.phase = 'won';
    r.offer = null;
    events.push({ t: 'victory' });
  } else if (CONFIG.floors.sanctuaryFloors.includes(r.floor)) {
    r.phase = 'sanctuary';
    r.offer = makeSanctuaryOffer(r);
  } else {
    r.phase = 'pact';
    r.offer = makePactOffer(r);
  }
}

function advanceFloor(r, events) {
  r.floor += 1;
  r.offer = null;
  generateFloor(r);
  const st = deriveStats(r);
  r.player.x = CONFIG.floors.startX;
  r.player.y = CONFIG.floors.startY;
  r.player.embers = st.startEmbers;
  r.player.springIn = st.emberSpring;
  r.rerolls = 0;
  r.player.ward = st.firstLight;
  r.player.movedLastTurn = false;
  r.player.hp = Math.min(r.player.hp, st.maxHp);
  r.stats.strikeHealUsedThisFloor = false;
  r.phase = 'floor';
  events.push({ t: 'newFloor', floor: r.floor });
}

// ---------------------------------------------------------------- player actions
function moveEvent(from, to) {
  const e = { t: 'playerMove', from, to };
  const dx = Math.abs(to.x - from.x);
  const dy = Math.abs(to.y - from.y);
  if ((dx === 0 && dy === 2) || (dx === 2 && dy === 0)) e.stride = true;
  return e;
}

function doMove(r, a, events) {
  const p = r.player;
  const st = deriveStats(r);
  const from = { x: p.x, y: p.y };
  const to = { x: a.x, y: a.y };
  const target = r.board.pieces.find((q) => q.x === a.x && q.y === a.y);
  p.movedLastTurn = true;
  if (target) {
    let dmg = st.strikeDmg;
    if (st.regicide && isBoss(target)) dmg *= BOONS.regicide.values.mult;
    if (st.executioner && target.hp * 2 <= target.maxHp) dmg += st.executioner;
    events.push({ t: 'strike', id: target.id, from, to, dmg });
    const killed = damagePiece(r, target, dmg, events, 'strike');
    if (killed) {
      p.x = to.x;
      p.y = to.y;
      events.push(moveEvent(from, to));
      if (st.vampiric && !r.stats.strikeHealUsedThisFloor && p.hp < st.maxHp) {
        r.stats.strikeHealUsedThisFloor = true;
        healPlayer(r, BOONS.vampiric_crown.values.heal, events);
      }
    }
  } else {
    p.x = to.x;
    p.y = to.y;
    events.push(moveEvent(from, to));
  }
}

function doBurst(r, a, events) {
  const p = r.player;
  const st = deriveStats(r);
  const res = computeBurst(r, a.angle);
  p.embers -= 1;
  p.movedLastTurn = false;
  events.push({
    t: 'burst', angle: a.angle,
    rays: res.rays.map((ray) => ({ pts: ray.pts, hits: ray.hits.slice() })),
  });
  events.push({ t: 'ember', embers: p.embers });
  const killsBefore = r.stats.kills;
  for (const id of res.hitIds) {
    const piece = r.board.pieces.find((q) => q.id === id);
    if (!piece) continue; // already removed by a volatile chain
    if (res.armored.includes(id)) events.push({ t: 'armor', id });
    if (res.shielded.includes(id)) events.push({ t: 'shielded', id });
    const dmg = res.damage[id] || 0;
    if (dmg > 0) damagePiece(r, piece, dmg, events, 'burst');
  }
  if (st.emberTithe && r.stats.kills > killsBefore && gainEmbers(r, st.emberTithe, st) > 0) {
    events.push({ t: 'ember', embers: p.embers });
  }
  if (st.searing) {
    for (const id of res.hitIds) {
      const piece = r.board.pieces.find((q) => q.id === id);
      if (!piece || piece.type === 'bastion') continue;
      piece.cd = Math.min(piece.cdMax + 1, piece.cd + BOONS.searing.values.delay);
      events.push({ t: 'stun', id, cd: piece.cd });
    }
  }
}

function doKindle(r, events) {
  const p = r.player;
  const st = deriveStats(r);
  const before = p.embers;
  gainEmbers(r, st.kindleAmount, st);
  if (st.wardOfAsh) p.ward = true;
  p.movedLastTurn = false;
  r.stats.kindles++;
  events.push({ t: 'kindle', amount: p.embers - before, embers: p.embers, ward: p.ward });
  if (st.cinderRing) {
    const near = r.board.pieces.filter((q) => cheb(q, p) === 1).sort((a, b) => a.id - b.id);
    for (const q of near) {
      if (r.board.pieces.includes(q)) damagePiece(r, q, st.cinderRing, events, 'kindle');
    }
  }
  if (st.hourglass) {
    for (const q of r.board.pieces.slice().sort((a, b) => a.id - b.id)) {
      if (q.type === 'bastion') continue;
      const cd = Math.min(q.cdMax + 1, q.cd + BOONS.hourglass.values.delay);
      if (cd !== q.cd) {
        q.cd = cd;
        events.push({ t: 'stun', id: q.id, cd });
      }
    }
  }
}

// ---------------------------------------------------------------- enemy phase
function spawnAt(r, x, y, events, type) {
  const b = r.board;
  const cdMax = cdMaxFor(type, r.burdens);
  const maxHp = maxHpFor(type, r.burdens);
  const piece = { id: b.nextId++, type, x, y, hp: maxHp, maxHp, cd: cdMax + CONFIG.floors.reinforce.spawnCdBonus, cdMax, armorUsed: false };
  b.pieces.push(piece);
  events.push({ t: 'spawn', piece: structuredClone(piece) });
  return true;
}

function spawnPiece(r, tiles, events, type = 'pawn') {
  if (!tiles.length) return false;
  const [x, y] = tiles[rngInt(r, tiles.length)];
  return spawnAt(r, x, y, events, type);
}

// Telegraph: choose the reinforcement tile one enemy phase ahead (row 0-1, empty, preferably not
// attacking the player's current tile).
function chooseIncoming(r, events) {
  const b = r.board;
  const type = reinforceType(r);
  const tiles = emptyTiles(r, [0, 1]);
  if (!tiles.length) return;
  const pl = r.player;
  const safe = tiles.filter(([x, y]) => {
    const ghost = { id: -1, type, x, y };
    return !attackTiles([...b.pieces, ghost], ghost).some((t) => t.x === pl.x && t.y === pl.y);
  });
  const pool = safe.length ? safe : tiles;
  const [x, y] = pool[rngInt(r, pool.length)];
  b.incoming = { x, y, type };
  events.push({ t: 'incoming', x, y, type });
}

// Nearest empty tile in the top half (rows 0-3) to (x, y); ties by y then x.
function nearestFree(r, x, y) {
  const best = emptyTiles(r, [0, 1, 2, 3])
    .map(([tx, ty]) => ({ tx, ty, d: Math.max(Math.abs(tx - x), Math.abs(ty - y)) * 100 + Math.abs(tx - x) + Math.abs(ty - y) }))
    .sort((a, c) => a.d - c.d || a.ty - c.ty || a.tx - c.tx)[0];
  return best ? [best.tx, best.ty] : null;
}

function reinforce(r, events) {
  const b = r.board;
  b.reinforceIn -= 1;
  if (b.reinforceIn > 1) return;
  if (b.reinforceIn === 1) {
    if (!b.incoming) {
      chooseIncoming(r, events);
      if (!b.incoming) b.reinforceIn = CONFIG.floors.reinforce.retryIn;
    }
    return;
  }
  const inc = b.incoming;
  b.incoming = null;
  if (!inc) { b.reinforceIn = CONFIG.floors.reinforce.retryIn; return; }
  /** @type {number[] | null} */
  let at = [inc.x, inc.y];
  if (!emptyTiles(r, [inc.y]).some(([tx]) => tx === inc.x)) at = nearestFree(r, inc.x, inc.y);
  b.reinforceIn = at && spawnAt(r, at[0], at[1], events, inc.type) ? reinforceInterval(r) : CONFIG.floors.reinforce.retryIn;
}

function emptyTiles(r, rows) {
  const occ = occupancy(r.board.pieces);
  const out = [];
  for (const y of rows) for (let x = 0; x < 8; x++) {
    if (occ.has(key(x, y))) continue;
    if (r.player.x === x && r.player.y === y) continue;
    out.push([x, y]);
  }
  return out;
}

// The Gilded Warden (SPEC 21): phase 2 raises pawn walls on row 2 (telegraphed via board.incoming, extra tiles in
// board.incomingMore), phase 3 hastens it. Its AI lives in ai.js.
function wardenLogic(r, events) {
  const b = r.board;
  const w = b.pieces.find((p) => p.type === 'warden');
  if (!w) return;
  const B = CONFIG.boss;
  if (b.bossPhase < 2 && w.hp <= B.wardenPhase2Hp) {
    b.bossPhase = 2;
    b.summonIn = B.wallEvery;
    events.push({ t: 'bossPhase', phase: 2 });
  }
  if (b.bossPhase < 3 && w.hp <= B.wardenPhase3Hp) {
    b.bossPhase = 3;
    w.cdMax = B.wardenPhase3CdMax;
    w.cd = Math.min(w.cd, B.wardenPhase3CdMax);
    events.push({ t: 'bossPhase', phase: 3 });
  }
  if (b.bossPhase < 2) return;
  b.summonIn -= 1;
  if (b.summonIn === 1) {
    const tiles = rngShuffle(r, emptyTiles(r, [B.wallRow])).slice(0, B.wallSize);
    if (!tiles.length) { b.summonIn = B.wallRetry; return; }
    b.incoming = { x: tiles[0][0], y: tiles[0][1], type: 'pawn' };
    b.incomingMore = tiles.slice(1).map(([x, y]) => ({ x, y, type: 'pawn' }));
    for (const t of [b.incoming, ...b.incomingMore]) events.push({ t: 'incoming', x: t.x, y: t.y, type: t.type });
  } else if (b.summonIn <= 0) {
    const planned = b.incoming ? [b.incoming, ...(b.incomingMore || [])] : [];
    b.incoming = null;
    b.incomingMore = [];
    const free = new Set(emptyTiles(r, [B.wallRow]).map(([x, y]) => key(x, y)));
    for (const t of planned) if (free.has(key(t.x, t.y))) spawnAt(r, t.x, t.y, events, t.type);
    b.summonIn = B.wallEvery;
  }
}

function bossLogic(r, events) {
  if (r.board.pieces.some((p) => p.type === 'warden')) { wardenLogic(r, events); return; }
  const b = r.board;
  const regent = b.pieces.find((p) => p.type === 'regent');
  if (!regent) return;
  const B = CONFIG.boss;
  if (b.bossPhase < 2 && regent.hp <= B.phase2Hp) {
    b.bossPhase = 2;
    events.push({ t: 'bossPhase', phase: 2 });
  }
  if (b.bossPhase < 3 && regent.hp <= B.phase3Hp) {
    b.bossPhase = 3;
    regent.cdMax = B.phase3CdMax;
    regent.cd = Math.min(regent.cd, B.phase3CdMax);
    events.push({ t: 'bossPhase', phase: 3 });
  }
  b.summonIn -= 1;
  if (b.summonIn <= 0) {
    b.summonIn = spawnPiece(r, emptyTiles(r, [0, 1]), events, b.bossPhase >= 2 ? 'rook' : 'knight') ? B.summonEvery : B.summonRetry;
  }
  if (b.bossPhase >= 2) {
    const axis = b.turn % 2 === 0 ? 'row' : 'col';
    const index = axis === 'row' ? r.player.y : r.player.x;
    b.hazards.push({ axis, index, armed: true });
    events.push({ t: 'hazardWarn', axis, index });
  }
}

function enemyPhase(r, events) {
  const b = r.board;
  const pl = r.player;
  events.push({ t: 'enemyPhase' });
  // a. hazards
  for (const h of b.hazards) {
    if (!h.armed) continue;
    const hit = h.axis === 'row' ? pl.y === h.index : pl.x === h.index;
    events.push({ t: 'hazardStrike', axis: h.axis, index: h.index, hit });
    if (hit) hurtPlayer(r, CONFIG.boss.hazardDamage, events);
  }
  b.hazards = [];
  if (pl.hp <= 0) return die(r, events);
  // b. ready pieces
  const ready = b.pieces.filter((p) => p.cd === 1).sort((a, c) => a.id - c.id);
  const readyIds = new Set(ready.map((p) => p.id));
  // c. attacks (all attack sets on the board as it stands)
  const attacked = new Set();
  for (const p of ready) {
    if (attackTiles(b.pieces, p).some((t) => t.x === pl.x && t.y === pl.y)) {
      attacked.add(p.id);
      events.push({ t: 'enemyAttack', id: p.id, from: { x: p.x, y: p.y }, to: { x: pl.x, y: pl.y } });
      hurtPlayer(r, p.type === 'queen' && r.burdens.includes('heavy_blows') ? BURDENS.heavy_blows.values.damage : CONFIG.combat.enemyDamage, events);
    }
  }
  if (pl.hp <= 0) return die(r, events);
  // d. moves
  const movedPawns = [];
  for (const p of ready) {
    if (attacked.has(p.id)) continue;
    const dest = chooseMove(b, p, pl, r.burdens);
    if (!dest) continue;
    events.push({ t: 'enemyMove', id: p.id, from: { x: p.x, y: p.y }, to: { x: dest.x, y: dest.y } });
    p.x = dest.x;
    p.y = dest.y;
    if (p.type === 'pawn') movedPawns.push(p);
  }
  // e. promotion
  const promoteRow = 7 - (r.burdens.includes('early_promotion') ? BURDENS.early_promotion.values.rows : 0);
  for (const p of movedPawns) {
    if (p.y >= promoteRow) {
      p.type = 'queen';
      p.cdMax = cdMaxFor('queen', r.burdens);
      p.maxHp = maxHpFor('queen', r.burdens);
      p.hp = Math.min(p.hp + 2, p.maxHp);
      events.push({ t: 'promote', id: p.id });
    }
  }
  // f. cooldowns
  for (const p of b.pieces) {
    if (p.type === 'bastion') continue; // statues: cd stays 0
    if (readyIds.has(p.id)) p.cd = p.cdMax;
    else p.cd = Math.max(1, p.cd - 1);
  }
  // g. boss, reinforcements
  if (r.floor >= CONFIG.floors.bossFloor) {
    bossLogic(r, events);
  } else {
    reinforce(r, events);
  }
  return null;
}

function die(r, events) {
  r.phase = 'dead';
  events.push({ t: 'playerDeath' });
  return 'dead';
}

// ---------------------------------------------------------------- step
// Ember Spring: every N player turns regain an Ember (counter lives in player.springIn).
function tickSpring(r, events) {
  const st = deriveStats(r);
  if (!st.emberSpring) return;
  const p = r.player;
  const n = (p.springIn || st.emberSpring) - 1;
  if (n > 0) { p.springIn = n; return; }
  if (gainEmbers(r, BOONS.ember_spring.values.embers, st) > 0) {
    events.push({ t: 'ember', embers: p.embers });
    p.springIn = st.emberSpring;
  } else {
    p.springIn = 1; // full: stay ready until there is room
  }
}

function playerTurn(r, action, events) {
  shield = shieldUp(r) ? { left: CONFIG.boss.shieldCap } : null;
  try {
    if (action.type === 'move') doMove(r, action, events);
    else if (action.type === 'burst') doBurst(r, action, events);
    else doKindle(r, events);
  } finally {
    shield = null;
  }
  if (!bossAlive(r)) {
    clearFloor(r, events);
    return;
  }
  tickSpring(r, events);
  if (enemyPhase(r, events) === 'dead') return;
  r.board.turn += 1;
  r.stats.turns += 1;
}

/** @param {import('../types.js').Run} run @param {any} action @returns {{ run: import('../types.js').Run, events: import('../types.js').GameEvent[] }} */
export function step(run, action) {
  if (!validateAction(run, action)) return { run, events: [] };
  try {
    const r = structuredClone(run);
    /** @type {import('../types.js').GameEvent[]} */
    /** @type {import('../types.js').GameEvent[]} */
  const events = [];
    if (action.type === 'reroll') {
      r.offer = makePactOffer(r, { reroll: true });
      r.rerolls -= 1;
      events.push({ t: 'reroll' });
    } else if (action.type === 'choosePact') {
      const o = /** @type {import('../types.js').PactEntry[]} */ (r.offer)[action.index];
      r.boons.push(o.boon);
      r.burdens.push(o.burden);
      const xr = r.mode !== 'tutorial' && CONFIG.crossroads.floors.includes(r.floor) ? makeCrossroads(r) : null;
      if (xr) {
        // the pact was taken: stay between floors for the crossroads event (SPEC 20)
        if (o.boon === 'iron_crown') healPlayer(r, BOONS.iron_crown.values.heal, events);
        r.offer = null;
        r.rerolls = 0;
        r.crossroads = xr;
        r.phase = 'crossroads';
      } else {
        advanceFloor(r, events);
        if (o.boon === 'iron_crown') healPlayer(r, BOONS.iron_crown.values.heal, events);
      }
    } else if (action.type === 'crossroads') {
      const res = applyCrossroads(r, action.choice);
      events.push({ t: 'crossroads', id: res.id, choice: action.choice, text: res.text, gained: res.gained, lost: res.lost, hp: r.player.hp });
      r.crossroads = null;
      advanceFloor(r, events);
      if (res.ward) r.player.ward = true;
      if (res.embers) r.player.embers += res.embers;
    } else if (action.type === 'sanctuary') {
      if (action.choice === 'heal') {
        const st = deriveStats(r);
        healPlayer(r, st.maxHp, events);
        advanceFloor(r, events);
      } else {
        const boon = /** @type {import('../types.js').SanctuaryOffer} */ (r.offer).boons[action.index];
        r.boons.push(boon);
        advanceFloor(r, events);
        if (boon === 'iron_crown') healPlayer(r, BOONS.iron_crown.values.heal, events);
      }
    } else {
      playerTurn(r, action, events);
    }
    return { run: r, events };
  } catch (e) {
    return { run, events: [] };
  }
}

// Debug: kill the enemy king/regent through the normal kill path.
export function debugKillKing(run) {
  if (!run || run.phase !== 'floor') return { run, events: [] };
  const r = structuredClone(run);
  /** @type {import('../types.js').GameEvent[]} */
  const events = [];
  const target = r.board.pieces.find(isBoss);
  if (!target) return { run, events: [] };
  target.hp = 0;
  events.push({ t: 'damage', id: target.id, amount: target.maxHp, hp: 0 });
  killPiece(r, target, events, 'strike');
  if (!bossAlive(r)) clearFloor(r, events);
  return { run: r, events };
}

// Used by newRunAtFloor: clear the current floor without a player action.
export function forceClearFloor(run) {
  const r = structuredClone(run);
  /** @type {import('../types.js').GameEvent[]} */
  const events = [];
  clearFloor(r, events);
  return { run: r, events };
}

