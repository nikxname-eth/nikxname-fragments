/**
 * Marché social card: eight catalogue stills hung as one wall.
 * Run from the repo root so sharp resolves: node explore/scripts/compose-marche-share.mjs
 */
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const picks = [
  'https://assets.nikxart.xyz/explore/feature/for-her/for-her-1.jpg',
  'https://assets.nikxart.xyz/explore/feature/the-void/the-void-1.jpg',
  'https://assets.nikxart.xyz/explore/feature/for-you/for-you-9.jpg',
  'https://assets.nikxart.xyz/explore/feature/one-of-ones/one-of-ones-1.jpg',
  'https://assets.nikxart.xyz/explore/feature/a-familiar-burn/fragment-14.jpg',
  'https://assets.nikxart.xyz/explore/feature/life-impressions/life-impressions-55.jpg',
  'https://assets.nikxart.xyz/explore/feature/for-you/for-you-1.jpg',
  'https://assets.nikxart.xyz/explore/feature/one-of-ones/one-of-ones-4.jpg',
];

const W = 2400;
const H = 1254;
const pad = 22;
const gap = 10;
const cols = 4;
const rows = 2;
const cellW = Math.floor((W - pad * 2 - gap * (cols - 1)) / cols);
const cellH = Math.floor((H - pad * 2 - gap * (rows - 1)) / rows);

const out = join(dirname(fileURLToPath(import.meta.url)), '../public/marche/share.jpg');

async function get(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

const tiles = await Promise.all(
  picks.map(async (url) => {
    const buf = await get(url);
    return sharp(buf).resize(cellW, cellH, { fit: 'cover', position: 'attention' }).toBuffer();
  }),
);

const layers = tiles.map((input, i) => {
  const col = i % cols;
  const row = Math.floor(i / cols);
  return {
    input,
    left: pad + col * (cellW + gap),
    top: pad + row * (cellH + gap),
  };
});

mkdirSync(dirname(out), { recursive: true });
await sharp({
  create: { width: W, height: H, channels: 3, background: '#0c0b0f' },
})
  .composite(layers)
  .jpeg({ quality: 86, mozjpeg: true })
  .toFile(out);

const meta = await sharp(out).metadata();
console.log(`${out} ${meta.width}x${meta.height}`);
