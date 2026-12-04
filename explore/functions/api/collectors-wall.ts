/**
 * GET /api/collectors-wall
 * Every distinct still Raster can name for a holder of Nikxname work.
 * The studio wallet stays on the wall. It is the center holding.
 */

import type { Kv } from '../../lib/marketKv';

const RASTER = 'https://api.raster.art/graphql';
const STUDIO = '0x81c306bcdc036f334ef4fb8f85a8e6be730a0763';
const CACHE_KEY = 'collectors:wall:v6';
const CACHE_TTL = 60 * 60;

type Env = { GARDEN_EGG?: Kv; RASTER_API_KEY?: string };

type SourceDiag = {
  configured: boolean;
  attempted: boolean;
  httpStatus: number | null;
  rawCount: number;
  mappedCount: number;
  errorName: string | null;
  snapshotPresent: boolean;
  snapshotAgeSeconds: number | null;
  auth?: 'key' | 'none' | 'failed';
};

function emptyDiag(configured = false): SourceDiag {
  return {
    configured,
    attempted: false,
    httpStatus: null,
    rawCount: 0,
    mappedCount: 0,
    errorName: null,
    snapshotPresent: false,
    snapshotAgeSeconds: null,
  };
}

function noteAuth(bag: SourceDiag | undefined, way: 'key' | 'none' | 'failed') {
  if (!bag) return;
  if (bag.auth === 'key') return;
  if (way === 'key') {
    bag.auth = 'key';
    return;
  }
  if (bag.auth === 'none') return;
  bag.auth = way;
}

function noteStatus(bag: SourceDiag, status: number) {
  if (
    bag.httpStatus == null ||
    (bag.httpStatus >= 200 && bag.httpStatus < 300 && (status < 200 || status >= 300))
  ) {
    bag.httpStatus = status;
  }
}

type OwnerNode = {
  address?: {
    address?: string;
    profile?: { username?: string | null } | null;
  };
};

type TokenNode = {
  name?: string | null;
  media?: { previewHash?: string | null } | null;
  owners?: { nodes?: OwnerNode[] };
};

type Artwork = { slug: string; title: string };

type Held = {
  name: string;
  count: number;
  seen: Set<string>;
  works: { title: string; image: string; series: string }[];
};

const HEADERS = {
  'Content-Type': 'application/json',
  'Cache-Control': 'public, max-age=60',
  'Access-Control-Allow-Origin': '*',
};

async function raster<T>(
  query: string,
  variables: Record<string, unknown>,
  apiKey?: string,
  bag?: SourceDiag,
): Promise<T | null> {
  if (bag) bag.attempted = true;
  const body = JSON.stringify({ query, variables });
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (apiKey) headers['x-api-key'] = apiKey;
  let res = await fetch(RASTER, { method: 'POST', headers, body });
  if (apiKey && (res.status === 401 || res.status === 403)) {
    const retry = await fetch(RASTER, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    });
    noteAuth(bag, retry.ok ? 'none' : 'failed');
    res = retry;
  } else {
    noteAuth(bag, res.ok ? (apiKey ? 'key' : 'none') : 'failed');
  }
  if (bag) noteStatus(bag, res.status);
  if (!res.ok) {
    if (bag && !bag.errorName) bag.errorName = 'HttpError';
    return null;
  }
  const parsed = (await res.json()) as { data?: T; errors?: unknown };
  if (parsed.errors || !parsed.data) {
    if (bag && parsed.errors && !bag.errorName) bag.errorName = 'GraphQLError';
    return null;
  }
  return parsed.data;
}

function short(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

/** 350.avif and the anim thumbs 403. The 700 still is the one Raster serves. */
function preview(hash?: string | null): string {
  if (!hash || hash.length < 8) return '';
  return `https://bits.raster.art/${hash.slice(0, 4)}/${hash}/700.avif`;
}

async function artworks(apiKey?: string, bag?: SourceDiag): Promise<Artwork[]> {
  const data: {
    artistBySlug?: { artworks?: { nodes?: { slug?: string; title?: string }[] } };
  } | null = await raster(
    `query Slugs {
      artistBySlug(slug: "nikxname") {
        artworks(first: 40) {
          nodes { slug title }
        }
      }
    }`,
    {},
    apiKey,
    bag,
  );
  return (data?.artistBySlug?.artworks?.nodes || [])
    .filter((node) => node.slug)
    .map((node) => ({ slug: node.slug as string, title: node.title || (node.slug as string) }));
}

async function hold(work: Artwork, held: Map<string, Held>, apiKey?: string, bag?: SourceDiag) {
  let after: string | null = null;
  for (let page = 0; page < 24; page++) {
    const data: {
      artworkBySlug?: {
        tokens?: { pageInfo?: { hasNextPage?: boolean; endCursor?: string | null }; nodes?: TokenNode[] };
      };
    } | null = await raster(
      `query Holders($slug: String!, $after: String) {
        artworkBySlug(slug: $slug) {
          tokens(first: 50, after: $after) {
            pageInfo { hasNextPage endCursor }
            nodes {
              name
              media { previewHash }
              owners(first: 30) {
                nodes { address { address profile { username } } }
              }
            }
          }
        }
      }`,
      { slug: work.slug, after },
      apiKey,
      bag,
    );
    const conn: {
      pageInfo?: { hasNextPage?: boolean; endCursor?: string | null };
      nodes?: TokenNode[];
    } | undefined = data?.artworkBySlug?.tokens;
    if (bag) bag.rawCount += conn?.nodes?.length || 0;
    for (const token of conn?.nodes || []) {
      const image = preview(token.media?.previewHash);
      const title = token.name?.trim() || work.title;
      for (const own of token.owners?.nodes || []) {
        const address = own.address?.address?.toLowerCase();
        if (!address || address === '0x0000000000000000000000000000000000000000') {
          continue;
        }
        const named = own.address?.profile?.username?.trim();
        const row: Held = held.get(address) || {
          name: named || short(address),
          count: 0,
          seen: new Set<string>(),
          works: [] as Held['works'],
        };
        if (named) row.name = named;
        row.count += 1;
        if (image && !row.seen.has(image) && row.works.length < 280) {
          row.seen.add(image);
          row.works.push({ title, image, series: work.title });
        }
        held.set(address, row);
      }
    }
    if (!conn?.pageInfo?.hasNextPage || !conn.pageInfo.endCursor) return;
    after = conn.pageInfo.endCursor;
  }
}

type Kept = { name: string; title: string };

async function keptNames(kv: Kv | undefined, addresses: string[]) {
  const garden = new Map<string, string>();
  const book = new Map<string, Kept>();
  if (!kv) return { garden, book };
  try {
    const raw = await kv.get('atelier:collectors:v1');
    const parsed = raw ? (JSON.parse(raw) as { rows?: { address?: string; name?: string; title?: string }[] }) : null;
    for (const row of parsed?.rows || []) {
      const address = row.address?.toLowerCase();
      if (!address) continue;
      book.set(address, { name: (row.name || '').trim(), title: (row.title || '').trim() });
    }
  } catch {
    /* the book is optional */
  }
  await Promise.all(
    addresses.map(async (address) => {
      try {
        const name = (await kv.get(`garden:name:${address}`))?.trim();
        if (name) garden.set(address, name);
      } catch {
        /* a missing name stays the Raster one */
      }
    }),
  );
  return { garden, book };
}

function chosenName(address: string, raster: string, garden: Map<string, string>, book: Map<string, Kept>) {
  const signed = garden.get(address);
  if (signed) return signed;
  const kept = book.get(address)?.name;
  if (kept && kept !== 'Collector') return kept;
  return raster;
}

async function build(kv: Kv | undefined, apiKey?: string, bag?: SourceDiag) {
  const list = await artworks(apiKey, bag);
  const held = new Map<string, Held>();
  let cursor = 0;
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      while (cursor < list.length) {
        const work = list[cursor];
        cursor += 1;
        await hold(work, held, apiKey, bag);
      }
    }),
  );
  if (bag) bag.mappedCount = held.size;
  const { garden, book } = await keptNames(kv, [...held.keys()]);
  return [...held.entries()]
    .map(([address, row]) => {
      const signed = garden.get(address);
      const kept = book.get(address)?.name;
      const name =
        signed ||
        (address === STUDIO
          ? kept && kept !== 'Collector'
            ? kept
            : 'Nikxname'
          : chosenName(address, row.name, garden, book));
      return {
        address,
        name,
        title: address === STUDIO ? book.get(address)?.title || 'Artist' : book.get(address)?.title || '',
        studio: address === STUDIO,
        count: row.count,
        href: `https://etherscan.io/address/${address}`,
        works: row.works,
      };
    })
    .sort((a, b) => b.works.length - a.works.length || b.count - a.count || a.name.localeCompare(b.name));
}

function json(data: unknown, status = 200, cacheControl?: string) {
  const headers = cacheControl ? { ...HEADERS, 'Cache-Control': cacheControl } : HEADERS;
  return new Response(JSON.stringify(data), { status, headers });
}

export const onRequestGet = async (context: { env: Env; request?: Request }) => {
  const diagOn = context.request
    ? new URL(context.request.url).searchParams.get('diag') === '1'
    : false;
  const kv = context.env.GARDEN_EGG;
  const apiKey = context.env.RASTER_API_KEY;
  if (!diagOn) {
    if (kv) {
      try {
        const hit = await kv.get(CACHE_KEY);
        if (hit) return json(JSON.parse(hit));
      } catch {
        /* build again */
      }
    }

    const collectors = await build(kv, apiKey);
    const payload = { ok: true, collectors };
    if (kv && collectors.length) {
      await kv.put(CACHE_KEY, JSON.stringify(payload), { expirationTtl: CACHE_TTL });
    }
    return json(payload);
  }

  const rasterDiag = emptyDiag(Boolean(apiKey));
  const cacheDiag = emptyDiag(Boolean(kv));
  cacheDiag.attempted = Boolean(kv);
  if (kv) {
    try {
      const hit = await kv.get(CACHE_KEY);
      cacheDiag.snapshotPresent = Boolean(hit);
      if (hit) {
        const parsed = JSON.parse(hit) as { collectors?: unknown[] };
        const n = Array.isArray(parsed.collectors) ? parsed.collectors.length : 0;
        cacheDiag.rawCount = n;
        cacheDiag.mappedCount = n;
      }
    } catch (err) {
      cacheDiag.errorName = err instanceof Error ? err.name : 'Error';
    }
  }

  const collectors = await build(kv, apiKey, rasterDiag);
  const payload = { ok: true, collectors };
  if (kv && collectors.length) {
    await kv.put(CACHE_KEY, JSON.stringify(payload), { expirationTtl: CACHE_TTL });
  }
  return json({ ...payload, diag: { raster: rasterDiag, cache: cacheDiag } }, 200, 'no-store');
};
