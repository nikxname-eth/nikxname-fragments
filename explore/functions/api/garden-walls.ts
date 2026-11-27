/**
 * GET  /api/garden-walls?wallet=0x…
 * POST /api/garden-walls  { address, signature, walls }
 *
 * Up to three kept hangs, from two frames to five. The record is the work ids and the
 * room, not an image. Anyone with the looking link can read it.
 */

import { verifyMessage } from 'viem';
import { withAfterglowForce } from '../../lib/afterglowGate';
import { exploreCatalogue } from '../../lib/gardenWorks';
import {
  gardenWallsMessage,
  parseGardenWalls,
  type GardenWall,
} from '../../lib/gardenWalls';
import { isLocked } from '../_afterglow-lock';

type Kv = {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
};

type Env = { GARDEN_EGG?: Kv; AFTERGLOW_NOW?: string };

const PREFIX = 'garden:walls:';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store',
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS },
  });
}

function normalizeWallet(w: string | null | undefined): `0x${string}` | null {
  if (!w) return null;
  const t = String(w).trim().toLowerCase();
  return /^0x[a-f0-9]{40}$/.test(t) ? (t as `0x${string}`) : null;
}

function knownWorkIds(env?: { AFTERGLOW_NOW?: string }): Set<string> {
  return withAfterglowForce(!isLocked(env), () => new Set(exploreCatalogue().map((work) => work.id)));
}

async function readWalls(kv: Kv | undefined, wallet: string, env?: Env): Promise<GardenWall[]> {
  if (!kv) return [];
  try {
    const raw = await kv.get(PREFIX + wallet);
    if (!raw) return [];
    const parsed = parseGardenWalls(JSON.parse(raw), knownWorkIds(env));
    return parsed.ok ? parsed.walls : [];
  } catch {
    return [];
  }
}

export const onRequestOptions = async () => new Response(null, { status: 204, headers: CORS });

export const onRequestGet = async (context: { request: Request; env: Env }) => {
  const wallet = normalizeWallet(new URL(context.request.url).searchParams.get('wallet'));
  if (!wallet) return json({ ok: false, error: 'invalid_wallet' }, 400);
  const walls = await readWalls(context.env.GARDEN_EGG, wallet, context.env);
  return json({ ok: true, wallet, walls });
};

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  const kv = context.env.GARDEN_EGG;
  if (!kv) return json({ ok: false, error: 'unavailable' }, 503);

  let body: { address?: string; signature?: string; walls?: unknown };
  try {
    body = (await context.request.json()) as typeof body;
  } catch {
    return json({ ok: false, error: 'invalid' }, 400);
  }

  const wallet = normalizeWallet(body.address);
  const signature = body.signature;
  if (!wallet || !signature || !signature.startsWith('0x')) {
    return json({ ok: false, error: 'invalid' }, 400);
  }

  const parsed = parseGardenWalls(body.walls, knownWorkIds(context.env));
  if (!parsed.ok) return json({ ok: false, error: parsed.error }, 400);

  const message = gardenWallsMessage(wallet, parsed.walls);
  let signed = false;
  try {
    signed = await verifyMessage({
      address: wallet,
      message,
      signature: signature as `0x${string}`,
    });
  } catch {
    signed = false;
  }
  if (!signed) return json({ ok: false, error: 'bad_signature' }, 401);

  await kv.put(PREFIX + wallet, JSON.stringify(parsed.walls));
  return json({ ok: true, wallet, walls: parsed.walls });
};
