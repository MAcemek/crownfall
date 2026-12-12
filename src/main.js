// CROWNFALL entry point: canvas, loop, scene stack, global settings/meta.
import { W, H } from './gfx/palette.js';
import { input } from './core/input.js';
import { audio } from './core/audio.js';
import { music } from './core/music.js';
import { loadSettings, saveSettings, loadMeta, saveMeta } from './core/save.js';
import { shake } from './gfx/shake.js';
import { createTitle } from './scenes/title.js';
import { createGame } from './scenes/game.js';
import { createPact } from './scenes/pact.js';
import { createPause } from './scenes/pause.js';
import { createSettings } from './scenes/settings.js';
import { createCodex } from './scenes/codex.js';
import { createEnd } from './scenes/end.js';
import { createHowTo } from './scenes/howto.js';
import { createKeybinds } from './scenes/keybinds.js';
import { createQuit } from './scenes/quit.js';

const canvas = document.getElementById('screen');
const ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = false;
canvas.width = W;
canvas.height = H;

const stack = [];

const app = {
  stack,
  ctx,
  settings: loadSettings(),
  meta: loadMeta(),
  audio,
  music,
  input,
  params: new URLSearchParams(window.location.search),
  fps: 60,
  scale: 1,
  make: {
    title: createTitle,
    game: createGame,
    pact: createPact,
    pause: createPause,
    settings: createSettings,
    codex: createCodex,
    end: createEnd,
    howto: createHowTo,
    keybinds: createKeybinds,
    quit: createQuit,
  },
  push(scene) {
    stack.push(scene);
    if (scene.enter) scene.enter();
  },
  pop() {
    const s = stack.pop();
    if (s && s.exit) s.exit();
    const top = stack[stack.length - 1];
    if (top && top.resume) top.resume();
  },
  replace(scene) {
    const s = stack.pop();
    if (s && s.exit) s.exit();
    this.push(scene);
  },
  /** Drop the whole stack and start from this scene. */
  setRoot(scene) {
    while (stack.length) {
      const s = stack.pop();
      if (s.exit) s.exit();
    }
    this.push(scene);
  },
  saveMeta() {
    saveMeta(this.meta);
  },
  applySettings() {
    audio.apply(this.settings);
    shake.enabled = !!this.settings.shake;
    saveSettings(this.settings);
  },
  toggleFullscreen() {
    try {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen();
    } catch (e) {
      /* unsupported */
    }
  },
};

audio.apply(app.settings);
shake.enabled = !!app.settings.shake;

// ---------------------------------------------------------------- sizing
function resize() {
  // integer scale in DEVICE pixels, so high-DPI phones get crisp, larger pixels
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const raw = Math.min((window.innerWidth * dpr) / W, (window.innerHeight * dpr) / H);
  // integer steps from 2x up; below that (short landscape phones at 1x DPR) fill the window instead
  const s = raw >= 2 ? Math.floor(raw) : Math.max(1, Math.floor(raw * 8) / 8);
  canvas.style.width = (W * s) / dpr + 'px';
  canvas.style.height = (H * s) / dpr + 'px';
  app.scale = s / dpr;
}
window.addEventListener('resize', resize);
document.addEventListener('fullscreenchange', resize);
resize();

// ---------------------------------------------------------------- input wiring
input.init(canvas);
const top = () => stack[stack.length - 1];
input.handlers.key = (e) => {
  const t = top();
  if (t && t.key) t.key(e);
};
input.handlers.pointer = (x, y, b, info) => {
  const t = top();
  if (t && t.pointer) t.pointer(x, y, b, info);
};
input.handlers.pointermove = (x, y, info) => {
  const t = top();
  if (t && t.pointermove) t.pointermove(x, y, info);
};
input.handlers.pointerup = (x, y, b, info) => {
  const t = top();
  if (t && t.pointerup) t.pointerup(x, y, b, info);
};
input.handlers.wheel = (dy) => {
  const t = top();
  if (t && t.wheel) t.wheel(dy);
};

// Audio unlock on first gesture
const unlock = () => {
  audio.init();
  audio.resume();
};
window.addEventListener('pointerdown', unlock);
window.addEventListener('keydown', unlock);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) audio.suspend();
  else audio.resume();
});

// ---------------------------------------------------------------- loop
let last = performance.now();
let fpsAcc = 0;
let fpsN = 0;

function frame(now) {
  const dt = Math.min(50, Math.max(0, now - last));
  last = now;
  fpsAcc += dt;
  fpsN++;
  if (fpsAcc >= 500) {
    app.fps = (fpsN * 1000) / fpsAcc;
    fpsAcc = 0;
    fpsN = 0;
  }
  const t = top();
  if (t) {
    if (t.updateBelow) {
      let i = stack.length - 2;
      while (i > 0 && stack[i].overlay) i--;
      for (; i < stack.length - 1; i++) if (stack[i].update) stack[i].update(dt);
    }
    if (t.update) t.update(dt);
  }
  input.mouse.moved = false;
  ctx.imageSmoothingEnabled = false;
  let base = stack.length - 1;
  while (base > 0 && stack[base].overlay) base--;
  for (let i = Math.max(0, base); i < stack.length; i++) {
    ctx.globalAlpha = 1;
    stack[i].draw(ctx);
  }
  ctx.globalAlpha = 1;
  requestAnimationFrame(frame);
}

app.push(createTitle(app));
requestAnimationFrame(frame);

window.__crownfall = app; // debugging handle
