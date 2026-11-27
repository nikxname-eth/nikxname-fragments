/**
 * Performance-minded media URL helpers for Explore.
 * Prefer R2 CDN assets + Cloudflare Image Resizing; never load full Arweave masters in grids.
 */

import type { ExploreWork } from '../config/catalog';
import wallStillsJson from '../data/wall-stills.json';
import { WORKS } from './ladies-data';
import { hangFor } from './hang';
import { getFeatureCacheItems, optimizeAssetUrl } from './previews';

export type MediaTierId = 'fit' | '720' | '1080' | '2k' | '4k' | '8k' | '11k' | 'original';

export type MediaTier = {
  id: MediaTierId;
  label: string;
  url: string;
  kind: 'image' | 'video';
};

const TIER_RANK: Record<MediaTierId, number> = {
  '720': 0,
  fit: 1,
  '1080': 2,
  '2k': 3,
  '4k': 4,
  '8k': 5,
  '11k': 6,
  original: 7,
};

/** Lazy / Fit stills — long edge at least 1200px. */
export const FIT_LONG_EDGE = 1600;

/** Afterglow stills. The wall and the first look use 1600. 3840 follows. 8888 is a close look. */
export const AFTERGLOW_LOOK = {
  fit: '/afterglow/afterglow-1600.jpg',
  mid: '/afterglow/afterglow-3840.jpg',
  full: '/afterglow/afterglow-8888.jpg?v=92',
} as const;

export function isAfterglowLook(url: string | undefined | null): boolean {
  return Boolean(url && url.includes('/afterglow/afterglow-'));
}

export type LookStages = { fit: string; mid: string; full: string };

type LadyStill = { src1600?: string; src3840?: string; srcFull?: string };

const ladiesByPath = new Map<string, LookStages>();
for (const work of WORKS as LadyStill[]) {
  if (!work.src1600 || !work.src3840 || !work.srcFull) continue;
  if (work.src3840.includes('undefined') || work.srcFull.includes('undefined')) continue;
  ladiesByPath.set(work.src1600.split(/[?#]/)[0], {
    fit: work.src1600,
    mid: work.src3840,
    full: work.srcFull,
  });
}

const stagesBySrc = new Map<string, LookStages>();

/** Fit, mid and full for one still. The query is ignored when matching. Afterglow keeps its three URLs. */
export function lookStages(src: string | undefined | null): LookStages | null {
  if (!src) return null;
  const cached = stagesBySrc.get(src);
  if (cached) return cached;
  const path = src.split(/[?#]/)[0];
  if (path.includes('/afterglow/afterglow-')) {
    stagesBySrc.set(src, AFTERGLOW_LOOK);
    return AFTERGLOW_LOOK;
  }
  const ladies = ladiesByPath.get(path);
  if (!ladies) return null;
  const stages = ladies.fit === src ? ladies : { fit: src, mid: ladies.mid, full: ladies.full };
  stagesBySrc.set(src, stages);
  return stages;
}
/** Theatre / Arrange 4K stills. */
export const HI_LONG_EDGE = 3840;

function isVideoUrl(url: string): boolean {
  if (/\.(mp4|webm|mov)(\?|$)/i.test(url)) return true;
  return false;
}

function isBlobVideo(work: Pick<ExploreWork, 'mediaType' | 'mediaUrl'>): boolean {
  return work.mediaType === 'video' && Boolean(work.mediaUrl?.startsWith('blob:'));
}

function isPreviewUrl(url: string): boolean {
  return url.includes('/explore/previews/');
}

function asStillUrl(url: string | undefined): string | null {
  if (!url || isVideoUrl(url)) return null;
  return url;
}

/** Highest-quality still URL, skipping tiny catalogue previews when a master exists. */
/** Hi-res still for the Observation / CanvasLook viewer. */
export function observeStillUrl(
  work: Pick<ExploreWork, 'mediaType' | 'mediaUrl' | 'mediaUrlHi' | 'originCoverUrl' | 'coverUrl'>,
): string {
  if (work.mediaUrlHi && !isVideoUrl(work.mediaUrlHi)) return work.mediaUrlHi;
  return stillMasterUrl(work);
}

export function stillMasterUrl(
  work: Pick<ExploreWork, 'mediaType' | 'mediaUrl' | 'originCoverUrl' | 'coverUrl'>,
): string {
  const list = [
    work.mediaType !== 'video' ? asStillUrl(work.mediaUrl) : null,
    asStillUrl(work.originCoverUrl),
    asStillUrl(work.coverUrl),
  ].filter((u): u is string => Boolean(u));
  return list.find((u) => !isPreviewUrl(u)) || list[0] || '';
}

export function isVideoWork(work: Pick<ExploreWork, 'mediaType' | 'mediaUrl'>): boolean {
  return work.mediaType === 'video' || isVideoUrl(work.mediaUrl || '');
}

function classifyVideo(url: string): { id: MediaTierId; label: string } {
  if (/11k/i.test(url)) return { id: '11k', label: '11K' };
  if (/8k/i.test(url)) return { id: '8k', label: '8K' };
  if (/4k/i.test(url)) return { id: '4k', label: '4K' };
  if (/(2k|1440|2048)/i.test(url)) return { id: '2k', label: '2K' };
  if (/1920|fhd|1080/i.test(url)) return { id: '1080', label: 'Full HD' };
  if (/720/i.test(url)) return { id: '720', label: '720p' };
  if (url.includes('/explore/media/') && /\.mp4(\?|$)/i.test(url)) {
    return { id: '2k', label: '2K' };
  }
  return { id: '1080', label: '1080p' };
}

/** Viewing default: 1080p or 2K when present, else the gentlest available encode. */
export function defaultTierId(tiers: MediaTier[]): MediaTierId {
  if (tiers.some((t) => t.kind === 'video')) {
    for (const id of ['1080', '2k', 'fit', '720'] as MediaTierId[]) {
      if (tiers.some((t) => t.id === id && t.kind === 'video')) return id;
    }
  }
  if (tiers.some((t) => t.id === 'fit')) return 'fit';
  return tiers[0]?.id ?? 'fit';
}

export function lowerTierId(tiers: MediaTier[], current: MediaTierId): MediaTierId | null {
  const order: MediaTierId[] = ['11k', '8k', '4k', '2k', '1080', 'fit', '720', 'original'];
  const idx = order.indexOf(current);
  const next = order.slice(Math.max(idx, 0) + 1).find((id) => tiers.some((t) => t.id === id));
  return next ?? null;
}

/** Quality rungs. Stills default to Fit. Video defaults to 1080p/2K; 4K–11K load on demand. */
export function mediaTiersFor(work: ExploreWork): MediaTier[] {
  const tiers: MediaTier[] = [];
  const push = (tier: MediaTier) => {
    if (!tier.url) return;
    if (tiers.some((t) => t.url === tier.url || t.id === tier.id)) return;
    tiers.push(tier);
  };

  const hang = hangFor(work);
  const afterglow = isAfterglowLook(work.mediaUrl) || isAfterglowLook(work.mediaUrlHi) || work.id === 'side-notes-2';
  if (hang && !isVideoWork(work)) {
    push({ id: 'fit', label: 'Fit', url: hang.url1280, kind: 'image' });
    push({ id: '2k', label: '2560', url: hang.url, kind: 'image' });
    if (afterglow) {
      push({ id: '4k', label: '3840', url: AFTERGLOW_LOOK.mid, kind: 'image' });
      push({ id: 'original', label: '8888', url: AFTERGLOW_LOOK.full, kind: 'image' });
    } else {
      const master = stillMasterUrl(work);
      if (master && master !== hang.url && !master.includes('/cdn-cgi/image/') && !master.includes('/hang/')) {
        push({ id: 'original', label: 'Full', url: master, kind: 'image' });
      }
    }
    return tiers;
  }

  if (afterglow) {
    push({ id: 'fit', label: 'Fit', url: AFTERGLOW_LOOK.fit, kind: 'image' });
    push({ id: '4k', label: '3840', url: AFTERGLOW_LOOK.mid, kind: 'image' });
    push({ id: 'original', label: '8888', url: AFTERGLOW_LOOK.full, kind: 'image' });
    return tiers;
  }

  if (isVideoWork(work) && work.mediaUrl) {
    for (const url of [work.mediaUrl, work.mediaUrlHi, work.mediaUrlMax]) {
      if (!url) continue;
      if (!isVideoUrl(url) && !url.startsWith('blob:')) continue;
      if (url.startsWith('blob:') && work.mediaType !== 'video') continue;
      const { id, label } = url.startsWith('blob:')
        ? { id: '1080' as MediaTierId, label: 'Review' }
        : classifyVideo(url);
      push({ id, label, url, kind: 'video' });
    }
    if (isBlobVideo(work) && !tiers.length) {
      push({ id: '1080', label: 'Review', url: work.mediaUrl, kind: 'video' });
    }
    tiers.sort((a, b) => TIER_RANK[a.id] - TIER_RANK[b.id]);
    return tiers;
  }

  const master = stillMasterUrl(work);
  const cdnMaster = [master, work.originCoverUrl, work.coverUrl]
    .map(asStillUrl)
    .find((u) => u && !isPreviewUrl(u) && u.includes('assets.nikxart.xyz'));
  const fitSource = cdnMaster || master;
  const fitUrl = fitSource ? theatreStillUrl(fitSource, FIT_LONG_EDGE) : '';
  if (fitUrl) push({ id: 'fit', label: 'Fit', url: fitUrl, kind: 'image' });

  if (cdnMaster) {
    const fourk = theatreStillUrl(cdnMaster, HI_LONG_EDGE);
    if (fourk && fourk !== fitUrl) {
      push({ id: '4k', label: '4K', url: fourk, kind: 'image' });
    }
  }
  if (master && master !== fitUrl && !master.includes('/cdn-cgi/image/')) {
    push({ id: 'original', label: 'Original', url: master, kind: 'image' });
  }
  return tiers;
}

/** Catalogue / strip thumb — small, fast, lazy-friendly */
export function catalogueThumbUrl(url: string | undefined, width = 420): string {
  if (!url) return '';
  if (url.startsWith('blob:') || url.startsWith('data:')) return url;
  // Keep GIF motion intact (Cloudflare resize would flatten them)
  if (/\.gif(\?|$)/i.test(url)) return url;
  return optimizeAssetUrl(url, { width, quality: 72, format: 'auto' });
}

/** Theatre still — `width` is the long-edge target (Cloudflare `width=`). */
export function theatreStillUrl(url: string | undefined, width = FIT_LONG_EDGE): string {
  if (!url) return '';
  if (/\.gif(\?|$)/i.test(url)) return url;
  const quality = width >= 2400 ? 92 : 88;
  if (url.includes('assets.nikxart.xyz')) {
    return optimizeAssetUrl(url, { width, quality, format: 'auto' });
  }
  return url;
}

/** A picture the wall may request. Arweave masters stay off the hang. */
function hangableStill(url: string): boolean {
  if (url.includes('assets.nikxart.xyz')) return true;
  return url.startsWith('/') && !url.startsWith('//');
}

const wallStillByWork = new Map(
  ((wallStillsJson as { items?: { seriesId: string; workId: string; url: string }[] }).items || [])
    .filter((item) => item.url && item.workId)
    .map((item) => [`${item.seriesId}:${item.workId}`, item.url] as const),
);

function viewStillBases(work: ExploreWork): string[] {
  const out: string[] = [];
  const push = (url?: string | null) => {
    if (!url || !hangableStill(url) || out.includes(url)) return;
    out.push(url);
  };
  if (work.motionUrl && /\.gif(\?|$)/i.test(work.motionUrl)) push(work.motionUrl);
  push(wallStillByWork.get(`${work.seriesId}:${work.id}`));
  const feature = getFeatureCacheItems().find(
    (item) => item.workId === work.id && item.seriesId === work.seriesId,
  );
  push(feature?.featureUrl);
  push(stillMasterUrl(work));
  push(work.originCoverUrl);
  push(work.coverUrl);
  return out;
}

/**
 * Pictures for the wall, in the order to try them.
 * CDN files and pictures that live on this site. Arweave masters stay out of the hang.
 */
export function viewStillSources(work: ExploreWork): string[] {
  return viewStillBases(work).map((url) =>
    /\.gif(\?|$)/i.test(url) ? url : theatreStillUrl(url, FIT_LONG_EDGE) || url,
  );
}

/** Prefer preview / poster stills over origin masters for UI chrome */
export function preferStill(work: {
  coverUrl?: string;
  originCoverUrl?: string;
  mediaUrl?: string;
  mediaType?: string;
}): string {
  if (work.coverUrl && work.coverUrl.includes('/explore/previews/')) return work.coverUrl;
  if (work.originCoverUrl && !/\.(mp4|webm|mov)(\?|$)/i.test(work.originCoverUrl)) {
    return work.originCoverUrl;
  }
  if (work.mediaType === 'image' && work.mediaUrl) return work.mediaUrl;
  return work.coverUrl || work.originCoverUrl || '';
}

export function preloadMedia(url: string, kind: 'image' | 'video' = 'image'): void {
  if (!url || typeof document === 'undefined') return;
  if (kind === 'video') {
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.src = url;
    v.muted = true;
    // Hint only — browser decides
    return;
  }
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
}
