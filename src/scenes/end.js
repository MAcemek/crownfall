// End of run: score count-up with breakdown, high-score rank, run summary. Never records anything
// itself: game.js records meta + score exactly once and hands the result in.
import * as R from '../rules/index.js';
import { C } from '../gfx/palette.js';
import { drawText } from '../gfx/font.js';
import { drawBackground, drawVignette, Motes, Menu, panel } from '../gfx/draw.js';
import { drawMini, drawBoonIcon } from '../gfx/sprites.js';
import { Particles } from '../gfx/particles.js';
import { freshRunLike, scoreRun, killsByType, modeOf, bossOf, localDate } from '../core/compat.js';

const TYPES = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king', 'bastion', 'regent', 'warden'];

export function createEnd(app, { run, newly = [], rank, score, breakdown, practice = false, date }) {
  const won = run.phase === 'won';
  const daily = modeOf(run) === 'daily';
  const dailyDate = date || run.dailyDate || localDate();
  const motes = new Motes(40);
  const fx = new Particles();
  let time = 0;
  let chimed = false;
  if (score === undefined) {
    const s = scoreRun(run);
    score = s.total;
    breakdown = s.breakdown;
  }
  const menu = new Menu(
    [
      {
        label: 'RESTART',
        onSelect: () => {
          // keeps the mode: a daily restarts the day's course (as practice once recorded), normal gets a new seed
          app.setRoot(app.make.game(app, { run: freshRunLike(run, app.meta) }));
        },
      },
      { label: 'MAIN MENU', onSelect: () => app.setRoot(app.make.title(app)) },
    ],
    { x: 192, y: 197, gap: 0, w: 120, sfx: (n) => app.audio.sfx(n) }
  );
  // two buttons side by side
  menu.rect = (i) => ({ x: 96 + i * 100, y: 193, w: 92, h: 15 });
  menu.draw = function (ctx) {
    this.list().forEach((it, i) => {
      const r = this.rect(i);
      const on = i === this.sel;
      panel(ctx, r.x, r.y, r.w, r.h, { fill: C.SHADOW, border: on ? C.EMBER : C.ASH, shadow: false });
      drawText(ctx, this.label(it), r.x + r.w / 2, r.y + 4, on ? C.EMBER : C.BONE, { align: 'center' });
    });
  };
  menu.key = function (e) {
    const c = e.code;
    if (c === 'ArrowLeft' || c === 'KeyA' || c === 'ArrowUp') this.move(-1);
    else if (c === 'ArrowRight' || c === 'KeyD' || c === 'ArrowDown') this.move(1);
    else if (c === 'Enter' || c === 'Space' || c === 'NumpadEnter') this.trigger(this.list()[this.sel], 0);
  };
  const accent = won ? C.EMBER : C.BLOOD;
  const st = run.stats || {};
  const kb = killsByType(run);
  const bd = breakdown || {};
  const lines = [
    ['FLOORS', bd.floors], ['KILLS', bd.kills], ['BOSS', bd.boss], ['VICTORY', bd.victory], ['SPEED', bd.speed], ['DAMAGE', bd.damage],
  ].filter(([, v]) => typeof v === 'number' && v !== 0);

  return {
    enter() {
      app.music.play('title');
      if (won) {
        for (let i = 0; i < 40; i++) fx.px({ x: 192 + (Math.random() - 0.5) * 140, y: 216, vx: (Math.random() - 0.5) * 10, vy: -30 - Math.random() * 40, ay: -2, life: 3500, color: Math.random() < 0.5 ? C.EMBER : C.WHITE, delay: Math.random() * 2500 });
      }
    },
    update(dt) {
      time += dt;
      motes.update(dt);
      fx.update(dt);
      menu.update(dt, app.input.mouse);
      if (!chimed && time > 1700) {
        chimed = true;
        if (rank > 0) {
          app.audio.sfx('highScore');
          for (let i = 0; i < 24; i++) fx.px({ x: 192 + (Math.random() - 0.5) * 60, y: 118, vx: (Math.random() - 0.5) * 60, vy: -20 - Math.random() * 40, ay: 40, life: 1200, color: Math.random() < 0.5 ? C.GOLD : C.EMBER });
        }
      }
    },
    draw(ctx) {
      drawBackground(ctx, motes);
      fx.draw(ctx);
      const title = won ? (bossOf(run) === 'warden' ? 'THE WARDEN IS NO MORE' : 'THE REGENT IS NO MORE') : 'THE CROWN FALLS';
      ctx.globalAlpha = Math.min(1, time / 500);
      const ty = daily ? 3 : 6;
      drawText(ctx, title, 193, ty + 1, C.INK, { align: 'center', scale: 2 });
      drawText(ctx, title, 192, ty, accent, { align: 'center', scale: 2 });
      if (daily) drawText(ctx, `DAILY ${dailyDate}`, 192, 18, C.GOLD, { align: 'center', shadow: true });
      // score panel
      panel(ctx, 12, 26, 176, 98);
      const k = Math.min(1, time / 1500);
      const shown = Math.round(score * (1 - Math.pow(1 - k, 3)));
      drawText(ctx, 'SCORE', 20, 32, C.FOG);
      drawText(ctx, String(shown), 180, 31, C.EMBER, { align: 'right', scale: 2, shadow: true });
      lines.forEach(([l, v], i) => {
        const a = Math.max(0, Math.min(1, (time - 300 - i * 180) / 250));
        ctx.globalAlpha = a;
        drawText(ctx, l, 22, 52 + i * 9, C.FOG);
        drawText(ctx, (v > 0 ? '+' : '') + v, 178, 52 + i * 9, v < 0 ? C.BLOOD : C.BONE, { align: 'right' });
      });
      ctx.globalAlpha = Math.min(1, time / 500);
      if (breakdown && breakdown.multiplier && breakdown.multiplier !== 1) drawText(ctx, `ASCENSION X${Number(breakdown.multiplier).toFixed(2)}`, 22, 52 + lines.length * 9 + 2, C.EMBER_DARK);
      if (practice) drawText(ctx, daily ? 'DAILY PRACTICE - NOT RECORDED' : 'PRACTICE - NOT RECORDED', 100, 114, C.EMBER_DARK, { align: 'center' });
      else if (daily) drawText(ctx, `DAILY RECORDED: ${won ? 'VICTORY' : 'FLOOR ' + run.floor}`, 100, 114, C.GOLD, { align: 'center', shadow: true });
      else if (rank > 0 && score > 0 && time > 1500) {
        const blink = Math.floor(time / 350) % 2 === 0;
        drawText(ctx, `NEW HIGH SCORE #${rank}`, 100, 114, blink ? C.GOLD : C.WHITE, { align: 'center', shadow: true });
      }
      // summary panel
      panel(ctx, 196, 26, 176, 98);
      const rows = [
        ['FLOORS COMPLETED', `${st.floorsCleared || 0}/13`],
        ['ENEMIES SLAIN', String(st.kills || 0)],
        ['TOTAL TURNS', String(st.turns || 0)],
        ['DAMAGE TAKEN', String(st.damageTaken || 0)],
        ['ASCENSION', String(run.ascension || 0)],
      ];
      rows.forEach(([l, v], i) => {
        drawText(ctx, l, 204, 32 + i * 9, C.FOG);
        drawText(ctx, v, 364, 32 + i * 9, C.BONE, { align: 'right' });
      });
      drawText(ctx, 'SLAIN BY KIND', 204, 80, C.EMBER_DARK);
      if (kb) {
        // wraps onto a second row when the kinds do not fit the panel width (a full victory run has 7)
        let x = 204;
        let row = 0;
        let any = false;
        for (const t of TYPES) {
          const n = kb[t] || 0;
          if (!n) continue;
          any = true;
          const big = t === 'regent' || t === 'warden';
          const w = (big ? 16 : 8) + 2 + (String(n).length + 1) * 6 + 8;
          if (x + w - 8 > 366 && x > 204) {
            x = 204;
            row++;
          }
          const by = 90 + row * 17;
          const sz = drawMini(ctx, t, x, big ? by - 1 : by + 1, big ? { large: true } : { tint: C.FOG });
          drawText(ctx, `X${n}`, x + sz.w + 2, by + 8, C.BONE);
          x += w;
        }
        if (!any) drawText(ctx, 'NONE', 204, 94, C.ASH);
      } else drawText(ctx, 'KILLS ' + (st.kills || 0), 204, 94, C.BONE);
      // upgrades
      panel(ctx, 12, 130, 360, 58, { shadow: false });
      drawText(ctx, `UPGRADES COLLECTED (${(run.boons || []).length})`, 20, 135, C.EMBER_DARK);
      const counts = new Map();
      for (const id of run.boons || []) counts.set(id, (counts.get(id) || 0) + 1);
      let i = 0;
      for (const [id, n] of counts) {
        const x = 20 + (i % 24) * 14;
        const y = 147 + Math.floor(i / 24) * 14;
        drawBoonIcon(ctx, id, x, y);
        if (n > 1) drawText(ctx, String(n), x + 12, y + 6, C.WHITE, { align: 'right', shadow: true });
        i++;
      }
      if (!counts.size) drawText(ctx, 'NONE', 20, 148, C.ASH);
      if (newly.length) drawText(ctx, 'UNLOCKED: ' + newly.map((id) => (R.BOONS[id] ? R.BOONS[id].name : id)).join(', '), 192, 178, C.EMBER, { align: 'center' });
      ctx.globalAlpha = 1;
      if (time > 400) menu.draw(ctx);
      drawVignette(ctx);
    },
    key(e) {
      if (time > 400) menu.key(e);
    },
    pointer(x, y, b) {
      if (time > 400) menu.click(x, y, b);
    },
  };
}
