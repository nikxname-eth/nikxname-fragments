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

type Env = { GARDEN_EGG?: Kv };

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

async function raster<T>(query: string, variables: Record<string, unknown>): Promise<T | null> {
  const res = await fetch(RASTER, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) return null;
  const body = (await res.json()) as { data?: T; errors?: unknown };
  if (body.errors || !body.data) return null;
  return body.data;
}

function short(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

/** 350.avif and the anim thumbs 403. The 700 still is the one Raster serves. */
function preview(hash?: string | null): string {
  if (!hash || hash.length < 8) return '';
  return `https://bits.raster.art/${hash.slice(0, 4)}/${hash}/700.avif`;
}

async function artworks(): Promise<Artwork[]> {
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
  );
  return (data?.artistBySlug?.artworks?.nodes || [])
    .filter((node) => node.slug)
    .map((node) => ({ slug: node.slug as string, title: node.title || (node.slug as string) }));
}

async function hold(work: Artwork, held: Map<string, Held>) {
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
    );
    const conn: {
      pageInfo?: { hasNextPage?: boolean; endCursor?: string | null };
      nodes?: TokenNode[];
    } | undefined = data?.artworkBySlug?.tokens;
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

async function build(kv: Kv | undefined) {
  const list = await artworks();
  const held = new Map<string, Held>();
  let cursor = 0;
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      while (cursor < list.length) {
        const work = list[cursor];
        cursor += 1;
        await hold(work, held);
      }
    }),
  );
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

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: HEADERS });
}

export const onRequestGet = async (context: { env: Env }) => {
  const kv = context.env.GARDEN_EGG;
  if (kv) {
    try {
      const hit = await kv.get(CACHE_KEY);
      if (hit) return json(JSON.parse(hit));
    } catch {
      /* build again */
    }
  }

  const collectors = await build(kv);
  const payload = { ok: true, collectors };
  if (kv && collectors.length) {
    await kv.put(CACHE_KEY, JSON.stringify(payload), { expirationTtl: CACHE_TTL });
  }
  return json(payload);
};
