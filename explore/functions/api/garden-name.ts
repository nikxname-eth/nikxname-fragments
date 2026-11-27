/**
 * GET  /api/garden-name?wallet=0x…
 * POST /api/garden-name  { address, signature, name }
 *
 * The collector names their own garden. The signature covers the name.
 */

import { verifyMessage } from 'viem';
import { seedAtelierRows } from '../../lib/collectors';
import { cleanGardenName, gardenNameMessage, gardenSlug } from '../../lib/gardenName';

type Kv = {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
  delete?(key: string): Promise<void>;
};

const ATELIER_KEY = 'atelier:collectors:v1';
const WALL_KEYS = ['collectors:wall:v5', 'collectors:wall:v6'];

type Env = { GARDEN_EGG?: Kv };

const PREFIX = 'garden:name:';
const SLUG_PREFIX = 'garden:slug:';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store',
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS },
  });
}

function normalizeWallet(w: string | null | undefined): `0x${string}` | null {
  if (!w) return null;
  const t = w.trim().toLowerCase();
  return /^0x[a-f0-9]{40}$/.test(t) ? (t as `0x${string}`) : null;
}

export const onRequestOptions = async () => new Response(null, { status: 204, headers: CORS });

function slugParam(raw: string | null): string | null {
  const slug = String(raw || '').trim().toLowerCase();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  if (slug === 'walls' || /^0x[a-f0-9]{40}$/.test(slug)) return null;
  return slug;
}

async function readSlugWallet(kv: Kv, slug: string): Promise<`0x${string}` | null> {
  try {
    return normalizeWallet(await kv.get(SLUG_PREFIX + slug));
  } catch {
    return null;
  }
}

async function dropSlug(kv: Kv, slug: string) {
  if (!slug) return;
  try {
    await kv.delete?.(SLUG_PREFIX + slug);
  } catch {
    /* Pages KV may lack delete */
  }
  try {
    await kv.put(SLUG_PREFIX + slug, '');
  } catch {
    /* a blank slug is unread */
  }
}

export const onRequestGet = async (context: { request: Request; env: Env }) => {
  const url = new URL(context.request.url);
  const slug = slugParam(url.searchParams.get('slug'));
  const wallet = normalizeWallet(url.searchParams.get('wallet'));
  const kv = context.env.GARDEN_EGG;
  if (slug) {
    if (!kv) return json({ ok: false, error: 'missing' }, 404);
    const owner = await readSlugWallet(kv, slug);
    if (!owner) return json({ ok: false, error: 'missing' }, 404);
    const name = (await kv.get(PREFIX + owner)) || '';
    return json({ ok: true, wallet: owner, name, slug });
  }
  if (!wallet) return json({ ok: false, error: 'invalid_wallet' }, 400);
  if (!kv) return json({ ok: true, name: '', slug: '' });
  try {
    const name = (await kv.get(PREFIX + wallet)) || '';
    const slug = gardenSlug(name);
    if (!slug) return json({ ok: true, name, slug: '' });
    const holder = await readSlugWallet(kv, slug);
    if (holder && holder !== wallet) return json({ ok: true, name, slug: '' });
    if (!holder) await kv.put(SLUG_PREFIX + slug, wallet);
    return json({ ok: true, name, slug });
  } catch {
    return json({ ok: true, name: '', slug: '' });
  }
};

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  const kv = context.env.GARDEN_EGG;
  if (!kv) return json({ ok: false, error: 'unavailable' }, 503);
  let body: { address?: string; signature?: string; name?: string };
  try {
    body = (await context.request.json()) as typeof body;
  } catch {
    return json({ ok: false, error: 'invalid_json' }, 400);
  }
  const wallet = normalizeWallet(body.address);
  const signature = String(body.signature || '');
  const name = cleanGardenName(body.name);
  if (!wallet || !signature.startsWith('0x')) return json({ ok: false, error: 'unauthorized' }, 401);
  if (name == null) return json({ ok: false, error: 'name' }, 400);
  try {
    const ok = await verifyMessage({
      address: wallet,
      message: gardenNameMessage(wallet, name),
      signature: signature as `0x${string}`,
    });
    if (!ok) return json({ ok: false, error: 'unauthorized' }, 401);
  } catch {
    return json({ ok: false, error: 'unauthorized' }, 401);
  }
  const previous = (await kv.get(PREFIX + wallet)) || '';
  const previousSlug = gardenSlug(previous);
  const slug = gardenSlug(name);
  if (!name) {
    await dropSlug(kv, previousSlug);
    try {
      await kv.delete?.(PREFIX + wallet);
      await kv.put(PREFIX + wallet, '');
    } catch {
      /* a blank name is the same as no name */
    }
    await dropWall(kv);
    return json({ ok: true, name: '', slug: '' });
  }
  if (slug) {
    const holder = await readSlugWallet(kv, slug);
    if (holder && holder !== wallet) {
      if (previousSlug && previousSlug !== slug) await dropSlug(kv, previousSlug);
      await kv.put(PREFIX + wallet, name);
      await reflectInAtelier(kv, wallet, name);
      await dropWall(kv);
      return json({ ok: true, name, slug: '' });
    }
  }
  if (previousSlug && previousSlug !== slug) await dropSlug(kv, previousSlug);
  await kv.put(PREFIX + wallet, name);
  if (slug) await kv.put(SLUG_PREFIX + slug, wallet);
  await reflectInAtelier(kv, wallet, name);
  await dropWall(kv);
  return json({ ok: true, name, slug });
};

async function dropWall(kv: Kv) {
  for (const key of WALL_KEYS) {
    try {
      await kv.delete?.(key);
    } catch {
      /* an unread cache rebuilds */
    }
    try {
      await kv.put(key, '');
    } catch {
      /* the next read rebuilds */
    }
  }
}

async function reflectInAtelier(kv: Kv, wallet: `0x${string}`, name: string) {
  let rows: Record<string, unknown>[] = [];
  try {
    const raw = await kv.get(ATELIER_KEY);
    const parsed = raw ? (JSON.parse(raw) as { rows?: Record<string, unknown>[] }) : null;
    if (Array.isArray(parsed?.rows) && parsed.rows.length) rows = parsed.rows;
  } catch {
    rows = [];
  }
  if (!rows.length) rows = seedAtelierRows().map((row) => ({ ...row }));
  const index = rows.findIndex((row) => String(row.address || '').toLowerCase() === wallet);
  if (index >= 0) {
    rows[index] = { ...rows[index], name };
  } else {
    rows.push({
      id: wallet.slice(2, 10),
      address: wallet,
      name,
      title: '',
      kicker: '',
      lead: '',
      admin: false,
      enabled: true,
      notes: '',
      ens: '',
    });
  }
  await kv.put(
    ATELIER_KEY,
    JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), rows }),
  );
}
