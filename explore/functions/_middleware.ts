/**
 * Collection hosts (afamiliarburn.nikxart.xyz, …) serve the same Pages
 * project. Rewrite `/` and `/slug` onto `/a-familiar-burn/…`.
 */

import { gardenSlug } from '../lib/gardenName';
import { lockedRelease } from '../lib/release';
import {
  gardenCardAlt,
  gardenShareCopy,
  gardenShareHtml,
  gardenShareSegment,
  isShareBot,
  loadGardenShareCard,
} from '../lib/gardenCard';

type FieldEnv = {
  FIELD_KEY?: string;
  AFTERGLOW_NOW?: string;
  GARDEN_EGG?: { get(key: string): Promise<string | null> };
};

function clock(env?: FieldEnv): number {
  const raw = env?.AFTERGLOW_NOW;
  if (!raw) return Date.now();
  const at = Date.parse(raw);
  return Number.isFinite(at) ? at : Date.now();
}

/** Obscured private hang. `/field` alone is a dead address. */
const FIELD_PATH = '/field-3c09b1d6';

function sameSecret(given: string, key: string): boolean {
  const a = new TextEncoder().encode(given);
  const b = new TextEncoder().encode(key);
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function fieldMiss(): Response {
  return new Response('Not found', {
    status: 404,
    headers: {
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow, noarchive',
    },
  });
}

function gateField(request: Request, env: FieldEnv | undefined): Response | null {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/$/, '') || '/';
  if (path === '/field' || path === '/field.html') return fieldMiss();
  if (path !== FIELD_PATH && path !== `${FIELD_PATH}.html`) return null;
  const key = env?.FIELD_KEY;
  if (!key) return fieldMiss();
  const given = url.searchParams.get('k');
  if (given && sameSecret(given, key)) {
    url.searchParams.delete('k');
    const location = `${url.pathname}${url.search}`;
    return new Response(null, {
      status: 302,
      headers: {
        Location: location,
        'Set-Cookie': `nikx_field=1; Path=${FIELD_PATH}; HttpOnly; Secure; SameSite=Lax; Max-Age=31536000`,
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex, nofollow, noarchive',
      },
    });
  }
  const cookie = request.headers.get('cookie') || '';
  const open = cookie.split(';').some((part) => part.trim() === 'nikx_field=1');
  if (!open) return fieldMiss();
  return null;
}

function rewriteField(request: Request): Request | null {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/$/, '') || '/';
  if (path !== FIELD_PATH && path !== `${FIELD_PATH}.html`) return null;
  url.pathname = '/field';
  return new Request(url.toString(), request);
}

const HOST_TO_SERIES: Record<string, string> = {
  'afamiliarburn.nikxart.xyz': 'a-familiar-burn',
  'thevoid.nikxart.xyz': 'the-void',
  'lifeimpressions.nikxart.xyz': 'life-impressions',
  'forher.nikxart.xyz': 'for-her',
  'foryou.nikxart.xyz': 'for-you',
  'oneofones.nikxart.xyz': 'one-of-ones',
};

/** A named looking link (/garden/night-room) serves the garden page. The address stays. */
function rewriteGardenName(request: Request): Request | null {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/$/, '') || '/';
  const match = path.match(/^\/garden\/([a-z0-9]+(?:-[a-z0-9]+)*)$/i);
  if (!match) return null;
  const slug = match[1].toLowerCase();
  if (slug === 'walls' || /^0x[a-f0-9]{40}$/.test(slug)) return null;
  url.pathname = '/garden';
  return new Request(url.toString(), request);
}

function normalizeWallet(w: string | null | undefined): string | null {
  if (!w) return null;
  const t = w.trim().toLowerCase();
  return /^0x[a-f0-9]{40}$/.test(t) ? t : null;
}

/** Link unfurlers do not run the garden page. Hand them a card for this garden. */
async function gardenShareCard(request: Request, env: FieldEnv | undefined): Promise<Response | null> {
  if (!isShareBot(request.headers.get('user-agent'))) return null;
  const url = new URL(request.url);
  const segment = gardenShareSegment(url.pathname);
  if (!segment) return null;
  const image =
    segment.kind === 'wallet'
      ? `${url.origin}/api/garden-card?wallet=${segment.id}`
      : `${url.origin}/api/garden-card?slug=${encodeURIComponent(segment.id)}`;
  let name = '';
  let wallet = segment.kind === 'wallet' ? segment.id : '';
  try {
    if (segment.kind === 'wallet') {
      name = (await env?.GARDEN_EGG?.get('garden:name:' + segment.id)) || '';
    } else {
      wallet = normalizeWallet(await env?.GARDEN_EGG?.get('garden:slug:' + segment.id)) || '';
      if (wallet) name = (await env?.GARDEN_EGG?.get('garden:name:' + wallet)) || '';
    }
  } catch {
    return null;
  }
  const copy = gardenShareCopy(name);
  let page = `${url.origin}/garden/${segment.id}`;
  if (copy.named && segment.kind === 'wallet') {
    try {
      const slug = gardenSlug(name);
      const holder = slug ? normalizeWallet(await env?.GARDEN_EGG?.get('garden:slug:' + slug)) : null;
      if (slug && holder === segment.id) page = `${url.origin}/garden/${slug}`;
    } catch {
      /* The address in the request stays the card link. */
    }
  }
  const card = wallet
    ? await loadGardenShareCard(env?.GARDEN_EGG, wallet)
    : { location: '', standard: true, workTitle: null };
  const html = gardenShareHtml({
    title: copy.title,
    description: copy.description,
    page,
    image,
    alt: gardenCardAlt(name, card.workTitle, !wallet || card.standard),
  });
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
}

export const onRequest = async (context: {
  request: Request;
  env?: FieldEnv;
  next: (input?: Request | string, init?: RequestInit) => Promise<Response>;
}): Promise<Response> => {
  const gated = gateField(context.request, context.env);
  if (gated) return gated;
  const requestPath = new URL(context.request.url).pathname;
  if (lockedRelease(requestPath, clock(context.env))) {
    return new Response('Not found', {
      status: 404,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
  const shareCard = await gardenShareCard(context.request, context.env);
  if (shareCard) return shareCard;
  const namedGarden = rewriteGardenName(context.request);
  if (namedGarden) return context.next(namedGarden);
  const fieldPage = rewriteField(context.request);
  if (fieldPage) return context.next(fieldPage);

  const url = new URL(context.request.url);
  const host = url.hostname.replace(/^www\./, '');
  const series = HOST_TO_SERIES[host];
  if (!series) return context.next();

  const path = url.pathname;
  if (
    path.startsWith('/_next') ||
    path.startsWith('/api/') ||
    path.startsWith('/garden') ||
    path.startsWith('/atelier') ||
    path.startsWith('/market') ||
    path.startsWith('/marche') ||
    path.startsWith('/on-the-block') ||
    path.startsWith('/auction') ||
    path.startsWith('/will-it') ||
    path.startsWith('/looking') ||
    path.startsWith('/room') ||
    path.startsWith('/field') ||
    /\.[a-z0-9]+$/i.test(path)
  ) {
    return context.next();
  }

  const rest = path === '/' ? '' : path;
  if (path === `/${series}` || path.startsWith(`/${series}/`)) {
    return context.next();
  }

  url.pathname = `/${series}${rest}`;
  return context.next(new Request(url.toString(), context.request));
};
