// @ts-check
// Floor generation (SPEC section 7) and boss floor (section 8).
import { key } from './board.js';
import { PIECES, attackTiles, cdMaxFor, maxHpFor } from './pieces.js';
import { rngInt, rngShuffle } from './rng.js';
import { CONFIG } from './config.js';
import { BURDENS } from './pacts.js';

// Reinforcements (SPEC 4g): interval shrinks slowly with depth, type escalates with depth.
export function reinforceInterval(run) {
  const R = CONFIG.floors.reinforce;
  const f = Math.min(CONFIG.floors.bossFloor - 1, run.floor);
  const v = run.burdens.includes('reinforcements')
    ? Math.max(R.levyMin, R.base - f - BURDENS.reinforcements.values.turns)
    : Math.max(R.minInterval, R.base - f);
  return Math.max(R.absoluteMin, v);
}

// Consumes one rng draw only on floors 7-9 (bishop or rook).
export function reinforceType(run) {
  const f = run.floor;
  const R = CONFIG.floors.reinforce;
  if (f < R.knightFrom) return 'pawn';
  if (f < R.mixedFrom) return 'knight';
  if (f < R.rookFrom) return rngInt(run, 2) === 0 ? 'bishop' : 'rook';
  return 'rook';
}

/** Budget for a floor (1-based), read live from CONFIG. */
export const budgetFor = (floor) => CONFIG.floors.budgets[Math.min(floor, CONFIG.floors.budgets.length) - 1];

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
  if (floor >= CONFIG.floors.bishopRookFrom) { allowed.add('bishop'); allowed.add('rook'); }
  if (floor >= CONFIG.floors.queenFrom) allowed.add('queen');
  return allowed;
}
const maxQueens = (floor) => (floor >= CONFIG.floors.queenLateFrom ? CONFIG.floors.queenCapLate : floor >= CONFIG.floors.queenFrom ? CONFIG.floors.queenCapMid : 0);

function makePiece(run, type, x, y) {
  const b = run.board;
  const cdMax = cdMaxFor(type, run.burdens);
  const maxHp = maxHpFor(type, run.burdens);
  // bastions are statues: they never act, so their cd stays 0 and they draw no rng
  const cd = type === 'bastion' ? 0 : CONFIG.floors.initialCdBase + rngInt(run, cdMax);
  return { id: b.nextId++, type, x, y, hp: maxHp, maxHp, cd, cdMax, armorUsed: false };
}

function freshBoard(run, formation) {
  return {
    turn: 0,
    reinforceIn: reinforceInterval(run),
    incoming: null,
    incomingMore: [],
    nextId: 1,
    formation,
    pieces: [],
    hazards: [],
    bossPhase: 0,
    summonIn: 0,
  };
}

function threatensStart(pieces, strict) {
  const bad = new Set([key(CONFIG.floors.startX, CONFIG.floors.startY)]);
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
  let rem = budgetFor(floor);
  const kingX = CONFIG.floors.kingXMin + rngInt(run, CONFIG.floors.kingXSpan);
  const formation = FORMATIONS[rngInt(run, FORMATIONS.length)];
  const mirror = rngInt(run, 2) === 1;
  run.board = freshBoard(run, formation.name);
  const taken = new Set();
  const plan = [];
  const place = (type, x, y) => { taken.add(key(x, y)); plan.push([type, x, y]); };
  place('king', kingX, 0);
  let queens = 0;
  const cap = CONFIG.floors.maxPieces;
  for (const [sx, y, role] of orderedSlots(formation)) {
    if (plan.length >= cap) break;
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
  // Late floors (balanced): top up with whichever officer is least represented so the mix stays varied;
  // earlier floors keep the plain knight/pawn fill.
  const balanced = floor >= CONFIG.floors.balanceFrom;
  const W = CONFIG.floors.balanceWeights;
  const countOf = (t) => plan.filter((e) => e[0] === t).length;
  const fillType = () => {
    if (balanced) {
      const opts = ['knight', 'bishop', 'rook'].filter((t) => allowed.has(t) && PIECES[t].value <= rem);
      if (opts.length) return opts.sort((a, b) => countOf(a) / W[a] - countOf(b) / W[b])[0];
      return 'pawn';
    }
    return rem >= PIECES.knight.value && floor >= CONFIG.floors.fillKnightFrom ? 'knight' : 'pawn';
  };
  for (const [x, y] of [...free([1, 2]), ...free([0])]) {
    if (rem <= 0 || plan.length >= cap) break;
    const t = fillType();
    place(t, x, y);
    rem -= PIECES[t].value;
  }
  // Budget the piece cap left unspent becomes stronger pieces, one step at a time, never past the tier or
  // queen caps. Early floors promote the weakest first (pawn -> knight -> rook -> queen, bishop -> rook).
  // Late floors (balanced) promote towards whichever type is least represented, so the mix stays varied
  // (pawn -> knight | bishop, knight | bishop -> rook, rook -> queen), and each conversion lands on the piece
  // whose square suits it: knights up front, bishops and rooks behind, rooks on the flanks.
  const UP = { pawn: 'knight', knight: 'rook', bishop: 'rook', rook: 'queen' };
  const UPS = { pawn: ['knight', 'bishop'], knight: ['rook'], bishop: ['rook'], rook: ['queen'] };
  const FIT = {
    knight: (e) => e[2],
    bishop: (e) => 2 - e[2],
    rook: (e) => 2 - e[2] + (e[1] === 0 || e[1] === 7 ? 1 : 0),
    queen: (e) => 2 - e[2],
  };
  const feasible = (e, to) => allowed.has(to) && !(to === 'queen' && queens >= qCap) && PIECES[to].value - PIECES[e[0]].value <= rem;
  while (rem >= 2) {
    let e;
    let to;
    if (balanced) {
      const opts = [];
      for (const q of plan) for (const t of UPS[q[0]] || []) if (feasible(q, t)) opts.push([q, t]);
      if (!opts.length) break;
      const best = Math.min(...opts.map(([, t]) => countOf(t) / W[t]));
      const tops = opts.filter(([, t]) => countOf(t) / W[t] === best);
      to = tops[0][1];
      const pool0 = tops.filter(([, t]) => t === to);
      const fit = Math.max(...pool0.map(([q]) => FIT[to](q)));
      const pool = pool0.filter(([q]) => FIT[to](q) === fit);
      e = pool[rngInt(run, pool.length)][0];
    } else {
      const cands = plan.filter((q) => feasible(q, UP[q[0]] || 'none'));
      if (!cands.length) break;
      const low = Math.min(...cands.map((q) => PIECES[q[0]].value));
      const pool = cands.filter((q) => PIECES[q[0]].value === low);
      e = pool[rngInt(run, pool.length)];
      to = UP[e[0]];
    }
    rem -= PIECES[to].value - PIECES[e[0]].value;
    if (to === 'queen') queens++;
    e[0] = to;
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

// Which final boss this run meets (SPEC 21). Decided once, when floor 13 is generated (a loaded save keeps its value).
// Normal runs meet the Regent until the 'victory' unlock is owned (no rng drawn), then 50/50; daily runs always 50/50.
function pickBoss(run) {
  if (run.boss === 'regent' || run.boss === 'warden') return run.boss;
  const un = run.unlocked || [];
  const open = run.mode === 'daily' || un.includes('victory');
  run.boss = open && rngInt(run, 2) === 1 ? 'warden' : 'regent';
  return run.boss;
}

function bossFloor(run) {
  const warden = pickBoss(run) === 'warden';
  run.board = freshBoard(run, warden ? 'THE GILDED WARDEN' : 'THE HOLLOW REGENT');
  const b = run.board;
  const list = warden ? CONFIG.boss.wardenLayout : CONFIG.boss.layout;
  const rally = run.burdens.includes('rally') ? BURDENS.rally.values.hp : 0;
  for (const [type, x, y] of list) {
    const p = makePiece(run, type, x, y);
    if (type === 'regent' || type === 'warden') {
      p.maxHp = (type === 'regent' ? CONFIG.boss.regentHp : CONFIG.boss.wardenHp) + rally;
      p.hp = p.maxHp;
    }
    b.pieces.push(p);
  }
  b.bossPhase = 1;
  b.summonIn = CONFIG.boss.firstSummonIn;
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
  if (run.floor >= CONFIG.floors.bossFloor) { bossFloor(run); return; }
  for (let i = 0; i < CONFIG.floors.maxTries; i++) {
    attempt(run);
    if (!threatensStart(run.board.pieces, i < CONFIG.floors.strictTries)) return;
  }
  // last resort: demote any piece that threatens the start tile to a pawn
  const b = run.board;
  for (const p of b.pieces) {
    if (p.type === 'king' || p.type === 'pawn') continue;
    if (attackTiles(b.pieces, p).some((t) => t.x === CONFIG.floors.startX && t.y === CONFIG.floors.startY)) {
      p.type = 'pawn';
      p.maxHp = maxHpFor('pawn', run.burdens);
      p.hp = p.maxHp;
      p.cdMax = cdMaxFor('pawn', run.burdens);
      p.cd = Math.max(p.cd, 2);
    }
  }
}
