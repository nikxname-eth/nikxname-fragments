/**
 * GET /api/marche?fresh=1
 * Live Nikxname listings from the studio book, OpenSea, and Raster.
 */

import { ARTIST_MINT_WALLET } from '../../lib/collectors';
import { NIKX_CONTRACTS, findNikxContract } from '../../lib/contracts';
import { KEYS, readFlags, readIndex, readOrder } from '../../lib/marketKv';
import { parseComponents } from '../../lib/seaport/codec';
import { assertListing } from '../../lib/seaport/validate';

type Env = {
  OPENSEA_API_KEY?: string;
  RASTER_API_KEY?: string;
  GARDEN_EGG?: {
    get(key: string): Promise<string | null>;
    put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
  };
};

export type MarcheListing = {
  id: string;
  seriesId: string;
  seriesLabel: string;
  tokenId: string;
  contract: string;
  chain: 'ethereum' | 'base';
  title: string;
  price?: string;
  href: string;
  source: 'opensea' | 'raster' | 'explore';
  image?: string;
  orderHash?: string;
  /** Studio ask can take payment on the Marché. */
  buyOpen?: boolean;
};

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Cache-Control': 'public, max-age=30',
};

type Dropped = {
  expired: number;
  noPrice: number;
  noContract: number;
  noTokenId: number;
  wrongContract: number;
  notActive: number;
};

type SourceDiag = {
  configured: boolean;
  attempted: boolean;
  httpStatus: number | null;
  rawCount: number;
  mappedCount: number;
  errorName: string | null;
  snapshotPresent: boolean;
  snapshotAgeSeconds: number | null;
  /** Set when any response from this source was 2xx. Stripped before the diag is returned. */
  saw2xx?: boolean;
  auth?: 'key' | 'none' | 'failed';
  dropped?: Dropped;
  snapshotNewestEndTime?: string | null;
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

function noteStatus(diag: SourceDiag | undefined, status: number) {
  if (!diag) return;
  if (status >= 200 && status < 300) diag.saw2xx = true;
  if (
    diag.httpStatus == null ||
    (diag.httpStatus >= 200 && diag.httpStatus < 300 && (status < 200 || status >= 300))
  ) {
    diag.httpStatus = status;
  }
}

function noteAuth(diag: SourceDiag | undefined, way: 'key' | 'none' | 'failed') {
  if (!diag) return;
  if (diag.auth === 'key') return;
  if (way === 'key') {
    diag.auth = 'key';
    return;
  }
  if (diag.auth === 'none') return;
  diag.auth = way;
}

function visibleDiag(diag: SourceDiag): SourceDiag {
  const { saw2xx: _saw, ...rest } = diag;
  return rest;
}

function ageSeconds(iso: string): number | null {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.round((Date.now() - t) / 1000));
}
const CACHE_KEY = KEYS.marche;
const CACHE_TTL = 60;

const OS_SLUGS: { slug: string; chain: 'ethereum' | 'base' }[] = [
  { slug: 'a-familiar-burn', chain: 'ethereum' },
  { slug: 'the-void-nikxname', chain: 'ethereum' },
  { slug: 'life-impressions-by-nikxname', chain: 'ethereum' },
  { slug: 'for-you-nikxname', chain: 'ethereum' },
  { slug: 'nikxname-1-1-s', chain: 'ethereum' },
  { slug: 'for-her-by-nikxname', chain: 'base' },
];

const RASTER_SLUGS = [
  'a-familiar-burn-by-nikxname',
  'the-void-by-nikxname',
  'life-impressions-by-nikxname',
  'for-you-by-nikxname',
  'for-her-by-nikxname',
  'crimson-falls-by-nikxname',
  'burn-the-roses-by-nikxname',
  'the-last-dance-by-nikxname',
  'reflection-of-self-by-nikxname',
];

function json(data: unknown, status = 200, cacheControl?: string) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...CORS,
      ...(cacheControl ? { 'Cache-Control': cacheControl } : {}),
    },
  });
}

export const onRequestOptions = async () =>
  new Response(null, { status: 204, headers: CORS });

function formatWei(value?: string, decimals = 18, symbol = 'ETH'): string | undefined {
  if (!value) return undefined;
  const n = Number(value) / 10 ** decimals;
  if (!Number.isFinite(n) || n <= 0) return undefined;
  const body = n < 0.01 ? n.toFixed(4) : n.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
  return `${body} ${symbol}`;
}

function itemHref(chain: 'ethereum' | 'base', contract: string, tokenId: string) {
  return `https://opensea.io/item/${chain}/${contract}/${tokenId}`;
}

function upsert(map: Map<string, MarcheListing>, row: MarcheListing) {
  const prev = map.get(row.id);
  if (!prev) {
    map.set(row.id, row);
    return;
  }
  map.set(row.id, {
    ...prev,
    ...row,
    price: row.price || prev.price,
    image: row.image || prev.image,
    href: prev.href || row.href,
  });
}

export const onRequestGet = async (context: { env: Env; request: Request }) => {
  const url = new URL(context.request.url);
  const fresh = url.searchParams.get('fresh') === '1';
  const diagOn = url.searchParams.get('diag') === '1';
  const kv = context.env.GARDEN_EGG;
  if (kv && !fresh && !diagOn) {
    try {
      const hit = await kv.get(CACHE_KEY);
      if (hit) return json(JSON.parse(hit));
    } catch {
      /* continue */
    }
  }

  const osKey = context.env.OPENSEA_API_KEY;
  const rasterKey = context.env.RASTER_API_KEY;
  const map = new Map<string, MarcheListing>();
  const openseaDiag = emptyDiag(Boolean(osKey));
  const rasterDiag = emptyDiag(Boolean(rasterKey));
  const exploreDiag = emptyDiag(Boolean(kv));

  await Promise.all([
    osKey ? fromOpenSeaMaker(osKey, map, openseaDiag) : Promise.resolve(),
    osKey ? fromOpenSeaCollections(osKey, map, openseaDiag) : Promise.resolve(),
    osKey ? fromOpenSeaContracts(osKey, map, openseaDiag) : Promise.resolve(),
    rasterKey ? fromRaster(rasterKey, map, rasterDiag) : Promise.resolve(),
  ]);
  await fromSite(kv, map, exploreDiag);

  const listings = [...map.values()].sort((a, b) => a.seriesLabel.localeCompare(b.seriesLabel));
  const payload = {
    ok: true,
    fetchedAt: new Date().toISOString(),
    sources: {
      opensea: Boolean(openseaDiag.saw2xx && openseaDiag.mappedCount > 0),
      raster: Boolean(rasterDiag.saw2xx && rasterDiag.mappedCount > 0),
      explore: Boolean(exploreDiag.attempted && exploreDiag.mappedCount > 0),
    },
    count: listings.length,
    listings,
  };
  if (kv) {
    try {
      await kv.put(CACHE_KEY, JSON.stringify(payload), { expirationTtl: CACHE_TTL });
    } catch {
      /* ignore */
    }
  }
  if (diagOn) {
    return json(
      {
        ...payload,
        diag: {
          opensea: visibleDiag(openseaDiag),
          raster: visibleDiag(rasterDiag),
          explore: visibleDiag(exploreDiag),
        },
      },
      200,
      'no-store',
    );
  }
  return json(payload);
};

async function fromSite(
  kv: Env['GARDEN_EGG'],
  map: Map<string, MarcheListing>,
  diag?: SourceDiag,
) {
  if (diag) diag.configured = Boolean(kv);
  if (!kv) return;
  if (diag) diag.attempted = true;
  const [flags, index] = await Promise.all([readFlags(kv), readIndex(kv)]);
  let newestEnd = 0;
  if (diag) {
    diag.rawCount = index.listings.length;
    diag.snapshotPresent = Boolean(index.updatedAt) || index.listings.length > 0;
    diag.snapshotAgeSeconds = index.updatedAt ? ageSeconds(index.updatedAt) : null;
    diag.dropped = {
      expired: 0,
      noPrice: 0,
      noContract: 0,
      noTokenId: 0,
      wrongContract: 0,
      notActive: 0,
    };
    diag.snapshotNewestEndTime = null;
  }
  const drop = (kind: keyof Dropped) => {
    if (diag?.dropped) diag.dropped[kind] += 1;
  };
  const now = Math.floor(Date.now() / 1000);
  await Promise.all(
    index.listings.map(async (ref) => {
      const order = await readOrder(kv, ref.orderHash);
      if (!order || order.kind !== 'listing' || order.status !== 'active') {
        drop('notActive');
        return;
      }
      const chain = order.chain === 'base' ? 'base' : 'ethereum';
      let start = 0;
      let end = 0;
      try {
        const c = parseComponents(order.parameters);
        start = Number(c.startTime);
        end = Number(c.endTime);
        if (Number.isFinite(end) && end > newestEnd) newestEnd = end;
        const why = assertListing(c, chain);
        if (why) {
          drop(why === 'price' ? 'noPrice' : why === 'contract' || why === 'chain' ? 'wrongContract' : 'notActive');
          return;
        }
      } catch {
        drop('notActive');
        return;
      }
      if (start > now + 30) {
        drop('notActive');
        return;
      }
      if (end > 0 && end < now) {
        drop('expired');
        return;
      }
      const col = findNikxContract(order.contract);
      const tokenId = String(order.tokenId || '').trim();
      if (!col || !tokenId) {
        if (!tokenId) drop('noTokenId');
        else if (!order.contract) drop('noContract');
        else drop('wrongContract');
        return;
      }
      upsert(map, {
        id: order.workId || `${col.seriesId}-${tokenId}`,
        seriesId: col.seriesId,
        seriesLabel: col.label,
        tokenId,
        contract: col.address,
        chain,
        title: ref.title || `${col.label} #${tokenId}`,
        price: formatWei(order.priceWei),
        href: itemHref(chain, col.address, tokenId),
        source: 'explore',
        orderHash: order.orderHash,
        buyOpen: flags.publicBuyEnabled,
      });
      if (diag) diag.mappedCount += 1;
    }),
  );
  if (diag) diag.snapshotNewestEndTime = newestEnd > 0 ? new Date(newestEnd * 1000).toISOString() : null;
}

async function osGet(url: string, key: string, diag?: SourceDiag): Promise<unknown> {
  if (diag) diag.attempted = true;
  const res = await fetch(url, {
    headers: { accept: 'application/json', 'x-api-key': key },
  });
  noteStatus(diag, res.status);
  if (!res.ok) {
    if (diag && !diag.errorName) diag.errorName = 'HttpError';
    return null;
  }
  return res.json();
}

type OsOrder = {
  current_price?: string;
  price?: { current?: { value?: string; decimals?: number; currency?: string } };
  maker?: { address?: string };
  protocol_data?: {
    parameters?: {
      offer?: { token?: string; identifierOrCriteria?: string }[];
      consideration?: { token?: string; identifierOrCriteria?: string }[];
    };
  };
  maker_asset_bundle?: {
    assets?: { token_id?: string; asset_contract?: { address?: string }; image_url?: string; name?: string }[];
  };
};

function priceFromOrder(order: OsOrder): string | undefined {
  return (
    formatWei(order.current_price) ||
    formatWei(
      order.price?.current?.value,
      order.price?.current?.decimals ?? 18,
      order.price?.current?.currency || 'ETH',
    )
  );
}

function rowFromOrder(order: OsOrder & {
  nft?: { identifier?: string; contract?: string; name?: string; image_url?: string; display_image_url?: string };
  asset?: { contract?: string; identifier?: string };
}, fallbackChain: 'ethereum' | 'base'): MarcheListing | null {
  const asset = order.maker_asset_bundle?.assets?.[0];
  const offer =
    order.protocol_data?.parameters?.offer?.find((o) => o.token && o.identifierOrCriteria) ||
    order.protocol_data?.parameters?.offer?.[0];
  const nft = order.nft;
  const contract = (
    nft?.contract ||
    order.asset?.contract ||
    asset?.asset_contract?.address ||
    offer?.token ||
    ''
  ).toLowerCase();
  const tokenId = String(
    nft?.identifier || order.asset?.identifier || asset?.token_id || offer?.identifierOrCriteria || '',
  ).trim();
  const col = findNikxContract(contract);
  if (!col || !tokenId || tokenId === '0' || /^0x[0-9a-f]{40,}$/i.test(tokenId)) return null;
  const chain = col.chain === 'base' ? 'base' : fallbackChain;
  return {
    id: `${col.seriesId}-${tokenId}`,
    seriesId: col.seriesId,
    seriesLabel: col.label,
    tokenId,
    contract: col.address,
    chain,
    title: nft?.name || asset?.name || `${col.label} #${tokenId}`,
    price: priceFromOrder(order),
    href: itemHref(chain, col.address, tokenId),
    source: 'opensea',
    image: nft?.image_url || nft?.display_image_url || asset?.image_url,
  };
}

async function fromOpenSeaMaker(key: string, map: Map<string, MarcheListing>, diag?: SourceDiag) {
  for (const chain of ['ethereum', 'base'] as const) {
    const body = (await osGet(
      `https://api.opensea.io/api/v2/orders/${chain}/seaport/listings?maker=${ARTIST_MINT_WALLET}&limit=50`,
      key,
      diag,
    )) as { orders?: OsOrder[] } | null;
    for (const order of body?.orders || []) {
      if (diag) diag.rawCount += 1;
      const row = rowFromOrder(order, chain);
      if (row) {
        upsert(map, row);
        if (diag) diag.mappedCount += 1;
      }
    }
  }
}

async function fromOpenSeaContracts(key: string, map: Map<string, MarcheListing>, diag?: SourceDiag) {
  await Promise.all(
    NIKX_CONTRACTS.map(async (col) => {
      const chain = col.chain === 'base' ? 'base' : 'ethereum';
      const body = (await osGet(
        `https://api.opensea.io/api/v2/orders/${chain}/seaport/listings?asset_contract_address=${col.address}&limit=50&order_by=created_date`,
        key,
        diag,
      )) as { orders?: OsOrder[] } | null;
      for (const order of body?.orders || []) {
        if (diag) diag.rawCount += 1;
        const row = rowFromOrder(order, chain);
        if (row) {
          upsert(map, row);
          if (diag) diag.mappedCount += 1;
        }
      }
    }),
  );
}

async function fromOpenSeaCollections(key: string, map: Map<string, MarcheListing>, diag?: SourceDiag) {
  await Promise.all(
    OS_SLUGS.map(async ({ slug, chain }) => {
      let next: string | undefined;
      for (let page = 0; page < 4; page++) {
        const url =
          `https://api.opensea.io/api/v2/listings/collection/${slug}/all?limit=50` +
          (next ? `&next=${encodeURIComponent(next)}` : '');
        const listed = (await osGet(url, key, diag)) as {
          listings?: OsOrder[];
          next?: string;
        } | null;
        for (const listing of listed?.listings || []) {
          if (diag) diag.rawCount += 1;
          const row = rowFromOrder(listing, chain);
          if (row) {
            upsert(map, row);
            if (diag) diag.mappedCount += 1;
          }
        }
        next = listed?.next;
        if (!next) break;
      }
      const bySlug = (await osGet(
        `https://api.opensea.io/api/v2/orders/${chain}/seaport/listings?collection_slug=${slug}&limit=50`,
        key,
        diag,
      )) as { orders?: OsOrder[] } | null;
      for (const order of bySlug?.orders || []) {
        if (diag) diag.rawCount += 1;
        const row = rowFromOrder(order, chain);
        if (row) {
          upsert(map, row);
          if (diag) diag.mappedCount += 1;
        }
      }
    }),
  );
}

async function postRaster(key: string, body: string, diag?: SourceDiag): Promise<Response> {
  const res = await fetch('https://api.raster.art/graphql', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': key,
    },
    body,
  });
  if (res.status !== 401 && res.status !== 403) {
    noteAuth(diag, res.ok ? 'key' : 'failed');
    return res;
  }
  const retry = await fetch('https://api.raster.art/graphql', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  });
  noteAuth(diag, retry.ok ? 'none' : 'failed');
  return retry;
}

async function fromRaster(key: string, map: Map<string, MarcheListing>, diag?: SourceDiag) {
  if (diag) diag.configured = Boolean(key);
  await Promise.all(
    RASTER_SLUGS.map(async (slug) => {
      let after: string | null = null;
      for (let page = 0; page < 24; page++) {
        const query = `
          query Listed($slug: String!, $after: String) {
            artworkBySlug(slug: $slug) {
              tokens(first: 80, after: $after) {
                pageInfo { hasNextPage endCursor }
                nodes {
                  tokenId
                  contractAddress
                  name
                  bestListing {
                    marketplaceId
                    unitPrice { amount currency decimals symbol }
                  }
                }
              }
            }
          }
        `;
        try {
          if (diag) diag.attempted = true;
          const res = await postRaster(key, JSON.stringify({ query, variables: { slug, after } }), diag);
          noteStatus(diag, res.status);
          if (!res.ok) {
            if (diag && !diag.errorName) diag.errorName = 'HttpError';
            return;
          }
          const body = (await res.json()) as {
            errors?: unknown;
            data?: {
              artworkBySlug?: {
                tokens?: {
                  pageInfo?: { hasNextPage?: boolean; endCursor?: string | null };
                  nodes?: {
                    tokenId?: string;
                    contractAddress?: string;
                    name?: string;
                    bestListing?: {
                      marketplaceId?: string;
                      unitPrice?: { amount?: string; currency?: string; decimals?: number; symbol?: string };
                    } | null;
                  }[];
                };
              } | null;
            };
          };
          if (body.errors) {
            if (diag && !diag.errorName) diag.errorName = 'GraphQLError';
            return;
          }
          const conn = body.data?.artworkBySlug?.tokens;
          if (!conn) return;
          for (const n of conn.nodes || []) {
            if (diag) diag.rawCount += 1;
            if (!n?.bestListing) continue;
            const col = findNikxContract(n.contractAddress);
            const tokenId = String(n.tokenId || '').trim();
            if (!col || !tokenId) continue;
            const unit = n.bestListing.unitPrice;
            const unitLabel =
              unit?.symbol && !unit.symbol.startsWith('0x')
                ? unit.symbol
                : 'ETH';
            const price = unit?.amount
              ? formatWei(unit.amount, unit.decimals ?? 18, unitLabel)
              : undefined;
            const chain = col.chain === 'base' ? 'base' : 'ethereum';
            upsert(map, {
              id: `${col.seriesId}-${tokenId}`,
              seriesId: col.seriesId,
              seriesLabel: col.label,
              tokenId,
              contract: col.address,
              chain,
              title: n.name || `${col.label} #${tokenId}`,
              price,
              href: itemHref(chain, col.address, tokenId),
              source: n.bestListing.marketplaceId === 'opensea' ? 'opensea' : 'raster',
            });
            if (diag) diag.mappedCount += 1;
          }
          if (!conn.pageInfo?.hasNextPage || !conn.pageInfo.endCursor) return;
          after = conn.pageInfo.endCursor;
        } catch (err) {
          if (diag && !diag.errorName) diag.errorName = err instanceof Error ? err.name : 'Error';
          return;
        }
      }
    }),
  );
}
