import { newRun } from '../src/rules/index.js';
import { PIECES, cdMaxFor, maxHpFor } from '../src/rules/pieces.js';

// Build a hand-made floor-phase run. pieces: [{type,x,y,cd?,hp?}]. A king is added at (7,0) if absent.
export function makeRun({ seed = 1, pieces = [], player = {}, boons = [], burdens = [], floor = 1, ascension = 0 } = {}) {
  const run = newRun({ seed, ascension });
  run.floor = floor;
  run.boons = boons.slice();
  run.burdens = burdens.slice();
  const list = pieces.slice();
  if (!list.some((p) => p.type === 'king' || p.type === 'regent' || p.type === 'warden')) list.push({ type: 'king', x: 7, y: 0, cd: 4 });
  run.board.pieces = list.map((p, i) => {
    const cdMax = cdMaxFor(p.type, run.burdens);
    const maxHp = maxHpFor(p.type, run.burdens);
    return {
      id: i + 1, type: p.type, x: p.x, y: p.y, hp: p.hp ?? maxHp, maxHp,
      cd: p.type === 'bastion' ? 0 : (p.cd ?? cdMax + 1), cdMax, armorUsed: false,
    };
  });
  run.board.nextId = list.length + 1;
  run.board.hazards = [];
  Object.assign(run.player, { x: 4, y: 7, hp: 3, embers: 3, ward: false, movedLastTurn: false }, player);
  return run;
}

// Tiny deterministic PRNG for tests (independent of the rules RNG).
export function testRng(seed) {
  let s = seed >>> 0;
  const f = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.int = (n) => Math.floor(f() * n);
  return f;
}

export { PIECES };
