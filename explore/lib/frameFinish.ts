import type { CSSProperties } from 'react';

export type FrameTone = 'dark' | 'med' | 'light' | 'silver' | 'gold';

type NeutralTone = 'dark' | 'med' | 'light';

export type FrameFinish = {
  shadow: string;
  metal: [number, string][];
  edge: string;
  highlight: string;
  shade: string;
  mat: string;
  well: string;
};

const BASE: Record<FrameTone, FrameFinish> = {
  dark: {
    shadow: 'rgba(0,0,0,0.38)',
    metal: [
      [0, '#3a3c40'],
      [0.22, '#26282c'],
      [0.55, '#18191c'],
      [0.82, '#101114'],
      [1, '#0a0a0c'],
    ],
    edge: 'rgba(255,255,255,0.08)',
    highlight: 'rgba(255,255,255,0.1)',
    shade: 'rgba(0,0,0,0.5)',
    mat: '#0c0c0e',
    well: '#050506',
  },
  med: {
    shadow: 'rgba(0,0,0,0.32)',
    metal: [
      [0, '#c8c4be'],
      [0.22, '#a8a49e'],
      [0.52, '#88847e'],
      [0.78, '#5c5854'],
      [1, '#3a3836'],
    ],
    edge: 'rgba(255,255,255,0.08)',
    highlight: 'rgba(255,255,255,0.22)',
    shade: 'rgba(0,0,0,0.42)',
    mat: '#141416',
    well: '#080809',
  },
  light: {
    shadow: 'rgba(40,32,24,0.14)',
    metal: [
      [0, '#e4ded2'],
      [0.3, '#c8c0b2'],
      [0.62, '#a89e90'],
      [1, '#6e665c'],
    ],
    edge: 'rgba(40,32,24,0.28)',
    highlight: 'rgba(255,255,255,0.32)',
    shade: 'rgba(0,0,0,0.36)',
    mat: '#efe8dc',
    well: '#e4ddd0',
  },
  /** Brushed aluminium. The stops stay close so the face reads flat, with a cool edge. */
  silver: {
    shadow: 'rgba(20,24,28,0.22)',
    metal: [
      [0, '#d8dce0'],
      [0.42, '#c5c9ce'],
      [0.74, '#b0b5bb'],
      [1, '#9aa0a6'],
    ],
    edge: 'rgba(255,255,255,0.42)',
    highlight: 'rgba(255,255,255,0.28)',
    shade: 'rgba(40,44,48,0.28)',
    mat: '#e7eaee',
    well: '#d5d9de',
  },
  /** Champagne, brushed. Pale at the light and brown in the shade, never costume yellow. */
  gold: {
    shadow: 'rgba(48,32,12,0.24)',
    metal: [
      [0, '#f0e2c8'],
      [0.28, '#d4b483'],
      [0.58, '#b8894e'],
      [0.82, '#8d6434'],
      [1, '#5e4122'],
    ],
    edge: 'rgba(90,60,24,0.4)',
    highlight: 'rgba(255,248,236,0.5)',
    shade: 'rgba(70,40,12,0.42)',
    mat: '#f6f1e8',
    well: '#e7dcc8',
  },
};

function parseHex(hex: string): [number, number, number] | null {
  const n = hex.replace('#', '').trim();
  if (n.length === 3) {
    return [
      parseInt(n[0] + n[0], 16),
      parseInt(n[1] + n[1], 16),
      parseInt(n[2] + n[2], 16),
    ];
  }
  if (n.length < 6) return null;
  return [
    parseInt(n.slice(0, 2), 16),
    parseInt(n.slice(2, 4), 16),
    parseInt(n.slice(4, 6), 16),
  ];
}

function toHex(rgb: [number, number, number]): string {
  return `#${rgb.map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0')).join('')}`;
}

function lum(rgb: [number, number, number]): number {
  return (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
}

function mix(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

const GAP = 0.3;
const FLOOR = 0.08;
const CEIL = 0.92;
const APART = 0.15;

function clampL(n: number): number {
  return Math.max(FLOOR, Math.min(CEIL, n));
}

/**
 * Dark, med, and light each keep a clear step from the wall.
 * On a near-black wall they stack upward (dark is graphite, not black).
 * On a near-white wall they stack downward (light is taupe, not white).
 */
function toneTargets(wallL: number): Record<NeutralTone, number> {
  const canBelow = wallL - GAP >= FLOOR + 0.02;
  const canAbove = wallL + GAP <= CEIL - 0.02;
  if (!canBelow && canAbove) {
    const dark = clampL(wallL + GAP);
    const med = clampL(dark + APART);
    const light = clampL(Math.max(med + APART, dark + APART * 2));
    return { dark, med, light };
  }
  if (canBelow && !canAbove) {
    const light = clampL(wallL - GAP);
    const med = clampL(light - APART);
    const dark = clampL(Math.min(med - APART, light - APART * 2));
    return { dark, med, light };
  }
  let dark = clampL(Math.min(0.2, wallL - GAP));
  let light = clampL(Math.max(0.76, wallL + GAP));
  let med = 0.5;
  if (Math.abs(med - wallL) < GAP) {
    med = wallL >= 0.5 ? wallL - GAP - APART * 0.35 : wallL + GAP + APART * 0.35;
  } else if (med > wallL) {
    med = Math.max(med, wallL + GAP);
  } else {
    med = Math.min(med, wallL - GAP);
  }
  med = clampL(med);
  if (med < dark + APART * 0.8) med = clampL(dark + APART);
  if (light < med + APART * 0.8) light = clampL(med + APART);
  if (light > CEIL) {
    light = CEIL;
    med = clampL(Math.min(med, light - APART));
    dark = clampL(Math.min(dark, med - APART));
  }
  return { dark, med, light };
}

function shiftStop(
  rgb: [number, number, number],
  fromL: number,
  toL: number,
): [number, number, number] {
  const toward: [number, number, number] = toL >= fromL ? [255, 250, 242] : [8, 8, 10];
  const span = lum(toward) - fromL;
  if (Math.abs(span) < 0.02 || Math.abs(toL - fromL) < 0.015) return rgb;
  const t = Math.max(0, Math.min(0.96, (toL - fromL) / span));
  return mix(rgb, toward, t);
}

/** Keep a highlight and a shade after the metal has been pushed off the wall. */
function withBevel(
  rgbs: [number, number, number][],
  minSpread = 0.16,
): [number, number, number][] {
  const levels = rgbs.map(lum);
  const mean = levels.reduce((n, v) => n + v, 0) / levels.length;
  const spread = Math.max(...levels) - Math.min(...levels);
  if (spread >= minSpread || rgbs.length < 2) return rgbs;
  return rgbs.map((rgb, i) => {
    const u = i / (rgbs.length - 1);
    const next = Math.max(0.04, Math.min(0.96, mean + (0.5 - u) * minSpread));
    return shiftStop(rgb, lum(rgb), next);
  });
}

/** Silver and gold keep their colour. They only step lighter or darker when the wall is the same value. */
function preciousFinish(tone: 'silver' | 'gold', wallHex?: string): FrameFinish {
  const base = BASE[tone];
  const wall = wallHex ? parseHex(wallHex) : null;
  const wallL = wall ? lum(wall) : 0.3;
  const metals = base.metal.map(([, c]) => parseHex(c) || ([180, 180, 184] as [number, number, number]));
  const mean: [number, number, number] = [
    metals.reduce((n, m) => n + m[0], 0) / metals.length,
    metals.reduce((n, m) => n + m[1], 0) / metals.length,
    metals.reduce((n, m) => n + m[2], 0) / metals.length,
  ];
  const fromL = lum(mean);
  let factor = 1;
  if (Math.abs(fromL - wallL) < 0.1) {
    const target = wallL > 0.5 ? Math.max(0.28, fromL - 0.12) : Math.min(0.82, fromL + 0.1);
    factor = target / Math.max(fromL, 0.08);
  }
  const scaled = metals.map(
    (rgb) => rgb.map((c) => Math.max(0, Math.min(255, c * factor))) as [number, number, number],
  );
  const shaped = tone === 'gold' ? withBevel(scaled, 0.14) : scaled;
  return {
    ...base,
    metal: base.metal.map(([stop], i) => [stop, toHex(shaped[i])]),
  };
}

/** Moulding stays at least ~30% luminance away from the wall, with the bevel intact. */
export function contrastFinish(tone: FrameTone, wallHex?: string): FrameFinish {
  if (tone === 'silver' || tone === 'gold') return preciousFinish(tone, wallHex);
  const base = BASE[tone];
  const wall = wallHex ? parseHex(wallHex) : null;
  const wallL = wall ? lum(wall) : tone === 'dark' ? 0.55 : 0.12;
  const metals = base.metal.map(([, c]) => parseHex(c) || ([16, 16, 18] as [number, number, number]));
  const mean: [number, number, number] = [
    metals.reduce((n, m) => n + m[0], 0) / metals.length,
    metals.reduce((n, m) => n + m[1], 0) / metals.length,
    metals.reduce((n, m) => n + m[2], 0) / metals.length,
  ];
  const fromL = lum(mean);
  const target = toneTargets(wallL)[tone];
  const shifted = withBevel(metals.map((rgb) => shiftStop(rgb, fromL, target)));
  const metal: [number, string][] = base.metal.map(([stop], i) => [stop, toHex(shifted[i])]);
  const lighter = target > wallL + 0.05;
  return {
    ...base,
    metal,
    edge: lighter ? 'rgba(255,255,255,0.5)' : 'rgba(24,18,14,0.62)',
    highlight: lighter ? 'rgba(255,255,255,0.46)' : 'rgba(255,255,255,0.26)',
    shade: lighter ? 'rgba(0,0,0,0.5)' : 'rgba(0,0,0,0.42)',
  };
}

export function frameCssVars(wallHex: string, tone: FrameTone): CSSProperties {
  const f = contrastFinish(tone, wallHex);
  const grad = f.metal.map(([s, c]) => `${c} ${Math.round(s * 100)}%`).join(', ');
  return {
    ['--frame-metal' as string]: `linear-gradient(155deg, ${grad})`,
    ['--frame-edge' as string]: f.edge,
    ['--frame-hi' as string]: f.highlight,
    ['--frame-shade' as string]: f.shade,
    ['--frame-mat' as string]: f.mat,
  };
}
