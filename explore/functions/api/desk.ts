/**
 * Marché desk.
 * POST /api/desk  { text, previousResponseId?, wallet? }
 * GET  /api/desk  artist atelier signature — private notes
 */

import { SERIES, getFragmentWorks, getWorksBySeries, type ExploreWork, type SeriesId } from '../../config/catalog';
import { getAfbSpecialEditions } from '../../lib/chainWorks';
import { readAtelierAuth, verifyArtistSig } from '../../lib/atelierAuth';
import { getEmbersWorks } from '../../lib/embersWorks';
import { KEYS, type Kv } from '../../lib/marketKv';
import { getWillItWorks } from '../../lib/willItWorks';

type Env = { GARDEN_EGG?: Kv; XAI_API_KEY?: string };

type Listing = {
  id: string;
  seriesId: string;
  tokenId: string;
  title: string;
  price?: string;
  source: 'opensea' | 'raster' | 'explore';
  buyOpen?: boolean;
};

type BookWork = {
  id: string;
  title: string;
  seriesId: string;
  series: string;
  tokenId?: number;
  tokenIds?: number[];
  piece?: number;
};

type Note = {
  id: string;
  at: string;
  wallet?: string;
  works: { id: string; title: string; series: string }[];
  amount?: string;
  message: string;
};

type OutputItem = {
  type?: string;
  name?: string;
  arguments?: string;
  call_id?: string;
  content?: { text?: string }[];
};
type ModelOut = { id?: string; output_text?: string; output?: OutputItem[] };

const NOTES_KEY = 'desk:notes:v1';
const MODEL = 'grok-4.7';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Atelier-Address, X-Atelier-Signature',
  'Cache-Control': 'no-store',
};

const INSTRUCTIONS = [
  'You are the desk on the Nikxname Marché.',
  'You are not the artist. Do not invent a price, promise a hold, or ask anyone to sign.',
  'Answer only from tool results. If a work is not in a tool result, say you cannot find it.',
  'One work: call lookup_work. If they want that work, call open_ask with the id lookup returned.',
  'Two or more works: call leave_note with every id. Do not call open_ask.',
  'A figure or a message for Nicholas is leave_note. Say it was left with Nicholas only when the tool returns saved.',
  'Payment is wherever the tool says: the Marché, OpenSea, or Raster. One or two short sentences. No greeting.',
].join(' ');

const TOOLS = [
  {
    type: 'function',
    name: 'lookup_work',
    description: 'Find one Nikxname work in the live Marché book. Returns whether it is listed, the price, and where payment happens.',
    parameters: {
      type: 'object',
      properties: { query: { type: 'string', description: 'Title, series, or token the collector named' } },
      required: ['query'],
    },
  },
  {
    type: 'function',
    name: 'open_ask',
    description: 'Open the existing Marché ask for one work. The wallet still signs. Never use this for two or more works.',
    parameters: {
      type: 'object',
      properties: { workId: { type: 'string', description: 'id from lookup_work' } },
      required: ['workId'],
    },
  },
  {
    type: 'function',
    name: 'leave_note',
    description: 'Leave a private note for Nicholas. Use this for a figure, a message, or a request for two or more works.',
    parameters: {
      type: 'object',
      properties: {
        workIds: { type: 'array', items: { type: 'string' }, description: 'ids from lookup_work' },
        amount: { type: 'string', description: 'Figure they named, if any. Not a price.' },
        message: { type: 'string', description: 'What they asked, in their words' },
      },
      required: ['workIds', 'message'],
    },
  },
];

let bookCache: BookWork[] | null = null;

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS },
  });
}

function norm(value: string | undefined): string {
  return (value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function book(): BookWork[] {
  if (bookCache) return bookCache;
  const rows: BookWork[] = [];
  for (const series of SERIES) {
    if (series.id === 'market') continue;
    const works: ExploreWork[] =
      series.id === 'a-familiar-burn'
        ? [...getAfbSpecialEditions(), ...getFragmentWorks(), ...getEmbersWorks(), ...getWillItWorks()]
        : getWorksBySeries(series.id as SeriesId);
    for (const work of works) {
      rows.push({
        id: work.id,
        title: work.title,
        seriesId: work.seriesId,
        series: series.label,
        tokenId: work.tokenId,
        tokenIds: work.tokenIds,
        piece: work.pieceNumber,
      });
    }
  }
  bookCache = rows;
  return rows;
}

function listingsFor(work: BookWork, rows: Listing[]): Listing[] {
  return rows.filter((row) => {
    if (row.seriesId !== work.seriesId) return false;
    if (row.id === work.id) return true;
    if (work.tokenId != null && row.tokenId === String(work.tokenId)) return true;
    return (work.tokenIds || []).some((id) => row.tokenId === String(id));
  });
}

function floorOf(rows: Listing[]): Listing | undefined {
  if (!rows.length) return undefined;
  return rows.reduce((best, row) => {
    const a = parseFloat(row.price || '');
    const b = parseFloat(best.price || '');
    if (!Number.isFinite(a)) return best;
    if (!Number.isFinite(b)) return row;
    return a < b ? row : best;
  });
}

function payOf(work: BookWork, rows: Listing[]) {
  const hit = floorOf(listingsFor(work, rows));
  if (!hit) return { listed: false, pay: 'not listed' };
  const pay =
    hit.source === 'explore'
      ? hit.buyOpen
        ? 'Marché'
        : 'Marché, payment closed'
      : hit.source === 'raster'
        ? 'Raster'
        : 'OpenSea';
  return { listed: true, price: hit.price || '', pay };
}

function scoreWork(work: BookWork, query: string): number {
  const title = norm(work.title);
  const q = norm(query);
  if (!q || !title) return 0;
  if (title === q) return 100;
  if (title.includes(q)) return 80;
  const fragment = q.match(/fragment\s*0*(\d+)/);
  if (fragment && (title === `fragment ${fragment[1]}` || work.piece === Number(fragment[1]))) return 90;
  if (work.tokenId != null && (q === String(work.tokenId) || q.endsWith(` ${work.tokenId}`))) return 55;
  const parts = q.split(' ').filter((part) => part.length > 2);
  const hits = parts.filter((part) => title.includes(part) || norm(work.series).includes(part)).length;
  if (parts.length && hits === parts.length) return 40 + hits;
  return hits * 8;
}

function findWorks(query: string): BookWork[] {
  return book()
    .map((work) => ({ work, score: scoreWork(work, query) }))
    .filter((row) => row.score >= 16)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((row) => row.work);
}

function byId(id: string): BookWork | undefined {
  const key = id.trim();
  return book().find((work) => work.id === key);
}

async function liveListings(kv: Kv | undefined, request: Request): Promise<Listing[]> {
  if (kv) {
    try {
      const raw = await kv.get(KEYS.marche);
      if (raw) {
        const cached = JSON.parse(raw) as { listings?: Listing[] };
        if (cached.listings?.length) return cached.listings;
      }
    } catch {
      /* read the live book */
    }
  }
  try {
    const res = await fetch(new URL('/api/marche', request.url), { headers: { Accept: 'application/json' } });
    if (!res.ok) return [];
    const data = (await res.json()) as { listings?: Listing[] };
    return data.listings || [];
  } catch {
    return [];
  }
}

async function readNotes(kv: Kv | undefined): Promise<Note[]> {
  if (!kv) return [];
  try {
    const raw = await kv.get(NOTES_KEY);
    const notes = raw ? (JSON.parse(raw) as Note[]) : [];
    return Array.isArray(notes) ? notes : [];
  } catch {
    return [];
  }
}

function clip(value: unknown, max: number): string {
  return String(value || '')
    .replace(/[\u0000-\u001f]/g, ' ')
    .trim()
    .slice(0, max);
}

function amountOf(value: unknown): string | undefined {
  const amount = clip(value, 16);
  return /^\d+(\.\d{1,4})?$/.test(amount) ? amount : undefined;
}

function walletOf(value: unknown): string | undefined {
  const wallet = String(value || '').trim().toLowerCase();
  return /^0x[a-f0-9]{40}$/.test(wallet) ? wallet : undefined;
}

async function allow(kv: Kv | undefined, request: Request): Promise<boolean> {
  if (!kv) return true;
  const ip = request.headers.get('cf-connecting-ip') || 'anon';
  const key = `desk:rate:${ip}`;
  const now = Date.now();
  let count = 0;
  let until = now + 3_600_000;
  try {
    const raw = await kv.get(key);
    if (raw) {
      const row = JSON.parse(raw) as { n?: number; until?: number };
      if (row.until && row.until > now) {
        count = row.n || 0;
        until = row.until;
      }
    }
  } catch {
    count = 0;
  }
  if (count >= 20) return false;
  await kv.put(key, JSON.stringify({ n: count + 1, until }), {
    expirationTtl: Math.max(60, Math.ceil((until - now) / 1000)),
  });
  return true;
}

async function model(key: string, body: Record<string, unknown>): Promise<ModelOut> {
  const res = await fetch('https://api.x.ai/v1/responses', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(25_000),
  });
  const text = await res.text();
  if (text.length > 200_000) throw new Error('desk');
  const data = JSON.parse(text) as ModelOut & { error?: { message?: string } };
  if (!res.ok) throw new Error(data.error?.message || 'desk');
  return data;
}

function replyText(data: ModelOut): string {
  if (data.output_text?.trim()) return data.output_text.trim();
  for (const item of data.output || []) {
    if (item.type !== 'message') continue;
    const text = (item.content || []).map((part) => part.text || '').join('').trim();
    if (text) return text;
  }
  return '';
}

function parseArgs(raw: string | undefined): Record<string, unknown> {
  try {
    const value = JSON.parse(raw || '{}') as unknown;
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export const onRequestOptions = async () => new Response(null, { status: 204, headers: CORS });

export const onRequestGet = async (context: { request: Request; env: Env }) => {
  const { address, signature } = readAtelierAuth(context.request);
  const artist = await verifyArtistSig(address, signature);
  if (!artist) return json({ ok: false, error: 'unauthorized' }, 401);
  return json({ ok: true, notes: await readNotes(context.env.GARDEN_EGG) });
};

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  const kv = context.env.GARDEN_EGG;
  if (!(await allow(kv, context.request))) {
    return json({ ok: false, reply: 'The desk is quiet just now.' }, 429);
  }

  let body: { text?: string; previousResponseId?: string; wallet?: string; kind?: string; subject?: string };
  try {
    body = (await context.request.json()) as typeof body;
  } catch {
    return json({ ok: false, reply: 'The desk is quiet just now.' }, 400);
  }

  if (body.kind === 'patron') {
    const subject = clip(body.subject, 160);
    if (subject.length < 2) return json({ ok: false, reply: 'A subject is enough.' }, 400);
    if (!kv) return json({ ok: false, reply: 'The desk is quiet just now.' }, 503);
    const note: Note = {
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      works: [{ id: 'burnout', title: 'Burnout', series: 'Side Notes by Nikxname' }],
      message: subject,
    };
    const notes = [note, ...(await readNotes(kv))].slice(0, 80);
    await kv.put(NOTES_KEY, JSON.stringify(notes));
    return json({ ok: true, href: '/atelier' });
  }

  const key = context.env.XAI_API_KEY;
  if (!key) return json({ ok: false, reply: 'The desk is quiet just now.' }, 503);
  const text = clip(body.text, 400);
  if (text.length < 2) return json({ ok: false, reply: 'Name a work, or leave a note.' }, 400);
  const previous = /^[A-Za-z0-9_-]{8,128}$/.test(body.previousResponseId || '')
    ? body.previousResponseId
    : undefined;
  const wallet = walletOf(body.wallet);
  const listings = await liveListings(kv, context.request);
  const side = { openId: '', noted: false, multi: false };

  const run = async (name: string, args: Record<string, unknown>, multi: boolean) => {
    if (name === 'lookup_work') {
      const found = findWorks(clip(args.query, 80));
      return {
        matches: found.map((work) => ({
          workId: work.id,
          title: work.title,
          series: work.series,
          ...payOf(work, listings),
        })),
      };
    }
    if (name === 'open_ask') {
      if (multi || side.multi) return { opened: false, error: 'More than one work stays a note.' };
      const work = byId(clip(args.workId, 80));
      if (!work) return { opened: false, error: 'Unknown work.' };
      side.openId = work.id;
      return { opened: true, title: work.title, ...payOf(work, listings) };
    }
    if (name === 'leave_note') {
      const ids = Array.isArray(args.workIds) ? args.workIds.map((id) => clip(id, 80)).filter(Boolean) : [];
      const works = ids.map((id) => byId(id)).filter((work): work is BookWork => Boolean(work)).slice(0, 8);
      const message = clip(args.message, 600);
      if (!works.length || message.length < 2) return { saved: false, error: 'Name the work and the note.' };
      if (!kv) return { saved: false, error: 'The note was not kept.' };
      const note: Note = {
        id: crypto.randomUUID(),
        at: new Date().toISOString(),
        wallet,
        works: works.map((work) => ({ id: work.id, title: work.title, series: work.series })),
        amount: amountOf(args.amount),
        message,
      };
      const notes = [note, ...(await readNotes(kv))].slice(0, 80);
      await kv.put(NOTES_KEY, JSON.stringify(notes));
      side.noted = true;
      if (works.length > 1) {
        side.multi = true;
        side.openId = '';
      }
      return { saved: true };
    }
    return { error: 'Unknown tool.' };
  };

  try {
    const ask = (input: unknown, prior?: string) =>
      model(key, {
        model: MODEL,
        instructions: INSTRUCTIONS,
        input,
        tools: TOOLS,
        previous_response_id: prior,
        parallel_tool_calls: false,
      });
    let response: ModelOut;
    try {
      response = await ask([{ role: 'user', content: text }], previous);
    } catch (err) {
      if (!previous) throw err;
      response = await ask([{ role: 'user', content: text }]);
    }

    for (let step = 0; step < 3; step++) {
      const calls = (response.output || []).filter((item) => item.type === 'function_call' && item.call_id);
      if (!calls.length) break;
      const parsed = calls.map((call) => ({ call, args: parseArgs(call.arguments) }));
      const multi = parsed.some((row) => {
        const ids = row.args.workIds;
        return row.call.name === 'leave_note' && Array.isArray(ids) && ids.length > 1;
      });
      const outputs = [];
      for (const row of parsed) {
        const result = await run(row.call.name || '', row.args, multi);
        outputs.push({
          type: 'function_call_output',
          call_id: row.call.call_id,
          output: JSON.stringify(result),
        });
      }
      response = await ask(outputs, response.id);
    }

    let reply = clip(replyText(response), 500);
    if (!reply) reply = side.noted ? 'Left with Nicholas.' : 'The desk is quiet just now.';
    if (side.noted && !/left with nicholas/i.test(reply)) reply = `${reply} Left with Nicholas.`;
    return json({
      ok: true,
      reply,
      openId: side.openId || undefined,
      noted: side.noted,
      previousResponseId: response.id,
    });
  } catch {
    return json({ ok: false, reply: 'The desk is quiet just now.' }, 502);
  }
};
