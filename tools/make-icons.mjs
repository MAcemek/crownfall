// Generates the CROWNFALL app icons (pixel-art crown) as PNGs. Node only, no dependencies.
// Usage: node tools/make-icons.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'icons');
const GRID = 32;

const INK = [0x0b, 0x0a, 0x0c];
const INK2 = [0x12, 0x10, 0x15]; // faint chessboard hint
const GOLD = [0xb0, 0x8d, 0x3c];
const DARK = [0x6e, 0x54, 0x24];
const EMBER = [0xe0, 0xa0, 0x40];

// 20 x 14 crown. G gold, E ember jewel, . empty. Shading is derived below.
const CROWN = [
  'GG......GGGG......GG',
  'GG......GGGG......GG',
  'GGG....GGGGGG....GGG',
  'GGGG...GGGGGG...GGGG',
  'GGGGG..GGGGGG..GGGGG',
  'GGGGGGGGGGGGGGGGGGGG',
  'GGGGGGGGGGEEGGGGGGGG',
  'GGGGGGGGGEEEEGGGGGGG',
  'GGGGGGGGGGEEGGGGGGGG',
  'GGGGGGGGGGGGGGGGGGGG',
  'DDDDDDDDDDDDDDDDDDDD',
  'GGGGGGGGGGGGGGGGGGGG',
  'GGGGGGGGGGGGGGGGGGGG',
  'DDDDDDDDDDDDDDDDDDDD',
];

/** Build the GRID x GRID colour grid. */
function buildGrid() {
  const g = [];
  for (let y = 0; y < GRID; y++) {
    const row = [];
    for (let x = 0; x < GRID; x++) {
      // 4px chessboard hint
      row.push(((x >> 2) + (y >> 2)) % 2 ? INK2 : INK);
    }
    g.push(row);
  }
  const ox = 6;
  const oy = 9;
  const h = CROWN.length;
  for (let y = 0; y < h; y++) {
    const line = CROWN[y].padEnd(20, '.');
    for (let x = 0; x < 20; x++) {
      const c = line[x];
      if (c === '.') continue;
      let col = c === 'E' ? EMBER : c === 'D' ? DARK : GOLD;
      // 1px dark edge on the right of each gold run (cheap pixel shading)
      if (c === 'G' && line[x + 1] !== 'G' && line[x + 1] !== 'E') col = DARK;
      g[oy + y][ox + x] = col;
    }
  }
  // dark drop shadow under the crown
  for (let x = 0; x < 20; x++) g[oy + h][ox + x + 1] = DARK;
  return g;
}

// ---------------------------------------------------------------- PNG encoder
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePng(size, grid) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  let p = 0;
  for (let y = 0; y < size; y++) {
    raw[p++] = 0; // filter: none
    const gy = Math.min(GRID - 1, Math.floor((y * GRID) / size));
    for (let x = 0; x < size; x++) {
      const c = grid[gy][Math.min(GRID - 1, Math.floor((x * GRID) / size))]; // nearest neighbour
      raw[p++] = c[0];
      raw[p++] = c[1];
      raw[p++] = c[2];
      raw[p++] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync(OUT, { recursive: true });
const grid = buildGrid();
const files = {
  'icon-192.png': 192,
  'icon-512.png': 512,
  'icon-maskable-512.png': 512, // art already sits inside the 80% safe zone and the background bleeds to the edge
  'apple-touch-icon.png': 180,
  'favicon-32.png': 32,
};
for (const [name, size] of Object.entries(files)) {
  writeFileSync(join(OUT, name), encodePng(size, grid));
  console.log('wrote icons/' + name, size + 'x' + size);
}
