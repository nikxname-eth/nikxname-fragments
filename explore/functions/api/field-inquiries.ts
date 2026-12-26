/**
 * GET  /api/field-inquiries
 * POST /api/field-inquiries  { seen: true }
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

type Env = {
  GARDEN_EGG?: Kv;
  FIELD_KEY?: string;
  RESEND_API_KEY?: string;
  PRINT_NOTIFY_FROM?: string;
  PRINT_NOTIFY_TO?: string;
  INQUIRY_NOTIFY_TO?: string;
};

type Item = {
  id: string;
  name: string;
  email: string;
  subject: string;
  note: string;
  createdAt: string;
  isNew: boolean;
};

const SEEN_KEY = 'inquiry-seen';

function notifyConfigured(env: Env): boolean {
  const to = env.INQUIRY_NOTIFY_TO || env.PRINT_NOTIFY_TO || '';
  return Boolean(env.RESEND_API_KEY && env.PRINT_NOTIFY_FROM && to);
}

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

function textOf(raw: unknown): string {
  return typeof raw === 'string' ? raw : '';
}

export const onRequest = async (context: { request: Request; env: Env }) => {
  if (!isFieldRequest(context.request, context.env)) return hidden();
  const kv = context.env.GARDEN_EGG;
  const configured = notifyConfigured(context.env);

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
  if (!kv) return json({ ok: true, items: [], newCount: 0, notifyConfigured: configured });

  try {
    const names: string[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 5; page++) {
      const listed = await kv.list({ prefix: 'inquiry:', cursor });
      for (const key of listed.keys || []) {
        if (key.name.startsWith('inquiry:')) names.push(key.name);
      }
      if (listed.list_complete || !listed.cursor) break;
      cursor = listed.cursor;
    }

    let seenMs = Number.NaN;
    try {
      const raw = await kv.get(SEEN_KEY, { cacheTtl: 0 });
      if (raw) {
        const parsed = JSON.parse(raw) as { seenAt?: unknown };
        const ms = Date.parse(String(parsed.seenAt || ''));
        if (Number.isFinite(ms)) seenMs = ms;
      }
    } catch {
      seenMs = Number.NaN;
    }

    const items: Item[] = [];
    for (const id of names) {
      let raw: string | null = null;
      try {
        raw = await kv.get(id, { cacheTtl: 0 });
      } catch {
        continue;
      }
      if (!raw) continue;
      try {
        const value = JSON.parse(raw) as Record<string, unknown>;
        const createdAt = textOf(value.createdAt);
        const at = Date.parse(createdAt);
        if (!Number.isFinite(at)) continue;
        items.push({
          id,
          name: textOf(value.name),
          email: textOf(value.email),
          subject: textOf(value.subject),
          note: textOf(value.note),
          createdAt,
          isNew: !Number.isFinite(seenMs) || at > seenMs,
        });
      } catch {
        continue;
      }
    }
    items.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
    const page = items.slice(0, 50);
    const newCount = page.filter((item) => item.isNew).length;
    return json({ ok: true, items: page, newCount, notifyConfigured: configured });
  } catch {
    return json({ ok: true, items: [], newCount: 0, notifyConfigured: configured });
  }
};
