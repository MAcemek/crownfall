// Key bindings screen: Enter rebinds the selected action (next keypress), Esc cancels.
import { C } from '../gfx/palette.js';
import { drawText } from '../gfx/font.js';
import { dim, panel } from '../gfx/draw.js';
import { KEY_ACTIONS, DEFAULT_KEYS, codeLabel, isReserved } from '../core/keys.js';

export function createKeybinds(app) {
  const keys = app.settings.keys;
  const rows = KEY_ACTIONS.length + 2; // + reset, back
  let sel = 0;
  let listening = false;
  let msg = '';
  let msgT = 0;
  let time = 0;
  const back = () => app.pop();
  const say = (t) => {
    msg = t;
    msgT = 2600;
  };
  const rowY = (i) => 30 + i * 10 + (i >= KEY_ACTIONS.length ? 4 : 0);
  const activate = (i) => {
    if (i < KEY_ACTIONS.length) {
      listening = true;
      msg = '';
      app.audio.sfx('uiSelect');
    } else if (i === KEY_ACTIONS.length) {
      Object.assign(keys, DEFAULT_KEYS);
      app.applySettings();
      say('DEFAULTS RESTORED');
      app.audio.sfx('uiSelect');
    } else back();
  };
  function bind(code) {
    const [action, label] = KEY_ACTIONS[sel];
    if (isReserved(code)) {
      say(`${codeLabel(code)} IS RESERVED`);
      app.audio.sfx('invalid');
      return;
    }
    const clash = KEY_ACTIONS.find(([a]) => a !== action && keys[a] === code);
    if (clash) {
      keys[clash[0]] = keys[action]; // swap
      say(`${codeLabel(code)} WAS ${clash[1]} - SWAPPED`);
    } else say(`${label} = ${codeLabel(code)}`);
    keys[action] = code;
    app.applySettings();
    listening = false;
    app.audio.sfx('uiSelect');
  }
  return {
    overlay: true,
    update(dt) {
      time += dt;
      if (msgT > 0) msgT -= dt;
      const m = app.input.mouse;
      for (let i = 0; i < rows; i++) {
        if (listening) break;
        if (m.moved && m.x >= 70 && m.x < 314 && m.y >= rowY(i) - 2 && m.y < rowY(i) + 8 && sel !== i) sel = i;
      }
    },
    draw(ctx) {
      dim(ctx, 0.86);
      panel(ctx, 60, 8, 264, 200);
      drawText(ctx, 'KEY BINDINGS', 192, 14, C.BONE, { align: 'center', scale: 2, shadow: true });
      KEY_ACTIONS.forEach(([a, label], i) => {
        const y = rowY(i);
        const on = i === sel;
        drawText(ctx, label, 76, y, on ? C.EMBER : C.FOG);
        const txt = on && listening ? (Math.floor(time / 300) % 2 ? 'PRESS A KEY' : '...') : codeLabel(keys[a]);
        drawText(ctx, txt, 308, y, on ? (listening ? C.WHITE : C.EMBER) : C.BONE, { align: 'right' });
        if (on) {
          ctx.fillStyle = C.EMBER_DARK;
          ctx.fillRect(68, y + 2, 2, 3);
        }
      });
      [['RESET DEFAULTS', KEY_ACTIONS.length], ['BACK', KEY_ACTIONS.length + 1]].forEach(([l, i]) => {
        drawText(ctx, l, 192, rowY(i), sel === i ? C.EMBER : C.FOG, { align: 'center' });
      });
      if (msgT > 0) drawText(ctx, msg, 192, 176, C.EMBER, { align: 'center', shadow: true });
      drawText(ctx, listening ? 'PRESS A KEY   ESC: CANCEL' : 'ENTER: REBIND   ESC: BACK', 192, 196, C.ASH, { align: 'center' });
      drawText(ctx, 'ARROWS, NUMPAD AND ENTER ALWAYS WORK TOO', 192, 186, C.ASH, { align: 'center' });
    },
    key(e) {
      const c = e.code;
      if (listening) {
        if (c === 'Escape') {
          listening = false;
          say('CANCELLED');
        } else bind(c);
        return;
      }
      if (c === 'Escape' || c === 'Backspace') back();
      else if (c === 'ArrowUp') sel = (sel + rows - 1) % rows;
      else if (c === 'ArrowDown') sel = (sel + 1) % rows;
      else if (c === 'Enter' || c === 'NumpadEnter' || c === 'Space') activate(sel);
    },
    pointer(x, y, b) {
      if (b !== 0) return;
      if (listening) return;
      for (let i = 0; i < rows; i++) if (x >= 70 && x < 314 && y >= rowY(i) - 2 && y < rowY(i) + 8) {
        sel = i;
        activate(i);
        return;
      }
      if (x < 60 || x > 324 || y < 8 || y > 208) back();
    },
  };
}
