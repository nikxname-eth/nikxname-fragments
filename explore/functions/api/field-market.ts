/**
 * GET  /api/field-market
 * POST /api/field-market  { seen: true }
 *
 * The Field door must already match. Anything else is an empty 404.
 * Reads the studio desk, filled studio asks, and OpenSea. It does not write,
 * sign, accept, cancel, or settle a market order.
 */

import { isFieldRequest } from '../_fieldGate';
import { ARTIST_MINT_WALLET } from '../../lib/collectors';
import { KEYS, readFlags, readIndex, readOrder, type Kv } from '../../lib/marketKv';
import type { StoredOrder } from '../../lib/marketTypes';
import { publicClientFor } from '../../lib/seaport/client';
import { onRequestGet as readDesk } from './market/desk';

type Egg = Kv & {
  get(key: string, options?: { cacheTtl?: number }): Promise<string | null>;
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
  list?(options?: { prefix?: string; cursor?: string; limit?: number }): Promise<{
    keys: { name: string }[];
    list_complete: boolean;
    cursor?: string;
  }>;
};

type Env = { GARDEN_EGG?: Egg; FIELD_KEY?: string; OPENSEA_API_KEY?: string; RASTER_API_KEY?: string };

type Item = {
  id: string;
  kind: 'sale' | 'offer';
  source: 'marche' | 'opensea';
  workId: string;
  title: string;
  thumb: string;
  chain: string;
  contract: string;
  tokenId: string;
  price: string;
  currency: string;
  wallet: string;
  at: string;
  href: string;
};

type Work = {
  id: string;
  title: string;
  contract: string;
  tokenId: string;
  chain: string;
  coverUrl: string;
  offerCount: number;
};

const HEADS = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
};

const SEEN_KEY = 'field-market-seen';
const CACHE_KEY = 'field-market-feed-2';
const DAY = 24 * 60 * 60 * 1000;
const WINDOW = 30 * DAY;
const STUDIO = ARTIST_MINT_WALLET.toLowerCase();

function hidden(): Response {
  return new Response(null, {
    status: 404,
    headers: {
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow, noarchive',
    },
  });
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: HEADS });
}

function isStudio(addr: string | undefined): boolean {
  return (addr || '').trim().toLowerCase() === STUDIO;
}

function addrOf(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (value && typeof value === 'object' && 'address' in value) {
    const address = (value as { address?: unknown }).address;
    return typeof address === 'string' ? address.trim() : '';
  }
  return '';
}

function chainOf(value: unknown): 'ethereum' | 'base' | '' {
  const chain = String(value || '').toLowerCase();
  if (chain === 'ethereum' || chain === 'eth' || chain === '1') return 'ethereum';
  if (chain === 'base' || chain === '8453') return 'base';
  return '';
}

function isoFrom(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const ms = value > 10_000_000_000 ? value : value * 1000;
    return new Date(ms).toISOString();
  }
  if (typeof value === 'string' && value) {
    if (/^\d+$/.test(value)) return isoFrom(Number(value));
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  }
  return '';
}

function priceBody(value: unknown, decimals = 18): string {
  const raw = typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
  if (!/^\d+$/.test(raw)) return '';
  const digits = raw.replace(/^0+/, '') || '0';
  if (digits === '0') return '';
  const places = Number.isFinite(decimals) && decimals > 0 ? Math.floor(decimals) : 0;
  const whole = digits.length > places ? digits.slice(0, digits.length - places) : '0';
  const frac = (digits.length > places ? digits.slice(digits.length - places) : digits.padStart(places, '0')).replace(
    /0+$/,
    '',
  );
  const shown = frac.slice(0, whole === '0' ? 4 : 3);
  return shown ? `${whole}.${shown}` : whole;
}

function itemHref(chain: string, contract: string, tokenId: string): string {
  return `https://opensea.io/item/${chain}/${contract}/${tokenId}`;
}

function workKey(contract: string, tokenId: string): string {
  return `${contract.trim().toLowerCase()}:${tokenId}`;
}

function sameToken(a: string, b: string): boolean {
  if (a === b) return true;
  try {
    return BigInt(a) === BigInt(b);
  } catch {
    return false;
  }
}

function matchWork(works: Work[], contract: string, tokenId: string): Work | undefined {
  const key = workKey(contract, tokenId);
  return works.find((work) => workKey(work.contract, work.tokenId) === key || (
    work.contract.trim().toLowerCase() === contract.trim().toLowerCase() && sameToken(work.tokenId, tokenId)
  ));
}

function asWork(value: unknown): Work | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const contract = typeof row.contract === 'string' ? row.contract : '';
  const tokenId = row.tokenId == null ? '' : String(row.tokenId);
  if (!contract || !tokenId) return null;
  return {
    id: typeof row.id === 'string' && row.id ? row.id : `${contract}-${tokenId}`,
    title: typeof row.title === 'string' && row.title ? row.title : 'Work',
    contract,
    tokenId,
    chain: chainOf(row.chain) || 'ethereum',
    coverUrl: typeof row.coverUrl === 'string' ? row.coverUrl : '',
    offerCount: typeof row.offerCount === 'number' ? row.offerCount : Number(row.offerCount) || 0,
  };
}

function deskPayload(value: unknown): { works: Work[]; chainReady: string[] } | null {
  if (!value || typeof value !== 'object') return null;
  const wrapped = value as { payload?: unknown };
  const payload = wrapped.payload && typeof wrapped.payload === 'object' ? wrapped.payload : value;
  const body = payload as { ok?: boolean; works?: unknown; chainReady?: unknown };
  if (body.ok !== true || !Array.isArray(body.works)) return null;
  return {
    works: body.works.map(asWork).filter((work): work is Work => Boolean(work)),
    chainReady: Array.isArray(body.chainReady) ? body.chainReady.map(String) : [],
  };
}

async function loadDesk(env: Env, origin: string): Promise<{ ok: boolean; works: Work[]; chainReady: string[] }> {
  const kv = env.GARDEN_EGG;
  if (kv) {
    try {
      const raw = await kv.get(KEYS.desk, { cacheTtl: 0 });
      if (raw) {
        const parsed = deskPayload(JSON.parse(raw));
        if (parsed) return { ok: true, ...parsed };
      }
    } catch {
      /* The desk handler is the other read. */
    }
  }
  try {
    const res = await readDesk({
      request: new Request(new URL('/api/market/desk', origin).toString()),
      env,
    });
    if (!res.ok) return { ok: false, works: [], chainReady: [] };
    const parsed = deskPayload(await res.json());
    return parsed ? { ok: true, ...parsed } : { ok: false, works: [], chainReady: [] };
  } catch {
    return { ok: false, works: [], chainReady: [] };
  }
}

function putKeyed(map: Map<string, Item>, key: string, item: Item) {
  const prev = map.get(key);
  if (!prev) {
    map.set(key, item);
    return;
  }
  const primary = prev.source === 'marche' ? prev : item.source === 'marche' ? item : prev;
  const secondary = primary === prev ? item : prev;
  map.set(key, {
    ...primary,
    wallet: primary.wallet || secondary.wallet,
    title: primary.title && primary.title !== 'Work' ? primary.title : secondary.title || primary.title,
    thumb: primary.thumb || secondary.thumb,
    price: primary.price || secondary.price,
    currency: primary.currency || secondary.currency,
  });
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

async function addStudioOffers(kv: Egg, works: Work[], offers: Map<string, Item>) {
  const wanted = works.filter((work) => work.offerCount > 0);
  if (!wanted.length) return;
  const index = await readIndex(kv);
  const now = Math.floor(Date.now() / 1000);
  for (const work of wanted) {
    const refs = index.offers.filter((ref) => ref.workId === work.id);
    for (const ref of refs) {
      const order = await readOrder(kv, ref.orderHash);
      if (!order || order.kind !== 'offer' || order.status !== 'active') continue;
      if (isStudio(order.offerer)) continue;
      const params = order.parameters && typeof order.parameters === 'object'
        ? (order.parameters as { startTime?: string | number; endTime?: string | number })
        : {};
      const start = Number(params.startTime) || 0;
      const end = Number(params.endTime) || 0;
      if (end > 0 && end <= now) continue;
      if (start <= 0) continue;
      const chain = chainOf(order.chain) || chainOf(work.chain);
      if (!chain) continue;
      const hash = (order.orderHash || ref.orderHash || '').toLowerCase();
      if (!hash) continue;
      putKeyed(offers, hash, {
        id: `offer:${hash}`,
        kind: 'offer',
        source: 'marche',
        workId: work.id,
        title: work.title,
        thumb: work.coverUrl,
        chain,
        contract: order.contract || work.contract,
        tokenId: order.tokenId || work.tokenId,
        price: priceBody(order.priceWei, 18),
        currency: 'ETH',
        wallet: order.offerer || '',
        at: new Date(start * 1000).toISOString(),
        href: itemHref(chain, order.contract || work.contract, order.tokenId || work.tokenId),
      });
    }
  }
}

async function dateSale(order: StoredOrder, works: Work[]): Promise<Item | null> {
  const chain = chainOf(order.chain);
  const tx = (order.filledTx || '').toLowerCase();
  if (!chain || !tx.startsWith('0x')) return null;
  try {
    const client = publicClientFor(chain);
    const receipt = await withTimeout(
      client.getTransactionReceipt({ hash: tx as `0x${string}` }),
      8000,
    );
    if (receipt.status !== 'success') return null;
    const block = await withTimeout(client.getBlock({ blockNumber: receipt.blockNumber }), 8000);
    const stamp = Number(block.timestamp);
    if (!Number.isFinite(stamp) || stamp <= 0) return null;
    const work = matchWork(works, order.contract, order.tokenId);
    return {
      id: `sale:${tx}`,
      kind: 'sale',
      source: 'marche',
      workId: work?.id || order.workId || `${order.contract}-${order.tokenId}`,
      title: work?.title || 'Work',
      thumb: work?.coverUrl || '',
      chain,
      contract: order.contract,
      tokenId: order.tokenId,
      price: priceBody(order.priceWei, 18),
      currency: 'ETH',
      wallet: receipt.from || '',
      at: new Date(stamp * 1000).toISOString(),
      href: itemHref(chain, order.contract, order.tokenId),
    };
  } catch {
    return null;
  }
}

async function addStudioSales(kv: Egg, works: Work[], sales: Map<string, Item>) {
  if (!kv.list) return;
  const orders: StoredOrder[] = [];
  let cursor: string | undefined;
  let seen = 0;
  for (let page = 0; page < 4 && orders.length < 12 && seen < 200; page++) {
    const listed = await kv.list({ prefix: 'market:order:', cursor, limit: 50 });
    for (const key of listed.keys || []) {
      seen += 1;
      if (orders.length >= 12 || seen > 200) break;
      const raw = await kv.get(key.name, { cacheTtl: 0 });
      if (!raw) continue;
      let order: StoredOrder;
      try {
        order = JSON.parse(raw) as StoredOrder;
      } catch {
        continue;
      }
      if (order.kind !== 'listing' || order.status !== 'filled' || !order.filledTx) continue;
      if (!isStudio(order.offerer)) continue;
      orders.push(order);
    }
    if (listed.list_complete || !listed.cursor) break;
    cursor = listed.cursor;
  }
  let next = 0;
  const dated: Array<Item | null> = new Array(orders.length);
  async function worker() {
    while (next < orders.length) {
      const index = next++;
      dated[index] = await dateSale(orders[index], works);
    }
  }
  const workers = Math.min(4, orders.length);
  await Promise.all(Array.from({ length: workers }, () => worker()));
  for (const item of dated) {
    if (!item) continue;
    putKeyed(sales, item.id.slice('sale:'.length), item);
  }
}

async function osGet(url: string, key: string): Promise<unknown | null> {
  const res = await fetch(url, {
    headers: { accept: 'application/json', 'x-api-key': key },
  });
  if (!res.ok) return null;
  return res.json();
}

async function addOpenSeaSales(key: string, chains: Array<'ethereum' | 'base'>, works: Work[], sales: Map<string, Item>) {
  for (const chain of chains) {
    const url = `https://api.opensea.io/api/v2/events/accounts/${ARTIST_MINT_WALLET}?event_type=sale&chain=${chain}&limit=50`;
    const data = await osGet(url, key);
    if (!data || typeof data !== 'object') continue;
    const events = (data as { asset_events?: unknown[] }).asset_events;
    if (!Array.isArray(events)) continue;
    for (const raw of events) {
      if (!raw || typeof raw !== 'object') continue;
      const event = raw as {
        event_type?: string;
        event_timestamp?: unknown;
        transaction?: unknown;
        chain?: unknown;
        seller?: unknown;
        buyer?: unknown;
        payment?: { quantity?: unknown; decimals?: unknown; symbol?: unknown };
        nft?: {
          identifier?: unknown;
          contract?: unknown;
          name?: unknown;
          image_url?: unknown;
          display_image_url?: unknown;
        } | null;
      };
      if (event.event_type && event.event_type !== 'sale') continue;
      if (!isStudio(addrOf(event.seller))) continue;
      const tx = typeof event.transaction === 'string' ? event.transaction.trim().toLowerCase() : '';
      if (!tx.startsWith('0x')) continue;
      const contract = typeof event.nft?.contract === 'string' ? event.nft.contract : addrOf(event.nft?.contract);
      const tokenId = event.nft?.identifier == null ? '' : String(event.nft.identifier);
      const eventChain = chainOf(event.chain) || chain;
      if (!contract || !tokenId || !eventChain) continue;
      const at = isoFrom(event.event_timestamp);
      if (!at) continue;
      const work = matchWork(works, contract, tokenId);
      const decimals = Number(event.payment?.decimals);
      const image = typeof event.nft?.display_image_url === 'string'
        ? event.nft.display_image_url
        : typeof event.nft?.image_url === 'string'
          ? event.nft.image_url
          : '';
      const name = typeof event.nft?.name === 'string' ? event.nft.name : '';
      putKeyed(sales, tx, {
        id: `sale:${tx}`,
        kind: 'sale',
        source: 'opensea',
        workId: work?.id || `${contract}-${tokenId}`,
        title: work?.title || name || 'Work',
        thumb: work?.coverUrl || image,
        chain: eventChain,
        contract,
        tokenId,
        price: priceBody(event.payment?.quantity, Number.isFinite(decimals) ? decimals : 18),
        currency: typeof event.payment?.symbol === 'string' && event.payment.symbol ? event.payment.symbol : 'ETH',
        wallet: addrOf(event.buyer),
        at,
        href: itemHref(eventChain, contract, tokenId),
      });
    }
  }
}

function offerNft(raw: Record<string, unknown>): { contract: string; tokenId: string } | null {
  const asset = raw.asset && typeof raw.asset === 'object' ? (raw.asset as Record<string, unknown>) : null;
  const assetContract = asset ? addrOf(asset.contract) || (typeof asset.contract === 'string' ? asset.contract : '') : '';
  const assetId = asset && asset.identifier != null && asset.identifier !== '' ? String(asset.identifier) : '';
  if (assetContract && assetId) return { contract: assetContract, tokenId: assetId };
  const protocol = raw.protocol_data && typeof raw.protocol_data === 'object'
    ? (raw.protocol_data as { parameters?: { consideration?: unknown[] } }).parameters
    : undefined;
  const consideration = Array.isArray(protocol?.consideration) ? protocol.consideration : [];
  for (const entry of consideration) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as { itemType?: unknown; token?: unknown; identifierOrCriteria?: unknown };
    const kind = Number(item.itemType);
    const token = typeof item.token === 'string' ? item.token : '';
    const id = item.identifierOrCriteria == null ? '' : String(item.identifierOrCriteria);
    if ((kind === 2 || kind === 3) && token && id && id !== '0') return { contract: token, tokenId: id };
  }
  return null;
}

async function addOpenSeaOffers(key: string, works: Work[], offers: Map<string, Item>) {
  if (!works.length) return;
  let next = '';
  const now = Math.floor(Date.now() / 1000);
  for (let page = 0; page < 3; page++) {
    const url = new URL(`https://api.opensea.io/api/v2/account/${ARTIST_MINT_WALLET}/offers_received`);
    url.searchParams.set('limit', '50');
    if (next) url.searchParams.set('next', next);
    const data = await osGet(url.toString(), key);
    if (!data || typeof data !== 'object') break;
    const body = data as { offers?: unknown[]; next?: unknown };
    const list = Array.isArray(body.offers) ? body.offers : [];
    for (const raw of list) {
      if (!raw || typeof raw !== 'object') continue;
      const offer = raw as Record<string, unknown>;
      const status = typeof offer.status === 'string' ? offer.status.toUpperCase() : 'ACTIVE';
      if (status !== 'ACTIVE') continue;
      const protocol = offer.protocol_data && typeof offer.protocol_data === 'object'
        ? (offer.protocol_data as { parameters?: Record<string, unknown> }).parameters
        : undefined;
      const maker = typeof protocol?.offerer === 'string'
        ? protocol.offerer
        : addrOf(offer.maker);
      if (!maker || isStudio(maker)) continue;
      const end = Number(protocol?.endTime) || 0;
      if (end > 0 && end <= now) continue;
      const nft = offerNft(offer);
      if (!nft) continue;
      const work = matchWork(works, nft.contract, nft.tokenId);
      if (!work) continue;
      const hash = typeof offer.order_hash === 'string' ? offer.order_hash.trim().toLowerCase() : '';
      if (!hash) continue;
      const chain = chainOf(offer.chain) || chainOf(work.chain);
      if (!chain) continue;
      const at = isoFrom(offer.order_created_at) || (Number(protocol?.startTime) > 0
        ? new Date(Number(protocol?.startTime) * 1000).toISOString()
        : '');
      if (!at) continue;
      const price = offer.price && typeof offer.price === 'object' ? (offer.price as Record<string, unknown>) : {};
      const decimals = Number(price.decimals);
      putKeyed(offers, hash, {
        id: `offer:${hash}`,
        kind: 'offer',
        source: 'opensea',
        workId: work.id,
        title: work.title,
        thumb: work.coverUrl,
        chain,
        contract: work.contract,
        tokenId: work.tokenId,
        price: priceBody(price.value, Number.isFinite(decimals) ? decimals : 18),
        currency: typeof price.currency === 'string' && price.currency ? price.currency : 'ETH',
        wallet: maker,
        at,
        href: itemHref(chain, work.contract, work.tokenId),
      });
    }
    next = typeof body.next === 'string' ? body.next : '';
    if (!next) break;
  }
}

async function buildItems(env: Env, origin: string, openseaKey: string): Promise<{ items: Item[]; studio: boolean }> {
  const kv = env.GARDEN_EGG;
  const sales = new Map<string, Item>();
  const offers = new Map<string, Item>();
  let works: Work[] = [];
  let studio = false;
  let chains: Array<'ethereum' | 'base'> = ['ethereum'];
  try {
    const desk = await loadDesk(env, origin);
    works = desk.works;
    studio = desk.ok;
    const ready = desk.chainReady.length
      ? desk.chainReady
      : kv
        ? (await readFlags(kv)).chainReady
        : ['ethereum', 'base'];
    chains = ready.map(chainOf).includes('base') ? ['ethereum', 'base'] : ['ethereum'];
    if (kv && desk.ok) {
      try {
        await addStudioOffers(kv, works, offers);
      } catch {
        /* The desk list still stands. */
      }
      try {
        await addStudioSales(kv, works, sales);
      } catch {
        /* A sale with no readable time is left out. */
      }
    }
  } catch {
    studio = false;
  }
  if (openseaKey) {
    try {
      await addOpenSeaSales(openseaKey, chains, works, sales);
    } catch {
      /* On-site rows still return. */
    }
    try {
      await addOpenSeaOffers(openseaKey, works, offers);
    } catch {
      /* On-site rows still return. */
    }
  }
  const cutoff = Date.now() - WINDOW;
  const items = [...sales.values(), ...offers.values()]
    .filter((item) => {
      const at = Date.parse(item.at);
      return Number.isFinite(at) && at >= cutoff;
    })
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
    .slice(0, 50);
  return { items, studio };
}

async function readCached(kv: Egg): Promise<{ items: Item[]; studio: boolean } | null> {
  try {
    const raw = await kv.get(CACHE_KEY, { cacheTtl: 0 });
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { items?: unknown; studio?: unknown };
    if (!Array.isArray(parsed.items)) return null;
    const items = parsed.items.filter((item): item is Item => {
      if (!item || typeof item !== 'object') return false;
      const row = item as Item;
      return (row.kind === 'sale' || row.kind === 'offer') && (row.source === 'marche' || row.source === 'opensea');
    });
    return { items, studio: parsed.studio === true };
  } catch {
    return null;
  }
}

async function loadSeen(kv: Egg): Promise<{ ms: number; seeded: boolean }> {
  const now = Date.now();
  try {
    const raw = await kv.get(SEEN_KEY, { cacheTtl: 0 });
    if (raw) {
      const parsed = JSON.parse(raw) as { seenAt?: unknown };
      const ms = Date.parse(String(parsed.seenAt || ''));
      if (Number.isFinite(ms)) return { ms, seeded: false };
    }
  } catch {
    /* Seed below. */
  }
  await kv.put(SEEN_KEY, JSON.stringify({ seenAt: new Date(now).toISOString() }));
  return { ms: now, seeded: true };
}

export const onRequest = async (context: { request: Request; env: Env }) => {
  if (!isFieldRequest(context.request, context.env)) return hidden();
  const kv = context.env.GARDEN_EGG;
  const opensea = Boolean(context.env.OPENSEA_API_KEY);

  if (context.request.method === 'POST') {
    let body: { seen?: unknown } = {};
    try {
      body = (await context.request.json()) as { seen?: unknown };
    } catch {
      body = {};
    }
    if (body.seen !== true) return json({ ok: false }, 400);
    if (!kv) return json({ ok: false }, 503);
    try {
      await kv.put(SEEN_KEY, JSON.stringify({ seenAt: new Date().toISOString() }));
      return json({ ok: true });
    } catch {
      return json({ ok: false }, 503);
    }
  }

  if (context.request.method !== 'GET') return json({ ok: false }, 405);

  try {
    let built: { items: Item[]; studio: boolean } | null = kv ? await readCached(kv) : null;
    if (!built) {
      built = await buildItems(context.env, new URL(context.request.url).origin, context.env.OPENSEA_API_KEY || '');
      if (kv) {
        try {
          await kv.put(CACHE_KEY, JSON.stringify(built), { expirationTtl: 60 });
        } catch {
          /* A missed cache only means the next open reads again. */
        }
      }
    }
    let seeded = !kv;
    let seenMs = Date.now();
    if (kv) {
      try {
        const seen = await loadSeen(kv);
        seeded = seen.seeded;
        seenMs = seen.ms;
      } catch {
        seeded = true;
      }
    }
    const items = built.items.map((item) => ({
      ...item,
      isNew: !seeded && Date.parse(item.at) > seenMs,
    }));
    const newCount = items.reduce((count, item) => count + (item.isNew ? 1 : 0), 0);
    return json({
      ok: true,
      items,
      newCount,
      sources: { opensea, studio: built.studio },
    });
  } catch {
    return json({
      ok: true,
      items: [],
      newCount: 0,
      sources: { opensea, studio: false },
    });
  }
};
