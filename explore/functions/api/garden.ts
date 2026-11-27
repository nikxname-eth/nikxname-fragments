/**
 * GET /api/garden?wallet=0x…
 * Holdings across the Nikxname contracts in NIKX_CONTRACTS.
 *
 * A listing is not a transfer — listed works stay in the garden until they
 * sell. Raster `tokensOwned` (newest first) + Alchemy `totalCount` on the registered
 * contracts is the cheap pulse: polls skip a full walk unless a mint/sale
 * actually moved a token. Full walk is Alchemy (paginated, ETH + Base) union
 * Raster names/previews. Raster key: Pages secret RASTER_API_KEY.
 */

import { isLocked } from '../_afterglow-lock';
import { NIKX_CONTRACTS } from '../../lib/contracts';
import { freshSoon, GARDEN_HOLD_PREFIX, soonKey, type SoonHold } from '../../lib/gardenSoon';

type Kv = {
  get(key: string, options?: { cacheTtl?: number }): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
};

type Env = { RASTER_API_KEY?: string; GARDEN_EGG?: Kv; AFTERGLOW_NOW?: string };

const HOLD_PREFIX = GARDEN_HOLD_PREFIX;
const HOLD_TTL = 60;

const CONTRACTS = NIKX_CONTRACTS;

const BY_ADDR = new Map(CONTRACTS.map((c) => [c.address.toLowerCase(), c]));

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Cache-Control': 'no-store',
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS },
  });
}

function normalizeWallet(w: string | null): string | null {
  if (!w) return null;
  const t = w.trim().toLowerCase();
  return /^0x[a-f0-9]{40}$/.test(t) ? t : null;
}

function tokenIdStr(id: string | number | undefined | null): string | null {
  if (id == null || id === '') return null;
  try {
    return String(BigInt(id));
  } catch {
    return String(id);
  }
}

function tokenKey(contract: string, tokenId: string) {
  return `${contract.toLowerCase()}:${tokenId}`;
}

/** Garden thumbs use the still — `700-anim.gif` 403s on some Raster hashes. */
function rasterPreview(hash: string | null | undefined): string | undefined {
  if (!hash || hash.length < 8) return undefined;
  return `https://bits.raster.art/${hash.slice(0, 4)}/${hash}/700.avif`;
}

type GardenToken = {
  seriesId: string;
  collection: string;
  contract: string;
  chain: string;
  tokenId: string;
  name: string;
  quantity: number;
  previewUrl?: string;
  contentUrl?: string;
};

export const onRequestOptions = async () =>
  new Response(null, { status: 204, headers: CORS });

type GardenPayload = {
  ok: true;
  wallet: string;
  source: string;
  total: number;
  beds: { seriesId: string; label: string; tokens: GardenToken[] }[];
};

type HoldCache = { pulse: string; payload: GardenPayload; at: number };

export const onRequestGet = async (context: {
  request: Request;
  env: Env;
  waitUntil: (promise: Promise<unknown>) => void;
}): Promise<Response> => {
  const wallet = normalizeWallet(new URL(context.request.url).searchParams.get('wallet'));
  if (!wallet) return json({ ok: false, error: 'invalid_wallet' }, 400);

  const kv = context.env.GARDEN_EGG;
  const cacheKey = HOLD_PREFIX + wallet;
  let cached: HoldCache | null = null;
  if (kv) {
    try {
      const raw = await kv.get(cacheKey, { cacheTtl: 30 });
      if (raw) cached = JSON.parse(raw) as HoldCache;
    } catch {
      cached = null;
    }
  }

  const rasterKey = context.env.RASTER_API_KEY;
  let pulse: string | null = null;
  const soon = kv ? await readSoon(kv, wallet) : [];

  if (cached?.payload?.ok) {
    pulse = await holdingsPulse(wallet, rasterKey);
    if (pulse === cached.pulse) {
      const mixed = mixSoon({ ...cached.payload, source: `${cached.payload.source}+cache` }, soon);
      return json(presentGarden(mixed, context.env));
    }
  }

  const [rasterResult, alchemyResult] = await Promise.allSettled([
    rasterKey ? fetchRasterHoldings(wallet, rasterKey) : Promise.resolve([] as GardenToken[]),
    fetchAlchemyHoldings(wallet),
  ]);

  const raster = rasterResult.status === 'fulfilled' ? rasterResult.value : [];
  const alchemy = alchemyResult.status === 'fulfilled' ? alchemyResult.value : [];

  if (!raster.length && !alchemy.length && !soon.length) {
    return json({ ok: false, error: 'lookup_failed', wallet }, 502);
  }

  const tokens = mergeHoldings(alchemy, raster);
  const source =
    alchemyResult.status === 'fulfilled' && rasterResult.status === 'fulfilled'
      ? 'alchemy+raster'
      : alchemyResult.status === 'fulfilled'
        ? 'alchemy'
        : 'raster';

  const payload: GardenPayload = {
    ok: true,
    wallet,
    source,
    total: tokens.length,
    beds: CONTRACTS.map((c) => ({
      seriesId: c.seriesId,
      label: c.label,
      tokens: tokens
        .filter((t) => t.seriesId === c.seriesId)
        .sort((a, b) => Number(a.tokenId) - Number(b.tokenId)),
    })).filter((b) => b.tokens.length > 0),
  };

  if (kv) {
    const write = (async () => {
      const p = pulse ?? (await holdingsPulse(wallet, rasterKey));
      await kv.put(
        cacheKey,
        JSON.stringify({ pulse: p, payload, at: Date.now() } satisfies HoldCache),
        { expirationTtl: HOLD_TTL },
      );
    })();
    if (typeof context.waitUntil === 'function') context.waitUntil(write);
    else await write;
  }

  return json(presentGarden(mixSoon(payload, soon), context.env));
}

/** The stored payload stays complete. Token 2 leaves only the response, and only while locked. */
function presentGarden(payload: GardenPayload, env: Env): GardenPayload {
  if (!isLocked(env)) return payload;
  let removed = 0;
  const beds = payload.beds
    .map((bed) => {
      if (bed.seriesId !== 'side-notes') return bed;
      const tokens = bed.tokens.filter((token) => {
        if (token.tokenId !== '2') return true;
        removed += 1;
        return false;
      });
      return { ...bed, tokens };
    })
    .filter((bed) => bed.tokens.length > 0);
  if (!removed) return payload;
  return { ...payload, total: Math.max(0, payload.total - removed), beds };
}

async function readSoon(kv: Kv, wallet: string): Promise<SoonHold[]> {
  try {
    const raw = await kv.get(soonKey(wallet));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SoonHold[];
    return Array.isArray(parsed) ? freshSoon(parsed) : [];
  } catch {
    return [];
  }
}

function mixSoon(payload: GardenPayload, soon: SoonHold[]): GardenPayload {
  const live = new Set<string>();
  for (const bed of payload.beds) {
    for (const token of bed.tokens) live.add(tokenKey(token.contract, token.tokenId));
  }
  const extra = soon.filter((row) => !live.has(tokenKey(row.contract, row.tokenId)));
  if (!extra.length) return payload;
  const beds = CONTRACTS.map((c) => {
    const existing = payload.beds.find((bed) => bed.seriesId === c.seriesId);
    const added = extra
      .filter((row) => row.seriesId === c.seriesId)
      .map((row) => ({
        seriesId: row.seriesId,
        collection: row.collection || c.label,
        contract: row.contract,
        chain: row.chain || c.chain,
        tokenId: row.tokenId,
        name: row.name || `${c.label} #${row.tokenId}`,
        quantity: 1,
      }));
    const tokens = [...(existing?.tokens || []), ...added].sort(
      (a, b) => Number(a.tokenId) - Number(b.tokenId),
    );
    return { seriesId: c.seriesId, label: c.label, tokens };
  }).filter((bed) => bed.tokens.length > 0);
  return {
    ...payload,
    source: payload.source.includes('soon') ? payload.source : `${payload.source}+soon`,
    total: beds.reduce((sum, bed) => sum + bed.tokens.length, 0),
    beds,
  };
}

function mergeHoldings(alchemy: GardenToken[], raster: GardenToken[]): GardenToken[] {
  const map = new Map<string, GardenToken>();
  for (const t of alchemy) map.set(tokenKey(t.contract, t.tokenId), { ...t });
  for (const t of raster) {
    const k = tokenKey(t.contract, t.tokenId);
    const existing = map.get(k);
    if (!existing) {
      map.set(k, { ...t });
      continue;
    }
    map.set(k, {
      ...existing,
      name: t.name || existing.name,
      quantity: t.quantity || existing.quantity,
      previewUrl: t.previewUrl || existing.previewUrl,
      contentUrl: t.contentUrl || existing.contentUrl,
    });
  }
  return [...map.values()];
}

async function fetchRasterHoldings(wallet: string, apiKey: string): Promise<GardenToken[]> {
  const query = `
    query Garden($address: String!, $after: String) {
      address(address: $address) {
        tokensOwned(first: 80, after: $after) {
          pageInfo { hasNextPage endCursor }
          nodes {
            quantity
            token {
              name
              tokenId
              contractAddress
              media { previewHash previewType contentUrl }
            }
          }
        }
      }
    }
  `;

  const out: GardenToken[] = [];
  let after: string | null = null;
  // Newest-first, mixed with other collections. Whales need ~14+ pages
  // (Geoff) so Alchemy-missed tokens still get picked up by the union.
  for (let page = 0; page < 20; page++) {
    const res = await fetch('https://api.raster.art/graphql', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Api-Key ${apiKey}`,
      },
      body: JSON.stringify({ query, variables: { address: wallet, after } }),
    });
    if (!res.ok) throw new Error(`raster ${res.status}`);
    const body = (await res.json()) as {
      data?: {
        address?: {
          tokensOwned?: {
            pageInfo?: { hasNextPage?: boolean; endCursor?: string };
            nodes?: {
              quantity?: string | number;
              token?: {
                name?: string;
                tokenId?: string;
                contractAddress?: string;
                media?: {
                  previewHash?: string;
                  previewType?: string;
                  contentUrl?: string;
                };
              };
            }[];
          };
        };
      };
    };
    const conn = body.data?.address?.tokensOwned;
    for (const node of conn?.nodes || []) {
      const tok = node.token;
      if (!tok) continue;
      const col = findByAddr(tok.contractAddress);
      const tokenId = tokenIdStr(tok.tokenId);
      if (!col || !tokenId) continue;
      out.push({
        seriesId: col.seriesId,
        collection: col.label,
        contract: col.address,
        chain: col.chain,
        tokenId,
        name: tok.name || `${col.label} #${tokenId}`,
        quantity: Number(node.quantity) || 1,
        previewUrl: rasterPreview(tok.media?.previewHash),
        contentUrl: tok.media?.contentUrl,
      });
    }
    if (!conn?.pageInfo?.hasNextPage) break;
    after = conn.pageInfo.endCursor || null;
    if (!after) break;
  }
  return out;
}

function findByAddr(address: string | undefined) {
  if (!address) return undefined;
  return BY_ADDR.get(address.toLowerCase());
}

/** Cheap ownership cursor: listings do not change this; sales and mints do. */
export async function holdingsPulse(wallet: string, rasterKey: string | undefined): Promise<string> {
  const eth = CONTRACTS.filter((c) => c.chain === 'ethereum').map((c) => c.address);
  const base = CONTRACTS.filter((c) => c.chain === 'base').map((c) => c.address);
  const [ethCount, baseCount, rasterHead] = await Promise.all([
    alchemyTotalCount('eth-mainnet', wallet, eth),
    alchemyTotalCount('base-mainnet', wallet, base),
    rasterKey ? rasterNewestNikx(wallet, rasterKey) : Promise.resolve(''),
  ]);
  return `e${ethCount}|b${baseCount}|${rasterHead}`;
}

async function rasterNewestNikx(wallet: string, apiKey: string): Promise<string> {
  const query = `
    query Pulse($address: String!) {
      address(address: $address) {
        tokensOwned(first: 16) {
          nodes {
            quantity
            lastAcquiredAt
            token { tokenId contractAddress }
          }
        }
      }
    }
  `;
  try {
    const res = await fetch('https://api.raster.art/graphql', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Api-Key ${apiKey}`,
      },
      body: JSON.stringify({ query, variables: { address: wallet } }),
    });
    if (!res.ok) return '';
    const body = (await res.json()) as {
      data?: {
        address?: {
          tokensOwned?: {
            nodes?: {
              quantity?: string | number;
              lastAcquiredAt?: string;
              token?: { tokenId?: string; contractAddress?: string };
            }[];
          };
        };
      };
    };
    const parts: string[] = [];
    for (const node of body.data?.address?.tokensOwned?.nodes || []) {
      const col = findByAddr(node.token?.contractAddress);
      const tokenId = tokenIdStr(node.token?.tokenId);
      if (!col || !tokenId) continue;
      parts.push(
        `${col.address}:${tokenId}:${Number(node.quantity) || 1}:${node.lastAcquiredAt || ''}`,
      );
    }
    return parts.join(',');
  } catch {
    return '';
  }
}

async function alchemyTotalCount(
  network: 'eth-mainnet' | 'base-mainnet',
  wallet: string,
  contracts: string[],
): Promise<number> {
  if (!contracts.length) return 0;
  const params = new URLSearchParams({
    owner: wallet,
    withMetadata: 'false',
    pageSize: '1',
  });
  for (const a of contracts) params.append('contractAddresses[]', a);
  const url = `https://${network}.g.alchemy.com/nft/v3/demo/getNFTsForOwner?${params}`;
  try {
    const res = await fetch(url);
    if (!res.ok) return -1;
    const body = (await res.json()) as { totalCount?: number };
    return Number(body.totalCount) || 0;
  } catch {
    return -1;
  }
}

async function fetchAlchemyHoldings(wallet: string): Promise<GardenToken[]> {
  const eth = CONTRACTS.filter((c) => c.chain === 'ethereum').map((c) => c.address);
  const base = CONTRACTS.filter((c) => c.chain === 'base').map((c) => c.address);
  const [ethNfts, baseNfts] = await Promise.all([
    alchemyPages('eth-mainnet', wallet, eth),
    alchemyPages('base-mainnet', wallet, base),
  ]);
  return [...ethNfts, ...baseNfts];
}

async function alchemyPages(
  network: 'eth-mainnet' | 'base-mainnet',
  wallet: string,
  contracts: string[],
): Promise<GardenToken[]> {
  if (!contracts.length) return [];
  const out: GardenToken[] = [];
  let pageKey: string | undefined;
  for (let i = 0; i < 20; i++) {
    const params = new URLSearchParams({
      owner: wallet,
      withMetadata: 'true',
      pageSize: '100',
    });
    for (const a of contracts) params.append('contractAddresses[]', a);
    if (pageKey) params.set('pageKey', pageKey);
    const url = `https://${network}.g.alchemy.com/nft/v3/demo/getNFTsForOwner?${params}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`alchemy ${res.status}`);
    const body = (await res.json()) as {
      pageKey?: string;
      ownedNfts?: {
        tokenId?: string;
        name?: string;
        balance?: string | number;
        tokenBalance?: string | number;
        contractAddress?: string;
        contract?: { address?: string };
        image?: { cachedUrl?: string; originalUrl?: string; pngUrl?: string };
        raw?: { metadata?: { image?: string; name?: string } };
      }[];
    };
    for (const nft of body.ownedNfts || []) {
      const col = findByAddr(nft.contract?.address || nft.contractAddress);
      const tokenId = tokenIdStr(nft.tokenId);
      if (!col || !tokenId) continue;
      const qty = Number(nft.balance ?? nft.tokenBalance ?? 1) || 1;
      const preview =
        nft.image?.cachedUrl ||
        nft.image?.pngUrl ||
        nft.image?.originalUrl ||
        nft.raw?.metadata?.image;
      out.push({
        seriesId: col.seriesId,
        collection: col.label,
        contract: col.address,
        chain: col.chain,
        tokenId,
        name: nft.name || nft.raw?.metadata?.name || `${col.label} #${tokenId}`,
        quantity: qty,
        previewUrl: preview && !preview.startsWith('ipfs://') ? preview : undefined,
      });
    }
    pageKey = body.pageKey || undefined;
    if (!pageKey) break;
  }
  return out;
}
