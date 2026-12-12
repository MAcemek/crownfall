// Settings overlay. Changes apply immediately and persist to crownfall.settings.
import { C } from '../gfx/palette.js';
import { drawText } from '../gfx/font.js';
import { dim, panel, Menu } from '../gfx/draw.js';

export function createSettings(app) {
  const s = app.settings;
  const sfx = (n) => app.audio.sfx(n);
  const changed = () => app.applySettings();
  const vol = (prop, label) => ({
    label,
    value: () => String(s[prop]),
    onLeft: () => { s[prop] = Math.max(0, s[prop] - 1); changed(); sfx('uiSelect'); },
    onRight: () => { s[prop] = Math.min(10, s[prop] + 1); changed(); sfx('uiSelect'); },
  });
  const toggle = (prop, label) => {
    const flip = () => { s[prop] = !s[prop]; changed(); sfx('uiSelect'); };
    return { label, value: () => (s[prop] ? 'ON' : 'OFF'), onLeft: flip, onRight: flip, onSelect: flip };
  };
  const back = () => app.pop();
  const menu = new Menu(
    [
      vol('master', 'MASTER VOLUME'),
      vol('music', 'MUSIC VOLUME'),
      vol('sfx', 'SFX VOLUME'),
      toggle('shake', 'SCREEN SHAKE'),
      toggle('fastEnemy', 'FAST ENEMY TURNS'),
      toggle('alwaysThreats', 'ALWAYS SHOW THREATS'),
      {
        label: 'FULLSCREEN',
        value: () => (document.fullscreenElement ? 'ON' : 'OFF'),
        onLeft: () => app.toggleFullscreen(),
        onRight: () => app.toggleFullscreen(),
        onSelect: () => app.toggleFullscreen(),
      },
      { label: 'BACK', onSelect: back },
    ],
    { x: 192, y: 62, gap: 14, w: 250, split: true, sfx, onBack: back }
  );
  // BACK row is centred text in a split menu; fine.
  return {
    overlay: true,
    update(dt) {
      menu.update(dt, app.input.mouse);
    },
    draw(ctx) {
      dim(ctx, 0.82);
      panel(ctx, 52, 24, 280, 168);
      drawText(ctx, 'SETTINGS', 192, 32, C.BONE, { align: 'center', scale: 2, shadow: true });
      menu.draw(ctx);
      drawText(ctx, 'ARROWS: ADJUST   ENTER: TOGGLE   ESC: BACK', 192, 180, C.ASH, { align: 'center' });
    },
    key(e) {
      menu.key(e);
    },
    pointer(x, y, b) {
      if (!menu.click(x, y, b) && b === 0 && (x < 52 || x > 332 || y < 24 || y > 192)) back();
    },
  };
}
