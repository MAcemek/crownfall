// Title screen: falling-crown logo and the main menu.
import * as R from '../rules/index.js';
import { C, W, makeCanvas, ctx2d } from '../gfx/palette.js';
import { drawText, measure } from '../gfx/font.js';
import { drawBackground, drawVignette, Motes, Menu } from '../gfx/draw.js';
import { Particles } from '../gfx/particles.js';
import { loadRun, hasSavedRun, clearRun } from '../core/save.js';
import { finishRun, isPractice } from '../core/compat.js';

function crownCanvas() {
  const cv = makeCanvas(24, 14);
  const g = ctx2d(cv);
  const px = (x, y, w, h, c) => {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  };
  // spikes: [x, height]
  for (const [sx, h] of [[3, 5], [8, 8], [12, 11], [16, 8], [21, 5]]) {
    for (let j = 0; j < h; j++) {
      const wide = j >= 3 ? 1 : 0;
      px(sx - wide, 11 - h + j, 1 + wide * 2, 1, j === 0 ? C.WHITE : j % 2 ? C.BONE : C.FOG);
    }
  }
  px(1, 11, 22, 3, C.BONE);
  px(1, 11, 22, 1, C.WHITE);
  px(1, 13, 22, 1, C.FOG);
  px(1, 12, 22, 1, C.BONE);
  for (let x = 3; x < 22; x += 4) px(x, 12, 1, 1, C.FOG);
  px(10, 11, 4, 3, C.EMBER_DARK);
  px(11, 11, 2, 2, C.EMBER);
  px(11, 11, 1, 1, C.WHITE);
  px(12, 0, 1, 1, C.EMBER); // lit tip
  px(8, 3, 1, 1, C.EMBER_DARK);
  px(16, 3, 1, 1, C.EMBER_DARK);
  return cv;
}

export function createTitle(app) {
  const motes = new Motes(46);
  const fx = new Particles();
  const crown = crownCanvas();
  let time = 0;
  let saved = hasSavedRun();
  let asc = 0;
  let impacted = false;
  let installed = false;
  const params = app.params;

  function newSeed() {
    const p = params.get('seed');
    if (p !== null && /^-?\d+$/.test(p)) return Number(p) >>> 0;
    return Math.floor(Math.random() * 4294967296) >>> 0;
  }

  function startNew() {
    // starting over an existing save abandons it: it counts as a death (meta + score)
    const old = loadRun();
    if (old) finishRun(app, { ...old, phase: 'dead' }, clearRun, { practice: isPractice(params) });
    const seed = newSeed();
    const base = { seed, ascension: Math.min(asc, app.meta.maxAscension || 0), unlocked: app.meta.unlocked || [] };
    const fp = parseInt(params.get('floor'), 10);
    const run = fp > 1 ? R.newRunAtFloor({ ...base, floor: fp }) : R.newRun(base);
    app.setRoot(app.make.game(app, { run }));
  }

  function cont() {
    const run = loadRun();
    if (run) app.setRoot(app.make.game(app, { run }));
    else {
      saved = false;
      menu.sel = 0;
    }
  }

  const cycle = (d) => {
    const max = app.meta.maxAscension || 0;
    asc = (asc + d + max + 1) % (max + 1);
    app.audio.sfx('uiMove');
  };

  const menu = new Menu(
    [
      { label: () => (saved ? 'PLAY - CONTINUE' : 'PLAY'), onSelect: () => (saved ? cont() : startNew()) },
      { label: 'NEW RUN', hidden: () => !saved, onSelect: startNew },
      {
        label: () => `ASCENSION < ${asc} >`,
        hidden: () => !(app.meta.maxAscension > 0),
        onSelect: () => cycle(1),
        onLeft: () => cycle(-1),
        onRight: () => cycle(1),
      },
      { label: 'HOW TO PLAY', onSelect: () => app.push(app.make.howto(app)) },
      { label: 'CODEX', onSelect: () => app.push(app.make.codex(app)) },
      {
        label: 'INSTALL APP',
        hidden: () => !(app.canInstall && !installed),
        onSelect: () => {
          Promise.resolve(app.install()).then((r) => {
            if (r === 'accepted') installed = true;
            menu.clampSel();
          });
        },
      },
      { label: 'SETTINGS', onSelect: () => app.push(app.make.settings(app)) },
      { label: 'QUIT', onSelect: () => app.setRoot(app.make.quit(app)) },
    ],
    { x: 192, y: 110, gap: 12, w: 150, sfx: (n) => app.audio.sfx(n) }
  );
  if (saved) menu.sel = 0;
  else menu.sel = 0;

  // crown animation (16 s cycle)
  function crownState() {
    const t = (time / 1000) % 16;
    let angle;
    let dy = 0;
    let dx = 0;
    let alpha = 1;
    if (t < 9) {
      angle = Math.sin(t * 0.9) * 0.05 + (t / 9) * 0.1;
      dy = Math.sin(t * 1.4) * 1.5;
    } else if (t < 10.1) {
      const f = (t - 9) / 1.1;
      angle = 0.1 + f * f * 1.1;
      dy = f * f * 38;
      dx = f * f * 9;
    } else if (t < 12.6) {
      alpha = 0;
    } else if (t < 14) {
      const f = (t - 12.6) / 1.4;
      alpha = f;
      dy = -12 * (1 - f);
      angle = -0.05 * (1 - f);
    } else {
      angle = Math.sin(t * 0.9) * 0.04;
      dy = Math.sin(t * 1.4) * 1.5;
    }
    return { angle, dy, dx, alpha, t };
  }

  return {
    enter() {
      app.music.play('title');
      saved = hasSavedRun();
    },
    resume() {
      app.music.play('title');
      saved = hasSavedRun();
      menu.clampSel();
    },
    update(dt) {
      time += dt;
      motes.update(dt);
      fx.update(dt);
      menu.update(dt, app.input.mouse);
      const s = crownState();
      if (s.t >= 10.05 && s.t < 10.2 && !impacted) {
        impacted = true;
        for (let i = 0; i < 26; i++) fx.px({ x: 205 + Math.random() * 24 - 12, y: 62, vx: (Math.random() - 0.5) * 90, vy: -30 - Math.random() * 60, ay: 140, life: 700, color: Math.random() < 0.5 ? C.EMBER : C.BONE });
        app.audio.sfx('hit');
      }
      if (s.t < 9) impacted = false;
      if (s.alpha > 0.5 && Math.random() < dt / 90) {
        fx.px({ x: 192 + 4 + (Math.random() - 0.5) * 10, y: 40 + s.dy, vx: (Math.random() - 0.5) * 8, vy: -14 - Math.random() * 14, life: 1100, color: Math.random() < 0.4 ? C.WHITE : C.EMBER });
      }
    },
    draw(ctx) {
      drawBackground(ctx, motes);
      // crown
      const s = crownState();
      if (s.alpha > 0) {
        ctx.save();
        ctx.globalAlpha = s.alpha;
        const cx = 192 + s.dx;
        const cy = 38 + s.dy;
        // ember glow
        ctx.globalAlpha = s.alpha * (0.12 + 0.05 * Math.sin(time / 300));
        ctx.fillStyle = C.EMBER;
        ctx.fillRect(Math.round(cx - 18), Math.round(cy + 4), 36, 10);
        ctx.fillRect(Math.round(cx - 12), Math.round(cy - 2), 24, 18);
        ctx.globalAlpha = s.alpha;
        ctx.translate(Math.round(cx), Math.round(cy));
        ctx.rotate(s.angle);
        ctx.drawImage(crown, -24, -14, 48, 28);
        ctx.restore();
        ctx.globalAlpha = 1;
      }
      // logo
      const lx = 192;
      const ly = 62;
      drawText(ctx, 'CROWNFALL', lx + 3, ly + 3, C.INK, { align: 'center', scale: 4 });
      const full = measure('CROWNFALL', 4);
      const left = lx - full / 2;
      const crownW = measure('CROWN', 4) + 4;
      drawText(ctx, 'CROWN', left, ly, C.BONE, { scale: 4 });
      drawText(ctx, 'FALL', left + crownW, ly, C.ASH, { scale: 4 });
      // ember underglow line
      ctx.fillStyle = C.EMBER_DARK;
      ctx.globalAlpha = 0.6;
      ctx.fillRect(Math.round(left), ly + 31, Math.round(crownW - 4), 1);
      ctx.globalAlpha = 1;
      drawText(ctx, 'ONE KING. THE BLACK COURT. THIRTEEN FLOORS.', 192, 100, C.FOG, { align: 'center', shadow: true });
      fx.draw(ctx);
      menu.draw(ctx);
      drawVignette(ctx);
      // footer
      const m = app.meta;
      drawText(ctx, `RUNS ${m.runs}  WINS ${m.wins}  BEST FLOOR ${m.bestFloor}`, 4, 206, C.ASH);
      const seedP = params.get('seed');
      drawText(ctx, seedP !== null ? `SEED ${seedP}` : 'V2.0', W - 4, 206, C.ASH, { align: 'right' });
    },
    key(e) {
      menu.key(e);
    },
    pointer(x, y, b) {
      menu.click(x, y, b);
    },
  };
}
