// Threat computation (SPEC section 4).
import { key, occupancy } from './board.js';
import { attackTiles } from './pieces.js';

// tiles: key -> [pieceId...]. Armed hazards contribute tiles with ids like 'h:row:3'.
// Tiles occupied by pieces are omitted (the King cannot stand there).
export function threats(run, { all = false } = {}) {
  const tiles = {};
  const pieces = run.board.pieces;
  const occ = occupancy(pieces);
  const sorted = pieces.slice().sort((a, b) => a.id - b.id);
  for (const p of sorted) {
    if (!all && p.cd !== 1) continue;
    for (const t of attackTiles(pieces, p)) {
      const k = key(t.x, t.y);
      if (occ.has(k)) continue;
      (tiles[k] || (tiles[k] = [])).push(p.id);
    }
  }
  for (const h of run.board.hazards || []) {
    if (!h.armed) continue;
    const id = `h:${h.axis}:${h.index}`;
    for (let i = 0; i < 8; i++) {
      const k = h.axis === 'row' ? key(i, h.index) : key(h.index, i);
      (tiles[k] || (tiles[k] = [])).push(id);
    }
  }
  return { tiles };
}
