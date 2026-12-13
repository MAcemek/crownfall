// Every canvas must be CPU-backed (willReadFrequently). A GPU-backed one can be wiped by the browser when the
// app is backgrounded or the GPU resets, and the baked glyphs, sprites and board would then draw as nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

test('makeCanvas asks for a CPU-backed 2D context', async () => {
  const calls = [];
  globalThis.document = {
    createElement: () => ({
      getContext: (type, opts) => {
        calls.push([type, opts]);
        return { imageSmoothingEnabled: true };
      },
    }),
  };
  try {
    const { makeCanvas, CTX_OPTS } = await import('../src/gfx/palette.js');
    assert.equal(CTX_OPTS.willReadFrequently, true);
    makeCanvas(4, 4);
    assert.deepEqual(calls[0], ['2d', CTX_OPTS]);
  } finally {
    delete globalThis.document;
  }
});

test('the screen canvas uses the same options', () => {
  assert.match(readFileSync(join(ROOT, 'src/main.js'), 'utf8'), /getContext\('2d', CTX_OPTS\)/);
});
