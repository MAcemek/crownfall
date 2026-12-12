// @ts-check
// Seeded RNG (mulberry32) operating on a uint32 state stored in run.rng.
export function seedState(seed) {
  let s = (Number(seed) || 0) >>> 0;
  s = Math.imul(s ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  s = Math.imul(s ^ (s >>> 13), 0xc2b2ae35) >>> 0;
  return s === 0 ? 0x1234567 : s;
}

export function rngFloat(run) {
  run.rng = (run.rng + 0x6d2b79f5) >>> 0;
  let t = run.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function rngInt(run, n) {
  return Math.floor(rngFloat(run) * n);
}

export function rngPick(run, arr) {
  return arr[rngInt(run, arr.length)];
}

// Returns a new shuffled array (Fisher-Yates); input untouched.
export function rngShuffle(run, arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = rngInt(run, i + 1);
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return a;
}
