/**
 * GET /api/catalogue
 * Studio book: collections as the site shows them, plus Will It.. panels.
 */

import { SERIES, getFragmentWorks, getWorksBySeries, type SeriesId } from '../../config/catalog';
import { withAfterglowForce } from '../../lib/afterglowGate';
import { getAfbSpecialEditions } from '../../lib/chainWorks';
import { getEmbersWorks } from '../../lib/embersWorks';
import { getWillItWorks } from '../../lib/willItWorks';
import type { ExploreWork } from '../../config/catalog';
import { isLocked } from '../_afterglow-lock';

function clock(env?: { AFTERGLOW_NOW?: string }): number {
  const raw = env?.AFTERGLOW_NOW;
  if (!raw) return Date.now();
  const at = Date.parse(raw);
  return Number.isFinite(at) ? at : Date.now();
}

const OPEN_CACHE = 'public, max-age=60';

function json(data: unknown, status = 200, cache = OPEN_CACHE) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': cache,
    },
  });
}

function absoluteCover(cover: string | undefined): string | undefined {
  if (!cover || !cover.startsWith('/') || cover.startsWith('//')) return cover;
  return `https://explore.nikxart.xyz${cover}`;
}

function toRow(w: ExploreWork, collection: string) {
  return {
    title: w.title,
    collection,
    seriesId: w.seriesId,
    tokenId: w.tokenId,
    tokenIds: w.tokenIds,
    contract: w.contractAddress,
    qty: w.editionCount && w.editionCount > 1 ? w.editionCount : 1,
    cover: absoluteCover(w.coverUrl || w.originCoverUrl),
    openSeaUrl: w.openSeaUrl,
  };
}

export const onRequestOptions = async () =>
  new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': '*' } });

export const onRequestGet = async (context: { env?: { AFTERGLOW_NOW?: string } }): Promise<Response> => {
  const locked = isLocked(context.env);
  const now = clock(context.env);
  const collections = withAfterglowForce(!locked, () =>
    SERIES.filter((s) => s.id !== 'market').map((s) => {
      let works: ExploreWork[] = [];
      if (s.id === 'a-familiar-burn') {
        works = [
          ...getAfbSpecialEditions(now),
          ...getFragmentWorks(now),
          ...getEmbersWorks(now),
          ...getWillItWorks(now),
        ];
      } else {
        works = getWorksBySeries(s.id as SeriesId, now);
      }
      if (locked) {
        works = works.filter((work) => !(work.seriesId === 'side-notes' && work.tokenId === 2));
      }
      return {
        id: s.id,
        label: s.label,
        works: works.map((w) => toRow(w, s.label)),
      };
    }),
  );

  return json({ ok: true, collections }, 200, locked ? 'no-store' : OPEN_CACHE);
};
