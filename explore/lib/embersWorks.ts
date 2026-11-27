import type { ExploreWork } from '../config/catalog';
import { isWorkReleased } from './release';
import { documentedFps } from './mediaRates';
import { EMBERS, emberById } from '../config/embers';
import { WOULD_IT_CONTRACT } from '../config/would-it';
import embersJson from '../data/embers-tokens.json';

export type EmberToken = {
  tokenId: number;
  name: string;
  palette: string;
  emberId: string;
  image: string;
  animationUrl: string | null;
  mediaType: 'image' | 'video';
  tokenUri: string;
  fps: number;
  posterUrl?: string;
  coverGif?: string;
  localCover?: string;
  media1080?: string;
  localPoster?: string;
};

type EmberFile = {
  seriesId: string;
  contract: string;
  fetchedAt: string;
  fps: number;
  tokens: EmberToken[];
};

const FILE = embersJson as EmberFile;
const CONTRACT = (FILE.contract || WOULD_IT_CONTRACT).toLowerCase();

export function isEmberTitle(name: string): boolean {
  return /flutter into the embers/i.test(name);
}

export function emberGivenName(name: string): string {
  const parts = name.split('|');
  return (parts[1] || parts[0]).trim();
}

/** Palette names as they should read. The token snapshot keeps its own spelling. */
export function displayPalette(palette: string): string {
  if (palette === 'SIgnal') return 'Signal';
  return palette;
}

export function getEmbersWorks(now = Date.now()): ExploreWork[] {
  return FILE.tokens.map((t, i): ExploreWork => {
    const local = emberById(t.emberId) || EMBERS[i];
    const still = t.localPoster || `/embers/thumbs/${t.emberId}.webp` || t.image;
    const coverGif = t.localCover || `/embers/covers/${t.emberId}.gif`;
    const video1080 = t.media1080 && /\.mp4(\?|$)/i.test(t.media1080) ? t.media1080 : undefined;
    const video = video1080 || t.animationUrl || undefined;
    const isVideo = Boolean(video);
    return {
      id: `a-familiar-burn-${t.tokenId}`,
      seriesId: 'a-familiar-burn' as const,
      title: emberGivenName(t.name),
      subtitle: (t.palette && displayPalette(t.palette)) || local?.name,
      kind: 'edition' as const,
      coverUrl: still,
      originCoverUrl: isVideo ? t.image : t.posterUrl || still,
      motionUrl: isVideo ? coverGif : undefined,
      mediaUrl: video || t.media1080 || still,
      mediaUrlHi: video1080 || video || t.media1080 || still,
      mediaType: isVideo ? 'video' : 'image',
      nativeFps: isVideo ? documentedFps(video1080 || video) ?? 24 : undefined,
      contractAddress: CONTRACT,
      tokenId: t.tokenId,
      openSeaUrl: `https://opensea.io/item/ethereum/${CONTRACT}/${t.tokenId}`,
      collectionLabel: 'A Familiar Burn',
      sort: t.tokenId,
      editionCount: 1,
      tags: ['embers'],
      blurb: isVideo
        ? t.palette
          ? `Flutter Into The Embers · ${displayPalette(t.palette)}. Hand painted, animated frame by frame at 24fps.`
          : 'Flutter Into The Embers. Hand painted, animated frame by frame at 24fps.'
        : t.palette
          ? `Flutter Into The Embers · ${displayPalette(t.palette)}. Hand painted still.`
          : 'Flutter Into The Embers. Hand painted still.',
    };
  }).filter((work) => isWorkReleased(work.id, now));
}

export function matchEmberWork(name: string, tokenId?: string | number): ExploreWork | null {
  const works = getEmbersWorks();
  if (tokenId != null && tokenId !== '') {
    const n = Number(tokenId);
    const byId = works.find((w) => w.tokenId === n);
    if (byId) return byId;
  }
  const needle = name.trim().toLowerCase();
  const given = emberGivenName(name).toLowerCase();
  return (
    works.find((w) => w.title.trim().toLowerCase() === needle) ||
    works.find((w) => w.title.trim().toLowerCase() === given) ||
    (isEmberTitle(name) ? works.find((w) => needle.includes(w.title.trim().toLowerCase())) : null) ||
    null
  );
}

export { FILE as EMBERS_TOKEN_FILE };
