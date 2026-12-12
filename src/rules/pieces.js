// Piece table, attack and move set generation.
import {
  inBounds, key, occupancy, rayTiles,
  KNIGHT_OFFSETS, KING_OFFSETS, DIAGS, ORTHOS,
} from './board.js';

export const PIECES = {
  pawn: { name: 'PAWN', hp: 2, cdMax: 2, value: 1, desc: 'MARCHES DOWN, STRIKES DIAGONALLY' },
  knight: { name: 'KNIGHT', hp: 3, cdMax: 2, value: 3, desc: 'LEAPS IN AN L, IGNORES BLOCKERS' },
  bishop: { name: 'BISHOP', hp: 3, cdMax: 3, value: 3, desc: 'STRIKES ALONG DIAGONALS' },
  rook: { name: 'ROOK', hp: 4, cdMax: 3, value: 5, desc: 'STRIKES ALONG ROWS AND FILES' },
  queen: { name: 'QUEEN', hp: 5, cdMax: 3, value: 9, desc: 'STRIKES IN ALL EIGHT DIRECTIONS' },
  king: { name: 'KING', hp: 6, cdMax: 4, value: 0, desc: 'FLEES THE CROWN. KILL TO WIN' },
  regent: { name: 'HOLLOW REGENT', hp: 30, cdMax: 3, value: 0, desc: 'QUEEN REACH 4, SUMMONS, LIGHTNING' },
};

export function cdMaxFor(type, burdens = []) {
  let c = PIECES[type].cdMax;
  if (type === 'knight' && burdens.includes('swift_knights')) c = Math.max(1, c - 1);
  if (type === 'pawn' && burdens.includes('zealous_pawns')) c = 1;
  return c;
}

export function maxHpFor(type, burdens = []) {
  let h = PIECES[type].hp;
  if (burdens.includes('rally')) h += 1;
  if (type === 'king' && burdens.includes('fortified_king')) h += 3;
  return h;
}

// Tiles this piece attacks, on the given piece list. The player is NOT a blocker;
// other pieces are (sliders stop before them, that square excluded).
export function attackTiles(pieces, piece) {
  const out = [];
  const { x, y } = piece;
  switch (piece.type) {
    case 'pawn':
      for (const dx of [-1, 1]) if (inBounds(x + dx, y + 1)) out.push({ x: x + dx, y: y + 1 });
      break;
    case 'knight':
      for (const [dx, dy] of KNIGHT_OFFSETS) if (inBounds(x + dx, y + dy)) out.push({ x: x + dx, y: y + dy });
      break;
    case 'king':
      for (const [dx, dy] of KING_OFFSETS) if (inBounds(x + dx, y + dy)) out.push({ x: x + dx, y: y + dy });
      break;
    case 'bishop': {
      const occ = occupancy(pieces, piece.id);
      for (const [dx, dy] of DIAGS) out.push(...rayTiles(occ, x, y, dx, dy, 8));
      break;
    }
    case 'rook': {
      const occ = occupancy(pieces, piece.id);
      for (const [dx, dy] of ORTHOS) out.push(...rayTiles(occ, x, y, dx, dy, 8));
      break;
    }
    case 'queen':
    case 'regent': {
      const occ = occupancy(pieces, piece.id);
      const max = piece.type === 'regent' ? 4 : 8;
      for (const [dx, dy] of KING_OFFSETS) out.push(...rayTiles(occ, x, y, dx, dy, max));
      break;
    }
    default:
      break;
  }
  return out;
}

// Tiles this piece may move to (empty of pieces and of the player).
export function moveTiles(pieces, piece, player) {
  const occ = occupancy(pieces, piece.id);
  const ok = (t) =>
    inBounds(t.x, t.y) && !occ.has(key(t.x, t.y)) && !(player && player.x === t.x && player.y === t.y);
  if (piece.type === 'pawn') {
    const t = { x: piece.x, y: piece.y + 1 };
    return ok(t) ? [t] : [];
  }
  return attackTiles(pieces, piece).filter(ok);
}
