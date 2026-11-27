/**
 * GET /api/garden-card?wallet=0x… | ?slug=night-room
 *
 * The looking-link share image. A kept work with a feature jpg is padded
 * onto the wall colour. Anything else uses the standard Garden card.
 */

import { GARDEN_SHARE_CARD, loadGardenShareCard } from '../../lib/gardenCard';

type Kv = { get(key: string): Promise<string | null> };
type Env = { GARDEN_EGG?: Kv };

const SLUG = 'garden:slug:';

function normalizeWallet(w: string | null | undefined): `0x${string}` | null {
  if (!w) return null;
  const t = w.trim().toLowerCase();
  return /^0x[a-f0-9]{40}$/.test(t) ? (t as `0x${string}`) : null;
}

function slugParam(raw: string | null): string | null {
  const slug = String(raw || '').trim().toLowerCase();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  if (slug === 'walls' || /^0x[a-f0-9]{40}$/.test(slug)) return null;
  return slug;
}

function redirectCard(location: string) {
  return new Response(null, {
    status: 302,
    headers: {
      Location: location,
      'Cache-Control': 'public, max-age=3600',
    },
  });
}

async function ownerWallet(kv: Kv | undefined, url: URL): Promise<`0x${string}` | null> {
  const direct = normalizeWallet(url.searchParams.get('wallet'));
  if (direct) return direct;
  const slug = slugParam(url.searchParams.get('slug'));
  if (!slug || !kv) return null;
  return normalizeWallet(await kv.get(SLUG + slug));
}

export const onRequestGet = async (context: { request: Request; env: Env }) => {
  const url = new URL(context.request.url);
  const kv = context.env.GARDEN_EGG;
  const wallet = await ownerWallet(kv, url);
  if (!wallet) return redirectCard(GARDEN_SHARE_CARD);
  const card = await loadGardenShareCard(kv, wallet);
  return redirectCard(card.location);
};

export const onRequest = onRequestGet;
