// The game scene: holds the run, animates rule events on a view model, draws board + HUD.
import * as R from '../rules/index.js';
import { C, W } from '../gfx/palette.js';
import { drawText, measure, wrapText, fit } from '../gfx/font.js';
import { drawSprite, drawSpriteOutline, drawMini, drawIcon } from '../gfx/sprites.js';
import {
  TS, BX, BY, BOARD, boardLayer, drawBackground, drawVignette, Motes, hatchTile, fillTile,
  drawBrackets, dottedLine, panel, bar, divider, onBoard, dim,
} from '../gfx/draw.js';
import { Particles } from '../gfx/particles.js';
import { shake } from '../gfx/shake.js';
import { Tweens, ease } from '../core/tween.js';
import { input, DIR_KEYS } from '../core/input.js';
import { saveRun, clearRun } from '../core/save.js';

const TAU = Math.PI * 2;
const key = (x, y) => `${x},${y}`;

function safe(fn, dflt) {
  try {
    return fn();
  } catch (e) {
    return dflt;
  }
}

export class GameScene {
  constructor(app, run, opts = {}) {
    this.app = app;
    this.run = run;
    this.time = 0;
    this.tw = new Tweens();
    this.fx = new Particles();
    this.motes = new Motes();
    this.anim = null;
    this.buffer = null;
    this.hover = null;
    this.lastAngle = -Math.PI / 2;
    this.veil = 0;
    this.hurtFlash = 0;
    this.noEmbers = 0;
    this.phases = new Map();
    this.pvCache = new Map();
    this.pactOpen = false;
    this.debug = !!opts.debug;
    this.vm = this.buildVM(run);
    this.refresh();
  }

  // ------------------------------------------------------------ lifecycle
  enter() {
    this.app.music.play(this.run.floor === 13 ? 'regent' : 'court');
    if (this.run.phase === 'pact' || this.run.phase === 'sanctuary') {
      this.openPact();
    } else if (this.run.phase === 'floor') {
      this.banner(`FLOOR ${this.run.floor} - ${this.run.board.formation}`);
      this.introFade();
    }
  }

  resume() {
    this.pactOpen = false;
    this.app.music.play(this.run.floor === 13 ? 'regent' : 'court');
  }

  // ------------------------------------------------------------ view model
  phaseOf(id) {
    let p = this.phases.get(id);
    if (p === undefined) {
      p = (id * 0.6180339887) % 1;
      this.phases.set(id, p);
    }
    return p;
  }

  makeEnt(p, alpha = 1) {
    return {
      id: p.id, type: p.type, x: p.x, y: p.y, hp: p.hp, maxHp: p.maxHp, cd: p.cd, cdMax: p.cdMax,
      hz: 0, sx: 1, sy: 1, lx: 0, ly: 0, flash: 0, flashColor: C.WHITE, alpha, phase: this.phaseOf(p.id),
    };
  }

  buildVM(run) {
    const ents = new Map();
    for (const p of run.board.pieces) ents.set(p.id, this.makeEnt(p));
    return {
      ents,
      player: {
        id: 'player', type: 'player', x: run.player.x, y: run.player.y, hz: 0, sx: 1, sy: 1, lx: 0, ly: 0,
        flash: 0, flashColor: C.WHITE, alpha: 1, phase: 0.35, hidden: false,
      },
      hud: { hp: run.player.hp, embers: run.player.embers, ward: run.player.ward },
      warns: run.board.hazards.filter((h) => h.armed).map((h) => ({ axis: h.axis, index: h.index })),
      incoming: run.board.incoming ? { ...run.board.incoming } : null,
    };
  }

  introFade() {
    let i = 0;
    for (const e of this.vm.ents.values()) {
      e.alpha = 0;
      this.tw.to(e, { alpha: 1 }, 320, ease.outQuad, { delay: 80 + i++ * 45 });
    }
  }

  refresh() {
    const run = this.run;
    this.pvCache.clear();
    this.moveHurt = new Map();
    if (run.phase !== 'floor') {
      this.threatNow = {};
      this.threatAll = {};
      this.legal = new Map();
      return;
    }
    this.threatNow = safe(() => R.threats(run).tiles, {});
    this.threatAll = safe(() => R.threats(run, { all: true }).tiles, {});
    this.legal = new Map();
    for (const m of safe(() => R.legalMoves(run), [])) this.legal.set(key(m.x, m.y), m);
  }

  get fog() {
    return this.run.burdens.includes('fog');
  }

  // ------------------------------------------------------------ acting
  act(action) {
    if (this.anim) {
      this.buffer = () => this.act(action);
      return false;
    }
    const floorAct = action.type === 'move' || action.type === 'burst' || action.type === 'kindle';
    if (floorAct) {
      if (this.run.phase !== 'floor') return false;
      if (!safe(() => R.canAct(this.run, action), false)) {
        this.deny(action);
        return false;
      }
    }
    const res = R.step(this.run, action);
    this.begin(res);
    return true;
  }

  deny(action) {
    this.app.audio.sfx('deny');
    if (action.type === 'burst' && this.run.player.embers < 1) this.noEmbers = 900;
  }

  begin(res) {
    this.hover = null;
    this.anim = { queue: res.events.slice(), wait: 0, next: res.run };
    if (!res.events.length) this.anim.wait = 0;
  }

  runAnim(dt) {
    const a = this.anim;
    if (!a) return;
    a.wait -= dt;
    if (a.wait < -60) a.wait = -60;
    while (a.wait <= 0 && a.queue.length) {
      const ev = a.queue.shift();
      a.wait += this.playEvent(ev, a) || 0;
    }
    if (!a.queue.length && a.wait <= 0 && this.tw.active === 0) this.finishAnim();
  }

  finishAnim() {
    const next = this.anim.next;
    this.anim = null;
    this.run = next;
    this.vm = this.buildVM(next);
    this.refresh();
    this.afterStep();
  }

  afterStep() {
    const r = this.run;
    if (r.phase === 'dead' || r.phase === 'won') {
      this.endRun(r);
      return;
    }
    saveRun(r);
    this.app.music.play(r.floor === 13 ? 'regent' : 'court');
    if (r.phase === 'pact' || r.phase === 'sanctuary') {
      this.openPact();
      return;
    }
    if (this.buffer) {
      const b = this.buffer;
      this.buffer = null;
      b();
    }
  }

  openPact() {
    if (this.pactOpen) return;
    this.pactOpen = true;
    this.buffer = null;
    this.app.push(
      this.app.make.pact(this.app, {
        run: this.run,
        onPause: () => this.openPause(),
        onPick: (action) => {
          this.pactOpen = false;
          this.act(action);
        },
      })
    );
  }

  openPause() {
    this.app.push(this.app.make.pause(this.app, { onAbandon: () => this.endRun({ ...this.run, phase: 'dead' }) }));
  }

  endRun(run) {
    const app = this.app;
    let newly = [];
    try {
      const res = R.applyRunResult(app.meta, run);
      app.meta = res.meta;
      newly = res.newlyUnlocked || [];
      app.saveMeta();
    } catch (e) {
      /* keep going to the end screen */
    }
    clearRun();
    app.setRoot(app.make.end(app, { run, newly }));
  }

  // ------------------------------------------------------------ input
  cursorAngle() {
    const m = input.mouse;
    const p = this.vm.player;
    const px = BX + (p.x + 0.5) * TS;
    const py = BY + (p.y + 0.5) * TS;
    if (m.inside && Math.hypot(m.x - px, m.y - py) > 3) {
      this.lastAngle = Math.atan2(m.y - py, m.x - px);
    }
    return this.lastAngle;
  }

  heldDir() {
    for (const k of input.keys) {
      const d = DIR_KEYS[k];
      if (d) return d;
    }
    return null;
  }

  doDir(dx, dy, shift) {
    if (this.run.phase !== 'floor') return;
    if (shift) {
      this.lastAngle = Math.atan2(dy, dx);
      this.act({ type: 'burst', angle: this.lastAngle });
      return;
    }
    const p = this.run.player;
    const tx = p.x + dx;
    const ty = p.y + dy;
    if (this.legal.has(key(tx, ty))) this.act({ type: 'move', x: tx, y: ty });
    else this.app.audio.sfx('deny');
  }

  key(e) {
    const c = e.code;
    if (c === 'Escape') {
      this.openPause();
      return;
    }
    if (e.repeat) return;
    if (this.run.phase !== 'floor') return;
    if (c === 'KeyR') {
      this.act({ type: 'kindle' });
      return;
    }
    if (c === 'Space') {
      this.act({ type: 'burst', angle: this.cursorAngle() });
      return;
    }
    const d = DIR_KEYS[c];
    if (d) {
      if (this.anim) this.buffer = () => this.doDir(d[0], d[1], e.shiftKey);
      else this.doDir(d[0], d[1], e.shiftKey);
      return;
    }
    if (this.debug && c === 'KeyH' && !this.anim) {
      // debug: cycle the enemy king/regent hp 15 -> 6 -> 1 (boss phases)
      const t = this.run.board.pieces.find((p) => p.type === 'regent' || p.type === 'king');
      if (t) {
        t.hp = t.hp > 15 ? 15 : t.hp > 6 ? 6 : 1;
        this.vm = this.buildVM(this.run);
        this.refresh();
      }
      return;
    }
    if (this.debug && c === 'KeyK' && !this.anim && typeof R.debugKillKing === 'function') {
      const res = R.debugKillKing(this.run);
      if (res && res.run) this.begin(res);
      else if (res) this.begin({ run: res, events: [] });
    }
  }

  pointer(mx, my, button) {
    if (this.run.phase !== 'floor') return;
    if (button === 2) {
      this.act({ type: 'burst', angle: this.cursorAngle() });
      return;
    }
    if (button !== 0 || !onBoard(mx, my)) return;
    const tx = Math.floor((mx - BX) / TS);
    const ty = Math.floor((my - BY) / TS);
    const p = this.run.player;
    if (tx === p.x && ty === p.y) {
      this.act({ type: 'kindle' });
    } else if (this.legal.has(key(tx, ty))) {
      this.act({ type: 'move', x: tx, y: ty });
    }
  }

  // ------------------------------------------------------------ animation helpers
  entCenter(e) {
    return { x: BX + e.x * TS + 10 + e.lx, y: BY + e.y * TS + 8 + e.ly - e.hz };
  }

  hop(e, from, to, dur, h) {
    e.x = from.x;
    e.y = from.y;
    this.tw.add({
      dur,
      update: (k) => {
        e.x = from.x + (to.x - from.x) * k;
        e.y = from.y + (to.y - from.y) * k;
        const air = Math.sin(k * Math.PI);
        const land = k > 0.72 ? Math.sin(((k - 0.72) / 0.28) * Math.PI) : 0;
        e.hz = air * h;
        e.sy = 1 + 0.14 * air - 0.2 * land;
        e.sx = 1 - 0.08 * air + 0.2 * land;
      },
      done: () => {
        e.x = to.x;
        e.y = to.y;
        e.hz = 0;
        e.sx = 1;
        e.sy = 1;
      },
    });
  }

  lunge(e, to, dur, onPeak) {
    const dx = (to.x - e.x) * TS * 0.6;
    const dy = (to.y - e.y) * TS * 0.6;
    const len = Math.hypot(dx, dy) || 1;
    const cap = Math.min(1, 44 / len);
    let fired = false;
    this.tw.add({
      dur,
      update: (k) => {
        const f = k < 0.4 ? ease.outCubic(k / 0.4) : 1 - ease.inOutQuad((k - 0.4) / 0.6);
        e.lx = dx * cap * f;
        e.ly = dy * cap * f;
        if (!fired && k >= 0.4) {
          fired = true;
          if (onPeak) onPeak();
        }
      },
      done: () => {
        e.lx = 0;
        e.ly = 0;
      },
    });
  }

  flash(e, color, ms) {
    e.flash = ms;
    e.flashColor = color;
  }

  banner(text, sub) {
    this.fx.add({
      life: 1900,
      draw: (ctx, k) => {
        const env = Math.min(1, k * 8, (1 - k) * 4);
        ctx.globalAlpha = 0.75 * env;
        ctx.fillStyle = C.INK;
        ctx.fillRect(0, 88, W, sub ? 34 : 26);
        ctx.globalAlpha = env;
        ctx.fillStyle = C.ASH;
        ctx.fillRect(0, 88, W, 1);
        ctx.fillRect(0, (sub ? 121 : 113), W, 1);
        const slide = Math.round((1 - Math.min(1, k * 6)) * 12);
        drawText(ctx, text, 192 + slide, 94, C.BONE, { align: 'center', scale: 2, shadow: true });
        if (sub) drawText(ctx, sub, 192 - slide, 111, C.FOG, { align: 'center', shadow: true });
        ctx.globalAlpha = 1;
      },
    });
  }

  burstFx(ev) {
    const p = this.vm.player;
    const cx = BX + (p.x + 0.5) * TS;
    const cy = BY + (p.y + 0.5) * TS;
    const ax = Math.cos(ev.angle);
    const ay = Math.sin(ev.angle);
    this.fx.add({
      life: 170,
      draw: (ctx, k) => {
        const r = 3 + k * 9;
        const fx = Math.round(cx + ax * 8);
        const fy = Math.round(cy + ay * 8);
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = k < 0.35 ? C.WHITE : C.EMBER;
        ctx.fillRect(fx - 1, fy - 1, 3, 3);
        ctx.fillStyle = C.EMBER;
        ctx.fillRect(Math.round(fx - r), fy, Math.round(r * 2) + 1, 1);
        ctx.fillRect(fx, Math.round(fy - r), 1, Math.round(r * 2) + 1);
        ctx.globalAlpha = 1;
      },
    });
    for (const ray of ev.rays) {
      const pts = ray.pts.map(([x, y]) => [BX + x * TS, BY + y * TS]);
      if (pts.length < 2) continue;
      const cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      const total = cum[cum.length - 1];
      const at = (d) => {
        d = Math.max(0, Math.min(total, d));
        let i = 1;
        while (i < cum.length - 1 && cum[i] < d) i++;
        const seg = cum[i] - cum[i - 1] || 1;
        const f = (d - cum[i - 1]) / seg;
        return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f];
      };
      let sparked = false;
      this.fx.add({
        life: 150,
        draw: (ctx, k) => {
          const head = ease.outCubic(Math.min(1, k * 1.15)) * total;
          const tail = Math.max(0, head - 26);
          for (let d = tail; d <= head; d += 2) {
            const [x, y] = at(d);
            const f = (d - tail) / Math.max(1, head - tail);
            ctx.globalAlpha = (0.25 + 0.75 * f) * (k > 0.8 ? (1 - k) * 5 : 1);
            ctx.fillStyle = f > 0.85 ? C.WHITE : C.EMBER;
            ctx.fillRect(Math.round(x), Math.round(y), f > 0.6 ? 2 : 1, f > 0.6 ? 2 : 1);
          }
          ctx.globalAlpha = 1;
          if (!sparked && k > 0.85) {
            sparked = true;
            const [x, y] = at(total);
            this.fx.sparks(x, y, 4, C.EMBER, 40, 260);
          }
        },
      });
    }
  }

  kindleFx() {
    const p = this.vm.player;
    this.fx.add({
      life: 560,
      draw: (ctx, k) => {
        const cx = BX + (p.x + 0.5) * TS;
        const cy = BY + (p.y + 0.5) * TS - 2;
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * TAU + k * Math.PI * 3;
          const rad = 18 * (1 - k) + 3;
          const x = cx + Math.cos(a) * rad;
          const y = cy + Math.sin(a) * rad * 0.6 - k * 8;
          ctx.globalAlpha = Math.min(1, (1 - k) * 2);
          ctx.fillStyle = i % 3 === 0 ? C.WHITE : i % 2 ? C.EMBER : C.EMBER_DARK;
          ctx.fillRect(Math.round(x), Math.round(y), 1 + (i % 4 === 0 ? 1 : 0), 1 + (i % 4 === 0 ? 1 : 0));
        }
        ctx.globalAlpha = 1;
      },
    });
  }

  ringFx(cx, cy, color, life = 320, r0 = 6, r1 = 16) {
    this.fx.add({
      life,
      draw: (ctx, k) => {
        const r = r0 + (r1 - r0) * ease.outQuad(k);
        ctx.globalAlpha = (1 - k) * 0.9;
        ctx.fillStyle = color;
        for (let a = 0; a < 28; a++) {
          const t = (a / 28) * TAU;
          ctx.fillRect(Math.round(cx + Math.cos(t) * r), Math.round(cy + Math.sin(t) * r * 0.8), 1, 1);
        }
        ctx.globalAlpha = 1;
      },
    });
  }

  boltFx(axis, index) {
    const pts = [];
    if (axis === 'row') {
      const y = BY + index * TS + 10;
      for (let x = BX - 4; x <= BX + BOARD + 4; x += 7) pts.push([x, y + Math.round((Math.random() - 0.5) * 8)]);
    } else {
      const x = BX + index * TS + 10;
      for (let y = BY - 14; y <= BY + BOARD + 4; y += 7) pts.push([x + Math.round((Math.random() - 0.5) * 8), y]);
    }
    this.fx.add({
      life: 320,
      draw: (ctx, k) => {
        const on = k < 0.2 || (k < 0.7 && Math.random() < 0.7);
        ctx.globalAlpha = (1 - k) * 0.5;
        ctx.fillStyle = C.BLOOD;
        if (axis === 'row') ctx.fillRect(BX, BY + index * TS, BOARD, TS);
        else ctx.fillRect(BX + index * TS, BY, TS, BOARD);
        if (!on) {
          ctx.globalAlpha = 1;
          return;
        }
        for (const [w, col, al] of [[5, C.BLOOD, 0.35], [3, C.BONE, 0.9], [1, C.WHITE, 1]]) {
          ctx.globalAlpha = al * (1 - k * 0.5);
          ctx.fillStyle = col;
          for (let i = 1; i < pts.length; i++) {
            const [x0, y0] = pts[i - 1];
            const [x1, y1] = pts[i];
            const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
            for (let s = 0; s <= n; s++) {
              const f = s / n;
              ctx.fillRect(Math.round(x0 + (x1 - x0) * f - (w >> 1)), Math.round(y0 + (y1 - y0) * f - (w >> 1)), w, w);
            }
          }
        }
        ctx.globalAlpha = 1;
      },
    });
  }

  // ------------------------------------------------------------ events
  playEvent(ev, a) {
    const f = this.app.settings.fastEnemy ? 0.5 : 1;
    const vm = this.vm;
    const ents = vm.ents;
    const P = vm.player;
    const au = this.app.audio;
    switch (ev.t) {
      case 'playerMove':
        au.sfx('step');
        this.hop(P, ev.from, ev.to, 110, 5);
        return 110;
      case 'strike':
        au.sfx('strike');
        this.lunge(P, ev.to, 160);
        return 85;
      case 'burst':
        this.burstFx(ev);
        au.sfx('burst');
        shake.add(2, 140);
        vm.hud.embers = Math.max(0, vm.hud.embers - 1);
        return 140;
      case 'damage': {
        const e = ents.get(ev.id);
        if (e) {
          e.hp = ev.hp;
          this.flash(e, C.WHITE, 140);
          const c = this.entCenter(e);
          this.fx.text('-' + ev.amount, c.x, c.y - 10, C.WHITE);
          this.fx.sparks(c.x, c.y, 6, C.EMBER, 55, 300);
        }
        au.sfx('hit');
        return 40;
      }
      case 'armor': {
        const e = ents.get(ev.id);
        if (e) {
          const c = this.entCenter(e);
          this.fx.text('ARMOR', c.x, c.y - 10, C.FOG);
          this.ringFx(c.x, c.y, C.FOG, 240, 4, 10);
        }
        au.sfx('ward');
        return 30;
      }
      case 'stun': {
        const e = ents.get(ev.id);
        if (e) {
          e.cd = ev.cd;
          const c = this.entCenter(e);
          this.fx.text('SLOWED', c.x, c.y - 10, C.EMBER);
        }
        return 20;
      }
      case 'kill': {
        const e = ents.get(ev.id);
        const type = e ? e.type : ev.type;
        const ex = e ? e.x : ev.x;
        const ey = e ? e.y : ev.y;
        this.fx.crumble(type, BX + ex * TS + 10, BY + ey * TS + 15);
        this.fx.sparks(BX + ex * TS + 10, BY + ey * TS + 8, 8, C.BONE, 70, 400);
        ents.delete(ev.id);
        au.sfx('kill');
        shake.add(type === 'king' || type === 'regent' ? 5 : 2, 180);
        return 70;
      }
      case 'kindle':
        this.kindleFx();
        au.sfx('kindle');
        vm.hud.embers = ev.embers;
        vm.hud.ward = ev.ward;
        return 280;
      case 'ember':
        vm.hud.embers = ev.embers;
        this.fx.text('+1', BX + (P.x + 0.5) * TS, BY + P.y * TS - 6, C.EMBER);
        return 20;
      case 'heal': {
        vm.hud.hp = ev.hp;
        this.fx.text('+' + ev.amount, BX + (P.x + 0.5) * TS, BY + P.y * TS - 6, C.BONE);
        au.sfx('ward');
        return 60;
      }
      case 'hazardWarn':
        vm.warns.push({ axis: ev.axis, index: ev.index });
        au.sfx('hazardWarn');
        return 110 * f;
      case 'hazardStrike':
        vm.warns = vm.warns.filter((w) => !(w.axis === ev.axis && w.index === ev.index));
        this.boltFx(ev.axis, ev.index);
        au.sfx('lightning');
        shake.add(4, 220);
        return 170;
      case 'enemyAttack': {
        const e = ents.get(ev.id);
        if (e) this.lunge(e, ev.to, 170);
        au.sfx('strike');
        return 85 * f;
      }
      case 'playerHurt':
        if (ev.blocked) {
          const c = { x: BX + (P.x + 0.5) * TS, y: BY + (P.y + 0.5) * TS };
          this.ringFx(c.x, c.y, C.BONE, 340, 6, 17);
          this.fx.text('WARDED', c.x, c.y - 16, C.BONE);
          vm.hud.ward = false;
          au.sfx('ward');
        } else {
          this.flash(P, C.BLOOD, 260);
          vm.hud.hp = ev.hp;
          this.hurtFlash = 1;
          const c = { x: BX + (P.x + 0.5) * TS, y: BY + P.y * TS };
          this.fx.text('-' + ev.amount, c.x, c.y - 4, C.BLOOD, { scale: 2 });
          this.fx.sparks(c.x, c.y + 8, 8, C.BLOOD, 60, 380);
          shake.add(4, 240);
          au.sfx('playerHurt');
        }
        return 90 * f;
      case 'enemyMove': {
        const e = ents.get(ev.id);
        if (e) this.hop(e, ev.from, ev.to, 130, 4);
        return 140 * f;
      }
      case 'promote': {
        const e = ents.get(ev.id);
        const np = a.next.board.pieces.find((p) => p.id === ev.id);
        if (e) {
          if (np) {
            e.type = np.type;
            e.maxHp = np.maxHp;
            e.hp = np.hp;
          }
          this.flash(e, C.WHITE, 280);
          const c = this.entCenter(e);
          this.ringFx(c.x, c.y, C.BONE, 360, 4, 18);
          this.fx.sparks(c.x, c.y, 10, C.BONE, 70, 450);
        }
        au.sfx('promote');
        return 220 * f;
      }
      case 'incoming':
        vm.incoming = { x: ev.x, y: ev.y, type: ev.type };
        au.sfx('hazardWarn');
        return 60 * f;
      case 'spawn': {
        vm.incoming = null;
        const e = this.makeEnt(ev.piece, 0);
        ents.set(e.id, e);
        this.tw.to(e, { alpha: 1 }, 380, ease.outQuad);
        this.fx.smoke(BX + e.x * TS + 10, BY + e.y * TS + 12, 12, 14);
        au.sfx('spawn');
        return 120 * f;
      }
      case 'bossPhase':
        this.banner(ev.phase === 2 ? 'LIGHTNING GATHERS' : 'THE REGENT HUNTS', 'PHASE ' + ev.phase);
        shake.add(5, 400);
        au.sfx('lightning');
        return 520;
      case 'floorClear': {
        let i = 0;
        for (const [id, e] of [...ents]) {
          const d = i++ * 70;
          this.fx.crumble(e.type, BX + e.x * TS + 10, BY + e.y * TS + 15, { delay: d });
          this.tw.add({ dur: 1, delay: d, done: () => ents.delete(id) });
        }
        this.tw.to(this, { veil: 0.5 }, 600, ease.inOutQuad, { delay: 200 });
        this.fx.add({
          life: 700,
          delay: 100,
          draw: (ctx, k) => {
            const y = BY + Math.round(ease.inOutQuad(k) * BOARD);
            ctx.globalAlpha = 0.8 * (1 - k);
            ctx.fillStyle = C.EMBER;
            ctx.fillRect(BX, y, BOARD, 1);
            ctx.globalAlpha = 0.25 * (1 - k);
            ctx.fillRect(BX, Math.max(BY, y - 4), BOARD, 4);
            ctx.globalAlpha = 1;
          },
        });
        au.sfx('floorClear');
        return 700 + i * 70;
      }
      case 'playerDeath':
        this.fx.crumble('player', BX + P.x * TS + 10, BY + P.y * TS + 15, { delayScale: 3 });
        P.hidden = true;
        shake.add(6, 400);
        au.sfx('death');
        return 1200;
      case 'victory':
        au.sfx('victory');
        this.banner('THE REGENT FALLS');
        return 900;
      case 'newFloor': {
        this.run = a.next;
        this.refresh();
        this.vm = this.buildVM(a.next);
        let i = 0;
        for (const e of this.vm.ents.values()) {
          e.alpha = 0;
          this.tw.to(e, { alpha: 1 }, 360, ease.outQuad, { delay: i++ * 55 });
        }
        this.tw.to(this, { veil: 0 }, 500, ease.outQuad);
        this.banner(`FLOOR ${ev.floor} - ${a.next.board.formation}`);
        au.sfx('spawn');
        return 450;
      }
      default:
        return 0;
    }
  }

  // ------------------------------------------------------------ update
  update(dt) {
    this.time += dt;
    this.tw.update(dt);
    this.fx.update(dt);
    this.motes.update(dt);
    shake.update(dt);
    if (this.hurtFlash > 0) this.hurtFlash = Math.max(0, this.hurtFlash - dt / 450);
    if (this.noEmbers > 0) this.noEmbers -= dt;
    const decay = (e) => {
      if (e.flash > 0) e.flash -= dt;
    };
    decay(this.vm.player);
    for (const e of this.vm.ents.values()) decay(e);
    this.runAnim(dt);
    const m = input.mouse;
    this.hover = !this.anim && m.inside && onBoard(m.x, m.y) ? { x: Math.floor((m.x - BX) / TS), y: Math.floor((m.y - BY) / TS) } : null;
  }

  // ------------------------------------------------------------ preview helpers
  aimState() {
    if (this.anim || this.run.phase !== 'floor' || this.pactOpen) return null;
    const p = this.run.player;
    const h = this.hover;
    const shift = input.shift;
    let aim = false;
    if (h) {
      const k = key(h.x, h.y);
      aim = shift || (!this.legal.has(k) && !(h.x === p.x && h.y === p.y));
    } else if (shift) aim = true;
    if (!aim) return null;
    let angle;
    if (h || input.mouse.inside) angle = this.cursorAngle();
    else {
      const d = this.heldDir();
      if (d) this.lastAngle = Math.atan2(d[1], d[0]);
      angle = this.lastAngle;
    }
    if (shift) {
      const d = this.heldDir();
      if (d) angle = this.lastAngle = Math.atan2(d[1], d[0]);
    }
    return { angle };
  }

  preview(angle) {
    const k = Math.round(angle * 120);
    let pv = this.pvCache.get(k);
    if (!pv) {
      const a = k / 120;
      const burst = safe(() => R.previewBurst(this.run, a), { rays: [], damage: {}, kills: [] });
      const hurt = safe(() => R.previewAction(this.run, { type: 'burst', angle: a }).hurt, 0);
      pv = { burst, hurt };
      this.pvCache.set(k, pv);
    }
    return pv;
  }

  hurtOnMove(x, y) {
    const k = key(x, y);
    let v = this.moveHurt.get(k);
    if (v === undefined) {
      v = safe(() => R.previewAction(this.run, { type: 'move', x, y }).hurt > 0, false);
      this.moveHurt.set(k, v);
    }
    return v;
  }

  // ------------------------------------------------------------ drawing
  draw(ctx) {
    const t = this.time;
    drawBackground(ctx, this.motes);
    const sk = shake.offset();
    ctx.save();
    ctx.translate(sk.x, sk.y);
    ctx.drawImage(boardLayer(), 0, 0);
    this.drawOverlays(ctx);
    this.drawEntities(ctx);
    this.fx.draw(ctx);
    this.drawAimLayer(ctx);
    if (this.veil > 0) {
      ctx.globalAlpha = this.veil;
      ctx.fillStyle = C.INK;
      ctx.fillRect(BX, BY, BOARD, BOARD);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    this.fx.drawTexts(ctx);
    drawVignette(ctx);
    if (this.hurtFlash > 0) dim(ctx, this.hurtFlash * 0.28, C.BLOOD);
    this.drawHud(ctx);
    this.drawTooltip(ctx);
    this.drawHint(ctx);
    if (this.debug) drawText(ctx, `${this.app.fps | 0} FPS`, 380, 20, C.EMBER, { align: 'right' });
    void t;
  }

  drawOverlays(ctx) {
    const t = this.time;
    const phase = Math.floor(t / 130);
    const hatch = hatchTile(phase);
    const calm = !this.anim;
    // lightning warnings (always shown, pulsing)
    for (const w of this.vm.warns) {
      for (let i = 0; i < 8; i++) {
        const tx = w.axis === 'row' ? i : w.index;
        const ty = w.axis === 'row' ? w.index : i;
        fillTile(ctx, tx, ty, C.BLOOD, 0.16 + 0.14 * Math.sin(t / 110 + i * 0.5));
        ctx.globalAlpha = 0.55;
        ctx.drawImage(hatch, BX + tx * TS, BY + ty * TS);
        ctx.globalAlpha = 1;
      }
    }
    if (calm && this.run.phase === 'floor') {
      const showAll = (input.isDown('Tab') || this.app.settings.alwaysThreats) && !this.fog;
      if (showAll) {
        for (const k of Object.keys(this.threatAll)) {
          const [x, y] = k.split(',').map(Number);
          fillTile(ctx, x, y, C.BLOOD, 0.11);
        }
      }
      for (const k of Object.keys(this.threatNow)) {
        const [x, y] = k.split(',').map(Number);
        fillTile(ctx, x, y, C.BLOOD, 0.34);
        ctx.globalAlpha = 0.4;
        ctx.drawImage(hatch, BX + x * TS, BY + y * TS);
        ctx.globalAlpha = 1;
      }
      // legal moves
      for (const m of this.legal.values()) {
        const px = BX + m.x * TS;
        const py = BY + m.y * TS;
        if (m.strike) drawBrackets(ctx, px, py, Math.sin(t / 120) > 0 ? C.BLOOD : C.WHITE, 4, 1);
        else drawBrackets(ctx, px, py, C.BONE, 3, 1);
      }
      const h = this.hover;
      if (h && this.legal.has(key(h.x, h.y))) {
        fillTile(ctx, h.x, h.y, C.BONE, 0.1);
      }
    }
  }

  drawEnt(ctx, e, isPlayer) {
    if (e.hidden || e.alpha <= 0) return;
    const tx = BX + e.x * TS;
    const ty = BY + e.y * TS;
    const cx = Math.round(tx + 10 + e.lx);
    const ground = Math.round(ty + 15 + e.ly);
    const by = ground - Math.round(e.hz);
    const frame = Math.floor(this.time / 560 + e.phase * 2) & 1;
    // shadow
    const sw = Math.max(6, 12 - Math.round(e.hz));
    ctx.globalAlpha = 0.4 * e.alpha;
    ctx.fillStyle = C.INK;
    ctx.fillRect(Math.round(tx + 10 - sw / 2), ground - 1, sw, 2);
    ctx.fillRect(Math.round(tx + 10 - sw / 2) + 1, ground - 2, sw - 2, 1);
    ctx.globalAlpha = 1;
    if (isPlayer) {
      ctx.globalAlpha = (0.22 + 0.08 * Math.sin(this.time / 300)) * e.alpha;
      ctx.fillStyle = C.EMBER;
      ctx.fillRect(cx - 5, ground - 1, 10, 1);
      ctx.globalAlpha = 1;
    }
    const ready = !isPlayer && e.cd === 1 && !this.anim;
    if (ready) drawSpriteOutline(ctx, e.type, cx, by, C.BLOOD, { frame, alpha: (0.45 + 0.25 * Math.sin(this.time / 160)) * e.alpha, sx: e.sx, sy: e.sy });
    drawSprite(ctx, e.type, cx, by, { frame, tint: e.flash > 0 ? e.flashColor : null, alpha: e.alpha, sx: e.sx, sy: e.sy });
    if (isPlayer && this.vm.hud.ward) {
      ctx.globalAlpha = 0.85;
      drawIcon(ctx, 'ward', cx + 6, by - 21 + Math.round(Math.sin(this.time / 250)));
      ctx.globalAlpha = 1;
    }
    if (!isPlayer && !this.anim) {
      const py = Math.round(ty + 16);
      if (e.cd === 1) {
        ctx.globalAlpha = 0.7;
        ctx.fillStyle = C.INK;
        ctx.fillRect(Math.round(tx + 10) - 2, py - 1, 4, 5);
        ctx.globalAlpha = 1;
        ctx.fillStyle = C.BLOOD;
        ctx.fillRect(Math.round(tx + 10) - 1, py, 2, 2);
        ctx.fillRect(Math.round(tx + 10) - 1, py + 3, 2, 1);
      } else if (!this.fog) {
        const n = Math.min(e.cd, 5);
        const w = n * 3 - 1;
        ctx.fillStyle = C.FOG;
        for (let i = 0; i < n; i++) ctx.fillRect(Math.round(tx + 10 - w / 2) + i * 3, py + 1, 2, 2);
      }
    }
  }

  drawGhost(ctx) {
    const g = this.vm.incoming;
    if (!g || this.run.phase !== 'floor') return;
    const tx = BX + g.x * TS;
    const ty = BY + g.y * TS;
    const pulse = 0.5 + 0.5 * Math.sin(this.time / 170);
    fillTile(ctx, g.x, g.y, C.BLOOD, 0.14 + 0.12 * pulse);
    const cx = tx + 10;
    const by = ty + 15;
    drawSpriteOutline(ctx, g.type, cx, by, C.BLOOD, { alpha: 0.5 + 0.5 * pulse });
    drawSprite(ctx, g.type, cx, by, { alpha: 0.45 });
    drawBrackets(ctx, tx, ty, pulse > 0.5 ? C.BLOOD : C.BLOOD_DARK, 4, 1);
  }

  drawEntities(ctx) {
    this.drawGhost(ctx);
    const list = [...this.vm.ents.values()].map((e) => ({ e, p: false }));
    list.push({ e: this.vm.player, p: true });
    list.sort((a, b) => a.e.y - b.e.y || a.e.x - b.e.x);
    for (const { e, p } of list) this.drawEnt(ctx, e, p);
  }

  drawAimLayer(ctx) {
    if (this.anim) return;
    const P = this.vm.player;
    const px = BX + (P.x + 0.5) * TS;
    const py = BY + (P.y + 0.5) * TS;
    // skull on hovered legal tile
    const h = this.hover;
    if (h && this.legal.has(key(h.x, h.y)) && !input.shift && this.hurtOnMove(h.x, h.y)) {
      drawIcon(ctx, 'skullRed', BX + h.x * TS + 6, BY + h.y * TS - 6 + Math.round(Math.sin(this.time / 140)));
    }
    const aim = this.aimState();
    if (!aim) return;
    const embers = this.vm.hud.embers;
    const march = (this.time / 45) % 4;
    if (embers < 1) {
      const st = safe(() => R.deriveStats(this.run), { spreadDeg: 40, range: 4 });
      const half = ((st.spreadDeg || 40) / 2) * (Math.PI / 180);
      for (const s of [-half, half]) {
        const a = aim.angle + s;
        const len = (st.range || 4) * TS;
        dottedLine(ctx, [[px, py], [px + Math.cos(a) * len, py + Math.sin(a) * len]], C.ASH, 4, march);
      }
      drawText(ctx, 'NO EMBERS', Math.round(px), Math.round(py) - 22, C.FOG, { align: 'center', shadow: true });
      return;
    }
    const pv = this.preview(aim.angle);
    for (const ray of pv.burst.rays || []) {
      const pts = ray.pts.map(([x, y]) => [BX + x * TS, BY + y * TS]);
      dottedLine(ctx, pts, C.EMBER, 4, march);
    }
    const dmg = pv.burst.damage || {};
    const kills = new Set(pv.burst.kills || []);
    for (const id of Object.keys(dmg)) {
      const e = this.vm.ents.get(Number(id)) || this.vm.ents.get(id);
      if (!e) continue;
      const c = this.entCenter(e);
      drawText(ctx, '-' + dmg[id], c.x - (kills.has(e.id) ? 4 : 0), c.y - 20, C.WHITE, { align: 'center', shadow: true });
      if (kills.has(e.id)) drawIcon(ctx, 'skull', c.x + 2, c.y - 21);
    }
    if (pv.hurt > 0) drawIcon(ctx, 'skullRed', Math.round(px) - 4, Math.round(py) - 28 + Math.round(Math.sin(this.time / 140)));
  }

  // ------------------------------------------------------------ HUD
  drawHud(ctx) {
    const run = this.run;
    const vm = this.vm;
    const stats = safe(() => R.deriveStats(run), { maxHp: 3, maxEmbers: 3 });
    // top bar
    drawText(ctx, `FLOOR ${run.floor}/13`, 4, 6, C.BONE, { shadow: true });
    drawText(ctx, run.board.formation, 192, 6, run.floor === 13 ? C.BLOOD : C.FOG, { align: 'center', shadow: true });
    drawText(ctx, `TURN ${run.board.turn}`, 380, 6, C.ASH, { align: 'right', shadow: true });
    ctx.fillStyle = C.SHADOW;
    ctx.fillRect(4, 17, 376, 1);
    ctx.fillStyle = C.DEEP;
    ctx.fillRect(4, 18, 376, 1);

    // left panel
    let y = 26;
    for (let i = 0; i < stats.maxHp; i++) drawIcon(ctx, i < vm.hud.hp ? 'heart' : 'heartEmpty', 4 + i * 9, y);
    y += 11;
    for (let i = 0; i < stats.maxEmbers; i++) {
      const full = i < vm.hud.embers;
      drawIcon(ctx, full ? 'ember' : 'emberEmpty', 4 + i * 9, y);
    }
    if (this.noEmbers > 0 && Math.floor(this.noEmbers / 120) % 2 === 0) drawText(ctx, 'NONE', 4 + stats.maxEmbers * 9 + 2, y + 1, C.BLOOD);
    y += 11;
    drawIcon(ctx, 'ward', 4, y, vm.hud.ward ? 1 : 0.3);
    drawText(ctx, vm.hud.ward ? 'WARD READY' : 'NO WARD', 15, y + 1, vm.hud.ward ? C.BONE : C.ASH);
    y += 13;
    if (run.floor < 13) {
      if (vm.incoming) {
        const blink = Math.floor(this.time / 300) % 2 === 0;
        drawText(ctx, 'REINFORCEMENT', 4, y, blink ? C.BLOOD : C.BONE);
        drawText(ctx, 'NEXT TURN', 4, y + 9, blink ? C.BLOOD : C.BONE);
      } else {
        drawText(ctx, 'REINFORCEMENTS', 4, y, C.ASH);
        drawText(ctx, `IN ${run.board.reinforceIn}`, 4, y + 9, run.board.reinforceIn <= 2 ? C.BLOOD : C.FOG);
      }
    } else drawText(ctx, 'COURT IS HOLLOW', 4, y, C.ASH);
    y += 24;
    drawText(ctx, 'BOONS', 4, y, C.EMBER_DARK);
    divider(ctx, 4, y + 8, 96, C.DEEP);
    y += 12;
    const counts = new Map();
    for (const id of run.boons) counts.set(id, (counts.get(id) || 0) + 1);
    let shown = 0;
    for (const [id, n] of counts) {
      if (y > 190) {
        drawText(ctx, `+${counts.size - shown} MORE`, 4, y, C.ASH);
        break;
      }
      const nm = (R.BOONS[id] && R.BOONS[id].name) || id;
      drawText(ctx, fit(n > 1 ? `${nm} X${n}` : nm, 94), 4, y, C.FOG);
      y += 8;
      shown++;
    }
    if (!counts.size) drawText(ctx, 'NONE YET', 4, y, C.ASH);

    // right panel: roster
    const pieces = [...vm.ents.values()].sort((a, b) => ((R.PIECES[b.type] || {}).value || 0) - ((R.PIECES[a.type] || {}).value || 0) || a.id - b.id);
    let ry = 26;
    drawText(ctx, 'THE COURT', 282, ry, C.EMBER_DARK);
    divider(ctx, 282, ry + 8, 98, C.DEEP);
    ry += 12;
    const maxRows = 11;
    pieces.slice(0, maxRows).forEach((e) => {
      const ready = e.cd === 1;
      if (ready) {
        ctx.globalAlpha = 0.45;
        ctx.fillStyle = C.BLOOD_DARK;
        ctx.fillRect(281, ry - 1, 99, 10);
        ctx.globalAlpha = 1;
      }
      drawMini(ctx, e.type, 283, ry - 1);
      bar(ctx, 296, ry + 2, 30, 5, e.hp / Math.max(1, e.maxHp), ready ? C.BLOOD : C.FOG, C.INK);
      drawText(ctx, String(e.hp), 331, ry + 1, ready ? C.BONE : C.ASH);
      if (ready) {
        drawText(ctx, '!', 372, ry + 1, C.BLOOD, { align: 'right' });
      } else if (!this.fog) {
        const n = Math.min(e.cd, 5);
        ctx.fillStyle = C.FOG;
        for (let i = 0; i < n; i++) ctx.fillRect(379 - (n - i) * 3, ry + 3, 2, 3);
      }
      ry += 10;
    });
    if (pieces.length > maxRows) drawText(ctx, `+${pieces.length - maxRows} MORE`, 282, ry, C.ASH);
    if (!pieces.length) drawText(ctx, 'NONE REMAIN', 282, ry, C.ASH);
    let by = Math.max(ry + (pieces.length > maxRows ? 10 : 2), 152);
    if (run.burdens.length) {
      drawText(ctx, 'BURDENS', 282, by, C.BLOOD);
      divider(ctx, 282, by + 8, 98, C.BLOOD_DARK);
      by += 12;
      const bc = new Map();
      for (const id of run.burdens) bc.set(id, (bc.get(id) || 0) + 1);
      let k = 0;
      for (const [id, n] of bc) {
        if (by > 192) {
          drawText(ctx, `+${bc.size - k} MORE`, 282, by, C.BLOOD);
          break;
        }
        const nm = (R.BURDENS[id] && R.BURDENS[id].name) || id;
        drawText(ctx, fit(n > 1 ? `${nm} X${n}` : nm, 98), 282, by, C.BLOOD);
        by += 8;
        k++;
      }
    }
  }

  drawTooltip(ctx) {
    const h = this.hover;
    if (!h || this.anim) return;
    let piece = null;
    for (const e of this.vm.ents.values()) if (e.x === h.x && e.y === h.y) piece = e;
    const inc = this.vm.incoming;
    const ghost = !piece && inc && inc.x === h.x && inc.y === h.y ? inc : null;
    if (!piece && !ghost) return;
    const shown = piece || ghost;
    const def = R.PIECES[shown.type] || { name: shown.type, desc: '' };
    const lines = [];
    lines.push([def.name, C.BONE]);
    if (ghost) {
      lines.push(['ARRIVES NEXT TURN', C.BLOOD]);
    } else {
      lines.push([`HP ${piece.hp}/${piece.maxHp}`, C.FOG]);
      if (piece.cd === 1) lines.push(['ACTS NEXT TURN', C.BLOOD]);
      else lines.push([this.fog ? 'ACTS IN ?' : `ACTS IN ${piece.cd}`, C.FOG]);
    }
    for (const l of wrapText(def.desc || '', 112)) lines.push([l, C.ASH]);
    let w = 0;
    for (const [s] of lines) w = Math.max(w, measure(s));
    w += 8;
    const hgt = lines.length * 9 + 5;
    const m = input.mouse;
    let x = m.x + 10;
    let y = m.y + 8;
    if (x + w > 380) x = m.x - w - 6;
    if (y + hgt > 198) y = 198 - hgt;
    panel(ctx, x, y, w, hgt, { fill: C.SHADOW, alpha: 0.96 });
    lines.forEach(([s, c], i) => drawText(ctx, s, x + 4, y + 4 + i * 9, c));
  }

  drawHint(ctx) {
    const run = this.run;
    let txt = 'CLICK: STEP   RMB/SPACE: BURST   R: KINDLE   TAB: THREATS';
    let col = C.ASH;
    if (this.anim || this.pactOpen || run.phase !== 'floor') {
      txt = '';
    } else {
      const h = this.hover;
      if (h && this.legal.has(key(h.x, h.y))) {
        const m = this.legal.get(key(h.x, h.y));
        txt = m.strike ? 'CLICK: STRIKE' : m.knight ? 'CLICK: LEAP' : 'CLICK: STEP';
        if (this.hurtOnMove(h.x, h.y)) {
          txt += ' - YOU WOULD BE HURT';
          col = C.BLOOD;
        } else col = C.FOG;
      } else if (h && h.x === run.player.x && h.y === run.player.y) {
        txt = 'CLICK: KINDLE (RESTORE EMBERS)';
        col = C.FOG;
      } else if (this.aimState()) {
        txt = this.vm.hud.embers > 0 ? 'RMB / SPACE: FIRE BURST' : 'NO EMBERS - PRESS R TO KINDLE';
        col = this.vm.hud.embers > 0 ? C.EMBER : C.BLOOD;
      }
    }
    if (txt) drawText(ctx, txt, 192, 203, col, { align: 'center', shadow: true });
  }
}

export function createGame(app, opts) {
  return new GameScene(app, opts.run, { debug: app.params.get('debug') === '1' });
}
