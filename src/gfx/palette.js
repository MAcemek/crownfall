// The only colours CROWNFALL may use (SPEC section 13 + v2: GOLD, GOLD_DARK for the crown). Alpha blends of these are fine.
export const C = Object.freeze({
  INK: '#0b0a0c',
  SHADOW: '#16141a',
  DEEP: '#24212a',
  STONE: '#3a3540',
  ASH: '#5d5763',
  FOG: '#8e8693',
  BONE: '#c9c1c7',
  WHITE: '#efe9e4',
  BLOOD: '#b3262e',
  BLOOD_DARK: '#5e1419',
  EMBER: '#e0a040',
  EMBER_DARK: '#8a4f1c',
  GOLD: '#b08d3c',
  GOLD_DARK: '#6e5424',
});

export const W = 384;
export const H = 216;

/** Canvas helper: create an offscreen canvas of the given size. */
export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  return c;
}

export function ctx2d(c) {
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  return g;
}
