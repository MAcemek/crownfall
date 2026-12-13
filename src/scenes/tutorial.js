// Guided tutorial overlay (SPEC section 23). Six staged prompts that advance on the REAL events the rules emit,
// highlight the relevant tile / button, and work with mouse, keyboard and touch (the game scene's own input
// handles the actions; this module only watches, explains and points).
import { C } from '../gfx/palette.js';
import { drawText, wrapText } from '../gfx/font.js';
import { panel, drawBrackets } from '../gfx/draw.js';
import { TS, BX, BY } from '../gfx/draw.js';
import { codeLabel } from '../core/keys.js';
import { input } from '../core/input.js';

export const PANEL = { x: 2, y: 68, w: 96, h: 122 };
export const STAGES = ['MOVE', 'STRIKE', 'READ THE RED', 'EMBER BURST', 'KINDLE', 'SLAY THE KING'];

const dist = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

export class TutorialGuide {
  constructor(scene) {
    this.scene = scene;
    this.stage = 0;
    this.batches = [];
    this.missed = 0; // ms of "missed" notice
    this.final = null; // null | 'won' | 'dead'
    this.t = 0;
    this.skipRect = { x: PANEL.x + 4, y: PANEL.y + PANEL.h - 15, w: PANEL.w - 8, h: 12 };
  }

  get run() {
    return this.scene.run;
  }

  /** Called when an action is submitted: remember its events; they apply once the animation resolves. */
  queue(events) {
    this.batches.push(events || []);
  }

  /** Called when the scene snaps to the authoritative run after an action: at most one stage change per action. */
  commit(run) {
    const evs = this.batches.shift() || [];
    const has = (t) => evs.some((e) => e.t === t);
    const s = this.stage;
    if (s === 0 && has('playerMove')) this.stage = 1;
    else if (s === 1 && (has('strike') || evs.some((e) => e.t === 'kill' && e.type === 'pawn'))) this.stage = 2;
    else if (s === 2 && evs.length) this.stage = 3;
    else if (s === 3) {
      const b = evs.find((e) => e.t === 'burst');
      if (b) {
        if ((b.rays || []).some((r) => (r.hits || []).length) || evs.some((e) => e.t === 'kill')) this.stage = 4;
        else this.missed = 2600;
      }
    } else if (s === 4 && has('kindle')) this.stage = 5;
    this.adjust(run);
  }

  /** Skip stages whose target no longer exists (e.g. the knight already died). Never leaves a stage uncompletable. */
  adjust(run) {
    const alive = (type) => run.board.pieces.some((p) => p.type === type);
    for (let guard = 0; guard < 6; guard++) {
      if (this.stage === 1 && !alive('pawn')) this.stage = 2;
      else if (this.stage === 3 && !alive('knight')) this.stage = 4;
      else break;
    }
  }

  finish(kind) {
    this.final = kind;
    this.t = 0;
  }

  update(dt) {
    this.t += dt;
    if (this.missed > 0) this.missed -= dt;
  }

  // ---------------------------------------------------------------- what to say and where to point
  describe() {
    const sc = this.scene;
    const k = sc.keys;
    const tap = input.lastType !== 'mouse' ? 'TAP' : 'CLICK';
    const emb = sc.vm.hud.embers;
    const pieces = this.run.board.pieces;
    const nearest = (type) => {
      const p = this.run.player;
      let best = null;
      for (const q of pieces) if (q.type === type && (!best || dist(p, q) < dist(p, best))) best = q;
      return best;
    };
    switch (this.stage) {
      case 0: {
        const pawn = nearest('pawn') || nearest('knight');
        let best = null;
        for (const m of sc.legal.values()) {
          if (m.strike) continue;
          if (!best || (pawn && dist(m, pawn) < dist(best, pawn))) best = m;
        }
        return { title: 'MOVE', text: [`${tap} A BRACKETED TILE TO STEP THERE. KEYS: WASD OR ARROWS.`], tile: best };
      }
      case 1: {
        const pawn = nearest('pawn');
        let strike = null;
        let near = null;
        for (const m of sc.legal.values()) {
          if (m.strike) strike = m;
          else if (pawn && (!near || dist(m, pawn) < dist(near, pawn))) near = m;
        }
        return {
          title: 'STRIKE',
          text: [strike ? `STEP ONTO THE PAWN TO STRIKE IT. ${tap} IT.` : 'WALK NEXT TO A PAWN, THEN STEP ONTO IT TO STRIKE.'],
          tile: strike || near,
        };
      }
      case 2: {
        const threat = Object.keys(sc.threatNow || {});
        return {
          title: 'READ THE RED',
          text: [threat.length
            ? 'RED TILES: WHERE READY FOES STRIKE NEXT TURN. PIPS COUNT DOWN TO THEIR ACTION. STEP OFF THE RED, OR KINDLE, TO WAIT A TURN.'
            : 'RED TILES WILL MARK WHERE FOES STRIKE NEXT. PIPS COUNT DOWN TO THEIR ACTION. ACT ONCE TO WAIT A TURN.'],
          tiles: threat,
        };
      }
      case 3: {
        const knight = nearest('knight');
        const notice = this.missed > 0 ? 'MISSED! GET CLOSER.' : null;
        if (emb < 1) return { title: 'NO EMBERS', text: ['THE BURST COSTS AN EMBER. KINDLE TO RELOAD, THEN FIRE.'], button: 'kindle' };
        if (sc.aim) {
          return {
            title: 'EMBER BURST',
            text: [sc.aim.src === 'touch' ? 'DRAG TO AIM AT THE KNIGHT, THEN TAP FIRE.' : `AIM AT THE KNIGHT. ${tap} OR ${codeLabel(k.fire)} FIRES. THE CONE SHOWS EVERY SHARD.`],
            tile: knight ? { x: knight.x, y: knight.y } : null,
            notice,
          };
        }
        return {
          title: 'EMBER BURST',
          text: [`${tap} BURST (${codeLabel(k.aim)}) THEN AIM AT THE KNIGHT. IT COSTS ONE EMBER.`],
          button: 'aim',
          tile: knight ? { x: knight.x, y: knight.y } : null,
          notice,
        };
      }
      case 4:
        return { title: 'KINDLE', text: [`${tap} KINDLE (${codeLabel(k.kindle)}) TO RESTORE EMBERS. IT COSTS YOUR TURN, SO USE IT WHEN SAFE.`], button: 'kindle' };
      default: {
        const king = nearest('king');
        return {
          title: 'SLAY THE KING',
          text: ['KILL THE ENEMY KING TO WIN. STRIKE IT, OR BURST IT.'],
          tile: king ? { x: king.x, y: king.y } : null,
        };
      }
    }
  }

  // ---------------------------------------------------------------- drawing
  drawPrompt(ctx) {
    if (this.final) return;
    const sc = this.scene;
    const d = this.describe();
    const t = this.t;
    // highlights on the board / action bar (drawn first, under the panel)
    const pulse = 0.5 + 0.5 * Math.sin(t / 170);
    const tiles = d.tiles ? d.tiles.map((k) => k.split(',').map(Number)) : d.tile ? [[d.tile.x, d.tile.y]] : [];
    if (sc.tm.canInput() && !sc.anim) {
      for (const [x, y] of tiles) {
        const px = BX + x * TS;
        const py = BY + y * TS;
        if (!d.tiles) {
          ctx.globalAlpha = 0.18 + 0.2 * pulse;
          ctx.fillStyle = C.EMBER;
          ctx.fillRect(px, py, TS, TS);
          ctx.globalAlpha = 1;
        }
        drawBrackets(ctx, px, py, pulse > 0.5 ? C.EMBER : C.WHITE, 6, 0);
      }
      if (d.tile && !d.tiles) {
        const px = BX + d.tile.x * TS + TS / 2;
        const py = BY + d.tile.y * TS - 4 - Math.round(pulse * 3);
        ctx.fillStyle = C.EMBER;
        ctx.fillRect(px - 3, py - 3, 7, 1);
        ctx.fillRect(px - 2, py - 2, 5, 1);
        ctx.fillRect(px - 1, py - 1, 3, 1);
        ctx.fillRect(px, py, 1, 1);
      }
      if (d.button) {
        const b = sc.barButtons().find((q) => q.id === d.button);
        if (b) {
          ctx.globalAlpha = 0.5 + 0.5 * pulse;
          ctx.fillStyle = C.EMBER;
          ctx.fillRect(b.x - 2, b.y - 2, b.w + 4, 1);
          ctx.fillRect(b.x - 2, b.y + b.h + 1, b.w + 4, 1);
          ctx.fillRect(b.x - 2, b.y - 2, 1, b.h + 4);
          ctx.fillRect(b.x + b.w + 1, b.y - 2, 1, b.h + 4);
          ctx.globalAlpha = 1;
          const ax = b.x + b.w / 2;
          const ay = b.y - 5 - Math.round(pulse * 2);
          ctx.fillStyle = C.EMBER;
          ctx.fillRect(ax - 3, ay - 3, 7, 1);
          ctx.fillRect(ax - 2, ay - 2, 5, 1);
          ctx.fillRect(ax - 1, ay - 1, 3, 1);
          ctx.fillRect(ax, ay, 1, 1);
        }
      }
    }
    // the prompt panel, over the HUD column
    panel(ctx, PANEL.x, PANEL.y, PANEL.w, PANEL.h, { fill: C.SHADOW, alpha: 0.97, border: C.EMBER, shadow: false });
    drawText(ctx, `STEP ${Math.min(6, this.stage + 1)}/6`, PANEL.x + 5, PANEL.y + 5, C.EMBER_DARK);
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i < this.stage ? C.EMBER : i === this.stage ? C.WHITE : C.STONE;
      ctx.fillRect(PANEL.x + PANEL.w - 6 - (5 - i) * 7, PANEL.y + 6, 4, 4);
    }
    drawText(ctx, d.title, PANEL.x + 5, PANEL.y + 16, C.BONE, { shadow: true });
    let y = PANEL.y + 25;
    for (const para of d.text) {
      for (const l of wrapText(para, PANEL.w - 10)) {
        drawText(ctx, l, PANEL.x + 5, y, C.FOG);
        y += 9;
      }
      y += 3;
    }
    if (d.notice) {
      for (const l of wrapText(d.notice, PANEL.w - 10)) {
        drawText(ctx, l, PANEL.x + 5, y, C.BLOOD);
        y += 9;
      }
    }
    const r = this.skipRect;
    const m = input.mouse;
    const hov = m.inside && m.x >= r.x && m.x < r.x + r.w && m.y >= r.y && m.y < r.y + r.h;
    panel(ctx, r.x, r.y, r.w, r.h, { fill: C.DEEP, border: hov ? C.EMBER : C.STONE, shadow: false });
    drawText(ctx, 'SKIP TUTORIAL', r.x + r.w / 2, r.y + 3, hov ? C.EMBER : C.ASH, { align: 'center' });
  }

  /** The end card: TUTORIAL COMPLETE (or a retry card if the King fell). */
  drawFinal(ctx) {
    if (!this.final) return;
    const won = this.final === 'won';
    const k = Math.min(1, this.t / 300);
    ctx.globalAlpha = 0.78 * k;
    ctx.fillStyle = C.INK;
    ctx.fillRect(0, 0, 384, 216);
    ctx.globalAlpha = k;
    panel(ctx, 52, 66, 280, 72, { fill: C.SHADOW, border: won ? C.EMBER : C.BLOOD });
    drawText(ctx, won ? 'TUTORIAL COMPLETE' : 'THE CROWN FELL', 192, 76, won ? C.EMBER : C.BLOOD, { align: 'center', scale: 2, shadow: true });
    drawText(ctx, won ? 'YOU KNOW THE BLACK COURT. GO WEAR THE CROWN.' : 'NO HARM DONE. TRY THE TUTORIAL AGAIN.', 192, 100, C.FOG, { align: 'center' });
    const blink = Math.floor(this.t / 400) % 2 === 0;
    drawText(ctx, won ? 'ENTER / CLICK: MAIN MENU' : 'ENTER / CLICK: RETRY', 192, 120, blink ? C.BONE : C.ASH, { align: 'center' });
    ctx.globalAlpha = 1;
  }

  skipHit(x, y) {
    const r = this.skipRect;
    return !this.final && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
  }
}
