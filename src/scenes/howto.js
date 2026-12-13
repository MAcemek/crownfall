// How to Play: eight pages, each with a small board diagram drawn with the real sprites.
import * as R from '../rules/index.js';
import { C } from '../gfx/palette.js';
import { drawText, wrapText, measure } from '../gfx/font.js';
import { dim, panel, divider, dottedLine, drawBrackets, hatchTile } from '../gfx/draw.js';
import { drawSprite, drawIcon, drawBoonIcon, POSE } from '../gfx/sprites.js';

const TS = 20;

/** Tiny checkerboard at (x0,y0), cols x rows tiles. */
function board(ctx, x0, y0, cols, rows) {
  ctx.fillStyle = C.INK;
  ctx.fillRect(x0 - 2, y0 - 2, cols * TS + 4, rows * TS + 4);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    ctx.fillStyle = (x + y) % 2 === 0 ? C.STONE : C.DEEP;
    ctx.fillRect(x0 + x * TS, y0 + y * TS, TS, TS);
  }
}
const tileXY = (x0, y0, x, y) => [x0 + x * TS, y0 + y * TS];
function piece(ctx, type, x0, y0, x, y, o = {}) {
  drawSprite(ctx, type, x0 + x * TS + 10, y0 + y * TS + 15, o);
}
function redTile(ctx, x0, y0, x, y, t) {
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = C.BLOOD;
  ctx.fillRect(x0 + x * TS, y0 + y * TS, TS, TS);
  ctx.globalAlpha = 0.4;
  ctx.drawImage(hatchTile(Math.floor(t / 130)), x0 + x * TS, y0 + y * TS);
  ctx.globalAlpha = 1;
}

const PAGES = [
  {
    title: 'THE GOAL',
    text: [
      'YOU ARE A LONE WHITE KING IN THE BLACK COURT.',
      'SLAY THE ENEMY KING ON EACH OF 13 FLOORS.',
      'THE LAST FLOOR HOLDS THE HOLLOW REGENT.',
      'YOU HAVE 3 HEARTS. LOSE THEM ALL AND THE CROWN FALLS.',
    ],
    cols: 5, rows: 4,
    diagram(ctx, x0, y0, t) {
      piece(ctx, 'king', x0, y0, 2, 0);
      piece(ctx, 'pawn', x0, y0, 1, 1);
      piece(ctx, 'pawn', x0, y0, 3, 1);
      piece(ctx, 'player', x0, y0, 2, 3, { frame: Math.floor(t / 560) & 1 });
      drawText(ctx, 'SLAY', x0 + 50, y0 - 13, C.BLOOD, { align: 'center', shadow: true }); // above the board, clear of the king
    },
  },
  {
    title: 'MOVING AND STRIKING',
    text: [
      'STEP ONE TILE IN ANY OF 8 DIRECTIONS: CLICK A TILE, OR USE WASD / ARROWS / QEZC.',
      'STEP ONTO AN ENEMY TO STRIKE IT.',
      'EVERY ACTION IS A TURN. THEN THE COURT ACTS.',
    ],
    cols: 5, rows: 4,
    diagram(ctx, x0, y0, t) {
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const [px, py] = tileXY(x0, y0, 2 + dx, 1 + dy);
        const strike = dx === 1 && dy === -1;
        drawBrackets(ctx, px, py, strike ? (Math.sin(t / 120) > 0 ? C.BLOOD : C.WHITE) : C.BONE, strike ? 4 : 3, 1);
      }
      piece(ctx, 'pawn', x0, y0, 3, 0);
      piece(ctx, 'player', x0, y0, 2, 1);
    },
  },
  {
    title: 'THE EMBER BURST',
    text: [
      'YOUR WEAPON IS MAGIC: THE EMBER BURST.',
      'IT FIRES A SPREAD OF SHARDS IN A CONE. EACH SHARD HITS THE FIRST PIECE IN ITS PATH.',
      'PRESS F TO AIM: THE PREVIEW SHOWS EVERY SHARD, THE DAMAGE, AND SKULLS FOR KILLS.',
      'ENTER OR CLICK FIRES. ESC CANCELS.',
    ],
    cols: 5, rows: 4,
    diagram(ctx, x0, y0, t) {
      const px = x0 + 50;
      const py = y0 + 70;
      const march = (t / 45) % 4;
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i - 2) * 0.17;
        dottedLine(ctx, [[px, py], [px + Math.cos(a) * 62, py + Math.sin(a) * 62]], C.EMBER, 4, march);
      }
      piece(ctx, 'pawn', x0, y0, 2, 0);
      piece(ctx, 'pawn', x0, y0, 3, 1);
      drawText(ctx, '-1', x0 + 50, y0 + 1, C.WHITE, { align: 'center', shadow: true });
      drawIcon(ctx, 'skull', x0 + 66, y0 + 22);
      piece(ctx, 'player', x0, y0, 2, 3, { frame: POSE.aim });
    },
  },
  {
    title: 'EMBERS AND KINDLE',
    text: [
      'EACH BURST COSTS ONE EMBER. YOU START WITH 3.',
      'AT ZERO THE BURST WILL NOT FIRE.',
      'KINDLE (R) RESTORES EMBERS, BUT IT TAKES YOUR TURN.',
      'KILLS AND PACTS CAN BEND THESE RULES.',
    ],
    cols: 5, rows: 3,
    diagram(ctx, x0, y0) {
      for (let i = 0; i < 3; i++) drawIcon(ctx, i < 2 ? 'ember' : 'emberEmpty', x0 + 16 + i * 22, y0 + 4);
      drawText(ctx, 'EMBERS', x0 + 50, y0 + 18, C.FOG, { align: 'center' });
      piece(ctx, 'player', x0, y0, 2, 2, { frame: POSE.kindle });
      drawText(ctx, 'KINDLE +2', x0 + 50, y0 + 66, C.EMBER, { align: 'center', shadow: true }); // below the board, clear of the king
    },
  },
  {
    title: 'THREATS AND COOLDOWNS',
    text: [
      'RED TILES ARE WHERE A READY PIECE WILL STRIKE NEXT TURN.',
      'PIPS UNDER A PIECE COUNT TURNS UNTIL IT ACTS. ONE PIP + RED OUTLINE = READY.',
      'A FADED PIECE ON A RED TILE IS A REINFORCEMENT ARRIVING NEXT TURN.',
      'HOLD TAB TO SEE ALL THREATS.',
    ],
    cols: 5, rows: 4,
    diagram(ctx, x0, y0, t) {
      for (let x = 0; x < 5; x++) if (x !== 1) redTile(ctx, x0, y0, x, 1, t);
      redTile(ctx, x0, y0, 1, 2, t);
      piece(ctx, 'rook', x0, y0, 1, 1);
      ctx.fillStyle = C.BLOOD;
      ctx.fillRect(x0 + 29, y0 + 36, 2, 2);
      ctx.fillRect(x0 + 29, y0 + 39, 2, 1);
      piece(ctx, 'bishop', x0, y0, 4, 0);
      ctx.fillStyle = C.FOG;
      for (let i = 0; i < 3; i++) ctx.fillRect(x0 + 4 * TS + 4 + i * 3, y0 + 17, 2, 2);
      piece(ctx, 'knight', x0, y0, 3, 3, { alpha: 0.45 });
      drawBrackets(ctx, x0 + 3 * TS, y0 + 3 * TS, C.BLOOD, 4, 1);
      piece(ctx, 'player', x0, y0, 2, 2);
    },
  },
  {
    title: 'PACTS',
    text: [
      'AFTER EACH FLOOR, CHOOSE A PACT: A BOON AND A BURDEN, TOGETHER.',
      'THE BOON MAKES YOU STRONGER. THE BURDEN (IN RED) MAKES THE COURT HARDER.',
      'RARITY: COMMON (ASH), RARE (BONE), LEGENDARY (GOLD).',
      'SANCTUARIES ON FLOORS 4 AND 8 OFFER REST INSTEAD.',
    ],
    cols: 0, rows: 0,
    diagram(ctx, x0, y0) {
      // a mock pact card; names, rarity and text come from the real data
      const boon = R.BOONS.royal_stride;
      const burden = R.BURDENS.rally;
      const iw = 100;
      panel(ctx, x0 - 6, y0 - 4, 112, 102, { fill: C.SHADOW, border: C.GOLD, shadow: false });
      drawBoonIcon(ctx, boon.id, x0, y0 + 2);
      drawText(ctx, boon.name, x0 + 16, y0 + 2, C.BONE, { shadow: true });
      drawText(ctx, R.RARITY[boon.rarity].label, x0 + 16, y0 + 12, C.GOLD);
      let y = y0 + 25;
      for (const l of wrapText(boon.desc, iw)) {
        drawText(ctx, l, x0, y, C.EMBER);
        y += 9;
      }
      const dy = y + 7;
      divider(ctx, x0, dy, iw, C.BLOOD_DARK);
      const bw = measure('BUT') + 6;
      ctx.fillStyle = C.SHADOW;
      ctx.fillRect(Math.round(x0 + iw / 2 - bw / 2), dy - 4, bw, 9);
      drawText(ctx, 'BUT', x0 + iw / 2, dy - 3, C.BLOOD, { align: 'center' });
      drawBoonIcon(ctx, burden.id, x0, dy + 8);
      drawText(ctx, burden.name, x0 + 16, dy + 8, C.BLOOD, { shadow: true });
      y = dy + 24;
      for (const l of wrapText(burden.desc, iw)) {
        drawText(ctx, l, x0, y, C.BLOOD);
        y += 9;
      }
    },
  },
  {
    title: 'CROSSROADS AND DAILIES',
    text: [
      'AFTER THE PACT ON FLOORS 2, 6 AND 10 YOU REACH A CROSSROADS: A STRANGE EVENT WITH A CHOICE. SOME OPTIONS COST HP OR GRANT A BURDEN. THE LAST ONE IS ALWAYS FREE.',
      'THE DAILY CHALLENGE IS ONE SHARED SEED PER DAY WITH A FIXED STARTING BOON AND BURDEN. ONLY THE FIRST RUN OF THE DAY IS RECORDED.',
    ],
    cols: 0, rows: 0,
    diagram(ctx, x0, y0, t) {
      panel(ctx, x0 - 6, y0 - 4, 112, 102, { fill: C.SHADOW, border: C.ASH, shadow: false });
      drawText(ctx, 'ASH SHRINE', x0 + 50, y0 + 2, C.BONE, { align: 'center', shadow: true });
      const opt = (i, label, on) => {
        panel(ctx, x0, y0 + 16 + i * 22, 100, 18, { fill: on ? C.DEEP : C.SHADOW, border: on ? C.EMBER : C.ASH, shadow: false });
        drawText(ctx, `${i + 1}`, x0 + 5, y0 + 22 + i * 22, on ? C.EMBER : C.ASH);
        drawText(ctx, label, x0 + 15, y0 + 22 + i * 22, on ? C.EMBER : C.BONE);
      };
      opt(0, 'OFFER BLOOD', Math.floor(t / 900) % 2 === 0);
      opt(1, 'PASS', Math.floor(t / 900) % 2 === 1);
      drawIcon(ctx, 'heart', x0 + 6, y0 + 64);
      drawText(ctx, 'DAILY 2026-12-12', x0 + 50, y0 + 80, C.GOLD, { align: 'center', shadow: true });
    },
  },
  {
    title: 'THE BOSSES',
    text: [
      'FLOOR 13 HOLDS A BOSS. THE HOLLOW REGENT IS A QUEEN-LIKE TYRANT: IT SUMMONS KNIGHTS AND ROOKS, THEN ARMS LIGHTNING ON YOUR ROW AND COLUMN.',
      'AFTER YOUR FIRST VICTORY THE GILDED WARDEN MAY GUARD THE LAST FLOOR INSTEAD. WHILE A BASTION STANDS IT TAKES AT MOST 1 DAMAGE PER ACTION. BREAK THE BASTIONS FIRST.',
    ],
    cols: 0, rows: 0,
    diagram(ctx, x0, y0, t) {
      const f = Math.floor(t / 560) & 1;
      drawSprite(ctx, Math.floor(t / 3000) % 2 ? 'warden' : 'regent', x0 + 40, y0 + 62, { frame: f });
      drawSprite(ctx, 'bastion', x0 + 82, y0 + 62, { frame: f });
      ctx.fillStyle = C.BLOOD;
      ctx.globalAlpha = 0.5 + 0.3 * Math.sin(t / 120);
      ctx.fillRect(x0 + 8, y0 + 68, 84, 2);
      ctx.globalAlpha = 1;
    },
  },
];

export function createHowTo(app) {
  let page = 0;
  let time = 0;
  const back = () => app.pop();
  const go = (d) => {
    const n = Math.max(0, Math.min(PAGES.length - 1, page + d));
    if (n !== page) {
      page = n;
      app.audio.sfx('uiMove');
    }
  };
  const nav = () => ({ prev: { x: 20, y: 189, w: 60, h: 15 }, next: { x: 304, y: 189, w: 60, h: 15 }, exit: { x: 162, y: 189, w: 60, h: 15 } });
  const inR = (r, x, y) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
  return {
    overlay: true,
    update(dt) {
      time += dt;
    },
    draw(ctx) {
      dim(ctx, 0.93);
      panel(ctx, 8, 6, 368, 204);
      const p = PAGES[page];
      drawText(ctx, 'HOW TO PLAY', 192, 12, C.ASH, { align: 'center' });
      drawText(ctx, p.title, 192, 24, C.BONE, { align: 'center', scale: 2, shadow: true });
      const x0 = 34;
      const y0 = 56;
      if (p.cols) board(ctx, x0, y0, p.cols, p.rows);
      p.diagram(ctx, x0, y0, time);
      let ty = 52;
      for (const para of p.text) {
        for (const l of wrapText(para, 214)) {
          drawText(ctx, l, 150, ty, C.FOG);
          ty += 9;
        }
        ty += 5;
      }
      drawText(ctx, `${page + 1} / ${PAGES.length}`, 192, 176, C.EMBER, { align: 'center' });
      const n = nav();
      const m = app.input.mouse;
      const btn = (r, label, on) => {
        panel(ctx, r.x, r.y, r.w, r.h, { fill: C.SHADOW, border: on && inR(r, m.x, m.y) ? C.EMBER : on ? C.ASH : C.STONE, shadow: false });
        drawText(ctx, label, r.x + r.w / 2, r.y + 4, on ? C.BONE : C.ASH, { align: 'center' });
      };
      btn(n.prev, '< PREV', page > 0);
      btn(n.next, 'NEXT >', page < PAGES.length - 1);
      btn(n.exit, 'BACK', true);
    },
    key(e) {
      const c = e.code;
      if (c === 'Escape' || c === 'Backspace') back();
      else if (c === 'ArrowRight' || c === 'KeyD' || c === 'Enter' || c === 'Space') {
        if (page === PAGES.length - 1 && c !== 'ArrowRight' && c !== 'KeyD') back();
        else go(1);
      } else if (c === 'ArrowLeft' || c === 'KeyA') go(-1);
    },
    pointer(x, y, b) {
      if (b === 2) return back();
      if (b !== 0) return;
      const n = nav();
      if (inR(n.prev, x, y)) go(-1);
      else if (inR(n.next, x, y)) go(1);
      else if (inR(n.exit, x, y)) back();
      else go(x > 192 ? 1 : -1);
    },
  };
}
