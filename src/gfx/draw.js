// Board, atmosphere, shared UI helpers (panels, brackets, menus).
import { C, W, H, makeCanvas, ctx2d } from './palette.js';
import { drawText, measure } from './font.js';

export const TS = 20;
export const BX = 112;
export const BY = 28;
export const BOARD = TS * 8;

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function tilePx(x, y) {
  return { x: BX + x * TS, y: BY + y * TS };
}

/** Screen pixel -> tile coords (floats). */
export function pxToTile(px, py) {
  return { x: (px - BX) / TS, y: (py - BY) / TS };
}

export function onBoard(px, py) {
  return px >= BX && py >= BY && px < BX + BOARD && py < BY + BOARD;
}

// ---------------------------------------------------------------- board bake
let boardCv = null;
export function boardLayer() {
  if (boardCv) return boardCv;
  boardCv = makeCanvas(W, H);
  const g = ctx2d(boardCv);
  const rnd = mulberry32(0xc0ffee);
  // soft drop shadow under the board
  g.fillStyle = C.INK;
  for (const [o, a] of [[5, 0.18], [4, 0.22], [3, 0.3]]) {
    g.globalAlpha = a;
    g.fillRect(BX - 2 + o, BY - 2 + o, BOARD + 4, BOARD + 4);
  }
  g.globalAlpha = 1;
  for (let ty = 0; ty < 8; ty++) {
    for (let tx = 0; tx < 8; tx++) {
      const x0 = BX + tx * TS;
      const y0 = BY + ty * TS;
      const light = (tx + ty) % 2 === 0;
      g.fillStyle = light ? C.STONE : C.DEEP;
      g.fillRect(x0, y0, TS, TS);
      // speckle
      for (let i = 0; i < 18; i++) {
        const px = x0 + Math.floor(rnd() * TS);
        const py = y0 + Math.floor(rnd() * TS);
        const dark = rnd() < 0.55;
        g.globalAlpha = dark ? 0.25 : 0.07;
        g.fillStyle = dark ? C.INK : C.BONE;
        g.fillRect(px, py, 1, 1);
      }
      // bevel
      g.globalAlpha = 0.07;
      g.fillStyle = C.BONE;
      g.fillRect(x0, y0, TS, 1);
      g.fillRect(x0, y0, 1, TS);
      g.globalAlpha = 0.3;
      g.fillStyle = C.INK;
      g.fillRect(x0, y0 + TS - 1, TS, 1);
      g.fillRect(x0 + TS - 1, y0, 1, TS);
      // crack
      if (rnd() < 0.4) {
        let cx = x0 + 3 + Math.floor(rnd() * (TS - 6));
        let cy = y0 + 3 + Math.floor(rnd() * (TS - 6));
        const n = 4 + Math.floor(rnd() * 5);
        g.globalAlpha = 0.45;
        g.fillStyle = C.INK;
        for (let i = 0; i < n; i++) {
          g.fillRect(cx, cy, 1, 1);
          const r = rnd();
          if (r < 0.4) cx += rnd() < 0.5 ? -1 : 1;
          else if (r < 0.8) cy += 1;
          else {
            cx += rnd() < 0.5 ? -1 : 1;
            cy += 1;
          }
          cx = Math.max(x0 + 1, Math.min(x0 + TS - 2, cx));
          cy = Math.max(y0 + 1, Math.min(y0 + TS - 2, cy));
        }
      }
      g.globalAlpha = 1;
    }
  }
  // frame (2px carved bevel)
  const fx = BX - 2, fy = BY - 2, fs = BOARD + 4;
  g.fillStyle = C.SHADOW;
  g.fillRect(fx, fy, fs, 2);
  g.fillRect(fx, fy + fs - 2, fs, 2);
  g.fillRect(fx, fy, 2, fs);
  g.fillRect(fx + fs - 2, fy, 2, fs);
  g.fillStyle = C.ASH; // lit outer top/left
  g.fillRect(fx, fy, fs, 1);
  g.fillRect(fx, fy, 1, fs);
  g.fillStyle = C.INK; // outer bottom/right
  g.fillRect(fx, fy + fs - 1, fs, 1);
  g.fillRect(fx + fs - 1, fy, 1, fs);
  g.fillStyle = C.INK; // inner top/left groove
  g.fillRect(fx + 1, fy + 1, fs - 2, 1);
  g.fillRect(fx + 1, fy + 1, 1, fs - 2);
  g.fillStyle = C.ASH; // inner bottom/right lip
  g.fillRect(fx + 1, fy + fs - 2, fs - 2, 1);
  g.fillRect(fx + fs - 2, fy + 1, 1, fs - 2);
  g.fillStyle = C.FOG; // corner studs
  for (const [cx, cy] of [[fx, fy], [fx + fs - 1, fy], [fx, fy + fs - 1], [fx + fs - 1, fy + fs - 1]]) g.fillRect(cx, cy, 1, 1);
  // labels
  for (let i = 0; i < 8; i++) drawText(g, String(8 - i), BX - 8, BY + i * TS + 7, C.ASH, { align: 'center' });
  return boardCv;
}

// ---------------------------------------------------------------- atmosphere
let bgCv = null;
let vigCv = null;
export function backgroundLayer() {
  if (bgCv) return bgCv;
  bgCv = makeCanvas(W, H);
  const g = ctx2d(bgCv);
  g.fillStyle = C.INK;
  g.fillRect(0, 0, W, H);
  // gothic arches and pillars
  g.fillStyle = C.SHADOW;
  const span = 96;
  for (let a = 0; a * span < W + span; a++) {
    const cx = a * span + span / 2;
    // pillars
    g.globalAlpha = 0.85;
    g.fillRect(a * span - 5, 30, 10, H - 30);
    g.globalAlpha = 0.35;
    g.fillRect(a * span - 5, 30, 2, H - 30);
    // pointed arch rings
    for (let ring = 0; ring < 2; ring++) {
      const r0 = 40 - ring * 12;
      g.globalAlpha = ring ? 0.45 : 0.8;
      for (let y = 4; y <= 84; y++) {
        for (let x = a * span; x <= a * span + span; x++) {
          const d = Math.hypot(x - cx, y - 84);
          if (d >= r0 && d <= r0 + 3) g.fillRect(x, y, 1, 1);
        }
      }
    }
    // tall window slit
    g.globalAlpha = 0.5;
    g.fillStyle = C.DEEP;
    g.fillRect(cx - 2, 60, 4, 34);
    g.fillRect(cx - 1, 56, 2, 4);
    g.fillStyle = C.SHADOW;
  }
  // flagstone seams
  g.globalAlpha = 0.5;
  for (let y = 196; y < H; y += 7) g.fillRect(0, y, W, 1);
  g.globalAlpha = 1;
  return bgCv;
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export function vignetteLayer() {
  if (vigCv) return vigCv;
  vigCv = makeCanvas(W, H);
  const g = ctx2d(vigCv);
  g.fillStyle = C.INK;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = (x - W / 2) / (W / 2);
      const dy = (y - H / 2) / (H / 2);
      const d = Math.sqrt(dx * dx * 0.8 + dy * dy * 1.1);
      const v = Math.max(0, Math.min(1, (d - 0.8) / 0.75));
      if (v * 16 > BAYER[(y & 3) * 4 + (x & 3)] + 0.5) {
        g.globalAlpha = 0.5 + v * 0.3;
        g.fillRect(x, y, 1, 1);
      }
    }
  }
  g.globalAlpha = 1;
  return vigCv;
}

export class Motes {
  constructor(n = 38) {
    const r = mulberry32(1234);
    this.m = [];
    for (let i = 0; i < n; i++) this.m.push({ x: r() * W, y: r() * H, vx: 2 + r() * 5, vy: -(1 + r() * 4), ph: r() * 6.28, a: 0.15 + r() * 0.3 });
  }

  update(dt) {
    const s = dt / 1000;
    for (const p of this.m) {
      p.x += p.vx * s;
      p.y += p.vy * s;
      p.ph += s * 0.8;
      if (p.x > W + 2) p.x = -2;
      if (p.y < -2) p.y = H + 2;
    }
  }

  draw(ctx) {
    ctx.fillStyle = C.FOG;
    for (const p of this.m) {
      ctx.globalAlpha = p.a * (0.6 + 0.4 * Math.sin(p.ph));
      ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
    }
    ctx.globalAlpha = 1;
  }
}

export function drawBackground(ctx, motes) {
  ctx.drawImage(backgroundLayer(), 0, 0);
  if (motes) motes.draw(ctx);
}

export function drawVignette(ctx) {
  ctx.drawImage(vignetteLayer(), 0, 0);
}

// ---------------------------------------------------------------- tile overlays
const hatch = [];
export function hatchTile(phase) {
  const p = ((phase % 6) + 6) % 6;
  if (hatch[p]) return hatch[p];
  const c = makeCanvas(TS, TS);
  const g = ctx2d(c);
  g.fillStyle = C.BLOOD;
  for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) if ((x + y + p) % 6 < 2) g.fillRect(x, y, 1, 1);
  hatch[p] = c;
  return c;
}

export function fillTile(ctx, tx, ty, color, alpha) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.fillRect(BX + tx * TS, BY + ty * TS, TS, TS);
  ctx.globalAlpha = 1;
}

export function drawBrackets(ctx, x, y, color, len = 3, inset = 1, size = TS) {
  ctx.fillStyle = color;
  const a = x + inset, b = y + inset, e = x + size - inset, f = y + size - inset;
  ctx.fillRect(a, b, len, 1); ctx.fillRect(a, b, 1, len);
  ctx.fillRect(e - len, b, len, 1); ctx.fillRect(e - 1, b, 1, len);
  ctx.fillRect(a, f - 1, len, 1); ctx.fillRect(a, f - len, 1, len);
  ctx.fillRect(e - len, f - 1, len, 1); ctx.fillRect(e - 1, f - len, 1, len);
}

/** Dotted polyline in pixel coords. pts = [[x,y],...] */
export function dottedLine(ctx, pts, color, gap = 4, phase = 0) {
  ctx.fillStyle = color;
  let carry = phase % gap;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (len === 0) continue;
    for (let d = carry; d <= len; d += gap) {
      const k = d / len;
      ctx.fillRect(Math.round(x0 + (x1 - x0) * k), Math.round(y0 + (y1 - y0) * k), 1, 1);
    }
    const rem = len - carry;
    carry = gap - (rem % gap);
    if (carry >= gap) carry = 0;
  }
}

// ---------------------------------------------------------------- UI helpers
export function dim(ctx, alpha, color = C.INK) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 1;
}

export function panel(ctx, x, y, w, h, o = {}) {
  const { fill = C.SHADOW, alpha = 0.92, border = C.ASH, shadow = true } = o;
  if (shadow) {
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = C.INK;
    ctx.fillRect(x + 2, y + 2, w, h);
  }
  ctx.globalAlpha = alpha;
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
  ctx.globalAlpha = 1;
  ctx.fillStyle = border;
  ctx.fillRect(x, y, w, 1);
  ctx.fillRect(x, y + h - 1, w, 1);
  ctx.fillRect(x, y, 1, h);
  ctx.fillRect(x + w - 1, y, 1, h);
  ctx.fillStyle = C.INK;
  ctx.fillRect(x + 1, y + 1, w - 2, 1);
  ctx.fillRect(x + 1, y + 1, 1, h - 2);
}

export function bar(ctx, x, y, w, h, k, color, back = C.INK) {
  ctx.fillStyle = back;
  ctx.fillRect(x, y, w, h);
  const fw = Math.round((w - 2) * Math.max(0, Math.min(1, k)));
  ctx.fillStyle = color;
  ctx.fillRect(x + 1, y + 1, fw, h - 2);
}

export function divider(ctx, x, y, w, color = C.ASH) {
  ctx.fillStyle = color;
  for (let i = 0; i < w; i += 2) ctx.fillRect(x + i, y, 1, 1);
}

// ---------------------------------------------------------------- Menu
export class Menu {
  /** items: [{label, value?(), onSelect?, onLeft?, onRight?, disabled?(), hidden?(), color?}] */
  constructor(items, o = {}) {
    this.items = items;
    this.x = o.x ?? 192;
    this.y = o.y ?? 100;
    this.gap = o.gap ?? 14;
    this.w = o.w ?? 180;
    this.split = !!o.split;
    this.sfx = o.sfx || (() => {});
    this.sel = 0;
    this.lastMouse = { x: -999, y: -999 };
    this.t = 0;
    this.onBack = o.onBack || null;
  }

  list() {
    return this.items.filter((i) => !(i.hidden && i.hidden()));
  }

  label(i) {
    return typeof i.label === 'function' ? i.label() : i.label;
  }

  rect(idx) {
    return { x: this.x - this.w / 2, y: this.y + idx * this.gap - 3, w: this.w, h: this.gap };
  }

  clampSel() {
    const l = this.list();
    if (this.sel >= l.length) this.sel = Math.max(0, l.length - 1);
  }

  move(d) {
    const l = this.list();
    if (!l.length) return;
    for (let n = 0; n < l.length; n++) {
      this.sel = (this.sel + d + l.length) % l.length;
      if (!(l[this.sel].disabled && l[this.sel].disabled())) break;
    }
    this.sfx('uiMove');
  }

  update(dt, mouse) {
    this.t += dt;
    this.clampSel();
    if (mouse.x !== this.lastMouse.x || mouse.y !== this.lastMouse.y) {
      this.lastMouse = { x: mouse.x, y: mouse.y };
      const l = this.list();
      for (let i = 0; i < l.length; i++) {
        const r = this.rect(i);
        if (mouse.x >= r.x && mouse.x < r.x + r.w && mouse.y >= r.y && mouse.y < r.y + r.h) {
          if (this.sel !== i && !(l[i].disabled && l[i].disabled())) {
            this.sel = i;
            this.sfx('uiMove');
          }
        }
      }
    }
  }

  trigger(item, dir) {
    if (item.disabled && item.disabled()) return;
    if (dir < 0 && item.onLeft) item.onLeft();
    else if (dir > 0 && item.onRight) item.onRight();
    else if (dir === 0 && item.onSelect) {
      this.sfx('uiSelect');
      item.onSelect();
    }
  }

  key(e) {
    const c = e.code;
    const l = this.list();
    if (c === 'ArrowUp' || c === 'KeyW' || c === 'Numpad8') this.move(-1);
    else if (c === 'ArrowDown' || c === 'KeyS' || c === 'Numpad2') this.move(1);
    else if (c === 'Enter' || c === 'NumpadEnter' || c === 'Space') {
      const it = l[this.sel];
      if (it) this.trigger(it, it.onSelect ? 0 : 1);
    } else if (c === 'ArrowLeft' || c === 'KeyA' || c === 'Numpad4') {
      const it = l[this.sel];
      if (it && it.onLeft) this.trigger(it, -1);
    } else if (c === 'ArrowRight' || c === 'KeyD' || c === 'Numpad6') {
      const it = l[this.sel];
      if (it && it.onRight) this.trigger(it, 1);
    } else if (c === 'Escape' && this.onBack) this.onBack();
    else return false;
    return true;
  }

  click(mx, my, button) {
    if (button !== 0) return false;
    const l = this.list();
    for (let i = 0; i < l.length; i++) {
      const r = this.rect(i);
      if (mx >= r.x && mx < r.x + r.w && my >= r.y && my < r.y + r.h) {
        const it = l[i];
        if (it.disabled && it.disabled()) return true;
        this.sel = i;
        if (this.split && it.value && (it.onLeft || it.onRight)) {
          const vw = measure('< ' + it.value() + ' >');
          const mid = this.x + this.w / 2 - 8 - vw / 2;
          this.trigger(it, mx < mid ? -1 : 1);
        } else this.trigger(it, it.onSelect ? 0 : 1);
        return true;
      }
    }
    return false;
  }

  draw(ctx) {
    const l = this.list();
    for (let i = 0; i < l.length; i++) {
      const it = l[i];
      const sel = i === this.sel;
      const off = it.disabled && it.disabled();
      const col = off ? C.ASH : sel ? C.EMBER : it.color || C.FOG;
      const y = this.y + i * this.gap;
      if (this.split) {
        const x0 = this.x - this.w / 2 + 8;
        drawText(ctx, this.label(it), x0, y, col, { shadow: true });
        if (it.value) {
          const v = it.value();
          const txt = sel && (it.onLeft || it.onRight) ? '< ' + v + ' >' : v;
          drawText(ctx, txt, this.x + this.w / 2 - 8, y, sel ? C.EMBER : C.BONE, { align: 'right', shadow: true });
        }
        if (sel) {
          ctx.fillStyle = C.EMBER_DARK;
          ctx.fillRect(x0 - 6, y + 2, 2, 3);
        }
      } else {
        const label = this.label(it);
        drawText(ctx, label, this.x, y, col, { align: 'center', shadow: true });
        if (sel) {
          const hw = measure(label) / 2;
          const bob = Math.round(Math.sin(this.t / 160));
          drawText(ctx, '~', this.x - hw - 10 + bob, y, C.EMBER, { shadow: true });
          drawText(ctx, '<', this.x + hw + 6 - bob, y, C.EMBER_DARK, { shadow: true });
        }
      }
    }
  }
}

// ---------------------------------------------------------------- lighting
const lightCache = new Map();
/** Dithered radial EMBER light, radius r px, centred in a (2r+1) square. Drawn with low alpha. */
export function lightDisc(r, color = C.EMBER) {
  const key = r + color;
  let cv = lightCache.get(key);
  if (cv) return cv;
  cv = makeCanvas(r * 2 + 1, r * 2 + 1);
  const g = ctx2d(cv);
  g.fillStyle = color;
  for (let y = 0; y <= r * 2; y++) {
    for (let x = 0; x <= r * 2; x++) {
      const d = Math.hypot(x - r, (y - r) * 1.15) / r;
      if (d >= 1) continue;
      const v = (1 - d) * (1 - d);
      if (v * 16 > BAYER[(y & 3) * 4 + (x & 3)] + 0.5) g.fillRect(x, y, 1, 1);
    }
  }
  lightCache.set(key, cv);
  return cv;
}

/** Red X across a tile (invalid move feedback). k = 0..1 progress. */
export function drawTileX(ctx, tx, ty, k, color = C.BLOOD) {
  const x0 = BX + tx * TS + 4;
  const y0 = BY + ty * TS + 4;
  ctx.globalAlpha = Math.max(0, 1 - k * k);
  ctx.fillStyle = color;
  for (let i = 0; i < TS - 8; i++) {
    ctx.fillRect(x0 + i, y0 + i, 2, 1);
    ctx.fillRect(x0 + (TS - 9) - i, y0 + i, 2, 1);
  }
  ctx.globalAlpha = 1;
}
