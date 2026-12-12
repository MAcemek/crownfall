// Central animation timings. Times in ms unless noted. Speeds in tiles per second.
export const FX = {
  shardSpeed: 30, // shard streak head speed (tiles/s)
  shardTail: 26, // px
  playerHopSpeed: 9, // tiles/s for the King's hop
  enemyHopSpeed: 7.5, // tiles/s for enemy hops (min duration applies)
  hopMin: 90,
  hopMax: 260,
  strikeDur: 160,
  strikeWait: 85,
  windup: 110, // enemy lean-back before the lunge
  lunge: 170,
  enemyAttackWait: 90,
  enemyBeat: 90, // pause between the player's phase and the court moving
  burstWait: 130,
  recoil: 180,
  kindleDur: 560,
  kindleWait: 280,
  hurtDur: 300,
  deathDur: 1200,
  invalidDur: 320,
  lightPop: 220,
  light: { radius: 30, alpha: 0.2, flickerHz: 7, flickerAmp: 0.05, popRadius: 52, popAlpha: 0.5 },
  speeds: { NORMAL: 1, FAST: 0.5, INSTANT: 0 },
};

/** Speed multiplier from settings (NORMAL 1, FAST 0.5, INSTANT 0). */
export function speedOf(settings) {
  const k = settings && settings.animSpeed;
  return k in FX.speeds ? FX.speeds[k] : 1;
}

/** Duration of a hop covering `dist` tiles at `speed` tiles/s, clamped. */
export function hopMs(dist, speed) {
  return Math.max(FX.hopMin, Math.min(FX.hopMax, (dist / speed) * 1000));
}
