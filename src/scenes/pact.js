// Pact selection (3 boon+burden cards) and sanctuary (2 boons + rest).
import * as R from '../rules/index.js';
import { C } from '../gfx/palette.js';
import { drawText, wrapText } from '../gfx/font.js';
import { dim, panel, divider } from '../gfx/draw.js';
import { drawIcon } from '../gfx/sprites.js';
import { Tweens, ease } from '../core/tween.js';

const CARD_W = 112;
const CARD_H = 138;
const GAP = 8;
const X0 = Math.round((384 - (CARD_W * 3 + GAP * 2)) / 2);
const Y0 = 50;

export function createPact(app, { run, onPick, onPause }) {
  const sanctuary = run.phase === 'sanctuary';
  const offer = run.offer;
  const cards = [];
  if (sanctuary) {
    (offer.boons || []).forEach((id, i) => cards.push({ kind: 'boon', index: i, boon: id }));
    cards.push({ kind: 'rest' });
  } else {
    (offer || []).forEach((o, i) => cards.push({ kind: 'pact', index: i, boon: o.boon, burden: o.burden }));
  }
  const tw = new Tweens();
  cards.forEach((c, i) => {
    c.lift = 0;
    c.enter = 0;
    tw.to(c, { enter: 1 }, 320, ease.outBack, { delay: 80 + i * 90 });
  });
  const owned = (id) => run.boons.filter((b) => b === id).length;
  let sel = 1 < cards.length ? 1 : 0;
  let time = 0;
  let lock = 320;
  let hoverIdx = -1;
  let lastMouse = { x: -1, y: -1 };

  const rect = (i) => ({ x: X0 + i * (CARD_W + GAP), y: Y0, w: CARD_W, h: CARD_H });

  function pick(i) {
    const c = cards[i];
    if (!c || lock > 0) return;
    app.audio.sfx('pactPick');
    let action;
    if (c.kind === 'pact') action = { type: 'choosePact', index: c.index };
    else if (c.kind === 'boon') action = { type: 'sanctuary', choice: 'boon', index: c.index };
    else action = { type: 'sanctuary', choice: 'heal' };
    app.pop();
    onPick(action);
  }

  function setSel(i) {
    if (i !== sel) {
      sel = i;
      app.audio.sfx('uiMove');
    }
  }

  function drawCard(ctx, c, i) {
    const r = rect(i);
    const active = i === sel;
    const x = r.x;
    const y = r.y - Math.round(c.lift) + Math.round((1 - c.enter) * 30);
    ctx.globalAlpha = Math.max(0, Math.min(1, c.enter * 1.5));
    panel(ctx, x, y, r.w, r.h, { fill: C.SHADOW, alpha: 0.97, border: active ? C.EMBER : C.ASH });
    if (active) {
      ctx.fillStyle = C.EMBER_DARK;
      ctx.fillRect(x + 2, y + 2, r.w - 4, 1);
    }
    drawText(ctx, String(i + 1), x + 6, y + 5, active ? C.EMBER : C.ASH);
    const ix = x + 8;
    const iw = r.w - 16;
    if (c.kind === 'rest') {
      drawText(ctx, 'REST', x + r.w / 2, y + 22, C.BONE, { align: 'center', scale: 2, shadow: true });
      for (let k = 0; k < 3; k++) drawIcon(ctx, 'heart', x + r.w / 2 - 14 + k * 10, y + 52);
      let ty = y + 72;
      for (const l of wrapText('RESTORE ALL HP', iw)) {
        drawText(ctx, l, x + r.w / 2, ty, C.FOG, { align: 'center' });
        ty += 9;
      }
      drawText(ctx, `HP ${run.player.hp}/${R.deriveStats(run).maxHp}`, x + r.w / 2, ty + 6, C.ASH, { align: 'center' });
      ctx.globalAlpha = 1;
      return;
    }
    const boon = R.BOONS[c.boon] || { name: c.boon, desc: '' };
    drawIcon(ctx, 'ember', ix, y + 17);
    let ty = y + 17;
    for (const l of wrapText(boon.name, iw - 12)) {
      drawText(ctx, l, ix + 11, ty, C.BONE, { shadow: true });
      ty += 9;
    }
    ty = Math.max(ty, y + 27) + 3;
    for (const l of wrapText(boon.desc, iw)) {
      drawText(ctx, l, ix, ty, C.EMBER);
      ty += 9;
    }
    const n = owned(c.boon);
    if (n > 0) drawText(ctx, `OWNED X${n}`, ix, y + 70, C.ASH);
    if (c.kind === 'pact') {
      const dy = y + 82;
      divider(ctx, x + 6, dy, r.w - 12, C.BLOOD_DARK);
      drawText(ctx, 'BUT', x + r.w / 2, dy - 3, C.BLOOD, { align: 'center', shadow: C.SHADOW });
      const bu = R.BURDENS[c.burden] || { name: c.burden, desc: '' };
      let by = dy + 9;
      for (const l of wrapText(bu.name, iw)) {
        drawText(ctx, l, ix, by, C.BLOOD, { shadow: true });
        by += 9;
      }
      by += 3;
      for (const l of wrapText(bu.desc, iw)) {
        drawText(ctx, l, ix, by, C.BLOOD);
        by += 9;
      }
    }
    ctx.globalAlpha = 1;
  }

  return {
    overlay: true,
    updateBelow: true,
    update(dt) {
      time += dt;
      lock -= dt;
      tw.update(dt);
      const m = app.input.mouse;
      if (m.x !== lastMouse.x || m.y !== lastMouse.y) {
        lastMouse = { x: m.x, y: m.y };
        hoverIdx = -1;
        cards.forEach((c, i) => {
          const r = rect(i);
          if (m.x >= r.x && m.x < r.x + r.w && m.y >= r.y - 6 && m.y < r.y + r.h) hoverIdx = i;
        });
        if (hoverIdx >= 0) setSel(hoverIdx);
      }
      cards.forEach((c, i) => {
        const target = i === sel ? 5 : 0;
        c.lift += (target - c.lift) * Math.min(1, dt / 70);
      });
    },
    draw(ctx) {
      dim(ctx, 0.9);
      drawText(ctx, sanctuary ? 'SANCTUARY' : 'CHOOSE A PACT', 192, 16, C.BONE, { align: 'center', scale: 2, shadow: true });
      drawText(ctx, sanctuary ? 'THE HOLLOW COURT GRANTS A MOMENT OF PEACE' : 'EVERY GIFT HAS ITS PRICE', 192, 34, C.ASH, { align: 'center' });
      cards.forEach((c, i) => drawCard(ctx, c, i));
      drawText(ctx, '1 2 3 OR CLICK: CHOOSE   ARROWS + ENTER', 192, 203, C.ASH, { align: 'center', shadow: true });
    },
    key(e) {
      const c = e.code;
      if (c === 'Digit1' || c === 'Numpad1') pick(0);
      else if (c === 'Digit2' || c === 'Numpad2') pick(1);
      else if (c === 'Digit3' || c === 'Numpad3') pick(2);
      else if (c === 'ArrowLeft' || c === 'KeyA') setSel((sel + cards.length - 1) % cards.length);
      else if (c === 'ArrowRight' || c === 'KeyD') setSel((sel + 1) % cards.length);
      else if (c === 'Enter' || c === 'Space' || c === 'NumpadEnter') pick(sel);
      else if (c === 'Escape' && onPause) onPause();
    },
    pointer(x, y, button) {
      if (button !== 0) return;
      cards.forEach((c, i) => {
        const r = rect(i);
        if (x >= r.x && x < r.x + r.w && y >= r.y - 6 && y < r.y + r.h) {
          setSel(i);
          pick(i);
        }
      });
    },
  };
}
