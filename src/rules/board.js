// @ts-check
// Board helpers: bounds, occupancy, rays, offsets.
export const SIZE = 8;
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < SIZE && y < SIZE;
export const key = (x, y) => `${x},${y}`;
export const cheb = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

export const KNIGHT_OFFSETS = [
  [1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2],
];
export const KING_OFFSETS = [
  [-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1],
];
export const DIAGS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
export const ORTHOS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// Map key -> piece, optionally ignoring one piece id.
export function occupancy(pieces, skipId = null) {
  const m = new Map();
  for (const p of pieces) if (p.id !== skipId) m.set(key(p.x, p.y), p);
  return m;
}

export function pieceAt(pieces, x, y) {
  for (const p of pieces) if (p.x === x && p.y === y) return p;
  return null;
}

// Tiles along a ray until (excluding) the first occupied tile.
export function rayTiles(occ, x, y, dx, dy, max = 8) {
  const out = [];
  for (let i = 1; i <= max; i++) {
    const nx = x + dx * i;
    const ny = y + dy * i;
    if (!inBounds(nx, ny)) break;
    if (occ.has(key(nx, ny))) break;
    out.push({ x: nx, y: ny });
  }
  return out;
}
