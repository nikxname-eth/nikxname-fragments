import ratesJson from '../data/media-rates.json';

type RateItem = {
  url: string;
  fps: number;
  seconds?: number | null;
};

const BY_URL = new Map<string, number>();
for (const item of (ratesJson as { items?: RateItem[] }).items || []) {
  if (!item?.url || !(item.fps > 0)) continue;
  BY_URL.set(item.url.split('?')[0], item.fps);
}

/** Frame rate measured from the file itself. Query strings are ignored. */
export function documentedFps(url?: string | null): number | undefined {
  if (!url) return undefined;
  const clean = url.split('?')[0];
  return BY_URL.get(clean);
}
