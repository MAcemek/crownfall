// @ts-check
// Boons, burdens, derived stats, offer generation (SPEC sections 10, 11, 15).
import { CONFIG } from './config.js';
import { rngFloat, rngInt, rngShuffle } from './rng.js';

/** @typedef {import('../types.js').Run} Run */
/** @typedef {import('../types.js').Upgrade} Upgrade */
/** @typedef {import('../types.js').DerivedStats} DerivedStats */

export const RARITY = {
  common: { label: 'COMMON' },
  rare: { label: 'RARE' },
  legendary: { label: 'LEGENDARY' },
};
export const RARITY_ORDER = ['common', 'rare', 'legendary'];

/**
 * @param {string} id @param {string} name @param {string} desc
 * @param {{ stack?: number, unlock?: string, rarity?: 'common'|'rare'|'legendary', category?: 'weapon'|'royal'|'tactical'|'court', values?: Record<string, number> }} [o]
 * @returns {[string, Upgrade]}
 */
const U = (id, name, desc, o = {}) => {
  /** @type {Upgrade} */
  const u = {
    id, name, desc, stack: o.stack ?? 1, icon: id,
    rarity: o.rarity ?? 'common', category: o.category ?? 'court', values: o.values ?? {},
  };
  if (o.unlock) u.unlock = o.unlock;
  return [id, u];
};

/** @type {Record<string, Upgrade>} */
export const BOONS = Object.fromEntries([
  U('wider_flare', 'WIDER FLARE', '+2 SHARDS PER BURST', { stack: 2, category: 'weapon', values: { shards: 2 } }),
  U('long_ember', 'LONG EMBER', '+1 BURST RANGE', { stack: 2, category: 'weapon', values: { range: 1 } }),
  U('deep_coals', 'DEEP COALS', '+1 MAX EMBER', { stack: 2, category: 'weapon', values: { embers: 1 } }),
  U('bellows', 'BELLOWS', 'KINDLE RESTORES +1 EMBER', { stack: 2, category: 'weapon', values: { kindle: 1 } }),
  U('iron_crown', 'IRON CROWN', '+1 MAX HP AND HEAL 1', { stack: 3, category: 'royal', values: { hp: 1, heal: 1 } }),
  U('piercing', 'THREADING FIRE', 'SHARDS PASS THROUGH 1 PIECE', { rarity: 'rare', category: 'weapon', values: { pierce: 1 } }),
  U('ricochet', 'GRAVE ECHO', 'SHARDS BOUNCE OFF WALLS ONCE', { rarity: 'rare', category: 'weapon', values: { bounces: 1 } }),
  U('searing', 'SEARING ASH', 'HIT PIECES WAIT 1 TURN LONGER', { rarity: 'rare', category: 'weapon', values: { delay: 1 } }),
  U('ember_harvest', 'EMBER HARVEST', 'EACH KILL GRANTS +1 EMBER', { category: 'tactical', values: { embers: 1 } }),
  U('ward_of_ash', 'WARD OF ASH', 'KINDLING WARDS THE NEXT HIT', { category: 'royal', values: { wards: 1 } }),
  U('heavy_crown', 'HEAVY CROWN', 'STRIKES DEAL +2 DAMAGE', { stack: 2, rarity: 'rare', category: 'royal', values: { strike: 2 } }),
  U('focused_flare', 'NARROW FLARE', 'SPREAD 40 DEG BECOMES 20 DEG', { category: 'weapon', values: {} }),
  U('vampiric_crown', 'BLOOD TITHE', 'STRIKE KILL HEALS 1, ONCE PER FLOOR', { rarity: 'rare', category: 'royal', values: { heal: 1 } }),
  U('first_light', 'FIRST LIGHT', 'EACH FLOOR STARTS WARDED', { category: 'royal', values: { wards: 1 } }),
  U('momentum', 'RUNNING FLAME', '+1 SHARD AFTER MOVING', { category: 'weapon', values: { shards: 1 } }),
  U('salvage', 'GRAVE ROBBER', 'HEAL +1 WHEN A FLOOR FALLS', { category: 'royal', values: { heal: 1 } }),
  U('knights_gait', "KNIGHT'S GAIT", 'KING MAY MOVE LIKE A KNIGHT', { unlock: 'floor5', rarity: 'legendary', category: 'royal', values: {} }),
  U('volatile_dead', 'RESTLESS DEAD', 'KILLS BLAST ADJACENT PIECES FOR 1', { unlock: 'floor9', rarity: 'rare', category: 'tactical', values: { damage: 1 } }),
  U('regicide', 'REGICIDE', 'DOUBLE STRIKE DAMAGE VS KINGS', { unlock: 'victory', rarity: 'legendary', category: 'royal', values: { mult: 2 } }),
  U('hourglass', 'BROKEN HOURGLASS', 'KINDLING DELAYS ALL ENEMIES 1 TURN', { unlock: 'asc1', rarity: 'rare', category: 'tactical', values: { delay: 1 } }),
  U('ember_core', 'SEARING HEART', 'FIRST SHARD ON A PIECE DEALS +1', { rarity: 'rare', category: 'weapon', values: { bonus: 1 } }),
  U('ember_spring', 'DEEP SPRING', 'REGAIN 1 EMBER EVERY 4 TURNS', { rarity: 'rare', category: 'weapon', values: { every: 4, embers: 1 } }),
  U('brazier', 'ROYAL BRAZIER', 'FLOORS START WITH 1 EXTRA EMBER', { category: 'royal', values: { extra: 1 } }),
  U('royal_stride', 'PROCESSION', 'MOVE 2 STRAIGHT, STRIKE AT THE END', { rarity: 'legendary', category: 'royal', values: { distance: 2 } }),
  U('omen', 'CROW OMEN', 'SEE ATTACKS A TURN EARLY, EVEN IN FOG', { rarity: 'rare', category: 'tactical', values: { lead: 1 } }),
  U('tribute', 'VASSAL TRIBUTE', 'PACTS OFFER 4 CHOICES', { rarity: 'rare', category: 'tactical', values: { extra: 1 } }),
  U('second_thoughts', 'SECOND THOUGHTS', 'REROLL A PACT OFFER ONCE', { rarity: 'rare', category: 'tactical', values: { rerolls: 1 } }),
]);

/** @type {Record<string, Upgrade>} */
export const BURDENS = Object.fromEntries([
  U('rally', 'WAR HORN', 'ALL ENEMIES HAVE +1 HP', { values: { hp: 1 } }),
  U('swift_knights', 'SPURRED STEEDS', 'KNIGHTS WAIT 1 TURN LESS', { values: { cd: 1 } }),
  U('extra_rook', 'SECOND TOWER', '+1 ENEMY ROOK EACH FLOOR', { values: { count: 1 } }),
  U('extra_bishop', 'HERETIC BISHOP', '+1 ENEMY BISHOP EACH FLOOR', { values: { count: 1 } }),
  U('fortified_king', 'ARMORED KING', 'ENEMY KING HAS +3 HP', { values: { hp: 3 } }),
  U('early_promotion', 'SHORT ROAD', 'PAWNS PROMOTE ONE ROW EARLIER', { values: { rows: 1 } }),
  U('fog', 'THICK FOG', 'TAB OVERLAY AND PIPS HIDDEN'),
  U('vengeance', 'BLOOD OATH', 'KILLS HASTEN THE NEAREST ENEMY', { values: { cd: 1 } }),
  U('plated', 'PLATED HIDE', 'ROOKS+QUEENS IGNORE 1 SHARD', { values: { shards: 1 } }),
  U('bodyguards', 'HONOR GUARD', '2 PAWNS GUARD THE KING', { values: { count: 2 } }),
  U('reinforcements', 'WAR LEVY', 'REINFORCEMENTS COME 3 TURNS SOONER', { values: { turns: 3 } }),
  U('knight_errant', 'WANDERING KNIGHT', '+1 ENEMY KNIGHT EACH FLOOR', { values: { count: 1 } }),
  U('zealous_pawns', 'ZEALOTS', 'PAWNS ACT EVERY TURN', { values: { cd: 1 } }),
  U('heavy_blows', 'CRUSHING BLOWS', 'QUEENS DEAL 2 DAMAGE', { values: { damage: 2 } }),
  U('dimmed', 'DIMMED EMBERS', '-1 MAX EMBER', { values: { embers: 1 } }),
  U('no_rest', 'NO REST', 'KINDLE RESTORES 1 LESS EMBER', { values: { kindle: 1 } }),
]);

/** @param {string[]} arr @param {string} id */
export const countOf = (arr, id) => {
  let n = 0;
  for (const x of arr) if (x === id) n++;
  return n;
};

/** @param {Run} run @returns {DerivedStats} */
export function deriveStats(run) {
  const b = run.boons;
  const d = run.burdens;
  const c = (/** @type {string} */ id) => countOf(b, id);
  const has = (/** @type {string} */ id) => b.includes(id);
  const bv = (/** @type {string} */ id, /** @type {string} */ k) => BOONS[id].values[k];
  const dv = (/** @type {string} */ id, /** @type {string} */ k) => BURDENS[id].values[k];
  const W = CONFIG.weapon;
  const moved = !!(run.player && run.player.movedLastTurn);
  const maxEmbers = Math.max(1, W.maxEmbers + bv('deep_coals', 'embers') * c('deep_coals') - (d.includes('dimmed') ? dv('dimmed', 'embers') : 0));
  const brazier = has('brazier') ? bv('brazier', 'extra') : 0;
  return {
    shards: W.shards + bv('wider_flare', 'shards') * c('wider_flare') + (has('momentum') && moved ? bv('momentum', 'shards') : 0),
    spreadDeg: has('focused_flare') ? W.focusedSpreadDeg : W.spreadDeg,
    range: W.range + bv('long_ember', 'range') * c('long_ember'),
    maxEmbers,
    maxHp: CONFIG.player.hp + bv('iron_crown', 'hp') * c('iron_crown'),
    kindleAmount: Math.max(1, W.kindleAmount + bv('bellows', 'kindle') * c('bellows') - (d.includes('no_rest') ? dv('no_rest', 'kindle') : 0)),
    strikeDmg: CONFIG.player.strikeDmg + bv('heavy_crown', 'strike') * c('heavy_crown'),
    damagePerShard: W.damagePerShard,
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
    emberCore: has('ember_core') ? bv('ember_core', 'bonus') : 0,
    emberSpring: has('ember_spring') ? bv('ember_spring', 'every') : 0,
    brazier,
    royalStride: has('royal_stride'),
    omen: has('omen'),
    tribute: has('tribute') ? bv('tribute', 'extra') : 0,
    secondThoughts: c('second_thoughts') * bv('second_thoughts', 'rerolls'),
    startEmbers: Math.max(1, maxEmbers - (W.maxEmbers - CONFIG.player.startEmbers)) + brazier,
    plated: d.includes('plated'),
    heavyBlows: d.includes('heavy_blows'),
    vengeance: d.includes('vengeance'),
    earlyPromotion: d.includes('early_promotion'),
  };
}

/** @param {string[]} [unlocked] */
export function basePool(unlocked = []) {
  return Object.values(BOONS)
    .filter((b) => !b.unlock || unlocked.includes(b.unlock) || unlocked.includes(b.id))
    .map((b) => b.id);
}

/** @param {Run} run */
function eligibleBoons(run) {
  const seen = new Set();
  /** @type {string[]} */
  const out = [];
  for (const id of run.pool) {
    if (seen.has(id) || !BOONS[id]) continue;
    seen.add(id);
    if (countOf(run.boons, id) < BOONS[id].stack) out.push(id);
  }
  return out;
}

// Rarity-weighted draw: pick a rarity tier by CONFIG.rarityWeights (among tiers that still have
// candidates), then a uniform boon inside the tier. Draws n distinct boons, padding past stack caps.
/** @param {Run} run @param {number} n @returns {string[]} */
export function drawBoons(run, n) {
  /** @type {Record<string, string[]>} */
  const tiers = { common: [], rare: [], legendary: [] };
  for (const id of eligibleBoons(run)) tiers[BOONS[id].rarity].push(id);
  /** @type {string[]} */
  const out = [];
  while (out.length < n) {
    const avail = RARITY_ORDER.filter((r) => tiers[r].length > 0);
    if (!avail.length) break;
    const weights = avail.map((r) => Math.max(0, /** @type {any} */ (CONFIG.rarityWeights)[r] ?? 0));
    const total = weights.reduce((a, w) => a + w, 0);
    let tier = avail[0];
    if (total > 0) {
      let roll = rngFloat(run) * total;
      for (let i = 0; i < avail.length; i++) {
        roll -= weights[i];
        if (roll < 0) { tier = avail[i]; break; }
        tier = avail[i];
      }
    }
    const list = tiers[tier];
    out.push(list.splice(rngInt(run, list.length), 1)[0]);
  }
  if (out.length < n) {
    const extra = rngShuffle(run, run.pool.filter((id) => BOONS[id] && !out.includes(id)));
    return out.concat(extra).slice(0, n);
  }
  return out;
}

/** @param {Run} run @param {{ reroll?: boolean }} [opts] */
export function makePactOffer(run, { reroll = false } = {}) {
  const st = deriveStats(run);
  const n = CONFIG.offers.pactSize + st.tribute;
  if (!reroll) run.rerolls = st.secondThoughts;
  const boons = drawBoons(run, n);
  const all = Object.keys(BURDENS);
  let burdens = rngShuffle(run, all.filter((id) => !run.burdens.includes(id))).slice(0, n);
  if (burdens.length < n) {
    const extra = rngShuffle(run, all.filter((id) => !burdens.includes(id)));
    burdens = burdens.concat(extra).slice(0, n);
  }
  return boons.map((boon, i) => ({ boon, burden: burdens[i] }));
}

/** @param {Run} run */
export function makeSanctuaryOffer(run) {
  return { boons: drawBoons(run, CONFIG.offers.sanctuarySize) };
}
