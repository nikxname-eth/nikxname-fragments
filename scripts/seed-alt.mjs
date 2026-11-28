/**
 * One-time seed for content/alt.json. Not part of the build.
 * Writes each catalogue card's current alt, plus the empty image slots
 * found on sitemap pages. Run: npx tsx scripts/seed-alt.mjs
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getSeriesById, getWorksBySeries } from '../explore/config/catalog.ts';

const SERIES = [
  'a-familiar-burn',
  'the-void',
  'life-impressions',
  'for-her',
  'for-you',
  'one-of-ones',
  'side-notes',
];

function cardAlt(work) {
  const collection = work.collectionLabel || getSeriesById(work.seriesId)?.label || 'Nikxname';
  return `${work.title}, from ${collection}, by Nikxname`;
}

function entryId(work) {
  if (work.tokenId != null) return `${work.seriesId}:${work.tokenId}`;
  return work.id;
}

const works = {};
const byWorkId = new Map();
for (const seriesId of SERIES) {
  const list = getWorksBySeries(seriesId);
  works[seriesId] = list.map((work) => {
    byWorkId.set(work.id, work);
    return { id: entryId(work), title: work.title, alt: cardAlt(work) };
  });
}

function fromWork(id, page) {
  const work = byWorkId.get(id);
  if (!work) throw new Error(`seed-alt: no catalogue work for image slot ${id}`);
  return { id, label: work.title, page, alt: '', needsAlt: true };
}

const images = [
  fromWork('the-void-1', '/the-void'),
  fromWork('the-void-56', '/the-void'),
  fromWork('the-void-10', '/the-void'),
  fromWork('for-you-1', '/for-you'),
  fromWork('for-you-12', '/for-you'),
  fromWork('for-you-13', '/for-you'),
  fromWork('for-her-1', '/for-her'),
  fromWork('for-her-2', '/for-her'),
  fromWork('for-her-3', '/for-her'),
  fromWork('for-her-4', '/for-her'),
  fromWork('for-her-5', '/for-her'),
  fromWork('for-her-6', '/for-her'),
  { id: 'puzzling-eye', label: 'Puzzling Eye', page: '/', alt: '', needsAlt: true },
  { id: 'will-it-01', label: 'Will It.. 01', page: '/', alt: '', needsAlt: true },
  { id: 'will-it-02', label: 'Will It.. 02', page: '/', alt: '', needsAlt: true },
  { id: 'will-it-03', label: 'Will It.. 03', page: '/', alt: '', needsAlt: true },
  { id: 'who-portrait', label: 'Portrait of Nikxname', page: '/who', alt: '', needsAlt: true },
  {
    id: 'garden-butterfly',
    label: 'Garden butterfly',
    page: '/garden',
    alt: '',
    needsAlt: false,
    decorative: true,
  },
];

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const file = join(root, 'content', 'alt.json');
writeFileSync(file, `${JSON.stringify({ works, images }, null, 2)}\n`);
const counts = Object.fromEntries(SERIES.map((id) => [id, works[id].length]));
console.log(`wrote ${file}`);
console.log(JSON.stringify({ counts, images: images.length }));
