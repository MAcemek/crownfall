// QUIT: browsers cannot close their own tab, so fade to black, bid farewell and wait for any input.
import { C, W, H } from '../gfx/palette.js';
import { drawText } from '../gfx/font.js';

export function createQuit(app) {
  let time = 0;
  return {
    enter() {
      app.music.stop();
    },
    update(dt) {
      time += dt;
    },
    draw(ctx) {
      ctx.fillStyle = C.INK;
      ctx.globalAlpha = Math.min(1, time / 900);
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
      const a = Math.max(0, Math.min(1, (time - 900) / 800));
      if (a > 0) {
        ctx.globalAlpha = a;
        drawText(ctx, 'THE COURT AWAITS YOUR RETURN', 192, 98, C.BONE, { align: 'center', scale: 1, shadow: true });
        drawText(ctx, 'YOUR RUN IS SAVED', 192, 112, C.ASH, { align: 'center' });
        if (time > 2000) drawText(ctx, 'PRESS ANY KEY OR CLICK TO RETURN', 192, 190, C.ASH, { align: 'center', alpha: 0.5 + 0.5 * Math.sin(time / 300) });
        ctx.globalAlpha = 1;
      }
    },
    key() {
      if (time > 500) app.setRoot(app.make.title(app));
    },
    pointer() {
      if (time > 500) app.setRoot(app.make.title(app));
    },
  };
}
