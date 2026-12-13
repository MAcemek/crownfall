// @ts-check
// Shared JSDoc typedefs for the rules layer (no runtime code). Run `npm run typecheck`.

/** @typedef {'pawn'|'knight'|'bishop'|'rook'|'queen'|'king'|'regent'|'warden'|'bastion'} PieceType */
/** @typedef {'floor'|'pact'|'sanctuary'|'crossroads'|'won'|'dead'} Phase */
/** @typedef {'normal'|'daily'|'tutorial'} RunMode */
/** @typedef {'regent'|'warden'} BossId */
/** @typedef {'common'|'rare'|'legendary'} Rarity */
/** @typedef {'weapon'|'royal'|'tactical'|'court'} Category */

/** @typedef {{ x: number, y: number }} Tile */

/**
 * @typedef {object} Piece
 * @property {number} id
 * @property {string} type  one of PieceType (a pawn becomes a 'queen' on promotion)
 * @property {number} x
 * @property {number} y
 * @property {number} hp
 * @property {number} maxHp
 * @property {number} cd     turns until it acts (1 = acts after the player's next action)
 * @property {number} cdMax
 * @property {boolean} armorUsed
 */

/** @typedef {{ axis: 'row'|'col', index: number, armed: boolean }} Hazard */

/**
 * @typedef {object} Board
 * @property {number} turn
 * @property {number} reinforceIn
 * @property {{ x: number, y: number, type: string } | null} incoming
 * @property {{ x: number, y: number, type: string }[]} incomingMore  further telegraphed tiles of the same wave (warden pawn walls)
 * @property {number} nextId
 * @property {string} formation
 * @property {Piece[]} pieces
 * @property {Hazard[]} hazards
 * @property {number} bossPhase
 * @property {number} summonIn
 */

/**
 * @typedef {object} Player
 * @property {number} x
 * @property {number} y
 * @property {number} hp
 * @property {number} embers
 * @property {boolean} ward
 * @property {boolean} movedLastTurn
 * @property {number} springIn  Ember Spring counter (0 when unused)
 */

/**
 * @typedef {object} RunStats
 * @property {number} kills
 * @property {number} turns
 * @property {number} kindles
 * @property {number} damageTaken
 * @property {number} floorsCleared
 * @property {boolean} strikeHealUsedThisFloor
 * @property {Record<string, number>} killsByType
 * @property {number[]} floorTurns  turns spent on each cleared floor (the clearing action counts)
 */
/** @typedef {RunStats} Stats */

/** @typedef {{ boon: string, burden: string }} PactEntry */
/** @typedef {{ label: string, desc: string, enabled: boolean, reason?: string }} CrossroadsOption */
/** @typedef {{ id: string, name: string, options: CrossroadsOption[] }} CrossroadsState */
/** @typedef {{ date: string, score: number, floor: number, won: boolean, kills: number, turns: number }} DailyEntry */
/** @typedef {{ boons: string[] }} SanctuaryOffer */

/**
 * @typedef {object} Run
 * @property {number} version
 * @property {RunMode} mode
 * @property {string} [dailyDate]  YYYY-MM-DD, daily runs only
 * @property {{ boon: string, burden: string }} [dailyMods]  daily runs only
 * @property {number} seed
 * @property {number} rng
 * @property {number} ascension
 * @property {number} floor
 * @property {Phase} phase
 * @property {Player} player
 * @property {string[]} boons
 * @property {string[]} burdens
 * @property {string[]} pool
 * @property {string[]} unlocked  meta unlock keys (or unlocked boon ids) this run was created with
 * @property {BossId | null} boss  final boss, decided when floor 13 is generated
 * @property {string[]} seenCrossroads
 * @property {CrossroadsState | null} crossroads  phase 'crossroads' only
 * @property {PactEntry[] | SanctuaryOffer | null} offer
 * @property {number} rerolls  rerolls left on the current pact screen
 * @property {RunStats} stats
 * @property {Board} board
 */

/**
 * @typedef {object} Upgrade
 * @property {string} id
 * @property {string} name
 * @property {string} desc
 * @property {number} stack
 * @property {string} [unlock]
 * @property {string} icon
 * @property {Rarity} rarity
 * @property {Category} category
 * @property {Record<string, number>} values
 */

/** @typedef {{ name: string, desc: string, hp: number, cdMax: number, value: number }} PieceInfo */

/** @typedef {{ x: number, y: number, strike: boolean, knight: boolean, stride: boolean }} LegalMove */

/**
 * @typedef {object} HighScore
 * @property {number} score
 * @property {number} floor
 * @property {boolean} won
 * @property {number} ascension
 * @property {number} seed
 * @property {number} kills
 * @property {number} turns
 * @property {string|number} [date]
 */

/**
 * @typedef {object} Meta
 * @property {number} version
 * @property {number} runs
 * @property {number} wins
 * @property {number} bestFloor
 * @property {number} totalKills
 * @property {string[]} unlocked
 * @property {number} maxAscension
 * @property {Record<string, number>} bestByAscension
 * @property {HighScore[]} highScores
 * @property {DailyEntry[]} dailies  newest first, max CONFIG.daily.keep
 */

/**
 * @typedef {object} ScoreResult
 * @property {number} total
 * @property {{ floors: number, kills: number, boss: number, victory: number, speed: number, damage: number, multiplier: number }} breakdown
 */

/**
 * @typedef {{ type: 'move', x: number, y: number }
 *   | { type: 'burst', angle: number }
 *   | { type: 'kindle' }
 *   | { type: 'choosePact', index: number }
 *   | { type: 'reroll' }
 *   | { type: 'crossroads', choice: number }
 *   | { type: 'sanctuary', choice: 'heal' }
 *   | { type: 'sanctuary', choice: 'boon', index: number }} Action
 */

/**
 * @typedef {{ t: 'playerMove', from: Tile, to: Tile, stride?: boolean }
 *   | { t: 'strike', id: number, from: Tile, to: Tile, dmg: number }
 *   | { t: 'burst', angle: number, rays: { pts: number[][], hits: number[] }[] }
 *   | { t: 'damage', id: number, amount: number, hp: number }
 *   | { t: 'armor', id: number }
 *   | { t: 'stun', id: number, cd: number }
 *   | { t: 'kill', id: number, type: string, x: number, y: number, cause: 'burst'|'strike'|'volatile'|'kindle' }
 *   | { t: 'kindle', amount: number, embers: number, ward: boolean }
 *   | { t: 'hazardStrike', axis: 'row'|'col', index: number, hit: boolean }
 *   | { t: 'hazardWarn', axis: 'row'|'col', index: number }
 *   | { t: 'enemyPhase' }
 *   | { t: 'enemyAttack', id: number, from: Tile, to: Tile }
 *   | { t: 'playerHurt', amount: number, hp: number, blocked: boolean }
 *   | { t: 'enemyMove', id: number, from: Tile, to: Tile }
 *   | { t: 'promote', id: number }
 *   | { t: 'spawn', piece: Piece }
 *   | { t: 'incoming', x: number, y: number, type: string }
 *   | { t: 'bossPhase', phase: number }
 *   | { t: 'floorClear', floor: number }
 *   | { t: 'playerDeath' }
 *   | { t: 'victory' }
 *   | { t: 'newFloor', floor: number }
 *   | { t: 'ember', embers: number }
 *   | { t: 'heal', amount: number, hp: number }
 *   | { t: 'reroll' }
 *   | { t: 'shielded', id: number }
 *   | { t: 'crossroads', id: string, choice: number, text: string, gained: string[], lost: string[], hp: number }} GameEvent
 */

/**
 * @typedef {object} AiContext
 * @property {Board} board
 * @property {Piece} piece
 * @property {Tile} player
 * @property {string[]} burdens
 * @property {Map<string, Piece>} occupancy  every piece except the mover, keyed "x,y"
 */

/**
 * @typedef {object} DerivedStats  derived player stats (deriveStats result)
 * @property {number} shards
 * @property {number} spreadDeg
 * @property {number} range
 * @property {number} maxEmbers
 * @property {number} maxHp
 * @property {number} kindleAmount
 * @property {number} strikeDmg
 * @property {number} damagePerShard
 * @property {boolean} piercing
 * @property {boolean} ricochet
 * @property {boolean} searing
 * @property {boolean} emberHarvest
 * @property {boolean} wardOfAsh
 * @property {boolean} firstLight
 * @property {boolean} salvage
 * @property {boolean} knightsGait
 * @property {boolean} volatileDead
 * @property {boolean} regicide
 * @property {boolean} hourglass
 * @property {boolean} vampiric
 * @property {number} emberCore       extra damage from the first shard on each piece (0 = none)
 * @property {number} emberSpring     turns between spring Embers (0 = none)
 * @property {number} brazier         extra Embers at floor start (0 = none)
 * @property {boolean} royalStride
 * @property {boolean} omen
 * @property {number} tribute         extra pact entries (0 = none)
 * @property {number} secondThoughts  rerolls granted per pact screen
 * @property {number} startEmbers     Embers at floor start (maxEmbers + brazier)
 * @property {boolean} plated
 * @property {boolean} heavyBlows
 * @property {boolean} vengeance
 * @property {boolean} earlyPromotion
 * @property {number} emberTithe      Embers refunded by a killing burst (0 = none)
 * @property {number} cinderRing      damage Kindle deals to adjacent foes (0 = none)
 * @property {number} lastStand       extra shards while at 1 HP (0 = none owned)
 * @property {number} executioner     extra strike damage vs half-HP pieces (0 = none)
 */

/**
 * @typedef {object} Config
 * @property {{ hp: number, strikeDmg: number, startEmbers: number }} player
 * @property {{ shards: number, damagePerShard: number, spreadDeg: number, focusedSpreadDeg: number, range: number, maxEmbers: number, kindleAmount: number, rayStep: number }} weapon
 * @property {Record<string, { hp: number, cdMax: number, value: number }>} pieces
 * @property {{ budgets: number[], bossFloor: number, maxPieces: number, sanctuaryFloors: number[], bishopRookFrom: number, queenFrom: number, queenCapMid: number, queenLateFrom: number, queenCapLate: number, fillKnightFrom: number, balanceFrom: number, balanceWeights: { knight: number, bishop: number, rook: number, queen: number }, kingXMin: number, kingXSpan: number, initialCdBase: number, strictTries: number, maxTries: number, startX: number, startY: number, clearHeal: number, reinforce: { base: number, minInterval: number, levyMin: number, absoluteMin: number, retryIn: number, spawnCdBonus: number, knightFrom: number, mixedFrom: number, rookFrom: number } }} floors
 * @property {{ layout: [string, number, number][], regentHp: number, regentReach: number, phase2Hp: number, phase3Hp: number, phase3CdMax: number, firstSummonIn: number, summonEvery: number, summonRetry: number, hazardDamage: number, wardenLayout: [string, number, number][], wardenHp: number, wardenReach: number, wardenPhase2Hp: number, wardenPhase3Hp: number, wardenPhase3CdMax: number, wardenPhase3Steps: number, shieldCap: number, wallEvery: number, wallSize: number, wallRow: number, wallRetry: number }} boss
 * @property {{ keep: number }} daily
 * @property {{ floors: number[], healCost: number, emberWell: number }} crossroads
 * @property {{ floor: number, killPerValue: number, boss: number, victory: number, parTurns: number, perTurnUnderPar: number, perDamage: number, perAscension: number }} score
 * @property {{ enemyDamage: number }} combat
 * @property {{ common: number, rare: number, legendary: number }} rarityWeights
 * @property {{ pactSize: number, sanctuarySize: number, maxHighScores: number }} offers
 */

export {};
