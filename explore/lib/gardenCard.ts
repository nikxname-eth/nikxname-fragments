/** Share-card copy and the first kept hang, laid out for a looking link. */

import { exploreCatalogue } from './gardenWorks';
import { parseGardenWalls } from './gardenWalls';

export const GARDEN_CARD_W = 1200;
export const GARDEN_CARD_H = 630;

/** Standard Garden card when a kept wall has no feature image. */
export const GARDEN_SHARE_CARD = 'https://explore.nikxart.xyz/garden/share.jpg';

/** House card when a garden has no kept hang yet. */
export const GARDEN_CARD_FALLBACK =
  'https://assets.nikxart.xyz/cdn-cgi/image/width=1200,height=630,fit=cover,gravity=auto,quality=82,format=jpeg/BlossomFragments-Still.jpg';

const SHARE_BOT =
  /twitterbot|facebookexternalhit|facebot|slackbot|discordbot|linkedinbot|whatsapp|telegrambot|pinterest|redditbot|embedly|quora link preview|vkshare|iframely|bluesky cardyb|mastodon|applebot|skypeuripreview/i;

export function isShareBot(ua: string | null): boolean {
  return SHARE_BOT.test(ua || '');
}

export function gardenShareSegment(pathname: string): { kind: 'wallet' | 'slug'; id: string } | null {
  const path = pathname.split('?')[0].replace(/\/$/, '');
  const wallet = path.match(/^\/garden\/(0x[a-f0-9]{40})$/i);
  if (wallet) return { kind: 'wallet', id: wallet[1].toLowerCase() };
  const slug = path.match(/^\/garden\/([a-z0-9]+(?:-[a-z0-9]+)*)$/i);
  if (!slug) return null;
  const id = slug[1].toLowerCase();
  if (id === 'walls' || id === 'garden' || id === 'api' || /^0x[a-f0-9]{40}$/.test(id)) return null;
  return { kind: 'slug', id };
}

function isNamedGarden(name: string): boolean {
  const kept = name.trim();
  if (!kept) return false;
  if (/^0x[0-9a-f]{40}$/i.test(kept)) return false;
  if (kept.toLowerCase().endsWith('.eth')) return false;
  return true;
}

export function gardenShareCopy(name: string): { title: string; description: string; named: boolean } {
  const kept = name.trim();
  if (!isNamedGarden(kept)) {
    return {
      named: false,
      title: 'A Garden · Nikxname',
      description: 'Paintings by Nikxname, kept and hung by their collector.',
    };
  }
  return {
    named: true,
    title: `The Garden of ${kept} · Nikxname`,
    description: `Paintings by Nikxname, kept and hung by ${kept}.`,
  };
}

export function gardenCardAlt(name: string, workTitle: string | null, standard: boolean): string {
  if (standard || !workTitle) return 'The Garden: framed paintings by Nikxname';
  if (!isNamedGarden(name)) return 'A kept wall of Nikxname paintings';
  return `A kept wall from The Garden of ${name.trim()}, with ${workTitle} by Nikxname`;
}

export function escapeCard(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export type KeptCard = { location: string; standard: boolean; workTitle: string | null };

const STANDARD_CARD: KeptCard = { location: GARDEN_SHARE_CARD, standard: true, workTitle: null };

export function previewJpgParts(coverUrl: string | undefined): { series: string; file: string } | null {
  if (!coverUrl) return null;
  const match = coverUrl.match(/\/explore\/previews\/([^/?#]+)\/([^/?#]+)\.jpg(?:\?|$)/i);
  if (!match) return null;
  return { series: match[1], file: decodeURIComponent(match[2]) };
}

export function featurePadUrl(series: string, file: string, wall: string | undefined): string {
  const bg = wall && /^#[0-9a-f]{6}$/i.test(wall) ? wall : '#06060a';
  return `https://assets.nikxart.xyz/cdn-cgi/image/width=1200,height=630,fit=pad,background=${encodeURIComponent(bg)},quality=85,format=jpeg/explore/feature/${series}/${file}.jpg`;
}

export async function resolveKeptCard(
  workIds: string[],
  wall: string | undefined,
  catalog: { id: string; title: string; coverUrl?: string }[],
): Promise<KeptCard> {
  for (const id of workIds) {
    const work = catalog.find((item) => item.id === id);
    if (!work) continue;
    const parts = previewJpgParts(work.coverUrl);
    if (!parts) continue;
    let ready = false;
    try {
      const head = await fetch(`https://assets.nikxart.xyz/explore/feature/${parts.series}/${parts.file}.jpg`, {
        method: 'HEAD',
        cf: { cacheTtl: 86400 },
      } as RequestInit);
      ready = head.status === 200;
    } catch {
      ready = false;
    }
    if (!ready) return STANDARD_CARD;
    return {
      location: featurePadUrl(parts.series, parts.file, wall),
      standard: false,
      workTitle: work.title,
    };
  }
  return STANDARD_CARD;
}

export async function loadGardenShareCard(
  kv: { get(key: string): Promise<string | null> } | undefined,
  wallet: string,
): Promise<KeptCard> {
  if (!kv) return STANDARD_CARD;
  try {
    const raw = await kv.get('garden:walls:' + wallet);
    if (!raw) return STANDARD_CARD;
    const catalog = exploreCatalogue();
    const parsed = parseGardenWalls(JSON.parse(raw), new Set(catalog.map((work) => work.id)));
    const wall = parsed.ok ? parsed.walls[0] : undefined;
    if (!wall || wall.workIds.length === 0) return STANDARD_CARD;
    return resolveKeptCard(
      wall.workIds,
      wall.wall,
      catalog.map((work) => ({ id: work.id, title: work.title, coverUrl: work.coverUrl })),
    );
  } catch {
    return STANDARD_CARD;
  }
}

export type CardDraw = {
  url: string;
  left: number;
  top: number;
  width: number;
  height: number;
  fit: 'cover';
};

/** The first hang, frames in a row on the share card. */
export function bannerDraw(urls: string[]): CardDraw[] {
  const frames = urls.filter(Boolean).slice(0, 5);
  const n = frames.length;
  if (!n) return [];
  const margin = 36;
  const gap = 14;
  const top = 36;
  const height = GARDEN_CARD_H - top - margin;
  const inner = GARDEN_CARD_W - margin * 2;
  const width = Math.floor((inner - gap * (n - 1)) / n);
  return frames.map((url, i) => ({
    url,
    left: margin + i * (width + gap),
    top,
    width,
    height,
    fit: 'cover',
  }));
}

/** Site stills are often root-relative. Share cards need an address a crawler can fetch. */
export function absoluteCardUrl(url: string): string {
  if (!url || /\.(mp4|webm|mov)(\?|$)/i.test(url)) return '';
  if (url.startsWith('https://')) return url;
  if (url.startsWith('/')) return `https://explore.nikxart.xyz${url}`;
  return '';
}

/** A single still, cropped to the card, when the hang cannot be drawn. */
export function cardStillUrl(url: string): string {
  const absolute = absoluteCardUrl(url);
  if (!absolute) return GARDEN_CARD_FALLBACK;
  if (!absolute.includes('assets.nikxart.xyz')) return absolute;
  const path = absolute
    .replace(/^https:\/\/assets\.nikxart\.xyz\//, '')
    .replace(/^cdn-cgi\/image\/[^/]+\//, '')
    .split('?')[0];
  return `https://assets.nikxart.xyz/cdn-cgi/image/width=${GARDEN_CARD_W},height=${GARDEN_CARD_H},fit=cover,gravity=auto,quality=82,format=jpeg/${path}`;
}

export function gardenShareHtml(card: {
  title: string;
  description: string;
  page: string;
  image: string;
  alt: string;
}): string {
  const title = escapeCard(card.title);
  const description = escapeCard(card.description);
  const page = escapeCard(card.page);
  const image = escapeCard(card.image);
  const alt = escapeCard(card.alt);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${title}</title>
<meta name="robots" content="noindex,nofollow">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Nikxname">
<meta property="og:url" content="${page}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:image" content="${image}">
<meta property="og:image:width" content="${GARDEN_CARD_W}">
<meta property="og:image:height" content="${GARDEN_CARD_H}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:alt" content="${alt}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@Nikxname">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${description}">
<meta name="twitter:image" content="${image}">
</head>
<body><p><a href="${page}">${title}</a></p></body>
</html>`;
}
