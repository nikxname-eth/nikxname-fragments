import dynamic from 'next/dynamic';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import type { ArmPick } from './CanvasLook';
import { WayArrow } from './Marks';
import { frameCssVars, type FrameTone } from '../lib/frameFinish';
import { layoutFor } from '../lib/hang-layouts';
import {
  NAMES,
  PALETTES,
  POSES,
  ROOMS,
  WORKS,
  defaultSalonGrid,
  salonGrids,
  workById,
} from '../lib/ladies-data';
import { drawHang, openingHang } from '../lib/ladies-order';

type LadyWork = {
  id: string;
  pose: string;
  palette: string;
  title: string;
  spoken: string;
  ar: number;
  src480: string;
  src960: string;
  src1600: string;
  src3840: string;
  srcFull: string;
};

type PoseRow = [string, string, string, string];
type Scene = { kind: 'hall'; depth: 1 | 2 } | { kind: 'room'; index: number };
type Motion = 'move' | 'push' | 'fade';
type PoseMemory = { hang: string; shade: number; wall: string; tone: FrameTone; mat: 0 | 1 | 2; size: number };
type Spot = { x: number; y: number; w: number; h: number };
type GridChoice = { cols: number; rows: number; tip: string };
type OrderName = 'spectrum' | 'mirror' | 'checkerboard' | 'sweep' | 'sitter' | 'shuffle';
type SystemName = 'spectrum' | 'mirror' | 'checkerboard' | 'sweep' | 'sitter';
type ArrangeSettings = {
  sitter: string | null;
  lastSystem: SystemName | null;
};
type HangMemory = {
  byKey: Record<string, string[][]>;
  shuffle: string[][];
  sitters: string[];
  lastSystem: SystemName | null;
};
type RoomInfo = { id: string; name: string; type: string; typeLabel: string; salon?: boolean };

const works = WORKS as LadyWork[];
const palettes = PALETTES as [string, string][];
const LOOK_LAST = 'ladies-observe-last';
const LadiesLook = dynamic(() => import('./CanvasLook').then((mod) => mod.CanvasLook), { ssr: false });

function observeTitle(work: LadyWork) {
  const palette = palettes.find((item) => item[0] === work.palette)?.[1] || '';
  return `${work.title} · ${palette}`;
}

function ObserveMark() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden>
      <circle cx="10" cy="10" r="6.15" fill="none" stroke="currentColor" strokeWidth="2.35" />
      <path d="M7.35 6.55c1.15-1.05 2.7-1.35 4.05-.85" fill="none" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" opacity="0.85" />
      <path d="M6.7 8.2c.4-.55.95-.95 1.5-1.15" fill="none" stroke="currentColor" strokeWidth="1.05" strokeLinecap="round" opacity="0.65" />
      <rect x="14.35" y="15.55" width="7.1" height="2.35" rx="1.15" fill="currentColor" transform="rotate(45 17.9 16.72)" />
    </svg>
  );
}
const poses = POSES as PoseRow[];
const rooms = ROOMS as RoomInfo[];
const SEEN = 'ladies-hall';
const ORDER_KEY = 'ladies-order';
const VALUE = ['blanc', 'mono', 'blush', 'rouge', 'noir'];
const POSE_FACE = ['eye', 'ear', 'cheek', 'lips'];
const names = NAMES as Record<string, string>;
const ORDER_CHOICES: { id: OrderName; label: string }[] = [
  { id: 'spectrum', label: 'Spectrum' },
  { id: 'mirror', label: 'Mirror' },
  { id: 'checkerboard', label: 'Checkerboard' },
  { id: 'sweep', label: 'Sweep' },
  { id: 'sitter', label: 'Sitter' },
  { id: 'shuffle', label: 'Shuffle' },
];
const POSE_HANGS = [
  { key: '5', label: 'All five', cols: 5, rows: 1 },
  { key: '1', label: 'Single', cols: 1, rows: 1 },
  { key: '2', label: 'Diptych', cols: 2, rows: 1 },
  { key: '3', label: 'Triptych', cols: 3, rows: 1 },
  { key: '2x2', label: '2×2', cols: 2, rows: 2 },
  { key: '2v', label: '2 high', cols: 1, rows: 2 },
  { key: '3v', label: '3 high', cols: 1, rows: 3 },
];
const HALL_POSES = ['eye', 'ear', 'cheek', 'lips'];
const HALL_COMBOS: string[][] = [
  ['mono', 'mono', 'mono', 'mono'],
  ['noir', 'noir', 'noir', 'noir'],
  ['rouge', 'rouge', 'rouge', 'rouge'],
  ['blanc', 'noir', 'noir', 'blanc'],
  ['rouge', 'noir', 'noir', 'rouge'],
  ['blush', 'mono', 'mono', 'blush'],
  ['blanc', 'mono', 'blush', 'rouge'],
  ['mono', 'mono', 'mono', 'rouge'],
];
const HELP: Record<OptionTab, string> = {
  hang: 'How many on the wall..',
  order: "How they're arranged..",
  wall: 'The colour of the room..',
  frame: 'The frame and mat..',
  size: 'Step back from the wall..',
};
const LADY_MATS: { id: string; name: string; hex: string | null }[] = [
  { id: 'frame', name: 'With the frame', hex: null },
  { id: 'white', name: 'White', hex: '#f6f3ec' },
  { id: 'ivory', name: 'Ivory', hex: '#f3eadc' },
  { id: 'linen', name: 'Linen', hex: '#e6ded0' },
  { id: 'grey', name: 'Grey', hex: '#c5c8cc' },
  { id: 'charcoal', name: 'Charcoal', hex: '#2a2c30' },
  { id: 'black', name: 'Black', hex: '#0c0c0e' },
];
const TONES: { id: FrameTone; label: string; swatch: string }[] = [
  { id: 'dark', label: 'Dark', swatch: '#18191c' },
  { id: 'med', label: 'Med', swatch: '#88847e' },
  { id: 'light', label: 'Light', swatch: '#c8c0b2' },
  { id: 'silver', label: 'Silver', swatch: '#c5c9ce' },
  { id: 'gold', label: 'Gold', swatch: '#c4a574' },
];
const WALLS: { name: string; hex: string }[] = [
  { name: 'Void', hex: '#111014' },
  { name: 'Pitch', hex: '#18161c' },
  { name: 'Ink', hex: '#1f1d24' },
  { name: 'Dusk', hex: '#26232b' },
  { name: 'Ash', hex: '#2e2b33' },
  { name: 'Night', hex: '#333a42' },
  { name: 'Slate', hex: '#444d57' },
  { name: 'Harbour', hex: '#56606b' },
  { name: 'Steel', hex: '#6f7a85' },
  { name: 'Mist', hex: '#8a949e' },
  { name: 'Coffee', hex: '#422b22' },
  { name: 'Chestnut', hex: '#583a2e' },
  { name: 'Umber', hex: '#6e4a3a' },
  { name: 'Clay', hex: '#86594a' },
  { name: 'Sand', hex: '#a0705a' },
  { name: 'Pale sand', hex: '#bdb4a5' },
  { name: 'Parchment', hex: '#cfc7b9' },
  { name: 'Stone', hex: '#ddd6ca' },
  { name: 'Linen', hex: '#e6e0d5' },
  { name: 'Ivory', hex: '#efe9df' },
  { name: 'Wine', hex: '#3a1f24' },
  { name: 'Mulberry', hex: '#5c3a40' },
  { name: 'Rose ash', hex: '#8f6f6e' },
  { name: 'Powder', hex: '#c9b8b2' },
  { name: 'Porcelain', hex: '#f4f1ec' },
];
type OptionTab = 'hang' | 'order' | 'frame' | 'wall' | 'size';

const SHADES: Record<string, { name: string; hex: string }[]> = {
  dark: [
    { name: 'Ash', hex: '#2e2b33' },
    { name: 'Dusk', hex: '#26232b' },
    { name: 'Ink', hex: '#1f1d24' },
    { name: 'Pitch', hex: '#18161c' },
    { name: 'Void', hex: '#111014' },
  ],
  cool: [
    { name: 'Mist', hex: '#8a949e' },
    { name: 'Steel', hex: '#6f7a85' },
    { name: 'Harbour', hex: '#56606b' },
    { name: 'Slate', hex: '#444d57' },
    { name: 'Night', hex: '#333a42' },
  ],
  warm: [
    { name: 'Sand', hex: '#a0705a' },
    { name: 'Clay', hex: '#86594a' },
    { name: 'Umber', hex: '#6e4a3a' },
    { name: 'Chestnut', hex: '#583a2e' },
    { name: 'Coffee', hex: '#422b22' },
  ],
  pale: [
    { name: 'Ivory', hex: '#efe9df' },
    { name: 'Linen', hex: '#e6e0d5' },
    { name: 'Stone', hex: '#ddd6ca' },
    { name: 'Parchment', hex: '#cfc7b9' },
    { name: 'Sand', hex: '#bdb4a5' },
  ],
  grand: [
    { name: 'Chalk', hex: '#f1ece4' },
    { name: 'Linen', hex: '#d9d2c6' },
    { name: 'Stone', hex: '#a39888' },
    { name: 'Umber', hex: '#5c564e' },
    { name: 'Lampblack', hex: '#1c1a17' },
  ],
};

const PRESETS = {
  dark: { half: 15, scallop: 0.3, aim: 0.26, pool: 0.2, ceil: 0.46, v: 0.6, mode: 'frame', sky: false },
  cool: { half: 20, scallop: 0.24, aim: 0.2, pool: 0.15, ceil: 0.4, v: 0.48, mode: 'frame', sky: true },
  warm: { half: 20, scallop: 0.24, aim: 0.2, pool: 0.15, ceil: 0.4, v: 0.48, mode: 'frame', sky: false },
  pale: { half: 30, scallop: 0.12, aim: 0.13, pool: 0.08, ceil: 0.3, v: 0.25, mode: 'thirds', sky: false },
  grand: { half: 26, scallop: 0.14, aim: 0.12, pool: 0.1, ceil: 0.4, v: 0.38, mode: 'column', sky: true },
} as const;

const BLOOM: [number, number][] = [
  [0, 1],
  [10, 0.72],
  [22, 0.46],
  [38, 0.24],
  [56, 0.1],
  [78, 0.03],
  [100, 0],
];

function roomById(id: string | undefined) {
  return rooms.find((room) => room.id === id) || null;
}

function baseOrder() {
  return [...poses.map((item) => item[0]), 'all'];
}

function orderFromPick(id: string) {
  const only = poses.map((item) => item[0]);
  const at = only.indexOf(id);
  const rotated = at < 0 ? only : [...only.slice(at), ...only.slice(0, at)];
  return [...rotated, 'all'];
}

function readOrder() {
  const base = baseOrder();
  if (typeof window === 'undefined') return base;
  try {
    const raw = sessionStorage.getItem(ORDER_KEY);
    if (!raw) return base;
    const ids = JSON.parse(raw) as unknown;
    if (!Array.isArray(ids) || ids.length !== base.length) return base;
    const known = new Set(base);
    if (!ids.every((id) => typeof id === 'string' && known.has(id))) return base;
    if (ids[ids.length - 1] !== 'all') return base;
    return ids as string[];
  } catch {
    return base;
  }
}

function isPale(hex: string) {
  const n = hex.replace('#', '');
  if (n.length < 6) return false;
  const r = parseInt(n.slice(0, 2), 16);
  const g = parseInt(n.slice(2, 4), 16);
  const b = parseInt(n.slice(4, 6), 16);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.52;
}

function hexRgb(hex: string) {
  const n = hex.replace('#', '');
  return [0, 2, 4].map((at) => parseInt(n.slice(at, at + 2), 16));
}

function relChannel(channel: number) {
  const s = channel / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function contrast(hex: string, rgb: number[]) {
  const luma = (value: number[]) => 0.2126 * relChannel(value[0]) + 0.7152 * relChannel(value[1]) + 0.0722 * relChannel(value[2]);
  const lighter = Math.max(luma(hexRgb(hex)), luma(rgb));
  const darker = Math.min(luma(hexRgb(hex)), luma(rgb));
  return (lighter + 0.05) / (darker + 0.05);
}

function uiInk(hex: string) {
  const pale = isPale(hex);
  const darkRgb = [31, 29, 36];
  const lightRgb = [239, 233, 223];
  const darkRatio = contrast(hex, darkRgb);
  const lightRatio = contrast(hex, lightRgb);
  let useDark = pale;
  if ((useDark ? darkRatio : lightRatio) < 4.5 && Math.max(darkRatio, lightRatio) > (useDark ? darkRatio : lightRatio)) {
    useDark = darkRatio >= lightRatio;
  }
  const ratio = useDark ? darkRatio : lightRatio;
  const fg = useDark ? darkRgb : lightRgb;
  const bg = hexRgb(hex);
  let alpha = 0.72;
  for (let step = 72; step <= 100; step += 2) {
    const mixed = fg.map((channel, i) => Math.round(channel * (step / 100) + bg[i] * (1 - step / 100)));
    const mixedHex = `#${mixed.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
    alpha = step / 100;
    if (contrast(mixedHex, bg) >= 4.5) break;
  }
  const failBoth = darkRatio < 4.5 && lightRatio < 4.5;
  const opposite = useDark ? 'rgba(239,233,223,.35)' : 'rgba(31,29,36,.35)';
  return {
    ink: useDark ? '#1f1d24' : '#efe9df',
    soft: `rgba(${fg.join(',')},${alpha})`,
    shadow: failBoth || ratio < 4.5 ? `0 0 1px ${opposite}` : 'none',
    opposite,
    sheet: failBoth ? hex : useDark ? 'rgba(244,240,232,.96)' : 'rgba(20,18,22,.96)',
  };
}

function shift(hex: string, delta: number) {
  const n = hex.replace('#', '');
  const rgb = [0, 2, 4].map((at) => {
    const c = parseInt(n.slice(at, at + 2), 16) + delta;
    return Math.max(0, Math.min(255, Math.round(c)));
  });
  return `#${rgb.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

function mixHex(hex: string, toward: [number, number, number], t: number) {
  const n = hex.replace('#', '');
  const rgb = [0, 2, 4].map((at, k) => {
    const c = parseInt(n.slice(at, at + 2), 16);
    return Math.max(0, Math.min(255, Math.round(c + (toward[k] - c) * t)));
  });
  return `#${rgb.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

function wallFill(hex: string) {
  const lift = mixHex(hex, [255, 250, 242], 0.16);
  const deep = mixHex(hex, [12, 10, 14], 0.28);
  return `linear-gradient(168deg, ${lift} 0%, ${hex} 46%, ${deep} 100%)`;
}

function bloom(alpha: number, w: number, h: number, x: number, y: number) {
  const stops = BLOOM.map(([p, k]) => {
    const t = p / 100;
    const r = Math.round(255 + (200 - 255) * t);
    const g = Math.round(226 + (214 - 226) * t);
    const b = Math.round(188 + (236 - 188) * t);
    return `rgba(${r},${g},${b},${(alpha * k).toFixed(3)}) ${p}%`;
  }).join(',');
  return `radial-gradient(ellipse ${Math.max(12, Math.round(w))}px ${Math.max(8, Math.round(h))}px at ${Math.round(x)}px ${Math.round(y)}px, ${stops})`;
}

function reducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function preload(src: string) {
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
}

function onIdle(fn: () => void) {
  const ric = window.requestIdleCallback || ((cb: () => void) => window.setTimeout(cb, 180));
  return ric(fn);
}

function draw(count: number, prefer: string[]) {
  const preferSet = new Set(prefer);
  const rest = works.map((item) => item.id).filter((id) => !preferSet.has(id));
  const ordered = [...shuffle(prefer), ...shuffle(rest)];
  const picked: string[] = [];
  const seen = new Set<string>();
  for (const id of ordered) {
    if (seen.has(id)) continue;
    seen.add(id);
    picked.push(id);
    if (picked.length >= count) break;
  }
  return picked;
}

function shownShape(cols: number, rows: number) {
  if (cols === 5 && rows === 4) return { cols: 4, rows: 5 };
  return { cols, rows };
}

function shuffle(ids: string[]) {
  const next = [...ids];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const hold = next[i];
    next[i] = next[j];
    next[j] = hold;
  }
  return next;
}

const WORK_IDS = POSE_FACE.flatMap((pose) => VALUE.map((palette) => `${pose}-${palette}`));
const WORK_SET = new Set(WORK_IDS);
function exchangeAt(list: string[], from: number, id: string) {
  const to = list.indexOf(id);
  if (from < 0 || to < 0 || from === to) return list;
  const next = [...list];
  const hold = next[from];
  next[from] = id;
  next[to] = hold;
  return next;
}

function replaceSlot(list: string[], slot: number, id: string) {
  if (slot < 0 || slot >= list.length) return list;
  const to = list.indexOf(id);
  if (to === slot) return list;
  const next = [...list];
  if (to >= 0) {
    const hold = next[slot];
    next[slot] = id;
    next[to] = hold;
    return next;
  }
  next[slot] = id;
  return next;
}

function frameBox(tile: number, mat: 0 | 1 | 2, full = false) {
  const safe = Math.max(1, tile);
  let border = full
    ? Math.round(Math.min(14, Math.max(2, safe * 0.035)))
    : Math.round(Math.min(12, Math.max(2, safe * 0.03)));
  let pad = 0;
  if (mat !== 0) {
    const inner = Math.max(1, safe - border * 2);
    pad = Math.round(Math.min(14, Math.max(4, inner * 0.04)));
  }
  const limit = Math.max(0, safe - 1);
  while (border * 2 + pad * 2 > limit && (pad > 0 || border > 1)) {
    if (pad > 0) pad -= 1;
    else border -= 1;
  }
  const sk = Math.min(1, Math.max(0.35, safe / 300));
  return { border, pad, sk };
}

function fitTiles(w: number, h: number, cols: number, rows: number, narrow: boolean, full = false, scale = 1, tight = false) {
  const gapScale = tight ? 0.6 : 1;
  const base = (narrow ? 18 : 26) * gapScale;
  if (w < 8 || h < 8 || cols < 1 || rows < 1) return { tile: 0, gap: Math.round(base) };
  const clamped = Math.min(1, Math.max(0.55, scale));
  const span = (length: number, count: number, g: number) => (length - g * Math.max(0, count - 1)) / count;
  const roomAt = (g: number) => Math.min(span(w, cols, g), span(h, rows, g));
  let gap = base + (1 - clamped) * 40 * gapScale;
  if (tight && narrow) gap = Math.max(10, gap);
  if (roomAt(gap) < 8) {
    const capW = cols > 1 ? (w - cols) / (cols - 1) : gap;
    const capH = rows > 1 ? (h - rows) / (rows - 1) : gap;
    gap = Math.max(0, Math.min(gap, capW, capH));
  }
  let largest = roomAt(Math.min(base, gap));
  if (!full) largest = Math.min(largest, window.innerHeight * 0.7);
  const room = roomAt(gap);
  const sized = Math.min(Math.max(0, largest) * clamped, Math.max(0, room));
  const tile = sized >= 1 ? Math.floor(sized) : room >= 1 ? 1 : 0;
  return { tile, gap: Math.round(gap) };
}

function fixturePlan(frames: Spot[]) {
  if (!frames.length) return { xs: [] as number[], hangW: 0 };
  const left = Math.min(...frames.map((frame) => frame.x - frame.w / 2));
  const right = Math.max(...frames.map((frame) => frame.x + frame.w / 2));
  const center = (left + right) / 2;
  const sorted = [...frames].sort((a, b) => a.x - b.x);
  const groups: number[][] = [];
  for (const frame of sorted) {
    const last = groups[groups.length - 1];
    if (last && Math.abs(last[0] - frame.x) < Math.max(18, frame.w * 0.45)) last.push(frame.x);
    else groups.push([frame.x]);
  }
  const cols = groups.map((group) => group.reduce((sum, value) => sum + value, 0) / group.length);
  const raw = cols.length <= 1 ? [center] : cols.length === 2 ? cols : [cols[0], center, cols[cols.length - 1]];
  const xs: number[] = [];
  for (const x of raw) {
    if (!xs.some((kept) => Math.abs(kept - x) < 12)) xs.push(x);
  }
  return { xs, hangW: Math.max(1, right - left) };
}

function useNarrow() {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 720px)');
    const apply = () => setNarrow(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);
  return narrow;
}

function usePhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 599px)');
    const apply = () => setPhone(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);
  return phone;
}

function useShort() {
  const [short, setShort] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-height: 520px)');
    const apply = () => setShort(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);
  return short;
}

function useSheetOverlay() {
  const [overlay, setOverlay] = useState(false);
  useLayoutEffect(() => {
    const mq = window.matchMedia('(max-width: 599px), (max-height: 499px)');
    const apply = () => setOverlay(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);
  return overlay;
}

function useWideLedge() {
  const [wide, setWide] = useState(true);
  useLayoutEffect(() => {
    const mq = window.matchMedia('(min-width: 900px)');
    const apply = () => setWide(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);
  return wide;
}

function WorkImage({ work, eager, sizes, alt, only480 }: { work: LadyWork; eager?: boolean; sizes: string; alt?: string; only480?: boolean }) {
  if (only480) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        alt={alt ?? work.title}
        src={work.src480}
        decoding="async"
        loading={eager ? 'eager' : 'lazy'}
        fetchPriority={eager ? 'high' : 'auto'}
        draggable={false}
      />
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      alt={alt ?? work.title}
      src={work.src960}
      srcSet={`${work.src480} 480w, ${work.src960} 960w, ${work.src1600} 1600w`}
      sizes={sizes}
      decoding="async"
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={eager ? 'high' : 'auto'}
      draggable={false}
    />
  );
}

function FramePicture({ work, from, eager, sizes, only480 }: { work: LadyWork; from?: LadyWork | null; eager?: boolean; sizes: string; only480?: boolean }) {
  if (!from || from.id === work.id) return <WorkImage work={work} eager={eager} sizes={sizes} only480={only480} />;
  return (
    <span className="ladies-blend">
      <WorkImage work={from} eager sizes={sizes} alt="" only480={only480} />
      <WorkImage work={work} eager sizes={sizes} only480={only480} />
    </span>
  );
}

function Framed({
  work,
  tile,
  mat,
  eager,
  sizes,
  interactive,
  onPick,
  blurSrc,
  full,
  index = 0,
  picked = false,
  from = null,
  frameRef,
  marked = false,
  only480 = false,
}: {
  work: LadyWork;
  tile: number;
  mat: 0 | 1 | 2;
  eager?: boolean;
  sizes: string;
  interactive?: boolean;
  onPick?: () => void;
  blurSrc?: boolean;
  full?: boolean;
  index?: number;
  picked?: boolean;
  from?: LadyWork | null;
  frameRef?: (node: HTMLElement | null) => void;
  marked?: boolean;
  only480?: boolean;
}) {
  const { border, pad, sk } = frameBox(tile, mat, Boolean(full));
  const style = {
    width: tile ? tile : undefined,
    height: tile ? tile : undefined,
    borderWidth: border,
    padding: pad,
    ['--sk' as string]: sk.toFixed(3),
    ['--i' as string]: String(index),
  };
  const className = `ladies-frame${picked ? ' is-picked' : ''}${marked ? ' is-sitter' : ''}`;
  const label = marked ? `${work.spoken}, sitter` : work.spoken;
  const image = blurSrc ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img alt="" src={work.src480} decoding="async" draggable={false} />
  ) : (
    <FramePicture work={work} from={from} eager={eager} sizes={sizes} only480={only480} />
  );
  if (!interactive) {
    return (
      <div className={className} data-frame data-work={work.id} style={style} ref={frameRef} aria-label={label}>
        {image}
      </div>
    );
  }
  return (
    <button
      type="button"
      className={className}
      data-frame
      data-work={work.id}
      style={style}
      aria-label={label}
      aria-pressed={picked ? true : undefined}
      onClick={onPick}
      ref={frameRef}
    >
      {image}
    </button>
  );
}

function GridGlyph({ cols, rows }: { cols: number; rows: number }) {
  return (
    <span
      className="ladies-grid-glyph"
      style={{ gridTemplateColumns: `repeat(${cols}, 1fr)`, gridTemplateRows: `repeat(${rows}, 1fr)` }}
      aria-hidden
    >
      {Array.from({ length: cols * rows }, (_, i) => (
        <i key={i} />
      ))}
    </span>
  );
}

function LightRig({
  stageRef,
  clusterRef,
  shade,
  pale,
  ceil,
}: {
  stageRef: RefObject<HTMLDivElement | null>;
  clusterRef: RefObject<HTMLDivElement | null>;
  shade: string;
  pale: boolean;
  ceil: number;
}) {
  const [spots, setSpots] = useState<{ xs: number[]; hangW: number; h: number }>({ xs: [], hangW: 0, h: 0 });

  useLayoutEffect(() => {
    let ro: ResizeObserver | null = null;
    let mo: MutationObserver | null = null;
    let stageMo: MutationObserver | null = null;
    let watching: HTMLElement | null = null;
    let alive = true;
    let retry = false;

    const measure = () => {
      if (!alive) return;
      const stage = stageRef.current;
      const cluster = clusterRef.current;
      if (!stage || !cluster) return;
      if (cluster !== watching) bind(stage, cluster);
      const frames = [...cluster.querySelectorAll<HTMLElement>('[data-frame]')].map((el) => {
        let x = 0;
        let y = 0;
        let node: HTMLElement | null = el;
        while (node && node !== stage) {
          x += node.offsetLeft;
          y += node.offsetTop;
          node = node.offsetParent as HTMLElement | null;
        }
        return {
          x: x + el.offsetWidth / 2,
          y: y + el.offsetHeight / 2,
          w: el.offsetWidth,
          h: el.offsetHeight,
        };
      });
      if (frames.length > 0 && frames.every((frame) => frame.w < 1)) {
        if (!retry) {
          retry = true;
          queueMicrotask(measure);
        }
        return;
      }
      retry = false;
      const plan = fixturePlan(frames);
      const h = stage.offsetHeight;
      setSpots((prev) => {
        if (
          prev.h === h
          && prev.hangW === plan.hangW
          && prev.xs.length === plan.xs.length
          && prev.xs.every((value, index) => Math.abs(value - plan.xs[index]) < 0.5)
        ) return prev;
        return { xs: plan.xs, hangW: plan.hangW, h };
      });
    };

    const bind = (stage: HTMLElement, cluster: HTMLElement) => {
      ro?.disconnect();
      mo?.disconnect();
      watching = cluster;
      ro = new ResizeObserver(measure);
      ro.observe(stage);
      ro.observe(cluster);
      mo = new MutationObserver(measure);
      mo.observe(cluster, {
        attributes: true,
        attributeFilter: ['style', 'data-layout', 'data-grid', 'class'],
        childList: true,
        subtree: true,
      });
      if (!stageMo) {
        stageMo = new MutationObserver(measure);
        stageMo.observe(stage, { childList: true, subtree: true });
      }
    };

    // Sibling frame refs attach later in this same layout pass. The microtask
    // still runs before paint, once those refs point at the hang.
    measure();
    queueMicrotask(measure);
    window.addEventListener('resize', measure);
    window.addEventListener('orientationchange', measure);
    return () => {
      alive = false;
      ro?.disconnect();
      mo?.disconnect();
      stageMo?.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('orientationchange', measure);
    };
  }, [stageRef, clusterRef]);

  const base = pale ? shift(shade, -18) : shade;
  const washW = Math.max(80, spots.hangW * 0.8);
  const washH = Math.max(120, spots.h * 0.72);
  const ceilBlooms = spots.xs.map((x) => bloom(0.16, Math.max(90, spots.hangW * 0.34), Math.max(28, ceil * 0.9), x, ceil * 0.4));
  const wallBlooms = spots.xs.map((x) => bloom(0.16, washW, washH, x, Math.max(ceil + 24, spots.h * 0.42)));
  const wash = `linear-gradient(${shift(base, pale ? -8 : -12)}, ${base})`;

  return (
    <>
      <div className="ladies-light" style={{ backgroundImage: wallBlooms.join(',') }} />
      <div className="ladies-ceiling" style={{ backgroundImage: [...ceilBlooms, wash].filter(Boolean).join(',') }} />
      {spots.xs.map((x) => (
        <span key={`can-${Math.round(x)}`} className="ladies-can" style={{ left: x - 7, top: Math.max(0, ceil - 6) }} data-fixture>
          <i />
        </span>
      ))}
      <div className="ladies-floor" style={{ backgroundImage: `linear-gradient(${shift(base, -10)}, ${shift(base, -28)})` }} />
    </>
  );
}

function SizeControl({ value, onChange, onDrag }: { value: number; onChange: (next: number) => void; onDrag?: (down: boolean) => void }) {
  return (
    <div className="ladies-size-row">
      <label className="ex-arrange-size" title="Step back from the wall">
        <span>Size</span>
        <input
          type="range"
          min={55}
          max={100}
          step={1}
          value={Math.round(value * 100)}
          aria-label="Frame size"
          onChange={(e) => onChange(Number(e.target.value) / 100)}
          onPointerDown={onDrag ? (e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            onDrag(true);
          } : undefined}
          onPointerUp={onDrag ? () => onDrag(false) : undefined}
          onPointerCancel={onDrag ? () => onDrag(false) : undefined}
        />
      </label>
    </div>
  );
}

function hallWorks(combo: string[]) {
  return HALL_POSES.map((pose, i) => works.find((work) => work.id === `${pose}-${combo[i]}`)).filter((work): work is LadyWork => Boolean(work));
}

function Hall({
  depth,
  live,
  onForward,
  onBack,
  onSkip,
  onAll,
}: {
  depth: 1 | 2;
  live: boolean;
  onForward: () => void;
  onBack: () => void;
  onSkip: () => void;
  onAll: () => void;
}) {
  const forwardRef = useRef<HTMLButtonElement>(null);
  const quadRef = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const [edge, setEdge] = useState({ border: 4, pad: 6, sk: '0.450' });
  const [combo, setCombo] = useState(0);
  const [near, setNear] = useState(0);
  const [still, setStill] = useState(false);
  const ink = uiInk('#16141a');

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => {
      setStill(mq.matches);
      if (mq.matches) {
        setCombo(6);
        setNear(6);
      }
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  useEffect(() => {
    if (!live) return;
    forwardRef.current?.focus();
  }, [live, depth]);

  useEffect(() => {
    const id = onIdle(() => {
      for (const row of HALL_COMBOS) {
        for (let i = 0; i < HALL_POSES.length; i += 1) {
          const work = works.find((item) => item.id === `${HALL_POSES[i]}-${row[i]}`);
          if (work) preload(work.src480);
        }
      }
    });
    return () => {
      if (window.cancelIdleCallback && typeof id === 'number') window.cancelIdleCallback(id);
    };
  }, []);

  useLayoutEffect(() => {
    const node = quadRef.current;
    if (!node) return;
    const read = () => {
      const gap = Number.parseFloat(getComputedStyle(node).columnGap) || 16;
      const tile = Math.max(32, Math.floor((node.clientWidth - gap) / 2));
      const box = frameBox(tile, 1);
      const sk = box.sk.toFixed(3);
      setEdge((prev) => (prev.border === box.border && prev.pad === box.pad && prev.sk === sk ? prev : { border: box.border, pad: box.pad, sk }));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(node);
    return () => ro.disconnect();
  }, [depth]);

  const seenCombo = useRef(0);
  const goForward = () => {
    if (depth >= 2) {
      onForward();
      return;
    }
    if (!still) {
      let next = 1 + Math.floor(Math.random() * 7);
      if (next === seenCombo.current) next = next === 7 ? 1 : next + 1;
      seenCombo.current = next;
      setNear(next);
    }
    onForward();
  };

  const goBack = () => {
    if (!still) {
      setCombo(0);
      setNear(0);
    }
    onBack();
  };

  const down = (e: ReactPointerEvent) => {
    if ((e.target as HTMLElement).closest('button, a')) return;
    start.current = { x: e.clientX, y: e.clientY };
  };
  const up = (e: ReactPointerEvent) => {
    if (!start.current) return;
    const dx = e.clientX - start.current.x;
    const dy = e.clientY - start.current.y;
    const x = start.current.x;
    const y = start.current.y;
    start.current = null;
    if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (dx < 0) goForward();
      else goBack();
      return;
    }
    if (Math.abs(dx) < 12 && Math.abs(dy) < 12) {
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const nx = (x - rect.left) / rect.width;
      const ny = (y - rect.top) / rect.height;
      if (nx > 0.28 && nx < 0.72 && ny > 0.18 && ny < 0.62) goForward();
    }
  };

  const quad = (kind: 'is-far' | 'is-near', index: number) => (
    <div className={`ladies-quad ${kind}`} ref={kind === 'is-far' ? quadRef : undefined} data-combo={index + 1}>
      {hallWorks(HALL_COMBOS[index] || HALL_COMBOS[0]).map((work) => (
        <div
          key={`${kind}-${work.id}`}
          className="ladies-frame"
          data-frame
          data-work={work.id}
          style={{ borderWidth: edge.border, padding: edge.pad, ['--sk' as string]: edge.sk }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img alt="" src={work.src480} decoding="async" draggable={false} />
        </div>
      ))}
    </div>
  );

  return (
    <div
      className="ladies-hall"
      data-depth={depth}
      data-combo={still ? 7 : depth === 1 ? 1 : near + 1}
      style={{
        ...frameCssVars('#16141a', 'silver'),
        ['--ui-ink' as string]: ink.ink,
        ['--ui-ink-soft' as string]: ink.soft,
        ['--ui-shadow' as string]: ink.shadow,
        ['--ui-opposite' as string]: ink.opposite,
      }}
      onPointerDown={down}
      onPointerUp={up}
    >
      <span className="ladies-hall-bloom" />
      <span className="ladies-hall-can">
        <i />
      </span>
      <div className="ladies-vignette" style={{ ['--v' as string]: '0.62' }} />
      <div className="ladies-grain" />
      <div className="ladies-hall-stage">
        <div className="ladies-hall-group">
          <div className="ladies-hall-visual">
            <div className="ladies-quad-wrap" aria-hidden>
              {quad('is-far', still ? 6 : combo)}
              {quad('is-near', still ? 6 : near)}
            </div>
          </div>
          <div className="ladies-hall-controls">
            <button type="button" className="ladies-forward" ref={forwardRef} onClick={goForward}>
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
                <path d="M6 14.5 12 8.5l6 6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
              <span>{depth === 1 ? 'Step closer..' : 'Meet The Ladies..'}</span>
            </button>
            {depth > 1 ? (
              <button type="button" className="ladies-back" onClick={goBack} aria-label="Step back">
                <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
                  <path d="M6 9.5 12 15.5l6-6" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                </svg>
              </button>
            ) : null}
            <div className="ladies-hall-links">
              <button type="button" className="ladies-skip" onClick={onSkip}>
                Skip to the rooms
              </button>
              <button type="button" className="ladies-skip" onClick={onAll}>
                All twenty..
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Fixed salon table. Columns Ivy, Sophie, Nina, Ava. Rows Blanc, Mono, Blush, Rouge, Noir. */
const SALON_LADIES = [
  { pose: 'eye', name: 'Ivy' },
  { pose: 'ear', name: 'Sophie' },
  { pose: 'cheek', name: 'Nina' },
  { pose: 'lips', name: 'Ava' },
] as const;
const SALON_ROWS = [
  { palette: 'blanc', name: 'Blanc' },
  { palette: 'mono', name: 'Mono' },
  { palette: 'blush', name: 'Blush' },
  { palette: 'rouge', name: 'Rouge' },
  { palette: 'noir', name: 'Noir' },
] as const;

function SalonWall({
  currentId,
  phase,
  keptId,
  onClose,
  onPick,
}: {
  currentId: string | null;
  phase: 'in' | 'out' | 'pick';
  keptId: string | null;
  onClose: () => void;
  onPick: (work: LadyWork, el: HTMLButtonElement) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const phaseRef = useRef(phase);
  onCloseRef.current = onClose;
  phaseRef.current = phase;

  useEffect(() => {
    if (phase !== 'in') return;
    const root = rootRef.current;
    if (!root) return;
    const thumbs = [...root.querySelectorAll<HTMLButtonElement>('.ladies-salon-thumb')];
    const current = thumbs.find((btn) => btn.getAttribute('aria-current') === 'true');
    (current || thumbs[0])?.focus({ preventScroll: true });
  }, [phase, currentId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const root = rootRef.current;
      if (!root) return;
      if (phaseRef.current !== 'in') {
        if (e.key === 'Escape' || e.key === 'Tab' || e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      const thumbs = [...root.querySelectorAll<HTMLButtonElement>('.ladies-salon-thumb')];
      const closeBtn = root.querySelector<HTMLButtonElement>('.ladies-salon-close');
      const active = document.activeElement as HTMLElement | null;
      const order = [closeBtn, ...thumbs].filter((node): node is HTMLButtonElement => Boolean(node));
      const ti = thumbs.indexOf(active as HTMLButtonElement);
      if (e.key === 'Tab') {
        if (!order.length) return;
        e.preventDefault();
        e.stopPropagation();
        const at = order.indexOf(active as HTMLButtonElement);
        const dir = e.shiftKey ? -1 : 1;
        const next = at < 0 ? 0 : (at + dir + order.length) % order.length;
        order[next]?.focus();
        return;
      }
      if (ti < 0) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        thumbs[ti]?.click();
        return;
      }
      const col = ti % 4;
      const row = Math.floor(ti / 4);
      let nr = row;
      let nc = col;
      if (e.key === 'ArrowLeft') nc = Math.max(0, col - 1);
      else if (e.key === 'ArrowRight') nc = Math.min(3, col + 1);
      else if (e.key === 'ArrowUp') nr = Math.max(0, row - 1);
      else if (e.key === 'ArrowDown') nr = Math.min(4, row + 1);
      else if (e.key === 'Home') nc = 0;
      else if (e.key === 'End') nc = 3;
      else return;
      e.preventDefault();
      e.stopPropagation();
      if (nr !== row || nc !== col) thumbs[nr * 4 + nc]?.focus();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, []);

  const rows = SALON_ROWS.map((row, rowIndex) => {
    const cells = SALON_LADIES.map((lady, colIndex) => ({
      lady,
      colIndex,
      work: workById(`${lady.pose}-${row.palette}`) as LadyWork | null,
    }));
    return { row, rowIndex, cells, rowCurrent: cells.some((cell) => cell.work?.id === currentId) };
  });
  const currentCols = new Set(
    rows.flatMap((row) => row.cells.filter((cell) => cell.work?.id === currentId).map((cell) => cell.colIndex)),
  );

  return (
    <div
      ref={rootRef}
      className={`ladies-salon${phase === 'out' ? ' is-out' : ''}${phase === 'pick' ? ' is-pick' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="The Ladies"
    >
      <div className="ladies-salon-ground" />
      <div className="ladies-salon-bar">
        <p className="ladies-salon-kicker">The Ladies</p>
        <button type="button" className="ladies-salon-close" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </div>
      <div className="ladies-salon-stage">
        <div className="ladies-salon-board">
          <div className="ladies-salon-heads">
            <span />
            {SALON_LADIES.map((lady, colIndex) => (
              <span
                key={lady.name}
                className={`ladies-salon-lady${currentCols.has(colIndex) ? ' is-current' : ''}`}
                data-col={colIndex}
                aria-hidden="true"
              >
                {lady.name}
              </span>
            ))}
          </div>
          <div className="ladies-salon-grid">
            {rows.map(({ row, rowIndex, cells, rowCurrent }) => (
              <div key={row.name} className="ladies-salon-row">
                <span
                  className={`ladies-salon-pal${rowCurrent ? ' is-current' : ''}`}
                  data-row={rowIndex}
                  aria-hidden="true"
                >
                  {row.name}
                </span>
                {cells.map(({ colIndex, work }) => (work ? (
                  <button
                    key={`${rowIndex}-${colIndex}`}
                    type="button"
                    className={`ladies-salon-thumb${keptId === work.id ? ' is-kept' : ''}`}
                    data-row={rowIndex}
                    data-col={colIndex}
                    aria-label={work.spoken}
                    aria-current={work.id === currentId ? 'true' : undefined}
                    onClick={(e) => onPick(work, e.currentTarget)}
                  >
                    <img alt="" src={work.src480} decoding="async" loading="lazy" fetchPriority="low" draggable={false} />
                  </button>
                ) : (
                  <span key={`${rowIndex}-${colIndex}`} />
                )))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function LadiesRooms() {
  const narrow = useNarrow();
  const phone = usePhone();
  const short = useShort();
  const sheetOverlay = useSheetOverlay();
  const wideLedge = useWideLedge();
  const [scene, setScene] = useState<Scene>({ kind: 'hall', depth: 1 });
  const [outgoing, setOutgoing] = useState<Scene | null>(null);
  const [motion, setMotion] = useState<Motion | null>(null);
  const [visit, setVisit] = useState<string[]>(baseOrder);
  const [memory, setMemory] = useState<PoseMemory[]>(() =>
    rooms.filter((room) => !room.salon).map((room) => {
      const list = SHADES[room.type] || SHADES.dark;
      return { hang: '5', shade: 2, wall: list[2]?.hex || '#1f1d24', tone: 'silver' as FrameTone, mat: 1 as const, size: 0.75 };
    }),
  );
  const [poseHung, setPoseHung] = useState<string[][]>(() =>
    poses.map(([pose]) => VALUE.map((palette) => `${pose}-${palette}`).filter((id) => works.some((item) => item.id === id))),
  );
  const [salonShade, setSalonShade] = useState(2);
  const [salonWall, setSalonWall] = useState(SHADES.grand[2]?.hex || '#a39888');
  const [salonSize, setSalonSize] = useState(0.75);
  const [salonTone, setSalonTone] = useState<FrameTone>('silver');
  const [salonMat, setSalonMat] = useState<0 | 1 | 2>(1);
  const [matColour, setMatColour] = useState('frame');
  const [matMenu, setMatMenu] = useState(false);
  const matMenuRef = useRef<HTMLDivElement>(null);
  const matWrote = useRef(false);
  const openingGrid = defaultSalonGrid(works.length) as GridChoice;
  const openingShape = shownShape(openingGrid.cols, openingGrid.rows);
  const openingVisible = openingHang(openingShape.cols, openingShape.rows);
  const openingOrder = [...openingVisible, ...WORK_IDS.filter((id) => !openingVisible.includes(id))];
  const [arrange, setArrange] = useState<OrderName>('spectrum');
  const [settings, setSettings] = useState<ArrangeSettings>({ sitter: null, lastSystem: 'spectrum' });
  const [order, setOrder] = useState<string[]>(openingOrder);
  const [yours, setYours] = useState(false);
  const [grid, setGrid] = useState<GridChoice>(openingGrid);
  const [swapOn, setSwapOn] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [ledgePose, setLedgePose] = useState(poses[0][0]);
  const [blend, setBlend] = useState<Record<number, string> | null>(null);
  const [phase, setPhase] = useState<'still' | 'in' | 'out'>('still');
  const [full, setFull] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [look, setLook] = useState<{ id: string; from: { left: number; top: number; width: number; height: number } | null } | null>(null);
  const [salonOpen, setSalonOpen] = useState<{ via: 'header' | 'observe'; currentId: string | null } | null>(null);
  const [salonPhase, setSalonPhase] = useState<'in' | 'out' | 'pick'>('in');
  const [salonKept, setSalonKept] = useState<string | null>(null);
  const [sizeDrag, setSizeDrag] = useState(false);
  const [optionTab, setOptionTab] = useState<OptionTab>('hang');
  const [box, setBox] = useState({ w: 0, h: 0 });
  const shellRef = useRef<HTMLElement>(null);
  const seenHang = useRef<string | null>(null);
  const quietSwap = useRef(false);
  const returnFocus = useRef<number | null>(null);
  const pickedRef = useRef<number | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const clusterRef = useRef<HTMLDivElement>(null);
  const slotRef = useRef<HTMLDivElement>(null);
  const frameRefs = useRef(new Map<number, HTMLElement>());
  const changeRef = useRef<HTMLButtonElement>(null);
  const orderRef = useRef<string[]>(order);
  const arrangeRef = useRef<OrderName>(arrange);
  const settingsRef = useRef<ArrangeSettings>(settings);
  const hangMemory = useRef<HangMemory>({
    byKey: { [`${openingShape.cols}x${openingShape.rows}:spectrum`]: [openingVisible] },
    shuffle: [],
    sitters: [],
    lastSystem: 'spectrum',
  });
  const shapeRef = useRef<string | null>(null);
  const timer = useRef(0);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const sheetSwipe = useRef<{ x: number; y: number } | null>(null);
  const sheetMoved = useRef(false);
  const ignorePick = useRef(false);
  const lookTrigger = useRef<HTMLElement | null>(null);
  const lookRef = useRef(look);
  lookRef.current = look;
  const salonOpenRef = useRef(salonOpen);
  salonOpenRef.current = salonOpen;
  const salonTriggerRef = useRef<HTMLButtonElement>(null);
  const salonRectRef = useRef<{ left: number; top: number; width: number; height: number } | null>(null);
  const armPickRef = useRef<ArmPick | null>(null);

  const eye = works.find((work) => work.id === 'eye-blanc');

  useEffect(() => {
    if (eye) {
      preload(eye.src480);
      preload(eye.src960);
    }
    const stored = readOrder();
    setVisit(stored);
    const seen = sessionStorage.getItem(SEEN) === '1';
    if (!seen) return;
    const hash = window.location.hash.replace('#', '');
    const index = stored.indexOf(hash);
    setScene({ kind: 'room', index: index < 0 ? 0 : index });
  }, [eye]);

  const storeOrder = (ids: string[]) => {
    sessionStorage.setItem(ORDER_KEY, JSON.stringify(ids));
    sessionStorage.setItem(SEEN, '1');
  };

  const writeHash = (id: string) => {
    const next = `${window.location.pathname}${window.location.search}#${id}`;
    window.history.replaceState(null, '', next);
  };

  const travel = useCallback((next: Scene, kind: 'move' | 'push') => {
    window.clearTimeout(timer.current);
    const fade = reducedMotion();
    setOutgoing(scene);
    setScene(next);
    setMotion(fade ? 'fade' : kind);
    timer.current = window.setTimeout(() => {
      setOutgoing(null);
      setMotion(null);
    }, fade ? 320 : kind === 'push' ? 1220 : 820);
  }, [scene]);

  const openAt = useCallback(
    (ids: string[], index: number, kind?: 'move' | 'push') => {
      const id = ids[index];
      if (!id) return;
      setVisit(ids);
      storeOrder(ids);
      writeHash(id);
      setSwapOn(false);
      setPicked(null);
      setBlend(null);
      setOptionsOpen(false);
      if (kind) travel({ kind: 'room', index }, kind);
      else {
        window.clearTimeout(timer.current);
        setOutgoing(null);
        setMotion(null);
        setScene({ kind: 'room', index });
      }
    },
    [travel],
  );

  const enterRandom = useCallback((salonRoom = false) => {
    const ids = poses.map((item) => item[0]);
    const start = ids[Math.floor(Math.random() * ids.length)] || ids[0];
    const next = orderFromPick(start);
    openAt(next, salonRoom ? next.length - 1 : 0, 'move');
  }, [openAt]);

  const stepDepth = useCallback(
    (dir: -1 | 1) => {
      if (scene.kind !== 'hall') return;
      if (dir < 0 && scene.depth === 1) return;
      if (dir > 0 && scene.depth === 2) {
        enterRandom(false);
        return;
      }
      const depth = (scene.depth + dir) as 1 | 2;
      setScene({ kind: 'hall', depth });
    },
    [scene, enterRandom],
  );

  const stepRoom = useCallback(
    (dir: -1 | 1) => {
      if (scene.kind !== 'room') return;
      setOptionsOpen(false);
      setSwapOn(false);
      setPicked(null);
      setBlend(null);
      if (dir < 0 && scene.index === 0) {
        travel({ kind: 'hall', depth: 2 }, 'move');
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
        return;
      }
      const next = scene.index + dir;
      if (next < 0 || next >= visit.length) return;
      const current = roomById(visit[scene.index]);
      const target = roomById(visit[next]);
      const push = dir > 0 && current && !current.salon && Boolean(target?.salon);
      openAt(visit, next, push ? 'push' : undefined);
    },
    [scene, visit, openAt, travel],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (salonOpenRef.current) return;
      if (lookRef.current) return;
      const target = e.target as HTMLElement | null;
      if (optionsOpen && e.key === 'Escape') {
        e.preventDefault();
        if (matMenu) {
          setMatMenu(false);
          return;
        }
        setOptionsOpen(false);
        return;
      }
      if (target?.closest('input, textarea, [role="radiogroup"], [role="menu"], .ladies-ledge, .ladies-hang-menu, .ladies-options')) return;
      if (scene.kind === 'hall') {
        if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
          e.preventDefault();
          stepDepth(1);
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'Backspace') {
          e.preventDefault();
          stepDepth(-1);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          enterRandom(false);
        } else if ((e.key === ' ' || e.key === 'Enter') && !(target instanceof HTMLButtonElement)) {
          e.preventDefault();
          stepDepth(1);
        }
        return;
      }
      if (e.key === 'Escape' && full) {
        e.preventDefault();
        setFull(false);
        setOptionsOpen(false);
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepRoom(-1);
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepRoom(1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [scene, stepDepth, stepRoom, enterRandom, full, optionsOpen, matMenu]);

  const room = scene.kind === 'room' ? roomById(visit[scene.index]) : null;
  const poseIndex = room && !room.salon ? poses.findIndex((item) => item[0] === room.id) : -1;
  const mem = poseIndex >= 0 ? memory[poseIndex] : null;
  const salon = Boolean(room?.salon);

  useEffect(() => {
    if (salon || !salonOpen) return;
    setSalonOpen(null);
    setSalonPhase('in');
    setSalonKept(null);
  }, [salon, salonOpen]);
  const shadeList = SHADES[salon ? 'grand' : room?.type || 'dark'] || SHADES.dark;
  const shadeHex = salon ? salonWall : mem?.wall || shadeList[mem?.shade ?? 2]?.hex;
  const pale = isPale(shadeHex || '#111');
  const preset = pale ? PRESETS.pale : PRESETS[(salon ? 'grand' : room?.type) as keyof typeof PRESETS] || PRESETS.dark;

  useEffect(() => {
    if (scene.kind !== 'room' || !room) return;
    const id = onIdle(() => {
      const next = roomById(visit[scene.index + 1]);
      const pool = !next || next.salon ? works : works.filter((item) => item.pose === next.id);
      for (const item of pool) preload(item.src960);
    });
    return () => {
      if (window.cancelIdleCallback && typeof id === 'number') window.cancelIdleCallback(id);
    };
  }, [scene, room, visit]);

  const patch = (recipe: (current: PoseMemory) => PoseMemory) => {
    setMemory((prev) => prev.map((item, i) => (i === poseIndex ? recipe(item) : item)));
  };

  const layout = layoutFor(mem?.hang || '2x2');

  const grids = salonGrids(works.length) as GridChoice[];
  const activeGrid = grids.find((item) => item.cols === grid.cols && item.rows === grid.rows) || grid;
  const allTwenty = activeGrid.cols === 5 && activeGrid.rows === 4;
  const flowShape = shownShape(activeGrid.cols || 1, activeGrid.rows || 1);
  const flowCols = flowShape.cols;
  const flowRows = flowShape.rows;
  const flowCount = flowCols * flowRows;
  orderRef.current = order;
  arrangeRef.current = arrange;
  settingsRef.current = settings;
  const shownIds = order.slice(0, flowCount);
  const shownKey = `${shownIds.join('|')}|${flowCols}x${flowRows}`;
  const poseShown = poseIndex >= 0 ? (poseHung[poseIndex] || []).slice(0, layout.count) : [];
  const lookHung = scene.kind === 'room' ? (salon ? shownIds : poseShown) : [];
  const lookSeen = new Set(lookHung);
  const lookOrder = [...lookHung, ...works.map((item) => item.id).filter((id) => !lookSeen.has(id))]
    .map((id) => workById(id) as LadyWork | null)
    .filter((item): item is LadyWork => Boolean(item));
  const lookWork = look ? (workById(look.id) as LadyWork | null) : null;
  const lookAt = lookWork ? lookOrder.findIndex((item) => item.id === lookWork.id) : -1;
  const lookPrev = lookAt > 0 ? lookOrder[lookAt - 1] : null;
  const lookNext = lookAt >= 0 && lookAt < lookOrder.length - 1 ? lookOrder[lookAt + 1] : null;
  const lookPicks = lookHung
    .map((id) => workById(id) as LadyWork | null)
    .filter((item): item is LadyWork => Boolean(item))
    .map((item) => ({
      id: item.id,
      src: item.src480,
      label: salon
        ? observeTitle(item)
        : (palettes.find((pair) => pair[0] === item.palette)?.[1] || ''),
      spoken: item.spoken,
    }));
  const reelKey = salon ? shownKey : `${poseShown.join('|')}|${mem?.hang || ''}`;

  const fiveStack = !salon && (mem?.hang || '5') === '5' && phone;
  const fitCols = fiveStack ? 3 : salon ? flowCols : layout.cols;
  const fitRows = fiveStack ? 2 : salon ? flowRows : layout.rows;
  const scale = Math.min(1, Math.max(0.55, salon ? salonSize : mem?.size ?? 0.75));
  const grand = salon && allTwenty;
  let fitW = box.w;
  if (grand && box.w > 0 && typeof window !== 'undefined') {
    const inset = Math.max(0, (window.innerWidth - box.w) / 2);
    if (inset < 16) fitW = Math.max(8, box.w - (16 - inset) * 2);
  }
  const fitted = fitTiles(fitW, box.h, fitCols, fitRows, narrow, full, scale, grand);
  let tile = salon && allTwenty
    ? (fitted.tile > 0 ? Math.floor(fitted.tile) : 0)
    : (fitted.tile > 0 ? Math.max(8, fitted.tile) : 0);
  let gap = fitted.gap;
  if (grand && tile > 0 && box.w > 8 && box.h > 8) {
    const minGap = narrow || sheetOverlay ? 10 : 0;
    const laid = (t: number, g: number) => ({
      w: fitCols * t + Math.max(0, fitCols - 1) * g,
      h: fitRows * t + Math.max(0, fitRows - 1) * g,
    });
    const fitsBox = (t: number, g: number) => {
      const size = laid(t, g);
      return size.w <= box.w + 0.5 && size.h <= box.h + 0.5;
    };
    if (!fitsBox(tile, gap)) {
      const base = (narrow ? 18 : 26) * 0.6;
      const span = (length: number, count: number, g: number) => (length - g * Math.max(0, count - 1)) / count;
      const roomAt = (g: number) => Math.min(span(fitW, fitCols, g), span(box.h, fitRows, g));
      let desired = Math.max(1, Math.floor(roomAt(Math.min(base, gap)) * scale));
      let nextGap = Math.max(minGap, gap);
      while (!fitsBox(desired, nextGap) && nextGap > minGap) nextGap -= 1;
      while (!fitsBox(desired, nextGap) && desired > 1) desired -= 1;
      tile = desired;
      gap = nextGap;
    }
  }

  useEffect(() => {
    if (!salon || scene.kind !== 'room' || box.w < 40 || box.h < 40) return;
    if (grid.cols === 5 && grid.rows === 4) return;
    if (fitTiles(box.w, box.h, grid.cols, grid.rows, narrow, false, 1).tile >= 64) return;
    let best: GridChoice | null = null;
    let bestCount = -1;
    let bestTile = -1;
    for (const item of grids) {
      if (item.cols === 5 && item.rows === 4) continue;
      const nextTile = fitTiles(box.w, box.h, item.cols, item.rows, narrow, false, 1).tile;
      if (nextTile < 64) continue;
      const count = item.cols * item.rows;
      if (count > bestCount || (count === bestCount && nextTile > bestTile)) {
        best = item;
        bestCount = count;
        bestTile = nextTile;
      }
    }
    if (!best || (best.cols === grid.cols && best.rows === grid.rows)) return;
    setGrid(best);
  }, [salon, scene, box.w, box.h, narrow, grid, grids]);

  useEffect(() => {
    if (salon || scene.kind !== 'room' || !room || box.w < 40) return;
    const idx = poses.findIndex((item) => item[0] === room.id);
    if (idx < 0) return;
    const currentId = memory[idx]?.hang || '5';
    const current = POSE_HANGS.find((item) => item.key === currentId);
    if (current && (current.key === '1' || current.key === '5' || fitTiles(box.w, box.h, current.cols, current.rows, narrow, false, 1).tile >= 64)) return;
    let best = POSE_HANGS[0];
    let bestTile = fitTiles(box.w, box.h, best.cols, best.rows, narrow, false, 1).tile;
    for (const item of POSE_HANGS) {
      const nextTile = fitTiles(box.w, box.h, item.cols, item.rows, narrow, false, 1).tile;
      if (nextTile < 64 && item.key !== '1') continue;
      const count = item.cols * item.rows;
      const bestCount = best.cols * best.rows;
      if (count > bestCount || (count === bestCount && nextTile > bestTile)) {
        best = item;
        bestTile = nextTile;
      }
    }
    if (best.key === currentId) return;
    setMemory((prev) => prev.map((item, i) => (i === idx ? { ...item, hang: best.key } : item)));
  }, [box.w, box.h, narrow, salon, scene, room, memory]);

  useEffect(() => {
    const key = `${flowCols}x${flowRows}`;
    if (shapeRef.current === null) {
      shapeRef.current = key;
      return;
    }
    if (shapeRef.current === key) return;
    shapeRef.current = key;
    const rolled = drawHang(arrangeRef.current, flowCols, flowRows, hangMemory.current);
    hangMemory.current = rolled.memory;
    const nextSettings = { sitter: rolled.sitter, lastSystem: rolled.system };
    settingsRef.current = nextSettings;
    setSettings(nextSettings);
    const next = rolled.ids;
    const prev = orderRef.current;
    const count = flowCols * flowRows;
    const map: Record<number, string> = {};
    for (let i = 0; i < count; i += 1) {
      if (prev[i] && next[i] && prev[i] !== next[i]) map[i] = prev[i];
    }
    quietSwap.current = true;
    orderRef.current = next;
    if (salon) {
      setBlend(Object.keys(map).length ? map : null);
      setYours(false);
    }
    setOrder(next);
  }, [flowCols, flowRows, salon]);

  useEffect(() => {
    if (scene.kind !== 'room' || !room) {
      seenHang.current = null;
      setPhase('still');
      return;
    }
    const key = `${room.id}:${reelKey}`;
    const seenRoom = seenHang.current?.split(':')[0];
    if (seenHang.current == null || seenRoom !== room.id) {
      seenHang.current = key;
      quietSwap.current = false;
      setPhase('still');
      return;
    }
    if (quietSwap.current) {
      quietSwap.current = false;
      if (seenHang.current !== key) {
        seenHang.current = key;
        setPhase('still');
      }
      return;
    }
    if (seenHang.current === key) return;
    seenHang.current = key;
    if (reducedMotion()) {
      setPhase('still');
      return;
    }
    setPhase('out');
    const id = window.setTimeout(() => setPhase('in'), 180);
    return () => window.clearTimeout(id);
  }, [reelKey, scene, room]);

  useLayoutEffect(() => {
    const node = slotRef.current;
    if (!node || scene.kind !== 'room') return;
    const read = () => {
      const w = node.clientWidth;
      const h = node.clientHeight;
      setBox((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(node);
    return () => ro.disconnect();
  }, [scene, full, narrow, salon, flowCols, flowRows]);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage || scene.kind !== 'room') return;
    const controls = stage.querySelector<HTMLElement>('.ladies-controls');
    const sheet = stage.querySelector<HTMLElement>('.ladies-options');
    const apply = () => {
      stage.style.setProperty('--controls', `${controls && !full ? Math.ceil(controls.offsetHeight) : 0}px`);
      stage.style.setProperty('--sheet', `${sheet ? Math.ceil(sheet.offsetTop + sheet.offsetHeight) : 0}px`);
    };
    apply();
    const ro = new ResizeObserver(apply);
    if (controls) ro.observe(controls);
    if (sheet) ro.observe(sheet);
    return () => ro.disconnect();
  }, [scene, full, salon, optionsOpen, optionTab, swapOn]);

  useEffect(() => {
    let active = false;
    const onChange = () => {
      if (document.fullscreenElement) active = true;
      else if (active) {
        active = false;
        setFull(false);
        setOptionsOpen(false);
      }
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  useEffect(() => {
    if (!optionsOpen || !sheetOverlay) setSizeDrag(false);
  }, [optionsOpen, sheetOverlay]);

  useEffect(() => {
    if (!optionsOpen) return;
    document.querySelector<HTMLElement>('.ladies-options-tabs [aria-selected="true"]')?.focus();
  }, [optionsOpen]);

  useLayoutEffect(() => {
    try {
      const saved = sessionStorage.getItem('ladies-mat');
      if (saved && LADY_MATS.some((item) => item.id === saved)) setMatColour(saved);
    } catch {
      /* session storage can be blocked */
    }
  }, []);

  useEffect(() => {
    if (!matWrote.current) {
      matWrote.current = true;
      return;
    }
    try {
      sessionStorage.setItem('ladies-mat', matColour);
    } catch {
      /* session storage can be blocked */
    }
  }, [matColour]);

  useEffect(() => {
    if (!optionsOpen) setMatMenu(false);
  }, [optionsOpen]);

  useEffect(() => {
    if (!matMenu) return;
    const onDown = (e: PointerEvent) => {
      if (!matMenuRef.current?.contains(e.target as Node)) setMatMenu(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [matMenu]);

  useLayoutEffect(() => {
    if (!matMenu) return;
    const place = () => {
      const root = matMenuRef.current;
      const menu = root?.querySelector<HTMLElement>('.ladies-mat-menu');
      const btn = root?.querySelector<HTMLElement>(':scope > button');
      if (!menu || !btn) return;
      const probe = document.createElement('div');
      probe.style.cssText = 'position:fixed;left:0;visibility:hidden;pointer-events:none;padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right)';
      document.body.appendChild(probe);
      const box = getComputedStyle(probe);
      const safeL = parseFloat(box.paddingLeft) || 0;
      const safeR = parseFloat(box.paddingRight) || 0;
      probe.remove();
      const width = menu.getBoundingClientRect().width;
      const anchor = btn.getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      const minL = 12 + safeL;
      const maxL = Math.max(minL, vw - 12 - safeR - width);
      const preferred = vw < 600 ? anchor.right - width : anchor.left + (anchor.width - width) / 2;
      const left = Math.min(Math.max(preferred, minL), maxL);
      menu.style.position = 'fixed';
      menu.style.top = `${Math.round(anchor.bottom + 6)}px`;
      menu.style.left = `${Math.round(left)}px`;
      menu.style.right = 'auto';
      menu.style.transform = 'none';
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [matMenu]);

  pickedRef.current = picked;

  const closeSwap = useCallback((restore = true) => {
    returnFocus.current = restore ? (pickedRef.current == null ? -1 : pickedRef.current) : null;
    setSwapOn(false);
    setPicked(null);
    setBlend(null);
  }, []);

  const openLook = (work: LadyWork, trigger: HTMLElement | null) => {
    setOptionsOpen(false);
    closeSwap(false);
    const root = shellRef.current?.querySelector('.ladies-pane.is-in') || shellRef.current;
    const frame = trigger?.classList.contains('ladies-frame')
      ? trigger
      : (root?.querySelector(`.ladies-frame[data-work="${work.id}"]`) as HTMLElement | null);
    const rect = frame?.getBoundingClientRect();
    lookTrigger.current = trigger;
    try { sessionStorage.setItem(LOOK_LAST, work.id); } catch { /* private mode */ }
    setLook({
      id: work.id,
      from: rect && rect.width > 2 && rect.height > 2
        ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
        : null,
    });
  };

  const closeLook = () => {
    const trigger = lookTrigger.current;
    setLook(null);
    window.setTimeout(() => trigger?.focus(), 0);
  };

  const stepLook = (id: string) => {
    try { sessionStorage.setItem(LOOK_LAST, id); } catch { /* private mode */ }
    setLook((cur) => (cur ? { id, from: null } : cur));
  };

  useEffect(() => {
    if (!salonOpen || salonPhase === 'in') return undefined;
    const phase = salonPhase;
    const session = salonOpen;
    const kept = salonKept;
    const id = window.setTimeout(() => {
      const rect = salonRectRef.current;
      if (phase === 'pick' && kept) {
        const work = workById(kept) as LadyWork | null;
        if (work && session.via === 'observe' && lookRef.current && work.id !== lookRef.current.id && rect) {
          armPickRef.current?.(rect, work.src480);
          try { sessionStorage.setItem(LOOK_LAST, work.id); } catch { /* private mode */ }
          setLook({ id: work.id, from: null });
        } else if (work && session.via === 'header' && rect) {
          setOptionsOpen(false);
          returnFocus.current = null;
          setSwapOn(false);
          setPicked(null);
          setBlend(null);
          lookTrigger.current = salonTriggerRef.current;
          try { sessionStorage.setItem(LOOK_LAST, work.id); } catch { /* private mode */ }
          setLook({ id: work.id, from: rect.width > 2 ? rect : null });
        }
      }
      const backToObserve = phase === 'out' && session.via === 'observe' && Boolean(lookRef.current);
      const backToHeader = phase === 'out' && session.via === 'header';
      setSalonOpen(null);
      setSalonPhase('in');
      setSalonKept(null);
      if (backToObserve || backToHeader) {
        window.setTimeout(() => {
          if (backToObserve) {
            document.querySelector<HTMLButtonElement>('.ex-look.is-ladies button[aria-label="Choose a work"]')?.focus();
          } else {
            salonTriggerRef.current?.focus();
          }
        }, 0);
      }
    }, 200);
    return () => window.clearTimeout(id);
  }, [salonPhase, salonOpen, salonKept]);

  useEffect(() => {
    if (!blend) return;
    const id = window.setTimeout(() => setBlend(null), reducedMotion() ? 140 : 1100);
    return () => window.clearTimeout(id);
  }, [blend]);

  useEffect(() => {
    if (!swapOn && !optionsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (salonOpenRef.current) return;
      if (lookRef.current) return;
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      if (matMenu) {
        setMatMenu(false);
        return;
      }
      if (optionsOpen) {
        setOptionsOpen(false);
        return;
      }
      closeSwap();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [swapOn, optionsOpen, closeSwap, matMenu]);

  useLayoutEffect(() => {
    if (swapOn) return;
    const index = returnFocus.current;
    if (index == null) return;
    returnFocus.current = null;
    if (index < 0) {
      changeRef.current?.focus();
      return;
    }
    frameRefs.current.get(index)?.focus();
  }, [swapOn, shownKey]);

  const metrics = narrow || short
    ? { ceil: salon ? 56 : 50, clear: 28, floor: full ? 0 : 36, label: full ? 0 : 16 }
    : { ceil: salon ? 96 : 76, clear: 40, floor: full ? 0 : 50, label: full ? 0 : 16 };

  const liveText = scene.kind === 'hall'
    ? (scene.depth === 1 ? 'Step closer..' : 'Meet The Ladies..')
    : room
      ? `${room.salon ? 'All twenty..' : room.name}, room ${scene.index + 1} of ${visit.length}`
      : '';

  const commitHang = (next: string[], count: number) => {
    const prev = orderRef.current;
    const map: Record<number, string> = {};
    const n = Math.min(count, next.length, prev.length);
    for (let i = 0; i < n; i += 1) {
      if (prev[i] && next[i] && prev[i] !== next[i]) map[i] = prev[i];
    }
    quietSwap.current = true;
    orderRef.current = next;
    setBlend(Object.keys(map).length ? map : null);
    setOrder(next);
    setYours(false);
  };

  const chooseOrder = (name: OrderName) => {
    const rolled = drawHang(name, flowCols, flowRows, hangMemory.current);
    hangMemory.current = rolled.memory;
    const nextSettings = { sitter: rolled.sitter, lastSystem: rolled.system };
    arrangeRef.current = name;
    settingsRef.current = nextSettings;
    setArrange(name);
    setSettings(nextSettings);
    commitHang(rolled.ids, flowCols * flowRows);
  };

  const openSalon = (via: 'header' | 'observe') => {
    if (salonOpenRef.current) return;
    let currentId: string | null = null;
    if (via === 'observe' && lookRef.current) currentId = lookRef.current.id;
    else {
      try {
        const stored = sessionStorage.getItem(LOOK_LAST) || '';
        if (stored && workById(stored)) currentId = stored;
      } catch { /* private mode */ }
    }
    setSalonKept(null);
    setSalonPhase('in');
    setSalonOpen({ via, currentId });
  };

  const renderRoom = (index: number, livePane: boolean) => {
    const current = roomById(visit[index]);
    if (!current) return null;
    const isSalon = Boolean(current.salon);
    const list = isSalon ? SHADES.grand : SHADES[current.type] || SHADES.dark;
    const localPose = poses.findIndex((item) => item[0] === current.id);
    const poseMem = localPose >= 0 ? memory[localPose] : null;
    const hex = isSalon ? salonWall : poseMem?.wall || list[poseMem?.shade ?? 2]?.hex;
    const tone = isSalon ? salonTone : poseMem?.tone || 'silver';
    const mat = isSalon ? salonMat : poseMem?.mat ?? 1;
    const localPale = isPale(hex || '#111');
    const localPreset = localPale ? PRESETS.pale : PRESETS[(isSalon ? 'grand' : current.type) as keyof typeof PRESETS] || PRESETS.dark;
    const hang = layoutFor(poseMem?.hang || '5');
    const roomSlots = (localPose >= 0 ? poseHung[localPose] || [] : [])
      .slice(0, hang.count)
      .map((id) => workById(id) as LadyWork | null)
      .filter((item): item is LadyWork => Boolean(item));
    const viewIds = isSalon ? shownIds : roomSlots.map((item) => item.id);
    const viewWorks = isSalon
      ? shownIds.map((id) => workById(id) as LadyWork | null).filter((item): item is LadyWork => Boolean(item))
      : roomSlots;
    const cols = isSalon ? flowCols : hang.cols;
    const rows = isSalon ? flowRows : hang.rows;
    const stagger = viewWorks.length > 1 ? Math.min(40, 800 / (viewWorks.length - 1)) : 0;
    const openFull = () => {
      setFull(true);
      const node = shellRef.current;
      if (node?.requestFullscreen) node.requestFullscreen().catch(() => {});
    };
    const openFromControl = (trigger: HTMLElement) => {
      let stored = '';
      try { stored = sessionStorage.getItem(LOOK_LAST) || ''; } catch { /* private mode */ }
      const remembered = stored ? (workById(stored) as LadyWork | null) : null;
      const work = remembered || viewWorks[0];
      if (work) openLook(work, trigger);
    };
    const beginSwap = (slot: number | null) => {
      setOptionsOpen(false);
      setSwapOn(true);
      if (slot == null) {
        setPicked(null);
        const first = viewIds[0] ? (workById(viewIds[0]) as LadyWork | null) : null;
        if (first) setLedgePose(first.pose);
        return;
      }
      setPicked(slot);
      const chosen = viewWorks[slot];
      if (chosen) setLedgePose(chosen.pose);
    };
    const chooseFrame = (slot: number) => {
      if (ignorePick.current || (optionsOpen && sheetOverlay)) {
        ignorePick.current = false;
        if (optionsOpen) setOptionsOpen(false);
        return;
      }
      if (isSalon && !full && !swapOn) {
        beginSwap(slot);
        return;
      }
      if (!swapOn) return;
      setPicked(slot);
      const chosen = viewWorks[slot];
      if (chosen) setLedgePose(chosen.pose);
    };
    const applySwap = (id: string) => {
      if (picked == null) return;
      const currentId = viewIds[picked];
      if (!currentId || currentId === id) return;
      quietSwap.current = true;
      setBlend({ [picked]: currentId });
      if (isSalon) {
        setYours(true);
        setOrder((prev) => {
          const next = exchangeAt(prev, picked, id);
          orderRef.current = next;
          return next;
        });
        return;
      }
      if (localPose < 0) return;
      setPoseHung((prev) => prev.map((list, at) => (at === localPose ? replaceSlot(list, picked, id) : list)));
    };
    const resetWall = () => {
      quietSwap.current = true;
      setBlend(null);
      if (isSalon) {
        chooseOrder(arrangeRef.current);
        return;
      }
      if (localPose < 0) return;
      const ids = works.filter((item) => item.pose === current.id).map((item) => item.id);
      setPoseHung((prev) => prev.map((list, at) => (at === localPose ? ids : list)));
    };

    const onWallDown = (e: ReactPointerEvent) => {
      if ((e.target as HTMLElement).closest('button, a, input, .ex-arrange-more, .ladies-frame, .ladies-ledge, .ladies-guide, .ladies-options, .ladies-nav, .ladies-fullnav, .ex-arrange-size, .ladies-head-mid')) return;
      swipe.current = { x: e.clientX, y: e.clientY };
    };
    const onWallUp = (e: ReactPointerEvent) => {
      if (!swipe.current) return;
      const dx = e.clientX - swipe.current.x;
      const dy = e.clientY - swipe.current.y;
      swipe.current = null;
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12) {
        if (optionsOpen && livePane) {
          setOptionsOpen(false);
          return;
        }
        if (swapOn && livePane) {
          closeSwap();
          return;
        }
        if (full && livePane) {
          setFull(false);
          setOptionsOpen(false);
          if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        }
        return;
      }
      if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      stepRoom(dx < 0 ? 1 : -1);
    };

    const stackFive = !isSalon && hang.id === '5' && phone;
    const gridStyle = stackFive
      ? {
        width: tile > 0 ? tile * 3 + gap * 2 : undefined,
        gap,
        ['--stagger' as string]: `${stagger}ms`,
      }
      : {
        gridTemplateColumns: `repeat(${cols}, ${tile}px)`,
        gridTemplateRows: `repeat(${rows}, ${tile}px)`,
        gap,
        ['--stagger' as string]: `${stagger}ms`,
      };

    const reelClass = phase === 'out' ? ' is-out' : phase === 'in' ? ' is-in' : '';
    const reshuffle = () => {
      if (isSalon) {
        chooseOrder('shuffle');
        return;
      }
      const prefer = works.filter((item) => item.pose === current.id).map((item) => item.id);
      const pickedIds = draw(hang.count, prefer);
      if (localPose < 0) return;
      setPoseHung((prev) => prev.map((list, at) => {
        if (at !== localPose) return list;
        const rest = list.filter((id) => !pickedIds.includes(id));
        return [...pickedIds, ...rest];
      }));
    };
    const hangChoices = (isSalon
      ? grids.map((gridItem) => {
        const twenty = gridItem.cols === 5 && gridItem.rows === 4;
        return {
          key: `${gridItem.cols}x${gridItem.rows}`,
          label: twenty ? 'All twenty..' : `${gridItem.cols}×${gridItem.rows}`,
          cols: gridItem.cols,
          rows: gridItem.rows,
          showCols: twenty ? 4 : gridItem.cols,
          showRows: twenty ? 5 : gridItem.rows,
        };
      })
      : POSE_HANGS.map((item) => ({
        ...item,
        showCols: item.key === '5' && phone ? 3 : item.cols,
        showRows: item.key === '5' && phone ? 2 : item.rows,
      }))
    ).filter((item) => {
      if (isSalon && item.cols === 5 && item.rows === 4) return true;
      if (item.key === '1' || item.key === '5') return true;
      if (box.w < 40) return true;
      return fitTiles(box.w, box.h, item.showCols, item.showRows, narrow, false, 1).tile >= 64;
    });
    const optionTabs: OptionTab[] = isSalon ? ['hang', 'order', 'wall', 'frame'] : ['hang', 'wall', 'frame'];
    const activeTab = optionTabs.includes(optionTab) ? optionTab : 'hang';
    const prevRoom = index > 0 ? roomById(visit[index - 1]) : null;
    const nextRoom = roomById(visit[index + 1]);
    const sizeValue = isSalon ? salonSize : poseMem?.size ?? 0.75;

    const sitterOn = isSalon && (arrange === 'sitter' || (arrange === 'shuffle' && settings.lastSystem === 'sitter'));
    const sitterId = settings.sitter && WORK_SET.has(settings.sitter) ? settings.sitter : 'lips-rouge';
    const sitterAt = viewIds.indexOf(sitterId);
    const only480 = isSalon && allTwenty && narrow;
    const roomTitle = isSalon ? (yours ? 'Your hang' : 'All twenty..') : current.name;
    const ink = uiInk(hex || '#1c1a17');
    const frameStyle = frameCssVars(hex || '#1c1a17', tone);
    const ownMat = String((frameStyle as { '--frame-mat'?: string })['--frame-mat'] || '');
    const wallChoices = [
      ...list.map((swatch) => ({ ...swatch, key: `room-${swatch.name}-${swatch.hex}` })),
      ...WALLS.map((swatch) => ({ ...swatch, key: `wall-${swatch.hex}` })),
    ];
    const frames = tile >= (isSalon && allTwenty ? 1 : 8)
      ? viewWorks.map((work, i) => {
          const interactive = true;
          const fromId = blend?.[i];
          const from = fromId ? (workById(fromId) as LadyWork | null) : null;
          const marked = sitterOn && i === sitterAt;
          const frame = (
            <Framed
              key={`slot-${i}`}
              work={work}
              tile={tile}
              mat={mat}
              full={full}
              index={i}
              eager={Math.floor(i / cols) === 0}
              sizes={`${tile}px`}
              interactive={interactive}
              picked={swapOn && picked === i}
              from={from}
              marked={marked}
              only480={only480}
              onPick={() => {
                if (isSalon || swapOn) chooseFrame(i);
                else openLook(work, frameRefs.current.get(i) || null);
              }}
              frameRef={(node) => {
                if (node) frameRefs.current.set(i, node);
                else frameRefs.current.delete(i);
              }}
            />
          );
          return frame;
        })
      : null;
    const pickedWork = picked != null ? viewWorks[picked] : null;
    const prompt = picked == null ? 'Choose a frame on the wall..' : 'Now choose what hangs there..';
    const ledgeThumb = (item: LadyWork) => {
      const currentId = picked != null ? viewIds[picked] : null;
      const currentThumb = item.id === currentId;
      const hung = viewIds.includes(item.id) && !currentThumb;
      return (
        <button
          key={item.id}
          type="button"
          className="ladies-ledge-thumb"
          data-work={item.id}
          data-current={currentThumb ? 'true' : 'false'}
          data-hung={hung ? 'true' : 'false'}
          aria-label={item.spoken}
          onClick={() => applySwap(item.id)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img alt="" src={item.src480} decoding="async" draggable={false} />
        </button>
      );
    };

    return (
      <div
        className={`ladies-room${localPale ? ' is-pale' : ''}${isSalon ? ' is-grand' : ''}`}
        data-order={isSalon ? arrange : undefined}
        data-ink-shadow={ink.shadow === 'none' ? '0' : '1'}
        style={{
          ...frameStyle,
          ...(LADY_MATS.find((item) => item.id === matColour)?.hex
            ? { ['--frame-mat' as string]: LADY_MATS.find((item) => item.id === matColour)!.hex }
            : {}),
          ['--ui-ink' as string]: ink.ink,
          ['--ui-ink-soft' as string]: ink.soft,
          ['--ui-shadow' as string]: ink.shadow,
          ['--ui-opposite' as string]: ink.opposite,
          ['--ui-sheet' as string]: ink.sheet,
        }}
      >
        <div className="ex-arrange-ground" style={{ background: wallFill(localPale ? shift(hex || '#111', -26) : hex || '#1c1a17') }} />
        <header className="ex-arrange-top">
          <p className="ladies-kicker">{roomTitle}</p>
          <div className="ladies-head-mid">
            <button
              type="button"
              className="ladies-hang-up"
              aria-label="Arrange"
              aria-expanded={optionsOpen}
              onClick={() => {
                if (swapOn) closeSwap(false);
                setOptionsOpen((value) => !value);
              }}
            >
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
                <path d="M6 9.5 12 15.5l6-6" fill="none" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" />
              </svg>
              <span className="ladies-ctl">Arrange</span>
            </button>
          </div>
          <div className="ladies-head-end">
            {isSalon && livePane ? (
              <button
                ref={salonTriggerRef}
                type="button"
                className="ladies-all"
                aria-label="All the Ladies"
                aria-haspopup="dialog"
                aria-expanded={salonOpen != null}
                onClick={() => openSalon('header')}
              >
                <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden>
                  <path d="M4 4h6.2v6.2H4zM13.8 4H20v6.2h-6.2zM4 13.8h6.2V20H4zM13.8 13.8H20V20h-6.2z" fill="none" stroke="currentColor" strokeWidth="1.4" />
                </svg>
                <span className="ladies-ctl">All the Ladies</span>
              </button>
            ) : null}
            <button type="button" className="ladies-observe" aria-label="Observe" onClick={(e) => openFromControl(e.currentTarget)}>
              <ObserveMark />
              <span className="ladies-ctl">Observe</span>
            </button>
            <button type="button" className="ladies-full" aria-label="Full view" onClick={openFull}>
            <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden>
              <path d="M3 6.5V3.5h3M10 3.5h3v3M13 9.5v3h-3M6 12.5H3v-3" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
            </svg>
            </button>
          </div>
        </header>
        <div
          className={`ladies-stage${isSalon ? ' is-grand' : ''}`}
          ref={livePane ? stageRef : undefined}
          style={{
            ['--v' as string]: String(localPale ? localPreset.v * 0.45 : localPreset.v),
            ['--ceil' as string]: `${metrics.ceil}px`,
            ['--clear' as string]: `${metrics.clear}px`,
            ['--floor' as string]: `${metrics.floor}px`,
            ['--label' as string]: `${metrics.label}px`,
          }}
          onPointerDown={onWallDown}
          onPointerUp={onWallUp}
        >
          {livePane ? (
            <LightRig
              stageRef={stageRef}
              clusterRef={clusterRef}
              shade={hex || '#1c1a17'}
              pale={localPale}
              ceil={metrics.ceil}
            />
          ) : (
            <div className="ladies-floor" style={{ backgroundImage: `linear-gradient(${shift(hex || '#111', -10)}, ${shift(hex || '#111', -28)})` }} />
          )}
          <div className="ladies-fit" ref={livePane ? slotRef : undefined}>
            {isSalon ? (
              <div
                className={`ladies-pose-grid ladies-reel is-frame-${tone} is-mat-${mat}${reelClass}`}
                ref={livePane ? clusterRef : undefined}
                data-grid={`${flowCols}x${flowRows}`}
                style={gridStyle}
              >
                {frames}
              </div>
            ) : (
              <div
                className={`ladies-pose-grid ladies-reel${stackFive ? ' is-five-stack' : ''}${reelClass}`}
                ref={livePane ? clusterRef : undefined}
                data-layout={hang.id}
                data-stack={stackFive ? '3-2' : undefined}
                style={gridStyle}
              >
                {frames}
              </div>
            )}
          </div>
          {!full ? (
            <div className="ladies-controls">
              <button
                type="button"
                className="ladies-change"
                aria-label="Swap a work"
                aria-expanded={swapOn}
                onClick={() => {
                  if (swapOn) closeSwap();
                  else beginSwap(null);
                }}
              >
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
                  <path d="M6 14.5 12 8.5l6 6" fill="none" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" />
                </svg>
                <span className="ladies-ctl">Swap a work</span>
              </button>
              <div className="ladies-nav">
                <button
                  type="button"
                  className="ladies-arrow is-prev"
                  aria-label={prevRoom ? `Previous room: ${prevRoom.name}` : 'Back to the hall'}
                  onClick={() => stepRoom(-1)}
                >
                  <WayArrow dir="left" />
                </button>
                <nav className="ladies-dots" aria-label="Rooms">
                  {visit.map((id, i) => {
                    const item = roomById(id);
                    if (!item) return null;
                    const following = roomById(visit[i]);
                    return (
                      <button
                        key={id}
                        type="button"
                        className="ladies-dot"
                        aria-label={item.name}
                        aria-current={i === index ? 'true' : undefined}
                        onClick={() => openAt(visit, i, following?.salon && i === index + 1 && !current.salon ? 'push' : undefined)}
                      >
                        <i />
                      </button>
                    );
                  })}
                </nav>
                <button
                  type="button"
                  className="ladies-arrow is-next"
                  aria-label={nextRoom ? `Next room: ${nextRoom.name}` : 'Next room'}
                  disabled={!nextRoom}
                  onClick={() => stepRoom(1)}
                >
                  <WayArrow dir="right" />
                </button>
              </div>
            </div>
          ) : null}
          <div className="ladies-vignette" />
          <div className="ladies-grain" />
          {full && livePane ? (
            <div className="ladies-tools">
              <button type="button" className="ladies-shuffle" aria-label="Shuffle" onClick={reshuffle}>
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
                  <path d="M4 8h10.5M14.5 8 12 5.5M14.5 8 12 10.5M20 16H9.5M9.5 16 12 18.5M9.5 16 12 13.5" fill="none" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <div className="ladies-tools-mid">
                <button
                  type="button"
                  className="ladies-hang-up"
                  aria-label="Arrange"
                  aria-expanded={optionsOpen}
                  onClick={() => {
                    if (swapOn) closeSwap(false);
                    setOptionsOpen((value) => !value);
                  }}
                >
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
                    <path d="M6 9.5 12 15.5l6-6" fill="none" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" />
                  </svg>
                  <span className="ladies-ctl">Arrange</span>
                </button>
              </div>
              <div className="ladies-head-end">
                <button type="button" className="ladies-observe" aria-label="Observe" onClick={(e) => openFromControl(e.currentTarget)}>
                  <ObserveMark />
                  <span className="ladies-ctl">Observe</span>
                </button>
                <button
                  type="button"
                  className="ladies-exit"
                aria-label="Exit"
                onClick={() => {
                  setFull(false);
                  setOptionsOpen(false);
                  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
                }}
              >
                ×
                </button>
              </div>
            </div>
          ) : null}
          {(full || swapOn) && livePane ? (
            <div className="ladies-fullnav">
              {full ? (
                <button
                  type="button"
                  className="ladies-arrow is-prev"
                  aria-label={prevRoom ? `Previous room: ${prevRoom.name}` : 'Back to the hall'}
                  onClick={() => stepRoom(-1)}
                >
                  <WayArrow dir="left" />
                </button>
              ) : null}
              <button
                type="button"
                className="ladies-change"
                aria-label="Swap a work"
                aria-expanded={swapOn}
                ref={livePane ? changeRef : undefined}
                onClick={() => {
                  if (swapOn) closeSwap();
                  else beginSwap(null);
                }}
              >
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
                  <path d="M6 14.5 12 8.5l6 6" fill="none" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" />
                </svg>
                <span className="ladies-ctl">Swap a work</span>
              </button>
              {full ? (
                <button
                  type="button"
                  className="ladies-arrow is-next"
                  aria-label={nextRoom ? `Next room: ${nextRoom.name}` : 'Next room'}
                  disabled={!nextRoom}
                  onClick={() => stepRoom(1)}
                >
                  <WayArrow dir="right" />
                </button>
              ) : null}
            </div>
          ) : null}
          {livePane && optionsOpen ? (
            <div
              className={`ladies-options${sizeDrag ? ' is-sizing' : ''}`}
              role="region"
              aria-label="Arrange"
              onPointerDown={(e) => {
                if (!sheetOverlay) return;
                if ((e.target as HTMLElement).closest('input')) return;
                const start = { x: e.clientX, y: e.clientY };
                sheetSwipe.current = start;
                sheetMoved.current = false;
                const move = (ev: PointerEvent) => {
                  if (!sheetSwipe.current) return;
                  const dx = ev.clientX - start.x;
                  const dy = ev.clientY - start.y;
                  if (Math.abs(dy) < 36 || Math.abs(dy) < Math.abs(dx) * 1.2) return;
                  sheetSwipe.current = null;
                  sheetMoved.current = true;
                  ignorePick.current = true;
                  window.setTimeout(() => { ignorePick.current = false; }, 400);
                  setSizeDrag(false);
                  setOptionsOpen(false);
                  window.removeEventListener('pointermove', move);
                  window.removeEventListener('pointerup', end);
                };
                const end = () => {
                  sheetSwipe.current = null;
                  window.removeEventListener('pointermove', move);
                  window.removeEventListener('pointerup', end);
                };
                window.addEventListener('pointermove', move);
                window.addEventListener('pointerup', end);
              }}
              onClickCapture={(e) => {
                if (!sheetMoved.current) return;
                sheetMoved.current = false;
                e.preventDefault();
                e.stopPropagation();
              }}
            >
              <div className="ladies-options-tabs" role="tablist" aria-label="Arrange">
                {optionTabs.map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab}
                    onClick={() => setOptionTab(tab)}
                  >
                    {tab === 'hang' ? 'Hang' : tab === 'order' ? 'Order' : tab === 'frame' ? 'Frame' : 'Wall'}
                  </button>
                ))}
              </div>
              {activeTab === 'hang' ? (
                <div className="ladies-options-row" role="radiogroup" aria-label="Hang">
                  {hangChoices.map((item) => {
                    const on = isSalon ? item.cols === grid.cols && item.rows === grid.rows : item.key === hang.id;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        role="radio"
                        className="ladies-options-choice"
                        data-layout={item.key}
                        aria-checked={on}
                        onClick={() => {
                          if (isSalon) {
                            const found = grids.find((entry) => entry.cols === item.cols && entry.rows === item.rows);
                            if (found) setGrid(found);
                          } else patch((entry) => ({ ...entry, hang: item.key }));
                        }}
                      >
                        <GridGlyph cols={item.showCols} rows={item.showRows} />
                        <span>{item.label}</span>
                      </button>
                    );
                    })}
                </div>
              ) : null}
              {activeTab === 'hang' ? (
                <SizeControl
                  value={sizeValue}
                  onDrag={sheetOverlay ? setSizeDrag : undefined}
                  onChange={(next) => {
                    if (isSalon) setSalonSize(next);
                    else patch((entry) => ({ ...entry, size: next }));
                  }}
                />
              ) : null}
              {activeTab === 'order' && isSalon ? (
                <div className="ladies-options-row" role="radiogroup" aria-label="Order">
                  {ORDER_CHOICES.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      role="radio"
                      className="ladies-options-choice"
                      aria-checked={arrange === item.id}
                      onClick={() => chooseOrder(item.id)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              ) : null}
              {activeTab === 'frame' ? (
                <div className="ladies-options-row">
                  <div className="ladies-tone-swatches" role="group" aria-label="Frame">
                    {TONES.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="ladies-tone-swatch"
                        aria-label={item.label}
                        aria-pressed={tone === item.id}
                        onClick={() => {
                          if (isSalon) setSalonTone(item.id);
                          else patch((entry) => ({ ...entry, tone: item.id }));
                        }}
                      >
                        <i style={{ background: item.swatch }} />
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className={`ex-arrange-auto${mat !== 0 ? ' is-on' : ''}`}
                    aria-pressed={mat !== 0}
                    aria-label={mat !== 0 ? 'Turn the mat off' : 'Turn the mat on'}
                    title={mat !== 0 ? 'Mat on' : 'Mat off'}
                    onClick={() => {
                      if (isSalon) setSalonMat((value) => (value === 0 ? 1 : 0));
                      else patch((entry) => ({ ...entry, mat: entry.mat === 0 ? 1 : 0 }));
                    }}
                  >
                    <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden>
                      <rect x="1.5" y="1.5" width="13" height="13" rx="1" fill="none" stroke="currentColor" strokeWidth="1.2" />
                      <rect x="4.2" y="4.2" width="7.6" height="7.6" rx="0.5" fill="none" stroke="currentColor" strokeWidth="1.1" />
                    </svg>
                  </button>
                  <div className="ladies-mat-pick" ref={matMenuRef}>
                    <button
                      type="button"
                      aria-expanded={matMenu}
                      aria-haspopup="listbox"
                      aria-label="Mat colour"
                      onClick={() => setMatMenu((open) => !open)}
                    >
                      Mat ▾
                    </button>
                    {matMenu ? (
                      <div className="ladies-mat-menu" role="listbox" aria-label="Mat colour">
                        {LADY_MATS.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            role="option"
                            aria-selected={matColour === item.id}
                            className={`ex-arrange-swatch${matColour === item.id ? ' is-on' : ''}`}
                            style={{ background: item.hex || ownMat }}
                            title={item.name}
                            aria-label={item.name}
                            onClick={() => {
                              setMatColour(item.id);
                              setMatMenu(false);
                              if (isSalon) setSalonMat((value) => (value === 0 ? 1 : value));
                              else patch((entry) => ({ ...entry, mat: entry.mat === 0 ? 1 : entry.mat }));
                            }}
                          />
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}
              {activeTab === 'wall' ? (
                <div className="ladies-wall-grid" role="listbox" aria-label="Wall">
                  {wallChoices.map((swatch) => {
                    const on = (hex || '').toLowerCase() === swatch.hex.toLowerCase();
                    return (
                      <button
                        key={swatch.key}
                        type="button"
                        role="option"
                        aria-selected={on}
                        aria-label={swatch.name}
                        onClick={() => {
                          if (isSalon) {
                            setSalonWall(swatch.hex);
                            const at = list.findIndex((item) => item.hex.toLowerCase() === swatch.hex.toLowerCase());
                            if (at >= 0) setSalonShade(at);
                          } else {
                            const at = list.findIndex((item) => item.hex.toLowerCase() === swatch.hex.toLowerCase());
                            patch((entry) => ({ ...entry, wall: swatch.hex, shade: at >= 0 ? at : entry.shade }));
                          }
                        }}
                      >
                        <i style={{ background: swatch.hex }} />
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ) : null}
          {livePane && swapOn ? (
            <>
              <p className="ladies-guide">{prompt}</p>
              <div
                className="ladies-ledge"
                role="region"
                aria-label={prompt}
                style={{ ['--ledge' as string]: hex || '#1c1a17' }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    closeSwap();
                    return;
                  }
                  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
                  const thumbs = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('.ladies-ledge-thumb')];
                  const at = thumbs.indexOf(document.activeElement as HTMLButtonElement);
                  if (at < 0) return;
                  e.preventDefault();
                  e.stopPropagation();
                  const dir = e.key === 'ArrowRight' ? 1 : -1;
                  thumbs[(at + dir + thumbs.length) % thumbs.length]?.focus();
                }}
              >
                <div className="ladies-ledge-main">
                  {wideLedge ? (
                    <div className="ladies-ledge-row">
                      {POSE_FACE.map((pose) => (
                        <div key={pose} className="ladies-ledge-set" data-pose={pose}>
                          {VALUE.map((palette) => works.find((item) => item.id === `${pose}-${palette}`)).filter((item): item is LadyWork => Boolean(item)).map(ledgeThumb)}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="ladies-ledge-mobile">
                      <div className="ladies-ledge-chips" role="group" aria-label="Ladies">
                        {POSE_FACE.map((pose) => {
                          const mono = works.find((item) => item.id === `${pose}-mono`);
                          const label = names[pose] || pose;
                          if (!mono) return null;
                          return (
                            <button
                              key={pose}
                              type="button"
                              className="ladies-ledge-chip"
                              aria-pressed={ledgePose === pose}
                              aria-label={label}
                              onClick={() => setLedgePose(pose)}
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img alt="" src={mono.src480} decoding="async" draggable={false} />
                            </button>
                          );
                        })}
                      </div>
                      <div className="ladies-ledge-picks">
                        {VALUE.map((palette) => works.find((item) => item.id === `${ledgePose}-${palette}`)).filter((item): item is LadyWork => Boolean(item)).map(ledgeThumb)}
                      </div>
                    </div>
                  )}
                  <button type="button" className="ladies-ledge-reset" onClick={resetWall}>
                    Reset
                  </button>
                </div>
                {pickedWork ? <p className="ladies-ledge-name">{pickedWork.title}</p> : null}
              </div>
            </>
          ) : null}
        </div>
      </div>
    );
  };

  const renderScene = (value: Scene, livePane: boolean) => {
    if (value.kind === 'hall') {
      return (
        <Hall
          depth={value.depth}
          live={livePane}
          onForward={() => stepDepth(1)}
          onBack={() => stepDepth(-1)}
          onSkip={() => enterRandom(false)}
          onAll={() => enterRandom(true)}
        />
      );
    }
    return renderRoom(value.index, livePane);
  };

  return (
    <main
      ref={shellRef}
      className={`ex-arrange ladies-rooms${pale && scene.kind === 'room' ? ' is-pale' : ''}${full ? ' is-full' : ''}${swapOn ? ' is-swap' : ''}${optionsOpen ? ' is-options' : ''}${salonOpen && salonPhase !== 'out' ? ' is-salon-dim' : ''}`}
      data-room={room?.id || 'hall'}
      data-full={full ? 'true' : 'false'}
    >
      <p className="ladies-live" aria-live="polite">{liveText}</p>
      <div className="ladies-transit">
        {outgoing ? (
          <div className="ladies-pane is-out" data-motion={motion || undefined}>
            {renderScene(outgoing, false)}
          </div>
        ) : null}
        <div className={`ladies-pane${outgoing ? ' is-in' : ''}`} data-motion={outgoing ? motion || undefined : undefined}>
          {renderScene(scene, true)}
        </div>
      </div>
      {look && lookWork ? (
        <LadiesLook
          ladies
          from={look.from}
          src={lookWork.src1600}
          alt={lookWork.title}
          title={observeTitle(lookWork)}
          onClose={closeLook}
          onPrev={lookPrev ? () => stepLook(lookPrev.id) : undefined}
          onNext={lookNext ? () => stepLook(lookNext.id) : undefined}
          picks={salon ? undefined : lookPicks}
          activeId={lookWork.id}
          onPick={stepLook}
          onChoose={salon ? () => openSalon('observe') : undefined}
          wallOpen={Boolean(salonOpen)}
          armPick={salon ? armPickRef : undefined}
        />
      ) : null}
      {salonOpen ? (
        <SalonWall
          currentId={salonOpen.currentId}
          phase={salonPhase}
          keptId={salonKept}
          onClose={() => {
            if (salonPhase !== 'in') return;
            setSalonPhase('out');
          }}
          onPick={(work, el) => {
            if (!salonOpen || salonPhase !== 'in') return;
            if (salonOpen.via === 'observe' && lookRef.current?.id === work.id) {
              setSalonPhase('out');
              return;
            }
            const rect = el.getBoundingClientRect();
            salonRectRef.current = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
            setSalonKept(work.id);
            setSalonPhase('pick');
          }}
        />
      ) : null}
    </main>
  );
}
