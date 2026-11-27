/**
 * One still per Explore work.
 * Run before the Explore build: npx tsx scripts/build-hang.mjs
 *
 * public/hang/<workId>.jpg is the 2560 long-edge still (never upscaled).
 * public/hang/<workId>-1280.jpg is the same picture at a 1280 long edge.
 * art-masters/hang.json records the source so an unchanged work is skipped.
 */
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const mastersDir = join(root, 'art-masters');
const publicDir = join(root, 'explore', 'public');
const hangDir = join(publicDir, 'hang');
const manifestPath = join(mastersDir, 'manifest.json');
const hangJsonPath = join(mastersDir, 'hang.json');
const hangDataPath = join(root, 'explore', 'data', 'hang.json');
const releasePath = join(root, 'explore', 'data', 'releases.json');
const LONG = 2560;
const SHORT = 1280;
const RESERVED = new Set([
  'a-familiar-burn',
  'the-void',
  'life-impressions',
  'for-her',
  'for-you',
  'one-of-ones',
  'side-notes',
  'market',
  'api',
  'hang',
  'afterglow',
  'garden',
  'atelier',
  'field',
  'marche',
  'who',
  'collectors',
  'redeem',
  'burnout',
  'will-it',
  'would-it',
  'embers',
  'voices-of-time',
  'explore',
  '_next',
]);

const { withAfterglowForce } = await import('../explore/lib/afterglowGate.ts');
const { exploreCatalogue } = await import('../explore/lib/gardenWorks.ts');
const { SERIES } = await import('../explore/config/catalog.ts');
const { canonicalSlug } = await import('../explore/lib/workSlug.ts');
const { getFeatureCacheItems } = await import('../explore/lib/previews.ts');

sharp.cache(false);

function sha1(buf) {
  return createHash('sha1').update(buf).digest('hex');
}

function readJson(path, fallback) {
  if (!existsSync(path)) return fallback;
  return JSON.parse(readFileSync(path, 'utf8'));
}

function seriesLabel(id) {
  return SERIES.find((s) => s.id === id)?.label || id;
}

function slugFor(work, used) {
  let slug = canonicalSlug(work);
  if (!slug || RESERVED.has(slug) || (used.has(slug) && used.get(slug) !== work.id)) {
    slug = `${canonicalSlug(work) || 'work'}-${work.id}`.replace(/[^a-z0-9-]+/g, '-');
  }
  used.set(slug, work.id);
  return slug;
}

function isVideoUrl(url) {
  return /\.(mp4|webm|mov)(\?|$)/i.test(url);
}

function isGif(url) {
  return /\.gif(\?|$)/i.test(url);
}

function banned(url) {
  if (!url) return true;
  const bare = url.split('?')[0].split('#')[0];
  if (bare.includes('/cdn-cgi/image')) return true;
  if (bare.includes('/explore/previews/')) return true;
  if (/\/share\.jpg$/i.test(bare)) return true;
  if (/width=1200/.test(url) && /height=630/.test(url)) return true;
  return false;
}

function localFromUrl(url) {
  if (!url) return null;
  const bare = url.split('?')[0].split('#')[0];
  if (bare.startsWith('/')) {
    const path = join(publicDir, bare);
    return existsSync(path) ? path : null;
  }
  try {
    const parsed = new URL(bare);
    if (parsed.hostname === 'assets.nikxart.xyz') {
      const rel = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
      const candidates = [
        join(publicDir, rel),
        join(root, 'explore', 'media', rel.replace(/^explore\/media\//, '')),
        join(root, rel),
      ];
      return candidates.find((path) => existsSync(path)) || null;
    }
  } catch {
    return null;
  }
  return null;
}

function masterFile(work, slug) {
  if (!existsSync(mastersDir)) return null;
  const stems = [`${slug}-original`, `${work.id}-original`];
  const files = readdirSync(mastersDir);
  for (const stem of stems) {
    const hit = files.find((name) => name.startsWith(`${stem}.`) || name === stem);
    if (hit) return join(mastersDir, hit);
  }
  return null;
}

function knownStills(work) {
  const urls = [];
  const blob = [work.mediaUrl, work.mediaUrlHi, work.mediaUrlMax, work.originCoverUrl, work.coverUrl]
    .filter(Boolean)
    .join(' ');
  if (/will it/i.test(work.title) && /panel\s*0*1/i.test(work.title)) urls.push('/would-it/canvas-a-full.jpg');
  if (/will it/i.test(work.title) && /panel\s*0*2/i.test(work.title)) urls.push('/would-it/canvas-b-full.jpg');
  if (/will it/i.test(work.title) && /panel\s*0*3/i.test(work.title)) urls.push('/would-it/canvas-c-full.jpg');
  if (/blossom fragments/i.test(work.title) && /still/i.test(work.title)) {
    urls.push('/blossom/BlossomFragments-Still.jpg', 'https://assets.nikxart.xyz/BlossomFragments-Still.jpg');
  }
  if (work.id === 'side-notes-2' || blob.includes('/afterglow/afterglow-')) {
    urls.push('/afterglow/afterglow-8888.jpg');
  }
  return urls;
}

const forYouTokens = readJson(join(root, 'explore/data/collections/for-you.json'), { tokens: [] }).tokens || [];
const emberTokens = readJson(join(root, 'explore/data/embers-tokens.json'), { tokens: [] }).tokens || [];
const afbTokens = readJson(join(root, 'explore/data/collections/a-familiar-burn.json'), { tokens: [] }).tokens || [];

/** The minted file, not the site encode. Arweave URLs have no extension. */
function mintedOriginal(work) {
  let token = null;
  if (work.seriesId === 'for-you') {
    token = forYouTokens.find((item) => item.tokenId === work.tokenId);
  } else if (work.id === 'a-familiar-burn-puzzling-eye') {
    token = afbTokens.find((item) => /^puzzling eye/i.test(item.name || ''));
  } else if (work.tokenId >= 821 && work.tokenId <= 841) {
    token = emberTokens.find((item) => item.tokenId === work.tokenId);
  }
  if (!token) return { still: '', video: '' };
  return {
    still: token.image || token.mediaUrl || '',
    video: token.animationUrl || '',
  };
}

function imageCandidates(work, entry) {
  const list = [];
  const push = (url) => {
    if (!url || banned(url) || isVideoUrl(url) || list.includes(url)) return;
    list.push(url);
  };
  push(entry.source && !entry.source.startsWith('art-masters/') ? entry.source : '');
  const minted = mintedOriginal(work);
  if (minted.still && !minted.video) push(minted.still);
  push(work.mediaUrlMax);
  push(work.mediaUrlHi);
  if (work.mediaType !== 'video') push(work.mediaUrl);
  for (const url of knownStills(work)) push(url);
  return list;
}

function videoCandidates(work) {
  const list = [];
  const push = (url) => {
    if (!url || banned(url) || list.includes(url)) return;
    if (!isVideoUrl(url) && url !== mintedOriginal(work).video) return;
    list.push(url);
  };
  const minted = mintedOriginal(work);
  if (minted.video) list.push(minted.video);
  push(work.mediaUrlMax);
  push(work.mediaUrlHi);
  push(work.mediaUrl);
  return list;
}

function lastResort(work) {
  const feature = getFeatureCacheItems().find((item) => item.workId === work.id && item.seriesId === work.seriesId);
  const list = [];
  const push = (url) => {
    if (!url || banned(url) || isVideoUrl(url) || list.includes(url)) return;
    list.push(url);
  };
  push(feature?.featureUrl);
  push(work.originCoverUrl);
  push(work.coverUrl);
  return list;
}

async function fetchBytes(url) {
  const local = localFromUrl(url);
  if (local) return { buf: readFileSync(local), from: local };
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.length) throw new Error(`empty ${url}`);
  return { buf, from: url };
}

function runFfmpeg(input, ss) {
  const args = ['-hide_banner', '-loglevel', 'error'];
  if (ss != null) args.push('-ss', String(ss));
  args.push('-i', input, '-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'png', 'pipe:1');
  return new Promise((done, fail) => {
    const child = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks = [];
    let err = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      fail(new Error(`ffmpeg timeout ${input}`));
    }, 90_000);
    child.stdout.on('data', (chunk) => chunks.push(chunk));
    child.stderr.on('data', (chunk) => {
      err += chunk.toString();
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      fail(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      const buf = Buffer.concat(chunks);
      if (code !== 0 || !buf.length) fail(new Error(err.trim() || `ffmpeg ${code}`));
      else done(buf);
    });
  });
}

async function meanLuma(buf) {
  const stats = await sharp(buf, { limitInputPixels: false, pages: 1 }).stats();
  const channels = stats.channels.slice(0, 3);
  return channels.reduce((sum, ch) => sum + ch.mean, 0) / channels.length;
}

async function frameFromVideo(input) {
  const tries = [1, 0, 0.4, 2, 5];
  let last = null;
  for (const ss of tries) {
    try {
      const buf = await runFfmpeg(input, ss);
      last = buf;
      if ((await meanLuma(buf)) > 8) return buf;
    } catch {
      /* next timestamp */
    }
  }
  return last;
}

async function cdnFrame(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.hostname !== 'assets.nikxart.xyz') return null;
  const frame = `https://assets.nikxart.xyz/cdn-cgi/media/mode=frame,time=1s,width=2000${parsed.pathname}`;
  const got = await fetchBytes(frame);
  return got.buf;
}

async function encodePair(input, workId) {
  const base = sharp(input, { limitInputPixels: false, animated: false, pages: 1, failOn: 'none' }).rotate();
  const meta = await base.metadata();
  const sw = meta.width || 1;
  const sh = meta.height || 1;
  if (sw === 480 && sh === 480) throw new Error('480 preview');
  const long = Math.max(sw, sh);
  const small = long < LONG;
  async function write(edge, dest) {
    const target = Math.min(edge, long);
    const scale = target / long;
    const w = Math.max(1, Math.round(sw * scale));
    const h = Math.max(1, Math.round(sh * scale));
    let pipeline = sharp(input, { limitInputPixels: false, animated: false, pages: 1, failOn: 'none' }).rotate();
    if (meta.hasAlpha) pipeline = pipeline.flatten({ background: '#06060a' });
    if (scale < 0.999) pipeline = pipeline.resize(w, h, { fit: 'fill', withoutEnlargement: true });
    await pipeline.toColorspace('srgb').jpeg({ quality: 88, progressive: true, chromaSubsampling: '4:4:4' }).toFile(dest);
    const out = await sharp(dest).metadata();
    return { w: out.width || w, h: out.height || h };
  }
  const fullPath = join(hangDir, `${workId}.jpg`);
  const smallPath = join(hangDir, `${workId}-1280.jpg`);
  const full = await write(LONG, fullPath);
  await write(SHORT, smallPath);
  const bytes = readFileSync(fullPath);
  return { w: full.w, h: full.h, small, v: sha1(bytes).slice(0, 8), bytes: bytes.length };
}

async function shareCard(work, slug, masterBuf) {
  const dir = join(publicDir, slug);
  const dest = join(dir, 'share.jpg');
  const custom = existsSync(mastersDir)
    ? readdirSync(mastersDir).find((name) => name.startsWith(`${slug}-share.`))
    : null;
  if (!custom && existsSync(dest)) return;
  mkdirSync(dir, { recursive: true });
  const input = custom ? readFileSync(join(mastersDir, custom)) : masterBuf;
  await sharp(input, { limitInputPixels: false, pages: 1, failOn: 'none' })
    .rotate()
    .resize(1200, 630, { fit: 'cover', position: 'centre' })
    .flatten({ background: '#06060a' })
    .toColorspace('srgb')
    .jpeg({ quality: 88, progressive: true })
    .toFile(dest);
}

function loadWorks() {
  const works = withAfterglowForce(true, () => exploreCatalogue());
  const seen = new Set();
  return works.filter((work) => {
    if (!work?.id || seen.has(work.id)) return false;
    seen.add(work.id);
    return true;
  });
}

function buildManifest(works) {
  const previous = readJson(manifestPath, []);
  const prevById = new Map((Array.isArray(previous) ? previous : []).map((row) => [row.workId, row]));
  const used = new Map();
  const rows = [];
  for (const work of works) {
    const prev = prevById.get(work.id) || {};
    const slug = prev.slug || slugFor(work, used);
    used.set(slug, work.id);
    const row = {
      workId: work.id,
      slug,
      title: work.title,
      seriesId: work.seriesId,
      tokenId: work.tokenId ?? null,
      contract: work.contractAddress || null,
    };
    if (prev.source) row.source = prev.source;
    if (prev.releaseAt) row.releaseAt = prev.releaseAt;
    if (
      !row.source &&
      /will it/i.test(work.title) &&
      /panel\s*0*3/i.test(work.title) &&
      existsSync(join(mastersDir, 'will-it-panel-03-original.jpg'))
    ) {
      row.source = 'art-masters/will-it-panel-03-original.jpg';
    }
    rows.push(row);
  }
  for (const prev of prevById.values()) {
    if (!rows.some((row) => row.workId === prev.workId)) rows.push(prev);
  }
  return rows;
}

const cache = new Map();

async function bytesFor(source) {
  if (cache.has(source)) return cache.get(source);
  let pending;
  if (source.startsWith('art-masters/') || source.startsWith('/')) {
    const path = source.startsWith('/') ? join(publicDir, source) : join(root, source);
    pending = Promise.resolve({ buf: readFileSync(path), from: path, hash: null });
  } else if (existsSync(source)) {
    pending = Promise.resolve({ buf: readFileSync(source), from: source, hash: null });
  } else {
    pending = fetchBytes(source);
  }
  const job = pending.then((got) => {
    const hash = sha1(got.buf);
    return { ...got, hash };
  });
  cache.set(source, job);
  return job;
}

async function stillBytes(work, entry) {
  const master = masterFile(work, entry.slug);
  if (master) {
    const buf = readFileSync(master);
    return { buf, src: `art-masters/${master.split('/').pop()}`, hash: sha1(buf), smallSource: false, via: 'original' };
  }
  if (entry.source && (entry.source.startsWith('art-masters/') || existsSync(join(root, entry.source)))) {
    const got = await bytesFor(entry.source);
    return { buf: got.buf, src: entry.source, hash: got.hash, smallSource: false, via: 'manifest' };
  }
  const errors = [];
  for (const url of imageCandidates(work, entry)) {
    try {
      const got = await bytesFor(url);
      const meta = await sharp(got.buf, { limitInputPixels: false, pages: 1, failOn: 'none' }).metadata();
      if ((meta.width || 0) === 480 && (meta.height || 0) === 480) continue;
      return { buf: got.buf, src: url, hash: got.hash, smallSource: false, via: 'still' };
    } catch (error) {
      errors.push(`${url} (${error.message})`);
    }
  }
  if (work.mediaType === 'video' || videoCandidates(work).length) {
    for (const url of videoCandidates(work)) {
      try {
        const local = localFromUrl(url);
        const frame = await frameFromVideo(local || url);
        if (!frame) continue;
        return { buf: frame, src: url, hash: sha1(frame), smallSource: false, via: 'ffmpeg' };
      } catch (error) {
        errors.push(`${url} (${error.message})`);
      }
    }
    for (const url of videoCandidates(work)) {
      try {
        const frame = await cdnFrame(url);
        if (!frame) continue;
        return { buf: frame, src: url, hash: sha1(frame), smallSource: true, via: 'cdn-frame' };
      } catch (error) {
        errors.push(`frame ${url} (${error.message})`);
      }
    }
  }
  for (const url of lastResort(work)) {
    try {
      const got = await bytesFor(url);
      return { buf: got.buf, src: url, hash: got.hash, smallSource: true, via: 'small' };
    } catch (error) {
      errors.push(`${url} (${error.message})`);
    }
  }
  const fail = new Error(errors[0] || 'no source');
  fail.errors = errors;
  throw fail;
}

const works = loadWorks();
const manifest = buildManifest(works);
mkdirSync(mastersDir, { recursive: true });
mkdirSync(hangDir, { recursive: true });
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

const previousHang = readJson(hangJsonPath, {});
const hang = { ...previousHang };
const made = [];
const skipped = [];
const small = [];
const missing = [];

function localPlan(work, entry) {
  const master = masterFile(work, entry.slug);
  if (master) return { src: `art-masters/${master.split('/').pop()}`, file: master };
  if (entry.source && existsSync(join(root, entry.source))) {
    return { src: entry.source, file: join(root, entry.source) };
  }
  return null;
}

/** First remote the picker will use. A different URL than the stored src is rebuilt. */
function preferredRemote(work, entry) {
  if (entry.source && !entry.source.startsWith('art-masters/') && !existsSync(join(root, entry.source || ''))) {
    return entry.source;
  }
  const minted = mintedOriginal(work);
  if (minted.video) return minted.video;
  if (minted.still) return minted.still;
  return '';
}

async function one(entry) {
  const work = works.find((item) => item.id === entry.workId);
  if (!work) return;
  const fullPath = join(hangDir, `${work.id}.jpg`);
  const smallPath = join(hangDir, `${work.id}-1280.jpg`);
  const prior = previousHang[work.id];
  const plan = localPlan(work, entry);
  if (prior && existsSync(fullPath) && existsSync(smallPath)) {
    if (plan) {
      const hash = sha1(readFileSync(plan.file));
      if (prior.src === plan.src && prior.srcHash === hash) {
        skipped.push(work.id);
        return;
      }
    } else if (prior.src && prior.srcHash) {
      const next = preferredRemote(work, entry);
      if (!next || next === prior.src) {
        skipped.push(work.id);
        return;
      }
    }
  }
  try {
    const picked = await stillBytes(work, entry);
    if (
      prior &&
      prior.srcHash === picked.hash &&
      prior.src === picked.src &&
      existsSync(fullPath) &&
      existsSync(smallPath)
    ) {
      skipped.push(work.id);
      return;
    }
    const encoded = await encodePair(picked.buf, work.id);
    const isSmall = Boolean(picked.smallSource || encoded.small);
    hang[work.id] = {
      src: picked.src,
      srcHash: picked.hash,
      w: encoded.w,
      h: encoded.h,
      v: encoded.v,
      small: isSmall,
    };
    writeFileSync(hangJsonPath, `${JSON.stringify(hang, null, 2)}\n`);
    await shareCard(work, entry.slug, readFileSync(fullPath));
    const line = `${work.id}  ${encoded.w}x${encoded.h}  ${seriesLabel(work.seriesId)}  ${work.title}`;
    made.push(line);
    if (isSmall) small.push(`${line}  [${picked.via}]`);
    console.log(`${isSmall ? 'SMALL' : 'made '}  ${line}`);
  } catch (error) {
    missing.push(`${work.id}  ${work.title}  ${error.message}`);
    console.error(`MISSING  ${work.id}  ${work.title}  ${error.message}`);
  }
}

const queue = [...manifest];
const workers = Array.from({ length: 4 }, async () => {
  while (queue.length) {
    const entry = queue.shift();
    if (entry) await one(entry);
  }
});
await Promise.all(workers);

const releases = manifest
  .filter((row) => row.releaseAt)
  .map((row) => ({ workId: row.workId, slug: row.slug, releaseAt: row.releaseAt }));
writeFileSync(hangJsonPath, `${JSON.stringify(hang, null, 2)}\n`);
writeFileSync(hangDataPath, `${JSON.stringify(hang, null, 2)}\n`);
writeFileSync(releasePath, `${JSON.stringify(releases, null, 2)}\n`);

console.log('\nworkId                          size        note');
console.log(`made     ${made.length}`);
for (const line of made) console.log(`  ${line}`);
console.log(`skipped  ${skipped.length}`);
console.log(`SMALL    ${small.length}`);
for (const line of small) console.log(`  ${line}`);
console.log(`missing  ${missing.length}`);
for (const line of missing) console.log(`  ${line}`);
console.log(`works    ${works.length}`);

if (missing.length) process.exit(1);
