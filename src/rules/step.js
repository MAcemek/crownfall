// Turn resolution (SPEC sections 4-5, 7-8).
import { key, cheb, occupancy, KING_OFFSETS, KNIGHT_OFFSETS } from './board.js';
import { attackTiles, cdMaxFor, maxHpFor } from './pieces.js';
import { chooseMove } from './ai.js';
import { computeBurst } from './burst.js';
import { deriveStats, makePactOffer, makeSanctuaryOffer } from './pacts.js';
import { generateFloor, reinforceInterval, reinforceType } from './floors.js';
import { rngInt } from './rng.js';

// ---------------------------------------------------------------- legality
export function legalMoves(run) {
  if (!run || run.phase !== 'floor') return [];
  const st = deriveStats(run);
  const occ = occupancy(run.board.pieces);
  const { x, y } = run.player;
  const out = [];
  const add = (dx, dy, knight) => {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx > 7 || ny > 7) return;
    out.push({ x: nx, y: ny, strike: occ.has(key(nx, ny)), knight });
  };
  for (const [dx, dy] of KING_OFFSETS) add(dx, dy, false);
  if (st.knightsGait) for (const [dx, dy] of KNIGHT_OFFSETS) add(dx, dy, true);
  out.sort((a, b) => a.y - b.y || a.x - b.x);
  return out;
}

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
      case 'choosePact':
        return run.phase === 'pact' && Array.isArray(run.offer) && Number.isInteger(action.index) &&
          action.index >= 0 && action.index < run.offer.length;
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

function removePiece(r, piece) {
  const i = r.board.pieces.indexOf(piece);
  if (i >= 0) r.board.pieces.splice(i, 1);
}

// Shared kill bookkeeping (no chain logic).
function registerKill(r, piece, events, cause) {
  removePiece(r, piece);
  events.push({ t: 'kill', id: piece.id, type: piece.type, x: piece.x, y: piece.y, cause });
  r.stats.kills++;
  const st = deriveStats(r);
  if (st.emberHarvest) {
    r.player.embers = Math.min(st.maxEmbers, r.player.embers + 1);
    events.push({ t: 'ember', embers: r.player.embers });
  }
  if (r.burdens.includes('vengeance')) {
    let best = null;
    let bd = Infinity;
    for (const o of r.board.pieces.slice().sort((a, b) => a.id - b.id)) {
      const d = cheb(o, piece);
      if (d < bd) { bd = d; best = o; }
    }
    if (best) {
      best.cd = Math.max(1, best.cd - 1);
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
      n.hp -= 1;
      events.push({ t: 'damage', id: n.id, amount: 1, hp: Math.max(0, n.hp) });
      if (n.hp <= 0) {
        registerKill(r, n, events, 'volatile');
        queue.push(n);
      }
    }
  }
}

function damagePiece(r, piece, amount, events, cause) {
  piece.hp -= amount;
  events.push({ t: 'damage', id: piece.id, amount, hp: Math.max(0, piece.hp) });
  if (piece.hp <= 0) {
    killPiece(r, piece, events, cause);
    return true;
  }
  return false;
}

const bossAlive = (r) => r.board.pieces.some((p) => p.type === 'king' || p.type === 'regent');

// ---------------------------------------------------------------- floor flow
function clearFloor(r, events) {
  events.push({ t: 'floorClear', floor: r.floor });
  r.board.pieces = [];
  r.board.hazards = [];
  r.board.incoming = null;
  r.stats.floorsCleared++;
  const st = deriveStats(r);
  healPlayer(r, 1 + (st.salvage ? 1 : 0), events);
  if (r.floor >= 13) {
    r.phase = 'won';
    r.offer = null;
    events.push({ t: 'victory' });
  } else if (r.floor === 4 || r.floor === 8) {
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
  r.player.x = 4;
  r.player.y = 7;
  r.player.embers = st.maxEmbers;
  r.player.ward = st.firstLight;
  r.player.movedLastTurn = false;
  r.player.hp = Math.min(r.player.hp, st.maxHp);
  r.stats.strikeHealUsedThisFloor = false;
  r.phase = 'floor';
  events.push({ t: 'newFloor', floor: r.floor });
}

// ---------------------------------------------------------------- player actions
function doMove(r, a, events) {
  const p = r.player;
  const st = deriveStats(r);
  const from = { x: p.x, y: p.y };
  const to = { x: a.x, y: a.y };
  const target = r.board.pieces.find((q) => q.x === a.x && q.y === a.y);
  p.movedLastTurn = true;
  if (target) {
    let dmg = st.strikeDmg;
    if (st.regicide && (target.type === 'king' || target.type === 'regent')) dmg *= 2;
    events.push({ t: 'strike', id: target.id, from, to, dmg });
    const killed = damagePiece(r, target, dmg, events, 'strike');
    if (killed) {
      p.x = to.x;
      p.y = to.y;
      events.push({ t: 'playerMove', from, to });
      if (st.vampiric && !r.stats.strikeHealUsedThisFloor && p.hp < st.maxHp) {
        r.stats.strikeHealUsedThisFloor = true;
        healPlayer(r, 1, events);
      }
    }
  } else {
    p.x = to.x;
    p.y = to.y;
    events.push({ t: 'playerMove', from, to });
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
  for (const id of res.hitIds) {
    const piece = r.board.pieces.find((q) => q.id === id);
    if (!piece) continue; // already removed by a volatile chain
    if (res.armored.includes(id)) events.push({ t: 'armor', id });
    const dmg = res.damage[id] || 0;
    if (dmg > 0) damagePiece(r, piece, dmg, events, 'burst');
  }
  if (st.searing) {
    for (const id of res.hitIds) {
      const piece = r.board.pieces.find((q) => q.id === id);
      if (!piece) continue;
      piece.cd = Math.min(piece.cdMax + 1, piece.cd + 1);
      events.push({ t: 'stun', id, cd: piece.cd });
    }
  }
}

function doKindle(r, events) {
  const p = r.player;
  const st = deriveStats(r);
  const before = p.embers;
  p.embers = Math.min(st.maxEmbers, p.embers + st.kindleAmount);
  if (st.wardOfAsh) p.ward = true;
  p.movedLastTurn = false;
  r.stats.kindles++;
  events.push({ t: 'kindle', amount: p.embers - before, embers: p.embers, ward: p.ward });
  if (st.hourglass) {
    for (const q of r.board.pieces.slice().sort((a, b) => a.id - b.id)) {
      const cd = Math.min(q.cdMax + 1, q.cd + 1);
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
  const piece = { id: b.nextId++, type, x, y, hp: maxHp, maxHp, cd: cdMax + 1, cdMax, armorUsed: false };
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
      if (!b.incoming) b.reinforceIn = 2;
    }
    return;
  }
  const inc = b.incoming;
  b.incoming = null;
  if (!inc) { b.reinforceIn = 2; return; }
  let at = [inc.x, inc.y];
  if (!emptyTiles(r, [inc.y]).some(([tx]) => tx === inc.x)) at = nearestFree(r, inc.x, inc.y);
  b.reinforceIn = at && spawnAt(r, at[0], at[1], events, inc.type) ? reinforceInterval(r) : 2;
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

function bossLogic(r, events) {
  const b = r.board;
  const regent = b.pieces.find((p) => p.type === 'regent');
  if (!regent) return;
  if (b.bossPhase < 2 && regent.hp <= 15) {
    b.bossPhase = 2;
    events.push({ t: 'bossPhase', phase: 2 });
  }
  if (b.bossPhase < 3 && regent.hp <= 6) {
    b.bossPhase = 3;
    regent.cdMax = 2;
    regent.cd = Math.min(regent.cd, 2);
    events.push({ t: 'bossPhase', phase: 3 });
  }
  b.summonIn -= 1;
  if (b.summonIn <= 0) {
    b.summonIn = spawnPiece(r, emptyTiles(r, [0, 1]), events, b.bossPhase >= 2 ? 'rook' : 'knight') ? 3 : 1;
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
  // a. hazards
  for (const h of b.hazards) {
    if (!h.armed) continue;
    const hit = h.axis === 'row' ? pl.y === h.index : pl.x === h.index;
    events.push({ t: 'hazardStrike', axis: h.axis, index: h.index, hit });
    if (hit) hurtPlayer(r, 1, events);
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
      hurtPlayer(r, p.type === 'queen' && r.burdens.includes('heavy_blows') ? 2 : 1, events);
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
  const promoteRow = r.burdens.includes('early_promotion') ? 6 : 7;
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
    if (readyIds.has(p.id)) p.cd = p.cdMax;
    else p.cd = Math.max(1, p.cd - 1);
  }
  // g. boss, reinforcements
  if (r.floor >= 13) {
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
function playerTurn(r, action, events) {
  if (action.type === 'move') doMove(r, action, events);
  else if (action.type === 'burst') doBurst(r, action, events);
  else doKindle(r, events);
  if (!bossAlive(r)) {
    clearFloor(r, events);
    return;
  }
  if (enemyPhase(r, events) === 'dead') return;
  r.board.turn += 1;
  r.stats.turns += 1;
}

export function step(run, action) {
  if (!validateAction(run, action)) return { run, events: [] };
  try {
    const r = structuredClone(run);
    const events = [];
    if (action.type === 'choosePact') {
      const o = r.offer[action.index];
      r.boons.push(o.boon);
      r.burdens.push(o.burden);
      advanceFloor(r, events);
      if (o.boon === 'iron_crown') healPlayer(r, 1, events);
    } else if (action.type === 'sanctuary') {
      if (action.choice === 'heal') {
        const st = deriveStats(r);
        healPlayer(r, st.maxHp, events);
        advanceFloor(r, events);
      } else {
        const boon = r.offer.boons[action.index];
        r.boons.push(boon);
        advanceFloor(r, events);
        if (boon === 'iron_crown') healPlayer(r, 1, events);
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
  const events = [];
  const target = r.board.pieces.find((p) => p.type === 'king' || p.type === 'regent');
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
  const events = [];
  clearFloor(r, events);
  return { run: r, events };
}

