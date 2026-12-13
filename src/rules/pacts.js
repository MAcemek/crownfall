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
  U('ember_tithe', 'EMBER TITHE', 'A KILLING BURST REFUNDS 1 EMBER', { rarity: 'rare', category: 'weapon', values: { refund: 1 } }),
  U('cinder_ring', 'CINDER RING', 'KINDLE BURNS ADJACENT FOES FOR 1', { rarity: 'rare', category: 'tactical', values: { damage: 1 } }),
  U('last_stand', 'LAST STAND', 'AT 1 HP, BURSTS FIRE +2 SHARDS', { category: 'weapon', values: { shards: 2 } }),
  U('executioner', 'EXECUTIONER', 'STRIKES DEAL +1 VS HALF-HP FOES', { category: 'royal', values: { bonus: 1 } }),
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
  U('iron_pawns', 'PAWN MAIL', 'ENEMY PAWNS HAVE +1 HP', { values: { hp: 1 } }),
  U('watchful_king', 'WATCHFUL KING', 'ENEMY KING WAITS 1 TURN LESS', { values: { cd: 1 } }),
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
  const lastStand = has('last_stand') ? bv('last_stand', 'shards') : 0;
  const lowHp = !!(run.player && run.player.hp <= 1);
  return {
    shards: W.shards + bv('wider_flare', 'shards') * c('wider_flare') + (has('momentum') && moved ? bv('momentum', 'shards') : 0) + (lowHp ? lastStand : 0),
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
    emberTithe: has('ember_tithe') ? bv('ember_tithe', 'refund') : 0,
    cinderRing: has('cinder_ring') ? bv('cinder_ring', 'damage') : 0,
    lastStand,
    executioner: has('executioner') ? bv('executioner', 'bonus') : 0,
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
export function eligibleBoons(run) {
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

// ---------------------------------------------------------------- crossroads events (SPEC section 20)
/** Ids fixed by the spec. `name` is the event title the UI shows. */
export const CROSSROADS = {
  ash_shrine: { id: 'ash_shrine', name: 'ASH SHRINE' },
  sealed_coffer: { id: 'sealed_coffer', name: 'SEALED COFFER' },
  penitent: { id: 'penitent', name: 'PENITENT HERMIT' },
  still_pool: { id: 'still_pool', name: 'STILL POOL' },
  wager: { id: 'wager', name: 'THE WAGER' },
  ember_well: { id: 'ember_well', name: 'EMBER WELL' },
};
export const CROSSROADS_IDS = Object.keys(CROSSROADS);

// ---- what the run could still gain or lose -------------------------------------------------------
/** @param {import('../types.js').Run} run */
const boonsLeft = (run, rare = false) => eligibleBoons(run).filter((id) => !rare || BOONS[id].rarity !== 'common');
/** @param {import('../types.js').Run} run */
const burdensLeft = (run) => Object.keys(BURDENS).filter((id) => !run.burdens.includes(id));
// Ascension burdens sit at the front of run.burdens and can never be removed.
/** @param {import('../types.js').Run} run */
const removable = (run) => run.burdens.map((id, i) => ({ id, i })).filter((e) => e.i >= (run.ascension | 0));

/** @param {string} label @param {string} desc @param {boolean} [enabled] @param {string} [reason] */
const opt = (label, desc, enabled = true, reason = '') => (enabled ? { label, desc, enabled } : { label, desc, enabled, reason });

/** Options for an event on the current run state (last option is always free and enabled). */
/** @param {string} id @param {import('../types.js').Run} run */
function buildOptions(id, run) {
  const hpOk = run.player.hp > 1;
  switch (id) {
    case 'ash_shrine': {
      const can = hpOk && boonsLeft(run).length > 0;
      return [
        opt('OFFER BLOOD', 'LOSE 1 HP, GAIN A RANDOM BOON', can, hpOk ? 'NOTHING LEFT TO GAIN' : 'TOO WEAK TO BLEED'),
        opt('PASS', 'WALK ON'),
      ];
    }
    case 'sealed_coffer': {
      const can = boonsLeft(run, true).length > 0 && burdensLeft(run).length > 0;
      return [
        opt('OPEN', 'A RARE BOON AND A RANDOM BURDEN', can, 'THE COFFER IS EMPTY'),
        opt('LEAVE', 'LEAVE IT SEALED'),
      ];
    }
    case 'penitent': {
      const can = hpOk && removable(run).length > 0;
      return [
        opt('REPENT', 'LOSE 1 HP, SHED A RANDOM BURDEN', can, hpOk ? 'NO BURDEN TO SHED' : 'TOO WEAK TO REPENT'),
        opt('PASS', 'WALK ON'),
      ];
    }
    case 'still_pool':
      return [
        opt('DRINK', 'HEAL TO FULL'),
        opt('BATHE', 'START THE NEXT FLOOR WARDED'),
      ];
    case 'wager': {
      const can = boonsLeft(run).length > 0 || burdensLeft(run).length > 0;
      return [
        opt('ROLL THE BONES', '50% A BOON, ELSE A BURDEN', can, 'THE BONES HAVE NOTHING TO GIVE'),
        opt('DECLINE', 'KEEP YOUR COIN'),
      ];
    }
    default: // ember_well
      return [
        opt('DRAW DEEP', `NEXT FLOOR STARTS WITH +${CONFIG.crossroads.emberWell} EMBERS`),
        opt('PASS', 'WALK ON'),
      ];
  }
}

/**
 * Draw the next event (never one already seen this run) and set it up. Returns null when every event was seen.
 * Mutates run.seenCrossroads / run.rng.
 * @param {import('../types.js').Run} run
 */
export function makeCrossroads(run) {
  const seen = run.seenCrossroads || (run.seenCrossroads = []);
  const left = CROSSROADS_IDS.filter((id) => !seen.includes(id));
  if (!left.length) return null;
  const id = left[rngInt(run, left.length)];
  seen.push(id);
  return { id, name: CROSSROADS[id].name, options: buildOptions(id, run) };
}

const pick = (run, list) => list[rngInt(run, list.length)];

/** @param {import('../types.js').Run} r @param {string} id */
function gainBoon(r, id) {
  r.boons.push(id);
  if (id === 'iron_crown') {
    const max = deriveStats(r).maxHp;
    r.player.hp = Math.min(max, r.player.hp + BOONS.iron_crown.values.heal);
  }
}

/**
 * Apply an enabled option. Mutates r (rng, boons, burdens, hp). The caller advances the floor and then applies the
 * returned floor-start extras (`ward`, `embers`), because advanceFloor resets both.
 * @param {import('../types.js').Run} r @param {number} choice
 * @returns {{ id: string, text: string, gained: string[], lost: string[], ward: boolean, embers: number }}
 */
export function applyCrossroads(r, choice) {
  const id = /** @type {{ id: string }} */ (r.crossroads).id;
  /** @type {string[]} */
  const gained = [];
  /** @type {string[]} */
  const lost = [];
  let text = 'YOU WALK ON';
  let ward = false;
  let embers = 0;
  const p = r.player;
  const getBoon = (list) => {
    const b = pick(r, list);
    gainBoon(r, b);
    gained.push(b);
    return b;
  };
  const getBurden = () => {
    const b = pick(r, burdensLeft(r));
    r.burdens.push(b);
    gained.push(b);
    return b;
  };
  if (choice === 0) {
    switch (id) {
      case 'ash_shrine': {
        p.hp -= CONFIG.crossroads.healCost;
        const b = getBoon(boonsLeft(r));
        text = `BLOOD SPILLED. GAINED ${BOONS[b].name}`;
        break;
      }
      case 'sealed_coffer': {
        const b = getBoon(boonsLeft(r, true));
        const d = getBurden();
        text = `GAINED ${BOONS[b].name}. CURSED WITH ${BURDENS[d].name}`;
        break;
      }
      case 'penitent': {
        const e = pick(r, removable(r));
        r.burdens.splice(e.i, 1);
        p.hp -= CONFIG.crossroads.healCost;
        lost.push(e.id);
        text = `SHED ${BURDENS[e.id].name}. LOST 1 HP`;
        break;
      }
      case 'still_pool':
        p.hp = deriveStats(r).maxHp;
        text = 'FULLY HEALED';
        break;
      case 'wager': {
        const wantBoon = rngInt(r, 2) === 0;
        const boons = boonsLeft(r);
        const useBoon = wantBoon ? boons.length > 0 : burdensLeft(r).length === 0;
        if (useBoon) text = `THE BONES FAVOUR YOU. GAINED ${BOONS[getBoon(boons)].name}`;
        else text = `THE BONES TURN. CURSED WITH ${BURDENS[getBurden()].name}`;
        break;
      }
      default: // ember_well
        embers = CONFIG.crossroads.emberWell;
        text = `NEXT FLOOR STARTS WITH +${embers} EMBERS`;
        break;
    }
  } else if (id === 'still_pool') {
    ward = true;
    text = 'WARDED FOR THE NEXT FLOOR';
  }
  return { id, text, gained, lost, ward, embers };
}
