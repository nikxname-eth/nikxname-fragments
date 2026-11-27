/**
 * Wall stills for Sit and Draw. The catalogue thumb is 480px; this cuts a
 * 1600-long-edge JPEG from the master and uploads it.
 *
 *   node --import tsx explore/scripts/build-wall-stills.ts
 */
import { spawnSync } from 'child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import sharp from 'sharp';
import { getAllWorks, type ExploreWork } from '../config/catalog';
import { viewStillSources } from '../lib/mediaUrl';

const root = join(__dirname, '../..');
const manifestPath = join(root, 'explore/data/wall-stills.json');
const bucket = process.env.R2_BUCKET || 'nikxname-assets';
const cdn = 'https://assets.nikxart.xyz';
const longEdge = 1600;

type Item = { seriesId: string; workId: string; url: string; width: number; height: number };
type Manifest = { longEdge: number; items: Item[] };

function safeId(id: string) {
  return id.replace(/[^a-zA-Z0-9._-]+/g, '_');
}

function loadManifest(): Manifest {
  const data = JSON.parse(readFileSync(manifestPath, 'utf8')) as Manifest;
  data.items = Array.isArray(data.items) ? data.items : [];
  return data;
}

function saveManifest(data: Manifest) {
  data.longEdge = longEdge;
  data.items.sort((a, b) => `${a.seriesId}/${a.workId}`.localeCompare(`${b.seriesId}/${b.workId}`));
  writeFileSync(manifestPath, `${JSON.stringify(data, null, 2)}\n`);
}

function sourceOf(work: ExploreWork): string {
  const list = [work.originCoverUrl, work.mediaType === 'image' ? work.mediaUrl : ''];
  for (const url of list) {
    if (!url || url.includes('/explore/previews/') || url.includes('/explore/wall/')) continue;
    if (/\.(mp4|webm|mov|gif)(\?|$)/i.test(url)) continue;
    return url;
  }
  return '';
}

async function download(url: string): Promise<Buffer> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 180000);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      redirect: 'follow',
      headers: { Accept: 'image/*,*/*', 'User-Agent': 'nikxart-wall-stills/1.0' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  } finally {
    clearTimeout(timer);
  }
}

function upload(key: string, filePath: string) {
  const env = { ...process.env };
  delete env.CF_API_TOKEN;
  const r = spawnSync(
    'npx',
    ['wrangler', 'r2', 'object', 'put', `${bucket}/${key}`, '--file', filePath, '--content-type', 'image/jpeg', '--remote'],
    { cwd: root, encoding: 'utf8', env, timeout: 120000 },
  );
  if (r.status !== 0) throw new Error((r.stderr || r.stdout || 'wrangler failed').slice(-400));
}

async function one(work: ExploreWork, manifest: Manifest, tmp: string) {
  const key = `explore/wall/${work.seriesId}/${safeId(work.id)}.jpg`;
  const url = `${cdn}/${key}`;
  if (manifest.items.some((item) => item.seriesId === work.seriesId && item.workId === work.id)) {
    console.log(`skip ${work.id}`);
    return;
  }
  const source = sourceOf(work);
  if (!source) {
    console.log(`no master ${work.seriesId} ${work.id} ${work.title}`);
    return;
  }
  console.log(`make ${work.title}`);
  const buf = await download(source);
  const jpg = await sharp(buf, { failOn: 'none', limitInputPixels: false, animated: false })
    .rotate()
    .resize({ width: longEdge, height: longEdge, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 88, mozjpeg: true })
    .toBuffer();
  const file = join(tmp, `${safeId(work.seriesId)}-${safeId(work.id)}.jpg`);
  writeFileSync(file, jpg);
  upload(key, file);
  const meta = await sharp(jpg).metadata();
  manifest.items.push({
    seriesId: work.seriesId,
    workId: work.id,
    url,
    width: meta.width || 0,
    height: meta.height || 0,
  });
  saveManifest(manifest);
  console.log(`  ${meta.width}x${meta.height}  ${Math.round(jpg.length / 1024)}KB  ${work.title}`);
}

async function main() {
  const works = getAllWorks().filter((work) => (viewStillSources(work)[0] || '').includes('/explore/previews/'));
  console.log(`preview hangs ${works.length}`);
  const manifest = loadManifest();
  const tmp = join(tmpdir(), 'nikxart-wall-stills');
  mkdirSync(tmp, { recursive: true });
  let cursor = 0;
  async function worker() {
    while (cursor < works.length) {
      const work = works[cursor];
      cursor += 1;
      try {
        await one(work, manifest, tmp);
      } catch (err) {
        console.log(`FAIL ${work.seriesId} ${work.id} ${work.title} ${(err as Error).message}`);
      }
    }
  }
  await Promise.all([worker(), worker()]);
  console.log(`done ${manifest.items.length}`);
}

void main();
