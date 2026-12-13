// Original hand-designed pixel art. Sprites are authored as body masks ('#') plus detail letters;
// an auto-shader lights them from the left/top and bakes a 1px INK outline.
//   a ASH  f FOG  d DEEP  s SHADOW  i INK  r BLOOD  R BLOOD_DARK  e EMBER  E EMBER_DARK
//   b BONE w WHITE t STONE  c = floating-crown stone (boss)
import { C, makeCanvas, ctx2d } from './palette.js';
import { ICON12 } from './icons.js';

const COL = {
  a: C.ASH, f: C.FOG, d: C.DEEP, s: C.SHADOW, i: C.INK, r: C.BLOOD, R: C.BLOOD_DARK,
  e: C.EMBER, E: C.EMBER_DARK, b: C.BONE, w: C.WHITE, t: C.STONE, g: C.GOLD, G: C.GOLD_DARK,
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
  // v3: the Gilded Warden (boss) - gold-trimmed plate, glowing visor, plume. Letters g/G are gold, e ember.
  warden: {
    w: 24, h: 28, shade: ENEMY_SHADE,
    half: [
      '............',
      '...........g',
      '..........gg',
      '.........ggG',
      '.......#####',
      '......######',
      '.....#######',
      '.....#iiiiii',
      '.....#iieeei',
      '.....#iiiiii',
      '.....#######',
      '......ggGGGG',
      '..gggggggggg',
      '.gggGggggggg',
      '.gGGggg#####',
      '.gGGgg######',
      '..gGg#######',
      '...g########',
      '...#########',
      '...#ggggggGG',
      '...#########',
      '..##########',
      '..##########',
      '.###########',
      '.###########',
      '.###########',
      '.####.######',
      '.###..#.####',
    ],
  },
  // v3: the Bastion - squat gold-banded bulwark that shields the Warden.
  bastion: {
    w: 16, h: 20, shade: ENEMY_SHADE,
    half: [
      '........', '........', '........', '.gg..ggg', '.##..###', '.#######',
      'gGGGGGGG', '.#######', '.#######', '.#####ii', '.#####ii', '.#######',
      '.#######', 'gGGGGGGG', '.#######', '.#######', '.#######', 'gg######',
      '########', '########',
    ],
  },
};

// ---------------------------------------------------------------- build
function expand(def) {
  if (def.full) return def.full.slice();
  return def.half.map((r) => r + mirror(r));
}

function shadeMask(rows, shade, h, folds) {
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
          const fold = folds ? folds(x, y) : y >= 12 && (x === 6 || x === 9 || x === 5 || x === w - 6);
          if (fold) o = o === shade.inL ? shade.inR : shade.inL;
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

// ---------------------------------------------------------------- the King (original art, facing right)
// 16x20 body authored crownless-friendly: gold letters in rows 1-5 are the crown, stripped for the
// death sequence. Poses are derived from this one drawing on a 24x24 canvas (room for the raised arm).
const KING_BASE = [
  '................',
  '.......gg.......',
  '.....gggggg.....',
  '.......gg.......',
  '....g..GG..g....',
  '....gGgGGgGg....',
  '....########....',
  '....##i###i#....',
  '....########....',
  '.....######.....',
  '...##########...',
  '..############..',
  '..#####ee#####..',
  '..############..',
  '.##############.',
  '.##############.',
  '.#####gGGg#####.',
  '################',
  '################',
  '................',
];
const KG = { w: 24, h: 24, ox: 4, oy: 4 };
export const POSE = { idle0: 0, idle1: 1, walkA: 2, walkB: 3, aim: 4, recoil: 5, kindle: 6, hurt: 7, nocrown: 8, cracked: 9 };

function kingGrid() {
  const g = Array.from({ length: KG.h }, () => Array(KG.w).fill('.'));
  KING_BASE.forEach((r, y) => [...r].forEach((ch, x) => { g[y + KG.oy][x + KG.ox] = ch; }));
  return g;
}
const copyG = (g) => g.map((r) => r.slice());
function shiftRows(g, y0, y1, dx) {
  for (let y = y0; y <= y1; y++) {
    const row = Array(KG.w).fill('.');
    for (let x = 0; x < KG.w; x++) {
      const nx = x + dx;
      if (nx >= 0 && nx < KG.w) row[nx] = g[y][x];
    }
    g[y] = row;
  }
}
function put(g, list, ch) {
  for (const [x, y, c] of list) if (x >= 0 && y >= 0 && x < KG.w && y < KG.h) g[y][x] = c || ch;
}
function stripCrown(g) {
  for (let y = KG.oy + 1; y <= KG.oy + 5; y++) for (let x = 0; x < KG.w; x++) if (g[y][x] === 'g' || g[y][x] === 'G') g[y][x] = '.';
}
const TOP = KG.oy + 13; // last upper-body row that leans

function orb(g, cx, cy) {
  put(g, [[cx, cy - 2, 'E'], [cx - 1, cy - 1, 'E'], [cx, cy - 1, 'e'], [cx + 1, cy - 1, 'E'],
    [cx - 2, cy, 'E'], [cx - 1, cy, 'e'], [cx, cy, 'w'], [cx + 1, cy, 'e'], [cx + 2, cy, 'E'],
    [cx - 1, cy + 1, 'E'], [cx, cy + 1, 'e'], [cx + 1, cy + 1, 'E'], [cx, cy + 2, 'E']]);
}

function kingPoses() {
  const base = kingGrid();
  const poses = [];
  poses[POSE.idle0] = copyG(base);
  poses[POSE.idle1] = null; // built from idle0 after shading (breathing)
  const wa = copyG(base);
  shiftRows(wa, 0, TOP, 1);
  put(wa, [[7, 22], [8, 22], [9, 22]], '.');
  poses[POSE.walkA] = wa;
  const wb = copyG(base);
  put(wb, [[14, 22], [15, 22], [16, 22]], '.');
  put(wb, [[11, 22], [12, 22]], 'w');
  poses[POSE.walkB] = wb;
  const aim = copyG(base);
  shiftRows(aim, 0, TOP, 1);
  put(aim, [[19, 15, '#'], [19, 14, '#'], [20, 13, '#'], [21, 12, 'b']]);
  orb(aim, 21, 9);
  poses[POSE.aim] = aim;
  const rc = copyG(base);
  shiftRows(rc, 0, TOP, -2);
  shiftRows(rc, TOP + 1, TOP + 3, -1);
  put(rc, [[16, 15, '#'], [16, 14, '#'], [17, 13, '#'], [18, 12, 'b']]);
  put(rc, [[19, 7, 'w'], [19, 8, 'w'], [19, 9, 'w'], [19, 10, 'w'], [19, 11, 'w'], [17, 9, 'w'], [18, 9, 'w'], [20, 9, 'w'], [21, 9, 'w'],
    [18, 8, 'e'], [20, 8, 'e'], [18, 10, 'e'], [20, 10, 'e'], [17, 7, 'E'], [21, 7, 'E'], [17, 11, 'E'], [21, 11, 'E'], [22, 9, 'E'], [16, 9, 'E']]);
  poses[POSE.recoil] = rc;
  const kd = copyG(base);
  // crouch: drop three torso rows, lowering the head
  const rows = kd.slice();
  const out = rows.map((r, y) => (y < 3 ? Array(KG.w).fill('.') : y < 19 ? rows[y - 3].slice() : r.slice()));
  put(out, [[2, 16, 'E'], [3, 18, 'e'], [2, 20, 'E'], [21, 15, 'E'], [20, 18, 'e'], [21, 20, 'E'], [10, 3, 'e'], [14, 2, 'E'], [12, 1, 'w'],
    [10, 19, 'e'], [11, 19, 'w'], [12, 19, 'w'], [13, 19, 'e'], [11, 18, 'e'], [12, 18, 'e'], [1, 19, 'E'], [22, 17, 'e']]);
  poses[POSE.kindle] = out;
  const hu = copyG(base);
  shiftRows(hu, 0, TOP, -2);
  shiftRows(hu, TOP + 1, TOP + 3, -1);
  for (let x = 0; x < KG.w; x++) if (hu[KG.oy + 7][x] === 'i') hu[KG.oy + 7][x] = 'r';
  put(hu, [[3, 15, '#'], [3, 14, '#'], [2, 13, '#'], [1, 12, 'b'], [16, 15, '#'], [16, 14, '#'], [17, 13, '#'], [18, 12, 'b']]);
  poses[POSE.hurt] = hu;
  const nc = copyG(base);
  stripCrown(nc);
  poses[POSE.nocrown] = nc;
  const cr = copyG(nc);
  put(cr, [[12, 10], [12, 11], [11, 12], [11, 13], [12, 14], [13, 15], [12, 16], [12, 17], [11, 18], [12, 19], [13, 20], [12, 21], [13, 14], [14, 15], [10, 17], [9, 18]], 'i');
  poses[POSE.cracked] = cr;
  return poses;
}

// ---------------------------------------------------------------- build
const SPR = {};
function register(type, w, h, frames) {
  SPR[type] = { w, h, rows: frames, cv: frames.map((f) => bake(f, w, h)), tint: new Map(), outline: new Map(), var: new Map() };
}
for (const [type, def] of Object.entries(DEFS)) {
  const masks = expand(def);
  if (masks.length !== def.h || masks.some((r) => r.length !== def.w)) console.warn('sprite size mismatch:', type, masks.length, masks.map((r) => r.length).join(','));
  const f0 = shadeMask(masks, def.shade, def.h);
  register(type, def.w, def.h, [f0, breathe(f0, def.h)]);
}
{
  const kfold = (x, y) => y >= 16 && (x === 10 || x === 13);
  const shaded = kingPoses().map((g) => (g ? shadeMask(g.map((r) => r.join('')), PLAYER_SHADE, KG.h, kfold) : null));
  shaded[POSE.idle1] = breathe(shaded[POSE.idle0], KG.h);
  register('player', KG.w, KG.h, shaded);
}

// the crown on its own (death sequence): 10x6 with a margin for the outline
const CROWN_ROWS = [
  '............',
  '..g..gg..g..',
  '..gg.gg.gg..',
  '..gggGGggg..',
  '.gGgGgGgGgG.',
  '.gggggggggg.',
  '.GGGGGGGGGG.',
  '............',
];
const CROWN_CV = bake(CROWN_ROWS, 12, 8);

export const SPRITE_TYPES = Object.keys(SPR);
export function spriteSize(type) {
  const s = SPR[type] || SPR.pawn;
  return { w: s.w, h: s.h };
}

function frameOf(s, type, frame) {
  return type === 'player' ? Math.max(0, Math.min(s.cv.length - 1, frame | 0)) : frame & 1;
}

function tinted(s, f, color) {
  const key = f + color;
  let c = s.tint.get(key);
  if (!c) {
    c = makeCanvas(s.w, s.h);
    const g = ctx2d(c);
    g.drawImage(s.cv[f], 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = color;
    g.fillRect(0, 0, s.w, s.h);
    s.tint.set(key, c);
  }
  return c;
}

/** Canvas for a frame with optional silhouette tint, horizontal flip and lean (top shear, px). */
function variant(s, f, tint, flip, lean) {
  const key = `${f}|${tint || ''}|${flip ? 1 : 0}|${lean}`;
  let c = s.var.get(key);
  if (c) return c;
  const src = tint ? tinted(s, f, tint) : s.cv[f];
  if (!lean && !flip) {
    s.var.set(key, src);
    return src;
  }
  const pad = lean ? 3 : 0;
  const w2 = s.w + pad * 2;
  const a = makeCanvas(w2, s.h);
  const g = ctx2d(a);
  if (lean) {
    for (let y = 0; y < s.h; y++) g.drawImage(src, 0, y, s.w, 1, pad + Math.round(lean * (1 - y / (s.h - 1))), y, s.w, 1);
  } else g.drawImage(src, 0, 0);
  if (flip) {
    const b = makeCanvas(w2, s.h);
    const gb = ctx2d(b);
    gb.translate(w2, 0);
    gb.scale(-1, 1);
    gb.drawImage(a, 0, 0);
    c = b;
  } else c = a;
  s.var.set(key, c);
  return c;
}

function outlineCanvas(s, f, color, flip, lean) {
  const key = `${f}|${color}|${flip ? 1 : 0}|${lean}`;
  let c = s.outline.get(key);
  if (!c) {
    const sil = variant(s, f, color, flip, lean);
    c = makeCanvas(sil.width + 2, sil.height + 2);
    const g = ctx2d(c);
    for (const [dx, dy] of [[0, 1], [2, 1], [1, 0], [1, 2], [0, 0], [2, 0], [0, 2], [2, 2]]) g.drawImage(sil, dx, dy);
    s.outline.set(key, c);
  }
  return c;
}

const clampLean = (l) => Math.max(-3, Math.min(3, Math.round(l || 0)));

/**
 * Draw a sprite anchored at bottom-centre (cx, by).
 * opts: frame (enemies 0|1; the King uses POSE.*), tint colour (silhouette), alpha, sx, sy (scale),
 *       flip (mirror horizontally), lean (px the top shears to the right; negative = left).
 */
export function drawSprite(ctx, type, cx, by, opts = {}) {
  const s = SPR[type] || SPR.pawn;
  const { frame = 0, tint = null, alpha = 1, sx = 1, sy = 1, flip = false } = opts;
  const src = variant(s, frameOf(s, type, frame), tint, flip, clampLean(opts.lean));
  const dw = Math.max(1, Math.round(src.width * sx));
  const dh = Math.max(1, Math.round(s.h * sy));
  const x = Math.round(cx - dw / 2);
  const y = Math.round(by - dh);
  const pa = ctx.globalAlpha;
  ctx.globalAlpha = pa * alpha;
  if (dw === src.width && dh === s.h) ctx.drawImage(src, x, y);
  else ctx.drawImage(src, 0, 0, src.width, s.h, x, y, dw, dh);
  ctx.globalAlpha = pa;
}

/** Coloured 1px halo around the silhouette (drawn behind the sprite). */
export function drawSpriteOutline(ctx, type, cx, by, color, opts = {}) {
  const s = SPR[type] || SPR.pawn;
  const { frame = 0, alpha = 1, sx = 1, sy = 1, flip = false } = opts;
  const c = outlineCanvas(s, frameOf(s, type, frame), color, flip, clampLean(opts.lean));
  const dw = Math.round(c.width * sx);
  const dh = Math.round((s.h + 2) * sy);
  const x = Math.round(cx - dw / 2);
  const y = Math.round(by - Math.round(s.h * sy)) - 1;
  const pa = ctx.globalAlpha;
  ctx.globalAlpha = pa * alpha;
  ctx.drawImage(c, 0, 0, c.width, s.h + 2, x, y, dw, dh);
  ctx.globalAlpha = pa;
}

/** The detached crown (death sequence), centred at (cx, cy), rotated by rot radians. */
export function drawCrownSprite(ctx, cx, cy, rot = 0, alpha = 1) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(Math.round(cx), Math.round(cy));
  ctx.rotate(rot);
  ctx.drawImage(CROWN_CV, -6, -4);
  ctx.restore();
}

// Roster / end-screen minis (v3): every piece has a dedicated, hand-pixelled 8x8 silhouette (no half-scale sprites).
// b BONE  f FOG  w WHITE  g GOLD  G GOLD_DARK  a ASH. Bosses keep larger portraits (12x10 roster, 16x14 end screen).
const MINI8_DEFS = {
  pawn: ['..bbbb..', '..bwbb..', '...bb...', '..bbbb..', '...bb...', '..bbbf..', '.bbbbff.', '.bbbbff.'],
  knight: ['.bb.bb..', '.bbbbbb.', 'bwbbbbb.', 'bbbbbb..', '.bbbb...', '..bbbb..', '.bbbbbf.', 'bbbbbbff'],
  bishop: ['...bb...', '..bbwb..', '.bbbwbb.', '.bbwbbf.', '..bbbf..', '...bf...', '.bbbbff.', '.bbbbff.'],
  rook: ['bb.bb.bb', 'bbbbbbbf', '.bbbbbf.', '.bbbbbf.', '.bbbbbf.', '.bbbbbf.', 'bbbbbbff', 'bbbbbbff'],
  queen: ['w..w..w.', 'b.bbb.bf', 'bbbbbbbf', '.bbbbbf.', '..bbbf..', '..bbbf..', '.bbbbff.', 'bbbbbbff'],
  king: ['...bb...', '..bbbb..', '...bb...', '.bbbbbf.', '..bbbf..', '..bbbf..', '.bbbbff.', 'bbbbbbff'],
  bastion: ['bbbbbbbb', 'bGGGGGGb', 'bGggggGb', 'bGggggGb', '.bGggGb.', '.bGggGb.', '..bGGb..', '...bb...'],
};
const MINI_BOSS = {
  regent: {
    small: ['............', '..w..ww..w..', '..b..bb..b..', '..bbbbbbbb..', '..ffffffff..', '..firiirif..', '..fiiiiiif..', '...fiaaif...', '....ffff....', '............'],
    large: ['................', '.......ww.......', '..w....bb....w..', '..b..w.bb.w..b..', '..bb.bbbbbb.bb..', '..bbbbbbbbbbbb..', '..ffffffffffff..', '...fiiiiiiiif...', '...firriirrif...', '...firriirrif...', '...fiiiiiiiif...', '....fiiaaiif....', '.....ffffff.....', '................'],
  },
  warden: {
    small: ['............', '.....gg.....', '....gGGg....', '..bbbbbbbb..', '..bbbbbbbb..', '..bGGGGGGb..', '..biiieeib..', '..bGGGGGGb..', '...bbbbbb...', '............'],
    large: ['................', '......gggg......', '.....gGGGGg.....', '......gGGg......', '....bbbbbbbb....', '...bbwbbbbbbf...', '...bbbbbbbbbf...', '...bGGGGGGGGf...', '...biieeiieeif..', '...bGGGGGGGGf...', '...bbbbbbbbbf...', '....bffffffb....', '.....bbbbbb.....', '................'],
  },
};
function flat(rows, w, h) {
  const cv = makeCanvas(w, h);
  const g = ctx2d(cv);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ch = rows[y][x];
      if (ch === '.') continue;
      g.fillStyle = COL[ch] || C.FOG;
      g.fillRect(x, y, 1, 1);
    }
  }
  return cv;
}
const MINI8 = {};
for (const [t, rows] of Object.entries(MINI8_DEFS)) MINI8[t] = flat(rows, 8, 8);
const MINI_BOSS_CV = {};
for (const [t, d] of Object.entries(MINI_BOSS)) MINI_BOSS_CV[t] = { small: bake(d.small, 12, 10), large: bake(d.large, 16, 14) };
const miniTint = new Map();
function tintedMini(type, cv, color) {
  const k = type + color;
  let c = miniTint.get(k);
  if (!c) {
    c = makeCanvas(cv.width, cv.height);
    const g = ctx2d(c);
    g.drawImage(cv, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = color;
    g.fillRect(0, 0, cv.width, cv.height);
    miniTint.set(k, c);
  }
  return c;
}

/** Roster icon, top-left at (x,y). Pieces are 8x8; the bosses (regent, warden) use a 12x10 portrait, or 16x14 with opts.large. */
export function drawMini(ctx, type, x, y, opts = {}) {
  const pa = ctx.globalAlpha;
  ctx.globalAlpha = pa * (opts.alpha ?? 1);
  const boss = MINI_BOSS_CV[type];
  const cv = boss ? (opts.large ? boss.large : boss.small) : MINI8[type] || MINI8.pawn;
  ctx.drawImage(!boss && opts.tint ? tintedMini(type, cv, opts.tint) : cv, Math.round(x), Math.round(y));
  ctx.globalAlpha = pa;
  return { w: cv.width, h: cv.height };
}

/** Non-outline pixel list of frame 0 for crumble effects. */
const pixCache = {};
export function spritePixels(type, frame = 0) {
  const ck = type + ':' + frame;
  if (pixCache[ck]) return pixCache[ck];
  const s = SPR[type] || SPR.pawn;
  const out = [];
  for (let y = 0; y < s.h; y++) {
    for (let x = 0; x < s.w; x++) {
      const ch = s.rows[Math.min(frame, s.rows.length - 1)][y][x];
      if (ch !== '.') out.push({ x, y, c: COL[ch] || C.FOG });
    }
  }
  pixCache[ck] = out;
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
  emberRed: ['....r...', '...r.r..', '..r..r..', '.r....r.', '.r....r.', '.r....r.', '..rrrr..', '........'],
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

// ---------------------------------------------------------------- 12x12 boon / burden icons
const ICONS12 = {};
for (const [name, rows] of Object.entries(ICON12)) {
  const cv = makeCanvas(12, 12);
  const g = ctx2d(cv);
  for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) {
    const ch = rows[y][x];
    if (ch !== '.') {
      g.fillStyle = COL[ch] || C.FOG;
      g.fillRect(x, y, 1, 1);
    }
  }
  ICONS12[name] = cv;
}

/** 12x12 icon canvas for a boon or burden id; unknown ids get a generic glyph. */
export function icon(id) {
  return ICONS12[id] || ICONS12.unknown;
}
export const hasIcon = (id) => !!ICONS12[id] && id !== 'unknown';
export function drawBoonIcon(ctx, id, x, y, alpha = 1) {
  const pa = ctx.globalAlpha;
  ctx.globalAlpha = pa * alpha;
  ctx.drawImage(icon(id), Math.round(x), Math.round(y));
  ctx.globalAlpha = pa;
}
export const ICON12_IDS = Object.keys(ICONS12).filter((k) => k !== 'unknown');
