import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import Head from 'next/head';
import { GardenNameField } from '../components/GardenNameField';
import { ThemeGlyph } from '../components/Marks';
import { WorkStage } from '../components/WorkStage';
import { getAllWorks, getWorksBySeries, type ExploreWork } from '../config/catalog';
import { useAfterglowUnlocked, useReleaseTick } from '../lib/afterglowLock';
import { voicesPanelLabel, voicesPanelRank } from '../lib/voicesWorks';

type Work = { title: string; image: string; series?: string };
const STUDIO = '0x81c306bcdc036f334ef4fb8f85a8e6be730a0763';
const ZOOM_MAX = 5.5;

type Holder = {
  address: string;
  name: string;
  title?: string;
  studio?: boolean;
  /** A future painted portrait. When it is set, the circle shows it instead of a cropped painting. */
  portrait?: string;
  /** An ENS or chosen picture, used before a held painting. */
  avatar?: string;
  count: number;
  href: string;
  works: Work[];
};

type Room = {
  holder: string | null;
  focus: string | null;
  series: string | null;
  layout: 'radial' | 'grid';
  mode: 'rings' | 'field';
  list: boolean;
};

type Eth = { request: (args: { method: string; params?: unknown[] }) => Promise<unknown> };

function walletEth(): Eth | undefined {
  return (window as unknown as { ethereum?: Eth }).ethereum;
}

function shortWallet(address: string) {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

function isStub(holder: Holder) {
  const name = holder.name.trim();
  if (!name || /^0x/i.test(name)) return true;
  if (name.includes('…') || name.includes('...')) return true;
  return name.toLowerCase() === holder.address.slice(-4).toLowerCase();
}

/** A kept name stays whole. A wallet with none shows the short address. */
function circleLabel(holder: Holder) {
  if (!isStub(holder)) {
    const name = holder.name.trim();
    return name.length > 22 ? `${name.slice(0, 21)}…` : name;
  }
  return shortWallet(holder.address);
}

function seriesOf(holder: Holder) {
  const seen: string[] = [];
  for (const work of holder.works) {
    const series = work.series || '';
    if (series && !seen.includes(series)) seen.push(series);
  }
  return seen;
}

function seriesPath(series: string | undefined): string | null {
  const key = (series || '').toLowerCase();
  if (key.includes('familiar')) return '/a-familiar-burn';
  if (key.includes('void')) return '/the-void';
  if (key.includes('life')) return '/life-impressions';
  if (key.includes('for you')) return '/for-you';
  if (key.includes('for her')) return '/for-her';
  if (
    key.includes('voices') ||
    key.includes('crimson') ||
    key.includes('rose') ||
    key.includes('last dance') ||
    key.includes('reflection')
  ) {
    return '/one-of-ones';
  }
  if (key.includes('side note')) return '/burnout';
  return null;
}

function faceTitle(work: Work) {
  const rank = voicesPanelRank({ title: work.title, name: work.series });
  return rank == null ? work.title : voicesPanelLabel(rank);
}

function editionLine(piece: ExploreWork | null): string {
  if (!piece) return '';
  if (piece.seriesId === 'one-of-ones' || piece.tags?.includes('1/1')) return '1 of 1';
  if ((piece.editionCount || 0) > 1) return `Edition of ${piece.editionCount}`;
  return '';
}

/** A portrait takes the circle when one exists. Until then it holds a painting. */
function circleSrc(holder: Holder, heart: boolean, image: string) {
  if (holder.portrait) return holder.portrait;
  if (heart) return '/brand/nikxname-eye.jpg';
  return image;
}

function phoneSize(w: number, h: number) {
  return w < 680 || (w < 980 && h < 520);
}

/** Desktop and iPad open on Field. A rings, list, grid, or collector link stays where it was sent. Phones keep the list. */
function landingMode(room: Room, view: string | null, phone: boolean): 'rings' | 'field' {
  if (view === 'rings') return 'rings';
  if (view === 'field') return 'field';
  if (phone) return 'rings';
  if (room.holder || room.focus || room.list || room.layout === 'grid') return 'rings';
  return 'field';
}

function roomHref(room: Room, phone = false) {
  const params = new URLSearchParams();
  if (room.series) params.set('series', room.series);
  if (room.layout === 'grid') params.set('layout', 'grid');
  if (!phone) params.set('view', room.mode === 'field' ? 'field' : 'rings');
  else if (room.mode === 'field') params.set('view', 'field');
  if (room.list) params.set('list', '1');
  if (room.holder) params.set('holder', room.holder);
  if (room.focus) params.set('work', room.focus);
  const query = params.toString();
  return `${window.location.pathname}${query ? `?${query}` : ''}`;
}

function OpenCaption({
  title,
  year,
  series,
  edition,
  blurb,
  link,
  linkLabel,
  theatre,
  onTheatre,
  onClose,
}: {
  title: string;
  year: string;
  series: string;
  edition: string;
  blurb: string;
  link: string;
  linkLabel: string;
  theatre: boolean;
  onTheatre: () => void;
  onClose: () => void;
}) {
  return (
    <div className="ex-orbit-under" onClick={(event) => event.stopPropagation()}>
      <strong>
        {title}
        {year ? `, ${year}` : ''}
      </strong>
      {series || edition ? <span className="ex-orbit-meta">{[series, edition].filter(Boolean).join(' · ')}</span> : null}
      {blurb ? <p>{blurb}</p> : null}
      {theatre ? (
        <button type="button" className="ex-orbit-theatre" onClick={onTheatre}>
          View in the theatre
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
            <path d="M2.5 4.5L6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
          </svg>
        </button>
      ) : null}
      {link ? (
        <a href={link} {...(link.startsWith('http') ? { target: '_blank', rel: 'noreferrer' } : {})}>
          {linkLabel}
        </a>
      ) : null}
      <CloseX label="Close this painting" onClick={onClose} />
    </div>
  );
}

function CloseX({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="ex-orbit-x"
      aria-label={label}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
    >
      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
        <path d="M2.4 2.4l7.2 7.2M9.6 2.4L2.4 9.6" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      </svg>
    </button>
  );
}

function Seal({ holder }: { holder: Holder }) {
  return <span className="ex-orbit-seal">{circleLabel(holder)}</span>;
}

function PhoneViewer({
  src,
  fallback,
  title,
  series,
  href,
  onClose,
  onStep,
}: {
  src: string;
  fallback: string;
  title: string;
  series: string;
  href: string;
  onClose: () => void;
  onStep: (dir: number) => void;
}) {
  const [shown, setShown] = useState(src);
  const [scale, setScale] = useState(1);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ distance: number; scale: number } | null>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    setShown(src);
    setScale(1);
  }, [src]);
  const onDown = (event: ReactPointerEvent) => {
    event.stopPropagation();
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { distance: Math.hypot(a.x - b.x, a.y - b.y) || 1, scale };
      drag.current = null;
      return;
    }
    drag.current = { x: event.clientX, y: event.clientY };
  };
  const onMove = (event: ReactPointerEvent) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size < 2 || !pinch.current) return;
    const [a, b] = [...pointers.current.values()];
    const distance = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    setScale(Math.min(4, Math.max(1, pinch.current.scale * (distance / pinch.current.distance))));
  };
  const onUp = (event: ReactPointerEvent) => {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    const start = drag.current;
    drag.current = null;
    if (!start || scale > 1.05) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (dy > 72 && dy > Math.abs(dx)) {
      onClose();
      return;
    }
    if (dx <= -56 && Math.abs(dx) > Math.abs(dy)) onStep(1);
    else if (dx >= 56 && Math.abs(dx) > Math.abs(dy)) onStep(-1);
  };
  return (
    <div
      className="ex-orbit-viewer"
      role="dialog"
      aria-label={title}
      onClick={(event) => event.stopPropagation()}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    >
      <button type="button" className="ex-orbit-x" aria-label="Close this painting" onClick={onClose}>
        <svg width="14" height="14" viewBox="0 0 12 12" aria-hidden>
          <path d="M2.4 2.4l7.2 7.2M9.6 2.4L2.4 9.6" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      </button>
      <div className="ex-orbit-viewer-stage">
        <img
          src={shown}
          alt={title}
          draggable={false}
          style={{ transform: `scale(${scale})` }}
          onError={() => {
            if (shown !== fallback) setShown(fallback);
          }}
        />
      </div>
      <div className="ex-orbit-viewer-copy">
        <strong>{title}</strong>
        {series ? <span>{series}</span> : null}
        {href ? (
          <a href={href}>{href.startsWith('http') ? 'View on OpenSea' : 'View the collection'}</a>
        ) : null}
      </div>
    </div>
  );
}

/** Rose, oxblood, and gold. One quiet shift per series. */
const SERIES_INK = [
  'rgba(196, 108, 88, 0.72)',
  'rgba(214, 184, 132, 0.64)',
  'rgba(132, 68, 66, 0.7)',
  'rgba(176, 140, 116, 0.64)',
  'rgba(206, 150, 108, 0.64)',
  'rgba(168, 112, 104, 0.64)',
  'rgba(188, 96, 84, 0.6)',
  'rgba(150, 86, 78, 0.6)',
  'rgba(220, 196, 168, 0.52)',
  'rgba(160, 120, 108, 0.58)',
];

type Seat = { holder: Holder; x: number; y: number };

/** A thread through the holders of one series, bowed outward so the colours sit apart. */
function seriesThreads(seats: Seat[]): { key: string; d: string; color: string }[] {
  const bySeries = new Map<string, Seat[]>();
  for (const seat of seats) {
    const seen = new Set<string>();
    for (const work of seat.holder.works) {
      const series = work.series || '';
      if (!series || seen.has(series)) continue;
      seen.add(series);
      const list = bySeries.get(series) || [];
      list.push(seat);
      bySeries.set(series, list);
    }
  }
  const lines: { key: string; d: string; color: string }[] = [];
  for (const [series, list] of bySeries) {
    const unique = [...new Map(list.map((seat) => [seat.holder.address, seat])).values()];
    if (unique.length < 2) continue;
    unique.sort((a, b) => Math.atan2(a.y, a.x) - Math.atan2(b.y, b.x));
    const rank = seriesRank(series);
    const color = SERIES_INK[Math.min(rank, SERIES_INK.length - 1)];
    const bulge = 16 + (rank % 5) * 7;
    for (let i = 0; i < unique.length - 1; i++) {
      const a = unique[i];
      const b = unique[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = -dy / dist;
      const ny = dx / dist;
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const sign = mx * nx + my * ny >= 0 ? 1 : -1;
      lines.push({
        key: `${series}-${a.holder.address}-${b.holder.address}`,
        color,
        d: `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} Q ${(mx + nx * sign * bulge).toFixed(1)} ${(my + ny * sign * bulge).toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`,
      });
    }
  }
  return lines;
}
type Spot = { x: number; y: number; size: number };

const EMPTY: Spot[] = [];
const NO_WORKS: Work[] = [];

function splitRings(list: Holder[]): Holder[][] {
  const sorted = [...list].sort((a, b) => b.works.length - a.works.length || b.count - a.count);
  const first = Math.min(8, sorted.length);
  const second = Math.min(first + 14, sorted.length);
  return [sorted.slice(0, first), sorted.slice(first, second), sorted.slice(second)].filter((group) => group.length);
}

function onRing(index: number, count: number, radius: number, turn: number): Spot {
  const angle = (index / count) * Math.PI * 2 - Math.PI / 2 + turn;
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius, size: 58 };
}

/** Odd rings sit in the gaps of the ring inside them. */
function ringTurn(ring: number, count: number) {
  return ring % 2 ? Math.PI / Math.max(count, 1) : 0;
}

/**
 * Inner ring largest, each ring outward smaller.
 * Every circle keeps a clear gap from its neighbours and from the name plate under it.
 */
function orbitFrame(counts: number[], bound: number) {
  const rings = counts.length;
  if (!rings || bound < 80) return { node: 72, sizes: [] as number[], radii: [] as number[] };
  const scales = counts.map((_, index) => (rings === 1 ? 1 : 1 - (index / (rings - 1)) * 0.42));
  const edgeGap = 36;
  const label = 30;
  const pack = (inner: number) => {
    const sizes = scales.map((scale) => inner * scale);
    const heart = sizes[0] * 1.18;
    const radii: number[] = [];
    let radius = 0;
    for (let index = 0; index < rings; index++) {
      const size = sizes[index];
      const chord = size + edgeGap + (index === 0 ? 20 : 12);
      const along = (chord * Math.max(counts[index], 1)) / (2 * Math.PI);
      const apart =
        index === 0
          ? heart / 2 + size / 2 + 48
          : radius + sizes[index - 1] / 2 + size / 2 + edgeGap + label + (index === 1 ? 16 : 0);
      radius = Math.max(apart, along);
      radii.push(radius);
    }
    const last = rings - 1;
    const extent = radii[last] + sizes[last] / 2 + label + 10;
    return { sizes, radii, extent };
  };
  let low = 22;
  let high = 100;
  let best = pack(low);
  for (let step = 0; step < 18; step++) {
    const mid = (low + high) / 2;
    const laid = pack(mid);
    if (laid.extent <= bound) {
      best = laid;
      low = mid;
    } else {
      high = mid;
    }
  }
  if (best.extent > bound) {
    const fit = bound / best.extent;
    best = {
      sizes: best.sizes.map((size) => size * fit),
      radii: best.radii.map((radius) => radius * fit),
      extent: bound,
    };
  }
  return {
    node: Math.max(16, Math.round(best.sizes[0])),
    sizes: best.sizes.map((size) => Math.max(16, Math.round(size))),
    radii: best.radii,
  };
}

const ICON_CAP = 148;
const WORK_CAP = 156;

function zoomT(zoom: number) {
  return Math.min(1, Math.max(0, (zoom - 1) / (ZOOM_MAX - 1)));
}

/**
 * Just before halfway zoom the discs meet.
 * Ease their diameter down and open the ring they sit on. Rest is unchanged.
 */
function zoomCrowd(t: number) {
  const eased = Math.min(1, t / 0.45);
  return { piece: 1 - 0.08 * eased, room: 1 + 0.08 * eased };
}

/** 0 on the inner ring, 1 on the outer. A single ring sits slightly in. */
function ringDepth(index: number, count: number) {
  if (count <= 1) return 0.15;
  return index / (count - 1);
}

/** Inner circles grow toward a cap. Outer circles shrink. The rings travel farther than either. */
function iconSize(base: number, index: number, count: number, t: number) {
  const depth = ringDepth(index, count);
  const factor = 1 + t * (1.35 * (1 - depth) - 0.48 * depth);
  return Math.round(Math.min(ICON_CAP, Math.max(18, base * factor * zoomCrowd(t).piece)));
}

/** Room for a name plate, with a gap so neighbouring plates do not meet. */
function sealRoom(radius: number, count: number) {
  const chord = (2 * Math.PI * Math.max(radius, 48)) / Math.max(count, 1);
  return Math.max(52, Math.round(chord - 18));
}

function liveRadii(radii: number[], t: number, minInner: number) {
  if (!radii.length) return radii;
  const shift = Math.max(0, minInner - radii[0]);
  return radii.map((radius, index) => {
    const depth = ringDepth(index, radii.length);
    return (radius + shift) * (1 + t * (0.22 + depth * 0.95)) * zoomCrowd(t).room;
  });
}

type Pack = { spots: Spot[]; extent: number };

function packRadial(count: number, size: number, gap: number, hole = 0): Pack {
  if (count <= 0 || size <= 0) return { spots: EMPTY, extent: 0 };
  const spots: Spot[] = [];
  let remaining = count;
  let radius = hole > 0 ? hole + size / 2 : 0;
  let ring = 0;
  let last = radius;
  const pitch = size + gap;
  while (remaining > 0 && ring < 80) {
    const fit =
      hole <= 0 && radius < size * 0.6
        ? 1
        : Math.max(6, Math.floor((2 * Math.PI * Math.max(radius, pitch)) / pitch));
    const take = Math.min(remaining, fit);
    const at = hole <= 0 && ring === 0 ? 0 : radius;
    for (let i = 0; i < take; i++) {
      const angle = (i / take) * Math.PI * 2 - Math.PI / 2 + ring * 0.18;
      spots.push({ x: Math.cos(angle) * at, y: Math.sin(angle) * at, size });
    }
    last = at;
    remaining -= take;
    radius += pitch;
    ring += 1;
  }
  return { spots, extent: last + size / 2 };
}

function easePack(pack: Pack, t: number): Pack {
  if (!pack.spots.length) return pack;
  const { piece, room } = zoomCrowd(t);
  if (piece === 1 && room === 1) return pack;
  return {
    extent: pack.extent * room,
    spots: pack.spots.map((spot) => ({
      x: spot.x * room,
      y: spot.y * room,
      size: spot.size * piece,
    })),
  };
}

function scalePack(pack: Pack, limit: number): Pack {
  if (pack.extent <= limit || pack.extent < 1) return pack;
  const scale = limit / pack.extent;
  return {
    extent: limit,
    spots: pack.spots.map((spot) => ({
      x: spot.x * scale,
      y: spot.y * scale,
      size: spot.size * scale,
    })),
  };
}

/**
 * Resting pieces keep a real gap beside one another.
 * Zoom grows them toward three times that size, up to a cap, and opens the room between them.
 * They shrink only when the resting field would still cover the rings.
 */
function holdingPack(count: number, t: number, restLimit: number): Pack {
  if (count <= 0) return { spots: EMPTY, extent: 0 };
  const base = count > 180 ? 32 : count > 90 ? 40 : count > 36 ? 46 : 56;
  const fitted = scalePack(packRadial(count, base, 16), Math.max(96, restLimit));
  const restSize = fitted.spots[0]?.size || base;
  const restGap = 16 * (restSize / base);
  const size = Math.min(WORK_CAP, restSize * (1 + t * 2));
  const gap = restGap * (1 + t * 1.35) + t * 18;
  return easePack(scalePack(packRadial(count, size, gap), Math.max(96, restLimit) * (1 + t * 2.35)), t);
}

/**
 * The eye keeps a fixed hole. Fitting the field shrinks the rings outside that hole,
 * so the eye pushes them outward instead of drawing them in underneath itself.
 */
function fitAroundEye(pack: Pack, eye: number, limit: number): Pack {
  if (!pack.spots.length || pack.extent <= limit) return pack;
  const reserved = eye / 2 + 18;
  let closest = pack.extent;
  for (const spot of pack.spots) {
    closest = Math.min(closest, Math.hypot(spot.x, spot.y) - spot.size / 2);
  }
  const span = Math.max(1, pack.extent - closest);
  const scale = Math.max(0.2, (limit - reserved) / span);
  let last = reserved;
  const spots = pack.spots.map((spot) => {
    const reach = Math.hypot(spot.x, spot.y) || reserved;
    const edge = reach - spot.size / 2;
    const size = Math.max(8, spot.size * scale);
    const next = reserved + (edge - closest) * scale + size / 2;
    last = Math.max(last, next + size / 2);
    const k = next / reach;
    return { x: spot.x * k, y: spot.y * k, size };
  });
  return { spots, extent: last };
}

/**
 * The eye keeps the middle.
 * The first ring of stills stays at least 8% smaller than the eye, and each ring outward steps down.
 */
function fieldPack(count: number, t: number, restLimit: number, eye: number): Pack {
  if (count <= 0 || eye <= 0) return { spots: EMPTY, extent: 0 };
  const step = 0.92;
  let size = eye * 0.92;
  let edge = eye / 2;
  const spots: Spot[] = [];
  let remaining = count;
  let ring = 0;
  let last = edge;
  while (remaining > 0 && ring < 80) {
    const gap = Math.max(14, size * 0.16);
    const at = edge + gap + size / 2;
    const pitch = size + gap;
    const fit = Math.max(6, Math.floor((2 * Math.PI * Math.max(at, pitch)) / pitch));
    const take = Math.min(remaining, fit);
    for (let i = 0; i < take; i++) {
      const angle = (i / take) * Math.PI * 2 - Math.PI / 2 + ring * 0.18;
      spots.push({ x: Math.cos(angle) * at, y: Math.sin(angle) * at, size });
    }
    last = at + size / 2;
    remaining -= take;
    edge = last;
    size = Math.max(8, size * step);
    ring += 1;
  }
  const limit = Math.max(eye + 120, restLimit) * (1 + t * 1.8);
  return fitAroundEye({ spots, extent: last }, eye, limit);
}

/** A ring of collectors stays under the eye, and each ring outward stays smaller than the one inside it. */
function capRingSizes(sizes: number[], eye: number) {
  let previous = eye * 0.92;
  return sizes.map((size, index) => {
    const cap = index === 0 ? previous : previous * 0.9;
    const next = Math.max(16, Math.min(size, cap));
    previous = next;
    return Math.round(next);
  });
}

function radialSpots(count: number, maxRadius: number): Spot[] {
  if (count <= 0) return EMPTY;
  const size = count > 180 ? 22 : count > 60 ? 36 : 54;
  return scalePack(packRadial(count, size, 8), maxRadius).spots;
}

/** Singular works. Voices of Time is a 1 of 1 triptych, not a series of its own. */
const SINGULAR = ['voices of time', 'the last dance', 'crimson falls', 'burn the roses', 'reflection of self'];

const SERIES_FILTERS: { key: string; label: string }[] = [
  { key: 'a familiar burn', label: 'A Familiar Burn' },
  { key: '1 of 1', label: '1 of 1' },
  { key: 'the void', label: 'The Void' },
  { key: 'life impressions', label: 'Life Impressions' },
  { key: 'for you', label: 'For You..' },
  { key: 'for her', label: 'For Her..' },
  { key: 'side notes', label: 'Side Notes' },
];

function readSeries(series: string | null): string | null {
  if (!series) return null;
  if (series === 'voices of time' || series === 'the last dance') return '1 of 1';
  return SERIES_FILTERS.some((row) => row.key === series) ? series : null;
}

function readRoom(): Room {
  const params = new URLSearchParams(window.location.search);
  const hash = decodeURIComponent(window.location.hash.replace(/^#/, ''));
  const fromHash = /^0x[a-fA-F0-9]{40}$/.test(hash) ? hash.toLowerCase() : '';
  return {
    holder: (params.get('holder') || fromHash || '').toLowerCase() || null,
    focus: params.get('work'),
    series: readSeries(params.get('series')),
    layout: params.get('layout') === 'grid' ? 'grid' : 'radial',
    mode: params.get('view') === 'field' ? 'field' : 'rings',
    list: params.get('list') === '1',
  };
}

function seriesBands(works: Work[], spots: Spot[]) {
  const bands: { series: string; x: number; y: number }[] = [];
  let index = 0;
  while (index < works.length) {
    const series = works[index].series || 'Other';
    let end = index + 1;
    while (end < works.length && (works[end].series || 'Other') === series) end += 1;
    const slice = spots.slice(index, end).filter(Boolean);
    if (slice.length) {
      bands.push({
        series,
        x: Math.min(...slice.map((spot) => spot.x - spot.size / 2)),
        y: slice.reduce((sum, spot) => sum + spot.y, 0) / slice.length,
      });
    }
    index = end;
  }
  return bands;
}

function inSeries(work: Work, key: string) {
  const series = (work.series || '').toLowerCase();
  if (key === '1 of 1') return SINGULAR.some((name) => series.includes(name));
  return series.includes(key);
}

/** Portrait, then ENS or chosen picture, then a rare or recent work no neighbour already shows. */
function assignFaces(roster: Holder[], imageOf: (work: Work) => string, years: Record<string, string>) {
  const seen = new Map<string, number>();
  for (const holder of roster) {
    const once = new Set<string>();
    for (const work of holder.works) {
      const src = imageOf(work);
      if (!src || once.has(src)) continue;
      once.add(src);
      seen.set(src, (seen.get(src) || 0) + 1);
    }
  }
  const faces = new Map<string, string>();
  const used = new Set<string>();
  let previous = '';
  const singular = (series: string | undefined) => (SINGULAR.some((name) => (series || '').toLowerCase().includes(name)) ? 0 : 1);
  for (const holder of roster) {
    const kept = holder.portrait || holder.avatar;
    if (kept) {
      faces.set(holder.address, kept);
      used.add(kept);
      previous = kept;
      continue;
    }
    if (holder.studio || holder.address === STUDIO) {
      const eye = '/brand/nikxname-eye.jpg';
      faces.set(holder.address, eye);
      used.add(eye);
      previous = eye;
      continue;
    }
    const ranked = [...holder.works].sort((a, b) => {
      const kind = singular(a.series) - singular(b.series);
      if (kind) return kind;
      const weight = (seen.get(imageOf(a)) || 99) - (seen.get(imageOf(b)) || 99);
      if (weight) return weight;
      return (years[b.title.toLowerCase()] || '').localeCompare(years[a.title.toLowerCase()] || '');
    });
    const pick =
      ranked.find((work) => {
        const src = imageOf(work);
        return Boolean(src) && src !== previous && !used.has(src);
      }) ||
      ranked.find((work) => {
        const src = imageOf(work);
        return Boolean(src) && src !== previous;
      }) ||
      ranked[0];
    const src = pick ? imageOf(pick) : '';
    faces.set(holder.address, src);
    if (src) used.add(src);
    previous = src;
  }
  return faces;
}

function catalogueMatch(title: string, archive: ExploreWork[]): ExploreWork | null {
  const key = title.trim().toLowerCase();
  if (!key) return null;
  return (
    archive.find((work) => work.title.toLowerCase() === key) ||
    archive.find((work) => {
      const name = work.title.toLowerCase();
      return name.length > 5 && (key.includes(name) || name.includes(key));
    }) ||
    null
  );
}

function largeSrc(work: Work, archive: ExploreWork[], low: string) {
  const piece = catalogueMatch(work.title, archive);
  const cover = [piece?.originCoverUrl, piece?.coverUrl].find((url) => url && /\.(jpe?g|png|webp|avif)(\?|$)/i.test(url));
  if (cover && cover !== low) return cover;
  if (low.includes('/700.')) return low.replace('/700.', '/1600.');
  return low;
}

function heldPath(series: string | undefined, piece: ExploreWork | null): string {
  const fromSeries = seriesPath(series);
  if (fromSeries) return fromSeries;
  if (!piece) return '';
  if (piece.seriesId === 'side-notes') return '/burnout';
  return `/${piece.seriesId}`;
}

function collectionHref(work: Work, archive: ExploreWork[]) {
  const piece = catalogueMatch(work.title, archive);
  return heldPath(work.series, piece) || piece?.openSeaUrl || '';
}

const SERIES_ORDER = [
  'a familiar burn',
  'voices of time',
  'the void',
  'life impressions',
  'for you',
  'for her',
  'crimson falls',
  'burn the roses',
  'the last dance',
  'reflection of self',
  'side notes',
];

function seriesRank(series: string | undefined) {
  const key = (series || '').toLowerCase();
  const index = SERIES_ORDER.findIndex((name) => key.includes(name));
  return index === -1 ? SERIES_ORDER.length : index;
}

function orderedWorks(works: Work[]): Work[] {
  return [...works].sort((a, b) => {
    const rank = seriesRank(a.series) - seriesRank(b.series);
    if (rank) return rank;
    const left = voicesPanelRank({ title: a.title, name: a.series });
    const right = voicesPanelRank({ title: b.title, name: b.series });
    if (left != null && right != null && left !== right) return left - right;
    return a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' });
  });
}

/** Row-major grid. Each project keeps its own rows, with a quiet gap before the next. */
function gridPack(works: Work[], t: number, restLimit: number): Pack {
  if (!works.length || restLimit < 40) return { spots: EMPTY, extent: 0 };
  const groups: Work[][] = [];
  for (const work of works) {
    const series = work.series || '';
    const last = groups[groups.length - 1];
    if (!last || (last[0]?.series || '') !== series) groups.push([work]);
    else last.push(work);
  }
  const cols = Math.max(4, Math.min(8, Math.ceil(Math.sqrt(works.length))));
  const lay = (size: number, gap: number, band: number): Pack => {
    const width = cols * size + (cols - 1) * gap;
    const heights: number[] = [];
    for (const group of groups) {
      const rows = Math.ceil(group.length / cols);
      heights.push(rows * size + Math.max(0, rows - 1) * gap);
    }
    const total = heights.reduce((sum, height) => sum + height, 0) + Math.max(0, groups.length - 1) * band;
    let y = -total / 2;
    const spots: Spot[] = [];
    let cursor = 0;
    groups.forEach((group, groupIndex) => {
      group.forEach((_, index) => {
        const col = index % cols;
        const row = Math.floor(index / cols);
        spots[cursor] = {
          x: col * (size + gap) - width / 2 + size / 2,
          y: y + row * (size + gap) + size / 2,
          size,
        };
        cursor += 1;
      });
      y += heights[groupIndex] + band;
    });
    return { spots, extent: Math.max(width, total) / 2 };
  };
  const base = works.length > 90 ? 40 : works.length > 36 ? 46 : 56;
  const fitted = scalePack(lay(base, 16, 22), Math.max(96, restLimit));
  const restSize = fitted.spots[0]?.size || base;
  const ratio = restSize / base;
  const size = Math.min(WORK_CAP, restSize * (1 + t * 2));
  const gap = 16 * ratio * (1 + t * 1.2) + t * 14;
  const band = 22 * ratio * (1 + t * 0.8) + t * 10;
  return scalePack(lay(size, gap, band), Math.max(96, restLimit) * (1 + t * 2.35));
}

export default function CollectorsPage() {
  const drift = useRef<HTMLDivElement>(null);
  const [holders, setHolders] = useState<Holder[]>([]);
  const [quiet, setQuiet] = useState(false);
  const [mode, setMode] = useState<'rings' | 'field'>('rings');
  const [layout, setLayout] = useState<'radial' | 'grid'>('radial');
  const [holderId, setHolderId] = useState<string | null>(null);
  const [focus, setFocus] = useState<Work | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; name: string; line: string; series: string } | null>(null);
  const [listOn, setListOn] = useState(false);
  const [dark, setDark] = useState(true);
  const [heldSeries, setHeldSeries] = useState<string | null>(null);
  const [box, setBox] = useState({ w: 1280, h: 800 });
  const [mine, setMine] = useState<string | null>(null);
  const [naming, setNaming] = useState(false);
  const [nameNote, setNameNote] = useState('');
  const [seriesOn, setSeriesOn] = useState<string | null>(null);
  const [details, setDetails] = useState(false);
  const [info, setInfo] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [gliding, setGliding] = useState(false);
  const [stage, setStage] = useState<ExploreWork | null>(null);
  const [years, setYears] = useState<Record<string, string>>({});
  const orbitRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef(1);
  const zoomTarget = useRef(1);
  const kick = useRef<(direct: boolean) => void>(() => undefined);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{ distance: number; zoom: number } | null>(null);
  const roomRef = useRef<Room>({ holder: null, focus: null, series: null, layout: 'radial', mode: 'rings', list: false });
  const booted = useRef(false);
  const panRef = useRef({ x: 0, y: 0 });
  const dragRef = useRef<{ id: number; x: number; y: number; px: number; py: number; moved: boolean } | null>(null);
  const dragged = useRef(false);
  const phoneRef = useRef(false);
  const holdersRef = useRef<Holder[]>([]);
  const chipsRef = useRef<HTMLDivElement>(null);
  const rollRef = useRef<HTMLUListElement>(null);
  const rollScroll = useRef(0);
  const afterglowOpen = useAfterglowUnlocked();
  const releaseTick = useReleaseTick();
  const archive = useMemo(() => getAllWorks(), [afterglowOpen, releaseTick]);
  const posters = useMemo(() => {
    const map = new Map<string, string>();
    for (const work of archive) {
      if (work.mediaType !== 'video') continue;
      const still = [work.originCoverUrl, work.coverUrl].find((url) => url && /\.(jpe?g|png|webp)(\?|$)/i.test(url));
      const motion = [work.originCoverUrl, work.coverUrl].find((url) => url && /\.gif(\?|$)/i.test(url));
      const poster = still || motion;
      if (poster) map.set(work.title.trim().toLowerCase(), poster);
    }
    return map;
  }, [archive]);
  const thumb = (work: Work) => {
    const poster = posters.get(work.title.trim().toLowerCase());
    if (!poster) return work.image;
    if (/\.(jpe?g|png|webp)(\?|$)/i.test(poster)) return poster;
    const title = work.title.trim().toLowerCase();
    if (title === 'flutter into the void' || title.startsWith('guardian')) return poster;
    return work.image;
  };

  useEffect(() => {
    const eth = walletEth();
    if (!eth) return;
    void eth
      .request({ method: 'eth_accounts' })
      .then((accounts) => {
        const first = Array.isArray(accounts) ? String(accounts[0] || '') : '';
        if (/^0x[a-fA-F0-9]{40}$/.test(first)) setMine(first.toLowerCase());
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const read = () => setBox({ w: window.innerWidth, h: window.innerHeight });
    read();
    window.addEventListener('resize', read);
    return () => window.removeEventListener('resize', read);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const hash = decodeURIComponent(window.location.hash.replace(/^#/, ''));
    const holder = params.get('holder') || (/^0x[a-fA-F0-9]{40}$/.test(hash) ? hash : '');
    setMode(
      landingMode(
        {
          holder: holder || null,
          focus: params.get('work'),
          series: null,
          layout: params.get('layout') === 'grid' ? 'grid' : 'radial',
          mode: 'rings',
          list: params.get('list') === '1',
        },
        params.get('view'),
        phoneSize(window.innerWidth, window.innerHeight),
      ),
    );
  }, []);

  useEffect(() => {
    let gone = false;
    void fetch('/api/collectors-wall')
      .then((res) => res.json())
      .then((data: { collectors?: Holder[] }) => {
        if (gone) return;
        const list = (data.collectors || [])
          .map((row) => ({ ...row, works: (row.works || []).filter((work) => work.image) }))
          .filter((row) => row.works.length);
        setHolders(list);
        holdersRef.current = list;
        setQuiet(list.length === 0);
      })
      .catch(() => {
        if (!gone) setQuiet(true);
      });
    return () => {
      gone = true;
    };
  }, []);

  useEffect(() => {
    let gone = false;
    void fetch('/api/who-timeline')
      .then((response) => response.json())
      .then((data: { works?: { title?: string; minted?: string }[] }) => {
        if (gone) return;
        const next: Record<string, string> = {};
        for (const row of data.works || []) {
          const year = String(row.minted || '').slice(0, 4);
          const title = (row.title || '').toLowerCase();
          if (title && /^\d{4}$/.test(year)) next[title] = year;
        }
        setYears(next);
      })
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, []);

  useEffect(() => {
    let frame = 0;
    let timer = 0;
    let alive = true;
    const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    kick.current = (direct: boolean) => {
      if (!alive) return;
      if (direct || reduced()) {
        if (frame) cancelAnimationFrame(frame);
        frame = 0;
        zoomRef.current = zoomTarget.current;
        setZoom(zoomTarget.current);
        if (reduced()) {
          setGliding(false);
          return;
        }
        setGliding(true);
        window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          if (alive) setGliding(false);
        }, 80);
        return;
      }
      setGliding(true);
      if (frame) return;
      const step = () => {
        if (!alive) return;
        const delta = zoomTarget.current - zoomRef.current;
        if (Math.abs(delta) < 0.003) {
          zoomRef.current = zoomTarget.current;
          setZoom(zoomTarget.current);
          frame = 0;
          setGliding(false);
          return;
        }
        zoomRef.current += delta * 0.16;
        setZoom(zoomRef.current);
        frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    };
    return () => {
      alive = false;
      if (frame) cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    const el = orbitRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      if (phoneRef.current) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('.ex-orbit-roll, .ex-orbit-phone-works, .ex-orbit-rank, .ex-orbit-details, .ex-orbit-ledger, .ex-orbit-info')) {
        return;
      }
      event.preventDefault();
      const unit =
        event.deltaMode === 1 ? event.deltaY * 16 : event.deltaMode === 2 ? event.deltaY * 400 : event.deltaY;
      const gain = Math.abs(unit) > 48 ? 0.004 : 0.0075;
      zoomTarget.current = Math.min(ZOOM_MAX, Math.max(1, zoomTarget.current * Math.exp(-unit * gain)));
      kick.current(false);
    };
    const blockPinch = (event: TouchEvent) => {
      if (event.touches.length >= 2) event.preventDefault();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchmove', blockPinch, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchmove', blockPinch);
    };
  }, []);

  const roster = useMemo(() => {
    if (!seriesOn) return holders;
    return holders
      .map((holder) => ({
        ...holder,
        works: holder.works.filter((work) => inSeries(work, seriesOn)),
      }))
      .filter((holder) => holder.works.length);
  }, [holders, seriesOn]);
  const selected = roster.find((row) => row.address === holderId) || null;
  const studio = holders.find((row) => row.studio || row.address === STUDIO) || null;
  const phone = phoneSize(box.w, box.h);
  const groups = useMemo(
    () => splitRings(roster.filter((row) => row.address !== studio?.address)),
    [roster, studio?.address],
  );

  useEffect(() => {
    if (!holderId || roster.some((row) => row.address === holderId)) return;
    setHolderId(null);
    setFocus(null);
    setDetails(false);
  }, [holderId, roster]);

  const connectWallet = async () => {
    const eth = walletEth();
    if (!eth) return;
    setNameNote('');
    try {
      const accounts = (await eth.request({ method: 'eth_requestAccounts' })) as string[];
      const wallet = String(accounts?.[0] || '').toLowerCase();
      if (!/^0x[a-fA-F0-9]{40}$/.test(wallet)) {
        setNameNote('The wallet did not share an address, so the name was not kept.');
        return;
      }
      setMine(wallet);
    } catch {
      setNameNote('The wallet did not connect, so the name was not kept.');
    }
  };

  const openName = () => {
    if (naming) {
      setNaming(false);
      setNameNote('');
      return;
    }
    setInfo(false);
    setDetails(false);
    setNaming(true);
  };

  const openInfo = () => {
    setNaming(false);
    setDetails(false);
    setInfo(true);
  };

  const publish = (partial: Partial<Room>, how: 'push' | 'replace') => {
    const next = { ...roomRef.current, ...partial };
    roomRef.current = next;
    const method = how === 'push' ? 'pushState' : 'replaceState';
    window.history[method]({ collectors: next }, '', roomHref(next, phoneRef.current));
  };

  const workByTitle = (title: string | null, address: string | null) => {
    if (!title) return null;
    const list = holdersRef.current;
    const row = address ? list.find((holder) => holder.address === address) : null;
    return (
      row?.works.find((work) => work.title === title) ||
      list.flatMap((holder) => holder.works).find((work) => work.title === title) ||
      null
    );
  };

  const applyRoom = (next: Room) => {
    roomRef.current = next;
    setHolderId(next.holder);
    setSeriesOn(next.series);
    setLayout(next.layout);
    setMode(next.mode);
    setListOn(next.list);
    setFocus(workByTitle(next.focus, next.holder));
    setTip(null);
    setDetails(false);
    setHeldSeries(null);
  };

  const choose = (address: string | null) => {
    setTip(null);
    setDetails(false);
    setHeldSeries(null);
    setNaming(false);
    if (address && rollRef.current) rollScroll.current = rollRef.current.scrollTop;
    if (!address) {
      const state = (window.history.state as { collectors?: Room } | null)?.collectors;
      if (state?.focus && state?.holder) {
        window.history.go(-2);
        return;
      }
      if (state?.holder || state?.focus) {
        window.history.back();
        return;
      }
      setHolderId(null);
      setFocus(null);
      publish({ holder: null, focus: null }, 'replace');
      return;
    }
    setHolderId(address);
    setFocus(null);
    setMode('rings');
    publish({ holder: address, focus: null, mode: 'rings' }, 'push');
  };

  const openWork = (work: Work | null) => {
    setTip(null);
    if (!work) {
      if (roomRef.current.focus) {
        window.history.back();
        return;
      }
      setFocus(null);
      publish({ focus: null }, 'replace');
      return;
    }
    setFocus(work);
    publish({ focus: work.title }, 'push');
  };

  const pickSeries = (key: string | null) => {
    const next = key && seriesOn === key ? null : key;
    setSeriesOn(next);
    publish({ series: next }, 'replace');
  };

  const pickLayout = (next: 'radial' | 'grid') => {
    setLayout(next);
    publish({ layout: next }, 'replace');
  };

  const pickMode = (next: 'rings' | 'field') => {
    setMode(next);
    if (next === 'field') {
      setFocus(null);
      setHolderId(null);
      setDetails(false);
      publish({ mode: 'field', holder: null, focus: null }, 'replace');
      return;
    }
    publish({ mode: next }, 'replace');
  };

  const pickList = (open?: boolean) => {
    const next = typeof open === 'boolean' ? open : !listOn;
    setListOn(next);
    publish({ list: next }, 'replace');
  };

  const resetView = () => {
    zoomTarget.current = 1;
    kick.current(true);
    panRef.current = { x: 0, y: 0 };
    const ground = drift.current;
    if (ground) {
      ground.style.setProperty('--px', '0px');
      ground.style.setProperty('--py', '0px');
    }
    const nextMode = phoneRef.current ? 'rings' : 'field';
    setTip(null);
    setDetails(false);
    setInfo(false);
    setNaming(false);
    setNameNote('');
    setHeldSeries(null);
    setFocus(null);
    setHolderId(null);
    setSeriesOn(null);
    setListOn(false);
    setLayout('radial');
    setMode(nextMode);
    publish(
      { holder: null, focus: null, series: null, layout: 'radial', mode: nextMode, list: false },
      'replace',
    );
  };

  const placeTip = (event: ReactPointerEvent, name: string, line: string, series: string) => {
    setTip({
      x: Math.min(event.clientX + 16, window.innerWidth - 260),
      y: Math.min(event.clientY + 18, window.innerHeight - 92),
      name,
      line,
      series,
    });
  };

  const keepName = (name: string) => {
    const kept = name.trim();
    if (mine) {
      setHolders((prev) => prev.map((row) => (row.address === mine ? { ...row, name: kept || row.name } : row)));
    }
    setNaming(false);
    setNameNote('');
  };

  const infoRef = useRef(info);
  const detailsRef = useRef(details);
  const listRef = useRef(listOn);
  infoRef.current = info;
  detailsRef.current = details;
  listRef.current = listOn;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const state = (window.history.state as { collectors?: Room } | null)?.collectors;
      if (state?.focus || roomRef.current.focus) {
        if (state?.focus) window.history.back();
        else setFocus(null);
        setTip(null);
        return;
      }
      if (detailsRef.current) {
        setDetails(false);
        return;
      }
      if (infoRef.current) {
        setInfo(false);
        return;
      }
      if (listRef.current) {
        setListOn(false);
        publish({ list: false }, 'replace');
        return;
      }
      if (!state?.holder && !roomRef.current.holder) return;
      if (state?.holder) window.history.back();
      else setHolderId(null);
      setTip(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    holdersRef.current = holders;
  }, [holders]);

  useEffect(() => {
    roomRef.current = {
      holder: holderId,
      focus: focus?.title ?? null,
      series: seriesOn,
      layout,
      mode,
      list: listOn,
    };
  }, [holderId, focus, seriesOn, layout, mode, listOn]);

  useEffect(() => {
    if (!holders.length || booted.current) return;
    booted.current = true;
    const initial = readRoom();
    const params = new URLSearchParams(window.location.search);
    const view = params.get('view');
    const phoneNow = phoneSize(window.innerWidth, window.innerHeight);
    const known = holders.some((row) => row.address === initial.holder) ? initial.holder : null;
    const work = workByTitle(initial.focus, known);
    const full: Room = {
      holder: known,
      focus: work?.title || null,
      series: initial.series,
      layout: initial.layout,
      mode: landingMode({ ...initial, holder: known, focus: work?.title || null }, view, phoneNow),
      list: initial.list,
    };
    const homeView = view === 'rings' ? 'rings' : null;
    const graph: Room = {
      ...full,
      holder: null,
      focus: null,
      mode: landingMode({ ...full, holder: null, focus: null }, homeView, phoneNow),
    };
    setHolderId(full.holder);
    setFocus(work);
    setSeriesOn(full.series);
    setLayout(full.layout);
    setMode(full.mode);
    setListOn(full.list);
    roomRef.current = full;
    if (full.holder && full.focus) {
      window.history.replaceState({ collectors: graph }, '', roomHref(graph, phoneNow));
      window.history.pushState({ collectors: { ...full, focus: null } }, '', roomHref({ ...full, focus: null }, phoneNow));
      window.history.pushState({ collectors: full }, '', roomHref(full, phoneNow));
    } else if (full.holder || full.focus) {
      window.history.replaceState({ collectors: graph }, '', roomHref(graph, phoneNow));
      window.history.pushState({ collectors: full }, '', roomHref(full, phoneNow));
    } else {
      window.history.replaceState({ collectors: full }, '', roomHref(full, phoneNow));
    }
  }, [holders]);

  useEffect(() => {
    const onPop = (event: PopStateEvent) => {
      const next = (event.state as { collectors?: Room } | null)?.collectors;
      if (!next) return;
      applyRoom(next);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [holders]);

  const opened = mode === 'rings' ? selected : null;
  phoneRef.current = phone;
  const half = Math.min(box.w, box.h) / 2;
  const pad = phone ? 28 : Math.max(96, Math.round(Math.min(box.w, box.h) * 0.1));
  const bound = Math.max(150, half - pad);
  const frame = orbitFrame(
    groups.map((group) => group.length),
    bound,
  );
  const node = frame.node;
  const edge = bound;
  const ledgerWorks = useMemo(() => (opened ? orderedWorks(opened.works) : NO_WORKS), [opened]);
  const shown = useMemo(
    () => (heldSeries ? ledgerWorks.filter((work) => (work.series || '') === heldSeries) : ledgerWorks),
    [ledgerWorks, heldSeries],
  );
  const depth = zoomT(zoom);
  const restLimit = phone
    ? Math.max(120, Math.min(box.w - 36, box.h - 240) / 2)
    : Math.max(150, bound * 0.7);
  const placed: Pack = shown.length
    ? layout === 'grid'
      ? gridPack(shown, depth, restLimit)
      : holdingPack(shown.length, depth, restLimit)
    : { spots: EMPTY, extent: 0 };
  const ringCount = Math.max(1, frame.sizes.length);
  const liveSizes = capRingSizes(
    frame.sizes.map((size, index) => iconSize(size, index, ringCount, depth)),
    Math.round(node * 1.18),
  );
  const innerIcon = liveSizes[0] || iconSize(node, 0, ringCount, depth);
  const minInner = placed.extent > 0 ? placed.extent + innerIcon / 2 + 26 : 0;
  const radii = liveRadii(frame.radii, depth, minInner);
  const seats: Seat[] = [];
  if (mode === 'rings' && !phone) {
    groups.forEach((group, ring) => {
      group.forEach((holder, index) => {
        if (holder.address === holderId) return;
        const spot = onRing(index, group.length, radii[ring] || edge, ringTurn(ring, group.length));
        seats.push({ holder, x: spot.x, y: spot.y });
      });
    });
  }
  const threads = seats.length ? seriesThreads(seats) : [];
  const workSpots = placed.spots;
  const fieldWorks = useMemo(
    () =>
      roster.flatMap((holder) =>
        holder.works.map((work) => ({ ...work, name: holder.name, address: holder.address, href: holder.href })),
      ),
    [roster],
  );
  const stageList = useMemo(() => (stage ? getWorksBySeries(stage.seriesId) : []), [stage, afterglowOpen, releaseTick]);
  const focusYear = focus
    ? years[(focus.series || '').toLowerCase()] ||
      years[focus.title.toLowerCase()] ||
      Object.entries(years).find(([key]) => (focus.series || '').toLowerCase().includes(key))?.[1] ||
      ''
    : '';
  const fieldEye = Math.round(Math.min(124, Math.max(96, node * 2.15)));
  const fieldLaid =
    mode === 'field' && !phone
      ? fieldPack(fieldWorks.length, depth, Math.max(160, bound * 0.94), fieldEye)
      : { spots: EMPTY, extent: 0 };
  const fieldSpots = fieldLaid.spots;
  const phoneIcon = Math.round(Math.min(64, 52 * (1 + (zoom - 1) * 0.1)));
  const phoneHeart = Math.round(phoneIcon * 1.18);
  const phoneWork = Math.round(Math.min(140, 74 * (1 + (zoom - 1) * 0.38)));
  const phoneRoster = [
    ...(studio && roster.some((row) => row.address === studio.address) ? [studio] : []),
    ...roster.filter((row) => row.address !== studio?.address),
  ];
  const faces = assignFaces(phoneRoster, thumb, years);

  useEffect(() => {
    if (!phone) return;
    chipsRef.current?.querySelector<HTMLElement>('.is-on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [seriesOn, phone, holders.length]);

  useEffect(() => {
    if (holderId || !phone) return;
    if (rollRef.current) rollRef.current.scrollTop = rollScroll.current;
  }, [holderId, phone]);

  const gilded = useMemo(() => {
    return new Set(
      [...roster]
        .filter((row) => !row.studio && row.address !== STUDIO)
        .sort((a, b) => b.works.length - a.works.length || b.count - a.count)
        .slice(0, 3)
        .map((row) => row.address),
    );
  }, [roster]);
  const counts = useMemo(() => {
    const tally = new Map<string, number>();
    for (const series of SERIES_FILTERS) {
      tally.set(
        series.key,
        holders.filter((holder) => holder.works.some((work) => inSeries(work, series.key))).length,
      );
    }
    return tally;
  }, [holders]);
  const gridDrop = (() => {
    if (layout !== 'grid' || !opened || phone || !workSpots.length) return 0;
    const top = Math.min(...workSpots.map((spot) => spot.y - spot.size / 2));
    const limit = 196 - box.h / 2;
    return top < limit ? limit - top : 0;
  })();
  const bands = layout === 'grid' && opened && !phone ? seriesBands(shown, workSpots) : [];

  const driftBy = (event: ReactPointerEvent) => {
    if (dragRef.current?.moved || event.pointerType === 'touch' || !drift.current) return;
    const x = (event.clientX / box.w - 0.5) * 18;
    const y = (event.clientY / box.h - 0.5) * 18;
    drift.current.style.setProperty('--ox', `${x}px`);
    drift.current.style.setProperty('--oy', `${y}px`);
  };

  const pinchDown = (event: ReactPointerEvent) => {
    if (event.pointerType === 'mouse') {
      if (phone || event.button !== 0) return;
      const target = event.target as HTMLElement;
      if (target.closest('button, a, input, textarea, .ex-orbit-rank, .ex-orbit-name, .ex-orbit-details, .ex-orbit-under, .ex-orbit-info, .ex-orbit-filter, .ex-orbit-tools, .ex-orbit-chosen, .ex-orbit-assist, .ex-orbit-legend')) {
        return;
      }
      dragRef.current = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        px: panRef.current.x,
        py: panRef.current.y,
        moved: false,
      };
      return;
    }
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size < 2) return;
    const [a, b] = [...pointers.current.values()];
    pinchRef.current = { distance: Math.hypot(a.x - b.x, a.y - b.y) || 1, zoom: zoomRef.current };
  };

  const pinchMove = (event: ReactPointerEvent) => {
    const drag = dragRef.current;
    if (drag && drag.id === event.pointerId) {
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      drag.moved = true;
      dragged.current = true;
      panRef.current = { x: drag.px + dx, y: drag.py + dy };
      drift.current?.style.setProperty('--px', `${panRef.current.x}px`);
      drift.current?.style.setProperty('--py', `${panRef.current.y}px`);
      drift.current?.classList.add('is-panning');
      return;
    }
    if (event.pointerType === 'mouse' || pointers.current.size < 2 || !pinchRef.current) {
      driftBy(event);
      return;
    }
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const [a, b] = [...pointers.current.values()];
    const distance = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    const next = pinchRef.current.zoom * (distance / pinchRef.current.distance);
    zoomTarget.current = Math.min(ZOOM_MAX, Math.max(1, next));
    kick.current(true);
  };

  const pinchUp = (event: ReactPointerEvent) => {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinchRef.current = null;
    if (dragRef.current?.id === event.pointerId) {
      dragRef.current = null;
      drift.current?.classList.remove('is-panning');
    }
  };

  const openTheatre = (work: Work) => {
    const hit = catalogueMatch(work.title, archive);
    if (hit) setStage(hit);
  };

  const onGround = (event: { target: EventTarget; currentTarget: EventTarget }) => {
    if (dragged.current) {
      dragged.current = false;
      return;
    }
    if (event.target !== event.currentTarget) return;
    if (focus) {
      openWork(null);
      return;
    }
    if (details) {
      setDetails(false);
      return;
    }
    if (info) {
      setInfo(false);
      return;
    }
    if (listOn) {
      pickList(false);
      return;
    }
    if (holderId && (mode === 'rings' || phone)) choose(null);
  };

  const pieceNote = (work: Work) => {
    const piece = catalogueMatch(work.title, archive);
    const external = piece?.openSeaUrl || '';
    const internal = heldPath(work.series, piece);
    return {
      title: faceTitle(work),
      year: focus?.image === work.image ? focusYear : years[work.title.toLowerCase()] || '',
      series: work.series || piece?.collectionLabel || '',
      edition: editionLine(piece),
      blurb: piece?.blurb || '',
      link: external || internal,
      linkLabel: external ? 'View on OpenSea' : 'View the collection',
      theatre: Boolean(piece),
      onTheatre: () => openTheatre(work),
      onClose: () => openWork(null),
    };
  };

  return (
    <div
      ref={orbitRef}
      className={`ex-orbit${phone ? ' is-phone' : ''}${phone && box.w > box.h ? ' is-land' : ''}${phone && seriesOn ? ' is-filtered' : ''}${gliding ? ' is-gliding' : ''}${dark ? '' : ' theme-light'}`}
      style={{ ['--node' as string]: `${node}px` }}
      onPointerDown={pinchDown}
      onPointerMove={pinchMove}
      onPointerUp={pinchUp}
      onPointerCancel={pinchUp}
      onClick={onGround}
    >
      <Head>
        <title>Collectors · Nikxname</title>
        <meta
          name="description"
          content="The collectors who keep Nikxname's paintings, joined by the series they hold."
          key="description"
        />
        <meta name="robots" content="index,follow" />
        <link rel="canonical" href="https://explore.nikxart.xyz/collectors" />
        <meta property="og:title" content="The Collectors · Nikxname" key="og-title" />
        <meta
          property="og:description"
          content="The collectors who keep Nikxname's paintings, joined by the series they hold."
          key="og-desc"
        />
        <meta property="og:url" content="https://explore.nikxart.xyz/collectors" key="og-url" />
        <meta property="og:image" content="https://explore.nikxart.xyz/collectors/share.jpg" key="og-image" />
        <meta property="og:image:width" content="1200" key="og-image-w" />
        <meta property="og:image:height" content="630" key="og-image-h" />
        <meta property="og:image:type" content="image/jpeg" key="og-image-type" />
        <meta
          property="og:image:alt"
          content="The Collectors: framed paintings by Nikxname on a dark wall"
          key="og-image-alt"
        />
        <meta name="twitter:title" content="The Collectors · Nikxname" key="twitter-title" />
        <meta
          name="twitter:description"
          content="The collectors who keep Nikxname's paintings, joined by the series they hold."
          key="twitter-desc"
        />
        <meta name="twitter:image" content="https://explore.nikxart.xyz/collectors/share.jpg" key="twitter-image" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'CollectionPage',
              name: 'The Collectors',
              url: 'https://explore.nikxart.xyz/collectors',
              isPartOf: { '@id': 'https://explore.nikxart.xyz/#website' },
              about: { '@id': 'https://explore.nikxart.xyz/who#artist' },
            }).replace(/</g, '\\u003c'),
          }}
        />
      </Head>
      <h1
        style={{
          position: 'absolute',
          width: '1px',
          height: '1px',
          overflow: 'hidden',
          clip: 'rect(0 0 0 0)',
          whiteSpace: 'nowrap',
        }}
      >
        The Collectors
      </h1>
      <a className="ex-holders-mark" href="/" onClick={(event) => event.stopPropagation()}>
        Nikxname
      </a>
      <div className="ex-orbit-filter" onClick={(event) => event.stopPropagation()}>
        <div className="ex-orbit-chips" ref={chipsRef}>
        <button type="button" className={!seriesOn ? 'is-on' : ''} onClick={() => pickSeries(null)}>
          All{holders.length ? ` · ${holders.length}` : ''}
        </button>
        {SERIES_FILTERS.map((series) => (
          <button
            key={series.key}
            type="button"
            className={seriesOn === series.key ? 'is-on' : ''}
            onClick={() => pickSeries(series.key)}
          >
            {series.label}
            {holders.length ? ` · ${counts.get(series.key) || 0}` : ''}
          </button>
        ))}
        </div>
        {seriesOn ? (
          <em className="ex-orbit-filter-live">
            {SERIES_FILTERS.find((series) => series.key === seriesOn)?.label} · {roster.length}{' '}
            {roster.length === 1 ? 'collector' : 'collectors'}
          </em>
        ) : null}
      </div>
      <div className="ex-orbit-tools" onClick={(event) => event.stopPropagation()}>
        {phone ? null : (
          <button type="button" className={mode === 'rings' ? 'is-on' : ''} onClick={() => pickMode('rings')}>
            Rings
          </button>
        )}
        {phone ? null : (
          <button type="button" className={mode === 'field' ? 'is-on' : ''} onClick={() => pickMode('field')}>
            Field
          </button>
        )}
        {phone ? null : (
          <button type="button" className={listOn ? 'is-on' : ''} aria-pressed={listOn} onClick={() => pickList()}>
            List
          </button>
        )}
        <button type="button" onClick={() => void openName()}>
          Name
        </button>
        <button
          type="button"
          className="ex-theme-btn"
          onClick={() => setDark((value) => !value)}
          aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
        >
          <ThemeGlyph dark={dark} />
        </button>
        {phone ? (
          <button type="button" className="ex-orbit-info-mark" aria-label="Info" onClick={openInfo}>
            i
          </button>
        ) : null}
        {opened && mode === 'rings' && !phone ? (
          <>
            <button type="button" className={layout === 'radial' ? 'is-on' : ''} onClick={() => pickLayout('radial')}>
              Radial
            </button>
            <button type="button" className={layout === 'grid' ? 'is-on' : ''} onClick={() => pickLayout('grid')}>
              Grid
            </button>
          </>
        ) : null}
      </div>

      {holders.length === 0 && !quiet ? <p className="ex-holders-wait">Gathering collectors.</p> : null}
      {quiet ? <p className="ex-holders-wait">The holder list is quiet just now.</p> : null}
      {naming ? (
        <div className="ex-orbit-name" onClick={(event) => event.stopPropagation()}>
          <CloseX
            label="Close"
            onClick={() => {
              setNaming(false);
              setNameNote('');
            }}
          />
          <p>A name kept here is the one on your circle. It takes the place of the short address, and it stays with your wallet.</p>
          {nameNote ? <p>{nameNote}</p> : null}
          {mine ? (
            <GardenNameField
              wallet={mine}
              initial={(() => {
                const row = holders.find((holder) => holder.address === mine);
                return row && !isStub(row) ? row.name : '';
              })()}
              label="Your name"
              onSaved={keepName}
            />
          ) : walletEth() ? (
            <button type="button" className="ex-orbit-connect" onClick={() => void connectWallet()}>
              Connect wallet
            </button>
          ) : (
            <p>Open this page in a wallet browser to connect and sign.</p>
          )}
        </div>
      ) : null}

      {!phone ? <div className="ex-orbit-drift" ref={drift} onClick={onGround}>
        {mode === 'rings' ? (
          <svg className="ex-orbit-svg" viewBox={`0 0 ${box.w} ${box.h}`} aria-hidden>
            {radii.map((radius, index) => (
              <circle key={index} cx={box.w / 2} cy={box.h / 2} r={radius} />
            ))}
            <g transform={`translate(${box.w / 2} ${box.h / 2})`}>
              {threads.map((line) => (
                <path key={line.key} d={line.d} stroke={line.color} />
              ))}
            </g>
          </svg>
        ) : null}

        {mode === 'field'
          ? fieldWorks.map((work, index) => {
              const spot = fieldSpots[index];
              if (!spot) return null;
              const open = focus?.image === work.image && focus.title === work.title;
              if (open) {
                return (
                  <div key={`${work.address}-${work.image}`} className="ex-orbit-work is-lit is-open" onClick={(event) => event.stopPropagation()}>
                    <span className="ex-orbit-disc">
                      <img src={thumb(work)} alt="" />
                    </span>
                    <OpenCaption {...pieceNote(work)} />
                  </div>
                );
              }
              return (
                <button
                  key={`${work.address}-${work.image}`}
                  type="button"
                  className={`ex-orbit-work${focus ? ' is-dim' : ''}`}
                  style={{
                    width: spot.size,
                    height: spot.size,
                    transform: `translate(calc(-50% + ${spot.x}px), calc(-50% + ${spot.y}px))`,
                  }}
                  onClick={(event) => {
                    event.stopPropagation();
                    openWork(work);
                  }}
                  onPointerEnter={(event) => placeTip(event, faceTitle(work), work.series || '', work.name)}
                  onPointerMove={(event) => placeTip(event, faceTitle(work), work.series || '', work.name)}
                  onPointerLeave={() => setTip(null)}
                >
                  <span className="ex-orbit-disc">
                    <img src={thumb(work)} alt="" loading="lazy" onError={(event) => event.currentTarget.parentElement?.parentElement?.remove()} />
                  </span>
                </button>
              );
            })
          : null}

        {mode === 'rings' && opened && layout === 'grid'
          ? bands.map((band) => (
              <span
                key={band.series}
                className="ex-orbit-band"
                style={{ transform: `translate(calc(-50% + ${band.x - 12}px), calc(-50% + ${band.y + gridDrop}px))` }}
              >
                {band.series}
              </span>
            ))
          : null}

        {mode === 'rings' && opened
          ? shown.map((work, index) => {
              const spot = workSpots[index];
              if (!spot) return null;
              const open = focus?.image === work.image;
              if (open) {
                return (
                  <div key={work.image} className="ex-orbit-work is-lit is-open" onClick={(event) => event.stopPropagation()}>
                    <span className="ex-orbit-disc">
                      <img src={thumb(work)} alt="" />
                    </span>
                    <OpenCaption {...pieceNote(work)} />
                  </div>
                );
              }
              return (
                <button
                  key={work.image}
                  type="button"
                  className={`ex-orbit-work is-lit${focus ? ' is-dim' : ''}`}
                  style={{
                    width: spot.size,
                    height: spot.size,
                    transform: `translate(calc(-50% + ${spot.x}px), calc(-50% + ${spot.y + gridDrop}px))`,
                  }}
                  onClick={(event) => {
                    event.stopPropagation();
                    openWork(open ? null : work);
                  }}
                  onPointerEnter={(event) => placeTip(event, faceTitle(work), work.series || '', opened.name)}
                  onPointerMove={(event) => placeTip(event, faceTitle(work), work.series || '', opened.name)}
                  onPointerLeave={() => setTip(null)}
                >
                  <span className="ex-orbit-disc">
                    <img src={thumb(work)} alt="" onError={(event) => event.currentTarget.parentElement?.parentElement?.remove()} />
                  </span>
                </button>
              );
            })
          : null}

        {mode === 'rings'
          ? groups.map((group, ring) =>
              group.map((holder, index) => {
                const spot = onRing(index, group.length, radii[ring] || edge, ringTurn(ring, group.length));
                const on = holder.address === holderId;
                if (on) return null;
                const held = seriesOf(holder);
                return (
                  <div
                    key={holder.address}
                    className={`ex-orbit-node${on ? ' is-on' : ''}${selected && !on ? ' is-quiet' : ''}${gilded.has(holder.address) ? ' is-gilded' : ''}`}
                    style={{
                      transform: `translate(${spot.x}px, ${spot.y}px)`,
                      ['--node' as string]: `${liveSizes[ring] || node}px`,
                      ['--seal' as string]: `${sealRoom(radii[ring] || edge, group.length)}px`,
                    }}
                  >
                    <button
                      type="button"
                      className="ex-orbit-hit"
                      onClick={(event) => {
                        event.stopPropagation();
                        choose(on ? null : holder.address);
                      }}
                      onPointerEnter={(event) =>
                        placeTip(event, circleLabel(holder), `${holder.works.length} ${holder.works.length === 1 ? 'painting' : 'paintings'}`, held.slice(0, 4).join(' · '))
                      }
                      onPointerMove={(event) =>
                        placeTip(event, circleLabel(holder), `${holder.works.length} ${holder.works.length === 1 ? 'painting' : 'paintings'}`, held.slice(0, 4).join(' · '))
                      }
                      onPointerLeave={() => setTip(null)}
                    >
                      <span className={`ex-orbit-face${holder.portrait ? ' is-portrait' : ''}`}>
                        <img src={circleSrc(holder, false, thumb(holder.works[0]))} alt="" />
                      </span>
                    </button>
                    <Seal holder={holder} />
                  </div>
                );
              }),
            )
          : null}
        {mode === 'field' || (mode === 'rings' && !selected) ? (
        <div
          className="ex-orbit-node ex-orbit-heart"
          style={mode === 'field' ? { ['--node' as string]: `${Math.round(fieldEye / 1.18)}px` } : undefined}
        >
          <button
            type="button"
            className="ex-orbit-hit"
            onClick={(event) => {
              event.stopPropagation();
              if (!studio) return;
              choose(studio.address);
            }}
            onPointerEnter={(event) =>
              placeTip(
                event,
                'Nikxname',
                studio ? `${studio.works.length} ${studio.works.length === 1 ? 'painting' : 'paintings'}` : '',
                studio ? seriesOf(studio).slice(0, 4).join(' · ') : '',
              )
            }
            onPointerMove={(event) =>
              placeTip(
                event,
                'Nikxname',
                studio ? `${studio.works.length} ${studio.works.length === 1 ? 'painting' : 'paintings'}` : '',
                studio ? seriesOf(studio).slice(0, 4).join(' · ') : '',
              )
            }
            onPointerLeave={() => setTip(null)}
          >
            <span className="ex-orbit-face">
              <img src="/brand/nikxname-eye.jpg" alt="Nikxname" />
            </span>
          </button>
          {mode === 'field' ? null : <span className="ex-orbit-seal">Nikxname</span>}
        </div>
        ) : null}
      </div> : null}

      {phone ? (
        <div className={`ex-orbit-phone${opened ? ' is-open' : ''}`} onClick={onGround}>
          {opened ? null : (
            <div className="ex-orbit-cluster-row" onClick={onGround}>
              {phoneRoster.map((holder) => {
                const heart = holder.address === studio?.address;
                const on = holder.address === holderId;
                const size = heart ? phoneHeart : phoneIcon;
                const label = circleLabel(holder);
                const face = faces.get(holder.address) || circleSrc(holder, heart, thumb(holder.works[0]));
                return (
                  <div
                    key={holder.address}
                    className={`ex-orbit-phone-person${heart ? ' is-heart' : ''}${on ? ' is-on' : ''}${gilded.has(holder.address) ? ' is-gilded' : ''}`}
                    style={{ width: size + 8 }}
                  >
                    <button
                      type="button"
                      className="ex-orbit-phone-hit"
                      aria-current={on ? 'true' : undefined}
                      aria-label={label}
                      onClick={() => choose(on ? null : holder.address)}
                    >
                      <span className={`ex-orbit-face${holder.portrait ? ' is-portrait' : ''}`} style={{ width: size, height: size }}>
                        <img src={face} alt="" />
                      </span>
                    </button>
                    <span className="ex-orbit-phone-label">{label}</span>
                  </div>
                );
              })}
            </div>
          )}
          {opened ? (
            <div className="ex-orbit-phone-works" onClick={onGround}>
              <header className="ex-orbit-phone-head" onClick={(event) => event.stopPropagation()}>
                <button type="button" className="ex-orbit-phone-back" aria-label="Back to all collectors" onClick={() => choose(null)}>
                  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
                    <path d="M9 2.5 4.5 7 9 11.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                  </svg>
                </button>
                <span className={`ex-orbit-face${opened.portrait ? ' is-portrait' : ''}`}>
                  <img
                    src={faces.get(opened.address) || circleSrc(opened, opened.address === studio?.address, thumb(opened.works[0]))}
                    alt={`${circleLabel(opened)} avatar`}
                  />
                </span>
                <div className="ex-orbit-phone-id">
                  <div>
                    <strong>{circleLabel(opened)}</strong>
                  </div>
                  <p>
                    {opened.works.length} {opened.works.length === 1 ? 'work' : 'works'} · {seriesOf(opened).length}{' '}
                    {seriesOf(opened).length === 1 ? 'series' : 'series'}
                  </p>
                </div>
                <a
                  className="ex-orbit-phone-garden"
                  href={`/garden/${opened.address.toLowerCase()}`}
                  onClick={(e) => e.stopPropagation()}
                >
                  View Garden
                </a>
                <button
                  type="button"
                  className={details ? 'is-on' : ''}
                  aria-expanded={details}
                  onClick={() => {
                    setNaming(false);
                    setInfo(false);
                    setDetails((open) => !open);
                  }}
                >
                  Details
                </button>
                <div className="ex-orbit-phone-series">
                  {seriesOf(opened).map((name) => (
                    <button
                      key={name}
                      type="button"
                      className={heldSeries === name ? 'is-on' : ''}
                      aria-pressed={heldSeries === name}
                      onClick={() => setHeldSeries((current) => (current === name ? null : name))}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              </header>
              {shown.map((work) => (
                <button
                  key={work.image}
                  type="button"
                  className="ex-orbit-work is-lit"
                  aria-label={faceTitle(work)}
                  style={{ width: phoneWork, height: phoneWork }}
                  onClick={(event) => {
                    event.stopPropagation();
                    openWork(work);
                  }}
                >
                  <span className="ex-orbit-disc">
                    <img src={thumb(work)} alt={faceTitle(work)} />
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <ul className="ex-orbit-roll" ref={rollRef} onClick={onGround}>
              {phoneRoster.map((holder) => {
                const heart = holder.address === studio?.address;
                const on = holder.address === holderId;
                const label = circleLabel(holder);
                const face = faces.get(holder.address) || circleSrc(holder, heart, thumb(holder.works[0]));
                return (
                  <li key={holder.address}>
                    <button
                      type="button"
                      className={`ex-orbit-row${on ? ' is-on' : ''}`}
                      aria-current={on ? 'true' : undefined}
                      onClick={() => choose(holder.address)}
                    >
                      <img src={face} alt={`${label} avatar`} />
                      <span>
                        <strong>{label}</strong>
                        <i>{seriesOf(holder).join(' · ')}</i>
                      </span>
                    </button>
                    <em className="ex-orbit-count">{holder.works.length}</em>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}

      {opened && mode === 'rings' && !phone ? (
        <div className="ex-orbit-chosen" onClick={(event) => event.stopPropagation()}>
          <button
            type="button"
            className={`ex-orbit-node is-on${gilded.has(opened.address) ? ' is-gilded' : ''}`}
            onClick={() => choose(null)}
            aria-label={`${circleLabel(opened)}, return to the rings`}
          >
            <span className={`ex-orbit-face${opened.portrait ? ' is-portrait' : ''}`}>
              <img src={circleSrc(opened, opened.address === studio?.address, thumb(opened.works[0]))} alt="" />
            </span>
          </button>
          <strong>{circleLabel(opened)}</strong>
          {opened.title ? <em>{opened.title}</em> : null}
          <a className="ex-orbit-back" href={`/garden/${opened.address.toLowerCase()}`}>
            View Garden
          </a>
        </div>
      ) : null}

      {!phone ? <div className="ex-orbit-assist" onClick={(event) => event.stopPropagation()}>
        {mode === 'rings' && !opened ? (
          <p className="ex-orbit-legend">
            <i />
            A line joins holders of one series.
          </p>
        ) : null}
        {mode === 'field' && !focus ? (
          <p className="ex-orbit-legend">Every painting here.. tap a dot to open it.</p>
        ) : null}
        <div className="ex-orbit-home">
          {opened ? (
            <button type="button" className="ex-orbit-back" onClick={() => choose(null)}>
              All collectors
            </button>
          ) : null}
          <button type="button" className="ex-orbit-reset" aria-label="Reset the collector view" onClick={resetView}>
            <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden>
              <path d="M13.2 8a5.2 5.2 0 1 1-1.52-3.62" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
              <path d="M11.7 1.7V4.6H8.8" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
        <label className="ex-orbit-zoom">
          <span>Zoom</span>
          <input
            type="range"
            min={1}
            max={ZOOM_MAX}
            step={0.01}
            value={zoom}
            aria-label="Zoom into the orb"
            onChange={(event) => {
              zoomTarget.current = Number(event.target.value);
              kick.current(true);
            }}
          />
          <em>{Math.round(zoom * 100)}%</em>
        </label>
        <button type="button" className={info ? 'is-on' : ''} onClick={() => setInfo((open) => !open)}>
          Info
        </button>
        {info ? (
          <div className="ex-orbit-info">
            <CloseX label="Close" onClick={() => setInfo(false)} />
            <p>The wheel, a pinch, or the slider moves inward. A drag on the open ground moves the room. The number beside the slider is how far in. The paintings at the center grow and part. The outer rings travel outward, and those circles grow smaller.</p>
            <p>A line joins the holders of one series. The colour shifts a little from series to series.</p>
            <p>A filter keeps the collectors who hold that series. 1 of 1 gathers the singular works, Voices of Time among them. The count beside the word is how many. Radial lays each series in its own arc. Grid gives each series its own row, with the name of the series beside it. Field is every painting at once. List ranks the same collectors by how many paintings they hold. List closes when it is clicked again, or with the ground, Escape, or its mark.</p>
            <p>The three fullest circles wear a quiet gold edge.</p>
            <p>A collector’s circle brings their holding forward. Their name rests at the top. View Garden opens that garden. All collectors, at the lower left, returns to the rings. Reset returns the room to Field, with the zoom, the filters, and the open painting cleared.</p>
            <p>Details groups that holding by series. The series name filters the circle. A title brings the painting forward.</p>
            <p>A painting opens in its own proportion. The words beneath it carry it into the theatre.</p>
            <p>Back, the mark, Escape, or a tap on the ground closes the painting, then the collector, then the rings.</p>
          </div>
        ) : null}
      </div> : null}

      {opened && !phone ? (
        <div className={`ex-orbit-details${details ? ' is-open' : ''}`} onClick={(event) => event.stopPropagation()}>
          {details ? (
            <div className="ex-orbit-ledger">
              <header>
                <div>
                  <strong>{opened.name}</strong>
                  <span>
                    {ledgerWorks.length} {ledgerWorks.length === 1 ? 'painting' : 'paintings'}
                    {' · '}
                    {isStub(opened) ? shortWallet(opened.address) : circleLabel(opened)}
                  </span>
                </div>
                <CloseX label="Close details" onClick={() => setDetails(false)} />
              </header>
              <ol>
                {ledgerWorks.map((work, index) => {
                  const series = work.series || '';
                  const previous = ledgerWorks[index - 1]?.series || '';
                  const heading = series !== previous;
                  const count = heading ? ledgerWorks.filter((row) => (row.series || '') === series).length : 0;
                  const year = years[work.title.toLowerCase()] || '';
                  const open = focus?.image === work.image;
                  return (
                    <li key={work.image}>
                      {heading ? (
                        <em>
                          <button
                            type="button"
                            className={heldSeries === series ? 'is-on' : ''}
                            onClick={() => setHeldSeries((current) => (current === series ? null : series))}
                          >
                            {series || 'Other'}
                          </button>
                          <span>{count}</span>
                        </em>
                      ) : null}
                      <button type="button" className={open ? 'is-on' : ''} onClick={() => openWork(open ? null : work)}>
                        <img src={thumb(work)} alt="" />
                        <span>
                          {faceTitle(work)}
                          {year ? <i>{year}</i> : null}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
          ) : null}
          <button type="button" className={details ? 'is-on' : ''} aria-expanded={details} onClick={() => setDetails((open) => !open)}>
            Details
          </button>
        </div>
      ) : null}
      {listOn && !phone ? (
        <aside className="ex-orbit-rank" onClick={(event) => event.stopPropagation()}>
          <CloseX label="Close the list" onClick={() => pickList(false)} />
          <strong>Collectors</strong>
          <ol>
            {[...roster]
              .sort((a, b) => b.works.length - a.works.length || b.count - a.count)
              .map((holder) => {
                const series = seriesOf(holder);
                return (
                  <li key={holder.address}>
                    <button type="button" className={holder.address === holderId ? 'is-on' : ''} onClick={() => choose(holder.address)}>
                      <img src={circleSrc(holder, holder.address === studio?.address, thumb(holder.works[0]))} alt="" />
                      <span>
                        {circleLabel(holder)}
                        <i>
                          {holder.works.length} {holder.works.length === 1 ? 'painting' : 'paintings'}
                        </i>
                        <em>{series.slice(0, 3).join(' · ')}</em>
                      </span>
                    </button>
                  </li>
                );
              })}
          </ol>
        </aside>
      ) : null}
      {tip ? (
        <div className="ex-orbit-tip" style={{ left: tip.x, top: tip.y }}>
          <strong>{tip.name}</strong>
          {tip.line ? <span>{tip.line}</span> : null}
          {tip.series ? <em>{tip.series}</em> : null}
        </div>
      ) : null}
      {phone && info ? (
        <div className="ex-orbit-sheet" onClick={() => setInfo(false)}>
          <div className="ex-orbit-sheet-card" role="dialog" aria-label="Info" onClick={(event) => event.stopPropagation()}>
            <span className="ex-orbit-handle" aria-hidden />
            <CloseX label="Close" onClick={() => setInfo(false)} />
            <p>A filter keeps the collectors who hold that series. 1 of 1 gathers the singular works, Voices of Time among them. The count beside the name is how many.</p>
            <p>The three fullest circles wear a quiet gold edge. The collector you have open wears a brighter ring.</p>
            <p>A row opens that collector’s wall. Back returns to the list where you left it. A series name on the wall filters it.</p>
            <p>A painting opens across the screen. Swipe sideways for the next, pinch to look closer, or swipe down to close.</p>
            <p>A name kept here replaces the short address on your circle, and it stays with your wallet.</p>
          </div>
        </div>
      ) : null}
      {phone && opened && details ? (
        <div className="ex-orbit-sheet" onClick={() => setDetails(false)}>
          <div
            className="ex-orbit-sheet-card is-details"
            role="dialog"
            aria-label="Details"
            onClick={(event) => event.stopPropagation()}
            onPointerDown={(event) => {
              if ((event.target as HTMLElement).closest('.ex-orbit-handle')) {
                (event.currentTarget as HTMLElement).dataset.y = String(event.clientY);
              }
            }}
            onPointerUp={(event) => {
              const start = Number((event.currentTarget as HTMLElement).dataset.y || event.clientY);
              if (event.clientY - start > 48) setDetails(false);
            }}
          >
            <span className="ex-orbit-handle" aria-hidden />
            <CloseX label="Close details" onClick={() => setDetails(false)} />
            <ol>
              {ledgerWorks.map((work, index) => {
                const series = work.series || '';
                const previous = ledgerWorks[index - 1]?.series || '';
                const heading = series !== previous;
                const count = heading ? ledgerWorks.filter((row) => (row.series || '') === series).length : 0;
                const year = years[work.title.toLowerCase()] || '';
                const open = focus?.image === work.image;
                return (
                  <li key={work.image}>
                    {heading ? (
                      <em>
                        <button
                          type="button"
                          className={heldSeries === series ? 'is-on' : ''}
                          onClick={() => setHeldSeries((current) => (current === series ? null : series))}
                        >
                          {series || 'Other'}
                        </button>
                        <span>{count}</span>
                      </em>
                    ) : null}
                    <button type="button" className={open ? 'is-on' : ''} onClick={() => openWork(open ? null : work)}>
                      <img src={thumb(work)} alt="" />
                      <span>
                        {faceTitle(work)}
                        {year ? <i>{year}</i> : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      ) : null}
      {phone && focus ? (
        <PhoneViewer
          src={largeSrc(focus, archive, thumb(focus))}
          fallback={thumb(focus)}
          title={faceTitle(focus)}
          series={focus.series || ''}
          href={collectionHref(focus, archive)}
          onClose={() => openWork(null)}
          onStep={(dir) => {
            const list = opened ? shown : [focus];
            const index = list.findIndex((work) => work.image === focus.image);
            const next = list[index + dir];
            if (next) openWork(next);
          }}
        />
      ) : null}
      <WorkStage work={stage} works={stageList.length ? stageList : stage ? [stage] : []} onClose={() => setStage(null)} onNavigate={setStage} />
    </div>
  );
}
