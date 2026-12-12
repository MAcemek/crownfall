// Original hand-designed pixel art. Sprites are authored as body masks ('#') plus detail letters;
// an auto-shader lights them from the left/top and bakes a 1px INK outline.
//   a ASH  f FOG  d DEEP  s SHADOW  i INK  r BLOOD  R BLOOD_DARK  e EMBER  E EMBER_DARK
//   b BONE w WHITE t STONE  c = floating-crown stone (boss)
import { C, makeCanvas, ctx2d } from './palette.js';

const COL = {
  a: C.ASH, f: C.FOG, d: C.DEEP, s: C.SHADOW, i: C.INK, r: C.BLOOD, R: C.BLOOD_DARK,
  e: C.EMBER, E: C.EMBER_DARK, b: C.BONE, w: C.WHITE, t: C.STONE,
};

const ENEMY_SHADE = { top: 'f', left: 'a', right: 'a', bottom: 's', inL: 'd', inR: 's' };
const PLAYER_SHADE = { top: 'w', left: 'w', right: 'f', bottom: 'f', inL: 'b', inR: 'b' };

const mirror = (r) => r.split('').reverse().join('');

const DEFS = {
  pawn: {
    w: 16, h: 20, shade: ENEMY_SHADE,
    half: [
      '........', '........', '.....###', '....####', '....####', '....####', '.....###', '......##',
      '.....###', '....####', '......##', '.....###', '.....###', '....####', '...#####', '..######',
      '..######', '.#######', '.#######', '........',
    ],
  },
  bishop: {
    w: 16, h: 20, shade: ENEMY_SHADE,
    half: [
      '........', '.......#', '......##', '.....###', '.....##i', '....###i', '....###i', '....####',
      '....####', '.....###', '...#####', '.....###', '......##', '.....###', '....####', '...#####',
      '..######', '..######', '..######', '........',
    ],
  },
  rook: {
    w: 16, h: 20, shade: ENEMY_SHADE,
    half: [
      '........', '........', '..##.###', '..##.###', '..######', '...#####', '....####', '....####',
      '....###i', '....###i', '....####', '....####', '....####', '...#####', '..######', '..######',
      '.#######', '.#######', '.#######', '........',
    ],
  },
  queen: {
    w: 16, h: 20, shade: ENEMY_SHADE,
    half: [
      '........', '.......#', '.....#.#', '..#..#.#', '..#..###', '..######', '..######', '...#####',
      '....#r##', '....####', '.....###', '....####', '...#####', '...#####', '..######', '..######',
      '.#######', '.#######', '.#######', '........',
    ],
  },
  king: {
    w: 16, h: 20, shade: ENEMY_SHADE,
    half: [
      '........', '.......#', '.....###', '.....###', '.......#', '.......#', '..#..#.#', '..######',
      '..######', '...##r##', '....####', '...#####', '..######', '..######', '.#######', '.#######',
      '.#######', '.#######', '.#######', '........',
    ],
  },
  player: {
    w: 16, h: 20, shade: PLAYER_SHADE,
    half: [
      '........', '.......#', '.....###', '.......#', '..#..#.#', '..####Ee', '..######', '...#####',
      '...#####', '...##i##', '....####', '...#####', '..######', '..######', '.#######', '.#######',
      '.#######', '.#######', '.#######', '........',
    ],
  },
  knight: {
    w: 16, h: 20, shade: ENEMY_SHADE,
    full: [
      '................', '................', '........##.##...', '.......######...',
      '.....#########..', '...##r########..', '..#############.', '.i#############.',
      '.##############.', '..############..', '....###########.', '......#########.',
      '......#########.', '.....##########.', '....###########.', '...############.',
      '..#############.', '..#############.', '..#############.', '................',
    ],
  },
  regent: {
    w: 24, h: 28, shade: ENEMY_SHADE,
    half: [
      '............', '...........c', '....c...c..c', '....c...c.cc', '....cc..cccr', '....cccccccc',
      '....cccccccc', '............', '............', '......######', '....########',
      '...##iiiiiii', '..###iirriii', '..###iirriii', '..###iiiiiii', '..####iiiiii',
      '..#####iiiii', '...#########', '...#######ii', '..########ii', '..########ii',
      '.#########ii', '.#########ii', '.#########ii', '.####.######', '.###..#.####',
      '.#....#...#.', '............',
    ],
  },
};

// ---------------------------------------------------------------- build
function expand(def) {
  if (def.full) return def.full.slice();
  return def.half.map((r) => r + mirror(r));
}

function shadeMask(rows, shade, h) {
  const w = rows[0].length;
  const solid = (x, y) => x >= 0 && y >= 0 && x < w && y < h && rows[y][x] !== '.';
  const out = [];
  for (let y = 0; y < h; y++) {
    let line = '';
    for (let x = 0; x < w; x++) {
      const ch = rows[y][x];
      if (ch === '#') {
        let o;
        if (!solid(x, y - 1)) o = shade.top;
        else if (!solid(x - 1, y)) o = shade.left;
        else if (!solid(x + 1, y)) o = shade.right;
        else if (!solid(x, y + 1)) o = shade.bottom;
        else {
          o = x < w / 2 ? shade.inL : shade.inR;
          if (y >= 12 && (x === 6 || x === 9 || x === 5 || x === w - 6)) o = o === shade.inL ? shade.inR : shade.inL;
        }
        line += o;
      } else if (ch === 'c') {
        if (!solid(x, y - 1)) line += 'b';
        else if (!solid(x - 1, y)) line += 'f';
        else line += 'a';
      } else line += ch;
    }
    out.push(line);
  }
  return out;
}

function breathe(rows, h) {
  const split = Math.round(h * 0.6);
  const out = [];
  for (let y = 0; y < h; y++) out.push(rows[y < split ? y + 1 : y] || rows[y]);
  return out;
}

function bake(rows, w, h) {
  const cv = makeCanvas(w, h);
  const g = ctx2d(cv);
  const has = (x, y) => x >= 0 && y >= 0 && x < w && y < h && rows[y][x] !== '.';
  g.fillStyle = C.INK;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (has(x, y)) continue;
      let near = false;
      for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) if (has(x + dx, y + dy)) { near = true; break; }
      if (near) g.fillRect(x, y, 1, 1);
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ch = rows[y][x];
      if (ch !== '.') {
        g.fillStyle = COL[ch] || C.FOG;
        g.fillRect(x, y, 1, 1);
      }
    }
  }
  return cv;
}

const SPR = {};
for (const [type, def] of Object.entries(DEFS)) {
  const masks = expand(def);
  if (masks.length !== def.h || masks.some((r) => r.length !== def.w)) console.warn('sprite size mismatch:', type, masks.length, masks.map((r) => r.length).join(','));
  const f0 = shadeMask(masks, def.shade, def.h);
  const f1 = breathe(f0, def.h);
  SPR[type] = { w: def.w, h: def.h, rows: [f0, f1], cv: [bake(f0, def.w, def.h), bake(f1, def.w, def.h)], tint: new Map(), outline: new Map() };
}

export const SPRITE_TYPES = Object.keys(SPR);
export function spriteSize(type) {
  const s = SPR[type] || SPR.pawn;
  return { w: s.w, h: s.h };
}

function tinted(type, frame, color) {
  const s = SPR[type] || SPR.pawn;
  const key = frame + color;
  let c = s.tint.get(key);
  if (!c) {
    c = makeCanvas(s.w, s.h);
    const g = ctx2d(c);
    g.drawImage(s.cv[frame], 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = color;
    g.fillRect(0, 0, s.w, s.h);
    s.tint.set(key, c);
  }
  return c;
}

function outlineCanvas(type, frame, color) {
  const s = SPR[type] || SPR.pawn;
  const key = frame + color;
  let c = s.outline.get(key);
  if (!c) {
    const sil = tinted(type, frame, color);
    c = makeCanvas(s.w + 2, s.h + 2);
    const g = ctx2d(c);
    for (const [dx, dy] of [[0, 1], [2, 1], [1, 0], [1, 2], [0, 0], [2, 0], [0, 2], [2, 2]]) g.drawImage(sil, dx, dy);
    s.outline.set(key, c);
  }
  return c;
}

/**
 * Draw a sprite anchored at bottom-centre (cx, by).
 * opts: frame 0|1, tint colour (silhouette), alpha, sx, sy (scale)
 */
export function drawSprite(ctx, type, cx, by, opts = {}) {
  const s = SPR[type] || SPR.pawn;
  const { frame = 0, tint = null, alpha = 1, sx = 1, sy = 1 } = opts;
  const src = tint ? tinted(type, frame & 1, tint) : s.cv[frame & 1];
  const dw = Math.max(1, Math.round(s.w * sx));
  const dh = Math.max(1, Math.round(s.h * sy));
  const x = Math.round(cx - dw / 2);
  const y = Math.round(by - dh);
  const pa = ctx.globalAlpha;
  ctx.globalAlpha = pa * alpha;
  if (dw === s.w && dh === s.h) ctx.drawImage(src, x, y);
  else ctx.drawImage(src, 0, 0, s.w, s.h, x, y, dw, dh);
  ctx.globalAlpha = pa;
}

/** Coloured 1px halo around the silhouette (drawn behind the sprite). */
export function drawSpriteOutline(ctx, type, cx, by, color, opts = {}) {
  const s = SPR[type] || SPR.pawn;
  const { frame = 0, alpha = 1, sx = 1, sy = 1 } = opts;
  const c = outlineCanvas(type, frame & 1, color);
  const dw = Math.round((s.w + 2) * sx);
  const dh = Math.round((s.h + 2) * sy);
  const x = Math.round(cx - dw / 2);
  const y = Math.round(by - Math.round(s.h * sy)) - 1;
  const pa = ctx.globalAlpha;
  ctx.globalAlpha = pa * alpha;
  ctx.drawImage(c, 0, 0, s.w + 2, s.h + 2, x, y, dw, dh);
  ctx.globalAlpha = pa;
}

/** Half-scale roster icon, top-left at (x,y). */
export function drawMini(ctx, type, x, y, opts = {}) {
  const s = SPR[type] || SPR.pawn;
  const k = type === 'regent' ? 0.375 : 0.5;
  const dw = Math.round(s.w * k);
  const dh = Math.round(s.h * k);
  const pa = ctx.globalAlpha;
  ctx.globalAlpha = pa * (opts.alpha ?? 1);
  const src = opts.tint ? tinted(type, 0, opts.tint) : s.cv[0];
  ctx.drawImage(src, 0, 0, s.w, s.h, x, y, dw, dh);
  ctx.globalAlpha = pa;
  return { w: dw, h: dh };
}

/** Non-outline pixel list of frame 0 for crumble effects. */
const pixCache = {};
export function spritePixels(type) {
  if (pixCache[type]) return pixCache[type];
  const s = SPR[type] || SPR.pawn;
  const out = [];
  for (let y = 0; y < s.h; y++) {
    for (let x = 0; x < s.w; x++) {
      const ch = s.rows[0][y][x];
      if (ch !== '.') out.push({ x, y, c: COL[ch] || C.FOG });
    }
  }
  pixCache[type] = out;
  return out;
}

// ---------------------------------------------------------------- icons (8x8)
const ICON_DEFS = {
  heart: ['.rr..rr.', 'rwrrrrrr', 'rrrrrrrr', 'rrrrrrrr', '.rrrrrr.', '..rrrr..', '...rr...', '........'],
  heartEmpty: ['.aa..aa.', 'a..aa..a', 'a......a', 'a......a', '.a....a.', '..a..a..', '...aa...', '........'],
  ember: ['....e...', '...ee...', '..eeee..', '.eeeeee.', '.eewwee.', '.eewwee.', '..eeee..', '........'],
  emberEmpty: ['....E...', '...E.E..', '..E..E..', '.E....E.', '.E....E.', '.E....E.', '..EEEE..', '........'],
  ward: ['.bbbbbb.', 'bbwbbbbb', 'bbwbbbbb', 'bbbbbbbb', 'bbbbbbbb', '.bbbbbb.', '..bbbb..', '...bb...'],
  skull: ['..ffff..', '.ffffff.', 'ffffffff', 'fiiffiif', 'fiiffiif', '.ffffff.', '..f..f..', '.f.ff.f.'],
  skullRed: ['..rrrr..', '.rrrrrr.', 'rrrrrrrr', 'riirriir', 'riirriir', '.rrrrrr.', '..r..r..', '.r.rr.r.'],
  pip: ['........', '........', '..aa....', '..aa....', '........', '........', '........', '........'],
  swords: ['r.....r.', '.r...r..', '..r.r...', '...r....', '..r.r...', '.r...r..', 'r.....r.', '........'],
  cross: ['b.b.....', '.b......', 'b.b.....', '........', '........', '........', '........', '........'],
};
const ICONS = {};
for (const [name, rows] of Object.entries(ICON_DEFS)) {
  const cv = makeCanvas(8, 8);
  const g = ctx2d(cv);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const ch = rows[y][x];
    if (ch !== '.') {
      g.fillStyle = ch === 'r' ? C.BLOOD : COL[ch] || C.FOG;
      g.fillRect(x, y, 1, 1);
    }
  }
  ICONS[name] = cv;
}

export function drawIcon(ctx, name, x, y, alpha = 1) {
  const cv = ICONS[name];
  if (!cv) return;
  const pa = ctx.globalAlpha;
  ctx.globalAlpha = pa * alpha;
  ctx.drawImage(cv, Math.round(x), Math.round(y));
  ctx.globalAlpha = pa;
}

export const ICON_NAMES = Object.keys(ICONS);
