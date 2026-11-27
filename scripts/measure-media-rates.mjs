/**
 * Measure playback frame rate for every Explore video and GIF the hang can export.
 * Writes explore/data/media-rates.json. Re-run when a master is replaced.
 *
 *   node scripts/measure-media-rates.mjs
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Input, MP4, UrlSource } from 'mediabunny';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = join(root, 'explore/data');
const outPath = join(dataDir, 'media-rates.json');

const urls = new Map();

function add(url, label, force = false) {
  if (!url || typeof url !== 'string') return;
  const clean = url.split('?')[0];
  if (!/^https?:/i.test(clean)) return;
  const media = /\.(mp4|webm|mov|gif)$/i.test(clean);
  if (!media && !force) return;
  if (!urls.has(clean)) urls.set(clean, label);
}

function collect() {
  const cache = JSON.parse(readFileSync(join(dataDir, 'media-cache.json'), 'utf8'));
  const byWork = new Map(cache.items.map((item) => [`${item.seriesId}:${item.workId}`, item]));

  for (const file of readdirSync(join(dataDir, 'collections'))) {
    if (!file.endsWith('.json')) continue;
    // Fragments, Embers, and Puzzling Eye are measured from their playback masters below.
    if (file === 'a-familiar-burn.json') continue;
    const col = JSON.parse(readFileSync(join(dataDir, 'collections', file), 'utf8'));
    for (const token of col.tokens || []) {
      const workId = `${col.seriesId}-${token.tokenId}`;
      const cached = byWork.get(`${col.seriesId}:${workId}`);
      const media = cached?.mediaUrl || token.mediaUrl;
      const type = cached?.mediaType || token.mediaType;
      if (type === 'video' || /\.(mp4|webm|mov)$/i.test(media || '')) {
        add(media, workId, type === 'video');
        add(cached?.mediaUrlHi, `${workId} hi`);
        add(cached?.mediaUrlMax, `${workId} max`);
      }
      const poster = cached?.posterUrl || '';
      if (type !== 'video' && /\.gif(\?|$)/i.test(poster)) add(poster, `${workId} gif`);
      if (type !== 'video' && /\.gif(\?|$)/i.test(token.mediaUrl || '')) add(token.mediaUrl, workId);
      if (type !== 'video' && /\.gif(\?|$)/i.test(token.image || '')) add(token.image, `${workId} image`);
    }
  }

  const embers = JSON.parse(readFileSync(join(dataDir, 'embers-tokens.json'), 'utf8'));
  for (const token of embers.tokens) {
    if (token.mediaType === 'video') add(token.media1080 || token.animationUrl, `ember ${token.emberId}`);
    if (/\.gif(\?|$)/i.test(token.coverGif || '') && token.mediaType !== 'video') {
      add(token.coverGif, `ember ${token.emberId} gif`);
    }
  }

  add('https://assets.nikxart.xyz/explore/media/a-familiar-burn/puzzling-eye-720.mp4', 'puzzling-eye');
  add('https://assets.nikxart.xyz/explore/media/a-familiar-burn/puzzling-eye-1080.mp4', 'puzzling-eye hi');
  add('https://assets.nikxart.xyz/explore/media/a-familiar-burn/puzzling-eye.gif', 'puzzling-eye gif');

  for (let n = 1; n <= 27; n++) {
    const pad = String(n).padStart(2, '0');
    const share =
      n === 1
        ? 'https://assets.nikxart.xyz/Fragment-01-1080p.mp4'
        : n === 2
          ? 'https://assets.nikxart.xyz/Fragment-02-1080p.mp4'
          : n <= 6
            ? `https://assets.nikxart.xyz/Fragment-${pad}_1080p.mp4`
            : `https://assets.nikxart.xyz/Fragment-${pad}_1080P.mp4`;
    add(share, `fragment-${n}`);
    add(`https://assets.nikxart.xyz/Fragment-${pad}_4K.mp4`, `fragment-${n} 4k`);
    if (n < 27) add(`https://assets.nikxart.xyz/Fragments/Fragment-${pad}_Cover.gif`, `fragment-${n} cover`);
  }

  for (const name of ['devil', 'pendant', 'halo']) {
    const base = 'https://assets.nikxart.xyz/explore/media/a-familiar-burn';
    add(`${base}/voices-${name}-1080.mp4`, `voices-${name}`);
    add(`${base}/voices-${name}-2k.mp4`, `voices-${name} 2k`);
    add(`${base}/voices-${name}-4k.mp4`, `voices-${name} 4k`);
  }
}

function roundFps(raw) {
  if (!Number.isFinite(raw) || raw < 0.5) return null;
  const nearest = Math.round(raw);
  if (nearest >= 1 && nearest <= 60 && Math.abs(raw - nearest) <= 0.35) return nearest;
  return Math.round(Math.min(60, Math.max(1, raw)) * 10) / 10;
}

function roundSeconds(raw) {
  if (!Number.isFinite(raw) || raw <= 0) return null;
  return Math.round(raw * 1000) / 1000;
}

async function probeMp4(url) {
  const input = new Input({ formats: [MP4], source: new UrlSource(url) });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) return null;
    const stats = await track.computePacketStats(96);
    const duration = (await track.getDurationFromMetadata()) ?? (await track.computeDuration());
    const fps = roundFps(stats.averagePacketRate);
    if (!fps) return null;
    return { fps, seconds: roundSeconds(duration) };
  } finally {
    input.dispose();
  }
}

async function probeGif(url) {
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  const run = promisify(execFile);
  const { stdout } = await run(
    'ffprobe',
    [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'format=duration:stream=avg_frame_rate,nb_frames',
      '-of',
      'json',
      url,
    ],
    { timeout: 45000 },
  );
  const parsed = JSON.parse(stdout);
  const stream = parsed.streams?.[0] || {};
  const [num, den] = String(stream.avg_frame_rate || '0/1').split('/').map(Number);
  const fps = den ? roundFps(num / den) : null;
  const seconds = roundSeconds(Number(parsed.format?.duration));
  if (!fps) return null;
  return { fps, seconds };
}

async function probe(url) {
  if (/\.mp4$/i.test(url)) {
    try {
      const parsed = await probeMp4(url);
      if (parsed) return parsed;
    } catch {
      /* ffprobe below */
    }
  }
  return probeGif(url);
}

async function pool(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  async function run() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: limit }, run));
  return results;
}

collect();
const list = [...urls.keys()].sort();
console.log(`Measuring ${list.length} files`);

const measured = await pool(list, 6, async (url) => {
  try {
    const rate = await probe(url);
    if (!rate) {
      console.log('MISS', url);
      return null;
    }
    console.log(`${rate.fps}fps ${rate.seconds ?? '?'}s  ${urls.get(url)}`);
    return { url, label: urls.get(url), ...rate };
  } catch (err) {
    console.log('FAIL', urls.get(url), err instanceof Error ? err.message : err);
    return null;
  }
});

const items = measured.filter(Boolean).sort((a, b) => a.url.localeCompare(b.url));
const doc = {
  version: 1,
  measuredAt: new Date().toISOString(),
  note: 'Playback rate of the file Explore encodes. fps is the average frame rate, rounded to the nearest integer when it sits within a third of a frame.',
  items,
};
writeFileSync(outPath, `${JSON.stringify(doc, null, 2)}\n`);
console.log(`Wrote ${items.length}/${list.length} to ${outPath}`);
