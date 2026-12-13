// CROWNFALL service worker: network-first (online players always get the latest deploy),
// cache fallback so the game also runs offline after the first visit.
// Keep PRECACHE in sync with the src/ tree; tests/pwa.test.js fails if a module is missing.
const CACHE = 'crownfall-v2';
const PRECACHE = [
  '/',
  '/index.html',
  '/style.css',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
  '/icons/favicon-32.png',
  '/src/core/audio.js',
  '/src/core/compat.js',
  '/src/core/input.js',
  '/src/core/keys.js',
  '/src/core/music.js',
  '/src/core/save.js',
  '/src/core/turnManager.js',
  '/src/core/tween.js',
  '/src/gfx/draw.js',
  '/src/gfx/font.js',
  '/src/gfx/fxConfig.js',
  '/src/gfx/icons.js',
  '/src/gfx/palette.js',
  '/src/gfx/particles.js',
  '/src/gfx/shake.js',
  '/src/gfx/sprites.js',
  '/src/main.js',
  '/src/rules/ai.js',
  '/src/rules/board.js',
  '/src/rules/burst.js',
  '/src/rules/config.js',
  '/src/rules/floors.js',
  '/src/rules/index.js',
  '/src/rules/meta.js',
  '/src/rules/pacts.js',
  '/src/rules/pieces.js',
  '/src/rules/rng.js',
  '/src/rules/run.js',
  '/src/rules/score.js',
  '/src/rules/step.js',
  '/src/rules/threats.js',
  '/src/scenes/codex.js',
  '/src/scenes/crossroads.js',
  '/src/scenes/end.js',
  '/src/scenes/game.js',
  '/src/scenes/howto.js',
  '/src/scenes/keybinds.js',
  '/src/scenes/pact.js',
  '/src/scenes/pactLayout.js',
  '/src/scenes/pause.js',
  '/src/scenes/quit.js',
  '/src/scenes/settings.js',
  '/src/scenes/title.js',
  '/src/scenes/tutorial.js',
  '/src/types.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() =>
        caches.match(req, { ignoreSearch: true }).then(
          (hit) => hit || (req.mode === 'navigate' ? caches.match('/index.html') : Response.error())
        )
      )
  );
});
