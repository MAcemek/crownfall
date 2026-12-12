// Pause overlay: resume / settings / controls / abandon.
import { C } from '../gfx/palette.js';
import { drawText } from '../gfx/font.js';
import { dim, panel, Menu } from '../gfx/draw.js';

const CONTROLS = [
  ['CLICK TILE', 'STEP OR STRIKE'],
  ['WASD QEZC / ARROWS', 'STEP IN 8 WAYS'],
  ['NUMPAD 1-9', 'STEP IN 8 WAYS'],
  ['RMB OR SPACE', 'BURST AT CURSOR'],
  ['SHIFT + DIRECTION', 'BURST THAT WAY'],
  ['R OR CLICK KING', 'KINDLE EMBERS'],
  ['HOLD TAB', 'SHOW ALL THREATS'],
  ['HOVER', 'INSPECT A PIECE'],
  ['ESC', 'PAUSE'],
];

export function createPause(app, { onAbandon }) {
  let mode = 'menu';
  const sfx = (n) => app.audio.sfx(n);
  const resume = () => app.pop();
  const menu = new Menu(
    [
      { label: 'RESUME', onSelect: resume },
      { label: 'SETTINGS', onSelect: () => app.push(app.make.settings(app)) },
      { label: 'CONTROLS', onSelect: () => (mode = 'controls') },
      { label: 'ABANDON RUN', onSelect: () => { mode = 'confirm'; confirm.sel = 1; }, color: C.BLOOD },
    ],
    { x: 192, y: 78, gap: 16, w: 160, sfx, onBack: resume }
  );
  const confirm = new Menu(
    [
      { label: 'YES - ABANDON', onSelect: () => { app.pop(); onAbandon(); }, color: C.BLOOD },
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
      else if (mode === 'confirm') confirm.update(dt, m);
    },
    draw(ctx) {
      dim(ctx, 0.9);
      panel(ctx, 92, 36, 200, 142);
      drawText(ctx, 'PAUSED', 192, 44, C.BONE, { align: 'center', scale: 2, shadow: true });
      if (mode === 'menu') menu.draw(ctx);
      else if (mode === 'controls') {
        CONTROLS.forEach(([k, v], i) => {
          drawText(ctx, k, 100, 68 + i * 10, C.EMBER);
          drawText(ctx, v, 284, 68 + i * 10, C.FOG, { align: 'right' });
        });
        drawText(ctx, 'ESC / CLICK: BACK', 192, 164, C.ASH, { align: 'center' });
      } else {
        drawText(ctx, 'ABANDON? Y/N', 192, 78, C.BLOOD, { align: 'center', scale: 2, shadow: true });
        drawText(ctx, 'THIS RUN WILL COUNT AS A DEATH', 192, 96, C.ASH, { align: 'center' });
        confirm.draw(ctx);
      }
    },
    key(e) {
      if (mode === 'menu') menu.key(e);
      else if (mode === 'controls') {
        if (e.code === 'Escape' || e.code === 'Enter' || e.code === 'Space') mode = 'menu';
      } else {
        if (e.code === 'KeyY') confirm.items[0].onSelect();
        else if (e.code === 'KeyN') mode = 'menu';
        else confirm.key(e);
      }
    },
    pointer(x, y, b) {
      if (mode === 'menu') menu.click(x, y, b);
      else if (mode === 'controls') mode = 'menu';
      else confirm.click(x, y, b);
    },
  };
}
