/**
 * POST /api/print-request
 * A signed request to print one still. Each send is its own key.
 */

import { verifyMessage } from 'viem';
import { findNikxContract } from '../../lib/contracts';
import {
  buildPrintMessage,
  cleanContact,
  cleanNote,
  isPrintEligible,
  isPrintRoomWallet,
  printWorkTitle,
  shortWallet,
} from '../../lib/printRoom';

type Kv = {
  get(key: string, options?: { cacheTtl?: number }): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
};

type Env = {
  GARDEN_EGG?: Kv;
  RESEND_API_KEY?: string;
  PRINT_NOTIFY_TO?: string;
  PRINT_NOTIFY_FROM?: string;
};

type PrintRecord = {
  address: string;
  contract: string;
  tokenId: string;
  workTitle: string;
  note: string;
  contactType: 'email' | 'x';
  contact: string;
  issuedAt: string;
  receivedAt: string;
  status: 'pending';
};

const HEADS = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow',
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: HEADS });
}

function fail(error: string, status: number) {
  return json({ ok: false, error }, status);
}

function hexAddr(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim().toLowerCase();
  return /^0x[a-f0-9]{40}$/.test(text) ? text : null;
}

function canonicalTokenId(raw: unknown): string | null {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  const text = String(raw).trim();
  if (!/^[0-9]+$/.test(text)) return null;
  try {
    const n = BigInt(text);
    if (n < 0n || n > BigInt(Number.MAX_SAFE_INTEGER)) return null;
    if (n.toString() !== text) return null;
    return text;
  } catch {
    return null;
  }
}

function cleanIssuedAt(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(text)) return null;
  const at = Date.parse(text);
  if (!Number.isFinite(at)) return null;
  return text;
}

function cleanNonce(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text)) return null;
  return text;
}

function hexSig(raw: unknown): `0x${string}` | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!/^0x[0-9a-fA-F]{130}$/.test(text)) return null;
  return text as `0x${string}`;
}

function tokenIdStr(id: string | number | undefined | null): string | null {
  if (id == null || id === '') return null;
  try {
    return BigInt(id).toString();
  } catch {
    return null;
  }
}

async function holdsNow(
  address: string,
  contract: string,
  tokenId: string,
  standard: 'erc721' | 'erc1155',
  chain: 'ethereum' | 'base',
): Promise<boolean> {
  const network = chain === 'base' ? 'base-mainnet' : 'eth-mainnet';
  const want = BigInt(tokenId);
  let pageKey: string | undefined;
  for (let i = 0; i < 20; i++) {
    const params = new URLSearchParams({
      owner: address,
      withMetadata: 'false',
      pageSize: '100',
    });
    params.append('contractAddresses[]', contract);
    if (pageKey) params.set('pageKey', pageKey);
    const url = `https://${network}.g.alchemy.com/nft/v3/demo/getNFTsForOwner?${params}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('alchemy');
    const body = (await res.json()) as {
      pageKey?: string;
      ownedNfts?: { tokenId?: string; balance?: string | number; tokenBalance?: string | number }[];
    };
    for (const nft of body.ownedNfts || []) {
      const id = tokenIdStr(nft.tokenId);
      if (!id || BigInt(id) !== want) continue;
      if (standard === 'erc1155') {
        const qty = Number(nft.balance ?? nft.tokenBalance ?? 0) || 0;
        return qty >= 1;
      }
      return true;
    }
    pageKey = body.pageKey || undefined;
    if (!pageKey) break;
  }
  return false;
}

export async function backupPrintEmail(env: Env, record: PrintRecord): Promise<void> {
  const key = env.RESEND_API_KEY;
  const to = env.PRINT_NOTIFY_TO;
  const from = env.PRINT_NOTIFY_FROM;
  if (!key || !to || !from) {
    console.log('print email: skipped');
    return;
  }
  try {
    const subject = `Print request: ${record.workTitle}`.replace(/[\r\n]+/g, ' ');
    const text = [
      record.workTitle,
      `${record.contract}:${record.tokenId}`,
      shortWallet(record.address),
      `${record.contactType}: ${record.contact}`,
      record.note,
      record.receivedAt,
    ].join('\n');
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from, to, subject, text }),
    });
    if (!res.ok) {
      console.log(`print email: failed ${res.status}`);
      return;
    }
    console.log('print email: sent');
  } catch {
    console.log('print email: failed 0');
  }
}

export const onRequest = async (context: {
  request: Request;
  env: Env;
  waitUntil?: (promise: Promise<unknown>) => void;
}) => {
  if (context.request.method !== 'POST') return fail('method', 405);
  const kv = context.env.GARDEN_EGG;
  if (!kv) return fail('unavailable', 503);

  let body: Record<string, unknown>;
  try {
    const parsed = await context.request.json();
    if (!parsed || typeof parsed !== 'object') return fail('The request is not valid.', 400);
    body = parsed as Record<string, unknown>;
  } catch {
    return fail('The request is not valid.', 400);
  }

  const address = hexAddr(body.address);
  const contract = hexAddr(body.contract);
  const tokenId = canonicalTokenId(body.tokenId);
  const issuedAt = cleanIssuedAt(body.issuedAt);
  const nonce = cleanNonce(body.nonce);
  const signature = hexSig(body.signature);
  const note = cleanNote(body.note);
  const contact = cleanContact(body.contactType, body.contact);
  if (!address || !contract || !tokenId || !issuedAt || !nonce || !signature || note == null || !contact) {
    return fail('The request is not valid.', 400);
  }

  const at = Date.parse(issuedAt);
  const now = Date.now();
  if (at < now - 10 * 60 * 1000 || at > now + 2 * 60 * 1000) {
    return fail('That request has expired.', 400);
  }

  const message = buildPrintMessage(address, contract, tokenId, issuedAt, nonce);
  let signed = false;
  try {
    signed = await verifyMessage({
      address: address as `0x${string}`,
      message,
      signature,
    });
  } catch {
    signed = false;
  }
  if (!signed) return fail('The signature did not match.', 401);
  if (!isPrintRoomWallet(address)) return fail('Not available.', 403);
  if (!isPrintEligible(contract, tokenId)) return fail("This work can't be printed.", 400);

  const printedKey = `print-printed:${contract}:${tokenId}`;
  const printed = await kv.get(printedKey, { cacheTtl: 0 });
  if (printed) return fail('This work has already been printed.', 400);

  const nonceKey = `print-nonce:${nonce}`;
  const seen = await kv.get(nonceKey, { cacheTtl: 0 });
  if (seen) return fail('That request was already sent.', 400);
  await kv.put(nonceKey, '1', { expirationTtl: 900 });

  const col = findNikxContract(contract);
  if (!col) return fail("This work can't be printed.", 400);
  let held = false;
  try {
    held = await holdsNow(address, contract, tokenId, col.standard, col.chain);
  } catch {
    return fail('The holding could not be read.', 503);
  }
  if (!held) return fail('This work is no longer in this wallet.', 400);

  const receivedAt = new Date().toISOString();
  const record: PrintRecord = {
    address,
    contract,
    tokenId,
    workTitle: printWorkTitle(contract, tokenId),
    note,
    contactType: contact.contactType,
    contact: contact.contact,
    issuedAt,
    receivedAt,
    status: 'pending',
  };
  const key = `print-request:${contract}:${tokenId}:${issuedAt}:${nonce}`;
  const prior = await kv.get(key, { cacheTtl: 0 });
  if (prior) return fail('That request was already sent.', 400);
  await kv.put(key, JSON.stringify(record));

  const job = backupPrintEmail(context.env, record);
  if (typeof context.waitUntil === 'function') context.waitUntil(job);

  return json({ ok: true });
};
