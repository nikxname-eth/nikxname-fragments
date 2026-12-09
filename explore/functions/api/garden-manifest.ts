const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ADDR = /^0x[a-f0-9]{40}$/;

function gardenKey(raw: string | null): string | null {
  const g = String(raw ?? '').trim().toLowerCase();
  if (!g || g.length > 64 || g === 'walls') return null;
  if (ADDR.test(g) || SLUG.test(g)) return g;
  return null;
}

const ICONS = [
  { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
  { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
  { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
];

export const onRequestGet = async (context: { request: Request }) => {
  const g = gardenKey(new URL(context.request.url).searchParams.get('g'));
  if (!g) return new Response(null, { status: 400 });
  const body = {
    id: `/garden/${g}`,
    name: 'Garden · Nikxname',
    short_name: 'Garden',
    description: 'Works held, shown as they are.',
    start_url: `/garden/${g}?app=1`,
    scope: '/garden/',
    display: 'standalone',
    background_color: '#06060a',
    theme_color: '#06060a',
    icons: ICONS,
  };
  return new Response(JSON.stringify(body), {
    headers: {
      'Content-Type': 'application/manifest+json',
      'Cache-Control': 'public, max-age=86400',
    },
  });
};
