// Crossroads: a strange place between floors (SPEC section 20/23). Event name, a small animated pixel
// vignette, 2-3 option buttons (disabled ones greyed with a reason), then the result text before the next floor.
import { C } from '../gfx/palette.js';
import { drawText, wrapText, measure } from '../gfx/font.js';
import { dim, panel, lightDisc } from '../gfx/draw.js';
import { drawBoonIcon } from '../gfx/sprites.js';
import { Tweens, ease } from '../core/tween.js';
import { boonDef } from '../core/compat.js';

export const EVENTS = {
  ash_shrine: { name: 'ASH SHRINE', line: 'A SOOT-BLACK ALTAR. IT WANTS A LITTLE BLOOD.', reasons: ['YOU NEED MORE THAN 1 HP'] },
  sealed_coffer: { name: 'SEALED COFFER', line: 'CHAINED SHUT. SOMETHING WARM LEAKS FROM THE SEAM.', reasons: ['NOTHING LEFT TO TAKE'] },
  penitent: { name: 'PENITENT HERMIT', line: 'A HOODED SHAPE KNEELS. IT OFFERS TO CARRY YOUR SINS.', reasons: ['NO BURDEN TO SHED, OR TOO FEW HP'] },
  still_pool: { name: 'STILL POOL', line: 'BLACK WATER, PERFECTLY STILL. NOTHING DARES RIPPLE IT.', reasons: [] },
  wager: { name: 'THE WAGER', line: 'BONE DICE ON A SLAB. THE HOUSE ALWAYS PLAYS.', reasons: ['NOTHING TO ROLL FOR'] },
  ember_well: { name: 'EMBER WELL', line: 'A WELL OF LIVING COALS. IT BURNS WITHOUT HEAT.', reasons: [] },
};

const BOX = { x: 20, y: 47, w: 124, h: 96 }; // vignette drawing area (inside a 132x104 panel)

// ---------------------------------------------------------------- pixel helpers
const R = (ctx, x, y, w, h, c, a = 1) => {
  ctx.globalAlpha = a;
  ctx.fillStyle = c;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  ctx.globalAlpha = 1;
};
const LEGEND = { i: C.INK, s: C.SHADOW, d: C.DEEP, t: C.STONE, a: C.ASH, f: C.FOG, b: C.BONE, w: C.WHITE, e: C.EMBER, E: C.EMBER_DARK, g: C.GOLD, G: C.GOLD_DARK, r: C.BLOOD, R: C.BLOOD_DARK };
function art(ctx, rows, x, y, sc = 1) {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      if (ch !== '.') R(ctx, x + i * sc, y + j * sc, sc, sc, LEGEND[ch] || C.FOG);
    }
  });
}
const hash = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
function glow(ctx, cx, cy, r, color, a) {
  const d = lightDisc(r, color);
  ctx.globalAlpha = a;
  ctx.drawImage(d, Math.round(cx - r), Math.round(cy - r));
  ctx.globalAlpha = 1;
}

/** Dark chamber: floor of paired stone slabs, faint back wall, inked corners. */
function chamber(ctx, b, floorY = 66) {
  R(ctx, b.x, b.y, b.w, b.h, C.SHADOW);
  R(ctx, b.x, b.y + 8, b.w, floorY - 8, C.DEEP, 0.55);
  R(ctx, b.x, b.y + floorY, b.w, b.h - floorY, C.DEEP);
  for (let r = 0; r < 4; r++) {
    const y = b.y + floorY + 2 + r * 7;
    R(ctx, b.x, y, b.w, 1, C.STONE, 0.5);
    for (let x = (r % 2) * 9; x < b.w; x += 18) R(ctx, b.x + x, y + 1, 1, 6, C.STONE, 0.4);
  }
  R(ctx, b.x, b.y + floorY, b.w, 1, C.ASH, 0.6);
}
function corners(ctx, b) {
  for (let i = 0; i < 6; i++) {
    const a = 0.5 - i * 0.09;
    R(ctx, b.x, b.y + i, b.w, 1, C.INK, a);
    R(ctx, b.x, b.y + b.h - 1 - i, b.w, 1, C.INK, a);
    R(ctx, b.x + i, b.y, 1, b.h, C.INK, a);
    R(ctx, b.x + b.w - 1 - i, b.y, 1, b.h, C.INK, a);
  }
}
function motes(ctx, b, t, n, cx, base, color, spread = 24, rise = 44) {
  for (let i = 0; i < n; i++) {
    const ph = (t / 46 + i * 11.3) % rise;
    const x = cx - spread / 2 + hash(i) * spread + Math.sin(t / 650 + i) * 3;
    const y = base - ph;
    const a = Math.max(0, 1 - ph / rise);
    R(ctx, b.x + x, b.y + y, 1 + (i % 4 === 0 ? 1 : 0), 1 + (i % 4 === 0 ? 1 : 0), i % 3 === 0 ? C.WHITE : color, a);
  }
}

// ---------------------------------------------------------------- vignettes
const VIG = {
  ash_shrine(ctx, b, t) {
    chamber(ctx, b);
    const cx = b.x + 62;
    // flanking pillars with a slit eye
    for (const px of [b.x + 12, b.x + b.w - 20]) {
      R(ctx, px, b.y + 14, 8, 54, C.STONE);
      R(ctx, px, b.y + 14, 2, 54, C.ASH);
      R(ctx, px + 6, b.y + 14, 2, 54, C.DEEP);
      R(ctx, px - 1, b.y + 12, 10, 3, C.ASH);
      R(ctx, px + 3, b.y + 30, 2, 5, C.INK);
      R(ctx, px + 3, b.y + 32, 2, 1, C.EMBER_DARK, 0.6 + 0.3 * Math.sin(t / 300));
    }
    glow(ctx, cx, b.y + 44, 34, C.EMBER, 0.2 + 0.05 * Math.sin(t / 130));
    // altar
    R(ctx, cx - 28, b.y + 54, 56, 14, C.STONE);
    R(ctx, cx - 30, b.y + 51, 60, 4, C.ASH);
    R(ctx, cx - 30, b.y + 51, 60, 1, C.FOG);
    for (let i = -2; i <= 2; i++) R(ctx, cx + i * 11 - 1, b.y + 56, 2, 11, C.DEEP);
    R(ctx, cx - 28, b.y + 66, 56, 2, C.INK);
    // basin of ash
    R(ctx, cx - 15, b.y + 44, 30, 8, C.ASH);
    R(ctx, cx - 15, b.y + 44, 30, 1, C.FOG);
    R(ctx, cx - 13, b.y + 45, 26, 3, C.DEEP);
    for (let i = 0; i < 9; i++) R(ctx, cx - 12 + i * 3, b.y + 45, 2, 1, i % 3 ? C.ASH : C.FOG);
    const fl = 0.6 + 0.4 * Math.sin(t / 90) * Math.sin(t / 143);
    R(ctx, cx - 4, b.y + 42, 8, 3, C.EMBER_DARK, 0.9);
    R(ctx, cx - 2, b.y + 41, 4, 2, C.EMBER, 0.6 + 0.4 * fl);
    R(ctx, cx - 1, b.y + 40, 2, 1, C.WHITE, fl);
    motes(ctx, b, t, 16, 62, 44, C.FOG, 26, 40);
    // a sigil ring hanging over the altar
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + t / 2400;
      R(ctx, cx + Math.cos(a) * 9, b.y + 24 + Math.sin(a) * 4, 1, 1, i % 4 === 0 ? C.EMBER : C.EMBER_DARK, 0.8);
    }
    corners(ctx, b);
  },

  sealed_coffer(ctx, b, t) {
    chamber(ctx, b);
    const cx = b.x + 62;
    const jig = Math.floor(t / 90) % 14 === 0 ? 1 : 0;
    glow(ctx, cx, b.y + 52, 38, C.EMBER, 0.16 + 0.05 * Math.sin(t / 200));
    // light shafts out of the seam
    for (let i = -4; i <= 4; i++) R(ctx, cx + i * 5, b.y + 12, 1, 36, C.EMBER, 0.05 + 0.04 * Math.sin(t / 240 + i));
    // body
    R(ctx, cx - 24, b.y + 51, 48, 18, C.DEEP);
    R(ctx, cx - 24, b.y + 51, 48, 1, C.STONE);
    R(ctx, cx - 24, b.y + 67, 48, 2, C.INK);
    for (let i = 0; i < 4; i++) R(ctx, cx - 20 + i * 12, b.y + 53, 1, 13, C.SHADOW);
    // lid
    R(ctx, cx - 25 + jig, b.y + 38, 50, 12, C.STONE);
    R(ctx, cx - 23 + jig, b.y + 36, 46, 3, C.STONE);
    R(ctx, cx - 21 + jig, b.y + 35, 42, 1, C.ASH);
    R(ctx, cx - 25 + jig, b.y + 38, 50, 1, C.ASH);
    // glowing seam
    R(ctx, cx - 24, b.y + 50, 48, 1, C.EMBER, 0.55 + 0.35 * Math.sin(t / 180));
    R(ctx, cx - 24, b.y + 51, 48, 1, C.EMBER_DARK, 0.7);
    // gold bands + lock
    for (const bx of [-15, 12]) {
      R(ctx, cx + bx, b.y + 36, 4, 33, C.GOLD);
      R(ctx, cx + bx, b.y + 36, 1, 33, C.WHITE, 0.35);
      R(ctx, cx + bx + 3, b.y + 36, 1, 33, C.GOLD_DARK);
    }
    R(ctx, cx - 5, b.y + 47, 10, 11, C.GOLD);
    R(ctx, cx - 5, b.y + 47, 10, 1, C.WHITE, 0.5);
    R(ctx, cx - 5, b.y + 57, 10, 1, C.GOLD_DARK);
    R(ctx, cx - 1, b.y + 50, 2, 3, C.INK);
    R(ctx, cx - 1, b.y + 53, 1, 2, C.INK);
    // chains
    for (let i = 0; i < 9; i++) {
      R(ctx, cx - 24 + i * 3.4, b.y + 38 + i * 3, 2, 2, i % 2 ? C.FOG : C.ASH);
      R(ctx, cx + 24 - i * 3.4, b.y + 38 + i * 3, 2, 2, i % 2 ? C.FOG : C.ASH);
    }
    motes(ctx, b, t, 10, 62, 48, C.EMBER, 40, 38);
    corners(ctx, b);
  },

  penitent(ctx, b, t) {
    chamber(ctx, b);
    const cx = b.x + 50;
    const gy = b.y + 66;
    glow(ctx, b.x + 96, gy - 12, 30, C.EMBER, 0.2 + 0.05 * Math.sin(t / 110));
    // hanging chains behind
    for (const hx of [b.x + 14, b.x + 28, b.x + 110]) for (let i = 0; i < 10 + (hx % 5); i++) R(ctx, hx + (i % 2), b.y + 4 + i * 3, 1, 2, C.ASH, 0.7);
    const fig = [
      '.......dddd.........',
      '......dsssssd.......',
      '.....dsssssssd......',
      '....dsssssssiid.....',
      '....dssssssiiiid....',
      '...dtsssssssiiid....',
      '...dtssssssssiid....',
      '..dtsssssssssssd....',
      '..dtsssssssssssd....',
      '..dtssssssssssssd...',
      '.dtsssssssssssssd...',
      '.dtssssssssssssbbd..',
      '.dtsssssssssssssbbd.',
      '.dsssssssssssssssd..',
      '.dssssssssssssssd...',
      '.dtssssssssssssd....',
      '.dsssssssssssssd....',
      'dtsssssssssssssdd...',
      'dssssssssssssssssd..',
      'dddddddddddddddddd..',
    ];
    const bob = Math.round(Math.sin(t / 900));
    art(ctx, fig, cx - 30, gy - 40 + bob * 0, 2);
    R(ctx, cx - 32, gy, 72, 2, C.INK, 0.7);
    // bowed head highlight + rosary
    for (let i = 0; i < 5; i++) R(ctx, cx + 14 + i * 2, gy - 16 + i * 2, 2, 2, i % 2 ? C.BONE : C.FOG);
    // candle
    const kx = b.x + 96;
    R(ctx, kx - 1, gy - 9, 4, 9, C.BONE);
    R(ctx, kx - 1, gy - 9, 1, 9, C.WHITE);
    R(ctx, kx + 2, gy - 9, 1, 9, C.FOG);
    R(ctx, kx - 3, gy, 8, 2, C.ASH);
    const fl = Math.sin(t / 70) * 0.5;
    R(ctx, kx + fl, gy - 14, 2, 4, C.EMBER);
    R(ctx, kx + fl, gy - 12, 2, 2, C.WHITE);
    R(ctx, kx + fl * 1.4, gy - 16, 1, 2, C.EMBER_DARK);
    motes(ctx, b, t, 5, 96, 52, C.EMBER_DARK, 8, 30);
    corners(ctx, b);
  },

  still_pool(ctx, b, t) {
    chamber(ctx, b, 56);
    const cx = b.x + 62;
    const cy = b.y + 58;
    const rx = 46;
    const ry = 14;
    // rim stones
    for (let a = 0; a < 28; a++) {
      const th = (a / 28) * Math.PI * 2;
      const x = cx + Math.cos(th) * (rx + 3);
      const y = cy + Math.sin(th) * (ry + 2);
      R(ctx, x - 3, y - 2, 6, 4, a % 3 === 0 ? C.ASH : C.STONE);
      R(ctx, x - 3, y - 2, 6, 1, C.FOG, 0.4);
    }
    // surface
    for (let dy = -ry; dy <= ry; dy++) {
      const hw = Math.round(rx * Math.sqrt(1 - (dy / ry) * (dy / ry)));
      R(ctx, cx - hw, cy + dy, hw * 2, 1, dy < -4 ? C.SHADOW : C.INK);
    }
    // reflected pale disc and light streaks
    glow(ctx, cx - 6, cy - 2, 20, C.BONE, 0.14);
    for (let dy = -8; dy <= 8; dy++) {
      const hw = Math.round(7 * Math.sqrt(Math.max(0, 1 - (dy / 8) * (dy / 8))));
      R(ctx, cx - 6 - hw, cy - 2 + dy * 0.7, hw * 2, 1, C.BONE, 0.5);
    }
    for (let i = 0; i < 5; i++) R(ctx, cx - 30 + i * 11 + Math.sin(t / 900 + i) * 2, cy + 6 + (i % 2) * 3, 8 - (i % 3) * 2, 1, C.FOG, 0.28);
    // a single slow ripple
    const k = (t / 3200) % 1;
    for (let a = 0; a < 40; a++) {
      const th = (a / 40) * Math.PI * 2;
      R(ctx, cx + 12 + Math.cos(th) * (k * 30), cy + 2 + Math.sin(th) * (k * 8), 1, 1, C.WHITE, (1 - k) * 0.7);
    }
    // a single falling drop that triggers it
    const dk = (t % 3200) / 3200;
    if (dk < 0.06) R(ctx, cx + 12, b.y + 20 + dk * 520, 1, 2, C.BONE);
    motes(ctx, b, t, 6, 62, 56, C.FOG, 60, 26);
    corners(ctx, b);
  },

  wager(ctx, b, t) {
    chamber(ctx, b, 62);
    const cx = b.x + 62;
    glow(ctx, cx, b.y + 48, 36, C.EMBER, 0.1);
    // slab table
    R(ctx, cx - 44, b.y + 58, 88, 8, C.STONE);
    R(ctx, cx - 44, b.y + 58, 88, 1, C.FOG);
    R(ctx, cx - 40, b.y + 66, 6, 6, C.DEEP);
    R(ctx, cx + 34, b.y + 66, 6, 6, C.DEEP);
    R(ctx, cx - 44, b.y + 65, 88, 1, C.INK);
    // scattered knucklebones
    for (const [bx, by] of [[-34, 55], [30, 56], [8, 56], [-8, 55]]) {
      R(ctx, cx + bx, b.y + by, 5, 2, C.BONE);
      R(ctx, cx + bx - 1, b.y + by - 1, 2, 2, C.BONE);
      R(ctx, cx + bx + 4, b.y + by + 1, 2, 2, C.FOG);
    }
    const die = (x, y, face) => {
      R(ctx, x, y + 11, 12, 1, C.INK, 0.6);
      R(ctx, x, y, 12, 11, C.FOG);
      R(ctx, x + 1, y + 1, 10, 9, C.BONE);
      R(ctx, x + 1, y + 1, 10, 1, C.WHITE);
      const P = {
        1: [[5, 4]], 2: [[2, 2], [8, 6]], 3: [[2, 2], [5, 4], [8, 6]], 4: [[2, 2], [8, 2], [2, 6], [8, 6]],
        5: [[2, 2], [8, 2], [5, 4], [2, 6], [8, 6]], 6: [[2, 2], [8, 2], [2, 4], [8, 4], [2, 6], [8, 6]],
      }[face];
      for (const [px, py] of P) R(ctx, x + px, y + py, 2, 2, C.INK);
    };
    die(cx - 22, b.y + 46, 6);
    const ph = (t / 2400) % 1;
    const roll = ph < 0.35;
    const hop = roll ? Math.abs(Math.sin(ph / 0.35 * Math.PI * 3)) * 14 * (1 - ph / 0.35) : 0;
    const face = roll ? 1 + Math.floor(t / 70) % 6 : 1;
    die(cx + 8 + (roll ? (1 - ph / 0.35) * -8 : 0), b.y + 46 - hop, face);
    // a spinning coin above
    const cw = Math.abs(Math.cos(t / 260)) * 6;
    R(ctx, cx - cw / 2 + 0, b.y + 26 + Math.sin(t / 400) * 2, Math.max(1, cw), 8, C.GOLD);
    R(ctx, cx - cw / 2, b.y + 26 + Math.sin(t / 400) * 2, Math.max(1, cw), 1, C.WHITE, 0.6);
    if (cw < 1.5) R(ctx, cx, b.y + 26 + Math.sin(t / 400) * 2, 1, 8, C.GOLD_DARK);
    corners(ctx, b);
  },

  ember_well(ctx, b, t) {
    chamber(ctx, b, 62);
    const cx = b.x + 62;
    const cy = b.y + 60;
    // light column
    glow(ctx, cx, cy - 20, 46, C.EMBER, 0.2 + 0.06 * Math.sin(t / 140));
    R(ctx, cx - 6, b.y + 4, 12, 56, C.EMBER, 0.1 + 0.04 * Math.sin(t / 170));
    R(ctx, cx - 2, b.y + 4, 4, 56, C.EMBER, 0.2);
    R(ctx, cx - 1, b.y + 4, 2, 56, C.WHITE, 0.14);
    // frame: posts + beam + rope
    for (const px of [-40, 36]) {
      R(ctx, cx + px, b.y + 22, 4, 44, C.ASH);
      R(ctx, cx + px, b.y + 22, 1, 44, C.FOG);
    }
    R(ctx, cx - 44, b.y + 19, 88, 4, C.STONE);
    R(ctx, cx - 44, b.y + 19, 88, 1, C.ASH);
    for (let i = 0; i < 9; i++) R(ctx, cx - 12 + (i % 2), b.y + 23 + i * 2, 1, 2, i % 2 ? C.FOG : C.ASH);
    R(ctx, cx - 16, b.y + 41, 8, 7, C.STONE);
    R(ctx, cx - 16, b.y + 41, 8, 1, C.ASH);
    // well mouth
    for (let dy = -9; dy <= 9; dy++) {
      const hw = Math.round(36 * Math.sqrt(1 - (dy / 9) * (dy / 9)));
      R(ctx, cx - hw - 3, cy + dy, (hw + 3) * 2, 1, dy < 0 ? C.FOG : C.ASH);
    }
    for (let dy = -7; dy <= 7; dy++) {
      const hw = Math.round(31 * Math.sqrt(1 - (dy / 7) * (dy / 7)));
      R(ctx, cx - hw, cy + dy, hw * 2, 1, C.INK);
      R(ctx, cx - hw + 3, cy + dy, Math.max(0, hw * 2 - 6), 1, C.EMBER_DARK, 0.5 + 0.2 * Math.sin(t / 160 + dy));
    }
    for (let i = 0; i < 9; i++) R(ctx, cx - 18 + i * 4 + Math.sin(t / 200 + i) * 1.5, cy - 2 + (i % 3), 3, 1, i % 2 ? C.EMBER : C.WHITE, 0.8);
    R(ctx, cx - 36, cy + 8, 72, 3, C.STONE);
    motes(ctx, b, t, 22, 62, 58, C.EMBER, 22, 50);
    corners(ctx, b);
  },
};

// ---------------------------------------------------------------- scene
const NUMKEY = /^(Digit|Numpad)([1-9])$/;

/**
 * opts: { run, onPick(action) -> { run, events }, onDone(result), onPause? }.
 * onPick must apply (and persist) the choice; the scene then shows the result text and calls onDone(result).
 */
export function createCrossroads(app, { run, onPick, onDone, onPause }) {
  const ev = run.crossroads || { id: 'ash_shrine', options: [] };
  const base = EVENTS[ev.id] || { name: String(ev.id).toUpperCase(), line: '', reasons: [] };
  const def = { ...base, name: ev.name || base.name };
  const options = ev.options || [];
  const tw = new Tweens();
  const fade = { v: 0 };
  tw.to(fade, { v: 1 }, 380, ease.outQuad);
  let time = 0;
  let lock = 420;
  let sel = Math.max(0, options.findIndex((o) => o.enabled));
  let lastMouse = { x: -1, y: -1 };
  let result = null; // { res, text, gained, lost, t }

  const OX = 160;
  const OW = 208;
  const OH = options.length > 2 ? 32 : 40;
  const OGAP = 4;
  const rect = (i) => ({ x: OX, y: 47 + i * (OH + OGAP), w: OW, h: OH });
  const inR = (r, x, y) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;

  function reasonOf(i) {
    const o = options[i];
    if (o && o.reason) return o.reason; // the rules say why (e.g. TOO WEAK TO BLEED)
    if (ev.id === 'penitent' && i === 0 && run.player && run.player.hp > 1) return 'NO BURDEN TO SHED';
    return (def.reasons && def.reasons[i]) || 'UNAVAILABLE';
  }

  function setSel(i) {
    if (result || i === sel || !options[i]) return;
    sel = i;
    app.audio.sfx('uiMove');
  }

  function pick(i) {
    if (result || lock > 0) return;
    const o = options[i];
    if (!o) return;
    if (!o.enabled) {
      app.audio.sfx('deny');
      return;
    }
    const res = onPick ? onPick({ type: 'crossroads', choice: i }) : null;
    if (!res || !(res.events && res.events.length)) {
      app.audio.sfx('deny');
      return;
    }
    const cev = (res.events || []).find((e) => e.t === 'crossroads');
    app.audio.sfx('pactPick');
    result = { res, text: cev && cev.text ? cev.text : '', gained: (cev && cev.gained) || [], lost: (cev && cev.lost) || [], t: 0, chosen: i };
  }

  function finish() {
    if (!result || result.done) return;
    result.done = true;
    app.pop();
    if (onDone) onDone(result.res);
  }

  function drawIdList(ctx, ids, x, y, color, sign) {
    let cx = x;
    for (const id of ids) {
      const d = boonDef(id);
      drawBoonIcon(ctx, id, cx, y);
      drawText(ctx, sign + d.name, cx + 14, y + 3, color, { shadow: true });
      cx += 14 + measure(sign + d.name) + 10;
    }
  }

  return {
    overlay: true,
    updateBelow: true,
    update(dt) {
      time += dt;
      lock -= dt;
      tw.update(dt);
      if (result) {
        result.t += dt;
        if (result.t > (result.text ? 2300 : 400)) finish();
        return;
      }
      const m = app.input.mouse;
      if ((m.x !== lastMouse.x || m.y !== lastMouse.y) && m.inside) {
        lastMouse = { x: m.x, y: m.y };
        options.forEach((o, i) => {
          if (inR(rect(i), m.x, m.y) && o.enabled) setSel(i);
        });
      }
    },
    draw(ctx) {
      dim(ctx, 1);
      ctx.globalAlpha = fade.v;
      drawText(ctx, def.name, 192, 8, C.BONE, { align: 'center', scale: 2, shadow: true });
      for (const l of wrapText(def.line, 340)) drawText(ctx, l, 192, 28, C.ASH, { align: 'center' });
      // vignette
      panel(ctx, BOX.x - 4, BOX.y - 3, BOX.w + 8, BOX.h + 6, { fill: C.INK, border: C.ASH, shadow: false });
      ctx.save();
      ctx.beginPath();
      ctx.rect(BOX.x, BOX.y, BOX.w, BOX.h);
      ctx.clip();
      (VIG[ev.id] || VIG.ash_shrine)(ctx, BOX, time);
      ctx.restore();
      ctx.globalAlpha = fade.v;
      // options
      const m = app.input.mouse;
      options.forEach((o, i) => {
        const r = rect(i);
        const on = i === sel && !result;
        const chosen = result && result.chosen === i;
        const hov = !result && m.inside && inR(r, m.x, m.y);
        const border = chosen ? C.EMBER : !o.enabled ? C.STONE : on || hov ? C.EMBER : C.ASH;
        ctx.globalAlpha = result && !chosen ? fade.v * 0.4 : fade.v;
        panel(ctx, r.x, r.y, r.w, r.h, { fill: on || chosen ? C.DEEP : C.SHADOW, alpha: 0.97, border, shadow: false });
        drawText(ctx, String(i + 1), r.x + 5, r.y + 5, on ? C.EMBER : o.enabled ? C.ASH : C.STONE);
        const nameCol = !o.enabled ? C.ASH : on || chosen ? C.EMBER : C.BONE;
        drawText(ctx, o.label, r.x + 16, r.y + 5, nameCol, { shadow: o.enabled });
        let ty = r.y + 16;
        const lines = o.enabled ? wrapText(o.desc || '', r.w - 24) : wrapText(reasonOf(i), r.w - 24);
        for (const l of lines.slice(0, 3)) {
          drawText(ctx, l, r.x + 16, ty, o.enabled ? C.FOG : C.ASH);
          ty += 9;
        }
        if (!o.enabled) {
          ctx.globalAlpha = fade.v * 0.7;
          drawText(ctx, 'LOCKED', r.x + r.w - 6, r.y + 5, C.BLOOD, { align: 'right' });
        }
        ctx.globalAlpha = fade.v;
      });
      // result strip
      if (result) {
        const k = Math.min(1, result.t / 240);
        const y0 = 150;
        ctx.globalAlpha = k;
        panel(ctx, 20, y0, 344, 46, { fill: C.SHADOW, alpha: 0.98, border: C.EMBER, shadow: false });
        let ty = y0 + 6;
        for (const l of wrapText(result.text || 'YOU MOVE ON.', 330)) {
          drawText(ctx, l, 192, ty, C.BONE, { align: 'center', shadow: true });
          ty += 9;
        }
        if (result.gained.length) drawIdList(ctx, result.gained, 30, y0 + 30, C.EMBER, '+');
        if (result.lost.length) drawIdList(ctx, result.lost, result.gained.length ? 196 : 30, y0 + 30, C.BLOOD, '-');
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = C.SHADOW;
      ctx.fillRect(0, 201, 384, 15);
      const hint = result
        ? 'ANY KEY OR CLICK: CONTINUE'
        : `${options.map((_, i) => i + 1).join(' ')} OR CLICK: CHOOSE   ARROWS + ENTER`;
      drawText(ctx, hint, 192, 204, C.ASH, { align: 'center', shadow: true });
    },
    key(e) {
      const c = e.code;
      if (result) {
        if (result.t > 350 && !e.repeat) finish();
        return;
      }
      const m = NUMKEY.exec(c);
      if (m && Number(m[2]) <= options.length) {
        setSel(Number(m[2]) - 1);
        pick(Number(m[2]) - 1);
      } else if (c === 'ArrowUp' || c === 'KeyW' || c === 'ArrowLeft' || c === 'KeyA') step(-1);
      else if (c === 'ArrowDown' || c === 'KeyS' || c === 'ArrowRight' || c === 'KeyD') step(1);
      else if (c === 'Enter' || c === 'Space' || c === 'NumpadEnter') pick(sel);
      else if (c === 'Escape' && onPause) onPause();
    },
    pointer(x, y, button) {
      if (button !== 0) return;
      if (result) {
        if (result.t > 350) finish();
        return;
      }
      options.forEach((o, i) => {
        if (inR(rect(i), x, y)) {
          if (o.enabled) setSel(i);
          pick(i);
        }
      });
    },
  };

  function step(d) {
    const n = options.length;
    for (let k = 1; k <= n; k++) {
      const j = (sel + d * k + n * 4) % n;
      if (options[j] && options[j].enabled) {
        setSel(j);
        return;
      }
    }
  }
}
