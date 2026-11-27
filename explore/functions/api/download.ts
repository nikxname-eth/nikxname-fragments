function isAllowedHost(url: URL): boolean {
  if (url.pathname.includes('..')) return false;
  const host = url.hostname;
  if (url.origin === 'https://assets.nikxart.xyz') return true;
  if (host === 'arweave.net' || host.endsWith('.arweave.net')) return true;
  if (host === 'bits.raster.art') return true;
  return false;
}

/** Root-relative stills. Query string is ignored. `..` and absolute URLs are rejected. */
function localStillPath(raw: string): string | null {
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith('//')) return null;
  const bare = raw.split('#')[0].split('?')[0];
  let path = bare;
  try {
    path = decodeURIComponent(bare);
  } catch {
    return null;
  }
  if (!path.startsWith('/') || path.includes('..') || path.includes('\\') || path.includes('\0')) return null;
  if (/^\/hang\/[^/]+(?:-1280)?\.jpg$/i.test(path)) return path;
  if (/^\/afterglow\/[^/]+\.jpg$/i.test(path)) return path;
  return null;
}

type Env = { ASSETS: { fetch: (input: RequestInfo) => Promise<Response> } };

function attachment(upstream: Response, filename: string, ranged: boolean): Response {
  if (!upstream.ok && upstream.status !== 206) {
    return new Response('Asset not found', { status: upstream.status });
  }
  const safeName = filename.replace(/[^\w.\-]+/g, '_');
  const headers = new Headers();
  headers.set('Content-Type', upstream.headers.get('Content-Type') ?? 'application/octet-stream');
  headers.set('Content-Disposition', `attachment; filename="${safeName}"`);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Cache-Control', ranged ? 'private, max-age=3600' : 'public, max-age=3600');
  const length = upstream.headers.get('Content-Length');
  if (length) headers.set('Content-Length', length);
  const contentRange = upstream.headers.get('Content-Range');
  if (contentRange) headers.set('Content-Range', contentRange);
  return new Response(upstream.body, { status: upstream.status, headers });
}

export const onRequestGet = async (context: { request: Request; env: Env }): Promise<Response> => {
  const requestUrl = new URL(context.request.url);
  const named = requestUrl.searchParams.get('f') || requestUrl.searchParams.get('url');
  const filename = requestUrl.searchParams.get('name') ?? 'artwork';

  if (!named) return new Response('Missing url', { status: 400 });
  const assetUrl = named;

  const range = context.request.headers.get('Range');
  const ranged = Boolean(range && /^bytes=\d*-\d*$/.test(range));
  const init: RequestInit = {};
  if (ranged && range) init.headers = { Range: range };

  const still = localStillPath(assetUrl);
  if (still) {
    const fileUrl = new URL(still, requestUrl.origin);
    const upstream = await context.env.ASSETS.fetch(new Request(fileUrl.toString(), init));
    return attachment(upstream, filename, ranged);
  }

  let parsed: URL;
  try {
    parsed = new URL(assetUrl);
  } catch {
    return new Response('Invalid url', { status: 400 });
  }

  if (!isAllowedHost(parsed)) {
    return new Response('Forbidden', { status: 403 });
  }

  const upstream = await fetch(parsed.toString(), init);
  return attachment(upstream, filename, ranged);
};
