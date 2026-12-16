/**
 * GET  /api/print-inbox
 * POST /api/print-inbox  { key, status }
 *
 * The Field door must already match. Anything else is an empty 404.
 */

import { isFieldRequest } from '../_fieldGate';

type Kv = {
  get(key: string, options?: { cacheTtl?: number }): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
  list(options?: { prefix?: string; cursor?: string }): Promise<{
    keys: { name: string }[];
    list_complete: boolean;
    cursor?: string;
  }>;
};

type Env = { GARDEN_EGG?: Kv; FIELD_KEY?: string };

const STATUSES = new Set(['new', 'read', 'replied', 'declined', 'printed']);

const HEADS = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
};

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

async function listRequestKeys(kv: Kv): Promise<string[]> {
  const names: string[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 40; i++) {
    const page = await kv.list({ prefix: 'print-request:', cursor });
    for (const key of page.keys || []) names.push(key.name);
    if (page.list_complete || !page.cursor) break;
    cursor = page.cursor;
  }
  return names;
}

export const onRequest = async (context: { request: Request; env: Env }) => {
  if (!isFieldRequest(context.request, context.env)) return hidden();

  const kv = context.env.GARDEN_EGG;
  if (!kv) return json({ ok: false, error: 'unavailable' }, 503);

  if (context.request.method === 'GET') {
    try {
      const names = await listRequestKeys(kv);
      const requests: Record<string, unknown>[] = [];
      for (const key of names) {
        const raw = await kv.get(key, { cacheTtl: 0 });
        if (!raw) continue;
        try {
          const value = JSON.parse(raw) as Record<string, unknown>;
          if (!value || typeof value !== 'object') continue;
          requests.push({ key, ...value });
        } catch {
          continue;
        }
      }
      requests.sort((a, b) => String(b.receivedAt || '').localeCompare(String(a.receivedAt || '')));
      return json({ ok: true, requests });
    } catch {
      return json({ ok: false, error: 'unavailable' }, 503);
    }
  }

  if (context.request.method !== 'POST') return json({ ok: false, error: 'method' }, 405);

  let body: { key?: unknown; status?: unknown };
  try {
    body = (await context.request.json()) as typeof body;
  } catch {
    return json({ ok: false, error: 'The request is not valid.' }, 400);
  }
  const key = typeof body.key === 'string' ? body.key.trim() : '';
  const status = typeof body.status === 'string' ? body.status : '';
  if (!key.startsWith('print-request:') || key.length > 300 || /[\r\n\0]/.test(key) || !STATUSES.has(status)) {
    return json({ ok: false, error: 'The request is not valid.' }, 400);
  }

  const raw = await kv.get(key, { cacheTtl: 0 });
  if (!raw) return json({ ok: false, error: 'The request is not valid.' }, 400);
  let value: Record<string, unknown>;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return json({ ok: false, error: 'The request is not valid.' }, 400);
    value = parsed;
  } catch {
    return json({ ok: false, error: 'The request is not valid.' }, 400);
  }

  const statusAt = new Date().toISOString();
  if (status === 'printed') {
    const contract = typeof value.contract === 'string' ? value.contract.trim().toLowerCase() : '';
    const tokenId = typeof value.tokenId === 'string' || typeof value.tokenId === 'number' ? String(value.tokenId).trim() : '';
    if (/^0x[a-f0-9]{40}$/.test(contract) && /^[0-9]+$/.test(tokenId)) {
      const printedKey = `print-printed:${contract}:${tokenId}`;
      const already = await kv.get(printedKey, { cacheTtl: 0 });
      if (!already) {
        await kv.put(printedKey, JSON.stringify({ printedAt: statusAt, requestKey: key }));
      }
    }
  }
  value.status = status;
  value.statusAt = statusAt;
  await kv.put(key, JSON.stringify(value));
  return json({ ok: true, status });
};
