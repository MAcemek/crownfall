// Codex: meta stats, boons, burdens, bestiary, ascensions. Scrollable.
import * as R from '../rules/index.js';
import { C, W } from '../gfx/palette.js';
import { drawText, wrapText, measure } from '../gfx/font.js';
import { dim, panel, divider } from '../gfx/draw.js';
import { drawSprite, spriteSize } from '../gfx/sprites.js';

const HINTS = {
  floor5: 'REACH FLOOR 5',
  floor9: 'REACH FLOOR 9',
  victory: 'WIN A RUN',
  asc1: 'WIN ON ASCENSION 1+',
};

const AREA = { x: 20, y: 30, w: 344, h: 158 };

export function createCodex(app) {
  const meta = app.meta;
  const rows = []; // {h, draw(ctx, y)}
  const head = (text, color = C.EMBER) =>
    rows.push({
      h: 16,
      draw(ctx, y) {
        drawText(ctx, text, AREA.x, y + 4, color, { shadow: true });
        divider(ctx, AREA.x, y + 13, AREA.w - 8, C.ASH);
      },
    });
  const line = (l, r, lc = C.FOG, rc = C.BONE) =>
    rows.push({
      h: 10,
      draw(ctx, y) {
        drawText(ctx, l, AREA.x + 4, y, lc);
        if (r !== undefined) drawText(ctx, r, AREA.x + 150, y, rc);
      },
    });
  const gap = (h = 6) => rows.push({ h, draw() {} });

  head('STATISTICS');
  line('RUNS', String(meta.runs));
  line('WINS', String(meta.wins));
  line('BEST FLOOR', `${meta.bestFloor}/13`);
  line('TOTAL KILLS', String(meta.totalKills));
  line('MAX ASCENSION', String(meta.maxAscension || 0));
  gap();

  head('BOONS');
  const boons = Object.values(R.BOONS);
  for (const b of boons) {
    const locked = b.unlock && !(meta.unlocked || []).includes(b.unlock);
    rows.push({
      h: 20,
      draw(ctx, y) {
        if (locked) {
          drawText(ctx, '???', AREA.x + 4, y, C.ASH);
          drawText(ctx, HINTS[b.unlock] || 'LOCKED', AREA.x + 12, y + 9, C.ASH);
        } else {
          drawText(ctx, b.name + (b.stack > 1 ? `  X${b.stack}` : ''), AREA.x + 4, y, C.EMBER);
          drawText(ctx, b.desc, AREA.x + 12, y + 9, C.FOG);
        }
      },
    });
  }
  gap();

  head('BURDENS', C.BLOOD);
  for (const b of Object.values(R.BURDENS)) {
    rows.push({
      h: 20,
      draw(ctx, y) {
        drawText(ctx, b.name, AREA.x + 4, y, C.BLOOD);
        drawText(ctx, b.desc, AREA.x + 12, y + 9, C.FOG);
      },
    });
  }
  gap();

  head('BESTIARY', C.BONE);
  for (const [type, p] of Object.entries(R.PIECES)) {
    const sz = spriteSize(type);
    const h = Math.max(26, sz.h + 6);
    rows.push({
      h,
      draw(ctx, y) {
        drawSprite(ctx, type, AREA.x + 16, y + sz.h + 2);
        drawText(ctx, p.name, AREA.x + 40, y + 2, C.BONE);
        drawText(ctx, `HP ${p.hp}`, AREA.x + 40, y + 11, C.FOG);
        drawText(ctx, `ACTS EVERY ${p.cdMax}`, AREA.x + 76, y + 11, C.FOG);
        drawText(ctx, p.desc, AREA.x + 40, y + 20, C.ASH);
      },
    });
  }
  gap();

  head('ASCENSIONS', C.BLOOD);
  for (const a of R.ASCENSIONS) {
    const open = a.level <= (meta.maxAscension || 0);
    const best = (meta.bestByAscension || {})[a.level];
    rows.push({
      h: 20,
      draw(ctx, y) {
        drawText(ctx, `${a.level} ${open ? a.name : '???'}`, AREA.x + 4, y, open ? C.BONE : C.ASH);
        drawText(ctx, open ? a.desc : a.level === 1 ? 'WIN A RUN' : 'WIN THE PREVIOUS LEVEL', AREA.x + 12, y + 9, open ? C.FOG : C.ASH);
        if (best) drawText(ctx, `BEST FLOOR ${best}`, AREA.x + AREA.w - 12, y, C.ASH, { align: 'right' });
      },
    });
  }
  gap(10);

  const total = rows.reduce((s, r) => s + r.h, 0);
  let scroll = 0;
  let target = 0;
  const maxScroll = Math.max(0, total - AREA.h);
  const clampT = () => {
    target = Math.max(0, Math.min(maxScroll, target));
  };
  const back = () => app.pop();

  return {
    overlay: true,
    update(dt) {
      scroll += (target - scroll) * Math.min(1, dt / 60);
      if (Math.abs(target - scroll) < 0.5) scroll = target;
    },
    draw(ctx) {
      dim(ctx, 0.88);
      panel(ctx, 12, 8, W - 24, 192);
      drawText(ctx, 'CODEX', 192, 14, C.BONE, { align: 'center', scale: 2, shadow: true });
      ctx.save();
      ctx.beginPath();
      ctx.rect(AREA.x - 4, AREA.y, AREA.w + 8, AREA.h);
      ctx.clip();
      let y = AREA.y - Math.round(scroll);
      for (const r of rows) {
        if (y + r.h > AREA.y - 4 && y < AREA.y + AREA.h + 4) r.draw(ctx, y);
        y += r.h;
      }
      ctx.restore();
      // scrollbar
      if (maxScroll > 0) {
        const th = Math.max(10, Math.round((AREA.h * AREA.h) / total));
        const ty = AREA.y + Math.round((scroll / maxScroll) * (AREA.h - th));
        ctx.fillStyle = C.DEEP;
        ctx.fillRect(W - 20, AREA.y, 3, AREA.h);
        ctx.fillStyle = C.ASH;
        ctx.fillRect(W - 20, ty, 3, th);
      }
      const hint = 'WHEEL / ARROWS: SCROLL   ESC: BACK';
      drawText(ctx, hint, 192, 190, C.ASH, { align: 'center' });
      void measure;
    },
    key(e) {
      const c = e.code;
      if (c === 'Escape' || c === 'Backspace') back();
      else if (c === 'ArrowDown' || c === 'KeyS') target += 18;
      else if (c === 'ArrowUp' || c === 'KeyW') target -= 18;
      else if (c === 'PageDown' || c === 'Space') target += AREA.h - 20;
      else if (c === 'PageUp') target -= AREA.h - 20;
      else if (c === 'Home') target = 0;
      else if (c === 'End') target = maxScroll;
      clampT();
    },
    wheel(dy) {
      target += Math.sign(dy) * 27;
      clampT();
    },
    pointer(x, y, b) {
      if (b === 2) back();
      else if (b === 0 && (x < 12 || x > W - 12 || y < 8 || y > 200)) back();
    },
  };
}
