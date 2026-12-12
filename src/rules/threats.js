// @ts-check
// Threat computation (SPEC sections 4, 16). Shares attackTiles with enemy resolution.
import { key, occupancy } from './board.js';
import { attackTiles } from './pieces.js';

/**
 * tiles: key -> [pieceId...]. Armed hazards contribute tiles with ids like 'h:row:3'.
 * Tiles occupied by pieces are omitted (the King cannot stand there).
 * all: every piece's attack tiles. soon: only pieces with cd === 2 (no hazards) - the Omen view.
 * @param {import('../types.js').Run} run
 * @param {{ all?: boolean, soon?: boolean }} [opts]
 * @returns {{ tiles: Record<string, (number|string)[]> }}
 */
export function threats(run, { all = false, soon = false } = {}) {
  /** @type {Record<string, (number|string)[]>} */
  const tiles = {};
  const pieces = run.board.pieces;
  const occ = occupancy(pieces);
  const sorted = pieces.slice().sort((a, b) => a.id - b.id);
  const wanted = soon ? 2 : 1;
  for (const p of sorted) {
    if (!all && p.cd !== wanted) continue;
    for (const t of attackTiles(pieces, p)) {
      const k = key(t.x, t.y);
      if (occ.has(k)) continue;
      (tiles[k] || (tiles[k] = [])).push(p.id);
    }
  }
  if (soon) return { tiles };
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
