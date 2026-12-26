/** Obscured private hang. `/field` alone is a dead address. */
const FIELD_PATH = '/field-dc73f833';
const RETIRED_PATHS = ['/field-3c09b1d6', '/field-74d78464'];

function isRetiredField(path: string): boolean {
  return RETIRED_PATHS.some((door) => path === door || path === `${door}.html`);
}

type FieldEnv = { FIELD_KEY?: string };

export function sameSecret(given: string, key: string): boolean {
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

export function gateField(request: Request, env: FieldEnv | undefined): Response | null {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/$/, '') || '/';
  if (path === '/field' || path === '/field.html' || isRetiredField(path)) return fieldMiss();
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

export function rewriteField(request: Request): Request | null {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/$/, '') || '/';
  if (path !== FIELD_PATH && path !== `${FIELD_PATH}.html`) return null;
  url.pathname = '/field';
  return new Request(url.toString(), request);
}

/** Inbox gate. The page sends its own pathname. The cookie is not sent to /api. */
export function isFieldRequest(request: Request, env?: FieldEnv): boolean {
  void env;
  const given = request.headers.get('x-field-path');
  if (!given) return false;
  const path = given.replace(/\/$/, '') || '/';
  if (path === '/field' || path === '/field.html') return false;
  return sameSecret(path, FIELD_PATH) || sameSecret(path, `${FIELD_PATH}.html`);
}
