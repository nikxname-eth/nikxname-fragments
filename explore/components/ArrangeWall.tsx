import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { getBlossomCanvasWork, type ExploreWork } from '../config/catalog';
import {
  catalogueThumbUrl,
  defaultTierId,
  isVideoWork,
  lowerTierId,
  mediaTiersFor,
  type MediaTierId,
} from '../lib/mediaUrl';
import { captureHang, deliverHangFile, deliverPhoneFiles, downloadPreparedFile, hangSaveIsPhone, stagePhoneVideo, type HangFile, type HangLight } from '../lib/captureHang';
import { isUploadWork, useDeviceUploads } from '../lib/fieldUploads';
import { hangFor } from '../lib/hang';
import { largestRowSum, layoutFor, readWallLayouts, writeWallLayout } from '../lib/hang-layouts';
import { HangLayoutPicker } from './HangLayoutPicker';
import { frameCssVars, type FrameTone } from '../lib/frameFinish';
import { PAPER_IDS, type GardenWall } from '../lib/gardenWalls';
import { PAINT_LIBRARY } from '../lib/paintLibrary';
import { LookBook } from './LookBook';
import { WayArrow } from './Marks';
import { SitLine } from './SitLine';
import { matchWall } from '../lib/wallMatch';

type WallPaper = {
  id: string;
  name: string;
  src?: string;
  fill?: string;
  hex: string;
  chip?: string;
  pale: boolean;
};

export const WALL_PAPERS: WallPaper[] = [
  { id: 'linen', name: 'Linen', src: '/garden/walls/linen.webp', hex: '#e6ded0', chip: '#e1dacd', pale: true },
  { id: 'plaster', name: 'Plaster', src: '/garden/walls/plaster.webp', hex: '#d2ccc2', chip: '#cfcac2', pale: true },
  { id: 'clay', name: 'Clay wash', src: '/garden/walls/clay.webp', hex: '#c4b09a', chip: '#c3b19e', pale: true },
  { id: 'slate', name: 'Slate lime', src: '/garden/walls/slate.webp', hex: '#4a4e54', chip: '#5c5f65', pale: false },
  { id: 'gallery-green', name: 'Old Master Green', src: '/garden/walls/gallery-green.webp', hex: '#2F3A33', chip: '#2f3a32', pale: false },
  { id: 'charcoal', name: 'Charcoal', src: '/garden/walls/charcoal.webp', hex: '#1a1c20', chip: '#2d2f33', pale: false },
  { id: 'umber', name: 'Umber', src: '/garden/walls/umber.webp', hex: '#3a342e', chip: '#4e4843', pale: false },
  {
    id: 'air',
    name: 'Air',
    hex: '#e7eef6',
    pale: true,
    fill: 'linear-gradient(180deg, #f7f5f0 0%, #e7eef6 100%)',
  },
  {
    id: 'wine',
    name: 'Wine',
    hex: '#5c102c',
    pale: false,
    fill: 'linear-gradient(165deg, #2a0814 0%, #6e1834 48%, #1a060e 100%)',
  },
];

const TUCKED_PAPERS = ['plaster', 'charcoal', 'wine'];

function gradientPlate(fill: string): HTMLCanvasElement | null {
  const matched = fill.match(/linear-gradient\(([-\d.]+)deg,\s*(.+)\)/);
  if (!matched) return null;
  const stops = [...matched[2].matchAll(/(#[0-9a-fA-F]{3,8})\s+([\d.]+)%/g)];
  if (stops.length < 2) return null;
  const plate = document.createElement('canvas');
  plate.width = 720;
  plate.height = 720;
  const ctx = plate.getContext('2d');
  if (!ctx) return null;
  const rad = ((Number(matched[1]) - 90) * Math.PI) / 180;
  const x = Math.cos(rad);
  const y = Math.sin(rad);
  const wash = ctx.createLinearGradient(360 - x * 360, 360 - y * 360, 360 + x * 360, 360 + y * 360);
  for (const stop of stops) wash.addColorStop(Number(stop[2]) / 100, stop[1]);
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, 720, 720);
  return plate;
}

export function paperStyle(p: WallPaper): React.CSSProperties {
  return {
    backgroundColor: p.hex,
    backgroundImage: p.fill || (p.src ? `url(${p.src})` : undefined),
    backgroundSize: 'cover',
    backgroundPosition: 'center',
  };
}

function chipStyle(p: WallPaper): React.CSSProperties {
  if (p.chip) return { backgroundColor: p.chip };
  return paperStyle(p);
}

const WALLS = [
  '#0e0f12',
  '#16181c',
  '#1e2126',
  '#282c32',
  '#343840',
  '#434850',
  '#66625e',
  '#8a8580',
  '#a09d99',
  '#c9c7c3',
  '#eeeae4',
] as const;

/** Named wall colours, then the ramp library behind More. */
const PAINT_CHART: { name: string; hex: string }[][] = [
  [
    { name: 'Night Wall', hex: '#1E2126' },
    { name: 'Hedge', hex: '#323A34' },
    { name: 'Topiary', hex: '#444E3C' },
    { name: 'Deep Water', hex: '#223038' },
    { name: 'Studio Iron', hex: '#36383C' },
    { name: 'Walnut', hex: '#463830' },
    { name: 'Weathered Step', hex: '#867E74' },
    { name: 'Old Pier', hex: '#6A6058' },
    { name: 'Smoke', hex: '#646260' },
    { name: 'Gesso', hex: '#F0EBE0' },
    { name: 'Studio Wall', hex: '#D4CEC4' },
  ],
  [
    { name: 'Tumbled Glass', hex: '#C8D0C8' },
    { name: 'Glasshouse', hex: '#C4D0CC' },
    { name: 'Pool Tile', hex: '#A4B8B2' },
    { name: 'Open Window', hex: '#9CB8BC' },
    { name: 'Shallows', hex: '#6AADB8' },
    { name: 'Ebb Water', hex: '#5A8E98' },
    { name: 'Pond Water', hex: '#5A847C' },
    { name: 'Harbour Stone', hex: '#4A7888' },
    { name: 'Kelp', hex: '#3C6C74' },
    { name: 'Dusk Pool', hex: '#3E5C64' },
    { name: 'Conservatory', hex: '#2C5E5C' },
  ],
  [
    { name: 'Pear Skin', hex: '#C0C4A4' },
    { name: 'Cut Grass', hex: '#A8B07C' },
    { name: 'Wall Lichen', hex: '#8E8E64' },
    { name: 'Herb Bed', hex: '#7A8C54' },
    { name: 'Climbing Ivy', hex: '#5A7A3C' },
    { name: 'Laurel', hex: '#4C6840' },
    { name: 'Cypress Shade', hex: '#4E5C4A' },
    { name: 'Topiary', hex: '#444E3C' },
    { name: 'Steeped Leaf', hex: '#4E5824' },
    { name: 'Hedge', hex: '#323A34' },
  ],
  [
    { name: 'Ash', hex: '#BEB4A8' },
    { name: 'Sandstone', hex: '#B4A090' },
    { name: 'Dry Reed', hex: '#A89270' },
    { name: 'Fawn', hex: '#94826C' },
    { name: 'Tobacco', hex: '#5C4A3A' },
    { name: 'Bitter Olive', hex: '#52501C' },
    { name: 'Walnut', hex: '#463830' },
    { name: 'Cast Shadow', hex: '#423C38' },
    { name: 'Burnt Timber', hex: '#322A2C' },
    { name: 'Yew Shade', hex: '#243420' },
    { name: 'Black Coffee', hex: '#241C18' },
  ],
  [
    { name: 'Clean Sheet', hex: '#F3F2ED' },
    { name: 'Page One', hex: '#F2F3EE' },
    { name: 'Gesso', hex: '#F0EBE0' },
    { name: 'Pressed Cotton', hex: '#EFECE3' },
    { name: 'Milk Glass', hex: '#EDEAE0' },
    { name: 'Chalk Line', hex: '#E8E4DB' },
    { name: 'Whitewash', hex: '#E6E2D8' },
    { name: "Tailor's Chalk", hex: '#E6DED2' },
    { name: 'Cotton Hour', hex: '#E8DECF' },
    { name: 'Parchment', hex: '#E4DCCE' },
    { name: 'Morning Hush', hex: '#E3D7C3' },
  ],
  [
    { name: 'Fossil Dust', hex: '#DBD6CC' },
    { name: 'Tide Line', hex: '#D6D0C2' },
    { name: 'Studio Wall', hex: '#D4CEC4' },
    { name: 'Slaked Chalk', hex: '#D2CCC0' },
    { name: 'Raw Canvas', hex: '#D8CCB8' },
    { name: 'Riverbed', hex: '#C8C0B4' },
    { name: 'Studio Floor', hex: '#C8BCA8' },
    { name: 'Raffia', hex: '#D0C09C' },
    { name: 'Hemp', hex: '#C4B49A' },
    { name: 'Rolled Oats', hex: '#C8B294' },
    { name: 'Dry Stone', hex: '#C0B092' },
  ],
  [
    { name: 'Butter Light', hex: '#E0D2A0' },
    { name: 'Brass Lamp', hex: '#E6C898' },
    { name: 'Straw Hat', hex: '#C4AE82' },
    { name: 'Gilded Hem', hex: '#C8B060' },
  ],
  [
    { name: 'Candle Wax', hex: '#E8D0B8' },
    { name: 'Kiln Dust', hex: '#D6B49E' },
    { name: 'Nude Study', hex: '#DDB8A8' },
    { name: 'Powder Room', hex: '#D8B0A8' },
    { name: 'Sun Faded', hex: '#C09880' },
    { name: 'Potting Shed', hex: '#C45E46' },
    { name: 'Cask', hex: '#725438' },
    { name: 'Dark Roast', hex: '#6E4624' },
    { name: 'Cigar Box', hex: '#52281C' },
  ],
  [
    { name: 'Tea Rose', hex: '#D8B4BA' },
    { name: 'Rouge Dust', hex: '#C89094' },
    { name: 'Smoked Rose', hex: '#A8625C' },
    { name: 'Pomegranate', hex: '#A02830' },
    { name: 'Kiln Red', hex: '#9C3E30' },
    { name: 'Supper Red', hex: '#862820' },
    { name: 'Opera Box', hex: '#8E1A32' },
    { name: 'Dusk Rouge', hex: '#722E36' },
    { name: 'Rust Door', hex: '#662820' },
    { name: 'Cellar Door', hex: '#4A0C16' },
  ],
  [
    { name: 'Opal Hour', hex: '#FBF6F4' },
    { name: 'Rose Water', hex: '#F6D4CE' },
    { name: 'Peach Stone', hex: '#E8A49C' },
    { name: 'Poppy Petal', hex: '#D06868' },
    { name: 'Lipstick', hex: '#902730' },
    { name: 'Red Hearth', hex: '#780F1B' },
    { name: 'Velvet Red', hex: '#630B15' },
    { name: 'Red Reserve', hex: '#4E0811' },
    { name: 'Midnight Rouge', hex: '#39060C' },
    { name: 'Last Ember', hex: '#260509' },
    { name: 'Soot', hex: '#150305' },
  ],
  [
    { name: 'Silk Robe', hex: '#D8CCD0' },
    { name: 'Lilac Dust', hex: '#C4B4BC' },
    { name: 'Mauve Hour', hex: '#A07C90' },
    { name: 'Rhubarb', hex: '#8E6A78' },
    { name: 'Plum Night', hex: '#5C3048' },
    { name: 'Fig', hex: '#542C40' },
    { name: 'Shadow Plum', hex: '#4E3C4C' },
    { name: 'Velvet Dusk', hex: '#3C2848' },
    { name: 'Dark Merlot', hex: '#3A2432' },
    { name: 'Plum Black', hex: '#2C1824' },
    { name: 'Blackberry Ink', hex: '#24181E' },
  ],
  [
    { name: 'Camellia', hex: '#F8F1F3' },
    { name: 'Petal Wash', hex: '#F0D5DC' },
    { name: 'Rosé Hour', hex: '#E2A8B8' },
    { name: 'Peony Petal', hex: '#C46A84' },
    { name: 'Pinot', hex: '#9A3054' },
    { name: 'Vintage Red', hex: '#7A1838' },
    { name: 'Decanter', hex: '#5C102C' },
    { name: 'Left Bank', hex: '#420C20' },
    { name: 'Cellar Floor', hex: '#2E0816' },
    { name: 'Black Vintage', hex: '#1C040E' },
    { name: 'Wine Cave', hex: '#120308' },
  ],
  [
    { name: 'Glazed Light', hex: '#D4DCE4' },
    { name: 'Rain Window', hex: '#B0BCC8' },
    { name: 'Overcast Bay', hex: '#8CA4B8' },
    { name: 'Willow Plate', hex: '#6A8AA8' },
    { name: 'Twilight', hex: '#3C4C78' },
    { name: 'Open Water', hex: '#2C5E94' },
    { name: 'Sailcloth', hex: '#244C7C' },
    { name: 'Cathedral Blue', hex: '#163E82' },
    { name: 'Midnight Hour', hex: '#22304C' },
    { name: 'Deep Water', hex: '#223038' },
    { name: 'Deep Harbour', hex: '#1C2A36' },
  ],
  [
    { name: 'Glass Morning', hex: '#F3F6FC' },
    { name: 'Cold Morning', hex: '#E3EBF8' },
    { name: 'Hydrangea', hex: '#C5D4F4' },
    { name: 'Cobalt Room', hex: '#002FA7' },
    { name: 'Blue Hour', hex: '#001C78' },
    { name: 'Fountain Ink', hex: '#001048' },
    { name: 'Night Swim', hex: '#000614' },
  ],
  [
    { name: 'Marble Dust', hex: '#C6C1B6' },
    { name: 'Plinth', hex: '#B4AEA2' },
    { name: 'Quarry', hex: '#B4ACA0' },
    { name: 'Lead Light', hex: '#A8A89C' },
    { name: 'Cut Stone', hex: '#A49C8C' },
    { name: 'Weathered Step', hex: '#867E74' },
    { name: 'Smoke', hex: '#646260' },
    { name: 'Old Pier', hex: '#6A6058' },
    { name: 'Graphite', hex: '#4E5052' },
    { name: 'Studio Iron', hex: '#36383C' },
    { name: 'Ink Well', hex: '#161616' },
  ],
];

function sameHex(a: string, b: string) {
  return a.replace('#', '').toLowerCase() === b.replace('#', '').toLowerCase();
}

function isPaleHex(hex: string) {
  const n = hex.replace('#', '');
  if (n.length < 6) return false;
  const r = parseInt(n.slice(0, 2), 16);
  const g = parseInt(n.slice(2, 4), 16);
  const b = parseInt(n.slice(4, 6), 16);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.52;
}

function channelLuma(channel: number) {
  const s = channel / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(hex: string) {
  const n = hex.replace('#', '');
  const rgb = [0, 2, 4].map((at) => parseInt(n.slice(at, at + 2), 16));
  return 0.2126 * channelLuma(rgb[0]) + 0.7152 * channelLuma(rgb[1]) + 0.0722 * channelLuma(rgb[2]);
}

function contrastLuma(a: number, b: number) {
  const lighter = Math.max(a, b);
  const darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
}

function hexRgb(hex: string) {
  const n = hex.replace('#', '');
  return [0, 2, 4].map((at) => parseInt(n.slice(at, at + 2), 16));
}

function rgbLuma(rgb: number[]) {
  return 0.2126 * channelLuma(rgb[0]) + 0.7152 * channelLuma(rgb[1]) + 0.0722 * channelLuma(rgb[2]);
}

function mixRgb(fg: number[], bg: number[], alpha: number) {
  return fg.map((channel, i) => Math.round(channel * alpha + bg[i] * (1 - alpha)));
}

function alphaFor(fg: number[], bg: number[], start: number, floor: number) {
  const bgL = rgbLuma(bg);
  let alpha = start;
  for (let step = Math.round(start * 100); step <= 100; step += 1) {
    alpha = step / 100;
    if (contrastLuma(rgbLuma(mixRgb(fg, bg, alpha)), bgL) >= floor) break;
  }
  return alpha;
}

const INK_LIGHT = '#f4f1ec';
const INK_DARK = '#1c1a20';
const INK_LIGHT_L = relativeLuminance(INK_LIGHT);
const INK_DARK_L = relativeLuminance(INK_DARK);

function uiSurface(hex: string) {
  const luma = relativeLuminance(hex);
  const lightScore = contrastLuma(luma, INK_LIGHT_L);
  const darkScore = contrastLuma(luma, INK_DARK_L);
  let lightInk = luma < 0.4;
  if (luma >= 0.3 && luma <= 0.5) lightInk = lightScore >= darkScore;
  const ink = lightInk ? '244,241,236' : '28,26,32';
  const opposite = lightInk ? '28,26,32' : '244,241,236';
  const inkRgb = lightInk ? [244, 241, 236] : [28, 26, 32];
  const surface = hexRgb(hex);
  const soft = alphaFor(inkRgb, surface, 0.72, 4.5);
  const line = alphaFor(inkRgb, surface, 0.38, 3);
  return {
    ['--ui-ink' as string]: lightInk ? INK_LIGHT : INK_DARK,
    ['--ui-ink-soft' as string]: `rgba(${ink},${soft})`,
    ['--ui-line' as string]: `rgba(${ink},${line})`,
    ['--ui-fill' as string]: `rgba(${opposite},.10)`,
    ['--ui-shadow' as string]: luma >= 0.3 && luma <= 0.5 ? `0 0 1px rgba(${opposite},.30)` : 'none',
  };
}

export type KeptWallDraft = {
  id?: string;
  frames: 2 | 3 | 4 | 5;
  workIds: string[];
  wall: string;
  paper: GardenWall['paper'];
  frame: GardenWall['frame'];
  hang: number;
};

type Props = {
  works: ExploreWork[];
  catalogue?: ExploreWork[];
  seed?: ExploreWork | ExploreWork[] | null;
  recall?: (GardenWall & { works: ExploreWork[] }) | null;
  locked?: boolean;
  onKeep?: (draft: KeptWallDraft) => Promise<string | void>;
  startFrames?: HangCount;
  name?: string;
  onClose: () => void;
  onObserve?: (work: ExploreWork) => void;
  closeLabel?: string;
  /** Field desk: no Garden link. Wide screens keep the full bar; narrow screens use the room panel. */
  sparse?: boolean;
  /** Device pictures in the catalogue drawer. Off everywhere except the private desk. */
  uploads?: boolean;
  /** Rendered after Sit. Omitted everywhere except the private desk. */
  headerExtra?: ReactNode;
};

function workHangsMotion(work: ExploreWork | null | undefined): boolean {
  if (!work) return false;
  if (isVideoWork(work)) return true;
  const motion = work.motionUrl || '';
  if (motion && (/\.gif(\?|$)/i.test(motion) || motion.startsWith('blob:') || motion.startsWith('data:'))) {
    return true;
  }
  return [work.coverUrl, work.mediaUrl, work.originCoverUrl, work.motionUrl].some((u) =>
    /\.gif(\?|$)/i.test(u || ''),
  );
}

const EMPTY_AR = 4 / 5;

function stillCoverSrc(work: ExploreWork): string {
  const list = [work.coverUrl, work.originCoverUrl];
  for (const u of list) {
    if (!u) continue;
    if (/\.(mp4|webm|mov)(\?|$)/i.test(u)) continue;
    if (u.startsWith('blob:') && isVideoWork(work) && u === work.mediaUrl) continue;
    return u;
  }
  return '';
}

function cover(work: ExploreWork, wide = false) {
  const raw = stillCoverSrc(work);
  if (!raw) return '';
  return (wide ? catalogueThumbUrl(raw, 900) : catalogueThumbUrl(raw, 280)) || raw;
}

function hangSources(work: ExploreWork): string[] {
  if (isUploadWork(work)) return [];
  const hang = hangFor(work);
  if (!hang) return [];
  return [hang.url1280, hang.url];
}

function hangStill(work: ExploreWork, step = 0): string {
  const sources = hangSources(work);
  return sources[step] || '';
}

/** A fresh request for the same file, past a failed attempt the browser kept. */
function withAgain(url: string, n: number): string {
  if (!url || n <= 0 || url.startsWith('blob:') || url.startsWith('data:')) return url;
  return `${url}${url.includes('?') ? '&' : '?'}again=${n}`;
}

function ratioProbe(work: ExploreWork): string {
  const still = hangSources(work).find((url) => !/\.gif(\?|$)/i.test(url));
  return still ? catalogueThumbUrl(still, 96) || still : '';
}

type HangCount = 1 | 2 | 3 | 4 | 5;

/** Diptych and triptych most often. A single, four, or five now and then. */
const DRAW_COUNTS: HangCount[] = [2, 2, 2, 3, 3, 3, 4, 1, 5];

function shuffleWorks(list: ExploreWork[]): ExploreWork[] {
  const next = [...list];
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const held = next[i];
    next[i] = next[j];
    next[j] = held;
  }
  return next;
}

function canHang(work: ExploreWork): boolean {
  if (isUploadWork(work)) return Boolean(work.mediaUrl);
  if (hangSources(work).length > 0) return true;
  return isVideoWork(work) && mediaTiersFor(work).some((tier) => tier.kind === 'video' && tier.url);
}

function drawArrangement(pool: ExploreWork[], avoid: Set<string>): ExploreWork[] | null {
  const usable = pool.filter(canHang);
  if (!usable.length) return null;
  let count = DRAW_COUNTS[Math.floor(Math.random() * DRAW_COUNTS.length)];
  if (usable.length < count) count = Math.min(usable.length, 3) as HangCount;
  const bySeries = new Map<string, ExploreWork[]>();
  for (const work of usable) {
    const chapter = bySeries.get(work.seriesId) ?? [];
    chapter.push(work);
    bySeries.set(work.seriesId, chapter);
  }
  const chapters = [...bySeries.values()].filter((chapter) => chapter.length >= count);
  const source =
    Math.random() < 0.5 && chapters.length
      ? chapters[Math.floor(Math.random() * chapters.length)]
      : usable;
  const fresh = source.filter((work) => !avoid.has(work.id));
  const bag = fresh.length >= count ? fresh : source;
  const picked: ExploreWork[] = [];
  const seen = new Set<string>();
  for (const work of shuffleWorks(bag)) {
    if (seen.has(work.id)) continue;
    seen.add(work.id);
    picked.push(work);
    if (picked.length === count) break;
  }
  return picked.length ? picked : null;
}

const FRAME_TONES: { id: FrameTone; label: string }[] = [
  { id: 'dark', label: 'Dark' },
  { id: 'med', label: 'Med' },
  { id: 'light', label: 'Light' },
  { id: 'silver', label: 'Silver' },
  { id: 'gold', label: 'Gold' },
  { id: 'bronze', label: 'Bronze' },
  { id: 'float', label: 'Float' },
];

const HANG_LIGHTS: { id: HangLight; label: string }[] = [
  { id: 'gallery', label: 'Gallery' },
  { id: 'dim', label: 'Dim' },
  { id: 'spot', label: 'Spot' },
  { id: 'daylight', label: 'Daylight' },
];

const MAT_COLOURS: { id: string; name: string; hex: string | null }[] = [
  { id: 'frame', name: 'With the frame', hex: null },
  { id: 'white', name: 'White', hex: '#f6f3ec' },
  { id: 'ivory', name: 'Ivory', hex: '#f3eadc' },
  { id: 'linen', name: 'Linen', hex: '#e6ded0' },
  { id: 'charcoal', name: 'Charcoal', hex: '#2a2c30' },
  { id: 'black', name: 'Black', hex: '#0c0c0e' },
  { id: 'warm-white', name: 'Warm White', hex: '#EFEBE3' },
  { id: 'bone', name: 'Bone', hex: '#DCD2C0' },
  { id: 'none', name: 'None', hex: null },
];

function shownMat(id: string): string {
  if (id === 'grey') return 'warm-white';
  if (MAT_COLOURS.some((c) => c.id === id)) return id;
  return 'frame';
}

const FAMILIAR_ROOM = { paper: 'slate', wall: '#4a4e54', frame: 'dark' as const, mat: 'black' };
const FAMILIAR_TITLES = new Set(['bask', 'slow burn', 'coals', 'the next room']);
const FAMILIAR_IDS = new Set<string>();

function familiarWork(work: ExploreWork): boolean {
  if (FAMILIAR_IDS.has(work.id)) return true;
  const title = (work.title || '').replace(/\.[^.]+$/, '').trim().toLowerCase();
  return FAMILIAR_TITLES.has(title);
}

const ATELIER_HELP: { name: string; body: string }[] = [
  {
    name: 'Single, Diptych, Triptych',
    body: 'One frame, two, or three. The arrow beside them opens every hang: across, stacked, and a square of four. Fill every frame before you save.',
  },
  {
    name: 'Regular, X1, X2',
    body: 'How far the frames sit back inside the export. X2 leaves the most wall around them.',
  },
  {
    name: 'Dark, Med, Light, Silver, Gold',
    body: 'The finish of the frame.',
  },
  {
    name: 'Mat',
    body: 'The colour of the border between the picture and the frame.',
  },
  {
    name: 'Wall papers',
    body: 'The row on the bar: linen, plaster, clay, slate, and the colour washes.',
  },
  {
    name: 'More walls',
    body: 'The arrow beside the papers opens the grey ramp and the house paints.',
  },
  {
    name: 'Room',
    body: 'The ▤ button holds frame, mat, step, greys, papers, and paints when the window is too narrow for the top bar.',
  },
  {
    name: 'Guide',
    body: 'Draws the edge of the export, so the wall in the file is visible before you save.',
  },
  {
    name: 'Size',
    body: 'How large the frames are, and the space between them.',
  },
  {
    name: 'Round mat button',
    body: 'Switches between the usual gap and a wider mat.',
  },
  {
    name: 'Keep',
    body: 'Places a finished diptych or triptych on your garden.',
  },
  {
    name: 'Save',
    body: 'One file of the whole hang. The wall grows above and below until the file is no wider than 2:1, which is as wide as X will show in full. A still hang is a JPG. When any work moves, the file is one MP4.',
  },
  {
    name: 'Parts',
    body: 'One file for each frame, saved to Downloads, from two frames through five. A still frame is a JPG. A moving frame is an MP4 at that work’s own rate. Posted in order, the hang reads as a scroll.',
  },
  {
    name: '1080, 2K, 4K',
    body: 'Playback quality of a moving work on the wall. The choices appear when you touch that frame.',
  },
  {
    name: 'Draw',
    body: 'Hangs a chance arrangement from the catalogue, then a wall colour taken quietly from those pictures. A dark work is given air. A light work is given weight. The frame stays softer than the art. A diptych or a triptych comes up most often.',
  },
  {
    name: 'Sit',
    body: 'Draws a hang and a wall, then another after you have sat with it. A fine line under the bar shortens toward the right and the next hang arrives as it goes. Choose a frame or a layout yourself and the sequence stops.',
  },
  {
    name: 'Catalogue',
    body: 'The tab on the left opens the Nikxname works. Hang one into the selected frame, or observe it.',
  },
  {
    name: 'Works along the bottom',
    body: 'Click a frame, then a work. Drag a hung work onto another frame to swap them.',
  },
  {
    name: 'Fullscreen',
    body: 'The wall fills the screen.',
  },
  {
    name: 'Close',
    body: 'Leaves the Atelier.',
  },
];

/**
 * Near-future: left catalogue drawer (desktop + mobile) so patrons can hang
 * any Nikxname work without owning it. Red/green availability dots from a
 * Raster + ownership layer — browse-to-hang, then live sold/available.
 */
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** STORE zip. File bytes are copied as they are. */
export async function storePartsZip(files: HangFile[], zipName: string): Promise<HangFile> {
  if (files.length < 2) throw new Error('Nothing to pack');
  const enc = new TextEncoder();
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const day = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const locals: ArrayBuffer[] = [];
  const centrals: ArrayBuffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = enc.encode(file.filename);
    const data = new Uint8Array(await file.blob.arrayBuffer());
    if (name.length > 0xffff || data.length > 0xffffffff || offset > 0xffffffff) throw new Error('Part too large to zip');
    const crc = crc32(data);
    const local = new Uint8Array(30 + name.length);
    const view = new DataView(local.buffer);
    view.setUint32(0, 0x04034b50, true);
    view.setUint16(4, 20, true);
    view.setUint16(6, 0x0800, true);
    view.setUint16(8, 0, true);
    view.setUint16(10, time, true);
    view.setUint16(12, day, true);
    view.setUint32(14, crc, true);
    view.setUint32(18, data.length, true);
    view.setUint32(22, data.length, true);
    view.setUint16(26, name.length, true);
    view.setUint16(28, 0, true);
    local.set(name, 30);
    locals.push(local.buffer, data.buffer as ArrayBuffer);
    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, time, true);
    cv.setUint16(14, day, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint16(38, 0, true);
    cv.setUint32(42, offset, true);
    central.set(name, 46);
    centrals.push(central.buffer);
    offset += local.length + data.length;
  }
  const cdSize = centrals.reduce((sum, part) => sum + part.byteLength, 0);
  if (cdSize > 0xffffffff || offset > 0xffffffff) throw new Error('Part too large to zip');
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  const blob = new Blob([...locals, ...centrals, eocd.buffer], { type: 'application/zip' });
  if (!blob.size) throw new Error('Empty file');
  return { blob, filename: zipName };
}

function downloadName(file: HangFile): File {
  const lower = file.filename.toLowerCase();
  const type = lower.endsWith('.zip') ? 'application/zip' : lower.endsWith('.mp4') ? 'video/mp4' : file.blob.type || 'image/jpeg';
  if (file.blob instanceof File && file.blob.name === file.filename && file.blob.type === type) return file.blob;
  return new File([file.blob], file.filename, { type });
}

export function ArrangeWall({
  works,
  catalogue,
  seed,
  recall,
  locked = false,
  onKeep,
  startFrames = 1,
  name,
  onClose,
  onObserve,
  closeLabel = 'Close',
  sparse = false,
  uploads = false,
  headerExtra,
}: Props) {
  const [layoutId, setLayoutId] = useState(() => layoutFor(String(startFrames)).id);
  const hangLayout = layoutFor(layoutId);
  const count = hangLayout.count;
  const [wallColor, setWallColor] = useState<string>('#4a4e54');
  const [wallPaperId, setWallPaperId] = useState<string | null>('slate');
  const wallPaper = WALL_PAPERS.find((p) => p.id === wallPaperId) ?? null;
  const [frameTone, setFrameTone] = useState<FrameTone>('med');
  const [paintsOpen, setPaintsOpen] = useState(false);
  const [paintHint, setPaintHint] = useState<string | null>(null);
  const [slots, setSlots] = useState<(ExploreWork | null)[]>(() =>
    Array.from({ length: startFrames }, () => null),
  );
  const [active, setActive] = useState<number | null>(0);
  const [trayOpen, setTrayOpen] = useState(true);
  const [lookOpen, setLookOpen] = useState(false);
  const ownedIds = useMemo(() => {
    const ids = new Set<string>();
    for (const w of works) {
      ids.add(w.id);
      if (w.tokenId != null) ids.add(`${w.seriesId}-${w.tokenId}`);
    }
    return ids;
  }, [works]);
  const deviceUploads = useDeviceUploads(uploads);
  const deskWorks = useMemo(() => {
    if (!uploads || !deviceUploads.works.length) return works;
    const seen = new Set(works.map((work) => work.id));
    const extra = deviceUploads.works.filter((work) => !seen.has(work.id));
    return extra.length ? [...extra, ...works] : works;
  }, [works, uploads, deviceUploads.works]);
  const lookCatalogue = useMemo(() => {
    const base = catalogue?.length ? catalogue : works;
    if (!uploads || !deviceUploads.works.length) return base;
    const seen = new Set(base.map((work) => work.id));
    const extra = deviceUploads.works.filter((work) => !seen.has(work.id));
    return extra.length ? [...extra, ...base] : base;
  }, [catalogue, works, uploads, deviceUploads.works]);
  const [sitting, setSitting] = useState(false);
  const catalogueRef = useRef(lookCatalogue);
  catalogueRef.current = lookCatalogue;
  const drawnIds = useRef<Set<string>>(new Set());
  const shown = useRef<Set<string>>(new Set());
  const [watch, setWatch] = useState(false);
  const warmed = useRef<ExploreWork[] | null>(null);
  const drawGen = useRef(0);
  const lastGround = useRef<{ hex: string; h: number; l: number } | null>(null);
  const holdRoom = useRef(false);
  if (recall) holdRoom.current = true;
  const [matColour, setMatColour] = useState('frame');
  const [rampsOpen, setRampsOpen] = useState(false);
  const [light, setLight] = useState<HangLight>('gallery');
  const matShown = shownMat(matColour);
  const matHex = MAT_COLOURS.find((c) => c.id === matShown)?.hex ?? null;
  const matNone = matShown === 'none';
  const [barShut, setBarShut] = useState(false);
  const barWrote = useRef(false);
  const drawHang = useCallback(() => {
    const ready = warmed.current;
    warmed.current = null;
    const picked = ready?.length ? ready : drawArrangement(catalogueRef.current, drawnIds.current);
    if (!picked?.length) return;
    holdRoom.current = true;
    shown.current = new Set();
    setWatch(true);
    const n = picked.length as HangCount;
    drawnIds.current = new Set(picked.map((work) => work.id));
    setLayoutId(String(n));
    setSlots(Array.from({ length: n }, (_, i) => picked[i] ?? null));
    setActive(null);
    setLookOpen(false);
    setTrayOpen(false);
    const gen = ++drawGen.current;
    void matchWall(picked, lastGround.current).then((ground) => {
      if (drawGen.current !== gen) return;
      lastGround.current = { hex: ground.hex, h: ground.h, l: ground.l };
      setWallColor(ground.hex);
      setWallPaperId(null);
      setFrameTone(ground.frame);
      setMatColour('frame');
    });
  }, []);
  const sitKey = `${layoutId}:${slots.map((work) => work?.id ?? '').join('|')}`;
  useEffect(() => {
    setReadySave(null);
    setReadyParts(null);
  }, [sitKey]);
  useEffect(() => {
    if (!watch) return;
    const hung = slots.filter((work): work is ExploreWork => Boolean(work));
    if (!hung.length) return;
    const timer = window.setTimeout(() => {
      const ready = hung.every((work) => shown.current.has(work.id));
      if (!ready) drawHang();
    }, 7000);
    return () => window.clearTimeout(timer);
  }, [watch, sitKey, drawHang, slots]);
  useEffect(() => {
    if (!sitting) {
      warmed.current = null;
      return;
    }
    const id = window.setTimeout(() => {
      const next = drawArrangement(catalogueRef.current, drawnIds.current);
      if (!next?.length) return;
      warmed.current = next;
      for (const work of next) {
        const src = hangStill(work);
        if (!src) continue;
        const img = new Image();
        img.decoding = 'async';
        img.src = src;
      }
    }, 8000);
    return () => window.clearTimeout(id);
  }, [sitting, sitKey]);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragFromSlot, setDragFromSlot] = useState<number | null>(null);
  const hangDrag = useRef<{ from: number; x: number; y: number; moved: boolean } | null>(
    null,
  );
  const skipSlotClick = useRef(false);
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [autoFrame] = useState(true);
  const [matDepth, setMatDepth] = useState<0 | 1 | 2>(1);
  const [ratios, setRatios] = useState<Record<string, { w: number; h: number }>>({});
  const [quality, setQuality] = useState<Record<string, MediaTierId>>({});
  const [stillStep, setStillStep] = useState<Record<string, number>>({});
  const [stillOnly, setStillOnly] = useState<Record<string, boolean>>({});
  const [, setAgainTick] = useState(0);
  const [pass, setPass] = useState<Record<string, number>>({});
  const againCount = useRef<Record<string, number>>({});
  const againTimer = useRef<Record<string, number>>({});
  useEffect(() => {
    setStillStep({});
    setStillOnly({});
    setPass({});
    againCount.current = {};
    return () => {
      for (const id of Object.values(againTimer.current)) window.clearTimeout(id);
      againTimer.current = {};
    };
  }, [sitKey]);
  const noteMiss = (key: string, advance: () => void) => {
    const n = againCount.current[key] ?? 0;
    if (n < 1) {
      if (againTimer.current[key]) return;
      againTimer.current[key] = window.setTimeout(() => {
        delete againTimer.current[key];
        againCount.current[key] = 1;
        setAgainTick((tick) => tick + 1);
      }, 700);
      return;
    }
    delete againCount.current[key];
    advance();
  };
  const [hang, setHang] = useState(0.72);
  const [guides, setGuides] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [encodeLabel, setEncodeLabel] = useState<string | null>(null);
  const encodeTick = useRef(0);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [partsNote, setPartsNote] = useState<string | null>(null);
  const [readySave, setReadySave] = useState<{ blob: Blob; filename: string } | null>(null);
  const [readyParts, setReadyParts] = useState<{ blob: Blob; filename: string }[] | null>(null);
  const [errFrom, setErrFrom] = useState<'save' | 'parts' | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [parting, setParting] = useState(false);
  const partGen = useRef(0);
  const partsBusy = useRef(false);
  const partsJob = useRef({ total: 0, saved: 0 });
  const [keeping, setKeeping] = useState(false);
  const keptId = useRef<string | null>(recall?.id ?? null);
  const [keepNote, setKeepNote] = useState<string | null>(null);
  const [qShow, setQShow] = useState<Record<string, boolean>>({});
  const hangRef = useRef<HTMLDivElement>(null);
  const cropRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLElement>(null);
  const [immersive, setImmersive] = useState(false);
  const [roomOpen, setRoomOpen] = useState(false);
  const trayRef = useRef<HTMLDivElement>(null);
  const paintsRef = useRef<HTMLDivElement>(null);
  const qTimers = useRef<Record<string, number>>({});
  const trayClose = useRef(0);
  const paintsLeave = useRef(0);
  const pale = wallPaper ? wallPaper.pale : isPaleHex(wallColor);
  const namedPaint = PAINT_CHART.flat().find((p) => sameHex(p.hex, wallColor));
  const rampPaint = PAINT_LIBRARY.flat().find((p) => sameHex(p.hex, wallColor));
  const paintName = namedPaint?.name ?? (rampPaint ? rampPaint.hex : null);

  const visibleSlots = useMemo(
    () => Array.from({ length: count }, (_, i) => slots[i] ?? null),
    [slots, count],
  );
  const hangReady = visibleSlots.every(Boolean);
  const hangHasMotion = useMemo(() => visibleSlots.some((w) => workHangsMotion(w)), [visibleSlots]);
  const hangEncodeNote = useMemo(() => {
    const hung = visibleSlots.filter((w): w is ExploreWork => Boolean(w));
    const motion = hung.filter((w) => workHangsMotion(w) || (w.nativeFps != null && w.nativeFps > 0));
    if (!motion.length) return null;
    const rates = motion.map((w) => w.nativeFps || 0).filter((n) => n > 0);
    const unique = [...new Set(rates)];
    if (unique.length === 1 && unique[0] === 24) {
      return 'Encodes at 24fps. Flutter Into The Embers is 24fps — matching works hang together.';
    }
    if (unique.length === 1) {
      return `Encodes at ${unique[0]}fps. Works at this rate hang together.`;
    }
    if (unique.length > 1) {
      return `Mixed frame rates (${unique.join(' / ')} fps). Only matching rates stay in motion.`;
    }
    return 'Each moving work encodes at its own frame rate. A long piece takes a few minutes on a phone.';
  }, [visibleSlots]);

  const hangKey = useMemo(
    () =>
      [
        layoutId,
        slots.map((work) => work?.id ?? '').join('|'),
        wallColor,
        wallPaperId ?? '',
        frameTone,
        String(hang),
        String(step),
        String(matDepth),
        matShown,
        light,
      ].join('~'),
    [layoutId, slots, wallColor, wallPaperId, frameTone, hang, step, matDepth, matShown, light],
  );

  useEffect(() => {
    partGen.current += 1;
    setParting(false);
    setReadySave(null);
    setReadyParts(null);
  }, [hangKey]);

  const flashQuality = useCallback((id: string) => {
    setQShow((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
    window.clearTimeout(qTimers.current[id]);
    qTimers.current[id] = window.setTimeout(() => {
      setQShow((prev) => ({ ...prev, [id]: false }));
    }, 3000);
  }, []);

  useEffect(() => {
    setActive((current) => (current != null && current >= count ? count - 1 : current));
  }, [count]);

  useEffect(() => {
    if (recall) return;
    if (!seed) return;
    const list = (Array.isArray(seed) ? seed : [seed]).filter(Boolean);
    if (!list.length) return;
    const n = Math.min(5, Math.max(1, list.length)) as HangCount;
    setLayoutId(String(n));
    setSlots(Array.from({ length: n }, (_, i) => list[i] ?? null));
    setActive(list.length >= n ? null : list.length);
    setLookOpen(false);
  }, [seed, recall]);

  useEffect(() => {
    if (!recall) return;
    const stored = readWallLayouts()[recall.id];
    const storedLayout = stored ? layoutFor(stored) : null;
    const nextId =
      storedLayout && storedLayout.id === stored && storedLayout.count === recall.frames
        ? storedLayout.id
        : String(recall.frames);
    setLayoutId(nextId);
    setSlots(Array.from({ length: recall.frames }, (_, i) => recall.works[i] ?? null));
    setWallColor(recall.wall);
    setWallPaperId(recall.paper);
    setFrameTone(recall.frame);
    setHang(recall.hang);
    setActive(null);
    setTrayOpen(false);
    setLookOpen(false);
    setPaintsOpen(false);
  }, [recall]);

  useEffect(() => {
    if (holdRoom.current) return;
    const hung = slots.slice(0, count).filter((work): work is ExploreWork => Boolean(work));
    if (!hung.length) return;
    if (hung.every(familiarWork)) {
      setWallPaperId(FAMILIAR_ROOM.paper);
      setWallColor(FAMILIAR_ROOM.wall);
      setFrameTone(FAMILIAR_ROOM.frame);
      setMatColour(FAMILIAR_ROOM.mat);
      return;
    }
    setWallPaperId('slate');
    setWallColor('#4a4e54');
    setFrameTone('med');
    setMatColour('frame');
  }, [slots, count]);

  const openTray = useCallback(() => {
    window.clearTimeout(trayClose.current);
    setTrayOpen(true);
  }, []);

  const toggleImmersive = useCallback(async () => {
    const el = stageRef.current;
    if (!immersive) {
      try {
        if (el?.requestFullscreen) await el.requestFullscreen();
        else if (el && 'webkitRequestFullscreen' in el) {
          await (el as HTMLDivElement & { webkitRequestFullscreen: () => Promise<void> }).webkitRequestFullscreen();
        }
      } catch {
        /* iOS often rejects element fullscreen — CSS immersive still applies */
      }
      setImmersive(true);
      return;
    }
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
    } catch {
      /* ignore */
    }
    setImmersive(false);
  }, [immersive]);

  useEffect(() => {
    const onFs = () => {
      if (!document.fullscreenElement) setImmersive(false);
    };
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const closeTrayIfHung = useCallback(
    (nextSlots: (ExploreWork | null)[]) => {
      window.clearTimeout(trayClose.current);
      const full = nextSlots.slice(0, count).filter(Boolean).length >= count;
      if (!full) return;
      trayClose.current = window.setTimeout(() => setTrayOpen(false), 1200);
    },
    [count],
  );

  useEffect(() => {
    for (const w of slots) {
      if (w && isVideoWork(w)) flashQuality(w.id);
    }
  }, [slots, flashQuality]);

  useEffect(() => {
    const timers = qTimers.current;
    return () => {
      Object.values(timers).forEach((t) => window.clearTimeout(t));
      window.clearTimeout(trayClose.current);
      window.clearTimeout(paintsLeave.current);
    };
  }, []);

  useEffect(() => {
    if (!trayOpen || active == null) return;
    const slot = hangRef.current?.querySelector(`[data-slot="${active}"]`);
    const tray = trayRef.current;
    if (!slot || !tray) return;
    const placeSpot = () => {
      const frame = slot.querySelector('.ex-arrange-frame') ?? slot;
      const sr = frame.getBoundingClientRect();
      const tr = tray.getBoundingClientRect();
      tray.style.setProperty('--spot-x', `${sr.left + sr.width / 2 - tr.left}px`);
      tray.style.setProperty('--spot-w', `${Math.max(sr.width * 0.38, 48)}px`);
    };
    placeSpot();
    window.addEventListener('resize', placeSpot);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', placeSpot);
    vv?.addEventListener('scroll', placeSpot);
    const ro = new ResizeObserver(placeSpot);
    ro.observe(slot);
    const frameEl = slot.querySelector('.ex-arrange-frame');
    if (frameEl) ro.observe(frameEl);
    return () => {
      window.removeEventListener('resize', placeSpot);
      vv?.removeEventListener('resize', placeSpot);
      vv?.removeEventListener('scroll', placeSpot);
      ro.disconnect();
    };
  }, [trayOpen, active, count, hang, step, matDepth, slots, wallPaperId]);

  const closeDesk = useCallback(() => {
    partGen.current += 1;
    setReadySave(null);
    setReadyParts(null);
    onClose();
  }, [onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (lookOpen) {
        setLookOpen(false);
        return;
      }
      if (paintsOpen) {
        setPaintsOpen(false);
        return;
      }
      if (roomOpen) {
        setRoomOpen(false);
        return;
      }
      if (helpOpen) {
        setHelpOpen(false);
        return;
      }
      if (window.matchMedia('(orientation: landscape) and (max-height: 499px)').matches) {
        setBarShut((shut) => !shut);
        return;
      }
      closeDesk();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [closeDesk, paintsOpen, roomOpen, lookOpen, helpOpen]);

  useEffect(() => {
    if (!paintsOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!paintsRef.current?.contains(e.target as Node)) setPaintsOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [paintsOpen]);

  useEffect(() => {
    if (!roomOpen && !lookOpen && !helpOpen) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!t) return;
      if (roomOpen && !t.closest('.ex-arrange-room-panel, .ex-arrange-room')) setRoomOpen(false);
      if (helpOpen && !t.closest('.ex-arrange-help, .ex-arrange-help-btn')) setHelpOpen(false);
      if (lookOpen && !t.closest('.ex-lookbook, .ex-lookbook-tab, .ex-arrange-slot')) {
        setLookOpen(false);
      }
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [roomOpen, lookOpen, helpOpen]);

  const place = useCallback((index: number, work: ExploreWork) => {
    if (index < 0 || index >= count) return;
    setSitting(false);
    setWatch(false);
    setSlots((prev) => {
      const next = [...prev];
      while (next.length <= index) next.push(null);
      const already = next.findIndex((s) => s?.id === work.id);
      if (already >= 0 && already !== index) next[already] = null;
      next[index] = work;
      closeTrayIfHung(next);
      return next.slice(0, 5);
    });
    setActive((index + 1) % count);
  }, [count, closeTrayIfHung]);

  const swapSlots = useCallback((from: number, to: number) => {
    if (from === to || from >= count || to >= count) return;
    setSitting(false);
    setWatch(false);
    setSlots((prev) => {
      const next = [...prev];
      while (next.length <= Math.max(from, to)) next.push(null);
      const held = next[from] ?? null;
      next[from] = next[to] ?? null;
      next[to] = held;
      return next.slice(0, 5);
    });
    setActive(to);
  }, [count]);

  const trayWorks = useMemo(() => {
    if (!catalogue?.length) return deskWorks;
    const blossom = [getBlossomCanvasWork('still'), getBlossomCanvasWork('animated')];
    const seen = new Set(deskWorks.map((work) => work.id));
    const extra = blossom.filter((work) => !seen.has(work.id));
    return extra.length ? [...extra, ...deskWorks] : deskWorks;
  }, [deskWorks, catalogue]);

  const uniqueWorks = useMemo(() => {
    const seen = new Set<string>();
    return trayWorks.filter((w) => {
      if (seen.has(w.id)) return false;
      seen.add(w.id);
      if (isUploadWork(w)) return Boolean(w.mediaUrl || cover(w));
      return Boolean(cover(w)) || isVideoWork(w) || Boolean(hangFor(w));
    });
  }, [trayWorks]);

  useEffect(() => {
    let cancelled = false;
    for (const work of slots) {
      if (!work || ratios[work.id]) continue;
      if (isUploadWork(work)) {
        if (work.w && work.h) {
          setRatios((prev) =>
            prev[work.id] ? prev : { ...prev, [work.id]: { w: work.w!, h: work.h! } },
          );
        }
        continue;
      }
      const src = ratioProbe(work);
      if (!src) continue;
      const img = new Image();
      img.onload = () => {
        if (cancelled || !img.naturalWidth || !img.naturalHeight) return;
        setRatios((prev) =>
          prev[work.id]
            ? prev
            : { ...prev, [work.id]: { w: img.naturalWidth, h: img.naturalHeight } },
        );
      };
      img.src = src;
    }
    return () => {
      cancelled = true;
    };
  }, [slots]);

  const slotArs = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const work = slots[i];
        if (!autoFrame) return EMPTY_AR;
        if (work && isUploadWork(work) && work.w && work.h) return work.w / work.h;
        const still = work ? hangFor(work) : null;
        if (still?.w && still?.h) return still.w / still.h;
        if (work && ratios[work.id]?.w && ratios[work.id]?.h) {
          return ratios[work.id].w / ratios[work.id].h;
        }
        return EMPTY_AR;
      }),
    [slots, ratios, autoFrame, count],
  );
  const sumAr = largestRowSum(slotArs, hangLayout) || EMPTY_AR * hangLayout.cols;

  const readHung = useCallback(async () => {
    const slotNodes = hangRef.current
      ? hangRef.current.querySelectorAll<HTMLElement>('[data-slot]')
      : [];
    let paperEl: CanvasImageSource | null = null;
    if (wallPaper?.src) {
      paperEl = await new Promise<HTMLImageElement | null>((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = wallPaper.src || '';
      });
    } else if (wallPaper?.fill) {
      paperEl = gradientPlate(wallPaper.fill);
    }
    const pieces = slots.slice(0, count).flatMap((work, i) => {
      if (!work) return [];
      const media = slotNodes[i]?.querySelector('img, video') as
        | HTMLImageElement
        | HTMLVideoElement
        | null;
      return [{ work, ar: slotArs[i] ?? EMPTY_AR, media, slot: i }];
    });
    return { paperEl, pieces };
  }, [slots, slotArs, wallPaper, count]);

  const downloadStagedVideo = (file: { blob: Blob; filename: string }, from: 'save' | 'parts') => {
    setSaveErr(null);
    setErrFrom(null);
    try {
      const filename = file.filename.toLowerCase().endsWith('.mp4') ? file.filename : `${file.filename}.mp4`;
      const prepared =
        file.blob instanceof File && file.blob.type === 'video/mp4' && file.blob.name === filename
          ? file.blob
          : new File([file.blob], filename, { type: 'video/mp4' });
      downloadPreparedFile(prepared);
    } catch (err) {
      setErrFrom(from);
      setSaveErr(err instanceof Error ? err.message : 'Could not save this video');
    }
  };

  const shareHang = useCallback(async () => {
    if (parting) return;
    if (readySave) {
      if (readySave.filename.toLowerCase().endsWith('.mp4')) {
        downloadStagedVideo(readySave, 'save');
        return;
      }
      setSaveErr(null);
      setErrFrom(null);
      try {
        const result = await deliverPhoneFiles([readySave]);
        if (result !== 'cancelled') setReadySave(null);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrFrom('save');
        setSaveErr(err instanceof Error ? err.message : 'Could not save this hang');
      }
      return;
    }
    if (!hangReady || sharing) return;
    const hung = visibleSlots.filter((w): w is ExploreWork => Boolean(w));
    if (hung.length < count) return;
    const filename = `${hangLayout.file}.${hangHasMotion ? 'mp4' : 'jpg'}`;
    setSharing(true);
    setReadyParts(null);
    setEncodeLabel(null);
    setSaveErr(null);
    setErrFrom(null);
    encodeTick.current = 0;
    try {
      const { paperEl, pieces } = await readHung();
      const file = await captureHang({
        wallColor: wallPaper?.hex ?? wallColor,
        frameTone,
        hang,
        step,
        matDepth,
        matColor: matNone ? null : matHex,
        matNone,
        light,
        wallPaper: paperEl,
        wallEl: cropRef.current,
        rows: hangLayout.rows,
        pieces,
        filename,
        onProgress: ({ fps, frame, frameCount }) => {
          const now = performance.now();
          if (frame !== 0 && frame !== frameCount && now - encodeTick.current < 1000) return;
          encodeTick.current = now;
          setEncodeLabel(`${fps}fps · ${frame}/${frameCount}`);
        },
      });
      if (hangSaveIsPhone()) {
        setReadySave(file.filename.toLowerCase().endsWith('.mp4') ? stagePhoneVideo(file) : file);
        return;
      }
      await deliverHangFile(file);
    } catch (err) {
      setErrFrom('save');
      setSaveErr(err instanceof Error ? err.message : 'Could not save this hang');
    } finally {
      setSharing(false);
      setEncodeLabel(null);
    }
  }, [hangReady, sharing, parting, readySave, visibleSlots, count, hangLayout.file, hangLayout.rows, wallColor, frameTone, hang, step, hangHasMotion, wallPaper, matDepth, matHex, matNone, light, readHung]);

  const exportParts = useCallback(async () => {
    if (sharing || partsBusy.current) return;
    if (!readyParts && (count < 2 || !hangReady)) return;
    const token = ++partGen.current;
    partsBusy.current = true;
    setParting(true);
    setSaveErr(null);
    const alive = () => token === partGen.current;
    const spaced = async (files: HangFile[]) => {
      const total = partsJob.current.total;
      let saved = partsJob.current.saved;
      for (let i = 0; i < files.length; i += 1) {
        if (!alive()) return;
        if (i > 0) await new Promise((resolve) => window.setTimeout(resolve, 400));
        if (!alive()) return;
        try {
          downloadPreparedFile(downloadName(files[i]));
        } catch {
          partsJob.current.saved = saved;
          setReadyParts(files.slice(i));
          setErrFrom('parts');
          setPartsNote(`${saved} of ${total} saved — tap Retry for the rest`);
          return;
        }
        saved += 1;
        partsJob.current.saved = saved;
        setPartsNote(`${saved} of ${total} saved`);
      }
      setReadyParts(null);
      setErrFrom(null);
    };
    const sendOne = async (file: HangFile) => {
      const result = hangSaveIsPhone() ? await deliverPhoneFiles([file]) : await deliverHangFile(file);
      if (!alive()) return;
      if (result === 'cancelled') {
        setReadyParts([file]);
        setErrFrom('parts');
        setPartsNote(null);
        return;
      }
      partsJob.current.saved = partsJob.current.total;
      setReadyParts(null);
      setErrFrom(null);
      setPartsNote(`${partsJob.current.total} parts saved`);
    };
    let held: HangFile[] | null = readyParts;
    try {
      if (readyParts) {
        let outgoing = readyParts;
        if (readyParts.length >= 2) {
          try {
            outgoing = [await storePartsZip(readyParts, `${hangLayout.file}-parts.zip`)];
          } catch {
            outgoing = readyParts;
          }
        }
        if (outgoing.length === 1) held = outgoing;
        if (!alive()) return;
        if (outgoing.length >= 2) await spaced(outgoing);
        else await sendOne(outgoing[0]);
        return;
      }
      setEncodeLabel(null);
      setErrFrom(null);
      setPartsNote(null);
      setReadyParts(null);
      encodeTick.current = 0;
      const { paperEl, pieces } = await readHung();
      if (!alive() || pieces.length < count) return;
      const made: HangFile[] = [];
      for (let n = 0; n < pieces.length; n += 1) {
        if (!alive()) return;
        const piece = pieces[n];
        const moving = workHangsMotion(piece.work);
        const file = await captureHang({
          wallColor: wallPaper?.hex ?? wallColor,
          frameTone,
          hang,
          step,
          matDepth,
          matColor: matNone ? null : matHex,
          matNone,
          light,
          wallPaper: paperEl,
          pieces: [{ work: piece.work, ar: piece.ar, media: piece.media }],
          filename: `nikxart-part-${piece.slot + 1}-of-${count}.${moving ? 'mp4' : 'jpg'}`,
          onProgress: ({ fps, frame, frameCount }) => {
            const now = performance.now();
            if (frame !== 0 && frame !== frameCount && now - encodeTick.current < 1000) return;
            encodeTick.current = now;
            setEncodeLabel(`Part ${n + 1}/${count} · ${fps}fps · ${frame}/${frameCount}`);
          },
        });
        made.push(file.filename.toLowerCase().endsWith('.mp4') ? stagePhoneVideo(file) : file);
      }
      if (!alive() || made.length < 2) return;
      partsJob.current = { total: made.length, saved: 0 };
      let zip: HangFile | null = null;
      try {
        zip = await storePartsZip(made, `${hangLayout.file}-parts.zip`);
      } catch {
        zip = null;
      }
      if (!alive()) return;
      if (!zip) {
        held = made;
        await spaced(made);
        return;
      }
      held = [zip];
      if (hangSaveIsPhone()) {
        setReadySave(null);
        setReadyParts([zip]);
        setErrFrom(null);
        return;
      }
      await sendOne(zip);
    } catch (err) {
      if (!alive()) return;
      if (held?.length) setReadyParts(held);
      setErrFrom('parts');
      setSaveErr(err instanceof Error ? err.message : 'Could not save these parts');
    } finally {
      if (alive()) {
        partsBusy.current = false;
        setParting(false);
        setEncodeLabel(null);
      }
    }
  }, [count, hangReady, sharing, readyParts, hangLayout.file, wallColor, frameTone, hang, step, wallPaper, matDepth, matHex, matNone, light, readHung]);

  const keepWall = useCallback(async () => {
    const frames = count >= 2 && count <= 5 ? (count as 2 | 3 | 4 | 5) : null;
    if (!onKeep || locked || keeping || !frames || !hangReady) return;
    const hung = slots.slice(0, frames);
    if (hung.some((work) => !work)) return;
    if (hung.some((work) => work && isUploadWork(work))) {
      setKeepNote("Uploads can't be kept. Save to your phone instead.");
      return;
    }
    const id =
      recall?.id ??
      keptId.current ??
      `w${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    keptId.current = id;
    setKeeping(true);
    setKeepNote(null);
    try {
      const note = await onKeep({
        id,
        frames,
        workIds: hung.map((work) => work!.id),
        wall: (wallPaper?.hex ?? wallColor).toLowerCase(),
        paper: PAPER_IDS.find((id) => id === wallPaperId) ?? null,
        frame: frameTone as GardenWall['frame'],
        hang: Math.round(hang * 100) / 100,
      });
      writeWallLayout(id, hangLayout.id);
      setKeepNote(note || 'Kept on your garden.');
    } catch (err) {
      setKeepNote(err instanceof Error ? err.message : 'Could not keep this wall.');
    } finally {
      setKeeping(false);
    }
  }, [onKeep, locked, keeping, count, hangReady, slots, recall?.id, wallPaper, wallColor, wallPaperId, frameTone, hang, hangLayout.id]);

  useLayoutEffect(() => {
    try {
      if (sessionStorage.getItem('arrange-bar') === 'shut') setBarShut(true);
    } catch {
      /* session storage can be blocked */
    }
  }, []);

  useEffect(() => {
    if (!barWrote.current) {
      barWrote.current = true;
      return;
    }
    try {
      sessionStorage.setItem('arrange-bar', barShut ? 'shut' : 'open');
    } catch {
      /* session storage can be blocked */
    }
  }, [barShut]);

  useLayoutEffect(() => {
    const node = headRef.current;
    const stage = stageRef.current;
    if (!node || !stage) return;
    const apply = () => {
      stage.style.setProperty('--arrange-head', `${Math.ceil(node.getBoundingClientRect().height)}px`);
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(node);
    return () => ro.disconnect();
  }, [locked, immersive, helpOpen, sparse]);

  const chooseWall = (hex: string) => {
    holdRoom.current = true;
    setWallColor(hex);
    setWallPaperId(null);
  };
  const choosePaper = (paper: WallPaper, closePaints = false) => {
    holdRoom.current = true;
    setWallPaperId(paper.id);
    setWallColor(paper.hex);
    if (closePaints) setPaintsOpen(false);
  };
  const chooseFrame = (id: FrameTone) => {
    holdRoom.current = true;
    setFrameTone(id);
  };
  const chooseMat = (id: string) => {
    holdRoom.current = true;
    setMatColour(id);
  };
  const paintGrid = (hover: boolean) => (
    <>
      {PAINT_CHART.map((row, rowIndex) => (
        <span key={`named-${rowIndex}`} className="ex-arrange-paints-block is-swatch-row">
          {row.map((p, i) => (
            <button
              key={`${rowIndex}-${i}-${p.hex}`}
              type="button"
              role="option"
              aria-selected={sameHex(wallColor, p.hex) && !wallPaperId}
              className={`ex-arrange-paint${sameHex(wallColor, p.hex) && !wallPaperId ? ' is-on' : ''}`}
              style={{ background: p.hex }}
              title={p.name}
              aria-label={p.name}
              onMouseEnter={hover ? () => setPaintHint(p.name) : undefined}
              onMouseLeave={hover ? () => setPaintHint(null) : undefined}
              onFocus={hover ? () => setPaintHint(p.name) : undefined}
              onBlur={hover ? () => setPaintHint(null) : undefined}
              onClick={() => {
                chooseWall(p.hex);
                setPaintHint(p.name);
              }}
            />
          ))}
        </span>
      ))}
      <button
        type="button"
        className="ex-arrange-ramps-toggle"
        aria-expanded={rampsOpen}
        onClick={() => setRampsOpen((open) => !open)}
      >
        {rampsOpen ? 'Less' : 'More'}
      </button>
      {rampsOpen
        ? PAINT_LIBRARY.map((row, rowIndex) => (
            <span key={`ramp-${rowIndex}`} className="ex-arrange-paints-block is-swatch-row">
              {row.map((p, i) => (
                <button
                  key={`ramp-${rowIndex}-${i}-${p.hex}`}
                  type="button"
                  role="option"
                  aria-selected={sameHex(wallColor, p.hex) && !wallPaperId}
                  className={`ex-arrange-paint${sameHex(wallColor, p.hex) && !wallPaperId ? ' is-on' : ''}`}
                  style={{ background: p.hex }}
                  title={p.hex}
                  aria-label={p.hex}
                  onMouseEnter={hover ? () => setPaintHint(p.hex) : undefined}
                  onMouseLeave={hover ? () => setPaintHint(null) : undefined}
                  onFocus={hover ? () => setPaintHint(p.hex) : undefined}
                  onBlur={hover ? () => setPaintHint(null) : undefined}
                  onClick={() => {
                    chooseWall(p.hex);
                    setPaintHint(p.hex);
                  }}
                />
              ))}
            </span>
          ))
        : null}
    </>
  );

  return (
    <motion.div
      ref={stageRef}
      className={`ex-arrange is-light-${light}${sparse ? ' is-sparse' : ''}${pale ? ' is-pale' : ''}${wallPaper?.src ? ' has-paper' : ''}${sitting ? ' is-sitting' : ''}${immersive ? ' is-immersive' : ''}${barShut ? ' is-bar-shut' : ''}`}
      style={{
        backgroundColor: 'transparent',
        ...frameCssVars(wallPaper?.hex ?? wallColor, frameTone),
        ...uiSurface(wallPaper?.hex ?? wallColor),
      }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      role="dialog"
      aria-modal="true"
      aria-label="Your Atelier"
    >
      <div className="ex-arrange-ground" style={{ background: wallPaper?.hex ?? wallColor }} />
      {wallPaper ? <div className="ex-arrange-ground ex-arrange-paper" style={paperStyle(wallPaper)} /> : null}
      {light !== 'gallery' ? <div className={`ex-arrange-light-ground is-${light}`} /> : null}
      {!locked ? (
      <LookBook
        open={lookOpen}
        catalogue={lookCatalogue}
        ownedIds={ownedIds}
        onToggle={() => setLookOpen((v) => !v)}
        onHang={(w) => {
          const slot = active ?? visibleSlots.findIndex((s) => !s);
          if (slot >= 0) place(slot, w);
        }}
        onObserve={(w) => {
          setLookOpen(false);
          onObserve?.(w);
        }}
        uploads={
          uploads
            ? {
                works: deviceUploads.works,
                note: deviceUploads.note,
                quiet: deviceUploads.quiet,
                onPick: (files) => {
                  void deviceUploads.add(files);
                },
                onRemove: (id) => {
                  deviceUploads.remove(id);
                  setSlots((prev) => prev.map((slot) => (slot?.id === id ? null : slot)));
                },
                onClear: () => {
                  const ids = new Set(deviceUploads.works.map((work) => work.id));
                  deviceUploads.clear();
                  setSlots((prev) => prev.map((slot) => (slot && ids.has(slot.id) ? null : slot)));
                },
              }
            : undefined
        }
      />
      ) : null}
      <header ref={headRef} className="ex-arrange-top" style={uiSurface(pale ? '#f5f0e8' : '#080606')}>
        <div className="ex-arrange-bar">
        {sparse ? null : (
        <button
          type="button"
          className="ex-arrange-text"
          onClick={closeDesk}
          aria-label="Back to Garden"
          title="Back to Garden"
        >
          <WayArrow dir="left" />
          <span className="ex-arrange-text-word"> Garden</span>
        </button>
        )}
        <p className="ex-arrange-name">{locked ? hangLayout.label : name || 'Your Atelier'}</p>
        {!locked ? (
        <>
        <div className="ex-arrange-modes" role="group" aria-label="Hang">
          <HangLayoutPicker
            layoutId={hangLayout.id}
            onChange={(id) => {
              setSitting(false);
              setWatch(false);
              setLayoutId(layoutFor(id).id);
            }}
          />
          <span className="ex-arrange-sep" aria-hidden>
            |
          </span>
          <button
            type="button"
            className="ex-arrange-mode"
            onClick={drawHang}
            title="A chance hang from the catalogue"
          >
            Draw
          </button>
          <button
            type="button"
            className={`ex-arrange-mode${sitting ? ' is-on' : ''}`}
            aria-pressed={sitting}
            title="Sit with this hang, then another"
            onClick={() => {
              if (sitting) {
                setSitting(false);
                setWatch(false);
                return;
              }
              drawHang();
              setSitting(true);
            }}
          >
            {sitting ? 'Sitting' : 'Sit'}
          </button>
          {headerExtra}
          <span className="ex-arrange-sep ex-arrange-desk-only" aria-hidden>
            |
          </span>
          <button
            type="button"
            className={`ex-arrange-mode ex-arrange-desk-only${step === 0 ? ' is-on' : ''}`}
            onClick={() => setStep(0)}
          >
            Regular
          </button>
          <button
            type="button"
            className={`ex-arrange-mode ex-arrange-desk-only${step === 1 ? ' is-on' : ''}`}
            onClick={() => setStep(1)}
            title="Step back"
          >
            X1
          </button>
          <button
            type="button"
            className={`ex-arrange-mode ex-arrange-desk-only${step === 2 ? ' is-on' : ''}`}
            onClick={() => setStep(2)}
            title="Step further back"
          >
            X2
          </button>
          <span className="ex-arrange-sep ex-arrange-desk-only" aria-hidden>
            |
          </span>
          <div className="ex-arrange-frame-tones ex-arrange-desk-only" role="group" aria-label="Frame">
            {FRAME_TONES.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`ex-arrange-mode${frameTone === t.id ? ' is-on' : ''}`}
                onClick={() => chooseFrame(t.id)}
                title={`${t.label} frame`}
                aria-label={`${t.label} frame`}
                aria-pressed={frameTone === t.id}
              >
                {t.label}
              </button>
            ))}
          </div>
          <label className="ex-arrange-mat-pick ex-arrange-desk-only">
            <span>Mat</span>
            <select
              value={matShown}
              aria-label="Mat colour"
              onChange={(e) => chooseMat(e.target.value)}
            >
              {MAT_COLOURS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <div className="ex-arrange-light-row ex-arrange-desk-only" role="group" aria-label="Light">
            {HANG_LIGHTS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`ex-arrange-mode${light === item.id ? ' is-on' : ''}`}
                onClick={() => setLight(item.id)}
                aria-pressed={light === item.id}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
        <div className="ex-arrange-walls" role="group" aria-label="Wall colour">
          <div className="ex-arrange-papers" role="group" aria-label="Wall papers">
            {WALL_PAPERS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`ex-arrange-paper${wallPaperId === p.id ? ' is-on' : ''}${TUCKED_PAPERS.includes(p.id) ? ' is-tucked' : ''}`}
                style={chipStyle(p)}
                title={p.name}
                aria-label={p.name}
                aria-pressed={wallPaperId === p.id}
                onClick={() => choosePaper(p, true)}
              />
            ))}
          </div>
          <div
            className="ex-arrange-paints-wrap"
            ref={paintsRef}
            onMouseEnter={() => window.clearTimeout(paintsLeave.current)}
            onMouseLeave={() => {
              window.clearTimeout(paintsLeave.current);
              paintsLeave.current = window.setTimeout(() => setPaintsOpen(false), 1000);
            }}
          >
            <button
              type="button"
              className={`ex-arrange-paints-toggle${paintsOpen ? ' is-on' : ''}`}
              aria-label="More wall colours"
              aria-expanded={paintsOpen}
              title="Greys and house paints"
              onClick={() => {
                window.clearTimeout(paintsLeave.current);
                setPaintHint(null);
                setPaintsOpen((v) => !v);
              }}
            >
              <span aria-hidden>▾</span>
            </button>
            {paintsOpen ? (
              <div className="ex-arrange-paints" role="listbox" aria-label="More wall colours">
                <span className="ex-arrange-paints-block is-papers">
                  {WALL_PAPERS.filter((p) => TUCKED_PAPERS.includes(p.id)).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      role="option"
                      aria-selected={wallPaperId === p.id}
                      className={`ex-arrange-paint ex-arrange-paint-paper${wallPaperId === p.id ? ' is-on' : ''}`}
                      style={chipStyle(p)}
                      title={p.name}
                      aria-label={p.name}
                      onMouseEnter={() => setPaintHint(p.name)}
                      onFocus={() => setPaintHint(p.name)}
                      onMouseLeave={() => setPaintHint(null)}
                      onBlur={() => setPaintHint(null)}
                      onClick={() => choosePaper(p)}
                    />
                  ))}
                </span>
                <span className="ex-arrange-paints-block">
                  <span className="ex-arrange-paints-rule is-papers-rule" role="separator" />
                  {WALLS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      role="option"
                      aria-selected={sameHex(wallColor, c) && !wallPaperId}
                      className={`ex-arrange-paint${sameHex(wallColor, c) && !wallPaperId ? ' is-on' : ''}`}
                      style={{ background: c }}
                      title="Grey"
                      aria-label={`Grey ${c}`}
                      onMouseEnter={() => setPaintHint('Grey')}
                      onMouseLeave={() => setPaintHint(null)}
                      onFocus={() => setPaintHint('Grey')}
                      onBlur={() => setPaintHint(null)}
                      onClick={() => {
                        chooseWall(c);
                        setPaintHint('Grey');
                      }}
                    />
                  ))}
                </span>
                {paintGrid(true)}
                <p className="ex-arrange-paints-name">{paintHint ?? paintName ?? 'House paints'}</p>
              </div>
            ) : null}
          </div>
        </div>
        </>
        ) : null}
        {!locked ? (
        <div className="ex-arrange-save">
          <div className="ex-arrange-save-row">
          {onKeep && count > 1 ? (
            <button
              type="button"
              className={`ex-arrange-share${hangReady ? ' is-ready' : ''}`}
              disabled={!hangReady || keeping}
              onClick={() => void keepWall()}
              title={
                hangReady
                  ? recall?.id
                    ? 'Update this wall on your garden'
                    : 'Keep this hang on your garden'
                  : 'Hang a work in every frame to keep it'
              }
            >
              {keeping ? 'Saving…' : recall?.id ? 'Update' : 'Keep'}
            </button>
          ) : null}
          {count > 1 ? (
            <button
              type="button"
              className={`ex-arrange-share${hangReady ? ' is-ready' : ''}${errFrom === 'parts' ? ' is-err' : ''}${parting ? ' is-busy' : ''}`}
              disabled={sharing || parting || (!hangReady && !readyParts)}
              onClick={() => void exportParts()}
              title={
                errFrom === 'parts' && saveErr
                  ? saveErr
                  : hangReady
                    ? 'Save each frame as its own file, at that work’s own rate'
                    : 'Hang a work in every frame to save each one'
              }
            >
              {parting
                ? encodeLabel || 'Parts…'
                : errFrom === 'parts'
                  ? 'Retry'
                  : readyParts?.some((file) => file.filename.toLowerCase().endsWith('.zip'))
                    ? 'Save parts'
                    : readyParts
                      ? 'Save image'
                      : 'Parts'}
            </button>
          ) : null}
          <button
            type="button"
            className={`ex-arrange-share${hangReady ? ' is-ready' : ''}${errFrom === 'save' ? ' is-err' : ''}${sharing && encodeLabel ? ' is-busy' : ''}`}
            disabled={sharing || parting || (!hangReady && !readySave)}
            onClick={() => {
              if (readySave?.filename.toLowerCase().endsWith('.mp4')) {
                downloadStagedVideo(readySave, 'save');
                return;
              }
              void shareHang();
            }}
            title={
              errFrom === 'save' && saveErr
                ? saveErr
                : readySave?.filename.toLowerCase().endsWith('.mp4')
                  ? 'The video is ready. Tap to download it.'
                  : hangReady
                  ? hangHasMotion
                    ? 'Save one MP4 of the whole hang to Downloads'
                    : 'Save one image of the whole hang to Downloads'
                  : 'Hang a work in every frame to save'
            }
          >
            {readySave
              ? readySave.filename.toLowerCase().endsWith('.mp4')
                ? 'Save video'
                : 'Save image'
              : sharing
                ? hangHasMotion
                  ? encodeLabel || 'Encoding…'
                  : 'Saving…'
                : errFrom === 'save'
                  ? 'Retry'
                  : 'Save'}
            </button>
          </div>
          {saveErr ? (
            <span className="ex-arrange-save-err" role="status">
              {saveErr}
            </span>
          ) : partsNote ? (
            <span className="ex-arrange-save-note" role="status">
              {partsNote}
            </span>
          ) : keepNote ? (
            <span className="ex-arrange-save-note" role="status">
              {keepNote}
            </span>
          ) : hangEncodeNote ? (
            <span className="ex-arrange-save-note">{hangEncodeNote}</span>
          ) : null}
        </div>
        ) : null}
        {!locked ? (
        <button
          type="button"
          className={`ex-arrange-room${roomOpen ? ' is-on' : ''}`}
          onClick={() => setRoomOpen((v) => !v)}
          aria-pressed={roomOpen}
          aria-label={roomOpen ? 'Close room settings' : 'Room settings'}
          title="Wall & frame"
        >
          ▤
        </button>
        ) : null}
        <div className="ex-arrange-end">
        {!locked ? (
        <button
          type="button"
          className={`ex-arrange-help-btn${helpOpen ? ' is-on' : ''}`}
          onClick={() => setHelpOpen((v) => !v)}
          aria-expanded={helpOpen}
          aria-label={helpOpen ? 'Close help' : 'Help'}
          title="What the buttons do"
        >
          ?
        </button>
        ) : null}
        <button
          type="button"
          className="ex-arrange-fs"
          onClick={() => void toggleImmersive()}
          aria-pressed={immersive}
          aria-label={immersive ? 'Leave fullscreen' : 'Fullscreen'}
          title={immersive ? 'Leave fullscreen' : 'Fullscreen'}
        >
          {immersive ? (
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path d="M9 9V4.5M9 9H4.5M9 9 4 4M9 15v4.5M9 15H4.5M9 15l-5 5M15 9h4.5M15 9V4.5M15 9l5-5M15 15h4.5M15 15v4.5M15 15l5 5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0-5 5M4 16v4m0 0h4m-4 0 5-5m11 5-5-5m5 5v-4m0 4h-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </button>
        <button
          type="button"
          className="ex-arrange-return"
          onClick={closeDesk}
          aria-label={closeLabel}
          title={closeLabel}
        >
          {closeLabel}
        </button>
        </div>
        </div>
        {!locked ? (
        <div className="ex-arrange-wall-tools">
        <div className="ex-arrange-fitbar">
          <button
            type="button"
            className={`ex-arrange-guide${guides ? ' is-on' : ''}`}
            aria-pressed={guides}
            title="Show how the frames sit inside the export"
            onClick={() => setGuides((v) => !v)}
          >
            Guide
          </button>
          <label
            className="ex-arrange-size"
            title="Frame size, and the space between them"
          >
            <span>Size</span>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={Math.round(hang * 100)}
              aria-label="Frame size"
              style={uiSurface(pale ? '#f5f0e8' : '#080606')}
              onChange={(e) => setHang(Number(e.target.value) / 100)}
            />
          </label>
        </div>
        <button
          type="button"
          className={`ex-arrange-auto${matDepth === 2 ? ' is-on' : ''}`}
          onClick={() => setMatDepth((d) => (d === 2 ? 1 : 2))}
          title={matDepth === 2 ? 'Usual mat. Tap to widen the gap.' : 'Widen the mat between the picture and the frame.'}
          aria-pressed={matDepth === 2}
          aria-label={matDepth === 2 ? 'Wide mat' : 'Widen the mat'}
        >
          <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden>
            <rect x="1.5" y="1.5" width="13" height="13" rx="1" fill="none" stroke="currentColor" strokeWidth="1.2" />
            <rect x="4.2" y="4.2" width="7.6" height="7.6" rx="0.5" fill="none" stroke="currentColor" strokeWidth="1.1" />
          </svg>
        </button>
        </div>
        ) : null}
        {helpOpen ? (
          <aside className="ex-arrange-help" role="dialog" aria-label="Atelier help">
            <div className="ex-arrange-help-head">
              <p>Atelier</p>
              <button type="button" className="ex-arrange-help-close" onClick={() => setHelpOpen(false)}>
                Close
              </button>
            </div>
            <dl>
              {ATELIER_HELP.map((item) => (
                <div key={item.name}>
                  <dt>{item.name}</dt>
                  <dd>{item.body}</dd>
                </div>
              ))}
            </dl>
          </aside>
        ) : null}
        <button type="button" className="ex-arrange-bar-fold" aria-label="Hide the bar" onClick={() => setBarShut(true)}>
          <span aria-hidden="true">^</span>
        </button>
      </header>
      <button type="button" className="ex-arrange-bar-peek" aria-label="Show the bar" onClick={() => setBarShut(false)}>
        <span aria-hidden="true">v</span>
      </button>
      {!locked ? (
        <SitLine active={sitting} token={sitKey} onDone={drawHang} />
      ) : null}

      {roomOpen && !locked ? (
        <aside className="ex-arrange-room-panel" aria-label="Room">
          <p className="ex-arrange-room-label">Frame</p>
          <div className="ex-arrange-room-row" role="group" aria-label="Frame">
            {FRAME_TONES.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`ex-arrange-mode${frameTone === t.id ? ' is-on' : ''}`}
                onClick={() => chooseFrame(t.id)}
                aria-pressed={frameTone === t.id}
              >
                {t.label}
              </button>
            ))}
          </div>
          <p className="ex-arrange-room-label">Mat</p>
          <label className="ex-arrange-mat-pick">
            <select
              value={matShown}
              aria-label="Mat colour"
              onChange={(e) => chooseMat(e.target.value)}
            >
              {MAT_COLOURS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <p className="ex-arrange-room-label">Step</p>
          <div className="ex-arrange-room-row" role="group" aria-label="Step back">
            <button
              type="button"
              className={`ex-arrange-mode${step === 0 ? ' is-on' : ''}`}
              onClick={() => setStep(0)}
              aria-pressed={step === 0}
            >
              Regular
            </button>
            <button
              type="button"
              className={`ex-arrange-mode${step === 1 ? ' is-on' : ''}`}
              onClick={() => setStep(1)}
              title="Step back"
              aria-pressed={step === 1}
            >
              X1
            </button>
            <button
              type="button"
              className={`ex-arrange-mode${step === 2 ? ' is-on' : ''}`}
              onClick={() => setStep(2)}
              title="Step further back"
              aria-pressed={step === 2}
            >
              X2
            </button>
          </div>
          <p className="ex-arrange-room-label">Light</p>
          <div className="ex-arrange-room-row ex-arrange-light-row" role="group" aria-label="Light">
            {HANG_LIGHTS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`ex-arrange-mode${light === item.id ? ' is-on' : ''}`}
                onClick={() => setLight(item.id)}
                aria-pressed={light === item.id}
              >
                {item.label}
              </button>
            ))}
          </div>
          <p className="ex-arrange-room-label">Grey</p>
          <div className="ex-arrange-room-row" role="group" aria-label="Grey walls">
            {WALLS.map((c) => (
              <button
                key={c}
                type="button"
                className={`ex-arrange-swatch${sameHex(wallColor, c) && !wallPaperId ? ' is-on' : ''}`}
                style={{ background: c }}
                aria-label={`Wall ${c}`}
                onClick={() => chooseWall(c)}
              />
            ))}
          </div>
          <p className="ex-arrange-room-label">Paper</p>
          <div className="ex-arrange-room-row" role="group" aria-label="Wall papers">
            {WALL_PAPERS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`ex-arrange-paper${wallPaperId === p.id ? ' is-on' : ''}`}
                style={chipStyle(p)}
                title={p.name}
                aria-label={p.name}
                aria-pressed={wallPaperId === p.id}
                onClick={() => choosePaper(p)}
              />
            ))}
          </div>
          <p className="ex-arrange-room-label">Paint</p>
          <div className="ex-arrange-paints" role="listbox" aria-label="House paints">
            {paintGrid(false)}
            <p className="ex-arrange-paints-name">{paintHint ?? paintName ?? 'House paints'}</p>
          </div>
        </aside>
      ) : null}

      <div
        className={`ex-arrange-wall is-${count} is-step-${step} is-frame-${frameTone} is-mat-${matNone ? 0 : matDepth}${autoFrame ? ' is-auto' : ''}${hangLayout.rows > 1 ? ' is-multirow' : ''}`}
        data-layout={hangLayout.id}
        style={{
          ['--hang' as string]: String(hang),
          ['--sum-ar' as string]: String(sumAr),
          ['--cols' as string]: String(hangLayout.cols),
          ['--rows' as string]: String(hangLayout.rows),
          ['--n' as string]: String(hangLayout.cols),
          ['--gap-n' as string]: String(Math.max(0, hangLayout.cols - 1)),
          ...uiSurface(wallPaper?.hex ?? wallColor),
          ...(!matNone && matHex ? { ['--frame-mat' as string]: matHex } : {}),
        }}
        onPointerDown={(e) => {
          if (!hangReady) return;
          const t = e.target as HTMLElement;
          if (t.closest('.ex-arrange-slot, .ex-arrange-auto, .ex-arrange-tight, .ex-arrange-fitbar, button, a, input, label')) {
            return;
          }
          window.clearTimeout(trayClose.current);
          setTrayOpen(false);
        }}
      >
        <div
          className={`ex-arrange-crop${guides ? ' is-guides' : ''}`}
          ref={cropRef}
        >
        <div
          className={`ex-arrange-cluster${hangHasMotion ? ' has-q' : ''}${visibleSlots.some((w) => w && qShow[w.id]) ? ' is-q-show' : ''}`}
          ref={hangRef}
        >
          {visibleSlots.map((work, i) => {
            const col = i % hangLayout.cols;
            const row = Math.floor(i / hangLayout.cols);
            const ar = slotArs[i] ?? EMPTY_AR;
            const tiers = work ? mediaTiersFor(work) : [];
            const video = Boolean(
              work && !stillOnly[work.id] && isVideoWork(work) && tiers.some((t) => t.kind === 'video'),
            );
            const tierId = work ? quality[work.id] || defaultTierId(tiers) : '1080';
            const local = Boolean(work && isUploadWork(work));
            const hung = work && !local ? hangFor(work) : null;
            return (
              <div
                key={i}
                data-slot={i}
                style={{
                  gridColumn: col + 1,
                  gridRow: row * 2 + 1,
                  marginTop: row > 0 ? 'var(--gap)' : undefined,
                }}
                className={`ex-arrange-slot${active === i ? ' is-active' : ''}${work ? ' has-art' : ''}${dragFromSlot === i ? ' is-dragging' : ''}`}
                aria-current={active === i ? 'true' : undefined}
                onDragOver={(e) => {
                  if (locked) return;
                  e.preventDefault();
                  setActive(i);
                }}
                onDrop={(e) => {
                  if (locked) return;
                  e.preventDefault();
                  const fromRaw = e.dataTransfer.getData('text/slot-index');
                  const from =
                    fromRaw !== '' ? Number(fromRaw) : dragFromSlot;
                  const id = e.dataTransfer.getData('text/work-id') || dragId;
                  const found = uniqueWorks.find((w) => w.id === id);
                  if (!found) return;
                  if (from != null && Number.isInteger(from) && from !== i) {
                    swapSlots(from, i);
                  } else {
                    place(i, found);
                  }
                }}
                onClick={() => {
                  if (locked) return;
                  if (skipSlotClick.current) {
                    skipSlotClick.current = false;
                    return;
                  }
                  setActive(i);
                  openTray();
                  if (work) flashQuality(work.id);
                }}
                onPointerDown={(e) => {
                  if (locked || !work) return;
                  if ((e.target as HTMLElement).closest('button')) return;
                  hangDrag.current = { from: i, x: e.clientX, y: e.clientY, moved: false };
                }}
                onPointerMove={(e) => {
                  if (work) flashQuality(work.id);
                  const drag = hangDrag.current;
                  if (!drag) return;
                  if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 14) {
                    drag.moved = true;
                    setDragFromSlot(drag.from);
                    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
                  }
                  if (!drag.moved) return;
                  const under = document.elementFromPoint(e.clientX, e.clientY);
                  const slot = under?.closest('[data-slot]') as HTMLElement | null;
                  const idx = slot ? Number(slot.dataset.slot) : NaN;
                  if (Number.isInteger(idx)) setActive(idx);
                }}
                onPointerUp={(e) => {
                  const drag = hangDrag.current;
                  hangDrag.current = null;
                  setDragFromSlot(null);
                  if (!drag?.moved) return;
                  skipSlotClick.current = true;
                  const under = document.elementFromPoint(e.clientX, e.clientY);
                  const slot = under?.closest('[data-slot]') as HTMLElement | null;
                  const to = slot ? Number(slot.dataset.slot) : NaN;
                  if (Number.isInteger(to) && to !== drag.from) swapSlots(drag.from, to);
                }}
                onPointerCancel={() => {
                  hangDrag.current = null;
                  setDragFromSlot(null);
                }}
              >
                <div
                  className="ex-arrange-frame"
                  style={{ ['--ar' as string]: String(ar) }}
                >
                  {frameTone === 'dark' || frameTone === 'bronze' ? (
                    <>
                      <i className="ex-arrange-grain is-t" aria-hidden />
                      <i className="ex-arrange-grain is-b" aria-hidden />
                      <i className="ex-arrange-grain is-l" aria-hidden><i /></i>
                      <i className="ex-arrange-grain is-r" aria-hidden><i /></i>
                    </>
                  ) : null}
                  {frameTone === 'bronze' ? (
                    <>
                      <i className="ex-arrange-patina is-b" aria-hidden />
                      <i className="ex-arrange-patina is-r" aria-hidden />
                      <i className="ex-arrange-patina is-valley-b" aria-hidden />
                      <i className="ex-arrange-patina is-valley-r" aria-hidden />
                    </>
                  ) : null}
                  {light !== 'gallery' && frameTone !== 'float' ? (
                    <>
                      <i className="ex-arrange-band-light is-t" aria-hidden />
                      <i className="ex-arrange-band-light is-b" aria-hidden />
                      <i className="ex-arrange-band-light is-l" aria-hidden />
                      <i className="ex-arrange-band-light is-r" aria-hidden />
                    </>
                  ) : null}
                  <div className="ex-arrange-mat">
                    {light !== 'gallery' && !matNone ? (
                      <>
                        <i className="ex-arrange-mat-light is-t" aria-hidden />
                        <i className="ex-arrange-mat-light is-b" aria-hidden />
                        <i className="ex-arrange-mat-light is-l" aria-hidden />
                        <i className="ex-arrange-mat-light is-r" aria-hidden />
                      </>
                    ) : null}
                    {work ? (
                      (() => {
                        const activeTier = tiers.find((t) => t.id === tierId) || tiers[0];
                        const noteRatio = (w: number, h: number) => {
                          if (!w || !h) return;
                          setRatios((prev) => {
                            const cur = prev[work.id];
                            if (cur && cur.w === w && cur.h === h) return prev;
                            return { ...prev, [work.id]: { w, h } };
                          });
                        };
                        const stepNow = stillStep[work.id] || 0;
                        const stillKey = `${work.id}:still:${stepNow}`;
                        const stillSrc = local
                          ? work.mediaUrl || ''
                          : withAgain(
                              hangStill(work, stepNow),
                              (againCount.current[stillKey] ?? 0) + (pass[work.id] ?? 0) * 10,
                            );
                        const videoKey = `${work.id}:video:${tierId}`;
                        const videoSrc = activeTier
                          ? withAgain(activeTier.url, againCount.current[videoKey] ?? 0)
                          : '';
                        return video && activeTier ? (
                          <video
                            key={`${activeTier.url}:${againCount.current[videoKey] ?? 0}`}
                            src={videoSrc}
                            poster={hangStill(work) || undefined}
                            muted
                            loop
                            autoPlay
                            playsInline
                            preload={activeTier.url.startsWith('blob:') ? 'auto' : 'metadata'}
                            onLoadedMetadata={(e) => {
                              const v = e.currentTarget;
                              noteRatio(v.videoWidth, v.videoHeight);
                              void v.play().catch(() => {});
                            }}
                            onLoadedData={(e) => {
                              if (e.currentTarget.videoWidth > 0) shown.current.add(work.id);
                            }}
                            onCanPlay={(e) => {
                              void e.currentTarget.play().catch(() => {});
                            }}
                            onError={() => {
                              noteMiss(videoKey, () => {
                                const lower = lowerTierId(tiers, tierId);
                                if (lower) {
                                  setQuality((prev) => ({ ...prev, [work.id]: lower }));
                                } else {
                                  setStillOnly((prev) => ({ ...prev, [work.id]: true }));
                                }
                              });
                            }}
                          />
                        ) : stillSrc ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            key={work.id}
                            src={local ? stillSrc : hung?.url1280 || stillSrc}
                            srcSet={!local && hung ? `${hung.url1280} 1280w, ${hung.url} 2560w` : undefined}
                            sizes="(max-width: 820px) 80vw, 40vw"
                            alt={work.title}
                            draggable={false}
                            decoding="async"
                            onLoad={(e) => {
                              if (e.currentTarget.naturalWidth > 0) shown.current.add(work.id);
                              noteRatio(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight);
                            }}
                            onError={() => {
                              if (local) return;
                              const sources = hangSources(work);
                              noteMiss(stillKey, () => {
                                if (stepNow + 1 < sources.length) {
                                  setStillStep((prev) => ({ ...prev, [work.id]: stepNow + 1 }));
                                  return;
                                }
                                if ((pass[work.id] ?? 0) >= 2) return;
                                setPass((prev) => ({ ...prev, [work.id]: (prev[work.id] ?? 0) + 1 }));
                                setStillStep((steps) => ({ ...steps, [work.id]: 0 }));
                              });
                            }}
                          />
                        ) : (
                          <span className="ex-arrange-empty">{work.title}</span>
                        );
                      })()
                    ) : (
                      <span className="ex-arrange-empty">
                        {i === active ? 'Selected — choose a work below' : 'Click to select'}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
          {visibleSlots.map((work, i) => {
            const col = i % hangLayout.cols;
            const row = Math.floor(i / hangLayout.cols);
            const tiers = work ? mediaTiersFor(work) : [];
            const workId = work?.id;
            const show = Boolean(work && workId && isVideoWork(work) && tiers.length > 1);
            const tierId = workId ? quality[workId] || defaultTierId(tiers) : '1080';
            return (
              <div
                key={`q-${i}`}
                className="ex-arrange-q-cell"
                style={{ gridColumn: col + 1, gridRow: row * 2 + 2 }}
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
              >
                {show && workId ? (
                  <div className="ex-arrange-q" role="group" aria-label="Playback quality">
                    {tiers.map((tier) => (
                      <button
                        key={tier.id}
                        type="button"
                        className={`ex-arrange-q-btn${tierId === tier.id ? ' is-on' : ''}`}
                        onClick={() => {
                          setQuality((prev) => ({ ...prev, [workId]: tier.id }));
                          flashQuality(workId);
                        }}
                      >
                        {tier.label}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
        </div>

      </div>

      {!locked ? (
      <div
        ref={trayRef}
        className={`ex-arrange-tray${trayOpen ? ' is-open' : ''}${active != null ? ' has-spot' : ''}`}
        style={uiSurface(pale ? '#f5f0e8' : '#080606')}
      >
        <span className="ex-arrange-spot" aria-hidden />
        <p className="ex-arrange-cue">Click a frame to select it, then choose a work.</p>
        <button
          type="button"
          className="ex-arrange-tray-toggle"
          onClick={() => {
            if (trayOpen) {
              window.clearTimeout(trayClose.current);
              setTrayOpen(false);
            } else {
              openTray();
            }
          }}
          aria-expanded={trayOpen}
        >
          {trayOpen ? 'Hide works' : 'Change works'}
        </button>
        <div className="ex-arrange-tray-body">
          <p className="ex-arrange-hint">
            {active == null
              ? 'Drag a work onto a frame, or drag a hung work onto another frame to swap.'
              : `Placing in frame ${active + 1} of ${count} — drag hung works to rearrange.`}
          </p>
          {!sparse && closeLabel !== 'Close' ? (
            <button type="button" className="ex-arrange-return-foot" onClick={closeDesk}>
              {closeLabel}
            </button>
          ) : null}
          <div className="ex-arrange-strip" role="list">
            {uniqueWorks.map((work) => {
              const used = visibleSlots.some((s) => s?.id === work.id);
              return (
                <button
                  key={work.id}
                  type="button"
                  className={`ex-arrange-thumb${used ? ' is-used' : ''}`}
                  draggable
                  onDragStart={(e) => {
                    setDragId(work.id);
                    setDragFromSlot(null);
                    e.dataTransfer.setData('text/work-id', work.id);
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                  onDragEnd={() => setDragId(null)}
                  onClick={() => {
                    const slot = active ?? visibleSlots.findIndex((s) => !s);
                    if (slot >= 0) place(slot, work);
                  }}
                  title={work.title}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={cover(work)} alt="" draggable={false} loading="lazy" decoding="async" />
                </button>
              );
            })}
          </div>
        </div>
      </div>
      ) : null}
    </motion.div>
  );
}
