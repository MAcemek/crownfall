// End of run: death or victory summary.
import * as R from '../rules/index.js';
import { C } from '../gfx/palette.js';
import { drawText } from '../gfx/font.js';
import { drawBackground, drawVignette, Motes, Menu, panel } from '../gfx/draw.js';
import { Particles } from '../gfx/particles.js';

export function createEnd(app, { run, newly = [] }) {
  const won = run.phase === 'won';
  const motes = new Motes(40);
  const fx = new Particles();
  let time = 0;
  const menu = new Menu(
    [
      { label: 'NEW RUN', onSelect: () => app.setRoot(app.make.game(app, { run: R.newRun({ seed: (Math.random() * 4294967296) >>> 0, ascension: Math.min(run.ascension || 0, app.meta.maxAscension || 0), unlocked: app.meta.unlocked || [] }) })) },
      { label: 'MAIN MENU', onSelect: () => app.setRoot(app.make.title(app)) },
    ],
    { x: 192, y: 182, gap: 12, w: 120, sfx: (n) => app.audio.sfx(n) }
  );
  const accent = won ? C.EMBER : C.BLOOD;
  const stats = run.stats || {};
  const pacts = Math.max(0, (run.boons || []).length);
  const rowsData = [
    ['FLOOR REACHED', `${run.floor}/13`],
    ['KILLS', String(stats.kills || 0)],
    ['TURNS', String(stats.turns || 0)],
    ['PACTS TAKEN', String(pacts)],
    ['ASCENSION', String(run.ascension || 0)],
    ['SEED', String(run.seed)],
  ];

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
      if (won && Math.random() < dt / 120) fx.px({ x: 60 + Math.random() * 264, y: 216, vx: 0, vy: -25 - Math.random() * 20, life: 4000, color: C.EMBER });
    },
    draw(ctx) {
      drawBackground(ctx, motes);
      fx.draw(ctx);
      const title = won ? 'THE REGENT IS NO MORE' : 'THE CROWN FALLS';
      const fade = Math.min(1, time / 600);
      ctx.globalAlpha = fade;
      drawText(ctx, title, 193, 25, C.INK, { align: 'center', scale: 2 });
      drawText(ctx, title, 192, 24, accent, { align: 'center', scale: 2 });
      drawText(ctx, won ? 'THE BLACK COURT KNEELS' : 'THE COURT CLOSES OVER YOU', 192, 44, C.FOG, { align: 'center', shadow: true });
      panel(ctx, 112, 58, 160, 76 + (newly.length ? 0 : 0));
      rowsData.forEach(([k, v], i) => {
        drawText(ctx, k, 122, 66 + i * 10, C.FOG);
        drawText(ctx, v, 262, 66 + i * 10, C.BONE, { align: 'right' });
      });
      if (newly.length) {
        drawText(ctx, 'NEW BOONS UNLOCKED', 192, 142, C.EMBER, { align: 'center', shadow: true });
        newly.forEach((id, i) => {
          const b = R.BOONS[id];
          drawText(ctx, b ? b.name : id, 192, 152 + i * 9, C.BONE, { align: 'center', shadow: true });
        });
      } else {
        drawText(ctx, won ? 'ASCEND FOR A HARDER COURT' : 'EVERY FALL TEACHES THE NEXT CLIMB', 192, 146, C.ASH, { align: 'center' });
      }
      ctx.globalAlpha = 1;
      menu.draw(ctx);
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
