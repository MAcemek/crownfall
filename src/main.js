// CROWNFALL entry point: canvas, loop, scene stack, global settings/meta.
import { W, H, CTX_OPTS } from './gfx/palette.js';
import { input } from './core/input.js';
import { audio } from './core/audio.js';
import { music } from './core/music.js';
import { loadSettings, saveSettings, loadMeta, saveMeta } from './core/save.js';
import { shake } from './gfx/shake.js';
import { createTitle } from './scenes/title.js';
import { createGame } from './scenes/game.js';
import { createPact } from './scenes/pact.js';
import { createCrossroads } from './scenes/crossroads.js';
import { createPause } from './scenes/pause.js';
import { createSettings } from './scenes/settings.js';
import { createCodex } from './scenes/codex.js';
import { createEnd } from './scenes/end.js';
import { createHowTo } from './scenes/howto.js';
import { createKeybinds } from './scenes/keybinds.js';
import { createQuit } from './scenes/quit.js';

const canvas = document.getElementById('screen');
const ctx = canvas.getContext('2d', CTX_OPTS);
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
    crossroads: createCrossroads,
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
  /** Fullscreen + landscape lock (the lock only works in fullscreen / installed mode on Android Chrome). */
  async enterFullscreenLandscape() {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    } catch (e) {
      /* unsupported or refused */
    }
    try {
      // @ts-ignore - not in every lib.dom
      await screen.orientation.lock('landscape');
    } catch (e) {
      /* silently ignored where unsupported */
    }
  },
  /** True when the browser has offered an install prompt we can trigger via install(). */
  canInstall: false,
  /** Trigger the browser's install prompt. Resolves to 'accepted' | 'dismissed' | 'unavailable'. */
  install: async () => 'unavailable',
  /** True while the "rotate your device" overlay is covering the game (input and loop are paused). */
  blocked: false,
};

audio.apply(app.settings);
shake.enabled = !!app.settings.shake;

// ---------------------------------------------------------------- sizing
const probe = document.getElementById('safe-probe');
function safeInsets() {
  if (!probe) return { t: 0, r: 0, b: 0, l: 0 };
  const cs = getComputedStyle(probe);
  return {
    t: parseFloat(cs.paddingTop) || 0,
    r: parseFloat(cs.paddingRight) || 0,
    b: parseFloat(cs.paddingBottom) || 0,
    l: parseFloat(cs.paddingLeft) || 0,
  };
}
function resize() {
  // integer scale in DEVICE pixels, so high-DPI phones get crisp, larger pixels
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const inset = safeInsets();
  const availW = Math.max(1, window.innerWidth - inset.l - inset.r);
  const availH = Math.max(1, window.innerHeight - inset.t - inset.b);
  const raw = Math.min((availW * dpr) / W, (availH * dpr) / H);
  // integer steps from 2x up; below that (short landscape phones at 1x DPR) fill the window almost exactly
  const s = raw >= 2 ? Math.floor(raw) : Math.max(1, Math.floor(raw * 32) / 32);
  canvas.style.width = (W * s) / dpr + 'px';
  canvas.style.height = (H * s) / dpr + 'px';
  // centre inside the safe area (the canvas is centred with translate(-50%, -50%))
  canvas.style.left = inset.l + availW / 2 + 'px';
  canvas.style.top = inset.t + availH / 2 + 'px';
  app.scale = s / dpr;
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', resize);
document.addEventListener('fullscreenchange', resize);
resize();

// ---------------------------------------------------------------- rotate overlay (portrait phones)
// Same condition as the #rotate rule in style.css. While it shows, the loop and input are paused and
// the scene stack is untouched, so rotating back resumes exactly where the player left off.
const portraitMq = window.matchMedia('(orientation: portrait) and (pointer: coarse), (orientation: portrait) and (max-width: 599px)');
const syncBlocked = () => {
  const was = app.blocked;
  app.blocked = portraitMq.matches;
  if (app.blocked === was) return;
  input.keys.clear();
  input.shift = false;
  if (app.blocked) audio.suspend();
  else {
    last = performance.now();
    audio.resume();
  }
  resize();
};
portraitMq.addEventListener('change', syncBlocked);
const rotateBtn = document.getElementById('rotate-fs');
if (rotateBtn) rotateBtn.addEventListener('click', () => app.enterFullscreenLandscape());

// ---------------------------------------------------------------- input wiring
input.init(canvas);
const top = () => stack[stack.length - 1];
input.handlers.key = (e) => {
  if (app.blocked) return;
  const t = top();
  if (t && t.key) t.key(e);
};
input.handlers.pointer = (x, y, b, info) => {
  if (app.blocked) return;
  const t = top();
  if (t && t.pointer) t.pointer(x, y, b, info);
};
input.handlers.pointermove = (x, y, info) => {
  if (app.blocked) return;
  const t = top();
  if (t && t.pointermove) t.pointermove(x, y, info);
};
input.handlers.pointerup = (x, y, b, info) => {
  if (app.blocked) return;
  const t = top();
  if (t && t.pointerup) t.pointerup(x, y, b, info);
};
input.handlers.wheel = (dy) => {
  if (app.blocked) return;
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
  if (app.blocked) {
    requestAnimationFrame(frame);
    return;
  }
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
syncBlocked();
requestAnimationFrame(frame);

// ---------------------------------------------------------------- PWA: install prompt + service worker
const standalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  window.matchMedia('(display-mode: fullscreen)').matches ||
  /** @type {any} */ (navigator).standalone === true;
const DISMISS_KEY = 'crownfall.installDismissed';
const pill = document.getElementById('install-pill');
let deferredPrompt = null;
const dismissed = () => {
  try {
    return localStorage.getItem(DISMISS_KEY) === '1';
  } catch (e) {
    return false;
  }
};
const showPill = (on) => {
  if (pill) pill.hidden = !on;
};
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  app.canInstall = true;
  if (!standalone() && !dismissed()) showPill(true);
});
app.install = async () => {
  const ev = deferredPrompt;
  if (!ev) return 'unavailable';
  deferredPrompt = null;
  app.canInstall = false;
  showPill(false);
  try {
    await ev.prompt();
    const choice = await ev.userChoice;
    return choice && choice.outcome ? choice.outcome : 'dismissed';
  } catch (err) {
    return 'unavailable';
  }
};
window.addEventListener('appinstalled', () => {
  deferredPrompt = null;
  app.canInstall = false;
  showPill(false);
});
const goBtn = document.getElementById('install-go');
if (goBtn) goBtn.addEventListener('click', () => app.install());
const xBtn = document.getElementById('install-x');
if (xBtn)
  xBtn.addEventListener('click', () => {
    showPill(false);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch (e) {
      /* ignore */
    }
  });
window.crownfallInstall = () => app.install();

if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      /* offline support is optional */
    });
  });
}

window.__crownfall = app; // debugging handle
