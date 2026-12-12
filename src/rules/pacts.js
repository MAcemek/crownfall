// Boons, burdens, derived stats, offer generation.
import { rngShuffle } from './rng.js';

const B = (id, name, desc, stack = 1, unlock) => {
  const o = { id, name, desc, stack };
  if (unlock) o.unlock = unlock;
  return [id, o];
};

export const BOONS = Object.fromEntries([
  B('wider_flare', 'WIDER FLARE', '+2 SHARDS PER BURST', 2),
  B('long_ember', 'LONG EMBER', '+1 BURST RANGE', 2),
  B('deep_coals', 'DEEP COALS', '+1 MAX EMBER', 2),
  B('bellows', 'BELLOWS', 'KINDLE RESTORES +1 EMBER', 2),
  B('iron_crown', 'IRON CROWN', '+1 MAX HP AND HEAL 1', 3),
  B('piercing', 'THREADING FIRE', 'SHARDS PASS THROUGH 1 PIECE'),
  B('ricochet', 'GRAVE ECHO', 'SHARDS BOUNCE OFF WALLS ONCE'),
  B('searing', 'SEARING ASH', 'HIT PIECES WAIT 1 TURN LONGER'),
  B('ember_harvest', 'EMBER HARVEST', 'EACH KILL GRANTS +1 EMBER'),
  B('ward_of_ash', 'WARD OF ASH', 'KINDLING WARDS THE NEXT HIT'),
  B('heavy_crown', 'HEAVY CROWN', 'STRIKES DEAL +2 DAMAGE', 2),
  B('focused_flare', 'NARROW FLARE', 'SPREAD 40 DEG BECOMES 20 DEG'),
  B('vampiric_crown', 'BLOOD TITHE', 'STRIKE KILL HEALS 1, ONCE PER FLOOR'),
  B('first_light', 'FIRST LIGHT', 'EACH FLOOR STARTS WARDED'),
  B('momentum', 'RUNNING FLAME', '+1 SHARD AFTER MOVING'),
  B('salvage', 'GRAVE ROBBER', 'HEAL +1 WHEN A FLOOR FALLS'),
  B('knights_gait', "KNIGHT'S GAIT", 'KING MAY MOVE LIKE A KNIGHT', 1, 'floor5'),
  B('volatile_dead', 'RESTLESS DEAD', 'KILLS BLAST ADJACENT PIECES FOR 1', 1, 'floor9'),
  B('regicide', 'REGICIDE', 'DOUBLE STRIKE DAMAGE VS KINGS', 1, 'victory'),
  B('hourglass', 'BROKEN HOURGLASS', 'KINDLING DELAYS ALL ENEMIES 1 TURN', 1, 'asc1'),
]);

export const BURDENS = Object.fromEntries([
  B('rally', 'WAR HORN', 'ALL ENEMIES HAVE +1 HP'),
  B('swift_knights', 'SPURRED STEEDS', 'KNIGHTS WAIT 1 TURN LESS'),
  B('extra_rook', 'SECOND TOWER', '+1 ENEMY ROOK EACH FLOOR'),
  B('extra_bishop', 'HERETIC BISHOP', '+1 ENEMY BISHOP EACH FLOOR'),
  B('fortified_king', 'ARMORED KING', 'ENEMY KING HAS +3 HP'),
  B('early_promotion', 'SHORT ROAD', 'PAWNS PROMOTE ONE ROW EARLIER'),
  B('fog', 'THICK FOG', 'TAB OVERLAY AND PIPS HIDDEN'),
  B('vengeance', 'BLOOD OATH', 'KILLS HASTEN THE NEAREST ENEMY'),
  B('plated', 'PLATED HIDE', 'ROOKS+QUEENS IGNORE 1 SHARD'),
  B('bodyguards', 'HONOR GUARD', '2 PAWNS GUARD THE KING'),
  B('reinforcements', 'WAR LEVY', 'REINFORCEMENTS COME 3 TURNS SOONER'),
  B('knight_errant', 'WANDERING KNIGHT', '+1 ENEMY KNIGHT EACH FLOOR'),
  B('zealous_pawns', 'ZEALOTS', 'PAWNS ACT EVERY TURN'),
  B('heavy_blows', 'CRUSHING BLOWS', 'QUEENS DEAL 2 DAMAGE'),
  B('dimmed', 'DIMMED EMBERS', '-1 MAX EMBER'),
  B('no_rest', 'NO REST', 'KINDLE RESTORES 1 LESS EMBER'),
]);

export const countOf = (arr, id) => {
  let n = 0;
  for (const x of arr) if (x === id) n++;
  return n;
};

export function deriveStats(run) {
  const b = run.boons;
  const d = run.burdens;
  const c = (id) => countOf(b, id);
  const has = (id) => b.includes(id);
  const moved = !!(run.player && run.player.movedLastTurn);
  return {
    shards: 5 + 2 * c('wider_flare') + (has('momentum') && moved ? 1 : 0),
    spreadDeg: has('focused_flare') ? 20 : 40,
    range: 4 + c('long_ember'),
    maxEmbers: Math.max(1, 3 + c('deep_coals') - (d.includes('dimmed') ? 1 : 0)),
    maxHp: 3 + c('iron_crown'),
    kindleAmount: Math.max(1, 2 + c('bellows') - (d.includes('no_rest') ? 1 : 0)),
    strikeDmg: 1 + 2 * c('heavy_crown'),
    piercing: has('piercing'),
    ricochet: has('ricochet'),
    searing: has('searing'),
    emberHarvest: has('ember_harvest'),
    wardOfAsh: has('ward_of_ash'),
    firstLight: has('first_light'),
    salvage: has('salvage'),
    knightsGait: has('knights_gait'),
    volatileDead: has('volatile_dead'),
    regicide: has('regicide'),
    hourglass: has('hourglass'),
    vampiric: has('vampiric_crown'),
    plated: d.includes('plated'),
    heavyBlows: d.includes('heavy_blows'),
    vengeance: d.includes('vengeance'),
    earlyPromotion: d.includes('early_promotion'),
  };
}

export function basePool(unlocked = []) {
  return Object.values(BOONS)
    .filter((b) => !b.unlock || unlocked.includes(b.unlock) || unlocked.includes(b.id))
    .map((b) => b.id);
}

function eligibleBoons(run) {
  const seen = new Set();
  const out = [];
  for (const id of run.pool) {
    if (seen.has(id) || !BOONS[id]) continue;
    seen.add(id);
    if (countOf(run.boons, id) < BOONS[id].stack) out.push(id);
  }
  return out;
}

export function makePactOffer(run) {
  let boons = rngShuffle(run, eligibleBoons(run)).slice(0, 3);
  if (boons.length < 3) {
    // pathological: pad with pool entries ignoring stack caps
    const extra = rngShuffle(run, run.pool.filter((id) => !boons.includes(id)));
    boons = boons.concat(extra).slice(0, 3);
  }
  const all = Object.keys(BURDENS);
  let burdens = rngShuffle(run, all.filter((id) => !run.burdens.includes(id))).slice(0, 3);
  if (burdens.length < 3) {
    const extra = rngShuffle(run, all.filter((id) => !burdens.includes(id)));
    burdens = burdens.concat(extra).slice(0, 3);
  }
  return boons.map((boon, i) => ({ boon, burden: burdens[i] }));
}

export function makeSanctuaryOffer(run) {
  let boons = rngShuffle(run, eligibleBoons(run)).slice(0, 2);
  if (boons.length < 2) {
    const extra = rngShuffle(run, run.pool.filter((id) => !boons.includes(id)));
    boons = boons.concat(extra).slice(0, 2);
  }
  return { boons };
}
