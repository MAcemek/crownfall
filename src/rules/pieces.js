// @ts-check
// Piece table, attack and move set generation.
import { CONFIG } from './config.js';
import { BURDENS } from './pacts.js';
import {
  inBounds, key, occupancy, rayTiles,
  KNIGHT_OFFSETS, KING_OFFSETS, DIAGS, ORTHOS,
} from './board.js';

const DESCS = {
  pawn: ['PAWN', 'MARCHES DOWN, STRIKES DIAGONALLY'],
  knight: ['KNIGHT', 'LEAPS IN AN L, IGNORES BLOCKERS'],
  bishop: ['BISHOP', 'STRIKES ALONG DIAGONALS'],
  rook: ['ROOK', 'STRIKES ALONG ROWS AND FILES'],
  queen: ['QUEEN', 'STRIKES IN ALL EIGHT DIRECTIONS'],
  king: ['KING', 'FLEES THE CROWN. KILL TO WIN'],
  regent: ['HOLLOW REGENT', 'QUEEN REACH 4, SUMMONS, LIGHTNING'],
  warden: ['GILDED WARDEN', 'ROOK REACH 3, BASTIONS SHIELD IT'],
  bastion: ['BASTION', 'SHIELDS THE WARDEN'],
};

/** Piece table. hp / cdMax / value are live views of CONFIG.pieces. */
export const PIECES = /** @type {Record<string, import('../types.js').PieceInfo>} */ ({});
for (const [type, [name, desc]] of Object.entries(DESCS)) {
  Object.defineProperty(PIECES, type, {
    enumerable: true,
    value: {
      name, desc,
      get hp() { return CONFIG.pieces[type].hp; },
      get cdMax() { return CONFIG.pieces[type].cdMax; },
      get value() { return CONFIG.pieces[type].value; },
    },
  });
}

export function cdMaxFor(type, burdens = []) {
  let c = PIECES[type].cdMax;
  if (type === 'knight' && burdens.includes('swift_knights')) c = Math.max(1, c - BURDENS.swift_knights.values.cd);
  if (type === 'pawn' && burdens.includes('zealous_pawns')) c = BURDENS.zealous_pawns.values.cd;
  if (type === 'king' && burdens.includes('watchful_king')) c = Math.max(1, c - BURDENS.watchful_king.values.cd);
  return c;
}

export function maxHpFor(type, burdens = []) {
  let h = PIECES[type].hp;
  if (burdens.includes('rally')) h += BURDENS.rally.values.hp;
  if (type === 'king' && burdens.includes('fortified_king')) h += BURDENS.fortified_king.values.hp;
  if (type === 'pawn' && burdens.includes('iron_pawns')) h += BURDENS.iron_pawns.values.hp;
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
    case 'warden': {
      const occ = occupancy(pieces, piece.id);
      for (const [dx, dy] of ORTHOS) out.push(...rayTiles(occ, x, y, dx, dy, CONFIG.boss.wardenReach));
      break;
    }
    case 'queen':
    case 'regent': {
      const occ = occupancy(pieces, piece.id);
      const max = piece.type === 'regent' ? CONFIG.boss.regentReach : 8;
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
  if (piece.type === 'bastion') return [];
  if (piece.type === 'warden') {
    // moves like a king (one step); the phase-3 double step lives in the AI
    return KING_OFFSETS.map(([dx, dy]) => ({ x: piece.x + dx, y: piece.y + dy })).filter(ok);
  }
  return attackTiles(pieces, piece).filter(ok);
}
