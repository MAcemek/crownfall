// Own 5x7 bitmap font. Glyphs are bit-strings: rows separated by '|', '#' = lit pixel.
import { makeCanvas, ctx2d, C } from './palette.js';

const G = {
  A: '.###.|#...#|#...#|#####|#...#|#...#|#...#',
  B: '####.|#...#|#...#|####.|#...#|#...#|####.',
  C: '.###.|#...#|#....|#....|#....|#...#|.###.',
  D: '####.|#...#|#...#|#...#|#...#|#...#|####.',
  E: '#####|#....|#....|####.|#....|#....|#####',
  F: '#####|#....|#....|####.|#....|#....|#....',
  G: '.###.|#...#|#....|#.###|#...#|#...#|.###.',
  H: '#...#|#...#|#...#|#####|#...#|#...#|#...#',
  I: '###|.#.|.#.|.#.|.#.|.#.|###',
  J: '..###|....#|....#|....#|....#|#...#|.###.',
  K: '#...#|#..#.|#.#..|##...|#.#..|#..#.|#...#',
  L: '#....|#....|#....|#....|#....|#....|#####',
  M: '#...#|##.##|#.#.#|#.#.#|#...#|#...#|#...#',
  N: '#...#|##..#|#.#.#|#..##|#...#|#...#|#...#',
  O: '.###.|#...#|#...#|#...#|#...#|#...#|.###.',
  P: '####.|#...#|#...#|####.|#....|#....|#....',
  Q: '.###.|#...#|#...#|#...#|#.#.#|#..#.|.##.#',
  R: '####.|#...#|#...#|####.|#.#..|#..#.|#...#',
  S: '.####|#....|#....|.###.|....#|....#|####.',
  T: '#####|..#..|..#..|..#..|..#..|..#..|..#..',
  U: '#...#|#...#|#...#|#...#|#...#|#...#|.###.',
  V: '#...#|#...#|#...#|#...#|#...#|.#.#.|..#..',
  W: '#...#|#...#|#...#|#.#.#|#.#.#|##.##|#...#',
  X: '#...#|#...#|.#.#.|..#..|.#.#.|#...#|#...#',
  Y: '#...#|#...#|.#.#.|..#..|..#..|..#..|..#..',
  Z: '#####|....#|...#.|..#..|.#...|#....|#####',
  0: '.###.|#...#|#..##|#.#.#|##..#|#...#|.###.',
  1: '.#.|##.|.#.|.#.|.#.|.#.|###',
  2: '.###.|#...#|....#|...#.|..#..|.#...|#####',
  3: '####.|....#|....#|.###.|....#|....#|####.',
  4: '...#.|..##.|.#.#.|#..#.|#####|...#.|...#.',
  5: '#####|#....|####.|....#|....#|#...#|.###.',
  6: '.###.|#....|#....|####.|#...#|#...#|.###.',
  7: '#####|....#|...#.|..#..|.#...|.#...|.#...',
  8: '.###.|#...#|#...#|.###.|#...#|#...#|.###.',
  9: '.###.|#...#|#...#|.####|....#|....#|.###.',
  '.': '.|.|.|.|.|.|#',
  ',': '..|..|..|..|.#|.#|#.',
  ':': '.|.|#|.|.|#|.',
  ';': '..|.#|..|..|.#|.#|#.',
  '!': '#|#|#|#|#|.|#',
  '?': '.###.|#...#|....#|...#.|..#..|.....|..#..',
  "'": '#|#|.|.|.|.|.',
  '"': '#.#|#.#|...|...|...|...|...',
  '-': '...|...|...|###|...|...|...',
  '+': '...|.#.|.#.|###|.#.|.#.|...',
  '/': '..#|..#|.#.|.#.|.#.|#..|#..',
  '(': '.#|#.|#.|#.|#.|#.|.#',
  ')': '#.|.#|.#|.#|.#|.#|#.',
  '[': '##|#.|#.|#.|#.|#.|##',
  ']': '##|.#|.#|.#|.#|.#|##',
  '%': '##..#|##..#|...#.|..#..|.#...|#..##|#..##',
  '#': '.#.#.|#####|.#.#.|#####|.#.#.|.....|.....',
  '<': '...|..#|.#.|#..|.#.|..#|...',
  '>': '...|#..|.#.|..#|.#.|#..|...',
  '=': '.....|.....|#####|.....|#####|.....|.....',
  '*': '.....|#.#.#|.###.|#####|.###.|#.#.#|.....',
  '_': '.....|.....|.....|.....|.....|.....|#####',
  // icons (private-use mapping)
  '@': '.....|.#.#.|#####|#####|.###.|..#..|.....', // heart
  $: '..#..|..#..|.###.|.####|#####|#####|.###.', // ember flame
  '&': '.###.|#####|#.#.#|#####|.###.|.#.#.|.....', // skull
  '^': '#####|#####|#####|#####|.###.|..#..|.....', // shield
  '~': '..#..|..##.|#####|..##.|..#..|.....|.....', // arrow
};

const ALIAS = { '—': '-', '–': '-', '·': '.', '’': "'", '×': 'X' };

const glyphs = {};
for (const k of Object.keys(G)) {
  const rows = G[k].split('|');
  glyphs[k] = { rows, w: rows[0].length };
}
const SPACE_W = 3;

const cache = new Map();

function glyphCanvas(ch, color, scale) {
  const key = ch + '|' + color + '|' + scale;
  let c = cache.get(key);
  if (c) return c;
  const g = glyphs[ch];
  c = makeCanvas(g.w * scale, 7 * scale);
  const x = ctx2d(c);
  x.fillStyle = color;
  for (let r = 0; r < g.rows.length; r++) {
    for (let i = 0; i < g.w; i++) {
      if (g.rows[r][i] === '#') x.fillRect(i * scale, r * scale, scale, scale);
    }
  }
  cache.set(key, c);
  return c;
}

function norm(str) {
  let s = String(str).toUpperCase();
  let out = '';
  for (const ch of s) out += ALIAS[ch] || ch;
  return out;
}

function adv(ch, scale) {
  if (ch === ' ') return (SPACE_W + 1) * scale;
  const g = glyphs[ch];
  return g ? (g.w + 1) * scale : (SPACE_W + 1) * scale;
}

export function measure(str, scale = 1) {
  const lines = norm(str).split('\n');
  let best = 0;
  for (const line of lines) {
    let w = 0;
    for (const ch of line) w += adv(ch, scale);
    if (w > 0) w -= scale;
    if (w > best) best = w;
  }
  return best;
}

export const LINE_H = 9;

/**
 * Draw text. opts: align 'left'|'center'|'right', shadow (bool or colour), scale (int), alpha.
 * Returns the width drawn (of the widest line).
 */
export function drawText(ctx, str, x, y, color = C.BONE, opts = {}) {
  const { align = 'left', shadow = false, scale = 1, alpha = 1 } = opts;
  const lines = norm(str).split('\n');
  const prevAlpha = ctx.globalAlpha;
  let widest = 0;
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    let w = 0;
    for (const ch of line) w += adv(ch, scale);
    if (w > 0) w -= scale;
    widest = Math.max(widest, w);
    let cx = Math.round(x);
    if (align === 'center') cx = Math.round(x - w / 2);
    else if (align === 'right') cx = Math.round(x - w);
    const cy = Math.round(y) + li * LINE_H * scale;
    for (const pass of shadow ? [1, 0] : [0]) {
      let px = cx;
      const col = pass ? (typeof shadow === 'string' ? shadow : C.INK) : color;
      const ox = pass ? scale : 0;
      for (const ch of line) {
        if (ch !== ' ' && glyphs[ch]) {
          ctx.globalAlpha = prevAlpha * alpha;
          ctx.drawImage(glyphCanvas(ch, col, scale), px + ox, cy + ox);
        }
        px += adv(ch, scale);
      }
    }
  }
  ctx.globalAlpha = prevAlpha;
  return widest;
}

/** Word-wrap to a pixel width. Returns array of lines. */
export function wrapText(str, maxW, scale = 1) {
  const words = norm(str).split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? cur + ' ' + w : w;
    if (measure(test, scale) <= maxW || !cur) cur = test;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

/** Truncate with ".." so the text fits maxW. */
export function fit(str, maxW, scale = 1) {
  let s = norm(str);
  if (measure(s, scale) <= maxW) return s;
  while (s.length > 1 && measure(s + '..', scale) > maxW) s = s.slice(0, -1);
  return s + '..';
}

/** Draw an icon glyph (@ heart, $ ember, & skull, ^ shield, ~ arrow). */
export function drawIconGlyph(ctx, ch, x, y, color) {
  drawText(ctx, ch, x, y, color);
}
