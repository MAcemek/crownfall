// Pact selection (3 or 4 boon+burden cards, tribute) and sanctuary (2 boons + rest).
import * as R from '../rules/index.js';
import { C } from '../gfx/palette.js';
import { drawText, wrapText, measure } from '../gfx/font.js';
import { dim, panel, divider } from '../gfx/draw.js';
import { drawIcon, drawBoonIcon } from '../gfx/sprites.js';
import { Tweens, ease } from '../core/tween.js';
import { RARITY, rarityOf, categoryOf } from '../core/compat.js';
import { GAP, INSET, ICON_COL, LINE, CARD_H, BTN_H, BTN_Y, cardWidth, innerWidth, layout } from './pactLayout.js';

const Y0 = 44;
const RCOL = { common: C.ASH, rare: C.BONE, legendary: C.GOLD };
const RTXT = { common: C.FOG, rare: C.BONE, legendary: C.GOLD };

export function createPact(app, { run: initialRun, onPick, onPause, onReroll }) {
  let run = initialRun;
  const sanctuary = run.phase === 'sanctuary';
  let cards = [];
  let tw = new Tweens();
  let sel = 0;
  let time = 0;
  let lock = 320;
  let lastMouse = { x: -1, y: -1 };
  let CARD_W = 112;
  let X0 = 0;

  function build() {
    cards = [];
    const offer = run.offer;
    if (sanctuary) {
      (offer.boons || []).forEach((id, i) => cards.push({ kind: 'boon', index: i, boon: id }));
      cards.push({ kind: 'rest' });
    } else (offer || []).forEach((o, i) => cards.push({ kind: 'pact', index: i, boon: o.boon, burden: o.burden }));
    const n = cards.length;
    CARD_W = cardWidth(n);
    X0 = Math.round((384 - (CARD_W * n + GAP * (n - 1))) / 2);
    tw = new Tweens();
    cards.forEach((c, i) => {
      c.lift = 0;
      c.enter = 0;
      tw.to(c, { enter: 1 }, 320, ease.outBack, { delay: 60 + i * 80 });
    });
    sel = Math.min(sel, n - 1);
  }
  build();
  sel = cards.length > 1 ? 1 : 0;

  const owned = (id) => run.boons.filter((b) => b === id).length;
  const rect = (i) => ({ x: X0 + i * (CARD_W + GAP), y: Y0, w: CARD_W, h: CARD_H });
  const btnRect = (i) => {
    const r = rect(i);
    return { x: r.x + INSET, y: r.y + BTN_Y, w: r.w - INSET * 2, h: BTN_H };
  };
  const rerollRect = () => ({ x: 284, y: 4, w: 92, h: 16 });
  const canReroll = () => !sanctuary && (run.rerolls || 0) > 0 && typeof onReroll === 'function';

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

  function reroll() {
    if (!canReroll() || lock > 0) return;
    const next = onReroll({ type: 'reroll' });
    if (next && next.offer && next !== run) {
      run = next;
      app.audio.sfx('reroll');
      build();
      lock = 260;
    }
  }

  function setSel(i) {
    if (i !== sel) {
      sel = i;
      app.audio.sfx('uiMove');
    }
  }

  function textBlock(ctx, str, x, y, w, color, shadow) {
    for (const l of wrapText(str, w)) {
      drawText(ctx, l, x, y, color, shadow ? { shadow: true } : {});
      y += LINE;
    }
    return y;
  }

  function drawCard(ctx, c, i) {
    const r = rect(i);
    const active = i === sel;
    const x = r.x;
    const y = r.y - Math.round(c.lift) + Math.round((1 - c.enter) * 30);
    ctx.globalAlpha = Math.max(0, Math.min(1, c.enter * 1.5));
    const boon = c.boon ? R.BOONS[c.boon] || { name: c.boon, desc: '' } : null;
    const rar = boon ? rarityOf(boon) : 'common';
    const frame = c.kind === 'rest' ? C.ASH : RCOL[rar];
    panel(ctx, x, y, r.w, r.h, { fill: C.SHADOW, alpha: 0.97, border: active ? C.EMBER : frame });
    // rarity-coloured inner frame
    ctx.fillStyle = frame;
    ctx.globalAlpha *= 0.7;
    ctx.fillRect(x + 2, y + 2, r.w - 4, 1);
    ctx.globalAlpha = Math.max(0, Math.min(1, c.enter * 1.5));
    drawText(ctx, String(i + 1), x + 5, y + 5, active ? C.EMBER : C.ASH);
    const ix = x + INSET;
    const iw = innerWidth(r.w);
    const L = layout(iw);
    const btn = btnRect(i);
    const drawBtn = (label) => {
      const hot = active;
      ctx.fillStyle = hot ? C.EMBER_DARK : C.DEEP;
      ctx.fillRect(btn.x, y + (btn.y - r.y), btn.w, btn.h);
      ctx.fillStyle = hot ? C.EMBER : C.ASH;
      ctx.fillRect(btn.x, y + (btn.y - r.y), btn.w, 1);
      ctx.fillRect(btn.x, y + (btn.y - r.y) + btn.h - 1, btn.w, 1);
      drawText(ctx, label, btn.x + btn.w / 2, y + (btn.y - r.y) + 3, hot ? C.WHITE : C.FOG, { align: 'center' });
    };
    if (c.kind === 'rest') {
      drawText(ctx, 'REST', x + r.w / 2, y + 22, C.BONE, { align: 'center', scale: 2, shadow: true });
      for (let k = 0; k < 3; k++) drawIcon(ctx, 'heart', x + r.w / 2 - 14 + k * 10, y + 52);
      let ty = y + 72;
      for (const l of wrapText('RESTORE ALL HP', iw)) {
        drawText(ctx, l, x + r.w / 2, ty, C.FOG, { align: 'center' });
        ty += LINE;
      }
      drawText(ctx, `HP ${run.player.hp}/${R.deriveStats(run).maxHp}`, x + r.w / 2, ty + 6, C.ASH, { align: 'center' });
      drawBtn('SELECT');
      ctx.globalAlpha = 1;
      return;
    }
    // boon half (line counts are reserved from the longest real texts, see pactLayout.js)
    drawBoonIcon(ctx, c.boon, ix, y + L.nameY);
    const nameW = iw - ICON_COL;
    let ty = y + L.nameY;
    for (const l of wrapText(boon.name, nameW)) {
      drawText(ctx, l, ix + ICON_COL, ty, C.BONE, { shadow: true });
      ty += LINE;
    }
    const label = (RARITY[rar] && RARITY[rar].label) || rar.toUpperCase();
    drawText(ctx, label, ix, y + L.rarityY, RTXT[rar]);
    drawText(ctx, categoryOf(boon).toUpperCase(), x + r.w - 5, y + 5, C.ASH, { align: 'right' }); // category tag
    textBlock(ctx, boon.desc, ix, y + L.descY, iw, C.EMBER);
    const n = owned(c.boon);
    if (n > 0) drawText(ctx, `OWNED X${n}`, ix, y + L.ownedY, C.ASH);
    if (c.kind === 'pact') {
      const dy = y + L.dividerY;
      divider(ctx, x + INSET, dy, r.w - INSET * 2, C.BLOOD_DARK);
      const bw = measure('BUT') + 6;
      ctx.fillStyle = C.SHADOW;
      ctx.fillRect(Math.round(x + r.w / 2 - bw / 2), dy - 4, bw, 9);
      drawText(ctx, 'BUT', x + r.w / 2, dy - 3, C.BLOOD, { align: 'center', shadow: C.SHADOW });
      const bu = R.BURDENS[c.burden] || { name: c.burden, desc: '' };
      drawBoonIcon(ctx, c.burden, ix, y + L.burdenY);
      let by = y + L.burdenY;
      for (const l of wrapText(bu.name, nameW)) {
        drawText(ctx, l, ix + ICON_COL, by, C.BLOOD, { shadow: true });
        by += LINE;
      }
      textBlock(ctx, bu.desc, ix, y + L.burdenDescY, iw, C.BLOOD);
    }
    drawBtn('SELECT');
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
      if ((m.x !== lastMouse.x || m.y !== lastMouse.y) && m.inside) {
        lastMouse = { x: m.x, y: m.y };
        cards.forEach((c, i) => {
          const r = rect(i);
          if (m.x >= r.x && m.x < r.x + r.w && m.y >= r.y - 6 && m.y < r.y + r.h) setSel(i);
        });
      }
      cards.forEach((c, i) => {
        c.lift += ((i === sel ? 5 : 0) - c.lift) * Math.min(1, dt / 70);
      });
    },
    draw(ctx) {
      dim(ctx, 0.97);
      drawText(ctx, sanctuary ? 'SANCTUARY' : 'CHOOSE A PACT', 192, 8, C.BONE, { align: 'center', scale: 2, shadow: true });
      drawText(ctx, sanctuary ? 'THE HOLLOW COURT GRANTS A MOMENT OF PEACE' : cards.length > 3 ? 'FOUR OFFERINGS - EVERY GIFT HAS ITS PRICE' : 'EVERY GIFT HAS ITS PRICE', 192, 28, C.ASH, { align: 'center' });
      cards.forEach((c, i) => drawCard(ctx, c, i));
      if (canReroll()) {
        const r = rerollRect();
        const hov = app.input.mouse.x >= r.x && app.input.mouse.x < r.x + r.w && app.input.mouse.y >= r.y && app.input.mouse.y < r.y + r.h;
        panel(ctx, r.x, r.y, r.w, r.h, { fill: C.SHADOW, border: hov ? C.EMBER : C.ASH, shadow: false });
        drawText(ctx, `REROLL (${run.rerolls}) [X]`, r.x + r.w / 2, r.y + 5, hov ? C.EMBER : C.BONE, { align: 'center' });
      }
      const n = cards.length;
      ctx.fillStyle = C.SHADOW;
      ctx.fillRect(0, 201, 384, 15);
      drawText(ctx, `${Array.from({ length: n }, (_, i) => i + 1).join(' ')} OR CLICK: CHOOSE   ARROWS + ENTER${canReroll() ? '   X: REROLL' : ''}`, 192, 204, C.ASH, { align: 'center', shadow: true });
    },
    key(e) {
      const c = e.code;
      const m = /^(Digit|Numpad)([1-9])$/.exec(c);
      if (m && Number(m[2]) <= cards.length) pick(Number(m[2]) - 1);
      else if (c === 'ArrowLeft' || c === 'KeyA') setSel((sel + cards.length - 1) % cards.length);
      else if (c === 'ArrowRight' || c === 'KeyD') setSel((sel + 1) % cards.length);
      else if (c === 'Enter' || c === 'Space' || c === 'NumpadEnter') pick(sel);
      else if (c === 'KeyX') reroll();
      else if (c === 'Escape' && onPause) onPause();
    },
    pointer(x, y, button) {
      if (button !== 0) return;
      if (canReroll()) {
        const r = rerollRect();
        if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) {
          reroll();
          return;
        }
      }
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
