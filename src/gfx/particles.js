// Pixel particles, floating texts and free-form fx objects.
import { C } from './palette.js';
import { drawText } from './font.js';
import { spritePixels } from './sprites.js';

export class Particles {
  constructor() {
    this.list = [];
    this.texts = [];
    this.fx = [];
  }

  /** Single pixel-ish particle. Units: px, px/s, ms. */
  px(p) {
    this.list.push({
      x: p.x, y: p.y, vx: p.vx || 0, vy: p.vy || 0, ax: p.ax || 0, ay: p.ay || 0,
      life: p.life || 600, max: p.life || 600, delay: p.delay || 0, color: p.color || C.FOG,
      size: p.size || 1, drag: p.drag || 0, fade: p.fade !== false,
    });
  }

  text(str, x, y, color = C.WHITE, o = {}) {
    this.texts.push({ str, x, y, vy: o.vy ?? -22, life: o.life || 750, max: o.life || 750, color, scale: o.scale || 1, delay: o.delay || 0 });
  }

  /** fx: { life, update?(dt, k), draw(ctx, k) } where k = elapsed/life. Drawn in order of creation. */
  add(fx) {
    fx.t = -(fx.delay || 0);
    this.fx.push(fx);
    return fx;
  }

  sparks(x, y, n, color = C.EMBER, speed = 60, life = 350) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.4 + Math.random() * 0.8);
      this.px({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, ay: 60, life: life * (0.6 + Math.random() * 0.8), color });
    }
  }

  /** Smoke puff of FOG/ASH pixels rising. */
  smoke(x, y, n = 10, spread = 8) {
    for (let i = 0; i < n; i++) {
      this.px({ x: x + (Math.random() - 0.5) * spread, y: y + (Math.random() - 0.5) * 4, vx: (Math.random() - 0.5) * 14, vy: -10 - Math.random() * 16, life: 500 + Math.random() * 400, color: Math.random() < 0.5 ? C.FOG : C.ASH, delay: Math.random() * 120 });
    }
  }

  /** Turn a sprite into falling pixel debris. (cx, by) = bottom-centre anchor. */
  crumble(type, cx, by, o = {}) {
    const pix = spritePixels(type, o.frame || 0);
    let maxX = 0, maxY = 0;
    for (const p of pix) { if (p.x > maxX) maxX = p.x; if (p.y > maxY) maxY = p.y; }
    const x0 = Math.round(cx - (maxX + 1) / 2);
    const y0 = Math.round(by - (maxY + 2));
    const delayScale = o.delayScale ?? 1;
    for (const p of pix) {
      if (o.skip && Math.random() < o.skip) continue;
      this.px({
        x: x0 + p.x, y: y0 + p.y,
        vx: (Math.random() - 0.5) * 34 + (o.vx || 0), vy: -8 - Math.random() * 26,
        ay: 150, drag: 0.4, life: 500 + Math.random() * 600, delay: ((maxY - p.y) / maxY) * 60 * delayScale + Math.random() * 90 + (o.delay || 0),
        color: o.color || p.c,
      });
    }
  }

  update(dt) {
    const s = dt / 1000;
    for (const p of this.list) {
      if (p.delay > 0) { p.delay -= dt; continue; }
      p.life -= dt;
      p.vx += p.ax * s;
      p.vy += p.ay * s;
      if (p.drag) { p.vx *= 1 - p.drag * s; }
      p.x += p.vx * s;
      p.y += p.vy * s;
    }
    this.list = this.list.filter((p) => p.life > 0);
    for (const t of this.texts) {
      if (t.delay > 0) { t.delay -= dt; continue; }
      t.life -= dt;
      t.y += t.vy * s;
      t.vy *= 1 - 3 * s;
    }
    this.texts = this.texts.filter((t) => t.life > 0);
    for (const f of this.fx) {
      f.t += dt;
      if (f.t >= 0 && f.update) f.update(dt, Math.min(1, f.t / f.life));
    }
    this.fx = this.fx.filter((f) => f.t < f.life);
  }

  /** Draw fx under particles; call drawTop for texts. */
  draw(ctx) {
    for (const f of this.fx) {
      if (f.t < 0) continue;
      f.draw(ctx, Math.min(1, f.t / f.life));
    }
    for (const p of this.list) {
      if (p.delay > 0) continue;
      ctx.globalAlpha = p.fade ? Math.max(0, Math.min(1, (p.life / p.max) * 1.4)) : 1;
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  drawTexts(ctx) {
    for (const t of this.texts) {
      if (t.delay > 0) continue;
      const k = t.life / t.max;
      ctx.globalAlpha = Math.min(1, k * 2.2);
      drawText(ctx, t.str, t.x, t.y, t.color, { align: 'center', shadow: true, scale: t.scale });
    }
    ctx.globalAlpha = 1;
  }

  clear() {
    this.list.length = 0;
    this.texts.length = 0;
    this.fx.length = 0;
  }

  get busy() {
    return this.fx.length > 0;
  }
}
