// Deterministic enemy movement (SPEC section 9).
import { inBounds, key, cheb, occupancy, KNIGHT_OFFSETS } from './board.js';
import { attackTiles, moveTiles } from './pieces.js';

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

export function chooseMove(board, piece, player, burdens = []) {
  const pieces = board.pieces;
  const cands = moveTiles(pieces, piece, player).sort((a, b) => a.y - b.y || a.x - b.x);
  if (!cands.length) return null;

  let scoreOf;
  switch (piece.type) {
    case 'king': {
      const sc = (t) => {
        const d = cheb(t, player);
        return -d + (d <= 1 ? 100 : 0);
      };
      const cur = sc(piece);
      let best = null;
      let bestS = Infinity;
      for (const c of cands) {
        const s = sc(c);
        if (s < bestS) { bestS = s; best = c; }
      }
      return best && bestS < cur ? best : null;
    }
    case 'pawn':
      return cands[0];
    case 'knight': {
      const dist = knightDistMap(pieces, piece, player);
      scoreOf = (t) => (dist.has(key(t.x, t.y)) ? dist.get(key(t.x, t.y)) : 99);
      break;
    }
    case 'bishop':
    case 'rook':
    case 'queen':
    case 'regent': {
      const ranged = piece.type === 'bishop' || piece.type === 'rook';
      scoreOf = (t) => {
        const moved = { ...piece, x: t.x, y: t.y };
        const atk = attackTiles(pieces, moved).some((a) => a.x === player.x && a.y === player.y);
        const d = cheb(t, player);
        return atk ? 0 - (ranged && d >= 2 ? 0.5 : 0) : 10 + d;
      };
      break;
    }
    default:
      return null;
  }
  let best = null;
  let bestS = Infinity;
  for (const c of cands) {
    const s = scoreOf(c);
    if (s < bestS) { bestS = s; best = c; }
  }
  return best;
}
