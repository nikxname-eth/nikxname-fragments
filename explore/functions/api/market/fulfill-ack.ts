import { decodeEventLog } from 'viem';
import { findNikxContract } from '../../../lib/contracts';
import { addSoon, GARDEN_HOLD_PREFIX, holderOfTransfer, soonKey, type SoonHold } from '../../../lib/gardenSoon';
import { seaportAbi } from '../../../lib/seaport/abi';
import { SEAPORT_1_6 } from '../../../lib/seaport/constants';
import { parseComponents } from '../../../lib/seaport/codec';
import { getOrderStatus, publicClientFor } from '../../../lib/seaport/client';
import { fillBookUpdate, nftFromListing, nftFromOffer } from '../../../lib/seaport/validate';
import { bustCaches, casIndex, dropRef, readIndex, readOrder, writeOrder, type Kv } from '../../../lib/marketKv';

type Env = { GARDEN_EGG?: Kv };

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store',
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS },
  });
}

export const onRequestOptions = async () => new Response(null, { status: 204, headers: CORS });

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  const kv = context.env.GARDEN_EGG;
  if (!kv) return json({ ok: false, error: 'unavailable' }, 503);
  let body: { orderHash?: string; txHash?: string };
  try {
    body = (await context.request.json()) as typeof body;
  } catch {
    return json({ ok: false, error: 'invalid_json' }, 400);
  }
  const order = await readOrder(kv, String(body.orderHash || ''));
  if (!order) return json({ ok: false, error: 'missing' }, 404);
  if (order.status === 'filled') return json({ ok: true, already: true });
  const txHash = String(body.txHash || '') as `0x${string}`;
  if (!txHash.startsWith('0x')) return json({ ok: false, error: 'tx' }, 400);

  const client = publicClientFor(order.chain);
  const receipt = await client.getTransactionReceipt({ hash: txHash });
  if (receipt.status !== 'success') return json({ ok: false, error: 'reverted' }, 409);

  const status = await getOrderStatus(order.chain, order.orderHash);
  let filledLog = false;
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== SEAPORT_1_6.toLowerCase()) continue;
    try {
      const parsed = decodeEventLog({
        abi: seaportAbi,
        data: log.data,
        topics: log.topics as [`0x${string}`, ...`0x${string}`[]],
      });
      if (parsed.eventName === 'OrderFulfilled') {
        const hash = String((parsed.args as { orderHash?: string }).orderHash || '');
        if (hash.toLowerCase() === order.orderHash.toLowerCase()) filledLog = true;
      }
    } catch {
      /* not this event */
    }
  }
  let offerAmount = 1n;
  try {
    const components = parseComponents(order.parameters);
    const nft = order.kind === 'listing' ? nftFromListing(components) : nftFromOffer(components);
    if (nft?.qty && nft.qty > 0n) offerAmount = nft.qty;
  } catch {
    return json({ ok: false, error: 'components' }, 400);
  }
  const decision = fillBookUpdate({
    filledLog,
    totalFilled: status.totalFilled,
    offerAmount,
    cancelled: status.isCancelled,
  });
  if (decision === 'reject') return json({ ok: false, error: 'not_filled' }, 409);
  if (decision === 'keep') return json({ ok: true, partial: true });

  if (order.kind === 'listing') {
    const prior = await readIndex(kv);
    const title = prior.listings.find(
      (ref) => ref.orderHash.toLowerCase() === order.orderHash.toLowerCase(),
    )?.title;
    await rememberHolder(kv, order, receipt, title);
  }

  order.status = 'filled';
  order.filledTx = txHash;
  await writeOrder(kv, order);
  await casIndex(kv, (idx) => {
    idx.listings = dropRef(idx.listings, order.orderHash);
    idx.offers = dropRef(idx.offers, order.orderHash);
    if (order.kind === 'listing') {
      idx.offers = idx.offers.filter((r) => r.workId !== order.workId);
    }
    return idx;
  });
  if (order.kind === 'listing') {
    const index = await readIndex(kv);
    for (const ref of index.offers.filter((r) => r.workId === order.workId)) {
      const o = await readOrder(kv, ref.orderHash);
      if (o && o.status === 'active') {
        o.status = 'invalid';
        await writeOrder(kv, o);
      }
    }
  }
  await bustCaches(kv);
  return json({ ok: true, orderHash: order.orderHash, txHash });
};

async function rememberHolder(
  kv: Kv,
  order: { contract: string; tokenId: string; seriesId: string; chain: string },
  receipt: { from: string; logs: { address: string; topics: string[]; data: string }[] },
  title?: string,
) {
  const col = findNikxContract(order.contract);
  const holder =
    holderOfTransfer(receipt.logs, order.contract, order.tokenId) ||
    receipt.from.toLowerCase();
  if (!/^0x[a-f0-9]{40}$/.test(holder)) return;
  const next: SoonHold = {
    seriesId: col?.seriesId || order.seriesId,
    collection: col?.label || order.seriesId,
    contract: (col?.address || order.contract).toLowerCase(),
    chain: col?.chain || order.chain,
    tokenId: order.tokenId,
    name: title || `${col?.label || 'Work'} #${order.tokenId}`,
    at: Date.now(),
  };
  let current: SoonHold[] = [];
  try {
    const raw = await kv.get(soonKey(holder));
    if (raw) current = JSON.parse(raw) as SoonHold[];
  } catch {
    current = [];
  }
  await kv.put(soonKey(holder), JSON.stringify(addSoon(current, next)), {
    expirationTtl: 60 * 60 * 6,
  });
  try {
    await kv.delete?.(GARDEN_HOLD_PREFIX + holder);
  } catch {
    /* the next garden read still mixes the new piece in */
  }
}
