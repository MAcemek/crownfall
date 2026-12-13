// @ts-check
// Deterministic enemy movement (SPEC sections 9 and 17). Ties always break by (y, then x).
import { inBounds, key, cheb, occupancy, KNIGHT_OFFSETS, KING_OFFSETS } from './board.js';
import { attackTiles, moveTiles } from './pieces.js';
import { CONFIG } from './config.js';

function knightDistMap(pieces, mover, player) {
  const occ = occupancy(pieces, mover.id);
  const blocked = (x, y) => occ.has(key(x, y)) || (x === player.x && y === player.y);
  const dist = new Map();
  let frontier = [];
  for (const [dx, dy] of KNIGHT_OFFSETS) {
    const x = player.x + dx;
    const y = player.y + dy;
    if (inBounds(x, y) && !occ.has(key(x, y))) {
      dist.set(key(x, y), 0);
      frontier.push([x, y]);
    }
  }
  let d = 0;
  while (frontier.length) {
    d++;
    const next = [];
    for (const [x, y] of frontier) {
      for (const [dx, dy] of KNIGHT_OFFSETS) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(nx, ny) || blocked(nx, ny) || dist.has(key(nx, ny))) continue;
        dist.set(key(nx, ny), d);
        next.push([nx, ny]);
      }
    }
    frontier = next;
  }
  return dist;
}

/** @typedef {import('../types.js').AiContext} AiContext */

const sortYX = (a, b) => a.y - b.y || a.x - b.x;
const atPlayer = (tiles, player) => tiles.some((a) => a.x === player.x && a.y === player.y);

// Lowest score wins; candidates arrive sorted by (y, x) so the first of equal scores wins.
function pickLowest(cands, scoreOf) {
  let best = null;
  let bestS = Infinity;
  for (const c of cands) {
    const s = scoreOf(c);
    if (s < bestS) { bestS = s; best = c; }
  }
  return best;
}

function candidates(ctx) {
  return moveTiles(ctx.board.pieces, ctx.piece, ctx.player).sort(sortYX);
}

// Allies (other than the mover) that currently have a line to the player's tile.
function alliesOnPlayer(ctx) {
  const { board, piece, player } = ctx;
  return board.pieces.filter((a) => a.id !== piece.id && atPlayer(attackTiles(board.pieces, a), player));
}

function pawnChoose(ctx) {
  return candidates(ctx)[0] || null;
}

function knightChoose(ctx) {
  const { board, piece, player, occupancy: occ } = ctx;
  const cands = candidates(ctx);
  if (!cands.length) return null;
  const dist = knightDistMap(board.pieces, piece, player);
  // Empty tiles around the player; knights prefer to threaten more of them (tie-break only).
  const around = new Set();
  for (const [dx, dy] of KING_OFFSETS) {
    const x = player.x + dx;
    const y = player.y + dy;
    if (inBounds(x, y) && !occ.has(key(x, y))) around.add(key(x, y));
  }
  const reach = (t) => {
    let n = 0;
    for (const [dx, dy] of KNIGHT_OFFSETS) if (around.has(key(t.x + dx, t.y + dy))) n++;
    return n;
  };
  return pickLowest(cands, (t) => (dist.has(key(t.x, t.y)) ? dist.get(key(t.x, t.y)) : 99) - 0.01 * reach(t));
}

function sliderChoose(ctx, ranged) {
  const { board, piece, player } = ctx;
  const cands = candidates(ctx);
  if (!cands.length) return null;
  const lines = alliesOnPlayer(ctx);
  const others = board.pieces.filter((p) => p.id !== piece.id);
  return pickLowest(cands, (t) => {
    const moved = { ...piece, x: t.x, y: t.y };
    const after = [...others, moved];
    const atk = atPlayer(attackTiles(after, moved), player);
    const d = cheb(t, player);
    let s = atk ? 0 - (ranged && d >= 2 ? 0.5 : 0) : 10 + d;
    // do not stand in an ally's existing line to the player
    for (const a of lines) if (!atPlayer(attackTiles(after, a), player)) s += 4;
    return s;
  });
}

function kingChoose(ctx) {
  const { board, piece, player } = ctx;
  const cands = candidates(ctx);
  if (!cands.length) return null;
  const allyNear = (t) => board.pieces.some((o) => o.id !== piece.id && cheb(o, t) === 1);
  const sc = (t) => {
    const d = cheb(t, player);
    return -d + (d <= 1 ? 100 : 0) - (allyNear(t) ? 0.5 : 0);
  };
  const cur = sc(piece);
  const best = pickLowest(cands, sc);
  return best && sc(best) < cur ? best : null;
}

// The Gilded Warden (SPEC 21): steps like a king, keeps at least 2 tiles from the Crown, hugs its bastions and
// prefers a firing line (rook reach) on the player. Phase 3 lets it step twice (both squares empty).
function wardenChoose(ctx) {
  const { board, piece, player } = ctx;
  const one = candidates(ctx);
  let cands = one;
  if (board.bossPhase >= 3 && CONFIG.boss.wardenPhase3Steps >= 2) {
    const seen = new Set(one.map((t) => key(t.x, t.y)));
    cands = one.slice();
    const occ = ctx.occupancy;
    for (const a of one) {
      for (const [dx, dy] of KING_OFFSETS) {
        const t = { x: a.x + dx, y: a.y + dy };
        const k = key(t.x, t.y);
        if (!inBounds(t.x, t.y) || seen.has(k) || occ.has(k)) continue;
        if (t.x === player.x && t.y === player.y) continue;
        if (t.x === piece.x && t.y === piece.y) continue;
        seen.add(k);
        cands.push(t);
      }
    }
    cands.sort(sortYX);
  }
  if (!cands.length) return null;
  const bastions = board.pieces.filter((o) => o.type === 'bastion');
  const others = board.pieces.filter((p) => p.id !== piece.id);
  const sc = (t) => {
    const d = cheb(t, player);
    const moved = { ...piece, x: t.x, y: t.y };
    const atk = atPlayer(attackTiles([...others, moved], moved), player);
    let s = d < 2 ? 100 : 0;
    if (atk) s -= 3;
    if (bastions.length) s += 0.1 * Math.min(...bastions.map((b) => cheb(b, t)));
    s += 0.3 * d; // closes in to its firing lines, but never inside 2 tiles
    return s;
  };
  const cur = sc(piece);
  const best = pickLowest(cands, sc);
  return best && sc(best) < cur ? best : null;
}

/** Per-piece behaviours (SPEC 17). Each takes ctx = { board, piece, player, burdens, occupancy }. */
export const BEHAVIOURS = {
  pawn: { chooseMove: pawnChoose },
  knight: { chooseMove: knightChoose },
  bishop: { chooseMove: (ctx) => sliderChoose(ctx, true) },
  rook: { chooseMove: (ctx) => sliderChoose(ctx, true) },
  queen: { chooseMove: (ctx) => sliderChoose(ctx, false) },
  king: { chooseMove: kingChoose },
  regent: { chooseMove: (ctx) => sliderChoose(ctx, false) },
  warden: { chooseMove: wardenChoose },
  bastion: { chooseMove: () => null },
};

export function chooseMove(board, piece, player, burdens = []) {
  const behaviour = BEHAVIOURS[piece.type];
  if (!behaviour) return null;
  return behaviour.chooseMove({ board, piece, player, burdens, occupancy: occupancy(board.pieces, piece.id) });
}
