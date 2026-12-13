// Title screen: falling-crown logo and the main menu.
import * as R from '../rules/index.js';
import { C, W, makeCanvas, ctx2d } from '../gfx/palette.js';
import { drawText, measure } from '../gfx/font.js';
import { drawBackground, drawVignette, Motes, Menu, panel, dim } from '../gfx/draw.js';
import { Particles } from '../gfx/particles.js';
import { loadRun, hasSavedRun, clearRun } from '../core/save.js';
import { finishRun, isPractice, localDate, dailyPlayed, newDailyRun, newTutorialRun } from '../core/compat.js';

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

  // confirm prompt before a new/daily run replaces a saved one: { sel: 0 YES | 1 NO, go }
  let confirm = null;
  function ask(go) {
    if (!hasSavedRun()) return go();
    confirm = { sel: 1, go };
    app.audio.sfx('uiMove');
  }
  function startNew() {
    ask(doNew);
  }
  function doNew() {
    abandonSaved();
    const seed = newSeed();
    const base = { seed, ascension: Math.min(asc, app.meta.maxAscension || 0), unlocked: app.meta.unlocked || [] };
    const fp = parseInt(params.get('floor'), 10);
    const run = fp > 1 ? R.newRunAtFloor({ ...base, floor: fp }) : R.newRun(base);
    app.setRoot(app.make.game(app, { run }));
  }

  function abandonSaved() {
    // starting over an existing save abandons it: it counts as a death (meta + score)
    const old = loadRun();
    if (old) finishRun(app, { ...old, phase: 'dead' }, clearRun, { practice: isPractice(params), dailyDate: old.dailyDate });
  }

  const today = () => localDate();
  const dailyIsPractice = () => dailyPlayed(app.meta, today());

  function startDaily() {
    const run = newDailyRun(today(), app.meta.unlocked || []);
    if (!run) {
      app.audio.sfx('deny');
      return;
    }
    ask(() => {
      abandonSaved();
      app.setRoot(app.make.game(app, { run }));
    });
  }

  function startTutorial() {
    const run = newTutorialRun();
    if (!run) {
      app.audio.sfx('deny');
      return;
    }
    app.setRoot(app.make.game(app, { run })); // never touches the saved run
  }

  // first launch: PLAY asks once whether to play the tutorial
  let prompt = null; // { sel: 0 YES | 1 NO }
  const devFlags = () => params.get('seed') !== null || params.get('debug') === '1' || parseInt(params.get('floor'), 10) > 1;
  function maybePrompt() {
    if (saved || devFlags() || app.settings.tutorialSeen || (app.meta.runs || 0) > 0 || !newTutorialRun()) return false;
    prompt = { sel: 0 };
    app.audio.sfx('uiMove');
    return true;
  }
  function answer(yes) {
    prompt = null;
    app.settings.tutorialSeen = true;
    app.applySettings();
    if (yes) startTutorial();
    else startNew();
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
      { label: () => (saved ? 'PLAY - CONTINUE' : 'PLAY'), onSelect: () => (saved ? cont() : maybePrompt() || startNew()) },
      { label: 'NEW RUN', hidden: () => !saved, onSelect: startNew },
      {
        label: () => `ASCENSION < ${asc} >`,
        hidden: () => !(app.meta.maxAscension > 0),
        onSelect: () => cycle(1),
        onLeft: () => cycle(-1),
        onRight: () => cycle(1),
      },
      { label: () => `${dailyIsPractice() ? 'DAILY - PRACTICE' : 'DAILY CHALLENGE'} ${today()}`, onSelect: startDaily },
      { label: 'TUTORIAL', onSelect: startTutorial },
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
    { x: 192, y: 110, gap: 12, w: 176, sfx: (n) => app.audio.sfx(n) }
  );
  if (saved) menu.sel = 0;
  else menu.sel = 0;

  const promptRect = (i) => ({ x: 112 + i * 84, y: 120, w: 72, h: 14 });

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
      // up to ten entries (save + ascension + install): tighten the spacing so the list never reaches the footer
      const n = menu.list().length;
      menu.gap = n <= 7 ? 12 : n === 8 ? 11 : n === 9 ? 10 : 9;
      if (!prompt && !confirm) menu.update(dt, app.input.mouse);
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
      drawText(ctx, seedP !== null ? `SEED ${seedP}` : 'V3.0', W - 4, 206, C.ASH, { align: 'right' });
      if (confirm) {
        dim(ctx, 0.82);
        panel(ctx, 68, 78, 248, 62);
        drawText(ctx, 'ABANDON SAVED RUN?', 192, 88, C.BONE, { align: 'center', scale: 2, shadow: true });
        drawText(ctx, 'IT WILL COUNT AS A DEATH', 192, 106, C.ASH, { align: 'center' });
        ['YES', 'NO'].forEach((l, i) => {
          const r = promptRect(i);
          const on = confirm.sel === i;
          panel(ctx, r.x, r.y, r.w, r.h, { fill: on ? C.DEEP : C.SHADOW, border: on ? C.EMBER : C.ASH, shadow: false });
          drawText(ctx, l, r.x + r.w / 2, r.y + 4, on ? C.EMBER : C.BONE, { align: 'center' });
        });
      } else if (prompt) {
        dim(ctx, 0.82);
        panel(ctx, 68, 78, 248, 62);
        drawText(ctx, 'PLAY THE TUTORIAL?', 192, 88, C.BONE, { align: 'center', scale: 2, shadow: true });
        drawText(ctx, 'A SHORT GUIDED FIRST FLOOR', 192, 106, C.ASH, { align: 'center' });
        ['YES', 'NO'].forEach((l, i) => {
          const r = promptRect(i);
          const on = prompt.sel === i;
          panel(ctx, r.x, r.y, r.w, r.h, { fill: on ? C.DEEP : C.SHADOW, border: on ? C.EMBER : C.ASH, shadow: false });
          drawText(ctx, l, r.x + r.w / 2, r.y + 4, on ? C.EMBER : C.BONE, { align: 'center' });
        });
      }
    },
    key(e) {
      if (confirm) {
        const c = e.code;
        const yes = () => {
          const go = confirm.go;
          confirm = null;
          go();
        };
        if (c === 'ArrowLeft' || c === 'KeyA' || c === 'ArrowRight' || c === 'KeyD' || c === 'Tab') {
          confirm.sel = 1 - confirm.sel;
          app.audio.sfx('uiMove');
        } else if (c === 'KeyY') yes();
        else if (c === 'KeyN' || c === 'Escape') confirm = null;
        else if (c === 'Enter' || c === 'Space' || c === 'NumpadEnter') {
          if (confirm.sel === 0) yes();
          else confirm = null;
        }
        return;
      }
      if (prompt) {
        const c = e.code;
        if (c === 'ArrowLeft' || c === 'KeyA' || c === 'ArrowRight' || c === 'KeyD' || c === 'Tab') {
          prompt.sel = 1 - prompt.sel;
          app.audio.sfx('uiMove');
        } else if (c === 'KeyY') answer(true);
        else if (c === 'KeyN') answer(false);
        else if (c === 'Enter' || c === 'Space' || c === 'NumpadEnter') answer(prompt.sel === 0);
        else if (c === 'Escape') prompt = null;
        return;
      }
      menu.key(e);
    },
    pointer(x, y, b) {
      if (confirm) {
        if (b !== 0) return;
        for (let i = 0; i < 2; i++) {
          const r = promptRect(i);
          if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) {
            app.audio.sfx('uiSelect');
            const go = confirm.go;
            confirm = null;
            if (i === 0) go();
          }
        }
        return;
      }
      if (prompt) {
        if (b !== 0) return;
        for (let i = 0; i < 2; i++) {
          const r = promptRect(i);
          if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) {
            app.audio.sfx('uiSelect');
            answer(i === 0);
          }
        }
        return;
      }
      menu.click(x, y, b);
    },
  };
}
