/**
 * Square Ladies stills. Originals stay in art-masters and are never deployed.
 * Run after the hang step: node scripts/build-ladies.mjs
 *
 * public/ladies/<pose>-<palette>-480.webp, -960.webp, -1600.webp
 * public/ladies/<pose>-<palette>-3840.jpg and -full.jpg for Observe
 * art-masters/ladies/ladies.json records pose, palette, size, v, srcHash and look.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const masters = join(root, 'art-masters', 'ladies');
const outDir = join(root, 'explore', 'public', 'ladies');
const jsonPath = join(masters, 'ladies.json');
const dataPath = join(root, 'explore', 'lib', 'ladies-data.js');
const SIZES = [480, 960, 1600];
const MID = 3840;
const FULL = 5120;
const CAP = 25 * 1024 * 1024;
const EXTS = ['jpg', 'jpeg', 'png', 'webp', 'tif', 'tiff'];

sharp.cache(false);

function sha1(buf) {
  return createHash('sha1').update(buf).digest('hex');
}

function tuples(name, width) {
  const src = readFileSync(dataPath, 'utf8');
  const at = src.indexOf(`export const ${name} = [`);
  if (at < 0) throw new Error(`missing ${name} in ladies-data.js`);
  const end = src.indexOf('];', at);
  const parts = [...src.slice(at, end).matchAll(/'([^']*)'/g)].map((match) => match[1]);
  const rows = [];
  for (let i = 0; i < parts.length; i += width) rows.push(parts.slice(i, i + width));
  return rows;
}

function originalFor(id) {
  for (const ext of EXTS) {
    const path = join(masters, `${id}-original.${ext}`);
    if (existsSync(path)) return path;
  }
  return null;
}

function readJson() {
  if (!existsSync(jsonPath)) return {};
  return JSON.parse(readFileSync(jsonPath, 'utf8'));
}

async function writeVariant(input, dest, target) {
  const rotated = sharp(input, { failOn: 'none', limitInputPixels: false }).rotate();
  const meta = await rotated.metadata();
  const edge = Math.min(meta.width || target, meta.height || target);
  const size = Math.min(target, edge);
  await sharp(input, { failOn: 'none', limitInputPixels: false })
    .rotate()
    .resize({ width: size, height: size, fit: 'inside', withoutEnlargement: true, kernel: 'lanczos3' })
    .toColorspace('srgb')
    .webp({ quality: 82 })
    .toFile(dest);
}

async function writeJpeg(input, dest, target, floor) {
  const meta = await sharp(input, { failOn: 'none', limitInputPixels: false }).rotate().metadata();
  const long = Math.max(meta.width || 0, meta.height || 0);
  let edge = Math.min(target, long);
  let quality = 92;
  for (;;) {
    const buf = await sharp(input, { failOn: 'none', limitInputPixels: false })
      .rotate()
      .resize({ width: edge, height: edge, fit: 'inside', withoutEnlargement: true, kernel: 'lanczos3' })
      .toColorspace('srgb')
      .jpeg({ quality, chromaSubsampling: '4:4:4' })
      .toBuffer();
    if (buf.length <= CAP) {
      writeFileSync(dest, buf);
      const out = await sharp(buf).metadata();
      return { bytes: buf.length, edge: out.width || edge, quality };
    }
    if (quality > 74) {
      quality -= 4;
      continue;
    }
    const nextEdge = Math.floor(edge * 0.9);
    if (nextEdge < floor || nextEdge >= edge) {
      throw new Error(`${dest} stays above 25 MiB at ${edge}px q${quality}`);
    }
    edge = nextEdge;
    quality = 92;
  }
}

function hashPair(midPath, fullPath) {
  return sha1(Buffer.concat([readFileSync(fullPath), readFileSync(midPath)])).slice(0, 8);
}

async function ensureLook(source, id, prior, v) {
  const midPath = join(outDir, `${id}-3840.jpg`);
  const fullPath = join(outDir, `${id}-full.jpg`);
  const have = existsSync(midPath) && existsSync(fullPath);
  if (have && prior?.look) {
    const look = hashPair(midPath, fullPath);
    if (look === prior.look) return { look, made: false };
  }
  const mid = await writeJpeg(source, midPath, MID, MID);
  const full = await writeJpeg(source, fullPath, FULL, MID + 1);
  if (full.edge <= mid.edge) throw new Error(`${id} full ${full.edge} is not sharper than 3840 ${mid.edge}`);
  let look = hashPair(midPath, fullPath);
  if (look === v) {
    look = sha1(Buffer.concat([readFileSync(fullPath), readFileSync(midPath), Buffer.from('look')])).slice(0, 8);
  }
  console.log(`look ${id} ${mid.edge} q${mid.quality} ${mid.bytes} / ${full.edge} q${full.quality} ${full.bytes} ${look}`);
  return { look, made: true };
}

const poses = tuples('POSES', 4);
const palettes = tuples('PALETTES', 2);
const previous = readJson();
/** @type {Record<string, { pose: string, palette: string, w: number, h: number, v: string, srcHash: string, look: string }>} */
const next = {};
const missing = [];
let made = 0;
let skipped = 0;
let looks = 0;

mkdirSync(masters, { recursive: true });
mkdirSync(outDir, { recursive: true });

for (const [pose] of poses) {
  for (const [palette] of palettes) {
    const id = `${pose}-${palette}`;
    const source = originalFor(id);
    if (!source) {
      missing.push(id);
      continue;
    }
    const bytes = readFileSync(source);
    const srcHash = sha1(bytes);
    const meta = await sharp(bytes, { failOn: 'none', limitInputPixels: false }).metadata();
    const w = meta.width || 0;
    const h = meta.height || 0;
    if (w < 1600 || h < 1600) console.log(`SMALL ${id} ${w}x${h}`);
    const paths = Object.fromEntries(SIZES.map((size) => [size, join(outDir, `${id}-${size}.webp`)]));
    const prior = previous[id];
    const ready = prior?.srcHash === srcHash && SIZES.every((size) => existsSync(paths[size]));
    let v;
    if (ready) {
      skipped += SIZES.length;
      v = prior.v;
    } else {
      for (const size of SIZES) await writeVariant(source, paths[size], size);
      v = sha1(readFileSync(paths[960])).slice(0, 8);
      made += SIZES.length;
    }
    const look = await ensureLook(source, id, prior, v);
    if (look.made) looks += 1;
    next[id] = { pose, palette, w, h, v, srcHash, look: look.look };
  }
}

writeFileSync(jsonPath, `${JSON.stringify(next, null, 2)}\n`);
console.log(`made ${made}`);
console.log(`skipped ${skipped}`);
console.log(`looks ${looks}`);

if (missing.length) {
  for (const id of missing) console.error(`missing ${id}`);
  process.exit(1);
}
