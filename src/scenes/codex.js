// Codex: meta stats, boons, burdens, bestiary, ascensions. Scrollable.
import * as R from '../rules/index.js';
import { C, W } from '../gfx/palette.js';
import { drawText, wrapText, measure } from '../gfx/font.js';
import { dim, panel, divider } from '../gfx/draw.js';
import { drawSprite, spriteSize, drawBoonIcon } from '../gfx/sprites.js';
import { rarityOf, RARITY } from '../core/compat.js';

const HINTS = {
  floor5: 'REACH FLOOR 5',
  floor9: 'REACH FLOOR 9',
  victory: 'WIN A RUN',
  asc1: 'WIN ON ASCENSION 1+',
};

const AREA = { x: 20, y: 32, w: 344, h: 156 };

export function createCodex(app) {
  const meta = app.meta;
  let rows = []; // {h, draw(ctx, y)}
  const codexRows = rows;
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
          drawBoonIcon(ctx, 'unknown', AREA.x + 2, y, 0.5);
          drawText(ctx, '???', AREA.x + 18, y, C.ASH);
          drawText(ctx, HINTS[b.unlock] || 'LOCKED', AREA.x + 18, y + 9, C.ASH);
        } else {
          drawBoonIcon(ctx, b.id, AREA.x + 2, y);
          drawText(ctx, b.name + (b.stack > 1 ? `  X${b.stack}` : ''), AREA.x + 18, y, C.EMBER);
          drawText(ctx, (RARITY[rarityOf(b)] || {}).label || '', AREA.x + AREA.w - 12, y, rarityOf(b) === 'legendary' ? C.GOLD : rarityOf(b) === 'rare' ? C.BONE : C.ASH, { align: 'right' });
          drawText(ctx, b.desc, AREA.x + 18, y + 9, C.FOG);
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
        drawBoonIcon(ctx, b.id, AREA.x + 2, y);
        drawText(ctx, b.name, AREA.x + 18, y, C.BLOOD);
        drawText(ctx, b.desc, AREA.x + 18, y + 9, C.FOG);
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
        drawText(ctx, p.cdMax > 0 ? `ACTS EVERY ${p.cdMax}` : 'NEVER ACTS', AREA.x + 76, y + 11, C.FOG);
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

  // ---- RECORDS tab: meta.highScores
  rows = [];
  head('HIGH SCORES');
  const hs = Array.isArray(meta.highScores) ? meta.highScores : [];
  if (!hs.length) line('NO RUNS RECORDED YET');
  hs.forEach((h, i) => {
    rows.push({
      h: 20,
      draw(ctx, y) {
        drawText(ctx, `#${i + 1}`, AREA.x + 4, y, i === 0 ? C.GOLD : C.FOG);
        drawText(ctx, String(h.score), AREA.x + 28, y, C.BONE);
        drawText(ctx, h.won ? 'VICTORY' : `FLOOR ${h.floor}`, AREA.x + 90, y, h.won ? C.EMBER : C.FOG);
        drawText(ctx, `ASC ${h.ascension || 0}`, AREA.x + 160, y, C.ASH);
        drawText(ctx, h.date || '', AREA.x + AREA.w - 12, y, C.ASH, { align: 'right' });
        drawText(ctx, `KILLS ${h.kills || 0}   TURNS ${h.turns || 0}   SEED ${h.seed}`, AREA.x + 28, y + 9, C.ASH);
      },
    });
  });
  gap();
  head('DAILY CHALLENGES', C.GOLD);
  const dl = Array.isArray(meta.dailies) ? meta.dailies : [];
  if (!dl.length) line('NO DAILY PLAYED YET');
  dl.forEach((d) => {
    rows.push({
      h: 20,
      draw(ctx, y) {
        drawText(ctx, String(d.date), AREA.x + 4, y, C.BONE);
        drawText(ctx, d.won ? 'VICTORY' : `FLOOR ${d.floor}`, AREA.x + 90, y, d.won ? C.EMBER : C.FOG);
        drawText(ctx, `SCORE ${d.score}`, AREA.x + AREA.w - 12, y, C.EMBER, { align: 'right' });
        drawText(ctx, `KILLS ${d.kills || 0}   TURNS ${d.turns || 0}   ${d.won ? 'WON' : 'FELL'}`, AREA.x + 4, y + 9, C.ASH);
      },
    });
  });
  gap(10);
  const recordRows = rows;
  rows = codexRows;
  let tab = 'codex';
  const totalOf = (r) => r.reduce((s, x) => s + x.h, 0);
  let total = totalOf(rows);
  let scroll = 0;
  let target = 0;
  let maxScroll = Math.max(0, total - AREA.h);
  const setTab = (t) => {
    tab = t;
    rows = t === 'codex' ? codexRows : recordRows;
    total = totalOf(rows);
    maxScroll = Math.max(0, total - AREA.h);
    scroll = target = 0;
    app.audio.sfx('uiMove');
  };
  const tabRect = (i) => ({ x: 20 + i * 70, y: 17, w: 66, h: 11 });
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
      ['CODEX', 'RECORDS'].forEach((l, i) => {
        const r = tabRect(i);
        const on = (i === 0) === (tab === 'codex');
        ctx.fillStyle = on ? C.DEEP : C.SHADOW;
        ctx.fillRect(r.x, r.y, r.w, r.h);
        drawText(ctx, l, r.x + r.w / 2, r.y + 2, on ? C.EMBER : C.ASH, { align: 'center' });
      });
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
      const hint = 'TAB / CLICK: SWITCH TAB   WHEEL / ARROWS: SCROLL   ESC: BACK';
      drawText(ctx, hint, 192, 190, C.ASH, { align: 'center' });
      void measure;
    },
    key(e) {
      const c = e.code;
      if (c === 'Escape' || c === 'Backspace') back();
      else if (c === 'Tab' || c === 'ArrowRight' || c === 'ArrowLeft') setTab(tab === 'codex' ? 'records' : 'codex');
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
      else if (b === 0 && [0, 1].some((i) => { const r = tabRect(i); if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) { setTab(i === 0 ? 'codex' : 'records'); return true; } return false; })) return;
      else if (b === 0 && (x < 12 || x > W - 12 || y < 8 || y > 200)) back();
    },
  };
}
