/**
 * POST /api/inquiry
 * A public note. Stored for the Field mailbox. The address is never returned.
 */

type Kv = {
  get(key: string, options?: { cacheTtl?: number }): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
};

type Env = {
  GARDEN_EGG?: Kv;
  RESEND_API_KEY?: string;
  PRINT_NOTIFY_FROM?: string;
  PRINT_NOTIFY_TO?: string;
  INQUIRY_NOTIFY_TO?: string;
};

type InquiryRecord = {
  name: string;
  email: string;
  subject: string;
  note: string;
  createdAt: string;
};

const CHECK = 'Please check the required fields.';
const WAIT = 'Please wait a moment before sending again.';
const LATER = 'Could not send just now.. please try again later.';
const MAX_BODY = 16 * 1024;

const HEADS = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow',
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: HEADS });
}

function hidden(): Response {
  return new Response(null, {
    status: 404,
    headers: {
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
}

function fail(error: string, status: number) {
  return json({ ok: false, error }, status);
}

function line(raw: unknown, max: number): string | null {
  if (typeof raw !== 'string' && raw != null) return null;
  const text = String(raw ?? '').replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (text.length > max) return null;
  return text;
}

function noteText(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (text.length < 1 || text.length > 4000) return null;
  return text;
}

function emailOk(value: string): boolean {
  return value.length >= 3 && value.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function recipient(env: Env): string {
  return env.INQUIRY_NOTIFY_TO || env.PRINT_NOTIFY_TO || '';
}

function notifyReady(env: Env): boolean {
  return Boolean(env.RESEND_API_KEY && env.PRINT_NOTIFY_FROM && recipient(env));
}

function hexOf(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, '0');
  return hex;
}

async function rateKey(request: Request): Promise<string> {
  const ip = request.headers.get('CF-Connecting-IP') || '';
  const day = new Date().toISOString().slice(0, 10);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${ip}\n${day}`));
  return `inquiry-rl:${hexOf(new Uint8Array(digest)).slice(0, 32)}`;
}

async function ping(env: Env, record: InquiryRecord): Promise<void> {
  const key = env.RESEND_API_KEY;
  const from = env.PRINT_NOTIFY_FROM;
  const to = recipient(env);
  if (!notifyReady(env) || !key || !from || !to) {
    console.log('inquiry email: skipped');
    return;
  }
  try {
    const subject = (record.subject ? `Inquiry · ${record.name} · ${record.subject}` : `Inquiry · ${record.name}`).replace(
      /[\r\n]+/g,
      ' ',
    );
    const text = [record.name, record.email, record.subject, record.note, record.createdAt].join('\n');
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to,
        subject,
        text,
        reply_to: record.email,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      console.log(`inquiry email: failed ${res.status}`);
      return;
    }
    console.log('inquiry email: sent');
  } catch {
    console.log('inquiry email: failed 0');
  }
}

export const onRequest = async (context: {
  request: Request;
  env: Env;
  waitUntil?: (promise: Promise<unknown>) => void;
}) => {
  if (context.request.method !== 'POST') return hidden();
  const kv = context.env.GARDEN_EGG;
  if (!kv) return fail(LATER, 500);

  const claimed = Number(context.request.headers.get('content-length') || 0);
  if (Number.isFinite(claimed) && claimed > MAX_BODY) return fail(CHECK, 400);

  let text = '';
  try {
    text = await context.request.text();
  } catch {
    return fail(CHECK, 400);
  }
  if (text.length > MAX_BODY) return fail(CHECK, 400);

  let body: Record<string, unknown>;
  try {
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fail(CHECK, 400);
    body = parsed as Record<string, unknown>;
  } catch {
    return fail(CHECK, 400);
  }

  const website = body.website;
  if (typeof website === 'string' ? website.trim() !== '' : website != null) return json({ ok: true });

  const elapsed = body.elapsedMs;
  if (typeof elapsed !== 'number' || !Number.isFinite(elapsed) || elapsed < 2500) return json({ ok: true });

  let count = 0;
  let rl = '';
  try {
    rl = await rateKey(context.request);
  } catch {
    console.log('inquiry save: failed hash');
    return fail(LATER, 500);
  }
  try {
    const raw = await kv.get(rl);
    count = raw ? Number(raw) : 0;
    if (!Number.isFinite(count) || count < 0) count = 0;
  } catch {
    console.log('inquiry save: failed rate');
    return fail(LATER, 500);
  }
  if (count >= 5) return fail(WAIT, 429);

  const name = line(body.name, 120);
  const email = line(body.email, 200);
  const subject = line(body.subject, 200);
  const note = noteText(body.note);
  if (!name || name.length < 1 || !email || !emailOk(email) || subject == null || !note) return fail(CHECK, 400);

  const createdAt = new Date().toISOString();
  const record: InquiryRecord = { name, email, subject, note, createdAt };
  let stored = false;
  try {
    for (let attempt = 0; attempt < 4 && !stored; attempt++) {
      const bytes = new Uint8Array(6);
      crypto.getRandomValues(bytes);
      const id = hexOf(bytes);
      const key = `inquiry:${createdAt}:${id}`;
      const existing = await kv.get(key);
      if (existing) continue;
      await kv.put(key, JSON.stringify(record));
      stored = true;
    }
  } catch {
    console.log('inquiry save: failed store');
    return fail(LATER, 500);
  }
  if (!stored) return fail(LATER, 500);

  try {
    await kv.put(rl, String(count + 1), { expirationTtl: 3600 });
  } catch {
    /* The note is already saved. */
  }

  const task = ping(context.env, record);
  if (typeof context.waitUntil === 'function') context.waitUntil(task);
  else void task;
  return json({ ok: true });
};
