// Floor generation (SPEC section 7) and boss floor (section 8).
import { key } from './board.js';
import { PIECES, attackTiles, cdMaxFor, maxHpFor } from './pieces.js';
import { rngInt, rngShuffle } from './rng.js';

const FILL_KNIGHT_FROM = 2;
export const REGENT_HP = 40;
// Reinforcements (SPEC 4g): interval shrinks slowly with depth, type escalates with depth.
export function reinforceInterval(run) {
  const f = Math.min(12, run.floor);
  if (run.burdens.includes('reinforcements')) return Math.max(4, 12 - f - 3);
  return Math.max(6, 12 - f);
}

// Consumes one rng draw only on floors 7-9 (bishop or rook).
export function reinforceType(run) {
  const f = run.floor;
  if (f <= 3) return 'pawn';
  if (f <= 6) return 'knight';
  if (f <= 9) return rngInt(run, 2) === 0 ? 'bishop' : 'rook';
  return 'rook';
}

export const BUDGETS = [5, 7, 10, 12, 15, 17, 21, 23, 26, 30, 32, 35];

// slot = [x, y, role]; roles: P pawn, N knight, B bishop, R rook, Q queen (downgrade chains below).
// Slots are consumed in order, so a smaller budget yields a coherent partial formation.
export const FORMATIONS = [
  { name: 'PHALANX', slots: [
    [3, 1, 'P'], [4, 1, 'P'], [2, 1, 'P'], [5, 1, 'P'], [1, 0, 'N'], [6, 0, 'N'], [0, 0, 'R'], [7, 0, 'R'],
    [1, 1, 'P'], [6, 1, 'P'], [2, 0, 'B'], [5, 0, 'B'], [3, 0, 'Q'], [4, 0, 'Q'], [0, 1, 'P'], [7, 1, 'P'] ] },
  { name: 'PINCER', slots: [
    [1, 1, 'N'], [6, 1, 'N'], [0, 1, 'P'], [7, 1, 'P'], [0, 0, 'R'], [7, 0, 'R'], [1, 0, 'B'], [6, 0, 'B'],
    [1, 2, 'P'], [6, 2, 'P'], [0, 2, 'P'], [7, 2, 'P'], [2, 0, 'Q'], [5, 0, 'Q'] ] },
  { name: 'CATHEDRAL', slots: [
    [2, 1, 'P'], [5, 1, 'P'], [3, 1, 'P'], [4, 1, 'P'], [1, 0, 'B'], [6, 0, 'B'], [3, 0, 'N'], [4, 0, 'N'],
    [0, 0, 'R'], [7, 0, 'R'], [2, 2, 'P'], [5, 2, 'P'], [1, 1, 'P'], [6, 1, 'P'], [2, 0, 'Q'], [5, 0, 'Q'] ] },
  { name: 'GAUNTLET', slots: [
    [0, 2, 'P'], [2, 2, 'P'], [4, 2, 'P'], [6, 2, 'P'], [1, 1, 'N'], [5, 1, 'N'], [3, 1, 'P'], [7, 1, 'P'],
    [0, 0, 'R'], [7, 0, 'R'], [1, 0, 'B'], [6, 0, 'B'], [4, 0, 'Q'], [3, 0, 'Q'], [1, 2, 'P'], [5, 2, 'P'] ] },
  { name: 'CRESCENT', slots: [
    [2, 1, 'P'], [5, 1, 'P'], [3, 2, 'N'], [4, 2, 'N'], [1, 0, 'B'], [6, 0, 'B'], [0, 1, 'P'], [7, 1, 'P'],
    [0, 0, 'R'], [7, 0, 'R'], [3, 1, 'P'], [4, 1, 'P'], [2, 2, 'P'], [5, 2, 'P'], [3, 0, 'Q'], [4, 0, 'Q'] ] },
  { name: 'VANGUARD', slots: [
    [1, 2, 'N'], [6, 2, 'N'], [3, 2, 'P'], [4, 2, 'P'], [2, 2, 'P'], [5, 2, 'P'], [0, 2, 'P'], [7, 2, 'P'],
    [1, 1, 'R'], [6, 1, 'R'], [3, 1, 'B'], [4, 1, 'B'], [2, 0, 'Q'], [5, 0, 'Q'], [0, 1, 'P'], [7, 1, 'P'] ] },
  { name: 'BULWARK', slots: [
    [2, 1, 'P'], [3, 1, 'P'], [4, 1, 'P'], [5, 1, 'P'], [1, 1, 'B'], [6, 1, 'B'], [2, 2, 'N'], [5, 2, 'N'],
    [0, 0, 'R'], [7, 0, 'R'], [1, 2, 'P'], [6, 2, 'P'], [3, 2, 'P'], [4, 2, 'P'], [2, 0, 'Q'], [5, 0, 'Q'] ] },
];

export const FORMATION_NAMES = FORMATIONS.map((f) => f.name);

const CHAINS = {
  Q: ['queen', 'rook', 'knight', 'pawn'],
  R: ['rook', 'knight', 'pawn'],
  B: ['bishop', 'knight', 'pawn'],
  N: ['knight', 'pawn'],
  P: ['pawn'],
};

const RANK = { Q: 0, R: 1, B: 2, N: 3, P: 4 };
// Officers are placed before pawns, so even small budgets field real threats.
function orderedSlots(f) {
  return f.slots.map((s, i) => [s, i]).sort((a, b) => RANK[a[0][2]] - RANK[b[0][2]] || a[1] - b[1]).map((e) => e[0]);
}

function tierAllowed(floor) {
  const allowed = new Set(['pawn', 'knight']);
  if (floor >= 4) { allowed.add('bishop'); allowed.add('rook'); }
  if (floor >= 7) allowed.add('queen');
  return allowed;
}
const maxQueens = (floor) => (floor >= 10 ? 2 : floor >= 7 ? 1 : 0);

function makePiece(run, type, x, y) {
  const b = run.board;
  const cdMax = cdMaxFor(type, run.burdens);
  const maxHp = maxHpFor(type, run.burdens);
  return {
    id: b.nextId++, type, x, y, hp: maxHp, maxHp,
    cd: 2 + rngInt(run, cdMax), cdMax, armorUsed: false,
  };
}

function freshBoard(run, formation) {
  return {
    turn: 0,
    reinforceIn: reinforceInterval(run),
    incoming: null,
    nextId: 1,
    formation,
    pieces: [],
    hazards: [],
    bossPhase: 0,
    summonIn: 0,
  };
}

function threatensStart(pieces, strict) {
  const bad = new Set(['4,7']);
  if (strict) for (const k of ['3,6', '4,6', '5,6', '3,7', '5,7']) bad.add(k);
  for (const p of pieces) {
    for (const t of attackTiles(pieces, p)) if (bad.has(key(t.x, t.y))) return true;
  }
  return false;
}

function attempt(run) {
  const floor = run.floor;
  const allowed = tierAllowed(floor);
  const qCap = maxQueens(floor);
  let rem = BUDGETS[Math.min(floor, 12) - 1];
  const kingX = 2 + rngInt(run, 4);
  const formation = FORMATIONS[rngInt(run, FORMATIONS.length)];
  const mirror = rngInt(run, 2) === 1;
  run.board = freshBoard(run, formation.name);
  const taken = new Set();
  const plan = [];
  const place = (type, x, y) => { taken.add(key(x, y)); plan.push([type, x, y]); };
  place('king', kingX, 0);
  let queens = 0;
  for (const [sx, y, role] of orderedSlots(formation)) {
    const x = mirror ? 7 - sx : sx;
    if (taken.has(key(x, y))) continue;
    for (const type of CHAINS[role]) {
      if (!allowed.has(type)) continue;
      if (type === 'queen' && queens >= qCap) continue;
      const v = PIECES[type].value;
      if (v > rem) continue;
      if (type === 'queen') queens++;
      rem -= v;
      place(type, x, y);
      break;
    }
  }
  // fill the rest with pawns on rows 1-2 (row 0 only as overflow)
  const free = (rows) => {
    const t = [];
    for (const y of rows) for (let x = 0; x < 8; x++) if (!taken.has(key(x, y))) t.push([x, y]);
    return rngShuffle(run, t);
  };
  for (const [x, y] of [...free([1, 2]), ...free([0])]) {
    if (rem <= 0) break;
    if (rem >= 3 && floor >= FILL_KNIGHT_FROM) { place('knight', x, y); rem -= 3; continue; }
    place('pawn', x, y);
    rem -= 1;
  }
  // burden extras (not part of the budget)
  const extra = (type) => {
    const spots = free([0, 1]);
    if (spots.length) place(type, spots[0][0], spots[0][1]);
  };
  if (run.burdens.includes('extra_rook')) extra('rook');
  if (run.burdens.includes('extra_bishop')) extra('bishop');
  if (run.burdens.includes('knight_errant')) extra('knight');
  if (run.burdens.includes('bodyguards')) {
    const adj = [];
    for (let dx = -1; dx <= 1; dx++) for (const dy of [0, 1]) {
      const x = kingX + dx;
      const y = dy;
      if (x >= 0 && x < 8 && !taken.has(key(x, y))) adj.push([x, y]);
    }
    for (const [x, y] of rngShuffle(run, adj).slice(0, 2)) place('pawn', x, y);
  }
  for (const [type, x, y] of plan) run.board.pieces.push(makePiece(run, type, x, y));
}

function bossFloor(run) {
  run.board = freshBoard(run, 'THE HOLLOW REGENT');
  const b = run.board;
  const list = [
    ['regent', 3, 0], ['pawn', 2, 1], ['pawn', 3, 1], ['pawn', 4, 1], ['pawn', 5, 1],
    ['knight', 1, 0], ['knight', 5, 0], ['rook', 0, 0], ['rook', 7, 0],
  ];
  for (const [type, x, y] of list) {
    const p = makePiece(run, type, x, y);
    if (type === 'regent') {
      p.maxHp = REGENT_HP + (run.burdens.includes('rally') ? 1 : 0);
      p.hp = p.maxHp;
    }
    b.pieces.push(p);
  }
  b.bossPhase = 1;
  b.summonIn = 4;
  b.reinforceIn = reinforceInterval(run);
  const taken = new Set(b.pieces.map((p) => key(p.x, p.y)));
  const free = () => {
    const t = [];
    for (const y of [0, 1]) for (let x = 0; x < 8; x++) if (!taken.has(key(x, y))) t.push([x, y]);
    return rngShuffle(run, t);
  };
  const extra = (type) => {
    const spots = free();
    if (!spots.length) return;
    const [x, y] = spots[0];
    taken.add(key(x, y));
    b.pieces.push(makePiece(run, type, x, y));
  };
  if (run.burdens.includes('extra_rook')) extra('rook');
  if (run.burdens.includes('extra_bishop')) extra('bishop');
  if (run.burdens.includes('knight_errant')) extra('knight');
}

// Replaces run.board for run.floor, consuming run.rng. Mutates run.
export function generateFloor(run) {
  if (run.floor >= 13) { bossFloor(run); return; }
  for (let i = 0; i < 100; i++) {
    attempt(run);
    if (!threatensStart(run.board.pieces, i < 50)) return;
  }
  // last resort: demote any piece that threatens the start tile to a pawn
  const b = run.board;
  for (const p of b.pieces) {
    if (p.type === 'king' || p.type === 'pawn') continue;
    if (attackTiles(b.pieces, p).some((t) => t.x === 4 && t.y === 7)) {
      p.type = 'pawn';
      p.maxHp = maxHpFor('pawn', run.burdens);
      p.hp = p.maxHp;
      p.cdMax = cdMaxFor('pawn', run.burdens);
      p.cd = Math.max(p.cd, 2);
    }
  }
}
