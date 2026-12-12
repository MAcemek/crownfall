// PWA assets: manifest, icons, service worker precache list.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

function pngSize(rel) {
  const b = readFileSync(join(ROOT, rel));
  assert.equal(b.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', rel + ' is not a PNG');
  assert.equal(b.subarray(12, 16).toString('ascii'), 'IHDR');
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

function walk(dir, out = []) {
  for (const n of readdirSync(join(ROOT, dir))) {
    const rel = dir + '/' + n;
    if (statSync(join(ROOT, rel)).isDirectory()) walk(rel, out);
    else if (n.endsWith('.js')) out.push('/' + rel);
  }
  return out;
}

test('manifest has the required fields', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  assert.equal(m.name, 'CROWNFALL');
  assert.equal(m.short_name, 'CROWNFALL');
  assert.ok(m.description);
  assert.equal(m.start_url, '/');
  assert.equal(m.scope, '/');
  assert.equal(m.id, '/');
  assert.equal(m.display, 'fullscreen');
  assert.deepEqual(m.display_override, ['fullscreen', 'standalone']);
  assert.equal(m.orientation, 'landscape');
  assert.equal(m.background_color, '#0b0a0c');
  assert.equal(m.theme_color, '#0b0a0c');
  assert.deepEqual(m.categories, ['games']);
  const has = (size, purpose) => m.icons.some((i) => i.sizes === size && i.purpose === purpose && i.type === 'image/png');
  assert.ok(has('192x192', 'any'));
  assert.ok(has('512x512', 'any'));
  assert.ok(has('512x512', 'maskable'));
});

test('every manifest icon exists with the declared PNG size', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  for (const i of m.icons) {
    const [w, h] = i.sizes.split('x').map(Number);
    const got = pngSize(i.src.replace(/^\//, ''));
    assert.deepEqual(got, { w, h }, i.src);
  }
});

test('extra icons exist with correct dimensions', () => {
  assert.deepEqual(pngSize('icons/apple-touch-icon.png'), { w: 180, h: 180 });
  assert.deepEqual(pngSize('icons/favicon-32.png'), { w: 32, h: 32 });
});

test('index.html wires up the PWA metadata', () => {
  const h = read('index.html');
  for (const needle of [
    'rel="manifest"',
    'name="theme-color"',
    'rel="apple-touch-icon"',
    'apple-mobile-web-app-capable',
    'mobile-web-app-capable',
    'apple-mobile-web-app-status-bar-style" content="black"',
    'viewport-fit=cover',
    'favicon-32.png',
  ])
    assert.ok(h.includes(needle), 'index.html missing ' + needle);
});

test('sw.js parses and precaches every src module plus the shell', () => {
  const src = read('sw.js');
  new vm.Script(src, { filename: 'sw.js' });
  const m = /const PRECACHE = (\[[\s\S]*?\]);/.exec(src);
  assert.ok(m, 'PRECACHE array not found');
  const list = vm.runInNewContext(m[1]);
  assert.ok(Array.isArray(list));
  const set = new Set(list);
  const missing = walk('src').filter((f) => !set.has(f));
  assert.deepEqual(missing, [], 'src files missing from sw.js PRECACHE: ' + missing.join(', '));
  for (const f of ['/', '/index.html', '/style.css', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/icon-maskable-512.png'])
    assert.ok(set.has(f), 'shell file missing from PRECACHE: ' + f);
  for (const f of list) {
    if (f === '/') continue;
    assert.ok(existsSync(join(ROOT, f.slice(1))), 'PRECACHE entry does not exist: ' + f);
  }
  assert.match(src, /skipWaiting/);
  assert.match(src, /clients\.claim/);
  assert.match(src, /caches\.delete/);
});

test('vercel.json sets service worker and manifest headers', () => {
  const v = JSON.parse(read('vercel.json'));
  const find = (src) => v.headers.find((h) => h.source === src).headers;
  const sw = find('/sw.js');
  assert.ok(sw.some((h) => h.key === 'Cache-Control' && h.value === 'no-cache'));
  assert.ok(sw.some((h) => h.key === 'Service-Worker-Allowed' && h.value === '/'));
  assert.ok(find('/manifest.webmanifest').some((h) => h.key === 'Content-Type' && h.value === 'application/manifest+json'));
  assert.equal(v.rewrites, undefined);
});
