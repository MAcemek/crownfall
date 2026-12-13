// Pause overlay: resume / restart / settings / how to play / main menu.
import { C } from '../gfx/palette.js';
import { drawText } from '../gfx/font.js';
import { dim, panel, Menu } from '../gfx/draw.js';

export function createPause(app, { onResume, onRestart, run }) {
  const tutorial = !!run && run.mode === 'tutorial';
  let mode = 'menu';
  const sfx = (n) => app.audio.sfx(n);
  const resume = () => {
    app.pop();
    if (onResume) onResume();
  };
  const menu = new Menu(
    [
      { label: 'RESUME', onSelect: resume },
      { label: 'RESTART', onSelect: () => { mode = 'confirm'; confirm.sel = 1; }, color: C.BLOOD },
      { label: 'SETTINGS', onSelect: () => app.push(app.make.settings(app)) },
      { label: 'HOW TO PLAY', onSelect: () => app.push(app.make.howto(app)) },
      { label: 'MAIN MENU', onSelect: () => app.setRoot(app.make.title(app)) }, // the run stays saved
    ],
    { x: 192, y: 70, gap: 16, w: 160, sfx, onBack: resume }
  );
  const confirm = new Menu(
    [
      { label: 'YES - RESTART', onSelect: () => { app.pop(); if (onResume) onResume(); onRestart(); }, color: C.BLOOD },
      { label: 'NO - KEEP FIGHTING', onSelect: () => (mode = 'menu') },
    ],
    { x: 192, y: 108, gap: 16, w: 170, sfx, onBack: () => (mode = 'menu') }
  );
  confirm.sel = 1;

  return {
    overlay: true,
    update(dt) {
      const m = app.input.mouse;
      if (mode === 'menu') menu.update(dt, m);
      else confirm.update(dt, m);
    },
    draw(ctx) {
      dim(ctx, 0.9);
      panel(ctx, 92, 32, 200, 152);
      drawText(ctx, 'PAUSED', 192, 40, C.BONE, { align: 'center', scale: 2, shadow: true });
      if (mode === 'menu') {
        menu.draw(ctx);
        drawText(ctx, tutorial ? 'MAIN MENU LEAVES THE TUTORIAL' : 'MAIN MENU KEEPS YOUR RUN SAVED', 192, 166, C.ASH, { align: 'center' });
      } else {
        drawText(ctx, 'RESTART? Y/N', 192, 70, C.BLOOD, { align: 'center', scale: 2, shadow: true });
        drawText(ctx, tutorial ? 'THE TUTORIAL BEGINS AGAIN' : 'THIS RUN WILL COUNT AS A DEATH', 192, 92, C.ASH, { align: 'center' });
        confirm.draw(ctx);
      }
    },
    key(e) {
      if (mode === 'menu') menu.key(e);
      else if (e.code === 'KeyY') confirm.items[0].onSelect();
      else if (e.code === 'KeyN') mode = 'menu';
      else confirm.key(e);
    },
    pointer(x, y, b) {
      if (mode === 'menu') menu.click(x, y, b);
      else confirm.click(x, y, b);
    },
  };
}
