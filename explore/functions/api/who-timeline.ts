/**
 * GET /api/who-timeline
 * Distinct Nikxname artworks in mint order, from Raster's firstMintAt.
 */

const RASTER = 'https://api.raster.art/graphql';

type Artwork = {
  title?: string;
  slug?: string;
  firstMintAt?: string | null;
  media?: { previewHash?: string | null } | null;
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

function preview(hash?: string | null): string {
  if (!hash) return '';
  return `https://bits.raster.art/${hash.slice(0, 4)}/${hash}/350.avif`;
}

export const onRequestGet = async () => {
  const works: {
    title: string;
    slug: string;
    minted: string;
    image: string;
    href: string;
  }[] = [];
  let after: string | null = null;
  for (let page = 0; page < 6; page++) {
    const data: {
      artistBySlug?: {
        artworks?: {
          pageInfo?: { hasNextPage?: boolean; endCursor?: string | null };
          nodes?: Artwork[];
        };
      };
    } | null = (await raster(
      `query Timeline($after: String) {
        artistBySlug(slug: "nikxname") {
          artworks(first: 40, after: $after) {
            pageInfo { hasNextPage endCursor }
            nodes { title slug firstMintAt media { previewHash } }
          }
        }
      }`,
      { after },
    )) as {
      artistBySlug?: {
        artworks?: {
          pageInfo?: { hasNextPage?: boolean; endCursor?: string | null };
          nodes?: Artwork[];
        };
      };
    } | null;
    const conn = data?.artistBySlug?.artworks;
    for (const node of conn?.nodes || []) {
      if (!node.title || !node.slug || !node.firstMintAt) continue;
      works.push({
        title: node.title,
        slug: node.slug,
        minted: node.firstMintAt,
        image: preview(node.media?.previewHash),
        href: `https://www.raster.art/artwork/${node.slug}`,
      });
    }
    if (!conn?.pageInfo?.hasNextPage || !conn.pageInfo.endCursor) break;
    after = conn.pageInfo.endCursor;
  }
  works.sort((a, b) => a.minted.localeCompare(b.minted));
  return new Response(JSON.stringify({ ok: true, works }), {
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=3600',
      'Access-Control-Allow-Origin': '*',
    },
  });
};
