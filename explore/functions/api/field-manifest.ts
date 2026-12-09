function fieldPath(raw: string | null): string | null {
  const p = String(raw ?? '');
  if (p.includes('//')) return null;
  if (!/^\/[A-Za-z0-9/_-]{1,120}$/.test(p)) return null;
  return p;
}

const ICONS = [
  { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
  { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
  { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
];

export const onRequestGet = async (context: { request: Request }) => {
  const p = fieldPath(new URL(context.request.url).searchParams.get('p'));
  if (!p) return new Response(null, { status: 400 });
  const body = {
    id: p,
    name: 'Field · Nikxname',
    short_name: 'Field',
    start_url: p,
    scope: p,
    display: 'standalone',
    display_override: ['fullscreen', 'standalone'],
    background_color: '#06060a',
    theme_color: '#06060a',
    icons: ICONS,
  };
  return new Response(JSON.stringify(body), {
    headers: {
      'Content-Type': 'application/manifest+json',
      'Cache-Control': 'private, no-store',
    },
  });
};
