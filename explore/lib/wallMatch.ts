import type { ExploreWork } from '../config/catalog';
import type { FrameTone } from './frameFinish';
import { catalogueThumbUrl, viewStillSources } from './mediaUrl';
import { PAINT_LIBRARY } from './paintLibrary';

export type WallGround = {
  name: string;
  hex: string;
  h: number;
  s: number;
  l: number;
  frame: FrameTone;
};

type Swatch = { name: string; hex: string; h: number; s: number; l: number };

const PAPERS: { name: string; hex: string }[] = [
  { name: 'Linen', hex: '#e6ded0' },
  { name: 'Plaster', hex: '#d2ccc2' },
  { name: 'Clay wash', hex: '#c4b09a' },
  { name: 'Slate', hex: '#4a4e54' },
  { name: 'Charcoal', hex: '#1a1c20' },
  { name: 'Umber', hex: '#3a342e' },
  { name: 'Air', hex: '#e7eef6' },
  { name: 'Wine', hex: '#5c102c' },
];

const GREYS = ['#0e0f12', '#16181c', '#1e2126', '#282c32', '#343840', '#434850', '#66625e', '#8a8580', '#a09d99', '#c9c7c3', '#eeeae4'];

function hexToRgb(hex: string) {
  const raw = hex.replace('#', '');
  const n = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw.slice(0, 6);
  return {
    r: parseInt(n.slice(0, 2), 16),
    g: parseInt(n.slice(2, 4), 16),
    b: parseInt(n.slice(4, 6), 16),
  };
}

function rgbToHsl(r: number, g: number, b: number) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (max === rn) h = ((gn - bn) / d) % 6;
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return { h, s, l };
}

function hueDist(a: number, b: number) {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

function swatch(name: string, hex: string): Swatch {
  const { r, g, b } = hexToRgb(hex);
  const hsl = rgbToHsl(r, g, b);
  return { name, hex: hex.toLowerCase(), ...hsl };
}

const LIBRARY: Swatch[] = [
  ...PAINT_LIBRARY.flat().map((p) => swatch(p.name, p.hex)),
  ...PAPERS.map((p) => swatch(p.name, p.hex)),
  ...GREYS.map((hex) => swatch('Grey', hex)),
];

function sameHex(a: string, b: string) {
  return a.replace('#', '').toLowerCase() === b.replace('#', '').toLowerCase();
}

function frameFor(ground: Swatch, artH: number | null): FrameTone {
  const hue = artH ?? ground.h;
  const warm = hue < 70 || hue > 330;
  const cool = hue > 170 && hue < 260;
  if (ground.l > 0.7) return 'dark';
  if (warm && ground.l < 0.24 && Math.random() < 0.34) return 'gold';
  if (cool && ground.l < 0.24 && Math.random() < 0.34) return 'silver';
  if (ground.l < 0.12) return 'light';
  return 'med';
}

/** A quiet ground from the paint library. The picture decides the hue. The wall stays softer than the work. */
export function pickGround(
  art: { h: number | null; l: number; chroma: number } | null,
  previous: { hex: string; h: number; l: number } | null,
): WallGround {
  const artH = art?.h ?? null;
  const artL = art?.l ?? 0.4;
  const chroma = art?.chroma ?? 0;
  let wantPale = artL < 0.46;
  if (artL > 0.62) wantPale = false;
  else if (chroma < 0.2 && artL < 0.52) wantPale = Math.random() < 0.62;
  else if (artL >= 0.46 && artL <= 0.62) wantPale = Math.random() < 0.3;

  const pool = LIBRARY.filter((g) => {
    // Grey steps 7–10 sit between the pale and deep cutoffs, and step 11 is a touch too saturated for the pale rule. Keep every grey step eligible on its own side of the row.
    if (g.name === 'Grey') return wantPale ? g.l >= 0.7 : g.l < 0.7;
    if (wantPale) return g.l >= 0.72 && g.s <= 0.2;
    if (g.l > 0.3) return false;
    if (g.s <= 0.22) return true;
    if (artH == null) return false;
    return hueDist(g.h, artH) < 24 && g.s <= 0.62;
  });
  const ranked = (pool.length ? pool : LIBRARY).slice().sort((a, b) => {
    const score = (g: Swatch) => {
      const hd = artH == null ? 24 : hueDist(g.h, artH);
      const targetL = wantPale ? 0.84 : 0.16;
      return hd * 1.5 + Math.abs(g.l - targetL) * 46 + g.s * 18;
    };
    return score(a) - score(b);
  });
  const chosen =
    ranked.find((g) => {
      if (previous && sameHex(g.hex, previous.hex)) return false;
      if (!previous) return true;
      return hueDist(g.h, previous.h) > 12 || Math.abs(g.l - previous.l) > 0.1;
    }) ?? ranked[0];
  // A neutral picture used to land on a near-grey paint and then skip the grey row, because those steps sit too close in hue to win the next draw. Quiet art walks the grey steps so each of the 11 can come up. Coloured art still uses the paint score above.
  const neutral = artH == null || chroma < 0.12;
  const greyRow = GREYS.map((hex) => LIBRARY.find((g) => g.name === 'Grey' && sameHex(g.hex, hex))).filter(
    (g): g is Swatch => Boolean(g && (wantPale ? g.l >= 0.7 : g.l < 0.7)),
  );
  if (neutral && greyRow.length) {
    const prevGrey = previous ? greyRow.findIndex((g) => sameHex(g.hex, previous.hex)) : -1;
    if (prevGrey >= 0) {
      const next = greyRow[(prevGrey + 1) % greyRow.length];
      return { ...next, frame: frameFor(next, artH) };
    }
    const targetL = wantPale ? 0.84 : 0.16;
    const nearest = greyRow.slice().sort((a, b) => Math.abs(a.l - targetL) - Math.abs(b.l - targetL))[0];
    if (Math.abs(nearest.l - targetL) <= Math.abs(chosen.l - targetL) + 0.05) {
      return { ...nearest, frame: frameFor(nearest, artH) };
    }
  }
  return { ...chosen, frame: frameFor(chosen, artH) };
}

const sampleCache = new Map<string, { h: number; s: number; l: number }[] | null>();

function sampleTarget(work: ExploreWork): string {
  const sources = viewStillSources(work);
  const still = sources.find((url) => !/\.gif(\?|$)/i.test(url)) || sources[0] || '';
  return catalogueThumbUrl(still, 48) || still;
}

async function sampleUrl(url: string): Promise<{ h: number; s: number; l: number }[] | null> {
  if (typeof window === 'undefined' || !url) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 2200);
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 12;
        canvas.height = 12;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, 12, 12);
        const data = ctx.getImageData(0, 0, 12, 12).data;
        const pixels: { h: number; s: number; l: number }[] = [];
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 200) continue;
          pixels.push(rgbToHsl(data[i], data[i + 1], data[i + 2]));
        }
        resolve(pixels.length ? pixels : null);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

export async function matchWall(
  works: ExploreWork[],
  previous: { hex: string; h: number; l: number } | null,
): Promise<WallGround> {
  const pixels: { h: number; s: number; l: number }[] = [];
  await Promise.all(
    works.slice(0, 4).map(async (work) => {
      if (sampleCache.has(work.id)) {
        const cached = sampleCache.get(work.id);
        if (cached) pixels.push(...cached);
        return;
      }
      const sample = await sampleUrl(sampleTarget(work));
      sampleCache.set(work.id, sample);
      if (sample) pixels.push(...sample);
    }),
  );
  if (!pixels.length) return pickGround(null, previous);
  const chromatic = pixels.filter((p) => p.s > 0.12 && p.l > 0.05 && p.l < 0.95);
  let h: number | null = null;
  if (chromatic.length) {
    let x = 0;
    let y = 0;
    for (const p of chromatic) {
      const a = (p.h * Math.PI) / 180;
      x += Math.cos(a) * p.s;
      y += Math.sin(a) * p.s;
    }
    h = (Math.atan2(y, x) * 180) / Math.PI;
    if (h < 0) h += 360;
  }
  const l = pixels.reduce((sum, p) => sum + p.l, 0) / pixels.length;
  return pickGround({ h, l, chroma: chromatic.length / pixels.length }, previous);
}
